-- =====================================================================
-- PADOCA DA MATA | Bloco 3 — REGULARIZAÇÃO DO HISTÓRICO (v1.2)
-- R4 — GRUPOS DECIDIDOS PELOS PROPRIETÁRIOS (A2/B1/B2/B3, palito, R3)
-- =====================================================================
-- Aplica um fator a GRUPOS de compras que os proprietários confirmaram
-- (ex.: palito de chocolate, compras em CX com fator 2 — SÓ as compras em
-- que houver evidência, nunca pela diferença de preço sozinha).
-- Cada grupo = produto + fornecedor + unidade comercial (+ período opcional).
-- Ação por grupo:
--   'comprovar'     -> fator informado + EVIDÊNCIA OBJETIVA da unidade e da
--                      apresentação daquelas compras (ex.: "NF 1234: caixa
--                      2 KG"), conversao_status = 'comprovada'. Entra nas
--                      comparações; também devolve à comparação uma compra
--                      que o R3 marcou como ambígua. Sem evidência, aborta.
--                      Preço coerente NÃO é evidência.
--   'inconsistente' -> fator mantido, conversao_status = 'inconsistente'
--                      (fora das comparações; valores preservados).
-- VAZIO POR PADRÃO: sem linhas em _grupos, nada acontece.
--
-- Como preencher:
--   1) rode a consulta 11 e o R1 (caso 3) e escolha os grupos;
--   2) inclua uma linha por grupo em _grupos (ids copiados das consultas);
--   3) preencha v_admin (proprietario_admin ativo) e o motivo;
--   4) rode: é uma SIMULAÇÃO (v_gravar = false) -- para com "SIMULACAO -- nada
--      foi gravado" e o que seria regularizado; confira, troque v_gravar para
--      true (procure GRAVAR) e rode o arquivo inteiro de novo.
-- =====================================================================

create temp table _grupos(
  produto_id uuid not null,
  fornecedor_id uuid not null,
  unidade_comercial text not null,      -- como está gravada no histórico (ex.: 'CX')
  acao text not null check (acao in ('comprovar', 'inconsistente')),
  fator numeric check (fator > 0),      -- obrigatório em 'comprovar'
  evidencia text,                       -- obrigatória em 'comprovar' (fica gravada em cada compra)
  de date,                              -- opcional: só compras a partir desta data
  ate date                              -- opcional: só compras até esta data
) on commit drop;

-- insert into _grupos values
--   ('<produto_id do palito>', '<fornecedor_id>', 'CX', 'comprovar', 2, '<evidencia: ex. NF 1234 caixa 2 KG>', null, null);

DO $$
declare
  v_admin  uuid := null;   -- <<< PREENCHER
  v_gravar boolean := false; -- <<< GRAVAR: troque para true só depois de conferir a simulação
  v_motivo text := 'Bloco 3 / R4: grupo confirmado pelos proprietarios em <dd/mm/aaaa>';  -- <<< AJUSTAR
  v_itens  jsonb;
  v_res    jsonb;
begin
  if not exists (select 1 from _grupos) then
    if not v_gravar then
      raise exception 'SIMULACAO -- nada foi gravado. R4: nenhum grupo informado.';
    end if;
    raise notice 'R4: nenhum grupo informado — nada feito.';
    return;
  end if;
  if exists (select 1 from _grupos where acao = 'comprovar' and (fator is null or nullif(btrim(evidencia), '') is null)) then
    raise exception 'R4: grupo com acao comprovar precisa de fator e de evidencia objetiva.';
  end if;
  if v_admin is null then
    raise exception 'R4: preencha v_admin com o id de um proprietario_admin ativo.';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  select jsonb_agg(case when g.acao = 'comprovar'
                        then jsonb_build_object('historico_id', h.id, 'fator_conversao_base', g.fator, 'conversao_status', 'comprovada', 'evidencia', g.evidencia)
                        else jsonb_build_object('historico_id', h.id, 'conversao_status', 'inconsistente') end)
    into v_itens
  from public.produtos_historico_compras h
  join _grupos g on g.produto_id = h.produto_id and g.fornecedor_id = h.fornecedor_id
                and upper(btrim(h.unidade_comercial)) = upper(btrim(g.unidade_comercial))
                and (g.de is null or h.data_compra >= g.de) and (g.ate is null or h.data_compra <= g.ate)
  where (g.acao = 'comprovar' and (h.fator_conversao_base is distinct from g.fator or h.conversao_status is distinct from 'comprovada'))
     or (g.acao = 'inconsistente' and h.conversao_status is distinct from 'inconsistente');

  if v_itens is null then
    if not v_gravar then
      raise exception 'SIMULACAO -- nada foi gravado. R4: os grupos informados nao tem linhas a regularizar.';
    end if;
    raise notice 'R4: os grupos informados não têm linhas a regularizar.';
    return;
  end if;
  v_res := public.regularizar_historico_compras(v_itens, v_motivo);
  if not v_gravar then
    raise exception 'SIMULACAO -- nada foi gravado. R4 regularizaria: %', v_res;
  end if;
  raise notice 'R4: %', v_res;
end $$;

select h.produto_id, h.fornecedor_id, h.unidade_comercial, h.conversao_status, h.fator_original, h.fator_conversao_base, count(*) as linhas
from public.produtos_historico_compras h
where h.regularizacao_motivo like 'Bloco 3 / R4:%'
group by 1, 2, 3, 4, 5, 6;

-- Fim. Sem BEGIN/COMMIT: o editor grava o arquivo inteiro de uma vez, ou nada.
