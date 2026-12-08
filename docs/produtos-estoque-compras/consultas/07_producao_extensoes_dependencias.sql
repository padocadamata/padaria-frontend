-- =====================================================================
-- PADOCA DA MATA | Produtos, Ficha Técnica, Estoque e Compras
-- 07 — EXTENSÕES DE PRODUÇÃO (FICHA TÉCNICA): SITUAÇÃO E DEPENDÊNCIAS
--      (SOMENTE LEITURA)
-- =====================================================================
-- Uma única instrução SELECT. Uma linha por receita (extensão de
-- Produção), com IDs da receita e do produto, todos os campos da Ficha
-- Técnica e as dependências que impactam desmarcar "Em produção"
-- (planejamentos futuros, lotes de expositor em aberto).
-- Base para levar a Ficha Técnica ao cadastro sem perder nenhum campo.
-- Sem LIMIT.
-- =====================================================================
with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d)
select r.id as receita_id, p.id as produto_id,
       coalesce(p.nome, r.nome) as nome, r.nome as nome_na_receita,
       p.ativo as produto_ativo, r.ativo as em_producao,
       p.codigo_g3 as codigo_g3_produto, r.codigo_g3 as codigo_g3_receita,
       r.tipo, r.grupo, r.controlado_producao as tela_hoje,
       r.controlar_expositor, r.prazo_expositor_dias,
       r.rendimento_quantidade, r.unidade_medida_saida, p.unidade_medida as unidade_produto,
       case
         when r.catalogo_produto_id is null then 'receita SEM produto'
         when not p.ativo and r.ativo then 'produto inativo com produção ativa'
         when r.nome is distinct from p.nome then 'nome difere (snapshot legado)'
         else 'ok'
       end as observacao,
       (select count(*) from public.producao_registros x where x.receita_id = r.id) as registros,
       (select max(x.data) from public.producao_registros x where x.receita_id = r.id) as ultimo_registro,
       (select count(*) from public.planejamento_producao x where x.receita_id = r.id) as planejamentos,
       (select count(*) from public.planejamento_producao x, hoje where x.receita_id = r.id and x.data >= hoje.d) as planejamentos_futuros,
       (select count(*) from public.producao_expositor_lotes l
          join public.producao_registros x on x.id = l.producao_registro_id
         where x.receita_id = r.id and l.concluido_em is null) as lotes_expositor_abertos,
       (select count(*) from public.receita_ingredientes x where x.receita_id = r.id) as ingredientes,
       exists (select 1 from public.produtos_historico_compras h where h.produto_id = p.id) as tem_compras
from public.receitas r
left join public.produtos p on p.id = r.catalogo_produto_id
order by r.ativo desc, coalesce(p.nome, r.nome), r.id;
