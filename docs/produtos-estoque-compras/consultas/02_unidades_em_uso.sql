-- =====================================================================
-- PADOCA DA MATA | Produtos, Ficha Técnica, Estoque e Compras
-- 02 — UNIDADES DE MEDIDA EM USO (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Lista cada grafia de unidade usada em cada
-- origem, com a forma normalizada (maiúsculas, sem espaços nas pontas)
-- para revelar variações de escrita ("kg", "Kg ", "KG").
-- Informativo: NÃO infere nem corrige unidade nenhuma.
-- Resultado esperado: uma linha por (origem, grafia).
-- =====================================================================
with u(origem, unidade) as (
  select 'produtos.unidade_medida', unidade_medida from public.produtos
  union all select 'pedido_itens.unidade', unidade from public.pedido_itens
  union all select 'pedido_itens.unidade_recebida', unidade_recebida from public.pedido_itens where quantidade_recebida is not null
  union all select 'pedidos_solicitacoes.unidade', unidade from public.pedidos_solicitacoes
  union all select 'historico.unidade_comercial', unidade_comercial from public.produtos_historico_compras
  union all select 'historico.unidade_base_no_momento', unidade_base_no_momento from public.produtos_historico_compras
  union all select 'receitas.unidade_medida_saida', unidade_medida_saida from public.receitas
  union all select 'receita_ingredientes.unidade_medida', unidade_medida from public.receita_ingredientes
  union all select 'produto_fornecedores.unidade_comercial', unidade_comercial from public.produto_fornecedores
)
select origem,
       coalesce(unidade, '(nulo)') as grafia,
       coalesce(nullif(upper(btrim(unidade)), ''), '(vazio)') as normalizada,
       count(*) as linhas,
       count(*) over (partition by origem, coalesce(nullif(upper(btrim(unidade)), ''), '(vazio)')) as grafias_da_mesma_unidade
from u
group by origem, unidade
order by origem, normalizada, linhas desc;
