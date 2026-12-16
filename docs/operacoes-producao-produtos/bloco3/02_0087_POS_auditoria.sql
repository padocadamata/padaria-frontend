-- 0087 POS-AUDITORIA (Ciclo 1: central da tela Hoje + Produtos em lote) -- 100% SOMENTE LEITURA (um unico SELECT).
-- Rodar DEPOIS da 0087 no SQL Editor. Esperado: coluna status so com OK ou INFO, e as linhas
-- 6 (Quantitativos), 7 (Retrato), 8 (Dados) e 9 (Perfis) IDENTICAS as linhas 3, 6, 7 e 8 da PRE
-- (a 0087 so cria funcoes; nao altera dados nem permissoes).
with
novas as (
  select p.proname, p.prosecdef, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('producao_operacao_hoje', 'producao_estado_produto', 'registrar_operacoes_producao', 'editar_produtos_lote')
),
f as (
  select n.nspname || '.' || p.proname || '(' || pg_catalog.oidvectortypes(p.proargtypes) || ')' as sig,
         md5(replace(p.prosrc, chr(13), '')) as corpo, coalesce(p.proacl::text, '') as acl
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname not in ('producao_operacao_hoje', 'producao_estado_produto', 'registrar_operacoes_producao', 'editar_produtos_lote')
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
hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d)
select ordem, verificacao, status, detalhe from (
  select 1 as ordem, 'As 4 funcoes da 0087 existem, uma assinatura cada' as verificacao,
         case when (select count(*) from novas) = 4
                   and to_regprocedure('public.producao_operacao_hoje()') is not null
                   and to_regprocedure('public.producao_estado_produto(uuid,date)') is not null
                   and to_regprocedure('public.registrar_operacoes_producao(text,jsonb)') is not null
                   and to_regprocedure('public.editar_produtos_lote(uuid[],jsonb,jsonb)') is not null
              then 'OK' else 'FALHA' end as status,
         (select string_agg(proname, ', ' order by proname) from novas) as detalhe
  union all
  select 2, 'Todas SECURITY INVOKER (RLS e permissoes do usuario continuam valendo)',
         case when not exists (select 1 from novas where prosecdef) then 'OK' else 'FALHA' end, ''
  union all
  select 3, 'Executaveis por authenticated e NAO por anon',
         case when (select bool_and(has_function_privilege('authenticated', oid, 'EXECUTE')) from novas)
                   and not (select bool_or(has_function_privilege('anon', oid, 'EXECUTE')) from novas)
              then 'OK' else 'FALHA' end, ''
  union all
  select 4, 'Nenhuma permissao, tabela, policy ou gatilho novo e nenhum dado alterado: as linhas 6, 7, 8 e 9 devem ser IDENTICAS as linhas 3, 6, 7 e 8 da PRE',
         'INFO', ''
  union all
  select 5, 'Leitura de teste: hoje (Sao Paulo) e estado de um produto de Producao',
         case when public.producao_operacao_hoje() = (select d from hoje) then 'OK' else 'FALHA' end,
         'hoje ' || public.producao_operacao_hoje()::text || ' | estado: '
           || coalesce((select left(public.producao_estado_produto(r.id, public.producao_operacao_hoje()), 60) from public.receitas r where r.ativo order by r.id limit 1), '(sem receitas)')
  union all
  select 6, 'Quantitativos de referencia (devem ser iguais na POS)', 'INFO',
         'registros ' || (select count(*) from public.producao_registros)::text
           || ' (abertos ' || (select count(*) from public.producao_registros where status = 'aberto')::text
           || ', reabertos ' || (select count(*) from public.producao_registros where status = 'reaberto')::text || ')'
           || ' | entradas ' || (select count(*) from public.producao_expositor_lotes)::text
           || ' (abertas ' || (select count(*) from public.producao_expositor_lotes where concluido_em is null)::text || ')'
           || ' | produtos ' || (select count(*) from public.produtos)::text
           || ' | receitas ' || (select count(*) from public.receitas)::text
           || ' (expositor ' || (select count(*) from public.receitas where controlar_expositor)::text || ')'
           || ' | produtos_estoque ' || (select count(*) from public.produtos_estoque)::text
           || ' | permissoes ' || (select count(*) from public.permissoes)::text
           || ' | perfil_permissoes ' || (select count(*) from public.perfil_permissoes)::text
           || ' | usuario_permissoes ' || (select count(*) from public.usuario_permissoes)::text
  union all
  select 7, 'Retrato (funcoes/tabelas/policies/gatilhos existentes) -- copie e compare com a POS',
         'INFO',
         'funcoes ' || (select count(*) from f)::text || ' md5 ' || (select md5(string_agg(sig || ':' || corpo || ':' || acl, ',' order by sig)) from f)
           || ' | tabelas ' || (select count(*) from t)::text || ' md5 ' || (select md5(string_agg(relname || ':' || acl || ':' || relrowsecurity, ',' order by relname)) from t)
           || ' | policies ' || (select count(*) from pol)::text || ' md5 ' || (select md5(string_agg(relname || ':' || polname || ':' || q, ',' order by relname, polname)) from pol)
           || ' | gatilhos ' || (select count(*) from trg)::text || ' md5 ' || (select md5(string_agg(relname || ':' || tgname, ',' order by relname, tgname)) from trg)
  union all
  select 8, 'Dados (producao, entradas, produtos, estoque, permissoes) -- copie e compare com a POS',
         'INFO',
         'producao ' || coalesce((select md5(string_agg(id::text || data::text || turno || status || quantidade_produzida::text || coalesce(sobra_total::text, '-') || coalesce(quantidade_vendida::text, '-')
                                                       || coalesce(sobra_aproveitavel::text, '-') || coalesce(perda_descarte::text, '-') || coalesce(houve_falta::text, '-'), ',' order by id)) from public.producao_registros), '-')
           || ' | entradas ' || coalesce((select md5(string_agg(id::text || quantidade_enviada::text || coalesce(quantidade_retirada::text, '-') || data_entrada::text || data_prevista_retirada::text
                                                       || coalesce(concluido_em::text, '-'), ',' order by id)) from public.producao_expositor_lotes), '-')
           || ' | produtos ' || coalesce((select md5(string_agg(id::text || coalesce(secao_id::text, '-') || coalesce(categoria_id::text, '-') || ativo::text || coalesce(unidade_medida, '-'), ',' order by id)) from public.produtos), '-')
           || ' | estoque ' || coalesce((select md5(string_agg(produto_id::text || controlar::text, ',' order by produto_id)) from public.produtos_estoque), '-')
           || ' | permissoes ' || coalesce((select md5(string_agg(perfil || permissao, ',' order by perfil, permissao)) from public.perfil_permissoes), '-')
  union all
  select 9, 'Perfis x permissoes usadas pela 0087 (informativo: compatibilidade; a 0087 nao concede nem retira nada)', 'INFO',
         (select string_agg(pf.nome || ': ' || coalesce((select string_agg(pp.permissao, ' ' order by pp.permissao) from public.perfil_permissoes pp
                                                          where pp.perfil = pf.nome and pp.permissao in ('producao.visualizar','producao.inserir','producao.editar','producao.cancelar','producao.corrigir','producao_expositores.operar','catalogo_produtos.editar','produtos_producao.editar','estoque.configurar')), '-'), ' | ' order by pf.nome)
          from public.perfis pf)
           || ' | excecoes individuais (concede/nega) nestas permissoes: '
           || (select count(*) from public.usuario_permissoes up where up.permissao in ('producao.visualizar','producao.inserir','producao.editar','producao.cancelar','producao.corrigir','producao_expositores.operar','catalogo_produtos.editar','produtos_producao.editar','estoque.configurar'))::text
) x
order by ordem;
