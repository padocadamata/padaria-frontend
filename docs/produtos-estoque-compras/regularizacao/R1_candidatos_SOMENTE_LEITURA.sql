-- =====================================================================
-- PADOCA DA MATA | Bloco 3 — REGULARIZAÇÃO CADASTRAL (v1.2)
-- R1 — LISTA DE CANDIDATOS (100% SOMENTE LEITURA, um único SELECT) v1.3
-- =====================================================================
-- Rodar DEPOIS da 0085 e da 0086. Nada é alterado. Sem LIMIT.
-- Formato: caso · grupo · produto_id · produto · detalhe · linhas · valor
--
-- Casos:
--   1 grafia_unidade_base   -> unidade-base com grafia diferente do padrão
--                              (GR→G, kg→KG, LT→L, UND→UN...). Resolvido pelo R2.
--   2 r3_ambigua            -> CANDIDATOS do R3: compras com fator cujo preço-base
--                              destoa das demais do produto (fora de mediana ÷ 3 a
--                              mediana × 3, ou produto sem padrão). A dispersão
--                              sozinha não classifica: o R3 só marca os produtos
--                              listados com indício concreto. Valores intactos.
--   3 decisao_bobina / decisao_saco_lixo / decisao_palito
--                           -> produtos citados nas definições dos proprietários,
--                              com unidades comerciais, fatores e preços usados.
--                              Bobina: quantidade por caixa a confirmar. Saco de
--                              lixo: PCT. Palito: 1 CX = 2 KG -- fator 2 no
--                              histórico só com evidência (R4).
--   4 g3_codigo_34          -> produtos com código G3 34 e as descrições de venda
--                              do código (COQUETEL ≠ RECHEADO: não associar).
--   5 estoque_minimo_legado -> produtos.estoque_minimo diferente de zero
--                              (esperado: 0 — os 658 legados são zero e NÃO migram).
--   6 sem_conversao         -> compras sem fator, por produto e unidade. Ficam fora
--                              da comparação até haver EVIDÊNCIA (R4). O "indício"
--                              (unidade igual à base e preço próximo das demais)
--                              apoia a decisão, NÃO comprova.
--   7 base_presumida        -> compras antigas com unidade-base presumida (0086).
--   8 ean_ativos            -> OVO BRANCO, OVO VERMELHO e PASSATEMPO CHOCOLATE:
--                              EAN ATIVO, EAN INATIVO (o R5 inativa sozinho) e
--                              outros cadastros do item (só informativo).
--   9 codigo_130            -> cadastros com código G3 130 e suas dependências
--                              (compras, fichas, fornecedores) e as descrições
--                              de venda do 130. Mussarela Scala: o R5 libera o
--                              código; o 130 NÃO vai para o Passatempo.
-- =====================================================================
with
grafia(g, padrao) as (values
  ('UN','UN'),('UND','UN'),('UNID','UN'),('UNIDADE','UN'),('UNIDADES','UN'),('U','UN'),
  ('KG','KG'),('KGS','KG'),('QUILO','KG'),('QUILOS','KG'),
  ('G','G'),('GR','G'),('GRS','G'),('GRAMA','G'),('GRAMAS','G'),
  ('L','L'),('LT','L'),('LTS','L'),('LITRO','L'),('LITROS','L'),
  ('ML','ML'),('MLS','ML'),
  ('M','M'),('MT','M'),('MTS','M'),('METRO','M'),('METROS','M')),
param(faixa) as (values (3::numeric)),
ean_ativo(ean) as (values ('7897624400025'), ('7897624400063'), ('7891000241356')),
ean_inativo(ean) as (values ('7897372300226'), ('7897372300523'), ('7891000457368')),
p as (
  select p.id, p.nome, p.unidade_medida, p.codigo_g3, p.codigo_barras, p.ativo, p.estoque_minimo,
         upper(regexp_replace(btrim(coalesce(p.unidade_medida, '')), '[\s\.]', '', 'g')) as ub
  from public.produtos p
),
pn as (select p.*, coalesce(gr.padrao, p.ub) as ubn, gr.padrao as ub_padrao from p left join grafia gr on gr.g = p.ub),
h as (
  select h.id, h.produto_id, h.unidade_comercial, h.fator_conversao_base, h.preco_unitario_comercial,
         h.preco_unitario_base, h.conversao_status, h.quantidade_comercial, h.data_compra, h.unidade_base_presumida,
         coalesce(gc.padrao, upper(regexp_replace(btrim(h.unidade_comercial), '[\s\.]', '', 'g'))) as ucn,
         coalesce(gb.padrao, upper(regexp_replace(btrim(coalesce(h.unidade_base_regularizada, h.unidade_base_no_momento, h.unidade_base_presumida, '')), '[\s\.]', '', 'g'))) as ubhn
  from public.produtos_historico_compras h
  left join grafia gc on gc.g = upper(regexp_replace(btrim(h.unidade_comercial), '[\s\.]', '', 'g'))
  left join grafia gb on gb.g = upper(regexp_replace(btrim(coalesce(h.unidade_base_regularizada, h.unidade_base_no_momento, h.unidade_base_presumida, '')), '[\s\.]', '', 'g'))
),
-- Mesma regra do R3 (manter as duas em sincronia).
comparaveis as (
  select h.*, pn.nome, pn.ubn from h join pn on pn.id = h.produto_id
  where h.conversao_status is null and h.preco_unitario_base > 0 and pn.ubn <> '' and (h.ubhn = '' or h.ubhn = pn.ubn)
),
med as (select produto_id, count(*) as n, percentile_cont(0.5) within group (order by preco_unitario_base) as mediana
        from comparaveis group by produto_id having count(*) >= 2),
c as (select x.*, med.n, med.mediana,
             x.preco_unitario_base between med.mediana / (select faixa from param) and med.mediana * (select faixa from param) as dentro
      from comparaveis x join med using (produto_id)),
d as (select produto_id, (count(*) filter (where dentro)) * 2 > max(n) as tem_padrao from c group by produto_id),
ambiguas as (select c.* from c join d using (produto_id) where not d.tem_padrao or not c.dentro),
mediana_ok as (select c.produto_id, max(c.mediana) as mediana from c join d using (produto_id) where d.tem_padrao group by c.produto_id),
citados as (
  select pn.*, case
           when pn.nome ilike '%bobina%' then 'decisao_bobina'
           when pn.nome ilike '%saco%lixo%' then 'decisao_saco_lixo'
           when pn.nome ilike '%palito%' and pn.nome ilike '%choc%' then 'decisao_palito'
         end as caso
  from pn
)
select * from (
  select 1 as ordem, 'grafia_unidade_base' as caso, pn.unidade_medida || ' → ' || pn.ub_padrao as grupo, pn.id as produto_id, pn.nome as produto,
         'fichas: ' || (select count(*) from public.receitas r where r.catalogo_produto_id = pn.id)::text
           || ' | configs fornecedor: ' || (select count(*) from public.produto_fornecedores pf where pf.produto_id = pn.id)::text as detalhe,
         (select count(*) from public.produtos_historico_compras x where x.produto_id = pn.id) as linhas, null::numeric as valor
  from pn where pn.ub_padrao is not null and pn.unidade_medida is distinct from pn.ub_padrao
  union all
  select 2, 'r3_ambigua', a.unidade_comercial || ' · base ' || a.ubn, a.produto_id, a.nome,
         'de ' || min(a.data_compra)::text || ' a ' || max(a.data_compra)::text
           || ' | preço-base ' || min(a.preco_unitario_base)::text || ' a ' || max(a.preco_unitario_base)::text
           || ' | mediana do produto ' || round(max(a.mediana)::numeric, 4)::text || ' (' || max(a.n)::text || ' compras)',
         count(*), round(sum(a.quantidade_comercial * a.preco_unitario_comercial), 2)
  from ambiguas a group by a.unidade_comercial, a.ubn, a.produto_id, a.nome
  union all
  select 3, c.caso, coalesce(h.unidade_comercial, '(sem compras)') || ' · fator ' || coalesce(h.fator_conversao_base::text, 'sem'), c.id, c.nome,
         'base atual ' || coalesce(c.unidade_medida, '-') || ' | preço comercial ' || coalesce(min(h.preco_unitario_comercial)::text, '-') || ' a ' || coalesce(max(h.preco_unitario_comercial)::text, '-')
           || ' | ' || coalesce(min(h.data_compra)::text, '') || ' a ' || coalesce(max(h.data_compra)::text, '')
           || ' | configs: ' || coalesce((select string_agg(pf.unidade_comercial || coalesce(' x' || pf.quantidade_embalagem::text, ' (sem fator)'), ', ') from public.produto_fornecedores pf where pf.produto_id = c.id), '-'),
         count(h.id), round(sum(h.quantidade_comercial * h.preco_unitario_comercial), 2)
  from citados c left join h on h.produto_id = c.id
  where c.caso is not null
  group by c.caso, c.id, c.nome, c.unidade_medida, h.unidade_comercial, h.fator_conversao_base
  union all
  select 4, 'g3_codigo_34', 'produto com código 34', pn.id, pn.nome,
         'descrições de venda do código: ' || coalesce((select string_agg(distinct btrim(i.descricao), ' / ') from public.g3_venda_itens i where btrim(i.codigo) = '34'), '-'),
         null, null
  from pn where btrim(coalesce(pn.codigo_g3, '')) = '34'
  union all
  select 5, 'estoque_minimo_legado', 'diferente de zero (esperado nenhum)', null, null,
         (select count(*) from public.produtos where coalesce(estoque_minimo, 0) <> 0)::text || ' de ' || (select count(*) from public.produtos)::text || ' produtos — NÃO migra para produtos_estoque',
         null, null
  union all
  select 6, 'sem_conversao', h.unidade_comercial || ' · base ' || coalesce(pn.unidade_medida, '-'), pn.id, pn.nome,
         'de ' || min(h.data_compra)::text || ' a ' || max(h.data_compra)::text
           || ' | preço pago ' || min(h.preco_unitario_comercial)::text || ' a ' || max(h.preco_unitario_comercial)::text
           || ' | indício: ' || case
                when h.ucn = pn.ubn and mo.mediana is not null
                     and bool_and(h.preco_unitario_comercial between mo.mediana / (select faixa from param) and mo.mediana * (select faixa from param))
                  then 'unidade igual à base e preço próximo das demais (mediana ' || round(mo.mediana::numeric, 4)::text || ') — NÃO comprova'
                when h.ucn = pn.ubn then 'unidade igual à base, sem referência de preço — NÃO comprova'
                else '—' end,
         count(*), round(sum(h.quantidade_comercial * h.preco_unitario_comercial), 2)
  from h join pn on pn.id = h.produto_id left join mediana_ok mo on mo.produto_id = pn.id
  where h.fator_conversao_base is null
  group by h.unidade_comercial, h.ucn, pn.id, pn.nome, pn.unidade_medida, pn.ubn, mo.mediana
  union all
  select 7, 'base_presumida', h.unidade_base_presumida || ' (presumida)', pn.id, pn.nome,
         'compras antigas sem unidade-base anotada; a 0086 presumiu a unidade atual', count(*), round(sum(h.quantidade_comercial * h.preco_unitario_comercial), 2)
  from h join pn on pn.id = h.produto_id
  where h.unidade_base_presumida is not null
  group by h.unidade_base_presumida, pn.id, pn.nome
  union all
  select 8, 'ean_ativos', case when btrim(pn.codigo_barras) in (select ean from ean_ativo) then 'EAN ATIVO confirmado'
                               when btrim(pn.codigo_barras) in (select ean from ean_inativo) then 'EAN INATIVO confirmado (R5 inativa)'
                               else 'outro cadastro do item (informativo)' end,
         pn.id, pn.nome, 'EAN ' || coalesce(pn.codigo_barras, '-') || ' | código G3 ' || coalesce(pn.codigo_g3, '-') || ' | ativo: ' || pn.ativo::text,
         (select count(*) from public.produtos_historico_compras x where x.produto_id = pn.id), null
  from pn
  where btrim(pn.codigo_barras) in (select ean from ean_ativo union all select ean from ean_inativo)
     or pn.nome ilike '%ovo%branco%' or pn.nome ilike '%ovo%vermelho%' or pn.nome ilike '%passatempo%'
  union all
  select 9, 'codigo_130', case when pn.nome ilike '%mussarela%' and pn.nome ilike '%scala%' then 'Mussarela Scala: R5 libera o 130 e inativa' else 'outro cadastro com 130 (nada muda)' end,
         pn.id, pn.nome,
         'compras: ' || (select count(*) from public.produtos_historico_compras x where x.produto_id = pn.id)::text
           || ' | fichas: ' || (select count(*) from public.receitas r where r.catalogo_produto_id = pn.id)::text
           || ' | configs fornecedor: ' || (select count(*) from public.produto_fornecedores pf where pf.produto_id = pn.id)::text
           || ' | ativo: ' || pn.ativo::text
           || ' | descrições de venda do 130: ' || coalesce((select string_agg(distinct btrim(i.descricao), ' / ') from public.g3_venda_itens i where btrim(i.codigo) = '130'), '-'),
         (select count(*) from public.g3_venda_itens i where btrim(i.codigo) = '130'), null
  from pn where btrim(coalesce(pn.codigo_g3, '')) = '130'
) x
order by ordem, caso, produto, grupo;
