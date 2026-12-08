-- 0086_apresentacoes_comerciais.sql
-- APRESENTACOES COMERCIAIS (composicao + habitual), FOTOGRAFIA DA
-- APRESENTACAO NO HISTORICO DE COMPRAS e REGULARIZACAO ASSISTIDA do
-- historico (frente "Produtos, Ficha Tecnica, Estoque e Compras", Bloco 2).
--
-- Independente da 0085 (nao toca em nada dela). Separada de proposito:
-- ajusta o gatilho HOMOLOGADO produtos_historico_compras_protecao (fluxo de
-- compras), entao tem PRE/POS e reversao proprios.
--
-- ============================================================
-- DESENHO (PROPOSTA.md v3.0, secoes 9.1a, 17 e 18)
-- ============================================================
--   1) produto_fornecedores (a configuracao comercial que JA existe e que
--      ja aceita varias por produto+fornecedor desde a 0023):
--        * composicao_qtd x composicao_conteudo composicao_unidade
--          ("contem 10 x 100 UN", "12 x 500 G");
--        * habitual: no maximo 1 configuracao ATIVA habitual por
--          produto+fornecedor (marcar uma desmarca as outras);
--        * quantidade_embalagem CONTINUA sendo o fator final para a
--          unidade-base -- as validacoes dos RPCs de pedido, recebimento e
--          compra presencial (0026/0037/0051) nao mudam. Gatilho novo
--          (produto_fornecedores_composicao) calcula/confere o fator a
--          partir da composicao quando a conversao e conhecida
--          (mesma unidade; G<->KG; ML<->L). Fora disso a composicao e so
--          descritiva e o fator, se houver, e o informado.
--   2) produtos_historico_compras:
--        * apresentacao_descricao: fotografia da apresentacao/composicao
--          da configuracao usada, gravada pelo gatilho no INSERT (nunca
--          pelo cliente). Mudancas posteriores no cadastro nao alteram
--          compras antigas;
--        * fator_original, unidade_comercial_original,
--          unidade_base_regularizada, regularizado_em/_por,
--          regularizacao_motivo: preservacao e rastreabilidade da
--          regularizacao;
--        * gatilho de protecao: continua bloqueando qualquer edicao de
--          compra que nao seja manual. UNICA excecao: a RPC
--          regularizar_historico_compras (marcador local da transacao), e
--          SO para fator/unidade comercial/unidade-base regularizada.
--          Quantidade, preco, data, fornecedor e pedido NUNCA mudam.
--        * INSERT com produto_fornecedor_id passa a exigir configuracao do
--          MESMO produto e fornecedor (os RPCs ja garantiam isso; agora
--          tambem o lancamento manual).
--   3) regularizar_historico_compras(p_itens, p_motivo) -- so
--      proprietario_admin; guarda o original na primeira regularizacao,
--      audita cada linha em logs_auditoria.
--   4) (v3.3) conversao_status por compra:
--        NULL          = conversao REGISTRADA no lancamento (como sempre);
--        comprovada    = conversao com EVIDENCIA OBJETIVA da unidade e da
--                        apresentacao daquela compra (nota, embalagem...),
--                        informada pelos proprietarios -- a evidencia fica
--                        gravada no motivo da linha. Nenhuma regra
--                        automatica (unidade igual, coerencia de preco)
--                        comprova conversao;
--        inconsistente = compra ambigua: fora de toda comparacao de preco;
--                        valores e fator preservados, linha visivel.
--      So a RPC grava; correcao manual do lancamento volta a NULL.
--   5) (v3.3) unidade_base_presumida: compras ANTIGAS (anteriores a 0026)
--      nao tem unidade_base_no_momento. A 0086 grava, em coluna PROPRIA, a
--      unidade atual como PRESUMIDA (o original NULL fica intacto), para que
--      uma troca futura de unidade-base (ex.: bobina CX -> UN) marque essas
--      compras como "outra unidade" e para que a presuncao continue
--      identificavel. Auditoria por compra.
--
-- Aplicacao: manual, pelo SQL Editor, depois da PRE
-- (0086_pre_auditoria_apresentacoes_comerciais_EXECUTAR.sql) e seguida da POS.

BEGIN;

-- ============================================================
-- 0. Guarda de ambiente
-- ============================================================
DO $$
begin
  if to_regclass('public.produto_fornecedores') is null
     or to_regclass('public.produtos_historico_compras') is null
     or to_regclass('public.logs_auditoria') is null
     or to_regprocedure('public.produtos_historico_compras_protecao()') is null
     or to_regprocedure('public.is_admin()') is null then
    raise exception '0086 abortada: objetos base nao encontrados (produto_fornecedores/produtos_historico_compras/logs_auditoria/produtos_historico_compras_protecao/is_admin).';
  end if;
  if not exists (select 1 from pg_attribute where attrelid = 'public.produtos_historico_compras'::regclass
                   and attname = 'produto_fornecedor_id' and not attisdropped) then
    raise exception '0086 abortada: produtos_historico_compras.produto_fornecedor_id nao existe (0037 nao aplicada?).';
  end if;
  if exists (select 1 from pg_attribute where attrelid = 'public.produto_fornecedores'::regclass
               and attname in ('composicao_qtd', 'habitual') and not attisdropped)
     or exists (select 1 from pg_attribute where attrelid = 'public.produtos_historico_compras'::regclass
               and attname in ('apresentacao_descricao', 'fator_original') and not attisdropped)
     or to_regprocedure('public.regularizar_historico_compras(jsonb,text)') is not null then
    raise exception '0086 abortada: objetos desta migration ja existem -- migration ja parece aplicada.';
  end if;
end $$;


-- ============================================================
-- 1. Conversao fixa entre unidades conhecidas (G<->KG, ML<->L, mesma unidade)
-- ============================================================
create or replace function public.fator_unidade_conhecida(p_de text, p_para text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when a = b and a <> '' then 1::numeric
    when a = 'G' and b = 'KG' then 0.001
    when a = 'KG' and b = 'G' then 1000
    when a = 'ML' and b = 'L' then 0.001
    when a = 'L' and b = 'ML' then 1000
    else null
  end
  from (select upper(regexp_replace(btrim(coalesce(p_de, '')), '[\s\.]', '', 'g')) as a,
               upper(regexp_replace(btrim(coalesce(p_para, '')), '[\s\.]', '', 'g')) as b) x;
$$;

comment on function public.fator_unidade_conhecida(text, text) is
  'Fator fixo entre unidades conhecidas (0086): mesma unidade = 1; G->KG 0,001; KG->G 1000; ML->L 0,001; L->ML 1000; qualquer outro par = NULL (sem conversao presumida).';


-- ============================================================
-- 2. produto_fornecedores: composicao + habitual
-- ============================================================
alter table public.produto_fornecedores
  add column composicao_qtd      numeric(12,4),
  add column composicao_conteudo numeric(14,4),
  add column composicao_unidade  text,
  add column habitual            boolean not null default false;

alter table public.produto_fornecedores
  add constraint produto_fornecedores_composicao_completa_check check (
    (composicao_qtd is null and composicao_conteudo is null and composicao_unidade is null)
    or (composicao_qtd is not null and composicao_conteudo is not null and composicao_unidade is not null
        and composicao_qtd > 0 and composicao_conteudo > 0 and composicao_unidade in ('UN', 'KG', 'G', 'L', 'ML', 'M')));

comment on column public.produto_fornecedores.composicao_qtd is
  'Composicao da apresentacao (0086): CONTEM composicao_qtd x composicao_conteudo composicao_unidade (ex.: 10 x 100 UN; 12 x 500 G). Quando a unidade converte para a unidade-base do produto, quantidade_embalagem (fator final) = qtd x conteudo x conversao.';
comment on column public.produto_fornecedores.habitual is
  'Apresentacao habitual deste fornecedor para o produto (0086): vem preenchida nos lancamentos. No maximo 1 configuracao ativa habitual por produto+fornecedor.';

create unique index produto_fornecedores_habitual_unico_idx
  on public.produto_fornecedores (produto_id, fornecedor_id)
  where habitual and ativo;

create or replace function public.produto_fornecedores_composicao()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_base      text;
  v_conversao numeric;
  v_fator     numeric;
begin
  if new.composicao_qtd is not null then
    select unidade_medida into v_base from public.produtos where id = new.produto_id;
    v_conversao := public.fator_unidade_conhecida(new.composicao_unidade, v_base);
    if v_conversao is not null then
      v_fator := round(new.composicao_qtd * new.composicao_conteudo * v_conversao, 3);
      if v_fator <= 0 then
        raise exception 'produto_fornecedores: a composicao resulta em fator zero -- confira as quantidades.';
      end if;
      if new.quantidade_embalagem is null
         or (tg_op = 'UPDATE' and (new.composicao_qtd, new.composicao_conteudo, new.composicao_unidade)
                                   is distinct from (old.composicao_qtd, old.composicao_conteudo, old.composicao_unidade)
             and new.quantidade_embalagem is not distinct from old.quantidade_embalagem) then
        new.quantidade_embalagem := v_fator;
      elsif round(new.quantidade_embalagem, 3) <> v_fator then
        raise exception 'produto_fornecedores: quantidade_embalagem (%) nao bate com a composicao (% x % % = % na unidade-base %).',
          new.quantidade_embalagem, new.composicao_qtd, new.composicao_conteudo, new.composicao_unidade, v_fator, v_base;
      end if;
    end if;
  end if;

  if new.habitual and new.ativo then
    update public.produto_fornecedores
       set habitual = false
     where produto_id = new.produto_id and fornecedor_id = new.fornecedor_id
       and id is distinct from new.id and habitual;
  end if;
  return new;
end;
$$;

comment on function public.produto_fornecedores_composicao() is
  'BEFORE INSERT/UPDATE em produto_fornecedores (0086): calcula ou confere quantidade_embalagem a partir da composicao quando a unidade converte para a unidade-base (fator_unidade_conhecida); composicao em unidade sem conversao fica so descritiva. Marcar uma configuracao ativa como habitual desmarca as outras do mesmo produto+fornecedor. SECURITY INVOKER (RLS de quem chama).';

create trigger produto_fornecedores_composicao
  before insert or update on public.produto_fornecedores
  for each row execute function public.produto_fornecedores_composicao();


-- ============================================================
-- 3. produtos_historico_compras: fotografia + regularizacao
-- ============================================================
alter table public.produtos_historico_compras
  add column apresentacao_descricao     text,
  add column fator_original             numeric(12,3),
  add column unidade_comercial_original text,
  add column unidade_base_regularizada  text,
  add column regularizado_em            timestamptz,
  add column regularizado_por           uuid references auth.users(id) on delete set null,
  add column regularizacao_motivo       text,
  add column conversao_status           text
    constraint produtos_historico_compras_conversao_status_check
    check (conversao_status in ('comprovada', 'inconsistente')),
  add column unidade_base_presumida     text;

comment on column public.produtos_historico_compras.conversao_status is
  'Classificacao da conversao (0086): NULL = registrada no lancamento; comprovada = evidencia objetiva da unidade e da apresentacao daquela compra, informada pelos proprietarios (evidencia no regularizacao_motivo); inconsistente = compra ambigua, fora de toda comparacao de preco (valores e fator preservados). So regularizar_historico_compras grava.';
comment on column public.produtos_historico_compras.unidade_base_presumida is
  'Unidade-base PRESUMIDA (unidade atual do produto na aplicacao da 0086) para compras antigas sem unidade_base_no_momento. O original (NULL) fica intacto; a presuncao e identificavel. Nunca preenchida em compras novas.';

-- Unidade-base presumida nas compras antigas sem fotografia (anteriores a
-- 0026), ANTES de qualquer troca de unidade-base. Gatilho de protecao
-- desligado so para este UPDATE; auditoria por linha.
alter table public.produtos_historico_compras disable trigger produtos_historico_compras_protecao_trigger;
with alvo as (
  update public.produtos_historico_compras h
     set unidade_base_presumida = p.unidade_medida
    from public.produtos p
   where p.id = h.produto_id
     and h.unidade_base_no_momento is null
     and nullif(btrim(p.unidade_medida), '') is not null
  returning h.id, h.unidade_base_presumida
)
insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
select 'produtos_historico_compras', id::text, 'unidade_base_presumida', 'unidade_base_presumida', null,
       unidade_base_presumida || ' (unidade atual na 0086; presumida)'
  from alvo;
alter table public.produtos_historico_compras enable trigger produtos_historico_compras_protecao_trigger;

comment on column public.produtos_historico_compras.apresentacao_descricao is
  'Fotografia da apresentacao comercial usada na compra (0086), gravada pelo gatilho a partir de produto_fornecedor_id no INSERT -- ex.: "Caixa · 10 x 100 UN = 1000 UN". Nunca vem do cliente; mudar o cadastro depois nao altera compras antigas.';
comment on column public.produtos_historico_compras.fator_original is
  'Fator de conversao ORIGINAL antes da primeira regularizacao (0086). NULL em linhas nunca regularizadas.';
comment on column public.produtos_historico_compras.unidade_base_regularizada is
  'Unidade-base a que o fator regularizado se refere, quando diferente da fotografia unidade_base_no_momento (0086).';

create or replace function public.descricao_apresentacao(p_config_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(btrim(concat_ws(' · ',
           coalesce(nullif(btrim(pf.apresentacao), ''), pf.unidade_comercial),
           case when pf.composicao_qtd is not null then
             trim(to_char(pf.composicao_qtd, 'FM999999990.####'), '.') || ' x ' ||
             trim(to_char(pf.composicao_conteudo, 'FM999999990.####'), '.') || ' ' || pf.composicao_unidade end,
           case when pf.quantidade_embalagem is not null then
             '= ' || trim(to_char(pf.quantidade_embalagem, 'FM999999990.###'), '.') || ' ' || coalesce(p.unidade_medida, '') end)), '')
  from public.produto_fornecedores pf
  join public.produtos p on p.id = pf.produto_id
  where pf.id = p_config_id;
$$;

revoke execute on function public.descricao_apresentacao(uuid) from public, anon;
grant execute on function public.descricao_apresentacao(uuid) to authenticated, service_role;

create or replace function public.produtos_historico_compras_protecao()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_permitidas text[] := array['fator_conversao_base', 'unidade_comercial', 'unidade_base_regularizada', 'fator_original',
                               'unidade_comercial_original', 'regularizado_em', 'regularizado_por', 'regularizacao_motivo',
                               'atualizado_em', 'preco_unitario_base', 'conversao_status'];
  v_config     public.produto_fornecedores%rowtype;
begin
  if tg_op = 'INSERT' then
    new.criado_por := auth.uid();
    new.criado_em := now();
    new.atualizado_em := now();
    -- Snapshot automatico -- nunca vem do cliente, mesmo se enviado no
    -- payload do INSERT (sobrescrito incondicionalmente).
    new.unidade_base_no_momento := (select unidade_medida from public.produtos where id = new.produto_id);
    -- 0086: configuracao precisa ser do mesmo produto/fornecedor; fotografia
    -- da apresentacao; colunas de regularizacao nunca nascem preenchidas.
    new.apresentacao_descricao := null;
    if new.produto_fornecedor_id is not null then
      select * into v_config from public.produto_fornecedores where id = new.produto_fornecedor_id;
      if v_config.id is not null then
        if v_config.produto_id is distinct from new.produto_id or v_config.fornecedor_id is distinct from new.fornecedor_id then
          raise exception 'produtos_historico_compras: produto_fornecedor_id nao corresponde ao produto/fornecedor da compra.';
        end if;
        new.apresentacao_descricao := public.descricao_apresentacao(new.produto_fornecedor_id);
      end if;
    end if;
    new.fator_original := null;
    new.unidade_comercial_original := null;
    new.unidade_base_regularizada := null;
    new.regularizado_em := null;
    new.regularizado_por := null;
    new.regularizacao_motivo := null;
    new.conversao_status := null;
    new.unidade_base_presumida := null;
    return new;

  elsif tg_op = 'UPDATE' then
    -- 0086: caminho UNICO de regularizacao (regularizar_historico_compras).
    if current_setting('app.regularizacao_historico', true) = 'on' then
      if (to_jsonb(new) - v_permitidas) is distinct from (to_jsonb(old) - v_permitidas) then
        raise exception 'produtos_historico_compras: a regularizacao so altera fator de conversao, unidade comercial e unidade-base regularizada.';
      end if;
      new.atualizado_em := now();
      return new;
    end if;

    if new.produto_id is distinct from old.produto_id then
      raise exception 'produtos_historico_compras: produto_id e imutavel.';
    end if;
    if new.fornecedor_id is distinct from old.fornecedor_id then
      raise exception 'produtos_historico_compras: fornecedor_id e imutavel.';
    end if;
    if new.origem is distinct from old.origem then
      raise exception 'produtos_historico_compras: origem e imutavel -- nao e possivel transformar um lancamento manual em recebimento_pedido, nem o contrario.';
    end if;
    if new.pedido_item_id is distinct from old.pedido_item_id then
      raise exception 'produtos_historico_compras: pedido_item_id e imutavel.';
    end if;
    if new.produto_fornecedor_id is distinct from old.produto_fornecedor_id then
      raise exception 'produtos_historico_compras: produto_fornecedor_id e imutavel.';
    end if;
    if new.unidade_base_no_momento is distinct from old.unidade_base_no_momento then
      raise exception 'produtos_historico_compras: unidade_base_no_momento e imutavel (snapshot fixado no momento do INSERT).';
    end if;
    if new.criado_por is distinct from old.criado_por then
      raise exception 'produtos_historico_compras: criado_por e imutavel.';
    end if;
    if new.criado_em is distinct from old.criado_em then
      raise exception 'produtos_historico_compras: criado_em e imutavel.';
    end if;
    if (new.apresentacao_descricao, new.fator_original, new.unidade_comercial_original, new.unidade_base_regularizada,
        new.regularizado_em, new.regularizado_por, new.regularizacao_motivo)
       is distinct from
       (old.apresentacao_descricao, old.fator_original, old.unidade_comercial_original, old.unidade_base_regularizada,
        old.regularizado_em, old.regularizado_por, old.regularizacao_motivo) then
      raise exception 'produtos_historico_compras: fotografia da apresentacao e dados de regularizacao sao imutaveis fora de regularizar_historico_compras.';
    end if;
    if new.conversao_status is distinct from old.conversao_status then
      raise exception 'produtos_historico_compras: conversao_status so e gravado por regularizar_historico_compras.';
    end if;
    if new.unidade_base_presumida is distinct from old.unidade_base_presumida then
      raise exception 'produtos_historico_compras: unidade_base_presumida e imutavel.';
    end if;
    -- Correcao manual dos dados comerciais: a linha volta a ser "registrada".
    if (new.unidade_comercial, new.quantidade_comercial, new.preco_unitario_comercial, new.fator_conversao_base)
       is distinct from (old.unidade_comercial, old.quantidade_comercial, old.preco_unitario_comercial, old.fator_conversao_base) then
      new.conversao_status := null;
    end if;

    if old.origem <> 'manual' then
      raise exception 'produtos_historico_compras: registro de origem=% nao pode ser editado pelo Catalogo.', old.origem;
    end if;

    new.atualizado_em := now();
    return new;
  end if;

  return null;
end;
$$;

comment on function public.produtos_historico_compras_protecao() is
  'BEFORE INSERT/UPDATE em produtos_historico_compras. INSERT: forca criado_por/criado_em/atualizado_em/unidade_base_no_momento; (0086) exige produto_fornecedor_id do mesmo produto/fornecedor, grava a fotografia apresentacao_descricao e zera as colunas de regularizacao. UPDATE: com app.regularizacao_historico=on (so regularizar_historico_compras) permite APENAS fator/unidade comercial/unidade-base regularizada e colunas de rastreio e conversao_status; fora disso bloqueia os campos imutaveis (incl. fotografia, regularizacao, conversao_status e unidade_base_presumida) e qualquer UPDATE em linha nao manual; correcao manual dos dados comerciais volta conversao_status para NULL; forca atualizado_em; INSERT zera conversao_status e unidade_base_presumida.';


-- ============================================================
-- 4. RPC regularizar_historico_compras (so proprietario_admin)
-- ============================================================
-- p_itens: [{historico_id, conversao_status, fator_conversao_base?, unidade_comercial?, unidade_base_regularizada?}]
--   conversao_status: comprovada (exige "evidencia": nota, embalagem... da unidade
--   e da apresentacao daquela compra) | inconsistente (fora das comparacoes; sem
--   fator no item = mantem o fator atual).
create or replace function public.regularizar_historico_compras(p_itens jsonb, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item    jsonb;
  v_linha   public.produtos_historico_compras%rowtype;
  v_fator   numeric;
  v_unidade text;
  v_base    text;
  v_status  text;
  v_evid    text;
  v_total   integer := 0;
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if auth.uid() is null or not (select public.is_admin()) then
    raise exception using errcode = '42501', message = 'regularizar_historico_compras: exclusivo de proprietario/administrador.';
  end if;
  if v_motivo is null then
    raise exception 'regularizar_historico_compras: informe o motivo (ex.: grupo confirmado pelos proprietarios em dd/mm).';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'regularizar_historico_compras: informe ao menos uma linha.';
  end if;
  if jsonb_array_length(p_itens) > 2000 then
    raise exception 'regularizar_historico_compras: no maximo 2000 linhas por chamada.';
  end if;

  perform set_config('app.regularizacao_historico', 'on', true);

  for v_item in select value from jsonb_array_elements(p_itens)
  loop
    select * into v_linha from public.produtos_historico_compras
     where id = (v_item->>'historico_id')::uuid for update;
    if not found then
      raise exception 'regularizar_historico_compras: linha % nao encontrada.', v_item->>'historico_id';
    end if;
    v_status := nullif(btrim(coalesce(v_item->>'conversao_status', '')), '');
    if v_status is null or v_status not in ('comprovada', 'inconsistente') then
      raise exception 'regularizar_historico_compras: informe conversao_status (comprovada ou inconsistente) na linha %.', v_linha.id;
    end if;
    v_evid := nullif(btrim(coalesce(v_item->>'evidencia', '')), '');
    if v_status = 'comprovada' and v_evid is null then
      raise exception 'regularizar_historico_compras: conversao comprovada exige evidencia objetiva da unidade e da apresentacao (linha %).', v_linha.id;
    end if;
    -- Sem fator no item = mantem o fator atual (ex.: marcar como inconsistente).
    v_fator := coalesce((v_item->>'fator_conversao_base')::numeric, v_linha.fator_conversao_base);
    if v_status <> 'inconsistente' and (v_fator is null or v_fator <= 0) then
      raise exception 'regularizar_historico_compras: fator invalido na linha %.', v_linha.id;
    end if;
    if v_fator is not null and v_fator <= 0 then
      raise exception 'regularizar_historico_compras: fator invalido na linha %.', v_linha.id;
    end if;
    v_unidade := coalesce(nullif(btrim(v_item->>'unidade_comercial'), ''), v_linha.unidade_comercial);
    v_base := nullif(btrim(v_item->>'unidade_base_regularizada'), '');

    update public.produtos_historico_compras set
      fator_original = case when regularizado_em is null then fator_conversao_base else fator_original end,
      unidade_comercial_original = case when regularizado_em is null then unidade_comercial else unidade_comercial_original end,
      fator_conversao_base = v_fator,
      unidade_comercial = v_unidade,
      unidade_base_regularizada = coalesce(v_base, unidade_base_regularizada),
      regularizado_em = now(),
      regularizado_por = auth.uid(),
      regularizacao_motivo = v_motivo || coalesce(' | evidencia: ' || v_evid, ''),
      conversao_status = v_status
    where id = v_linha.id;

    if v_fator is distinct from v_linha.fator_conversao_base then
      insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
      values ('produtos_historico_compras', v_linha.id::text, 'regularizou', 'fator_conversao_base',
              v_linha.fator_conversao_base::text, v_fator::text);
    end if;
    insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
    values ('produtos_historico_compras', v_linha.id::text, 'regularizou', 'conversao_status',
            v_linha.conversao_status, v_status);
    if v_unidade is distinct from v_linha.unidade_comercial then
      insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
      values ('produtos_historico_compras', v_linha.id::text, 'regularizou', 'unidade_comercial', v_linha.unidade_comercial, v_unidade);
    end if;
    v_total := v_total + 1;
  end loop;

  perform set_config('app.regularizacao_historico', '', true);
  return jsonb_build_object('regularizadas', v_total, 'motivo', v_motivo);
end;
$$;

comment on function public.regularizar_historico_compras(jsonb, text) is
  'Regularizacao ASSISTIDA do historico de compras (0086), exclusiva de proprietario_admin: grava fator de conversao (e, se informado, a unidade comercial e a unidade-base a que o fator se refere) em linhas existentes, guardando o ORIGINAL na primeira regularizacao (fator_original/unidade_comercial_original), com motivo obrigatorio, classificacao obrigatoria (conversao_status: comprovada -- com evidencia objetiva -- ou inconsistente) e auditoria por linha. Quantidade, preco, data, fornecedor e pedido nunca mudam (o gatilho de protecao garante). SECURITY DEFINER.';

revoke execute on function public.regularizar_historico_compras(jsonb, text) from public, anon, service_role;
grant execute on function public.regularizar_historico_compras(jsonb, text) to authenticated;

COMMIT;

-- ============================================================
-- ROLLBACK (execute manualmente se precisar desfazer esta migration)
-- ============================================================
-- Depois de alguma regularizacao real, NAO apagar as colunas *_original:
-- restaure antes os valores originais (update ... set fator_conversao_base
-- = fator_original, unidade_comercial = unidade_comercial_original where
-- regularizado_em is not null) com o gatilho da 0026 ja restaurado.
-- Restaurar produtos_historico_compras_protecao a partir do corpo da 0026, e:
-- BEGIN;
--   drop function if exists public.regularizar_historico_compras(jsonb, text);
--   drop trigger if exists produto_fornecedores_composicao on public.produto_fornecedores;
--   drop function if exists public.produto_fornecedores_composicao();
--   drop index if exists public.produto_fornecedores_habitual_unico_idx;
--   alter table public.produto_fornecedores drop constraint if exists produto_fornecedores_composicao_completa_check;
--   alter table public.produto_fornecedores drop column if exists habitual, drop column if exists composicao_unidade,
--     drop column if exists composicao_conteudo, drop column if exists composicao_qtd;
--   alter table public.produtos_historico_compras drop column if exists unidade_base_presumida, drop column if exists conversao_status, drop column if exists regularizacao_motivo, drop column if exists regularizado_por,
--     drop column if exists regularizado_em, drop column if exists unidade_base_regularizada,
--     drop column if exists unidade_comercial_original, drop column if exists fator_original,
--     drop column if exists apresentacao_descricao;
--   drop function if exists public.descricao_apresentacao(uuid);
--   drop function if exists public.fator_unidade_conhecida(text, text);
-- COMMIT;
