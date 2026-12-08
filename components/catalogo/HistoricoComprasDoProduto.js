import { useState } from 'react';
import LancarCompraForm from './LancarCompraForm';
import ConfirmarAcaoModal from '../admin/ConfirmarAcaoModal';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import DataTable from '../ui/DataTable';
import EmptyState from '../ui/EmptyState';
import IconButton from '../ui/IconButton';
import SectionHeader from '../ui/SectionHeader';
import { createClient } from '../../lib/supabase/client';
import { comparabilidade } from '../../lib/pedidos/indicadoresCompra';
import estilos from './catalogo.module.css';
import { useOrdenacao } from '../../lib/ordenacao/useOrdenacao';

function formatarData(dataYYYYMMDD) {
  const [ano, mes, dia] = dataYYYYMMDD.split('-');
  return `${dia}/${mes}/${ano}`;
}

function formatarMoeda(valor) {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Mapa explícito (migration 0037 ampliou o domínio de origem para 3
// valores) -- nunca um ternário binário que trataria qualquer origem
// não-manual como "Recebimento", o que rotularia compra_presencial
// incorretamente.
const ORIGEM_LABEL = {
  manual: 'Manual',
  recebimento_pedido: 'Recebimento de pedido',
  compra_presencial: 'Compra presencial',
};

// Card "Histórico de compras" de /catalogo/[id]. `lancamentos` já vem
// carregado pela página (ver comentário em FornecedoresDoProduto.js
// sobre a mesma decisão). "Editar" só aparece para origem='manual' --
// linhas origem='recebimento_pedido' (recebimento de pedido de entrega,
// migration 0026) e origem='compra_presencial' (migration 0037) são
// somente leitura por desenho do banco (trigger
// produtos_historico_compras_protecao) -- a segunda é corrigida
// exclusivamente via "Editar compra presencial" em /pedidos, nunca por
// aqui.
export default function HistoricoComprasDoProduto({ produtoId, unidadeBase, lancamentos, configuracoesComerciais, fornecedoresAtivos, podeEditar, onRecarregar }) {
  const [modalAberto, setModalAberto] = useState(false);
  const [lancamentoEmEdicao, setLancamentoEmEdicao] = useState(null);
  const [mensagemSucesso, setMensagemSucesso] = useState('');

  const [lancamentoParaExcluir, setLancamentoParaExcluir] = useState(null);
  const [excluindo, setExcluindo] = useState(false);
  const [erroExclusao, setErroExclusao] = useState('');
  // Ordenação do cabeçalho, guardada durante a sessão de login (a mesma
  // escolha vale para o histórico de qualquer produto).
  const ordenacao = useOrdenacao({ persistirEm: 'catalogo.historico-compras' });

  function abrirNovoLancamento() {
    setLancamentoEmEdicao(null);
    setModalAberto(true);
  }

  function abrirEdicaoLancamento(lancamento) {
    setLancamentoEmEdicao(lancamento);
    setModalAberto(true);
  }

  function fecharModal() {
    setModalAberto(false);
    setLancamentoEmEdicao(null);
  }

  function aoSalvar() {
    const estaEditando = lancamentoEmEdicao != null;
    fecharModal();
    setMensagemSucesso(estaEditando ? 'Lançamento atualizado com sucesso.' : 'Compra lançada com sucesso.');
    setTimeout(() => setMensagemSucesso(''), 4000);
    onRecarregar();
  }

  function pedirExclusao(lancamento) {
    setErroExclusao('');
    setLancamentoParaExcluir(lancamento);
  }

  function cancelarExclusao() {
    setLancamentoParaExcluir(null);
    setErroExclusao('');
  }

  // Única forma permitida de excluir: a RPC excluir_historico_compra_manual
  // (migration 0025) -- SECURITY DEFINER, RPC-only, e a UNICA camada que
  // garante origem='manual' (a tabela não tem policy de DELETE nenhuma).
  // Nunca .from('produtos_historico_compras').delete(). onRecarregar()
  // recarrega tanto esta lista quanto o Resumo de preços (mesmo
  // recarregarTick da página) -- última compra/menor preço refletem a
  // exclusão sem F5.
  async function confirmarExclusao() {
    setExcluindo(true);
    setErroExclusao('');

    const supabase = createClient();
    const { error } = await supabase.rpc('excluir_historico_compra_manual', {
      p_historico_id: lancamentoParaExcluir.id,
    });

    setExcluindo(false);

    if (error) {
      console.error('Erro ao excluir lançamento de compra:', error);
      setErroExclusao('Não foi possível excluir este lançamento. Tente novamente ou avise um administrador.');
      return;
    }

    setLancamentoParaExcluir(null);
    setMensagemSucesso('Lançamento excluído com sucesso.');
    setTimeout(() => setMensagemSucesso(''), 4000);
    onRecarregar();
  }

  const colunas = [
    // Origem vai junto da data (linha secundária): a tabela cabe em 1280 px sem rolagem.
    {
      chave: 'data',
      rotulo: 'Data / origem',
      mobile: 'titulo',
      ordenavel: { tipo: 'data', valor: (l) => l.data_compra },
      render: (l) => (
        <span className={estilos.empilhado}>
          {formatarData(l.data_compra)}
          <span className={estilos.discreto}>{ORIGEM_LABEL[l.origem] || l.origem}</span>
        </span>
      ),
    },
    { chave: 'fornecedor', rotulo: 'Fornecedor', mobile: 'titulo', ordenavel: { valor: (l) => l.fornecedorNome }, render: (l) => l.fornecedorNome },
    // Apresentação = FOTOGRAFIA gravada na compra (0086); compras antigas
    // mostram a unidade comercial registrada. Nunca o cadastro atual.
    {
      chave: 'unidade',
      rotulo: 'Apresentação (na compra)',
      ordenavel: { valor: (l) => l.apresentacao_descricao || l.unidade_comercial },
      minLargura: 150,
      render: (l) => (
        <span>
          {l.apresentacao_descricao || l.unidade_comercial}
          {l.regularizado_em && l.conversao_status !== 'inconsistente' && (
            <>
              {' '}
              <span title={`${l.conversao_status === 'comprovada' ? 'Conversão comprovada com evidência' : 'Regularizado'} (${l.regularizacao_motivo || 'regularização'}); valor pago inalterado. Original: ${l.fator_original ?? 'sem fator'} ${l.unidade_comercial_original || ''}`}><Badge tom="info">
                {l.conversao_status === 'comprovada' ? 'comprovada' : 'regularizado'}
              </Badge></span>
            </>
          )}
        </span>
      ),
    },
    { chave: 'quantidade', rotulo: 'Qtd.', ordenavel: { tipo: 'numero', valor: (l) => l.quantidade_comercial }, render: (l) => Number(l.quantidade_comercial).toLocaleString('pt-BR') },
    { chave: 'precoUnitario', rotulo: 'Preço/apres.', ordenavel: { tipo: 'moeda', valor: (l) => l.preco_unitario_comercial }, render: (l) => formatarMoeda(l.preco_unitario_comercial) },
    { chave: 'total', rotulo: 'Total', ordenavel: { tipo: 'moeda', valor: (l) => Number(l.quantidade_comercial) * Number(l.preco_unitario_comercial) }, render: (l) => formatarMoeda(Number(l.quantidade_comercial) * Number(l.preco_unitario_comercial)) },
    {
      chave: 'equivale',
      rotulo: 'Equivale',
      ordenavel: { tipo: 'numero', valor: (l) => (l.fator_conversao_base != null ? Number(l.quantidade_comercial) * Number(l.fator_conversao_base) : null) },
      render: (l) => {
        if (l.fator_conversao_base == null) return '—';
        const presumida = !l.unidade_base_regularizada && !l.unidade_base_no_momento && l.unidade_base_presumida;
        const base = l.unidade_base_regularizada || l.unidade_base_no_momento || l.unidade_base_presumida || unidadeBase || '';
        const texto = `${(Number(l.quantidade_comercial) * Number(l.fator_conversao_base)).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} ${base}`;
        return presumida ? <span title="Compra antiga sem unidade-base anotada: unidade presumida (a do produto quando a 0086 foi aplicada)">{texto} (presumida)</span> : texto;
      },
    },
    {
      chave: 'precoBase',
      rotulo: `Custo/${unidadeBase || 'base'}`,
      ordenavel: { tipo: 'moeda', valor: (l) => l.preco_unitario_base },
      render: (l) => {
        const base = l.unidade_base_regularizada || l.unidade_base_no_momento || l.unidade_base_presumida;
        const situacao = comparabilidade(l, unidadeBase);
        if (situacao === 'inconsistente') {
          return <span title={`Compra ambígua (${l.regularizacao_motivo || 'regularização'}). Valores preservados; fora do menor preço e do último comparável.`}><Badge tom="warning">ambígua</Badge></span>;
        }
        if (situacao === 'sem_conversao') return <span title="Sem fator de conversão (ou preço zero): fora das comparações de preço"><Badge tom="warning">não comparável</Badge></span>;
        if (situacao === 'outra_unidade') {
          return <span title={`Fator referente à unidade-base ${base}, diferente da atual (${unidadeBase})`}><Badge tom="warning">outra unidade ({base})</Badge></span>;
        }
        return <strong>{Number(l.preco_unitario_base).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 })}</strong>;
      },
    },
  ];

  return (
    <div>
      <SectionHeader
        titulo="Histórico de compras"
        acao={podeEditar && <Button tamanho="sm" icone="plus" onClick={abrirNovoLancamento}>Lançar compra</Button>}
      />

      {mensagemSucesso && <Alert tom="success" className={estilos.mensagem}>{mensagemSucesso}</Alert>}

      {lancamentos.length === 0 ? (
        <EmptyState>Nenhuma compra registrada para este produto.</EmptyState>
      ) : (
        <DataTable
          rotulo="Histórico de compras"
          colunas={colunas}
          linhas={ordenacao.ordenar(lancamentos, colunas)}
          chaveLinha={(l) => l.id}
          ordenacao={ordenacao.props}
          cartoesAte={700}
          renderAcoes={
            podeEditar
              ? (l) =>
                  l.origem === 'manual' && (
                    <div className={estilos.itemConfigAcoes}>
                      <IconButton rotulo="Editar lançamento" icone="pencil" tamanho="sm" onClick={() => abrirEdicaoLancamento(l)} />
                      <IconButton rotulo="Excluir lançamento" icone="trash" tom="danger" tamanho="sm" onClick={() => pedirExclusao(l)} />
                    </div>
                  )
              : undefined
          }
        />
      )}

      {modalAberto && (
        <LancarCompraForm
          produtoId={produtoId}
          unidadeBase={unidadeBase}
          fornecedoresAtivos={fornecedoresAtivos}
          configuracoesComerciais={configuracoesComerciais}
          lancamento={lancamentoEmEdicao}
          onFechar={fecharModal}
          onSalvo={aoSalvar}
        />
      )}

      {lancamentoParaExcluir && (
        <ConfirmarAcaoModal
          titulo="Excluir lançamento de compra"
          mensagem={
            <>
              Tem certeza que deseja excluir a compra de <strong>{formatarData(lancamentoParaExcluir.data_compra)}</strong> —{' '}
              <strong>{lancamentoParaExcluir.fornecedorNome}</strong>, {formatarMoeda(lancamentoParaExcluir.preco_unitario_comercial)} /{' '}
              {lancamentoParaExcluir.unidade_comercial}?
              <br />
              Esta ação é definitiva e não pode ser desfeita.
            </>
          }
          perigo
          textoConfirmar="Excluir"
          confirmando={excluindo}
          erro={erroExclusao}
          onConfirmar={confirmarExclusao}
          onCancelar={cancelarExclusao}
          modalDS
        />
      )}
    </div>
  );
}
