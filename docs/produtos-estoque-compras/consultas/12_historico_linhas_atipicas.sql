-- =====================================================================
-- PADOCA DA MATA | Produtos, Estoque e Compras — RODADA 2
-- 12 — LINHAS DE COMPRA COM PREÇOS ATÍPICOS (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Detalhe linha a linha SÓ dos produtos com
-- preços muito dispersos (casos como mini donuts, bandeja D10FS, cosme
-- casadinho, bandeja BR01):
--   * mesma unidade comercial com preço comercial máx/mín > 1,8; ou
--   * preço por unidade-base (com fator) máx/mín > 1,8.
-- "patamar" separa as linhas acima/abaixo da média geométrica do grupo,
-- para os proprietários indicarem, por patamar, se o preço era da caixa,
-- do pacote ou da unidade. Valores financeiros NÃO são alterados.
-- Sem LIMIT.
-- =====================================================================
with
h as (
  select h.*, p.nome, p.unidade_medida as base_atual,
         upper(regexp_replace(btrim(h.unidade_comercial), '[\s\.]', '', 'g')) as uc
  from public.produtos_historico_compras h
  join public.produtos p on p.id = h.produto_id
),
grp_com as (
  select produto_id, uc, exp(avg(ln(preco_unitario_comercial))) as media_geo
  from h where preco_unitario_comercial > 0
  group by 1, 2
  having max(preco_unitario_comercial) / min(preco_unitario_comercial) > 1.8
),
grp_base as (
  select produto_id from h where preco_unitario_base > 0
  group by 1 having max(preco_unitario_base) / min(preco_unitario_base) > 1.8
)
select
  case when gc.produto_id is not null then 'preço comercial disperso' else 'preço-base disperso' end as motivo,
  h.produto_id, h.nome as produto, h.base_atual as unidade_base_atual,
  h.id as historico_id, h.data_compra, h.origem, f.nome as fornecedor,
  h.unidade_comercial, h.quantidade_comercial, h.preco_unitario_comercial,
  round(h.quantidade_comercial * h.preco_unitario_comercial, 2) as valor_linha,
  h.fator_conversao_base, h.preco_unitario_base, h.unidade_base_no_momento,
  pf.apresentacao as config_apresentacao, pf.quantidade_embalagem as config_fator,
  pi.pedido_id, pi.descricao as descricao_no_pedido,
  case when gc.media_geo is null then null
       when h.preco_unitario_comercial >= gc.media_geo then 'alto' else 'baixo' end as patamar,
  h.observacao
from h
left join grp_com gc on gc.produto_id = h.produto_id and gc.uc = h.uc
left join public.fornecedores f on f.id = h.fornecedor_id
left join public.produto_fornecedores pf on pf.id = h.produto_fornecedor_id
left join public.pedido_itens pi on pi.id = h.pedido_item_id
where gc.produto_id is not null or h.produto_id in (select produto_id from grp_base)
order by h.nome, h.unidade_comercial, h.data_compra, h.id;
