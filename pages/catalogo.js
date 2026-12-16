import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import RequireAuth from '../components/RequireAuth';
import { validar as validarProduto, montarPayload as montarPayloadProduto, mensagemErro as mensagemErroProduto, mensagemErroProducao } from '../components/catalogo/DadosProdutoForm';
import ConfirmarAcaoModal from '../components/admin/ConfirmarAcaoModal';
import PaginaProdutos from '../components/produtos/PaginaProdutos';
import AcoesLinha from '../components/ui/AcoesLinha';
import Alert from '../components/ui/Alert';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import DataTable from '../components/ui/DataTable';
import EmptyState from '../components/ui/EmptyState';
import Field from '../components/ui/Field';
import FilterBar from '../components/ui/FilterBar';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import Paginacao, { paginarLista } from '../components/Paginacao';
import estilos from '../components/catalogo/catalogo.module.css';
import { PERMISSOES, hasPermissao } from '../lib/auth/permissoes';
import { createClient } from '../lib/supabase/client';
import { useOrdenacao } from '../lib/ordenacao/useOrdenacao';
import { useFiltrosPersistidos, useSanearFiltros } from '../lib/filtros/useFiltrosPersistidos';
import { FILTROS_CATALOGO, regrasSaneamentoCatalogo } from '../lib/filtros/telas';
import { ordenarOpcoes } from '../lib/ordenacao/opcoes';
import { buscarIndicadoresCompra, formatarPrecoUnidade } from '../lib/pedidos/indicadoresCompra';
import { formatarDataHistorico } from '../lib/pedidos/historicoCompras';
import { UNIDADES_BASE, situacaoUnidadeBase } from '../lib/produtos/apresentacoes';
import { useAuth } from '../hooks/useAuth';
import EditarProdutosLoteModal from '../components/produtos/EditarProdutosLoteModal';
import estilosLote from '../components/produtos/edicaoLote.module.css';
import { alcanceSelecao, CAMPOS_LOTE } from '../lib/produtos/edicaoLote';

const AJUDA_MENOR_PRECO = 'Menor preço comparável de todo o histórico de compras (na unidade-base atual), com fornecedor e data';
const TAMANHOS_PAGINA = ['10', '20', '50', '100'];

// Lote pequeno e conservador de propósito: fica bem abaixo do db-max-rows
// padrão do PostgREST/Supabase (tipicamente 1000) mesmo em configurações
// mais restritivas do projeto, reduzindo o risco de um único lote já vir
// truncado. Isso não torna o frontend absolutamente independente do
// db-max-rows -- se o projeto algum dia configurar um limite abaixo de
// 100, o problema volta a existir -- só reduz bastante a chance de isso
// acontecer sem aviso, sem depender de conhecer o valor exato configurado.
const TAMANHO_LOTE = 100;
// Segurança contra loop infinito: 1000 lotes de 100 cobre até 100.000
// produtos, bem acima de qualquer crescimento razoável do catálogo. Se
// esse teto for atingido, para de buscar em vez de rodar para sempre.
const MAX_LOTES = 1000;

// Busca TODOS os produtos que atendem ao filtro, em lotes sucessivos via
// .range(), em vez de uma única consulta (hoje 396 produtos passam numa
// única página de 500, mas o catálogo não pode voltar a depender disso
// silenciosamente se crescer). Ordena por nome + id (desempate estável):
// há nomes duplicados reais no catálogo hoje (ex. "OVO BRANCO" x2), e sem
// um desempate determinístico a paginação por .range() poderia pular ou
// repetir uma linha entre dois lotes quando o Postgres ordenasse o
// empate de forma diferente a cada consulta. A ordenação de EXIBIÇÃO
// (cabeçalho clicável) é uma etapa client-side separada, aplicada depois
// que o conjunto completo já foi carregado — nunca sobre um lote isolado.
//
// secao_id/categoria_id (migration 0028) -- NUNCA mais secao/categoria
// (texto legado): esta página só lê/exibe/filtra/ordena pelas
// classificações estruturadas. O nome exibido vem do estado
// secoes/categorias carregado à parte (catalogo_secoes/catalogo_categorias),
// resolvido via Map -- não via join no Supabase -- assim um rename feito
// no modal "Gerenciar classificações" atualiza a tabela inteira
// automaticamente (o Map é recalculado a cada render), sem precisar
// re-buscar produtos.
async function buscarTodosProdutos(supabase, filtroStatus) {
  const registros = [];
  let inicio = 0;

  for (let lote = 0; lote < MAX_LOTES; lote++) {
    let consulta = supabase
      .from('produtos')
      .select('id, nome, codigo_g3, codigo_barras, secao_id, categoria_id, unidade_medida, ativo')
      .order('nome', { ascending: true })
      .order('id', { ascending: true })
      .range(inicio, inicio + TAMANHO_LOTE - 1);

    if (filtroStatus === 'ativos') {
      consulta = consulta.eq('ativo', true);
    } else if (filtroStatus === 'inativos') {
      consulta = consulta.eq('ativo', false);
    }

    const { data, error } = await consulta;

    if (error) {
      throw error;
    }

    const paginaAtual = data || [];
    registros.push(...paginaAtual);

    if (paginaAtual.length < TAMANHO_LOTE) {
      // Lote incompleto -- não há mais registros a buscar.
      break;
    }

    inicio += TAMANHO_LOTE;
  }

  return registros;
}

function BadgeStatus({ ativo }) {
  return <Badge tom={ativo ? 'success' : 'neutral'}>{ativo ? 'Ativo' : 'Inativo'}</Badge>;
}

// Só indicador -- nunca um toggle. Ativação/desativação de Produto de
// Produção acontece exclusivamente em DadosProdutoForm (dentro de
// /catalogo/[id]), nunca aqui -- ver decisão da rodada de unificação
// Catálogo x Produção (não criar uma terceira rota de escrita).
// Compacto: o selo só aparece para quem ESTÁ em Produção; fora dela, um
// traço discreto (mesma regra producaoAtiva de antes, só a apresentação mudou).
function BadgeProducao({ ativo }) {
  if (ativo) return <Badge tom="info">Em produção</Badge>;
  return (
    <span className={estilos.discreto} title="Fora de Produção" aria-label="Fora de Produção">
      —
    </span>
  );
}

// Célula "Menor preço" -- somente leitura (inclusive em edição), regra
// ÚNICA de lib/pedidos/indicadoresCompra.js: menor preço comparável de TODO
// o histórico (sem a antiga janela de 3 meses), com fornecedor e data, e a
// data da última compra efetiva logo abaixo. Estados distintos: carregando
// (…), falha (Indisponível -- nunca "—", que significaria "sem compras") e
// sem compras / sem preço comparável.
function CelulaMenorPreco({ produto, precos }) {
  if (precos.estado === 'carregando') {
    return (
      <span className={estilos.discreto} role="status" aria-label="Carregando preços">
        …
      </span>
    );
  }
  if (precos.estado === 'erro') {
    return (
      <span className={estilos.discreto} title="Não foi possível carregar o histórico de compras.">
        Indisponível
      </span>
    );
  }
  const ind = precos.mapa.get(produto.id);
  if (!ind || !ind.ultimaCompra) {
    return (
      <span className={estilos.discreto} title="Nenhuma compra registrada" aria-label="Sem compras registradas">
        —
      </span>
    );
  }
  const menor = ind.menorHistorico;
  return (
    <div className={estilos.menorPreco}>
      {menor ? (
        <>
          <span className={estilos.menorPrecoValor}>{formatarPrecoUnidade(menor.precoBase, produto.unidade_medida)}</span>
          <span className={estilos.menorPrecoFornecedor}>
            {menor.fornecedor || 'Fornecedor não identificado'}
            {menor.fornecedorAtivo === false && <span className={estilos.discreto}> (inativo)</span>} · {formatarDataHistorico(menor.data)}
          </span>
        </>
      ) : (
        <span className={estilos.menorPrecoAviso} title="As compras registradas não têm conversão confiável para a unidade-base.">
          Sem preço comparável
        </span>
      )}
      <span className={estilos.discreto} title={`Última compra: ${ind.ultimaCompra.fornecedor || ''}`}>
        Última compra {formatarDataHistorico(ind.ultimaCompra.data)}
      </span>
    </div>
  );
}

// Mesmo princípio já usado em mensagemErroReaberturaRecebimento (pages/
// pedidos.js) e mensagemErroExclusaoClassificacao (GerenciarClassificacoesModal.js):
// NUNCA mostrar error.message bruto na UI -- só reconhecer os textos
// EXATOS que a própria RPC excluir_produto_catalogo (migration 0029)
// levanta, e devolver uma mensagem pré-escrita, sem nome de tabela/SQL/
// detalhe interno. Qualquer coisa não reconhecida cai no fallback
// genérico.
function mensagemErroExclusaoProduto(error) {
  if (!error) return '';
  const msg = error.message || '';

  // 23001/23503: o banco recusou por chave estrangeira (ex.: produto usado em
  // encomenda, migration 0071 -- encomendas_itens.produto_id ON DELETE
  // RESTRICT). Mesmo significado da checagem explícita da RPC.
  if (msg.includes('ja possui utilizacao no sistema') || error.code === '23001' || error.code === '23503') {
    return 'Este produto já possui utilização no sistema e não pode ser excluído. Se ele não for mais utilizado, deixe-o como Inativo.';
  }
  if (msg.includes('requer a permissao catalogo_produtos.excluir')) {
    return 'Você não tem permissão para excluir produtos do Catálogo.';
  }
  if (msg.includes('requer sessao autenticada')) {
    return 'Sua sessão expirou. Faça login novamente.';
  }
  if (msg.includes('nao encontrado')) {
    return 'Produto não encontrado. Recarregue a página.';
  }
  console.error('Erro ao excluir produto:', error);
  return 'Não foi possível excluir este produto. Tente novamente ou avise um administrador.';
}

async function carregarClassificacoes(supabase) {
  const [{ data: secoesData, error: erroSecoes }, { data: categoriasData, error: erroCategorias }] = await Promise.all([
    supabase.from('catalogo_secoes').select('id, nome').order('nome'),
    supabase.from('catalogo_categorias').select('id, nome').order('nome'),
  ]);
  return { secoes: secoesData || [], categorias: categoriasData || [], erro: erroSecoes || erroCategorias || null };
}

// Listagem do Catálogo de Produtos (public.produtos). Única informação de
// preço da listagem: "Menor preço (3 meses)" + fornecedor, pela MESMA regra
// de Pedidos > Solicitações (lib/pedidos/menorPreco.js, frente 2026-10-23,
// revendo a decisão anterior de não ter preço aqui). Comparação/histórico
// completo continuam em /catalogo/[id], card "Resumo de preços". Permite
// ordenar por cabeçalho (client-side, sobre
// o conjunto completo já carregado pelos lotes de buscarTodosProdutos) e
// editar os campos principais direto na linha (nome/código G3/código de
// barras/seção/categoria/unidade/status) sem abrir /catalogo/[id] --
// reaproveita EXATAMENTE validar/montarPayload/mensagemErro de
// DadosProdutoForm, nunca uma segunda implementação da mesma regra.
//
// Seção/Categoria (migration 0028) são classificações ESTRUTURADAS --
// secao_id/categoria_id em produtos, nomes em catalogo_secoes/
// catalogo_categorias. Esta página nunca lê nem escreve mais
// produtos.secao/produtos.categoria (texto legado) -- essas colunas
// continuam existindo no banco só por compatibilidade transitória.
function CatalogoConteudo() {
  const router = useRouter();
  const { permissoes } = useAuth();
  // Acesso (frente Produtos/Estoque/Compras): a lista abre com Catálogo OU
  // Produção > Produtos. Só com Produção, mostra apenas produtos em
  // produção, sem preços nem classificações comerciais (que a RLS já não
  // devolveria) -- nada é ampliado.
  const podeVerCatalogo = hasPermissao(permissoes, PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR);
  const podeVerFicha = hasPermissao(permissoes, PERMISSOES.PRODUTOS_PRODUCAO_VISUALIZAR);
  const podeVerEstoque = hasPermissao(permissoes, PERMISSOES.ESTOQUE_VISUALIZAR);
  const soProducao = !podeVerCatalogo;

  const [produtos, setProdutos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  const [secoes, setSecoes] = useState([]);
  const [categorias, setCategorias] = useState([]);
  // Só com as classificações carregadas SEM erro uma Seção/Categoria salva
  // pode ser considerada inexistente (saneamento do filtro persistido).
  const [classificacoesProntas, setClassificacoesProntas] = useState(false);

  // Estado REAL de "Produto de Produção" por produto, para o badge da
  // listagem -- Map(catalogo_produto_id -> {id, ativo}). Carregado uma
  // vez (mesmo padrão de secoes/categorias abaixo), não por linha.
  const [producaoPorProdutoId, setProducaoPorProdutoId] = useState(new Map());

  // Menor preço (3 meses) de TODOS os produtos -- regra única de
  // lib/pedidos/menorPreco.js (a mesma de Pedidos > Solicitações). Uma
  // leitura em lotes da janela inteira, carregada UMA vez: filtros,
  // busca, ordenação e paginação são todos no navegador e não disparam
  // nova consulta. Falha aqui nunca bloqueia o resto do Catálogo.
  const [precos, setPrecos] = useState({ estado: 'carregando', mapa: new Map() });
  // Participação no estoque gerencial (0085): Set de produto_id com controlar=true.
  const [estoquePorProduto, setEstoquePorProduto] = useState(new Map());
  const [estoqueCarregado, setEstoqueCarregado] = useState(false);
  // Recarrega os mapas de Produção/Estoque depois de uma edição em lote.
  const [versaoMapas, setVersaoMapas] = useState(0);

  // Edição em lote (Ciclo 1, PRO-05). Seleção por id -> fotografia do
  // produto no momento da seleção (para continuar editável mesmo fora do
  // filtro atual). Persiste ao trocar de página/filtro; só muda por ação
  // explícita (caixa, "selecionar todos", limpar, retirar impedidos).
  const [selecionados, setSelecionados] = useState(() => new Map());
  const [todosDoFiltro, setTodosDoFiltro] = useState(null); // { n } quando a seleção veio de "todos os resultados"
  const [verSoSelecionados, setVerSoSelecionados] = useState(false);
  const [modalLote, setModalLote] = useState(null); // { escolhas }
  const [mensagemLote, setMensagemLote] = useState('');

  // Busca/Status/Seção/Categoria persistidos durante a sessão de login
  // (lib/filtros). Já nascem com o valor salvo -- a primeira consulta de
  // produtos usa o Status restaurado (ver useFiltrosPersistidos).
  const filtros = useFiltrosPersistidos('catalogo', FILTROS_CATALOGO);
  // Página da lista (paginação VISUAL, 20 por página, aplicada DEPOIS de
  // filtros/busca/ordenação -- mesmo padrão de pages/fornecedores.js).
  const [pagina, setPagina] = useState(1);

  // Ordenação do cabeçalho (lib/ordenacao), guardada durante a sessão de
  // login. O Catálogo sempre abriu ordenado por Produto A → Z com a seta
  // visível -- `inicial` preserva isso. Ativo antes de Inativo no crescente;
  // Seção / Categoria pelos nomes DERIVADOS (Seção, depois Categoria), sem
  // Seção no fim. A página (acima) nunca é guardada.
  const ordenacao = useOrdenacao({ inicial: { chave: 'nome', direcao: 'asc' }, aoMudar: () => setPagina(1), persistirEm: 'catalogo' });

  // Edição inline: uma linha por produto.id em edicoes[] entra em modo
  // edição. Múltiplas linhas podem estar em edição ao mesmo tempo -- cada
  // uma com seu próprio estado e seu próprio botão Salvar (sem "Salvar
  // tudo" global).
  const [edicoes, setEdicoes] = useState({});
  const [salvandoId, setSalvandoId] = useState(null);
  const [erroPorId, setErroPorId] = useState({});

  // Exclusão definitiva (SOMENTE via RPC excluir_produto_catalogo,
  // migration 0029) -- nunca .from('produtos').delete(). A RPC bloqueia
  // sozinha quando há qualquer utilização (cotações, pedido_itens,
  // produto_fornecedores, produtos_historico_compras,
  // receita_ingredientes); o frontend nunca decide isso, só chama e
  // traduz o erro se houver.
  const [produtoParaExcluir, setProdutoParaExcluir] = useState(null);
  const [excluindoProduto, setExcluindoProduto] = useState(false);
  const [erroExclusaoProduto, setErroExclusaoProduto] = useState('');

  // Classificações carregadas UMA vez, independente do filtro de status
  // dos produtos -- alimentam filtros, selects de edição rápida e o
  // modal "Gerenciar classificações". Recarregadas por completo (não
  // patch local) depois de qualquer criação/renomeação/exclusão no
  // modal, garantindo que a lista nunca fique dessincronizada do banco.
  useEffect(() => {
    let efeitoAtivo = true;

    async function carregar() {
      const supabase = createClient();
      const resultado = await carregarClassificacoes(supabase);
      if (!efeitoAtivo) return;
      if (resultado.erro) console.error('Erro ao carregar classificações do Catálogo:', resultado.erro);
      setSecoes(ordenarOpcoes(resultado.secoes));
      setCategorias(ordenarOpcoes(resultado.categorias));
      setClassificacoesProntas(!resultado.erro);
    }

    carregar();
    return () => {
      efeitoAtivo = false;
    };
  }, []);

  // Idem -- carregado uma vez, independente do filtro de status dos
  // produtos (precisamos saber o estado de Produção mesmo para produtos
  // fora da página filtrada atual, e o volume de receitas é pequeno).
  useEffect(() => {
    let efeitoAtivo = true;

    async function carregarProducao() {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('receitas')
        .select('id, catalogo_produto_id, ativo, tipo, grupo, controlado_producao')
        .not('catalogo_produto_id', 'is', null);

      if (!efeitoAtivo) return;

      if (error) {
        console.error('Erro ao carregar estado de Produto de Produção:', error);
        return;
      }

      setProducaoPorProdutoId(
        new Map((data || []).map((r) => [r.catalogo_produto_id, { id: r.id, ativo: r.ativo, tipo: r.tipo, grupo: r.grupo, telaHoje: !!r.controlado_producao }]))
      );
    }

    carregarProducao();
    return () => {
      efeitoAtivo = false;
    };
  }, [versaoMapas]);

  // Indicadores de compra de TODOS os produtos -- regra única de
  // lib/pedidos/indicadoresCompra.js (a mesma de Solicitações e do
  // cadastro), sobre TODO o histórico. Uma leitura em lotes, carregada UMA
  // vez: filtros/busca/ordenação/paginação não disparam nova consulta.
  // Falha aqui nunca bloqueia o resto da tela. Sem Catálogo, nem consulta
  // (a RLS do histórico devolveria vazio, o que pareceria "sem compras").
  useEffect(() => {
    let efeitoAtivo = true;
    if (!podeVerCatalogo) return undefined;
    async function carregarPrecos() {
      try {
        const { mapa, error } = await buscarIndicadoresCompra(createClient());
        if (!efeitoAtivo) return;
        if (error) {
          console.error('Erro ao carregar indicadores de compra (Produtos):', error);
          setPrecos({ estado: 'erro', mapa: new Map() });
          return;
        }
        setPrecos({ estado: 'pronto', mapa });
      } catch (error) {
        if (!efeitoAtivo) return;
        console.error('Erro ao carregar indicadores de compra (Produtos):', error);
        setPrecos({ estado: 'erro', mapa: new Map() });
      }
    }
    carregarPrecos();
    return () => {
      efeitoAtivo = false;
    };
  }, [podeVerCatalogo]);

  // Participação no estoque gerencial (0085) -- só quem vê o estoque.
  useEffect(() => {
    let efeitoAtivo = true;
    if (!podeVerEstoque) return undefined;
    async function carregarEstoque() {
      const { data, error } = await createClient().from('produtos_estoque').select('produto_id, controlar');
      if (!efeitoAtivo) return;
      if (error) {
        console.error('Erro ao carregar participação no estoque:', error);
        return;
      }
      setEstoquePorProduto(new Map((data || []).map((r) => [r.produto_id, !!r.controlar])));
      setEstoqueCarregado(true);
    }
    carregarEstoque();
    return () => {
      efeitoAtivo = false;
    };
  }, [podeVerEstoque, versaoMapas]);

  const secoesPorId = useMemo(() => new Map(secoes.map((s) => [s.id, s])), [secoes]);
  const categoriasPorId = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);

  // Seção/Categoria salvas que deixaram de existir voltam a "Todas" (só
  // elas) depois que as classificações carregaram; enquanto carregam, o
  // valor salvo espera.
  const valoresFiltro = useSanearFiltros(
    filtros,
    regrasSaneamentoCatalogo({ classificacoesProntas, secoesPorId, categoriasPorId })
  );
  const {
    busca, status: filtroStatus, secaoId: filtroSecaoId, categoriaId: filtroCategoriaId, emProducao: filtroEmProducaoSalvo,
    controlaEstoque: filtroControlaEstoque, tipoProducao: filtroTipo, grupoProducao: filtroGrupo, telaHoje: filtroTelaHoje, porPagina,
  } = valoresFiltro;
  // Só com Produção, a lista é sempre a dos produtos em produção.
  const filtroEmProducao = soProducao ? 'sim' : filtroEmProducaoSalvo;
  const tamanhoPagina = Number(porPagina) || 20;

  // /catalogo?producao=sim (redirecionamento de /producao/produtos e atalhos
  // da Produção): abre já filtrado em "Em produção".
  useEffect(() => {
    if (router.isReady && router.query.producao === 'sim' && filtroEmProducaoSalvo !== 'sim') filtros.definir('emProducao', 'sim');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query.producao]);

  useEffect(() => {
    let efeitoAtivo = true;

    async function carregarProdutos() {
      setCarregando(true);
      setErro('');

      const supabase = createClient();

      try {
        const todosProdutos = await buscarTodosProdutos(supabase, filtroStatus);
        if (!efeitoAtivo) return;
        setProdutos(todosProdutos);
      } catch (error) {
        if (!efeitoAtivo) return;
        console.error('Erro ao carregar produtos:', error);
        setErro('Não foi possível carregar o catálogo de produtos.');
        setProdutos([]);
      }

      if (!efeitoAtivo) return;
      setCarregando(false);
    }

    carregarProdutos();
    return () => {
      efeitoAtivo = false;
    };
  }, [filtroStatus]);

  // secaoNome/categoriaNome são resolvidos aqui, a cada render -- se uma
  // classificação for renomeada no modal (atualizando secoes/categorias),
  // toda a tabela reflete o novo nome imediatamente, sem re-buscar
  // produtos e sem F5.
  const produtosComNomes = useMemo(
    () =>
      produtos.map((p) => {
        const receita = producaoPorProdutoId.get(p.id);
        return {
          ...p,
          secaoNome: p.secao_id ? secoesPorId.get(p.secao_id)?.nome || null : null,
          categoriaNome: p.categoria_id ? categoriasPorId.get(p.categoria_id)?.nome || null : null,
          // Defesa em profundidade: só conta como "em Produção" com o
          // produto mestre ativo E a extensão ativa, nunca só a extensão.
          producaoAtiva: !!p.ativo && !!receita?.ativo,
          tipoProducao: receita?.tipo || null,
          grupoProducao: receita?.grupo || null,
          telaHoje: !!receita?.ativo && !!receita?.telaHoje,
          controlaEstoque: !!estoquePorProduto.get(p.id),
        };
      }),
    [produtos, secoesPorId, categoriasPorId, producaoPorProdutoId, estoquePorProduto]
  );

  const tiposProducao = useMemo(() => Array.from(new Set(Array.from(producaoPorProdutoId.values()).map((r) => r.tipo).filter(Boolean))).sort(), [producaoPorProdutoId]);
  const gruposProducao = useMemo(() => Array.from(new Set(Array.from(producaoPorProdutoId.values()).map((r) => r.grupo).filter(Boolean))).sort(), [producaoPorProdutoId]);

  const buscaNormalizada = busca.trim().toLowerCase();

  const produtosFiltrados = produtosComNomes.filter((produto) => {
    if (filtroSecaoId === 'sem' ? !!produto.secao_id : filtroSecaoId !== 'todas' && produto.secao_id !== filtroSecaoId) return false;
    if (filtroCategoriaId === 'sem' ? !!produto.categoria_id : filtroCategoriaId !== 'todas' && produto.categoria_id !== filtroCategoriaId) return false;
    if (filtroEmProducao !== 'todos' && produto.producaoAtiva !== (filtroEmProducao === 'sim')) return false;
    if (podeVerEstoque && filtroControlaEstoque !== 'todos' && produto.controlaEstoque !== (filtroControlaEstoque === 'sim')) return false;
    if (podeVerFicha && filtroTipo !== 'todos' && produto.tipoProducao !== filtroTipo) return false;
    if (podeVerFicha && filtroGrupo !== 'todos' && produto.grupoProducao !== filtroGrupo) return false;
    if (podeVerFicha && filtroTelaHoje !== 'todos' && produto.telaHoje !== (filtroTelaHoje === 'sim')) return false;

    if (!buscaNormalizada) return true;

    const nome = (produto.nome || '').toLowerCase();
    const codigoG3 = (produto.codigo_g3 || '').toLowerCase();
    const codigoBarras = (produto.codigo_barras || '').toLowerCase();

    return nome.includes(buscaNormalizada) || codigoG3.includes(buscaNormalizada) || codigoBarras.includes(buscaNormalizada);
  });

  // Qualquer mudança de filtro/busca volta para a página 1.
  function alterarFiltro(campo) {
    return (valor) => {
      filtros.definir(campo, valor);
      setPagina(1);
    };
  }

  const quantidadeFiltrosAtivos = [
    filtroStatus !== 'ativos',
    filtroSecaoId !== 'todas',
    filtroCategoriaId !== 'todas',
    busca !== '',
    !soProducao && filtroEmProducao !== 'todos',
    podeVerEstoque && filtroControlaEstoque !== 'todos',
    podeVerFicha && filtroTipo !== 'todos',
    podeVerFicha && filtroGrupo !== 'todos',
    podeVerFicha && filtroTelaHoje !== 'todos',
  ].filter(Boolean).length;

  // Volta aos valores iniciais da tela (Status = Ativos, demais em "todas"/vazio).
  function limparFiltros() {
    filtros.redefinir();
    setPagina(1);
  }

  const podeEditar = hasPermissao(permissoes, PERMISSOES.CATALOGO_PRODUTOS_EDITAR);
  // Gate SÓ pela permissão -- nunca pelo status ativo/inativo do produto.
  // Produto ativo sem utilização também pode ser excluído; produto
  // inativo com utilização não pode. Quem decide de fato é sempre a RPC
  // (excluir_produto_catalogo), o botão só controla se a AÇÃO aparece.
  const podeExcluir = hasPermissao(permissoes, PERMISSOES.CATALOGO_PRODUTOS_EXCLUIR);

  function abrirEdicao(produto) {
    setEdicoes((atual) => ({
      ...atual,
      [produto.id]: {
        nome: produto.nome || '',
        codigo_g3: produto.codigo_g3 || '',
        codigo_barras: produto.codigo_barras || '',
        secao_id: produto.secao_id || '',
        categoria_id: produto.categoria_id || '',
        unidade_medida: produto.unidade_medida || '',
        ativo: !!produto.ativo,
      },
    }));
    setErroPorId((atual) => {
      const { [produto.id]: _removido, ...resto } = atual;
      return resto;
    });
  }

  function cancelarEdicao(id) {
    setEdicoes((atual) => {
      const { [id]: _removido, ...resto } = atual;
      return resto;
    });
    setErroPorId((atual) => {
      const { [id]: _removido, ...resto } = atual;
      return resto;
    });
  }

  function atualizarCampoEdicao(id, campo, valor) {
    setEdicoes((atual) => ({ ...atual, [id]: { ...atual[id], [campo]: valor } }));
  }

  // Reaproveita EXATAMENTE validar()/montarPayload()/mensagemErro() de
  // DadosProdutoForm -- a edição inline nunca aceita algo que o
  // formulário individual recusaria, porque é literalmente o mesmo
  // código, não uma reimplementação paralela. montarPayload já envia
  // secao_id/categoria_id (nunca secao/categoria texto) desde a migration
  // 0028 -- ver components/catalogo/DadosProdutoForm.js.
  async function salvarEdicao(id) {
    const dados = edicoes[id];
    const mensagemValidacao = validarProduto(dados);
    if (mensagemValidacao) {
      setErroPorId((atual) => ({ ...atual, [id]: mensagemValidacao }));
      return;
    }

    setSalvandoId(id);
    setErroPorId((atual) => {
      const { [id]: _removido, ...resto } = atual;
      return resto;
    });

    const supabase = createClient();
    const payload = montarPayloadProduto(dados);

    // Transição ativo -> inativo com extensão de Produção ativa: DESMARCA
    // primeiro (nunca o inverso). Essa ordem garante que o estado proibido
    // (produto inativo + extensão ativa) nunca é alcançável, mesmo sob
    // falha parcial -- se desmarcar falhar, aborta aqui, sem tocar em
    // produtos; se desmarcar funcionar e o UPDATE abaixo falhar, o estado
    // resultante (produto ainda ativo + Produção já desmarcada) é válido,
    // não precisa de nenhuma reversão.
    const produtoOriginal = produtos.find((p) => p.id === id);
    const estaInativando = produtoOriginal?.ativo === true && payload.ativo === false;
    const receitaVinculada = producaoPorProdutoId.get(id);

    if (estaInativando && receitaVinculada?.ativo) {
      const { error: erroDesmarcar } = await supabase
        .rpc('desmarcar_produto_producao', { p_produto_id: id })
        .single();

      if (erroDesmarcar) {
        setSalvandoId(null);
        setErroPorId((atual) => ({
          ...atual,
          [id]: `Não foi possível inativar: falha ao desmarcar Produto de Produção primeiro. ${mensagemErroProducao(erroDesmarcar)}`,
        }));
        return;
      }

      setProducaoPorProdutoId((atual) => {
        const novo = new Map(atual);
        novo.set(id, { ...receitaVinculada, ativo: false });
        return novo;
      });
    }

    const { error } = await supabase.from('produtos').update(payload).eq('id', id);

    setSalvandoId(null);

    if (error) {
      setErroPorId((atual) => ({ ...atual, [id]: mensagemErroProduto(error) }));
      return;
    }

    // Atualiza a linha localmente (mesmo valor que acabou de ser
    // gravado) -- sem F5, sem nova consulta. secaoNome/categoriaNome são
    // recalculados automaticamente no próximo render (produtosComNomes),
    // a partir do novo secao_id/categoria_id. /catalogo/[id] lê a mesma
    // tabela normalmente na próxima vez que for aberto, então mostra
    // exatamente isto.
    setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, ...payload } : p)));
    cancelarEdicao(id);
  }

  function pedirExclusao(produto) {
    setErroExclusaoProduto('');
    setProdutoParaExcluir(produto);
  }

  function fecharConfirmarExclusao() {
    setProdutoParaExcluir(null);
    setErroExclusaoProduto('');
  }

  // Único caminho de exclusão definitiva: RPC excluir_produto_catalogo
  // (migration 0029) -- SECURITY DEFINER, RPC-only por desenho (nenhuma
  // policy de DELETE existe em produtos). Uma única chamada -- nunca
  // .from('produtos').delete(), nunca apaga dependência, nunca faz
  // ativo=false como contorno de bloqueio.
  async function confirmarExclusaoProduto() {
    setExcluindoProduto(true);
    setErroExclusaoProduto('');

    const supabase = createClient();
    const { error } = await supabase.rpc('excluir_produto_catalogo', { p_produto_id: produtoParaExcluir.id });

    setExcluindoProduto(false);

    if (error) {
      setErroExclusaoProduto(mensagemErroExclusaoProduto(error));
      return;
    }

    // Remove a linha localmente -- sem F5, sem nova consulta. Filtros/
    // ordenação/edições em andamento em outras linhas continuam intactos,
    // mesmo padrão de BlocoClassificacao (GerenciarClassificacoesModal.js).
    setProdutos((atual) => atual.filter((p) => p.id !== produtoParaExcluir.id));
    setProdutoParaExcluir(null);
  }

  // Selects de Seção/Categoria da edição em linha -- os MESMOS na coluna
  // combinada da tabela e nos pares separados dos cartões.
  function renderSecao(produto) {
    const dados = edicoes[produto.id];
    if (!dados) return produto.secaoNome || '—';
    return (
      <Select
        value={dados.secao_id}
        onChange={(e) => atualizarCampoEdicao(produto.id, 'secao_id', e.target.value)}
        className={estilos.campoInline}
        aria-label="Seção"
      >
        <option value="">— Nenhuma —</option>
        {secoes.map((s) => (
          <option key={s.id} value={s.id}>{s.nome}</option>
        ))}
      </Select>
    );
  }

  function renderCategoria(produto) {
    const dados = edicoes[produto.id];
    if (!dados) return produto.categoriaNome || '—';
    return (
      <Select
        value={dados.categoria_id}
        onChange={(e) => atualizarCampoEdicao(produto.id, 'categoria_id', e.target.value)}
        className={estilos.campoInline}
        aria-label="Categoria"
      >
        <option value="">— Nenhuma —</option>
        {categorias.map((c) => (
          <option key={c.id} value={c.id}>{c.nome}</option>
        ))}
      </Select>
    );
  }

  // UMA definição de colunas para a tabela (desktop) e os cartões
  // (mobile) -- mesmo padrão de pages/fornecedores.js. Cada `render` olha
  // `edicoes[produto.id]` para decidir entre texto e campo editável: a
  // MESMA função atende os dois modos, nunca duas implementações
  // divergentes.
  const colunas = [
    {
      chave: 'nome',
      rotulo: 'Produto',
      ordenavel: true,
      mobile: 'titulo',
      cartaoOrdem: 0,
      // Nome nunca truncado: quebra em quantas linhas precisar.
      minLargura: 205,
      render: (produto) => {
        const dados = edicoes[produto.id];
        if (!dados) return produto.nome;
        return (
          <Input
            type="text"
            value={dados.nome}
            onChange={(e) => atualizarCampoEdicao(produto.id, 'nome', e.target.value)}
            className={estilos.campoInline}
            aria-label="Nome do produto"
          />
        );
      },
    },
    {
      chave: 'ativo',
      rotulo: 'Status',
      ordenavel: { tipo: 'booleano', valor: (produto) => produto.ativo },
      mobile: 'titulo',
      cartaoOrdem: 1,
      render: (produto) => {
        const dados = edicoes[produto.id];
        if (!dados) return <BadgeStatus ativo={produto.ativo} />;
        return (
          <Select
            value={dados.ativo ? 'ativo' : 'inativo'}
            onChange={(e) => atualizarCampoEdicao(produto.id, 'ativo', e.target.value === 'ativo')}
            className={estilos.campoInline}
            aria-label="Status do produto"
          >
            <option value="ativo">Ativo</option>
            <option value="inativo">Inativo</option>
          </Select>
        );
      },
    },
    {
      chave: 'codigo_g3',
      rotulo: 'Código G3',
      ordenavel: true,
      soCartao: true, // some da tabela desktop (simplificação pedida); continua nos cartões mobile, na busca, no cadastro e no detalhe
      render: (produto) => {
        const dados = edicoes[produto.id];
        if (!dados) return produto.codigo_g3 || '—';
        return (
          <Input
            type="text"
            value={dados.codigo_g3}
            onChange={(e) => atualizarCampoEdicao(produto.id, 'codigo_g3', e.target.value)}
            placeholder="Opcional"
            className={estilos.campoInline}
            aria-label="Código G3"
          />
        );
      },
    },
    {
      chave: 'codigo_barras',
      rotulo: 'Cód. barras',
      ordenavel: true,
      soCartao: true, // some da tabela desktop (simplificação pedida); continua nos cartões mobile, na busca, no cadastro e no detalhe
      render: (produto) => {
        const dados = edicoes[produto.id];
        if (!dados) return produto.codigo_barras || '—';
        return (
          <Input
            type="text"
            value={dados.codigo_barras}
            onChange={(e) => atualizarCampoEdicao(produto.id, 'codigo_barras', e.target.value)}
            placeholder="Opcional"
            className={estilos.campoInline}
            aria-label="Código de barras"
          />
        );
      },
    },
    // Seção / Categoria: UMA coluna visual na tabela (Seção em cima,
    // Categoria embaixo; na edição, os dois selects empilhados). Ordenação
    // explícita: pela Seção (A → Z / Z → A); dentro da mesma Seção, pela
    // Categoria no mesmo sentido; produto sem Seção vai para o fim nos dois
    // sentidos (convenção de vazios do sistema). Nos cartões continuam
    // dois pares separados (secaoNome/categoriaNome, soCartao) -- sem
    // ordenação própria, para o "Ordenar por" não oferecer o mesmo critério
    // duas vezes.
    !soProducao && {
      chave: 'classificacao',
      rotulo: 'Seção / Categoria',
      ordenavel: {
        valor: (produto) => (produto.secaoNome ? `${produto.secaoNome} › ${produto.categoriaNome || ''}` : null),
      },
      mobile: 'oculta',
      minLargura: 150,
      render: (produto) => {
        if (edicoes[produto.id]) {
          return (
            <div className={estilos.empilhado}>
              {renderSecao(produto)}
              {renderCategoria(produto)}
            </div>
          );
        }
        return (
          <div className={estilos.empilhado}>
            <span>{produto.secaoNome || '—'}</span>
            <span className={estilos.secundario}>{produto.categoriaNome || '—'}</span>
          </div>
        );
      },
    },
    !soProducao && {
      chave: 'secaoNome',
      rotulo: 'Seção',
      soCartao: true,
      render: renderSecao,
    },
    !soProducao && {
      chave: 'categoriaNome',
      rotulo: 'Categoria',
      soCartao: true,
      render: renderCategoria,
    },
    {
      chave: 'unidade_medida',
      rotulo: 'Unidade',
      ordenavel: true,
      alinhar: 'centro',
      render: (produto) => {
        const dados = edicoes[produto.id];
        if (!dados) {
          const situacao = situacaoUnidadeBase(produto.unidade_medida);
          return (
            <span title={situacao === 'padrao' ? 'Unidade-base padronizada' : 'Unidade-base fora do padrão (UN, KG, G, L, ML, M) — revisar no cadastro'}>
              {produto.unidade_medida || '—'}
              {situacao !== 'padrao' && produto.unidade_medida ? <span className={estilos.discreto}> *</span> : null}
            </span>
          );
        }
        return (
          <Select
            value={dados.unidade_medida}
            onChange={(e) => atualizarCampoEdicao(produto.id, 'unidade_medida', e.target.value)}
            className={estilos.campoInline}
            aria-label="Unidade-base"
          >
            <option value="">—</option>
            {UNIDADES_BASE.map((u) => (
              <option key={u.valor} value={u.valor}>{u.valor}</option>
            ))}
            {dados.unidade_medida && !UNIDADES_BASE.some((u) => u.valor === dados.unidade_medida) && (
              <option value={dados.unidade_medida}>{dados.unidade_medida} (atual, fora do padrão)</option>
            )}
          </Select>
        );
      },
    },
    {
      chave: 'producao',
      rotulo: 'Participa de',
      ordenavel: { tipo: 'booleano', valor: (produto) => produto.producaoAtiva },
      semQuebra: true,
      // Traço só quando nenhuma condição se aplica; com uma ou as duas,
      // apenas as indicações (sem traço ao lado).
      render: (produto) => {
        const estoque = podeVerEstoque && produto.controlaEstoque;
        if (!estoque) return <BadgeProducao ativo={produto.producaoAtiva} />;
        return (
          <span className={estilos.empilhado}>
            {produto.producaoAtiva && <Badge tom="info">Em produção</Badge>}
            <Badge tom="warning">Estoque</Badge>
          </span>
        );
      },
    },
    // Somente leitura sempre (inclusive com a linha em edição). Ordena pelo
    // preço-base (vazios -- sem histórico/carregando/falha -- no fim).
    podeVerCatalogo && {
      chave: 'menorPreco',
      rotulo: 'Menor preço',
      ajuda: AJUDA_MENOR_PRECO,
      ordenavel: { tipo: 'moeda', valor: (produto) => precos.mapa.get(produto.id)?.menorHistorico?.precoBase ?? null },
      minLargura: 170,
      cartaoLargo: true,
      render: (produto) => <CelulaMenorPreco produto={produto} precos={precos} />,
    },
  ].filter(Boolean);

  // Ordenação aplicada sobre o resultado JÁ filtrado (nunca sobre o conjunto
  // bruto) e ANTES da paginação VISUAL (client-side, 20 por página): a lista
  // já vem inteira do banco (em lotes; filtro de Status na consulta; Seção/
  // Categoria/Buscar no navegador). Tabela (desktop) e cartões (mobile)
  // recebem exatamente este mesmo subconjunto.
  const produtosOrdenados = ordenacao.ordenar(produtosFiltrados, colunas);
  const paginacao = paginarLista(produtosOrdenados, pagina, tamanhoPagina);
  const paginaAtual = paginacao.paginaAtual;

  // Resultado encolheu (filtro, exclusão, recarga): corrige a página guardada.
  useEffect(() => {
    if (pagina !== paginaAtual) setPagina(paginaAtual);
  }, [pagina, paginaAtual]);

  function acoesDaLinha(produto) {
    const emEdicao = !!edicoes[produto.id];
    const salvandoEstaLinha = salvandoId === produto.id;

    if (emEdicao) {
      return [
        { chave: 'salvar', rotulo: 'Salvar', icone: 'check', desabilitado: salvandoEstaLinha, onClick: () => salvarEdicao(produto.id), primaria: true },
        { chave: 'cancelar', rotulo: 'Cancelar', icone: 'undo', desabilitado: salvandoEstaLinha, onClick: () => cancelarEdicao(produto.id) },
      ];
    }

    return [
      { chave: 'visualizar', rotulo: 'Visualizar', icone: 'eye', onClick: () => router.push(`/catalogo/${produto.id}`), primaria: true },
      podeEditar && { chave: 'editar', rotulo: 'Editar', icone: 'pencil', onClick: () => abrirEdicao(produto) },
      podeExcluir && { chave: 'excluir', rotulo: 'Excluir', icone: 'trash', destrutivo: true, onClick: () => pedirExclusao(produto) },
    ];
  }

  // ---------------- Edição em lote (Ciclo 1, PRO-05) ----------------
  const podeLote = podeEditar;
  const podeProducaoLote = hasPermissao(permissoes, PERMISSOES.PRODUTOS_PRODUCAO_EDITAR);
  const podeEstoqueLote = podeVerEstoque && estoqueCarregado && hasPermissao(permissoes, PERMISSOES.ESTOQUE_CONFIGURAR);
  const porIdAtual = new Map(produtosComNomes.map((p) => [p.id, p]));
  // Dados mais recentes de cada selecionado (ou a fotografia, se saiu da lista carregada).
  const produtosSelecionados = Array.from(selecionados.entries()).map(([id, foto]) => porIdAtual.get(id) || foto);
  const alcance = alcanceSelecao(new Set(selecionados.keys()), produtosOrdenados.map((p) => p.id), paginacao.itens.map((p) => p.id));
  const mostrandoSelecionados = verSoSelecionados && selecionados.size > 0;
  const linhasTabela = mostrandoSelecionados ? produtosSelecionados : paginacao.itens;
  const paginaToda = paginacao.itens.length > 0 && paginacao.itens.every((p) => selecionados.has(p.id));
  const filtroTodo = produtosOrdenados.length > 0 && produtosOrdenados.every((p) => selecionados.has(p.id));

  function alternarSelecao(produto) {
    setSelecionados((atual) => {
      const novo = new Map(atual);
      if (novo.has(produto.id)) novo.delete(produto.id);
      else novo.set(produto.id, produto);
      return novo;
    });
    setTodosDoFiltro(null);
  }

  const selecaoTabela = podeLote
    ? {
        selecionados: new Set(selecionados.keys()),
        podeSelecionar: () => true,
        onAlternar: alternarSelecao,
        rotuloLinha: (p) => p.nome,
        estadoTodos: (() => {
          const n = linhasTabela.filter((p) => selecionados.has(p.id)).length;
          return n === 0 ? 'nenhum' : n === linhasTabela.length ? 'todos' : 'parcial';
        })(),
        onAlternarTodos: () => {
          setSelecionados((atual) => {
            const novo = new Map(atual);
            const todos = linhasTabela.every((p) => novo.has(p.id));
            for (const p of linhasTabela) {
              if (todos) novo.delete(p.id);
              else novo.set(p.id, p);
            }
            return novo;
          });
          setTodosDoFiltro(null);
        },
      }
    : undefined;

  function selecionarTodosDoFiltro() {
    setSelecionados((atual) => {
      const novo = new Map(atual);
      for (const p of produtosOrdenados) novo.set(p.id, p);
      return novo;
    });
    setTodosDoFiltro({ n: produtosOrdenados.length });
  }

  function limparSelecao() {
    setSelecionados(new Map());
    setTodosDoFiltro(null);
    setVerSoSelecionados(false);
  }

  function tirarDaSelecao(ids, escolhas) {
    setSelecionados((atual) => {
      const novo = new Map(atual);
      for (const id of ids) novo.delete(id);
      return novo;
    });
    setTodosDoFiltro(null);
    // Reabre com as mesmas escolhas (nada se perde).
    setModalLote({ escolhas, chave: Date.now() });
  }

  function aplicadoEmLote({ alteracoes, resultado }) {
    const ids = new Set(selecionados.keys());
    setProdutos((atual) =>
      atual.map((p) => {
        if (!ids.has(p.id)) return p;
        const novo = { ...p };
        if ('secao_id' in alteracoes) novo.secao_id = alteracoes.secao_id;
        if ('categoria_id' in alteracoes) novo.categoria_id = alteracoes.categoria_id;
        if ('ativo' in alteracoes) novo.ativo = alteracoes.ativo;
        return novo;
      })
    );
    if ('producao' in alteracoes || 'ativo' in alteracoes || 'estoque' in alteracoes) setVersaoMapas((v) => v + 1);
    const campos = CAMPOS_LOTE.filter((c) => c.chave in alteracoes).map((c) => c.rotulo).join(', ');
    setMensagemLote(
      `${resultado.alterados} produto(s) atualizado(s)${resultado.sem_mudanca ? ` (${resultado.sem_mudanca} já estavam assim)` : ''} — ${campos}. Filtros, ordenação e página mantidos; cada alteração ficou registrada na auditoria do produto.`
    );
    setModalLote(null);
    limparSelecao();
  }

  return (
    <PaginaProdutos
      ativo="produtos"
      subtitulo={
        soProducao
          ? 'Produtos em produção — abra um produto para ver e editar a Ficha Técnica.'
          : 'Cadastro único de produtos: dados gerais, comercial, Ficha Técnica, estoque e compras. Menor preço de todo o histórico na lista.'
      }
      acoes={
        podeEditar ? (
          <Button icone="plus" onClick={() => router.push('/catalogo/novo')}>
            Novo produto
          </Button>
        ) : null
      }
    >
      <FilterBar ativos={quantidadeFiltrosAtivos} onLimpar={limparFiltros}>
        <Field label="Buscar">
          <Input
            type="text"
            value={busca}
            onChange={(e) => alterarFiltro('busca')(e.target.value)}
            placeholder="Nome, código G3 ou código de barras"
          />
        </Field>
        <Field label="Status">
          <Select value={filtroStatus} onChange={(e) => alterarFiltro('status')(e.target.value)}>
            <option value="ativos">Ativos</option>
            <option value="inativos">Inativos</option>
            <option value="todos">Todos</option>
          </Select>
        </Field>
        {!soProducao && (
          <>
            <Field label="Seção">
              <Select value={filtroSecaoId} onChange={(e) => alterarFiltro('secaoId')(e.target.value)}>
                <option value="todas">Todas</option>
                <option value="sem">Sem seção (pendente)</option>
                {secoes.map((s) => (
                  <option key={s.id} value={s.id}>{s.nome}</option>
                ))}
              </Select>
            </Field>
            <Field label="Categoria">
              <Select value={filtroCategoriaId} onChange={(e) => alterarFiltro('categoriaId')(e.target.value)}>
                <option value="todas">Todas</option>
                <option value="sem">Sem categoria (pendente)</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </Select>
            </Field>
            <Field label="Em produção">
              <Select value={filtroEmProducao} onChange={(e) => alterarFiltro('emProducao')(e.target.value)}>
                <option value="todos">Todos</option>
                <option value="sim">Sim</option>
                <option value="nao">Não</option>
              </Select>
            </Field>
          </>
        )}
        {podeVerEstoque && (
          <Field label="Controla estoque">
            <Select value={filtroControlaEstoque} onChange={(e) => alterarFiltro('controlaEstoque')(e.target.value)} disabled={!estoqueCarregado}>
              <option value="todos">Todos</option>
              <option value="sim">Sim</option>
              <option value="nao">Não</option>
            </Select>
          </Field>
        )}
        {podeVerFicha && (
          <>
            <Field label="Tipo de Produção">
              <Select value={filtroTipo} onChange={(e) => alterarFiltro('tipoProducao')(e.target.value)}>
                <option value="todos">Todos</option>
                {tiposProducao.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            </Field>
            <Field label="Grupo">
              <Select value={filtroGrupo} onChange={(e) => alterarFiltro('grupoProducao')(e.target.value)}>
                <option value="todos">Todos</option>
                {gruposProducao.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </Select>
            </Field>
            <Field label="Tela Hoje">
              <Select value={filtroTelaHoje} onChange={(e) => alterarFiltro('telaHoje')(e.target.value)}>
                <option value="todos">Todos</option>
                <option value="sim">Sim</option>
                <option value="nao">Não</option>
              </Select>
            </Field>
          </>
        )}
      </FilterBar>

      {carregando ? (
        <p role="status">Carregando produtos...</p>
      ) : erro ? (
        <Alert tom="danger">{erro}</Alert>
      ) : produtos.length === 0 ? (
        <EmptyState>Nenhum produto encontrado.</EmptyState>
      ) : produtosOrdenados.length === 0 ? (
        <EmptyState>Nenhum resultado para esta busca/filtro.</EmptyState>
      ) : (
        <div className={estilos.superficie}>
          {mensagemLote && (
            <Alert tom="success" role="status">
              {mensagemLote}
            </Alert>
          )}
          {podeLote && selecionados.size > 0 && (
            <div className={estilosLote.selecao} role="status">
              <span>
                <strong>{selecionados.size}</strong> produto{selecionados.size > 1 ? 's' : ''} selecionado{selecionados.size > 1 ? 's' : ''} (
                {[
                  alcance.nestaPagina && `${alcance.nestaPagina} nesta página`,
                  alcance.outrasPaginas && `${alcance.outrasPaginas} em outras páginas`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                {alcance.foraDoFiltro > 0 && (
                  <span className={estilosLote.alerta}>
                    {alcance.nestaPagina || alcance.outrasPaginas ? ' · ' : ''}
                    {alcance.foraDoFiltro} fora do filtro atual
                  </span>
                )}
                )
              </span>
              <button type="button" className={estilosLote.link} onClick={() => setVerSoSelecionados((v) => !v)}>
                {mostrandoSelecionados ? 'Voltar à lista' : 'Ver só os selecionados'}
              </button>
              <span className={estilosLote.selecaoAcoes}>
                <button type="button" className={estilosLote.link} onClick={limparSelecao}>
                  Limpar seleção
                </button>
                <Button onClick={() => { setMensagemLote(''); setModalLote({ escolhas: null, chave: Date.now() }); }}>Editar selecionados ({selecionados.size})</Button>
              </span>
            </div>
          )}
          {podeLote && !mostrandoSelecionados && paginaToda && !filtroTodo && produtosOrdenados.length > paginacao.itens.length && (
            <p className={estilosLote.ofertaTodos}>
              Os {paginacao.itens.length} produtos desta página estão selecionados.{' '}
              <button type="button" className={estilosLote.link} onClick={selecionarTodosDoFiltro}>
                Selecionar todos os {produtosOrdenados.length} resultados da busca e dos filtros atuais
              </button>
            </p>
          )}
          {podeLote && !mostrandoSelecionados && todosDoFiltro && filtroTodo && (
            <p className={estilosLote.ofertaTodos}>
              Todos os {todosDoFiltro.n} resultados do filtro foram selecionados. A lista ficou fixa no momento do clique: produtos que
              passarem a atender ao filtro depois não entram.
            </p>
          )}
          {podeVerCatalogo && precos.estado === 'erro' && (
            <p className={estilos.avisoPrecos} role="status">
              Não foi possível carregar os preços de compra agora. O restante da lista funciona normalmente.
            </p>
          )}
          <DataTable
            rotulo="Produtos"
            colunas={colunas}
            linhas={linhasTabela}
            chaveLinha={(produto) => produto.id}
            selecao={selecaoTabela}
            destaque={(produto) => (produto.ativo ? null : 'inativo')}
            cartoesAte={1180}
            ordenacao={ordenacao.props}
            linhaExtra={(produto) => (erroPorId[produto.id] ? <p className={estilos.linhaErro}>{erroPorId[produto.id]}</p> : null)}
            renderAcoes={(produto, { cartao }) => <AcoesLinha acoes={acoesDaLinha(produto)} cartao={cartao} />}
          />

          {mostrandoSelecionados ? (
            <p className={estilos.resumo}>Mostrando só os {produtosSelecionados.length} produtos selecionados (inclusive os de outras páginas e filtros).</p>
          ) : (
          <>
          <p className={estilos.resumo}>
            Mostrando {paginacao.primeiro}–{paginacao.ultimo} de {paginacao.total}{' '}
            {paginacao.total === 1 ? 'produto' : 'produtos'}
            {paginacao.totalPaginas > 1 ? ` — página ${paginaAtual} de ${paginacao.totalPaginas}` : ''}
          </p>
          <div className={estilos.rodapeLista}>
            <label className={estilos.porPagina}>
              Por página{' '}
              <Select value={String(tamanhoPagina)} onChange={(e) => alterarFiltro('porPagina')(e.target.value)} aria-label="Registros por página">
                {TAMANHOS_PAGINA.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            </label>
            <Paginacao paginaAtual={paginaAtual} totalPaginas={paginacao.totalPaginas} onMudarPagina={setPagina} />
          </div>
          </>
          )}
        </div>
      )}

      {modalLote && (
        <EditarProdutosLoteModal
          key={modalLote.chave}
          produtos={produtosSelecionados}
          secoes={secoes}
          categorias={categorias}
          podeProducao={podeProducaoLote}
          podeEstoque={podeEstoqueLote}
          escolhasIniciais={modalLote.escolhas}
          onTirarDaSelecao={tirarDaSelecao}
          onAplicado={aplicadoEmLote}
          onFechar={() => setModalLote(null)}
        />
      )}

      {produtoParaExcluir && (
        <ConfirmarAcaoModal
          titulo="Excluir produto"
          perigo
          confirmando={excluindoProduto}
          erro={erroExclusaoProduto}
          textoConfirmar="Excluir"
          mensagem={
            <>
              Deseja excluir definitivamente o produto <strong>{produtoParaExcluir.nome}</strong>? Esta ação deve ser
              usada somente para cadastros realizados por engano e não poderá ser desfeita. Produtos que já possuem
              utilização no sistema não podem ser excluídos.
            </>
          }
          onConfirmar={confirmarExclusaoProduto}
          onCancelar={fecharConfirmarExclusao}
          modalDS
        />
      )}
    </PaginaProdutos>
  );
}

export default function Catalogo() {
  return (
    <RequireAuth permissao={[PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR, PERMISSOES.PRODUTOS_PRODUCAO_VISUALIZAR]}>
      <CatalogoConteudo />
    </RequireAuth>
  );
}
