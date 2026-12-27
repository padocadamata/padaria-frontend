import { useEffect, useState } from 'react';
import Modal from '../ui/Modal';
import Alert from '../ui/Alert';
import SobrasEntradaForm from './SobrasEntradaForm';
import { createClient } from '../../lib/supabase/client';
import { dataLocalHoje } from '../../lib/data/dataLocal';
import { fmtDia, rotuloTurno, turnoSugerido, montarItemSobrasEntrada, traduzirErroOperacao, descreverSobrasEntradas } from '../../lib/producao/operacoesCentral';

// Tela Expositores (0089): sobras e encerramento de UMA entrada, com o mesmo
// formulário do Detalhes da tela Hoje e a mesma RPC da central
// (registrar_operacoes_producao, sobras_entradas). O estado do produto é lido
// ao abrir: se algo mudar até a confirmação, nada é gravado (concorrência).
// lote: linha de producao_expositor_detalhado.
export default function SobrasEntradaModal({ lote, onConcluido, onCancelar }) {
  const [estado, setEstado] = useState(null);
  const [erroCarga, setErroCarga] = useState('');

  useEffect(() => {
    let ativo = true;
    createClient()
      .rpc('producao_estado_produto', { p_receita_id: lote.receita_id, p_hoje: dataLocalHoje() })
      .then(({ data, error }) => {
        if (!ativo) return;
        if (error) setErroCarga('Não foi possível conferir a situação do produto. Feche e tente de novo.');
        else setEstado(data ?? '');
      });
    return () => {
      ativo = false;
    };
  }, [lote.receita_id]);

  async function confirmar(sobras, dataRetirada) {
    const { item, erro } = montarItemSobrasEntrada({ receitaId: lote.receita_id, estado, lote, sobras: String(sobras), dataRetirada, hoje: dataLocalHoje() });
    if (erro) return erro;
    const { data, error } = await createClient().rpc('registrar_operacoes_producao', { p_turno: turnoSugerido(), p_itens: [item] });
    if (error) {
      const t = traduzirErroOperacao(error);
      return t.porReceita[lote.receita_id] || t.geral;
    }
    const { texto, itens } = descreverSobrasEntradas(lote.produto_nome, data?.itens?.[0] || {});
    onConcluido([texto, ...itens].join(' '));
    return '';
  }

  return (
    <Modal titulo={`Sobras — ${lote.produto_nome}`} onFechar={onCancelar} largura="sm">
      <p>
        Produção {fmtDia(lote.data_producao)} · {rotuloTurno(lote.turno)}. Encerra só esta entrada; as demais entradas e turnos não mudam. O turno é
        encerrado quando toda a produção estiver exposta e todas as suas entradas estiverem encerradas.
      </p>
      {erroCarga ? (
        <Alert tom="danger">{erroCarga}</Alert>
      ) : estado == null ? (
        <p role="status">Carregando...</p>
      ) : (
        <SobrasEntradaForm entrada={lote} onConfirmar={confirmar} onCancelar={onCancelar} />
      )}
    </Modal>
  );
}
