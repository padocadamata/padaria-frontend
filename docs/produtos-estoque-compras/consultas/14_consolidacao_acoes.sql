-- =====================================================================
-- PADOCA DA MATA | Produtos, Estoque e Compras — RODADA 2
-- 14 — CONSOLIDAÇÃO G3: AÇÃO RECOMENDADA POR CÓDIGO (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Uma linha por código G3 vendido, com a
-- AÇÃO recomendada (nada é executado):
--   1 vínculo OK            -> codigo_g3 igual e descrições coerentes;
--   2 vínculo a revisar     -> codigo_g3 igual, mas alguma descrição
--                              histórica não combina com o nome (ver 13);
--   3 vincular (inequívoca) -> sem vínculo; descrição única igual ao nome
--                              de exatamente 1 produto sem código G3;
--   4 revisar (possível)    -> há candidato(s) com dúvida;
--   5 cadastrar?            -> nenhum candidato e venda nos últimos 180 dias
--                              (provável produto ausente do cadastro);
--   6 confirmar situação    -> nenhum candidato e sem venda há mais de 180
--                              dias (histórico; pode ter saído de linha).
-- Ausência de venda NÃO prova inatividade; nada é criado/inativado.
-- Unidade de venda NUNCA é inferida das quantidades. Sem LIMIT.
-- =====================================================================
with
hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d),
prod as (
  select id, nome, codigo_g3,
         regexp_replace(lower(btrim(nome)), '\s+', ' ', 'g') as k1,
         regexp_replace(regexp_replace(translate(lower(btrim(nome)), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'),
           '[^a-z0-9]+', ' ', 'g'), '^ | $', '', 'g') as k2,
         array(select distinct w from regexp_split_to_table(translate(lower(nome), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+') w where length(w) >= 3) as palavras
  from public.produtos
),
g3 as (
  select lower(btrim(i.codigo)) as chave, min(btrim(i.codigo)) as codigo,
         array_agg(distinct btrim(i.descricao)) as descricoes,
         (array_agg(btrim(i.descricao) order by v.data desc, i.numero desc))[1] as descricao_recente,
         count(*) as linhas, sum(i.quantidade) as quantidade, round(sum(i.valor), 2) as valor,
         min(v.data) as primeira, max(v.data) as ultima
  from public.g3_venda_itens i
  join public.g3_vendas v on v.numero = i.numero
  where v.itens_estado = 'presente'
  group by 1
),
vinc as (
  select g.chave, p.id, p.nome, p.palavras,
         (select min(coalesce(cardinality(array(select unnest(dw.palavras) intersect select unnest(p.palavras))), 0)::numeric
                     / nullif(cardinality(array(select unnest(dw.palavras) union select unnest(p.palavras))), 0))
            from (select array(select distinct w from regexp_split_to_table(translate(lower(d), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+') w where length(w) >= 3) as palavras
                  from unnest(g.descricoes) d) dw) as menor_sim
  from g3 g join prod p on lower(btrim(p.codigo_g3)) = g.chave
),
cand as (
  select g.chave, p.id, p.nome, p.codigo_g3,
         bool_or(p.k1 = regexp_replace(lower(d), '\s+', ' ', 'g')) as estrito
  from g3 g
  cross join lateral unnest(g.descricoes) d
  join prod p on p.k2 = regexp_replace(regexp_replace(translate(lower(d), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'),
                         '[^a-z0-9]+', ' ', 'g'), '^ | $', '', 'g')
  where not exists (select 1 from vinc vi where vi.chave = g.chave)
  group by 1, 2, 3, 4
),
r as (
  select g.*, vi.id as vinc_id, vi.nome as vinc_nome, vi.menor_sim,
         (select count(*) from cand c where c.chave = g.chave) as n_cand,
         (select count(*) from cand c where c.chave = g.chave and c.estrito and nullif(btrim(c.codigo_g3), '') is null) as n_estrito_livre,
         (select string_agg(c.id::text, ' / ' order by c.nome) from cand c where c.chave = g.chave) as candidato_ids,
         (select string_agg(c.nome || coalesce(' [g3 ' || nullif(btrim(c.codigo_g3), '') || ']', ''), ' / ' order by c.nome) from cand c where c.chave = g.chave) as candidatos
  from g3 g left join vinc vi on vi.chave = g.chave
)
select
  case
    when r.vinc_id is not null and coalesce(r.menor_sim, 1) >= 0.34 then '1 vínculo OK'
    when r.vinc_id is not null then '2 vínculo a revisar'
    when r.n_cand = 1 and r.n_estrito_livre = 1 and cardinality(r.descricoes) = 1
         and (select count(*) from cand c2 join cand c3 on c3.id = c2.id where c2.chave = r.chave) = 1 then '3 vincular (inequívoca)'
    when r.n_cand > 0 then '4 revisar (possível)'
    when r.ultima >= (select d from hoje) - 180 then '5 cadastrar?'
    else '6 confirmar situação'
  end as acao,
  r.codigo as codigo_g3, r.descricao_recente, cardinality(r.descricoes) as descricoes_distintas,
  array_to_string(r.descricoes, ' | ') as descricoes,
  r.linhas, r.quantidade, r.valor, r.primeira, r.ultima,
  r.vinc_id as produto_vinculado_id, r.vinc_nome as produto_vinculado, round(r.menor_sim, 2) as menor_similaridade,
  r.n_cand as candidatos, r.candidato_ids, r.candidatos
from r
order by acao, r.ultima desc, r.descricao_recente;
