import { useEffect, useMemo, useState } from 'react';
import RequireAuth from '../../components/RequireAuth';
import PaginaProducao from '../../components/producao/PaginaProducao';
import EditarLoteExpositorModal from '../../components/producao/EditarLoteExpositorModal';
import CorrigirLoteExpositorConcluidoModal from '../../components/producao/CorrigirLoteExpositorConcluidoModal';
import ExcluirLoteExpositorModal from '../../components/producao/ExcluirLoteExpositorModal';
import SobrasEntradaModal from '../../components/producao/SobrasEntradaModal';
import BotaoObservacao from '../../components/producao/BotaoObservacao';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import DataTable from '../../components/ui/DataTable';
import EmptyState from '../../components/ui/EmptyState';
import Field from '../../components/ui/Field';
import FilterBar from '../../components/ui/FilterBar';
import Input from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import SectionHeader from '../../components/ui/SectionHeader';
import AcoesLinha from '../../components/ui/AcoesLinha';
import estilos from '../../components/producao/producao.module.css';
import estilosExp from '../../components/producao/expositores.module.css';
import { PERMISSOES, hasPermissao } from '../../lib/auth/permissoes';
import { createClient } from '../../lib/supabase/client';
import { useAuth } from '../../hooks/useAuth';
import { dataLocalHoje, somarDias } from '../../lib/data/dataLocal';
import { APARENCIA_FIXA } from '../../lib/branding/tema';
import Paginacao, { paginarLista } from '../../components/Paginacao';
import { useOrdenacao } from '../../lib/ordenacao/useOrdenacao';
import { useFiltrosPersistidos, useSanearFiltros } from '../../lib/filtros/useFiltrosPersistidos';
import { FILTROS_EXPOSITORES, regrasSaneamentoExpositores } from '../../lib/filtros/telas';
import { ordenarOpcoes } from '../../lib/ordenacao/opcoes';

// Controle de Expositores (migration 0030). "Situação" NUNCA é lida do
// banco (não existe coluna para isso) -- é sempre derivada aqui,
// comparando producao_expositor_lotes.data_prevista_retirada (date puro)
// com dataLocalHoje()/somarDias() (America/Sao_Paulo) -- mesmo princípio
// já usado por estaAtrasado() em pages/pedidos.js. Nunca current_date/
// now() do Postgres, nunca new Date().toISOString() (UTC).
function situacaoLote(lote, hoje, amanha) {
  if (lote.concluido_em) return 'concluido';
  if (lote.data_prevista_retirada < hoje) return 'atrasado';
  if (lote.data_prevista_retirada === hoje) return 'retirar_hoje';
  if (lote.data_prevista_retirada === amanha) return 'retirar_amanha';
  return 'no_expositor';
}

const SITUACAO_LABEL = {
  atrasado: 'Atrasado',
  retirar_hoje: 'Retirar hoje',
  retirar_amanha: 'Retirar amanhã',
  no_expositor: 'No expositor',
  concluido: 'Concluído',
};

const SITUACAO_TOM = {
  atrasado: 'danger',
  retirar_hoje: 'warning',
  retirar_amanha: 'info',
  no_expositor: 'neutral',
  concluido: 'success',
};

function BadgeSituacao({ situacao }) {
  return <Badge tom={SITUACAO_TOM[situacao] || 'neutral'}>{SITUACAO_LABEL[situacao] || situacao}</Badge>;
}

function formatarData(dataYYYYMMDD) {
  if (!dataYYYYMMDD) return '—';
  const [ano, mes, dia] = dataYYYYMMDD.split('-');
  return `${dia}/${mes}/${ano}`;
}

// Data da lista de lotes: na TABELA (desktop, 3 colunas de data lado a
// lado) aparece compacta (dd/mm/aa), com a completa na dica; nos cartões
// continua completa (o CSS escolhe qual das duas mostrar).
function DataCompacta({ data }) {
  if (!data) return '—';
  const [ano, mes, dia] = data.split('-');
  return (
    <span title={formatarData(data)}>
      <span className={estilosExp.dataCurta}>{`${dia}/${mes}/${ano.slice(2)}`}</span>
      <span className={estilosExp.dataLonga}>{formatarData(data)}</span>
    </span>
  );
}

function ExpositoresConteudo() {
  const { permissoes } = useAuth();
  const podeOperar = hasPermissao(permissoes, PERMISSOES.PRODUCAO_EXPOSITORES_OPERAR);
  const podeEditarConcluido = hasPermissao(permissoes, PERMISSOES.PRODUCAO_EXPOSITORES_EDITAR);
  const podeExcluir = hasPermissao(permissoes, PERMISSOES.PRODUCAO_EXPOSITORES_EXCLUIR);
  // Sobras de uma entrada (0089): mesmas permissões das sobras na tela Hoje.
  const podeLancarSobras = podeOperar && hasPermissao(permissoes, PERMISSOES.PRODUCAO_EDITAR);

  const aparencia = APARENCIA_FIXA;

  const hoje = dataLocalHoje();
  const amanha = somarDias(hoje, 1);

  const [lotes, setLotes] = useState([]);
  const [produtosControlados, setProdutosControlados] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [recarregarTick, setRecarregarTick] = useState(0);
  const [mensagemSucesso, setMensagemSucesso] = useState('');

  // Carrega os lotes (view producao_expositor_detalhado, sem filtro de
  // período -- período/produto/situação são aplicados no cliente, para a
  // lista e o relatório) e os produtos com controlar_expositor=true. Desde o
  // Ciclo 1 (PRD-05) esta tela é só de consulta, desempenho e correções: o
  // envio, as reposições e as sobras são registrados na central da tela Hoje.
  useEffect(() => {
    let efeitoAtivo = true;

    async function carregar() {
      setCarregando(true);
      setErro('');

      const supabase = createClient();

      const [{ data: lotesData, error: erroLotes }, { data: produtosData, error: erroProdutos }] =
        await Promise.all([
          supabase
            .from('producao_expositor_detalhado')
            .select(
              'lote_id, producao_registro_id, data_producao, turno, receita_id, produto_nome, quantidade_produzida, quantidade_enviada, data_entrada, prazo_dias_snapshot, data_prevista_retirada, quantidade_retirada, concluido_em, concluido_por, venda_estimada, observacao'
            )
            .order('data_entrada', { ascending: false })
            .limit(1000),
          // Lista de itens ATUALMENTE ativos com controle de expositor --
          // contexto operacional atual (não histórico), por isso exige
          // defesa em profundidade (produtos.ativo=true E receitas.ativo=
          // true) e nome vindo do produto mestre.
          supabase
            .from('receitas')
            .select('id, prazo_expositor_dias, produtos!inner(nome)')
            .eq('controlar_expositor', true)
            .eq('ativo', true)
            .eq('produtos.ativo', true),
        ]);

      if (!efeitoAtivo) return;

      if (erroLotes || erroProdutos) {
        console.error('Erro ao carregar Expositores:', erroLotes || erroProdutos);
        setErro('Não foi possível carregar os dados de Expositores.');
        setCarregando(false);
        return;
      }

      // Achata para {id, nome, prazo_expositor_dias} -- mesma forma usada
      // pelo restante do arquivo antes da unificação. Ordenado no cliente.
      const produtosAchatados = ordenarOpcoes(
        (produtosData || []).map((p) => ({ id: p.id, nome: p.produtos?.nome || '', prazo_expositor_dias: p.prazo_expositor_dias }))
      );

      setLotes(lotesData || []);
      setProdutosControlados(produtosAchatados);
      setCarregando(false);
    }

    carregar();
    return () => {
      efeitoAtivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recarregarTick]);

  function recarregar(msg) {
    if (msg) setMensagemSucesso(msg);
    setRecarregarTick((t) => t + 1);
  }


  const lotesComSituacao = useMemo(
    () => lotes.map((l) => ({ ...l, situacao: situacaoLote(l, hoje, amanha) })),
    [lotes, hoje, amanha]
  );


  // Filtros da seção "Produtos nos Expositores" + relatório, persistidos
  // durante a sessão de login (lib/filtros). Produto salvo que não é mais
  // controlado volta a "Todos" -- só depois da carga sem erro.
  const filtros = useFiltrosPersistidos('producao.expositores', FILTROS_EXPOSITORES);
  const {
    inicio: filtroInicio,
    fim: filtroFim,
    produtoId: filtroProdutoId,
    situacao: filtroSituacao,
  } = useSanearFiltros(filtros, regrasSaneamentoExpositores({ produtosProntos: !carregando && !erro, produtosControlados }));

  const lotesNoPeriodoEProduto = useMemo(
    () =>
      lotesComSituacao.filter((l) => {
        if (filtroInicio && l.data_entrada < filtroInicio) return false;
        if (filtroFim && l.data_entrada > filtroFim) return false;
        if (filtroProdutoId !== 'todos' && l.receita_id !== filtroProdutoId) return false;
        return true;
      }),
    [lotesComSituacao, filtroInicio, filtroFim, filtroProdutoId]
  );

  const lotesListaHistorico = useMemo(
    () =>
      lotesNoPeriodoEProduto
        .filter((l) => filtroSituacao === 'todos' || l.situacao === filtroSituacao)
        .sort((a, b) => b.data_entrada.localeCompare(a.data_entrada)),
    [lotesNoPeriodoEProduto, filtroSituacao]
  );

  // Paginação VISUAL (client-side, 20 lotes por página) SÓ da lista
  // "Produtos nos Expositores". O conjunto completo de lotes precisa
  // continuar em memória: alimenta o relatório, e a Situação é calculada
  // no cliente (não é coluna do banco).
  const [pagina, setPagina] = useState(1);
  // Ordenação pelo cabeçalho -- uma por tabela, guardada durante a sessão
  // de login. A da lista paginada volta para a página 1 ao mudar.
  const ordenacaoLotes = useOrdenacao({ aoMudar: () => setPagina(1), persistirEm: 'producao.expositores.lotes' });
  const ordenacaoRelatorio = useOrdenacao({ persistirEm: 'producao.expositores.relatorio' });

  const quantidadeFiltrosAtivos = [
    filtroInicio !== '',
    filtroFim !== '',
    filtroProdutoId !== 'todos',
    filtroSituacao !== 'todos',
  ].filter(Boolean).length;

  function limparFiltros() {
    filtros.redefinir();
    setPagina(1);
  }

  // Qualquer mudança de filtro volta para a página 1.
  function alterarFiltro(campo) {
    return (valor) => {
      filtros.definir(campo, valor);
      setPagina(1);
    };
  }


  // Relatório de desempenho -- SOMENTE lotes concluídos (venda estimada só
  // existe para eles): agrupado por produto, tudo derivado do mesmo
  // conjunto já carregado (nenhuma tabela agregada). quantidade_produzida
  // deduplicada por producao_registro_id (um lançamento pode ter vários
  // lotes -- não pode ser somado por lote, senão duplicaria).
  const relatorio = useMemo(() => {
    const porProduto = new Map();
    for (const lote of lotesNoPeriodoEProduto) {
      if (!lote.concluido_em) continue;
      const atual = porProduto.get(lote.receita_id) || {
        produtoNome: lote.produto_nome,
        registrosVistos: new Set(),
        quantidadeProduzida: 0,
        quantidadeEnviada: 0,
        quantidadeRetirada: 0,
      };
      if (!atual.registrosVistos.has(lote.producao_registro_id)) {
        atual.registrosVistos.add(lote.producao_registro_id);
        atual.quantidadeProduzida += lote.quantidade_produzida;
      }
      atual.quantidadeEnviada += lote.quantidade_enviada;
      atual.quantidadeRetirada += lote.quantidade_retirada;
      porProduto.set(lote.receita_id, atual);
    }
    return Array.from(porProduto.values())
      .map((p) => {
        const vendaEstimada = p.quantidadeEnviada - p.quantidadeRetirada;
        const aproveitamento = p.quantidadeEnviada > 0 ? (vendaEstimada / p.quantidadeEnviada) * 100 : null;
        return { ...p, vendaEstimada, aproveitamento };
      })
      .sort((a, b) => a.produtoNome.localeCompare(b.produtoNome, 'pt-BR'));
  }, [lotesNoPeriodoEProduto]);

  // --- Edição / correção / exclusão (a rotina de envio e sobras é na tela Hoje)
  const [loteParaEditar, setLoteParaEditar] = useState(null);
  const [loteParaCorrigir, setLoteParaCorrigir] = useState(null);
  const [loteParaExcluir, setLoteParaExcluir] = useState(null);
  const [loteParaSobras, setLoteParaSobras] = useState(null);

  // --- Definições de colunas (UMA para tabela e cartão) ---------------

  const colunasLotes = [
    {
      chave: 'produto',
      rotulo: 'Produto',
      mobile: 'titulo',
      cartaoOrdem: 0,
      ordenavel: { valor: (l) => l.produto_nome },
      // Largura livre (o restante da tabela). Na tabela o nome ocupa até 2
      // linhas (reticências depois disso, nome completo na dica); a
      // observação abre num modal de leitura (BotaoObservacao).
      render: (l) => (
        <span className={estilosExp.produtoLote}>
          <span className={estilosExp.produtoLoteNome} title={l.produto_nome}>
            {l.produto_nome}
          </span>
          <BotaoObservacao
            texto={l.observacao}
            produto={l.produto_nome}
            contexto={`Entrada ${formatarData(l.data_entrada)} · retirada prevista ${formatarData(l.data_prevista_retirada)}`}
          />
        </span>
      ),
    },
    { chave: 'dataProducao', rotulo: 'Data produção', largura: '86px', semQuebra: true, ordenavel: { tipo: 'data', valor: (l) => l.data_producao }, render: (l) => <DataCompacta data={l.data_producao} /> },
    { chave: 'dataEntrada', rotulo: 'Data entrada', largura: '72px', semQuebra: true, ordenavel: { tipo: 'data', valor: (l) => l.data_entrada }, render: (l) => <DataCompacta data={l.data_entrada} /> },
    { chave: 'retiradaPrevista', rotulo: 'Retirada prevista', largura: '78px', semQuebra: true, ordenavel: { tipo: 'data', valor: (l) => l.data_prevista_retirada }, render: (l) => <DataCompacta data={l.data_prevista_retirada} /> },
    { chave: 'produzido', rotulo: 'Produzido', largura: '88px', alinhar: 'direita', ordenavel: { tipo: 'numero', valor: (l) => l.quantidade_produzida }, render: (l) => l.quantidade_produzida },
    { chave: 'enviado', rotulo: 'Enviado', largura: '76px', alinhar: 'direita', ordenavel: { tipo: 'numero', valor: (l) => l.quantidade_enviada }, render: (l) => l.quantidade_enviada },
    { chave: 'retirado', rotulo: 'Retirado', largura: '80px', alinhar: 'direita', ordenavel: { tipo: 'numero', valor: (l) => l.quantidade_retirada }, render: (l) => l.quantidade_retirada ?? '—' },
    {
      chave: 'vendaEstimada',
      rotulo: 'Venda estimada',
      largura: '80px',
      alinhar: 'direita',
      // "Pendente" (lote ainda no expositor) conta como vazio: fica no fim.
      ordenavel: { tipo: 'numero', valor: (l) => (l.concluido_em ? l.venda_estimada : null) },
      /* venda_estimada só existe (não-null) para lote concluído -- a view
         producao_expositor_detalhado já garante isso (CASE WHEN concluido_em
         IS NOT NULL). "Pendente" aqui reforça visualmente que a quantidade
         enviada de um lote ainda no expositor NUNCA deve ser lida como venda
         estimada -- a retirada final ainda não é conhecida. */
      render: (l) => (l.concluido_em ? l.venda_estimada : <span className={estilosExp.pendente}>Pendente</span>),
    },
    { chave: 'situacao', rotulo: 'Situação', largura: '118px', mobile: 'titulo', cartaoOrdem: 1, ordenavel: { valor: (l) => l.situacao, ordem: Object.keys(SITUACAO_LABEL) }, render: (l) => <BadgeSituacao situacao={l.situacao} /> },
  ];

  // Paginação VISUAL da lista "Produtos nos Expositores": a ordenação (padrão
  // = entrada mais recente primeiro, ou a coluna escolhida) vale para o
  // conjunto filtrado INTEIRO, antes de fatiar a página.
  const paginacao = paginarLista(ordenacaoLotes.ordenar(lotesListaHistorico, colunasLotes), pagina);
  const paginaAtual = paginacao.paginaAtual;

  // Total encolheu (filtro, lote concluído/excluído, recarga): corrige a
  // página guardada.
  useEffect(() => {
    if (pagina !== paginaAtual) setPagina(paginaAtual);
  }, [pagina, paginaAtual]);

  const colunasRelatorio = [
    { chave: 'produto', rotulo: 'Produto', mobile: 'titulo', ordenavel: { valor: (r) => r.produtoNome }, render: (r) => r.produtoNome },
    { chave: 'produzido', rotulo: 'Produzido', alinhar: 'direita', ordenavel: { tipo: 'numero', valor: (r) => r.quantidadeProduzida }, render: (r) => r.quantidadeProduzida },
    { chave: 'enviado', rotulo: 'Enviado', alinhar: 'direita', ordenavel: { tipo: 'numero', valor: (r) => r.quantidadeEnviada }, render: (r) => r.quantidadeEnviada },
    { chave: 'retirado', rotulo: 'Retirado', alinhar: 'direita', ordenavel: { tipo: 'numero', valor: (r) => r.quantidadeRetirada }, render: (r) => r.quantidadeRetirada },
    { chave: 'venda', rotulo: 'Venda estimada', alinhar: 'direita', ordenavel: { tipo: 'numero', valor: (r) => r.vendaEstimada }, render: (r) => r.vendaEstimada },
    { chave: 'aproveitamento', rotulo: 'Aproveitamento', alinhar: 'direita', ordenavel: { tipo: 'numero', valor: (r) => r.aproveitamento }, render: (r) => (r.aproveitamento == null ? '—' : `${r.aproveitamento.toFixed(0)}%`) },
  ];

  // Lista "Produtos nos Expositores": sobras de uma entrada (0089, a mesma
  // operação do Detalhes da tela Hoje -- a rotina continua na tela Hoje),
  // editar (antes do encerramento), corrigir (depois) e excluir.
  function acoesLote(lote, { cartao }) {
    const outras = [
      !lote.concluido_em && podeLancarSobras && { chave: 'sobras', rotulo: 'Lançar sobras', icone: 'check', onClick: () => setLoteParaSobras(lote) },
      !lote.concluido_em && podeOperar && { chave: 'editar', rotulo: 'Editar', icone: 'pencil', onClick: () => setLoteParaEditar(lote) },
      !!lote.concluido_em && podeEditarConcluido && { chave: 'corrigir', rotulo: 'Corrigir', icone: 'pencil', onClick: () => setLoteParaCorrigir(lote) },
      podeExcluir && { chave: 'excluir', rotulo: 'Excluir', icone: 'trash', destrutivo: true, onClick: () => setLoteParaExcluir(lote) },
    ].filter(Boolean);

    return (
      <AcoesLinha acoes={outras} cartao={cartao} />
    );
  }

  return (
    <PaginaProducao ativo="expositores" titulo="Expositores" subtitulo="Consulta, desempenho e correções. A rotina (envio, reposições e sobras) é feita na tela Hoje; aqui também é possível lançar as sobras de uma entrada.">
      {mensagemSucesso && <Alert tom="success" className={estilos.mensagem}>{mensagemSucesso}</Alert>}

      {carregando ? (
        <p role="status">Carregando...</p>
      ) : erro ? (
        <Alert tom="danger">{erro}</Alert>
      ) : (
        <>
          {/* Produtos nos Expositores */}
          <section className={estilos.secao} aria-label="Produtos nos Expositores">
            <SectionHeader titulo="Produtos nos Expositores" />

            <FilterBar ativos={quantidadeFiltrosAtivos} onLimpar={limparFiltros}>
              <Field label="Entrada -- de">
                <Input type="date" value={filtroInicio} onChange={(e) => alterarFiltro('inicio')(e.target.value)} />
              </Field>
              <Field label="Entrada -- até">
                <Input type="date" value={filtroFim} onChange={(e) => alterarFiltro('fim')(e.target.value)} />
              </Field>
              <Field label="Produto">
                <Select value={filtroProdutoId} onChange={(e) => alterarFiltro('produtoId')(e.target.value)}>
                  <option value="todos">Todos</option>
                  {produtosControlados.map((pr) => (
                    <option key={pr.id} value={pr.id}>{pr.nome}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Situação">
                <Select value={filtroSituacao} onChange={(e) => alterarFiltro('situacao')(e.target.value)}>
                  <option value="todos">Todas</option>
                  <option value="atrasado">Atrasado</option>
                  <option value="retirar_hoje">Retirar hoje</option>
                  <option value="retirar_amanha">Retirar amanhã</option>
                  <option value="no_expositor">No expositor</option>
                  <option value="concluido">Concluído</option>
                </Select>
              </Field>
            </FilterBar>

            {lotesListaHistorico.length === 0 ? (
              <EmptyState>Nenhum lote encontrado para os filtros selecionados.</EmptyState>
            ) : (
              <div className={estilos.superficie}>
                <DataTable
                  rotulo="Produtos nos Expositores"
                  colunas={colunasLotes}
                  linhas={paginacao.itens}
                  chaveLinha={(l) => l.lote_id}
                  cartoesAte={1330}
                  layoutFixo
                  denso
                  larguraAcoes="112px"
                  ordenacao={ordenacaoLotes.props}
                  renderAcoes={acoesLote}
                />

                <p className={estilos.resumo}>
                  Mostrando {paginacao.primeiro}–{paginacao.ultimo} de {paginacao.total}{' '}
                  {paginacao.total === 1 ? 'lote' : 'lotes'}
                  {paginacao.totalPaginas > 1 ? ` — página ${paginaAtual} de ${paginacao.totalPaginas}` : ''}
                </p>
                <Paginacao
                  paginaAtual={paginaAtual}
                  totalPaginas={paginacao.totalPaginas}
                  onMudarPagina={setPagina}
                  corPrimaria={aparencia.corPrimaria}
                />
              </div>
            )}
          </section>

          {/* Relatório de desempenho */}
          <section className={estilos.secao} aria-label="Desempenho por produto">
            <SectionHeader titulo="Desempenho por produto" />
            <p className={estilosExp.notaRelatorio}>
              Somente lotes já concluídos (retirados), dentro do período/produto filtrados acima. Venda estimada nunca é
              venda real -- não alimenta o histórico de vendas nem a sugestão de produção.
            </p>

            {relatorio.length === 0 ? (
              <EmptyState>Nenhum lote concluído para os filtros selecionados.</EmptyState>
            ) : (
              <div className={estilos.superficie}>
                <DataTable
                  rotulo="Desempenho por produto"
                  colunas={colunasRelatorio}
                  linhas={ordenacaoRelatorio.ordenar(relatorio, colunasRelatorio)}
                  chaveLinha={(r) => r.produtoNome}
                  ordenacao={ordenacaoRelatorio.props}
                />
              </div>
            )}
          </section>
        </>
      )}

      {loteParaEditar && (
        <EditarLoteExpositorModal
          lote={loteParaEditar}
          produtoNome={loteParaEditar.produto_nome}
          corPrimaria={aparencia.corPrimaria}
          onEditado={() => {
            setLoteParaEditar(null);
            recarregar('Lote atualizado.');
          }}
          onCancelar={() => setLoteParaEditar(null)}
        />
      )}

      {loteParaCorrigir && (
        <CorrigirLoteExpositorConcluidoModal
          lote={loteParaCorrigir}
          produtoNome={loteParaCorrigir.produto_nome}
          corPrimaria={aparencia.corPrimaria}
          onCorrigido={() => {
            setLoteParaCorrigir(null);
            recarregar('Correção salva.');
          }}
          onCancelar={() => setLoteParaCorrigir(null)}
        />
      )}

      {loteParaSobras && (
        <SobrasEntradaModal
          lote={loteParaSobras}
          onConcluido={(texto) => {
            setLoteParaSobras(null);
            recarregar(texto);
          }}
          onCancelar={() => setLoteParaSobras(null)}
        />
      )}

      {loteParaExcluir && (
        <ExcluirLoteExpositorModal
          lote={loteParaExcluir}
          produtoNome={loteParaExcluir.produto_nome}
          onExcluido={() => {
            setLoteParaExcluir(null);
            recarregar('Lote excluído.');
          }}
          onCancelar={() => setLoteParaExcluir(null)}
        />
      )}
    </PaginaProducao>
  );
}

export default function Expositores() {
  return (
    <RequireAuth permissao={PERMISSOES.PRODUCAO_EXPOSITORES_VISUALIZAR}>
      <ExpositoresConteudo />
    </RequireAuth>
  );
}
