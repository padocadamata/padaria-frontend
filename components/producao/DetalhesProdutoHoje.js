import { useEffect, useState } from 'react';
import Modal from '../ui/Modal';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Alert from '../ui/Alert';
import MarcadorFalta from './MarcadorFalta';
import EditarProducaoModal from './EditarProducaoModal';
import { permissoesTurno, ModalTurno } from './turnoProducao';
import { PERMISSOES, hasPermissao, isAdmin } from '../../lib/auth/permissoes';
import Select from '../ui/Select';
import { rotuloTurno, montarItemExporPendente } from '../../lib/producao/operacoesCentral';
import { createClient } from '../../lib/supabase/client';
import { dataLocalHoje, somarDias } from '../../lib/data/dataLocal';
import styles from './centralHoje.module.css';

// "⋯ Detalhes" de um produto na central da tela Hoje: consulta dos turnos e
// das entradas no expositor + operações EXCEPCIONAIS, todas pelos modais e
// permissões de sempre (turnoProducao.js, EditarProducaoModal,
// MarcadorFalta). A rotina (sobras / nova produção) fica na lista.
// "Expor sem nova produção" usa a mesma RPC da central (expor_pendente):
// sem escolher a produção de origem, o banco usa os turnos mais antigos
// primeiro; escolhendo (0088), dá para informar a data em que o produto foi
// de fato ao expositor (regularização retroativa, auditada). Expor nunca
// encerra nada: só as sobras gravadas encerram.
// Ao abrir, carrega também os últimos 7 dias deste produto (turnos e
// entradas já encerrados), para conferir a distribuição das sobras.
const DIAS_RECENTES = 7;

const fmt = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '—');
const SITUACAO = {
  aberto: { tom: 'warning', rotulo: 'Aberto' },
  fechado: { tom: 'success', rotulo: 'Encerrado' },
  reaberto: { tom: 'danger', rotulo: 'Em correção' },
};

export default function DetalhesProdutoHoje({ linha, lotesDoProduto: lotesDoPropriaLinha, permissoes, perfilUsuario, corPrimaria, onExporPendente, onAtualizado, onFechar }) {
  const [modal, setModal] = useState(null); // { acao, registro }
  const [qtdPendente, setQtdPendente] = useState(linha.naoExposto ? String(linha.naoExposto) : '');
  const hoje = dataLocalHoje();
  const [origemId, setOrigemId] = useState('');
  const [dataEntrada, setDataEntrada] = useState(hoje);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [recentes, setRecentes] = useState({ registros: [], lotes: [] });

  useEffect(() => {
    let ativo = true;
    const desde = somarDias(dataLocalHoje(), -DIAS_RECENTES);
    const supabase = createClient();
    Promise.all([
      supabase.from('producao_registros').select('*').eq('receita_id', linha.receitaId).gte('data', desde),
      supabase
        .from('producao_expositor_detalhado')
        .select('lote_id, producao_registro_id, receita_id, quantidade_enviada, quantidade_retirada, concluido_em, data_entrada, data_prevista_retirada, criado_em')
        .eq('receita_id', linha.receitaId)
        .gte('data_entrada', desde),
    ]).then(([r, l]) => {
      if (ativo) setRecentes({ registros: r.error ? [] : r.data || [], lotes: l.error ? [] : l.data || [] });
    });
    return () => {
      ativo = false;
    };
  }, [linha.receitaId, linha.estado]);
  const podeEditar = hasPermissao(permissoes, PERMISSOES.PRODUCAO_EDITAR);
  const temOperar = hasPermissao(permissoes, PERMISSOES.PRODUCAO_EXPOSITORES_OPERAR);
  const temVerExpositor = hasPermissao(permissoes, PERMISSOES.PRODUCAO_EXPOSITORES_VISUALIZAR);
  const podeOperar = temOperar && temVerExpositor;
  const origem = linha.pendentesExposicao.find((p) => p.id === origemId) || null;
  const podeCorrigir = (r) =>
    r.origem === 'historico' ? isAdmin(perfilUsuario) : hasPermissao(permissoes, PERMISSOES.PRODUCAO_CANCELAR) || hasPermissao(permissoes, PERMISSOES.PRODUCAO_CORRIGIR);

  const porId = new Map([...recentes.registros, ...linha.registros].map((r) => [r.id, r]));
  const registros = Array.from(porId.values()).sort((a, b) => (b.data + b.turno).localeCompare(a.data + a.turno));
  const lotesPorId = new Map([...recentes.lotes, ...lotesDoPropriaLinha].map((l) => [l.lote_id, l]));
  const lotesDoProduto = Array.from(lotesPorId.values());
  const enviadoDe = (r) => lotesDoProduto.filter((l) => l.producao_registro_id === r.id).reduce((s, l) => s + l.quantidade_enviada, 0);
  const abertasDe = (r) => lotesDoProduto.some((l) => l.producao_registro_id === r.id && !l.concluido_em);

  function escolherOrigem(id) {
    setOrigemId(id);
    const p = linha.pendentesExposicao.find((x) => x.id === id);
    setQtdPendente(String(p ? p.pendente : linha.naoExposto));
    setDataEntrada(hoje);
    setErro('');
  }

  async function exporPendente() {
    const { item, erro: e } = montarItemExporPendente(linha, { quantidade: qtdPendente, origemId, dataEntrada, hoje });
    if (e) {
      setErro(e);
      return;
    }
    setSalvando(true);
    setErro('');
    const msg = await onExporPendente(linha, item);
    setSalvando(false);
    if (msg) setErro(msg);
  }

  function acoesDoRegistro(r) {
    const perms = permissoesTurno({ registro: r, permissoes, perfilUsuario });
    const lista = [];
    if (r.status === 'aberto' && perms.podeEditar && !abertasDe(r)) {
      lista.push({ acao: 'fechar', rotulo: linha.expositor ? 'Encerrar turno (sem expor o restante)' : 'Fechar turno com classificação' });
    }
    // Reaberto com entrada aberta = nova fornada depois de um encerramento:
    // fecha pelas sobras na lista, não por aqui.
    if (r.status === 'reaberto' && perms.podeEditar && !abertasDe(r)) lista.push({ acao: 'corrigir', rotulo: 'Corrigir e fechar' });
    if (r.status === 'fechado' && perms.podeGerenciarSobras) lista.push({ acao: 'sobras', rotulo: 'Classificar sobras' });
    if (r.status !== 'aberto' && podeCorrigir(r)) lista.push({ acao: 'editar', rotulo: 'Corrigir produção' });
    if (r.status === 'fechado' && perms.podeReabrir) lista.push({ acao: 'reabrir', rotulo: 'Reabrir' });
    return lista;
  }

  const concluir = () => {
    setModal(null);
    onAtualizado();
  };

  return (
    <Modal titulo={linha.nome} onFechar={onFechar} largura="xl">
      <div className={styles.detalhes}>
        <p className={styles.nota}>
          {linha.tipo ? `${linha.tipo} · ` : ''}
          {linha.expositor ? `vai ao expositor (prazo de ${linha.prazo} dia${linha.prazo > 1 ? 's' : ''})` : 'não vai ao expositor'}
        </p>

        <h4>Produção por turno (hoje, pendentes e últimos 7 dias)</h4>
        {registros.length === 0 ? (
          <p className={styles.nota}>Nenhum turno nos últimos 7 dias.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Turno</th>
                <th className={styles.num}>Produzido</th>
                {linha.expositor && <th className={styles.num}>Exposto</th>}
                <th>Situação</th>
                <th className={styles.num}>Sobras</th>
                <th>Falta</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {registros.map((r) => (
                <tr key={r.id}>
                  <td>{fmt(r.data)}</td>
                  <td>{rotuloTurno(r.turno)}</td>
                  <td className={styles.num}>{r.quantidade_produzida}</td>
                  {linha.expositor && <td className={styles.num}>{enviadoDe(r)}</td>}
                  <td>
                    {r.status === 'reaberto' && abertasDe(r) ? (
                      <Badge tom="warning">Aberto · nova fornada</Badge>
                    ) : (
                      <Badge tom={SITUACAO[r.status]?.tom}>{SITUACAO[r.status]?.rotulo || r.status}</Badge>
                    )}
                  </td>
                  <td className={styles.num}>{r.sobra_total ?? '—'}</td>
                  <td>
                    <MarcadorFalta registro={r} podeEditar={podeEditar} onAtualizado={onAtualizado} />
                  </td>
                  <td>
                    <span className={styles.acoesTurno}>
                      {acoesDoRegistro(r).map((a) => (
                        <Button key={a.acao} variante="secondary" tamanho="sm" onClick={() => setModal({ acao: a.acao, registro: r })}>
                          {a.rotulo}
                        </Button>
                      ))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {linha.expositor && (
          <>
            <h4>Entradas no expositor</h4>
            {!temVerExpositor ? (
              <p className={styles.nota}>Sem a permissão “Ver expositores” (producao_expositores.visualizar), as entradas e o que já foi exposto não podem ser conferidos aqui.</p>
            ) : lotesDoProduto.length === 0 ? (
              <p className={styles.nota}>Nenhuma entrada nos últimos 7 dias.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Entrada</th>
                    <th>Retirar até</th>
                    <th className={styles.num}>Enviado</th>
                    <th className={styles.num}>Sobras</th>
                    <th className={styles.num}>Venda estimada</th>
                  </tr>
                </thead>
                <tbody>
                  {[...lotesDoProduto]
                    .sort((a, b) => (b.data_entrada + (b.criado_em || '')).localeCompare(a.data_entrada + (a.criado_em || '')))
                    .map((l) => (
                      <tr key={l.lote_id}>
                        <td>{fmt(l.data_entrada)}</td>
                        <td>{fmt(l.data_prevista_retirada)}</td>
                        <td className={styles.num}>{l.quantidade_enviada}</td>
                        <td className={styles.num}>{l.concluido_em ? l.quantidade_retirada : <span className={styles.nota}>aberta</span>}</td>
                        <td className={styles.num}>{l.concluido_em ? l.quantidade_enviada - l.quantidade_retirada : '—'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
            <p className={styles.nota}>
              As sobras são distribuídas pelo PEPS: as entradas mais antigas contam como vendidas primeiro e as sobras ficam nas
              mais novas. É uma estimativa operacional, não uma contagem por entrada. Vendas estimadas não são as vendas do G3.
              Para editar, corrigir ou excluir uma entrada, use a tela Expositores.
            </p>

            {linha.naoExposto > 0 && podeOperar && (
              <>
                <h4>Expor o que já foi produzido</h4>
                <div className={styles.exporPendente}>
                  <label className={styles.nota}>
                    Produção de origem
                    <Select value={origemId} onChange={(e) => escolherOrigem(e.target.value)} aria-label="Produção de origem">
                      <option value="">Mais antigas primeiro ({linha.naoExposto} não expostas)</option>
                      {linha.pendentesExposicao.map((p) => (
                        <option key={p.id} value={p.id}>
                          {fmt(p.data)} · {rotuloTurno(p.turno)} — {p.pendente} não exposta{p.pendente > 1 ? 's' : ''}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className={styles.nota}>
                    Quantidade (até {origem ? origem.pendente : linha.naoExposto})
                    <Input className={styles.qtd} inputMode="numeric" value={qtdPendente} onChange={(e) => setQtdPendente(e.target.value.replace(/\D/g, ''))} aria-label="Quantidade a expor" />
                  </label>
                  {origem && (
                    <label className={styles.nota}>
                      Entrada no expositor
                      <Input type="date" value={dataEntrada} min={origem.data} max={hoje} onChange={(e) => setDataEntrada(e.target.value)} aria-label="Data de entrada no expositor" />
                    </label>
                  )}
                  <Button onClick={exporPendente} disabled={salvando}>
                    {salvando ? 'Enviando…' : 'Expor sem nova produção'}
                  </Button>
                </div>
                <p className={styles.nota}>
                  Não cria produção nova: usa o que já foi registrado e ainda não foi exposto.
                  {origem ? '' : ' Sem escolher a origem, saem primeiro os turnos mais antigos, com entrada hoje.'}
                </p>
                {origem && dataEntrada < hoje && (
                  <Alert tom="warning">
                    Regularização retroativa: a entrada fica registrada em {fmt(dataEntrada)}. A produção de {fmt(origem.data)} · {rotuloTurno(origem.turno)} não muda, e o
                    sistema guarda quem fez e quando. Depois, informe as sobras na lista (0 se foi tudo vendido): só as sobras encerram a exposição.
                  </Alert>
                )}
              </>
            )}
            {linha.expositorOculto && temOperar && (
              <p className={styles.nota}>
                Para expor, é preciso também a permissão “Ver expositores” (producao_expositores.visualizar). Peça a um administrador.
              </p>
            )}
          </>
        )}
        {erro && <Alert tom="danger">{erro}</Alert>}
      </div>

      {modal && modal.acao === 'editar' && (
        <EditarProducaoModal
          registro={modal.registro}
          receitaNome={linha.nome}
          turnoLabel={rotuloTurno(modal.registro.turno)}
          corPrimaria={corPrimaria}
          onEditado={concluir}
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
          onConcluido={concluir}
          onFechar={() => setModal(null)}
        />
      )}
    </Modal>
  );
}
