-- =====================================================================
-- PADOCA DA MATA | Bloco 2 — REGULARIZAÇÃO CADASTRAL
-- R2 — NORMALIZAR GRAFIA DA UNIDADE-BASE (GR→G, kg→KG, LT→L, UND→UN...)
-- SITUACAO (15/12/2026): DISPENSADO em producao. Os 3 produtos GR foram
-- corrigidos para G pelas telas; o diagnostico (mesmo criterio) achou 0.
-- Mantido como referencia e para uso futuro, se surgir nova grafia antiga.
-- =====================================================================
-- Autorizado pelos proprietários ("normalizar GR → G está autorizado").
-- Só muda o TEXTO de produtos.unidade_medida para a grafia padrão do mesmo
-- significado. Nunca muda quantidade, fator ou preço. O histórico de compras
-- NÃO é tocado (unidade_base_no_momento preserva a grafia original); a regra
-- de preços trata grafias equivalentes como a mesma unidade.
-- Auditoria: uma linha em logs_auditoria por produto alterado.
--
-- SEGURO POR PADRÃO (v_gravar = false): SIMULAÇÃO. O script para no fim com
-- "SIMULACAO -- nada foi gravado" e o resumo na mensagem de erro; tudo é
-- desfeito (o SQL Editor executa o arquivo inteiro numa transação só).
-- Depois de conferir, troque v_gravar para true (procure GRAVAR) e rode o
-- arquivo INTEIRO de novo: grava tudo junto e mostra o resumo.
-- Rode antes o R1 (caso 1) e compare a lista.
-- =====================================================================

-- Quem executa (a auditoria exige um usuário; o SQL Editor não tem sessão):
--   select id, nome from public.usuarios where perfil = 'proprietario_admin' and ativo;
DO $$
declare
  v_admin uuid := null;   -- <<< PREENCHER
begin
  if v_admin is null then
    raise exception 'R2: preencha v_admin com o id de um proprietario_admin ativo (a auditoria registra quem alterou).';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
end $$;

create temp table _grafia(g text primary key, padrao text not null) on commit drop;
insert into _grafia values
  ('UN','UN'),('UND','UN'),('UNID','UN'),('UNIDADE','UN'),('UNIDADES','UN'),('U','UN'),
  ('KG','KG'),('KGS','KG'),('QUILO','KG'),('QUILOS','KG'),
  ('G','G'),('GR','G'),('GRS','G'),('GRAMA','G'),('GRAMAS','G'),
  ('L','L'),('LT','L'),('LTS','L'),('LITRO','L'),('LITROS','L'),
  ('ML','ML'),('MLS','ML'),
  ('M','M'),('MT','M'),('MTS','M'),('METRO','M'),('METROS','M');

create temp table _alterados on commit drop as
select p.id, p.nome, p.unidade_medida as anterior, g.padrao as novo
from public.produtos p
join _grafia g on g.g = upper(regexp_replace(btrim(coalesce(p.unidade_medida, '')), '[\s\.]', '', 'g'))
where p.unidade_medida is distinct from g.padrao;

update public.produtos p set unidade_medida = a.novo
from _alterados a where a.id = p.id;

insert into public.logs_auditoria (entidade, registro_id, acao, campo, valor_anterior, valor_novo)
select 'produtos', a.id::text, 'normalizou_grafia', 'unidade_medida', a.anterior, a.novo from _alterados a;

-- ===================== TRAVA DE GRAVAÇÃO =====================
DO $$
declare
  v_gravar boolean := false;   -- <<< GRAVAR: troque para true só depois de conferir a simulação
  v_resumo text;
begin
  select string_agg(r::text, ' | ') into v_resumo from (select a.nome, a.anterior, a.novo from _alterados a) r;
  if not v_gravar then
    raise exception 'SIMULACAO -- nada foi gravado. Resumo: %', coalesce(v_resumo, '(nada a alterar)');
  end if;
end $$;

select 'alterados' as resultado, a.nome, a.anterior, a.novo from _alterados a
union all
select 'TOTAL', count(*)::text, null, null from _alterados
order by 1 desc, 2;

-- Fim. Sem BEGIN/COMMIT: o editor grava o arquivo inteiro de uma vez, ou nada.
