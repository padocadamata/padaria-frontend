-- ============================================================
-- 0088 -- AUDITORIA COMPLEMENTAR (SOMENTE LEITURA)
-- ============================================================
-- Manutencao corretiva do Ciclo 1. Um unico SELECT: nao grava, nao altera
-- permissoes, nao cria nada. Pode ser executado antes ou depois da 0088.
--
-- Parte A (linhas 1 a 5): causa do bloqueio de 22/12 quando a linha 5 da
--   PRE nao acusa ninguem (sessao, permissoes da epoca, acessos).
-- Parte B (linhas 6 a 9): os outros 4 casos de "sucesso sem gravacao"
--   (sem producao.editar a operacao terminava sem erro e sem gravar).
--   Cada caso deixou um rastro proprio em logs_auditoria.
--
-- Registros listados na parte B NAO sao corrigidos automaticamente:
-- cada um recebe analise individual antes de qualquer regularizacao.
-- ============================================================

with
param as (select date '2026-12-22' as dia),  -- dia da tentativa (PAO BAGUETE)
perms as (
  select unnest(array['producao.visualizar', 'producao.editar',
                      'producao_expositores.visualizar', 'producao_expositores.operar']) as codigo
),
nomes as (
  select r.id, coalesce(p.nome, '?') as produto, r.data, r.turno, r.status, r.origem, r.houve_falta
  from public.producao_registros r
  left join public.receitas rc on rc.id = r.receita_id
  left join public.produtos p on p.id = rc.catalogo_produto_id
),
fechou_sem_gravar as (
  -- fecharTurno (UPDATE direto): auditoria "fechou" gravada, turno nunca
  -- ficou fechado e nada aconteceu com ele depois.
  select a.data_hora, a.usuario_nome, n.*
  from public.logs_auditoria a join nomes n on n.id::text = a.registro_id
  where a.entidade = 'producao' and a.acao = 'fechou' and n.status <> 'fechado'
    and not exists (select 1 from public.logs_auditoria b
                    where b.entidade = 'producao' and b.registro_id = a.registro_id and b.data_hora > a.data_hora)
),
falta_sem_gravar as (
  -- MarcadorFalta (UPDATE direto, unico ponto que grava houve_falta): a
  -- ultima marcacao auditada nao corresponde ao valor gravado.
  select x.data_hora, x.usuario_nome, x.valor_novo, n.*
  from (select distinct on (a.registro_id) a.registro_id, a.data_hora, a.usuario_nome, a.valor_novo
        from public.logs_auditoria a
        where a.entidade = 'producao' and a.acao in ('marcou_falta', 'desmarcou_falta')
        order by a.registro_id, a.data_hora desc) x
  join nomes n on n.id::text = x.registro_id
  where x.valor_novo is distinct from coalesce(n.houve_falta, false)::text
),
sobras_sem_gravar as (
  -- gerenciar_sobras_producao_registro: o UPDATE nao devolveu linha, e a
  -- auditoria ficou com o valor novo vazio.
  select a.data_hora, a.usuario_nome, n.*
  from public.logs_auditoria a join nomes n on n.id::text = a.registro_id
  where a.entidade = 'producao' and a.acao = 'gerenciou_sobras' and a.campo = 'sobra_total' and a.valor_novo is null
),
retro_sem_gravar as (
  -- completar_producao_retroativa: auditoria "completou_retroativo"
  -- gravada, mas o turno nunca saiu de aberto.
  select a.data_hora, a.usuario_nome, n.*
  from public.logs_auditoria a join nomes n on n.id::text = a.registro_id
  where a.entidade = 'producao' and a.acao = 'completou_retroativo' and a.campo = 'sobra_total' and n.status = 'aberto'
),
lista as (
  select 6 as ordem, data_hora,
         to_char(data_hora at time zone 'America/Sao_Paulo', 'DD/MM/YY HH24:MI') || ' ' || coalesce(usuario_nome, '?')
           || ' -- ' || produto || ' ' || to_char(data, 'DD/MM') || ' ' || turno || ' (hoje: ' || status || ')' as txt
  from fechou_sem_gravar
  union all
  select 7, data_hora,
         to_char(data_hora at time zone 'America/Sao_Paulo', 'DD/MM/YY HH24:MI') || ' ' || coalesce(usuario_nome, '?')
           || ' -- ' || produto || ' ' || to_char(data, 'DD/MM') || ' ' || turno || ' (auditado falta=' || valor_novo || ', gravado ' || coalesce(houve_falta, false)::text || ')'
  from falta_sem_gravar
  union all
  select 8, data_hora,
         to_char(data_hora at time zone 'America/Sao_Paulo', 'DD/MM/YY HH24:MI') || ' ' || coalesce(usuario_nome, '?')
           || ' -- ' || produto || ' ' || to_char(data, 'DD/MM') || ' ' || turno
  from sobras_sem_gravar
  union all
  select 9, data_hora,
         to_char(data_hora at time zone 'America/Sao_Paulo', 'DD/MM/YY HH24:MI') || ' ' || coalesce(usuario_nome, '?')
           || ' -- ' || produto || ' ' || to_char(data, 'DD/MM') || ' ' || turno || ' (origem ' || origem || ')'
  from retro_sem_gravar
),
auth_dia as (
  select coalesce(u.nome, e.payload ->> 'actor_username', '?') as nome,
         e.payload ->> 'action' as acao,
         string_agg(to_char(e.created_at at time zone 'America/Sao_Paulo', 'HH24:MI'), ' ' order by e.created_at) as horas
  from auth.audit_log_entries e
  left join public.usuarios u on u.id::text = e.payload ->> 'actor_id'
  where (e.created_at at time zone 'America/Sao_Paulo')::date = (select dia from param)
  group by 1, 2
)
select ordem, verificacao, status, detalhe from (
  select 1 as ordem,
         'Usuario autenticado executa as funcoes e acessa as tabelas do envio (sem login, a funcao central e recusada com "permission denied for function registrar_operacoes_producao")' as verificacao,
         case when has_function_privilege('authenticated', to_regprocedure('public.registrar_operacoes_producao(text,jsonb)'), 'execute')
                   and has_function_privilege('authenticated', to_regprocedure('public.criar_lote_expositor(uuid,date,integer,text)'), 'execute')
                   and has_function_privilege('authenticated', to_regprocedure('public.producao_estado_produto(uuid,date)'), 'execute')
                   and has_function_privilege('authenticated', to_regprocedure('public.has_permissao(text)'), 'execute')
                   and has_table_privilege('authenticated', 'public.producao_registros', 'select')
                   and has_table_privilege('authenticated', 'public.producao_expositor_lotes', 'select')
                   and has_table_privilege('authenticated', 'public.producao_expositor_lotes', 'insert')
                   and has_table_privilege('authenticated', 'public.logs_auditoria', 'insert')
                   and not has_function_privilege('anon', to_regprocedure('public.registrar_operacoes_producao(text,jsonb)'), 'execute')
              then 'OK' else 'FALHA' end as status, '' as detalhe
  union all
  select 2, 'Excecoes individuais nas 4 permissoes do envio (inclusive expiradas): usuario efeito permissao expira criada/alterada', 'INFO',
         coalesce((select string_agg(u.nome || ' ' || up.efeito || ' ' || up.permissao
                                     || ' expira=' || coalesce(to_char(up.expira_em at time zone 'America/Sao_Paulo', 'DD/MM/YY HH24:MI'), 'nunca')
                                     || ' em ' || to_char(up.criado_em at time zone 'America/Sao_Paulo', 'DD/MM/YY HH24:MI')
                                     || '/' || to_char(up.atualizado_em at time zone 'America/Sao_Paulo', 'DD/MM/YY HH24:MI'), '; ' order by u.nome, up.permissao)
                   from public.usuario_permissoes up join public.usuarios u on u.id = up.usuario_id
                   where up.permissao in (select codigo from perms)), 'nenhuma')
  union all
  select 3, 'Excecoes individuais (qualquer permissao) criadas ou alteradas desde o dia anterior a tentativa', 'INFO',
         coalesce((select string_agg(u.nome || ' ' || up.efeito || ' ' || up.permissao || ' em '
                                     || to_char(greatest(up.criado_em, up.atualizado_em) at time zone 'America/Sao_Paulo', 'DD/MM/YY HH24:MI'), '; ' order by up.atualizado_em)
                   from public.usuario_permissoes up join public.usuarios u on u.id = up.usuario_id
                   where greatest(up.criado_em, up.atualizado_em) >= (select dia from param) - 1), 'nenhuma')
  union all
  select 4, 'Usuarios ativos: perfil e as 4 permissoes efetivas hoje (V=ver producao, E=editar producao, X=ver expositores, O=operar expositores)', 'INFO',
         coalesce((select string_agg(u.nome || ' [' || u.perfil || '] '
                     || ef.efetivas, '; ' order by u.nome)
                   from public.usuarios u
                   cross join lateral (
                     select string_agg(case when
                              not exists (select 1 from public.usuario_permissoes up where up.usuario_id = u.id and up.permissao = pm.codigo and up.efeito = 'nega' and (up.expira_em is null or up.expira_em > now()))
                              and (exists (select 1 from public.usuario_permissoes up where up.usuario_id = u.id and up.permissao = pm.codigo and up.efeito = 'concede' and (up.expira_em is null or up.expira_em > now()))
                                   or exists (select 1 from public.perfil_permissoes pp where pp.perfil = u.perfil and pp.permissao = pm.codigo))
                            then pm.rot else '-' end, '' order by pm.ord) as efetivas
                     from (values (1, 'producao.visualizar', 'V'), (2, 'producao.editar', 'E'),
                                  (3, 'producao_expositores.visualizar', 'X'), (4, 'producao_expositores.operar', 'O')) as pm(ord, codigo, rot)
                   ) ef
                   where u.ativo), 'nenhum')
  union all
  select 5, 'Eventos de login/renovacao de sessao no dia da tentativa (usuario acao: horarios). Lacuna de renovacao ou novo login logo apos o horario da tentativa indica sessao vencida', 'INFO',
         coalesce((select string_agg(nome || ' ' || acao || ': ' || horas, ' | ' order by nome, acao) from auth_dia), 'nenhum evento')
  union all
  select 6, 'Caso 1 -- fechar turno sem gravar (auditoria "fechou", turno nunca fechado)', 'INFO',
         (select count(*) from fechou_sem_gravar)::text || coalesce(' | ' || (select string_agg(txt, '; ' order by data_hora) from lista where ordem = 6), '')
  union all
  select 7, 'Caso 2 -- marcar/desmarcar falta sem gravar (ultima marcacao auditada difere do valor gravado)', 'INFO',
         (select count(*) from falta_sem_gravar)::text || coalesce(' | ' || (select string_agg(txt, '; ' order by data_hora) from lista where ordem = 7), '')
  union all
  select 8, 'Caso 3 -- ajustar sobras de turno encerrado sem gravar (auditoria com valor novo vazio)', 'INFO',
         (select count(*) from sobras_sem_gravar)::text || coalesce(' | ' || (select string_agg(txt, '; ' order by data_hora) from lista where ordem = 8), '')
  union all
  select 9, 'Caso 4 -- completar producao retroativa sem gravar (auditoria gravada, turno ainda aberto)', 'INFO',
         (select count(*) from retro_sem_gravar)::text || coalesce(' | ' || (select string_agg(txt, '; ' order by data_hora) from lista where ordem = 9), '')
) x order by ordem;
