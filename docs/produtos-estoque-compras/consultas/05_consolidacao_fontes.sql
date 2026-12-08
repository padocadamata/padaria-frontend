-- =====================================================================
-- PADOCA DA MATA | Produtos, Ficha Técnica, Estoque e Compras
-- 05 — CONSOLIDAÇÃO CADASTRAL POR FONTE (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Classifica cada item de cada fonte em
-- relação ao cadastro geral (public.produtos):
--   fontes: códigos vendidos no G3; itens de pedido sem produto;
--           solicitações sem produto; receitas sem produto vinculado.
--
-- Classificação (coluna "classe"):
--   1 vinculado            -> já ligado a um produto (G3: codigo_g3 igual;
--                             receitas: catalogo_produto_id). Comprovado.
--   2 inequívoca           -> sem vínculo; a descrição (única) é IGUAL ao
--                             nome de EXATAMENTE 1 produto (ignorando só
--                             maiúsculas/espaços), esse produto não tem
--                             outro código G3, e nenhum outro item da mesma
--                             fonte aponta para ele. Candidato a vínculo
--                             confirmado em lista única.
--   3 possível             -> há candidato(s), mas com alguma dúvida
--                             (vários candidatos, igualdade só sem acentos,
--                             produto já com outro código, várias descrições).
--   4 revisão manual       -> nenhum candidato no cadastro (G3: candidato
--                             a novo produto com classificação pendente;
--                             a unidade NÃO é inferida das quantidades).
-- Ausência de venda recente NÃO indica inatividade.
-- Nada é criado, vinculado ou alterado. Sem LIMIT.
-- =====================================================================
with
prod as (
  select id, nome, ativo, codigo_g3,
         regexp_replace(lower(btrim(nome)), '\s+', ' ', 'g') as k1,
         regexp_replace(regexp_replace(translate(lower(btrim(nome)), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'),
           '[^a-z0-9]+', ' ', 'g'), '^ | $', '', 'g') as k2
  from public.produtos
),
-- G3: um registro por código
g3 as (
  select lower(btrim(i.codigo)) as chave,
         min(btrim(i.codigo)) as codigo,
         array_agg(distinct btrim(i.descricao)) as descricoes,
         count(*) as ocorrencias, sum(i.quantidade) as quantidade_total,
         min(v.data) as primeira, max(v.data) as ultima,
         (array_agg(btrim(i.descricao) order by v.data desc, i.numero desc))[1] as descricao_recente
  from public.g3_venda_itens i
  join public.g3_vendas v on v.numero = i.numero
  where v.itens_estado = 'presente'
  group by 1
),
-- Itens de pedido e solicitações sem produto: um registro por descrição
livres as (
  select 'pedido_itens sem produto' as fonte, regexp_replace(lower(btrim(descricao)), '\s+', ' ', 'g') as chave,
         array_agg(distinct btrim(descricao)) as descricoes, count(*) as ocorrencias,
         null::numeric as quantidade_total, min(criado_em)::date as primeira, max(criado_em)::date as ultima,
         min(btrim(descricao)) as descricao_recente
  from public.pedido_itens where produto_id is null group by 2
  union all
  select 'solicitacoes sem produto', regexp_replace(lower(btrim(descricao)), '\s+', ' ', 'g'),
         array_agg(distinct btrim(descricao)), count(*), null, min(data_solicitacao), max(data_solicitacao),
         min(btrim(descricao))
  from public.pedidos_solicitacoes where produto_id is null group by 2
  union all
  select 'receitas sem produto', regexp_replace(lower(btrim(nome)), '\s+', ' ', 'g'),
         array_agg(distinct btrim(nome)), count(*), null, min(criado_em)::date, max(criado_em)::date, min(btrim(nome))
  from public.receitas where catalogo_produto_id is null group by 2
),
itens as (
  select 'g3' as fonte, g.chave, g.codigo, g.descricoes, g.ocorrencias, g.quantidade_total, g.primeira, g.ultima,
         g.descricao_recente,
         (select p.id from prod p where lower(btrim(p.codigo_g3)) = g.chave) as vinculado_id
  from g3 g
  union all
  select l.fonte, l.chave, null, l.descricoes, l.ocorrencias, l.quantidade_total, l.primeira, l.ultima,
         l.descricao_recente, null::uuid
  from livres l
),
cand as (
  -- candidatos por nome: estrito (k1) e amplo (k2), sobre TODAS as descrições do item
  select it.fonte, it.chave, p.id as produto_id, p.nome, p.ativo, p.codigo_g3,
         bool_or(p.k1 = regexp_replace(lower(d), '\s+', ' ', 'g')) as estrito
  from itens it
  cross join lateral unnest(it.descricoes) d
  join prod p on p.k2 = regexp_replace(regexp_replace(translate(lower(d), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'),
                         '[^a-z0-9]+', ' ', 'g'), '^ | $', '', 'g')
  where it.vinculado_id is null
  group by 1, 2, 3, 4, 5, 6
),
resumo as (
  select it.*,
         (select count(*) from cand c where c.fonte = it.fonte and c.chave = it.chave) as candidatos,
         (select count(*) from cand c where c.fonte = it.fonte and c.chave = it.chave and c.estrito) as candidatos_estritos,
         (select string_agg(c.produto_id::text, ' / ' order by c.nome) from cand c where c.fonte = it.fonte and c.chave = it.chave) as candidato_ids,
         (select string_agg(c.nome || case when c.ativo then '' else ' (inativo)' end
                            || case when nullif(btrim(c.codigo_g3),'') is not null then ' [g3 ' || c.codigo_g3 || ']' else '' end,
                            ' / ' order by c.nome)
            from cand c where c.fonte = it.fonte and c.chave = it.chave) as candidatos_nomes,
         (select c.produto_id from cand c where c.fonte = it.fonte and c.chave = it.chave and c.estrito
            and nullif(btrim(c.codigo_g3),'') is null limit 1) as estrito_sem_codigo_id
  from itens it
)
select r.fonte,
  case
    when r.vinculado_id is not null then '1 vinculado'
    when r.candidatos = 1 and r.candidatos_estritos = 1 and cardinality(r.descricoes) = 1
         and r.estrito_sem_codigo_id is not null
         and (select count(*) from cand c2 where c2.fonte = r.fonte and c2.produto_id = r.estrito_sem_codigo_id) = 1
      then '2 inequívoca'
    when r.candidatos > 0 then '3 possível'
    else '4 revisão manual'
  end as classe,
  r.codigo as codigo_g3, r.descricao_recente, cardinality(r.descricoes) as descricoes_distintas,
  array_to_string(r.descricoes, ' | ') as descricoes,
  r.ocorrencias, r.quantidade_total, r.primeira, r.ultima,
  r.vinculado_id as produto_vinculado_id,
  (select p.nome from prod p where p.id = r.vinculado_id) as produto_vinculado,
  r.candidatos, r.candidato_ids, r.candidatos_nomes
from resumo r
order by r.fonte, classe, r.ultima desc nulls last, r.descricao_recente;
