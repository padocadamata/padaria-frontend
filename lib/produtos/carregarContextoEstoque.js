import { lerEmLotes } from '../supabase/lerEmLotes';
import { PERMISSOES, hasPermissao } from '../auth/permissoes';
import { resumoSacos } from './estoque';

// Carga ÚNICA (em lotes, nunca 1 consulta por produto) do contexto de
// estoque usado pela aba Estoque, pelo Planejamento e pelo Dashboard de
// compras. Cada fonte só é lida com a permissão correspondente -- sem ela,
// a informação simplesmente não aparece (nunca vira "zero").
//
// Devolve { produtos, estoquePorProduto, sacosPorProduto, pendentesPorProduto,
//           aguardandoPorProduto, secoes, categorias, erro }.
export async function carregarContextoEstoque(supabase, permissoes) {
  const pode = (c) => hasPermissao(permissoes, c);
  const vazio = Promise.resolve({ data: [], error: null });

  const [produtos, estoque, secoes, categorias, configsSacos, pendentes, aguardando] = await Promise.all([
    lerEmLotes(() =>
      supabase.from('produtos').select('id, nome, codigo_g3, unidade_medida, secao_id, categoria_id, ativo').order('nome', { ascending: true }).order('id', { ascending: true })
    ),
    pode(PERMISSOES.ESTOQUE_VISUALIZAR) ? lerEmLotes(() => supabase.from('produtos_estoque').select('*').order('produto_id', { ascending: true })) : vazio,
    pode(PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR) ? supabase.from('catalogo_secoes').select('id, nome').order('nome') : vazio,
    pode(PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR) ? supabase.from('catalogo_categorias').select('id, nome').order('nome') : vazio,
    pode(PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR)
      ? lerEmLotes(() =>
          supabase
            .from('produto_fornecedores')
            .select('id, produto_id, ativo, controla_sacos_fechados, peso_por_saco_kg')
            .eq('controla_sacos_fechados', true)
            .order('id', { ascending: true })
        )
      : vazio,
    pode(PERMISSOES.PEDIDOS_SOLICITACOES_VISUALIZAR)
      ? lerEmLotes(() =>
          supabase
            .from('pedidos_solicitacoes')
            .select('id, produto_id, quantidade, unidade, data_solicitacao, status')
            .eq('status', 'pendente')
            .order('id', { ascending: true })
        )
      : vazio,
    pode(PERMISSOES.PEDIDOS_VISUALIZAR)
      ? lerEmLotes(() =>
          supabase
            .from('pedidos')
            .select('id, status, previsao_entrega, data_pedido')
            .eq('status', 'aguardando_entrega')
            .order('id', { ascending: true })
        )
      : vazio,
  ]);
  const erro = produtos.error || estoque.error || null;
  if (erro) return { erro };

  // Itens dos pedidos aguardando entrega (só desses pedidos).
  const aguardandoPorProduto = new Map();
  const pedidosAguardando = aguardando.data || [];
  if (pedidosAguardando.length > 0) {
    const porPedido = new Map(pedidosAguardando.map((p) => [p.id, p]));
    const ids = pedidosAguardando.map((p) => p.id);
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await lerEmLotes(() =>
        supabase.from('pedido_itens').select('id, pedido_id, produto_id, quantidade_pedida, unidade').in('pedido_id', ids.slice(i, i + 200)).order('id', { ascending: true })
      );
      for (const item of data || []) {
        if (!item.produto_id) continue;
        const p = porPedido.get(item.pedido_id);
        const lista = aguardandoPorProduto.get(item.produto_id) || [];
        lista.push({ pedidoId: item.pedido_id, quantidade: Number(item.quantidade_pedida), unidade: item.unidade, previsao: p?.previsao_entrega || null });
        aguardandoPorProduto.set(item.produto_id, lista);
      }
    }
  }

  // Saldo de sacos fechados por configuração (só com Sacos > visualizar).
  let saldoPorConfig = null;
  const configs = configsSacos.data || [];
  if (pode(PERMISSOES.PRODUCAO_SACOS_VISUALIZAR) && configs.length > 0) {
    saldoPorConfig = new Map();
    const ids = configs.filter((c) => c.ativo).map((c) => c.id);
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await lerEmLotes(() =>
        supabase.from('sacos_fechados_movimentacoes').select('id, produto_fornecedor_id, quantidade_sacos').in('produto_fornecedor_id', ids.slice(i, i + 200)).order('id', { ascending: true })
      );
      if (error) {
        saldoPorConfig = null;
        break;
      }
      for (const m of data || []) saldoPorConfig.set(m.produto_fornecedor_id, (saldoPorConfig.get(m.produto_fornecedor_id) || 0) + Number(m.quantidade_sacos));
    }
  }

  const unidadePorProduto = new Map((produtos.data || []).map((p) => [p.id, p.unidade_medida]));
  const configsPorProduto = new Map();
  for (const c of configs) {
    const lista = configsPorProduto.get(c.produto_id) || [];
    lista.push(c);
    configsPorProduto.set(c.produto_id, lista);
  }
  const sacosPorProduto = new Map();
  for (const [produtoId, lista] of configsPorProduto) {
    const r = resumoSacos(lista, saldoPorConfig, unidadePorProduto.get(produtoId));
    if (r) sacosPorProduto.set(produtoId, r);
  }

  const pendentesPorProduto = new Map();
  for (const s of pendentes.data || []) {
    if (!s.produto_id) continue;
    const lista = pendentesPorProduto.get(s.produto_id) || [];
    lista.push({ id: s.id, quantidade: Number(s.quantidade), unidade: s.unidade, data: s.data_solicitacao });
    pendentesPorProduto.set(s.produto_id, lista);
  }

  return {
    produtos: produtos.data || [],
    estoquePorProduto: new Map((estoque.data || []).map((r) => [r.produto_id, r])),
    sacosPorProduto,
    pendentesPorProduto,
    aguardandoPorProduto,
    secoes: secoes.data || [],
    categorias: categorias.data || [],
    podeVerPendentes: pode(PERMISSOES.PEDIDOS_SOLICITACOES_VISUALIZAR),
    podeVerAguardando: pode(PERMISSOES.PEDIDOS_VISUALIZAR),
    erro: null,
  };
}
