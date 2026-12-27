-- 0089 PRE-AUDITORIA (sobras por entrada do expositor) -- 100% SOMENTE LEITURA (um unico SELECT).
-- Rodar ANTES da 0089 no SQL Editor. Esperado: status so com OK ou INFO (nenhuma FALHA).
-- Guarde as linhas 3 (Quantitativos) e 4 (Retrato; exclui a funcao que a 0089 substitui): devem ser IDENTICAS na POS.
-- A linha 5 mostra a situacao atual do PAO BAGUETE (producoes pendentes e as suas entradas), para conferir antes da regularizacao.
-- A linha 6 lista turnos JA fechados que ainda tem entrada aberta (legado). A 0089 nao os altera; se houver, cada um recebe analise individual.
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
tv as (select to_regprocedure('public.producao_registros_fechar_sem_entrada_aberta()') as oid),
baguete as (
  select r.id, r.data, r.turno, r.status, r.quantidade_produzida,
         coalesce((select sum(l.quantidade_enviada) from public.producao_expositor_lotes l where l.producao_registro_id = r.id), 0) as exposto,
         coalesce((select string_agg(to_char(l.data_entrada, 'DD/MM') || ' ' || l.quantidade_enviada
                                     || case when l.concluido_em is null then ' aberta' else ' encerrada sobras ' || l.quantidade_retirada end, ', ' order by l.data_entrada, l.criado_em)
                   from public.producao_expositor_lotes l where l.producao_registro_id = r.id), 'sem entradas') as entradas
  from public.producao_registros r join public.receitas rc on rc.id = r.receita_id join public.produtos p on p.id = rc.catalogo_produto_id
  where p.nome ilike '%baguete%' and r.status <> 'fechado'
)
select ordem, verificacao, status, detalhe from (
  select 1 as ordem, 'Objetos usados pela 0089 existem (registrar_operacoes_producao, concluir_retirada_expositor, producao_estado_produto, logs_auditoria)' as verificacao,
         case when (select oid from fn) is not null
                   and to_regprocedure('public.concluir_retirada_expositor(uuid,integer)') is not null
                   and to_regprocedure('public.producao_estado_produto(uuid,date)') is not null
                   and to_regclass('public.logs_auditoria') is not null
              then 'OK' else 'FALHA' end as status, '' as detalhe
  union all
  select 2, '0088 aplicada e 0089 ainda nao (registrar_operacoes_producao ainda e a da 0088)',
         case when coalesce(obj_description((select oid from fn), 'pg_proc'), '') like '%corrigida na 0088%'
                   and coalesce(obj_description((select oid from fn), 'pg_proc'), '') not like '%0089%'
                   and (select p.prosrc from pg_proc p where p.oid = (select oid from fn)) not like '%sobras_entradas%'
                   and (select oid from tv) is null
              then 'OK' else 'FALHA' end, ''
  union all
  select 3, 'Quantitativos de referencia (devem ser iguais na POS)', 'INFO',
         'registros ' || (select count(*) from public.producao_registros)::text
           || ' (abertos ' || (select count(*) from public.producao_registros where status = 'aberto')::text || ')'
           || ' | produzida ' || (select coalesce(sum(quantidade_produzida), 0) from public.producao_registros)::text
           || ' | entradas ' || (select count(*) from public.producao_expositor_lotes)::text
           || ' (abertas ' || (select count(*) from public.producao_expositor_lotes where concluido_em is null)::text || ')'
           || ' | permissoes ' || (select count(*) from public.permissoes)::text
           || ' | perfil_permissoes ' || (select count(*) from public.perfil_permissoes)::text
           || ' | usuario_permissoes ' || (select count(*) from public.usuario_permissoes)::text
  union all
  select 4, 'Retrato (demais funcoes/tabelas/policies/gatilhos) -- copie e compare com a POS', 'INFO',
         'funcoes ' || (select count(*) from f)::text || ' md5 ' || (select md5(string_agg(sig || ':' || corpo || ':' || acl, ',' order by sig)) from f)
           || ' | tabelas ' || (select count(*) from t)::text || ' md5 ' || (select md5(string_agg(relname || ':' || acl || ':' || relrowsecurity, ',' order by relname)) from t)
           || ' | policies ' || (select count(*) from pol)::text || ' md5 ' || (select md5(string_agg(relname || ':' || polname || ':' || q, ',' order by relname, polname)) from pol)
           || ' | gatilhos ' || (select count(*) from trg)::text || ' md5 ' || (select md5(string_agg(relname || ':' || tgname, ',' order by relname, tgname)) from trg)
  union all
  select 5, 'DIAGNOSTICO -- PAO BAGUETE: producoes nao encerradas (data turno situacao produzida/exposta: entradas)', 'INFO',
         coalesce((select string_agg(to_char(data, 'DD/MM') || ' ' || turno || ' ' || status || ' ' || quantidade_produzida || '/' || exposto || ': ' || entradas, ' | ' order by data, turno) from baguete), 'nenhuma')
  union all
  select 6, 'DIAGNOSTICO -- turnos ja fechados com entrada ainda aberta (legado; a 0089 nao altera nem bloqueia correcoes deles)', 'INFO',
         coalesce((select count(*)::text || ': ' || string_agg(x.produto || ' ' || to_char(x.data, 'DD/MM') || ' ' || x.turno || ' (' || x.abertas || ' aberta(s))', ' | ' order by x.data, x.produto)
                   from (select p.nome as produto, r.data, r.turno, count(*) as abertas
                         from public.producao_registros r
                         join public.producao_expositor_lotes l on l.producao_registro_id = r.id and l.concluido_em is null
                         join public.receitas rc on rc.id = r.receita_id
                         left join public.produtos p on p.id = rc.catalogo_produto_id
                         where r.status = 'fechado'
                         group by p.nome, r.data, r.turno) x), '0')
) x order by ordem;
