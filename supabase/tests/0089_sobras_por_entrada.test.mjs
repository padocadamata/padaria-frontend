// Testes da migration 0089 (sobras e encerramento por entrada do expositor)
// sobre a cadeia REAL de migrations (ambiente_producao.mjs), em PostgreSQL
// embutido (PGlite). Nada aqui toca o Supabase real.
// Diretriz 2.3 do BACKLOG: tudo roda com `set role authenticated` (RLS
// valendo) e permissões efetivas, nunca só como superusuário.
//
//   npm i --no-save @electric-sql/pglite
//   node --test --test-concurrency=1 supabase/tests/0089_sobras_por_entrada.test.mjs

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN, OPERACIONAL, como, fabricaDeBancos, fecharBancos, valor } from './ambiente_producao.mjs';

after(fecharBancos);

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const P = { baguete: id(301), sonho: id(302) };
const R = { baguete: id(401), sonho: id(402) };
const U = id(0xf3); // operacional com exceções individuais por teste
const HOJE = '2026-12-26';

const SEED = `
  insert into public.produtos (id, nome, unidade_medida, ativo) values
    ('${P.baguete}','PÃO BAGUETE','UN',true),('${P.sonho}','SONHO','UN',true);
  insert into public.receitas (id, nome, ativo, catalogo_produto_id, controlado_producao, controlar_expositor, prazo_expositor_dias) values
    ('${R.baguete}','PÃO BAGUETE',true,'${P.baguete}',true,true,1),
    ('${R.sonho}','SONHO',true,'${P.sonho}',true,true,1);
  insert into auth.users (id, email) values ('${U}','u3@t.invalid');
  insert into public.usuarios (id, nome, email, perfil, ativo) values ('${U}','U3','u3@t.invalid','operacional',true);
`;

const fabrica = fabricaDeBancos();

async function comoUsuario(db, uid, hoje, fn) {
  await como(db, uid, { hoje });
  await db.exec(uid ? 'set role authenticated' : 'set role anon');
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

const estadoDe = (db, rid, hoje) => valor(db, 'select public.producao_estado_produto($1, $2::date)', [rid, hoje]);

// itens sem `estado` recebem o estado atual (como a tela recém-carregada).
async function op(db, uid, hoje, turno, itens) {
  return comoUsuario(db, uid, hoje, async () => {
    const comEstado = [];
    for (const it of itens) comEstado.push('estado' in it ? it : { estado: await estadoDe(db, it.receita_id, hoje), ...it });
    const r = await db.query('select public.registrar_operacoes_producao($1, $2::jsonb) as r', [turno, JSON.stringify(comEstado)]);
    return r.rows[0].r;
  });
}

function errosDe(e) {
  const m = /OPERACOES_PRODUCAO_INVALIDAS:(.*)$/s.exec(e.message);
  return m ? JSON.parse(m[1]) : null;
}
async function falha(promessa) {
  try {
    await promessa;
  } catch (e) {
    return e;
  }
  assert.fail('deveria ter falhado');
}
async function negar(db, ...perms) {
  for (const p of perms) await db.query("insert into public.usuario_permissoes (usuario_id, permissao, efeito) values ($1, $2, 'nega')", [U, p]);
}

const regs = (db) =>
  db.query('select *, data::text as d from public.producao_registros where receita_id = $1 order by data, turno', [R.baguete]).then((x) => x.rows);
const regDe = async (db, d, t) => (await regs(db)).find((r) => r.d === d && r.turno === t);
const lotesDe = (db, registroId) =>
  db
    .query('select *, data_entrada::text as entrada from public.producao_expositor_lotes where producao_registro_id = $1 order by data_entrada, criado_em', [registroId])
    .then((x) => x.rows);
const retrato = async (db) => ({
  regs: (await db.query('select id, status, quantidade_produzida, quantidade_vendida, sobra_total, atualizado_em from public.producao_registros order by id')).rows,
  lotes: (await db.query('select id, quantidade_enviada, quantidade_retirada, concluido_em, data_entrada from public.producao_expositor_lotes order by id')).rows,
  auditoria: await valor(db, 'select count(*)::int from public.logs_auditoria'),
});
const sobrasEntrada = (lote, sobras) => ({ receita_id: R.baguete, sobras_entradas: [{ lote_id: lote.id, sobras }] });

// Cenário real de 26/12/2026: PÃO BAGUETE com 4 produções abertas e
// integralmente expostas (33 unidades): 17/12 manhã 6, 20/12 manhã 14
// (duas entradas: 8 em 20/12 e 6 em 21/12), 21/12 tarde 7, 23/12 manhã 6.
async function banco33() {
  const db = await fabrica();
  await db.exec(SEED);
  await op(db, OPERACIONAL, '2026-12-17', 'manha', [{ receita_id: R.baguete, producao: 6 }]);
  await op(db, OPERACIONAL, '2026-12-20', 'manha', [{ receita_id: R.baguete, producao: 14, expor: false }]);
  const r20 = await regDe(db, '2026-12-20', 'manha');
  await op(db, OPERACIONAL, '2026-12-20', 'manha', [{ receita_id: R.baguete, expor_pendente: 8, expor_registro_id: r20.id }]);
  await op(db, OPERACIONAL, '2026-12-21', 'manha', [{ receita_id: R.baguete, expor_pendente: 6, expor_registro_id: r20.id }]);
  await op(db, OPERACIONAL, '2026-12-21', 'tarde', [{ receita_id: R.baguete, producao: 7 }]);
  await op(db, OPERACIONAL, '2026-12-23', 'manha', [{ receita_id: R.baguete, producao: 6 }]);
  return db;
}

// ===================================================================== cenário real

test('E1 (cenário real): encerra só a produção de 17/12 com zero sobras; as outras 27 unidades e 4 entradas não mudam', async () => {
  const db = await banco33();
  const r17 = await regDe(db, '2026-12-17', 'manha');
  const [l17] = await lotesDe(db, r17.id);
  assert.equal(await valor(db, 'select sum(quantidade_enviada)::int from public.producao_expositor_lotes where concluido_em is null'), 33);
  const antes = await retrato(db);

  const res = await op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(l17, 0)]);
  const it = res.itens[0];
  assert.deepEqual(it.sobras_entradas.map((e) => [e.lote_id, e.sobras, e.venda_estimada]), [[l17.id, 0, 6]]);
  assert.deepEqual(it.turnos_consolidados, [r17.id]);

  const depois = await retrato(db);
  const r = (await regDe(db, '2026-12-17', 'manha'));
  assert.equal(r.status, 'fechado');
  assert.equal(r.quantidade_vendida, 6);
  assert.equal(r.sobra_total, 0);
  // Nenhuma outra produção ou entrada mudou (inclusive atualizado_em).
  assert.deepEqual(depois.regs.filter((x) => x.id !== r17.id), antes.regs.filter((x) => x.id !== r17.id));
  assert.deepEqual(depois.lotes.filter((x) => x.id !== l17.id), antes.lotes.filter((x) => x.id !== l17.id));
  assert.equal(await valor(db, 'select sum(quantidade_enviada)::int from public.producao_expositor_lotes where concluido_em is null'), 27);
  assert.equal(await valor(db, 'select count(*)::int from public.producao_expositor_lotes where concluido_em is null'), 4);
  // Data de entrada preservada; auditoria com as datas e a data efetiva.
  assert.equal((await lotesDe(db, r17.id))[0].entrada, '2026-12-17');
  const aud = (await db.query("select acao, valor_novo, usuario_id from public.logs_auditoria where registro_id = $1 and acao in ('registrou_sobras_entrada', 'fechou') order by data_hora", [r17.id])).rows;
  assert.equal(aud.length, 2);
  assert.match(aud[0].valor_novo, /^0 sobra\(s\) de 6 enviada\(s\), venda estimada 6; entrada de 2026-12-17 \(retirar ate 2026-12-18\) do turno 2026-12-17 manha.*; retirada real: nao informada; lancamento efetivo em 2026-12-26 \(por entrada\)$/);
  assert.equal(it.sobras_entradas[0].data_retirada, null, 'sem data real informada: nada é presumido');
  assert.match(aud[1].valor_novo, /vendida=6, sobra_total=0 .*sobras por entrada/);
  assert.equal(aud[0].usuario_id, OPERACIONAL);
  assert.equal(await valor(db, 'select count(*)::int from public.producao_registros'), 4, 'nenhuma produção criada');
});

test('E2: duas entradas no mesmo turno -- cada uma encerra sem mexer na outra; o turno só encerra com a última', async () => {
  const db = await banco33();
  const r20 = await regDe(db, '2026-12-20', 'manha');
  const [a, b] = await lotesDe(db, r20.id);
  assert.deepEqual([a.quantidade_enviada, b.quantidade_enviada], [8, 6]);

  const res1 = await op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(b, 2)]);
  assert.deepEqual(res1.itens[0].turnos_consolidados, []);
  const [a1, b1] = await lotesDe(db, r20.id);
  assert.equal(a1.concluido_em, null, 'a outra entrada continua no expositor');
  assert.equal(b1.quantidade_retirada, 2);
  assert.equal((await regDe(db, '2026-12-20', 'manha')).status, 'aberto');

  const res2 = await op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(a, 1)]);
  assert.deepEqual(res2.itens[0].turnos_consolidados, [r20.id]);
  const r = await regDe(db, '2026-12-20', 'manha');
  assert.deepEqual([r.status, r.sobra_total, r.quantidade_vendida], ['fechado', 3, 11]);
  // 17/12, 21/12 e 23/12 continuam abertos e expostos.
  for (const [d, t] of [['2026-12-17', 'manha'], ['2026-12-21', 'tarde'], ['2026-12-23', 'manha']]) assert.equal((await regDe(db, d, t)).status, 'aberto');
});

test('E3: exposição parcial -- encerrar a entrada não encerra o turno enquanto houver produção não exposta', async () => {
  const db = await fabrica();
  await db.exec(SEED);
  await op(db, OPERACIONAL, '2026-12-24', 'tarde', [{ receita_id: R.baguete, producao: 10, expor: false }]);
  const reg = await regDe(db, '2026-12-24', 'tarde');
  await op(db, OPERACIONAL, '2026-12-24', 'tarde', [{ receita_id: R.baguete, expor_pendente: 7, expor_registro_id: reg.id }]);
  const [l1] = await lotesDe(db, reg.id);
  const res = await op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(l1, 1)]);
  assert.deepEqual(res.itens[0].turnos_consolidados, []);
  assert.equal((await regDe(db, '2026-12-24', 'tarde')).status, 'aberto', '3 ainda não expostas');
  // Regularização retroativa do restante (entrada em 25/12) e sobras dele.
  await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 3, expor_registro_id: reg.id, data_entrada: '2026-12-25' }]);
  const l2 = (await lotesDe(db, reg.id)).find((l) => !l.concluido_em);
  assert.equal(l2.entrada, '2026-12-25');
  const res2 = await op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(l2, 0)]);
  assert.deepEqual(res2.itens[0].turnos_consolidados, [reg.id]);
  const r = await regDe(db, '2026-12-24', 'tarde');
  assert.deepEqual([r.status, r.sobra_total, r.quantidade_vendida, r.d, r.turno], ['fechado', 1, 9, '2026-12-24', 'tarde'], 'data e turno de origem preservados');
});

// ===================================================================== validações

test('E4: validações -- vazio não é zero, limites, entrada encerrada/de outro produto/repetida, combinação; nada é gravado', async () => {
  const db = await banco33();
  const r17 = await regDe(db, '2026-12-17', 'manha');
  const [l17] = await lotesDe(db, r17.id);
  await op(db, OPERACIONAL, '2026-12-25', 'manha', [{ receita_id: R.sonho, producao: 5 }]);
  const lSonho = (await db.query('select l.* from public.producao_expositor_lotes l join public.producao_registros r on r.id = l.producao_registro_id where r.receita_id = $1', [R.sonho])).rows[0];
  const antes = await retrato(db);
  const casos = [
    [{ receita_id: R.baguete, sobras_entradas: [{ lote_id: l17.id, sobras: null }] }, /campo vazio não encerra/],
    [{ receita_id: R.baguete, sobras_entradas: [{ lote_id: l17.id }] }, /campo vazio não encerra/],
    [{ receita_id: R.baguete, sobras_entradas: [{ lote_id: l17.id, sobras: 7 }] }, /entre 0 e o enviado \(6\)/],
    [{ receita_id: R.baguete, sobras_entradas: [{ lote_id: l17.id, sobras: -1 }] }, /entre 0 e o enviado/],
    [{ receita_id: R.baguete, sobras_entradas: [{ lote_id: lSonho.id, sobras: 0 }] }, /não é deste produto/],
    [{ receita_id: R.baguete, sobras_entradas: [{ lote_id: l17.id, sobras: 0 }, { lote_id: l17.id, sobras: 0 }] }, /duas vezes/],
    [{ receita_id: R.baguete, sobras_entradas: [] }, /Informe as entradas/],
    [{ receita_id: R.baguete, sobras: 0, sobras_entradas: [{ lote_id: l17.id, sobras: 0 }] }, /gravadas sozinhas/],
    [{ receita_id: R.baguete, producao: 3, sobras_entradas: [{ lote_id: l17.id, sobras: 0 }] }, /gravadas sozinhas/],
  ];
  for (const [item, msg] of casos) {
    const e = await falha(op(db, OPERACIONAL, HOJE, 'manha', [item]));
    assert.match(errosDe(e).map((x) => x.mensagem).join(' '), msg, JSON.stringify(item));
  }
  assert.deepEqual(await retrato(db), antes, 'nada gravado');
  // Entrada já encerrada.
  await op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(l17, 0)]);
  const e = await falha(op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(l17, 0)]));
  assert.match(errosDe(e)[0].mensagem, /já foi encerrada/);
});

test('E5: concorrência -- tela desatualizada ou clique repetido não grava; uma falha desfaz o lote inteiro', async () => {
  const db = await banco33();
  const r17 = await regDe(db, '2026-12-17', 'manha');
  const r23 = await regDe(db, '2026-12-23', 'manha');
  const [l17] = await lotesDe(db, r17.id);
  const [l23] = await lotesDe(db, r23.id);
  const estadoTela = await estadoDe(db, R.baguete, HOJE);
  await op(db, OPERACIONAL, HOJE, 'manha', [{ ...sobrasEntrada(l17, 0), estado: estadoTela }]);
  const antes = await retrato(db);
  const e1 = await falha(op(db, OPERACIONAL, HOJE, 'manha', [{ ...sobrasEntrada(l23, 1), estado: estadoTela }]));
  assert.equal(errosDe(e1)[0].codigo, 'concorrencia');
  const e2 = await falha(op(db, OPERACIONAL, HOJE, 'manha', [{ ...sobrasEntrada(l23, 1), estado: null }]));
  assert.equal(errosDe(e2)[0].codigo, 'concorrencia');
  // Duas entradas numa gravação, a segunda inválida: nada é gravado.
  const e3 = await falha(op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, sobras_entradas: [{ lote_id: l23.id, sobras: 1 }, { lote_id: l17.id, sobras: 0 }] }]));
  assert.match(errosDe(e3)[0].mensagem, /já foi encerrada/);
  assert.deepEqual(await retrato(db), antes);
});

// ===================================================================== permissões (RLS)

test('E6: permissões -- sem producao.editar, sem operar ou sem ver expositores: recusa clara, nunca sucesso sem gravar', async () => {
  for (const perm of ['producao.editar', 'producao_expositores.operar', 'producao_expositores.visualizar']) {
    const db = await banco33();
    const [l17] = await lotesDe(db, (await regDe(db, '2026-12-17', 'manha')).id);
    await negar(db, perm);
    const antes = await retrato(db);
    const e = await falha(op(db, U, HOJE, 'manha', [sobrasEntrada(l17, 0)]));
    const erros = errosDe(e);
    assert.ok(erros, `${perm}: erro em lista (${e.message})`);
    assert.ok(erros.some((x) => x.codigo === 'permissao'), `${perm}: ${JSON.stringify(erros)}`);
    assert.deepEqual(await retrato(db), antes, `${perm}: nada gravado`);
  }
  const db = await banco33();
  const [l17] = await lotesDe(db, (await regDe(db, '2026-12-17', 'manha')).id);
  // Com as permissões padrão do perfil operacional e como administrador, grava.
  await op(db, U, HOJE, 'manha', [sobrasEntrada(l17, 0)]);
  const [l23] = await lotesDe(db, (await regDe(db, '2026-12-23', 'manha')).id);
  await op(db, ADMIN, HOJE, 'manha', [sobrasEntrada(l23, 2)]);
  assert.equal(await valor(db, 'select count(*)::int from public.producao_expositor_lotes where concluido_em is not null'), 2);
  // Sem login: recusado.
  const estado = await estadoDe(db, R.baguete, HOJE);
  const e = await falha(comoUsuario(db, null, HOJE, () => db.query('select public.registrar_operacoes_producao($1, $2::jsonb)', ['manha', JSON.stringify([{ ...sobrasEntrada(l17, 0), estado }])])));
  assert.equal(e.code, '42501');
});

// ===================================================================== regressão

test('E7: regressão -- as sobras consolidadas do produto continuam pelo PEPS sobre as entradas que restaram', async () => {
  const db = await banco33();
  const r17 = await regDe(db, '2026-12-17', 'manha');
  const [l17] = await lotesDe(db, r17.id);
  await op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(l17, 0)]);
  // Sobras do produto (lista da tela Hoje): 5 -- ficam nas entradas mais novas.
  const res = await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, sobras: 5 }]);
  const dist = res.itens[0].distribuicao;
  assert.equal(dist.length, 4, 'as 4 entradas que restaram');
  assert.equal(dist.reduce((s, d) => s + d.sobras, 0), 5);
  const r23 = await regDe(db, '2026-12-23', 'manha');
  const [l23] = await lotesDe(db, r23.id);
  assert.equal(l23.quantidade_retirada, 5, 'PEPS: as sobras ficam na entrada mais nova');
  assert.equal(res.itens[0].turnos_consolidados.length, 3);
  for (const [d, t, sobra] of [['2026-12-20', 'manha', 0], ['2026-12-21', 'tarde', 0], ['2026-12-23', 'manha', 5]]) {
    const r = await regDe(db, d, t);
    assert.deepEqual([r.status, r.sobra_total], ['fechado', sobra], `${d} ${t}`);
  }
  assert.equal((await regDe(db, '2026-12-17', 'manha')).sobra_total, 0, 'o já encerrado não muda');
});

// ===================================================================== Bloco 3

test('Bloco 3: PRE sem FALHA (na 0088); 0089 aplica; POS sem FALHA com retrato idêntico; reversão volta à 0088', async () => {
  const { readFileSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const ler = (p) => readFileSync(join(raiz, p), 'utf8');
  const D = 'docs/operacoes-producao-produtos/sobras-por-entrada-0089/';
  const PRE = ler(D + '01_0089_PRE_auditoria.sql');
  const POS = ler(D + '03_0089_POS_auditoria.sql');
  const REV = ler(D + '04_0089_REVERTER_somente_contingencia.sql');
  const MIG = ler('supabase/migrations/0089_sobras_por_entrada.sql');

  const db = await fabricaDeBancos({ ate: '0088' })();
  await db.exec(SEED);
  await op(db, OPERACIONAL, '2026-12-17', 'manha', [{ receita_id: R.baguete, producao: 6 }]);
  await op(db, OPERACIONAL, '2026-12-21', 'tarde', [{ receita_id: R.baguete, producao: 7, expor: false }]);
  const linhas = async (sql) => (await db.query(sql)).rows;
  const pre = await linhas(PRE);
  assert.deepEqual(pre.filter((r) => r.status === 'FALHA'), [], 'PRE sem FALHA');
  assert.match(pre.find((r) => r.ordem === 5).detalhe, /17\/12 manha aberto 6\/6: 17\/12 6 aberta \| 21\/12 tarde aberto 7\/0: sem entradas/);
  const CORPO = "select md5(replace(prosrc, chr(13), '')) from pg_proc where proname = 'registrar_operacoes_producao'";
  const corpo0088 = await valor(db, CORPO);

  assert.equal(pre.find((r) => r.ordem === 6).detalhe, '0', 'PRE linha 6: nenhum turno fechado com entrada aberta');
  await db.exec(MIG);
  const pos = await linhas(POS);
  assert.deepEqual(pos.filter((r) => r.status === 'FALHA'), [], 'POS sem FALHA');
  for (const o of [3, 4]) assert.equal(pos.find((r) => r.ordem === o).detalhe, pre.find((r) => r.ordem === o).detalhe, `linha ${o} idêntica`);
  assert.deepEqual((await linhas(PRE)).filter((r) => r.status === 'FALHA').map((r) => r.ordem), [2], 'depois da 0089 a PRE acusa que já foi aplicada');

  await db.exec(REV);
  assert.equal(await valor(db, CORPO), corpo0088, 'reversão recria a função como na 0088');
  assert.equal(await valor(db, "select count(*)::int from pg_trigger where tgname = 'producao_registros_fechar_sem_entrada_aberta_trigger'"), 0, 'reversão remove a trava');
  assert.equal(await valor(db, "select count(*)::int from pg_proc where proname = 'producao_registros_fechar_sem_entrada_aberta'"), 0);
  assert.deepEqual((await linhas(PRE)).filter((r) => r.status === 'FALHA'), [], 'depois da reversão, a PRE volta a passar');
});

// ===================================================================== revisão final (26/12)

test('E8: data REAL da retirada (opcional) só na auditoria, separada do lançamento; inválida é recusada sem gravar', async () => {
  const db = await banco33();
  const r17 = await regDe(db, '2026-12-17', 'manha');
  const [l17] = await lotesDe(db, r17.id);
  const antes = await retrato(db);
  for (const [data, msg] of [['2026-12-16', /entre a entrada \(17\/12\) e hoje \(26\/12\)/], ['2026-12-27', /entre a entrada/], ['2026-13-40', /inválida/], ['ontem', /inválida/]]) {
    const e = await falha(op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, sobras_entradas: [{ lote_id: l17.id, sobras: 0, data_retirada: data }] }]));
    assert.match(errosDe(e).map((x) => x.mensagem).join(' '), msg, data);
  }
  assert.deepEqual(await retrato(db), antes, 'nada gravado');
  const res = await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, sobras_entradas: [{ lote_id: l17.id, sobras: 1, data_retirada: '2026-12-18' }] }]);
  assert.equal(res.itens[0].sobras_entradas[0].data_retirada, '2026-12-18');
  const aud = await valor(db, "select valor_novo from public.logs_auditoria where acao = 'registrou_sobras_entrada' and registro_id = $1", [r17.id]);
  assert.match(aud, /retirada real: 2026-12-18; lancamento efetivo em 2026-12-26 \(por entrada\)$/);
  const [l] = await lotesDe(db, r17.id);
  assert.equal(l.entrada, '2026-12-17', 'data de entrada preservada');
  // Vazio ('') também é "não informada".
  const [l23] = await lotesDe(db, (await regDe(db, '2026-12-23', 'manha')).id);
  const r2 = await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, sobras_entradas: [{ lote_id: l23.id, sobras: 0, data_retirada: '' }] }]);
  assert.equal(r2.itens[0].sobras_entradas[0].data_retirada, null);
});

test('E9: trava -- turno com entrada aberta não fecha por nenhum caminho (sem ver o expositor, administrador, corrigir e fechar)', async () => {
  const db = await banco33();
  const r17 = await regDe(db, '2026-12-17', 'manha');
  const fechar = (uid) =>
    comoUsuario(db, uid, HOJE, () =>
      db.query("update public.producao_registros set status = 'fechado', quantidade_vendida = 6, sobra_total = 0 where id = $1 returning id", [r17.id]));
  // Quem não vê o expositor enxerga zero entradas abertas (RLS) ...
  await negar(db, 'producao_expositores.visualizar');
  assert.equal(await comoUsuario(db, U, HOJE, () => valor(db, 'select count(*)::int from public.producao_expositor_lotes where producao_registro_id = $1', [r17.id])), 0);
  const antes = await retrato(db);
  // ... mas o banco recusa fechar o turno.
  for (const uid of [U, OPERACIONAL, ADMIN]) {
    const e = await falha(fechar(uid));
    assert.match(e.message, /TURNO_COM_ENTRADA_ABERTA: o turno de 17\/12 \(manha\) ainda tem 1 entrada\(s\) aberta\(s\)/, uid);
  }
  assert.deepEqual(await retrato(db), antes, 'nada gravado');
  // Depois das sobras da entrada, o turno é consolidado pela central (mesma transação).
  const [l17] = await lotesDe(db, r17.id);
  await op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(l17, 0)]);
  assert.equal((await regDe(db, '2026-12-17', 'manha')).status, 'fechado');
  // Reaberto com entrada aberta: "Corrigir e fechar" também é recusado.
  const r23 = await regDe(db, '2026-12-23', 'manha');
  // (situação de dado: reaberto com entrada aberta -- montada sem gatilhos)
  await db.exec('set session_replication_role = replica');
  await db.query("update public.producao_registros set status = 'reaberto' where id = $1", [r23.id]);
  await db.exec('set session_replication_role = origin');
  const e = await falha(comoUsuario(db, ADMIN, HOJE, () => db.query("update public.producao_registros set status = 'fechado', quantidade_vendida = 6, sobra_total = 0 where id = $1", [r23.id])));
  assert.match(e.message, /TURNO_COM_ENTRADA_ABERTA/);
});

test('E10: trava não afeta turno sem entrada aberta, produto sem expositor nem correção de turno já fechado (legado)', async () => {
  const db = await fabrica();
  await db.exec(SEED);
  await db.exec(`insert into public.produtos (id, nome, unidade_medida, ativo) values ('${id(303)}','PÃO DE FORMA','UN',true);
    insert into public.receitas (id, nome, ativo, catalogo_produto_id, controlado_producao, controlar_expositor) values ('${id(403)}','PÃO DE FORMA',true,'${id(303)}',true,false)`);
  // Sem expositor: fechar turno direto continua permitido.
  await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: id(403), producao: 10 }]);
  const rf = (await db.query('select id from public.producao_registros where receita_id = $1', [id(403)])).rows[0];
  await comoUsuario(db, OPERACIONAL, HOJE, () => db.query("update public.producao_registros set status = 'fechado', quantidade_vendida = 10, sobra_total = 0 where id = $1", [rf.id]));
  // Expositor com as entradas encerradas: "Encerrar sem expor o restante" continua permitido.
  await op(db, OPERACIONAL, '2026-12-24', 'tarde', [{ receita_id: R.baguete, producao: 10, expor: false }]);
  const reg = await regDe(db, '2026-12-24', 'tarde');
  await op(db, OPERACIONAL, '2026-12-24', 'tarde', [{ receita_id: R.baguete, expor_pendente: 4, expor_registro_id: reg.id }]);
  const [l] = await lotesDe(db, reg.id);
  await op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(l, 1)]);
  await comoUsuario(db, OPERACIONAL, HOJE, () => db.query("update public.producao_registros set status = 'fechado', quantidade_vendida = 9, sobra_total = 1 where id = $1", [reg.id]));
  assert.equal((await regDe(db, '2026-12-24', 'tarde')).status, 'fechado');
  // Legado: turno já fechado com entrada aberta (dado antigo) -- correções continuam possíveis.
  await op(db, OPERACIONAL, '2026-12-25', 'manha', [{ receita_id: R.baguete, producao: 5 }]);
  const leg = await regDe(db, '2026-12-25', 'manha');
  await db.exec('set session_replication_role = replica');
  await db.query("update public.producao_registros set status = 'fechado', quantidade_vendida = 5, sobra_total = 0 where id = $1", [leg.id]);
  await db.exec('set session_replication_role = origin');
  await comoUsuario(db, ADMIN, HOJE, () => db.query('update public.producao_registros set quantidade_vendida = 4, sobra_total = 1 where id = $1', [leg.id]));
  assert.equal((await regDe(db, '2026-12-25', 'manha')).sobra_total, 1);
});

// ===================================================================== legado (PRE linha 6)
// Turnos já fechados com entrada ainda aberta, anteriores ao Ciclo 1 (na PRE
// real: 17 turnos entre 11/12 e 15/12). Dados fictícios equivalentes, montados
// como já existentes (sem os gatilhos, como o legado nasceu).
async function bancoLegado() {
  const db = await fabrica();
  await db.exec(SEED);
  // A: 12/12 manhã, 10 produzidos, fechado com 7 vendidas / 3 sobras (2 aproveitáveis, 1 perda); 1 entrada aberta de 10.
  await op(db, OPERACIONAL, '2026-12-12', 'manha', [{ receita_id: R.baguete, producao: 10 }]);
  // B: 15/12 tarde, 12 produzidos, fechado com 12 vendidas / 0 sobras; 2 entradas abertas (8 + 4).
  await op(db, OPERACIONAL, '2026-12-15', 'tarde', [{ receita_id: R.baguete, producao: 12, expor: false }]);
  const b = await regDe(db, '2026-12-15', 'tarde');
  await op(db, OPERACIONAL, '2026-12-15', 'tarde', [{ receita_id: R.baguete, expor_pendente: 8, expor_registro_id: b.id }]);
  await op(db, OPERACIONAL, '2026-12-15', 'tarde', [{ receita_id: R.baguete, expor_pendente: 4, expor_registro_id: b.id }]);
  // C: produção atual (24/12 manhã, 5 expostos), aberta -- não pode ser tocada.
  await op(db, OPERACIONAL, '2026-12-24', 'manha', [{ receita_id: R.baguete, producao: 5 }]);
  const a = await regDe(db, '2026-12-12', 'manha');
  await db.exec('set session_replication_role = replica');
  await db.query("update public.producao_registros set status = 'fechado', quantidade_vendida = 7, sobra_total = 3, sobra_aproveitavel = 2, perda_descarte = 1 where id = $1", [a.id]);
  await db.query("update public.producao_registros set status = 'fechado', quantidade_vendida = 12, sobra_total = 0 where id = $1", [b.id]);
  await db.exec('set session_replication_role = origin');
  return db;
}
const linhaReg = (db, rid) => db.query('select * from public.producao_registros where id = $1', [rid]).then((x) => x.rows[0]);

test('E11 (legado): entrada aberta de turno já fechado encerra pela mesma operação; o turno não muda (vendidas, sobras, classificação)', async () => {
  const db = await bancoLegado();
  const a = await regDe(db, '2026-12-12', 'manha');
  const b = await regDe(db, '2026-12-15', 'tarde');
  const c = await regDe(db, '2026-12-24', 'manha');
  const [la] = await lotesDe(db, a.id);
  const [lb1, lb2] = await lotesDe(db, b.id);
  const antesA = await linhaReg(db, a.id);
  const antesB = await linhaReg(db, b.id);
  const antesC = await linhaReg(db, c.id);
  const nRegs = (await regs(db)).length;

  // Divergência: o turno A registrou 3 sobras; o expositor informa 5.
  const r = await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, sobras_entradas: [{ lote_id: la.id, sobras: 5, data_retirada: '2026-12-13' }] }]);
  const it = r.itens[0];
  assert.equal(it.sobras_entradas[0].turno_ja_encerrado, true);
  assert.deepEqual(it.turnos_consolidados, []);
  assert.equal(r.turnos_consolidados, 0);
  assert.deepEqual(await linhaReg(db, a.id), antesA, 'turno A intacto, inclusive atualizado_em e classificação');
  const [la2] = await lotesDe(db, a.id);
  assert.equal(la2.quantidade_retirada, 5);
  assert.ok(la2.concluido_em);
  const aud = await db.query('select acao, valor_novo from public.logs_auditoria where registro_id = $1', [a.id]);
  assert.ok(aud.rows.some((x) => x.acao === 'registrou_sobras_entrada' && /retirada real: 2026-12-13; lancamento efetivo em 2026-12-26/.test(x.valor_novo)));
  assert.ok(!aud.rows.some((x) => x.acao === 'fechou'), 'nenhuma consolidação do turno legado');

  // Turno B com duas entradas: cada uma encerra sozinha; o turno continua igual.
  await op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(lb1, 0)]);
  assert.equal((await lotesDe(db, b.id))[1].concluido_em, null, 'a outra entrada de B continua aberta');
  await op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(lb2, 1)]);
  assert.deepEqual(await linhaReg(db, b.id), antesB);
  // Nada mais mudou: produção atual C, nenhuma produção nova.
  assert.deepEqual(await linhaReg(db, c.id), antesC);
  assert.equal((await lotesDe(db, c.id))[0].concluido_em, null);
  assert.equal((await regs(db)).length, nRegs);
  // Repetir a mesma entrada (clique repetido / tela velha) é recusado sem gravar.
  const antes = await retrato(db);
  await falha(op(db, OPERACIONAL, HOJE, 'manha', [sobrasEntrada(la, 5)]));
  assert.deepEqual(await retrato(db), antes);
});

test('E12 (legado): correções do turno seguem livres; sem ver o expositor não regulariza; PEPS consolidado encerra legado com o resto', async () => {
  const db = await bancoLegado();
  const a = await regDe(db, '2026-12-12', 'manha');
  const b = await regDe(db, '2026-12-15', 'tarde');
  const [la] = await lotesDe(db, a.id);

  // Sem producao_expositores.visualizar: não vê as entradas e não regulariza.
  await negar(db, 'producao_expositores.visualizar');
  const vistas = await comoUsuario(db, U, HOJE, () => valor(db, 'select count(*)::int from public.producao_expositor_lotes'));
  assert.equal(vistas, 0);
  const antes = await retrato(db);
  const e = await falha(op(db, U, HOJE, 'manha', [sobrasEntrada(la, 3)]));
  assert.ok(errosDe(e)?.some((x) => x.codigo === 'permissao'), e.message);
  assert.deepEqual(await retrato(db), antes, 'nada gravado');

  // Correção do turno legado com a entrada ainda aberta (fechado -> fechado): permitida.
  await comoUsuario(db, ADMIN, HOJE, () => db.query('update public.producao_registros set quantidade_vendida = 5, sobra_total = 5, sobra_aproveitavel = 3, perda_descarte = 2 where id = $1', [a.id]));
  assert.equal((await linhaReg(db, a.id)).sobra_total, 5);
  // Reabrir com a entrada ainda aberta: reabre, mas só volta a fechar depois de encerrar a entrada.
  await comoUsuario(db, ADMIN, HOJE, () => db.query("select public.reabrir_producao_registro($1, 'teste legado')", [a.id]));
  const bloq = await falha(comoUsuario(db, ADMIN, HOJE, () => db.query("update public.producao_registros set status = 'fechado' where id = $1", [a.id])));
  assert.match(bloq.message, /TURNO_COM_ENTRADA_ABERTA/);

  // PEPS consolidado (preexistente, 0087): as sobras vão às entradas mais novas;
  // as entradas legadas restantes encerram com o resto (aqui, 0) e os turnos
  // legados fechados não mudam.
  const antesB = await linhaReg(db, b.id);
  const r = await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, sobras: 2 }]);
  const dist = r.itens[0].distribuicao;
  assert.equal(dist.length, 4);
  assert.equal(dist[0].sobras, 2, 'a entrada mais nova (24/12) recebe as sobras');
  assert.ok(dist.slice(1).every((d) => d.sobras === 0), 'as legadas encerram com 0');
  assert.deepEqual(await linhaReg(db, b.id), antesB);
  // O turno A estava reaberto: com a entrada encerrada, a consolidação o fecha pelas sobras das entradas (0).
  const a2 = await linhaReg(db, a.id);
  assert.equal(a2.status, 'fechado');
  assert.equal(a2.sobra_total, 0);
});

test('E13 (legado): "Corrigir produção" (editar_producao_registro reabre e fecha na mesma operação) segue possível; reaberto antes continua barrado', async () => {
  const db = await bancoLegado();
  const a = await regDe(db, '2026-12-12', 'manha');
  const b = await regDe(db, '2026-12-15', 'tarde');
  // Turno legado fechado com entrada aberta: a correção reabre e fecha na mesma transação -- permitida.
  await comoUsuario(db, ADMIN, HOJE, () =>
    db.query("select public.editar_producao_registro($1, 10, 5, 3, 2, 'conferência do legado')", [a.id]));
  const a2 = await linhaReg(db, a.id);
  assert.equal(a2.status, 'fechado');
  assert.equal(a2.sobra_total, 5);
  assert.equal(a2.quantidade_vendida, 5);
  assert.equal(a2.sobra_aproveitavel, 3);
  assert.equal(a2.perda_descarte, 2);
  assert.equal((await lotesDe(db, a.id))[0].concluido_em, null, 'a entrada continua aberta (a correção não a encerra)');
  // Reaberto numa operação anterior: a correção (reaberto -> fechado) continua barrada pela trava.
  await comoUsuario(db, ADMIN, HOJE, () => db.query("select public.reabrir_producao_registro($1, 'teste')", [b.id]));
  const antes = await retrato(db);
  const e = await falha(comoUsuario(db, ADMIN, HOJE, () =>
    db.query("select public.editar_producao_registro($1, 12, 0, null, null, 'tentativa')", [b.id])));
  assert.match(e.message, /TURNO_COM_ENTRADA_ABERTA/);
  assert.deepEqual(await retrato(db), antes, 'nada gravado');
  // Um log "reabriu" antigo não abre a exceção: só o da mesma transação.
  assert.ok(await valor(db, "select count(*)::int from public.logs_auditoria where registro_id = $1 and acao = 'reabriu'", [b.id]) >= 1);
});
