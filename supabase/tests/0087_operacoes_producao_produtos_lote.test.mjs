// Testes da migration 0087 (Ciclo 1: PRD-05 central da tela Hoje e PRO-05
// edição em lote de Produtos) sobre a cadeia REAL de migrations
// (ambiente_producao.mjs), em PostgreSQL embutido (PGlite). Nada aqui toca o
// Supabase real.
//
//   npm i --no-save @electric-sql/pglite
//   node --test --test-concurrency=1 supabase/tests/0087_operacoes_producao_produtos_lote.test.mjs

import { test, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { ADMIN, OPERACIONAL, GESTAO, LIMITADO, como, fabricaDeBancos, fecharBancos, valor } from './ambiente_producao.mjs';

after(fecharBancos);

const ONTEM = '2026-12-14';
const HOJE = '2026-12-15';
const AMANHA = '2026-12-16';
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
// Produtos (catálogo) e receitas (extensão de Produção)
const P = { sonho: id(101), bolo: id(102), frances: id(103), coxinha: id(104), forma: id(105), farinha: id(106), copo: id(107), semUn: id(108), inativo: id(109), g3: id(110) };
const R = { sonho: id(201), bolo: id(202), frances: id(203), coxinha: id(204), forma: id(205) };
const SECAO = { salg: id(901), merc: id(902) };
const CAT = { fritos: id(911), farinhas: id(912) };

const SEED = `
  insert into public.catalogo_secoes (id, nome) values ('${SECAO.salg}','Salgados'),('${SECAO.merc}','Mercearia');
  insert into public.catalogo_categorias (id, nome) values ('${CAT.fritos}','Fritos'),('${CAT.farinhas}','Farinhas');
  insert into public.produtos (id, nome, unidade_medida, ativo, codigo_g3) values
    ('${P.sonho}','SONHO','UN',true,null),('${P.bolo}','BOLO DE CENOURA','UN',true,null),('${P.frances}','PÃO FRANCÊS','KG',true,null),
    ('${P.coxinha}','COXINHA','UN',true,null),('${P.forma}','PÃO DE FORMA','UN',true,null),('${P.farinha}','FARINHA','KG',true,null),
    ('${P.copo}','COPO','UN',true,null),('${P.semUn}','SACO DE LIXO 60L',null,true,null),('${P.inativo}','INATIVO','UN',false,null),
    ('${P.g3}','PRODUTO G3','UN',true,'777');
  insert into public.receitas (id, nome, ativo, catalogo_produto_id, controlado_producao, controlar_expositor, prazo_expositor_dias) values
    ('${R.sonho}','SONHO',true,'${P.sonho}',true,true,1),
    ('${R.bolo}','BOLO DE CENOURA',true,'${P.bolo}',true,true,3),
    ('${R.frances}','PÃO FRANCÊS',true,'${P.frances}',true,false,null),
    ('${R.coxinha}','COXINHA',true,'${P.coxinha}',true,true,1),
    ('${R.forma}','PÃO DE FORMA',true,'${P.forma}',true,false,null);
  insert into public.receitas (nome, ativo, codigo_g3) values ('OUTRA FICHA G3', false, '777');
`;

const fabrica = fabricaDeBancos();
async function banco(uid = ADMIN, hoje = HOJE) {
  const db = await fabrica();
  await db.exec(SEED);
  await como(db, uid, { hoje });
  return db;
}

const estado = (db, r, hoje = HOJE) => valor(db, 'select public.producao_estado_produto($1, $2::date)', [r, hoje]);
async function op(db, turno, itens) {
  const hoje = await valor(db, 'select public.producao_operacao_hoje()::text');
  const comEstado = [];
  for (const it of itens) comEstado.push({ estado: await estado(db, it.receita_id, hoje), ...it });
  return db.query('select public.registrar_operacoes_producao($1, $2::jsonb) as r', [turno, JSON.stringify(comEstado)]).then((x) => x.rows[0].r);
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
const regs = (db, r) => db.query('select * from public.producao_registros where receita_id = $1 order by data, turno', [r]).then((x) => x.rows);
const lotes = (db, r) => db.query(`select l.* from public.producao_expositor_lotes l join public.producao_registros p on p.id = l.producao_registro_id
  where p.receita_id = $1 order by l.data_entrada, l.criado_em, l.id`, [r]).then((x) => x.rows);
const contagem = async (db) => ({
  regs: await valor(db, 'select count(*)::int from public.producao_registros'),
  lotes: await valor(db, 'select count(*)::int from public.producao_expositor_lotes'),
  abertos: await valor(db, 'select count(*)::int from public.producao_expositor_lotes where concluido_em is null'),
  soma: await valor(db, 'select coalesce(sum(quantidade_produzida),0)::int from public.producao_registros'),
});

// ===================================================================== Frente A

test('A1/A2: registrar e expor um e vários produtos numa gravação', async () => {
  const db = await banco();
  const r = await op(db, 'manha', [
    { receita_id: R.sonho, producao: 20 },
    { receita_id: R.coxinha, producao: 30 },
    { receita_id: R.bolo, producao: 4 },
  ]);
  assert.equal(r.itens.length, 3);
  const [reg] = await regs(db, R.sonho);
  assert.equal(reg.status, 'aberto');
  assert.equal(reg.quantidade_produzida, 20);
  assert.equal(reg.origem, 'manual');
  const [l] = await lotes(db, R.sonho);
  assert.equal(l.quantidade_enviada, 20);
  assert.equal(l.data_entrada.toISOString().slice(0, 10), HOJE);
  assert.equal(l.data_prevista_retirada.toISOString().slice(0, 10), AMANHA);
  const [lb] = await lotes(db, R.bolo);
  assert.equal(lb.prazo_dias_snapshot, 3);
  const aud = await valor(db, "select count(*)::int from public.logs_auditoria where acao = 'registrou_producao'");
  assert.equal(aud, 3, 'uma linha de auditoria por fornada');
});

test('A3: reposição soma ao turno, cria nova entrada e não encerra a anterior', async () => {
  const db = await banco();
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 20 }]);
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 15 }]);
  const rs = await regs(db, R.sonho);
  assert.equal(rs.length, 1);
  assert.equal(rs[0].quantidade_produzida, 35);
  const ls = await lotes(db, R.sonho);
  assert.deepEqual(ls.map((l) => [l.quantidade_enviada, l.concluido_em]), [[20, null], [15, null]]);
  const fornadas = await db.query("select valor_novo from public.logs_auditoria where acao = 'registrou_producao' order by data_hora");
  assert.equal(fornadas.rows.length, 2, 'cada fornada identificada na auditoria');
});

test('A4/A5: sobras em lote pelo PEPS e zero sobras; a própria gravação das sobras consolida o turno', async () => {
  const db = await banco();
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 20 }, { receita_id: R.coxinha, producao: 24 }]);
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 15 }]);
  const r = await op(db, 'tarde', [{ receita_id: R.sonho, sobras: 3 }, { receita_id: R.coxinha, sobras: 0 }]);
  const ls = await lotes(db, R.sonho);
  assert.deepEqual(ls.map((l) => [l.quantidade_enviada, l.quantidade_retirada]), [[20, 0], [15, 3]], 'sobras nas entradas mais novas');
  assert.ok(ls.every((l) => l.concluido_em));
  const vendas = await db.query(`select sum(venda_estimada)::int v from public.producao_expositor_detalhado where receita_id = $1`, [R.sonho]);
  assert.equal(vendas.rows[0].v, 32);
  const [cx] = await lotes(db, R.coxinha);
  assert.equal(cx.quantidade_retirada, 0, 'zero confirmado gravado como 0');
  const [reg] = await regs(db, R.sonho);
  assert.deepEqual([reg.status, reg.sobra_total, reg.quantidade_vendida], ['fechado', 3, 32], 'consolidado pelas sobras confirmadas');
  const [rc] = await regs(db, R.coxinha);
  assert.deepEqual([rc.status, rc.sobra_total, rc.quantidade_vendida], ['fechado', 0, 24], 'zero confirmado = 24 vendidas');
  assert.equal(r.turnos_consolidados, 2);
});

test('Ajuste: nova produção no MESMO turno depois de encerramento (07h 20 · 10h zero · 11h 15) e renovações repetidas', async () => {
  const db = await banco();
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 20 }]);
  await op(db, 'manha', [{ receita_id: R.sonho, sobras: 0 }]);
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 15 }]);
  let rs = await regs(db, R.sonho);
  assert.equal(rs.length, 1, 'mesmo registro: data e turno reais preservados');
  assert.equal(rs[0].turno, 'manha');
  assert.equal(rs[0].quantidade_produzida, 35);
  assert.equal(rs[0].status, 'reaberto', 'turno reaberto para a nova fornada (auditado)');
  assert.deepEqual([rs[0].sobra_total, rs[0].quantidade_vendida], [0, 20], 'sobras e vendas confirmadas antes preservadas; a nova fornada não vira venda');
  let ls = await lotes(db, R.sonho);
  assert.deepEqual(ls.map((l) => [l.quantidade_enviada, l.quantidade_retirada]), [[20, 0], [15, null]], 'encerramento anterior preservado, não reaberto');
  assert.ok(ls[0].concluido_em && !ls[1].concluido_em);
  const reab = await db.query("select valor_novo from public.logs_auditoria where acao = 'reabriu' and registro_id = $1", [rs[0].id]);
  assert.match(reab.rows[0].valor_novo, /Nova fornada no mesmo turno/);
  // Renovação no mesmo turno, duas vezes
  await op(db, 'manha', [{ receita_id: R.sonho, sobras: 2, producao: 10 }]);
  await op(db, 'manha', [{ receita_id: R.sonho, sobras: 1, producao: 5 }]);
  rs = await regs(db, R.sonho);
  assert.equal(rs.length, 1);
  assert.equal(rs[0].quantidade_produzida, 50);
  ls = await lotes(db, R.sonho);
  assert.deepEqual(ls.map((l) => [l.quantidade_enviada, l.quantidade_retirada]), [[20, 0], [15, 2], [10, 1], [5, null]]);
  const enviado = ls.reduce((s, l) => s + l.quantidade_enviada, 0);
  assert.equal(enviado, 50, 'nada duplicado: produzido = exposto');
  [rs[0]] = await regs(db, R.sonho);
  assert.equal(rs[0].status, 'reaberto', 'entrada de 5 aberta: turno não é consolidado');
  // Dia seguinte: as sobras da última entrada consolidam o turno de ontem pelo total confirmado.
  await como(db, ADMIN, { hoje: AMANHA });
  const r = await op(db, 'manha', [{ receita_id: R.sonho, sobras: 0 }]);
  assert.equal(r.turnos_consolidados, 1);
  [rs[0]] = await regs(db, R.sonho);
  assert.equal(rs[0].status, 'fechado');
  assert.equal(rs[0].sobra_total, 3);
  assert.equal(rs[0].quantidade_vendida, 47);
  assert.equal(rs[0].sobra_aproveitavel, null, 'sobra não classificada');
  assert.equal(rs[0].data.toISOString().slice(0, 10), HOJE, 'vendas ficam na data de produção');
  const fechou = await db.query("select valor_novo from public.logs_auditoria where acao = 'fechou' and registro_id = $1 order by data_hora desc limit 1", [rs[0].id]);
  assert.match(fechou.rows[0].valor_novo, new RegExp(`confirmadas em ${AMANHA}`), 'data efetiva do lançamento na auditoria');
});

test('A6: renovação de vários produtos numa gravação; A7: encerramento do dia anterior com PEPS entre turnos', async () => {
  const db = await banco(ADMIN, ONTEM);
  await op(db, 'manha', [{ receita_id: R.coxinha, producao: 20 }, { receita_id: R.bolo, producao: 5 }]);
  await op(db, 'tarde', [{ receita_id: R.coxinha, producao: 15 }]);
  await como(db, ADMIN, { hoje: HOJE });
  const r = await op(db, 'manha', [
    { receita_id: R.coxinha, sobras: 3 },
    { receita_id: R.bolo, sobras: 1, producao: 4 },
  ]);
  const cx = await regs(db, R.coxinha);
  assert.deepEqual(cx.map((x) => [x.turno, x.status, x.sobra_total, x.quantidade_vendida]), [['manha', 'fechado', 0, 20], ['tarde', 'fechado', 3, 12]],
    'PEPS: manhã vendida inteira, sobras no turno da tarde; ambos de ontem');
  const bolo = await regs(db, R.bolo);
  assert.deepEqual(bolo.map((x) => [x.data.toISOString().slice(0, 10), x.status, x.quantidade_produzida]), [[ONTEM, 'fechado', 5], [HOJE, 'aberto', 4]]);
  assert.equal(bolo[0].sobra_total, 1);
  const lb = await lotes(db, R.bolo);
  assert.deepEqual(lb.map((l) => [l.quantidade_enviada, l.quantidade_retirada]), [[5, 1], [4, null]]);
  assert.equal(r.turnos_consolidados, 3, 'coxinha manhã e tarde e o bolo de ontem; o bolo de hoje (exposto agora) não');
});

test('A8: produção sem expor e envio posterior (sem nova produção); parcialmente exposto não fecha', async () => {
  const db = await banco(ADMIN, ONTEM);
  await op(db, 'manha', [{ receita_id: R.bolo, producao: 12, expor: false }]);
  assert.equal((await lotes(db, R.bolo)).length, 0);
  await op(db, 'manha', [{ receita_id: R.bolo, expor_pendente: 8 }]);
  let [reg] = await regs(db, R.bolo);
  assert.equal(reg.quantidade_produzida, 12, 'envio posterior não cria produção');
  const e = await falha(op(db, 'manha', [{ receita_id: R.bolo, expor_pendente: 5 }]));
  assert.equal(errosDe(e)[0].codigo, 'expor_pendente');
  await como(db, ADMIN, { hoje: HOJE });
  await op(db, 'manha', [{ receita_id: R.bolo, sobras: 1 }]);
  [reg] = await regs(db, R.bolo);
  assert.equal(reg.status, 'aberto', 'turno com 4 não expostos continua aberto');
  await op(db, 'manha', [{ receita_id: R.bolo, expor_pendente: 4 }]);
  await op(db, 'manha', [{ receita_id: R.bolo, sobras: 0 }]);
  [reg] = await regs(db, R.bolo);
  assert.equal(reg.status, 'fechado');
  assert.equal(reg.sobra_total, 1);
  assert.equal(reg.quantidade_vendida, 11);
});

test('A9: produto sem expositor -- sobras fecham o turno; nova produção depois do encerramento no mesmo turno reabre e soma', async () => {
  const db = await banco();
  await op(db, 'manha', [{ receita_id: R.frances, producao: 300 }]);
  await op(db, 'manha', [{ receita_id: R.frances, producao: 50 }]);
  assert.equal((await lotes(db, R.frances)).length, 0);
  await op(db, 'manha', [{ receita_id: R.frances, sobras: 12 }]);
  let [reg] = await regs(db, R.frances);
  assert.deepEqual([reg.status, reg.quantidade_produzida, reg.sobra_total, reg.quantidade_vendida], ['fechado', 350, 12, 338]);
  // Nova fornada no mesmo turno depois do encerramento
  await op(db, 'manha', [{ receita_id: R.frances, producao: 40 }]);
  [reg] = await regs(db, R.frances);
  assert.deepEqual([reg.status, reg.quantidade_produzida, reg.sobra_total], ['reaberto', 390, 12], 'sobra anterior preservada até o novo total');
  await op(db, 'manha', [{ receita_id: R.frances, sobras: 15 }]);
  [reg] = await regs(db, R.frances);
  assert.deepEqual([reg.status, reg.quantidade_produzida, reg.sobra_total, reg.quantidade_vendida], ['fechado', 390, 15, 375]);
  const aud = await db.query("select acao from public.logs_auditoria where registro_id = $1 order by data_hora", [reg.id]);
  assert.ok(aud.rows.some((a) => a.acao === 'reabriu'), 'reabertura auditada');
  // Sobras + produção de outro turno na mesma gravação: fecha o mais antigo
  await op(db, 'tarde', [{ receita_id: R.forma, producao: 12 }]);
  await op(db, 'tarde', [{ receita_id: R.forma, sobras: 2, producao: 3 }]);
  const forma = await regs(db, R.forma);
  assert.deepEqual(forma.map((x) => [x.status, x.quantidade_produzida, x.sobra_total]), [['fechado', 15, 2]]);
});

test('A10: atomicidade -- uma linha inválida no meio e nada é gravado (erros listados juntos)', async () => {
  const db = await banco();
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 10 }]);
  const antes = await contagem(db);
  const e = await falha(op(db, 'manha', [
    { receita_id: R.bolo, producao: 4 },
    { receita_id: R.sonho, sobras: 99 },
    { receita_id: R.coxinha, sobras: 1 },
  ]));
  const erros = errosDe(e);
  assert.equal(erros.length, 2);
  assert.deepEqual(erros.map((x) => x.receita_id).sort(), [R.sonho, R.coxinha].sort());
  assert.deepEqual(await contagem(db), antes);
});

test('A11: reenvio e concorrência -- o mesmo pedido duas vezes grava uma vez só', async () => {
  const db = await banco();
  const est = await estado(db, R.sonho);
  const pedido = JSON.stringify([{ receita_id: R.sonho, producao: 20, estado: est }]);
  await db.query('select public.registrar_operacoes_producao($1, $2::jsonb)', ['manha', pedido]);
  const e = await falha(db.query('select public.registrar_operacoes_producao($1, $2::jsonb)', ['manha', pedido]));
  assert.equal(errosDe(e)[0].codigo, 'concorrencia');
  const [reg] = await regs(db, R.sonho);
  assert.equal(reg.quantidade_produzida, 20);
  // "Outra pessoa" registra sobras com a tela velha: recusado
  const velho = await estado(db, R.sonho);
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 5 }]);
  const e2 = await falha(db.query('select public.registrar_operacoes_producao($1, $2::jsonb)', ['manha',
    JSON.stringify([{ receita_id: R.sonho, sobras: 0, estado: velho }])]));
  assert.equal(errosDe(e2)[0].codigo, 'concorrencia');
  assert.equal(await valor(db, 'select count(*)::int from public.producao_expositor_lotes where concluido_em is not null'), 0);
});

test('A12: permissões -- cada operação exige a sua permissão; nenhuma é ampliada', async () => {
  const db = await banco();
  // LIMITADO = operacional sem expositores.operar e sem cancelar
  await como(db, LIMITADO, { hoje: HOJE });
  let e = await falha(op(db, 'manha', [{ receita_id: R.sonho, producao: 10 }]));
  assert.equal(errosDe(e)[0].codigo, 'permissao');
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 10, expor: false }]); // só produção: pode
  await op(db, 'manha', [{ receita_id: R.frances, producao: 100 }, { receita_id: R.forma, producao: 5 }]);
  await op(db, 'manha', [{ receita_id: R.frances, sobras: 3 }]);
  e = await falha(op(db, 'manha', [{ receita_id: R.frances, producao: 10 }]));
  assert.match(errosDe(e)[0].mensagem, /reabrir/);
  // Sobras de expositor exigem operar (LIMITADO não tem): nada encerrado
  await como(db, OPERACIONAL, { hoje: HOJE });
  await op(db, 'manha', [{ receita_id: R.coxinha, producao: 8 }]);
  await como(db, LIMITADO, { hoje: HOJE });
  e = await falha(op(db, 'manha', [{ receita_id: R.coxinha, sobras: 0 }]));
  assert.equal(errosDe(e)[0].codigo, 'permissao');
  assert.equal(await valor(db, 'select count(*)::int from public.producao_expositor_lotes where concluido_em is not null'), 0);
  // Operacional completo pode tudo; gestão não tem Produção
  await como(db, OPERACIONAL, { hoje: HOJE });
  await op(db, 'manha', [{ receita_id: R.frances, producao: 10 }]);
  await como(db, GESTAO, { hoje: HOJE });
  e = await falha(op(db, 'manha', [{ receita_id: R.coxinha, producao: 1 }]));
  assert.ok(e.code === '42501' || errosDe(e), e.message);
  // Chamar a RPC não concede nada: nenhuma linha nova em perfil/usuário permissões
  assert.equal(await valor(db, "select count(*)::int from public.usuario_permissoes where usuario_id = $1", [LIMITADO]), 2);
});

test('A13: turno de expositor encerrado manualmente hoje aceita nova fornada (sem Corrigir); o já confirmado fica intocado', async () => {
  const db = await banco();
  await op(db, 'manha', [{ receita_id: R.coxinha, producao: 10 }]);
  const [lote] = await lotes(db, R.coxinha);
  await db.query('select public.concluir_retirada_expositor($1, 2)', [lote.id]);
  const [reg] = await regs(db, R.coxinha);
  await db.query("update public.producao_registros set status='fechado', sobra_total=2, quantidade_vendida=8, sobra_aproveitavel=2, perda_descarte=0 where id=$1", [reg.id]);
  await op(db, 'manha', [{ receita_id: R.coxinha, producao: 5 }]);
  let [r] = await regs(db, R.coxinha);
  assert.deepEqual([r.id, r.status, r.quantidade_produzida, r.sobra_total, r.quantidade_vendida], [reg.id, 'reaberto', 15, 2, 8]);
  let ls = await lotes(db, R.coxinha);
  assert.deepEqual(ls.map((l) => [l.quantidade_enviada, l.quantidade_retirada, !!l.concluido_em]), [[10, 2, true], [5, null, false]]);
  // As sobras da nova fornada consolidam o turno pelo total; classificação anterior preservada
  await op(db, 'manha', [{ receita_id: R.coxinha, sobras: 1 }]);
  [r] = await regs(db, R.coxinha);
  assert.deepEqual([r.status, r.quantidade_produzida, r.sobra_total, r.quantidade_vendida, r.sobra_aproveitavel, r.perda_descarte], ['fechado', 15, 3, 12, 2, 0]);
  // Sem permissão de reabrir: recusado com orientação, nada gravado
  await como(db, LIMITADO, { hoje: HOJE });
  const e = await falha(op(db, 'manha', [{ receita_id: R.coxinha, producao: 5, expor: false }]));
  assert.equal(errosDe(e)[0].codigo, 'permissao');
  assert.match(errosDe(e)[0].mensagem, /reabrir/);
  assert.equal((await regs(db, R.coxinha))[0].quantidade_produzida, 15);
});

// Retrato completo de produção (para provar que nada mudou)
const retrato = (db) => db.query(`select
    (select coalesce(string_agg(id::text || status || quantidade_produzida || coalesce(sobra_total::text,'-') || coalesce(quantidade_vendida::text,'-'), ',' order by id), '') from public.producao_registros) r,
    (select coalesce(string_agg(id::text || quantidade_enviada || coalesce(quantidade_retirada::text,'-') || coalesce(concluido_em::text,'-'), ',' order by id), '') from public.producao_expositor_lotes) l,
    (select count(*) from public.logs_auditoria) a`).then((x) => x.rows[0]);

test('A14: mudança de data, vários dias fechada, prazo vencido, lista vazia e produção de outro produto NÃO encerram nada', async () => {
  const db = await banco(ADMIN, ONTEM);
  await op(db, 'tarde', [{ receita_id: R.coxinha, producao: 6 }, { receita_id: R.sonho, producao: 10 }]);
  await op(db, 'tarde', [{ receita_id: R.frances, producao: 50 }]);
  const antes = await retrato(db);
  for (const dia of [HOJE, AMANHA, '2026-12-20', '2026-12-31']) {
    await como(db, ADMIN, { hoje: dia });
    const r = await db.query("select public.registrar_operacoes_producao('manha', '[]'::jsonb) as r").then((x) => x.rows[0].r);
    assert.deepEqual([r.itens.length, r.turnos_consolidados], [0, 0]);
    assert.deepEqual(await retrato(db), antes, `nada mudou em ${dia}`);
  }
  // Nova produção de OUTRO turno/dia sem sobras não encerra a exposição anterior
  await op(db, 'manha', [{ receita_id: R.coxinha, producao: 9 }]);
  const cx = await regs(db, R.coxinha);
  assert.deepEqual(cx.map((x) => [x.status, x.sobra_total, x.quantidade_vendida]), [['aberto', null, null], ['aberto', null, null]]);
  assert.equal((await lotes(db, R.coxinha)).filter((l) => !l.concluido_em).length, 2);
  // Só a confirmação explícita encerra: 2 sobras em 31/12 -> PEPS, consolida os dois turnos nas datas de origem
  await op(db, 'manha', [{ receita_id: R.coxinha, sobras: 2 }]);
  const depois = await regs(db, R.coxinha);
  assert.deepEqual(depois.map((x) => [x.data.toISOString().slice(0, 10), x.status, x.sobra_total, x.quantidade_vendida]),
    [[ONTEM, 'fechado', 0, 6], ['2026-12-31', 'fechado', 2, 7]]);
  // Sonho e francês continuam abertos (ninguém informou sobras)
  assert.equal((await regs(db, R.sonho))[0].status, 'aberto');
  assert.equal((await regs(db, R.frances))[0].status, 'aberto');
});

test('Cenários A–E dos proprietários (seg 14/12, ter 15/12)', async () => {
  // A: sobras no dia seguinte
  let db = await banco(ADMIN, ONTEM);
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 30 }]);
  await como(db, ADMIN, { hoje: HOJE });
  let [l] = await lotes(db, R.sonho);
  assert.equal(l.concluido_em, null, 'A: terça, a exposição de segunda continua aberta');
  await op(db, 'manha', [{ receita_id: R.sonho, sobras: 4 }]);
  let rs = await regs(db, R.sonho);
  assert.deepEqual(rs.map((x) => [x.data.toISOString().slice(0, 10), x.status, x.sobra_total, x.quantidade_vendida]), [[ONTEM, 'fechado', 4, 26]], 'A: 26 vendas e 4 sobras na produção de segunda');
  // B: renovação numa gravação
  db = await banco(ADMIN, ONTEM);
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 30 }]);
  await como(db, ADMIN, { hoje: HOJE });
  await op(db, 'manha', [{ receita_id: R.sonho, sobras: 4, producao: 25 }]);
  rs = await regs(db, R.sonho);
  assert.deepEqual(rs.map((x) => [x.data.toISOString().slice(0, 10), x.turno, x.status, x.quantidade_produzida, x.sobra_total, x.quantidade_vendida]),
    [[ONTEM, 'manha', 'fechado', 30, 4, 26], [HOJE, 'manha', 'aberto', 25, null, null]]);
  let ls = await lotes(db, R.sonho);
  assert.deepEqual(ls.map((x) => [x.data_entrada.toISOString().slice(0, 10), x.quantidade_enviada, x.quantidade_retirada]), [[ONTEM, 30, 4], [HOJE, 25, null]]);
  // C: reposição sem encerramento
  db = await banco();
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 20 }]);
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 15 }]);
  ls = await lotes(db, R.sonho);
  assert.deepEqual(ls.map((x) => [x.quantidade_enviada, x.quantidade_retirada, x.concluido_em]), [[20, null, null], [15, null, null]]);
  rs = await regs(db, R.sonho);
  assert.deepEqual([rs[0].status, rs[0].sobra_total, rs[0].quantidade_vendida], ['aberto', null, null], 'C: nenhuma venda presumida');
  // D: zero confirmado
  db = await banco();
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 20 }]);
  assert.equal((await regs(db, R.sonho))[0].quantidade_vendida, null);
  await op(db, 'manha', [{ receita_id: R.sonho, sobras: 0 }]);
  rs = await regs(db, R.sonho);
  assert.deepEqual([rs[0].status, rs[0].sobra_total, rs[0].quantidade_vendida], ['fechado', 0, 20]);
  // E: recesso de 10 dias -- continua aberta até a confirmação
  db = await banco(ADMIN, '2026-12-20');
  await op(db, 'tarde', [{ receita_id: R.bolo, producao: 8 }]);
  await como(db, ADMIN, { hoje: '2026-12-30' });
  await db.query("select public.registrar_operacoes_producao('manha', '[]'::jsonb)");
  [l] = await lotes(db, R.bolo);
  assert.equal(l.concluido_em, null);
  assert.equal((await regs(db, R.bolo))[0].quantidade_vendida, null);
  await op(db, 'manha', [{ receita_id: R.bolo, sobras: 3 }]);
  rs = await regs(db, R.bolo);
  assert.deepEqual([rs[0].data.toISOString().slice(0, 10), rs[0].status, rs[0].sobra_total, rs[0].quantidade_vendida], ['2026-12-20', 'fechado', 3, 5]);
});

test('Concorrência com as funções excepcionais: alteração por fora entre a leitura e a gravação é recusada', async () => {
  const db = await banco();
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 20 }, { receita_id: R.frances, producao: 100 }, { receita_id: R.coxinha, producao: 10 }]);
  const grava = (itens) => db.query('select public.registrar_operacoes_producao($1, $2::jsonb)', ['manha', JSON.stringify(itens)]);
  // 1) editar_lote_expositor (quantidade da entrada) depois da leitura
  let visto = await estado(db, R.sonho);
  const [ls] = await lotes(db, R.sonho);
  await db.query('select public.editar_lote_expositor($1, $2::date, 18, null)', [ls.id, HOJE]);
  let e = await falha(grava([{ receita_id: R.sonho, sobras: 0, estado: visto }]));
  assert.equal(errosDe(e)[0].codigo, 'concorrencia');
  // 2) concluir_retirada_expositor (encerramento por fora)
  visto = await estado(db, R.coxinha);
  const [lc] = await lotes(db, R.coxinha);
  await db.query('select public.concluir_retirada_expositor($1, 1)', [lc.id]);
  e = await falha(grava([{ receita_id: R.coxinha, sobras: 0, estado: visto }]));
  assert.equal(errosDe(e)[0].codigo, 'concorrencia');
  // 3) fechamento manual e reabertura por fora (Detalhes / Histórico)
  visto = await estado(db, R.frances);
  const [rf] = await regs(db, R.frances);
  await db.query("update public.producao_registros set status='fechado', sobra_total=0, quantidade_vendida=100 where id=$1", [rf.id]);
  await db.query("select public.reabrir_producao_registro($1, 'teste')", [rf.id]);
  e = await falha(grava([{ receita_id: R.frances, producao: 5, estado: visto }]));
  assert.equal(errosDe(e)[0].codigo, 'concorrencia');
  // Nada da central foi gravado nas três tentativas
  assert.equal(await valor(db, "select count(*)::int from public.logs_auditoria where acao in ('registrou_sobras') "), 0);
  // Duas centrais com a mesma leitura: a 2a é recusada (sem duplicar produção nem exposição)
  const v2 = await estado(db, R.bolo);
  await grava([{ receita_id: R.bolo, producao: 6, estado: v2 }]);
  e = await falha(grava([{ receita_id: R.bolo, producao: 6, estado: v2 }]));
  assert.equal(errosDe(e)[0].codigo, 'concorrencia');
  assert.deepEqual([(await regs(db, R.bolo))[0].quantidade_produzida, (await lotes(db, R.bolo)).length], [6, 1]);
});

test('Legado: exposição aberta em turno já fechado pelo fluxo antigo -- continua aberta, a sobra confirmada a encerra e o turno fechado não muda', async () => {
  const db = await banco(ADMIN, ONTEM);
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 30 }]);
  const [reg] = await regs(db, R.sonho);
  // Fluxo antigo: turno fechado à mão com a entrada ainda aberta. Desde a
  // 0089 o banco recusa esse fechamento (trava); o dado legado é montado
  // como já existente, sem gatilhos.
  await db.exec('set session_replication_role = replica');
  await db.query("update public.producao_registros set status='fechado', sobra_total=5, quantidade_vendida=25 where id=$1", [reg.id]);
  await db.exec('set session_replication_role = origin');
  await como(db, ADMIN, { hoje: HOJE });
  // Nada muda sozinho, e a nova rotina funciona normalmente ao lado
  await db.query("select public.registrar_operacoes_producao('manha', '[]'::jsonb)");
  let [l] = await lotes(db, R.sonho);
  assert.equal(l.concluido_em, null);
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 10 }]);
  // Sobras confirmadas: PEPS sobre as duas entradas abertas (legada + nova)
  const r = await op(db, 'tarde', [{ receita_id: R.sonho, sobras: 12 }]);
  const ls = await lotes(db, R.sonho);
  assert.deepEqual(ls.map((x) => [x.quantidade_enviada, x.quantidade_retirada]), [[30, 2], [10, 10]]);
  const rs = await regs(db, R.sonho);
  assert.deepEqual(rs.map((x) => [x.status, x.quantidade_produzida, x.sobra_total, x.quantidade_vendida]),
    [['fechado', 30, 5, 25], ['fechado', 10, 10, 0]], 'turno legado intocado (sem retroativo); só o de hoje consolidado');
  assert.equal(r.turnos_consolidados, 1);
  assert.equal(await valor(db, 'select count(*)::int from public.producao_registros'), 2, 'nada duplicado');
});

test('A15: desempenho -- 50 produtos numa gravação e sobras de 50', async () => {
  const db = await banco();
  const vals = [];
  for (let i = 0; i < 50; i++) vals.push(`('${id(3000 + i)}','PRODUTO ${i}','UN',true)`);
  await db.exec(`insert into public.produtos (id, nome, unidade_medida, ativo) values ${vals.join(',')};
    insert into public.receitas (id, nome, ativo, catalogo_produto_id, controlado_producao, controlar_expositor, prazo_expositor_dias)
    select ('00000000-0000-0000-0000-' || lpad((4000 + g)::text, 12, '0'))::uuid, 'R' || g, true, ('00000000-0000-0000-0000-' || lpad((3000 + g)::text, 12, '0'))::uuid, true, true, 1
    from generate_series(0, 49) g;`);
  const rs = Array.from({ length: 50 }, (_, i) => id(4000 + i));
  let t0 = Date.now();
  await op(db, 'manha', rs.map((r) => ({ receita_id: r, producao: 10 })));
  const t1 = Date.now() - t0;
  t0 = Date.now();
  await op(db, 'manha', rs.map((r, i) => ({ receita_id: r, sobras: i % 3, producao: 5 })));
  const t2 = Date.now() - t0;
  console.log(`  desempenho (PGlite): 50 registros+exposições ${t1} ms; 50 renovações ${t2} ms`);
  assert.equal(await valor(db, 'select count(*)::int from public.producao_expositor_lotes'), 100);
});

// ===================================================================== Frente B

const lote = (db, ids, alt, esp = {}) =>
  db.query('select public.editar_produtos_lote($1::uuid[], $2::jsonb, $3::jsonb) as r', [ids, JSON.stringify(alt), JSON.stringify(esp)]).then((x) => x.rows[0].r);
const prod = (db, p) => db.query('select * from public.produtos where id = $1', [p]).then((x) => x.rows[0]);

test('B1/B3/B4: mesma classificação e vários campos; campos não alterados preservados; remover categoria; auditoria', async () => {
  const db = await banco();
  await db.query(`update public.produtos set categoria_id = $1 where id = $2`, [CAT.farinhas, P.farinha]);
  const antes = await prod(db, P.farinha);
  let r = await lote(db, [P.coxinha, P.farinha, P.copo], { secao_id: SECAO.salg });
  assert.deepEqual([r.ok, r.alterados], [true, 3]);
  const depois = await prod(db, P.farinha);
  assert.equal(depois.secao_id, SECAO.salg);
  for (const campo of ['nome', 'categoria_id', 'unidade_medida', 'ativo', 'codigo_g3', 'codigo_barras']) assert.deepEqual(depois[campo], antes[campo], campo);
  r = await lote(db, [P.coxinha, P.farinha], { categoria_id: CAT.fritos, secao_id: SECAO.salg });
  assert.deepEqual([r.alterados, r.sem_mudanca], [2, 0]);
  r = await lote(db, [P.farinha], { categoria_id: null });
  assert.equal((await prod(db, P.farinha)).categoria_id, null, 'remoção explícita');
  const aud = await valor(db, "select count(*)::int from public.logs_auditoria where entidade = 'produto' and acao = 'editou_em_lote'");
  assert.equal(aud, 3 + 2 + 1);
  r = await lote(db, [P.farinha], { secao_id: SECAO.salg });
  assert.deepEqual([r.alterados, r.sem_mudanca], [0, 1], 'quem já está assim não muda nem audita');
});

test('B2: ativar estoque não cria contagem, saldo nem mínimo; desativar preserva o histórico; sem unidade-base impede tudo', async () => {
  const db = await banco();
  let r = await lote(db, [P.farinha, P.copo], { estoque: true });
  assert.equal(r.ok, true);
  const e = await db.query('select * from public.produtos_estoque where produto_id = $1', [P.farinha]).then((x) => x.rows[0]);
  assert.deepEqual([e.controlar, e.estoque_atual, e.estoque_minimo, e.conferido_em], [true, null, null, null]);
  // conferência real depois, e desativar não apaga
  await db.query('select public.salvar_estoque_lote($1::jsonb)', [JSON.stringify([{ produto_id: P.farinha, atualizado_em_esperado: e.atualizado_em.toISOString(), estoque_atual: 7 }])]);
  r = await lote(db, [P.farinha], { estoque: false });
  const e2 = await db.query('select * from public.produtos_estoque where produto_id = $1', [P.farinha]).then((x) => x.rows[0]);
  assert.deepEqual([e2.controlar, Number(e2.estoque_atual)], [false, 7]);
  // produto sem unidade-base: impedimento, nada gravado (nem os outros)
  r = await lote(db, [P.semUn, P.coxinha], { estoque: true, secao_id: SECAO.salg });
  assert.equal(r.ok, false);
  assert.deepEqual(r.impedimentos.map((i) => i.produto_id), [P.semUn]);
  assert.equal((await prod(db, P.coxinha)).secao_id, null);
  assert.equal(await valor(db, 'select count(*)::int from public.produtos_estoque where produto_id = $1', [P.coxinha]), 0);
});

test('B5: Produção e Status -- inativar tira da Produção; exposição/turno aberto impede; inativo não entra; G3 em conflito impede; fichas preservadas', async () => {
  const db = await banco();
  // entrar na Produção (cria extensão mínima) e sair (nunca apaga)
  let r = await lote(db, [P.copo, P.farinha], { producao: true });
  assert.equal(r.ok, true);
  const rec = await db.query('select * from public.receitas where catalogo_produto_id = $1', [P.copo]).then((x) => x.rows[0]);
  assert.equal(rec.ativo, true);
  r = await lote(db, [P.copo], { producao: false });
  assert.equal(await valor(db, 'select ativo from public.receitas where id = $1', [rec.id]), false);
  assert.equal(await valor(db, 'select count(*)::int from public.receitas where id = $1', [rec.id]), 1, 'ficha preservada');
  // inativar produto em Produção: desmarca antes
  r = await lote(db, [P.farinha], { ativo: false });
  assert.equal(r.ok, true);
  assert.equal(await valor(db, 'select ativo from public.receitas where catalogo_produto_id = $1', [P.farinha]), false);
  // exposição aberta impede
  await op(db, 'manha', [{ receita_id: R.sonho, producao: 5 }]);
  await op(db, 'manha', [{ receita_id: R.frances, producao: 5 }]);
  r = await lote(db, [P.sonho, P.frances, P.forma], { ativo: false });
  assert.equal(r.ok, false);
  assert.deepEqual(r.impedimentos.map((i) => i.produto_id).sort(), [P.sonho, P.frances].sort());
  assert.match(r.impedimentos.find((i) => i.produto_id === P.sonho).motivo, /exposição aberta/);
  assert.equal((await prod(db, P.forma)).ativo, true, 'nada gravado');
  // inativo não entra na Produção (a menos que seja ativado junto)
  r = await lote(db, [P.inativo], { producao: true });
  assert.equal(r.ok, false);
  r = await lote(db, [P.inativo], { producao: true, ativo: true });
  assert.equal(r.ok, true);
  assert.equal(await valor(db, 'select ativo from public.receitas where catalogo_produto_id = $1', [P.inativo]), true);
  // código G3 em conflito com outra ficha
  r = await lote(db, [P.g3], { producao: true });
  assert.equal(r.ok, false);
  assert.match(r.impedimentos[0].motivo, /G3 777/);
});

test('B6: concorrência -- valor mudado por outra pessoa vira impedimento identificado', async () => {
  const db = await banco();
  const visto = { [P.copo]: { secao_id: null }, [P.farinha]: { secao_id: null } };
  await db.query('update public.produtos set secao_id = $1 where id = $2', [SECAO.merc, P.copo]); // "outra pessoa"
  const r = await lote(db, [P.copo, P.farinha], { secao_id: SECAO.salg }, visto);
  assert.equal(r.ok, false);
  assert.deepEqual(r.impedimentos.map((i) => i.produto_id), [P.copo]);
  assert.match(r.impedimentos[0].motivo, /outra pessoa/);
  assert.equal((await prod(db, P.farinha)).secao_id, null);
});

test('B7/B8: permissões por campo e campos não permitidos em lote', async () => {
  const db = await banco();
  await como(db, OPERACIONAL);
  let e = await falha(lote(db, [P.copo], { secao_id: SECAO.salg }));
  assert.equal(e.code, '42501');
  await como(db, ADMIN);
  for (const campo of ['unidade_medida', 'nome', 'codigo_g3', 'codigo_barras']) {
    e = await falha(lote(db, [P.copo], { [campo]: 'X' }));
    assert.match(e.message, /nao permitido/);
  }
  e = await falha(lote(db, [P.copo], {}));
  assert.match(e.message, /nenhuma alteracao/);
});

test('B9: desempenho -- 500 produtos numa gravação', async () => {
  const db = await banco();
  const vals = [];
  for (let i = 0; i < 500; i++) vals.push(`('${id(6000 + i)}','ITEM ${i}','UN',true)`);
  await db.exec(`insert into public.produtos (id, nome, unidade_medida, ativo) values ${vals.join(',')};`);
  const ids = Array.from({ length: 500 }, (_, i) => id(6000 + i));
  const t0 = Date.now();
  const r = await lote(db, ids, { secao_id: SECAO.merc, categoria_id: CAT.farinhas, estoque: true });
  console.log(`  desempenho (PGlite): 500 produtos × 3 campos ${Date.now() - t0} ms`);
  assert.equal(r.alterados, 500);
});

// ===================================================================== Bloco 3 (PRE/POS)

const PASTA_B3 = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'operacoes-producao-produtos', 'bloco3');
const MIGRATION = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations', '0087_operacoes_producao_produtos_lote.sql');
const fabrica86 = fabricaDeBancos({ ate: '0086' });

test('Bloco 3: PRE sem FALHA antes; 0087 aplica; POS sem FALHA; retrato, dados e quantitativos idênticos; reversão limpa', async () => {
  const db = await fabrica86();
  await db.exec(SEED);
  await db.exec(`insert into public.producao_registros (id, data, turno, receita_id, origem, status, quantidade_produzida) values
    ('${id(9001)}', current_date - 1, 'manha', '${R.sonho}', 'manual', 'aberto', 10);
    insert into public.producao_expositor_lotes (producao_registro_id, quantidade_enviada, data_entrada, prazo_dias_snapshot, data_prevista_retirada)
    values ('${id(9001)}', 10, current_date - 1, 1, current_date);
    insert into public.producao_registros (id, data, turno, receita_id, origem, status, quantidade_produzida) values
    ('${id(9002)}', current_date - 2, 'manha', '${R.coxinha}', 'manual', 'aberto', 4);
    insert into public.producao_expositor_lotes (producao_registro_id, quantidade_enviada, data_entrada, prazo_dias_snapshot, data_prevista_retirada)
    values ('${id(9002)}', 4, current_date - 2, 1, current_date - 1);
    update public.producao_expositor_lotes set concluido_em = now(), quantidade_retirada = 1 where producao_registro_id = '${id(9002)}';`);
  await como(db, '');
  const linhas = async (arq) => (await db.query(readFileSync(join(PASTA_B3, arq), 'utf8'))).rows;
  const pre = await linhas('01_0087_PRE_auditoria.sql');
  assert.deepEqual(pre.filter((l) => l.status === 'FALHA'), []);
  await db.exec(readFileSync(MIGRATION, 'utf8'));
  const pos = await linhas('02_0087_POS_auditoria.sql');
  assert.deepEqual(pos.filter((l) => l.status === 'FALHA'), [], JSON.stringify(pos));
  const det = (ls, o) => ls.find((l) => l.ordem === o).detalhe;
  assert.equal(det(pos, 6), det(pre, 3), 'quantitativos');
  assert.equal(det(pos, 7), det(pre, 6), 'retrato');
  assert.equal(det(pos, 8), det(pre, 7), 'dados');
  assert.equal(det(pos, 9), det(pre, 8), 'perfis x permissões');
  assert.match(det(pre, 8), /operacional: [^|]*producao\.cancelar[^|]*producao_expositores\.operar/, 'perfil operacional com o que a central usa');
  assert.equal(pre.find((l) => l.ordem === 4).detalhe, '1', 'legado informado, não fechado');
  assert.equal(det(pos, 8), det(pre, 7), 'aplicar a 0087 não fecha o turno legado');
  await db.exec(readFileSync(join(PASTA_B3, '03_0087_REVERTER_somente_se_orientado.sql'), 'utf8'));
  const depois = await linhas('01_0087_PRE_auditoria.sql');
  assert.deepEqual(depois.filter((l) => l.status === 'FALHA'), []);
  assert.equal(det(depois, 6), det(pre, 6), 'reversão devolve o retrato original');
});
