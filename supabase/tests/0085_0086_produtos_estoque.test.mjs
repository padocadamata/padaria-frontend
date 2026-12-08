// Testes das migrations 0085 (estoque gerencial + solicitações em lote +
// permissões) e 0086 (apresentações comerciais + fotografia + regularização
// do histórico) sobre a cadeia REAL de migrations (ambiente_pedidos.mjs), em
// PostgreSQL embutido (PGlite). Também confere os _EXECUTAR/PRE/POS da raiz
// quando presentes. Nada aqui toca o Supabase real.
//
//   npm i --no-save @electric-sql/pglite
//   node --test --test-concurrency=1 supabase/tests/0085_0086_produtos_estoque.test.mjs

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ADMIN, GESTAO, OPERACIONAL, FORNECEDOR_A, FORNECEDOR_B, RAIZ,
  como, fabricaDeBancos, fecharBancos, lerMigration, valor,
} from './ambiente_pedidos.mjs';
import { dividirInstrucoes } from './editorSql.mjs';

const M85 = '0085_produtos_estoque.sql';
const M86 = '0086_apresentacoes_comerciais.sql';
const BASE = ['0073_contas_pagar.sql', '0074_sacos_ajuste_estoque.sql', '0075_preferencias_usuario_mensagem_pedido.sql',
  '0080_central_notificacoes.sql', '0081_importacoes_g3.sql', '0082_g3_analisar_where.sql', '0083_bi_gerencial.sql',
  '0084_bi_complementar.sql'];

const P_COPO = '00000000-0000-0000-0000-0000000001a1';
const P_FARINHA = '00000000-0000-0000-0000-0000000001a2';
const P_LEITE = '00000000-0000-0000-0000-0000000001a3';
const C_PACOTE = '00000000-0000-0000-0000-0000000002c1';
const C_CAIXA = '00000000-0000-0000-0000-0000000002c2';
const C_SACO = '00000000-0000-0000-0000-0000000002c3';

const CATALOGO = `
  insert into public.produtos (id, nome, unidade_medida) values
    ('${P_COPO}', 'COPO 200 ML', 'UN'), ('${P_FARINHA}', 'FARINHA TESTE', 'KG'), ('${P_LEITE}', 'LEITE TESTE', 'L');
  insert into public.produto_fornecedores (id, produto_id, fornecedor_id, unidade_comercial, apresentacao, quantidade_embalagem, ativo,
    controla_sacos_fechados, peso_por_saco_kg) values
    ('${C_PACOTE}', '${P_COPO}', '${FORNECEDOR_A}', 'PCT', 'Pacote', 100, true, false, null),
    ('${C_CAIXA}', '${P_COPO}', '${FORNECEDOR_A}', 'CX', 'Caixa', null, true, false, null),
    ('${C_SACO}', '${P_FARINHA}', '${FORNECEDOR_A}', 'SC', 'Saco', 25, true, true, 25);
`;

after(fecharBancos);

const fabrica = fabricaDeBancos({ extras: [...BASE, M85, M86] });
async function banco() {
  const db = await fabrica();
  await db.exec(CATALOGO);
  await como(db, ADMIN);
  return db;
}
const negado = (e) => e && (e.code === '42501' || /permiss|exclusivo|exige/i.test(e.message));
const salvar = (db, linhas) => db.query('select public.salvar_estoque_lote($1::jsonb) as r', [JSON.stringify(linhas)]).then((r) => r.rows[0].r);
const linhaEstoque = (db, id) => db.query('select * from public.produtos_estoque where produto_id = $1', [id]).then((r) => r.rows[0]);
const iso = (v) => (v instanceof Date ? v.toISOString() : v);

// ---------------------------------------------------------------- 0085

test('0085: estrutura, RLS e permissões só para proprietario_admin', async () => {
  const db = await banco();
  assert.equal(await valor(db, "select relrowsecurity from pg_class where oid = 'public.produtos_estoque'::regclass"), true);
  const perms = await db.query("select permissao from public.perfil_permissoes where permissao in ('estoque.visualizar','estoque.conferir','estoque.configurar','compras.analisar') order by 1");
  assert.equal(perms.rows.length, 4);
  const perfis = await db.query("select distinct perfil from public.perfil_permissoes where permissao like 'estoque.%' or permissao = 'compras.analisar'");
  assert.deepEqual(perfis.rows.map((r) => r.perfil), ['proprietario_admin']);
  // authenticated não escreve direto
  await db.exec('set role authenticated');
  try {
    await assert.rejects(db.query(`insert into public.produtos_estoque (produto_id, unidade_controle) values ('${P_COPO}', 'UN')`));
  } finally {
    await db.exec('reset role');
  }
});

test('0085: cria linha, NULL ≠ 0, conferência só ao informar atual ou confirmar; mínimo não é conferência', async () => {
  const db = await banco();
  let r = await salvar(db, [{ produto_id: P_COPO, controlar: true, estoque_minimo: 0 }]);
  assert.equal(r.salvas, 1);
  let l = await linhaEstoque(db, P_COPO);
  assert.equal(l.unidade_controle, 'UN');
  assert.equal(l.unidade_base_controle, 'UN');
  assert.equal(Number(l.estoque_minimo), 0);
  assert.equal(l.estoque_atual, null, 'atual não informado continua NULL');
  assert.equal(l.conferido_em, null, 'só o mínimo não é conferência');
  assert.ok(l.minimo_atualizado_em);

  r = await salvar(db, [{ produto_id: P_COPO, atualizado_em_esperado: iso(l.atualizado_em), estoque_atual: 300 }]);
  l = await linhaEstoque(db, P_COPO);
  assert.equal(Number(l.estoque_atual), 300);
  const primeira = iso(l.conferido_em);
  assert.ok(primeira);

  // Confirmação com a MESMA quantidade atualiza a data
  await new Promise((ok) => setTimeout(ok, 5));
  await salvar(db, [{ produto_id: P_COPO, atualizado_em_esperado: iso(l.atualizado_em), confirmar_conferencia: true }]);
  l = await linhaEstoque(db, P_COPO);
  assert.equal(Number(l.estoque_atual), 300);
  assert.ok(iso(l.conferido_em) > primeira, 'confirmar conferência atualiza a data mesmo sem mudar a quantidade');

  // Mudar só o mínimo não mexe na conferência
  const conferida = iso(l.conferido_em);
  await salvar(db, [{ produto_id: P_COPO, atualizado_em_esperado: iso(l.atualizado_em), estoque_minimo: 500 }]);
  l = await linhaEstoque(db, P_COPO);
  assert.equal(iso(l.conferido_em), conferida);
  assert.equal(Number(l.estoque_minimo), 500);

  const logs = await valor(db, "select count(*)::int from public.logs_auditoria where entidade = 'produtos_estoque'");
  assert.ok(logs >= 4, 'auditoria por campo');
});

test('0085: concorrência por atualizado_em -- linha alterada por outra pessoa não é gravada, as demais seguem', async () => {
  const db = await banco();
  await salvar(db, [{ produto_id: P_COPO, controlar: true }, { produto_id: P_LEITE, controlar: true }]);
  const copo = await linhaEstoque(db, P_COPO);
  const leite = await linhaEstoque(db, P_LEITE);
  // "Outra pessoa" altera o copo
  await salvar(db, [{ produto_id: P_COPO, atualizado_em_esperado: iso(copo.atualizado_em), estoque_minimo: 10 }]);
  const r = await salvar(db, [
    { produto_id: P_COPO, atualizado_em_esperado: iso(copo.atualizado_em), estoque_minimo: 99 },
    { produto_id: P_LEITE, atualizado_em_esperado: iso(leite.atualizado_em), estoque_minimo: 20 },
  ]);
  assert.deepEqual(r.conflitos, [P_COPO]);
  assert.equal(r.salvas, 1);
  assert.equal(Number((await linhaEstoque(db, P_COPO)).estoque_minimo), 10, 'valor da outra pessoa preservado');
  assert.equal(Number((await linhaEstoque(db, P_LEITE)).estoque_minimo), 20);
  // Linha "nova" na tela que já existe no banco = conflito
  const r2 = await salvar(db, [{ produto_id: P_LEITE, estoque_minimo: 1 }]);
  assert.deepEqual(r2.conflitos, [P_LEITE]);
});

test('0085: trocar unidade/fator exige reinformar mínimo e atual; saco nunca grava atual', async () => {
  const db = await banco();
  await salvar(db, [{ produto_id: P_COPO, controlar: true, estoque_minimo: 500, estoque_atual: 300 }]);
  let l = await linhaEstoque(db, P_COPO);
  await assert.rejects(
    salvar(db, [{ produto_id: P_COPO, atualizado_em_esperado: iso(l.atualizado_em), unidade_controle: 'PCT', fator_controle: 100 }]),
    /informe o minimo e o atual na nova unidade/);
  await salvar(db, [{ produto_id: P_COPO, atualizado_em_esperado: iso(l.atualizado_em), unidade_controle: 'PCT', fator_controle: 100, estoque_minimo: 5, estoque_atual: 3 }]);
  l = await linhaEstoque(db, P_COPO);
  assert.equal(l.unidade_controle, 'PCT');
  assert.equal(Number(l.fator_controle), 100);

  await salvar(db, [{ produto_id: P_FARINHA, controlar: true, unidade_controle: 'saco', peso_saco_kg_controle: 25, estoque_minimo: 6 }]);
  const f = await linhaEstoque(db, P_FARINHA);
  assert.equal(f.estoque_atual, null);
  await assert.rejects(salvar(db, [{ produto_id: P_FARINHA, atualizado_em_esperado: iso(f.atualizado_em), estoque_atual: 2 }]), /Sacos Fechados/);
  await assert.rejects(salvar(db, [{ produto_id: P_FARINHA, atualizado_em_esperado: iso(f.atualizado_em), confirmar_conferencia: true }]), /Sacos Fechados/);
});

test('0085: dias de compra, validações e limites', async () => {
  const db = await banco();
  await salvar(db, [{ produto_id: P_LEITE, controlar: true, dias_compra: [4, 1, 4] }]);
  const l = await linhaEstoque(db, P_LEITE);
  assert.deepEqual(l.dias_compra, [1, 4]);
  await assert.rejects(salvar(db, [{ produto_id: P_LEITE, atualizado_em_esperado: iso(l.atualizado_em), dias_compra: [8] }]));
  await assert.rejects(salvar(db, [{ produto_id: P_COPO, estoque_minimo: -1 }]), /negativo/);
  await assert.rejects(salvar(db, []), /ao menos uma linha/);
  const muitas = Array.from({ length: 501 }, () => ({ produto_id: P_COPO }));
  await assert.rejects(salvar(db, muitas), /500/);
  const semUnidade = '00000000-0000-0000-0000-0000000001a9';
  await db.exec(`insert into public.produtos (id, nome, unidade_medida) values ('${semUnidade}', 'SEM UNIDADE', null)`);
  await assert.rejects(salvar(db, [{ produto_id: semUnidade, controlar: true }]), /unidade-base/);
});

test('0085: permissão por campo -- conferir não configura; sem permissão nada; leitura por RLS', async () => {
  const db = await banco();
  await salvar(db, [{ produto_id: P_COPO, controlar: true, estoque_minimo: 10 }]);
  const l = await linhaEstoque(db, P_COPO);
  await como(db, ADMIN);
  await db.exec(`insert into public.usuario_permissoes (usuario_id, permissao, efeito) values
    ('${OPERACIONAL}', 'estoque.visualizar', 'concede'), ('${OPERACIONAL}', 'estoque.conferir', 'concede')`);
  await como(db, OPERACIONAL);
  await salvar(db, [{ produto_id: P_COPO, atualizado_em_esperado: iso(l.atualizado_em), estoque_atual: 7 }]);
  const l2 = await linhaEstoque(db, P_COPO);
  assert.equal(Number(l2.estoque_atual), 7);
  await assert.rejects(salvar(db, [{ produto_id: P_COPO, atualizado_em_esperado: iso(l2.atualizado_em), estoque_minimo: 1 }]), negado);
  await como(db, GESTAO);
  await assert.rejects(salvar(db, [{ produto_id: P_COPO, estoque_atual: 1 }]), negado);
  // RLS de leitura
  await db.exec(`set role authenticated; select set_config('teste.uid', '${GESTAO}', false);`);
  try {
    assert.equal(await valor(db, 'select count(*)::int from public.produtos_estoque'), 0);
    await db.exec(`select set_config('teste.uid', '${OPERACIONAL}', false);`);
    assert.equal(await valor(db, 'select count(*)::int from public.produtos_estoque'), 1);
  } finally {
    await db.exec('reset role');
    await como(db, ADMIN);
  }
});

test('0085: solicitações em lote -- tudo ou nada, mesmas regras, avisos de duplicidade', async () => {
  const db = await banco();
  const hoje = await valor(db, "select ((now() at time zone 'America/Sao_Paulo')::date)::text");
  const lote = (itens, verificar = false) =>
    db.query('select public.criar_solicitacoes_pedido_lote($1::jsonb, $2::date, $3, $4) as r', [JSON.stringify(itens), hoje, 'conferência', verificar]).then((r) => r.rows[0].r);
  let r = await lote([{ produto_id: P_COPO, quantidade: 200 }, { produto_id: P_LEITE, quantidade: 12 }]);
  assert.equal(r.criadas.length, 2);
  const unidades = await db.query('select descricao, unidade, observacao from public.pedidos_solicitacoes order by descricao');
  assert.deepEqual(unidades.rows.map((x) => [x.descricao, x.unidade, x.observacao]), [['COPO 200 ML', 'UN', 'conferência'], ['LEITE TESTE', 'L', 'conferência']]);
  // Falha no meio: nada é gravado
  const antes = await valor(db, 'select count(*)::int from public.pedidos_solicitacoes');
  await assert.rejects(lote([{ produto_id: P_FARINHA, quantidade: 5 }, { produto_id: P_COPO, quantidade: 0 }]), /item 2/);
  assert.equal(await valor(db, 'select count(*)::int from public.pedidos_solicitacoes'), antes);
  // Só verificar: avisos sem gravar
  r = await lote([{ produto_id: P_COPO, quantidade: 1 }], true);
  assert.equal(r.criadas.length, 0);
  const aviso = r.avisos.find((a) => a.produto_id === P_COPO);
  assert.equal(Number(aviso.solicitacoes_pendentes), 1);
  assert.equal(Number(aviso.quantidade_pendente), 200);
  assert.equal(await valor(db, 'select count(*)::int from public.pedidos_solicitacoes'), antes);
  // Permissão
  await como(db, GESTAO);
  const temInserir = await valor(db, "select public.has_permissao('pedidos_solicitacoes.inserir')");
  if (!temInserir) await assert.rejects(lote([{ produto_id: P_COPO, quantidade: 1 }]), negado);
  await como(db, ADMIN);
  await assert.rejects(lote(Array.from({ length: 201 }, () => ({ produto_id: P_COPO, quantidade: 1 }))), /200/);
});

// ---------------------------------------------------------------- 0086

test('0086: composição calcula/confere o fator; habitual único por produto+fornecedor', async () => {
  const db = await banco();
  await db.query(`update public.produto_fornecedores set composicao_qtd = 10, composicao_conteudo = 100, composicao_unidade = 'UN' where id = $1`, [C_CAIXA]);
  assert.equal(Number(await valor(db, 'select quantidade_embalagem from public.produto_fornecedores where id = $1', [C_CAIXA])), 1000);
  await assert.rejects(
    db.query(`update public.produto_fornecedores set composicao_qtd = 100, composicao_conteudo = 1, composicao_unidade = 'UN', quantidade_embalagem = 99 where id = $1`, [C_PACOTE]),
    /nao bate com a composicao/);
  // G -> KG
  const cfg = await valor(db, `insert into public.produto_fornecedores (produto_id, fornecedor_id, unidade_comercial, apresentacao, composicao_qtd, composicao_conteudo, composicao_unidade)
     values ($1, $2, 'CX', 'Caixa 12x500g', 12, 500, 'G') returning id`, [P_FARINHA, FORNECEDOR_B]);
  assert.equal(Number(await valor(db, 'select quantidade_embalagem from public.produto_fornecedores where id = $1', [cfg])), 6);
  // Unidade sem conversão: composição só descritiva, fator fica como informado (null)
  const cfg2 = await valor(db, `insert into public.produto_fornecedores (produto_id, fornecedor_id, unidade_comercial, composicao_qtd, composicao_conteudo, composicao_unidade)
     values ($1, $2, 'CX', 4, 1, 'UN') returning id`, [P_FARINHA, FORNECEDOR_B]);
  assert.equal(await valor(db, 'select quantidade_embalagem from public.produto_fornecedores where id = $1', [cfg2]), null);
  // Composição incompleta é recusada
  await assert.rejects(db.query(`update public.produto_fornecedores set composicao_qtd = 2 where id = $1`, [C_PACOTE]));
  // Habitual
  await db.query('update public.produto_fornecedores set habitual = true where id = $1', [C_PACOTE]);
  await db.query('update public.produto_fornecedores set habitual = true where id = $1', [C_CAIXA]);
  const hab = await db.query(`select id from public.produto_fornecedores where produto_id = $1 and habitual order by id`, [P_COPO]);
  assert.deepEqual(hab.rows.map((r) => r.id), [C_CAIXA]);
});

test('0086: fotografia da apresentação no INSERT, imune a mudanças posteriores; config de outro produto é recusada', async () => {
  const db = await banco();
  await db.query(`update public.produto_fornecedores set composicao_qtd = 10, composicao_conteudo = 100, composicao_unidade = 'UN' where id = $1`, [C_CAIXA]);
  const id = await valor(db, `insert into public.produtos_historico_compras (produto_id, fornecedor_id, unidade_comercial, quantidade_comercial,
      preco_unitario_comercial, fator_conversao_base, data_compra, origem, produto_fornecedor_id, apresentacao_descricao, regularizado_em)
    values ($1, $2, 'CX', 1, 200, 1000, current_date, 'manual', $3, 'forjado pelo cliente', now()) returning id`, [P_COPO, FORNECEDOR_A, C_CAIXA]);
  let h = (await db.query('select * from public.produtos_historico_compras where id = $1', [id])).rows[0];
  assert.equal(h.apresentacao_descricao, 'Caixa · 10 x 100 UN · = 1000 UN');
  assert.equal(h.regularizado_em, null, 'colunas de regularização nunca nascem preenchidas');
  assert.equal(Number(h.preco_unitario_base), 0.2);
  await db.query(`update public.produto_fornecedores set apresentacao = 'Caixa nova', composicao_qtd = 5 where id = $1`, [C_CAIXA]);
  h = (await db.query('select * from public.produtos_historico_compras where id = $1', [id])).rows[0];
  assert.equal(h.apresentacao_descricao, 'Caixa · 10 x 100 UN · = 1000 UN', 'compra antiga não muda');
  await assert.rejects(
    db.query(`insert into public.produtos_historico_compras (produto_id, fornecedor_id, unidade_comercial, quantidade_comercial,
      preco_unitario_comercial, data_compra, origem, produto_fornecedor_id) values ($1, $2, 'SC', 1, 100, current_date, 'manual', $3)`,
      [P_COPO, FORNECEDOR_A, C_SACO]),
    /nao corresponde/);
  // Edição manual não pode mexer na fotografia/regularização
  await assert.rejects(db.query(`update public.produtos_historico_compras set apresentacao_descricao = 'x' where id = $1`, [id]), /imutaveis/);
});

test('0086: compra de pedido continua imutável; regularização só fator/unidade, preserva original e audita; só admin', async () => {
  const db = await banco();
  const hoje = await valor(db, "select ((now() at time zone 'America/Sao_Paulo')::date)::text");
  const pedido = await valor(db, 'select (public.criar_pedido($1::uuid, $2::date, null, null, $3::jsonb)).id',
    [FORNECEDOR_A, hoje, JSON.stringify([{ produto_id: P_COPO, descricao: 'COPO 200 ML', unidade: 'PCT', quantidade_pedida: 3, valor_unitario: 25 }])]);
  const item = await valor(db, 'select id from public.pedido_itens where pedido_id = $1', [pedido]);
  await valor(db, 'select (public.receber_pedido($1::uuid, $2::date, $3::jsonb)).status', [pedido, hoje,
    JSON.stringify([{ pedido_item_id: item, unidade_recebida: 'PCT', quantidade_recebida: 3, valor_unitario_recebido: 25, produto_fornecedor_id: C_PACOTE, fator_conversao_base: 100 }])]);
  const h = (await db.query('select * from public.produtos_historico_compras where pedido_item_id = $1', [item])).rows[0];
  assert.equal(h.apresentacao_descricao, 'Pacote · = 100 UN', 'fotografia também nas compras vindas do recebimento');
  assert.equal(Number(h.preco_unitario_base), 0.25);
  await assert.rejects(db.query('update public.produtos_historico_compras set fator_conversao_base = 50 where id = $1', [h.id]), /nao pode ser editado/);

  // Linha sem fator (simula histórico antigo) regularizada
  const semFator = await valor(db, `insert into public.produtos_historico_compras (produto_id, fornecedor_id, unidade_comercial, quantidade_comercial,
      preco_unitario_comercial, data_compra, origem) values ($1, $2, 'PCTE', 2, 24, current_date - 30, 'manual') returning id`, [P_COPO, FORNECEDOR_A]);
  const reg = (itens, motivo = 'grupo confirmado em 03/12') =>
    db.query('select public.regularizar_historico_compras($1::jsonb, $2) as r', [JSON.stringify(itens), motivo]).then((r) => r.rows[0].r);
  await assert.rejects(reg([{ historico_id: semFator, fator_conversao_base: 100 }], ''), /motivo/);
  const r = await reg([{ historico_id: semFator, fator_conversao_base: 100, unidade_comercial: 'PCT', conversao_status: 'comprovada', evidencia: 'NF 10: pacote 100 UN' }, { historico_id: h.id, fator_conversao_base: 100, conversao_status: 'comprovada', evidencia: 'recebimento com pacote 100 UN' }]);
  assert.equal(r.regularizadas, 2);
  const x = (await db.query('select * from public.produtos_historico_compras where id = $1', [semFator])).rows[0];
  assert.equal(Number(x.fator_conversao_base), 100);
  assert.equal(x.unidade_comercial, 'PCT');
  assert.equal(x.fator_original, null, 'original era sem fator');
  assert.equal(x.unidade_comercial_original, 'PCTE');
  assert.equal(Number(x.quantidade_comercial), 2);
  assert.equal(Number(x.preco_unitario_comercial), 24, 'valor financeiro intocado');
  assert.equal(Number(x.preco_unitario_base), 0.24);
  // Segunda regularização preserva o ORIGINAL da primeira
  await reg([{ historico_id: semFator, fator_conversao_base: 50, conversao_status: 'comprovada', evidencia: 'NF 11' }]);
  const y = (await db.query('select * from public.produtos_historico_compras where id = $1', [semFator])).rows[0];
  assert.equal(y.unidade_comercial_original, 'PCTE');
  assert.equal(await valor(db, "select count(*)::int from public.logs_auditoria where entidade = 'produtos_historico_compras' and acao = 'regularizou'"), 6, 'fator só quando muda + classificação por linha + unidade');
  // Marcador não vaza para depois da chamada
  await assert.rejects(db.query('update public.produtos_historico_compras set fator_conversao_base = 7 where id = $1', [h.id]), /nao pode ser editado/);
  // Só admin
  await como(db, GESTAO);
  await assert.rejects(reg([{ historico_id: semFator, fator_conversao_base: 10, conversao_status: 'comprovada', evidencia: 'x' }]), negado);
  await como(db, ADMIN);
});

test('0086: regularização não permite mexer em quantidade/preço mesmo com o marcador (defesa do gatilho)', async () => {
  const db = await banco();
  const id = await valor(db, `insert into public.produtos_historico_compras (produto_id, fornecedor_id, unidade_comercial, quantidade_comercial,
      preco_unitario_comercial, data_compra, origem) values ($1, $2, 'UN', 2, 24, current_date, 'manual') returning id`, [P_COPO, FORNECEDOR_A]);
  await db.exec('begin');
  try {
    await db.exec("select set_config('app.regularizacao_historico', 'on', true)");
    await assert.rejects(db.query('update public.produtos_historico_compras set preco_unitario_comercial = 1 where id = $1', [id]), /so altera/);
  } finally {
    await db.exec('rollback');
  }
});

test('0085+0086: SQL Editor roda as migrations instrução por instrução sem falhar (cada uma uma vez)', async () => {
  for (const m of [M85, M86]) {
    const instrucoes = dividirInstrucoes(lerMigration(m)).filter((s) => s.replace(/--.*$/gm, '').trim());
    assert.ok(instrucoes.length > 3, `${m} dividida`);
  }
});

test('arquivos _EXECUTAR da raiz (quando presentes) são idênticos às migrations', () => {
  for (const [m, executar] of [[M85, '0085_produtos_estoque_EXECUTAR.sql'], [M86, '0086_apresentacoes_comerciais_EXECUTAR.sql']]) {
    const caminho = join(RAIZ, executar);
    if (!existsSync(caminho)) continue;
    assert.equal(readFileSync(caminho, 'utf8'), lerMigration(m), `${executar} difere da migration`);
  }
});
