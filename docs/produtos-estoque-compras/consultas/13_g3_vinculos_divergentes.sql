-- =====================================================================
-- PADOCA DA MATA | Produtos, Estoque e Compras — RODADA 2
-- 13 — VÍNCULOS POR CÓDIGO G3 COM DESCRIÇÃO DIVERGENTE (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Para cada código G3 que JÁ está ligado a um
-- produto (codigo_g3 igual), compara cada DESCRIÇÃO histórica da venda com
-- o NOME do produto (palavras em comum, ignorando acentos e palavras com
-- menos de 3 letras). Caso típico: código 130 = QUEIJO MUSSARELA - SCALA
-- no cadastro, mas com vendas históricas "BISC PASSATEMPO CHOCOLATE".
--   similaridade = palavras em comum ÷ palavras distintas (0 a 1).
--   situacao:
--     'divergente'      -> alguma descrição com similaridade < 0,34;
--     'parcial'         -> menor similaridade entre 0,34 e 0,6;
--     (vínculos sem divergência NÃO aparecem).
-- O período (primeira/última venda de cada descrição) ajuda a avaliar a
-- possível REUTILIZAÇÃO do código. Inclui produtos com Ficha Técnica.
-- Nada é alterado. Sem LIMIT.
-- =====================================================================
with
prod as (
  select p.id, p.nome, lower(btrim(p.codigo_g3)) as cod,
         exists (select 1 from public.receitas r where r.catalogo_produto_id = p.id) as tem_ficha
  from public.produtos p
  where nullif(btrim(p.codigo_g3), '') is not null
),
var as (
  select lower(btrim(i.codigo)) as cod, btrim(i.descricao) as descricao,
         count(*) as linhas, sum(i.quantidade) as quantidade, sum(i.valor) as valor,
         min(v.data) as primeira, max(v.data) as ultima
  from public.g3_venda_itens i
  join public.g3_vendas v on v.numero = i.numero
  where v.itens_estado = 'presente'
  group by 1, 2
),
pal as (
  select x.cod, x.descricao, x.chave, array_agg(distinct w) filter (where length(w) >= 3) as palavras
  from (
    select v.cod, v.descricao, 'v' as chave, v.descricao as texto from var v
    union all
    select p.cod, p.nome, 'p', p.nome from prod p
  ) x
  cross join lateral regexp_split_to_table(
    translate(lower(x.texto), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+') w
  group by x.cod, x.descricao, x.chave
),
sim as (
  select v.cod, v.descricao,
         coalesce(cardinality(array(select unnest(pv.palavras) intersect select unnest(pp.palavras))), 0)::numeric
           / nullif(cardinality(array(select unnest(pv.palavras) union select unnest(pp.palavras))), 0) as similaridade
  from var v
  join prod p on p.cod = v.cod
  join pal pv on pv.cod = v.cod and pv.descricao = v.descricao and pv.chave = 'v'
  join pal pp on pp.cod = p.cod and pp.chave = 'p'
),
resumo as (
  select cod, min(similaridade) as menor_sim from sim group by cod
)
select
  case when r.menor_sim < 0.34 then 'divergente' else 'parcial' end as situacao,
  p.cod as codigo_g3, p.id as produto_id, p.nome as produto_no_cadastro, p.tem_ficha,
  v.descricao as descricao_na_venda, round(s.similaridade, 2) as similaridade,
  v.linhas, v.quantidade, round(v.valor, 2) as valor, v.primeira, v.ultima,
  rank() over (partition by p.cod order by v.ultima desc) = 1 as descricao_mais_recente,
  (select count(distinct v2.descricao) from var v2 where v2.cod = p.cod) as descricoes_do_codigo
from prod p
join resumo r on r.cod = p.cod and r.menor_sim < 0.6
join var v on v.cod = p.cod
join sim s on s.cod = v.cod and s.descricao = v.descricao
order by situacao, p.cod, v.ultima desc;
