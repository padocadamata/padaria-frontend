-- =====================================================================
-- PADOCA DA MATA | Produtos, Ficha Técnica, Estoque e Compras
-- 04 — NOMES REPETIDOS NO CADASTRO (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Uma linha POR PRODUTO (com o ID) que
-- pertence a um grupo de nomes iguais ou parecidos, com o uso de cada um
-- nas demais fontes. Serve à REVISÃO MANUAL: nada é mesclado, excluído
-- ou inativado.
--   grau 'idêntico'     -> mesmo nome ignorando maiúsculas/espaços;
--   grau 'sem acentos'  -> só ficam iguais ao remover acentos/pontuação.
-- Sem LIMIT.
-- =====================================================================
with p as (
  select pr.*,
         regexp_replace(lower(btrim(pr.nome)), '\s+', ' ', 'g') as chave_estrita,
         regexp_replace(regexp_replace(
           translate(lower(btrim(pr.nome)), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'),
           '[^a-z0-9]+', ' ', 'g'), '^ | $', '', 'g') as chave_ampla
  from public.produtos pr
),
grupos as (
  select chave_ampla, count(*) as qtd_ampla, count(distinct chave_estrita) as variantes
  from p group by 1 having count(*) > 1
)
select g.chave_ampla as grupo,
       case when count(*) over (partition by p.chave_estrita) > 1 then 'idêntico' else 'sem acentos' end as grau,
       g.qtd_ampla as produtos_no_grupo,
       p.id as produto_id, p.nome, p.ativo, p.codigo_g3, p.codigo_barras, p.unidade_medida,
       cs.nome as secao, cc.nome as categoria,
       (select count(*) from public.produtos_historico_compras h where h.produto_id = p.id) as compras,
       (select max(h.data_compra) from public.produtos_historico_compras h where h.produto_id = p.id) as ultima_compra,
       (select count(*) from public.pedido_itens i where i.produto_id = p.id) as itens_pedido,
       (select count(*) from public.pedidos_solicitacoes s where s.produto_id = p.id) as solicitacoes,
       (select count(*) from public.produto_fornecedores pf where pf.produto_id = p.id) as configs_fornecedor,
       (select r.id from public.receitas r where r.catalogo_produto_id = p.id) as receita_id,
       (select r.ativo from public.receitas r where r.catalogo_produto_id = p.id) as em_producao,
       (select count(*) from public.receita_ingredientes ri where ri.produto_id = p.id) as usado_como_ingrediente
from p
join grupos g on g.chave_ampla = p.chave_ampla
left join public.catalogo_secoes cs on cs.id = p.secao_id
left join public.catalogo_categorias cc on cc.id = p.categoria_id
order by g.chave_ampla, p.ativo desc, p.nome, p.id;
