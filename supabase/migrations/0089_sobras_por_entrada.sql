-- 0089_sobras_por_entrada.sql
-- Ciclo 1 -- sobras e encerramento INDIVIDUAIS por entrada do expositor
-- (Detalhes da tela Hoje e tela Expositores). Caso PAO BAGUETE de 26/12/2026:
-- quatro producoes abertas, todas expostas, a regularizar uma a uma.
--
-- 1) SUBSTITUI public.registrar_operacoes_producao(text, jsonb) (texto da
--    0088 com as mudancas abaixo). Mesma assinatura, mesmos grants.
-- 2) NOVA trava de integridade (funcao de gatilho + gatilho em
--    producao_registros): nenhum turno passa a 'fechado' com entrada ainda
--    aberta no expositor -- inclusive pelo "Fechar turno" direto na tabela,
--    por quem nao enxerga as entradas (sem producao_expositores.visualizar).
--    E a regra da 0087 ("turno com entrada aberta nao e consolidado")
--    aplicada a todos os caminhos. Nao e RPC (nao executavel por usuarios).
-- Nenhuma tabela, coluna, indice, permissao, policy ou dado e alterado.
-- Nenhuma RPC nova.
--
-- Novo (opcional) no item:
--   sobras_entradas = [{ "lote_id": uuid, "sobras": int, "data_retirada": "AAAA-MM-DD" (opcional) }]
--   * encerra SO as entradas listadas (concluir_retirada_expositor, a mesma
--     funcao usada pelo PEPS), cada uma com as suas sobras -- sem PEPS, sem
--     tocar em outras entradas ou turnos;
--   * campo vazio nao e zero: cada entrada listada exige as sobras (0 ou mais,
--     ate o enviado); entrada ja encerrada, de outro produto ou repetida e
--     recusada; nada e gravado se qualquer item falhar (lista de erros);
--   * mesmas permissoes das sobras do expositor (.operar + .visualizar +
--     producao.editar), mesma trava por produto e mesmo estado esperado;
--   * so pode ir sozinho no item (sem sobras do produto, nova producao ou
--     exposicao na mesma gravacao);
--   * o turno de origem so e encerrado (consolidado) quando todo o produzido
--     estiver exposto e TODAS as suas entradas estiverem encerradas -- a mesma
--     regra/codigo da consolidacao da 0087, restrita aos turnos das entradas
--     encerradas nesta gravacao;
--   * entrada aberta de turno JA fechado (legado anterior ao Ciclo 1): so a
--     entrada e encerrada; o turno (produzido, vendidas, sobras, classificacao
--     e status) nao muda -- a consolidacao so olha turnos aberto/reaberto. O
--     resultado marca turno_ja_encerrado para a tela dizer isso;
--   * data REAL da retirada (opcional, entre a entrada e hoje): fica so na
--     auditoria, separada da data efetiva do lancamento. Sem ela, a
--     auditoria diz "nao informada" -- nada e presumido. (concluido_em da
--     entrada continua sendo o momento do lancamento: o gatilho da 0032 o
--     forca a now().)
--   * auditoria por entrada (acao registrou_sobras_entrada: sobras, enviado,
--     venda estimada, data de entrada, retirada prevista, retirada real ou
--     "nao informada", turno de origem, lote e data efetiva do lancamento).
-- O resto (sobras consolidadas com PEPS, nova producao, exposicao, envio do
-- ja produzido) e identico a 0088.
--
-- Regra permanente preservada: nenhuma exposicao e encerrada, e nenhum turno
-- consolidado, sem o lancamento explicito das sobras.
--
-- Reverter (somente se orientado):
--   docs/operacoes-producao-produtos/sobras-por-entrada-0089/04_0089_REVERTER_somente_contingencia.sql

BEGIN;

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
  -- (0088) As entradas do expositor so sao lidas/criadas com
  -- producao_expositores.visualizar (RLS SELECT, inclusive no RETURNING de
  -- criar_lote_expositor e no FOR UPDATE do PEPS). Sem ela o banco recusava
  -- com erro generico de RLS (ou, nas sobras, nao achava as entradas).
  v_pode_ver_exp boolean := (select public.has_permissao('producao_expositores.visualizar'));
  v_origem       uuid;
  v_data_ent     date;
  v_orig         public.producao_registros%rowtype;
  v_exposicoes   jsonb;
  v_q            integer;
  v_aprov        integer;
  v_perda        integer;
  -- (0089) sobras por entrada (Detalhes da tela Hoje e tela Expositores)
  v_entradas     jsonb;
  v_ent          jsonb;
  v_lote_id      uuid;
  v_sobra_ent    integer;
  v_lote_ent     public.producao_expositor_lotes%rowtype;
  v_reg_ent      public.producao_registros%rowtype;
  v_vistos       uuid[];
  v_regs_ind     uuid[];
  v_data_ret     date;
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
    v_entradas := case when jsonb_typeof(v_item->'sobras_entradas') = 'null' then null else v_item->'sobras_entradas' end;

    if v_sobras is null and coalesce(v_producao, 0) = 0 and coalesce(v_pendente, 0) = 0 and v_entradas is null then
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
        if not v_pode_operar or not v_pode_editar or not v_pode_ver_exp then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'permissao', 'mensagem', 'Registrar sobras do expositor exige as permissões producao_expositores.operar, producao_expositores.visualizar e producao.editar.');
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

    -- (0089) Sobras por entrada: encerra SO as entradas informadas, cada uma
    -- com as suas sobras (sem PEPS e sem tocar nas demais entradas/turnos).
    -- Campo vazio nao e zero: toda entrada listada precisa das sobras.
    if v_entradas is not null then
      if jsonb_typeof(v_entradas) <> 'array' or jsonb_array_length(v_entradas) = 0 then
        v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras_entradas', 'mensagem', 'Informe as entradas a encerrar.');
      elsif v_sobras is not null or coalesce(v_producao, 0) > 0 or coalesce(v_pendente, 0) > 0 then
        v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras_entradas',
          'mensagem', 'Sobras por entrada são gravadas sozinhas, sem sobras do produto, nova produção ou exposição na mesma gravação.');
      elsif not v_receita.controlar_expositor then
        v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras_entradas', 'mensagem', 'Este produto não vai ao expositor.');
      else
        if not v_pode_operar or not v_pode_editar or not v_pode_ver_exp then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'permissao', 'mensagem', 'Registrar sobras do expositor exige as permissões producao_expositores.operar, producao_expositores.visualizar e producao.editar.');
        end if;
        v_vistos := '{}';
        for v_ent in select value from jsonb_array_elements(v_entradas)
        loop
          v_lote_id := nullif(v_ent->>'lote_id', '')::uuid;
          v_sobra_ent := nullif(v_ent->>'sobras', '')::integer;
          if v_lote_id is null then
            v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras_entradas', 'mensagem', 'Entrada não informada.');
            continue;
          end if;
          if v_lote_id = any(v_vistos) then
            v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras_entradas', 'lote_id', v_lote_id, 'mensagem', 'A mesma entrada foi informada duas vezes.');
            continue;
          end if;
          v_vistos := v_vistos || v_lote_id;
          select * into v_lote_ent from public.producao_expositor_lotes where id = v_lote_id;
          select * into v_reg_ent from public.producao_registros where id = v_lote_ent.producao_registro_id;
          if v_lote_ent.id is null or v_reg_ent.receita_id is distinct from v_rid then
            v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras_entradas', 'lote_id', v_lote_id, 'mensagem', 'A entrada informada não é deste produto.');
          elsif v_lote_ent.concluido_em is not null then
            v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras_entradas', 'lote_id', v_lote_id,
              'mensagem', format('A entrada de %s (turno %s %s) já foi encerrada.', to_char(v_lote_ent.data_entrada, 'DD/MM'),
                                 to_char(v_reg_ent.data, 'DD/MM'), case v_reg_ent.turno when 'manha' then 'manhã' else v_reg_ent.turno end));
          elsif v_sobra_ent is null then
            v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras_entradas', 'lote_id', v_lote_id,
              'mensagem', 'Informe as sobras da entrada (0 se tudo foi vendido): campo vazio não encerra.');
          elsif v_sobra_ent < 0 or v_sobra_ent > v_lote_ent.quantidade_enviada then
            v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras_entradas', 'lote_id', v_lote_id,
              'mensagem', format('As sobras da entrada devem ficar entre 0 e o enviado (%s).', v_lote_ent.quantidade_enviada));
          end if;
          -- Data real da retirada: opcional; quando informada, valida.
          if nullif(v_ent->>'data_retirada', '') is not null then
            begin
              v_data_ret := (v_ent->>'data_retirada')::date;
            exception when others then
              v_data_ret := null;
              v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras_entradas', 'lote_id', v_lote_id,
                'mensagem', 'Data real da retirada inválida.');
            end;
            if v_data_ret is not null and v_lote_ent.id is not null
               and (v_data_ret < v_lote_ent.data_entrada or v_data_ret > v_hoje) then
              v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'sobras_entradas', 'lote_id', v_lote_id,
                'mensagem', format('A data real da retirada deve ficar entre a entrada (%s) e hoje (%s).',
                                   to_char(v_lote_ent.data_entrada, 'DD/MM'), to_char(v_hoje, 'DD/MM')));
            end if;
          end if;
        end loop;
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
      if v_expor and (not v_pode_operar or not v_pode_ver_exp) then
        v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'permissao', 'mensagem', 'Expor exige as permissões producao_expositores.operar e producao_expositores.visualizar.');
      end if;
    end if;

    -- Envio posterior do ja produzido
    -- (0088) expor_registro_id (opcional): turno de origem escolhido; sem
    -- ele, turnos pendentes mais antigos primeiro (data, turno).
    -- data_entrada (opcional, so com o turno escolhido): data em que o
    -- produto foi realmente ao expositor, entre a data do turno e hoje --
    -- regularizacao retroativa sem alterar a producao.
    v_origem := nullif(v_item->>'expor_registro_id', '')::uuid;
    v_data_ent := nullif(v_item->>'data_entrada', '')::date;
    if (v_origem is not null or v_data_ent is not null) and coalesce(v_pendente, 0) = 0 then
      v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'expor_pendente', 'mensagem', 'Turno de origem e data de entrada só valem para expor o que já foi produzido.');
    end if;
    if v_data_ent is not null and v_origem is null then
      v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'expor_pendente', 'mensagem', 'Para informar a data de entrada, escolha o turno de origem.');
    end if;
    if coalesce(v_pendente, 0) > 0 then
      if not v_receita.controlar_expositor then
        v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'expor_pendente', 'mensagem', 'Este produto não vai ao expositor.');
      else
        if not v_pode_operar or not v_pode_ver_exp then
          v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'permissao', 'mensagem', 'Expor exige as permissões producao_expositores.operar e producao_expositores.visualizar.');
        end if;
        if v_origem is not null then
          select * into v_orig from public.producao_registros where id = v_origem;
          if v_orig.id is null or v_orig.receita_id <> v_rid then
            v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'expor_pendente', 'mensagem', 'O turno de origem escolhido não é deste produto.');
          elsif not (v_orig.status = 'aberto' or (v_orig.status = 'reaberto' and v_orig.data = v_hoje)) then
            v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'expor_pendente', 'mensagem', 'O turno de origem escolhido não está pendente (já foi encerrado ou está em correção).');
          else
            select v_orig.quantidade_produzida - coalesce(sum(l.quantidade_enviada), 0)::integer into v_nao_exposto
            from public.producao_expositor_lotes l where l.producao_registro_id = v_orig.id;
            if v_pendente > v_nao_exposto then
              v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'expor_pendente',
                'mensagem', format('O turno de %s (%s) só tem %s unidade(s) produzidas e ainda não expostas.',
                                   to_char(v_orig.data, 'DD/MM'), case v_orig.turno when 'manha' then 'manhã' else v_orig.turno end, v_nao_exposto));
            end if;
            if v_data_ent is not null and (v_data_ent < v_orig.data or v_data_ent > v_hoje) then
              v_erros := v_erros || jsonb_build_object('receita_id', v_rid, 'codigo', 'expor_pendente',
                'mensagem', format('A data de entrada deve ficar entre a data da produção (%s) e hoje (%s).', to_char(v_orig.data, 'DD/MM'), to_char(v_hoje, 'DD/MM')));
            end if;
          end if;
        else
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
    v_entradas := case when jsonb_typeof(v_item->'sobras_entradas') = 'null' then null else v_item->'sobras_entradas' end;
    v_regs_ind := null;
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

    -- (a2) (0089) Sobras por entrada: encerra so as entradas listadas, cada
    --      uma com as suas sobras. Nenhuma outra entrada ou turno e tocado;
    --      a consolidacao abaixo fica restrita aos turnos destas entradas.
    if v_entradas is not null then
      v_regs_ind := '{}';
      v_distrib := '[]'::jsonb;
      for v_ent in select value from jsonb_array_elements(v_entradas)
      loop
        v_lote_id := (v_ent->>'lote_id')::uuid;
        v_sobra_ent := (v_ent->>'sobras')::integer;
        v_data_ret := nullif(v_ent->>'data_retirada', '')::date;
        perform 1 from public.producao_expositor_lotes where id = v_lote_id for update;
        select * into v_lote_ent from public.concluir_retirada_expositor(v_lote_id, v_sobra_ent);
        if v_lote_ent.id is null or v_lote_ent.concluido_em is null then
          -- Sucesso so quando gravou: nunca "encerrada" sem a linha gravada.
          raise exception 'registrar_operacoes_producao: a entrada % nao foi encerrada; nada foi gravado.', v_lote_id;
        end if;
        select * into v_reg_ent from public.producao_registros where id = v_lote_ent.producao_registro_id;
        insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
        values ('producao', v_reg_ent.id::text, 'registrou_sobras_entrada', 'sobras', null,
                format('%s sobra(s) de %s enviada(s), venda estimada %s; entrada de %s (retirar ate %s) do turno %s %s, lote %s; retirada real: %s; lancamento efetivo em %s (por entrada)',
                       v_sobra_ent, v_lote_ent.quantidade_enviada, v_lote_ent.quantidade_enviada - v_sobra_ent,
                       v_lote_ent.data_entrada, v_lote_ent.data_prevista_retirada, v_reg_ent.data, v_reg_ent.turno, v_lote_ent.id,
                       coalesce(v_data_ret::text, 'nao informada'), v_hoje));
        if not v_reg_ent.id = any(v_regs_ind) then
          v_regs_ind := v_regs_ind || v_reg_ent.id;
        end if;
        v_distrib := v_distrib || jsonb_build_object('lote_id', v_lote_ent.id, 'registro_id', v_reg_ent.id, 'data', v_reg_ent.data, 'turno', v_reg_ent.turno,
                                                     'data_entrada', v_lote_ent.data_entrada, 'enviada', v_lote_ent.quantidade_enviada,
                                                     'sobras', v_sobra_ent, 'venda_estimada', v_lote_ent.quantidade_enviada - v_sobra_ent,
                                                     'data_retirada', v_data_ret,
                                                     -- turno ja encerrado antes (legado): a entrada encerra, o turno nao muda
                                                     'turno_ja_encerrado', v_reg_ent.status = 'fechado');
      end loop;
      v_res_item := v_res_item || jsonb_build_object('sobras_entradas', v_distrib);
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

    -- (d) Envio posterior do ja produzido (nao cria producao). Turno de
    --     origem escolhido ou, sem ele, turnos pendentes mais antigos
    --     primeiro (data, turno). (0088) Sem FOR UPDATE em
    --     producao_registros: expor nao altera o turno, e o FOR UPDATE
    --     exigia a RLS de UPDATE (producao.editar) -- sem ela as linhas
    --     sumiam em silencio e nada era exposto, mas a auditoria registrava
    --     o envio. A trava do produto (advisory lock acima) e a trigger
    --     producao_expositor_lotes_protecao (SECURITY DEFINER, trava o turno
    --     pai e reconfere a soma enviada <= produzida) continuam garantindo
    --     a concorrencia. Se faltar qualquer unidade, NADA e gravado.
    if coalesce(v_pendente, 0) > 0 then
      v_origem := nullif(v_item->>'expor_registro_id', '')::uuid;
      v_data_ent := nullif(v_item->>'data_entrada', '')::date;
      v_resto := v_pendente;
      v_exposicoes := '[]'::jsonb;
      for v_reg in
        select r.* from public.producao_registros r
        where r.receita_id = v_rid and (r.status = 'aberto' or (r.status = 'reaberto' and r.data = v_hoje))
          and (v_origem is null or r.id = v_origem)
        order by r.data, r.turno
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
            values (v_reg.id, v_q, v_hoje, v_receita.prazo_expositor_dias, v_hoje + v_receita.prazo_expositor_dias, null)
            returning * into v_novo_lote;
          else
            select * into v_novo_lote from public.criar_lote_expositor(v_reg.id, coalesce(v_data_ent, v_hoje), v_q, null);
          end if;
          insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
          values ('producao', v_reg.id::text, 'expos_producao_existente', 'quantidade_enviada', null,
                  format('%s exposta(s) do turno %s %s; entrada no expositor em %s%s (lote %s, central Hoje)',
                         v_q, v_reg.data, v_reg.turno, v_novo_lote.data_entrada,
                         case when v_novo_lote.data_entrada < v_hoje then format(', regularizacao retroativa registrada em %s', v_hoje) else '' end,
                         v_novo_lote.id));
          v_exposicoes := v_exposicoes || jsonb_build_object('registro_id', v_reg.id, 'data', v_reg.data, 'turno', v_reg.turno,
                                                             'quantidade', v_q, 'lote_id', v_novo_lote.id, 'data_entrada', v_novo_lote.data_entrada);
          v_resto := v_resto - v_q;
        end if;
      end loop;
      if v_resto > 0 then
        raise exception using errcode = 'P0001',
          message = 'OPERACOES_PRODUCAO_INVALIDAS:' || jsonb_build_array(jsonb_build_object('receita_id', v_rid, 'codigo', 'expor_pendente',
            'mensagem', format('Não foi possível expor %s de %s unidade(s): nada foi gravado. Recarregue a tela e confira.', v_resto, v_pendente)))::text;
      end if;
      insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
      values ('producao_expositor_sobras', v_rid::text, 'expos_producao_existente', 'quantidade_enviada', null,
              v_pendente::text || ' (' || v_exposicoes::text || ')');
      v_res_item := v_res_item || jsonb_build_object('expor_pendente', v_pendente, 'exposicoes', v_exposicoes);
    end if;

    -- (e) Consolidacao dos turnos do produto -- SO na gravacao que confirmou
    --     sobras de expositor (nunca por data, turno ou abertura de tela).
    --     Consolida cada turno do produto (aberto ou reaberto, nao historico)
    --     com todas as entradas encerradas e todo o produzido exposto. O
    --     resultado vem so de sobras confirmadas (quantidade_retirada das
    --     entradas encerradas); a data/turno de origem do turno e mantida.
    if (v_sobras is not null or v_regs_ind is not null) and v_receita.controlar_expositor then
      v_cons_item := '[]'::jsonb;
      for v_reg in
        select r.* from public.producao_registros r
        where r.receita_id = v_rid and r.status in ('aberto', 'reaberto') and r.origem <> 'historico'
          and exists (select 1 from public.producao_expositor_lotes l where l.producao_registro_id = r.id)
          and not exists (select 1 from public.producao_expositor_lotes l where l.producao_registro_id = r.id and l.concluido_em is null)
          and r.quantidade_produzida = (select sum(l.quantidade_enviada) from public.producao_expositor_lotes l where l.producao_registro_id = r.id)
          and (v_regs_ind is null or r.id = any(v_regs_ind))  -- (0089) por entrada: so os turnos das entradas encerradas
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
                format('vendida=%s, sobra_total=%s (turno %s %s consolidado pelas sobras confirmadas em %s, %s)',
                       v_reg.quantidade_produzida - v_q, v_q, v_reg.data, v_reg.turno, v_hoje,
                       case when v_regs_ind is null then 'central Hoje' else 'sobras por entrada' end));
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
  'Central operacional da tela Hoje (0087, PRD-05; corrigida na 0088; sobras por entrada na 0089). Numa unica transacao: sobras de expositor com PEPS (encerra todas as entradas abertas do produto via concluir_retirada_expositor), nova producao (cria ou soma ao turno de hoje; turno ja encerrado e reaberto via reabrir_producao_registro para a nova fornada, sem alterar o ja confirmado), envio ao expositor, envio posterior do ja produzido (0088: turno de origem opcional expor_registro_id e data de entrada retroativa opcional data_entrada; sem origem, turnos pendentes mais antigos primeiro; nunca cria producao), sobras de produto sem expositor (fecham o turno pendente mais antigo), sobras por entrada (0089: sobras_entradas [{lote_id, sobras, data_retirada opcional}] encerra so as entradas listadas, sem PEPS, e consolida so os turnos delas; a data real da retirada, quando informada, vai so para a auditoria) e, na mesma gravacao das sobras, consolidacao dos turnos do produto com todas as entradas encerradas e todo o produzido exposto. NUNCA encerra exposicao nem consolida turno por data, turno, prazo ou abertura de tela: so sobras explicitamente informadas e gravadas. Valida tudo antes de gravar (erros em lista: OPERACOES_PRODUCAO_INVALIDAS:<json>), inclusive as permissoes de expositor (0088: .operar e .visualizar), trava cada produto (advisory lock) e confere o estado esperado (producao_estado_produto) para barrar concorrencia e reenvio. SECURITY INVOKER: RLS, triggers e permissoes existentes valem integralmente. Auditoria em logs_auditoria por fornada, sobras, reabertura, consolidacao e envio do ja produzido (por turno de origem).';

revoke execute on function public.registrar_operacoes_producao(text, jsonb) from public, anon;
grant execute on function public.registrar_operacoes_producao(text, jsonb) to authenticated, service_role;

-- 2) Trava: turno nao fecha com entrada aberta no expositor (0089).
-- SECURITY DEFINER para enxergar as entradas mesmo quando a RLS as esconde
-- do usuario (sem producao_expositores.visualizar) -- e exatamente esse
-- usuario que poderia fechar o turno sem saber das entradas abertas.
-- Dispara so na passagem para 'fechado'; correcoes de um turno ja fechado
-- e as demais transicoes nao sao afetadas. A consolidacao da central fecha
-- as entradas antes do turno, na mesma transacao, e passa normalmente.
-- Excecao estreita: turno que JA ESTAVA fechado no inicio desta mesma
-- transacao e foi reaberto nela (log 'reabriu' de reabrir_producao_registro,
-- com data_hora = now(), o instante da transacao) pode voltar a fechado. E a
-- reabertura tecnica de editar_producao_registro ("Corrigir producao", com
-- producao.cancelar), que reabre e fecha de novo na mesma operacao: corrigir
-- um turno legado (fechado com entrada aberta) continua possivel. Nenhum
-- turno PASSA a fechado com entrada aberta.
create or replace function public.producao_registros_fechar_sem_entrada_aberta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_abertas integer;
begin
  if new.status = 'fechado' and old.status is distinct from 'fechado' then
    select count(*) into v_abertas
    from public.producao_expositor_lotes
    where producao_registro_id = old.id and concluido_em is null;
    if v_abertas > 0 and old.status = 'reaberto' and exists (
         select 1 from public.logs_auditoria a
         where a.entidade = 'producao' and a.registro_id = old.id::text
           and a.acao = 'reabriu' and a.data_hora = now()) then
      v_abertas := 0; -- ja estava fechado no inicio desta transacao (correcao)
    end if;
    if v_abertas > 0 then
      raise exception 'TURNO_COM_ENTRADA_ABERTA: o turno de % (%) ainda tem % entrada(s) aberta(s) no expositor. Lance as sobras de cada entrada antes de encerrar o turno; nada foi gravado.',
        to_char(old.data, 'DD/MM'), old.turno, v_abertas
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

comment on function public.producao_registros_fechar_sem_entrada_aberta() is
  'Gatilho de producao_registros (0089): impede a passagem para status fechado enquanto houver entrada aberta (concluido_em nulo) em producao_expositor_lotes para o turno, por qualquer caminho (Fechar turno, correcao, funcoes de turno). Regra da 0087: turno com entrada aberta nao e consolidado. SECURITY DEFINER para ver as entradas independentemente da RLS do chamador. Excecao estreita: turno ja fechado no inicio da mesma transacao e reaberto nela (log reabriu com data_hora = now(), reabertura tecnica de editar_producao_registro) pode voltar a fechado -- correcoes de turnos legados continuam possiveis. Nao altera NEW.';

revoke execute on function public.producao_registros_fechar_sem_entrada_aberta() from public, anon, authenticated;

drop trigger if exists producao_registros_fechar_sem_entrada_aberta_trigger on public.producao_registros;
create trigger producao_registros_fechar_sem_entrada_aberta_trigger
  before update of status on public.producao_registros
  for each row
  execute function public.producao_registros_fechar_sem_entrada_aberta();

COMMIT;
