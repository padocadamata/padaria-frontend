-- 0089 POS-AUDITORIA (sobras por entrada do expositor) -- 100% SOMENTE LEITURA (um unico SELECT).
-- Rodar LOGO APOS a 0089. Esperado: nenhuma FALHA; linhas 3 e 4 IDENTICAS as da PRE.
with
f as (
  select n.nspname || '.' || p.proname || '(' || pg_catalog.oidvectortypes(p.proargtypes) || ')' as sig,
         md5(replace(p.prosrc, chr(13), '')) as corpo, coalesce(p.proacl::text, '') as acl
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname not in ('registrar_operacoes_producao', 'producao_registros_fechar_sem_entrada_aberta')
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
  where n.nspname = 'public' and not tg.tgisinternal and tg.tgname <> 'producao_registros_fechar_sem_entrada_aberta_trigger'
),
fn as (select to_regprocedure('public.registrar_operacoes_producao(text,jsonb)') as oid),
tv as (select to_regprocedure('public.producao_registros_fechar_sem_entrada_aberta()') as oid)
select ordem, verificacao, status, detalhe from (
  select 1 as ordem, 'registrar_operacoes_producao com sobras por entrada (0089) e com as correcoes da 0088 preservadas' as verificacao,
         case when coalesce(obj_description((select oid from fn), 'pg_proc'), '') like '%sobras por entrada na 0089%'
                   and (select p.prosrc from pg_proc p where p.oid = (select oid from fn)) like '%sobras_entradas%'
                   and (select p.prosrc from pg_proc p where p.oid = (select oid from fn)) like '%registrou_sobras_entrada%'
                   and (select p.prosrc from pg_proc p where p.oid = (select oid from fn)) like '%expor_registro_id%'
                   and (select p.prosrc from pg_proc p where p.oid = (select oid from fn)) like '%producao_expositores.visualizar%'
                   and (select p.prosrc from pg_proc p where p.oid = (select oid from fn)) like '%data_retirada%'
                   and (select p.prosrc from pg_proc p where p.oid = (select oid from fn)) like '%turno_ja_encerrado%'
              then 'OK' else 'FALHA' end as status, '' as detalhe
  union all
  select 2, 'Mesma assinatura e mesmos acessos: authenticated executa, anon nao; SECURITY INVOKER',
         case when has_function_privilege('authenticated', (select oid from fn), 'execute')
                   and not has_function_privilege('anon', (select oid from fn), 'execute')
                   and not (select p.prosecdef from pg_proc p where p.oid = (select oid from fn))
              then 'OK' else 'FALHA' end, ''
  union all
  select 5, 'Trava: turno nao fecha com entrada aberta (funcao SECURITY DEFINER nao executavel por usuarios; gatilho ativo em producao_registros)',
         case when (select oid from tv) is not null
                   and (select p.prosecdef from pg_proc p where p.oid = (select oid from tv))
                   and not has_function_privilege('authenticated', (select oid from tv), 'execute')
                   and not has_function_privilege('anon', (select oid from tv), 'execute')
                   and exists (select 1 from pg_trigger tg where tg.tgname = 'producao_registros_fechar_sem_entrada_aberta_trigger'
                               and tg.tgrelid = 'public.producao_registros'::regclass and tg.tgenabled = 'O')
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
