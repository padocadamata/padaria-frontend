// Regularização do histórico (0086 v3.3 + scripts R1–R5 do Bloco 3), no
// PGlite com as migrations reais. Roda com o resolvedor de imports (o teste
// usa a regra única de preços do frontend sobre o resultado):
//   node --import ./lib/funcionarios/__tests__/resolverImports.mjs --test supabase/tests/0086_regularizacao_historico.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ADMIN, GESTAO, FORNECEDOR_A, FORNECEDOR_B, RAIZ,
  aplicarMigration, como, fabricaDeBancos, fecharBancos, novoBanco, valor,
} from './ambiente_pedidos.mjs';
import { reduzirIndicadoresCompra } from '../../lib/pedidos/indicadoresCompra.js';

const BASE = ['0073_contas_pagar.sql', '0074_sacos_ajuste_estoque.sql', '0075_preferencias_usuario_mensagem_pedido.sql',
  '0080_central_notificacoes.sql', '0081_importacoes_g3.sql', '0082_g3_analisar_where.sql', '0083_bi_gerencial.sql',
  '0084_bi_complementar.sql', '0085_produtos_estoque.sql'];
const M86 = '0086_apresentacoes_comerciais.sql';
const R3 = 'R3_compras_ambiguas_fora_da_comparacao_EXECUTAR.sql';
const PASTA = join(RAIZ, 'docs', 'produtos-estoque-compras', 'regularizacao');
const script = (nome) => readFileSync(join(PASTA, nome), 'utf8');
// Gravação: v_gravar = true (padrão false = simulação que aborta com o resumo).
const comCommit = (sql) => sql.replace(/v_gravar(\s+)boolean := false;/, 'v_gravar$1boolean := true;');
const soAdmin = (sql) => sql.replace(/v_admin\s+uuid := null;/, `v_admin uuid := '${ADMIN}';`);
// R3 v1.3: só produtos listados em _r3_indicios (indício concreto). Nos testes, todos os produtos.
const comIndicios = (sql, filtro = 'true') => sql.replace(/-- insert into _r3_indicios values\r?\n--[^\n]*\n/, `insert into _r3_indicios select id, 'indicio de teste' from public.produtos where ${filtro};\n`);
const comAdmin = (sql) => comIndicios(soAdmin(sql));

const P = {
  copo: '00000000-0000-0000-0000-0000000003a1',     // UN: padrão ~0,50; uma caixa lançada como UN
  farinha: '00000000-0000-0000-0000-0000000003a2',  // GR (grafia antiga de G): compras coerentes
  isolado: '00000000-0000-0000-0000-0000000003a3',  // UN: uma única compra com fator
  ambiguo: '00000000-0000-0000-0000-0000000003a4',  // UN: duas compras, 0,50 e 50 -- sem padrão
  palito: '00000000-0000-0000-0000-0000000003a5',   // KG: compras em CX sem fator (1 CX = 2 KG só com evidência)
};

after(fecharBancos);
const fabrica = fabricaDeBancos({ extras: [...BASE, M86] });

async function bancoComHistorico() {
  const db = await fabrica();
  // receitas.catalogo_produto_id vem da 0034 (fora do ambiente de testes) -- o R1 só conta fichas.
  await db.exec('alter table public.receitas add column if not exists catalogo_produto_id uuid');
  await db.exec(`
    insert into public.produtos (id, nome, unidade_medida) values
      ('${P.copo}', 'COPO R3', 'UN'), ('${P.farinha}', 'FARINHA R3', 'GR'), ('${P.isolado}', 'ISOLADO R3', 'UN'),
      ('${P.ambiguo}', 'AMBIGUO R3', 'UN'), ('${P.palito}', 'PALITO DE CHOCOLATE R3', 'KG');
  `);
  const ins = (produto, u, q, preco, fator, data, fornecedor = FORNECEDOR_A) =>
    valor(db, `insert into public.produtos_historico_compras (produto_id, fornecedor_id, unidade_comercial, quantidade_comercial,
      preco_unitario_comercial, fator_conversao_base, data_compra, origem) values ($1, $2, $3, $4, $5, $6, $7, 'manual') returning id`,
      [produto, fornecedor, u, q, preco, fator, data]);
  const id = {
    copoA: await ins(P.copo, 'UN', 100, 0.5, 1, '2026-01-10'),
    copoB: await ins(P.copo, 'UN', 100, 0.55, 1, '2026-03-10'),
    copoSemFator: await ins(P.copo, 'UND', 200, 0.52, null, '2026-04-10'),    // unidade igual + preço coerente: só INDÍCIO
    copoCaixa: await ins(P.copo, 'UN', 2, 48, 1, '2026-11-10', FORNECEDOR_B),  // caixa como UN, com fator -> ambígua
    copoBonificacao: await ins(P.copo, 'UN', 10, 0, 1, '2026-06-10'),         // preço zero: nunca comparável
    farinhaA: await ins(P.farinha, 'GR', 5000, 0.004, 1, '2025-08-01'),
    farinhaB: await ins(P.farinha, 'G', 1000, 0.0042, 1, '2026-02-01'),       // grafia diferente, mesma unidade
    isolado: await ins(P.isolado, 'UN', 3, 7, 1, '2026-02-01'),
    ambA: await ins(P.ambiguo, 'UN', 10, 0.5, 1, '2026-01-01'),
    ambB: await ins(P.ambiguo, 'UN', 1, 50, 1, '2026-02-01'),
    palito: await ins(P.palito, 'CX', 3, 90, null, '2025-10-01'),
  };
  return { db, id };
}
const linha = (db, id) => db.query('select * from public.produtos_historico_compras where id = $1', [id]).then((r) => r.rows[0]);

test('0086: conversao_status -- só a RPC grava; comprovada EXIGE evidência; ambígua mantém o fator; correção manual volta a "registrada"', async () => {
  const { db, id } = await bancoComHistorico();
  const reg = (itens) => db.query('select public.regularizar_historico_compras($1::jsonb, $2) as r', [JSON.stringify(itens), 'teste']).then((r) => r.rows[0].r);
  await assert.rejects(reg([{ historico_id: id.copoA, fator_conversao_base: 1 }]), /conversao_status/);
  await assert.rejects(reg([{ historico_id: id.palito, fator_conversao_base: 2, conversao_status: 'comprovada' }]), /exige evidencia/);
  await assert.rejects(reg([{ historico_id: id.palito, fator_conversao_base: 2, conversao_status: 'confirmada', evidencia: 'x' }]), /conversao_status/, 'status antigo não existe mais');
  await reg([{ historico_id: id.palito, fator_conversao_base: 2, conversao_status: 'comprovada', evidencia: 'NF 4321: caixa 2 KG' }]);
  const pal = await linha(db, id.palito);
  assert.equal(pal.conversao_status, 'comprovada');
  assert.match(pal.regularizacao_motivo, /evidencia: NF 4321: caixa 2 KG/, 'evidência gravada na compra');
  assert.equal(Number(pal.preco_unitario_base), 45);
  assert.equal(Number(pal.preco_unitario_comercial), 90, 'valor pago preservado');
  await reg([{ historico_id: id.copoCaixa, conversao_status: 'inconsistente' }]);
  let h = await linha(db, id.copoCaixa);
  assert.equal(h.conversao_status, 'inconsistente');
  assert.equal(Number(h.fator_conversao_base), 1, 'fator preservado');
  assert.equal(Number(h.preco_unitario_comercial), 48, 'valor pago preservado');
  // Cliente não grava classificação nem a base presumida
  await assert.rejects(db.query(`update public.produtos_historico_compras set conversao_status = null where id = $1`, [id.copoCaixa]), /conversao_status so e gravado/);
  await assert.rejects(db.query(`update public.produtos_historico_compras set unidade_base_presumida = 'CX' where id = $1`, [id.copoA]), /unidade_base_presumida e imutavel/);
  // INSERT nunca nasce classificado nem com base presumida
  const novo = (await db.query(`insert into public.produtos_historico_compras (produto_id, fornecedor_id, unidade_comercial, quantidade_comercial,
      preco_unitario_comercial, fator_conversao_base, data_compra, origem, conversao_status, unidade_base_presumida)
      values ($1, $2, 'UN', 1, 1, 1, current_date, 'manual', 'comprovada', 'CX') returning conversao_status, unidade_base_presumida`, [P.copo, FORNECEDOR_A])).rows[0];
  assert.deepEqual([novo.conversao_status, novo.unidade_base_presumida], [null, null]);
  // Correção manual do lançamento -> volta a ser "registrada"
  await db.query('update public.produtos_historico_compras set preco_unitario_comercial = 0.48, quantidade_comercial = 200 where id = $1', [id.copoCaixa]);
  h = await linha(db, id.copoCaixa);
  assert.equal(h.conversao_status, null);
  // Só admin
  await como(db, GESTAO);
  await assert.rejects(reg([{ historico_id: id.copoA, conversao_status: 'inconsistente' }]), /exclusivo/);
  await como(db, ADMIN);
});

test('R3: só tira compras ambíguas da comparação -- nunca atribui fator nem comprova; valores intactos; R1 = R3; R4 comprova só com evidência', async () => {
  const { db, id } = await bancoComHistorico();
  const antes = new Map((await db.query('select * from public.produtos_historico_compras')).rows.map((r) => [r.id, r]));

  const r1 = (await db.query(script('R1_candidatos_SOMENTE_LEITURA.sql'))).rows;
  assert.equal(r1.filter((r) => r.caso === 'r3_ambigua').reduce((s, r) => s + Number(r.linhas), 0), 3, 'R1: caixa do copo + as duas do ambíguo');
  const indicio = r1.find((r) => r.caso === 'sem_conversao' && r.produto === 'COPO R3');
  assert.match(indicio.detalhe, /NÃO comprova/, 'indício estatístico apresentado só como apoio');

  await db.exec(comCommit(comAdmin(script(R3))));

  const h = Object.fromEntries(await Promise.all(Object.entries(id).map(async ([k, v]) => [k, await linha(db, v)])));
  assert.equal(h.copoCaixa.conversao_status, 'inconsistente');
  assert.equal(h.ambA.conversao_status, 'inconsistente', 'produto sem padrão: as duas saem da comparação');
  assert.equal(h.ambB.conversao_status, 'inconsistente');
  assert.equal(h.copoSemFator.fator_conversao_base, null, 'unidade igual + preço coerente NÃO comprova: continua sem fator');
  assert.equal(h.copoSemFator.regularizado_em, null);
  assert.equal(h.palito.fator_conversao_base, null, 'palito sem evidência: sem fator');
  for (const k of ['copoA', 'copoB', 'farinhaA', 'farinhaB', 'isolado', 'copoBonificacao']) {
    assert.equal(h[k].conversao_status, null, `${k}: coerente/isolada/preço zero fica como está`);
  }
  for (const [k, l] of Object.entries(h)) {
    const a = antes.get(l.id);
    for (const col of ['quantidade_comercial', 'preco_unitario_comercial', 'fator_conversao_base', 'unidade_comercial', 'fornecedor_id']) {
      assert.equal(String(l[col]), String(a[col]), `${k}: ${col} intacto`);
    }
    assert.equal(String(l.data_compra), String(a.data_compra), `${k}: data intacta`);
  }
  assert.equal(await valor(db, "select count(*)::int from public.logs_auditoria where acao = 'regularizou' and campo = 'conversao_status'"), 3);
  assert.equal(await valor(db, "select count(*)::int from public.logs_auditoria where acao = 'regularizou' and campo = 'fator_conversao_base'"), 0, 'R3 nunca grava fator');

  // Regra única de preços sobre o resultado
  const todas = (await db.query('select * from public.produtos_historico_compras')).rows
    .map((l) => ({ ...l, data_compra: l.data_compra instanceof Date ? l.data_compra.toISOString().slice(0, 10) : String(l.data_compra) }));
  const unidades = new Map((await db.query('select id, unidade_medida from public.produtos')).rows.map((p) => [p.id, p.unidade_medida]));
  let ind = reduzirIndicadoresCompra(todas, unidades);
  const copo = ind.get(P.copo);
  assert.equal(copo.ultimaCompra.id, id.copoCaixa, 'última compra continua identificada');
  assert.equal(copo.ultimaCompra.fornecedorId, FORNECEDOR_B, 'último fornecedor continua identificado');
  assert.equal(copo.ultimaCompra.precoBase, null);
  assert.equal(copo.menorHistorico.id, id.copoA, 'histórico inteiro, sem contaminação');
  assert.equal(copo.ultimoComparavel.id, id.copoB);
  assert.equal(ind.get(P.ambiguo).menorHistorico, null, 'sem padrão: nenhum menor preço inventado');
  assert.equal(ind.get(P.farinha).menorHistorico.id, id.farinhaA, 'GR e G comparáveis sem depender do R2');

  // Idempotente
  const logs = await valor(db, "select count(*)::int from public.logs_auditoria where acao = 'regularizou'");
  await db.exec(comCommit(comAdmin(script(R3))));
  assert.equal(await valor(db, "select count(*)::int from public.logs_auditoria where acao = 'regularizou'"), logs);

  // R2 depois do R3 (ordem do Bloco 4) e R3 de novo: nada muda nas classificações
  await db.exec(comCommit(soAdmin(script('R2_normalizar_grafias_EXECUTAR.sql'))));
  assert.equal(await valor(db, `select unidade_medida from public.produtos where id = '${P.farinha}'`), 'G');
  await db.exec(comCommit(comAdmin(script(R3))));
  assert.equal(await valor(db, "select count(*)::int from public.logs_auditoria where acao = 'regularizou'"), logs, 'R3 após R2: sem novas marcações');

  // R4: sem evidência aborta; com evidência comprova o palito e devolve o ambA à comparação
  const r4 = (grupos) => script('R4_grupos_confirmados_EXECUTAR.sql')
    .replace(/-- insert into _grupos values\n--[^\n]*\n/, `insert into _grupos values ${grupos};\n`)
    .replace(/v_admin\s+uuid := null;/, `v_admin uuid := '${ADMIN}';`);
  await assert.rejects(db.exec(comCommit(r4(`('${P.palito}', '${FORNECEDOR_A}', 'CX', 'comprovar', 2, null, null, null)`))), /evidencia/);
  await db.exec('rollback');
  await db.exec(comCommit(r4(`('${P.palito}', '${FORNECEDOR_A}', 'CX', 'comprovar', 2, 'NF 4321: caixa 2 KG', null, null),
    ('${P.ambiguo}', '${FORNECEDOR_A}', 'UN', 'comprovar', 1, 'NF 77: 10 UN a 0,50', '2026-01-01', '2026-01-01')`)));
  assert.equal((await linha(db, id.palito)).conversao_status, 'comprovada');
  assert.equal(Number((await linha(db, id.palito)).fator_conversao_base), 2);
  assert.equal((await linha(db, id.ambA)).conversao_status, 'comprovada');
  assert.equal((await linha(db, id.ambB)).conversao_status, 'inconsistente', 'fora do grupo/período: continua ambígua');
});

test('R3 sem v_admin aborta; scripts de escrita são SIMULAÇÃO por padrão (abortam com o resumo, nada gravado)', async () => {
  const { db } = await bancoComHistorico();
  await assert.rejects(db.exec(comCommit(script(R3))), /preencha v_admin/);
  await db.exec('rollback');
  await assert.rejects(db.exec(comCommit(script('R2_normalizar_grafias_EXECUTAR.sql'))), /R2: preencha v_admin/);
  await db.exec('rollback');
  for (const nome of ['R2_normalizar_grafias_EXECUTAR.sql', R3, 'R4_grupos_confirmados_EXECUTAR.sql', 'R5_g3_vinculos_e_cadastros_confirmados_EXECUTAR.sql']) {
    const sql = script(nome).replace(/--[^\n]*/g, '');
    assert.match(sql, /v_gravar\s+boolean := false;/, `${nome}: trava de gravação desligada por padrão`);
    assert.doesNotMatch(sql, /\b(BEGIN|ROLLBACK|COMMIT)\s*;/i, `${nome}: sem controle manual de transação`);
  }
  const retrato = `select (select count(*) from public.logs_auditoria) || '/' || (select string_agg(coalesce(conversao_status,'-') || coalesce(fator_conversao_base::text,'-'), ',' order by id) from public.produtos_historico_compras) || '/' || (select string_agg(coalesce(unidade_medida,'-') || coalesce(codigo_g3,'-') || ativo::text, ',' order by id) from public.produtos)`;
  const antes = await valor(db, retrato);
  for (const sql of [script('R4_grupos_confirmados_EXECUTAR.sql'), script('R5_g3_vinculos_e_cadastros_confirmados_EXECUTAR.sql'), comAdmin(script(R3)), soAdmin(script('R2_normalizar_grafias_EXECUTAR.sql'))]) {
    await assert.rejects(db.exec(sql), /SIMULACAO -- nada foi gravado/);
    await db.exec('rollback');
  }
  assert.equal(await valor(db, retrato), antes, 'nada gravado');
});

test('R3 v1.3: dispersão sozinha não classifica -- lista vazia não marca; candidato fora da lista fica pendente', async () => {
  const { db, id } = await bancoComHistorico();
  await db.exec(comCommit(soAdmin(script(R3))));
  assert.equal(await valor(db, "select count(*)::int from public.produtos_historico_compras where conversao_status is not null"), 0, 'lista vazia: nada marcado');
  await db.exec(comCommit(comIndicios(soAdmin(script(R3)), `id = '${P.copo}'`)));
  assert.equal((await linha(db, id.copoCaixa)).conversao_status, 'inconsistente', 'com indício: marcado');
  assert.equal((await linha(db, id.ambA)).conversao_status, null, 'sem indício: continua pendente');
  assert.match((await linha(db, id.copoCaixa)).regularizacao_motivo, /indicio concreto: indicio de teste/);
});

test('R5: EANs inativos confirmados e código 130 da Mussarela Scala entram sozinhos, com guardas', async () => {
  const { db } = await bancoComHistorico();
  const Q = {
    ovoAtivo: '00000000-0000-0000-0000-0000000004b1', ovoInativo: '00000000-0000-0000-0000-0000000004b2',
    passaInativoSemAtivo: '00000000-0000-0000-0000-0000000004b3', scala: '00000000-0000-0000-0000-0000000004b4',
    passaAtivo: '00000000-0000-0000-0000-0000000004b5',
  };
  await db.exec(`
    insert into public.produtos (id, nome, unidade_medida, codigo_barras, codigo_g3) values
      ('${Q.ovoAtivo}', 'OVO BRANCO', 'UN', '7897624400025', null),
      ('${Q.ovoInativo}', 'OVO BRANCO ANTIGO', 'UN', '7897372300226', null),
      ('${Q.passaInativoSemAtivo}', 'BISC PASSATEMPO CHOCOLATE', 'UN', '7891000457368', null),
      ('${Q.scala}', 'QUEIJO MUSSARELA - SCALA', 'KG', null, '130');
  `);
  const r1 = (await db.query(script('R1_candidatos_SOMENTE_LEITURA.sql'))).rows;
  assert.ok(r1.some((l) => l.caso === 'codigo_130' && l.produto_id === Q.scala));
  assert.ok(r1.some((l) => l.caso === 'ean_ativos' && l.produto_id === Q.ovoInativo && /INATIVO/.test(l.grupo)));
  await db.exec(comCommit(script('R5_g3_vinculos_e_cadastros_confirmados_EXECUTAR.sql')));
  const p = async (id) => (await db.query('select ativo, codigo_g3 from public.produtos where id = $1', [id])).rows[0];
  assert.equal((await p(Q.ovoInativo)).ativo, false, 'EAN inativo com cadastro ativo do item -> inativado');
  assert.equal((await p(Q.ovoAtivo)).ativo, true);
  assert.equal((await p(Q.passaInativoSemAtivo)).ativo, true, 'sem o cadastro do EAN ativo, nada muda');
  assert.deepEqual(await p(Q.scala), { ativo: false, codigo_g3: null }, '130 liberado');
  assert.equal(await valor(db, "select count(*)::int from public.logs_auditoria where acao = 'consolidacao_g3' and registro_id = $1", [Q.scala]), 2);
  // Idempotente; e com compra ligada a um Scala com 130, aborta sem gravar nada
  await db.exec(comCommit(script('R5_g3_vinculos_e_cadastros_confirmados_EXECUTAR.sql')));
  await db.exec(`insert into public.produtos (id, nome, unidade_medida, codigo_g3) values ('${Q.passaAtivo}', 'MUSSARELA SCALA 2', 'KG', '130')`);
  await db.query(`insert into public.produtos_historico_compras (produto_id, fornecedor_id, unidade_comercial, quantidade_comercial,
      preco_unitario_comercial, fator_conversao_base, data_compra, origem) values ($1, $2, 'KG', 1, 40, 1, '2026-01-01', 'manual')`, [Q.passaAtivo, FORNECEDOR_A]);
  await assert.rejects(db.exec(comCommit(script('R5_g3_vinculos_e_cadastros_confirmados_EXECUTAR.sql'))), /compra\(s\) no historico/);
  await db.exec('rollback');
  assert.equal((await p(Q.passaAtivo)).codigo_g3, '130');
});

test('0086: unidade-base PRESUMIDA nas compras antigas -- coluna própria, original NULL intacto, auditada; troca de base posterior não compara', async () => {
  const db = await novoBanco({ extras: BASE });
  await db.exec(`insert into public.produtos (id, nome, unidade_medida) values ('${P.palito}', 'BOBINA ANTIGA', 'CX');`);
  await db.exec('alter table public.produtos_historico_compras disable trigger produtos_historico_compras_protecao_trigger');
  const antigo = await valor(db, `insert into public.produtos_historico_compras (produto_id, fornecedor_id, unidade_comercial, quantidade_comercial,
      preco_unitario_comercial, fator_conversao_base, data_compra, origem, unidade_base_no_momento) values ($1, $2, 'CX', 1, 80, 1, '2024-05-01', 'manual', null) returning id`,
    [P.palito, FORNECEDOR_A]);
  await db.exec('alter table public.produtos_historico_compras enable trigger produtos_historico_compras_protecao_trigger');
  await aplicarMigration(db, M86);
  const h = await linha(db, antigo);
  assert.equal(h.unidade_base_no_momento, null, 'original preservado');
  assert.equal(h.unidade_base_presumida, 'CX', 'presunção identificável');
  assert.equal(Number(h.preco_unitario_comercial), 80);
  assert.equal(await valor(db, "select count(*)::int from public.logs_auditoria where acao = 'unidade_base_presumida' and registro_id = $1", [antigo]), 1);
  await assert.rejects(db.query("update public.produtos_historico_compras set unidade_base_presumida = 'UN' where id = $1", [antigo]), /imutavel/);
  // Bobina passa a ter base UN: a compra antiga (1 CX) fica "outra unidade", fora do menor preço
  await db.exec(`update public.produtos set unidade_medida = 'UN' where id = '${P.palito}'`);
  const ind = reduzirIndicadoresCompra([{ ...h, data_compra: '2024-05-01' }], new Map([[P.palito, 'UN']])).get(P.palito);
  assert.equal(ind.comprasOutraUnidade, 1);
  assert.equal(ind.menorHistorico, null);
  assert.equal(ind.ultimaCompra.precoPago, 80);
  assert.equal(ind.ultimaCompra.basePresumida, true);
});
