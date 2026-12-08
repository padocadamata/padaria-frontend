import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import RequireAuth from '../../components/RequireAuth';
import PaginaPedidos from '../../components/pedidos/PaginaPedidos';
import { GraficoColunas, GraficoLinhas } from '../../components/bi/Graficos';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import DataTable from '../../components/ui/DataTable';
import EmptyState from '../../components/ui/EmptyState';
import Select from '../../components/ui/Select';
import Paginacao, { paginarLista } from '../../components/Paginacao';
import { PERMISSOES } from '../../lib/auth/permissoes';
import { createClient } from '../../lib/supabase/client';
import { useAuth } from '../../hooks/useAuth';
import { useFiltrosPersistidos } from '../../lib/filtros/useFiltrosPersistidos';
import { FILTROS_DASHBOARD_COMPRAS } from '../../lib/filtros/telas';
import { dataLocalHoje } from '../../lib/data/dataLocal';
import { carregarDadosCompras, modalidadeDaLinha } from '../../lib/pedidos/carregarDadosCompras';
import {
  JANELA_PLANEJAMENTO, comprasPorFornecedor, diferencaDias, eventosPorProduto, frequenciaNaJanela, resumoPeriodo, serieDiaSemana, serieSemanal,
  somarDias, variacoesPreco,
} from '../../lib/pedidos/inteligenciaCompras';
import { useOrdenacao } from '../../lib/ordenacao/useOrdenacao';
import { cx } from '../../lib/design/cx';
import bi from '../../components/bi/bi.module.css';
import { formatarPrecoUnidade } from '../../lib/pedidos/indicadoresCompra';
import { formatarDataHistorico } from '../../lib/pedidos/historicoCompras';
import { linhaEstoque } from '../../lib/produtos/estoque';
import { formatarNumero } from '../../lib/produtos/apresentacoes';
import { PALETA_PRODUTOS } from '../../lib/bi/cores';
import estilos from '../../components/pedidos/dashboard.module.css';

const moeda = (v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const moedaCurta = (v) => (Math.abs(v) >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(v)}`);
const DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const TAMANHOS = ['10', '20', '50', '100'];
const ROTULO_MODALIDADE = { pedido_com_entrega: 'com entrega', compra_presencial: 'presencial', manual: 'manual' };

function Variacao({ valor }) {
  if (valor == null) return <span className={estilos.discreto}>—</span>;
  const cls = valor > 0 ? estilos.sobe : valor < 0 ? estilos.desce : '';
  return <span className={cls}>{valor > 0 ? '▲ +' : valor < 0 ? '▼ −' : ''}{formatarNumero(Math.abs(valor), 1)}%</span>;
}

function Kpi({ rotulo, valor, detalhe, tom }) {
  return (
    <div className={estilos.kpi}>
      <span className={estilos.kpiRotulo}>{rotulo}</span>
      <strong className={tom ? estilos[tom] : undefined}>{valor}</strong>
      {detalhe && <small>{detalhe}</small>}
    </div>
  );
}

// Pedidos > Dashboard (inteligência de compras, compras.analisar). Fonte:
// SÓ compras efetivas (produtos_historico_compras); G3 nunca entra. Os
// indicadores "no período" usam o período filtrado; os de "situação atual"
// e o menor preço do histórico NÃO dependem do período (rótulos dizem qual
// é qual). Análise individual: ?produto=<id>, mantendo os mesmos filtros.
function DashboardConteudo() {
  const router = useRouter();
  const { permissoes } = useAuth();
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState('20');
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const ordenacao = useOrdenacao({ inicial: { chave: 'total', direcao: 'desc' }, aoMudar: () => setPagina(1), persistirEm: 'pedidos.dashboard' });
  const filtros = useFiltrosPersistidos('pedidos.dashboard', FILTROS_DASHBOARD_COMPRAS);
  const f = filtros.valores;
  const hoje = dataLocalHoje();
  const produtoAnalise = typeof router.query.produto === 'string' ? router.query.produto : null;

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      const r = await carregarDadosCompras(createClient(), permissoes);
      if (!ativo) return;
      if (r.erro) {
        console.error('Erro ao carregar o Dashboard de compras:', r.erro);
        setErro('Não foi possível carregar os dados de compras agora.');
        return;
      }
      setDados(r);
    }
    if (permissoes) carregar();
    return () => {
      ativo = false;
    };
  }, [permissoes]);

  const periodo = useMemo(() => {
    if (f.periodo === 'personalizado' && f.de && f.ate && f.de <= f.ate) return { de: f.de, ate: f.ate, dias: diferencaDias(f.ate, f.de) + 1 };
    const dias = Number(f.periodo) || 90;
    return { de: somarDias(hoje, -dias + 1), ate: hoje, dias };
  }, [f.periodo, f.de, f.ate, hoje]);

  const produtosPorId = useMemo(() => new Map((dados?.contexto.produtos || []).map((p) => [p.id, p])), [dados]);
  // Todos os fornecedores do histórico (não só os que aparecem nos indicadores).
  const fornecedoresNomes = useMemo(() => {
    const m = new Map();
    for (const [id, f] of dados?.fornecedores || []) m.set(id, `${f.nome}${f.ativo ? '' : ' (inativo)'}`);
    return m;
  }, [dados]);

  // Linhas filtradas por produto/classificação/fornecedor/modalidade (sem período).
  const linhasFiltro = useMemo(() => {
    if (!dados) return [];
    return dados.linhas.filter((l) => {
      const p = produtosPorId.get(l.produto_id);
      if (f.produtoId !== 'todos' && l.produto_id !== f.produtoId) return false;
      if (f.secaoId !== 'todas' && p?.secao_id !== f.secaoId) return false;
      if (f.categoriaId !== 'todas' && p?.categoria_id !== f.categoriaId) return false;
      if (f.fornecedorId !== 'todos' && l.fornecedor_id !== f.fornecedorId) return false;
      if (f.modalidade !== 'todas' && modalidadeDaLinha(l, dados) !== f.modalidade) return false;
      return true;
    });
  }, [dados, produtosPorId, f.produtoId, f.secaoId, f.categoriaId, f.fornecedorId, f.modalidade]);

  const eventos = useMemo(
    () => (dados ? eventosPorProduto(linhasFiltro, { pedidoPorItem: dados.pedidoPorItem, unidadesPorProduto: dados.unidadesPorProduto }) : new Map()),
    [dados, linhasFiltro]
  );

  const porProduto = useMemo(() => {
    const lista = [];
    for (const [produtoId, evs] of eventos) {
      const produto = produtosPorId.get(produtoId);
      if (!produto) continue;
      const freq = frequenciaNaJanela(evs, { hoje: periodo.ate, dias: periodo.dias });
      if (freq.eventos === 0) continue;
      const v = variacoesPreco(evs, { hoje });
      const noPeriodo = evs.filter((e) => e.data >= periodo.de && e.data <= periodo.ate);
      const total = noPeriodo.reduce((acc, e) => acc + e.valor, 0);
      // Quantidade média só das compras com conversão (mesma unidade-base) -- nunca soma unidades diferentes.
      const comparaveis = noPeriodo.filter((e) => e.comparavel && e.quantidadeBase > 0);
      const qtdMedia = comparaveis.length ? comparaveis.reduce((acc, e) => acc + e.quantidadeBase, 0) / comparaveis.length : null;
      lista.push({ id: produtoId, produto, freq, v, total, qtdMedia, ind: dados.indicadores.get(produtoId) });
    }
    return lista;
  }, [eventos, produtosPorId, periodo, hoje, dados]);

  const resumo = useMemo(() => (dados ? resumoPeriodo(linhasFiltro, { de: periodo.de, ate: periodo.ate, pedidoPorItem: dados.pedidoPorItem }) : null), [dados, linhasFiltro, periodo]);
  const atual = useMemo(() => {
    if (!dados) return null;
    const ctx = dados.contexto;
    let abaixo = 0;
    for (const p of ctx.produtos) {
      const reg = ctx.estoquePorProduto.get(p.id);
      if (!reg?.controlar) continue;
      if (linhaEstoque({ produto: p, registro: reg, sacos: ctx.sacosPorProduto.get(p.id) || null }).situacao === 'abaixo') abaixo += 1;
    }
    let pendentes = 0;
    for (const lista of ctx.pendentesPorProduto.values()) pendentes += lista.length;
    const pedidos = new Set();
    for (const lista of ctx.aguardandoPorProduto.values()) for (const a of lista) pedidos.add(a.pedidoId);
    let previstos = 0;
    let vencidas = 0;
    const todos = eventosPorProduto(dados.linhas, { pedidoPorItem: dados.pedidoPorItem, unidadesPorProduto: dados.unidadesPorProduto });
    const ate7 = somarDias(hoje, 7);
    for (const evs of todos.values()) {
      const fr = frequenciaNaJanela(evs, { hoje, dias: JANELA_PLANEJAMENTO });
      if (fr.vencida) vencidas += 1;
      else if (fr.proxima && fr.proxima >= hoje && fr.proxima <= ate7) previstos += 1;
    }
    return { abaixo, pendentes, pedidos: pedidos.size, previstos, vencidas, comAcessoEstoque: ctx.estoquePorProduto.size > 0 || ctx.produtos.length === 0 };
  }, [dados, hoje]);

  const aumentos = porProduto.filter((x) => x.v.variacaoAnterior > 0 && x.v.ultimaDataComparavel >= periodo.de).length;

  function definir(campo, valor) {
    filtros.definir(campo, valor);
    setPagina(1);
  }

  const fornecedoresOpcoes = useMemo(() => {
    const comCompra = new Set((dados?.linhas || []).map((l) => l.fornecedor_id));
    return Array.from(fornecedoresNomes.entries()).filter(([id]) => comCompra.has(id)).sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'pt-BR'));
  }, [fornecedoresNomes, dados]);
  const produtosComCompra = useMemo(() => (dados ? dados.contexto.produtos.filter((p) => dados.indicadores.has(p.id)) : []), [dados]);

  // Filtros no padrão do BI de vendas (campos compactos, rótulo em cima; no
  // celular, botão "Filtros" com o resumo).
  const qtdFiltros = [f.periodo !== '90', f.produtoId !== 'todos', f.secaoId !== 'todas', f.categoriaId !== 'todas', f.fornecedorId !== 'todos', f.modalidade !== 'todas'].filter(Boolean).length;
  const filtrosUi = dados && (
    <section className={cx(bi.filtros, estilos.filtrosCompras, filtrosAbertos && bi.filtrosAbertos)} aria-label="Filtros do Dashboard de compras">
      <button className={cx(bi.btn, bi.soMobile)} type="button" aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos((a) => !a)}>
        Filtros {qtdFiltros ? `(${qtdFiltros})` : ''} {filtrosAbertos ? '▴' : '▾'}
      </button>
      <span className={cx(bi.soMobile, bi.resumoFiltros)}>
        {formatarDataHistorico(periodo.de)} a {formatarDataHistorico(periodo.ate)}
      </span>
      <div className={bi.campo}>
        <span className={bi.rot}>Período</span>
        <div className={bi.chips} role="group" aria-label="Período">
          {['30', '60', '90', '180'].map((d) => (
            <button key={d} type="button" className={bi.chip} aria-pressed={f.periodo === d} onClick={() => definir('periodo', d)}>
              {d} d
            </button>
          ))}
          <button type="button" className={bi.chip} aria-pressed={f.periodo === 'personalizado'} onClick={() => definir('periodo', 'personalizado')}>
            Personalizado
          </button>
        </div>
      </div>
      {f.periodo === 'personalizado' && (
        <div className={bi.campo}>
          <span className={bi.rot}>De / até</span>
          <span className={bi.datas}>
            <input type="date" className={cx(bi.controle, bi.controleData)} aria-label="De" value={f.de} onChange={(e) => definir('de', e.target.value)} />
            <input type="date" className={cx(bi.controle, bi.controleData)} aria-label="Até" value={f.ate} onChange={(e) => definir('ate', e.target.value)} />
          </span>
        </div>
      )}
      <div className={bi.campo}>
        <label className={bi.rot} htmlFor="dc-produto">Produto</label>
        <select id="dc-produto" className={cx(bi.controle, estilos.controleLargo)} value={f.produtoId} onChange={(e) => definir('produtoId', e.target.value)}>
          <option value="todos">Todos</option>
          {produtosComCompra.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
      </div>
      {dados.contexto.secoes.length > 0 && (
        <div className={bi.campo}>
          <label className={bi.rot} htmlFor="dc-secao">Seção</label>
          <select id="dc-secao" className={bi.controle} value={f.secaoId} onChange={(e) => definir('secaoId', e.target.value)}>
            <option value="todas">Todas</option>
            {dados.contexto.secoes.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </div>
      )}
      {dados.contexto.categorias.length > 0 && (
        <div className={bi.campo}>
          <label className={bi.rot} htmlFor="dc-categoria">Categoria</label>
          <select id="dc-categoria" className={bi.controle} value={f.categoriaId} onChange={(e) => definir('categoriaId', e.target.value)}>
            <option value="todas">Todas</option>
            {dados.contexto.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
      )}
      <div className={bi.campo}>
        <label className={bi.rot} htmlFor="dc-fornecedor">Fornecedor</label>
        <select id="dc-fornecedor" className={cx(bi.controle, estilos.controleLargo)} value={f.fornecedorId} onChange={(e) => definir('fornecedorId', e.target.value)}>
          <option value="todos">Todos</option>
          {fornecedoresOpcoes.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
        </select>
      </div>
      <div className={bi.campo}>
        <label className={bi.rot} htmlFor="dc-modalidade">Modalidade</label>
        <select id="dc-modalidade" className={bi.controle} value={f.modalidade} onChange={(e) => definir('modalidade', e.target.value)}>
          <option value="todas">Todas</option>
          <option value="pedido_com_entrega">Com entrega</option>
          <option value="compra_presencial">Presencial</option>
          <option value="manual">Lançamento manual</option>
        </select>
      </div>
      {qtdFiltros > 0 && (
        <div className={bi.campo}>
          <span className={bi.rot} aria-hidden="true">&nbsp;</span>
          <button type="button" className={bi.btn} onClick={() => filtros.redefinir()}>Limpar ({qtdFiltros})</button>
        </div>
      )}
    </section>
  );

  if (erro) return <PaginaPedidos ativo="dashboard" titulo="Dashboard de compras"><Alert tom="danger">{erro}</Alert></PaginaPedidos>;
  if (!dados) return <PaginaPedidos ativo="dashboard" titulo="Dashboard de compras"><p role="status">Carregando compras…</p></PaginaPedidos>;

  if (produtoAnalise) {
    return (
      <PaginaPedidos
        ativo="dashboard"
        titulo={produtosPorId.get(produtoAnalise)?.nome || 'Produto'}
        subtitulo={`Análise de compras · unidade-base: ${produtosPorId.get(produtoAnalise)?.unidade_medida || '—'} · filtros do Dashboard mantidos`}
        acoes={<Button variante="secondary" onClick={() => router.push('/pedidos/dashboard')}>← Dashboard (mesmos filtros)</Button>}
      >
        {filtrosUi}
        <AnaliseProduto produtoId={produtoAnalise} dados={dados} eventos={eventos.get(produtoAnalise) || []} linhas={linhasFiltro.filter((l) => l.produto_id === produtoAnalise)} periodo={periodo} hoje={hoje} produto={produtosPorId.get(produtoAnalise)} />
      </PaginaPedidos>
    );
  }

  const semana = serieSemanal(linhasFiltro, { de: periodo.de, ate: periodo.ate, pedidoPorItem: dados.pedidoPorItem }).map((x, i) => ({ indice: i, rotulo: formatarDataHistorico(x.semana).slice(0, 5), valor: x.valor, eventos: x.eventos }));
  const dow = serieDiaSemana(linhasFiltro, { de: periodo.de, ate: periodo.ate, pedidoPorItem: dados.pedidoPorItem }).map((x) => ({ rotulo: DIAS[x.dia - 1], eventos: x.eventos }));
  const porFornecedor = comprasPorFornecedor(linhasFiltro, { de: periodo.de, ate: periodo.ate, pedidoPorItem: dados.pedidoPorItem });
  const filtroTexto = [
    f.fornecedorId !== 'todos' && fornecedoresNomes.get(f.fornecedorId),
    f.modalidade !== 'todas' && ROTULO_MODALIDADE[f.modalidade],
  ].filter(Boolean).join(' · ');

  const fornecedorData = (r) => (r ? `${r.fornecedor || '—'} · ${formatarDataHistorico(r.data)}` : null);
  const colunas = [
    {
      chave: 'produto',
      rotulo: 'Produto',
      mobile: 'titulo',
      minLargura: 140,
      ordenavel: { valor: (x) => x.produto.nome },
      render: (x) => (
        <Link href={{ pathname: '/pedidos/dashboard', query: { produto: x.id } }} className={estilos.link}>
          {x.produto.nome}
        </Link>
      ),
    },
    {
      chave: 'total',
      rotulo: 'Total',
      alinhar: 'direita',
      ajuda: 'Valor comprado no período filtrado',
      ordenavel: { tipo: 'numero', valor: (x) => x.total },
      render: (x) => moeda(x.total),
    },
    {
      chave: 'eventos',
      rotulo: 'Compras',
      alinhar: 'direita',
      ajuda: 'Compras por produto (eventos): 1 por produto em cada pedido + 1 por lançamento manual',
      ordenavel: { tipo: 'numero', valor: (x) => x.freq.eventos },
      render: (x) => (
        <div className={estilos.empilhado}>
          {x.freq.eventos}
          <span className={estilos.discreto}>{formatarNumero(x.freq.frequenciaSemanal, 2)}/sem.</span>
        </div>
      ),
    },
    {
      chave: 'qtd',
      rotulo: 'Qtd. média',
      alinhar: 'direita',
      ajuda: 'Quantidade média por compra, na unidade-base (só compras com conversão)',
      ordenavel: { tipo: 'numero', valor: (x) => x.qtdMedia },
      render: (x) => (x.qtdMedia != null ? `${formatarNumero(x.qtdMedia)} ${x.produto.unidade_medida || ''}` : '—'),
    },
    {
      chave: 'intervalo',
      rotulo: 'Intervalo',
      ajuda: 'Intervalo mediano entre compras no período; próxima = última compra + intervalo',
      ordenavel: { tipo: 'data', valor: (x) => x.freq.ultima },
      render: (x) => (
        <div className={estilos.empilhado}>
          <span>{x.freq.intervaloMediano != null ? `${formatarNumero(x.freq.intervaloMediano, 1)} dias` : '—'}</span>
          {!x.freq.suficiente ? (
            <span className={estilos.discreto}>histórico insuficiente</span>
          ) : x.freq.vencida ? (
            <Badge tom="warning">vencida ({formatarDataHistorico(x.freq.proxima).slice(0, 5)})</Badge>
          ) : (
            <span className={estilos.discreto}>próx. {formatarDataHistorico(x.freq.proxima)}</span>
          )}
          <span className={estilos.discreto}>últ. {formatarDataHistorico(x.freq.ultima)}</span>
        </div>
      ),
    },
    {
      chave: 'preco',
      rotulo: 'Últ. comparável',
      alinhar: 'direita',
      ajuda: 'Último preço por unidade-base com conversão confiável (histórico completo)',
      ordenavel: { tipo: 'numero', valor: (x) => x.ind?.ultimoComparavel?.precoBase },
      render: (x) => (
        <div className={estilos.empilhado}>
          {x.ind?.ultimoComparavel ? <strong>{formatarPrecoUnidade(x.ind.ultimoComparavel.precoBase, x.produto.unidade_medida)}</strong> : '—'}
          {x.ind?.ultimoComparavel && <span className={estilos.discreto}>{fornecedorData(x.ind.ultimoComparavel)}</span>}
        </div>
      ),
    },
    {
      chave: 'menor',
      rotulo: 'Menor (histórico)',
      alinhar: 'direita',
      ajuda: 'Menor preço comparável de TODO o histórico (não depende do período)',
      ordenavel: { tipo: 'numero', valor: (x) => x.ind?.menorHistorico?.precoBase },
      render: (x) => (
        <div className={estilos.empilhado}>
          {x.ind?.menorHistorico ? <strong className={estilos.menor}>{formatarPrecoUnidade(x.ind.menorHistorico.precoBase, x.produto.unidade_medida)}</strong> : '—'}
          {x.ind?.menorHistorico && <span className={estilos.discreto}>{fornecedorData(x.ind.menorHistorico)}</span>}
        </div>
      ),
    },
    {
      chave: 'var',
      rotulo: 'Variação',
      alinhar: 'direita',
      ajuda: 'Último preço comparável vs o anterior, e vs a média ponderada dos últimos 90 dias (janela fixa a partir de hoje)',
      ordenavel: { tipo: 'numero', valor: (x) => x.v.variacaoAnterior },
      render: (x) => (
        <div className={estilos.empilhado}>
          <span><span className={estilos.discreto}>anterior </span><Variacao valor={x.v.variacaoAnterior} /></span>
          <span><span className={estilos.discreto}>90 d </span><Variacao valor={x.v.variacaoMedia90} /></span>
        </div>
      ),
    },
  ];
  const ordenadas = ordenacao.ordenar(porProduto, colunas);
  const paginacao = paginarLista(ordenadas, pagina, Number(porPagina) || 20);

  return (
    <PaginaPedidos ativo="dashboard" titulo="Dashboard de compras" subtitulo="Com base nas compras efetivamente registradas: entregas recebidas, compras presenciais e lançamentos manuais.">
      {filtrosUi}
      <p className={estilos.grupo}>
        <Badge>No período · {formatarDataHistorico(periodo.de)} a {formatarDataHistorico(periodo.ate)} ({periodo.dias} dias){filtroTexto ? ` · ${filtroTexto}` : ''}</Badge>
      </p>
      <div className={estilos.kpis}>
        <Kpi rotulo="Total em compras" valor={moeda(resumo.valor)} />
        <Kpi rotulo="Pedidos e compras presenciais" valor={resumo.pedidos} detalhe={resumo.manuais ? `+ ${resumo.manuais} lançamento(s) manual(is)` : null} />
        <Kpi rotulo="Compras por produto (eventos)" valor={resumo.eventos} detalhe="1 por produto em cada pedido" />
        <Kpi rotulo="Produtos com aumento de preço" valor={aumentos} detalhe="último comparável vs anterior" tom="perigo" />
      </div>
      <p className={estilos.grupo}><Badge tom="info">Situação atual</Badge></p>
      <div className={estilos.kpis}>
        <Kpi rotulo="Abaixo do mínimo" valor={atual.abaixo} tom="perigo" detalhe={atual.comAcessoEstoque ? null : 'sem acesso ao estoque'} />
        <Kpi rotulo="Solicitações pendentes" valor={dados.contexto.podeVerPendentes ? atual.pendentes : '—'} />
        <Kpi rotulo="Pedidos aguardando entrega" valor={dados.contexto.podeVerAguardando ? atual.pedidos : '—'} />
        <Kpi rotulo="Produtos previstos para compra (próx. 7 dias)" valor={atual.previstos} detalhe={`${atual.vencidas} estimativa(s) vencida(s)`} />
      </div>
      <div className={estilos.graficos}>
        <section className={estilos.cartao}>
          <h2>Compras por semana (valor)</h2>
          {semana.length ? (
            <GraficoColunas dados={semana} series={[{ chave: 'valor', nome: 'Valor', cor: PALETA_PRODUTOS[0] }]} formatoEixo={moedaCurta} formatoValor={moeda} titulo={(d) => `Semana de ${d.rotulo}`} rotuloAcessivel="Valor comprado por semana" />
          ) : <EmptyState>Sem compras no período.</EmptyState>}
        </section>
        <section className={estilos.cartao}>
          <h2>Compras por dia da semana (eventos)</h2>
          <GraficoColunas dados={dow} series={[{ chave: 'eventos', nome: 'Eventos', cor: PALETA_PRODUTOS[1] }]} formatoEixo={(v) => v} formatoValor={(v) => v} titulo={(d) => d.rotulo} rotuloAcessivel="Compras por produto (eventos) por dia da semana" />
        </section>
        <section className={estilos.cartao}>
          <h2>Compras por fornecedor (período)</h2>
          {porFornecedor.length ? (
            <ol className={estilos.ranking}>
              {porFornecedor.slice(0, 8).map((x) => (
                <li key={x.fornecedorId || 'sem'}>
                  <span className={estilos.rankingNome} title={fornecedoresNomes.get(x.fornecedorId) || ''}>{fornecedoresNomes.get(x.fornecedorId) || 'Fornecedor não identificado'}</span>
                  <strong className={estilos.rankingValor}>{moeda(x.valor)}</strong>
                  <span className={estilos.rankingBarra} aria-hidden="true"><span style={{ width: `${x.participacao || 0}%` }} /></span>
                  <span className={estilos.rankingDetalhe}>{formatarNumero(x.participacao, 1)}% · {x.compras} compra(s) · {x.produtos} produto(s)</span>
                </li>
              ))}
              {porFornecedor.length > 8 && <li className={estilos.discreto}>+ {porFornecedor.length - 8} fornecedor(es) — use o filtro Fornecedor.</li>}
            </ol>
          ) : <EmptyState>Sem compras no período.</EmptyState>}
        </section>
      </div>
      <section className={estilos.cartao}>
        <div className={estilos.cabecalhoTabela}>
          <h2>Produtos — frequência e preços</h2>
          <span className={estilos.discreto}>Clique no produto para a análise detalhada (evolução de preços e quantidades, comparação entre fornecedores). Clique nos títulos para ordenar.</span>
        </div>
        <p className={estilos.legendaTabela}>
          <Badge>Período</Badge> Total, Compras, Qtd. média e Intervalo · <Badge tom="info">Histórico completo</Badge> Últ. comparável e Menor · <Badge tom="neutral">Janela fixa</Badge> variação 90 d
        </p>
        {ordenadas.length === 0 ? (
          <EmptyState>Nenhuma compra com estes filtros.</EmptyState>
        ) : (
          <>
            <DataTable rotulo="Produtos comprados" colunas={colunas} linhas={paginacao.itens} chaveLinha={(x) => x.id} ordenacao={ordenacao.props} cartoesAte={900} denso />
            <div className={estilos.rodapeTabela}>
              <label className={estilos.discreto}>
                Por página{' '}
                <Select value={porPagina} onChange={(e) => { setPorPagina(e.target.value); setPagina(1); }} aria-label="Produtos por página">
                  {TAMANHOS.map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
              </label>
              <Paginacao paginaAtual={paginacao.paginaAtual} totalPaginas={paginacao.totalPaginas} onMudarPagina={setPagina} />
            </div>
          </>
        )}
        <details className={estilos.entenda}>
          <summary>Entenda os indicadores</summary>
          <ul className={estilos.notas}>
            <li><strong>Período</strong> (filtro): Total, Compras, Qtd. média, frequência e intervalo. <strong>Histórico completo</strong>: Último comparável e Menor do histórico. <strong>Janela fixa</strong>: variação vs média dos últimos 90 dias (a partir de hoje).</li>
            <li><strong>Compras por produto (eventos)</strong> = 1 por produto em cada pedido ou compra presencial (linhas repetidas somadas) + 1 por lançamento manual. <strong>Pedidos</strong> contam a compra inteira, com todos os produtos.</li>
            <li><strong>Frequência média semanal</strong> = datas com compra no período ÷ semanas do período. <strong>Intervalo mediano</strong> = mediana dos dias entre compras consecutivas no período. Com menos de 3 datas distintas: “histórico insuficiente”.</li>
            <li><strong>Variação anterior</strong> = último preço por unidade-base ÷ preço da compra comparável anterior − 1. <strong>90 d</strong> = último preço ÷ (total gasto ÷ quantidade na unidade-base dos últimos 90 dias) − 1.</li>
            <li><strong>Menor do histórico</strong> = menor preço comparável de todas as compras. Preços só se comparam na mesma unidade-base ou com conversão registrada; compras ambíguas ou sem conversão ficam fora. <strong>Qtd. média</strong> nunca soma unidades diferentes. Preço de venda do G3 nunca é usado.</li>
          </ul>
        </details>
      </section>
    </PaginaPedidos>
  );
}

function AnaliseProduto({ produtoId, dados, eventos, linhas, periodo, hoje, produto }) {
  const freq = frequenciaNaJanela(eventos, { hoje: periodo.ate, dias: periodo.dias });
  const v = variacoesPreco(eventos, { hoje });
  const ind = dados.indicadores.get(produtoId);
  const unidade = produto?.unidade_medida || '';
  const reg = dados.contexto.estoquePorProduto.get(produtoId);
  const est = produto ? linhaEstoque({ produto, registro: reg || null, sacos: dados.contexto.sacosPorProduto.get(produtoId) || null }) : null;
  const naJanela = eventos.filter((e) => e.data >= periodo.de && e.data <= periodo.ate);
  const pedidos = new Set(naJanela.filter((e) => e.chave.startsWith('p:')).map((e) => e.chave)).size;
  const qtdMedia = naJanela.filter((e) => e.comparavel).length ? naJanela.filter((e) => e.comparavel).reduce((s, e) => s + e.quantidadeBase, 0) / naJanela.filter((e) => e.comparavel).length : null;

  const fornecedores = Array.from(new Set(linhas.map((l) => l.fornecedor_id)));
  const nomeF = (id) => {
    for (const r of [ind?.ultimaCompra, ind?.ultimoComparavel, ind?.menorHistorico]) if (r?.fornecedorId === id && r.fornecedor) return r.fornecedor;
    return 'Fornecedor';
  };
  const serieQtd = naJanela.filter((e) => e.comparavel).map((e, i) => ({ indice: i, rotulo: formatarDataHistorico(e.data).slice(0, 5), qtd: Math.round(e.quantidadeBase * 1000) / 1000 }));
  const datas = Array.from(new Set(naJanela.map((e) => e.data))).sort();
  const seriePreco = datas.map((d, i) => {
    const ponto = { indice: i, rotulo: formatarDataHistorico(d).slice(0, 5) };
    for (const fid of fornecedores) {
      const ev = naJanela.find((e) => e.data === d && e.precoBase != null && e.fornecedores.has(fid));
      ponto[fid] = ev ? Math.round(ev.precoBase * 10000) / 10000 : null;
    }
    return ponto;
  });
  const comparacao = fornecedores.map((fid) => {
    const evs = naJanela.filter((e) => e.fornecedores.has(fid));
    const precos = evs.map((e) => e.precoBase).filter((p) => p != null);
    const valor = evs.filter((e) => e.precoBase != null).reduce((s, e) => s + e.valor, 0);
    const qtd = evs.filter((e) => e.precoBase != null).reduce((s, e) => s + e.quantidadeBase, 0);
    return { fid, nome: nomeF(fid), compras: evs.length, ultimo: precos[precos.length - 1] ?? null, menor: precos.length ? Math.min(...precos) : null, medio: qtd ? valor / qtd : null };
  });

  return (
    <>
      <p className={estilos.grupo}><Badge>No período filtrado · {formatarDataHistorico(periodo.de)} a {formatarDataHistorico(periodo.ate)}</Badge></p>
      <div className={estilos.kpis}>
        <Kpi rotulo="Frequência média semanal" valor={formatarNumero(freq.frequenciaSemanal, 2)} detalhe={`${freq.datasDistintas} datas com compra ÷ ${formatarNumero(periodo.dias / 7, 1)} semanas`} />
        <Kpi rotulo="Intervalo mediano" valor={freq.intervaloMediano != null ? `${formatarNumero(freq.intervaloMediano, 1)} dias` : '—'} detalhe={freq.suficiente ? 'entre compras consecutivas' : 'histórico insuficiente (< 3 datas)'} />
        <Kpi rotulo="Eventos / pedidos" valor={`${freq.eventos} / ${pedidos}`} detalhe={`${freq.eventos - pedidos} lançamento(s) manual(is)`} />
        <Kpi rotulo="Qtd. média por compra" valor={qtdMedia != null ? `${formatarNumero(qtdMedia)} ${unidade}` : '—'} />
        <Kpi rotulo="Último vs anterior" valor={<Variacao valor={v.variacaoAnterior} />} detalhe={v.ultimoPrecoBase != null ? `${formatarPrecoUnidade(v.ultimoPrecoBase, unidade)} vs ${v.anteriorPrecoBase != null ? formatarPrecoUnidade(v.anteriorPrecoBase, unidade) : '—'}` : null} />
        <Kpi rotulo="Último vs média 90 d" valor={<Variacao valor={v.variacaoMedia90} />} detalhe={v.media90 != null ? `média ponderada ${formatarPrecoUnidade(v.media90, unidade)}` : null} />
      </div>
      <p className={estilos.grupo}><Badge tom="info">Situação atual · histórico completo</Badge></p>
      <div className={estilos.kpis}>
        <Kpi rotulo="Última compra" valor={ind?.ultimaCompra ? formatarDataHistorico(ind.ultimaCompra.data) : '—'} detalhe={ind?.ultimaCompra ? `${ind.ultimaCompra.fornecedor || '—'}${ind.ultimaCompra.precoBase == null ? ' · sem conversão' : ''}` : null} />
        <Kpi rotulo="Próxima estimada" valor={freq.proxima ? formatarDataHistorico(freq.proxima) : '—'} detalhe={freq.vencida ? 'vencida — sem nova compra' : 'última + intervalo mediano'} />
        <Kpi rotulo="Menor preço do histórico" valor={ind?.menorHistorico ? formatarPrecoUnidade(ind.menorHistorico.precoBase, unidade) : '—'} detalhe={ind?.menorHistorico ? `${ind.menorHistorico.fornecedor || '—'} · ${formatarDataHistorico(ind.menorHistorico.data)}` : null} />
        <Kpi rotulo="Estoque" valor={est?.atual != null ? `${formatarNumero(est.atual)} ${est.ehSaco ? 'sacos' : est.unidade}` : '—'} detalhe={est?.minimo != null ? `mínimo ${formatarNumero(est.minimo)}` : 'sem configuração ou sem acesso'} />
      </div>
      <div className={estilos.graficos}>
        <section className={estilos.cartao}>
          <h2>Quantidade por compra ({unidade})</h2>
          {serieQtd.length ? <GraficoLinhas dados={serieQtd} series={[{ chave: 'qtd', nome: 'Quantidade', cor: PALETA_PRODUTOS[0] }]} formatoEixo={(x) => formatarNumero(x)} formatoValor={(x) => `${formatarNumero(x)} ${unidade}`} titulo={(d) => d.rotulo} rotuloAcessivel="Quantidade por compra" /> : <EmptyState>Sem compras comparáveis no período.</EmptyState>}
        </section>
        <section className={estilos.cartao}>
          <h2>Preço por {unidade || 'unidade-base'}, por fornecedor</h2>
          {seriePreco.length ? (
            <GraficoLinhas dados={seriePreco} series={fornecedores.map((fid, i) => ({ chave: fid, nome: nomeF(fid), cor: PALETA_PRODUTOS[i % PALETA_PRODUTOS.length] }))} formatoEixo={(x) => moeda(x)} formatoValor={(x) => formatarPrecoUnidade(x, unidade)} titulo={(d) => d.rotulo} rotuloAcessivel="Preço por fornecedor" />
          ) : <EmptyState>Sem compras comparáveis no período.</EmptyState>}
        </section>
      </div>
      <section className={estilos.cartao}>
        <h2>Comparação entre fornecedores (período)</h2>
        <DataTable
          rotulo="Comparação entre fornecedores"
          colunas={[
            { chave: 'nome', rotulo: 'Fornecedor', mobile: 'titulo' },
            { chave: 'compras', rotulo: 'Eventos', alinhar: 'direita' },
            { chave: 'ultimo', rotulo: 'Último', alinhar: 'direita', render: (x) => formatarPrecoUnidade(x.ultimo, unidade) || '—' },
            { chave: 'menor', rotulo: 'Menor', alinhar: 'direita', render: (x) => formatarPrecoUnidade(x.menor, unidade) || '—' },
            { chave: 'medio', rotulo: 'Médio (ponderado)', alinhar: 'direita', render: (x) => formatarPrecoUnidade(x.medio, unidade) || '—' },
          ]}
          linhas={comparacao}
          chaveLinha={(x) => x.fid}
          cartoesAte={700}
        />
        {ind && (ind.comprasSemConversao > 0 || ind.comprasOutraUnidade > 0 || ind.comprasInconsistentes > 0) && (
          <p className={estilos.discreto}>Fora das comparações: {ind.comprasSemConversao} compra(s) sem conversão, {ind.comprasOutraUnidade} em outra unidade-base e {ind.comprasInconsistentes || 0} ambígua(s).</p>
        )}
      </section>
    </>
  );
}

export default function DashboardCompras() {
  return (
    <RequireAuth permissao={PERMISSOES.COMPRAS_ANALISAR}>
      <DashboardConteudo />
    </RequireAuth>
  );
}

