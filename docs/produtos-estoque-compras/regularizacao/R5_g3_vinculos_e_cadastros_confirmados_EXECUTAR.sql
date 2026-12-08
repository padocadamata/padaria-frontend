-- =====================================================================
-- PADOCA DA MATA | Bloco 3 — CONSOLIDAÇÃO CADASTRAL G3 (dados confirmados)
-- R5 — VÍNCULOS G3 E CADASTROS CONFIRMADOS PELOS PROPRIETÁRIOS (v1.1)
-- =====================================================================
-- v1.1: as definições já confirmadas pelos proprietários entram SOZINHAS,
-- sem digitar IDs (ver "PREENCHIMENTO AUTOMÁTICO" abaixo):
--   * EANs INATIVOS confirmados -> cadastro inativado, só se existir o
--     cadastro com o EAN ATIVO do mesmo item:
--       OVO BRANCO 7897372300226 (ativo 7897624400025)
--       OVO VERMELHO 7897372300523 (ativo 7897624400063)
--       BISC PASSATEMPO CHOCOLATE 7891000457368 (ativo 7891000241356)
--   * QUEIJO MUSSARELA - SCALA (descontinuado, inativo no G3, sem compras):
--     código G3 130 LIBERADO (vira nulo) e cadastro inativado. Guarda: aborta
--     se houver compra ou ficha técnica ligada a ele. O 130 NÃO é passado ao
--     Passatempo (código histórico ≠ código vigente).
-- As demais listas continuam VAZIAS POR PADRÃO: só gravam o que vier das
-- consultas 13/14 depois da decisão dos proprietários.
--   _vinculos   : grava produtos.codigo_g3 em produto SEM código (ações 3/4).
--   _cadastros  : cria produto novo (ação 5 "cadastrar") com nome e código G3,
--                 SEM unidade, seção ou categoria (classificação pendente).
--   _inativar   : produtos.ativo = false só para itens confirmados como fora
--                 de comercialização (EANs inativos: automático).
--   _liberar_codigo: codigo_g3 -> nulo e ativo = false (Scala: automático).
-- Guardas (abortam TUDO se violadas):
--   * produto do vínculo já tem código G3            -> não sobrescreve;
--   * código já usado por outro produto              -> não duplica;
--   * código sem nenhuma venda importada             -> não vincula;
--   * código 34 nunca é vinculado a PÃO DE QUEIJO RECHEADO (decisão:
--     COQUETEL ≠ RECHEADO).
-- Nunca altera vendas importadas, nunca funde/exclui IDs, nunca inativa
-- por falta de venda. Auditoria em logs_auditoria.
-- SEGURO POR PADRÃO (v_gravar = false): SIMULAÇÃO. O script para no fim com
-- "SIMULACAO -- nada foi gravado" e o resumo na mensagem de erro; tudo é
-- desfeito (o SQL Editor executa o arquivo inteiro numa transação só).
-- Depois de conferir, troque v_gravar para true (procure GRAVAR) e rode o
-- arquivo INTEIRO de novo: grava tudo junto e mostra o resumo.
-- =====================================================================

create temp table _vinculos(produto_id uuid primary key, codigo_g3 text not null) on commit drop;
create temp table _cadastros(nome text primary key, codigo_g3 text not null) on commit drop;
create temp table _inativar(produto_id uuid primary key, motivo text not null) on commit drop;
create temp table _liberar_codigo(produto_id uuid primary key, motivo text not null) on commit drop;

-- PREENCHIMENTO AUTOMÁTICO (definições confirmadas -- não editar)
insert into _inativar
select p.id, 'EAN ' || e.inativo || ' inativo (confirmado pelos proprietarios); ativo: ' || e.ativo
from (values ('7897372300226', '7897624400025'), ('7897372300523', '7897624400063'), ('7891000457368', '7891000241356')) e(inativo, ativo)
join public.produtos p on btrim(p.codigo_barras) = e.inativo and p.ativo
where exists (select 1 from public.produtos a where btrim(a.codigo_barras) = e.ativo and a.id <> p.id)
on conflict do nothing;

insert into _liberar_codigo
select p.id, 'QUEIJO MUSSARELA - SCALA descontinuado, inativo no G3: codigo 130 liberado (confirmado pelos proprietarios)'
from public.produtos p
where btrim(coalesce(p.codigo_g3, '')) = '130' and p.nome ilike '%mussarela%' and p.nome ilike '%scala%';

-- insert into _vinculos values ('<produto_id>', '<codigo>');
-- insert into _cadastros values ('<NOME IGUAL A DESCRICAO MAIS RECENTE>', '<codigo>');
-- insert into _inativar values ('<produto_id>', 'apresentacao fora de comercializacao (confirmado em dd/mm)');

DO $$
declare v_erro text;
begin
  select string_agg(msg, E'\n') into v_erro from (
    select 'vinculo: produto ' || v.produto_id || ' ja tem codigo G3 ' || p.codigo_g3 as msg
      from _vinculos v join public.produtos p on p.id = v.produto_id where nullif(btrim(p.codigo_g3), '') is not null
    union all
    select 'vinculo: produto ' || v.produto_id || ' nao existe' from _vinculos v where not exists (select 1 from public.produtos p where p.id = v.produto_id)
    union all
    select 'codigo ' || x.codigo_g3 || ' ja usado pelo produto ' || p.nome
      from (select codigo_g3 from _vinculos union all select codigo_g3 from _cadastros) x
      join public.produtos p on lower(btrim(p.codigo_g3)) = lower(btrim(x.codigo_g3))
    union all
    select 'codigo ' || x.codigo_g3 || ' repetido nas listas' from (select codigo_g3 from _vinculos union all select codigo_g3 from _cadastros) x
      group by x.codigo_g3 having count(*) > 1
    union all
    select 'codigo ' || x.codigo_g3 || ' sem venda importada'
      from (select codigo_g3 from _vinculos union all select codigo_g3 from _cadastros) x
      where not exists (select 1 from public.g3_venda_itens i where lower(btrim(i.codigo)) = lower(btrim(x.codigo_g3)))
    union all
    select 'codigo 34 nao pode ir para ' || p.nome || ' (COQUETEL <> RECHEADO)'
      from _vinculos v join public.produtos p on p.id = v.produto_id
      where btrim(v.codigo_g3) = '34' and p.nome ilike '%recheado%'
    union all
    select 'cadastro: ja existe produto com o nome ' || c.nome from _cadastros c
      join public.produtos p on upper(btrim(p.nome)) = upper(btrim(c.nome))
    union all
    select 'liberar codigo: ' || p.nome || ' tem ' || count(h.id) || ' compra(s) no historico'
      from _liberar_codigo l join public.produtos p on p.id = l.produto_id
      join public.produtos_historico_compras h on h.produto_id = p.id group by p.nome
    union all
    select 'liberar codigo: ' || p.nome || ' tem ficha tecnica (' || r.nome || ')'
      from _liberar_codigo l join public.produtos p on p.id = l.produto_id
      join public.receitas r on r.catalogo_produto_id = p.id
  ) e;
  if v_erro is not null then
    raise exception 'R5 abortado, nada gravado:%', E'\n' || v_erro;
  end if;
end $$;

update public.produtos p set codigo_g3 = v.codigo_g3 from _vinculos v where v.produto_id = p.id;
insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
select 'produtos', produto_id::text, 'consolidacao_g3', 'codigo_g3', null, codigo_g3 from _vinculos;

with novos as (
  insert into public.produtos (nome, codigo_g3) select nome, codigo_g3 from _cadastros returning id, nome, codigo_g3
)
insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
select 'produtos', id::text, 'consolidacao_g3', 'cadastro', null, nome || ' (' || codigo_g3 || ')' from novos;

update public.produtos p set ativo = false from _inativar i where i.produto_id = p.id and p.ativo;
insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
select 'produtos', produto_id::text, 'consolidacao_g3', 'ativo', 'true', 'false: ' || motivo from _inativar;

insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
select 'produtos', p.id::text, 'consolidacao_g3', 'codigo_g3', p.codigo_g3, 'null: ' || l.motivo
from _liberar_codigo l join public.produtos p on p.id = l.produto_id;
insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
select 'produtos', p.id::text, 'consolidacao_g3', 'ativo', p.ativo::text, 'false: ' || l.motivo
from _liberar_codigo l join public.produtos p on p.id = l.produto_id where p.ativo;
update public.produtos p set codigo_g3 = null, ativo = false from _liberar_codigo l where l.produto_id = p.id;

-- ===================== TRAVA DE GRAVAÇÃO =====================
DO $$
declare
  v_gravar boolean := false;   -- <<< GRAVAR: troque para true só depois de conferir a simulação
  v_resumo text;
begin
  select string_agg(r::text, ' | ') into v_resumo from (select 'vinculo' as lista, p.nome || ' -> ' || v.codigo_g3 as item from _vinculos v join public.produtos p on p.id = v.produto_id union all select 'cadastro novo', c.nome || ' (' || c.codigo_g3 || ')' from _cadastros c union all select 'inativar', p.nome || ' -- ' || i.motivo from _inativar i join public.produtos p on p.id = i.produto_id union all select 'liberar codigo', p.nome || ' -- ' || l.motivo from _liberar_codigo l join public.produtos p on p.id = l.produto_id) r;
  if not v_gravar then
    raise exception 'SIMULACAO -- nada foi gravado. Resumo: %', coalesce(v_resumo, '(nada a alterar)');
  end if;
end $$;

select 'vinculos' as lista, count(*) from _vinculos
union all select 'cadastros', count(*) from _cadastros
union all select 'inativados (EAN inativo)', count(*) from _inativar
union all select 'codigo G3 liberado', count(*) from _liberar_codigo;

-- Fim. Sem BEGIN/COMMIT: o editor grava o arquivo inteiro de uma vez, ou nada.
