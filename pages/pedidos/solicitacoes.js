import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import RequireAuth from '../../components/RequireAuth';
import PaginaPedidos from '../../components/pedidos/PaginaPedidos';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import Checkbox from '../../components/ui/Checkbox';
import estilos from '../../components/pedidos/pedidos.module.css';
import SolicitacaoForm from '../../components/pedidos/SolicitacaoForm';
import SolicitacoesLista from '../../components/pedidos/SolicitacoesLista';
import PedidoForm from '../../components/pedidos/PedidoForm';
import ConfirmarAcaoModal from '../../components/admin/ConfirmarAcaoModal';
import { PERMISSOES, hasPermissao } from '../../lib/auth/permissoes';
import { createClient } from '../../lib/supabase/client';
import { useAuth } from '../../hooks/useAuth';
import { lerEmLotes } from '../../lib/supabase/lerEmLotes';
import { useOrdenacao } from '../../lib/ordenacao/useOrdenacao';
import { APARENCIA_FIXA } from '../../lib/branding/tema';
import { buscarHistoricoComprasEmLote } from '../../lib/pedidos/historicoCompras';
import { useFiltrosPersistidos } from '../../lib/filtros/useFiltrosPersistidos';
import { FILTROS_SOLICITACOES } from '../../lib/filtros/telas';
import {
  destaqueForaDoFiltro,
  estadoDoDestaque,
  idDestaqueDaQuery,
  idDomDaSolicitacao,
  solicitacoesExibidas,
} from '../../lib/pedidos/solicitacaoDestaque';
import {
  podeSelecionarSolicitacao,
  idsSelecionaveis,
  estadoSelecaoTodos,
  alternarTodos,
  alternarUm,
  podarSelecao,
  executarEmLote,
  resumirResultadoLote,
} from '../../lib/pedidos/solicitacoesLote';

// Extrai defensivamente o `id` do pedido recém-criado a partir do que
// supabase.rpc() devolve em `data` -- criar_pedido/registrar_compra_
// presencial declaram `returns public.pedidos` (linha única, não SETOF),
// e o comportamento documentado do PostgREST/supabase-js para isso é
// devolver um OBJETO único (não array). Não executei nenhuma das duas
// RPCs neste ambiente para confirmar isso em runtime (proibido nesta
// rodada) -- por isso esta função aceita também a forma em array como
// fallback defensivo, e NUNCA assume `data.id` cegamente: se nenhuma das
// duas formas produzir um id válido, devolve null, e quem chama trata
// isso como falha operacional (nunca tenta concluir a solicitação nem
// recria o pedido nesse caso).
function extrairPedidoIdCriado(data) {
  if (!data) return null;
  if (Array.isArray(data)) {
    return data[0]?.id || null;
  }
  if (typeof data === 'object' && data.id) {
    return data.id;
  }
  return null;
}

// Solicitações internas de compra -- "precisamos comprar isso", tratado
// pelo administrativo (auditoria aprovada da frente Pedidos ->
// Resumo/Pedidos/Solicitações). Depende da migration definitiva
// supabase/migrations/0043_pedidos_solicitacoes.sql -- nesta cópia de
// trabalho as chamadas de RPC/tabela abaixo só funcionarão depois que
// essa migration for aplicada no Supabase real.
function SolicitacoesConteudo() {
  const router = useRouter();
  const { permissoes } = useAuth();

  const podeInserir = hasPermissao(permissoes, PERMISSOES.PEDIDOS_SOLICITACOES_INSERIR);
  const podeEditar = hasPermissao(permissoes, PERMISSOES.PEDIDOS_SOLICITACOES_EDITAR);
  const podeExcluir = hasPermissao(permissoes, PERMISSOES.PEDIDOS_SOLICITACOES_EXCLUIR);
  const podeRealizar = hasPermissao(permissoes, PERMISSOES.PEDIDOS_SOLICITACOES_REALIZAR);
  // "Criar pedido" a partir de uma solicitação exige as DUAS permissões:
  // pedidos_solicitacoes.realizar (concluir a solicitação) E
  // pedidos.inserir (criar o pedido em si -- famílias independentes, mas
  // esta AÇÃO específica cruza as duas por natureza).
  const podeInserirPedido = hasPermissao(permissoes, PERMISSOES.PEDIDOS_INSERIR);
  const podeReceberPedido = hasPermissao(permissoes, PERMISSOES.PEDIDOS_RECEBER);
  // Migration 0073: Retirada criada daqui também pode lançar o financeiro.
  const podeLancarFinanceiro = hasPermissao(permissoes, PERMISSOES.CONTAS_PAGAR_EDITAR);
  const podePagarFinanceiro = hasPermissao(permissoes, PERMISSOES.CONTAS_PAGAR_PAGAR);
  const podeCriarPedido = podeRealizar && podeInserirPedido;
  // Reabrir/Excluir pedido a partir de uma Solicitação realizada usam as
  // MESMAS permissões de PEDIDOS de sempre (nunca pedidos_solicitacoes.*)
  // -- poder ver Solicitações não autoriza reabrir/excluir um Pedido.
  const podeReabrirPedido = hasPermissao(permissoes, PERMISSOES.PEDIDOS_REABRIR_RECEBIMENTO);
  const podeExcluirPedido = hasPermissao(permissoes, PERMISSOES.PEDIDOS_EXCLUIR);
  // Histórico de compras (apoio informativo, auditoria aprovada da frente
  // "Pedidos > Solicitações -- Histórico de Compras"): a RLS de
  // produtos_historico_compras/produtos_resumo_compras (migration 0023)
  // exige catalogo_produtos.visualizar -- checado ANTES de qualquer
  // consulta, nunca depois (uma resposta vazia por falta de permissão
  // nunca deve ser confundida com "nunca comprado", ver CelulaHistorico em
  // SolicitacoesLista.js).
  const podeVerHistorico = hasPermissao(permissoes, PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR);

  const aparencia = APARENCIA_FIXA;

  const [solicitacoes, setSolicitacoes] = useState([]);
  const [nomePorId, setNomePorId] = useState({});
  // Status + modalidade ATUAIS de cada pedido vinculado (pedido_id ->
  // { status, modalidade_compra }) -- decide quando mostrar Reabrir/
  // Excluir pedido na lista. Reabrir exige status='recebido' E
  // modalidade_compra<>'compra_presencial' -- reabrir_recebimento_pedido
  // (migration 0037) rejeita explicitamente compra presencial (ela nunca
  // passa por aguardando_entrega; sua correção é via
  // editar_compra_presencial(), tela própria de Pedidos, fora desta
  // frente). Sem a modalidade aqui, o ícone aparecia para Retirada e a
  // RPC sempre falhava -- bug já corrigido nesta rodada. Recarregado
  // junto com as solicitações.
  const [infoPedidoPorId, setInfoPedidoPorId] = useState({});
  // Histórico de compras: Map<produto_id, indicadores de compra> (lib/pedidos/indicadoresCompra.js),
  // carregado em UMA busca em lote (nunca 1 por solicitação/produto) depois
  // de `solicitacoes` mudar -- ver useEffect dedicado abaixo. Um erro aqui
  // (erroHistorico) é só informativo na coluna/célula correspondente e
  // NUNCA impede carregar/criar/editar/excluir/realizar/reabrir/vincular
  // solicitações ou pedidos (seção 9 da auditoria aprovada).
  const [historicoPorProdutoId, setHistoricoPorProdutoId] = useState(new Map());
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [erroHistorico, setErroHistorico] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [mensagemSucesso, setMensagemSucesso] = useState('');
  const [recarregarTick, setRecarregarTick] = useState(0);
  // "Mostrar realizadas" persistido durante a sessão de login (lib/filtros).
  const preferencias = useFiltrosPersistidos('pedidos.solicitacoes', FILTROS_SOLICITACOES);
  const { mostrarRealizadas } = preferencias.valores;
  const setMostrarRealizadas = (valor) => preferencias.definir('mostrarRealizadas', valor);
  // Ordenação do cabeçalho da lista, guardada durante a sessão de login.
  // Fica aqui (e não dentro da lista) para sobreviver a filtros que esvaziam
  // a lista momentaneamente.
  const ordenacaoLista = useOrdenacao({ persistirEm: 'pedidos.solicitacoes' });

  const [modalForm, setModalForm] = useState(null); // { modo: 'criar'|'editar', solicitacao }
  const [confirmarExclusao, setConfirmarExclusao] = useState(null);
  const [excluindo, setExcluindo] = useState(false);
  const [erroExclusao, setErroExclusao] = useState('');

  const [confirmarRealizacao, setConfirmarRealizacao] = useState(null);
  const [observacaoRealizacao, setObservacaoRealizacao] = useState('');
  const [realizando, setRealizando] = useState(false);
  const [erroRealizacao, setErroRealizacao] = useState('');

  // Reabrir recebimento de um pedido vinculado (mesma RPC/regra de
  // pages/pedidos.js, migration 0027) -- nunca mexe na Solicitação, que
  // continua realizada com o pedido_id preservado.
  const [pedidoParaReabrir, setPedidoParaReabrir] = useState(null); // pedido_id
  const [reabrindoPedido, setReabrindoPedido] = useState(false);
  const [erroReaberturaPedido, setErroReaberturaPedido] = useState('');

  // Excluir um pedido vinculado a partir da Solicitação -- MESMA operação
  // segura da aba Pedidos: excluir_pedido_com_solicitacoes (migration
  // 0045), que desvincula (volta a pendente, pedido_id=NULL) toda
  // Solicitação ligada antes de excluir o pedido, atomicamente.
  const [pedidoParaExcluirDaSolicitacao, setPedidoParaExcluirDaSolicitacao] = useState(null); // pedido_id
  const [excluindoPedidoDaSolicitacao, setExcluindoPedidoDaSolicitacao] = useState(false);
  const [erroExclusaoPedidoDaSolicitacao, setErroExclusaoPedidoDaSolicitacao] = useState('');

  // Fluxo "Criar pedido" (seções 19-23 da auditoria aprovada) --
  // `modalCriarPedido` guarda a solicitação sendo convertida (abre
  // PedidoForm pré-preenchido); `pedidoPendenteVinculo` só existe quando
  // o Pedido JÁ FOI CRIADO com sucesso mas a vinculação/conclusão da
  // solicitação falhou -- nesse estado a única ação oferecida é
  // "Tentar vincular novamente" (chama SOMENTE concluir_solicitacao_com_
  // pedido, nunca recria o pedido).
  const [modalCriarPedido, setModalCriarPedido] = useState(null);
  const [pedidoPendenteVinculo, setPedidoPendenteVinculo] = useState(null); // { solicitacaoId, pedidoId }
  const [vinculando, setVinculando] = useState(false);
  const [erroVinculo, setErroVinculo] = useState('');
  // Aviso prévio (decisão fechada): PedidoForm exige produto do Catálogo
  // em todo item -- não alteramos essa validação. Para uma solicitação
  // NÃO cadastrada, mostramos este aviso ANTES de abrir o PedidoForm
  // (que é um overlay fixo -- um banner atrás dele nunca apareceria).
  const [avisoProdutoNaoCadastrado, setAvisoProdutoNaoCadastrado] = useState(null); // solicitacao

  // Seleção múltipla (lib/pedidos/solicitacoesLote.js) -- Set de IDs de
  // solicitação, nunca índice visual. Ações em lote reaproveitam, item a
  // item, as MESMAS RPCs da ação individual.
  const [selecionados, setSelecionados] = useState(() => new Set());
  const [confirmarLote, setConfirmarLote] = useState(null); // 'concluir' | 'excluir' | null
  const [observacaoLote, setObservacaoLote] = useState('');
  const [executandoLote, setExecutandoLote] = useState(false);
  const [progressoLote, setProgressoLote] = useState(null); // { feitos, total }
  const [resultadoLote, setResultadoLote] = useState(null); // { tom, titulo, detalhes }

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      setCarregando(true);
      setErro('');
      const supabase = createClient();

      const [solicitacoesResp, usuariosResp] = await Promise.all([
        // Leitura COMPLETA em lotes (lib/supabase/lerEmLotes): um select
        // único seria cortado em silêncio nas 1000 linhas do PostgREST e as
        // solicitações mais novas (pendentes inclusive) sumiriam da lista.
        lerEmLotes(() =>
          supabase
            .from('pedidos_solicitacoes')
            .select(
              'id, produto_id, descricao, unidade, quantidade, data_solicitacao, observacao, status, pedido_id, realizado_em, realizado_por, observacao_realizacao, criado_por, criado_em'
            )
            .order('id')
        ),
        // Resolve nomes de solicitante/quem realizou -- mesmo padrão de
        // join manual via mapa já usado em pages/pedidos.js
        // (fornecedorNomePorId). Se a RLS de public.usuarios não liberar
        // outros usuários para este perfil, o mapa fica vazio e a lista
        // cai no fallback (mostra o UUID) -- degrada sem quebrar.
        supabase.from('usuarios').select('id, nome'),
      ]);

      if (!ativo) return;

      if (solicitacoesResp.error) {
        console.error('Erro ao carregar solicitações:', solicitacoesResp.error);
        setErro('Não foi possível carregar as solicitações.');
        setSolicitacoes([]);
        setCarregando(false);
        return;
      }

      if (usuariosResp.error) {
        console.error('Erro ao carregar usuários (nomes de solicitante):', usuariosResp.error);
      }

      const mapaNomes = {};
      for (const u of usuariosResp.data || []) {
        mapaNomes[u.id] = u.nome;
      }

      const ordenadas = [...(solicitacoesResp.data || [])].sort((a, b) => {
        if (a.data_solicitacao !== b.data_solicitacao) return a.data_solicitacao < b.data_solicitacao ? -1 : 1;
        return a.criado_em < b.criado_em ? -1 : 1;
      });

      // Busca status + modalidade ATUAIS de cada pedido vinculado -- decide
      // quando Reabrir/Excluir pedido aparecem na lista (mesma exigência
      // das próprias RPCs: reabrir só com status='recebido' e
      // modalidade_compra<>'compra_presencial'; excluir só com
      // status='aguardando_entrega'). Segunda query, depende do resultado
      // da primeira -- não dá para rodar em paralelo.
      const idsPedidosVinculados = Array.from(
        new Set((solicitacoesResp.data || []).filter((s) => s.pedido_id).map((s) => s.pedido_id))
      );
      const mapaInfoPedido = {};
      if (idsPedidosVinculados.length > 0) {
        const pedidosResp = await supabase
          .from('pedidos')
          .select('id, status, modalidade_compra')
          .in('id', idsPedidosVinculados);
        if (!ativo) return;
        if (pedidosResp.error) {
          console.error('Erro ao carregar status/modalidade dos pedidos vinculados:', pedidosResp.error);
        } else {
          for (const p of pedidosResp.data || []) {
            mapaInfoPedido[p.id] = { status: p.status, modalidade_compra: p.modalidade_compra };
          }
        }
      }

      setSolicitacoes(ordenadas);
      setNomePorId(mapaNomes);
      setInfoPedidoPorId(mapaInfoPedido);
      setCarregando(false);
    }

    carregar();
    return () => {
      ativo = false;
    };
  }, [recarregarTick]);

  // Histórico de compras EM LOTE (nunca 1 query por solicitação/produto,
  // seção 4 da auditoria aprovada): dispara sempre que a lista de
  // solicitações é (re)carregada. Sem permissão de Catálogo, nem tenta
  // consultar -- 0 linhas por RLS nunca deve ser confundido com "nunca
  // comprado" (seção 3 da auditoria aprovada).
  useEffect(() => {
    let ativo = true;

    async function carregarHistorico() {
      setErroHistorico(false);

      if (!podeVerHistorico) {
        setHistoricoPorProdutoId(new Map());
        return;
      }

      const produtoIds = solicitacoes.filter((s) => s.produto_id).map((s) => s.produto_id);
      if (produtoIds.length === 0) {
        setHistoricoPorProdutoId(new Map());
        return;
      }

      setCarregandoHistorico(true);
      try {
        const mapa = await buscarHistoricoComprasEmLote(produtoIds);
        if (!ativo) return;
        setHistoricoPorProdutoId(mapa);
      } catch (error) {
        console.error('Erro ao carregar histórico de compras em lote:', error);
        if (!ativo) return;
        setErroHistorico(true);
        setHistoricoPorProdutoId(new Map());
      } finally {
        if (ativo) setCarregandoHistorico(false);
      }
    }

    carregarHistorico();
    return () => {
      ativo = false;
    };
  }, [solicitacoes, podeVerHistorico]);

  useEffect(() => {
    if (!mensagemSucesso) return undefined;
    const timer = setTimeout(() => setMensagemSucesso(''), 4000);
    return () => clearTimeout(timer);
  }, [mensagemSucesso]);

  // Abertura direta via /pedidos/solicitacoes?id=<uuid> (link da Central de
  // Notificações, migration 0080 -- lib/pedidos/solicitacaoDestaque.js). A
  // solicitação aberta é realçada e, se estiver realizada, aparece mesmo com
  // "Mostrar realizadas" desligado -- sem alterar o filtro salvo. Excluída:
  // só um aviso informativo. A permissão para ver é a mesma que já protege a
  // página (RequireAuth, pedidos_solicitacoes.visualizar).
  const idDestaque = router.isReady ? idDestaqueDaQuery(router.query.id) : null;
  // Antes de dizer "não encontrada", recarrega a lista UMA vez por id: quem
  // já estava nesta tela e abre uma notificação nova teria uma lista
  // anterior à solicitação.
  const [idConferidoNoBanco, setIdConferidoNoBanco] = useState(null);
  const estadoBase = estadoDoDestaque(idDestaque, solicitacoes, carregando);
  const precisaConferir = estadoBase === 'nao_encontrada' && idConferidoNoBanco !== idDestaque;
  const estadoDestaque = precisaConferir ? 'carregando' : estadoBase;
  const destaqueOculto = destaqueForaDoFiltro(solicitacoes, mostrarRealizadas, idDestaque);
  const roladoParaRef = useRef(null);

  useEffect(() => {
    if (!precisaConferir) return;
    setIdConferidoNoBanco(idDestaque);
    setCarregando(true); // mesmo lote: o aviso "não encontrada" não pisca antes da recarga
    setRecarregarTick((t) => t + 1);
  }, [precisaConferir, idDestaque]);

  useEffect(() => {
    if (estadoDestaque !== 'encontrada' || roladoParaRef.current === idDestaque) return undefined;
    // Espera o DataTable decidir entre tabela e cartões (useMediaQuery).
    const quadro = window.requestAnimationFrame(() => {
      const alvo = document.getElementById(idDomDaSolicitacao(idDestaque));
      if (!alvo) return;
      roladoParaRef.current = idDestaque;
      alvo.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(quadro);
  }, [estadoDestaque, idDestaque]);

  function limparDestaque() {
    const { id: _id, ...semId } = router.query;
    roladoParaRef.current = null;
    router.replace({ pathname: '/pedidos/solicitacoes', query: semId }, undefined, { shallow: true });
  }

  const solicitacoesVisiveis = solicitacoesExibidas(solicitacoes, mostrarRealizadas, idDestaque);

  const permissoesLote = { podeRealizar, podeExcluir };
  const selecaoHabilitada = podeRealizar || podeExcluir;
  const idsVisiveisSelecionaveis = useMemo(
    () => idsSelecionaveis(solicitacoesVisiveis, permissoesLote),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [solicitacoes, mostrarRealizadas, podeRealizar, podeExcluir, idDestaque]
  );

  // Toda vez que o conjunto exibido muda (recarga após ação, filtro), tira
  // da seleção o que não está mais visível/selecionável -- nunca fica
  // seleção invisível.
  useEffect(() => {
    setSelecionados((atual) => {
      const podada = podarSelecao(atual, idsVisiveisSelecionaveis);
      return podada.size === atual.size ? atual : podada;
    });
  }, [idsVisiveisSelecionaveis]);

  function alternarMostrarRealizadas(marcado) {
    // Mudou o conjunto exibido -> começa sem seleção (evita confusão).
    setSelecionados(new Set());
    setMostrarRealizadas(marcado);
  }

  // Ordem da execução = ordem da lista na tela (previsível para quem lê o resultado).
  const idsSelecionadosOrdenados = solicitacoesVisiveis.filter((s) => selecionados.has(s.id)).map((s) => s.id);
  const quantidadeSelecionadas = idsSelecionadosOrdenados.length;
  const estadoTodos = estadoSelecaoTodos(idsVisiveisSelecionaveis, selecionados);

  function abrirConfirmarLote(tipo) {
    setObservacaoLote('');
    setResultadoLote(null);
    setConfirmarLote(tipo);
  }

  function fecharConfirmarLote() {
    if (executandoLote) return;
    setConfirmarLote(null);
    setObservacaoLote('');
  }

  async function executarLote() {
    const tipo = confirmarLote;
    const ids = idsSelecionadosOrdenados;
    if (!tipo || ids.length === 0) return;

    const descricaoPorId = Object.fromEntries(solicitacoes.map((s) => [s.id, s.descricao]));
    const supabase = createClient();
    const observacao = observacaoLote.trim() || null;
    // MESMAS RPCs/parâmetros da ação individual (confirmarRealizacaoSemPedido
    // / confirmarExclusaoSolicitacao) -- o servidor continua validando
    // permissão e status de cada item.
    const acao =
      tipo === 'concluir'
        ? (id) => supabase.rpc('marcar_solicitacao_realizada', { p_id: id, p_observacao_realizacao: observacao })
        : (id) => supabase.rpc('excluir_solicitacao_pendente', { p_id: id });

    setExecutandoLote(true);
    setProgressoLote({ feitos: 0, total: ids.length });
    const resultado = await executarEmLote(ids, acao, (feitos, total) => setProgressoLote({ feitos, total }));
    for (const f of resultado.falhas) {
      console.error(`Erro ao ${tipo === 'concluir' ? 'concluir' : 'excluir'} solicitação em lote (${f.id}):`, f.error);
    }
    setExecutandoLote(false);
    setProgressoLote(null);
    setConfirmarLote(null);
    setObservacaoLote('');

    // Mantém selecionadas SÓ as que falharam -- a recarga abaixo poda as que
    // não estão mais pendentes/visíveis (ex.: já realizadas por outra pessoa).
    setSelecionados(new Set(resultado.falhas.map((f) => f.id)));
    setResultadoLote(resumirResultadoLote(resultado, tipo, descricaoPorId));
    setRecarregarTick((t) => t + 1);
  }

  const selecaoTabela = selecaoHabilitada
    ? {
        selecionados,
        podeSelecionar: (s) => podeSelecionarSolicitacao(s, permissoesLote),
        onAlternar: (s) => setSelecionados((atual) => alternarUm(s.id, atual)),
        rotuloLinha: (s) => `a solicitação de ${s.descricao}`,
        estadoTodos,
        onAlternarTodos: () => setSelecionados((atual) => alternarTodos(idsVisiveisSelecionaveis, atual)),
        desabilitado: executandoLote,
        semSelecionaveis: idsVisiveisSelecionaveis.length === 0,
      }
    : null;

  function fecharModalForm() {
    setModalForm(null);
  }

  function aoSalvarForm() {
    fecharModalForm();
    setMensagemSucesso(modalForm?.modo === 'editar' ? 'Solicitação atualizada com sucesso.' : 'Solicitação criada com sucesso.');
    setRecarregarTick((t) => t + 1);
  }

  function abrirConfirmarExclusao(s) {
    setErroExclusao('');
    setConfirmarExclusao(s);
  }

  function fecharConfirmarExclusao() {
    setConfirmarExclusao(null);
    setErroExclusao('');
  }

  async function confirmarExclusaoSolicitacao() {
    setExcluindo(true);
    setErroExclusao('');
    const supabase = createClient();
    const { error } = await supabase.rpc('excluir_solicitacao_pendente', { p_id: confirmarExclusao.id });
    setExcluindo(false);
    if (error) {
      console.error('Erro ao excluir solicitação:', error);
      setErroExclusao('Não foi possível excluir esta solicitação. Tente novamente.');
      return;
    }
    setConfirmarExclusao(null);
    setMensagemSucesso('Solicitação excluída.');
    setRecarregarTick((t) => t + 1);
  }

  function abrirConfirmarRealizacao(s) {
    setObservacaoRealizacao('');
    setErroRealizacao('');
    setConfirmarRealizacao(s);
  }

  function fecharConfirmarRealizacao() {
    setConfirmarRealizacao(null);
    setObservacaoRealizacao('');
    setErroRealizacao('');
  }

  async function confirmarRealizacaoSemPedido() {
    setRealizando(true);
    setErroRealizacao('');
    const supabase = createClient();
    const { error } = await supabase.rpc('marcar_solicitacao_realizada', {
      p_id: confirmarRealizacao.id,
      p_observacao_realizacao: observacaoRealizacao.trim() || null,
    });
    setRealizando(false);
    if (error) {
      console.error('Erro ao marcar solicitação como realizada:', error);
      setErroRealizacao('Não foi possível marcar esta solicitação como realizada. Tente novamente.');
      return;
    }
    setConfirmarRealizacao(null);
    setMensagemSucesso('Solicitação marcada como realizada.');
    setRecarregarTick((t) => t + 1);
  }

  // Solicitação COM produto cadastrado -> abre PedidoForm direto.
  // Solicitação NÃO cadastrada -> mostra o aviso primeiro (decisão
  // fechada, seção 3): PedidoForm vai exigir a escolha de um produto do
  // Catálogo antes de salvar, e isso precisa ficar claro ANTES de abrir
  // o formulário, não como uma surpresa na hora de salvar.
  function abrirCriarPedido(s) {
    setErroVinculo('');
    if (!s.produto_id) {
      setAvisoProdutoNaoCadastrado(s);
    } else {
      setModalCriarPedido(s);
    }
  }

  function confirmarAvisoEContinuar() {
    const s = avisoProdutoNaoCadastrado;
    setAvisoProdutoNaoCadastrado(null);
    setModalCriarPedido(s);
  }

  function fecharCriarPedido() {
    setModalCriarPedido(null);
  }

  // Chamado pelo PedidoForm (onSalvo) só DEPOIS de criar_pedido/
  // registrar_compra_presencial já terem retornado sucesso REAL -- o
  // pedido já existe no banco neste ponto, ocorra o que ocorrer daqui
  // pra frente. NUNCA cria um segundo pedido em nenhuma circunstância
  // desta função.
  async function aoPedidoCriadoDaSolicitacao(pedidoCriado) {
    const solicitacaoId = modalCriarPedido?.id;
    fecharCriarPedido();

    const pedidoId = extrairPedidoIdCriado(pedidoCriado);
    if (!solicitacaoId || !pedidoId) {
      setErro('Pedido criado, mas não foi possível identificar o ID do pedido para concluir a solicitação automaticamente. Confira o pedido criado e trate a solicitação manualmente (ela continua pendente) — nenhum pedido duplicado foi criado.');
      setRecarregarTick((t) => t + 1);
      return;
    }

    await vincularSolicitacaoAoPedido(solicitacaoId, pedidoId);
  }

  async function vincularSolicitacaoAoPedido(solicitacaoId, pedidoId) {
    setVinculando(true);
    setErroVinculo('');
    const supabase = createClient();
    const { error } = await supabase.rpc('concluir_solicitacao_com_pedido', {
      p_id: solicitacaoId,
      p_pedido_id: pedidoId,
    });
    setVinculando(false);

    if (error) {
      console.error('Erro ao concluir solicitação com pedido:', error);
      setPedidoPendenteVinculo({ solicitacaoId, pedidoId });
      setErroVinculo('Pedido criado, mas não foi possível concluir a solicitação.');
      return;
    }

    setPedidoPendenteVinculo(null);
    setErroVinculo('');
    setMensagemSucesso('Pedido criado e solicitação concluída com sucesso.');
    setRecarregarTick((t) => t + 1);
  }

  function tentarVincularNovamente() {
    if (!pedidoPendenteVinculo) return;
    vincularSolicitacaoAoPedido(pedidoPendenteVinculo.solicitacaoId, pedidoPendenteVinculo.pedidoId);
  }

  function fecharAvisoVinculoPendente() {
    // A solicitação continua pendente e o pedido continua existindo
    // normalmente -- fechar aqui só descarta o atalho de retry desta
    // tela, nunca desfaz nada já persistido.
    setPedidoPendenteVinculo(null);
    setErroVinculo('');
  }

  function abrirPedido(pedidoId) {
    router.push(`/pedidos?id=${pedidoId}`);
  }

  function abrirConfirmarReabrirPedido(pedidoId) {
    setErroReaberturaPedido('');
    setPedidoParaReabrir(pedidoId);
  }

  function fecharConfirmarReabrirPedido() {
    setPedidoParaReabrir(null);
    setErroReaberturaPedido('');
  }

  // Mesma RPC/regra de pages/pedidos.js (reabrir_recebimento_pedido,
  // migration 0027) -- não sabe nada sobre pedidos_solicitacoes (a tabela
  // não existia quando ela foi escrita), então nunca mexe na Solicitação
  // vinculada: ela continua realizada, com o mesmo pedido_id.
  async function confirmarReabrirPedido() {
    setReabrindoPedido(true);
    setErroReaberturaPedido('');
    const supabase = createClient();
    const { error } = await supabase.rpc('reabrir_recebimento_pedido', { p_pedido_id: pedidoParaReabrir });
    setReabrindoPedido(false);
    if (error) {
      console.error('Erro ao reabrir recebimento do pedido:', error);
      setErroReaberturaPedido('Não foi possível reabrir o recebimento deste pedido. Tente novamente ou avise um administrador.');
      return;
    }
    setPedidoParaReabrir(null);
    setMensagemSucesso('Recebimento do pedido reaberto — a solicitação vinculada continua realizada.');
    setRecarregarTick((t) => t + 1);
  }

  function abrirConfirmarExcluirPedido(pedidoId) {
    setErroExclusaoPedidoDaSolicitacao('');
    setPedidoParaExcluirDaSolicitacao(pedidoId);
  }

  function fecharConfirmarExcluirPedido() {
    setPedidoParaExcluirDaSolicitacao(null);
    setErroExclusaoPedidoDaSolicitacao('');
  }

  // MESMA operação segura da aba Pedidos: excluir_pedido_com_solicitacoes
  // (migration 0045) -- desvincula atomicamente toda Solicitação ligada a
  // este pedido (volta a pendente, pedido_id=NULL) antes de excluir o
  // pedido em si. Depois de recarregar, a Solicitação reaparece sozinha
  // como pendente (nenhum tratamento extra necessário aqui).
  async function confirmarExcluirPedido() {
    setExcluindoPedidoDaSolicitacao(true);
    setErroExclusaoPedidoDaSolicitacao('');
    const supabase = createClient();
    const { error } = await supabase.rpc('excluir_pedido_com_solicitacoes', { p_pedido_id: pedidoParaExcluirDaSolicitacao });
    setExcluindoPedidoDaSolicitacao(false);
    if (error) {
      console.error('Erro ao excluir pedido vinculado:', error);
      setErroExclusaoPedidoDaSolicitacao('Não foi possível excluir este pedido. Tente novamente ou avise um administrador.');
      return;
    }
    setPedidoParaExcluirDaSolicitacao(null);
    setMensagemSucesso('Pedido excluído. A solicitação vinculada voltou para pendente.');
    setRecarregarTick((t) => t + 1);
  }

  const quantidadeVinculadasAoExcluirPedido = pedidoParaExcluirDaSolicitacao
    ? solicitacoes.filter((s) => s.pedido_id === pedidoParaExcluirDaSolicitacao).length
    : 0;

  const solicitacaoParaItemPedido = modalCriarPedido
    ? [
        {
          produto_id: modalCriarPedido.produto_id,
          produtoNome: modalCriarPedido.produto_id ? modalCriarPedido.descricao : '',
          descricao: modalCriarPedido.descricao,
          unidade: modalCriarPedido.unidade || '',
          quantidade_pedida: modalCriarPedido.quantidade,
          valor_unitario: null,
        },
      ]
    : null;

  return (
    <PaginaPedidos
      ativo="solicitacoes"
      titulo="Solicitações internas de compra"
      acoes={
        podeInserir && (
          <Button icone="plus" onClick={() => setModalForm({ modo: 'criar' })}>
            Nova solicitação
          </Button>
        )
      }
    >
      {mensagemSucesso && <Alert tom="success" className={estilos.mensagem}>{mensagemSucesso}</Alert>}
      {erro && <Alert tom="danger" className={estilos.mensagem}>{erro}</Alert>}

      {!erro && estadoDestaque === 'nao_encontrada' && (
        <Alert tom="info" className={estilos.mensagem}>
          <p>
            <strong>Solicitação não encontrada.</strong> Ela pode ter sido excluída. O aviso continua registrado no
            histórico de notificações.
          </p>
          <div className={estilos.botoesAviso}>
            <Button tamanho="sm" variante="secondary" onClick={limparDestaque}>
              Fechar
            </Button>
          </div>
        </Alert>
      )}
      {estadoDestaque === 'encontrada' && destaqueOculto && (
        <Alert tom="info" className={estilos.mensagem}>
          <p>Esta solicitação já foi concluída. Ela aparece destacada abaixo, mesmo com “Mostrar realizadas” desligado.</p>
          <div className={estilos.botoesAviso}>
            <Button tamanho="sm" variante="secondary" onClick={limparDestaque}>
              Fechar
            </Button>
          </div>
        </Alert>
      )}

      {erroVinculo && (
        <Alert tom="warning" className={estilos.avisoVinculo}>
          <p>
            <strong>{erroVinculo}</strong>
          </p>
          <p>
            O pedido já foi criado normalmente — nenhum pedido duplicado será gerado. Você pode tentar concluir a
            solicitação de novo, sem criar outro pedido.
          </p>
          <div className={estilos.botoesAviso}>
            <Button tamanho="sm" onClick={tentarVincularNovamente} disabled={vinculando}>
              {vinculando ? 'Tentando...' : 'Tentar vincular novamente'}
            </Button>
            <Button tamanho="sm" variante="secondary" onClick={fecharAvisoVinculoPendente} disabled={vinculando}>
              Fechar (a solicitação continua pendente)
            </Button>
          </div>
        </Alert>
      )}

      {resultadoLote && (
        <Alert tom={resultadoLote.tom} className={estilos.mensagem}>
          <p className={estilos.resultadoLoteTitulo}>
            <strong>{resultadoLote.titulo}</strong>
          </p>
          {resultadoLote.detalhes.length > 0 && (
            <ul className={estilos.resultadoLoteLista}>
              {resultadoLote.detalhes.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
          {resultadoLote.detalhes.length > 0 && selecionados.size > 0 && (
            <p className={estilos.resultadoLoteNota}>As que ainda estão pendentes continuam selecionadas para nova tentativa.</p>
          )}
          <div className={estilos.botoesAviso}>
            <Button tamanho="sm" variante="secondary" onClick={() => setResultadoLote(null)}>
              Fechar
            </Button>
          </div>
        </Alert>
      )}

      <div className={estilos.barraLista}>
        <Checkbox
          rotulo="Mostrar realizadas"
          checked={mostrarRealizadas}
          onChange={(e) => alternarMostrarRealizadas(e.target.checked)}
          disabled={executandoLote}
        />
        {selecaoTabela && !carregando && idsVisiveisSelecionaveis.length > 0 && (
          <div className={estilos.barraLote} role="group" aria-label="Ações em lote">
            {quantidadeSelecionadas > 0 && (
              <span className={estilos.contadorLote} aria-live="polite">
                {quantidadeSelecionadas} {quantidadeSelecionadas === 1 ? 'selecionada' : 'selecionadas'}
              </span>
            )}
            {/* Também aqui (não só no cabeçalho): nos cartões (mobile) não há cabeçalho de tabela. */}
            <Button tamanho="sm" variante="ghost" onClick={selecaoTabela.onAlternarTodos} disabled={executandoLote}>
              {estadoTodos === 'todos' ? 'Desmarcar todas' : `Selecionar todas (${idsVisiveisSelecionaveis.length})`}
            </Button>
            {quantidadeSelecionadas > 0 && (
              <>
                {podeRealizar && (
                  <Button tamanho="sm" icone="check" onClick={() => abrirConfirmarLote('concluir')} disabled={executandoLote}>
                    Concluir
                  </Button>
                )}
                {podeExcluir && (
                  <Button tamanho="sm" variante="dangerOutline" icone="trash" onClick={() => abrirConfirmarLote('excluir')} disabled={executandoLote}>
                    Excluir
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {carregando ? (
        <p role="status">Carregando solicitações...</p>
      ) : (
        <SolicitacoesLista
          solicitacoes={solicitacoesVisiveis}
          nomePorId={nomePorId}
          podeEditar={podeEditar}
          podeExcluir={podeExcluir}
          podeRealizar={podeRealizar}
          podeCriarPedido={podeCriarPedido}
          podeReabrirPedido={podeReabrirPedido}
          podeExcluirPedido={podeExcluirPedido}
          podeVerHistorico={podeVerHistorico}
          carregandoHistorico={carregandoHistorico}
          erroHistorico={erroHistorico}
          historicoPorProdutoId={historicoPorProdutoId}
          infoPedidoPorId={infoPedidoPorId}
          onEditar={(s) => setModalForm({ modo: 'editar', solicitacao: s })}
          onExcluir={abrirConfirmarExclusao}
          onCriarPedido={abrirCriarPedido}
          onMarcarRealizada={abrirConfirmarRealizacao}
          onAbrirPedido={abrirPedido}
          onReabrirPedido={abrirConfirmarReabrirPedido}
          onExcluirPedido={abrirConfirmarExcluirPedido}
          selecao={selecaoTabela}
          ordenacao={ordenacaoLista}
          idDestaque={estadoDestaque === 'encontrada' ? idDestaque : null}
          idDomDaLinha={(s) => idDomDaSolicitacao(s.id)}
        />
      )}

      {confirmarLote === 'concluir' && (
        <ConfirmarAcaoModal
          modalDS
          titulo="Concluir solicitações selecionadas"
          corPrimaria={aparencia.corPrimaria}
          confirmando={executandoLote}
          textoConfirmar={executandoLote && progressoLote ? `Concluindo ${progressoLote.feitos}/${progressoLote.total}...` : `Concluir ${quantidadeSelecionadas}`}
          mensagem={
            <div>
              <p>
                Marcar <strong>{quantidadeSelecionadas}</strong> {quantidadeSelecionadas === 1 ? 'solicitação selecionada' : 'solicitações selecionadas'} como
                realizada{quantidadeSelecionadas === 1 ? '' : 's'}, SEM criar pedido no sistema (ex.: itens já comprados por outro meio)?
              </p>
              <p>Cada solicitação é processada individualmente: se alguma não puder ser concluída, as demais seguem e o resultado é informado ao final.</p>
              <label style={{ fontWeight: 'bold', display: 'block', marginBottom: '5px', fontSize: '14px' }}>
                Observação (opcional, aplicada a todas)
              </label>
              <textarea
                value={observacaoLote}
                onChange={(e) => setObservacaoLote(e.target.value)}
                disabled={executandoLote}
                style={{ width: '100%', padding: '8px', border: '1px solid #ddd', borderRadius: '5px', boxSizing: 'border-box', minHeight: '60px', fontFamily: 'Arial' }}
              />
            </div>
          }
          onConfirmar={executarLote}
          onCancelar={fecharConfirmarLote}
        />
      )}

      {confirmarLote === 'excluir' && (
        <ConfirmarAcaoModal
          modalDS
          titulo="Excluir solicitações selecionadas"
          corPrimaria={aparencia.corPrimaria}
          perigo
          confirmando={executandoLote}
          textoConfirmar={executandoLote && progressoLote ? `Excluindo ${progressoLote.feitos}/${progressoLote.total}...` : `Excluir ${quantidadeSelecionadas}`}
          mensagem={
            <>
              Excluir <strong>{quantidadeSelecionadas}</strong> {quantidadeSelecionadas === 1 ? 'solicitação selecionada' : 'solicitações selecionadas'} definitivamente?
              <br />
              Esta ação não pode ser desfeita.
            </>
          }
          onConfirmar={executarLote}
          onCancelar={fecharConfirmarLote}
        />
      )}

      {modalForm && (
        <SolicitacaoForm
          solicitacao={modalForm.modo === 'editar' ? modalForm.solicitacao : null}
          corPrimaria={aparencia.corPrimaria}
          onSalvo={aoSalvarForm}
          onCancelar={fecharModalForm}
        />
      )}

      {confirmarExclusao && (
        <ConfirmarAcaoModal
          modalDS
          titulo="Excluir solicitação"
          corPrimaria={aparencia.corPrimaria}
          perigo
          confirmando={excluindo}
          erro={erroExclusao}
          textoConfirmar="Excluir"
          mensagem={
            <>
              Tem certeza que deseja excluir definitivamente a solicitação de <strong>{confirmarExclusao.descricao}</strong>?
              <br />
              Esta ação não pode ser desfeita.
            </>
          }
          onConfirmar={confirmarExclusaoSolicitacao}
          onCancelar={fecharConfirmarExclusao}
        />
      )}

      {confirmarRealizacao && (
        <ConfirmarAcaoModal
          modalDS
          titulo="Marcar como realizada"
          corPrimaria={aparencia.corPrimaria}
          confirmando={realizando}
          erro={erroRealizacao}
          textoConfirmar="Marcar como realizada"
          mensagem={
            <div>
              <p>
                Marcar a solicitação de <strong>{confirmarRealizacao.descricao}</strong> como realizada, SEM criar um
                pedido no sistema (ex.: item já comprado por outro meio)?
              </p>
              <label style={{ fontWeight: 'bold', display: 'block', marginBottom: '5px', fontSize: '14px' }}>
                Observação (opcional)
              </label>
              <textarea
                value={observacaoRealizacao}
                onChange={(e) => setObservacaoRealizacao(e.target.value)}
                autoFocus
                style={{ width: '100%', padding: '8px', border: '1px solid #ddd', borderRadius: '5px', boxSizing: 'border-box', minHeight: '60px', fontFamily: 'Arial' }}
              />
            </div>
          }
          onConfirmar={confirmarRealizacaoSemPedido}
          onCancelar={fecharConfirmarRealizacao}
        />
      )}

      {pedidoParaReabrir && (
        <ConfirmarAcaoModal
          modalDS
          titulo="Reabrir recebimento do pedido"
          corPrimaria={aparencia.corPrimaria}
          perigo
          confirmando={reabrindoPedido}
          erro={erroReaberturaPedido}
          textoConfirmar="Reabrir recebimento"
          mensagem={
            <p>
              Este pedido voltará para <strong>Aguardando entrega</strong>. Os dados informados no recebimento e os
              históricos de compra gerados por esse recebimento serão removidos. A solicitação vinculada continuará
              realizada, com o pedido preservado.
            </p>
          }
          onConfirmar={confirmarReabrirPedido}
          onCancelar={fecharConfirmarReabrirPedido}
        />
      )}

      {pedidoParaExcluirDaSolicitacao && (
        <ConfirmarAcaoModal
          modalDS
          titulo="Excluir pedido definitivamente"
          corPrimaria={aparencia.corPrimaria}
          perigo
          confirmando={excluindoPedidoDaSolicitacao}
          erro={erroExclusaoPedidoDaSolicitacao}
          textoConfirmar="Excluir"
          mensagem={
            <>
              Tem certeza que deseja excluir definitivamente este pedido?
              <br />
              Esta ação é definitiva e não pode ser desfeita.
              {quantidadeVinculadasAoExcluirPedido > 0 && (
                <>
                  <br />
                  {quantidadeVinculadasAoExcluirPedido === 1
                    ? 'A solicitação vinculada a ele voltará para pendente.'
                    : `As ${quantidadeVinculadasAoExcluirPedido} solicitações vinculadas a ele voltarão para pendente.`}
                </>
              )}
            </>
          }
          onConfirmar={confirmarExcluirPedido}
          onCancelar={fecharConfirmarExcluirPedido}
        />
      )}

      {avisoProdutoNaoCadastrado && (
        <ConfirmarAcaoModal
          modalDS
          titulo="Produto não cadastrado"
          corPrimaria={aparencia.corPrimaria}
          textoConfirmar="Continuar"
          mensagem={
            <p>
              A solicitação <strong>{avisoProdutoNaoCadastrado.descricao}</strong> não tem um produto do Catálogo
              vinculado. Para criar um Pedido, selecione um produto do Catálogo para este item. Se o produto não
              existir, cadastre-o primeiro no Catálogo e depois selecione-o. Se preferir não cadastrar, use
              "Marcar como realizada" sem pedido.
            </p>
          }
          onConfirmar={confirmarAvisoEContinuar}
          onCancelar={() => setAvisoProdutoNaoCadastrado(null)}
        />
      )}

      {modalCriarPedido && (
        <PedidoForm
          itensIniciais={solicitacaoParaItemPedido}
          corPrimaria={aparencia.corPrimaria}
          podeReceber={podeReceberPedido}
          podeLancarFinanceiro={podeLancarFinanceiro}
          podePagarFinanceiro={podePagarFinanceiro}
          onSalvo={aoPedidoCriadoDaSolicitacao}
          onCancelar={fecharCriarPedido}
        />
      )}
    </PaginaPedidos>
  );
}

export default function SolicitacoesPedidos() {
  return (
    <RequireAuth permissao={PERMISSOES.PEDIDOS_SOLICITACOES_VISUALIZAR}>
      <SolicitacoesConteudo />
    </RequireAuth>
  );
}
