-- 0087 PRE-AUDITORIA (Ciclo 1: central da tela Hoje + Produtos em lote) -- 100% SOMENTE LEITURA (um unico SELECT).
-- Rodar ANTES da 0087 no SQL Editor. Esperado: coluna status so com OK ou INFO (nenhuma FALHA).
-- Guarde as linhas 3 (Quantitativos), 6 (Retrato), 7 (Dados) e 8 (Perfis) para comparar com a POS (devem ser IDENTICAS).
with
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
  select 1 as ordem, 'Objetos usados pela 0087 existem (tabelas, funcoes 0011/0030/0032/0035/0085, restricao de turno unico)' as verificacao,
         case when to_regclass('public.producao_registros') is not null and to_regclass('public.producao_expositor_lotes') is not null
                   and to_regclass('public.receitas') is not null and to_regclass('public.produtos') is not null
                   and to_regclass('public.produtos_estoque') is not null and to_regclass('public.logs_auditoria') is not null
                   and to_regclass('public.catalogo_secoes') is not null and to_regclass('public.catalogo_categorias') is not null
                   and to_regprocedure('public.has_permissao(text)') is not null
                   and to_regprocedure('public.concluir_retirada_expositor(uuid,integer)') is not null
                   and to_regprocedure('public.criar_lote_expositor(uuid,date,integer,text)') is not null
                   and to_regprocedure('public.reabrir_producao_registro(uuid,text)') is not null
                   and to_regprocedure('public.marcar_produto_producao(uuid)') is not null
                   and to_regprocedure('public.desmarcar_produto_producao(uuid)') is not null
                   and to_regprocedure('public.salvar_estoque_lote(jsonb)') is not null
                   and exists (select 1 from pg_constraint where conname = 'producao_registros_slot_unico')
                   and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'receitas' and column_name = 'catalogo_produto_id')
              then 'OK' else 'FALHA' end as status, '' as detalhe
  union all
  select 2, '0087 ainda nao aplicada: as 4 funcoes novas NAO existem',
         case when not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
                               and p.proname in ('producao_operacao_hoje', 'producao_estado_produto', 'registrar_operacoes_producao', 'editar_produtos_lote'))
              then 'OK' else 'FALHA' end, ''
  union all
  select 3, 'Quantitativos de referencia (devem ser iguais na POS)', 'INFO',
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
  select 4, 'Situacao operacional (informativo): turnos de expositor de dias anteriores ainda abertos com todas as entradas ja encerradas e tudo exposto (legado). NAO sao fechados automaticamente: as proximas sobras gravadas do produto os consolidam, ou Detalhes > Encerrar turno',
         'INFO',
         (select count(*) from public.producao_registros r join public.receitas rc on rc.id = r.receita_id, hoje
          where r.status = 'aberto' and r.data < hoje.d and rc.controlar_expositor
            and exists (select 1 from public.producao_expositor_lotes l where l.producao_registro_id = r.id)
            and not exists (select 1 from public.producao_expositor_lotes l where l.producao_registro_id = r.id and l.concluido_em is null)
            and r.quantidade_produzida = (select sum(l.quantidade_enviada) from public.producao_expositor_lotes l where l.producao_registro_id = r.id))::text
  union all
  select 5, 'Situacao operacional (informativo): entradas abertas em turnos JA fechados (legado; as sobras gravadas encerram a entrada e o turno fechado nao muda)',
         'INFO',
         (select count(*) from public.producao_expositor_lotes l join public.producao_registros r on r.id = l.producao_registro_id
          where l.concluido_em is null and r.status = 'fechado')::text
  union all
  select 6, 'Retrato (funcoes/tabelas/policies/gatilhos existentes) -- copie e compare com a POS',
         'INFO',
         'funcoes ' || (select count(*) from f)::text || ' md5 ' || (select md5(string_agg(sig || ':' || corpo || ':' || acl, ',' order by sig)) from f)
           || ' | tabelas ' || (select count(*) from t)::text || ' md5 ' || (select md5(string_agg(relname || ':' || acl || ':' || relrowsecurity, ',' order by relname)) from t)
           || ' | policies ' || (select count(*) from pol)::text || ' md5 ' || (select md5(string_agg(relname || ':' || polname || ':' || q, ',' order by relname, polname)) from pol)
           || ' | gatilhos ' || (select count(*) from trg)::text || ' md5 ' || (select md5(string_agg(relname || ':' || tgname, ',' order by relname, tgname)) from trg)
  union all
  select 7, 'Dados (producao, entradas, produtos, estoque, permissoes) -- copie e compare com a POS',
         'INFO',
         'producao ' || coalesce((select md5(string_agg(id::text || data::text || turno || status || quantidade_produzida::text || coalesce(sobra_total::text, '-') || coalesce(quantidade_vendida::text, '-')
                                                       || coalesce(sobra_aproveitavel::text, '-') || coalesce(perda_descarte::text, '-') || coalesce(houve_falta::text, '-'), ',' order by id)) from public.producao_registros), '-')
           || ' | entradas ' || coalesce((select md5(string_agg(id::text || quantidade_enviada::text || coalesce(quantidade_retirada::text, '-') || data_entrada::text || data_prevista_retirada::text
                                                       || coalesce(concluido_em::text, '-'), ',' order by id)) from public.producao_expositor_lotes), '-')
           || ' | produtos ' || coalesce((select md5(string_agg(id::text || coalesce(secao_id::text, '-') || coalesce(categoria_id::text, '-') || ativo::text || coalesce(unidade_medida, '-'), ',' order by id)) from public.produtos), '-')
           || ' | estoque ' || coalesce((select md5(string_agg(produto_id::text || controlar::text, ',' order by produto_id)) from public.produtos_estoque), '-')
           || ' | permissoes ' || coalesce((select md5(string_agg(perfil || permissao, ',' order by perfil, permissao)) from public.perfil_permissoes), '-')
  union all
  select 8, 'Perfis x permissoes usadas pela 0087 (informativo: compatibilidade; a 0087 nao concede nem retira nada)', 'INFO',
         (select string_agg(pf.nome || ': ' || coalesce((select string_agg(pp.permissao, ' ' order by pp.permissao) from public.perfil_permissoes pp
                                                          where pp.perfil = pf.nome and pp.permissao in ('producao.visualizar','producao.inserir','producao.editar','producao.cancelar','producao.corrigir','producao_expositores.operar','catalogo_produtos.editar','produtos_producao.editar','estoque.configurar')), '-'), ' | ' order by pf.nome)
          from public.perfis pf)
           || ' | excecoes individuais (concede/nega) nestas permissoes: '
           || (select count(*) from public.usuario_permissoes up where up.permissao in ('producao.visualizar','producao.inserir','producao.editar','producao.cancelar','producao.corrigir','producao_expositores.operar','catalogo_produtos.editar','produtos_producao.editar','estoque.configurar'))::text
) x
order by ordem;
