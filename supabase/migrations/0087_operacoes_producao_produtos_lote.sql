-- 0087_operacoes_producao_produtos_lote.sql
-- Ciclo 1 -- Otimizacoes Operacionais de Producao, Expositores e Produtos
-- (PRD-05 e PRO-05; docs/operacoes-producao-produtos/PROPOSTA.md).
--
-- ADITIVA: 4 funcoes novas. Nenhuma tabela, coluna, indice, permissao,
-- policy ou trigger nova; nenhum objeto existente alterado; nenhum dado
-- alterado pela propria migration.
--
--   1. public.producao_operacao_hoje()             -- "hoje" em America/Sao_Paulo
--   1b. public.producao_estado_produto(uuid, date)  -- retrato p/ concorrencia
--   2. public.registrar_operacoes_producao(text, jsonb)
--        Central da tela Hoje: sobras (PEPS), nova producao, envio ao
--        expositor e envio posterior, numa UNICA transacao (tudo ou nada),
--        com verificacao do estado esperado e travas por produto.
--   3. public.editar_produtos_lote(uuid[], jsonb, jsonb)
--        Edicao coletiva na tabela de Produtos: Secao, Categoria, Status,
--        Participa de Producao e Controle de estoque; validacao integral
--        antes de gravar; auditoria por produto e campo.
--
-- Todas SECURITY INVOKER: RLS, triggers e as funcoes ja existentes
-- (concluir_retirada_expositor, criar_lote_expositor,
-- reabrir_producao_registro, marcar/desmarcar_produto_producao,
-- salvar_estoque_lote) continuam valendo -- nenhuma permissao e contornada.
--
-- Regras de negocio (Bloco 1 + ajustes dos proprietarios no Bloco 2):
--   * REGRA PERMANENTE: nenhuma exposicao e encerrada, e nenhuma venda
--     estimada definitiva e gerada, sem o lancamento explicito e a gravacao
--     das sobras. Nao ha NENHUM fechamento por data, turno, abertura de
--     tela, prazo vencido ou nova producao. Vazio = nao informado;
--     0 = zero sobras confirmado.
--   * Sobras de produto de expositor encerram TODAS as entradas abertas do
--     produto; distribuicao PEPS (as sobras ficam nas entradas mais novas).
--     E estimativa operacional, nao identificacao fisica por lote.
--   * Encerramento de exposicao (entrada) != consolidacao do turno. Na
--     MESMA gravacao das sobras, cada turno do produto que ficou com todas
--     as entradas encerradas e todo o produzido exposto e consolidado:
--     sobra_total = soma das sobras confirmadas das suas entradas;
--     vendida = produzida - sobra_total; classificacao anterior preservada
--     se couber, senao nula ("nao classificada"). Turno com entrada aberta
--     ou produzido ainda nao exposto NAO e consolidado.
--   * Nova fornada no mesmo turno depois de uma consolidacao (produto de
--     expositor ou nao): o turno e reaberto (reabrir_producao_registro,
--     com auditoria; exige producao.cancelar), a producao e somada, e (se
--     for expor) a nova entrada e criada. As sobras e vendas ja
--     confirmadas ficam nas entradas encerradas e nao mudam; as sobras da
--     nova fornada consolidam o turno de novo pelo total.
--   * Produto sem expositor: as sobras (TOTAL do turno) fecham o turno
--     pendente mais antigo (mesma regra do "Fechar turno").
--   * Nada historico e recalculado.
--
-- NAO EXECUTAR sem autorizacao do Bloco 3. Roteiro e auditorias PRE/POS:
-- pasta G:\Meu Drive\Sistema\Bloco 3 - Banco de Dados\Ciclo 1 - 0087\ (LEIA-ME).

BEGIN;

-- ============================================================
-- 1. Hoje em America/Sao_Paulo (mesmo criterio de dataLocalHoje no front)
-- ============================================================
create or replace function public.producao_operacao_hoje()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

comment on function public.producao_operacao_hoje() is
  'Data de hoje em America/Sao_Paulo usada por registrar_operacoes_producao (0087): data das novas producoes e entradas no expositor. Nunca e usada para encerrar exposicoes ou consolidar turnos.';

revoke execute on function public.producao_operacao_hoje() from public, anon;
grant execute on function public.producao_operacao_hoje() to authenticated, service_role;


-- ============================================================
-- 2. Estado de um produto na tela Hoje (controle de concorrencia)
-- ============================================================
-- Texto canonico com: entradas abertas (id:enviada) | turnos nao fechados e
-- os de hoje (id:status:produzida). A tela monta o MESMO texto com o que leu e o
-- envia; dentro da transacao, depois da trava do produto, o banco recalcula
-- e compara. Diferenca = alguem gravou antes (ou a mesma gravacao chegou
-- duas vezes) -> nada e gravado.
create or replace function public.producao_estado_produto(p_receita_id uuid, p_hoje date)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((
      select string_agg(l.id::text || ':' || l.quantidade_enviada::text, ',' order by l.id)
      from public.producao_expositor_lotes l
      join public.producao_registros r on r.id = l.producao_registro_id
      where r.receita_id = p_receita_id and l.concluido_em is null
    ), '')
    || '|' ||
    coalesce((
      select string_agg(r.id::text || ':' || r.status || ':' || r.quantidade_produzida::text, ',' order by r.id)
      from public.producao_registros r
      where r.receita_id = p_receita_id and (r.status <> 'fechado' or r.data = p_hoje)
    ), '')
$$;

comment on function public.producao_estado_produto(uuid, date) is
  'Estado canonico de um produto para a central da tela Hoje (0087): id:quantidade_enviada das entradas abertas no expositor | id:status:produzida dos turnos nao fechados e dos turnos de hoje, ordenados por id (ordem de uuid). Usado por registrar_operacoes_producao para detectar gravacao concorrente (inclusive pelas funcoes excepcionais de turno e de entrada) ou reenvio.';

revoke execute on function public.producao_estado_produto(uuid, date) from public, anon;
grant execute on function public.producao_estado_produto(uuid, date) to authenticated, service_role;


-- ============================================================
-- 3. registrar_operacoes_producao
-- ============================================================
-- p_turno: 'manha' | 'tarde' (turno das NOVAS producoes desta gravacao).
-- p_itens: array (max. 200) de objetos:
--   receita_id      uuid (obrigatorio)
--   estado          text (obrigatorio; producao_estado_produto visto pela tela)
--   sobras          int >= 0 | null      (null/ausente = nao informado)
--   producao        int > 0  | null      (nova producao concluida)
--   expor           bool (padrao true)   (so produto de expositor)
--   expor_pendente  int > 0  | null      (enviar ao expositor o ja produzido)
-- Array vazio = nada e feito (nao existe gravacao "de fundo").
--
-- Erros de validacao: UMA excecao com a lista completa, mensagem
--   'OPERACOES_PRODUCAO_INVALIDAS:' || jsonb [{receita_id, codigo, mensagem}]
-- Nada e gravado. Retorno: {itens:[...], turnos_consolidados:int, hoje}.
create or replace function public.registrar_operacoes_producao(p_turno text, p_itens jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_hoje        date := public.producao_operacao_hoje();
  v_uid         uuid := auth.uid();
  v_item        jsonb;
  v_itens       jsonb;
  v_erros       jsonb := '[]'::jsonb;
  v_resultado   jsonb := '[]'::jsonb;
  v_res_item    jsonb;
  v_receita     public.receitas%rowtype;
  v_produto_ativo boolean;
  v_rid         uuid;
  v_ids         uuid[] := '{}';
  v_sobras      integer;
  v_producao    integer;
  v_pendente    integer;
  v_expor       boolean;
  v_total_aberto integer;
  v_nao_exposto integer;
  v_resto       integer;
  v_ret         integer;
  v_lote        record;
  v_reg         public.producao_registros%rowtype;
  v_slot        public.producao_registros%rowtype;
  v_novo_lote   public.producao_expositor_lotes%rowtype;
  v_distrib     jsonb;
  v_consolidados integer := 0;
  v_cons_item   jsonb;
  v_pode_inserir boolean := (select public.has_permissao('producao.inserir'));
  v_pode_editar  boolean := (select public.has_permissao('producao.editar'));
  v_pode_cancelar boolean := (select public.has_permissao('producao.cancelar'));
  v_pode_operar  boolean := (select public.has_permissao('producao_expositores.operar'));
  v_q            integer;
  v_aprov        integer;
  v_perda        integer;
begin
  if v_uid is null then
    raise exception 'registrar_operacoes_producao: requer sessao autenticada.';
  end if;
  if not (select public.has_permissao('producao.visualizar')) then
    raise exception using errcode = '42501', message = 'registrar_operacoes_producao: requer producao.visualizar.';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then
    raise exception 'registrar_operacoes_producao: p_itens deve ser uma lista.';
  end if;
  if jsonb_array_length(p_itens) > 200 then
    raise exception 'registrar_operacoes_producao: no maximo 200 produtos por gravacao.';
  end if;

  -- Ordem estavel por receita_id (travas sempre na mesma ordem: sem deadlock).
  select coalesce(jsonb_agg(x order by x->>'receita_id'), '[]'::jsonb) into v_itens
  from jsonb_array_elements(p_itens) x;

  -- ---------------- 1a passada: travas + validacao integral (sem gravar) ----------------
  for v_item in select value from jsonb_array_elements(v_itens)
  loop
    if jsonb_typeof(v_item) <> 'object' or nullif(v_item->>'receita_id', '') is null then
      raise exception 'registrar_operacoes_producao: item sem receita_id.';
    end if;
    v_rid := (v_item->>'receita_id')::uuid;
    if v_rid = any(v_ids) then
      raise exception 'registrar_operacoes_producao: produto repetido na mesma gravacao (%).', v_rid;
    end if;
    v_ids := v_ids || v_rid;

    perform pg_advisory_xact_lock(hashtextextended('producao_operacao:' || v_rid::text, 0));

    select * into v_receita from public.receitas where id = v_rid;
    if v_receita.id is null then
      v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'produto', 'mensagem', 'Produto de produção não encontrado.');
      continue;
    end if;
    select p.ativo into v_produto_ativo from public.produtos p where p.id = v_receita.catalogo_produto_id;

    -- Estado esperado (concorrencia / reenvio), DEPOIS da trava.
    if (v_item->>'estado') is null
       or (v_item->>'estado') <> public.producao_estado_produto(v_rid, v_hoje) then
      v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'concorrencia',
        'mensagem', 'Este produto foi atualizado por outra pessoa (ou esta gravação já foi feita). A lista foi recarregada: confira antes de gravar de novo.');
      continue;
    end if;

    v_sobras := nullif(v_item->>'sobras', '')::integer;
    v_producao := nullif(v_item->>'producao', '')::integer;
    v_pendente := nullif(v_item->>'expor_pendente', '')::integer;
    v_expor := coalesce((v_item->>'expor')::boolean, true) and v_receita.controlar_expositor;

    if v_sobras is null and coalesce(v_producao, 0) = 0 and coalesce(v_pendente, 0) = 0 then
      v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'vazio', 'mensagem', 'Nada a gravar para este produto.');
      continue;
    end if;
    if v_sobras is not null and v_sobras < 0 then
      v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras', 'mensagem', 'Sobras devem ser 0 ou mais.');
    end if;
    if v_producao is not null and v_producao <= 0 then
      v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'producao', 'mensagem', 'A nova produção deve ser maior que zero.');
    end if;
    if v_pendente is not null and v_pendente <= 0 then
      v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'expor_pendente', 'mensagem', 'A quantidade a expor deve ser maior que zero.');
    end if;

    select * into v_slot from public.producao_registros where data = v_hoje and turno = p_turno and receita_id = v_rid;

    -- Sobras
    if v_sobras is not null and v_sobras >= 0 then
      if v_receita.controlar_expositor then
        if not v_pode_operar or not v_pode_editar then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'permissao', 'mensagem', 'Registrar sobras do expositor exige as permissões producao_expositores.operar e producao.editar.');
        end if;
        select coalesce(sum(l.quantidade_enviada), 0)::integer into v_total_aberto
        from public.producao_expositor_lotes l join public.producao_registros r on r.id = l.producao_registro_id
        where r.receita_id = v_rid and l.concluido_em is null;
        if v_total_aberto = 0 then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras', 'mensagem', 'Não há exposição aberta para registrar sobras.');
        elsif v_sobras > v_total_aberto then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras',
            'mensagem', format('Sobras (%s) maiores que o total enviado às exposições abertas (%s).', v_sobras, v_total_aberto));
        end if;
      else
        if not v_pode_editar then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'permissao', 'mensagem', 'Registrar sobras exige a permissão producao.editar.');
        end if;
        select * into v_reg from public.producao_registros
        where receita_id = v_rid and status in ('aberto', 'reaberto')
        order by data, turno limit 1;
        if v_reg.id is null and v_slot.id is not null and v_slot.status = 'fechado' and coalesce(v_producao, 0) > 0 then
          v_reg := v_slot; -- sera reaberto pela nova producao desta mesma gravacao
        end if;
        if v_reg.id is null then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras', 'mensagem', 'Não há turno aberto para registrar sobras.');
        else
          -- Producao do mesmo turno nesta gravacao entra antes do fechamento.
          v_q := v_reg.quantidade_produzida
                 + case when v_reg.data = v_hoje and v_reg.turno = p_turno then coalesce(v_producao, 0) else 0 end;
          if v_sobras > v_q then
            v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras',
              'mensagem', format('Sobras (%s) maiores que o produzido no turno (%s).', v_sobras, v_q));
          end if;
          if v_reg.origem = 'historico' then
            v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras', 'mensagem', 'Turno do histórico importado: use a correção no Histórico.');
          end if;
        end if;
      end if;
    end if;

    -- Nova producao
    if coalesce(v_producao, 0) > 0 then
      if p_turno is null or p_turno not in ('manha', 'tarde') then
        raise exception 'registrar_operacoes_producao: turno invalido (%).', p_turno;
      end if;
      if not coalesce(v_produto_ativo, false) or not v_receita.ativo then
        v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'producao', 'mensagem', 'Produto inativo ou fora da Produção: não recebe nova produção.');
      end if;
      if v_slot.id is null then
        if not v_pode_inserir then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'permissao', 'mensagem', 'Registrar produção exige a permissão producao.inserir.');
        end if;
      elsif v_slot.status = 'fechado' then
        -- Nova fornada depois do encerramento do turno: reabre (auditado)
        -- e soma; o que ja foi confirmado nao muda.
        if not v_pode_cancelar or not v_pode_editar then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'permissao',
            'mensagem', 'O turno já foi encerrado; registrar nova fornada no mesmo turno exige as permissões producao.editar e producao.cancelar (reabrir turno).');
        end if;
      elsif not v_pode_editar then
        v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'permissao', 'mensagem', 'Somar produção ao turno exige a permissão producao.editar.');
      end if;
      if v_slot.id is not null and v_slot.origem = 'historico' then
        v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'producao', 'mensagem', 'Turno do histórico importado não recebe nova produção.');
      end if;
      if v_expor and not v_pode_operar then
        v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'permissao', 'mensagem', 'Expor exige a permissão producao_expositores.operar.');
      end if;
    end if;

    -- Envio posterior do ja produzido
    if coalesce(v_pendente, 0) > 0 then
      if not v_receita.controlar_expositor then
        v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'expor_pendente', 'mensagem', 'Este produto não vai ao expositor.');
      else
        if not v_pode_operar then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'permissao', 'mensagem', 'Expor exige a permissão producao_expositores.operar.');
        end if;
        select coalesce(sum(r.quantidade_produzida - coalesce((select sum(l.quantidade_enviada) from public.producao_expositor_lotes l where l.producao_registro_id = r.id), 0)), 0)::integer
          into v_nao_exposto
        from public.producao_registros r
        where r.receita_id = v_rid and (r.status = 'aberto' or (r.status = 'reaberto' and r.data = v_hoje));
        if v_pendente > v_nao_exposto then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'expor_pendente',
            'mensagem', format('Só há %s unidade(s) produzidas e ainda não expostas.', v_nao_exposto));
        end if;
      end if;
    end if;
  end loop;

  if jsonb_array_length(v_erros) > 0 then
    raise exception using errcode = 'P0001', message = 'OPERACOES_PRODUCAO_INVALIDAS:' || v_erros::text;
  end if;

  -- ---------------- 2a passada: gravacao ----------------
  for v_item in select value from jsonb_array_elements(v_itens)
  loop
    v_rid := (v_item->>'receita_id')::uuid;
    select * into v_receita from public.receitas where id = v_rid;
    v_sobras := nullif(v_item->>'sobras', '')::integer;
    v_producao := nullif(v_item->>'producao', '')::integer;
    v_pendente := nullif(v_item->>'expor_pendente', '')::integer;
    v_expor := coalesce((v_item->>'expor')::boolean, true) and v_receita.controlar_expositor;
    v_res_item := jsonb_build_object('receita_id', v_rid);

    -- (a) Sobras de expositor: PEPS -- encerra todas as entradas abertas.
    if v_sobras is not null and v_receita.controlar_expositor then
      v_resto := v_sobras;
      v_distrib := '[]'::jsonb;
      for v_lote in
        select l.id, l.quantidade_enviada
        from public.producao_expositor_lotes l join public.producao_registros r on r.id = l.producao_registro_id
        where r.receita_id = v_rid and l.concluido_em is null
        order by l.data_entrada desc, l.criado_em desc, l.id desc
        for update of l
      loop
        v_ret := least(v_resto, v_lote.quantidade_enviada);
        v_resto := v_resto - v_ret;
        perform public.concluir_retirada_expositor(v_lote.id, v_ret);
        v_distrib := v_distrib || jsonb_build_object('lote_id', v_lote.id, 'enviada', v_lote.quantidade_enviada, 'sobras', v_ret);
      end loop;
      insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
      values ('producao_expositor_sobras', v_rid::text, 'registrou_sobras', 'sobras', null,
              v_sobras::text || ' (PEPS: ' || v_distrib::text || ')');
      v_res_item := v_res_item || jsonb_build_object('sobras', v_sobras, 'distribuicao', v_distrib);
    end if;

    -- (b) Nova producao (soma ao turno ou cria; turno ja encerrado e
    --     reaberto para a nova fornada -- o que ja foi confirmado nao muda).
    if coalesce(v_producao, 0) > 0 then
      select * into v_slot from public.producao_registros
      where data = v_hoje and turno = p_turno and receita_id = v_rid for update;
      if v_slot.id is null then
        insert into public.producao_registros (data, turno, receita_id, origem, status, quantidade_produzida)
        values (v_hoje, p_turno, v_rid, 'manual', 'aberto', v_producao)
        returning * into v_slot;
        insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
        values ('producao', v_slot.id::text, 'registrou_producao', 'quantidade_produzida', null,
                '+' || v_producao || case when v_expor then ' (exposta)' else '' end);
      else
        if v_slot.status = 'fechado' then
          perform public.reabrir_producao_registro(v_slot.id, 'Nova fornada no mesmo turno, depois do encerramento (central Hoje)');
          v_slot.status := 'reaberto';
        end if;
        update public.producao_registros
        set quantidade_produzida = quantidade_produzida + v_producao, atualizado_em = current_timestamp
        where id = v_slot.id;
        insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
        values ('producao', v_slot.id::text, 'registrou_producao', 'quantidade_produzida', v_slot.quantidade_produzida::text,
                (v_slot.quantidade_produzida + v_producao)::text || ' (+' || v_producao || case when v_expor then ', exposta)' else ')' end);
      end if;
      v_res_item := v_res_item || jsonb_build_object('registro_id', v_slot.id, 'producao', v_producao);
      if v_expor then
        if v_slot.status = 'reaberto' then
          -- criar_lote_expositor recusa turno reaberto (correcao manual em
          -- andamento). Aqui o turno de HOJE esta reaberto para receber
          -- fornadas do mesmo turno: mesma insercao e mesmos valores de
          -- criar_lote_expositor; RLS (producao_expositores.operar) e a
          -- trigger producao_expositor_lotes_protecao (soma enviada <=
          -- produzida, travando o turno) continuam valendo.
          insert into public.producao_expositor_lotes (
            producao_registro_id, quantidade_enviada, data_entrada, prazo_dias_snapshot, data_prevista_retirada, observacao)
          values (v_slot.id, v_producao, v_hoje, v_receita.prazo_expositor_dias, v_hoje + v_receita.prazo_expositor_dias, null)
          returning * into v_novo_lote;
        else
          select * into v_novo_lote from public.criar_lote_expositor(v_slot.id, v_hoje, v_producao, null);
        end if;
        v_res_item := v_res_item || jsonb_build_object('lote_id', v_novo_lote.id);
      end if;
    end if;

    -- (c) Sobras sem expositor: fecham o turno pendente mais antigo (ja com a producao acima).
    if v_sobras is not null and not v_receita.controlar_expositor then
      select * into v_reg from public.producao_registros
      where receita_id = v_rid and status in ('aberto', 'reaberto')
      order by data, turno limit 1 for update;
      v_aprov := v_reg.sobra_aproveitavel;
      v_perda := v_reg.perda_descarte;
      if coalesce(v_aprov, 0) + coalesce(v_perda, 0) > v_sobras then
        v_aprov := null;
        v_perda := null;
      end if;
      update public.producao_registros
      set status = 'fechado', sobra_total = v_sobras, quantidade_vendida = quantidade_produzida - v_sobras,
          sobra_aproveitavel = v_aprov, perda_descarte = v_perda, atualizado_em = current_timestamp
      where id = v_reg.id
      returning * into v_reg;
      insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
      values ('producao', v_reg.id::text, 'fechou', null, null,
              format('vendida=%s, sobra_total=%s (central Hoje)', v_reg.quantidade_vendida, v_reg.sobra_total));
      v_res_item := v_res_item || jsonb_build_object('sobras', v_sobras, 'turno_fechado', v_reg.id);
    end if;

    -- (d) Envio posterior do ja produzido (turnos abertos mais antigos primeiro; nao cria producao).
    if coalesce(v_pendente, 0) > 0 then
      v_resto := v_pendente;
      for v_reg in
        select r.* from public.producao_registros r
        where r.receita_id = v_rid and (r.status = 'aberto' or (r.status = 'reaberto' and r.data = v_hoje))
        order by r.data, r.turno
        for update
      loop
        exit when v_resto = 0;
        select v_reg.quantidade_produzida - coalesce(sum(l.quantidade_enviada), 0)::integer into v_q
        from public.producao_expositor_lotes l where l.producao_registro_id = v_reg.id;
        v_q := least(v_q, v_resto);
        if v_q > 0 then
          if v_reg.status = 'reaberto' then
            -- mesmo caso do passo (b): turno de hoje reaberto para nova fornada
            insert into public.producao_expositor_lotes (
              producao_registro_id, quantidade_enviada, data_entrada, prazo_dias_snapshot, data_prevista_retirada, observacao)
            values (v_reg.id, v_q, v_hoje, v_receita.prazo_expositor_dias, v_hoje + v_receita.prazo_expositor_dias, null);
          else
            select * into v_novo_lote from public.criar_lote_expositor(v_reg.id, v_hoje, v_q, null);
          end if;
          v_resto := v_resto - v_q;
        end if;
      end loop;
      insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
      values ('producao_expositor_sobras', v_rid::text, 'expos_producao_existente', 'quantidade_enviada', null, v_pendente::text);
      v_res_item := v_res_item || jsonb_build_object('expor_pendente', v_pendente);
    end if;

    -- (e) Consolidacao dos turnos do produto -- SO na gravacao que confirmou
    --     sobras de expositor (nunca por data, turno ou abertura de tela).
    --     Consolida cada turno do produto (aberto ou reaberto, nao historico)
    --     com todas as entradas encerradas e todo o produzido exposto. O
    --     resultado vem so de sobras confirmadas (quantidade_retirada das
    --     entradas encerradas); a data/turno de origem do turno e mantida.
    if v_sobras is not null and v_receita.controlar_expositor then
      v_cons_item := '[]'::jsonb;
      for v_reg in
        select r.* from public.producao_registros r
        where r.receita_id = v_rid and r.status in ('aberto', 'reaberto') and r.origem <> 'historico'
          and exists (select 1 from public.producao_expositor_lotes l where l.producao_registro_id = r.id)
          and not exists (select 1 from public.producao_expositor_lotes l where l.producao_registro_id = r.id and l.concluido_em is null)
          and r.quantidade_produzida = (select sum(l.quantidade_enviada) from public.producao_expositor_lotes l where l.producao_registro_id = r.id)
        order by r.data, r.turno, r.id
        for update of r
      loop
        select coalesce(sum(l.quantidade_retirada), 0)::integer into v_q
        from public.producao_expositor_lotes l where l.producao_registro_id = v_reg.id;
        v_aprov := v_reg.sobra_aproveitavel;
        v_perda := v_reg.perda_descarte;
        if coalesce(v_aprov, 0) + coalesce(v_perda, 0) > v_q then
          v_aprov := null;
          v_perda := null;
        end if;
        update public.producao_registros
        set status = 'fechado', sobra_total = v_q, quantidade_vendida = quantidade_produzida - v_q,
            sobra_aproveitavel = v_aprov, perda_descarte = v_perda, atualizado_em = current_timestamp
        where id = v_reg.id;
        insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
        values ('producao', v_reg.id::text, 'fechou', null, null,
                format('vendida=%s, sobra_total=%s (turno %s %s consolidado pelas sobras confirmadas em %s, central Hoje)',
                       v_reg.quantidade_produzida - v_q, v_q, v_reg.data, v_reg.turno, v_hoje));
        v_cons_item := v_cons_item || to_jsonb(v_reg.id);
        v_consolidados := v_consolidados + 1;
      end loop;
      v_res_item := v_res_item || jsonb_build_object('turnos_consolidados', v_cons_item);
    end if;

    v_resultado := v_resultado || v_res_item;
  end loop;

  return jsonb_build_object('itens', v_resultado, 'turnos_consolidados', v_consolidados, 'hoje', v_hoje);
end;
$$;

comment on function public.registrar_operacoes_producao(text, jsonb) is
  'Central operacional da tela Hoje (0087, PRD-05). Numa unica transacao: sobras de expositor com PEPS (encerra todas as entradas abertas do produto via concluir_retirada_expositor), nova producao (cria ou soma ao turno de hoje; turno ja encerrado e reaberto via reabrir_producao_registro para a nova fornada, sem alterar o ja confirmado), envio ao expositor, envio posterior do ja produzido, sobras de produto sem expositor (fecham o turno pendente mais antigo) e, na mesma gravacao das sobras, consolidacao dos turnos do produto com todas as entradas encerradas e todo o produzido exposto. NUNCA encerra exposicao nem consolida turno por data, turno, prazo ou abertura de tela: so sobras explicitamente informadas e gravadas. Valida tudo antes de gravar (erros em lista: OPERACOES_PRODUCAO_INVALIDAS:<json>), trava cada produto (advisory lock) e confere o estado esperado (producao_estado_produto) para barrar concorrencia e reenvio. SECURITY INVOKER: RLS, triggers e permissoes existentes valem integralmente. Auditoria em logs_auditoria por fornada, sobras, reabertura e consolidacao.';

revoke execute on function public.registrar_operacoes_producao(text, jsonb) from public, anon;
grant execute on function public.registrar_operacoes_producao(text, jsonb) to authenticated, service_role;


-- ============================================================
-- 4. editar_produtos_lote
-- ============================================================
-- p_ids: produtos selecionados (max. 500).
-- p_alteracoes: chaves OPCIONAIS (ausente = manter atual):
--   secao_id uuid|null (null = remover), categoria_id uuid|null,
--   ativo bool, producao bool, estoque bool.
-- p_esperado: {"<produto_id>": {<chave>: valor visto pela tela}} para as
--   chaves alteradas -- se o valor atual difere do visto E do desejado,
--   outra pessoa alterou: impedimento.
-- Retorno: {ok:true, alterados, sem_mudanca} ou
--          {ok:false, impedimentos:[{produto_id, nome, motivo}]} (nada gravado).
create or replace function public.editar_produtos_lote(p_ids uuid[], p_alteracoes jsonb, p_esperado jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_p            record;
  v_imp          jsonb := '[]'::jsonb;
  v_mudou        boolean;
  v_alterados    integer := 0;
  v_sem_mudanca  integer := 0;
  v_tem_secao    boolean := p_alteracoes ? 'secao_id';
  v_tem_cat      boolean := p_alteracoes ? 'categoria_id';
  v_tem_ativo    boolean := p_alteracoes ? 'ativo';
  v_tem_prod     boolean := p_alteracoes ? 'producao';
  v_tem_est      boolean := p_alteracoes ? 'estoque';
  v_secao        uuid := nullif(p_alteracoes->>'secao_id', '')::uuid;
  v_cat          uuid := nullif(p_alteracoes->>'categoria_id', '')::uuid;
  v_ativo        boolean := (p_alteracoes->>'ativo')::boolean;
  v_prod         boolean := (p_alteracoes->>'producao')::boolean;
  v_est          boolean := (p_alteracoes->>'estoque')::boolean;
  v_esp          jsonb;
  v_ativo_final  boolean;
  v_receita      public.receitas%rowtype;
  v_estoque      public.produtos_estoque%rowtype;
  v_prod_atual   boolean;
  v_est_atual    boolean;
  v_res          jsonb;
begin
  if auth.uid() is null then
    raise exception 'editar_produtos_lote: requer sessao autenticada.';
  end if;
  if not (select public.has_permissao('catalogo_produtos.editar')) then
    raise exception using errcode = '42501', message = 'editar_produtos_lote: requer catalogo_produtos.editar.';
  end if;
  if v_tem_prod and not (select public.has_permissao('produtos_producao.editar')) then
    raise exception using errcode = '42501', message = 'editar_produtos_lote: Participa de Produção exige produtos_producao.editar.';
  end if;
  if v_tem_est and not (select public.has_permissao('estoque.configurar')) then
    raise exception using errcode = '42501', message = 'editar_produtos_lote: Controle de estoque exige estoque.configurar.';
  end if;
  if p_ids is null or cardinality(p_ids) = 0 then
    raise exception 'editar_produtos_lote: selecione ao menos um produto.';
  end if;
  if cardinality(p_ids) > 500 then
    raise exception 'editar_produtos_lote: no maximo 500 produtos por gravacao.';
  end if;
  if p_alteracoes is null or jsonb_typeof(p_alteracoes) <> 'object' then
    raise exception 'editar_produtos_lote: nenhuma alteracao informada.';
  end if;
  if exists (select 1 from jsonb_object_keys(p_alteracoes) k where k not in ('secao_id', 'categoria_id', 'ativo', 'producao', 'estoque')) then
    raise exception 'editar_produtos_lote: campo nao permitido em lote (somente secao_id, categoria_id, ativo, producao, estoque).';
  end if;
  if not (v_tem_secao or v_tem_cat or v_tem_ativo or v_tem_prod or v_tem_est) then
    raise exception 'editar_produtos_lote: nenhuma alteracao informada.';
  end if;
  if (v_tem_ativo and v_ativo is null) or (v_tem_prod and v_prod is null) or (v_tem_est and v_est is null) then
    raise exception 'editar_produtos_lote: ativo/producao/estoque exigem true ou false.';
  end if;
  if v_secao is not null and not exists (select 1 from public.catalogo_secoes where id = v_secao) then
    raise exception 'editar_produtos_lote: secao inexistente.';
  end if;
  if v_cat is not null and not exists (select 1 from public.catalogo_categorias where id = v_cat) then
    raise exception 'editar_produtos_lote: categoria inexistente.';
  end if;
  if (select count(*) from unnest(p_ids) i) <> (select count(distinct i) from unnest(p_ids) i) then
    raise exception 'editar_produtos_lote: produto repetido na selecao.';
  end if;
  if (select count(*) from public.produtos where id = any(p_ids)) <> cardinality(p_ids) then
    raise exception 'editar_produtos_lote: produto nao encontrado na selecao.';
  end if;

  -- ---------------- validacao integral (com travas) ----------------
  for v_p in
    select p.* from public.produtos p where p.id = any(p_ids) order by p.id for update
  loop
    v_esp := coalesce(p_esperado->(v_p.id::text), '{}'::jsonb);
    select * into v_receita from public.receitas where catalogo_produto_id = v_p.id;
    select * into v_estoque from public.produtos_estoque where produto_id = v_p.id;
    v_prod_atual := coalesce(v_p.ativo and v_receita.ativo, false);
    v_est_atual := coalesce(v_estoque.controlar, false);
    v_ativo_final := case when v_tem_ativo then v_ativo else v_p.ativo end;

    -- Concorrencia: atual diferente do visto pela tela E do desejado.
    if (v_tem_secao and v_esp ? 'secao_id' and v_p.secao_id is distinct from nullif(v_esp->>'secao_id', '')::uuid and v_p.secao_id is distinct from v_secao)
       or (v_tem_cat and v_esp ? 'categoria_id' and v_p.categoria_id is distinct from nullif(v_esp->>'categoria_id', '')::uuid and v_p.categoria_id is distinct from v_cat)
       or (v_tem_ativo and v_esp ? 'ativo' and v_p.ativo is distinct from (v_esp->>'ativo')::boolean and v_p.ativo is distinct from v_ativo)
       or (v_tem_prod and v_esp ? 'producao' and v_prod_atual is distinct from (v_esp->>'producao')::boolean and v_prod_atual is distinct from v_prod)
       or (v_tem_est and v_esp ? 'estoque' and v_est_atual is distinct from (v_esp->>'estoque')::boolean and v_est_atual is distinct from v_est) then
      v_imp := v_imp || jsonb_build_object('produto_id', v_p.id, 'nome', v_p.nome,
        'motivo', 'foi alterado por outra pessoa depois que a lista foi carregada; atualize a lista e confira');
      continue;
    end if;

    if v_tem_ativo and v_ativo = false and v_p.ativo then
      if exists (
        select 1 from public.producao_expositor_lotes l
        join public.producao_registros r on r.id = l.producao_registro_id
        join public.receitas rc on rc.id = r.receita_id
        where rc.catalogo_produto_id = v_p.id and l.concluido_em is null
      ) then
        v_imp := v_imp || jsonb_build_object('produto_id', v_p.id, 'nome', v_p.nome,
          'motivo', 'tem exposição aberta na Produção: registre as sobras antes de inativar');
      elsif exists (
        select 1 from public.producao_registros r join public.receitas rc on rc.id = r.receita_id
        where rc.catalogo_produto_id = v_p.id and r.status in ('aberto', 'reaberto')
      ) then
        v_imp := v_imp || jsonb_build_object('produto_id', v_p.id, 'nome', v_p.nome,
          'motivo', 'tem turno de produção aberto: registre as sobras (ou feche o turno) antes de inativar');
      end if;
    end if;

    if v_tem_prod and v_prod and not v_prod_atual then
      if not v_ativo_final then
        v_imp := v_imp || jsonb_build_object('produto_id', v_p.id, 'nome', v_p.nome,
          'motivo', 'produto inativo não pode entrar em Produção (ative-o na mesma edição)');
      elsif v_receita.id is null and v_p.codigo_g3 is not null and exists (
        select 1 from public.receitas r where lower(btrim(r.codigo_g3)) = lower(btrim(v_p.codigo_g3))
      ) then
        v_imp := v_imp || jsonb_build_object('produto_id', v_p.id, 'nome', v_p.nome,
          'motivo', format('já existe outra ficha de Produção com o código G3 %s; corrija o cadastro antes', v_p.codigo_g3));
      end if;
    end if;

    if v_tem_est and v_est and not v_est_atual and nullif(btrim(coalesce(v_p.unidade_medida, '')), '') is null then
      v_imp := v_imp || jsonb_build_object('produto_id', v_p.id, 'nome', v_p.nome,
        'motivo', 'sem unidade-base: informe a unidade no cadastro antes de controlar o estoque');
    end if;
  end loop;

  if jsonb_array_length(v_imp) > 0 then
    return jsonb_build_object('ok', false, 'impedimentos', v_imp);
  end if;

  -- ---------------- gravacao ----------------
  for v_p in
    select p.* from public.produtos p where p.id = any(p_ids) order by p.id
  loop
    v_mudou := false;
    select * into v_receita from public.receitas where catalogo_produto_id = v_p.id;
    select * into v_estoque from public.produtos_estoque where produto_id = v_p.id;
    v_prod_atual := coalesce(v_p.ativo and v_receita.ativo, false);
    v_est_atual := coalesce(v_estoque.controlar, false);

    -- 1) Sai da Producao antes (desativar participacao ou inativar), como na edicao individual.
    if coalesce(v_receita.ativo, false)
       and ((v_tem_prod and not v_prod) or (v_tem_ativo and not v_ativo and v_p.ativo)) then
      perform public.desmarcar_produto_producao(v_p.id);
      if v_tem_prod and not v_prod then
        insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
        values ('produto', v_p.id::text, 'editou_em_lote', 'producao', 'true', 'false');
        v_mudou := true;
      end if;
    end if;

    -- 2) Campos do cadastro (uma instrucao por produto, so o que muda).
    if (v_tem_secao and v_p.secao_id is distinct from v_secao)
       or (v_tem_cat and v_p.categoria_id is distinct from v_cat)
       or (v_tem_ativo and v_p.ativo is distinct from v_ativo) then
      update public.produtos
      set secao_id = case when v_tem_secao then v_secao else secao_id end,
          categoria_id = case when v_tem_cat then v_cat else categoria_id end,
          ativo = case when v_tem_ativo then v_ativo else ativo end
      where id = v_p.id;
      if v_tem_secao and v_p.secao_id is distinct from v_secao then
        insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
        values ('produto', v_p.id::text, 'editou_em_lote', 'secao_id', v_p.secao_id::text, v_secao::text);
      end if;
      if v_tem_cat and v_p.categoria_id is distinct from v_cat then
        insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
        values ('produto', v_p.id::text, 'editou_em_lote', 'categoria_id', v_p.categoria_id::text, v_cat::text);
      end if;
      if v_tem_ativo and v_p.ativo is distinct from v_ativo then
        insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
        values ('produto', v_p.id::text, 'editou_em_lote', 'ativo', v_p.ativo::text, v_ativo::text);
      end if;
      v_mudou := true;
    end if;

    -- 3) Entra na Producao (depois de ativo).
    if v_tem_prod and v_prod and not v_prod_atual then
      perform public.marcar_produto_producao(v_p.id);
      insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
      values ('produto', v_p.id::text, 'editou_em_lote', 'producao', 'false', 'true');
      v_mudou := true;
    end if;

    -- 4) Controle de estoque: so a participacao (sem contagem, saldo ou minimo).
    if v_tem_est and v_est is distinct from v_est_atual then
      v_res := public.salvar_estoque_lote(jsonb_build_array(jsonb_build_object(
        'produto_id', v_p.id, 'atualizado_em_esperado', v_estoque.atualizado_em, 'controlar', v_est)));
      if jsonb_array_length(coalesce(v_res->'conflitos', '[]'::jsonb)) > 0 then
        raise exception 'editar_produtos_lote: o estoque de "%" foi alterado por outra pessoa durante a gravacao; nada foi gravado.', v_p.nome;
      end if;
      insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
      values ('produto', v_p.id::text, 'editou_em_lote', 'estoque_controlar', v_est_atual::text, v_est::text);
      v_mudou := true;
    end if;

    if v_mudou then v_alterados := v_alterados + 1; else v_sem_mudanca := v_sem_mudanca + 1; end if;
  end loop;

  return jsonb_build_object('ok', true, 'alterados', v_alterados, 'sem_mudanca', v_sem_mudanca);
end;
$$;

comment on function public.editar_produtos_lote(uuid[], jsonb, jsonb) is
  'Edicao coletiva na tabela de Produtos (0087, PRO-05): secao_id, categoria_id (null = remover), ativo, producao (marcar/desmarcar_produto_producao) e estoque (salvar_estoque_lote so com controlar: sem contagem, saldo ou minimo). Chave ausente = manter atual. Valida TUDO antes de gravar (travas FOR UPDATE): impedimentos por produto (exposicao/turno aberto ao inativar, produto inativo ou codigo G3 em conflito ao entrar em Producao, sem unidade-base ao controlar estoque, alteracao concorrente via p_esperado) devolvidos em {ok:false, impedimentos} sem gravar nada. Inativar tira da Producao antes (mesma regra da edicao individual). Unidade-base, identificadores e campos derivados NAO sao editaveis aqui. Auditoria por produto e campo (entidade produto, acao editou_em_lote). SECURITY INVOKER.';

revoke execute on function public.editar_produtos_lote(uuid[], jsonb, jsonb) from public, anon;
grant execute on function public.editar_produtos_lote(uuid[], jsonb, jsonb) to authenticated, service_role;

COMMIT;
