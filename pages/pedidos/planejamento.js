import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import RequireAuth from '../../components/RequireAuth';
import PaginaPedidos from '../../components/pedidos/PaginaPedidos';
import IncluirSolicitacoesModal from '../../components/produtos/IncluirSolicitacoesModal';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import DataTable from '../../components/ui/DataTable';
import EmptyState from '../../components/ui/EmptyState';
import Field from '../../components/ui/Field';
import FilterBar from '../../components/ui/FilterBar';
import Input from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import { PERMISSOES, hasPermissao } from '../../lib/auth/permissoes';
import { createClient } from '../../lib/supabase/client';
import { useAuth } from '../../hooks/useAuth';
import { useFiltrosPersistidos } from '../../lib/filtros/useFiltrosPersistidos';
import { FILTROS_PLANEJAMENTO_COMPRAS } from '../../lib/filtros/telas';
import { dataLocalHoje } from '../../lib/data/dataLocal';
import { carregarDadosCompras } from '../../lib/pedidos/carregarDadosCompras';
import {
  JANELA_PLANEJAMENTO, eventosPorProduto, frequenciaNaJanela, marcadoresDoDia, semanaDe, somarDias, temProgramacao,
} from '../../lib/pedidos/inteligenciaCompras';
import { SITUACOES_ESTOQUE, coberturaNecessidade, linhaEstoque } from '../../lib/produtos/estoque';
import { formatarNumero } from '../../lib/produtos/apresentacoes';
import estilos from '../../components/pedidos/planejamento.module.css';

const NOMES_DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const LEGENDA = {
  P: { classe: 'mkP', texto: 'Dia preferencial (definido por vocês)' },
  E: { classe: 'mkE', texto: 'Compra estimada pelo histórico' },
  'E!': { classe: 'mkV', texto: 'Estimativa vencida (mostrada hoje)' },
  S: { classe: 'mkS', texto: 'Solicitação em aberto' },
  A: { classe: 'mkA', texto: 'Pedido aguardando entrega (previsão)' },
  '▼': { classe: 'mkM', texto: 'Programado e já abaixo do mínimo' },
};
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

function Marcador({ m }) {
  const l = LEGENDA[m];
  return (
    <span className={`${estilos.mk} ${estilos[l.classe]}`} title={l.texto} aria-label={l.texto}>
      {m}
    </span>
  );
}

// Pedidos > Planejamento de Compras (layout aprovado no Bloco 1):
//  - matriz semanal (produtos × seg–dom) com marcadores de letra+cor, sem
//    nunca atribuir data a um produto só por estar abaixo do mínimo
//    ("Estoque agora" é a situação atual; quem está abaixo sem dia vai para
//    "Abaixo do mínimo sem dia");
//  - lista operacional do dia selecionado (uma linha por produto) com
//    seleção, quantidade editável e inclusão em solicitação (mesmo modal e
//    mesma RPC atômica da aba Estoque);
//  - estimativas com janela de 180 dias; dias preferenciais são manuais
//    (editados no cadastro ou em lote na aba Estoque).
// Os mesmos dados do Dashboard (carregarDadosCompras). Nada é criado,
// solicitado ou notificado automaticamente.
function PlanejamentoConteudo() {
  const { permissoes } = useAuth();
  const podeSolicitar = hasPermissao(permissoes, PERMISSOES.PEDIDOS_SOLICITACOES_INSERIR);
  const temHistorico = hasPermissao(permissoes, PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR);
  const hoje = dataLocalHoje();
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [tick, setTick] = useState(0);
  const [inicioSemana, setInicioSemana] = useState(() => semanaDe(dataLocalHoje())[0]);
  const [diaSel, setDiaSel] = useState(dataLocalHoje());
  const [verMatrizMobile, setVerMatrizMobile] = useState(false);
  const [selecionados, setSelecionados] = useState(() => new Set());
  const [quantidades, setQuantidades] = useState({});
  const [modal, setModal] = useState(null);
  const [mensagem, setMensagem] = useState(null);
  const filtros = useFiltrosPersistidos('pedidos.planejamento', FILTROS_PLANEJAMENTO_COMPRAS);
  const f = filtros.valores;

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      const r = await carregarDadosCompras(createClient(), permissoes);
      if (!ativo) return;
      if (r.erro) {
        console.error('Erro ao carregar o Planejamento de compras:', r.erro);
        setErro('Não foi possível carregar o planejamento agora.');
        return;
      }
      setDados(r);
    }
    if (permissoes) carregar();
    return () => {
      ativo = false;
    };
  }, [permissoes, tick]);

  const semana = useMemo(() => semanaDe(inicioSemana), [inicioSemana]);

  // Um registro por produto relevante: controla estoque, tem dia preferencial,
  // tem estimativa ou tem solicitação/pedido em aberto.
  const itens = useMemo(() => {
    if (!dados) return [];
    const ctx = dados.contexto;
    const eventos = eventosPorProduto(dados.linhas, { pedidoPorItem: dados.pedidoPorItem, unidadesPorProduto: dados.unidadesPorProduto });
    const secoes = new Map(ctx.secoes.map((s) => [s.id, s.nome]));
    const categorias = new Map(ctx.categorias.map((c) => [c.id, c.nome]));
    const lista = [];
    for (const p of ctx.produtos) {
      if (!p.ativo) continue;
      const reg = ctx.estoquePorProduto.get(p.id) || null;
      const evs = eventos.get(p.id) || [];
      const estimativa = evs.length ? frequenciaNaJanela(evs, { hoje, dias: JANELA_PLANEJAMENTO }) : null;
      const est = linhaEstoque({ produto: p, registro: reg, sacos: ctx.sacosPorProduto.get(p.id) || null });
      const diasPref = reg?.dias_compra || [];
      const solicitacoes = ctx.pendentesPorProduto.get(p.id) || [];
      const pedidos = ctx.aguardandoPorProduto.get(p.id) || [];
      const controla = !!reg?.controlar;
      const programado = temProgramacao({ diasPreferenciais: diasPref, estimativa: estimativa?.suficiente ? estimativa : null });
      if (!controla && !programado && !solicitacoes.length && !pedidos.length) continue;
      lista.push({
        id: p.id,
        produto: p,
        secaoNome: secoes.get(p.secao_id) || null,
        categoriaNome: categorias.get(p.categoria_id) || null,
        est: controla ? est : null,
        abaixo: controla && est.situacao === 'abaixo',
        diasPref,
        estimativa: estimativa?.suficiente ? estimativa : null,
        frequencia: estimativa,
        solicitacoes,
        pedidos,
        cobertura: coberturaNecessidade({ necessidadeBase: controla ? est.necessidadeBase : null, unidadeBase: p.unidade_medida, solicitacoes, pedidos }),
      });
    }
    return lista.sort((a, b) => a.produto.nome.localeCompare(b.produto.nome, 'pt-BR'));
  }, [dados, hoje]);

  const semDia = (x) => x.abaixo && !temProgramacao({ diasPreferenciais: x.diasPref, estimativa: x.estimativa });
  const busca = f.busca.trim().toLowerCase();
  const filtrados = itens.filter((x) => {
    if (busca && !x.produto.nome.toLowerCase().includes(busca) && !(x.produto.codigo_g3 || '').toLowerCase().includes(busca)) return false;
    if (f.secaoId !== 'todas' && x.produto.secao_id !== f.secaoId) return false;
    if (f.categoriaId !== 'todas' && x.produto.categoria_id !== f.categoriaId) return false;
    if (f.situacao === 'vencida') return !!x.estimativa?.vencida;
    if (f.situacao === 'semdia') return semDia(x);
    if (f.situacao !== 'todas') return x.est?.situacao === f.situacao;
    return true;
  });

  const marcas = (x, dia) =>
    marcadoresDoDia({
      dia,
      hoje,
      diasPreferenciais: x.diasPref,
      estimativa: x.estimativa,
      solicitacoes: x.solicitacoes,
      pedidos: x.pedidos,
      abaixoMinimo: x.abaixo,
    });

  const kpis = {
    previstos: itens.filter((x) => semana.some((d) => marcas(x, d).some((m) => ['P', 'E', 'E!'].includes(m)))).length,
    abaixo: itens.filter((x) => x.abaixo).length,
    semDia: itens.filter(semDia).length,
    abertos: itens.filter((x) => x.solicitacoes.length || x.pedidos.length).length,
    vencidas: itens.filter((x) => x.estimativa?.vencida).length,
  };

  const doDia = diaSel === 'semdia' ? filtrados.filter(semDia) : filtrados.filter((x) => marcas(x, diaSel).length > 0);

  // Sugestão = necessidade ainda NÃO coberta por solicitação/pedido em aberto
  // (mesma unidade). Coberta: nenhuma sugestão -- incluir mesmo assim é
  // decisão expressa (o modal pede "incluir mesmo assim").
  function sugestao(x) {
    if (!x.est || x.est.necessidadeBase == null) return null;
    const r = x.cobertura?.restante;
    return r != null && r > 0 ? r : x.cobertura?.coberta ? null : x.est.necessidadeBase;
  }

  function textoNecessidade(x) {
    const e = x.est;
    if (!e || e.necessidade == null) return null;
    const unidadeControle = e.ehSaco ? 'sacos' : e.unidade || x.produto.unidade_medida || '';
    const equivalencia = e.necessidadeBase != null && (e.ehSaco || e.fator !== 1) ? `= ${formatarNumero(e.necessidadeBase)} ${x.produto.unidade_medida || ''}` : null;
    return { principal: `${formatarNumero(e.necessidade)} ${unidadeControle}`, equivalencia, semEquivalencia: e.necessidadeBase == null && e.necessidade > 0 };
  }

  function trocarSemana(delta) {
    const novo = somarDias(inicioSemana, delta * 7);
    setInicioSemana(novo);
    setDiaSel(semanaDe(novo).includes(hoje) ? hoje : novo);
  }

  function abrirSolicitacao() {
    const lista = itens.filter((x) => selecionados.has(x.id));
    setModal(
      lista.map((x) => {
        const sug = quantidades[x.id] !== undefined ? Number(String(quantidades[x.id]).replace(',', '.')) || null : sugestao(x);
        return {
          produtoId: x.id,
          nome: x.produto.nome,
          unidadeBase: x.produto.unidade_medida,
          sugestao: sug,
          textoSugestao: x.est?.ehSaco && x.est?.necessidadeBase != null ? `${formatarNumero(x.est.necessidade)} sacos = ${formatarNumero(x.est.necessidadeBase)} ${x.produto.unidade_medida}` : null,
          motivoSemSugestao: x.cobertura?.coberta ? 'necessidade já coberta por solicitação/pedido em aberto' : x.est ? 'sem conversão inequívoca' : 'produto sem controle de estoque',
        };
      })
    );
  }

  const motivos = (x) => {
    const lista = [];
    if (diaSel !== 'semdia') {
      const m = marcas(x, diaSel);
      if (m.includes('P')) lista.push(['P', 'Dia preferencial']);
      if (m.includes('E')) lista.push(['E', 'Estimada pelo histórico']);
      if (m.includes('E!')) lista.push(['E!', `Vencida em ${ddmm(x.estimativa.proxima)} sem compra`]);
    }
    if (x.abaixo) lista.push(['▼', 'Abaixo do mínimo']);
    return lista;
  };

  const colunas = [
    {
      chave: 'produto',
      rotulo: 'Produto',
      mobile: 'titulo',
      minLargura: 150,
      render: (x) => (
        <Link href={{ pathname: `/catalogo/${x.id}`, query: { aba: 'estoque' } }} className={estilos.link}>
          {x.produto.nome}
        </Link>
      ),
    },
    {
      chave: 'unidade',
      rotulo: 'Controle',
      render: (x) => (
        <div className={estilos.empilhado}>
          <span>{x.est?.ehSaco ? `sacos${x.est.sacos?.unico ? ` (${formatarNumero(x.est.sacos.pesoUnico)} kg)` : ''}` : x.est?.unidade || x.produto.unidade_medida || '—'}</span>
          {x.est && !x.est.ehSaco && x.est.fator !== 1 && <span className={estilos.secundario}>= {formatarNumero(x.est.fator)} {x.produto.unidade_medida}</span>}
          <span className={estilos.secundario}>solicitação em {x.produto.unidade_medida || '—'}</span>
        </div>
      ),
    },
    { chave: 'min', rotulo: 'Mín.', alinhar: 'direita', render: (x) => (x.est?.minimo != null ? formatarNumero(x.est.minimo) : <span className={estilos.secundario} title="não informado (diferente de zero)">não inf.</span>) },
    { chave: 'atual', rotulo: 'Atual', alinhar: 'direita', render: (x) => (x.est?.atual != null ? formatarNumero(x.est.atual) : <span className={estilos.secundario} title="não conferido (diferente de zero)">não conf.</span>) },
    {
      chave: 'necessidade',
      rotulo: 'Necessidade',
      alinhar: 'direita',
      render: (x) => {
        const t = textoNecessidade(x);
        if (!t) return <span className={estilos.secundario}>—</span>;
        return (
          <div className={estilos.empilhado}>
            <strong>{t.principal}</strong>
            {t.equivalencia && <span className={estilos.secundario}>{t.equivalencia}</span>}
            {t.semEquivalencia && <span className={estilos.secundario}>sem equivalência confiável</span>}
          </div>
        );
      },
    },
    {
      chave: 'qtd',
      rotulo: 'A solicitar',
      alinhar: 'direita',
      render: (x) => {
        const sug = sugestao(x);
        const c = x.cobertura;
        return (
          <div className={estilos.qtd}>
            <Input
              value={quantidades[x.id] !== undefined ? quantidades[x.id] : sug != null ? String(sug).replace('.', ',') : ''}
              onChange={(e) => setQuantidades((q) => ({ ...q, [x.id]: e.target.value }))}
              placeholder="informar"
              inputMode="decimal"
              aria-label={`Quantidade a solicitar de ${x.produto.nome}`}
            />
            <span className={estilos.secundario}>
              {c?.coberta
                ? `coberta: ${formatarNumero(c.emAberto)} ${x.produto.unidade_medida || ''} em aberto`
                : c?.parcial
                ? `faltam ${formatarNumero(c.restante)} (${formatarNumero(c.emAberto)} em aberto)`
                : sug != null
                ? `sugerida: ${formatarNumero(sug)} ${x.produto.unidade_medida || ''}`
                : 'sem sugestão automática'}
            </span>
          </div>
        );
      },
    },
    {
      chave: 'freq',
      rotulo: 'Frequência',
      render: (x) =>
        x.frequencia?.suficiente ? (
          <span className={estilos.empilhado}>
            <span>{formatarNumero(x.frequencia.frequenciaSemanal, 2)}/semana</span>
            <span className={estilos.secundario}>mediana {formatarNumero(x.frequencia.intervaloMediano, 1)} dias</span>
          </span>
        ) : (
          <span className={estilos.secundario}>{temHistorico ? 'histórico insuficiente' : 'histórico sem acesso'}</span>
        ),
    },
    {
      chave: 'motivo',
      rotulo: 'Motivo',
      minLargura: 140,
      render: (x) => {
        const m = motivos(x);
        if (!m.length) return <span className={estilos.secundario}>acompanhamento (solicitação/pedido)</span>;
        return (
          <div className={estilos.motivos}>
            {m.map(([k, t]) => (
              <span key={k} className={estilos.motivo}>
                <Marcador m={k} /> {t}
              </span>
            ))}
          </div>
        );
      },
    },
    {
      chave: 'abertos',
      rotulo: 'Em aberto',
      render: (x) => (
        <div className={estilos.motivos}>
          {x.solicitacoes.length > 0 && (
            <span>
              <Badge tom="info">Solicitação pendente</Badge>
              <span className={estilos.secundario}> {x.solicitacoes.map((s) => `${formatarNumero(s.quantidade)} ${s.unidade || ''} · ${ddmm(s.data)}`).join(' + ')}</span>
            </span>
          )}
          {x.pedidos.length > 0 && (
            <span>
              <Badge tom="info">Pedido aguardando</Badge>
              <span className={estilos.secundario}> {x.pedidos.map((a) => `${formatarNumero(a.quantidade)} ${a.unidade || ''}${a.previsao ? ` · prev. ${ddmm(a.previsao)}` : ''}`).join(' + ')}</span>
            </span>
          )}
          {x.cobertura?.coberta && <Badge tom="success">cobre a necessidade</Badge>}
          {x.cobertura?.semEquivalencia > 0 && <span className={estilos.secundario}>{x.cobertura.semEquivalencia} em outra unidade (não convertida)</span>}
          {!x.solicitacoes.length && !x.pedidos.length && <span className={estilos.secundario}>—</span>}
        </div>
      ),
    },
  ];

  const selecao = {
    selecionados,
    podeSelecionar: () => true,
    onAlternar: (x) =>
      setSelecionados((s) => {
        const n = new Set(s);
        if (n.has(x.id)) n.delete(x.id);
        else n.add(x.id);
        return n;
      }),
    rotuloLinha: (x) => `Selecionar ${x.produto.nome}`,
    estadoTodos: (() => {
      const n = doDia.filter((x) => selecionados.has(x.id)).length;
      return n === 0 ? 'nenhum' : n === doDia.length ? 'todos' : 'parcial';
    })(),
    onAlternarTodos: () =>
      setSelecionados((s) => {
        const n = new Set(s);
        const todos = doDia.every((x) => n.has(x.id));
        for (const x of doDia) {
          if (todos) n.delete(x.id);
          else n.add(x.id);
        }
        return n;
      }),
  };

  if (erro) return <PaginaPedidos ativo="planejamento" titulo="Planejamento de compras"><Alert tom="danger">{erro}</Alert></PaginaPedidos>;
  if (!dados) return <PaginaPedidos ativo="planejamento" titulo="Planejamento de compras"><p role="status">Carregando planejamento…</p></PaginaPedidos>;

  const tituloLista = diaSel === 'semdia' ? 'Abaixo do mínimo sem dia de compra definido' : `Lista de compras — ${NOMES_DIAS[semana.indexOf(diaSel)] || ''} ${ddmm(diaSel)}${diaSel === hoje ? ' (hoje)' : ''}`;

  return (
    <PaginaPedidos ativo="planejamento" titulo="Planejamento de compras" subtitulo="Apoio às solicitações. Nada é criado, solicitado ou notificado automaticamente.">
      <div className={estilos.kpis}>
        <div className={estilos.kpi} title="Dia preferencial ou estimativa pelo histórico"><span>Previstos na semana</span><strong>{kpis.previstos}</strong></div>
        <div className={estilos.kpi} title="Situação atual do estoque"><span>Abaixo do mínimo</span><strong className={estilos.perigo}>{kpis.abaixo}</strong><small>{kpis.semDia} sem dia definido</small></div>
        <div className={estilos.kpi} title="Solicitação pendente ou pedido aguardando entrega"><span>Solicitados / aguardando</span><strong>{kpis.abertos}</strong></div>
        <div className={estilos.kpi} title="Data estimada já passou sem nova compra"><span>Estimativas vencidas</span><strong className={estilos.aviso}>{kpis.vencidas}</strong></div>
      </div>

      <FilterBar ativos={[f.busca, f.secaoId !== 'todas', f.categoriaId !== 'todas', f.situacao !== 'todas'].filter(Boolean).length} onLimpar={() => filtros.redefinir()}>
        <Field label="Buscar produto">
          <Input value={f.busca} onChange={(e) => filtros.definir('busca', e.target.value)} placeholder="Nome ou código" />
        </Field>
        {dados.contexto.secoes.length > 0 && (
          <Field label="Seção">
            <Select value={f.secaoId} onChange={(e) => filtros.definir('secaoId', e.target.value)}>
              <option value="todas">Todas</option>
              {dados.contexto.secoes.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </Select>
          </Field>
        )}
        {dados.contexto.categorias.length > 0 && (
          <Field label="Categoria">
            <Select value={f.categoriaId} onChange={(e) => filtros.definir('categoriaId', e.target.value)}>
              <option value="todas">Todas</option>
              {dados.contexto.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Situação">
          <Select value={f.situacao} onChange={(e) => filtros.definir('situacao', e.target.value)}>
            <option value="todas">Todas</option>
            <option value="abaixo">Abaixo do mínimo</option>
            <option value="limite">No limite</option>
            <option value="ok">OK</option>
            <option value="semconf">Sem conferência</option>
            <option value="vencida">Estimativa vencida</option>
            <option value="semdia">Sem dia de compra definido</option>
          </Select>
        </Field>
      </FilterBar>

      <section className={estilos.cartao}>
        <div className={estilos.semNav}>
          <div className={estilos.semNavBotoes}>
            <Button tamanho="sm" variante="secondary" onClick={() => trocarSemana(-1)} aria-label="Semana anterior">‹</Button>
            <strong>Semana {ddmm(semana[0])} a {ddmm(semana[6])}</strong>
            <Button tamanho="sm" variante="secondary" onClick={() => trocarSemana(1)} aria-label="Próxima semana">›</Button>
            <Button tamanho="sm" variante="secondary" onClick={() => { setInicioSemana(semanaDe(hoje)[0]); setDiaSel(hoje); }}>Semana atual</Button>
          </div>
          <Button tamanho="sm" variante="secondary" className={estilos.soMobile} onClick={() => setVerMatrizMobile((v) => !v)}>
            {verMatrizMobile ? 'Ocultar semana completa' : 'Ver semana completa'}
          </Button>
        </div>
        <div className={estilos.legenda} aria-label="Legenda">
          {Object.keys(LEGENDA).map((m) => (
            <span key={m}><Marcador m={m} /> {LEGENDA[m].texto}</span>
          ))}
        </div>
        <div className={estilos.diasMobile}>
          {semana.map((d, i) => (
            <button key={d} type="button" className={`${estilos.diaMobile} ${d === hoje ? estilos.hojeBotao : ''} ${diaSel === d ? estilos.selBotao : ''}`} onClick={() => setDiaSel(d)}>
              {NOMES_DIAS[i]} {ddmm(d)}
              <small>{filtrados.filter((x) => marcas(x, d).length).length} produtos{d === hoje ? ' · hoje' : ''}</small>
            </button>
          ))}
          <button type="button" className={`${estilos.diaMobile} ${diaSel === 'semdia' ? estilos.selBotao : ''}`} onClick={() => setDiaSel('semdia')}>
            Sem dia<small>{filtrados.filter(semDia).length} abaixo do mín.</small>
          </button>
        </div>
        <div className={`${estilos.matrizWrap} ${verMatrizMobile ? estilos.matrizVisivel : ''}`}>
          <div className={estilos.tabelaRolagem}>
            <table className={estilos.matriz}>
              <thead>
                <tr>
                  <th className={estilos.colProduto}>Produto</th>
                  <th>Estoque agora</th>
                  {semana.map((d, i) => (
                    <th
                      key={d}
                      tabIndex={0}
                      className={`${estilos.diaCab} ${d === hoje ? estilos.hoje : ''} ${diaSel === d ? estilos.sel : ''}`}
                      onClick={() => setDiaSel(d)}
                      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setDiaSel(d))}
                      aria-pressed={diaSel === d}
                    >
                      {NOMES_DIAS[i]}
                      <small>{ddmm(d)}{d === hoje ? ' · hoje' : ''}</small>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtrados.length === 0 ? (
                  <tr><td colSpan={9} className={estilos.secundario}>Nenhum produto com os filtros atuais.</td></tr>
                ) : (
                  filtrados.map((x) => (
                    <tr key={x.id}>
                      <td className={estilos.colProduto} title={x.produto.nome}>{x.produto.nome}</td>
                      <td>{x.est ? <Badge tom={SITUACOES_ESTOQUE[x.est.situacao]?.tom}>{SITUACOES_ESTOQUE[x.est.situacao]?.rotulo}</Badge> : <span className={estilos.secundario}>não controla</span>}</td>
                      {semana.map((d) => (
                        <td key={d} className={`${estilos.celulaDia} ${d === hoje ? estilos.hoje : ''} ${diaSel === d ? estilos.sel : ''}`} onClick={() => setDiaSel(d)}>
                          {marcas(x, d).map((m) => <Marcador key={m} m={m} />)}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className={estilos.secundario}>
            Clique num dia para atualizar a lista abaixo. “Estoque agora” mostra a situação atual e não cria data de compra: produtos abaixo do mínimo sem dia definido ficam em{' '}
            <button type="button" className={estilos.linkBotao} onClick={() => setDiaSel('semdia')}>Abaixo do mínimo sem dia</button>.
            {!temHistorico && ' Estimativas pelo histórico exigem acesso ao histórico de compras (Produtos).'}
          </p>
        </div>
      </section>

      <section className={estilos.cartao}>
        <div className={estilos.cabecalhoLista}>
          <div>
            <h2>{tituloLista}</h2>
            <p className={estilos.secundario}>{diaSel === 'semdia' ? 'Situação atual do estoque. Nenhuma data é atribuída a estes produtos.' : `${doDia.length} produto(s) relacionados ao dia selecionado`}</p>
          </div>
          {podeSolicitar && (
            <Button disabled={selecionados.size === 0} onClick={abrirSolicitacao}>
              Incluir em solicitação ({selecionados.size})
            </Button>
          )}
        </div>
        {mensagem && <Alert tom={mensagem.tom}>{mensagem.texto}</Alert>}
        {doDia.length === 0 ? (
          <EmptyState>Nada relacionado a este dia com os filtros atuais.</EmptyState>
        ) : (
          <DataTable rotulo={tituloLista} colunas={colunas} linhas={doDia} chaveLinha={(x) => x.id} selecao={selecao} cartoesAte={1100} denso />
        )}
        <p className={estilos.secundario}>
          Um produto aparece uma vez por dia, mesmo com vários motivos. A quantidade sugerida (mínimo − atual) só aparece com conversão inequívoca e é sempre editável. Para incluir outro produto, use a aba Produtos › Estoque (qualquer produto, mesmo acima do mínimo). Dias preferenciais: no cadastro do produto (Estoque) ou em lote na aba Estoque.
        </p>
      </section>

      {modal && (
        <IncluirSolicitacoesModal
          itens={modal}
          onFechar={() => setModal(null)}
          onCriadas={(n) => {
            setModal(null);
            setSelecionados(new Set());
            setMensagem({ tom: 'success', texto: `${n} solicitação(ões) criada(s) — seguem o fluxo atual de Pedidos › Solicitações.` });
            setTick((t) => t + 1);
          }}
        />
      )}
    </PaginaPedidos>
  );
}

export default function PlanejamentoCompras() {
  return (
    <RequireAuth permissao={PERMISSOES.PEDIDOS_SOLICITACOES_VISUALIZAR}>
      <PlanejamentoConteudo />
    </RequireAuth>
  );
}
