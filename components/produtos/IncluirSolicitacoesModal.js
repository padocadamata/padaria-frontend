import { useEffect, useMemo, useState } from 'react';
import Modal from '../ui/Modal';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import { createClient } from '../../lib/supabase/client';
import { dataLocalHoje } from '../../lib/data/dataLocal';
import { formatarNumero } from '../../lib/produtos/apresentacoes';
import { mensagemErroSolicitacoesLote } from '../../lib/produtos/mensagensEstoque';
import estilos from './IncluirSolicitacoesModal.module.css';

// Inclusão individual ou em lote nas Solicitações de compra (migration 0085,
// criar_solicitacoes_pedido_lote): TUDO OU NADA, com as mesmas regras do
// fluxo atual (unidade da solicitação = unidade-base do produto). Usado pela
// tabela de Estoque e pela lista do Planejamento.
//
// itens: [{ produtoId, nome, unidadeBase, sugestao (na unidade-base, ou null),
//           textoSugestao, motivoSemSugestao }]
// pendentesNaoSalvos: alterações de estoque ainda não gravadas -> avisa e
//   oferece "Salvar e continuar" (onSalvarPendentes) antes de criar.
export default function IncluirSolicitacoesModal({ itens, onFechar, onCriadas, pendentesNaoSalvos = 0, onSalvarPendentes }) {
  const [quantidades, setQuantidades] = useState(() =>
    Object.fromEntries(itens.map((i) => [i.produtoId, i.sugestao != null ? String(i.sugestao).replace('.', ',') : '']))
  );
  const [incluirMesmoAssim, setIncluirMesmoAssim] = useState({});
  const [observacao, setObservacao] = useState('');
  const [avisos, setAvisos] = useState(null);
  const [erro, setErro] = useState('');
  const [gravando, setGravando] = useState(false);
  const [salvandoPendentes, setSalvandoPendentes] = useState(false);

  // Avisos de duplicidade (solicitação pendente / pedido aguardando) pela
  // própria RPC, em modo só verificar: funciona mesmo para quem não lista
  // solicitações, sem expor mais do que contagens e quantidades.
  useEffect(() => {
    let ativo = true;
    async function verificar() {
      const { data, error } = await createClient().rpc('criar_solicitacoes_pedido_lote', {
        p_itens: itens.map((i) => ({ produto_id: i.produtoId, quantidade: 1 })),
        p_data_solicitacao: dataLocalHoje(),
        p_observacao: null,
        p_somente_verificar: true,
      });
      if (!ativo) return;
      if (error) {
        setAvisos(new Map());
        return;
      }
      setAvisos(new Map((data?.avisos || []).map((a) => [a.produto_id, a])));
    }
    verificar();
    return () => {
      ativo = false;
    };
  }, [itens]);

  const linhas = useMemo(
    () =>
      itens.map((i) => {
        const a = avisos?.get(i.produtoId);
        const temAviso = !!a && (Number(a.solicitacoes_pendentes) > 0 || Number(a.pedidos_aguardando) > 0);
        return { ...i, aviso: a, temAviso };
      }),
    [itens, avisos]
  );

  function lerQtd(texto) {
    const n = Number(String(texto || '').trim().replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  const selecionados = linhas.filter((l) => !l.temAviso || incluirMesmoAssim[l.produtoId]);
  const invalidos = selecionados.filter((l) => lerQtd(quantidades[l.produtoId]) == null);

  async function criar() {
    setErro('');
    if (selecionados.length === 0) {
      setErro('Nenhum produto a incluir: os que têm aviso precisam de "incluir mesmo assim".');
      return;
    }
    if (invalidos.length > 0) {
      setErro(`Informe a quantidade (maior que zero) de: ${invalidos.map((l) => l.nome).join(', ')}.`);
      return;
    }
    setGravando(true);
    const { data, error } = await createClient().rpc('criar_solicitacoes_pedido_lote', {
      p_itens: selecionados.map((l) => ({ produto_id: l.produtoId, quantidade: lerQtd(quantidades[l.produtoId]) })),
      p_data_solicitacao: dataLocalHoje(),
      p_observacao: observacao.trim() || null,
      p_somente_verificar: false,
    });
    setGravando(false);
    if (error) {
      setErro(mensagemErroSolicitacoesLote(error));
      return;
    }
    onCriadas?.(data?.criadas?.length || selecionados.length);
  }

  async function salvarPendentes() {
    setSalvandoPendentes(true);
    await onSalvarPendentes?.();
    setSalvandoPendentes(false);
  }

  return (
    <Modal titulo="Incluir em solicitação de compra" onFechar={gravando ? undefined : onFechar} largura="lg">
      {pendentesNaoSalvos > 0 && (
        <Alert tom="warning" className={estilos.alerta}>
          Há <strong>{pendentesNaoSalvos}</strong> alteração(ões) de estoque não salva(s). Salve antes para que as quantidades sugeridas usem os valores conferidos.{' '}
          {onSalvarPendentes && (
            <Button tamanho="sm" onClick={salvarPendentes} disabled={salvandoPendentes}>
              {salvandoPendentes ? 'Salvando…' : 'Salvar e continuar'}
            </Button>
          )}
        </Alert>
      )}
      <p className={estilos.nota}>
        Quantidade sugerida = mínimo − atual, só quando há conversão inequívoca para a unidade da solicitação (unidade-base do produto). Sempre
        editável. Todas as solicitações são criadas juntas — se uma falhar, nada é gravado.
      </p>
      <div className={estilos.tabela} role="table" aria-label="Produtos a incluir">
        <div className={estilos.cabecalho} role="row">
          <span role="columnheader">Produto</span>
          <span role="columnheader">Sugerida</span>
          <span role="columnheader">Quantidade</span>
          <span role="columnheader">Avisos</span>
        </div>
        {linhas.map((l) => (
          <div key={l.produtoId} className={estilos.linha} role="row">
            <span role="cell">
              <strong>{l.nome}</strong>
              <span className={estilos.secundario}>unidade da solicitação: {l.unidadeBase || '—'}</span>
            </span>
            <span role="cell" className={estilos.numero}>
              {l.sugestao != null ? l.textoSugestao || `${formatarNumero(l.sugestao)} ${l.unidadeBase || ''}` : <span className={estilos.secundario}>{l.motivoSemSugestao || 'sem sugestão'}</span>}
            </span>
            <span role="cell">
              <Input
                value={quantidades[l.produtoId] ?? ''}
                onChange={(e) => setQuantidades((q) => ({ ...q, [l.produtoId]: e.target.value }))}
                placeholder="informar"
                inputMode="decimal"
                aria-label={`Quantidade de ${l.nome}`}
              />
            </span>
            <span role="cell">
              {avisos === null ? (
                <span className={estilos.secundario}>verificando…</span>
              ) : l.temAviso ? (
                <>
                  {Number(l.aviso.solicitacoes_pendentes) > 0 && (
                    <Badge tom="warning">
                      Solicitação pendente: {formatarNumero(Number(l.aviso.quantidade_pendente))} {l.aviso.unidade_pendente || ''}
                    </Badge>
                  )}{' '}
                  {Number(l.aviso.pedidos_aguardando) > 0 && (
                    <Badge tom="warning">
                      Pedido aguardando: {formatarNumero(Number(l.aviso.quantidade_aguardando))} {l.aviso.unidade_aguardando || ''}
                      {l.aviso.previsao_entrega ? ` (prev. ${String(l.aviso.previsao_entrega).slice(8, 10)}/${String(l.aviso.previsao_entrega).slice(5, 7)})` : ''}
                    </Badge>
                  )}
                  <label className={estilos.mesmoAssim}>
                    <input
                      type="checkbox"
                      checked={!!incluirMesmoAssim[l.produtoId]}
                      onChange={(e) => setIncluirMesmoAssim((m) => ({ ...m, [l.produtoId]: e.target.checked }))}
                    />{' '}
                    incluir mesmo assim
                  </label>
                </>
              ) : (
                <span className={estilos.secundario}>—</span>
              )}
            </span>
          </div>
        ))}
      </div>
      <Field label="Observação (opcional)">
        <Input value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: conferência de segunda" />
      </Field>
      {erro && <Alert tom="danger" className={estilos.alerta}>{erro}</Alert>}
      <div className={estilos.rodape}>
        <Button variante="secondary" onClick={onFechar} disabled={gravando}>
          Cancelar
        </Button>
        <Button onClick={criar} disabled={gravando || avisos === null}>
          {gravando ? 'Criando…' : `Criar ${selecionados.length} solicitação(ões)`}
        </Button>
      </div>
    </Modal>
  );
}
