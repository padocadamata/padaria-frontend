import { lerEmLotes } from '../supabase/lerEmLotes';
import { PERMISSOES, hasPermissao } from '../auth/permissoes';
import { buscarIndicadoresCompra } from './indicadoresCompra';
import { lerFornecedoresPorIds } from './menorPreco';
import { carregarContextoEstoque } from '../produtos/carregarContextoEstoque';

// Carga ÚNICA compartilhada por Pedidos > Dashboard e Pedidos > Planejamento
// (nenhuma consulta duplicada, nenhuma por produto): histórico completo de
// compras efetivas + indicadores (regra única), o pedido/modalidade de cada
// linha (para contar eventos por pedido) e o contexto de estoque
// (mínimo, atual, dias preferenciais, solicitações pendentes, pedidos
// aguardando). Cada fonte respeita a permissão de quem vê.
export async function carregarDadosCompras(supabase, permissoes) {
  const pode = (c) => hasPermissao(permissoes, c);
  const [indicadores, contexto] = await Promise.all([
    pode(PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR)
      ? buscarIndicadoresCompra(supabase)
      : Promise.resolve({ mapa: new Map(), linhas: [], error: null }),
    carregarContextoEstoque(supabase, permissoes),
  ]);
  if (indicadores.error) return { erro: indicadores.error };
  if (contexto.erro) return { erro: contexto.erro };

  // pedido de cada linha de histórico (pedido_item_id -> pedido_id) e
  // modalidade do pedido. Sem permissão de Pedidos, cada linha vale como um
  // evento próprio (nunca inventa agrupamento).
  const pedidoPorItem = new Map();
  const modalidadePorPedido = new Map();
  const itens = Array.from(new Set(indicadores.linhas.map((l) => l.pedido_item_id).filter(Boolean)));
  if (itens.length > 0 && pode(PERMISSOES.PEDIDOS_VISUALIZAR)) {
    for (let i = 0; i < itens.length; i += 200) {
      const { data, error } = await lerEmLotes(() =>
        supabase.from('pedido_itens').select('id, pedido_id').in('id', itens.slice(i, i + 200)).order('id', { ascending: true })
      );
      if (error) break;
      for (const r of data || []) pedidoPorItem.set(r.id, r.pedido_id);
    }
    const pedidos = Array.from(new Set(pedidoPorItem.values()));
    for (let i = 0; i < pedidos.length; i += 200) {
      const { data, error } = await lerEmLotes(() =>
        supabase.from('pedidos').select('id, modalidade_compra').in('id', pedidos.slice(i, i + 200)).order('id', { ascending: true })
      );
      if (error) break;
      for (const r of data || []) modalidadePorPedido.set(r.id, r.modalidade_compra);
    }
  }

  // Nome de TODOS os fornecedores do histórico (filtro e "Compras por
  // fornecedor"), numa leitura em blocos -- nunca uma por fornecedor.
  const fornecedores = await lerFornecedoresPorIds(supabase, indicadores.linhas.map((l) => l.fornecedor_id));
  if (fornecedores.error) return { erro: fornecedores.error };

  const unidadesPorProduto = new Map(contexto.produtos.map((p) => [p.id, p.unidade_medida || null]));
  return {
    fornecedores: fornecedores.mapa,
    linhas: indicadores.linhas,
    indicadores: indicadores.mapa,
    pedidoPorItem,
    modalidadePorPedido,
    unidadesPorProduto,
    contexto,
    erro: null,
  };
}

// Modalidade de uma linha: 'pedido_com_entrega' | 'compra_presencial' | 'manual'.
export function modalidadeDaLinha(linha, dados) {
  if (linha.origem === 'manual') return 'manual';
  const pedido = linha.pedido_item_id ? dados.pedidoPorItem.get(linha.pedido_item_id) : null;
  return (pedido && dados.modalidadePorPedido.get(pedido)) || (linha.origem === 'compra_presencial' ? 'compra_presencial' : 'pedido_com_entrega');
}
