-- =====================================================================
-- PADOCA DA MATA | Produtos, Estoque e Compras — RODADA 2
-- 10 — UNIDADES-BASE DO CADASTRO: PADRONIZAÇÃO (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Uma linha por PRODUTO cuja unidade_medida
-- NÃO está exatamente no padrão proposto (UN, KG, G, L, ML, M).
--   classe 'grafia'       -> mesma unidade escrita de outro jeito
--                            ("kg", "Kg ", "UND"): só normalizar o texto;
--   classe 'apresentacao' -> a unidade-base é uma embalagem (CX, PCT, FD,
--                            DZ, SC, BD...): os proprietários decidem se a
--                            base passa a ser UN/KG/L e qual a composição;
--   classe 'outra'        -> unidade fora do padrão sem mapeamento;
--   classe 'sem unidade'  -> vazia.
-- Mostra onde cada produto é usado, para medir o impacto da mudança.
-- Nada é alterado. Sem LIMIT.
-- =====================================================================
with
mapa(grafia, padrao) as (values
  ('UN','UN'),('UND','UN'),('UNID','UN'),('UNIDADE','UN'),('UNIDADES','UN'),('U','UN'),('PC','UN'),('PÇ','UN'),('PECA','UN'),('PEÇA','UN'),
  ('KG','KG'),('KGS','KG'),('QUILO','KG'),('QUILOS','KG'),('K','KG'),
  ('G','G'),('GR','G'),('GRS','G'),('GRAMA','G'),('GRAMAS','G'),
  ('L','L'),('LT','L'),('LTS','L'),('LITRO','L'),('LITROS','L'),
  ('ML','ML'),('MLS','ML'),
  ('M','M'),('MT','M'),('MTS','M'),('METRO','M'),('METROS','M')),
embalagem(grafia) as (values
  ('CX'),('CAIXA'),('PCT'),('PACOTE'),('PT'),('FD'),('FARDO'),('DZ'),('DUZIA'),('DÚZIA'),('SC'),('SACO'),('BD'),('BANDEJA'),
  ('RL'),('ROLO'),('GL'),('GALAO'),('GALÃO'),('BL'),('BALDE'),('LATA'),('LT.'),('FR'),('FRASCO'),('POTE'),('BISNAGA'),('DISPLAY'),('KIT')),
p as (
  select pr.*, upper(regexp_replace(btrim(coalesce(pr.unidade_medida, '')), '[\s\.]', '', 'g')) as u
  from public.produtos pr
)
select
  case
    when p.u = '' then 'sem unidade'
    when exists (select 1 from mapa m where m.grafia = p.u) then 'grafia'
    when exists (select 1 from embalagem e where replace(e.grafia, '.', '') = p.u) then 'apresentacao'
    else 'outra'
  end as classe,
  p.id as produto_id, p.nome, p.ativo,
  p.unidade_medida as unidade_atual,
  (select m.padrao from mapa m where m.grafia = p.u) as unidade_padrao_sugerida,
  (select count(*) from public.produtos_historico_compras h where h.produto_id = p.id) as compras,
  (select count(*) from public.produtos_historico_compras h where h.produto_id = p.id and h.fator_conversao_base is null) as compras_sem_fator,
  (select count(*) from public.produto_fornecedores pf where pf.produto_id = p.id and pf.ativo) as configs_ativas,
  (select count(*) from public.produto_fornecedores pf where pf.produto_id = p.id and pf.ativo and pf.controla_sacos_fechados) as configs_sacos,
  (select string_agg(distinct pf.unidade_comercial || coalesce(' (' || pf.apresentacao || ')', '') || coalesce(' = ' || pf.quantidade_embalagem::text, ''), ' | ')
     from public.produto_fornecedores pf where pf.produto_id = p.id and pf.ativo) as apresentacoes_cadastradas,
  (select count(*) from public.pedidos_solicitacoes s where s.produto_id = p.id) as solicitacoes,
  (select count(*) from public.encomendas_itens e where e.produto_id = p.id) as itens_encomenda,
  exists (select 1 from public.receitas r where r.catalogo_produto_id = p.id) as tem_ficha,
  (select count(*) from public.receita_ingredientes ri where ri.produto_id = p.id) as usado_como_ingrediente
from p
where not (p.u in ('UN','KG','G','L','ML','M') and p.unidade_medida = p.u)
order by classe, p.nome, p.id;
