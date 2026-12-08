-- 0085_produtos_estoque.sql
-- ESTOQUE GERENCIAL PARA COMPRAS + SOLICITACOES EM LOTE + PERMISSOES
-- (frente "Produtos, Ficha Tecnica, Estoque e Compras", Bloco 2).
--
-- Numeracao: origin/main = e40db85, migrations 0001..0084 aplicadas; 0085
-- e o proximo numero livre. A 0086 (apresentacoes comerciais e
-- regularizacao do historico) e independente desta e pode ser aplicada
-- depois.
--
-- ============================================================
-- DESENHO (PROPOSTA.md v3.0, secoes 7, 8 e 9.1)
-- ============================================================
--   1) public.produtos_estoque -- 1 linha por produto (1:1), so para quem
--      participa do controle. Conferencia FISICA MANUAL: nada aqui e
--      movimentado por venda, producao ou recebimento. NAO reutiliza
--      estoque_movimentacoes (livro-razao dos Sacos Fechados, 0041/0042).
--        * NULL = "nao informado / nao conferido"; 0 = zero de verdade.
--        * unidade_controle/fator_controle/unidade_base_controle e
--          peso_saco_kg_controle sao FOTOGRAFIAS do momento da
--          configuracao: se o cadastro mudar depois, a tela marca a linha
--          como "Unidade alterada -- revisar" (nada e reinterpretado).
--        * unidade_controle = 'saco': minimo em sacos fechados; o atual
--          vem do saldo do modulo Sacos (nunca gravado aqui).
--   2) Escrita SO pela RPC salvar_estoque_lote (sem policy de escrita):
--        * permissao por campo: atual/confirmacao exigem estoque.conferir;
--          controlar/unidade/minimo/dias exigem estoque.configurar;
--        * conferido_em muda ao informar o atual OU confirmar a
--          conferencia (mesmo com a mesma quantidade); mudar so o minimo
--          NAO e conferencia (minimo_atualizado_em);
--        * concorrencia: cada linha leva o atualizado_em lido pela tela;
--          linha alterada por outra pessoa depois disso NAO e gravada
--          (volta em "conflitos"), as demais seguem;
--        * trocar unidade/fator exige reinformar minimo e atual.
--   3) criar_solicitacoes_pedido_lote -- inclui varios produtos nas
--      Solicitacoes de uma vez, TUDO OU NADA, chamando a
--      criar_solicitacao_pedido existente (0043) item a item (mesmas
--      validacoes, permissao e snapshot de unidade). Modo
--      p_somente_verificar devolve so os avisos de duplicidade (contagens,
--      sem expor a lista de solicitacoes).
--   4) Permissoes novas, concedidas SO a proprietario_admin:
--      estoque.visualizar, estoque.conferir, estoque.configurar,
--      compras.analisar (Dashboard/Analise de compras).
--   Nenhuma permissao existente e alterada. Nenhuma tabela existente e
--   alterada. Nenhum dado existente e tocado.
--
-- Aplicacao: manual, pelo SQL Editor, depois da PRE
-- (0085_pre_auditoria_produtos_estoque_EXECUTAR.sql) e seguida da POS.

BEGIN;

-- ============================================================
-- 0. Guarda de ambiente
-- ============================================================
DO $$
begin
  if to_regclass('public.produtos') is null
     or to_regclass('public.produto_fornecedores') is null
     or to_regclass('public.pedidos_solicitacoes') is null
     or to_regclass('public.pedido_itens') is null
     or to_regclass('public.logs_auditoria') is null
     or to_regclass('public.permissoes') is null
     or to_regclass('public.perfil_permissoes') is null
     or to_regprocedure('public.has_permissao(text)') is null
     or to_regprocedure('public.criar_solicitacao_pedido(uuid,text,numeric,date,text)') is null then
    raise exception '0085 abortada: objetos base nao encontrados (produtos/produto_fornecedores/pedidos_solicitacoes/pedido_itens/logs_auditoria/permissoes/perfil_permissoes/has_permissao/criar_solicitacao_pedido).';
  end if;
  if not exists (select 1 from public.perfis where nome = 'proprietario_admin') then
    raise exception '0085 abortada: perfil proprietario_admin nao encontrado.';
  end if;
  if to_regclass('public.produtos_estoque') is not null
     or exists (select 1 from public.permissoes where codigo in ('estoque.visualizar', 'estoque.conferir', 'estoque.configurar', 'compras.analisar')) then
    raise exception '0085 abortada: objetos desta migration ja existem -- migration ja parece aplicada.';
  end if;
end $$;


-- ============================================================
-- 1. Tabela produtos_estoque
-- ============================================================
create table public.produtos_estoque (
  produto_id             uuid primary key references public.produtos(id) on delete restrict,
  controlar              boolean not null default false,
  unidade_controle       text not null,
  fator_controle         numeric(14,4) not null default 1,
  unidade_base_controle  text,
  peso_saco_kg_controle  numeric(10,3),
  estoque_minimo         numeric(12,3),
  estoque_atual          numeric(12,3),
  conferido_em           timestamptz,
  conferido_por          uuid references auth.users(id) on delete set null,
  minimo_atualizado_em   timestamptz,
  dias_compra            smallint[],
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz not null default now(),
  atualizado_por         uuid references auth.users(id) on delete set null,

  constraint produtos_estoque_unidade_nao_vazia_check check (btrim(unidade_controle) <> ''),
  constraint produtos_estoque_fator_positivo_check check (fator_controle > 0),
  constraint produtos_estoque_minimo_nao_negativo_check check (estoque_minimo is null or estoque_minimo >= 0),
  constraint produtos_estoque_atual_nao_negativo_check check (estoque_atual is null or estoque_atual >= 0),
  constraint produtos_estoque_saco_coerente_check check (
    (unidade_controle = 'saco' and estoque_atual is null and peso_saco_kg_controle is not null and peso_saco_kg_controle > 0)
    or (unidade_controle <> 'saco' and peso_saco_kg_controle is null)),
  constraint produtos_estoque_dias_validos_check check (
    dias_compra is null or (dias_compra <@ array[1,2,3,4,5,6,7]::smallint[] and cardinality(dias_compra) <= 7))
);

comment on table public.produtos_estoque is
  'Estoque GERENCIAL para compras (0085): conferencia fisica manual, minimo e dias preferenciais de compra, 1 linha por produto. NULL = nao informado (diferente de 0). Nada movimenta este estoque automaticamente; NAO e o livro-razao dos Sacos (estoque_movimentacoes). unidade_controle/fator_controle/unidade_base_controle/peso_saco_kg_controle sao fotografias da configuracao: a tela compara com o cadastro atual e marca "Unidade alterada" sem reinterpretar nada. Escrita SOMENTE via salvar_estoque_lote (sem policy de escrita).';
comment on column public.produtos_estoque.unidade_controle is
  'Unidade em que o estoque e conferido: a unidade-base do produto, uma apresentacao fechada (ex.: PCT com fator_controle=100) ou ''saco'' (minimo em sacos fechados; atual vem do modulo Sacos).';
comment on column public.produtos_estoque.fator_controle is
  'Unidades-base por 1 unidade de controle (1 quando a conferencia e na propria unidade-base). Converte a necessidade para a unidade da solicitacao.';
comment on column public.produtos_estoque.conferido_em is
  'Ultima conferencia FISICA: muda ao informar o atual ou confirmar a conferencia (mesmo com a mesma quantidade). Mudar so o minimo nao altera.';

alter table public.produtos_estoque enable row level security;

create policy produtos_estoque_select on public.produtos_estoque
  for select to authenticated
  using ((select public.has_permissao('estoque.visualizar')));

revoke insert, update, delete on public.produtos_estoque from anon, authenticated;
grant select on public.produtos_estoque to authenticated;


-- ============================================================
-- 2. Permissoes novas (so proprietario_admin)
-- ============================================================
insert into public.permissoes (codigo, modulo, acao, descricao) values
  ('estoque.visualizar', 'estoque', 'visualizar',
   'Ver a aba Produtos > Estoque e a secao Estoque do cadastro (produtos_estoque, 0085). Nao da acesso a precos, fornecedores nem historico de compras.'),
  ('estoque.conferir', 'estoque', 'conferir',
   'Registrar a conferencia fisica (estoque atual e confirmacao de conferencia) via salvar_estoque_lote. Nao permite mudar minimo, participacao ou dias de compra.'),
  ('estoque.configurar', 'estoque', 'configurar',
   'Configurar o estoque gerencial: controlar ou nao o produto, unidade de conferencia, estoque minimo e dias preferenciais de compra (salvar_estoque_lote).'),
  ('compras.analisar', 'compras', 'analisar',
   'Ver a inteligencia gerencial de compras (Pedidos > Dashboard e Analise por produto). Exige tambem catalogo_produtos.visualizar pela RLS do historico de compras.')
on conflict (codigo) do nothing;

insert into public.perfil_permissoes (perfil, permissao)
select 'proprietario_admin', c
from unnest(array['estoque.visualizar', 'estoque.conferir', 'estoque.configurar', 'compras.analisar']) c
on conflict do nothing;


-- ============================================================
-- 3. RPC salvar_estoque_lote
-- ============================================================
-- p_linhas: array de objetos. Chaves (todas opcionais menos produto_id):
--   produto_id, atualizado_em_esperado (null = linha ainda nao existe),
--   controlar, unidade_controle, fator_controle, peso_saco_kg_controle,
--   estoque_minimo, estoque_atual, confirmar_conferencia, dias_compra.
-- Chave AUSENTE = nao mexer; chave presente com null = limpar (minimo/atual).
-- Devolve {salvas, conflitos[], linhas[]}.
create or replace function public.salvar_estoque_lote(p_linhas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item          jsonb;
  v_produto       public.produtos%rowtype;
  v_atual_row     public.produtos_estoque%rowtype;
  v_nova          public.produtos_estoque%rowtype;
  v_existe        boolean;
  v_conferir      boolean := (select public.has_permissao('estoque.conferir'));
  v_configurar    boolean := (select public.has_permissao('estoque.configurar'));
  v_quer_conferir boolean;
  v_quer_config   boolean;
  v_mudou_unidade boolean;
  v_conflitos     jsonb := '[]'::jsonb;
  v_linhas        jsonb := '[]'::jsonb;
  v_salvas        integer := 0;
  v_esperado      timestamptz;
  v_num           numeric;
  v_unidade_base  text;
begin
  if auth.uid() is null then
    raise exception 'salvar_estoque_lote: requer sessao autenticada.';
  end if;
  if not (v_conferir or v_configurar) then
    raise exception using errcode = '42501', message = 'salvar_estoque_lote: requer estoque.conferir ou estoque.configurar.';
  end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'salvar_estoque_lote: informe ao menos uma linha.';
  end if;
  if jsonb_array_length(p_linhas) > 500 then
    raise exception 'salvar_estoque_lote: no maximo 500 linhas por gravacao.';
  end if;

  for v_item in select value from jsonb_array_elements(p_linhas)
  loop
    if jsonb_typeof(v_item) <> 'object' or (v_item->>'produto_id') is null then
      raise exception 'salvar_estoque_lote: linha sem produto_id.';
    end if;

    v_quer_conferir := v_item ? 'estoque_atual' or coalesce((v_item->>'confirmar_conferencia')::boolean, false);
    v_quer_config := v_item ? 'controlar' or v_item ? 'unidade_controle' or v_item ? 'fator_controle'
                     or v_item ? 'peso_saco_kg_controle' or v_item ? 'estoque_minimo' or v_item ? 'dias_compra';
    if v_quer_conferir and not v_conferir then
      raise exception using errcode = '42501', message = 'salvar_estoque_lote: registrar conferencia exige estoque.conferir.';
    end if;
    if v_quer_config and not v_configurar then
      raise exception using errcode = '42501', message = 'salvar_estoque_lote: configurar minimo/participacao/unidade/dias exige estoque.configurar.';
    end if;

    select * into v_produto from public.produtos where id = (v_item->>'produto_id')::uuid;
    if v_produto.id is null then
      raise exception 'salvar_estoque_lote: produto % nao encontrado.', v_item->>'produto_id';
    end if;

    select * into v_atual_row from public.produtos_estoque where produto_id = v_produto.id for update;
    v_existe := found;
    v_esperado := nullif(v_item->>'atualizado_em_esperado', '')::timestamptz;

    -- Concorrencia: so grava se a linha esta como a tela leu.
    if (v_existe and v_esperado is distinct from v_atual_row.atualizado_em)
       or (not v_existe and v_esperado is not null) then
      v_conflitos := v_conflitos || to_jsonb(v_produto.id::text);
      continue;
    end if;

    v_unidade_base := nullif(upper(btrim(coalesce(v_produto.unidade_medida, ''))), '');

    if v_existe then
      v_nova := v_atual_row;
    else
      v_nova := null;
      v_nova.produto_id := v_produto.id;
      v_nova.controlar := false;
      v_nova.unidade_controle := coalesce(nullif(btrim(v_item->>'unidade_controle'), ''), v_unidade_base);
      v_nova.fator_controle := 1;
      v_nova.unidade_base_controle := v_unidade_base;
      v_nova.criado_em := now();
      if v_nova.unidade_controle is null then
        raise exception 'salvar_estoque_lote: o produto "%" nao tem unidade-base; informe a unidade no cadastro antes de controlar o estoque.', v_produto.nome;
      end if;
    end if;

    -- Unidade de controle / fator / peso do saco
    v_mudou_unidade := false;
    if v_item ? 'unidade_controle' and nullif(btrim(v_item->>'unidade_controle'), '') is distinct from v_nova.unidade_controle then
      v_nova.unidade_controle := nullif(btrim(v_item->>'unidade_controle'), '');
      v_mudou_unidade := v_existe;
    end if;
    if v_item ? 'fator_controle' then
      v_num := (v_item->>'fator_controle')::numeric;
      if v_num is null or v_num <= 0 then
        raise exception 'salvar_estoque_lote: fator de controle deve ser maior que zero ("%").', v_produto.nome;
      end if;
      if v_num is distinct from v_nova.fator_controle then
        v_nova.fator_controle := v_num;
        v_mudou_unidade := v_mudou_unidade or v_existe;
      end if;
    end if;
    if v_item ? 'peso_saco_kg_controle' then
      v_num := (v_item->>'peso_saco_kg_controle')::numeric;
      if v_num is distinct from v_nova.peso_saco_kg_controle then
        v_nova.peso_saco_kg_controle := v_num;
        v_mudou_unidade := v_mudou_unidade or v_existe;
      end if;
    end if;
    if v_nova.unidade_controle is null then
      raise exception 'salvar_estoque_lote: unidade de controle vazia ("%").', v_produto.nome;
    end if;
    if v_mudou_unidade then
      -- Nova unidade: nada e reinterpretado -- exige minimo e atual na nova unidade.
      if not (v_item ? 'estoque_minimo') or (v_nova.unidade_controle <> 'saco' and not (v_item ? 'estoque_atual')) then
        raise exception 'salvar_estoque_lote: ao trocar a unidade de controle de "%", informe o minimo e o atual na nova unidade.', v_produto.nome;
      end if;
      v_nova.unidade_base_controle := v_unidade_base;
    end if;
    if v_nova.unidade_controle = 'saco' then
      v_nova.estoque_atual := null;
    end if;

    if v_item ? 'controlar' then
      v_nova.controlar := coalesce((v_item->>'controlar')::boolean, false);
    end if;

    if v_item ? 'estoque_minimo' then
      v_num := (v_item->>'estoque_minimo')::numeric;
      if v_num is not null and v_num < 0 then
        raise exception 'salvar_estoque_lote: estoque minimo nao pode ser negativo ("%").', v_produto.nome;
      end if;
      if v_num is distinct from v_nova.estoque_minimo then
        v_nova.estoque_minimo := v_num;
        v_nova.minimo_atualizado_em := now();
      end if;
    end if;

    if v_item ? 'estoque_atual' then
      if v_nova.unidade_controle = 'saco' then
        raise exception 'salvar_estoque_lote: o atual de "%" vem do modulo Sacos Fechados e nao e informado aqui.', v_produto.nome;
      end if;
      v_num := (v_item->>'estoque_atual')::numeric;
      if v_num is not null and v_num < 0 then
        raise exception 'salvar_estoque_lote: estoque atual nao pode ser negativo ("%").', v_produto.nome;
      end if;
      v_nova.estoque_atual := v_num;
    end if;
    if v_quer_conferir then
      if v_nova.unidade_controle = 'saco' then
        raise exception 'salvar_estoque_lote: a conferencia de "%" e feita no modulo Sacos Fechados.', v_produto.nome;
      end if;
      v_nova.conferido_em := now();
      v_nova.conferido_por := auth.uid();
    end if;

    if v_item ? 'dias_compra' then
      if jsonb_typeof(v_item->'dias_compra') = 'null' then
        v_nova.dias_compra := null;
      else
        v_nova.dias_compra := array(select distinct x::smallint from jsonb_array_elements_text(v_item->'dias_compra') x order by 1);
        if cardinality(v_nova.dias_compra) = 0 then
          v_nova.dias_compra := null;
        end if;
      end if;
    end if;

    v_nova.atualizado_em := clock_timestamp();
    v_nova.atualizado_por := auth.uid();

    if v_existe then
      update public.produtos_estoque set
        controlar = v_nova.controlar, unidade_controle = v_nova.unidade_controle, fator_controle = v_nova.fator_controle,
        unidade_base_controle = v_nova.unidade_base_controle, peso_saco_kg_controle = v_nova.peso_saco_kg_controle,
        estoque_minimo = v_nova.estoque_minimo, estoque_atual = v_nova.estoque_atual,
        conferido_em = v_nova.conferido_em, conferido_por = v_nova.conferido_por,
        minimo_atualizado_em = v_nova.minimo_atualizado_em, dias_compra = v_nova.dias_compra,
        atualizado_em = v_nova.atualizado_em, atualizado_por = v_nova.atualizado_por
      where produto_id = v_nova.produto_id;
    else
      insert into public.produtos_estoque values (v_nova.*);
    end if;

    -- Auditoria: um registro por campo alterado.
    insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
    select 'produtos_estoque', v_nova.produto_id::text, case when v_existe then 'editou' else 'criou' end, k,
           case when v_existe then to_jsonb(v_atual_row)->>k end, to_jsonb(v_nova)->>k
    from unnest(array['controlar', 'unidade_controle', 'fator_controle', 'peso_saco_kg_controle', 'estoque_minimo',
                      'estoque_atual', 'conferido_em', 'dias_compra']) k
    where not v_existe or (to_jsonb(v_atual_row)->k) is distinct from (to_jsonb(v_nova)->k);

    v_salvas := v_salvas + 1;
    v_linhas := v_linhas || to_jsonb(v_nova);
  end loop;

  return jsonb_build_object('salvas', v_salvas, 'conflitos', v_conflitos, 'linhas', v_linhas);
end;
$$;

comment on function public.salvar_estoque_lote(jsonb) is
  'Unico caminho de escrita em produtos_estoque (0085). Varias linhas numa requisicao; permissao por campo (atual/confirmacao: estoque.conferir; controlar/unidade/minimo/dias: estoque.configurar); conferido_em muda ao informar o atual ou confirmar (mesma quantidade inclusive), nunca so pelo minimo; concorrencia por atualizado_em_esperado (linha divergente volta em conflitos, demais seguem); trocar unidade/fator exige reinformar minimo e atual; unidade saco nunca grava atual; auditoria por campo em logs_auditoria. SECURITY DEFINER.';

revoke execute on function public.salvar_estoque_lote(jsonb) from public, anon, service_role;
grant execute on function public.salvar_estoque_lote(jsonb) to authenticated;


-- ============================================================
-- 4. RPC criar_solicitacoes_pedido_lote
-- ============================================================
-- p_itens: [{produto_id, quantidade, observacao?}]. Tudo ou nada.
-- p_somente_verificar = true: nada e gravado; devolve so os avisos.
-- Devolve {criadas[], avisos[{produto_id, solicitacoes_pendentes,
--          quantidade_pendente, pedidos_aguardando, quantidade_aguardando}]}.
create or replace function public.criar_solicitacoes_pedido_lote(
  p_itens             jsonb,
  p_data_solicitacao  date,
  p_observacao        text default null,
  p_somente_verificar boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item     jsonb;
  v_indice   integer := 0;
  v_criada   public.pedidos_solicitacoes;
  v_criadas  jsonb := '[]'::jsonb;
  v_avisos   jsonb;
  v_ids      uuid[];
  v_qtd      numeric;
begin
  if auth.uid() is null then
    raise exception 'criar_solicitacoes_pedido_lote: requer sessao autenticada.';
  end if;
  if not (select public.has_permissao('pedidos_solicitacoes.inserir')) then
    raise exception using errcode = '42501', message = 'criar_solicitacoes_pedido_lote: requer a permissao pedidos_solicitacoes.inserir.';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'criar_solicitacoes_pedido_lote: informe ao menos um produto.';
  end if;
  if jsonb_array_length(p_itens) > 200 then
    raise exception 'criar_solicitacoes_pedido_lote: no maximo 200 produtos por vez.';
  end if;

  select array_agg(distinct (x->>'produto_id')::uuid) into v_ids
  from jsonb_array_elements(p_itens) x where (x->>'produto_id') is not null;

  select coalesce(jsonb_agg(jsonb_build_object(
           'produto_id', p.id,
           'solicitacoes_pendentes', (select count(*) from public.pedidos_solicitacoes s where s.produto_id = p.id and s.status = 'pendente'),
           'quantidade_pendente', (select sum(s.quantidade) from public.pedidos_solicitacoes s where s.produto_id = p.id and s.status = 'pendente'),
           'unidade_pendente', (select min(s.unidade) from public.pedidos_solicitacoes s where s.produto_id = p.id and s.status = 'pendente'),
           'pedidos_aguardando', (select count(distinct i.pedido_id) from public.pedido_itens i join public.pedidos pd on pd.id = i.pedido_id
                                   where i.produto_id = p.id and pd.status = 'aguardando_entrega'),
           'quantidade_aguardando', (select sum(i.quantidade_pedida) from public.pedido_itens i join public.pedidos pd on pd.id = i.pedido_id
                                      where i.produto_id = p.id and pd.status = 'aguardando_entrega'),
           'unidade_aguardando', (select min(i.unidade) from public.pedido_itens i join public.pedidos pd on pd.id = i.pedido_id
                                   where i.produto_id = p.id and pd.status = 'aguardando_entrega'),
           'previsao_entrega', (select min(pd.previsao_entrega) from public.pedido_itens i join public.pedidos pd on pd.id = i.pedido_id
                                 where i.produto_id = p.id and pd.status = 'aguardando_entrega'))), '[]'::jsonb)
    into v_avisos
  from public.produtos p where p.id = any(coalesce(v_ids, '{}'));

  if p_somente_verificar then
    return jsonb_build_object('criadas', '[]'::jsonb, 'avisos', v_avisos);
  end if;

  for v_item in select value from jsonb_array_elements(p_itens)
  loop
    v_indice := v_indice + 1;
    if (v_item->>'produto_id') is null then
      raise exception 'criar_solicitacoes_pedido_lote: item % sem produto.', v_indice;
    end if;
    begin
      v_qtd := (v_item->>'quantidade')::numeric;
    exception when others then
      raise exception 'criar_solicitacoes_pedido_lote: item % com quantidade invalida.', v_indice;
    end;
    if v_qtd is null or v_qtd <= 0 then
      raise exception 'criar_solicitacoes_pedido_lote: item % -- quantidade deve ser maior que zero.', v_indice;
    end if;
    -- Mesmas validacoes/permissao/snapshot de unidade do fluxo atual (0043).
    v_criada := public.criar_solicitacao_pedido(
      (v_item->>'produto_id')::uuid, null, v_qtd, p_data_solicitacao,
      coalesce(nullif(btrim(v_item->>'observacao'), ''), p_observacao));
    v_criadas := v_criadas || to_jsonb(v_criada);
  end loop;

  return jsonb_build_object('criadas', v_criadas, 'avisos', v_avisos);
end;
$$;

comment on function public.criar_solicitacoes_pedido_lote(jsonb, date, text, boolean) is
  'Inclui varios produtos nas Solicitacoes de compra de uma vez, TUDO OU NADA (0085): valida cada item e chama criar_solicitacao_pedido (0043) -- mesmas validacoes, permissao pedidos_solicitacoes.inserir e snapshot de descricao/unidade. Ate 200 itens. p_somente_verificar=true nao grava e devolve so os avisos de duplicidade (contagens/quantidades de solicitacoes pendentes e pedidos aguardando entrega). SECURITY DEFINER.';

revoke execute on function public.criar_solicitacoes_pedido_lote(jsonb, date, text, boolean) from public, anon, service_role;
grant execute on function public.criar_solicitacoes_pedido_lote(jsonb, date, text, boolean) to authenticated;

COMMIT;

-- ============================================================
-- ROLLBACK (execute manualmente se precisar desfazer esta migration)
-- ============================================================
-- Seguro enquanto produtos_estoque estiver vazia ou quando os dados de
-- estoque puderem ser descartados (nao ha outro dado envolvido).
-- BEGIN;
--   drop function if exists public.criar_solicitacoes_pedido_lote(jsonb, date, text, boolean);
--   drop function if exists public.salvar_estoque_lote(jsonb);
--   drop table if exists public.produtos_estoque;
--   delete from public.usuario_permissoes where permissao in ('estoque.visualizar','estoque.conferir','estoque.configurar','compras.analisar');
--   delete from public.perfil_permissoes where permissao in ('estoque.visualizar','estoque.conferir','estoque.configurar','compras.analisar');
--   delete from public.permissoes where codigo in ('estoque.visualizar','estoque.conferir','estoque.configurar','compras.analisar');
-- COMMIT;
