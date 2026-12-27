import { useEffect, useRef, useState } from 'react';
import Modal from '../ui/Modal';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Alert from '../ui/Alert';
import MarcadorFalta from './MarcadorFalta';
import EditarProducaoModal from './EditarProducaoModal';
import EditarLoteExpositorModal from './EditarLoteExpositorModal';
import CorrigirLoteExpositorConcluidoModal from './CorrigirLoteExpositorConcluidoModal';
import ExcluirLoteExpositorModal from './ExcluirLoteExpositorModal';
import SobrasEntradaForm from './SobrasEntradaForm';
import { permissoesTurno, ModalTurno } from './turnoProducao';
import { PERMISSOES, hasPermissao, isAdmin } from '../../lib/auth/permissoes';
import {
  rotuloTurno,
  fmtDia,
  montarItemExporPendente,
  montarItemSobrasEntrada,
  producoesDetalhe,
  previaEncerramentoEntrada,
} from '../../lib/producao/operacoesCentral';
import { createClient } from '../../lib/supabase/client';
import { dataLocalHoje, somarDias } from '../../lib/data/dataLocal';
import styles from './centralHoje.module.css';

// "⋯ Detalhes" de um produto na central da tela Hoje (0089): cada PRODUÇÃO
// (data e turno) num cartão, com as SUAS entradas no expositor e tudo o que
// dá para fazer com ela, sem sair da tela Hoje:
//   - expor o que já foi produzido (parcial e retroativo; nunca cria produção);
//   - sobras de UMA entrada, com a venda estimada, encerrando só essa entrada
//     (o turno só encerra quando toda a produção estiver exposta e todas as
//     suas entradas encerradas -- mesma regra do banco);
//   - editar/corrigir/excluir a entrada (modais e permissões da tela Expositores);
//   - falta, classificação das sobras, correção e reabertura do turno (modais
//     e permissões de sempre: turnoProducao.js, EditarProducaoModal).
// As sobras consolidadas do produto (PEPS) continuam na lista da tela Hoje.
// Tudo grava pela mesma RPC da central (registrar_operacoes_producao), via
// onOperar(linha, item) -> { erro } | { texto, itens }.
// Carrega também os turnos dos últimos 7 dias do produto, o turno de
// qualquer entrada ainda aberta e TODAS as entradas de cada turno exibido
// (por turno, não por data: o exposto de um turno conta inclusive entradas
// encerradas antes da janela). Recarrega após cada operação (versao) e
// quando o estado do produto muda (outro usuário gravou).
const DIAS_RECENTES = 7;
const CAMPOS_LOTE =
  'lote_id, producao_registro_id, receita_id, quantidade_enviada, quantidade_retirada, concluido_em, data_entrada, data_prevista_retirada, criado_em, observacao';

const SITUACAO = {
  aberto: { tom: 'warning', rotulo: 'Aberto' },
  fechado: { tom: 'success', rotulo: 'Encerrado' },
  reaberto: { tom: 'danger', rotulo: 'Em correção' },
};

export default function DetalhesProdutoHoje({ linha, lotesDoProduto: lotesDaLinha, permissoes, perfilUsuario, corPrimaria, onOperar, onAtualizado, onFechar }) {
  const hoje = dataLocalHoje();
  const [modal, setModal] = useState(null); // { acao, registro } -- turno
  const [loteModal, setLoteModal] = useState(null); // { tipo: editar|corrigir|excluir, lote }
  const [expondo, setExpondo] = useState(null); // { registroId, quantidade, dataEntrada }
  const [sobrasDe, setSobrasDe] = useState(null); // lote_id com o formulário aberto
  const [aviso, setAviso] = useState(null); // { tom, texto, itens }
  const [salvando, setSalvando] = useState(false);
  const [recentes, setRecentes] = useState({ registros: [], lotes: [] });
  const [versao, setVersao] = useState(0); // recarrega os dados do modal
  // Turnos já exibidos nesta abertura do modal: continuam visíveis depois de
  // encerrados, mesmo fora da janela de 7 dias (ex.: o cartão de 17/12
  // passa a "Encerrado" em vez de sumir).
  const vistos = useRef(new Set());

  useEffect(() => {
    let ativo = true;
    const desde = somarDias(dataLocalHoje(), -DIAS_RECENTES);
    const supabase = createClient();
    (async () => {
      const r = await supabase.from('producao_registros').select('*').eq('receita_id', linha.receitaId).gte('data', desde);
      const registros = r.error ? [] : r.data || [];
      // Entrada ainda aberta de um turno fora da janela (ex.: turno encerrado
      // antes da entrada): o turno é carregado para a entrada não ficar órfã.
      const conhecidos = new Set([...registros, ...linha.registros].map((x) => x.id));
      const faltam = [...new Set([...lotesDaLinha.map((x) => x.producao_registro_id), ...vistos.current].filter((id) => !conhecidos.has(id)))];
      if (faltam.length) {
        const extra = await supabase.from('producao_registros').select('*').in('id', faltam);
        if (!extra.error) registros.push(...(extra.data || []));
      }
      // Todas as entradas de cada turno exibido, de qualquer data.
      const ids = [...new Set([...registros, ...linha.registros].map((x) => x.id))];
      let lotes = [];
      if (linha.expositor && ids.length) {
        const l = await supabase.from('producao_expositor_detalhado').select(CAMPOS_LOTE).in('producao_registro_id', ids);
        lotes = l.error ? [] : l.data || [];
      }
      if (!ativo) return;
      for (const id of ids) vistos.current.add(id);
      setRecentes({ registros, lotes });
    })();
    return () => {
      ativo = false;
    };
  }, [linha.receitaId, linha.estado, versao]); // eslint-disable-line react-hooks/exhaustive-deps

  const podeEditar = hasPermissao(permissoes, PERMISSOES.PRODUCAO_EDITAR);
  const temOperar = hasPermissao(permissoes, PERMISSOES.PRODUCAO_EXPOSITORES_OPERAR);
  const temVerExpositor = hasPermissao(permissoes, PERMISSOES.PRODUCAO_EXPOSITORES_VISUALIZAR);
  const podeOperar = temOperar && temVerExpositor;
  const podeLancarSobras = podeOperar && podeEditar;
  const podeCorrigirEntrada = temVerExpositor && hasPermissao(permissoes, PERMISSOES.PRODUCAO_EXPOSITORES_EDITAR);
  const podeExcluirEntrada = temVerExpositor && hasPermissao(permissoes, PERMISSOES.PRODUCAO_EXPOSITORES_EXCLUIR);
  const podeCorrigir = (r) =>
    r.origem === 'historico' ? isAdmin(perfilUsuario) : hasPermissao(permissoes, PERMISSOES.PRODUCAO_CANCELAR) || hasPermissao(permissoes, PERMISSOES.PRODUCAO_CORRIGIR);

  const registros = Array.from(new Map([...recentes.registros, ...linha.registros].map((r) => [r.id, r])).values());
  const lotes = Array.from(new Map([...recentes.lotes, ...lotesDaLinha].map((l) => [l.lote_id, l])).values());
  const producoes = producoesDetalhe({ registros, lotes: linha.expositor && temVerExpositor ? lotes : [], hoje });
  const pendentes = producoes.filter((p) => p.registro.status !== 'fechado');
  const totalNaoExposto = pendentes.reduce((s, p) => s + p.naoExposto, 0);
  const entradasAbertas = producoes.reduce((s, p) => s + p.abertas, 0);

  function acoesDoRegistro(p) {
    const r = p.registro;
    const perms = permissoesTurno({ registro: r, permissoes, perfilUsuario });
    const lista = [];
    // Sem ver o expositor, as entradas abertas não aparecem (RLS): fechar o
    // turno por aqui poderia encerrá-lo com entrada aberta. Não é oferecido
    // (e o banco recusa desde a 0089).
    const fechamentoManual = !linha.expositor || temVerExpositor;
    if (r.status === 'aberto' && perms.podeEditar && p.abertas === 0 && fechamentoManual) {
      lista.push({ acao: 'fechar', rotulo: linha.expositor ? 'Encerrar sem expor o restante' : 'Fechar turno com classificação' });
    }
    // Reaberto com entrada aberta = nova fornada depois de um encerramento:
    // encerra pelas sobras das entradas, não por aqui.
    if (r.status === 'reaberto' && perms.podeEditar && p.abertas === 0 && fechamentoManual) lista.push({ acao: 'corrigir', rotulo: 'Corrigir e fechar' });
    if (r.status === 'fechado' && perms.podeGerenciarSobras) lista.push({ acao: 'sobras', rotulo: 'Classificar sobras' });
    if (r.status !== 'aberto' && podeCorrigir(r)) lista.push({ acao: 'editar', rotulo: 'Corrigir produção' });
    // Legado (turno fechado com entrada aberta): reabrir antes de encerrar a
    // entrada faria a consolidação recalcular o turno pelas sobras da entrada,
    // desfazendo vendidas/sobras/classificação. Primeiro a entrada.
    if (r.status === 'fechado' && perms.podeReabrir && p.abertas === 0) lista.push({ acao: 'reabrir', rotulo: 'Reabrir' });
    return lista;
  }

  async function operar(item) {
    setSalvando(true);
    setAviso(null);
    const res = await onOperar(linha, item);
    setSalvando(false);
    setVersao((v) => v + 1);
    if (res.erro) return res.erro;
    setExpondo(null);
    setSobrasDe(null);
    setAviso({ tom: 'success', texto: res.texto, itens: res.itens });
    return '';
  }

  async function exporProducao(p) {
    const { item, erro } = montarItemExporPendente(linha, { quantidade: expondo.quantidade, origemId: p.registro.id, dataEntrada: expondo.dataEntrada, hoje });
    if (erro) {
      setAviso({ tom: 'danger', texto: erro });
      return;
    }
    const msg = await operar(item);
    if (msg) setAviso({ tom: 'danger', texto: msg });
  }

  const concluirModal = () => {
    setModal(null);
    setLoteModal(null);
    setVersao((v) => v + 1);
    onAtualizado();
  };

  function cartaoProducao(p) {
    const r = p.registro;
    const sit =
      r.status === 'reaberto' && p.abertas > 0
        ? { tom: 'warning', rotulo: 'Aberto · nova fornada' }
        : r.status === 'fechado' && p.abertas > 0
          ? { tom: 'warning', rotulo: 'Encerrado · entrada aberta' } // legado: lançar as sobras da entrada
          : SITUACAO[r.status] || { rotulo: r.status };
    const podeExporAqui = linha.expositor && podeOperar && p.naoExposto > 0;
    const formExpor = expondo?.registroId === r.id ? expondo : null;
    return (
      <li key={r.id} className={styles.producao} aria-label={`Produção ${fmtDia(r.data)} ${rotuloTurno(r.turno)}`}>
        <div className={styles.producaoTopo}>
          <strong>
            {fmtDia(r.data)} · {rotuloTurno(r.turno)}
          </strong>
          <Badge tom={sit.tom}>{sit.rotulo}</Badge>
          <span className={styles.producaoFalta}>
            <MarcadorFalta registro={r} podeEditar={podeEditar} onAtualizado={onAtualizado} />
          </span>
        </div>
        <p className={styles.producaoNumeros}>
          <span>Produzido <b>{p.produzido}</b></span>
          {linha.expositor && temVerExpositor && <span>Exposto <b>{p.exposto}</b></span>}
          {linha.expositor && temVerExpositor && r.status !== 'fechado' && <span>Não exposto <b>{p.naoExposto}</b></span>}
          {r.status === 'fechado' && <span>Vendidas <b>{r.quantidade_vendida ?? '—'}</b></span>}
          {r.status === 'fechado' && <span>Sobras <b>{r.sobra_total ?? '—'}</b></span>}
        </p>
        {r.status === 'fechado' && p.abertas > 0 && (
          <p className={styles.nota}>
            Turno encerrado antes do lançamento das sobras do expositor. Lance as sobras da entrada: vendidas, sobras e classificação do turno não mudam. Reabrir só depois.
          </p>
        )}

        {p.entradas.length > 0 && (
          <ul className={styles.entradas}>
            {p.entradas.map((l) => (
              <li key={l.lote_id} className={styles.entrada}>
                <div className={styles.entradaInfo}>
                  <span>
                    Entrada {fmtDia(l.data_entrada)} · {l.quantidade_enviada} enviada{l.quantidade_enviada > 1 ? 's' : ''}
                    {l.aberta && ` · retirar até ${fmtDia(l.data_prevista_retirada)}`}
                  </span>
                  {l.aberta ? (
                    <Badge tom={l.atrasada ? 'danger' : 'warning'}>{l.atrasada ? 'No expositor · atrasada' : 'No expositor'}</Badge>
                  ) : (
                    <span className={styles.nota}>
                      Encerrada: sobras {l.quantidade_retirada} · vendidas {l.vendaEstimada}
                    </span>
                  )}
                </div>
                <span className={styles.acoesTurno}>
                  {l.aberta && podeLancarSobras && sobrasDe !== l.lote_id && (
                    <Button tamanho="sm" onClick={() => { setSobrasDe(l.lote_id); setExpondo(null); setAviso(null); }}>
                      Lançar sobras
                    </Button>
                  )}
                  {l.aberta && podeOperar && (
                    <Button tamanho="sm" variante="secondary" onClick={() => setLoteModal({ tipo: 'editar', lote: l })}>
                      Editar
                    </Button>
                  )}
                  {!l.aberta && podeCorrigirEntrada && (
                    <Button tamanho="sm" variante="secondary" onClick={() => setLoteModal({ tipo: 'corrigir', lote: l })}>
                      Corrigir
                    </Button>
                  )}
                  {podeExcluirEntrada && (
                    <Button tamanho="sm" variante="secondary" onClick={() => setLoteModal({ tipo: 'excluir', lote: l })}>
                      Excluir
                    </Button>
                  )}
                </span>
                {sobrasDe === l.lote_id && (
                  <SobrasEntradaForm
                    entrada={l}
                    previa={previaEncerramentoEntrada(p, l.lote_id)}
                    onCancelar={() => setSobrasDe(null)}
                    onConfirmar={async (sobras, dataRetirada) => {
                      const { item, erro } = montarItemSobrasEntrada({ receitaId: linha.receitaId, estado: linha.estado, lote: l, sobras: String(sobras), dataRetirada, hoje });
                      return erro || operar(item);
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        {podeExporAqui && !formExpor && (
          <Button tamanho="sm" variante="secondary" onClick={() => { setExpondo({ registroId: r.id, quantidade: String(p.naoExposto), dataEntrada: hoje }); setSobrasDe(null); setAviso(null); }}>
            Expor {p.naoExposto} não exposta{p.naoExposto > 1 ? 's' : ''}
          </Button>
        )}
        {formExpor && (
          <div className={styles.sobrasEntrada}>
            <div className={styles.sobrasLinha}>
              <label className={styles.nota}>
                Quantidade (até {p.naoExposto})
                <Input
                  className={styles.qtd}
                  inputMode="numeric"
                  value={formExpor.quantidade}
                  onChange={(e) => setExpondo({ ...formExpor, quantidade: e.target.value.replace(/\D/g, '') })}
                  aria-label="Quantidade a expor"
                />
              </label>
              <label className={styles.nota}>
                Entrada no expositor
                <Input
                  type="date"
                  value={formExpor.dataEntrada}
                  min={r.data}
                  max={hoje}
                  onChange={(e) => setExpondo({ ...formExpor, dataEntrada: e.target.value })}
                  aria-label="Data de entrada no expositor"
                />
              </label>
            </div>
            <p className={styles.nota}>
              Não cria produção nova.
              {formExpor.dataEntrada < hoje ? ` Regularização retroativa: a entrada fica em ${fmtDia(formExpor.dataEntrada)}; o sistema guarda quem fez e quando.` : ''}
            </p>
            <div className={styles.acoesTurno}>
              <Button tamanho="sm" onClick={() => exporProducao(p)} disabled={salvando}>
                {salvando ? 'Enviando…' : 'Expor sem nova produção'}
              </Button>
              <Button tamanho="sm" variante="secondary" onClick={() => setExpondo(null)} disabled={salvando}>
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {linha.expositor && temVerExpositor && r.status !== 'fechado' && r.origem !== 'historico' && (
          <p className={styles.nota}>
            {p.naoExposto > 0
              ? `Para encerrar este turno: expor as ${p.naoExposto} restantes (ou “Encerrar sem expor o restante”) e confirmar as sobras de cada entrada.`
              : p.abertas > 0
                ? 'Encerra quando as sobras de todas as entradas forem confirmadas.'
                : ''}
          </p>
        )}

        {acoesDoRegistro(p).length > 0 && (
          <span className={styles.acoesTurno}>
            {acoesDoRegistro(p).map((a) => (
              <Button key={a.acao} variante="secondary" tamanho="sm" onClick={() => setModal({ acao: a.acao, registro: r })}>
                {a.rotulo}
              </Button>
            ))}
          </span>
        )}
      </li>
    );
  }

  return (
    <Modal titulo={linha.nome} onFechar={onFechar} largura="xl">
      <div className={styles.detalhes}>
        <p className={styles.nota}>
          {linha.tipo ? `${linha.tipo} · ` : ''}
          {linha.expositor ? `vai ao expositor (prazo de ${linha.prazo} dia${linha.prazo > 1 ? 's' : ''})` : 'não vai ao expositor'}
          {linha.expositor && temVerExpositor && ` · ${entradasAbertas} entrada${entradasAbertas === 1 ? '' : 's'} no expositor · ${totalNaoExposto} não exposta${totalNaoExposto === 1 ? '' : 's'}`}
        </p>
        {aviso && (
          <Alert tom={aviso.tom}>
            {aviso.texto}
            {aviso.itens?.length > 0 && (
              <ul>
                {aviso.itens.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            )}
          </Alert>
        )}
        {linha.expositor && !temVerExpositor && (
          <p className={styles.nota}>
            Sem a permissão “Ver expositores” (producao_expositores.visualizar), as entradas e o que já foi exposto não podem ser conferidos aqui.
            {' Por isso, lançar sobras e encerrar turnos deste produto também não ficam disponíveis aqui.'}
            {temOperar ? ' Para expor, é preciso também essa permissão. Peça a um administrador.' : ''}
          </p>
        )}

        <h4>Produções (pendentes e últimos 7 dias)</h4>
        {producoes.length === 0 ? (
          <p className={styles.nota}>Nenhuma produção nos últimos 7 dias.</p>
        ) : (
          <ul className={styles.producoes}>{producoes.map(cartaoProducao)}</ul>
        )}

        {linha.expositor && temVerExpositor && (
          <p className={styles.nota}>
            Aqui as sobras são lançadas por entrada, sem mexer nas demais. Na lista da tela Hoje, as sobras do produto valem para todas as
            entradas abertas, distribuídas pelo PEPS (as mais antigas contam como vendidas primeiro). Vendas estimadas não são as vendas do G3.
          </p>
        )}
      </div>

      {modal && modal.acao === 'editar' && (
        <EditarProducaoModal
          registro={modal.registro}
          receitaNome={linha.nome}
          turnoLabel={rotuloTurno(modal.registro.turno)}
          corPrimaria={corPrimaria}
          onEditado={concluirModal}
          onCancelar={() => setModal(null)}
        />
      )}
      {modal && modal.acao !== 'editar' && (
        <ModalTurno
          acaoAberta={modal.acao}
          registro={modal.registro}
          data={modal.registro.data}
          turno={modal.registro.turno}
          receitaId={linha.receitaId}
          receitaNome={linha.nome}
          label={rotuloTurno(modal.registro.turno)}
          corPrimaria={corPrimaria}
          onConcluido={concluirModal}
          onFechar={() => setModal(null)}
        />
      )}
      {loteModal?.tipo === 'editar' && (
        <EditarLoteExpositorModal lote={loteModal.lote} produtoNome={linha.nome} corPrimaria={corPrimaria} onEditado={concluirModal} onCancelar={() => setLoteModal(null)} />
      )}
      {loteModal?.tipo === 'corrigir' && (
        <CorrigirLoteExpositorConcluidoModal lote={loteModal.lote} produtoNome={linha.nome} corPrimaria={corPrimaria} onCorrigido={concluirModal} onCancelar={() => setLoteModal(null)} />
      )}
      {loteModal?.tipo === 'excluir' && (
        <ExcluirLoteExpositorModal lote={loteModal.lote} produtoNome={linha.nome} onExcluido={concluirModal} onCancelar={() => setLoteModal(null)} />
      )}
    </Modal>
  );
}
