-- =====================================================================
-- PADOCA DA MATA | Produtos, Ficha Técnica, Estoque e Compras
-- 09 — PERMISSÕES EFETIVAS (SOMENTE LEITURA, SEM DADOS PESSOAIS)
-- =====================================================================
-- Uma única instrução SELECT. Reproduz a regra de public.has_permissao
-- (0016) para cada usuário ATIVO, sem chamar a função (ela depende da
-- sessão): negação individual vigente > concessão individual vigente >
-- perfil. Mostra apenas PERFIS e CONTAGENS — nenhum nome, e-mail ou ID
-- de usuário.
--
-- Parte A (secao 'A matriz'): por perfil x permissão — usuários ativos,
--   com acesso efetivo, quantos via perfil, via concessão e negados.
-- Parte B (secao 'B cenarios'): combinações que a frente precisa tratar
--   (ex.: só Produção › Produtos sem Catálogo; Solicitações sem Pedidos).
-- Sem LIMIT.
-- =====================================================================
with
perms as (
  select codigo as permissao from public.permissoes
  where codigo like 'catalogo_produtos.%' or codigo like 'produtos_producao.%'
     or codigo like 'pedidos.%' or codigo like 'pedidos_solicitacoes.%'
     or codigo like 'producao_sacos.%' or codigo like 'producao.%' or codigo like 'estoque.%'
),
u as (select id, perfil from public.usuarios where ativo),
ef as (
  select u.perfil, p.permissao,
         exists (select 1 from public.perfil_permissoes pp where pp.perfil = u.perfil and pp.permissao = p.permissao) as via_perfil,
         exists (select 1 from public.usuario_permissoes x where x.usuario_id = u.id and x.permissao = p.permissao
                   and x.efeito = 'concede' and (x.expira_em is null or x.expira_em > now())) as concedida,
         exists (select 1 from public.usuario_permissoes x where x.usuario_id = u.id and x.permissao = p.permissao
                   and x.efeito = 'nega' and (x.expira_em is null or x.expira_em > now())) as negada,
         u.id
  from u cross join perms p
),
ef2 as (select *, (not negada and (concedida or via_perfil)) as efetiva from ef),
por_usuario as (
  select id, perfil,
         bool_or(efetiva) filter (where permissao = 'catalogo_produtos.visualizar') as cat_ver,
         bool_or(efetiva) filter (where permissao = 'catalogo_produtos.editar') as cat_editar,
         bool_or(efetiva) filter (where permissao = 'produtos_producao.visualizar') as prod_ver,
         bool_or(efetiva) filter (where permissao = 'produtos_producao.editar') as prod_editar,
         bool_or(efetiva) filter (where permissao = 'pedidos.visualizar') as ped_ver,
         bool_or(efetiva) filter (where permissao = 'pedidos_solicitacoes.inserir') as sol_inserir,
         bool_or(efetiva) filter (where permissao = 'producao_sacos.visualizar') as sacos_ver
  from ef2 group by 1, 2
)
select 'A matriz' as secao, perfil, permissao as permissao_ou_cenario,
       count(*) as usuarios_ativos,
       count(*) filter (where efetiva) as com_acesso_efetivo,
       count(*) filter (where via_perfil and not negada and not concedida) as somente_via_perfil,
       count(*) filter (where concedida and not negada) as via_concessao_individual,
       count(*) filter (where negada) as negados_individualmente
from ef2
group by perfil, permissao
having count(*) filter (where efetiva or concedida or negada) > 0
union all
select 'B cenarios', perfil, c.cenario, count(*), count(*) filter (where c.ok), null, null, null
from por_usuario pu
cross join lateral (values
  ('ve Produção › Produtos mas NÃO o Catálogo', coalesce(prod_ver,false) and not coalesce(cat_ver,false)),
  ('edita Ficha (produtos_producao.editar) mas NÃO edita Catálogo', coalesce(prod_editar,false) and not coalesce(cat_editar,false)),
  ('edita Catálogo mas NÃO edita Ficha', coalesce(cat_editar,false) and not coalesce(prod_editar,false)),
  ('ve Catálogo mas NÃO ve Pedidos (Dashboard de Pedidos oculto)', coalesce(cat_ver,false) and not coalesce(ped_ver,false)),
  ('ve Pedidos mas NÃO ve Catálogo (Dashboard de Pedidos oculto)', coalesce(ped_ver,false) and not coalesce(cat_ver,false)),
  ('insere Solicitações', coalesce(sol_inserir,false)),
  ('ve Sacos Fechados', coalesce(sacos_ver,false))
) as c(cenario, ok)
group by perfil, c.cenario
having count(*) filter (where c.ok) > 0
order by 1, 2, 3;
