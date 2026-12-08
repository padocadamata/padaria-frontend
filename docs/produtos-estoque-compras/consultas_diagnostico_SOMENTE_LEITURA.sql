-- #####################################################################
-- ARQUIVO SUBSTITUÍDO EM 2026-12-02 — NÃO EXECUTAR.
-- Use os arquivos numerados da pasta consultas/ (ver consultas/LEIAME.md).
-- Mantido apenas como histórico da primeira versão do diagnóstico.
-- #####################################################################

-- =====================================================================
-- PADOCA DA MATA | Frente Produtos, Ficha Técnica, Estoque e Compras
-- CONSULTAS DE DIAGNÓSTICO — SOMENTE LEITURA
-- =====================================================================
-- Preparado em 2026-12-02 para EXECUÇÃO MANUAL no SQL Editor do Supabase.
-- Nada aqui escreve: toda a sessão roda em transação READ ONLY e termina
-- em ROLLBACK. Qualquer tentativa de escrita falharia com erro.
--
-- COMO USAR
--   * Rode o arquivo inteiro de uma vez, ou bloco a bloco: o SQL Editor
--     mostra só o resultado da ÚLTIMA consulta executada.
--   * Bloco 1 = quadro-resumo (uma tabela "bloco | indicador | valor").
--   * Blocos 2 a 9 = listas de detalhe, para revisão manual.
--   * Cole os resultados de volta na conversa (ou exporte em CSV).
--
-- PRIVACIDADE: nenhum bloco lê nome/CPF de cliente do G3 (essas colunas
-- não existem nas tabelas g3_*; a Central já mascara na importação).
-- =====================================================================

begin transaction read only;

-- =====================================================================
-- BLOCO 1 — QUADRO-RESUMO (contagens)
-- =====================================================================
with
prod as (select * from public.produtos),
rec  as (select * from public.receitas),
g3   as (
  select lower(btrim(codigo)) as cod, count(*) as linhas,
         min(v.data) as primeira, max(v.data) as ultima
  from public.g3_venda_itens i
  join public.g3_vendas v on v.numero = i.numero
  group by 1
),
hist as (select * from public.produtos_historico_compras)
select * from (
  -- Produtos (Catálogo)
  select '01 produtos' as bloco, 'total' as indicador, count(*)::text as valor from prod
  union all select '01 produtos', 'ativos', count(*)::text from prod where ativo
  union all select '01 produtos', 'inativos', count(*)::text from prod where not ativo
  union all select '01 produtos', 'com codigo_g3', count(*)::text from prod where nullif(btrim(codigo_g3),'') is not null
  union all select '01 produtos', 'com codigo_barras', count(*)::text from prod where nullif(btrim(codigo_barras),'') is not null
  union all select '01 produtos', 'sem secao (tipo)', count(*)::text from prod where secao_id is null
  union all select '01 produtos', 'sem categoria', count(*)::text from prod where categoria_id is null
  union all select '01 produtos', 'sem unidade_medida', count(*)::text from prod where nullif(btrim(unidade_medida),'') is null
  union all select '01 produtos', 'disponivel_encomenda', count(*)::text from prod where disponivel_encomenda
  union all select '01 produtos', 'disponivel_interesse_cliente', count(*)::text from prod where disponivel_interesse_cliente
  union all select '01 produtos', 'nomes repetidos (grupos, nome normalizado)', count(*)::text
    from (select lower(btrim(nome)) from prod group by 1 having count(*) > 1) d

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
  union all select '02 producao', 'receitas com rendimento preenchido', count(*)::text from rec where rendimento_quantidade is not null
  union all select '02 producao', 'receita_ingredientes (linhas)', count(*)::text from public.receita_ingredientes
  union all select '02 producao', 'producao_registros (linhas)', count(*)::text from public.producao_registros
  union all select '02 producao', 'planejamento_producao (linhas)', count(*)::text from public.planejamento_producao
  union all select '02 producao', 'planejamento FUTURO (data >= hoje SP)', count(*)::text
    from public.planejamento_producao where data >= (now() at time zone 'America/Sao_Paulo')::date
  union all select '02 producao', 'lotes de expositor em aberto', count(*)::text
    from public.producao_expositor_lotes where concluido_em is null

  -- G3 (produtos identificados nas vendas importadas)
  union all select '03 g3', 'codigos distintos vendidos (todo o histórico)', count(*)::text from g3
  union all select '03 g3', 'codigos com produto no Catálogo (codigo_g3 igual)', count(*)::text
    from g3 where exists (select 1 from prod p where lower(btrim(p.codigo_g3)) = g3.cod)
  union all select '03 g3', 'codigos SEM produto no Catálogo', count(*)::text
    from g3 where not exists (select 1 from prod p where lower(btrim(p.codigo_g3)) = g3.cod)
  union all select '03 g3', 'codigos sem venda nos últimos 90 dias', count(*)::text
    from g3 where ultima < (now() at time zone 'America/Sao_Paulo')::date - 90
  union all select '03 g3', 'codigos com mais de uma descrição', count(*)::text
    from (select lower(btrim(codigo)) from public.g3_venda_itens group by 1 having count(distinct btrim(descricao)) > 1) d
  union all select '03 g3', 'descrições com mais de um código', count(*)::text
    from (select lower(btrim(descricao)) from public.g3_venda_itens group by 1 having count(distinct lower(btrim(codigo))) > 1) d
  union all select '03 g3', 'produtos com codigo_g3 nunca vendido no G3', count(*)::text
    from prod p where nullif(btrim(p.codigo_g3),'') is not null
      and not exists (select 1 from g3 where g3.cod = lower(btrim(p.codigo_g3)))

  -- Compras
  union all select '04 compras', 'pedidos total', count(*)::text from public.pedidos
  union all select '04 compras', 'pedidos com entrega', count(*)::text from public.pedidos where modalidade_compra = 'pedido_com_entrega'
  union all select '04 compras', 'compras presenciais', count(*)::text from public.pedidos where modalidade_compra = 'compra_presencial'
  union all select '04 compras', 'pedidos aguardando entrega', count(*)::text from public.pedidos where status = 'aguardando_entrega'
  union all select '04 compras', 'pedidos cancelados', count(*)::text from public.pedidos where status = 'cancelado'
  union all select '04 compras', 'pedido_itens total', count(*)::text from public.pedido_itens
  union all select '04 compras', 'pedido_itens SEM produto_id', count(*)::text from public.pedido_itens where produto_id is null
  union all select '04 compras', 'itens recebidos parcialmente (recebida < pedida)', count(*)::text
    from public.pedido_itens where quantidade_recebida is not null and quantidade_recebida < quantidade_pedida
  union all select '04 compras', 'itens com unidade recebida diferente da pedida', count(*)::text
    from public.pedido_itens where unidade_recebida is not null and lower(btrim(unidade_recebida)) <> lower(btrim(unidade))
  union all select '04 compras', 'mesmo produto repetido no mesmo pedido (pares)', count(*)::text
    from (select pedido_id, produto_id from public.pedido_itens where produto_id is not null group by 1,2 having count(*) > 1) d
  union all select '04 compras', 'historico_compras total', count(*)::text from hist
  union all select '04 compras', 'historico origem manual', count(*)::text from hist where origem = 'manual'
  union all select '04 compras', 'historico origem recebimento_pedido', count(*)::text from hist where origem = 'recebimento_pedido'
  union all select '04 compras', 'historico origem compra_presencial', count(*)::text from hist where origem = 'compra_presencial'
  union all select '04 compras', 'historico SEM fator_conversao_base', count(*)::text from hist where fator_conversao_base is null
  union all select '04 compras', 'produtos distintos já comprados', count(distinct produto_id)::text from hist
  union all select '04 compras', 'primeira data de compra', min(data_compra)::text from hist
  union all select '04 compras', 'última data de compra', max(data_compra)::text from hist
  union all select '04 compras', 'produtos comprados em >=3 datas distintas', count(*)::text
    from (select produto_id from hist group by 1 having count(distinct data_compra) >= 3) d
  union all select '04 compras', 'produto_fornecedores (configurações)', count(*)::text from public.produto_fornecedores
  union all select '04 compras', 'configs que controlam sacos fechados', count(*)::text from public.produto_fornecedores where controla_sacos_fechados

  -- Solicitações
  union all select '05 solicitacoes', 'total', count(*)::text from public.pedidos_solicitacoes
  union all select '05 solicitacoes', 'pendentes', count(*)::text from public.pedidos_solicitacoes where status = 'pendente'
  union all select '05 solicitacoes', 'SEM produto_id', count(*)::text from public.pedidos_solicitacoes where produto_id is null

  -- Interseção das fontes (por produto do Catálogo)
  union all select '06 fontes', 'produtos em Produção E comprados', count(*)::text
    from prod p where exists (select 1 from rec r where r.catalogo_produto_id = p.id)
                  and exists (select 1 from hist h where h.produto_id = p.id)
  union all select '06 fontes', 'produtos só em Produção (nunca comprados)', count(*)::text
    from prod p where exists (select 1 from rec r where r.catalogo_produto_id = p.id)
                  and not exists (select 1 from hist h where h.produto_id = p.id)
  union all select '06 fontes', 'produtos comprados, fora da Produção', count(*)::text
    from prod p where not exists (select 1 from rec r where r.catalogo_produto_id = p.id)
                  and exists (select 1 from hist h where h.produto_id = p.id)
  union all select '06 fontes', 'produtos sem Produção, compra, pedido, solicitação nem venda G3', count(*)::text
    from prod p
    where not exists (select 1 from rec r where r.catalogo_produto_id = p.id)
      and not exists (select 1 from hist h where h.produto_id = p.id)
      and not exists (select 1 from public.pedido_itens i where i.produto_id = p.id)
      and not exists (select 1 from public.pedidos_solicitacoes s where s.produto_id = p.id)
      and not exists (select 1 from g3 where g3.cod = lower(btrim(p.codigo_g3)))
) t
order by bloco, indicador;

-- =====================================================================
-- BLOCO 2 — Unidades de medida em uso (texto livre hoje)
-- =====================================================================
select 'produtos.unidade_medida' as origem, coalesce(nullif(btrim(unidade_medida),''),'(vazio)') as unidade, count(*) as qtd
from public.produtos group by 2
union all
select 'pedido_itens.unidade', btrim(unidade), count(*) from public.pedido_itens group by 2
union all
select 'historico.unidade_comercial', btrim(unidade_comercial), count(*) from public.produtos_historico_compras group by 2
union all
select 'receitas.unidade_medida_saida', coalesce(nullif(btrim(unidade_medida_saida),''),'(vazio)'), count(*) from public.receitas group by 2
union all
select 'produto_fornecedores.unidade_comercial', coalesce(nullif(btrim(unidade_comercial),''),'(vazio)'), count(*) from public.produto_fornecedores group by 2
order by 1, 3 desc;

-- =====================================================================
-- BLOCO 3 — Produtos em que a unidade de compra difere da unidade-base
--           (e se há fator de conversão para comparar)
-- =====================================================================
select p.nome, p.unidade_medida as unidade_base,
       h.unidade_comercial, count(*) as compras,
       count(*) filter (where h.fator_conversao_base is null) as sem_fator,
       min(h.data_compra) as primeira, max(h.data_compra) as ultima
from public.produtos_historico_compras h
join public.produtos p on p.id = h.produto_id
where lower(btrim(h.unidade_comercial)) <> lower(btrim(coalesce(p.unidade_medida,'')))
group by 1,2,3
order by sem_fator desc, compras desc
limit 200;

-- =====================================================================
-- BLOCO 4 — Nomes repetidos no Catálogo (candidatos a REVISÃO MANUAL;
--           nunca consolidar automaticamente)
-- =====================================================================
select lower(btrim(p.nome)) as nome_normalizado,
       count(*) as qtd,
       string_agg(p.nome || ' | ativo=' || p.ativo || ' | g3=' || coalesce(p.codigo_g3,'-')
                  || ' | un=' || coalesce(p.unidade_medida,'-')
                  || ' | compras=' || (select count(*) from public.produtos_historico_compras h where h.produto_id = p.id)
                  || ' | pedidos=' || (select count(*) from public.pedido_itens i where i.produto_id = p.id)
                  || ' | producao=' || (select count(*) from public.receitas r where r.catalogo_produto_id = p.id),
                  E'\n') as detalhes
from public.produtos p
group by 1
having count(*) > 1
order by 2 desc, 1;

-- =====================================================================
-- BLOCO 5 — Códigos vendidos no G3 SEM produto no Catálogo
--           (lista para revisão; não cria nada)
-- =====================================================================
select lower(btrim(i.codigo)) as codigo_g3,
       min(btrim(i.descricao)) as descricao_exemplo,
       count(distinct btrim(i.descricao)) as descricoes_distintas,
       count(*) as linhas_vendidas,
       round(sum(i.quantidade), 3) as quantidade_total,
       min(v.data) as primeira_venda,
       max(v.data) as ultima_venda,
       (select string_agg(p.nome, ' / ') from public.produtos p
         where lower(btrim(p.nome)) = lower(btrim(min(i.descricao)))) as produto_com_mesmo_nome
from public.g3_venda_itens i
join public.g3_vendas v on v.numero = i.numero
where not exists (select 1 from public.produtos p where lower(btrim(p.codigo_g3)) = lower(btrim(i.codigo)))
group by 1
order by ultima_venda desc, linhas_vendidas desc;

-- =====================================================================
-- BLOCO 6 — Códigos G3 com mais de uma descrição / descrições com mais
--           de um código (códigos antigos, renomeações)
-- =====================================================================
select 'codigo com varias descricoes' as caso, lower(btrim(codigo)) as chave,
       string_agg(distinct btrim(descricao), ' | ') as valores
from public.g3_venda_itens group by 2 having count(distinct btrim(descricao)) > 1
union all
select 'descricao com varios codigos', lower(btrim(descricao)),
       string_agg(distinct btrim(codigo), ' | ')
from public.g3_venda_itens group by 2 having count(distinct lower(btrim(codigo))) > 1
order by 1, 2;

-- =====================================================================
-- BLOCO 7 — Extensões de Produção: situação e dependências por produto
--           (base para o comportamento ao desmarcar "Em produção")
-- =====================================================================
select p.nome, p.ativo as produto_ativo, p.codigo_g3,
       r.ativo as em_producao, r.controlado_producao as tela_hoje,
       r.controlar_expositor, r.tipo, r.grupo,
       (select count(*) from public.producao_registros x where x.receita_id = r.id) as registros,
       (select count(*) from public.planejamento_producao x where x.receita_id = r.id) as planejamentos,
       (select count(*) from public.planejamento_producao x where x.receita_id = r.id
          and x.data >= (now() at time zone 'America/Sao_Paulo')::date) as planejamentos_futuros,
       (select count(*) from public.producao_expositor_lotes l
          join public.producao_registros x on x.id = l.producao_registro_id
         where x.receita_id = r.id and l.concluido_em is null) as lotes_expositor_abertos,
       (select count(*) from public.receita_ingredientes x where x.receita_id = r.id) as ingredientes,
       exists (select 1 from public.produtos_historico_compras h where h.produto_id = p.id) as tem_compras
from public.receitas r
left join public.produtos p on p.id = r.catalogo_produto_id
order by r.ativo desc, p.nome;

-- =====================================================================
-- BLOCO 8 — Eventos de compra por produto (definição proposta)
--   evento = 1 por (produto, pedido) para recebimento/presencial;
--            1 por linha para lançamento manual.
--   Mostra se há histórico suficiente (>= 3 eventos) para estimativas.
-- =====================================================================
with ev as (
  select h.produto_id,
         coalesce(pi.pedido_id::text, 'manual:' || h.id::text) as evento,
         min(h.data_compra) as data_evento,
         min(coalesce(pd.modalidade_compra, 'manual')) as modalidade
  from public.produtos_historico_compras h
  left join public.pedido_itens pi on pi.id = h.pedido_item_id
  left join public.pedidos pd on pd.id = pi.pedido_id
  group by 1, 2
)
select p.nome, p.unidade_medida,
       count(*) as eventos,
       count(distinct data_evento) as datas_distintas,
       min(data_evento) as primeira, max(data_evento) as ultima,
       count(*) filter (where modalidade = 'pedido_com_entrega') as com_entrega,
       count(*) filter (where modalidade = 'compra_presencial') as presenciais,
       count(*) filter (where modalidade = 'manual') as manuais,
       case when count(distinct data_evento) >= 3 then 'suficiente' else 'insuficiente' end as historico
from ev join public.produtos p on p.id = ev.produto_id
group by 1, 2
order by eventos desc
limit 300;

-- =====================================================================
-- BLOCO 9 — Permissões: quem acessa Produção x Catálogo
--   (impacto de mover a Ficha Técnica para dentro do cadastro)
-- =====================================================================
select pp.perfil,
       bool_or(pp.permissao = 'catalogo_produtos.visualizar') as catalogo_ver,
       bool_or(pp.permissao = 'catalogo_produtos.editar')     as catalogo_editar,
       bool_or(pp.permissao = 'produtos_producao.visualizar') as producao_produtos_ver,
       bool_or(pp.permissao = 'produtos_producao.editar')     as producao_produtos_editar,
       bool_or(pp.permissao = 'pedidos.visualizar')           as pedidos_ver,
       bool_or(pp.permissao = 'pedidos_solicitacoes.inserir') as solicitar
from public.perfil_permissoes pp
group by 1
order by 1;

select up.permissao, up.efeito, count(*) as usuarios
from public.usuario_permissoes up
where up.permissao in ('catalogo_produtos.visualizar','catalogo_produtos.editar',
                       'produtos_producao.visualizar','produtos_producao.editar',
                       'pedidos.visualizar','pedidos_solicitacoes.inserir')
group by 1, 2
order by 1, 2;

rollback;
