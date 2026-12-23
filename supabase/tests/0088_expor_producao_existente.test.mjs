// Testes da migration 0088 (manutenção corretiva do Ciclo 1: "Expor o que já
// foi produzido") sobre a cadeia REAL de migrations (ambiente_producao.mjs),
// em PostgreSQL embutido (PGlite). Nada aqui toca o Supabase real.
//
// Diferente dos testes da 0087, as operações rodam com `set role
// authenticated`: a RLS vale de verdade (como no Supabase). Foi assim que o
// defeito apareceu -- como superusuário a RLS não é aplicada.
//
//   npm i --no-save @electric-sql/pglite
//   node --test --test-concurrency=1 supabase/tests/0088_expor_producao_existente.test.mjs

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN, OPERACIONAL, GESTAO, como, fabricaDeBancos, fecharBancos, valor } from './ambiente_producao.mjs';

after(fecharBancos);

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const P = { baguete: id(301), sonho: id(302) };
const R = { baguete: id(401), sonho: id(402) };
const U = id(0xf2); // operacional com exceções individuais por teste
const HOJE = '2026-12-22';

const SEED = `
  insert into public.produtos (id, nome, unidade_medida, ativo) values
    ('${P.baguete}','PÃO BAGUETE','UN',true),('${P.sonho}','SONHO','UN',true);
  insert into public.receitas (id, nome, ativo, catalogo_produto_id, controlado_producao, controlar_expositor, prazo_expositor_dias) values
    ('${R.baguete}','PÃO BAGUETE',true,'${P.baguete}',true,true,1),
    ('${R.sonho}','SONHO',true,'${P.sonho}',true,true,1);
  insert into auth.users (id, email) values ('${U}','u@t.invalid');
  insert into public.usuarios (id, nome, email, perfil, ativo) values ('${U}','U','u@t.invalid','operacional',true);
`;

const fabrica = fabricaDeBancos();

// Executa como `uid` com a RLS ligada e volta ao superusuário do teste.
async function comoUsuario(db, uid, hoje, fn) {
  await como(db, uid, { hoje });
  await db.exec(uid ? 'set role authenticated' : 'set role anon');
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

async function op(db, uid, hoje, turno, itens) {
  return comoUsuario(db, uid, hoje, async () => {
    const comEstado = [];
    for (const it of itens) comEstado.push({ estado: await valor(db, 'select public.producao_estado_produto($1, $2::date)', [it.receita_id, hoje]), ...it });
    const r = await db.query('select public.registrar_operacoes_producao($1, $2::jsonb) as r', [turno, JSON.stringify(comEstado)]);
    return r.rows[0].r;
  });
}

// Cenário obrigatório: PÃO BAGUETE produzido e não exposto
// 17/12 manhã 6, 18/12 tarde 5, 21/12 tarde 7 (registrado pela funcionária).
async function bancoBaguete() {
  const db = await fabrica();
  await db.exec(SEED);
  for (const [d, t, q] of [['2026-12-17', 'manha', 6], ['2026-12-18', 'tarde', 5], ['2026-12-21', 'tarde', 7]]) {
    await op(db, OPERACIONAL, d, t, [{ receita_id: R.baguete, producao: q, expor: false }]);
  }
  return db;
}

const regs = (db, r = R.baguete) =>
  db.query('select *, data::text as d from public.producao_registros where receita_id = $1 order by data, turno', [r]).then((x) => x.rows);
const lotes = (db, r = R.baguete) =>
  db
    .query(
      `select l.*, l.data_entrada::text as entrada, l.data_prevista_retirada::text as prevista, p.data::text as d, p.turno
       from public.producao_expositor_lotes l join public.producao_registros p on p.id = l.producao_registro_id
       where p.receita_id = $1 order by p.data, p.turno, l.criado_em`,
      [r]
    )
    .then((x) => x.rows);
const regDe = async (db, d, t) => (await regs(db)).find((r) => r.d === d && r.turno === t);
const retrato = async (db) => ({
  regs: await valor(db, 'select count(*)::int from public.producao_registros'),
  produzida: await valor(db, 'select coalesce(sum(quantidade_produzida),0)::int from public.producao_registros'),
  lotes: await valor(db, 'select count(*)::int from public.producao_expositor_lotes'),
  auditoria: await valor(db, 'select count(*)::int from public.logs_auditoria'),
});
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

// ===================================================================== Baguete

test('B1 (cenário obrigatório): regularização retroativa da Baguete -- 17/12 e 18/12 expostas nas datas reais e vendidas sem sobras; 21/12 intacta', async () => {
  const db = await bancoBaguete();
  const antes21 = await regDe(db, '2026-12-21', 'tarde');
  const r17 = await regDe(db, '2026-12-17', 'manha');
  const r18 = await regDe(db, '2026-12-18', 'tarde');

  // 1) Expor 6 do turno 17/12 manhã com entrada em 17/12 e 5 de 18/12 tarde com entrada em 18/12.
  const a = await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 6, expor_registro_id: r17.id, data_entrada: '2026-12-17' }]);
  assert.equal(a.itens[0].exposicoes.length, 1);
  await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 5, expor_registro_id: r18.id, data_entrada: '2026-12-18' }]);

  let ls = await lotes(db);
  assert.deepEqual(
    ls.map((l) => [l.d, l.turno, l.quantidade_enviada, l.entrada, l.prevista, l.concluido_em]),
    [
      ['2026-12-17', 'manha', 6, '2026-12-17', '2026-12-18', null],
      ['2026-12-18', 'tarde', 5, '2026-12-18', '2026-12-19', null],
    ],
    'entradas nas datas reais; nada encerrado só por expor'
  );
  for (const r of await regs(db)) assert.equal(r.status, 'aberto', 'expor não encerra nem consolida turno');

  // 2) Sobras confirmadas: zero. Encerra as duas entradas e consolida 17/12 e 18/12.
  const s = await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, sobras: 0 }]);
  assert.equal(s.turnos_consolidados, 2);
  ls = await lotes(db);
  assert.deepEqual(ls.map((l) => [l.quantidade_enviada, l.quantidade_retirada, !!l.concluido_em]), [[6, 0, true], [5, 0, true]]);

  const [f17, f18, f21] = await regs(db);
  assert.deepEqual([f17.d, f17.turno, f17.status, f17.quantidade_produzida, f17.quantidade_vendida, f17.sobra_total], ['2026-12-17', 'manha', 'fechado', 6, 6, 0]);
  assert.deepEqual([f18.d, f18.turno, f18.status, f18.quantidade_produzida, f18.quantidade_vendida, f18.sobra_total], ['2026-12-18', 'tarde', 'fechado', 5, 5, 0]);

  // 21/12 tarde: inalterado (mesma linha, mesmos valores, sem entrada).
  assert.deepEqual(
    [f21.id, f21.status, f21.quantidade_produzida, f21.sobra_total, f21.quantidade_vendida, String(f21.atualizado_em)],
    [antes21.id, 'aberto', 7, null, null, String(antes21.atualizado_em)]
  );
  assert.equal(ls.filter((l) => l.d === '2026-12-21').length, 0);

  // Sem duplicidade: 3 turnos, 18 produzidas.
  assert.equal(await valor(db, 'select count(*)::int from public.producao_registros where receita_id = $1', [R.baguete]), 3);
  assert.equal(await valor(db, 'select sum(quantidade_produzida)::int from public.producao_registros where receita_id = $1', [R.baguete]), 18);

  // Auditoria: uma linha por turno de origem, marcada como retroativa, com quem gravou.
  const aud = await db.query(
    "select registro_id, valor_novo, usuario_id from public.logs_auditoria where entidade = 'producao' and acao = 'expos_producao_existente' order by data_hora"
  );
  assert.deepEqual(aud.rows.map((x) => x.registro_id), [r17.id, r18.id]);
  assert.ok(aud.rows.every((x) => /regularizacao retroativa registrada em 2026-12-22/.test(x.valor_novo)));
  assert.ok(aud.rows.every((x) => x.usuario_id === OPERACIONAL));
  assert.match(aud.rows[0].valor_novo, /6 exposta\(s\) do turno 2026-12-17 manha; entrada no expositor em 2026-12-17/);
  const fechou = await valor(db, "select count(*)::int from public.logs_auditoria where acao = 'fechou'");
  assert.equal(fechou, 2);
});

test('B2 (tela atual, sem escolher origem): 6 informadas saem de 17/12 manhã (PEPS por data e turno), entrada hoje', async () => {
  const db = await bancoBaguete();
  await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 6 }]);
  assert.deepEqual((await lotes(db)).map((l) => [l.d, l.turno, l.quantidade_enviada, l.entrada]), [['2026-12-17', 'manha', 6, HOJE]]);
  // Parcial atravessando turnos: 8 = 5 de 18/12 tarde + 3 de 21/12 tarde.
  const r = await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 8 }]);
  assert.deepEqual(r.itens[0].exposicoes.map((e) => [e.data, e.turno, e.quantidade]), [['2026-12-18', 'tarde', 5], ['2026-12-21', 'tarde', 3]]);
  assert.equal(await valor(db, 'select sum(quantidade_produzida)::int from public.producao_registros'), 18, 'nenhuma produção nova');
});

test('B3: origem escolhida sem data -- sai só daquele turno, entrada hoje; PEPS das sobras continua por data de entrada', async () => {
  const db = await bancoBaguete();
  const r21 = await regDe(db, '2026-12-21', 'tarde');
  await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 4, expor_registro_id: r21.id }]);
  assert.deepEqual((await lotes(db)).map((l) => [l.d, l.turno, l.quantidade_enviada, l.entrada]), [['2026-12-21', 'tarde', 4, HOJE]]);
  // Sobras 1: entrada aberta encerrada; 21/12 não consolida (3 ainda não expostas).
  await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, sobras: 1 }]);
  assert.equal((await regDe(db, '2026-12-21', 'tarde')).status, 'aberto');
});

test('B4: validações -- nada é gravado (nem auditoria) quando origem ou data são inválidas', async () => {
  const db = await bancoBaguete();
  const r17 = await regDe(db, '2026-12-17', 'manha');
  const r21 = await regDe(db, '2026-12-21', 'tarde');
  const antes = await retrato(db);
  const casos = [
    [{ expor_pendente: 6, expor_registro_id: r17.id, data_entrada: '2026-12-16' }, /entre a data da produção \(17\/12\) e hoje \(22\/12\)/],
    [{ expor_pendente: 6, expor_registro_id: r17.id, data_entrada: '2026-12-23' }, /entre a data da produção/],
    [{ expor_pendente: 6, data_entrada: '2026-12-17' }, /escolha o turno de origem/],
    [{ expor_pendente: 7, expor_registro_id: r17.id }, /O turno de 17\/12 \(manhã\) só tem 6/],
    [{ producao: 2, expor: false, expor_registro_id: r21.id }, /só valem para expor/],
  ];
  for (const [it, re] of casos) {
    const e = await falha(op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, ...it }]));
    assert.match(errosDe(e).map((x) => x.mensagem).join(' '), re);
  }
  // Turno de outro produto.
  await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.sonho, producao: 10, expor: false }]);
  const sonho = (await regs(db, R.sonho))[0];
  const e = await falha(op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 1, expor_registro_id: sonho.id }]));
  assert.match(errosDe(e)[0].mensagem, /não é deste produto/);
  const depois = await retrato(db);
  assert.deepEqual({ ...depois, regs: depois.regs - 1, produzida: depois.produzida - 10, auditoria: depois.auditoria - 1 }, antes);
});

test('B5: turno já encerrado não recebe exposição retroativa', async () => {
  const db = await bancoBaguete();
  const r17 = await regDe(db, '2026-12-17', 'manha');
  await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 6, expor_registro_id: r17.id, data_entrada: '2026-12-17' }]);
  await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, sobras: 0 }]);
  const e = await falha(op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 1, expor_registro_id: r17.id }]));
  assert.match(errosDe(e)[0].mensagem, /não está pendente|só tem 0/);
});

// ===================================================================== Permissões (RLS ligada)

test('P1: administrador e operacional expõem; gestão e quem não tem .operar recebem a mensagem da permissão', async () => {
  for (const [uid, ok] of [[ADMIN, true], [OPERACIONAL, true], [GESTAO, false]]) {
    const db = await bancoBaguete();
    if (ok) {
      await op(db, uid, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 6 }]);
      assert.equal((await lotes(db)).length, 1);
    } else {
      const e = await falha(op(db, uid, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 6 }]));
      assert.equal(errosDe(e)[0].codigo, 'permissao');
    }
  }
  const db = await bancoBaguete();
  await negar(db, 'producao_expositores.operar');
  const e = await falha(op(db, U, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 6 }]));
  assert.match(errosDe(e)[0].mensagem, /producao_expositores\.operar e producao_expositores\.visualizar/);
});

test('P2 (causa do bloqueio): .operar sem .visualizar -- antes, erro genérico de RLS (42501); agora, mensagem da permissão e nada gravado', async () => {
  const db = await bancoBaguete();
  await negar(db, 'producao_expositores.visualizar');
  const antes = await retrato(db);
  const e = await falha(op(db, U, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 6 }]));
  assert.notEqual(e.code, '42501');
  assert.deepEqual(errosDe(e).map((x) => x.codigo), ['permissao']);
  assert.match(errosDe(e)[0].mensagem, /producao_expositores\.visualizar/);
  // Mesma regra para expor na nova produção e para sobras de expositor.
  const e2 = await falha(op(db, U, HOJE, 'manha', [{ receita_id: R.baguete, producao: 3 }]));
  assert.match(errosDe(e2)[0].mensagem, /producao_expositores\.visualizar/);
  assert.deepEqual(await retrato(db), antes);
});

test('P3 (defeito silencioso): sem producao.editar, expor o já produzido não some mais em silêncio -- cria a entrada e audita o que de fato foi feito', async () => {
  const db = await bancoBaguete();
  await negar(db, 'producao.editar');
  const r = await op(db, U, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 6 }]);
  assert.equal(r.itens[0].exposicoes.length, 1);
  assert.equal((await lotes(db)).length, 1);
  assert.equal(await valor(db, "select count(*)::int from public.logs_auditoria where entidade = 'producao' and acao = 'expos_producao_existente'"), 1);
  // Sobras continuam exigindo producao.editar (nenhum acesso ampliado).
  const e = await falha(op(db, U, HOJE, 'manha', [{ receita_id: R.baguete, sobras: 0 }]));
  assert.match(errosDe(e)[0].mensagem, /producao\.editar/);
});

test('P6 (revisão de producao.editar): gerenciar sobras e completar retroativa recusam em vez de terminar sem gravar', async () => {
  const db = await fabrica();
  await db.exec(SEED);
  const r1 = id(551), r2 = id(552);
  await db.exec(`insert into public.producao_registros (id, data, turno, receita_id, origem, status, quantidade_produzida) values
      ('${r1}', '2026-12-16', 'manha', '${R.baguete}', 'manual', 'aberto', 10),
      ('${r2}', '2026-12-10', 'tarde', '${R.sonho}', 'retroativo', 'aberto', 10);
    update public.producao_registros set status = 'fechado', quantidade_vendida = 8, sobra_total = 2 where id = '${r1}';`);
  await negar(db, 'producao.editar');
  const antes = await retrato(db);
  for (const sql of [
    `select public.gerenciar_sobras_producao_registro('${r1}', 2, 1, 1, 'teste')`,
    `select public.completar_producao_retroativa('${r2}', 1, null, null)`,
  ]) {
    const e = await falha(comoUsuario(db, U, HOJE, () => db.query(sql)));
    assert.equal(e.code, '42501');
    assert.match(e.message, /requer a permissao producao\.editar/);
  }
  assert.deepEqual(await retrato(db), antes);
  // Com a permissão, continuam gravando (nenhum acesso muda).
  await db.query('delete from public.usuario_permissoes where usuario_id = $1', [U]);
  await comoUsuario(db, U, HOJE, () => db.query(`select public.gerenciar_sobras_producao_registro('${r1}', 2, 1, 1, 'teste')`));
  await comoUsuario(db, U, HOJE, () => db.query(`select public.completar_producao_retroativa('${r2}', 1, null, null)`));
  assert.equal(await valor(db, `select sobra_aproveitavel from public.producao_registros where id = '${r1}'`), 1);
  assert.equal(await valor(db, `select status from public.producao_registros where id = '${r2}'`), 'fechado');
});

test('P4: sessão sem login (anon) continua sem acesso à função', async () => {
  const db = await bancoBaguete();
  const estado = await valor(db, 'select public.producao_estado_produto($1, $2::date)', [R.baguete, HOJE]);
  const itens = JSON.stringify([{ receita_id: R.baguete, expor_pendente: 6, estado }]);
  const e = await falha(comoUsuario(db, null, HOJE, () => db.query('select public.registrar_operacoes_producao($1, $2::jsonb)', ['manha', itens])));
  assert.equal(e.code, '42501');
  // Mensagem que a tela agora traduz como "sessão expirou" (o supabase-js manda
  // a chamada sem login quando a renovação do token falha).
  assert.match(e.message, /permission denied for function registrar_operacoes_producao/);
});

test('P7 (sem o FOR UPDATE): trava do produto, estado esperado e gatilho do expositor barram duplicidade e envio acima do produzido', async () => {
  const db = await bancoBaguete();
  const r17 = await regDe(db, '2026-12-17', 'manha');
  const r18 = await regDe(db, '2026-12-18', 'tarde');
  // O gatilho que reconfere a soma roda como dono da tabela (ignora a RLS do chamador).
  assert.equal(await valor(db, "select prosecdef from pg_proc where proname = 'producao_expositor_lotes_protecao'"), true);

  // Tela aberta (estado lido) e, antes do clique, outra pessoa expõe as 6 de 17/12 pela tela Expositores.
  const estadoTela = await valor(db, 'select public.producao_estado_produto($1, $2::date)', [R.baguete, HOJE]);
  await comoUsuario(db, OPERACIONAL, HOJE, () => db.query(`select public.criar_lote_expositor('${r17.id}', '${HOJE}', 6, null)`));
  const antes = await retrato(db);
  const e1 = await falha(op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 6, estado: estadoTela }]));
  assert.equal(errosDe(e1)[0].codigo, 'concorrencia', 'clique com a tela desatualizada (ou repetido) não grava');
  // Com o estado atualizado, 17/12 não tem mais nada a expor.
  const e2 = await falha(op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 1, expor_registro_id: r17.id }]));
  assert.match(errosDe(e2)[0].mensagem, /só tem 0/);
  assert.deepEqual(await retrato(db), antes);

  // Mesmo contornando a central, ninguém expõe acima do produzido (18/12 produziu 5).
  for (const sql of [
    `select public.criar_lote_expositor('${r18.id}', '${HOJE}', 6, null)`,
    `insert into public.producao_expositor_lotes (producao_registro_id, quantidade_enviada, data_entrada, prazo_dias_snapshot, data_prevista_retirada)
       values ('${r18.id}', 6, '${HOJE}', 1, '${HOJE}'::date + 1)`,
  ]) {
    const e = await falha(comoUsuario(db, ADMIN, HOJE, () => db.query(sql)));
    assert.match(e.message, /ultrapass/);
  }
  // Duas exposições seguidas que somadas passariam do produzido: a segunda é recusada inteira.
  await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 4, expor_registro_id: r18.id }]);
  const e3 = await falha(op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 2, expor_registro_id: r18.id }]));
  assert.match(errosDe(e3)[0].mensagem, /só tem 1/);
  assert.equal(await valor(db, `select sum(quantidade_enviada)::int from public.producao_expositor_lotes where producao_registro_id = '${r18.id}'`), 4);
});

test('P5: concorrência -- estado desatualizado não grava', async () => {
  const db = await bancoBaguete();
  const estadoVelho = await valor(db, 'select public.producao_estado_produto($1, $2::date)', [R.baguete, HOJE]);
  await op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 1 }]);
  const e = await falha(op(db, OPERACIONAL, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 1, estado: estadoVelho }]));
  assert.equal(errosDe(e)[0].codigo, 'concorrencia');
});

// ===================================================================== Bloco 3 (scripts manuais)

test('Bloco 3: PRE sem FALHA e diagnóstico acusa os casos; 0088 aplica; POS sem FALHA com retrato idêntico; reversão volta à 0087', async () => {
  const { readFileSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const ler = (p) => readFileSync(join(raiz, p), 'utf8');
  const PRE = ler('docs/operacoes-producao-produtos/manutencao-0088/01_0088_PRE_auditoria.sql');
  const POS = ler('docs/operacoes-producao-produtos/manutencao-0088/02_0088_POS_auditoria.sql');
  const MIG = ler('supabase/migrations/0088_expor_producao_existente.sql');
  const REV = ler('docs/operacoes-producao-produtos/manutencao-0088/03_0088_REVERTER_somente_se_orientado.sql');
  const COMP = ler('docs/operacoes-producao-produtos/manutencao-0088/01b_0088_auditoria_complementar.sql');

  const db = await fabricaDeBancos({ ate: '0087' })();
  await db.exec(SEED);
  for (const [d, t, q] of [['2026-12-17', 'manha', 6], ['2026-12-18', 'tarde', 5], ['2026-12-21', 'tarde', 7]]) {
    await op(db, OPERACIONAL, d, t, [{ receita_id: R.baguete, producao: q, expor: false }]);
  }
  // Defeito silencioso na 0087: sem producao.editar, "expõe" 2 e nada é criado.
  await negar(db, 'producao.editar');
  await op(db, U, HOJE, 'manha', [{ receita_id: R.baguete, expor_pendente: 2 }]);
  assert.equal(await valor(db, 'select count(*)::int from public.producao_expositor_lotes'), 0);
  await db.query("delete from public.usuario_permissoes where usuario_id = $1", [U]);

  // Auditoria complementar (somente leitura): limpa antes dos 4 casos...
  await db.exec(`create table if not exists auth.audit_log_entries (instance_id uuid, id uuid primary key, payload json, created_at timestamptz, ip_address varchar(64) default '');
    insert into auth.audit_log_entries (id, payload, created_at) values
      (gen_random_uuid(), '{"action":"token_refreshed","actor_id":"${U}"}', '2026-12-22 09:05-03'),
      (gen_random_uuid(), '{"action":"login","actor_id":"${U}"}', '2026-12-22 15:40-03');`);
  const linhas = async (sql) => (await db.query(sql)).rows;
  const contagem = (rs, o) => rs.find((r) => r.ordem === o).detalhe.split(' |')[0];
  const comp0 = await linhas(COMP);
  assert.deepEqual(comp0.filter((r) => r.status === 'FALHA'), [], 'auditoria complementar sem FALHA');
  for (const o of [6, 7, 8, 9]) assert.equal(contagem(comp0, o), '0', `caso da linha ${o} sem ocorrências`);
  assert.match(comp0.find((r) => r.ordem === 5).detalhe, /U login: 15:40 \| U token_refreshed: 09:05/);
  assert.match(comp0.find((r) => r.ordem === 4).detalhe, /U \[operacional\] VEXO/);

  // ...e com os 4 casos de sucesso sem gravação reproduzidos na 0087 (sem producao.editar).
  const ra = id(561), rb = id(562), rc = id(563), rd = id(564);
  await db.exec(`insert into public.producao_registros (id, data, turno, receita_id, origem, status, quantidade_produzida) values
      ('${ra}', '2026-12-10', 'manha', '${R.sonho}', 'manual', 'aberto', 10),
      ('${rb}', '2026-12-11', 'manha', '${R.sonho}', 'manual', 'aberto', 10),
      ('${rc}', '2026-12-12', 'manha', '${R.sonho}', 'manual', 'aberto', 10),
      ('${rd}', '2026-12-13', 'manha', '${R.sonho}', 'retroativo', 'aberto', 10);
    update public.producao_registros set status = 'fechado', quantidade_vendida = 8, sobra_total = 2 where id = '${rc}';`);
  await negar(db, 'producao.editar');
  const auditar = (rid, acao, campo, ant, novo) =>
    db.query('insert into public.logs_auditoria (usuario_id, usuario_nome, entidade, registro_id, acao, campo, valor_anterior, valor_novo) values ($1, $2, $3, $4, $5, $6, $7, $8)', [U, 'U', 'producao', rid, acao, campo, ant, novo]);
  await comoUsuario(db, U, HOJE, async () => {
    // fecharTurno e MarcadorFalta (versões publicadas): UPDATE sem linha, auditoria gravada.
    assert.equal((await db.query(`update public.producao_registros set status = 'fechado', quantidade_vendida = 10, sobra_total = 0 where id = '${ra}' returning id`)).rows.length, 0);
    await auditar(ra, 'fechou', null, null, 'vendida=10, sobra_total=0, sobra_aproveitavel=null, perda_descarte=null');
    assert.equal((await db.query(`update public.producao_registros set houve_falta = true where id = '${rb}' returning id`)).rows.length, 0);
    await auditar(rb, 'marcou_falta', 'houve_falta', 'false', 'true');
    await db.query(`select public.gerenciar_sobras_producao_registro('${rc}', 2, 1, 1, 'teste')`);
    await db.query(`select public.completar_producao_retroativa('${rd}', 1, null, null)`);
  });
  await db.query("delete from public.usuario_permissoes where usuario_id = $1", [U]);
  const comp1 = await linhas(COMP);
  for (const o of [6, 7, 8, 9]) assert.equal(contagem(comp1, o), '1', `caso da linha ${o} acusado`);
  assert.match(comp1.find((r) => r.ordem === 6).detalhe, /U -- SONHO 10\/12 manha \(hoje: aberto\)/);
  assert.match(comp1.find((r) => r.ordem === 7).detalhe, /auditado falta=true, gravado false/);
  assert.match(comp1.find((r) => r.ordem === 9).detalhe, /SONHO 13\/12 manha \(origem retroativo\)/);
  await db.query("delete from public.logs_auditoria where registro_id in ($1, $2, $3, $4)", [ra, rb, rc, rd]);
  await db.query("delete from public.producao_registros where id in ($1, $2, $3, $4)", [ra, rb, rc, rd]);
  await negar(db, 'producao_expositores.visualizar');

  const pre = await linhas(PRE);
  assert.deepEqual(pre.filter((r) => r.status === 'FALHA'), [], 'PRE sem FALHA');
  assert.match(pre.find((r) => r.ordem === 5).detalhe, /^U \[operacional\]$/);
  assert.equal(pre.find((r) => r.ordem === 7).detalhe.split(' |')[0], '1', 'um envio fantasma acusado');
  assert.match(pre.find((r) => r.ordem === 8).detalhe, /17\/12 manha aberto 6\/0; 18\/12 tarde aberto 5\/0; 21\/12 tarde aberto 7\/0/);
  const CORPOS = "select string_agg(proname || ':' || md5(replace(prosrc, chr(13), '')), ',' order by proname) from pg_proc where proname in ('registrar_operacoes_producao', 'gerenciar_sobras_producao_registro', 'completar_producao_retroativa')";
  const corpo0087 = await valor(db, CORPOS);

  await db.exec(MIG);
  const pos = await linhas(POS);
  assert.deepEqual(pos.filter((r) => r.status === 'FALHA'), [], 'POS sem FALHA');
  for (const o of [3, 4]) assert.equal(pos.find((r) => r.ordem === o).detalhe, pre.find((r) => r.ordem === o).detalhe, `linha ${o} idêntica`);

  await db.exec(REV);
  assert.equal(await valor(db, CORPOS), corpo0087, 'reversão recria as 3 funções como na 0087/0017');
  assert.deepEqual((await linhas(PRE)).filter((r) => r.status === 'FALHA'), [], 'depois da reversão, a PRE volta a passar');
});
