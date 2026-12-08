import { textoUnidade, unidadePadrao } from '../produtos/apresentacoes';
import { lerEmLotes } from '../supabase/lerEmLotes';
import { nomeExibicaoFornecedor } from '../fornecedores/nomeExibicao';

// Utilitários compartilhados da regra única de preços de compra. A regra em
// si (última compra, último preço comparável, menor preço de TODO o
// histórico) vive em lib/pedidos/indicadoresCompra.js desde a frente
// Produtos/Estoque/Compras (Bloco 2). A antiga janela móvel de 3 meses foi
// ELIMINADA do indicador padrão: ela escondia o menor preço de produtos sem
// compra recente -- causa do defeito relatado em Solicitações e Produtos.
//
// Desempate determinístico (mantido): menor preço-base; empate -> compra
// mais recente (data_compra desc, criado_em desc, id desc).

// Ids por consulta .in(): mesmo tamanho de bloco da leitura da Escala --
// mantém a URL do PostgREST curta mesmo com centenas de produtos.
export const TAMANHO_BLOCO_IDS_HISTORICO = 200;

export function dividirEmBlocosHistorico(itens, tamanho = TAMANHO_BLOCO_IDS_HISTORICO) {
  const blocos = [];
  for (let i = 0; i < itens.length; i += tamanho) blocos.push(itens.slice(i, i + tamanho));
  return blocos;
}

function precoComparavel(linha) {
  if (linha.preco_unitario_base == null) return null;
  const preco = Number(linha.preco_unitario_base);
  return Number.isFinite(preco) ? preco : null;
}

function compararTextoDesc(a, b) {
  const x = a == null ? '' : String(a);
  const y = b == null ? '' : String(b);
  if (x === y) return 0;
  return x < y ? 1 : -1;
}

function compararInstanteDesc(a, b) {
  const x = a ? Date.parse(a) : NaN;
  const y = b ? Date.parse(b) : NaN;
  if (Number.isFinite(x) && Number.isFinite(y) && x !== y) return y - x;
  return compararTextoDesc(a, b);
}

// < 0 quando `a` vence `b` (menor preço; empate: mais recente). Só para linhas comparáveis.
export function compararCandidatosMenorPreco(a, b) {
  const diferencaPreco = precoComparavel(a) - precoComparavel(b);
  if (diferencaPreco !== 0) return diferencaPreco;
  return (
    compararTextoDesc(a.data_compra, b.data_compra) ||
    compararInstanteDesc(a.criado_em, b.criado_em) ||
    compararTextoDesc(a.id, b.id)
  );
}

// Grafias equivalentes contam como a mesma unidade ("GR" = "G", "kg" =
// "KG", "Lt" = "L"), para que a normalização de grafia do cadastro não
// tire compras antigas da comparação. Unidades fora do mapa comparam pelo
// texto (sem espaços/pontos, sem caixa).
export function normalizarUnidade(unidade) {
  const texto = textoUnidade(unidade);
  return (unidadePadrao(texto) || texto).toLowerCase();
}

// Map<fornecedor_id, { nome, ativo }> -- nome de exibição único do sistema
// (nomeExibicaoFornecedor, com o id como último recurso). Fornecedor
// inativo continua identificado: a regra não o exclui.
export async function lerFornecedoresPorIds(supabase, ids) {
  const mapa = new Map();
  for (const bloco of dividirEmBlocosHistorico(Array.from(new Set((ids || []).filter(Boolean))))) {
    const { data, error } = await lerEmLotes(() =>
      supabase.from('fornecedores').select('id, nome, nome_fantasia, razao_social, ativo').in('id', bloco).order('id', { ascending: true })
    );
    if (error) return { mapa: null, error };
    for (const f of data) mapa.set(f.id, { nome: nomeExibicaoFornecedor(f, f.id), ativo: f.ativo !== false });
  }
  return { mapa, error: null };
}
