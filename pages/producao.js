import { useCallback, useEffect, useMemo, useState } from 'react';
import RequireAuth from '../components/RequireAuth';
import PaginaProducao from '../components/producao/PaginaProducao';
import DetalhesProdutoHoje from '../components/producao/DetalhesProdutoHoje';
import Alert from '../components/ui/Alert';
import Badge from '../components/ui/Badge';
import DataTable from '../components/ui/DataTable';
import EmptyState from '../components/ui/EmptyState';
import Field from '../components/ui/Field';
import FilterBar from '../components/ui/FilterBar';
import IconButton from '../components/ui/IconButton';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import styles from '../components/producao/centralHoje.module.css';
import { PERMISSOES, hasPermissao } from '../lib/auth/permissoes';
import { createClient } from '../lib/supabase/client';
import { useAuth } from '../hooks/useAuth';
import { dataLocalHoje, dataLocalExibicao } from '../lib/data/dataLocal';
import { APARENCIA_FIXA } from '../lib/branding/tema';
import { ordenarOpcoes } from '../lib/ordenacao/opcoes';
import { cx } from '../lib/design/cx';
import { useFiltrosPersistidos } from '../lib/filtros/useFiltrosPersistidos';
import { FILTROS_PRODUCAO_CENTRAL } from '../lib/filtros/telas';
import {
  VAZIA,
  SITUACOES_CENTRAL,
  montarLinhasCentral,
  operacaoDaLinha,
  podeRegistrarSobras,
  validarEntradas,
  montarItens,
  resumoOperacoes,
  traduzirErroOperacao,
  filtrarLinhasCentral,
  ordenarLinhasCentral,
  turnoSugerido,
  rotuloTurno,
  fmtDia,
  descreverSobrasEntradas,
} from '../lib/producao/operacoesCentral';

// Produção > Hoje -- CENTRAL OPERACIONAL (Ciclo 1, PRD-05).
// Uma linha por produto habilitado na tela Hoje. A funcionária digita
// "Sobras" (o que saiu do expositor / sobrou do turno) e/ou "Nova produção"
// (o que ficou pronto); a própria linha mostra o que vai acontecer
// (registro e exposição, reposição, sobras, renovação, só produção) e UM
// "Gravar" envia tudo à RPC registrar_operacoes_producao (migration 0087):
// uma transação, tudo ou nada, com verificação do estado lido pela tela.
// Operações excepcionais (classificar sobras, falta, correções, envio
// posterior) ficam em "⋯ Detalhes", com os modais e permissões de sempre.
// Expositores continua como tela de consulta, desempenho e correções.

const fmt = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '');
const ORDEM_TURNO = ['manha', 'tarde'];

function ProducaoConteudo() {
  const { permissoes, perfilUsuario } = useAuth();
  const aparencia = APARENCIA_FIXA;

  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  const [dados, setDados] = useState({ receitas: [], registros: [], lotes: [], planejamento: [], hoje: dataLocalHoje() });
  const [entradas, setEntradas] = useState({});
  const [selecionados, setSelecionados] = useState(() => new Set());
  const [errosLinha, setErrosLinha] = useState({});
  const [mensagem, setMensagem] = useState(null); // { tom, texto, itens? }
  const [gravando, setGravando] = useState(false);
  const [turno, setTurno] = useState(() => turnoSugerido());
  const [detalhe, setDetalhe] = useState(null);

  const podeVerExpositores = hasPermissao(permissoes, PERMISSOES.PRODUCAO_EXPOSITORES_VISUALIZAR);
  // Operar o expositor exige também vê-lo (0088): sem .visualizar a tela não
  // carrega as entradas e o banco recusa a gravação.
  const podeOperar = podeVerExpositores && hasPermissao(permissoes, PERMISSOES.PRODUCAO_EXPOSITORES_OPERAR);
  const podeEditar = hasPermissao(permissoes, PERMISSOES.PRODUCAO_EDITAR);
  const podeInserir = hasPermissao(permissoes, PERMISSOES.PRODUCAO_INSERIR);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErroCarga('');
    const hoje = dataLocalHoje();
    const supabase = createClient();
    const camposLote = 'lote_id, producao_registro_id, receita_id, quantidade_enviada, quantidade_retirada, concluido_em, data_entrada, data_prevista_retirada, criado_em, observacao';
    const [rec, regHoje, regPend, lotAbertos, plan] = await Promise.all([
      supabase
        .from('receitas')
        .select('id, tipo, controlar_expositor, prazo_expositor_dias, produtos!inner(nome)')
        .eq('ativo', true)
        .eq('controlado_producao', true)
        .eq('produtos.ativo', true),
      supabase.from('producao_registros').select('*').eq('data', hoje),
      supabase.from('producao_registros').select('*').lt('data', hoje).in('status', ['aberto', 'reaberto']),
      podeVerExpositores
        ? supabase.from('producao_expositor_detalhado').select(camposLote).is('concluido_em', null)
        : Promise.resolve({ data: [], error: null }),
      supabase.from('planejamento_producao').select('receita_id, turno, quantidade_planejada').eq('data', hoje),
    ]);
    const erro = rec.error || regHoje.error || regPend.error || lotAbertos.error || plan.error;
    if (erro) {
      console.error('Erro ao carregar a central de produção:', erro);
      setErroCarga('Não foi possível carregar os dados de produção.');
      setCarregando(false);
      return null;
    }
    const registros = [...(regHoje.data || []), ...(regPend.data || [])];
    // Entradas (abertas ou já encerradas) dos turnos carregados: "exposto" e "não exposto".
    let lotesDosTurnos = [];
    const ids = registros.map((r) => r.id);
    if (podeVerExpositores && ids.length) {
      const r = await supabase.from('producao_expositor_detalhado').select(camposLote).in('producao_registro_id', ids);
      if (r.error) {
        setErroCarga('Não foi possível carregar as entradas do expositor.');
        setCarregando(false);
        return null;
      }
      lotesDosTurnos = r.data || [];
    }
    // Produtos fora da lista atual (ex.: inativados) com pendências continuam
    // visíveis para não esconder exposições/turnos abertos.
    const receitas = ordenarOpcoes(
      (rec.data || []).map((r) => ({ id: r.id, nome: r.produtos?.nome || '', tipo: r.tipo || null, controlar_expositor: !!r.controlar_expositor, prazo_expositor_dias: r.prazo_expositor_dias }))
    );
    const novo = { receitas, registros, lotes: [...(lotAbertos.data || []), ...lotesDosTurnos], planejamento: plan.data || [], hoje, verExpositor: podeVerExpositores };
    setDados(novo);
    setCarregando(false);
    return novo;
  }, [podeVerExpositores]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const linhas = useMemo(() => montarLinhasCentral(dados), [dados]);

  // Regra permanente: abrir, atualizar, filtrar ou trocar o turno NUNCA
  // grava nada. Só o botão Gravar (ou Ctrl+Enter) e "Expor sem nova
  // produção" no Detalhes chamam o banco; exposições só são encerradas pelas
  // sobras informadas e gravadas.

  const estadoFiltros = useFiltrosPersistidos('producao.central', FILTROS_PRODUCAO_CENTRAL);
  const filtros = estadoFiltros.valores;
  const tipos = useMemo(() => ordenarOpcoes(Array.from(new Set(linhas.map((l) => l.tipo).filter(Boolean)))), [linhas]);
  const visiveis = useMemo(() => ordenarLinhasCentral(filtrarLinhasCentral(linhas, filtros)), [linhas, filtros]);
  const visiveisIds = new Set(visiveis.map((l) => l.receitaId));
  const foraDoFiltro = [...selecionados].filter((id) => !visiveisIds.has(id)).length;
  const anteriores = linhas.filter((l) => l.diaAnterior);
  const entradaDe = (id) => entradas[id] || VAZIA;

  function atualizarEntrada(linha, campo, valor) {
    setEntradas((atual) => {
      const nova = { ...(atual[linha.receitaId] || VAZIA), [campo]: valor };
      return { ...atual, [linha.receitaId]: nova };
    });
    setErrosLinha((atual) => {
      if (!atual[linha.receitaId]) return atual;
      const { [linha.receitaId]: _x, ...resto } = atual;
      return resto;
    });
  }

  const resumo = resumoOperacoes(linhas, entradas);
  const partesResumo = Object.entries(resumo);
  // Linhas que vão ao banco: TODAS as preenchidas (a seleção só serve para
  // Zero sobras). Mostra quantas estão escondidas pelo filtro.
  const preenchidas = linhas.filter((l) => operacaoDaLinha(l, entradas[l.receitaId]));
  const preenchidasOcultas = preenchidas.filter((l) => !visiveisIds.has(l.receitaId)).length;

  function zeroSobras() {
    let n = 0;
    const novas = { ...entradas };
    for (const linha of linhas) {
      if (!selecionados.has(linha.receitaId) || !podeRegistrarSobras(linha)) continue;
      const e = novas[linha.receitaId] || VAZIA;
      if (e.sobras !== '') continue;
      novas[linha.receitaId] = { ...e, sobras: '0' };
      n += 1;
    }
    setEntradas(novas);
    setMensagem(
      n
        ? { tom: 'info', texto: `Zero sobras preenchido em ${n} produto(s) selecionado(s). Os que já tinham valor foram mantidos. Confira e clique em Gravar.` }
        : { tom: 'warning', texto: 'Nenhum selecionado tem exposição ou turno aberto sem sobras informadas.' }
    );
  }

  function limpar() {
    setEntradas({});
    setSelecionados(new Set());
    setErrosLinha({});
    setMensagem(null);
  }

  async function chamarRpc(itens) {
    const { data, error } = await createClient().rpc('registrar_operacoes_producao', { p_turno: turno, p_itens: itens });
    return { data, error };
  }

  async function gravar() {
    if (gravando) return;
    const erros = validarEntradas(linhas, entradas, turno);
    if (Object.keys(erros).length) {
      setErrosLinha(erros);
      setMensagem({ tom: 'danger', texto: `Nada foi gravado. Corrija ${Object.keys(erros).length} linha(s) destacada(s): os valores digitados foram mantidos.` });
      return;
    }
    const itens = montarItens(linhas, entradas);
    if (!itens.length) return;
    setGravando(true);
    setMensagem(null);
    const { data, error } = await chamarRpc(itens);
    setGravando(false);
    if (error) {
      const t = traduzirErroOperacao(error);
      setErrosLinha(t.porReceita);
      setMensagem({ tom: 'danger', texto: t.geral });
      if (t.concorrencia) await carregar(); // valores digitados permanecem
      return;
    }
    const nomes = new Map(linhas.map((l) => [l.receitaId, l]));
    const descricoes = (data?.itens || []).map((it) => {
      const l = nomes.get(it.receita_id);
      const partes = [];
      if (it.sobras != null) partes.push(it.sobras === 0 ? 'zero sobras' : `${it.sobras} de sobras`);
      if (it.producao) partes.push(`+${it.producao} produzidos${it.lote_id ? ' e expostos' : ''}`);
      if (it.expor_pendente) partes.push(`${it.expor_pendente} expostos (já produzidos)`);
      if (it.turnos_consolidados?.length) partes.push(it.turnos_consolidados.length === 1 ? 'turno encerrado' : `${it.turnos_consolidados.length} turnos encerrados`);
      return `${l?.nome || 'Produto'}: ${partes.join(', ')}`;
    });
    setEntradas({});
    setSelecionados(new Set());
    setErrosLinha({});
    setMensagem({ tom: 'success', texto: `Gravado: ${itens.length} produto(s) numa única operação (turno ${rotuloTurno(turno).toLowerCase()}).`, itens: descricoes });
    await carregar();
  }

  // Operações do Detalhes (expor o já produzido e sobras por entrada): mesma
  // RPC da central. O Detalhes continua aberto (regularizar uma produção
  // depois da outra) e mostra o resultado; a lista é recarregada.
  async function operarDetalhe(linha, item) {
    const { data, error } = await chamarRpc([item]);
    if (error) {
      const t = traduzirErroOperacao(error);
      if (t.concorrencia) await carregar();
      return { erro: t.porReceita[linha.receitaId] || t.geral };
    }
    const it = data?.itens?.[0] || {};
    const d = data?.hoje || dados.hoje;
    let texto;
    let itens;
    if (it.sobras_entradas) {
      ({ texto, itens } = descreverSobrasEntradas(linha.nome, it));
    } else {
      itens = (it.exposicoes || []).map(
        (e) => `${e.quantidade} do turno ${fmtDia(e.data)} · ${rotuloTurno(e.turno)}, entrada em ${fmtDia(e.data_entrada)}${e.data_entrada < d ? ' (regularização retroativa)' : ''}`
      );
      texto = `${linha.nome}: ${item.expor_pendente} unidade(s) já produzidas enviadas ao expositor. Nenhuma produção nova foi criada.`;
    }
    setMensagem({ tom: 'success', texto, itens });
    await carregar();
    return { texto, itens };
  }

  // Teclado: Enter desce na mesma coluna, Shift+Enter sobe, Ctrl+Enter grava.
  function aoTeclar(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      gravar();
      return;
    }
    const col = e.target?.dataset?.col;
    if (e.key === 'Enter' && col) {
      e.preventDefault();
      const campos = Array.from(document.querySelectorAll(`[data-col="${col}"]:not([disabled])`));
      const prox = campos[campos.indexOf(e.target) + (e.shiftKey ? -1 : 1)];
      if (prox) {
        prox.focus();
        prox.select?.();
      }
    }
  }

  function campoQtd(linha, campo, rotulo, habilitado, placeholder) {
    const e = entradaDe(linha.receitaId);
    const valor = e[campo];
    const erro = errosLinha[linha.receitaId];
    return (
      <Input
        className={cx(styles.qtd, campo === 'sobras' && valor === '0' && styles.qtdZero, erro && styles.qtdErro)}
        inputMode="numeric"
        data-col={campo}
        value={valor}
        disabled={!habilitado || gravando}
        placeholder={placeholder}
        aria-label={`${rotulo} — ${linha.nome}`}
        onChange={(ev) => atualizarEntrada(linha, campo, ev.target.value.replace(/\D/g, ''))}
      />
    );
  }

  const placeholderProducao = (linha) => {
    const p = linha.planejado[turno];
    return p ? `plan. ${p}` : '';
  };

  const colunas = [
    {
      chave: 'produto',
      rotulo: 'Produto',
      mobile: 'titulo',
      minLargura: 180,
      render: (l) => {
        const op = operacaoDaLinha(l, entradaDe(l.receitaId));
        return (
          <span className={styles.produto}>
            <span className={styles.nome}>{l.nome}</span>
            <span className={styles.sub}>
              {[l.tipo, l.expositor ? `expositor ${l.prazo} dia${l.prazo > 1 ? 's' : ''}` : 'sem expositor'].filter(Boolean).join(' · ')}
            </span>
            {op && <span className={cx(styles.op, styles[`op_${op.tipo}`])}>{op.rotulo}</span>}
            {errosLinha[l.receitaId] && (
              <span className={styles.erroLinha} role="alert">
                {errosLinha[l.receitaId]}
              </span>
            )}
          </span>
        );
      },
    },
    {
      chave: 'hoje',
      rotulo: 'Produzido hoje',
      alinhar: 'direita',
      semQuebra: true,
      ajuda: 'Manhã · Tarde',
      render: (l) => (l.produzidoManha || l.produzidoTarde ? `${l.produzidoManha || '–'} · ${l.produzidoTarde || '–'}` : '—'),
    },
    {
      chave: 'exposicao',
      rotulo: 'Em exposição',
      ajuda: 'Total enviado às exposições ainda abertas (não é o saldo físico do expositor)',
      minLargura: 200,
      render: (l) => {
        if (!l.expositor) {
          const pend = l.turnosPendentes;
          return pend.length ? (
            <span className={styles.expo}>
              <small>Turno aberto: {pend.map((r) => `${rotuloTurno(r.turno).toLowerCase()} ${fmt(r.data)}`).join(', ')}</small>
              {pend.some((r) => r.data < dados.hoje) && <Badge tom="warning">Dia anterior</Badge>}
              {pend.some((r) => r.status === 'reaberto') && <Badge tom="danger">Aguardando sobras do turno</Badge>}
            </span>
          ) : (
            <span className={styles.sub}>Não vai ao expositor</span>
          );
        }
        if (l.expositorOculto) return <small className={styles.sub}>Sem permissão para ver o expositor</small>;
        return (
          <span className={styles.expo}>
            {l.enviadoAberto ? (
              <>
                <span>
                  <b>{l.enviadoAberto}</b> enviados
                </span>
                <small>
                  desde {fmt(l.desde)}
                  {l.entradasAbertas.length > 1 ? ` · ${l.entradasAbertas.length} entradas` : ''}
                </small>
                {l.entradasAbertas.some((x) => x.data_entrada < dados.hoje) && <Badge tom="warning">Dia anterior</Badge>}
                {l.situacaoPrazo === 'atrasado' && <Badge tom="danger">Atrasado</Badge>}
                {l.situacaoPrazo === 'vence_hoje' && <Badge tom="warning">Vence hoje</Badge>}
              </>
            ) : (
              <small>Sem exposição aberta</small>
            )}
            {l.naoExposto > 0 && <Badge tom="info">{l.naoExposto} não expostos</Badge>}
          </span>
        );
      },
    },
    {
      chave: 'sobras',
      rotulo: 'Sobras',
      alinhar: 'direita',
      ajuda: 'Total que saiu do expositor (todas as entradas abertas) ou sobra do turno. Vazio = não informado; 0 = zero confirmado',
      render: (l) => {
        const slotReaberto = !l.expositor && entradaDe(l.receitaId).producao && l.turnoHoje[turno]?.status === 'fechado';
        const pode = (podeRegistrarSobras(l) || slotReaberto) && podeEditar && (!l.expositor || podeOperar);
        const reaberto = !l.expositor && l.turnosPendentes[0]?.status === 'reaberto';
        return campoQtd(l, 'sobras', 'Sobras', pode, pode ? (reaberto ? `total (era ${l.turnosPendentes[0].sobra_total ?? 0})` : '') : '—');
      },
    },
    {
      chave: 'producao',
      rotulo: 'Nova produção',
      alinhar: 'direita',
      ajuda: `Produção concluída agora, registrada no turno da ${rotuloTurno(turno).toLowerCase()}`,
      render: (l) => campoQtd(l, 'producao', 'Nova produção', podeInserir || podeEditar, placeholderProducao(l)),
    },
    {
      chave: 'expor',
      rotulo: 'Expor',
      alinhar: 'centro',
      ajuda: 'Enviar a nova produção ao expositor',
      render: (l) =>
        l.expositor ? (
          <input
            type="checkbox"
            className={styles.expor}
            checked={!!entradaDe(l.receitaId).expor}
            disabled={!podeOperar || gravando}
            onChange={(ev) => atualizarEntrada(l, 'expor', ev.target.checked)}
            aria-label={`Expor a nova produção de ${l.nome}`}
          />
        ) : (
          <span className={styles.sub}>—</span>
        ),
    },
  ];

  const selecao = {
    selecionados,
    podeSelecionar: () => true,
    onAlternar: (l) => {
      // Desmarcar NÃO tira a linha da gravação: avisa quando ela tem valores.
      if (selecionados.has(l.receitaId) && operacaoDaLinha(l, entradas[l.receitaId])) {
        setMensagem({ tom: 'info', texto: `${l.nome} continua preenchido e SERÁ gravado. A seleção serve só para o Zero sobras; para não gravar esta linha, apague os valores.` });
      }
      setSelecionados((s) => {
        const n = new Set(s);
        if (n.has(l.receitaId)) n.delete(l.receitaId);
        else n.add(l.receitaId);
        return n;
      });
    },
    rotuloLinha: (l) => l.nome,
    estadoTodos: (() => {
      const n = visiveis.filter((l) => selecionados.has(l.receitaId)).length;
      return n === 0 ? 'nenhum' : n === visiveis.length ? 'todos' : 'parcial';
    })(),
    onAlternarTodos: () =>
      setSelecionados((s) => {
        const n = new Set(s);
        const todos = visiveis.every((l) => n.has(l.receitaId));
        for (const l of visiveis) {
          if (todos) n.delete(l.receitaId);
          else n.add(l.receitaId);
        }
        return n;
      }),
  };

  return (
    <PaginaProducao ativo="hoje" titulo="Hoje" subtitulo={dataLocalExibicao().replace(/^./, (c) => c.toUpperCase())}>
      {erroCarga && <Alert tom="danger">{erroCarga}</Alert>}
      {mensagem && (
        <Alert tom={mensagem.tom} role={mensagem.tom === 'danger' ? 'alert' : 'status'}>
          {mensagem.texto}
          {mensagem.itens?.length > 0 && (
            <ul>
              {mensagem.itens.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </Alert>
      )}

      {carregando && !linhas.length ? (
        <p role="status">Carregando produção...</p>
      ) : (
        <div onKeyDown={aoTeclar}>
          {anteriores.length > 0 && (
            <div className={styles.aviso} role="status">
              <span>
                {anteriores.length === 1 ? '1 produto tem' : `${anteriores.length} produtos têm`} exposição ou turno de dia anterior aguardando sobras:{' '}
                {anteriores.map((l) => l.nome).join(', ')}.
              </span>
              {filtros.situacao !== 'anterior' && (
                <button type="button" className={styles.linkAviso} onClick={() => estadoFiltros.definir('situacao', 'anterior')}>
                  Mostrar só estes
                </button>
              )}
            </div>
          )}

          <FilterBar ativos={['busca', 'tipo', 'situacao'].filter((c) => filtros[c]).length} onLimpar={estadoFiltros.redefinir}>
            <Field label="Buscar">
              <Input type="search" value={filtros.busca} placeholder="Nome do produto" onChange={(e) => estadoFiltros.definir('busca', e.target.value)} />
            </Field>
            <Field label="Tipo de produto">
              <Select value={filtros.tipo} onChange={(e) => estadoFiltros.definir('tipo', e.target.value)}>
                <option value="">Todos</option>
                {(filtros.tipo && !tipos.includes(filtros.tipo) ? [...tipos, filtros.tipo] : tipos).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Situação">
              <Select value={filtros.situacao} onChange={(e) => estadoFiltros.definir('situacao', e.target.value)}>
                <option value="">Todas</option>
                {SITUACOES_CENTRAL.map((s) => (
                  <option key={s.valor} value={s.valor}>
                    {s.rotulo}
                  </option>
                ))}
              </Select>
            </Field>
          </FilterBar>

          <div className={styles.linhaTurno}>
            <label className={styles.turno}>
              Turno do registro
              <Select value={turno} onChange={(e) => setTurno(e.target.value)} title="Sugerido pelo horário (a partir das 13h, Tarde); pode ser trocado">
                {ORDEM_TURNO.map((t) => (
                  <option key={t} value={t}>
                    {rotuloTurno(t)}
                  </option>
                ))}
              </Select>
            </label>
            <p className={styles.alcance}>
            {visiveis.length} de {linhas.length} produtos exibidos
            {selecionados.size > 0 && ` · ${selecionados.size} selecionado${selecionados.size > 1 ? 's' : ''}`}
            {foraDoFiltro > 0 && ` (${foraDoFiltro} fora do filtro atual)`} · a seleção serve para o Zero sobras; Gravar envia toda linha preenchida
          </p>
          </div>

          {linhas.length === 0 ? (
            <EmptyState>Nenhum produto habilitado na tela Hoje. Marque “Tela Hoje” na Ficha Técnica do produto.</EmptyState>
          ) : visiveis.length === 0 ? (
            <EmptyState>Nenhum produto com estes filtros.</EmptyState>
          ) : (
            <DataTable
              colunas={colunas}
              linhas={visiveis}
              chaveLinha={(l) => l.receitaId}
              selecao={selecao}
              cartoesAte={900}
              denso
              rotulo="Produtos da produção de hoje"
              destaque={(l) => (errosLinha[l.receitaId] ? 'aviso' : null)}
              tituloAcoes=""
              renderAcoes={(l) => <IconButton icone="more" rotulo={`Detalhes de ${l.nome}`} onClick={() => setDetalhe(l.receitaId)} />}
            />
          )}

          <div className={styles.barra}>
            <span className={styles.resumo} aria-live="polite">
              {partesResumo.length ? (
                <>
                  Ao gravar ({preenchidas.length} produto{preenchidas.length > 1 ? 's' : ''} preenchido{preenchidas.length > 1 ? 's' : ''}
                  {preenchidasOcultas > 0 && <>, <b>{preenchidasOcultas} fora do filtro</b></>}, selecionados ou não):{' '}
                  {partesResumo.map(([rot, n], i) => (
                    <span key={rot}>
                      {i > 0 && ' · '}
                      <b>{n}×</b> {rot}
                    </span>
                  ))}
                </>
              ) : (
                'Digite as quantidades nas linhas. Nada é gravado até clicar em Gravar.'
              )}
            </span>
            <button type="button" className={styles.barraBotao} onClick={zeroSobras} disabled={!selecionados.size || gravando} title="Preenche 0 em Sobras nos selecionados com exposição ou turno aberto">
              Zero sobras
            </button>
            <button type="button" className={styles.barraBotao} onClick={limpar} disabled={gravando}>
              Limpar
            </button>
            <button type="button" className={cx(styles.barraBotao, styles.gravar)} onClick={gravar} disabled={!partesResumo.length || gravando}>
              {gravando ? 'Gravando…' : 'Gravar'}
              <span className={styles.atalho}>Ctrl+Enter</span>
            </button>
          </div>
        </div>
      )}

      {detalhe && (() => {
        const linha = linhas.find((l) => l.receitaId === detalhe);
        if (!linha) return null;
        const idsRegs = new Set(linha.registros.map((r) => r.id));
        const vistos = new Set();
        const lotesDoProduto = dados.lotes.filter((l) => (l.receita_id === linha.receitaId || idsRegs.has(l.producao_registro_id)) && !vistos.has(l.lote_id) && vistos.add(l.lote_id));
        return (
          <DetalhesProdutoHoje
            linha={linha}
            lotesDoProduto={lotesDoProduto}
            permissoes={permissoes}
            perfilUsuario={perfilUsuario}
            corPrimaria={aparencia.corPrimaria}
            onOperar={operarDetalhe}
            onAtualizado={carregar}
            onFechar={() => setDetalhe(null)}
          />
        );
      })()}
    </PaginaProducao>
  );
}

export default function Producao() {
  return (
    <RequireAuth permissao={PERMISSOES.PRODUCAO_VISUALIZAR}>
      <ProducaoConteudo />
    </RequireAuth>
  );
}
