// Unidades-base e apresentações comerciais (migration 0086) -- funções PURAS.
// A MESMA regra de conversão do banco (public.fator_unidade_conhecida):
// mesma unidade = 1; G<->KG e ML<->L (x1000); qualquer outro par = sem
// conversão (null). Nada aqui inventa fator: sem conversão conhecida, a
// compra fica "sem conversão" e não entra em comparação de preço.

export const UNIDADES_BASE = [
  { valor: 'UN', rotulo: 'UN — unidade' },
  { valor: 'KG', rotulo: 'KG — quilograma' },
  { valor: 'G', rotulo: 'G — grama' },
  { valor: 'L', rotulo: 'L — litro' },
  { valor: 'ML', rotulo: 'ML — mililitro' },
  { valor: 'M', rotulo: 'M — metro' },
];
export const CODIGOS_UNIDADES_BASE = UNIDADES_BASE.map((u) => u.valor);

// Grafias equivalentes (mesmo sentido, só escrita diferente). Só
// normalização de texto -- nunca muda o significado de uma quantidade.
const GRAFIAS = {
  UN: ['UN', 'UND', 'UNID', 'UNIDADE', 'UNIDADES', 'U'],
  KG: ['KG', 'KGS', 'QUILO', 'QUILOS'],
  G: ['G', 'GR', 'GRS', 'GRAMA', 'GRAMAS'],
  L: ['L', 'LT', 'LTS', 'LITRO', 'LITROS'],
  ML: ['ML', 'MLS'],
  M: ['M', 'MT', 'MTS', 'METRO', 'METROS'],
};
const MAPA_GRAFIA = new Map(Object.entries(GRAFIAS).flatMap(([padrao, lista]) => lista.map((g) => [g, padrao])));

export function textoUnidade(unidade) {
  return String(unidade ?? '').replace(/[\s.]/g, '').toUpperCase();
}

// Unidade padrão equivalente (ex.: "kg " -> "KG", "GR" -> "G") ou null
// quando a grafia não corresponde a nenhuma unidade padrão.
export function unidadePadrao(unidade) {
  return MAPA_GRAFIA.get(textoUnidade(unidade)) || null;
}

// Situação da unidade-base cadastrada: 'padrao' | 'grafia' | 'fora_do_padrao' | 'vazia'.
export function situacaoUnidadeBase(unidade) {
  const bruto = String(unidade ?? '').trim();
  if (!bruto) return 'vazia';
  if (CODIGOS_UNIDADES_BASE.includes(bruto)) return 'padrao';
  if (unidadePadrao(bruto)) return 'grafia';
  return 'fora_do_padrao';
}

// PADRÃO ÚNICO DE PREENCHIMENTO DE UNIDADES (todas as telas):
// - durante a digitação: maiúsculas, sem espaços à esquerda nem repetidos;
// - na gravação: maiúsculas, sem espaços nas pontas/repetidos e sem ponto
//   final, com as grafias equivalentes trocadas pelo padrão (kg -> KG,
//   GR -> G, LT -> L, UND -> UN...). Unidades fora do mapa (CX, PCT, FD,
//   SC...) só mudam a caixa/espaços: nenhuma equivalência de quantidade é
//   presumida.
export function digitarUnidade(texto) {
  return String(texto ?? '').toUpperCase().replace(/^\s+/, '').replace(/\s{2,}/g, ' ');
}

export function normalizarCodigoUnidade(texto) {
  const limpo = String(texto ?? '').toUpperCase().trim().replace(/\s+/g, ' ').replace(/\.+$/, '');
  return unidadePadrao(limpo) || limpo;
}

// Para gravar junto de uma configuração comercial JÁ existente: se uma das
// unidades cadastradas é a mesma grafia equivalente (ex.: config antiga
// "GR" e digitado "g"), usa o texto cadastrado -- o banco confere a unidade
// pelo texto (sem caixa) e a configuração antiga só muda pela
// regularização autorizada (R2). Senão, o padrão normalizado.
export function unidadeParaGravar(texto, unidadesCadastradas = []) {
  const n = normalizarCodigoUnidade(texto);
  if (!n) return n;
  const chave = textoUnidade(n);
  const igual = (unidadesCadastradas || []).find((u) => u && (unidadePadrao(u) || textoUnidade(u)) === (unidadePadrao(chave) || chave));
  return igual ? String(igual).trim() : n;
}

export function mesmaUnidade(a, b) {
  const x = textoUnidade(a);
  return x !== '' && x === textoUnidade(b);
}

// Fator fixo de `de` para `para` (espelho de fator_unidade_conhecida).
export function fatorUnidadeConhecida(de, para) {
  const a = unidadePadrao(de) || textoUnidade(de);
  const b = unidadePadrao(para) || textoUnidade(para);
  if (!a || !b) return null;
  if (a === b) return 1;
  if (a === 'G' && b === 'KG') return 0.001;
  if (a === 'KG' && b === 'G') return 1000;
  if (a === 'ML' && b === 'L') return 0.001;
  if (a === 'L' && b === 'ML') return 1000;
  return null;
}

function numeroPositivo(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function arredondar(n, casas = 3) {
  const f = 10 ** casas;
  return Math.round(n * f) / f;
}

// Composição "contém qtd x conteúdo unidade" -> fator para a unidade-base.
// Devolve { fator, conversao, motivo }: fator null quando incompleta ou
// quando a unidade do conteúdo não converte para a base (motivo explica).
export function fatorDaComposicao({ qtd, conteudo, unidade }, unidadeBase) {
  const q = numeroPositivo(qtd);
  const c = numeroPositivo(conteudo);
  if (q == null || c == null || !unidade) return { fator: null, conversao: null, motivo: 'incompleta' };
  const conversao = fatorUnidadeConhecida(unidade, unidadeBase);
  if (conversao == null) return { fator: null, conversao: null, motivo: 'sem_conversao' };
  return { fator: arredondar(q * c * conversao), conversao, motivo: null };
}

export function formatarNumero(n, casas = 3) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '';
  return Number(n).toLocaleString('pt-BR', { maximumFractionDigits: casas });
}

// Fórmula legível: "1 caixa = 10 × 100 UN = 1.000 UN" (ou sem o "=" final
// quando não há conversão para a base).
export function formulaComposicao({ nome, qtd, conteudo, unidade }, unidadeBase) {
  const q = numeroPositivo(qtd);
  const c = numeroPositivo(conteudo);
  if (q == null || c == null || !unidade) return null;
  const { fator, conversao } = fatorDaComposicao({ qtd, conteudo, unidade }, unidadeBase);
  const rotulo = (nome || 'apresentação').toString().trim().toLowerCase();
  let texto = `1 ${rotulo} = ${formatarNumero(q)} × ${formatarNumero(c)} ${unidade}`;
  if (fator != null) {
    if (conversao !== 1) texto += ` × ${formatarNumero(conversao, 4)} (${unidade}→${unidadePadrao(unidadeBase) || unidadeBase})`;
    texto += ` = ${formatarNumero(fator)} ${unidadePadrao(unidadeBase) || unidadeBase}`;
  }
  return texto;
}

// Descrição curta de uma configuração comercial (mesmo formato da
// fotografia gravada pelo banco em produtos_historico_compras.apresentacao_descricao).
export function descricaoConfiguracao(config, unidadeBase) {
  if (!config) return '';
  const partes = [String(config.apresentacao || '').trim() || config.unidade_comercial];
  if (config.composicao_qtd != null && config.composicao_conteudo != null && config.composicao_unidade) {
    partes.push(`${formatarNumero(config.composicao_qtd, 4)} x ${formatarNumero(config.composicao_conteudo, 4)} ${config.composicao_unidade}`);
  }
  if (config.quantidade_embalagem != null) partes.push(`= ${formatarNumero(config.quantidade_embalagem)} ${unidadeBase || ''}`.trim());
  return partes.filter(Boolean).join(' · ');
}

// Cálculo do lançamento: quantidade de apresentações x preço por
// apresentação. Equivalente e custo-base só com fator conhecido.
export function calcularCompra({ quantidade, preco, fator }) {
  const q = Number(String(quantidade ?? '').replace(',', '.'));
  const p = Number(String(preco ?? '').replace(',', '.'));
  const qOk = Number.isFinite(q) && q > 0;
  const pOk = preco !== '' && preco != null && Number.isFinite(p) && p >= 0; // vazio = não informado (nunca R$ 0,00)
  const f = numeroPositivo(fator);
  const total = qOk && pOk ? Math.round(q * p * 100) / 100 : null;
  const equivalente = qOk && f != null ? arredondar(q * f) : null;
  const custoBase = total != null && equivalente ? Math.round((total / equivalente) * 10000) / 10000 : null;
  return { total, equivalente, custoBase, comConversao: f != null };
}

// Configurações aplicáveis a um lançamento (produto + fornecedor), com a
// habitual primeiro. Ativas apenas.
export function apresentacoesDoFornecedor(configs, fornecedorId) {
  return (configs || [])
    .filter((c) => c && c.ativo !== false && c.fornecedor_id === fornecedorId)
    .sort((a, b) => Number(!!b.habitual) - Number(!!a.habitual) || String(a.apresentacao || a.unidade_comercial).localeCompare(String(b.apresentacao || b.unidade_comercial), 'pt-BR'));
}

// Apresentação sugerida: a habitual; senão, a única ativa; senão nenhuma
// (mais de uma sem escolha = nada automático).
export function apresentacaoSugerida(configs, fornecedorId) {
  const lista = apresentacoesDoFornecedor(configs, fornecedorId);
  return lista.find((c) => c.habitual) || (lista.length === 1 ? lista[0] : null);
}
