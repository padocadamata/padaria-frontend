import { createClient } from '../supabase/client';
import { buscarIndicadoresCompra } from './indicadoresCompra';

// Indicadores de compra em LOTE para um conjunto de produto_id (nunca 1
// consulta por produto) -- usados por Pedidos > Solicitações (lista e
// formulário). A regra é a ÚNICA do sistema (lib/pedidos/indicadoresCompra.js):
// última compra efetiva (com fornecedor e preço pago), último preço
// comparável e menor preço comparável de TODO o histórico (sem janela).
//
// ERRO: qualquer falha de consulta LANÇA exceção (nunca devolve um Map
// parcial/vazio, que pareceria "sem histórico"). Quem chama já trata com
// try/catch e mostra "Não foi possível carregar o histórico agora."
//
// RLS: produtos_historico_compras exige catalogo_produtos.visualizar
// (migration 0023). Quem chama DEVE checar essa permissão ANTES -- sem ela
// o Postgres devolve 0 linhas silenciosamente (não é erro), o que pareceria
// "nunca comprado".
//
// `opcoes.supabase` só existe para os testes (cliente falso).
export async function buscarHistoricoComprasEmLote(produtoIds, { supabase = createClient() } = {}) {
  const idsUnicos = Array.from(new Set((produtoIds || []).filter(Boolean)));
  if (idsUnicos.length === 0) return new Map();
  const { mapa, error } = await buscarIndicadoresCompra(supabase, { produtoIds: idsUnicos });
  if (error) {
    console.error('Erro ao carregar indicadores de compra (lote):', error);
    throw new Error('Falha ao carregar o histórico de compras.');
  }
  return mapa;
}

// Formata um preço-base em moeda + unidade-base (ex.: "R$ 14,80/KG") --
// NUNCA inventa a unidade. precoBase null (compra sem conversão) devolve
// null -- quem apresenta decide a mensagem; nunca "R$ 0,00".
export function formatarPrecoBase(precoBase, unidadeBase) {
  if (precoBase == null) return null;
  const valor = Number(precoBase).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return unidadeBase ? `${valor}/${String(unidadeBase).trim()}` : valor;
}

// dd/mm/aaaa a partir de uma data pura YYYY-MM-DD.
export function formatarDataHistorico(dataYYYYMMDD) {
  if (!dataYYYYMMDD) return '';
  const [ano, mes, dia] = dataYYYYMMDD.split('-');
  return `${dia}/${mes}/${ano}`;
}
