// Edição em lote na tabela de Produtos (Ciclo 1, PRO-05). Funções PURAS:
// montam o pedido da RPC editar_produtos_lote (migration 0087), contam
// quantos produtos realmente mudam, descrevem o alcance da seleção e
// traduzem a resposta. Quem valida de verdade e grava (tudo ou nada) é o
// banco. Testadas em lib/produtos/__tests__/edicaoLote.test.mjs.

export const MANTER = 'manter';
export const REMOVER = '__remover';

// Campos permitidos em lote -- só colunas da tabela principal. Unidade-base,
// identificadores e campos derivados ficam na edição individual.
export const CAMPOS_LOTE = [
  { chave: 'secao_id', rotulo: 'Seção' },
  { chave: 'categoria_id', rotulo: 'Categoria' },
  { chave: 'ativo', rotulo: 'Status' },
  { chave: 'producao', rotulo: 'Participa de Produção' },
  { chave: 'estoque', rotulo: 'Controle de estoque' },
];

export const ESCOLHAS_INICIAIS = { secao_id: MANTER, categoria_id: MANTER, ativo: MANTER, producao: MANTER, estoque: MANTER };

// Escolhas do formulário ('manter' | id | '__remover' | 'sim'/'nao') -> p_alteracoes
// (chave AUSENTE = manter atual; null = remover a classificação).
export function montarAlteracoes(escolhas) {
  const alt = {};
  for (const campo of ['secao_id', 'categoria_id']) {
    const v = escolhas[campo];
    if (v && v !== MANTER) alt[campo] = v === REMOVER ? null : v;
  }
  for (const campo of ['ativo', 'producao', 'estoque']) {
    const v = escolhas[campo];
    if (v === 'sim') alt[campo] = true;
    else if (v === 'nao') alt[campo] = false;
  }
  return alt;
}

// Valor atual de cada campo para um produto da lista (mesma regra da tabela
// e do banco: "em Produção" = produto ativo E extensão ativa).
export function valorAtual(produto, campo) {
  if (campo === 'secao_id') return produto.secao_id || null;
  if (campo === 'categoria_id') return produto.categoria_id || null;
  if (campo === 'ativo') return !!produto.ativo;
  if (campo === 'producao') return !!produto.producaoAtiva;
  if (campo === 'estoque') return !!produto.controlaEstoque;
  return undefined;
}

// { campo: { mudam, jaEstao } } para os campos alterados.
export function contarMudancas(produtos, alteracoes) {
  const r = {};
  for (const campo of Object.keys(alteracoes)) {
    const mudam = produtos.filter((p) => valorAtual(p, campo) !== alteracoes[campo]).length;
    r[campo] = { mudam, jaEstao: produtos.length - mudam };
  }
  return r;
}

// p_esperado: o que a tela viu de cada produto nos campos alterados.
export function montarEsperado(produtos, alteracoes) {
  const esp = {};
  for (const p of produtos) {
    esp[p.id] = {};
    for (const campo of Object.keys(alteracoes)) esp[p.id][campo] = valorAtual(p, campo);
  }
  return esp;
}

export function textoValor(campo, valor, { secoes = [], categorias = [] } = {}) {
  if (campo === 'secao_id') return valor === null ? 'remover (ficar sem seção)' : secoes.find((s) => s.id === valor)?.nome || '—';
  if (campo === 'categoria_id') return valor === null ? 'remover (ficar sem categoria)' : categorias.find((c) => c.id === valor)?.nome || '—';
  if (campo === 'ativo') return valor ? 'Ativo' : 'Inativo';
  if (campo === 'producao') return valor ? 'participar (ativar)' : 'não participar (desativar)';
  if (campo === 'estoque') return valor ? 'controlar' : 'não controlar';
  return String(valor);
}

// Alcance da seleção: quantos estão na página, em outras páginas do filtro
// e fora do filtro atual.
export function alcanceSelecao(selecionados, idsFiltrados, idsPagina) {
  const filtro = new Set(idsFiltrados);
  const pagina = new Set(idsPagina);
  let nestaPagina = 0;
  let outrasPaginas = 0;
  let foraDoFiltro = 0;
  for (const id of selecionados) {
    if (pagina.has(id)) nestaPagina += 1;
    else if (filtro.has(id)) outrasPaginas += 1;
    else foraDoFiltro += 1;
  }
  return { total: selecionados.size, nestaPagina, outrasPaginas, foraDoFiltro };
}

// Mensagem de erro (exceções da RPC; impedimentos voltam no retorno).
export function traduzirErroLote(error) {
  const msg = error?.message || '';
  if (error?.code === '42501' || /exige|requer/i.test(msg)) return 'Nada foi gravado: você não tem permissão para alterar um dos campos escolhidos.';
  if (/alterado por outra pessoa/i.test(msg)) return 'Nada foi gravado: o estoque de um dos produtos foi alterado por outra pessoa durante a gravação. Atualize a lista e tente de novo.';
  return 'Nada foi gravado: não foi possível concluir a alteração. Tente novamente ou avise um administrador.';
}
