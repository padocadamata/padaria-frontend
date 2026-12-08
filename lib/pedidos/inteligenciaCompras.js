import { comparabilidade } from './indicadoresCompra';

// Inteligência de compras (Dashboard e Planejamento de Pedidos) -- funções
// PURAS sobre as linhas de produtos_historico_compras já carregadas (uma
// única leitura compartilhada pelas duas telas).
//
// Definições (PROPOSTA.md v3.0 §10.1):
//  - pedido/compra = 1 pedido ou compra presencial inteiro; lançamentos
//    manuais contados à parte;
//  - evento de compra = 1 por (produto, pedido) + 1 por linha manual
//    (linhas repetidas do mesmo produto no mesmo pedido somam);
//  - frequência média semanal = datas distintas com compra na janela ÷
//    (dias da janela ÷ 7);
//  - intervalo mediano = mediana dos dias entre datas distintas
//    consecutivas DENTRO da janela;
//  - histórico insuficiente = menos de 3 datas distintas na janela;
//  - próxima compra estimada = última compra + intervalo mediano; vencida
//    quando a data já passou sem nova compra;
//  - preço médio 90 dias = total gasto ÷ quantidade na unidade-base (só
//    compras comparáveis), contado a partir de "hoje".

export const MINIMO_DATAS = 3;
export const JANELA_PLANEJAMENTO = 180;

function numero(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function somarDias(iso, dias) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function diferencaDias(a, b) {
  return Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);
}

// 1 = segunda ... 7 = domingo
export function diaDaSemana(iso) {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export function mediana(valores) {
  const v = (valores || []).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

// Chave do evento: o pedido (via pedido_id carregado à parte) ou a própria linha.
export function chaveEvento(linha, pedidoPorItem) {
  const pedido = linha.pedido_item_id && pedidoPorItem ? pedidoPorItem.get(linha.pedido_item_id) : null;
  return pedido ? `p:${pedido}` : `l:${linha.id}`;
}

// Agrupa as linhas por produto em eventos { chave, data, valor, quantidadeBase, precoBase, linhas }.
export function eventosPorProduto(linhas, { pedidoPorItem = null, unidadesPorProduto = new Map() } = {}) {
  const porProduto = new Map();
  for (const l of linhas || []) {
    if (!l?.produto_id) continue;
    const unidade = unidadesPorProduto.get(l.produto_id) ?? null;
    let mapa = porProduto.get(l.produto_id);
    if (!mapa) porProduto.set(l.produto_id, (mapa = new Map()));
    const chave = chaveEvento(l, pedidoPorItem);
    let ev = mapa.get(chave);
    if (!ev) mapa.set(chave, (ev = { chave, data: l.data_compra, valor: 0, quantidadeBase: 0, comparavel: true, fornecedores: new Set(), linhas: [] }));
    if (l.data_compra < ev.data) ev.data = l.data_compra;
    const q = numero(l.quantidade_comercial) || 0;
    const p = numero(l.preco_unitario_comercial) || 0;
    ev.valor += q * p;
    const comp = comparabilidade(l, unidade) === 'comparavel';
    if (comp) ev.quantidadeBase += q * numero(l.fator_conversao_base);
    else ev.comparavel = false;
    ev.fornecedores.add(l.fornecedor_id);
    ev.linhas.push(l);
  }
  const resultado = new Map();
  for (const [produtoId, mapa] of porProduto) {
    const eventos = Array.from(mapa.values()).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
    for (const e of eventos) e.precoBase = e.comparavel && e.quantidadeBase > 0 ? e.valor / e.quantidadeBase : null;
    resultado.set(produtoId, eventos);
  }
  return resultado;
}

// Estatísticas de frequência de um produto numa janela [inicio, hoje].
export function frequenciaNaJanela(eventos, { hoje, dias }) {
  const inicio = somarDias(hoje, -dias + 1);
  const naJanela = (eventos || []).filter((e) => e.data >= inicio && e.data <= hoje);
  const datas = Array.from(new Set(naJanela.map((e) => e.data))).sort();
  const intervalos = [];
  for (let i = 1; i < datas.length; i++) intervalos.push(diferencaDias(datas[i], datas[i - 1]));
  const intervaloMediano = datas.length >= MINIMO_DATAS ? mediana(intervalos) : null;
  const todasDatas = Array.from(new Set((eventos || []).map((e) => e.data))).sort();
  const ultima = todasDatas.length ? todasDatas[todasDatas.length - 1] : null;
  const proxima = intervaloMediano != null && ultima ? somarDias(ultima, Math.round(intervaloMediano)) : null;
  return {
    eventos: naJanela.length,
    datasDistintas: datas.length,
    frequenciaSemanal: dias > 0 ? Math.round((datas.length / (dias / 7)) * 100) / 100 : null,
    intervaloMediano,
    suficiente: datas.length >= MINIMO_DATAS,
    ultima,
    proxima,
    vencida: !!proxima && proxima < hoje,
    diasDaSemana: contarDiasSemana(naJanela),
  };
}

function contarDiasSemana(eventos) {
  const c = [0, 0, 0, 0, 0, 0, 0];
  for (const e of eventos) c[diaDaSemana(e.data) - 1] += 1;
  return c;
}

// Variações de preço de um produto (só eventos comparáveis).
export function variacoesPreco(eventos, { hoje }) {
  const comparaveis = (eventos || []).filter((e) => e.precoBase != null);
  const ultimo = comparaveis[comparaveis.length - 1] || null;
  const anterior = comparaveis[comparaveis.length - 2] || null;
  const inicio90 = somarDias(hoje, -89);
  const em90 = comparaveis.filter((e) => e.data >= inicio90 && e.data <= hoje);
  const valor90 = em90.reduce((s, e) => s + e.valor, 0);
  const qtd90 = em90.reduce((s, e) => s + e.quantidadeBase, 0);
  const media90 = qtd90 > 0 ? valor90 / qtd90 : null;
  const pct = (a, b) => (a != null && b ? Math.round((a / b - 1) * 1000) / 10 : null);
  return {
    ultimoPrecoBase: ultimo?.precoBase ?? null,
    ultimaDataComparavel: ultimo?.data ?? null,
    anteriorPrecoBase: anterior?.precoBase ?? null,
    variacaoAnterior: pct(ultimo?.precoBase, anterior?.precoBase),
    media90,
    variacaoMedia90: pct(ultimo?.precoBase, media90),
  };
}

// Resumo do período para o Dashboard (indicadores "no período").
export function resumoPeriodo(linhas, { de, ate, pedidoPorItem = null }) {
  const noPeriodo = (linhas || []).filter((l) => l.data_compra >= de && l.data_compra <= ate);
  const pedidos = new Set();
  let manuais = 0;
  let valor = 0;
  const eventos = new Set();
  for (const l of noPeriodo) {
    const pedido = l.pedido_item_id && pedidoPorItem ? pedidoPorItem.get(l.pedido_item_id) : null;
    if (pedido) pedidos.add(pedido);
    else manuais += 1;
    valor += (numero(l.quantidade_comercial) || 0) * (numero(l.preco_unitario_comercial) || 0);
    eventos.add(`${l.produto_id}|${chaveEvento(l, pedidoPorItem)}`);
  }
  return { valor: Math.round(valor * 100) / 100, pedidos: pedidos.size, manuais, eventos: eventos.size, linhas: noPeriodo.length };
}

// Série semanal (segunda a domingo) de valor e eventos no período.
export function serieSemanal(linhas, { de, ate, pedidoPorItem = null }) {
  const inicioSemana = (iso) => somarDias(iso, -(diaDaSemana(iso) - 1));
  const mapa = new Map();
  for (let s = inicioSemana(de); s <= ate; s = somarDias(s, 7)) mapa.set(s, { semana: s, valor: 0, eventos: new Set() });
  for (const l of linhas || []) {
    if (l.data_compra < de || l.data_compra > ate) continue;
    const item = mapa.get(inicioSemana(l.data_compra));
    if (!item) continue;
    item.valor += (numero(l.quantidade_comercial) || 0) * (numero(l.preco_unitario_comercial) || 0);
    item.eventos.add(`${l.produto_id}|${chaveEvento(l, pedidoPorItem)}`);
  }
  return Array.from(mapa.values()).map((x) => ({ semana: x.semana, valor: Math.round(x.valor * 100) / 100, eventos: x.eventos.size }));
}

export function serieDiaSemana(linhas, { de, ate, pedidoPorItem = null }) {
  const contagem = [new Set(), new Set(), new Set(), new Set(), new Set(), new Set(), new Set()];
  for (const l of linhas || []) {
    if (l.data_compra < de || l.data_compra > ate) continue;
    contagem[diaDaSemana(l.data_compra) - 1].add(`${l.produto_id}|${chaveEvento(l, pedidoPorItem)}`);
  }
  return contagem.map((s, i) => ({ dia: i + 1, eventos: s.size }));
}

// ---------- Planejamento semanal ----------

export function semanaDe(iso) {
  const inicio = somarDias(iso, -(diaDaSemana(iso) - 1));
  return Array.from({ length: 7 }, (_, i) => somarDias(inicio, i));
}

// Marcadores de um produto num dia (sem nunca criar data por estar abaixo do mínimo):
//  P = dia preferencial; E = estimativa; E! = estimativa vencida (mostrada
//  hoje); S = solicitação pendente (data da solicitação); A = pedido
//  aguardando entrega (previsão); ▼ = programado (P/E/E!) e abaixo do mínimo.
export function marcadoresDoDia({ dia, hoje, diasPreferenciais = [], estimativa = null, solicitacoes = [], pedidos = [], abaixoMinimo = false }) {
  const m = [];
  const pref = diasPreferenciais.includes(diaDaSemana(dia));
  const est = !!estimativa?.proxima && !estimativa.vencida && estimativa.proxima === dia;
  const venc = !!estimativa?.vencida && dia === hoje;
  if (pref) m.push('P');
  if (est) m.push('E');
  if (venc) m.push('E!');
  if (solicitacoes.some((s) => s.data === dia)) m.push('S');
  if (pedidos.some((p) => p.previsao === dia)) m.push('A');
  if ((pref || est || venc) && abaixoMinimo) m.push('▼');
  return m;
}

export function temProgramacao({ diasPreferenciais = [], estimativa = null }) {
  return diasPreferenciais.length > 0 || !!estimativa?.proxima;
}

// Compras por fornecedor no período: valor total, compras (pedidos ou
// lançamentos, sem contar duas vezes o mesmo pedido) e produtos distintos.
// Valores em moeda somam sempre; quantidades NUNCA são somadas aqui (unidades
// diferentes). Ordenado pelo valor.
export function comprasPorFornecedor(linhas, { de, ate, pedidoPorItem = null }) {
  const mapa = new Map();
  let total = 0;
  for (const l of linhas || []) {
    if (!l?.data_compra || l.data_compra < de || l.data_compra > ate) continue;
    const id = l.fornecedor_id || null;
    let f = mapa.get(id);
    if (!f) mapa.set(id, (f = { fornecedorId: id, valor: 0, compras: new Set(), produtos: new Set(), ultima: null }));
    const v = (numero(l.quantidade_comercial) || 0) * (numero(l.preco_unitario_comercial) || 0);
    f.valor += v;
    total += v;
    f.compras.add(chaveEvento(l, pedidoPorItem));
    if (l.produto_id) f.produtos.add(l.produto_id);
    if (!f.ultima || l.data_compra > f.ultima) f.ultima = l.data_compra;
  }
  return Array.from(mapa.values())
    .map((f) => ({
      fornecedorId: f.fornecedorId,
      valor: Math.round(f.valor * 100) / 100,
      compras: f.compras.size,
      produtos: f.produtos.size,
      ultima: f.ultima,
      participacao: total > 0 ? Math.round((f.valor / total) * 1000) / 10 : null,
    }))
    .sort((a, b) => b.valor - a.valor);
}
