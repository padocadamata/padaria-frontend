import { lerEmLotes } from '../supabase/lerEmLotes';
import { dividirEmBlocosHistorico, lerFornecedoresPorIds, normalizarUnidade } from './menorPreco';

// REGRA ÚNICA dos indicadores de compra do sistema (frente Produtos/Estoque/
// Compras, Bloco 2) -- usada em Produtos (lista e cadastro), Solicitações,
// Pedidos/Compras presenciais (sugestão), Dashboard e Planejamento.
//
// Fonte: SÓ compras efetivamente realizadas -- produtos_historico_compras
// (recebimentos de pedido, compras presenciais e lançamentos manuais).
// Solicitações, pedidos aguardando entrega e cancelados nunca geram linha
// aqui; preço de venda do G3 nunca entra.
//
// Indicadores por produto, sobre TODO o histórico (sem a antiga janela de
// 3 meses, que escondia o menor preço de quem não comprava havia tempo):
//  - ultimaCompra: a compra mais recente (data, criado_em, id), com
//    fornecedor, preço PAGO por apresentação, unidade/apresentação, e o
//    preço-base quando comparável;
//  - ultimoComparavel: a compra mais recente com preço comparável na
//    unidade-base ATUAL (pode ser mais antiga que a última compra -- a
//    tela nunca apresenta uma como a outra);
//  - menorHistorico: o menor preço-base comparável de todo o histórico
//    (empate: mais recente), com fornecedor e data;
//  - comprasSemConversao / comprasOutraUnidade / comprasInconsistentes:
//    quantas ficaram fora da comparação (sem fator; fator referente a outra
//    unidade-base; ou marcada como inconsistente na regularização).
//
// Comparável = preco_unitario_base conhecido e > 0 (fator registrado; preço
// zero = bonificação, não é preço) E a unidade-base a que o fator se refere
// (unidade_base_regularizada, ou a fotografia unidade_base_no_momento) é a
// MESMA unidade-base atual do produto (grafias equivalentes contam como a
// mesma) E a compra não foi classificada como inconsistente
// (conversao_status, 0086: registrada/NULL e comprovada -- com evidência
// objetiva -- participam; inconsistente/ambígua nunca). Compra antiga sem
// fotografia: usa a unidade-base PRESUMIDA gravada pela 0086
// (unidade_base_presumida, identificável como presunção); sem ela, a atual.
//
// A última compra NUNCA depende de conversão: é sempre a compra mais
// recente, com fornecedor e preço pago, mesmo sem preço comparável.

export const COLUNAS_INDICADORES =
  'id, produto_id, fornecedor_id, pedido_item_id, data_compra, criado_em, origem, unidade_comercial, quantidade_comercial, preco_unitario_comercial, fator_conversao_base, preco_unitario_base, unidade_base_no_momento, unidade_base_regularizada, apresentacao_descricao, conversao_status, unidade_base_presumida';
// Antes da 0086 as quatro últimas colunas não existem.
export const COLUNAS_INDICADORES_LEGADO =
  'id, produto_id, fornecedor_id, pedido_item_id, data_compra, criado_em, origem, unidade_comercial, quantidade_comercial, preco_unitario_comercial, fator_conversao_base, preco_unitario_base, unidade_base_no_momento';

function numero(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function compararTexto(a, b) {
  const x = a == null ? '' : String(a);
  const y = b == null ? '' : String(b);
  return x === y ? 0 : x < y ? -1 : 1;
}

// > 0 quando `a` é mais recente que `b`.
export function compararRecencia(a, b) {
  return (
    compararTexto(a.data_compra, b.data_compra) ||
    (Date.parse(a.criado_em || '') || 0) - (Date.parse(b.criado_em || '') || 0) ||
    compararTexto(a.criado_em, b.criado_em) ||
    compararTexto(a.id, b.id)
  );
}

export function unidadeBaseDaLinha(linha, unidadeAtual) {
  return linha.unidade_base_regularizada || linha.unidade_base_no_momento || linha.unidade_base_presumida || unidadeAtual || null;
}

// Situação de comparabilidade de uma linha:
// 'comparavel' | 'sem_conversao' | 'outra_unidade' | 'inconsistente'.
export function comparabilidade(linha, unidadeAtual) {
  if (linha.conversao_status === 'inconsistente') return 'inconsistente';
  const preco = numero(linha.preco_unitario_base);
  if (preco == null || preco <= 0) return 'sem_conversao';
  const base = unidadeBaseDaLinha(linha, unidadeAtual);
  if (unidadeAtual && base && normalizarUnidade(base) !== normalizarUnidade(unidadeAtual)) return 'outra_unidade';
  return 'comparavel';
}

function resumoLinha(linha, unidadeAtual) {
  const comparavel = comparabilidade(linha, unidadeAtual) === 'comparavel';
  return {
    id: linha.id,
    data: linha.data_compra,
    fornecedorId: linha.fornecedor_id,
    origem: linha.origem,
    unidadeComercial: linha.unidade_comercial,
    apresentacao: linha.apresentacao_descricao || null,
    quantidade: numero(linha.quantidade_comercial),
    precoPago: numero(linha.preco_unitario_comercial),
    precoBase: comparavel ? numero(linha.preco_unitario_base) : null,
    unidadeBase: unidadeBaseDaLinha(linha, unidadeAtual),
    comparavel,
    conversaoStatus: linha.conversao_status || null,
    basePresumida: !linha.unidade_base_regularizada && !linha.unidade_base_no_momento && !!linha.unidade_base_presumida,
  };
}

// Função PURA: linhas brutas (qualquer ordem) + Map<produto_id, unidade atual>
// -> Map<produto_id, indicadores>.
export function reduzirIndicadoresCompra(linhas, unidadesPorProduto = new Map()) {
  const acumulado = new Map();
  for (const linha of linhas || []) {
    if (!linha || !linha.produto_id) continue;
    const unidadeAtual = unidadesPorProduto.get(linha.produto_id) ?? null;
    let a = acumulado.get(linha.produto_id);
    if (!a) {
      a = { ultima: null, ultimoComparavel: null, menor: null, total: 0, semConversao: 0, outraUnidade: 0, inconsistentes: 0, unidadeAtual };
      acumulado.set(linha.produto_id, a);
    }
    a.total += 1;
    if (!a.ultima || compararRecencia(linha, a.ultima) > 0) a.ultima = linha;
    const situacao = comparabilidade(linha, unidadeAtual);
    if (situacao === 'sem_conversao') a.semConversao += 1;
    else if (situacao === 'outra_unidade') a.outraUnidade += 1;
    else if (situacao === 'inconsistente') a.inconsistentes += 1;
    else {
      if (!a.ultimoComparavel || compararRecencia(linha, a.ultimoComparavel) > 0) a.ultimoComparavel = linha;
      const preco = numero(linha.preco_unitario_base);
      const precoMenor = a.menor ? numero(a.menor.preco_unitario_base) : null;
      if (!a.menor || preco < precoMenor || (preco === precoMenor && compararRecencia(linha, a.menor) > 0)) a.menor = linha;
    }
  }
  const resultado = new Map();
  for (const [produtoId, a] of acumulado) {
    resultado.set(produtoId, {
      ultimaCompra: a.ultima ? resumoLinha(a.ultima, a.unidadeAtual) : null,
      ultimoComparavel: a.ultimoComparavel ? resumoLinha(a.ultimoComparavel, a.unidadeAtual) : null,
      menorHistorico: a.menor ? resumoLinha(a.menor, a.unidadeAtual) : null,
      compras: a.total,
      comprasSemConversao: a.semConversao,
      comprasOutraUnidade: a.outraUnidade,
      comprasInconsistentes: a.inconsistentes,
      unidadeAtual: a.unidadeAtual,
    });
  }
  return resultado;
}

function consultaHistorico(supabase, colunas) {
  return supabase
    .from('produtos_historico_compras')
    .select(colunas)
    .order('data_compra', { ascending: false })
    .order('criado_em', { ascending: false })
    .order('id', { ascending: false });
}

function colunaInexistente(error) {
  return !!error && (error.code === '42703' || /column .* does not exist|nao existe|não existe/i.test(error.message || ''));
}

// Histórico COMPLETO de compras (ou só de alguns produtos), lido por inteiro
// em lotes (o PostgREST corta respostas em 1000 linhas sem erro). Tolera o
// banco ainda sem a 0086 (cai nas colunas antigas). Erro -> { error }.
export async function lerHistoricoCompras(supabase, { produtoIds = null } = {}) {
  async function ler(colunas) {
    if (produtoIds == null) return lerEmLotes(() => consultaHistorico(supabase, colunas));
    const linhas = [];
    for (const bloco of dividirEmBlocosHistorico(Array.from(new Set(produtoIds.filter(Boolean))))) {
      const { data, error } = await lerEmLotes(() => consultaHistorico(supabase, colunas).in('produto_id', bloco));
      if (error) return { data: null, error };
      linhas.push(...data);
    }
    return { data: linhas, error: null };
  }
  const r = await ler(COLUNAS_INDICADORES);
  if (r.error && colunaInexistente(r.error)) return ler(COLUNAS_INDICADORES_LEGADO);
  return r;
}

async function lerUnidades(supabase, produtoIds) {
  const mapa = new Map();
  if (produtoIds == null) {
    const { data, error } = await lerEmLotes(() => supabase.from('produtos').select('id, unidade_medida').order('id', { ascending: true }));
    if (error) return { mapa: null, error };
    for (const p of data) mapa.set(p.id, p.unidade_medida || null);
    return { mapa, error: null };
  }
  for (const bloco of dividirEmBlocosHistorico(Array.from(new Set(produtoIds.filter(Boolean))))) {
    const { data, error } = await lerEmLotes(() => supabase.from('produtos').select('id, unidade_medida').in('id', bloco).order('id', { ascending: true }));
    if (error) return { mapa: null, error };
    for (const p of data) mapa.set(p.id, p.unidade_medida || null);
  }
  return { mapa, error: null };
}

// Indicadores prontos para exibir, com nomes de fornecedor:
// { mapa: Map<produto_id, indicadores & { ultimaCompra.fornecedor, ... }>, linhas, error }.
// `unidadesPorProduto` (opcional) evita a leitura de produtos quando a tela
// já tem a unidade atual de cada produto. `linhas` volta para quem precisa
// do histórico bruto (Dashboard/Planejamento) sem uma segunda leitura.
export async function buscarIndicadoresCompra(supabase, { produtoIds = null, unidadesPorProduto = null } = {}) {
  if (Array.isArray(produtoIds) && produtoIds.filter(Boolean).length === 0) return { mapa: new Map(), linhas: [], error: null };
  const [historico, unidades] = await Promise.all([
    lerHistoricoCompras(supabase, { produtoIds }),
    unidadesPorProduto ? Promise.resolve({ mapa: unidadesPorProduto, error: null }) : lerUnidades(supabase, produtoIds),
  ]);
  if (historico.error) return { mapa: null, linhas: null, error: historico.error };
  if (unidades.error) return { mapa: null, linhas: null, error: unidades.error };

  const indicadores = reduzirIndicadoresCompra(historico.data, unidades.mapa);
  const ids = new Set();
  for (const i of indicadores.values()) {
    for (const r of [i.ultimaCompra, i.ultimoComparavel, i.menorHistorico]) if (r?.fornecedorId) ids.add(r.fornecedorId);
  }
  const fornecedores = await lerFornecedoresPorIds(supabase, Array.from(ids));
  if (fornecedores.error) return { mapa: null, linhas: null, error: fornecedores.error };
  const nome = (id) => fornecedores.mapa.get(id)?.nome || null;
  const ativo = (id) => fornecedores.mapa.get(id)?.ativo ?? null;
  for (const i of indicadores.values()) {
    for (const r of [i.ultimaCompra, i.ultimoComparavel, i.menorHistorico]) {
      if (!r) continue;
      r.fornecedor = nome(r.fornecedorId);
      r.fornecedorAtivo = ativo(r.fornecedorId);
    }
  }
  return { mapa: indicadores, linhas: historico.data, error: null };
}

export function formatarMoeda(valor) {
  if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) return null;
  return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 4, minimumFractionDigits: 2 });
}

// "R$ 0,25/UN" (preço-base) -- null quando não comparável.
export function formatarPrecoUnidade(valor, unidade) {
  const m = formatarMoeda(valor);
  if (!m) return null;
  return unidade ? `${m}/${String(unidade).trim()}` : m;
}

// "R$ 25,00 por PCT" -- preço pago por apresentação.
export function formatarPrecoPago(resumo) {
  if (!resumo || resumo.precoPago == null) return null;
  const m = formatarMoeda(resumo.precoPago);
  const un = resumo.unidadeComercial ? ` por ${String(resumo.unidadeComercial).trim()}` : '';
  return `${m}${un}`;
}
