-- 0088 PRE-AUDITORIA (manutencao do Ciclo 1: "Expor o que ja foi produzido") -- 100% SOMENTE LEITURA (um unico SELECT).
-- Rodar ANTES da 0088 no SQL Editor. Esperado: coluna status so com OK ou INFO (nenhuma FALHA).
-- Guarde as linhas 3 (Quantitativos) e 4 (Retrato; exclui as 3 funcoes que a 0088 substitui) para comparar com a POS (devem ser IDENTICAS).
-- As linhas 5 a 8 sao o DIAGNOSTICO do caso PAO BAGUETE: podem ser rodadas a qualquer momento, nao alteram nada.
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
-- Permissao EFETIVA por usuario ativo (mesma ordem de public.has_permissao: nega > concede > perfil).
eff as (
  select u.id, u.nome, u.perfil, perm.codigo,
         case
           when exists (select 1 from public.usuario_permissoes up where up.usuario_id = u.id and up.permissao = perm.codigo and up.efeito = 'nega' and (up.expira_em is null or up.expira_em > now())) then false
           when exists (select 1 from public.usuario_permissoes up where up.usuario_id = u.id and up.permissao = perm.codigo and up.efeito = 'concede' and (up.expira_em is null or up.expira_em > now())) then true
           else exists (select 1 from public.perfil_permissoes pp where pp.perfil = u.perfil and pp.permissao = perm.codigo)
         end as tem
  from public.usuarios u
  cross join (values ('producao.visualizar'), ('producao.editar'), ('producao_expositores.visualizar'), ('producao_expositores.operar')) as perm(codigo)
  where u.ativo
),
pu as (
  select id, nome, perfil,
         bool_or(tem) filter (where codigo = 'producao.visualizar') as ver_prod,
         bool_or(tem) filter (where codigo = 'producao.editar') as editar,
         bool_or(tem) filter (where codigo = 'producao_expositores.visualizar') as ver_exp,
         bool_or(tem) filter (where codigo = 'producao_expositores.operar') as operar
  from eff group by id, nome, perfil
),
-- Envios "do ja produzido" auditados sem nenhuma entrada criada na mesma gravacao (efeito do defeito silencioso).
fantasma as (
  select a.data_hora, a.usuario_nome, a.registro_id as receita_id, a.valor_novo
  from public.logs_auditoria a
  where a.entidade = 'producao_expositor_sobras' and a.acao = 'expos_producao_existente'
    and not exists (select 1 from public.producao_expositor_lotes l join public.producao_registros r on r.id = l.producao_registro_id
                    where r.receita_id::text = a.registro_id and l.criado_em = a.data_hora)
),
baguete as (
  select p.nome, r.data, r.turno, r.status, r.quantidade_produzida,
         coalesce((select sum(l.quantidade_enviada) from public.producao_expositor_lotes l where l.producao_registro_id = r.id), 0) as exposto
  from public.producao_registros r join public.receitas rc on rc.id = r.receita_id join public.produtos p on p.id = rc.catalogo_produto_id
  where p.nome ilike '%baguete%' and (r.status <> 'fechado' or r.data >= ((now() at time zone 'America/Sao_Paulo')::date - 10))
)
select ordem, verificacao, status, detalhe from (
  select 1 as ordem, 'Objetos usados pela 0088 existem (0087 aplicada; criar_lote_expositor 0032; has_permissao; logs_auditoria)' as verificacao,
         case when to_regprocedure('public.registrar_operacoes_producao(text,jsonb)') is not null
                   and to_regprocedure('public.producao_estado_produto(uuid,date)') is not null
                   and to_regprocedure('public.producao_operacao_hoje()') is not null
                   and to_regprocedure('public.criar_lote_expositor(uuid,date,integer,text)') is not null
                   and to_regprocedure('public.has_permissao(text)') is not null
                   and to_regclass('public.logs_auditoria') is not null
                   and exists (select 1 from public.permissoes where codigo = 'producao_expositores.visualizar')
              then 'OK' else 'FALHA' end as status, '' as detalhe
  union all
  select 2, '0088 ainda nao aplicada (registrar_operacoes_producao ainda e a da 0087; gerenciar_sobras/completar_retroativa ainda sao as da 0017)',
         case when coalesce(obj_description(to_regprocedure('public.registrar_operacoes_producao(text,jsonb)'), 'pg_proc'), '') not like '%0088%'
                   and (select p.prosrc from pg_proc p where p.oid = to_regprocedure('public.registrar_operacoes_producao(text,jsonb)')) not like '%expor_registro_id%'
                   and (select p.prosrc from pg_proc p where p.oid = to_regprocedure('public.gerenciar_sobras_producao_registro(uuid,integer,integer,integer,text)')) not like '%(0088)%'
                   and (select p.prosrc from pg_proc p where p.oid = to_regprocedure('public.completar_producao_retroativa(uuid,integer,integer,integer)')) not like '%(0088)%'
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
  select 5, 'DIAGNOSTICO -- usuarios ativos com producao_expositores.operar SEM producao_expositores.visualizar (causa da mensagem "voce nao tem permissao para esta operacao")', 'INFO',
         coalesce((select string_agg(nome || ' [' || perfil || ']', '; ' order by nome) from pu where operar and not ver_exp), 'nenhum')
  union all
  select 6, 'DIAGNOSTICO -- usuarios ativos com producao_expositores.operar SEM producao.editar (envio do ja produzido nao gravava nada, em silencio)', 'INFO',
         coalesce((select string_agg(nome || ' [' || perfil || ']', '; ' order by nome) from pu where operar and not editar), 'nenhum')
  union all
  select 7, 'DIAGNOSTICO -- envios do ja produzido auditados SEM entrada criada (efeito do defeito silencioso; devem ser conferidos)', 'INFO',
         (select count(*) from fantasma)::text
           || coalesce(' | ' || (select string_agg(to_char(data_hora at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') || ' ' || coalesce(usuario_nome, '?') || ' qtd ' || split_part(valor_novo, ' ', 1), '; ' order by data_hora) from fantasma), '')
  union all
  select 8, 'DIAGNOSTICO -- PAO BAGUETE: turnos nao fechados e dos ultimos 10 dias (data turno status produzida/exposta)', 'INFO',
         coalesce((select string_agg(to_char(data, 'DD/MM') || ' ' || turno || ' ' || status || ' ' || quantidade_produzida || '/' || exposto, '; ' order by data, turno) from baguete), 'nenhum')
) x order by ordem;
