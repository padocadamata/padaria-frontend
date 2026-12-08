-- =====================================================================
-- PADOCA DA MATA | Produtos, Ficha Técnica, Estoque e Compras
-- 06 — G3: CÓDIGOS COM VÁRIAS DESCRIÇÕES / DESCRIÇÕES COM VÁRIOS CÓDIGOS
--      (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Uma linha por VARIANTE, com volume e datas,
-- para distinguir renomeações (variante antiga x atual) de conflitos reais.
-- Mostra também o produto do cadastro ligado a cada código, se houver.
-- Só vendas com itens presentes. Sem LIMIT.
-- =====================================================================
with base as (
  select lower(btrim(i.codigo)) as cod, btrim(i.codigo) as codigo, btrim(i.descricao) as descricao,
         lower(btrim(i.descricao)) as desc_n, i.quantidade, v.data
  from public.g3_venda_itens i
  join public.g3_vendas v on v.numero = i.numero
  where v.itens_estado = 'presente'
),
cod_multi as (select cod from base group by 1 having count(distinct descricao) > 1),
desc_multi as (select desc_n from base group by 1 having count(distinct cod) > 1)
select 'codigo com varias descricoes' as caso, b.cod as chave, b.descricao as variante,
       count(*) as linhas, sum(b.quantidade) as quantidade, min(b.data) as primeira, max(b.data) as ultima,
       rank() over (partition by b.cod order by max(b.data) desc) = 1 as variante_mais_recente,
       (select p.id from public.produtos p where lower(btrim(p.codigo_g3)) = b.cod) as produto_id,
       (select p.nome from public.produtos p where lower(btrim(p.codigo_g3)) = b.cod) as produto_nome
from base b join cod_multi m on m.cod = b.cod
group by b.cod, b.descricao
union all
select 'descricao com varios codigos', b.desc_n, b.codigo,
       count(*), sum(b.quantidade), min(b.data), max(b.data),
       rank() over (partition by b.desc_n order by max(b.data) desc) = 1,
       (select p.id from public.produtos p where lower(btrim(p.codigo_g3)) = b.cod),
       (select p.nome from public.produtos p where lower(btrim(p.codigo_g3)) = b.cod)
from base b join desc_multi m on m.desc_n = b.desc_n
group by b.desc_n, b.codigo, b.cod
order by 1, 2, 7 desc;
