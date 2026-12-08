-- =====================================================================
-- PADOCA DA MATA | Produtos, Ficha Técnica, Estoque e Compras
-- 03 — UNIDADES DE COMPRA, CONVERSÕES E SACOS FECHADOS (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Uma linha por:
--   (a) CONFIGURAÇÃO de fornecedor (produto_fornecedores), com pesos,
--       saldo de sacos fechados e fatores usados no histórico; e
--   (b) combinação (produto, unidade comercial) do histórico de compras
--       SEM configuração vinculada.
-- Base para: estoque mínimo em sacos, conversão sacos -> unidade da
-- solicitação (a RPC de solicitação grava produtos.unidade_medida) e
-- comparação de preços só entre unidades equivalentes.
--
-- Coluna "conversao": como a Estoque/Dashboard tratariam o produto
--   'sacos: inequívoca'      -> 1 só peso de saco entre as configs ativas
--                               com sacos e produto em KG;
--   'sacos: AMBÍGUA'         -> pesos diferentes: sem sugestão automática;
--   'mesma unidade'          -> unidade comercial = unidade-base;
--   'fator único'            -> sempre o mesmo fator registrado;
--   'fatores variados'       -> fatores diferentes ao longo do tempo;
--   'SEM fator'              -> há compras sem fator: não comparar.
-- Sem LIMIT: todas as linhas.
-- =====================================================================
with
saldo as (
  select produto_fornecedor_id, sum(quantidade_sacos) as saldo_sacos, count(*) as movimentacoes
  from public.sacos_fechados_movimentacoes group by 1
),
sacos_prod as (
  select produto_id, count(*) as configs_sacos_ativas, count(distinct peso_por_saco_kg) as pesos_distintos,
         string_agg(distinct peso_por_saco_kg::text, ' / ') as pesos_kg
  from public.produto_fornecedores where ativo and controla_sacos_fechados group by 1
),
hist_cfg as (
  select produto_fornecedor_id, count(*) as compras,
         count(*) filter (where fator_conversao_base is null) as compras_sem_fator,
         count(distinct fator_conversao_base) as fatores_distintos,
         string_agg(distinct fator_conversao_base::text, ' / ') as fatores,
         min(data_compra) as primeira, max(data_compra) as ultima
  from public.produtos_historico_compras where produto_fornecedor_id is not null group by 1
),
hist_sem_cfg as (
  select produto_id, btrim(unidade_comercial) as unidade_comercial, count(*) as compras,
         count(*) filter (where fator_conversao_base is null) as compras_sem_fator,
         count(distinct fator_conversao_base) as fatores_distintos,
         string_agg(distinct fator_conversao_base::text, ' / ') as fatores,
         min(data_compra) as primeira, max(data_compra) as ultima
  from public.produtos_historico_compras where produto_fornecedor_id is null group by 1, 2
),
linhas as (
  select 'configuracao' as origem, p.id as produto_id, p.nome as produto, p.ativo as produto_ativo,
         p.unidade_medida as unidade_base, pf.id as config_id, f.nome as fornecedor, pf.ativo as config_ativa,
         pf.unidade_comercial, pf.apresentacao, pf.quantidade_embalagem,
         pf.controla_sacos_fechados, pf.peso_por_saco_kg,
         s.saldo_sacos, s.movimentacoes as movimentacoes_sacos,
         sp.configs_sacos_ativas, sp.pesos_distintos, sp.pesos_kg,
         coalesce(h.compras, 0) as compras, coalesce(h.compras_sem_fator, 0) as compras_sem_fator,
         coalesce(h.fatores_distintos, 0) as fatores_distintos, h.fatores, h.primeira, h.ultima
  from public.produto_fornecedores pf
  join public.produtos p on p.id = pf.produto_id
  left join public.fornecedores f on f.id = pf.fornecedor_id
  left join saldo s on s.produto_fornecedor_id = pf.id
  left join sacos_prod sp on sp.produto_id = p.id
  left join hist_cfg h on h.produto_fornecedor_id = pf.id
  union all
  select 'historico sem configuracao', p.id, p.nome, p.ativo, p.unidade_medida, null, null, null,
         h.unidade_comercial, null, null, null, null, null, null,
         sp.configs_sacos_ativas, sp.pesos_distintos, sp.pesos_kg,
         h.compras, h.compras_sem_fator, h.fatores_distintos, h.fatores, h.primeira, h.ultima
  from hist_sem_cfg h
  join public.produtos p on p.id = h.produto_id
  left join sacos_prod sp on sp.produto_id = p.id
)
select l.*,
  case
    when l.controla_sacos_fechados and l.pesos_distintos = 1 and upper(btrim(coalesce(l.unidade_base,''))) = 'KG'
      then 'sacos: inequívoca'
    when l.controla_sacos_fechados and upper(btrim(coalesce(l.unidade_base,''))) <> 'KG'
      then 'sacos: produto fora de KG'
    when l.controla_sacos_fechados then 'sacos: AMBÍGUA'
    when l.compras_sem_fator > 0 then 'SEM fator'
    when lower(btrim(coalesce(l.unidade_comercial,''))) = lower(btrim(coalesce(l.unidade_base,''))) then 'mesma unidade'
    when l.fatores_distintos = 1 then 'fator único'
    when l.fatores_distintos > 1 then 'fatores variados'
    else 'sem compras'
  end as conversao
from linhas l
order by l.produto, l.origem, l.fornecedor nulls last, l.unidade_comercial;
