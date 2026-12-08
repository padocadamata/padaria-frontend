// HOMOLOGAÇÃO LOCAL -- frente Produtos/Estoque/Compras. Roda NA CÓPIA
// temporária (chamado por preparar.mjs): monta um banco PGlite com TODAS as
// migrations reais (0001..0086, inclusive as de Produção que o ambiente dos
// testes de Pedidos pula), sobre os mesmos stubs do Supabase usados nos
// testes, carrega dados FICTÍCIOS e grava o retrato em
// homologacao/produtos-estoque/banco.retrato (lido por /api/homologacao).
//
// Migrations que conferem contagens/nomes de DADOS reais de produção (ex.:
// 0012 "Francês", 0034 "30 receitas") abortariam num banco vazio: só nelas,
// e só nesta cópia, as guardas viram aviso (mesma técnica do diagnóstico).
// Nenhuma regra de negócio é alterada.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '..', '..');
const { PGlite } = await import('@electric-sql/pglite');

const harness = readFileSync(path.join(raiz, 'supabase', 'tests', 'ambiente_pedidos.mjs'), 'utf8');
const STUBS = harness.match(/const STUBS = `([\s\S]*?)`;/)[1];
const PULAR = new Set(['0002', '0005', '0006', '0008', '0009']);

const t0 = Date.now();
const db = new PGlite();
await db.exec(STUBS);
// Estruturas LEGADAS sem migration de criação (existem no banco real).
await db.exec(`
  alter table public.receitas add column tipo varchar(50) check (tipo in ('doce','salgada')), add column grupo varchar(10),
    add column temp_forno_celsius integer, add column tempo_coccao_minutos integer,
    add column tempo_fermentacao_natural_horas numeric, add column tempo_fermentacao_climatica_horas numeric;
  create table public.cotacoes (id uuid primary key default gen_random_uuid(), produto_id uuid, fornecedor_id uuid, preco numeric, criado_em timestamptz default now());
`);
const avisos = [];
for (const arquivo of readdirSync(path.join(raiz, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql')).sort()) {
  if (PULAR.has(arquivo.split('_')[0])) continue;
  const sql = readFileSync(path.join(raiz, 'supabase', 'migrations', arquivo), 'utf8');
  try {
    await db.exec(sql);
  } catch (e) {
    await db.exec('rollback').catch(() => {});
    await db.exec(sql.replace(/raise exception/gi, 'raise notice'));
    avisos.push(arquivo);
  }
}

const A = '00000000-0000-0000-0000-00000000000a';
const G = '00000000-0000-0000-0000-00000000000c';
const P = '00000000-0000-0000-0000-00000000000d';
const C = '00000000-0000-0000-0000-00000000000e';
const u = (n) => `'00000000-0000-0000-0000-${String(n).padStart(12, '0')}'`;
const H = 'current_date';

await db.exec(`
set session_replication_role = replica;
insert into auth.users (id, email) values ('${A}','admin@homologacao.invalid'),('${G}','gestao@homologacao.invalid'),('${P}','producao@homologacao.invalid'),('${C}','conferente@homologacao.invalid');
insert into public.usuarios (id, nome, email, perfil, ativo) values
  ('${A}','Admin Teste','admin@homologacao.invalid','proprietario_admin',true),
  ('${G}','Gestão Teste','gestao@homologacao.invalid','gestao',true),
  ('${P}','Produção Teste','producao@homologacao.invalid','operacional',true),
  ('${C}','Conferente Teste','conferente@homologacao.invalid','operacional',true);
-- Conferente: só estoque (ver + conferir), por concessão individual.
insert into public.usuario_permissoes (usuario_id, permissao, efeito) values
  ('${C}','estoque.visualizar','concede'),('${C}','estoque.conferir','concede');
-- Produção Teste: garante o acesso de Produção > Produtos (como o perfil operacional real).
insert into public.usuario_permissoes (usuario_id, permissao, efeito) values
  ('${P}','produtos_producao.visualizar','concede'),('${P}','produtos_producao.editar','concede'),('${P}','catalogo_produtos.visualizar','nega');

insert into public.catalogo_secoes (id, nome) values (${u(901)},'Insumos'),(${u(902)},'Embalagens'),(${u(903)},'Revenda'),(${u(904)},'Produção própria') on conflict do nothing;
insert into public.catalogo_categorias (id, nome) values (${u(911)},'Farinhas'),(${u(912)},'Laticínios'),(${u(913)},'Açúcares'),(${u(914)},'Descartáveis'),(${u(915)},'Bebidas'),(${u(916)},'Pães'),(${u(917)},'Confeitaria') on conflict do nothing;
insert into public.producao_tipos (valor, ativo) values ('doce', true), ('salgada', true) on conflict do nothing;
insert into public.producao_grupos (valor, ativo) values ('A', true), ('B', true), ('C', true) on conflict do nothing;

insert into public.fornecedores (id, nome, nome_fantasia, ativo, modalidade_compra) values
  (${u(301)},'MOINHO A LTDA','MOINHO A',true,'pedido_com_entrega'),
  (${u(302)},'MERCADO B LTDA','MERCADO B',true,'compra_presencial'),
  (${u(303)},'DISTRIBUIDORA C LTDA','DISTRIBUIDORA C',true,'pedido_com_entrega');

insert into public.produtos (id, nome, unidade_medida, ativo, codigo_g3, secao_id, categoria_id, disponivel_encomenda, disponivel_interesse_cliente) values
  (${u(101)},'FARINHA DE TRIGO TIPO 1','KG',true,null,${u(901)},${u(911)},false,false),
  (${u(102)},'FARINHA ESPECIAL','KG',true,null,${u(901)},${u(911)},false,false),
  (${u(103)},'AÇÚCAR REFINADO','kg',true,null,${u(901)},${u(913)},false,false),
  (${u(104)},'LEITE INTEGRAL 1 L','L',true,null,${u(901)},${u(912)},false,false),
  (${u(105)},'MANTEIGA SEM SAL','KG',true,null,${u(901)},${u(912)},false,false),
  (${u(106)},'OVOS','UN',true,null,${u(901)},null,false,false),
  (${u(107)},'FERMENTO SECO','GR',true,null,${u(901)},null,false,false),
  (${u(108)},'PALITO DE CHOCOLATE','KG',true,null,${u(901)},${u(917)},false,false),
  (${u(109)},'MINI DONUTS DE CHOCOLATE','CX',true,null,${u(903)},${u(917)},false,false),
  (${u(110)},'COPO DESCARTÁVEL 200 ML','UN',true,null,${u(902)},${u(914)},false,false),
  (${u(111)},'BOBINA TÉRMICA','UN',true,null,${u(902)},${u(914)},false,false),
  (${u(112)},'SACO DE LIXO 100 L','UN',true,null,${u(902)},${u(914)},false,false),
  (${u(113)},'REFRIGERANTE LATA 350 ML','UN',true,'5001',${u(903)},${u(915)},false,true),
  (${u(114)},'PÃO DE FORMA','UN',true,'5002',${u(903)},${u(916)},false,true),
  (${u(115)},'PÃO FRANCÊS','KG',true,'10',${u(904)},${u(916)},true,true),
  (${u(116)},'PÃO DE QUEIJO','UN',true,'34',${u(904)},${u(916)},true,true),
  (${u(117)},'BOLO DE CENOURA','UN',true,'20',${u(904)},${u(917)},true,true),
  (${u(118)},'SONHO','UN',true,'40',${u(904)},${u(917)},true,true),
  (${u(119)},'PRODUTO SEM CLASSIFICAÇÃO','UN',true,null,null,null,false,false),
  (${u(120)},'CHOCOLATE EM PÓ','KG',true,null,${u(901)},${u(917)},false,false);

insert into public.receitas (id, nome, ativo, catalogo_produto_id, tipo, grupo, controlado_producao, controlar_expositor, prazo_expositor_dias, rendimento_quantidade, unidade_medida_saida) values
  (${u(201)},'PÃO FRANCÊS',true,${u(115)},'salgada','A',true,false,null,25,'un'),
  (${u(202)},'PÃO DE QUEIJO',true,${u(116)},'salgada','B',true,true,1,null,null),
  (${u(203)},'BOLO DE CENOURA',true,${u(117)},'doce','C',true,true,2,12,'fatias'),
  (${u(204)},'SONHO',true,${u(118)},'doce','C',false,false,null,null,null);
insert into public.producao_registros (id, data, turno, receita_id, origem, status, quantidade_produzida) values
  (${u(801)}, ${H} - 1, 'manha', ${u(203)}, 'manual', 'aberto', 10);
insert into public.producao_expositor_lotes (producao_registro_id, quantidade_enviada, data_entrada, prazo_dias_snapshot, data_prevista_retirada)
  values (${u(801)}, 5, ${H} - 1, 2, ${H} + 1);
insert into public.planejamento_producao (data, turno, receita_id, quantidade_planejada) values
  (${H} + 1, 'manha', ${u(203)}, 20), (${H} + 2, 'manha', ${u(203)}, 20), (${H} + 1, 'manha', ${u(201)}, 30);

insert into public.produto_fornecedores (id, produto_id, fornecedor_id, unidade_comercial, apresentacao, quantidade_embalagem, ativo, controla_sacos_fechados, peso_por_saco_kg) values
  (${u(401)}, ${u(101)}, ${u(301)}, 'SC', 'Saco 25 kg', 25, true, true, 25),
  (${u(402)}, ${u(102)}, ${u(301)}, 'SC', 'Saco 25 kg', 25, true, true, 25),
  (${u(403)}, ${u(102)}, ${u(303)}, 'SC', 'Saco 50 kg', 50, true, true, 50),
  (${u(404)}, ${u(106)}, ${u(302)}, 'BD', 'Bandeja', null, true, false, null),
  (${u(405)}, ${u(110)}, ${u(303)}, 'PCT', 'Pacote', null, true, false, null),
  (${u(406)}, ${u(110)}, ${u(303)}, 'CX', 'Caixa', null, true, false, null),
  (${u(407)}, ${u(110)}, ${u(302)}, 'PCT', 'Pacote', null, true, false, null),
  (${u(408)}, ${u(111)}, ${u(302)}, 'CX', 'Caixa', null, true, false, null),
  (${u(409)}, ${u(112)}, ${u(302)}, 'PCTE', 'Pacote', null, true, false, null),
  (${u(410)}, ${u(108)}, ${u(303)}, 'CX', 'Caixa 2 kg', null, true, false, null),
  (${u(411)}, ${u(113)}, ${u(302)}, 'FD', 'Fardo', null, true, false, null),
  (${u(412)}, ${u(104)}, ${u(302)}, 'L', null, 1, true, false, null);

insert into public.sacos_fechados_movimentacoes (produto_fornecedor_id, quantidade_sacos, peso_por_saco_kg_snapshot, tipo, origem) values
  (${u(401)}, 10, 25, 'saldo_inicial', 'carga_inicial'), (${u(401)}, -6, 25, 'abertura', 'abertura_manual'),
  (${u(402)}, 3, 25, 'saldo_inicial', 'carga_inicial'), (${u(403)}, 1, 50, 'saldo_inicial', 'carga_inicial');

-- Pedido aguardando entrega (açúcar) e solicitação pendente (ovos).
insert into public.pedidos (id, fornecedor_id, data_pedido, previsao_entrega, status, modalidade_compra) values
  (${u(501)}, ${u(301)}, ${H} - 1, ${H} + 1, 'aguardando_entrega', 'pedido_com_entrega');
insert into public.pedido_itens (id, pedido_id, produto_id, descricao, quantidade_pedida, unidade) values
  (${u(601)}, ${u(501)}, ${u(103)}, 'AÇÚCAR REFINADO', 30, 'kg');
insert into public.pedidos_solicitacoes (produto_id, descricao, unidade, quantidade, data_solicitacao, status, criado_por) values
  (${u(106)}, 'OVOS', 'UN', 60, ${H} - 1, 'pendente', '${A}');
set session_replication_role = origin;
`);

// Composição das apresentações (gatilho 0086 calcula o fator) e habituais.
await db.exec(`
update public.produto_fornecedores set composicao_qtd = 30, composicao_conteudo = 1, composicao_unidade = 'UN', habitual = true where id = ${u(404)};
update public.produto_fornecedores set composicao_qtd = 100, composicao_conteudo = 1, composicao_unidade = 'UN', habitual = true where id = ${u(405)};
update public.produto_fornecedores set composicao_qtd = 10, composicao_conteudo = 100, composicao_unidade = 'UN' where id = ${u(406)};
update public.produto_fornecedores set composicao_qtd = 50, composicao_conteudo = 1, composicao_unidade = 'UN', habitual = true where id = ${u(407)};
update public.produto_fornecedores set composicao_qtd = 1, composicao_conteudo = 2, composicao_unidade = 'KG', habitual = true where id = ${u(410)};
update public.produto_fornecedores set composicao_qtd = 6, composicao_conteudo = 1, composicao_unidade = 'UN', habitual = true where id = ${u(411)};
`);

// Histórico de compras (lançamentos manuais e compras presenciais), ~200 dias.
// Inserido como linhas normais: o gatilho grava a fotografia da apresentação.
const compras = [];
function compra(produto, fornecedor, config, unidade, qtd, preco, fator, diasAtras, obs = null) {
  compras.push(`(${u(produto)}, ${u(fornecedor)}, ${config ? u(config) : 'null'}, '${unidade}', ${qtd}, ${preco}, ${fator ?? 'null'}, ${H} - ${diasAtras}, 'manual', ${obs ? `'${obs}'` : 'null'})`);
}
for (let d = 196; d >= 3; d -= 3) compra(104, 302, 412, 'L', 36, (4.4 + (196 - d) * 0.002).toFixed(2), 1, d);
for (let d = 182; d >= 7; d -= 7) compra(106, 302, 404, 'BD', 2, (27 + ((d / 7) % 3)).toFixed(2), 30, d);
for (let d = 170; d >= 14; d -= 14) compra(101, 301, 401, 'SC', 4, (78 + ((d / 14) % 4)).toFixed(2), 25, d);
for (let d = 160; d >= 20; d -= 20) compra(110, 303, 405, 'PCT', 3, 25, 100, d);
compra(110, 303, 406, 'CX', 1, 200, 1000, 12);
compra(110, 302, null, 'PCT', 1, 26, null, 2, 'pacote do mercado sem composição informada');
for (let d = 150; d >= 30; d -= 30) compra(105, 302, null, 'KG', 5, (38 + (d % 4)).toFixed(2), 1, d);
compra(108, 303, 410, 'CX', 2, 96, 2, 40);
compra(108, 303, null, 'CX', 1, 95, null, 90);
compra(109, 302, null, 'CX', 1, 120, null, 60);
compra(109, 302, null, 'CX', 2, 12, null, 30);
compra(109, 302, null, 'CX', 1, 118, null, 3);
compra(111, 302, 408, 'CX', 1, 180, null, 45);
compra(112, 302, 409, 'PCTE', 2, 19.9, null, 25);
compra(113, 302, 411, 'FD', 4, 21, 6, 10);
compra(113, 302, 411, 'FD', 3, 22.5, 6, 40);
compra(120, 301, null, 'KG', 2, 32, 1, 400); // compra antiga: menor preço fora dos "3 meses" de antes
compra(120, 302, null, 'KG', 1, 41, 1, 20);
await db.exec(`insert into public.produtos_historico_compras (produto_id, fornecedor_id, produto_fornecedor_id, unidade_comercial, quantidade_comercial,
  preco_unitario_comercial, fator_conversao_base, data_compra, origem, observacao) values ${compras.join(',\n')};`);

// Regularização (0086 v3.3) para a avaliação operacional:
//  - caixa de leite lançada como litro (com fator 1) -> o R3 marca como AMBÍGUA;
//  - compra antiga do copo sem unidade-base anotada -> unidade-base PRESUMIDA;
//  - palito em CX sem fator, comprovado com evidência (como faria o R4);
//  - R3 real aplicado ao banco fictício (COMMIT).
await db.exec(`
insert into public.produtos_historico_compras (produto_id, fornecedor_id, unidade_comercial, quantidade_comercial, preco_unitario_comercial,
  fator_conversao_base, data_compra, origem, observacao)
values (${u(104)}, ${u(303)}, 'L', 1, 158, 1, ${H} - 5, 'manual', 'caixa com 36 L lançada como 1 L');
alter table public.produtos_historico_compras disable trigger produtos_historico_compras_protecao_trigger;
insert into public.produtos_historico_compras (produto_id, fornecedor_id, unidade_comercial, quantidade_comercial, preco_unitario_comercial,
  fator_conversao_base, data_compra, origem, observacao, unidade_base_no_momento, unidade_base_presumida, criado_em)
values (${u(110)}, ${u(303)}, 'PCT', 2, 22, 100, ${H} - 420, 'manual', 'compra antiga (antes da fotografia da unidade-base)', null, 'UN', now() - interval '420 days');
alter table public.produtos_historico_compras enable trigger produtos_historico_compras_protecao_trigger;
select set_config('teste.uid', '${A}', false);
select public.regularizar_historico_compras(
  (select jsonb_agg(jsonb_build_object('historico_id', id, 'fator_conversao_base', 2, 'conversao_status', 'comprovada',
          'evidencia', 'NF fictícia 1234: caixa com 2 KG'))
     from public.produtos_historico_compras where produto_id = ${u(108)} and fator_conversao_base is null),
  'Homologação: palito em CX comprovado com nota fiscal');
`);
const r3 = readFileSync(path.join(raiz, 'docs', 'produtos-estoque-compras', 'regularizacao', 'R3_compras_ambiguas_fora_da_comparacao_EXECUTAR.sql'), 'utf8')
  .replace(/v_admin\s+uuid := null;/, `v_admin uuid := '${A}';`)
  .replace(/ROLLBACK;\s+-- troque por COMMIT depois de conferir/, 'COMMIT;');
await db.exec(r3);

// Estoque gerencial (0085): alguns produtos controlados; nada inicializado como zero.
await db.exec(`
insert into public.produtos_estoque (produto_id, controlar, unidade_controle, fator_controle, unidade_base_controle, peso_saco_kg_controle, estoque_minimo, estoque_atual, conferido_em, minimo_atualizado_em, dias_compra) values
  (${u(101)}, true, 'saco', 1, 'KG', 25, 6, null, null, now(), '{4}'),
  (${u(102)}, true, 'saco', 1, 'KG', 25, 4, null, null, now(), null),
  (${u(103)}, true, 'kg', 1, 'kg', null, 20, 8, now() - interval '2 days', now(), null),
  (${u(104)}, true, 'L', 1, 'L', null, 40, 52, now() - interval '1 day', now(), '{1,4}'),
  (${u(105)}, true, 'KG', 1, 'KG', null, 10, 11, now() - interval '1 day', now(), null),
  (${u(106)}, true, 'UN', 1, 'UN', null, 90, 40, now() - interval '1 day', now(), '{2}'),
  (${u(107)}, true, 'GR', 1, 'GR', null, 2000, null, null, now(), null),
  (${u(110)}, true, 'PCT', 100, 'UN', null, 5, 3, now() - interval '3 days', now(), null),
  (${u(120)}, true, 'KG', 1, 'UN', null, 5, 3, now() - interval '10 days', now(), null);
update public.usuarios set nome = nome;
`);

// Só para conferir a matriz do Planejamento com volume próximo do real:
// HOMOLOGACAO_VOLUME=150 node montar-banco.mjs (o padrão não cria nada).
const volume = Number(process.env.HOMOLOGACAO_VOLUME || 0);
if (volume > 0) {
  const valores = [];
  for (let i = 1; i <= volume; i++) {
    const id = `00000000-0000-0000-0000-${String(5000 + i).padStart(12, '0')}`;
    valores.push(`('${id}', 'ITEM DE VOLUME ${String(i).padStart(3, '0')}', 'UN', true)`);
  }
  await db.exec(`insert into public.produtos (id, nome, unidade_medida, ativo) values ${valores.join(',')};`);
  const estoque = [];
  for (let i = 1; i <= volume; i++) {
    const id = `00000000-0000-0000-0000-${String(5000 + i).padStart(12, '0')}`;
    estoque.push(`('${id}', true, 'UN', 1, 'UN', 10, ${i % 3 === 0 ? 4 : 12}, now(), now(), '{${(i % 7) + 1}}')`);
  }
  await db.exec(`insert into public.produtos_estoque (produto_id, controlar, unidade_controle, fator_controle, unidade_base_controle, estoque_minimo, estoque_atual, conferido_em, minimo_atualizado_em, dias_compra) values ${estoque.join(',')};`);
  console.log(`[homologação] volume: ${volume} produtos extras controlados (só conferência de layout).`);
}

const retrato = await db.dumpDataDir('none');
writeFileSync(path.join(aqui, 'banco.retrato'), Buffer.from(await retrato.arrayBuffer()));
await db.close();
console.log(`[homologação Produtos/Estoque] banco montado: migrations 0001..0086 (${avisos.length} com guardas de dados neutralizadas), ${compras.length} compras fictícias (${Math.round((Date.now() - t0) / 1000)} s).`);
