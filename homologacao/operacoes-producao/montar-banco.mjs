// HOMOLOGAÇÃO LOCAL -- Ciclo 1 (tela Hoje + Produtos em lote). Roda NA CÓPIA
// temporária (chamado por preparar.mjs): monta um banco PGlite com TODAS as
// migrations reais (0001..0087), sobre os mesmos stubs do Supabase usados nos
// testes, carrega dados FICTÍCIOS e grava o retrato em
// homologacao/operacoes-producao/banco.retrato (lido por /api/homologacao).
// Mesma técnica do ciclo 0: só as guardas que conferem DADOS reais de
// produção viram aviso; a 0087 nunca tem guarda neutralizada.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '..', '..');
const { PGlite } = await import('@electric-sql/pglite');

const harness = readFileSync(path.join(raiz, 'supabase', 'tests', 'ambiente_pedidos.mjs'), 'utf8');
const STUBS = harness.match(/const STUBS = `([\s\S]*?)`;/)[1];
const PULAR = new Set(['0002', '0005', '0006', '0008', '0009']);

const t0 = Date.now();
const db = new PGlite();
await db.exec(STUBS);
await db.exec(`
  alter table public.receitas add column tipo varchar(50) check (tipo in ('doce','salgada')), add column grupo varchar(10),
    add column temp_forno_celsius integer, add column tempo_coccao_minutos integer,
    add column tempo_fermentacao_natural_horas numeric, add column tempo_fermentacao_climatica_horas numeric;
  create table public.cotacoes (id uuid primary key default gen_random_uuid(), produto_id uuid, fornecedor_id uuid, preco numeric, criado_em timestamptz default now());
`);
const avisos = [];
for (const arquivo of readdirSync(path.join(raiz, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql')).sort()) {
  const prefixo = arquivo.split('_')[0];
  if (PULAR.has(prefixo)) continue;
  const sql = readFileSync(path.join(raiz, 'supabase', 'migrations', arquivo), 'utf8');
  try {
    await db.exec(sql);
  } catch (e) {
    if (prefixo >= '0087') throw e;
    await db.exec('rollback').catch(() => {});
    await db.exec(sql.replace(/raise exception/gi, 'raise notice'));
    avisos.push(arquivo);
  }
}

const A = '00000000-0000-0000-0000-00000000000a';
const G = '00000000-0000-0000-0000-00000000000c';
const P = '00000000-0000-0000-0000-00000000000d';
const L = '00000000-0000-0000-0000-00000000000e';
const V = '00000000-0000-0000-0000-00000000000f'; // 0088: operar sem visualizar expositor
const u = (n) => `'00000000-0000-0000-0000-${String(n).padStart(12, '0')}'`;
// Datas relativas ao "hoje" de São Paulo (mesmo critério de producao_operacao_hoje()).
const H = "((now() at time zone 'America/Sao_Paulo')::date)";

const secoes = [[901, 'Padaria'], [902, 'Confeitaria'], [903, 'Salgados'], [904, 'Mercearia'], [905, 'Bebidas'], [906, 'Embalagens']];
const cats = [[911, 'Pães'], [912, 'Bolos'], [913, 'Doces'], [914, 'Fritos'], [915, 'Assados'], [916, 'Laticínios'], [917, 'Frios'], [918, 'Farinhas e grãos'], [919, 'Refrigerantes'], [920, 'Descartáveis']];
// [id, nome, secao, categoria, unidade, ativo]
const produtos = [
  [101, 'PÃO FRANCÊS', 901, 911, 'KG', true], [102, 'PÃO DE FORMA', 901, 911, 'UN', true], [103, 'SONHO', 902, 913, 'UN', true],
  [104, 'BOLO DE CENOURA', 902, 912, 'UN', true], [105, 'BOLO DE CHOCOLATE', 902, 912, 'UN', true], [106, 'COXINHA', 903, 914, 'UN', true],
  [107, 'ESFIHA DE CARNE', 903, 915, 'UN', true], [108, 'PÃO DE QUEIJO', 903, 915, 'UN', true], [109, 'CROISSANT', 901, 911, 'UN', true],
  [110, 'ROSCA DOCE', 902, 913, 'UN', true], [111, 'TORTA DE FRANGO', 903, 915, 'UN', true], [112, 'BRIGADEIRO', 902, 913, 'UN', true],
  [121, 'KIBE', null, null, 'UN', true], [122, 'EMPADA DE FRANGO', null, null, 'UN', true], [123, 'PASTEL DE QUEIJO', null, null, 'UN', true],
  [124, 'ENROLADINHO DE SALSICHA', null, null, 'UN', true], [125, 'BOLINHA DE QUEIJO', null, null, 'UN', true], [126, 'RISOLE DE PRESUNTO', null, null, 'UN', true],
  [127, 'MINI PIZZA', null, null, 'UN', true], [128, 'FOLHADO DE PALMITO', null, null, 'UN', true], [129, 'CROQUETE DE CARNE', null, null, 'UN', true],
  [130, 'PASTEL DE CARNE', null, null, 'UN', true], [131, 'QUICHE DE ALHO-PORÓ', null, null, 'UN', true], [132, 'PÃO DE BATATA', null, null, 'UN', true],
  [141, 'FARINHA DE TRIGO', 904, 918, 'KG', true], [142, 'AÇÚCAR REFINADO', 904, 918, 'KG', true], [143, 'FERMENTO BIOLÓGICO', 904, null, 'G', true],
  [144, 'MANTEIGA', 904, 916, 'KG', true], [145, 'LEITE INTEGRAL', 904, 916, 'L', true], [146, 'QUEIJO MUSSARELA', 904, 917, 'KG', true],
  [147, 'PRESUNTO', 904, 917, 'KG', true], [148, 'OVO BRANCO', 904, null, 'UN', true], [149, 'CHOCOLATE EM PÓ', 904, null, 'KG', true],
  [150, 'COCO RALADO', 904, null, 'KG', true], [151, 'FUBÁ', 904, 918, 'KG', true], [152, 'GRANULADO', 904, null, 'G', true],
  [161, 'REFRIGERANTE COLA 2L', 905, 919, 'UN', true], [162, 'REFRIGERANTE GUARANÁ 2L', 905, 919, 'UN', true], [163, 'ÁGUA MINERAL 500ML', 905, null, 'UN', true],
  [171, 'SACO DE PAPEL KRAFT', 906, 920, 'UN', true], [172, 'BOBINA TÉRMICA', 906, 920, 'UN', true], [173, 'SACO DE LIXO 60L', 906, 920, null, true],
  [174, 'COPO DESCARTÁVEL 200ML', 906, 920, 'UN', true], [175, 'GUARDANAPO', 906, 920, 'UN', true], [176, 'FORMINHA Nº 5', 906, 920, 'UN', true],
  [181, 'PÃO DOCE', 901, 911, 'UN', true], [182, 'PÃO DE MILHO', 901, 911, 'UN', true], [183, 'BAGUETE', 901, 911, 'UN', false],
  [184, 'CUCA DE BANANA', 902, 912, 'UN', true], [185, 'PUDIM', 902, 913, 'UN', true], [186, 'TORTA HOLANDESA', 902, 913, 'UN', false],
  [187, 'PÃO BAGUETE', 901, 911, 'UN', true], [188, 'PÃO ITALIANO', 901, 911, 'UN', true], [189, 'PÃO SOVADO', 901, 911, 'UN', true],
];
// [id, produto, tipo, expositor, prazo]
const receitas = [
  [201, 101, 'salgada', false, null], [202, 102, 'salgada', false, null], [203, 103, 'doce', true, 1], [204, 104, 'doce', true, 3],
  [205, 105, 'doce', true, 3], [206, 106, 'salgada', true, 1], [207, 107, 'salgada', true, 1], [208, 108, 'salgada', true, 1],
  [209, 109, 'salgada', true, 1], [210, 110, 'doce', true, 2], [211, 111, 'salgada', true, 2], [212, 112, 'doce', true, 2],
  [213, 187, 'salgada', true, 1], [214, 188, 'salgada', true, 1], [215, 189, 'salgada', true, 1],
];
const nome = (id) => produtos.find((p) => p[0] === id)[1].replace(/'/g, "''");

await db.exec(`
set session_replication_role = replica;
insert into auth.users (id, email) values ('${A}','admin@homologacao.invalid'),('${G}','gestao@homologacao.invalid'),('${P}','producao@homologacao.invalid'),('${L}','limitada@homologacao.invalid'),('${V}','semver@homologacao.invalid');
insert into public.usuarios (id, nome, email, perfil, ativo) values
  ('${A}','Admin Teste','admin@homologacao.invalid','proprietario_admin',true),
  ('${G}','Gestão Teste','gestao@homologacao.invalid','gestao',true),
  ('${P}','Produção Teste','producao@homologacao.invalid','operacional',true),
  ('${L}','Produção Limitada','limitada@homologacao.invalid','operacional',true),
  ('${V}','Produção sem Ver Expositor','semver@homologacao.invalid','operacional',true);
insert into public.usuario_permissoes (usuario_id, permissao, efeito) values
  ('${L}','producao_expositores.operar','nega'),('${L}','producao.cancelar','nega'),
  ('${V}','producao_expositores.visualizar','nega');
insert into public.catalogo_secoes (id, nome) values ${secoes.map(([i, n]) => `(${u(i)},'${n}')`).join(',')} on conflict do nothing;
insert into public.catalogo_categorias (id, nome) values ${cats.map(([i, n]) => `(${u(i)},'${n}')`).join(',')} on conflict do nothing;
insert into public.producao_tipos (valor, ativo) values ('doce', true), ('salgada', true) on conflict do nothing;
insert into public.produtos (id, nome, unidade_medida, ativo, secao_id, categoria_id) values
  ${produtos.map(([i, n, s, c, un, at]) => `(${u(i)}, '${n.replace(/'/g, "''")}', ${un ? `'${un}'` : 'null'}, ${at}, ${s ? u(s) : 'null'}, ${c ? u(c) : 'null'})`).join(',\n  ')};
insert into public.receitas (id, nome, ativo, catalogo_produto_id, tipo, controlado_producao, controlar_expositor, prazo_expositor_dias) values
  ${receitas.map(([i, p, t, e, pr]) => `(${u(i)}, '${nome(p)}', true, ${u(p)}, '${t}', true, ${e}, ${pr ?? 'null'})`).join(',\n  ')};
insert into public.produtos_estoque (produto_id, controlar, unidade_controle, fator_controle, unidade_base_controle, estoque_minimo, estoque_atual, conferido_em, minimo_atualizado_em)
values (${u(141)}, true, 'KG', 1, 'KG', 50, 80, now() - interval '1 day', now()), (${u(144)}, true, 'KG', 1, 'KG', 5, 3, now() - interval '2 days', now());

-- Produção do dia e exposições abertas (cenários dos mockups)
insert into public.producao_registros (id, data, turno, receita_id, origem, status, quantidade_produzida) values
  (${u(801)}, ${H}, 'manha', ${u(201)}, 'manual', 'aberto', 300),
  (${u(802)}, ${H}, 'manha', ${u(203)}, 'manual', 'aberto', 20),
  (${u(803)}, ${H} - 2, 'manha', ${u(204)}, 'manual', 'aberto', 5),
  (${u(804)}, ${H} - 1, 'manha', ${u(205)}, 'manual', 'aberto', 6),
  (${u(805)}, ${H} - 1, 'manha', ${u(206)}, 'manual', 'aberto', 20),
  (${u(806)}, ${H} - 1, 'tarde', ${u(206)}, 'manual', 'aberto', 15),
  (${u(807)}, ${H}, 'manha', ${u(207)}, 'manual', 'aberto', 24),
  (${u(808)}, ${H}, 'manha', ${u(210)}, 'manual', 'aberto', 12),
  (${u(809)}, ${H} - 1, 'tarde', ${u(212)}, 'manual', 'aberto', 40),
  -- 0089, caso real PÃO BAGUETE (26/12 = hoje): 4 produções abertas e todas expostas, 33 unidades:
  -- 17/12 manhã 6, 20/12 manhã 14 (duas entradas: 8 e 6), 21/12 tarde 7, 23/12 manhã 6
  (${u(810)}, ${H} - 9, 'manha', ${u(213)}, 'manual', 'aberto', 6),
  (${u(811)}, ${H} - 6, 'manha', ${u(213)}, 'manual', 'aberto', 14),
  (${u(812)}, ${H} - 5, 'tarde', ${u(213)}, 'manual', 'aberto', 7),
  (${u(813)}, ${H} - 3, 'manha', ${u(213)}, 'manual', 'aberto', 6),
  -- 0088, exposição do já produzido (antigo caso Baguete, agora PÃO ITALIANO): hoje-5 manhã 6, hoje-4 tarde 5, hoje-1 tarde 7, nada exposto
  (${u(820)}, ${H} - 5, 'manha', ${u(214)}, 'manual', 'aberto', 6),
  (${u(821)}, ${H} - 4, 'tarde', ${u(214)}, 'manual', 'aberto', 5),
  (${u(822)}, ${H} - 1, 'tarde', ${u(214)}, 'manual', 'aberto', 7);
-- 0089, legado da PRE linha 6 (PÃO SOVADO): turnos encerrados antes do Ciclo 1 com entrada ainda aberta.
-- hoje-14 manhã 10 (fechado: 7 vendidas, 3 sobras = 2 aproveitáveis + 1 perda; 1 entrada aberta de 10);
-- hoje-11 tarde 12 (fechado: 12 vendidas, 0 sobras; 2 entradas abertas, 8 e 4).
insert into public.producao_registros (id, data, turno, receita_id, origem, status, quantidade_produzida, quantidade_vendida, sobra_total, sobra_aproveitavel, perda_descarte) values
  (${u(830)}, ${H} - 14, 'manha', ${u(215)}, 'manual', 'fechado', 10, 7, 3, 2, 1),
  (${u(831)}, ${H} - 11, 'tarde', ${u(215)}, 'manual', 'fechado', 12, 12, 0, null, null);
insert into public.producao_expositor_lotes (producao_registro_id, quantidade_enviada, data_entrada, prazo_dias_snapshot, data_prevista_retirada, criado_em) values
  (${u(802)}, 20, ${H}, 1, ${H} + 1, now() - interval '3 hours'),
  (${u(803)}, 5, ${H} - 2, 3, ${H} + 1, now() - interval '2 days'),
  (${u(804)}, 6, ${H} - 1, 3, ${H} + 2, now() - interval '1 day'),
  (${u(805)}, 20, ${H} - 1, 1, ${H}, now() - interval '30 hours'),
  (${u(806)}, 15, ${H} - 1, 1, ${H}, now() - interval '24 hours'),
  (${u(807)}, 24, ${H}, 1, ${H} + 1, now() - interval '2 hours'),
  (${u(808)}, 8, ${H}, 2, ${H} + 2, now() - interval '2 hours'),
  (${u(809)}, 40, ${H} - 1, 2, ${H} + 1, now() - interval '20 hours'),
  (${u(810)}, 6, ${H} - 9, 1, ${H} - 8, now() - interval '9 days'),
  (${u(811)}, 8, ${H} - 6, 1, ${H} - 5, now() - interval '6 days'),
  (${u(811)}, 6, ${H} - 5, 1, ${H} - 4, now() - interval '5 days'),
  (${u(812)}, 7, ${H} - 5, 1, ${H} - 4, now() - interval '5 days' + interval '6 hours'),
  (${u(813)}, 6, ${H} - 3, 1, ${H} - 2, now() - interval '3 days'),
  (${u(830)}, 10, ${H} - 14, 1, ${H} - 13, now() - interval '14 days'),
  (${u(831)}, 8, ${H} - 11, 1, ${H} - 10, now() - interval '11 days'),
  (${u(831)}, 4, ${H} - 11, 1, ${H} - 10, now() - interval '11 days' + interval '1 hour');
insert into public.planejamento_producao (data, turno, receita_id, quantidade_planejada) values
  (${H}, 'manha', ${u(201)}, 300), (${H}, 'tarde', ${u(201)}, 250), (${H}, 'manha', ${u(203)}, 20), (${H}, 'manha', ${u(208)}, 40),
  (${H}, 'manha', ${u(209)}, 15), (${H}, 'manha', ${u(204)}, 4), (${H}, 'manha', ${u(205)}, 4), (${H}, 'manha', ${u(212)}, 40);
-- Histórico fechado (últimas 3 semanas) para Histórico/Planejamento terem base.
insert into public.producao_registros (data, turno, receita_id, origem, status, quantidade_produzida, quantidade_vendida, sobra_total)
select ${H} - g, 'manha', r.id, 'manual', 'fechado', 30, 30 - (g % 4), g % 4
from generate_series(3, 23) g cross join (select id from public.receitas where id in (${u(203)}, ${u(206)}, ${u(208)})) r;
set session_replication_role = origin;
`);

const retrato = await db.dumpDataDir('none');
writeFileSync(path.join(aqui, 'banco.retrato'), Buffer.from(await retrato.arrayBuffer()));
await db.close();
console.log(`[homologação Ciclo 1] banco montado: migrations 0001..0089 (${avisos.length} com guardas de dados neutralizadas), ${produtos.length} produtos, ${receitas.length} produtos de Produção (${Math.round((Date.now() - t0) / 1000)} s).`);
