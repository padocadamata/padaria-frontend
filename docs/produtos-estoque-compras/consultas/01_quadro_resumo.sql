-- =====================================================================
-- PADOCA DA MATA | Produtos, Ficha Técnica, Estoque e Compras
-- 01 — QUADRO-RESUMO (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT: um resultado só, no formato
--   bloco | indicador | valor
-- Não escreve nada; não depende de transação, tabela temporária ou função.
--
-- Convenções usadas em todos os arquivos:
--   * "hoje" = data atual em America/Sao_Paulo.
--   * Vendas G3: só vendas com itens presentes (itens_estado='presente');
--     g3_venda_itens liga a g3_vendas por "numero" (PK de g3_vendas).
--   * Evento de compra = 1 por (produto, pedido) para recebimento de
--     pedido/compra presencial; 1 por linha para lançamento manual.
--   * Histórico suficiente para estimativa = >= 3 DATAS distintas.
-- Resultado esperado: ~90 linhas de contagens.
-- =====================================================================
with
hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d),
prod as (select * from public.produtos),
rec  as (select * from public.receitas),
g3 as (
  select lower(btrim(i.codigo)) as cod, count(*) as linhas, min(v.data) as primeira, max(v.data) as ultima
  from public.g3_venda_itens i
  join public.g3_vendas v on v.numero = i.numero
  where v.itens_estado = 'presente'
  group by 1
),
hist as (select * from public.produtos_historico_compras),
ev as (
  select h.produto_id, coalesce(pi.pedido_id::text, 'linha:' || h.id::text) as evento, min(h.data_compra) as data_evento
  from hist h
  left join public.pedido_itens pi on pi.id = h.pedido_item_id
  group by 1, 2
),
cfg_sacos as (
  select pf.produto_id, count(*) as configs, count(distinct pf.peso_por_saco_kg) as pesos
  from public.produto_fornecedores pf
  where pf.ativo and pf.controla_sacos_fechados
  group by 1
)
select * from (
  -- Produtos (cadastro geral)
  select '01 produtos' as bloco, 'total' as indicador, count(*)::text as valor from prod
  union all select '01 produtos', 'ativos', count(*)::text from prod where ativo
  union all select '01 produtos', 'inativos', count(*)::text from prod where not ativo
  union all select '01 produtos', 'com codigo_g3', count(*)::text from prod where nullif(btrim(codigo_g3),'') is not null
  union all select '01 produtos', 'com codigo_barras', count(*)::text from prod where nullif(btrim(codigo_barras),'') is not null
  union all select '01 produtos', 'sem secao (classificação pendente)', count(*)::text from prod where secao_id is null
  union all select '01 produtos', 'sem categoria (classificação pendente)', count(*)::text from prod where categoria_id is null
  union all select '01 produtos', 'sem unidade_medida', count(*)::text from prod where nullif(btrim(unidade_medida),'') is null
  union all select '01 produtos', 'disponivel_encomenda', count(*)::text from prod where disponivel_encomenda
  union all select '01 produtos', 'disponivel_interesse_cliente', count(*)::text from prod where disponivel_interesse_cliente
  union all select '01 produtos', 'grupos de nome repetido (lower/btrim/espaços)', count(*)::text
    from (select regexp_replace(lower(btrim(nome)), '\s+', ' ', 'g') from prod group by 1 having count(*) > 1) d

  -- Extensão de Produção (receitas)
  union all select '02 producao', 'receitas total', count(*)::text from rec
  union all select '02 producao', 'receitas ativas (Em produção)', count(*)::text from rec where ativo
  union all select '02 producao', 'receitas na Tela Hoje (controlado_producao)', count(*)::text from rec where controlado_producao
  union all select '02 producao', 'receitas com controle de expositor', count(*)::text from rec where controlar_expositor
  union all select '02 producao', 'receitas SEM catalogo_produto_id', count(*)::text from rec where catalogo_produto_id is null
  union all select '02 producao', 'receitas ativas com produto INATIVO', count(*)::text
    from rec r join prod p on p.id = r.catalogo_produto_id where r.ativo and not p.ativo
  union all select '02 producao', 'receitas com nome diferente do produto', count(*)::text
    from rec r join prod p on p.id = r.catalogo_produto_id where r.nome is distinct from p.nome
  union all select '02 producao', 'receitas com codigo_g3 diferente do produto', count(*)::text
    from rec r join prod p on p.id = r.catalogo_produto_id
    where lower(btrim(coalesce(r.codigo_g3,''))) is distinct from lower(btrim(coalesce(p.codigo_g3,'')))
  union all select '02 producao', 'receitas sem tipo', count(*)::text from rec where tipo is null
  union all select '02 producao', 'receitas sem grupo', count(*)::text from rec where grupo is null
  union all select '02 producao', 'receitas com rendimento preenchido', count(*)::text from rec where rendimento_quantidade is not null
  union all select '02 producao', 'receita_ingredientes (linhas)', count(*)::text from public.receita_ingredientes
  union all select '02 producao', 'producao_registros (linhas)', count(*)::text from public.producao_registros
  union all select '02 producao', 'planejamento_producao (linhas)', count(*)::text from public.planejamento_producao
  union all select '02 producao', 'planejamento FUTURO (data >= hoje)', count(*)::text
    from public.planejamento_producao, hoje where data >= hoje.d
  union all select '02 producao', 'lotes de expositor em aberto', count(*)::text
    from public.producao_expositor_lotes where concluido_em is null

  -- G3 (códigos vistos nas vendas importadas)
  union all select '03 g3', 'vendas com itens presentes', count(*)::text from public.g3_vendas where itens_estado = 'presente'
  union all select '03 g3', 'vendas com itens ausentes (ignoradas)', count(*)::text from public.g3_vendas where itens_estado = 'ausente'
  union all select '03 g3', 'primeira data de venda com itens', min(primeira)::text from g3
  union all select '03 g3', 'última data de venda com itens', max(ultima)::text from g3
  union all select '03 g3', 'codigos distintos vendidos', count(*)::text from g3
  union all select '03 g3', 'codigos já vinculados a produto (codigo_g3 igual)', count(*)::text
    from g3 where exists (select 1 from prod p where lower(btrim(p.codigo_g3)) = g3.cod)
  union all select '03 g3', 'codigos SEM produto vinculado', count(*)::text
    from g3 where not exists (select 1 from prod p where lower(btrim(p.codigo_g3)) = g3.cod)
  union all select '03 g3', 'codigos sem venda importada nos últimos 90 dias (NÃO prova inatividade)', count(*)::text
    from g3, hoje where ultima < hoje.d - 90
  union all select '03 g3', 'codigos com mais de uma descrição', count(*)::text
    from (select lower(btrim(codigo)) from public.g3_venda_itens group by 1 having count(distinct btrim(descricao)) > 1) d
  union all select '03 g3', 'descrições com mais de um código', count(*)::text
    from (select lower(btrim(descricao)) from public.g3_venda_itens group by 1 having count(distinct lower(btrim(codigo))) > 1) d
  union all select '03 g3', 'produtos com codigo_g3 sem venda importada', count(*)::text
    from prod p where nullif(btrim(p.codigo_g3),'') is not null
      and not exists (select 1 from g3 where g3.cod = lower(btrim(p.codigo_g3)))

  -- Compras
  union all select '04 compras', 'pedidos total', count(*)::text from public.pedidos
  union all select '04 compras', 'pedidos com entrega', count(*)::text from public.pedidos where modalidade_compra = 'pedido_com_entrega'
  union all select '04 compras', 'compras presenciais', count(*)::text from public.pedidos where modalidade_compra = 'compra_presencial'
  union all select '04 compras', 'pedidos aguardando entrega', count(*)::text from public.pedidos where status = 'aguardando_entrega'
  union all select '04 compras', 'pedidos recebidos', count(*)::text from public.pedidos where status = 'recebido'
  union all select '04 compras', 'pedidos cancelados', count(*)::text from public.pedidos where status = 'cancelado'
  union all select '04 compras', 'pedidos com status fora do previsto', count(*)::text
    from public.pedidos where status not in ('aguardando_entrega','recebido','cancelado')
  union all select '04 compras', 'pedido_itens total', count(*)::text from public.pedido_itens
  union all select '04 compras', 'pedido_itens SEM produto_id (descrição livre)', count(*)::text from public.pedido_itens where produto_id is null
  union all select '04 compras', 'itens recebidos parcialmente (recebida < pedida)', count(*)::text
    from public.pedido_itens where quantidade_recebida is not null and quantidade_recebida < quantidade_pedida
  union all select '04 compras', 'itens com unidade recebida diferente da pedida', count(*)::text
    from public.pedido_itens where unidade_recebida is not null and lower(btrim(unidade_recebida)) <> lower(btrim(unidade))
  union all select '04 compras', 'mesmo produto repetido no mesmo pedido (pares)', count(*)::text
    from (select pedido_id, produto_id from public.pedido_itens where produto_id is not null group by 1,2 having count(*) > 1) d
  union all select '04 compras', 'historico_compras: linhas', count(*)::text from hist
  union all select '04 compras', 'historico_compras: eventos de compra', count(*)::text from ev
  union all select '04 compras', 'historico origem manual', count(*)::text from hist where origem = 'manual'
  union all select '04 compras', 'historico origem recebimento_pedido', count(*)::text from hist where origem = 'recebimento_pedido'
  union all select '04 compras', 'historico origem compra_presencial', count(*)::text from hist where origem = 'compra_presencial'
  union all select '04 compras', 'historico origem fora do previsto', count(*)::text
    from hist where origem not in ('manual','recebimento_pedido','compra_presencial')
  union all select '04 compras', 'historico SEM fator_conversao_base', count(*)::text from hist where fator_conversao_base is null
  union all select '04 compras', 'historico com unidade-base atual diferente da do momento', count(*)::text
    from hist h join prod p on p.id = h.produto_id
    where h.unidade_base_no_momento is not null
      and lower(btrim(h.unidade_base_no_momento)) is distinct from lower(btrim(p.unidade_medida))
  union all select '04 compras', 'produtos distintos já comprados', count(distinct produto_id)::text from hist
  union all select '04 compras', 'primeira data de compra', min(data_compra)::text from hist
  union all select '04 compras', 'última data de compra', max(data_compra)::text from hist
  union all select '04 compras', 'produtos com >=3 datas de compra: todo o histórico', count(*)::text
    from (select produto_id from ev group by 1 having count(distinct data_evento) >= 3) d
  union all select '04 compras', 'produtos com >=3 datas de compra: últimos 30 dias', count(*)::text
    from (select produto_id from ev, hoje where data_evento > hoje.d - 30 group by 1 having count(distinct data_evento) >= 3) d
  union all select '04 compras', 'produtos com >=3 datas de compra: últimos 60 dias', count(*)::text
    from (select produto_id from ev, hoje where data_evento > hoje.d - 60 group by 1 having count(distinct data_evento) >= 3) d
  union all select '04 compras', 'produtos com >=3 datas de compra: últimos 90 dias', count(*)::text
    from (select produto_id from ev, hoje where data_evento > hoje.d - 90 group by 1 having count(distinct data_evento) >= 3) d
  union all select '04 compras', 'produtos com >=3 datas de compra: últimos 180 dias', count(*)::text
    from (select produto_id from ev, hoje where data_evento > hoje.d - 180 group by 1 having count(distinct data_evento) >= 3) d

  -- Configurações de fornecedor e Sacos Fechados
  union all select '05 fornecedores/sacos', 'produto_fornecedores (configurações)', count(*)::text from public.produto_fornecedores
  union all select '05 fornecedores/sacos', 'configurações ativas', count(*)::text from public.produto_fornecedores where ativo
  union all select '05 fornecedores/sacos', 'produtos com mais de 1 configuração ativa', count(*)::text
    from (select produto_id from public.produto_fornecedores where ativo group by 1 having count(*) > 1) d
  union all select '05 fornecedores/sacos', 'configurações ativas que controlam sacos fechados', count(*)::text
    from public.produto_fornecedores where ativo and controla_sacos_fechados
  union all select '05 fornecedores/sacos', 'configurações INATIVAS com saldo de sacos <> 0', count(*)::text
    from public.produto_fornecedores pf
    where not pf.ativo and (select coalesce(sum(m.quantidade_sacos),0) from public.sacos_fechados_movimentacoes m
                            where m.produto_fornecedor_id = pf.id) <> 0
  union all select '05 fornecedores/sacos', 'produtos com sacos: 1 configuração (conversão inequívoca)', count(*)::text
    from cfg_sacos where configs = 1
  union all select '05 fornecedores/sacos', 'produtos com sacos: várias configurações, MESMO peso', count(*)::text
    from cfg_sacos where configs > 1 and pesos = 1
  union all select '05 fornecedores/sacos', 'produtos com sacos: várias configurações, pesos DIFERENTES', count(*)::text
    from cfg_sacos where pesos > 1
  union all select '05 fornecedores/sacos', 'produtos com sacos cuja unidade_medida não é KG', count(*)::text
    from cfg_sacos c join prod p on p.id = c.produto_id where upper(btrim(coalesce(p.unidade_medida,''))) <> 'KG'

  -- Solicitações
  union all select '06 solicitacoes', 'total', count(*)::text from public.pedidos_solicitacoes
  union all select '06 solicitacoes', 'pendentes', count(*)::text from public.pedidos_solicitacoes where status = 'pendente'
  union all select '06 solicitacoes', 'realizadas', count(*)::text from public.pedidos_solicitacoes where status = 'realizada'
  union all select '06 solicitacoes', 'status fora do previsto', count(*)::text
    from public.pedidos_solicitacoes where status not in ('pendente','realizada')
  union all select '06 solicitacoes', 'SEM produto_id (descrição livre)', count(*)::text from public.pedidos_solicitacoes where produto_id is null
  union all select '06 solicitacoes', 'produtos com mais de 1 solicitação pendente', count(*)::text
    from (select produto_id from public.pedidos_solicitacoes where status = 'pendente' and produto_id is not null
          group by 1 having count(*) > 1) d

  -- Interseção das fontes (por produto do cadastro)
  union all select '07 fontes', 'produtos em Produção E comprados', count(*)::text
    from prod p where exists (select 1 from rec r where r.catalogo_produto_id = p.id)
                  and exists (select 1 from hist h where h.produto_id = p.id)
  union all select '07 fontes', 'produtos só em Produção (nunca comprados)', count(*)::text
    from prod p where exists (select 1 from rec r where r.catalogo_produto_id = p.id)
                  and not exists (select 1 from hist h where h.produto_id = p.id)
  union all select '07 fontes', 'produtos comprados, fora da Produção', count(*)::text
    from prod p where not exists (select 1 from rec r where r.catalogo_produto_id = p.id)
                  and exists (select 1 from hist h where h.produto_id = p.id)
  union all select '07 fontes', 'produtos sem Produção, compra, pedido, solicitação nem venda G3', count(*)::text
    from prod p
    where not exists (select 1 from rec r where r.catalogo_produto_id = p.id)
      and not exists (select 1 from hist h where h.produto_id = p.id)
      and not exists (select 1 from public.pedido_itens i where i.produto_id = p.id)
      and not exists (select 1 from public.pedidos_solicitacoes s where s.produto_id = p.id)
      and not exists (select 1 from g3 where g3.cod = lower(btrim(p.codigo_g3)))
) t
order by bloco, indicador;
