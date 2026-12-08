-- =====================================================================
-- PADOCA DA MATA | Bloco 3 — REGULARIZAÇÃO DO HISTÓRICO (v1.2)
-- R3 — COMPRAS AMBÍGUAS FORA DA COMPARAÇÃO DE PREÇOS (v1.3)
-- =====================================================================
-- O QUE FAZ: só PROTEGE os indicadores. NÃO atribui fator, NÃO comprova
-- conversão e NÃO altera valores.
--
-- Há lançamentos com o preço da caixa inteira e outros com o preço do
-- pacote ou da unidade. Uma compra JÁ com fator cujo preço-base destoa
-- muito das demais compras do mesmo produto é AMBÍGUA: pode ser a caixa
-- lançada como unidade (ou o contrário). Ela recebe
-- conversao_status = 'inconsistente':
--   * sai do menor preço e do último comparável (todas as telas);
--   * continua no histórico, na "última compra" e com o último fornecedor;
--   * fator, quantidade, preço, data e fornecedor ficam INTACTOS.
--
-- Indício usado (simples e auditável, nunca prova de conversão):
--   compras comparáveis do produto na base atual (preço-base > 0); com 2 ou
--   mais, mediana do produto; destoa = fora de [mediana ÷ 3, mediana × 3].
--   Se a maioria NÃO fica dentro da faixa, o produto não tem padrão e todas
--   as suas compras comparáveis ficam fora da comparação.
--
-- Conversão COMPROVADA só pelo R4, com evidência objetiva da unidade e da
-- apresentação daquela compra (nota, embalagem...). O R4 também devolve à
-- comparação uma compra marcada aqui, se houver evidência.
--
-- Não depende do R2 (grafias): equivalências (GR = G, UND = UN...) são
-- tratadas aqui. Pode ser repetido a qualquer momento (só age em compras
-- ainda não classificadas). Recomenda-se repetir depois do R2, das trocas
-- de unidade-base nas telas e periodicamente após novas compras.
--
-- PREENCHA v_admin com o id de um usuário proprietario_admin ATIVO:
--   select id, nome from public.usuarios where perfil = 'proprietario_admin' and ativo;
-- SEGURO POR PADRÃO (v_gravar = false): SIMULAÇÃO. O script para no fim com
-- "SIMULACAO -- nada foi gravado" e o resumo na mensagem de erro; tudo é
-- desfeito (o SQL Editor executa o arquivo inteiro numa transação só).
-- Depois de conferir, troque v_gravar para true (procure GRAVAR) e rode o
-- arquivo INTEIRO de novo: grava tudo junto e mostra o resumo.
-- v1.3 (Bloco 3, definição dos proprietários): a dispersão de preço SOZINHA
-- não classifica nada. Só entram produtos listados em _r3_indicios, cada um
-- com o INDÍCIO CONCRETO de incompatibilidade na conversão comercial (ex.: a
-- razão entre os preços coincide com a embalagem descrita no nome/unidade).
-- Lista vazia = nada é marcado. Candidatos sem indício ficam pendentes (R1,
-- caso 2) e só mudam com evidência (R4).
-- =====================================================================

create temp table _r3_indicios(produto_id uuid primary key, indicio text not null) on commit drop;
-- PREENCHER (um produto por linha, com o indício concreto):
-- insert into _r3_indicios values
--   ('<produto_id>', '<indicio concreto: ex. razao 6,00 entre os precos = CX 6KG do nome>');

DO $$
declare
  v_admin   uuid := null;          -- <<< PREENCHER
  v_gravar  boolean := false;      -- <<< GRAVAR: troque para true só depois de conferir a simulação
  v_faixa   numeric := 3;          -- destoa = fora de [mediana ÷ v_faixa, mediana × v_faixa]
  v_lote    jsonb;
  v_res     jsonb;
  v_total   integer := 0;
  v_indicio text;
begin
  if v_admin is null then
    raise exception 'R3: preencha v_admin com o id de um proprietario_admin ativo.';
  end if;
  if not exists (select 1 from _r3_indicios) then
    if not v_gravar then
      raise exception 'SIMULACAO -- nada foi gravado. R3: nenhum produto com indicio concreto informado (_r3_indicios vazia).';
    end if;
    raise notice 'R3: nenhum produto com indicio concreto informado -- nada feito.';
    return;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  create temp table _r3 on commit drop as
  with grafia(g, padrao) as (values
    ('UN','UN'),('UND','UN'),('UNID','UN'),('UNIDADE','UN'),('UNIDADES','UN'),('U','UN'),
    ('KG','KG'),('KGS','KG'),('QUILO','KG'),('QUILOS','KG'),
    ('G','G'),('GR','G'),('GRS','G'),('GRAMA','G'),('GRAMAS','G'),
    ('L','L'),('LT','L'),('LTS','L'),('LITRO','L'),('LITROS','L'),
    ('ML','ML'),('MLS','ML'),
    ('M','M'),('MT','M'),('MTS','M'),('METRO','M'),('METROS','M')),
  b as (
    select h.id, h.produto_id, h.preco_unitario_base,
           upper(regexp_replace(btrim(coalesce(h.unidade_base_regularizada, h.unidade_base_no_momento, h.unidade_base_presumida, p.unidade_medida, '')), '[\s\.]', '', 'g')) as base_compra,
           upper(regexp_replace(btrim(coalesce(p.unidade_medida, '')), '[\s\.]', '', 'g')) as base_atual
    from public.produtos_historico_compras h
    join public.produtos p on p.id = h.produto_id
    where h.conversao_status is null and h.preco_unitario_base > 0
  ),
  comparaveis as (
    select b.* from b
    left join grafia g1 on g1.g = b.base_compra
    left join grafia g2 on g2.g = b.base_atual
    where coalesce(g1.padrao, b.base_compra) = coalesce(g2.padrao, b.base_atual) and b.base_atual <> ''
  ),
  m as (select produto_id, count(*) as n, percentile_cont(0.5) within group (order by preco_unitario_base) as mediana
        from comparaveis group by produto_id having count(*) >= 2),
  c as (select x.id, x.produto_id, x.preco_unitario_base, m.n, m.mediana,
               x.preco_unitario_base between m.mediana / v_faixa and m.mediana * v_faixa as dentro
        from comparaveis x join m using (produto_id)),
  d as (select produto_id, (count(*) filter (where dentro)) * 2 > max(n) as tem_padrao from c group by produto_id)
  select c.*, d.tem_padrao, i.indicio
  from c join d using (produto_id)
  join _r3_indicios i using (produto_id)
  where not d.tem_padrao or not c.dentro;

  for v_lote, v_indicio in
    select jsonb_agg(jsonb_build_object('historico_id', id, 'conversao_status', 'inconsistente')), indicio
    from _r3
    group by produto_id, indicio
  loop
    v_res := public.regularizar_historico_compras(v_lote,
      'Bloco 3 / R3: compra ambigua -- preco-base destoa das demais compras do produto (fora de mediana/' || v_faixa
      || ' a mediana x ' || v_faixa || ', ou produto sem padrao) E indicio concreto: ' || v_indicio
      || '. Fora das comparacoes; valores e fator preservados. Indicio, nao prova.');
    v_total := v_total + (v_res->>'regularizadas')::integer;
  end loop;

  if not v_gravar then
    raise exception 'SIMULACAO -- nada foi gravado. R3 retiraria % compra(s) ambigua(s) das comparacoes (valores e fatores preservados).', v_total;
  end if;
  raise notice 'R3: % compra(s) ambigua(s) retirada(s) das comparacoes.', v_total;
end $$;

-- Resumo (aparece depois da gravação)
select coalesce(conversao_status, '(registrada no lancamento)') as conversao_status,
       count(*) as compras,
       count(*) filter (where fator_conversao_base is null) as sem_fator,
       count(*) filter (where unidade_base_presumida is not null) as com_base_presumida
from public.produtos_historico_compras
group by 1
order by 1;

-- Fim. Sem BEGIN/COMMIT: o editor grava o arquivo inteiro de uma vez, ou nada.
