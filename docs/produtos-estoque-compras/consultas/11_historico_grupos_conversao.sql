-- =====================================================================
-- PADOCA DA MATA | Produtos, Estoque e Compras — RODADA 2
-- 11 — HISTÓRICO DE COMPRAS AGRUPADO PARA REGULARIZAÇÃO (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Uma linha por GRUPO de lançamentos
-- (produto x fornecedor x unidade comercial x configuração), para que
-- uma confirmação resolva várias linhas de uma vez.
--
-- classe_sugerida (heurística; NADA é aplicado automaticamente):
--   OK  -> todas as linhas têm o mesmo fator e preços coerentes;
--   A1  -> unidade comercial = unidade-base (atual e histórica): fator 1
--          comprovado pela própria unidade;
--   A2  -> linhas sem fator num grupo que já tem UM único fator registrado
--          e preços comerciais coerentes (máx/mín <= 1,3): mesmo fator;
--   B1  -> há configuração com fator, sem linhas com fator no grupo e
--          preços coerentes: confirmar se a configuração valia na data;
--   B2  -> preços comerciais em dois patamares (máx/mín > 1,8): provável
--          mistura de caixa e pacote/unidade — confirmar (ver arquivo 12);
--   B3  -> fatores diferentes no mesmo grupo — confirmar o correto;
--   C   -> sem evidência suficiente.
--   flag 'base_mudou' = alguma linha foi lançada com outra unidade-base.
-- Sem LIMIT.
-- =====================================================================
with
h as (
  select h.*, p.nome, p.unidade_medida as base_atual,
         upper(regexp_replace(btrim(h.unidade_comercial), '[\s\.]', '', 'g')) as uc,
         upper(regexp_replace(btrim(coalesce(p.unidade_medida, '')), '[\s\.]', '', 'g')) as ub,
         upper(regexp_replace(btrim(coalesce(h.unidade_base_no_momento, p.unidade_medida, '')), '[\s\.]', '', 'g')) as ubh
  from public.produtos_historico_compras h
  join public.produtos p on p.id = h.produto_id
),
g as (
  select h.produto_id, h.nome, h.base_atual, h.fornecedor_id, h.uc, h.produto_fornecedor_id,
         min(h.unidade_comercial) as unidade_comercial,
         count(*) as linhas,
         count(*) filter (where h.fator_conversao_base is null) as linhas_sem_fator,
         count(distinct h.fator_conversao_base) as fatores_distintos,
         string_agg(distinct h.fator_conversao_base::text, ' / ') as fatores,
         min(h.fator_conversao_base) as fator_unico,
         bool_or(h.ubh <> h.ub) as base_mudou,
         bool_and(h.uc = h.ub and h.ubh = h.ub) as mesma_unidade,
         min(h.preco_unitario_comercial) filter (where h.preco_unitario_comercial > 0) as preco_min,
         percentile_cont(0.5) within group (order by h.preco_unitario_comercial) as preco_mediano,
         max(h.preco_unitario_comercial) as preco_max,
         sum(h.quantidade_comercial * h.preco_unitario_comercial) as valor_total,
         min(h.data_compra) as primeira, max(h.data_compra) as ultima,
         string_agg(distinct h.origem, ', ') as origens
  from h
  group by h.produto_id, h.nome, h.base_atual, h.fornecedor_id, h.uc, h.produto_fornecedor_id
)
select
  case
    when g.preco_max / nullif(g.preco_min, 0) > 1.8 then 'B2'
    when g.fatores_distintos > 1 then 'B3'
    when g.linhas_sem_fator = 0 then 'OK'
    when g.mesma_unidade then 'A1'
    when g.fatores_distintos = 1 and g.preco_max / nullif(g.preco_min, 0) <= 1.3 then 'A2'
    when pf.quantidade_embalagem is not null and g.fatores_distintos = 0
         and coalesce(g.preco_max / nullif(g.preco_min, 0), 1) <= 1.3 then 'B1'
    else 'C'
  end as classe_sugerida,
  g.base_mudou,
  g.produto_id, g.nome as produto, g.base_atual as unidade_base_atual,
  f.nome as fornecedor, g.unidade_comercial, g.produto_fornecedor_id as config_id,
  pf.apresentacao as config_apresentacao, pf.quantidade_embalagem as config_fator, pf.ativo as config_ativa,
  pf.criado_em::date as config_criada_em,
  g.linhas, g.linhas_sem_fator, g.fatores_distintos, g.fatores,
  round(g.preco_min, 4) as preco_comercial_min, round(g.preco_mediano::numeric, 4) as preco_comercial_mediano,
  round(g.preco_max, 4) as preco_comercial_max,
  round(g.preco_max / nullif(g.preco_min, 0), 2) as razao_max_min,
  round(g.preco_max / nullif(g.preco_min, 0)) as razao_arredondada,
  round(g.valor_total, 2) as valor_total, g.primeira, g.ultima, g.origens
from g
left join public.produto_fornecedores pf on pf.id = g.produto_fornecedor_id
left join public.fornecedores f on f.id = g.fornecedor_id
order by classe_sugerida, g.nome, f.nome, g.unidade_comercial;
