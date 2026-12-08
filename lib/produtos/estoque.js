import { mesmaUnidade, textoUnidade, unidadePadrao } from './apresentacoes';

// Estoque GERENCIAL para compras (migration 0085) -- funções PURAS.
// NULL = não informado (nunca vira zero). Nada aqui movimenta estoque.

export const SITUACOES_ESTOQUE = {
  abaixo: { rotulo: 'Abaixo do mínimo', tom: 'danger', ordem: 0 },
  limite: { rotulo: 'No limite', tom: 'warning', ordem: 1 },
  alterada: { rotulo: 'Unidade alterada — revisar', tom: 'warning', ordem: 2 },
  semconf: { rotulo: 'Sem conferência', tom: 'neutral', ordem: 3 },
  semmin: { rotulo: 'Sem mínimo', tom: 'neutral', ordem: 4 },
  ok: { rotulo: 'OK', tom: 'success', ordem: 5 },
  sacos_sem_acesso: { rotulo: 'Saldo de sacos sem acesso', tom: 'neutral', ordem: 6 },
  sacos_ambiguo: { rotulo: 'Sacos de pesos diferentes', tom: 'neutral', ordem: 7 },
};

export const LIMITE_FATOR = 1.2; // "No limite" = atual <= mínimo x 1,2

export const DIAS_SEMANA = [
  { valor: 1, curto: 'seg', longo: 'segunda' },
  { valor: 2, curto: 'ter', longo: 'terça' },
  { valor: 3, curto: 'qua', longo: 'quarta' },
  { valor: 4, curto: 'qui', longo: 'quinta' },
  { valor: 5, curto: 'sex', longo: 'sexta' },
  { valor: 6, curto: 'sáb', longo: 'sábado' },
  { valor: 7, curto: 'dom', longo: 'domingo' },
];

export function textoDias(dias) {
  if (!Array.isArray(dias) || dias.length === 0) return '';
  return DIAS_SEMANA.filter((d) => dias.includes(d.valor)).map((d) => d.curto).join(' · ');
}

function numero(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// Sacos Fechados de um produto: configurações ATIVAS que controlam sacos.
// Um único peso (e produto em KG) = conversão inequívoca; pesos diferentes
// = saldo por configuração, sem sugestão automática.
export function resumoSacos(configsSacos, saldoPorConfig, unidadeProduto) {
  const ativas = (configsSacos || []).filter((c) => c && c.ativo !== false && c.controla_sacos_fechados);
  if (ativas.length === 0) return null;
  const pesos = Array.from(new Set(ativas.map((c) => Number(c.peso_por_saco_kg)).filter((p) => Number.isFinite(p) && p > 0)));
  const porConfig = ativas.map((c) => ({ id: c.id, peso: Number(c.peso_por_saco_kg), saldo: saldoPorConfig ? numero(saldoPorConfig.get(c.id)) ?? 0 : null }));
  const semAcesso = !saldoPorConfig;
  const unico = pesos.length === 1 && textoUnidade(unidadeProduto) === 'KG';
  return {
    configs: porConfig,
    pesos,
    unico,
    semAcesso,
    pesoUnico: unico ? pesos[0] : null,
    saldoSacos: !semAcesso && unico ? porConfig.reduce((s, c) => s + c.saldo, 0) : null,
  };
}

// Linha de estoque "efetiva" para a tela: junta a configuração gravada
// (produtos_estoque), o produto e, se houver, os Sacos.
//   { controlar, unidade, fator, minimo, atual, conferidoEm, dias, sacos,
//     alterada, situacao, necessidade, necessidadeBase }
export function linhaEstoque({ produto, registro, sacos }) {
  const unidadeProduto = produto?.unidade_medida || null;
  const ehSaco = registro?.unidade_controle === 'saco' || (!registro && !!sacos);
  const unidade = registro?.unidade_controle || (sacos ? 'saco' : unidadeProduto);
  const fator = registro ? numero(registro.fator_controle) || 1 : 1;
  const minimo = registro ? numero(registro.estoque_minimo) : null;
  let atual = registro && !ehSaco ? numero(registro.estoque_atual) : null;
  let alterada = false;
  if (registro && !ehSaco && registro.unidade_base_controle && !mesmaUnidade(registro.unidade_base_controle, unidadeProduto)) alterada = true;
  if (registro && ehSaco && sacos && (!sacos.unico || Number(registro.peso_saco_kg_controle) !== sacos.pesoUnico)) alterada = sacos.unico;
  let situacao;
  if (ehSaco) {
    if (!sacos) situacao = 'sacos_sem_acesso'; // configurações/saldo não legíveis para este acesso
    else if (sacos.semAcesso) situacao = 'sacos_sem_acesso';
    else if (!sacos.unico) situacao = 'sacos_ambiguo';
    else {
      atual = sacos.saldoSacos;
      situacao = alterada ? 'alterada' : situacaoPorValores(minimo, atual);
    }
  } else if (alterada) situacao = 'alterada';
  else situacao = situacaoPorValores(minimo, atual);

  const necessidade = ['abaixo'].includes(situacao) && minimo != null && atual != null ? arred(minimo - atual) : null;
  let necessidadeBase = null;
  if (necessidade != null) {
    if (ehSaco) necessidadeBase = sacos?.unico ? arred(necessidade * sacos.pesoUnico) : null;
    else necessidadeBase = arred(necessidade * fator);
  }
  return {
    controlar: !!registro?.controlar,
    configurado: !!registro,
    ehSaco,
    unidade,
    unidadeBase: unidadeProduto,
    unidadeBaseControle: registro?.unidade_base_controle || null,
    fator,
    minimo,
    atual,
    conferidoEm: registro?.conferido_em || null,
    dias: registro?.dias_compra || [],
    alterada,
    situacao,
    necessidade,
    necessidadeBase,
    atualizadoEm: registro?.atualizado_em || null,
    sacos: sacos || null,
  };
}

function arred(n) {
  return Math.round(n * 1000) / 1000;
}

export function situacaoPorValores(minimo, atual) {
  if (atual == null) return 'semconf';
  if (minimo == null) return 'semmin';
  if (atual < minimo) return 'abaixo';
  if (atual <= minimo * LIMITE_FATOR) return 'limite';
  return 'ok';
}

// Converte o texto digitado numa célula: '' -> null (não informado), número
// >= 0 -> número, inválido -> undefined (recusar).
export function lerQuantidadeDigitada(texto) {
  const bruto = String(texto ?? '').trim();
  if (bruto === '') return null;
  const n = Number(bruto.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.round(n * 1000) / 1000;
}

// Monta a linha do salvar_estoque_lote a partir das alterações pendentes
// da tela (só as chaves alteradas; atualizado_em_esperado sempre).
export function itemParaGravar(produtoId, registro, pendente) {
  const item = { produto_id: produtoId, atualizado_em_esperado: registro?.atualizado_em || null };
  for (const chave of ['controlar', 'unidade_controle', 'fator_controle', 'peso_saco_kg_controle', 'estoque_minimo', 'estoque_atual', 'dias_compra']) {
    if (pendente && Object.prototype.hasOwnProperty.call(pendente, chave)) item[chave] = pendente[chave];
  }
  if (pendente?.confirmar_conferencia) item.confirmar_conferencia = true;
  return item;
}

export function contarPendencias(pendentes) {
  let n = 0;
  for (const p of Object.values(pendentes || {})) n += Object.keys(p).length;
  return n;
}

// Cobertura da necessidade por solicitações pendentes e pedidos aguardando
// entrega (proteção contra duplicidade, Estoque e Planejamento):
//  - a necessidade FÍSICA (mínimo - atual) nunca muda: pedido aguardando não
//    é estoque disponível;
//  - só soma o que está na MESMA unidade da solicitação (unidade-base, com
//    grafias equivalentes); outras unidades não são convertidas (contadas em
//    `semEquivalencia`);
//  - solicitação já convertida em pedido deixa de ser "pendente" no banco,
//    então a mesma demanda nunca é contada duas vezes.
// Devolve { emAberto, coberta, parcial, restante, semEquivalencia }.
export function coberturaNecessidade({ necessidadeBase, unidadeBase, solicitacoes = [], pedidos = [] }) {
  const chave = (u) => unidadePadrao(u) || textoUnidade(u);
  const base = chave(unidadeBase);
  let emAberto = 0;
  let semEquivalencia = 0;
  for (const x of [...(solicitacoes || []), ...(pedidos || [])]) {
    const q = Number(x?.quantidade);
    if (!Number.isFinite(q) || q <= 0) continue;
    if (base && chave(x.unidade) === base) emAberto += q;
    else semEquivalencia += 1;
  }
  emAberto = Math.round(emAberto * 1000) / 1000;
  if (necessidadeBase == null || !(necessidadeBase > 0)) {
    return { emAberto, coberta: false, parcial: false, restante: null, semEquivalencia };
  }
  const restante = Math.max(0, Math.round((necessidadeBase - emAberto) * 1000) / 1000);
  return { emAberto, coberta: emAberto > 0 && restante === 0, parcial: emAberto > 0 && restante > 0, restante, semEquivalencia };
}
