-- =====================================================================
-- PADOCA DA MATA | Produtos, Ficha Técnica, Estoque e Compras
-- 08 — EVENTOS DE COMPRA POR PRODUTO E SUFICIÊNCIA DO HISTÓRICO
--      (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Uma linha por PRODUTO (agrupado pelo ID —
-- produtos distintos com nomes iguais NUNCA são somados).
--
-- Definições (as mesmas propostas para o Dashboard de Pedidos):
--   linhas_historico  = linhas de produtos_historico_compras;
--   pedidos_distintos = pedidos/compras presenciais diferentes;
--   eventos           = 1 por (produto, pedido) + 1 por linha manual;
--   datas_distintas   = dias diferentes com compra (base das estimativas);
--   intervalo_mediano = mediana dos dias entre datas distintas
--                       consecutivas (todo o histórico);
--   frequencia_semanal_Nd = datas distintas nos últimos N dias ÷ (N/7);
--   historico_Nd      = 'suficiente' se >= 3 datas distintas na janela.
--   Preço médio 90d   = total gasto ÷ quantidade total na unidade-base,
--                       só linhas com fator e com a MESMA unidade-base
--                       do cadastro atual (unidades equivalentes).
--   variacao_ultima_pct = último preço-base ÷ penúltimo − 1 (eventos
--                       distintos, ambos com preço-base comparável).
-- Sem LIMIT.
-- =====================================================================
with
hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d),
h as (
  select h.*, pi.pedido_id, p.unidade_medida as unidade_atual,
         coalesce(pi.pedido_id::text, 'linha:' || h.id::text) as evento,
         (h.fator_conversao_base is not null and h.preco_unitario_base is not null
          and lower(btrim(coalesce(h.unidade_base_no_momento, p.unidade_medida, ''))) = lower(btrim(coalesce(p.unidade_medida, ''))))
           as comparavel
  from public.produtos_historico_compras h
  join public.produtos p on p.id = h.produto_id
  left join public.pedido_itens pi on pi.id = h.pedido_item_id
),
ev as (
  select produto_id, evento, min(data_compra) as data_evento,
         case when bool_and(comparavel) then sum(preco_unitario_comercial * quantidade_comercial)
                                             / nullif(sum(quantidade_comercial * fator_conversao_base), 0) end as preco_base_evento
  from h group by 1, 2
),
datas as (
  select produto_id, data_evento as d,
         data_evento - lag(data_evento) over (partition by produto_id order by data_evento) as intervalo
  from (select distinct produto_id, data_evento from ev) x
),
ult as (
  select produto_id,
         (array_agg(preco_base_evento order by data_evento desc, evento desc))[1] as ultimo_preco_base,
         (array_agg(preco_base_evento order by data_evento desc, evento desc))[2] as penultimo_preco_base
  from ev group by 1
)
select p.id as produto_id, p.nome, p.ativo, p.unidade_medida,
       count(distinct hh.id) as linhas_historico,
       count(distinct hh.pedido_id) as pedidos_distintos,
       count(distinct hh.evento) as eventos,
       count(distinct hh.data_compra) as datas_distintas,
       min(hh.data_compra) as primeira, max(hh.data_compra) as ultima,
       count(distinct hh.id) filter (where hh.origem = 'recebimento_pedido') as linhas_recebimento,
       count(distinct hh.id) filter (where hh.origem = 'compra_presencial') as linhas_presenciais,
       count(distinct hh.id) filter (where hh.origem = 'manual') as linhas_manuais,
       count(distinct hh.id) filter (where not hh.comparavel) as linhas_sem_preco_comparavel,
       count(distinct lower(btrim(hh.unidade_comercial))) as unidades_comerciais,
       (select percentile_cont(0.5) within group (order by dt.intervalo) from datas dt
         where dt.produto_id = p.id and dt.intervalo is not null) as intervalo_mediano_dias,
       count(distinct hh.data_compra) filter (where hh.data_compra > hj.d - 30) as datas_30d,
       count(distinct hh.data_compra) filter (where hh.data_compra > hj.d - 60) as datas_60d,
       count(distinct hh.data_compra) filter (where hh.data_compra > hj.d - 90) as datas_90d,
       count(distinct hh.data_compra) filter (where hh.data_compra > hj.d - 180) as datas_180d,
       round(count(distinct hh.data_compra) filter (where hh.data_compra > hj.d - 90) / (90 / 7.0), 2) as frequencia_semanal_90d,
       case when count(distinct hh.data_compra) filter (where hh.data_compra > hj.d - 30) >= 3 then 'suficiente' else 'insuficiente' end as historico_30d,
       case when count(distinct hh.data_compra) filter (where hh.data_compra > hj.d - 60) >= 3 then 'suficiente' else 'insuficiente' end as historico_60d,
       case when count(distinct hh.data_compra) filter (where hh.data_compra > hj.d - 90) >= 3 then 'suficiente' else 'insuficiente' end as historico_90d,
       case when count(distinct hh.data_compra) filter (where hh.data_compra > hj.d - 180) >= 3 then 'suficiente' else 'insuficiente' end as historico_180d,
       case when count(distinct hh.data_compra) >= 3 then 'suficiente' else 'insuficiente' end as historico_total,
       round(sum(hh.preco_unitario_comercial * hh.quantidade_comercial) filter (where hh.comparavel and hh.data_compra > hj.d - 90)
             / nullif(sum(hh.quantidade_comercial * hh.fator_conversao_base) filter (where hh.comparavel and hh.data_compra > hj.d - 90), 0), 4)
         as preco_medio_base_90d,
       round(u.ultimo_preco_base, 4) as ultimo_preco_base,
       round(u.penultimo_preco_base, 4) as penultimo_preco_base,
       round((u.ultimo_preco_base / nullif(u.penultimo_preco_base, 0) - 1) * 100, 1) as variacao_ultima_pct
from h hh
join public.produtos p on p.id = hh.produto_id
cross join hoje hj
left join ult u on u.produto_id = p.id
group by p.id, p.nome, p.ativo, p.unidade_medida, u.ultimo_preco_base, u.penultimo_preco_base
order by eventos desc, p.nome, p.id;
