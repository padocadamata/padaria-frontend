-- =====================================================================
-- PADOCA DA MATA | Produtos, Estoque e Compras — RODADA 2
-- 15 — PENDÊNCIAS PONTUAIS E CAMPO LEGADO estoque_minimo (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT, formato: caso | id | produto | detalhe | valor.
--   a) produtos.estoque_minimo preenchido (campo legado; o app atual NÃO
--      lê esta coluna — conferido no código);
--   b) linhas do histórico com unidade-base histórica diferente da atual;
--   c) item com unidade recebida diferente da pedida;
--   d) mesmo produto repetido no mesmo pedido;
--   e) item de pedido sem produto_id;
--   f) produto com codigo_g3 que nunca aparece nas vendas importadas
--      (código errado, produto não vendido ou vendido com outro código).
-- Nada é alterado. Sem LIMIT.
-- =====================================================================
select 'a estoque_minimo legado' as caso, p.id::text as id, p.nome as produto,
       'unidade atual: ' || coalesce(p.unidade_medida, '(vazia)') as detalhe, p.estoque_minimo::text as valor
from public.produtos p
where p.estoque_minimo is not null
union all
select 'b base histórica diferente', h.id::text, p.nome,
       to_char(h.data_compra, 'DD/MM/YYYY') || ' · base na compra: ' || coalesce(h.unidade_base_no_momento, '?')
         || ' · base atual: ' || coalesce(p.unidade_medida, '?') || ' · ' || h.quantidade_comercial || ' ' || h.unidade_comercial
         || ' x ' || h.preco_unitario_comercial || coalesce(' · fator ' || h.fator_conversao_base, ' · sem fator'),
       h.origem
from public.produtos_historico_compras h
join public.produtos p on p.id = h.produto_id
where h.unidade_base_no_momento is not null
  and lower(btrim(h.unidade_base_no_momento)) is distinct from lower(btrim(p.unidade_medida))
union all
select 'c unidade recebida diferente', i.id::text, coalesce(p.nome, i.descricao),
       'pedido ' || i.pedido_id || ' · pedida: ' || i.quantidade_pedida || ' ' || i.unidade
         || ' · recebida: ' || i.quantidade_recebida || ' ' || i.unidade_recebida,
       i.valor_unitario_recebido::text
from public.pedido_itens i
left join public.produtos p on p.id = i.produto_id
where i.unidade_recebida is not null and lower(btrim(i.unidade_recebida)) <> lower(btrim(i.unidade))
union all
select 'd produto repetido no pedido', i.pedido_id::text, p.nome,
       count(*) || ' linhas · unidades: ' || string_agg(i.quantidade_pedida || ' ' || i.unidade, ' + ' order by i.criado_em)
         || ' · pedido de ' || to_char(min(pd.data_pedido), 'DD/MM/YYYY') || ' · ' || min(pd.status),
       string_agg(i.id::text, ' / ')
from public.pedido_itens i
join public.produtos p on p.id = i.produto_id
join public.pedidos pd on pd.id = i.pedido_id
group by i.pedido_id, p.id, p.nome
having count(*) > 1
union all
select 'e item sem produto', i.id::text, i.descricao,
       'pedido ' || i.pedido_id || ' · ' || i.quantidade_pedida || ' ' || i.unidade, null
from public.pedido_itens i
where i.produto_id is null
union all
select 'f codigo_g3 sem venda importada', p.id::text, p.nome,
       'código ' || p.codigo_g3 || ' · unidade ' || coalesce(p.unidade_medida, '(vazia)')
         || case when exists (select 1 from public.receitas r where r.catalogo_produto_id = p.id) then ' · tem ficha técnica' else '' end,
       (select count(*) from public.produtos_historico_compras h where h.produto_id = p.id)::text || ' compras'
from public.produtos p
where nullif(btrim(p.codigo_g3), '') is not null
  and not exists (select 1 from public.g3_venda_itens i join public.g3_vendas v on v.numero = i.numero
                  where v.itens_estado = 'presente' and lower(btrim(i.codigo)) = lower(btrim(p.codigo_g3)))
order by 1, 3, 2;
