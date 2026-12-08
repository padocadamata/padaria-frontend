import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import RequireAuth from '../../components/RequireAuth';
import DadosProdutoForm from '../../components/catalogo/DadosProdutoForm';
import FornecedoresDoProduto from '../../components/catalogo/FornecedoresDoProduto';
import HistoricoComprasDoProduto from '../../components/catalogo/HistoricoComprasDoProduto';
import ReceitaProducaoForm from '../../components/producao/ReceitaProducaoForm';
import EstoqueDoProduto from '../../components/produtos/EstoqueDoProduto';
import IndicadoresCompra from '../../components/pedidos/IndicadoresCompra';
import PageShell from '../../components/shell/PageShell';
import PageHeader from '../../components/ui/PageHeader';
import SubNav from '../../components/ui/SubNav';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { PERMISSOES, hasPermissao } from '../../lib/auth/permissoes';
import { createClient } from '../../lib/supabase/client';
import { ordenarOpcoes } from '../../lib/ordenacao/opcoes';
import { nomeExibicaoFornecedor as nomeFornecedor } from '../../lib/fornecedores/nomeExibicao';
import { reduzirIndicadoresCompra } from '../../lib/pedidos/indicadoresCompra';
import { lerEmLotes } from '../../lib/supabase/lerEmLotes';
import { resumoSacos } from '../../lib/produtos/estoque';
import { useAuth } from '../../hooks/useAuth';
import estilos from '../../components/catalogo/catalogo.module.css';
import estilosProdutos from '../../components/produtos/produtos.module.css';

function nomeExibicaoFornecedor(fornecedor) {
  return nomeFornecedor(fornecedor, '(sem nome)');
}

const ABAS = [
  { chave: 'gerais', rotulo: 'Dados gerais' },
  { chave: 'comercial', rotulo: 'Comercial' },
  { chave: 'ficha', rotulo: 'Ficha Técnica' },
  { chave: 'estoque', rotulo: 'Estoque' },
  { chave: 'compras', rotulo: 'Compras' },
];

// Cadastro ÚNICO do produto (frente Produtos/Estoque/Compras): subabas Dados
// gerais, Comercial, Ficha Técnica (antes Produção > Produtos), Estoque e
// Compras. Cada subaba só aparece -- e só consulta -- com a permissão dela:
//  - Dados gerais: Catálogo (com só Produção, leitura de nome/código/unidade);
//  - Comercial e Compras: catalogo_produtos.visualizar (RLS de fornecedores
//    e do histórico já bloqueia no banco);
//  - Ficha Técnica: produtos_producao.visualizar (editar: .editar, RLS);
//  - Estoque: estoque.visualizar (gravação por permissão de campo, 0085).
// A subaba vem de ?aba= (links da Produção usam ?aba=ficha).
function ProdutoDetalheConteudo() {
  const router = useRouter();
  const { id } = router.query;
  const { permissoes } = useAuth();
  const podeVerCatalogo = hasPermissao(permissoes, PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR);
  const podeEditar = hasPermissao(permissoes, PERMISSOES.CATALOGO_PRODUTOS_EDITAR);
  const podeVerFicha = hasPermissao(permissoes, PERMISSOES.PRODUTOS_PRODUCAO_VISUALIZAR);
  const podeVerEstoque = hasPermissao(permissoes, PERMISSOES.ESTOQUE_VISUALIZAR);
  const podeConferir = hasPermissao(permissoes, PERMISSOES.ESTOQUE_CONFERIR);
  const podeConfigurar = hasPermissao(permissoes, PERMISSOES.ESTOQUE_CONFIGURAR);
  const podeVerSacos = hasPermissao(permissoes, PERMISSOES.PRODUCAO_SACOS_VISUALIZAR);

  const abasPermitidas = useMemo(
    () =>
      ABAS.filter((a) => {
        if (a.chave === 'gerais') return true;
        if (a.chave === 'comercial' || a.chave === 'compras') return podeVerCatalogo;
        if (a.chave === 'ficha') return podeVerFicha;
        if (a.chave === 'estoque') return podeVerEstoque;
        return false;
      }),
    [podeVerCatalogo, podeVerFicha, podeVerEstoque]
  );
  const abaPedida = typeof router.query.aba === 'string' ? router.query.aba : 'gerais';
  const aba = abasPermitidas.some((a) => a.chave === abaPedida) ? abaPedida : 'gerais';

  const [produto, setProduto] = useState(null);
  const [configuracoes, setConfiguracoes] = useState([]);
  const [lancamentos, setLancamentos] = useState([]);
  const [indicadores, setIndicadores] = useState({ estado: 'carregando', dados: null });
  const [fornecedores, setFornecedores] = useState([]);
  const [receita, setReceita] = useState(null);
  const [tiposProducao, setTiposProducao] = useState([]);
  const [gruposProducao, setGruposProducao] = useState([]);
  const [registroEstoque, setRegistroEstoque] = useState(null);
  const [saldoSacos, setSaldoSacos] = useState(null);

  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  const [recarregarTick, setRecarregarTick] = useState(0);

  useEffect(() => {
    if (!id) return undefined;
    let efeitoAtivo = true;

    async function carregarTudo() {
      setCarregando(true);
      setErroCarga('');
      const supabase = createClient();

      const { data: produtoRow, error: erroProduto } = await supabase
        .from('produtos')
        .select('id, nome, codigo_g3, codigo_barras, secao_id, categoria_id, unidade_medida, ativo, disponivel_interesse_cliente, disponivel_encomenda')
        .eq('id', id)
        .single();
      if (!efeitoAtivo) return;
      if (erroProduto || !produtoRow) {
        setErroCarga('Produto não encontrado.');
        setCarregando(false);
        return;
      }

      const vazio = Promise.resolve({ data: null, error: null });
      const [
        { data: fornecedoresRows },
        { data: configuracoesRows },
        { data: lancamentosRows },
        { data: receitaRow },
        { data: tiposRows },
        { data: gruposRows },
        { data: estoqueRow },
      ] = await Promise.all([
        podeVerCatalogo
          ? supabase.from('fornecedores').select('id, nome, nome_fantasia, razao_social, ativo').order('nome_fantasia', { ascending: true, nullsFirst: false })
          : vazio,
        podeVerCatalogo
          ? supabase
              .from('produto_fornecedores')
              .select('id, fornecedor_id, unidade_comercial, apresentacao, quantidade_embalagem, codigo_produto_fornecedor, observacao, ativo, controla_sacos_fechados, peso_por_saco_kg, composicao_qtd, composicao_conteudo, composicao_unidade, habitual')
              .eq('produto_id', id)
          : vazio,
        // Histórico INTEIRO do produto, em lotes (o PostgREST corta em 1000
        // linhas sem erro). A mesma leitura alimenta a tabela e os
        // indicadores de preço -- sem segunda consulta ao histórico.
        podeVerCatalogo
          ? lerEmLotes(() =>
              supabase
                .from('produtos_historico_compras')
                .select('id, produto_id, fornecedor_id, pedido_item_id, criado_em, unidade_comercial, quantidade_comercial, preco_unitario_comercial, fator_conversao_base, preco_unitario_base, data_compra, origem, observacao, produto_fornecedor_id, unidade_base_no_momento, apresentacao_descricao, regularizado_em, regularizacao_motivo, fator_original, unidade_comercial_original, unidade_base_regularizada, conversao_status, unidade_base_presumida')
                .eq('produto_id', id)
                .order('data_compra', { ascending: false })
                .order('criado_em', { ascending: false })
                .order('id', { ascending: false })
            )
          : vazio,
        podeVerFicha
          ? supabase
              .from('receitas')
              .select('id, catalogo_produto_id, tipo, grupo, descricao, temp_forno_celsius, tempo_coccao_minutos, tempo_fermentacao_natural_horas, tempo_fermentacao_climatica_horas, ativo, controlado_producao, rendimento_quantidade, unidade_medida_saida, controlar_expositor, prazo_expositor_dias')
              .eq('catalogo_produto_id', id)
              .maybeSingle()
          : vazio,
        podeVerFicha ? supabase.from('producao_tipos').select('valor, ativo').order('valor') : vazio,
        podeVerFicha ? supabase.from('producao_grupos').select('valor, ativo').order('valor') : vazio,
        podeVerEstoque ? supabase.from('produtos_estoque').select('*').eq('produto_id', id).maybeSingle() : vazio,
      ]);
      if (!efeitoAtivo) return;

      const fornecedoresList = fornecedoresRows || [];
      const nomesPorId = new Map(fornecedoresList.map((f) => [f.id, nomeExibicaoFornecedor(f)]));
      const configs = (configuracoesRows || []).map((c) => ({ ...c, fornecedorNome: nomesPorId.get(c.fornecedor_id) || '—' }));

      // Saldo de sacos fechados por configuração (só com permissão de Sacos).
      let saldo = null;
      const idsSacos = configs.filter((c) => c.ativo && c.controla_sacos_fechados).map((c) => c.id);
      if (podeVerSacos && idsSacos.length > 0) {
        const { data: movs, error: erroMovs } = await lerEmLotes(() =>
          supabase
            .from('sacos_fechados_movimentacoes')
            .select('id, produto_fornecedor_id, quantidade_sacos')
            .in('produto_fornecedor_id', idsSacos)
            .order('id', { ascending: true })
        );
        if (!erroMovs) {
          saldo = new Map();
          for (const m of movs || []) saldo.set(m.produto_fornecedor_id, (saldo.get(m.produto_fornecedor_id) || 0) + Number(m.quantidade_sacos));
        }
      }
      if (!efeitoAtivo) return;

      setProduto(produtoRow);
      setFornecedores(fornecedoresList);
      setConfiguracoes(configs);
      setLancamentos((lancamentosRows || []).map((l) => ({ ...l, fornecedorNome: nomesPorId.get(l.fornecedor_id) || '—' })));
      setReceita(receitaRow ? { ...receitaRow, produtos: { nome: produtoRow.nome, codigo_g3: produtoRow.codigo_g3 } } : null);
      setTiposProducao(tiposRows || []);
      setGruposProducao(gruposRows || []);
      setRegistroEstoque(estoqueRow || null);
      setSaldoSacos(saldo);
      setCarregando(false);

      if (podeVerCatalogo) {
        if (lancamentosRows == null) {
          setIndicadores({ estado: 'erro', dados: null });
        } else {
          // Mesma regra única (lib/pedidos/indicadoresCompra), sobre o histórico já lido.
          const dados = reduzirIndicadoresCompra(lancamentosRows, new Map([[id, produtoRow.unidade_medida || null]])).get(id) || null;
          const ativoPorId = new Map(fornecedoresList.map((f) => [f.id, f.ativo !== false]));
          if (dados) {
            for (const r of [dados.ultimaCompra, dados.ultimoComparavel, dados.menorHistorico]) {
              if (!r) continue;
              r.fornecedor = nomesPorId.get(r.fornecedorId) || null;
              r.fornecedorAtivo = ativoPorId.get(r.fornecedorId) ?? null;
            }
          }
          setIndicadores({ estado: 'pronto', dados });
        }
      }
    }

    carregarTudo();
    return () => {
      efeitoAtivo = false;
    };
  }, [id, recarregarTick, podeVerCatalogo, podeVerFicha, podeVerEstoque, podeVerSacos]);

  function recarregar() {
    setRecarregarTick((tick) => tick + 1);
  }

  if (carregando) {
    return (
      <PageShell titulo="Produtos">
        <p className={estilos.carregando} role="status">Carregando…</p>
      </PageShell>
    );
  }

  if (erroCarga || !produto) {
    return (
      <PageShell titulo="Produtos">
        <Alert tom="danger" className={estilos.mensagem}>{erroCarga || 'Produto não encontrado.'}</Alert>
        <Button onClick={() => router.push('/catalogo')}>Voltar</Button>
      </PageShell>
    );
  }

  const fornecedoresAtivos = ordenarOpcoes(fornecedores.filter((f) => f.ativo).map((f) => ({ id: f.id, nome: nomeExibicaoFornecedor(f) })));
  const configuracoesAtivas = configuracoes.filter((c) => c.ativo);
  const sacos = resumoSacos(configuracoes, podeVerSacos ? saldoSacos || new Map() : null, produto.unidade_medida);
  const emProducao = !!receita?.ativo && produto.ativo;
  const itensAbas = abasPermitidas.map((a) => ({ chave: a.chave, rotulo: a.rotulo, href: { pathname: `/catalogo/${produto.id}`, query: a.chave === 'gerais' ? {} : { aba: a.chave } } }));

  return (
    <PageShell titulo={produto.nome}>
      <PageHeader
        titulo={produto.nome}
        subtitulo={
          <span className={estilos.empilhadoLinha}>
            {produto.codigo_g3 ? `Código G3 ${produto.codigo_g3} · ` : ''}
            {produto.unidade_medida || 'sem unidade-base'} · <Badge tom={produto.ativo ? 'success' : 'neutral'}>{produto.ativo ? 'Ativo' : 'Inativo'}</Badge>{' '}
            {emProducao && <Badge tom="info">Em produção</Badge>} {registroEstoque?.controlar && <Badge tom="warning">Controla estoque</Badge>}
          </span>
        }
        acoes={
          <Button variante="secondary" onClick={() => router.push('/catalogo')}>
            ← Voltar para Produtos
          </Button>
        }
      />

      <div className={estilosProdutos.abasProduto}>
        <SubNav itens={itensAbas} ativo={aba} rotulo="Seções do produto" />
      </div>

      <div className={estilos.cards}>
        {aba === 'gerais' &&
          (podeVerCatalogo ? (
            <Card titulo="Dados gerais">
              <DadosProdutoForm produto={produto} podeEditar={podeEditar} onSalvo={recarregar} />
            </Card>
          ) : (
            <Card titulo="Dados gerais">
              <div className={estilosProdutos.leitura}>
                <div>
                  <div className={estilosProdutos.leituraRotulo}>Nome</div>
                  {produto.nome}
                </div>
                <div>
                  <div className={estilosProdutos.leituraRotulo}>Código G3</div>
                  {produto.codigo_g3 || '—'}
                </div>
                <div>
                  <div className={estilosProdutos.leituraRotulo}>Unidade-base</div>
                  {produto.unidade_medida || '—'}
                </div>
              </div>
              <p className={estilosProdutos.ajuda}>Dados comerciais, estoque e compras exigem permissões próprias.</p>
            </Card>
          ))}

        {aba === 'comercial' && (
          <Card>
            <FornecedoresDoProduto
              produtoId={produto.id}
              produtoUnidadeMedida={produto.unidade_medida}
              configuracoes={configuracoes}
              fornecedoresAtivos={fornecedoresAtivos}
              podeEditar={podeEditar}
              onRecarregar={recarregar}
            />
          </Card>
        )}

        {aba === 'ficha' && (
          <Card titulo="Ficha Técnica">
            {!receita || !emProducao ? (
              <p className={estilosProdutos.vazio}>
                Este produto não está em produção. Marque <strong>Em produção</strong> em Dados gerais para habilitar a Ficha Técnica
                {receita ? ' (a ficha anterior foi preservada e volta como estava).' : '.'}
              </p>
            ) : (
              <ReceitaProducaoForm
                key={receita.id}
                receita={receita}
                tiposProducao={tiposProducao}
                gruposProducao={gruposProducao}
                embutido
                onFechar={() => {}}
                onSalvo={recarregar}
              />
            )}
          </Card>
        )}

        {aba === 'estoque' && (
          <Card titulo="Estoque">
            <EstoqueDoProduto
              key={registroEstoque?.atualizado_em || 'novo'}
              produto={produto}
              registro={registroEstoque}
              configuracoes={configuracoes}
              sacos={sacos}
              podeConferir={podeConferir}
              podeConfigurar={podeConfigurar}
              onSalvo={recarregar}
            />
          </Card>
        )}

        {aba === 'compras' && (
          <>
            <Card titulo="Resumo de preços">
              <IndicadoresCompra
                indicadores={indicadores.dados}
                unidadeBase={produto.unidade_medida}
                variante="detalhado"
                carregando={indicadores.estado === 'carregando'}
                erro={indicadores.estado === 'erro'}
              />
            </Card>
            <Card>
              <HistoricoComprasDoProduto
                produtoId={produto.id}
                unidadeBase={produto.unidade_medida}
                lancamentos={lancamentos}
                configuracoesComerciais={configuracoesAtivas}
                fornecedoresAtivos={fornecedoresAtivos}
                podeEditar={podeEditar}
                onRecarregar={recarregar}
              />
            </Card>
          </>
        )}
      </div>
    </PageShell>
  );
}

export default function ProdutoDetalhe() {
  return (
    <RequireAuth permissao={[PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR, PERMISSOES.PRODUTOS_PRODUCAO_VISUALIZAR, PERMISSOES.ESTOQUE_VISUALIZAR]}>
      <ProdutoDetalheConteudo />
    </RequireAuth>
  );
}
