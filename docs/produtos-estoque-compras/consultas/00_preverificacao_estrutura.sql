-- =====================================================================
-- PADOCA DA MATA | Produtos, Ficha Técnica, Estoque e Compras
-- 00 — PRÉ-VERIFICAÇÃO DA ESTRUTURA (SOMENTE LEITURA)
-- =====================================================================
-- O que faz: confere se TODAS as tabelas/colunas usadas pelos arquivos
-- 01 a 09 existem no banco real, e lista colunas EXTRAS (legadas, sem
-- migration de criação) de produtos/receitas.
-- Uma única instrução SELECT. Lê apenas o catálogo do PostgreSQL
-- (information_schema). Não lê nenhum dado de negócio. Não escreve nada.
--
-- Resultado esperado: nenhuma linha "FALTA". Se houver, NÃO rodar os
-- arquivos seguintes e enviar este resultado (algum arquivo vai falhar).
-- As linhas "EXTRA" são informativas (ex.: produtos.estoque_minimo legado).
-- =====================================================================
with esperado(tabela, coluna) as (
  values
  ('produtos','id'),('produtos','nome'),('produtos','codigo_g3'),('produtos','codigo_barras'),
  ('produtos','secao_id'),('produtos','categoria_id'),('produtos','unidade_medida'),('produtos','ativo'),
  ('produtos','disponivel_interesse_cliente'),('produtos','disponivel_encomenda'),
  ('catalogo_secoes','id'),('catalogo_categorias','id'),
  ('receitas','id'),('receitas','nome'),('receitas','codigo_g3'),('receitas','ativo'),('receitas','tipo'),
  ('receitas','grupo'),('receitas','controlado_producao'),('receitas','rendimento_quantidade'),
  ('receitas','unidade_medida_saida'),('receitas','controlar_expositor'),('receitas','prazo_expositor_dias'),
  ('receitas','catalogo_produto_id'),
  ('receita_ingredientes','receita_id'),
  ('producao_registros','id'),('producao_registros','receita_id'),
  ('planejamento_producao','receita_id'),('planejamento_producao','data'),
  ('producao_expositor_lotes','producao_registro_id'),('producao_expositor_lotes','concluido_em'),
  ('g3_vendas','numero'),('g3_vendas','data'),('g3_vendas','itens_estado'),
  ('g3_venda_itens','numero'),('g3_venda_itens','codigo'),('g3_venda_itens','descricao'),
  ('g3_venda_itens','quantidade'),
  ('pedidos','id'),('pedidos','fornecedor_id'),('pedidos','status'),('pedidos','modalidade_compra'),
  ('pedido_itens','id'),('pedido_itens','pedido_id'),('pedido_itens','produto_id'),('pedido_itens','descricao'),
  ('pedido_itens','quantidade_pedida'),('pedido_itens','unidade'),('pedido_itens','quantidade_recebida'),
  ('pedido_itens','unidade_recebida'),
  ('pedidos_solicitacoes','id'),('pedidos_solicitacoes','produto_id'),('pedidos_solicitacoes','descricao'),
  ('pedidos_solicitacoes','status'),('pedidos_solicitacoes','data_solicitacao'),
  ('produtos_historico_compras','id'),('produtos_historico_compras','produto_id'),
  ('produtos_historico_compras','fornecedor_id'),('produtos_historico_compras','pedido_item_id'),
  ('produtos_historico_compras','produto_fornecedor_id'),('produtos_historico_compras','origem'),
  ('produtos_historico_compras','data_compra'),('produtos_historico_compras','unidade_comercial'),
  ('produtos_historico_compras','quantidade_comercial'),('produtos_historico_compras','preco_unitario_comercial'),
  ('produtos_historico_compras','fator_conversao_base'),('produtos_historico_compras','preco_unitario_base'),
  ('produtos_historico_compras','unidade_base_no_momento'),
  ('produto_fornecedores','id'),('produto_fornecedores','produto_id'),('produto_fornecedores','fornecedor_id'),
  ('produto_fornecedores','unidade_comercial'),('produto_fornecedores','apresentacao'),
  ('produto_fornecedores','quantidade_embalagem'),('produto_fornecedores','ativo'),
  ('produto_fornecedores','controla_sacos_fechados'),('produto_fornecedores','peso_por_saco_kg'),
  ('sacos_fechados_movimentacoes','produto_fornecedor_id'),('sacos_fechados_movimentacoes','quantidade_sacos'),
  ('fornecedores','id'),('fornecedores','nome'),
  ('usuarios','id'),('usuarios','perfil'),('usuarios','ativo'),
  ('perfil_permissoes','perfil'),('perfil_permissoes','permissao'),
  ('usuario_permissoes','usuario_id'),('usuario_permissoes','permissao'),('usuario_permissoes','efeito'),
  ('usuario_permissoes','expira_em'),
  ('permissoes','codigo')
),
reais as (
  select table_name::text as tabela, column_name::text as coluna, data_type::text as tipo
  from information_schema.columns
  where table_schema = 'public'
)
select 'FALTA' as situacao, e.tabela, e.coluna, null::text as tipo_real
from esperado e
where not exists (select 1 from reais r where r.tabela = e.tabela and r.coluna = e.coluna)
union all
select 'EXTRA', r.tabela, r.coluna, r.tipo
from reais r
where r.tabela in ('produtos','receitas')
  and not exists (select 1 from esperado e where e.tabela = r.tabela and e.coluna = r.coluna)
  and r.coluna not in ('criado_em','atualizado_em','descricao','rendimento')
union all
select 'OK (resumo)', count(*)::text || ' de ' || (select count(*) from esperado)::text || ' colunas presentes', null, null
from esperado e
where exists (select 1 from reais r where r.tabela = e.tabela and r.coluna = e.coluna)
order by 1 desc, 2, 3;
