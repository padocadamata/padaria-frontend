-- 0088 POS-AUDITORIA -- 100% SOMENTE LEITURA (um unico SELECT).
-- Rodar DEPOIS da 0088 no SQL Editor. Esperado: coluna status so com OK ou INFO (nenhuma FALHA).
-- As linhas 3 (Quantitativos) e 4 (Retrato) devem ser IDENTICAS as da PRE.
with
f as (
  select n.nspname || '.' || p.proname || '(' || pg_catalog.oidvectortypes(p.proargtypes) || ')' as sig,
         md5(replace(p.prosrc, chr(13), '')) as corpo, coalesce(p.proacl::text, '') as acl
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname not in ('registrar_operacoes_producao', 'gerenciar_sobras_producao_registro', 'completar_producao_retroativa')
),
t as (
  select c.relname, coalesce(c.relacl::text, '') as acl, c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'v', 'm')
),
pol as (
  select c.relname, p.polname, coalesce(pg_get_expr(p.polqual, p.polrelid), '') || '|' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') as q
  from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
),
trg as (
  select c.relname, tg.tgname from pg_trigger tg join pg_class c on c.oid = tg.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and not tg.tgisinternal
),
fn as (select to_regprocedure('public.registrar_operacoes_producao(text,jsonb)') as oid)
select ordem, verificacao, status, detalhe from (
  select 1 as ordem, '0088 aplicada: funcao com turno de origem, data de entrada e checagem de producao_expositores.visualizar' as verificacao,
         case when (select oid from fn) is not null
                   and obj_description((select oid from fn), 'pg_proc') like '%corrigida na 0088%'
                   and (select p.prosrc from pg_proc p where p.oid = (select oid from fn)) like '%expor_registro_id%'
                   and (select p.prosrc from pg_proc p where p.oid = (select oid from fn)) like '%producao_expositores.visualizar%'
              then 'OK' else 'FALHA' end as status, '' as detalhe
  union all
  select 5, 'gerenciar_sobras_producao_registro e completar_producao_retroativa com a checagem explicita de producao.editar (mesmos acessos)',
         case when (select p.prosrc from pg_proc p where p.oid = to_regprocedure('public.gerenciar_sobras_producao_registro(uuid,integer,integer,integer,text)')) like '%requer a permissao producao.editar%'
                   and (select p.prosrc from pg_proc p where p.oid = to_regprocedure('public.completar_producao_retroativa(uuid,integer,integer,integer)')) like '%requer a permissao producao.editar%'
                   and has_function_privilege('authenticated', to_regprocedure('public.gerenciar_sobras_producao_registro(uuid,integer,integer,integer,text)'), 'execute')
                   and not has_function_privilege('anon', to_regprocedure('public.gerenciar_sobras_producao_registro(uuid,integer,integer,integer,text)'), 'execute')
                   and has_function_privilege('authenticated', to_regprocedure('public.completar_producao_retroativa(uuid,integer,integer,integer)'), 'execute')
                   and not has_function_privilege('anon', to_regprocedure('public.completar_producao_retroativa(uuid,integer,integer,integer)'), 'execute')
              then 'OK' else 'FALHA' end, ''
  union all
  select 2, 'Mesma assinatura e mesmos acessos: authenticated executa, anon nao; SECURITY INVOKER',
         case when has_function_privilege('authenticated', (select oid from fn), 'execute')
                   and not has_function_privilege('anon', (select oid from fn), 'execute')
                   and not (select p.prosecdef from pg_proc p where p.oid = (select oid from fn))
              then 'OK' else 'FALHA' end, ''
  union all
  select 3, 'Quantitativos de referencia (devem ser iguais na PRE)', 'INFO',
         'registros ' || (select count(*) from public.producao_registros)::text
           || ' (abertos ' || (select count(*) from public.producao_registros where status = 'aberto')::text || ')'
           || ' | produzida ' || (select coalesce(sum(quantidade_produzida), 0) from public.producao_registros)::text
           || ' | entradas ' || (select count(*) from public.producao_expositor_lotes)::text
           || ' (abertas ' || (select count(*) from public.producao_expositor_lotes where concluido_em is null)::text || ')'
           || ' | permissoes ' || (select count(*) from public.permissoes)::text
           || ' | perfil_permissoes ' || (select count(*) from public.perfil_permissoes)::text
           || ' | usuario_permissoes ' || (select count(*) from public.usuario_permissoes)::text
  union all
  select 4, 'Retrato (demais funcoes/tabelas/policies/gatilhos) -- deve ser IDENTICO ao da PRE', 'INFO',
         'funcoes ' || (select count(*) from f)::text || ' md5 ' || (select md5(string_agg(sig || ':' || corpo || ':' || acl, ',' order by sig)) from f)
           || ' | tabelas ' || (select count(*) from t)::text || ' md5 ' || (select md5(string_agg(relname || ':' || acl || ':' || relrowsecurity, ',' order by relname)) from t)
           || ' | policies ' || (select count(*) from pol)::text || ' md5 ' || (select md5(string_agg(relname || ':' || polname || ':' || q, ',' order by relname, polname)) from pol)
           || ' | gatilhos ' || (select count(*) from trg)::text || ' md5 ' || (select md5(string_agg(relname || ':' || tgname, ',' order by relname, tgname)) from trg)
) x order by ordem;
