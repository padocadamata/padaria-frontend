import { useState } from 'react';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Alert from '../ui/Alert';
import { fmtDia, lerQuantidade } from '../../lib/producao/operacoesCentral';
import { dataLocalHoje } from '../../lib/data/dataLocal';
import styles from './centralHoje.module.css';

// Sobras e encerramento de UMA entrada do expositor (0089). Usado no
// Detalhes da tela Hoje (dentro do cartão da produção) e na tela
// Expositores (dentro de um modal): mesma validação, mesma prévia e a mesma
// RPC (registrar_operacoes_producao com sobras_entradas), chamada por quem
// usa o formulário via onConfirmar(sobras, dataRetirada) -> mensagem de erro ou ''.
// Campo vazio não é zero: o botão só grava com as sobras informadas.
// Data real da retirada: opcional (só auditoria); em branco = não informada.
export default function SobrasEntradaForm({ entrada, previa, onConfirmar, onCancelar }) {
  const [sobras, setSobras] = useState('');
  const [dataRetirada, setDataRetirada] = useState('');
  const hoje = dataLocalHoje();
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const q = lerQuantidade(sobras);
  const valida = q != null && !Number.isNaN(q) && q <= entrada.quantidade_enviada;

  async function confirmar() {
    if (salvando) return;
    if (!valida) {
      setErro(q == null ? 'Informe as sobras (0 se tudo foi vendido): campo vazio não encerra a entrada.' : `As sobras devem ficar entre 0 e ${entrada.quantidade_enviada}.`);
      return;
    }
    setSalvando(true);
    setErro('');
    const msg = await onConfirmar(q, dataRetirada);
    setSalvando(false);
    if (msg) setErro(msg);
  }

  return (
    <div className={styles.sobrasEntrada}>
      <div className={styles.sobrasLinha}>
        <label className={styles.nota}>
          Sobras da entrada de {fmtDia(entrada.data_entrada)} (de {entrada.quantidade_enviada})
          <Input
            className={styles.qtd}
            inputMode="numeric"
            autoFocus
            value={sobras}
            onChange={(e) => setSobras(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => e.key === 'Enter' && confirmar()}
            aria-label={`Sobras da entrada de ${fmtDia(entrada.data_entrada)}`}
          />
        </label>
        <span className={styles.vendaPrevia} aria-live="polite">
          {valida ? `Venda estimada: ${entrada.quantidade_enviada - q}` : 'Venda estimada: —'}
        </span>
      </div>
      <label className={styles.nota}>
        Data real da retirada (opcional)
        <Input
          type="date"
          value={dataRetirada}
          min={entrada.data_entrada}
          max={hoje}
          onChange={(e) => setDataRetirada(e.target.value)}
          aria-label={`Data real da retirada da entrada de ${fmtDia(entrada.data_entrada)}`}
        />
      </label>
      <p className={styles.nota}>
        {dataRetirada
          ? `Retirada em ${fmtDia(dataRetirada)}; o lançamento de hoje fica registrado à parte.`
          : 'Em branco se não souber o dia: fica “não informada”. O dia do lançamento é sempre registrado.'}
      </p>
      {previa?.motivo && <p className={styles.nota}>{previa.motivo}</p>}
      {erro && <Alert tom="danger">{erro}</Alert>}
      <div className={styles.acoesTurno}>
        <Button tamanho="sm" onClick={confirmar} disabled={salvando}>
          {salvando ? 'Gravando…' : 'Confirmar sobras e encerrar entrada'}
        </Button>
        <Button tamanho="sm" variante="secondary" onClick={onCancelar} disabled={salvando}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
