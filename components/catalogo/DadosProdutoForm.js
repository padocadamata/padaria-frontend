import { useEffect, useState } from 'react';
import { createClient } from '../../lib/supabase/client';
import { ordenarOpcoes } from '../../lib/ordenacao/opcoes';
import { useAuth } from '../../hooks/useAuth';
import { PERMISSOES, hasPermissao } from '../../lib/auth/permissoes';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Checkbox from '../ui/Checkbox';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Select from '../ui/Select';
import { cx } from '../../lib/design/cx';
import estilos from './catalogo.module.css';
import { UNIDADES_BASE, situacaoUnidadeBase, unidadePadrao } from '../../lib/produtos/apresentacoes';
import { dataLocalHoje } from '../../lib/data/dataLocal';

// Mesmo componente para /catalogo/novo (produto=null) e para o Card
// "Dados do produto" de /catalogo/[id] (produto preenchido) — mesmo
// padrão de components/fornecedores/FornecedorForm.js. Sem modal: os
// dois contextos já são páginas próprias (rota dedicada / card
// empilhado), não precisam de overlay.
//
// validar/montarPayload/mensagemErro são exportadas (além de usadas
// aqui dentro) para a edição inline da tabela em pages/catalogo.js
// reutilizar exatamente a mesma validação/payload/tratamento de erro
// deste formulário — nunca duas implementações da mesma regra podendo
// divergir.
//
// Seção/Categoria (migration 0028): secao_id/categoria_id (FK para
// catalogo_secoes/catalogo_categorias) são a ÚNICA fonte que este
// formulário lê e escreve a partir de agora -- produtos.secao/categoria
// (texto livre) continuam existindo no banco só como legado transitório,
// nunca mais gravados por aqui. '' representa "nenhuma classificação"
// (equivalente a NULL) no <select> -- ver montarPayload.
function estadoInicial(produto) {
  return {
    nome: produto?.nome || '',
    codigo_g3: produto?.codigo_g3 || '',
    codigo_barras: produto?.codigo_barras || '',
    secao_id: produto?.secao_id || '',
    categoria_id: produto?.categoria_id || '',
    unidade_medida: produto?.unidade_medida || '',
    ativo: produto ? !!produto.ativo : true,
    // Migration 0069 (Clientes): produto novo nasce NÃO disponível -- o
    // administrador marca quando fizer sentido (mesmo DEFAULT false do banco).
    disponivel_interesse_cliente: produto ? !!produto.disponivel_interesse_cliente : false,
    // Migration 0071 (Encomendas): mesmo princípio -- produto novo nasce NÃO
    // encomendável (DEFAULT false do banco).
    disponivel_encomenda: produto ? !!produto.disponivel_encomenda : false,
  };
}

export function validar(dados) {
  if (!dados.nome.trim()) {
    return 'Informe o nome do produto.';
  }
  return null;
}

// codigo_g3/codigo_barras vazios viram null explicitamente -- nunca
// string vazia (a CHECK do banco rejeitaria, e null é o valor correto
// para "produto sem esse código", não uma string vazia). secao_id/
// categoria_id: '' (nenhuma opção selecionada) também vira null --
// NUNCA envia secao/categoria (texto) no payload, mesmo que a coluna
// ainda exista no banco.
export function montarPayload(dados) {
  return {
    nome: dados.nome.trim(),
    codigo_g3: dados.codigo_g3.trim() || null,
    codigo_barras: dados.codigo_barras.trim() || null,
    secao_id: dados.secao_id || null,
    categoria_id: dados.categoria_id || null,
    unidade_medida: dados.unidade_medida.trim() || null,
    ativo: dados.ativo,
    // Só entra no payload quando o formulário completo o informa (edição
    // inline da listagem não tem esse campo e nunca o altera). Controla
    // apenas se o produto pode receber NOVOS interesses de clientes --
    // não apaga interesses, não mexe em receita, estoque, Produção ou
    // Pedidos.
    ...(typeof dados.disponivel_interesse_cliente === 'boolean' ? { disponivel_interesse_cliente: dados.disponivel_interesse_cliente } : {}),
    // Idem para encomendas: só controla se o produto pode entrar em NOVOS
    // itens de encomenda -- não altera encomendas já registradas.
    ...(typeof dados.disponivel_encomenda === 'boolean' ? { disponivel_encomenda: dados.disponivel_encomenda } : {}),
  };
}

export function mensagemErro(error) {
  if (!error) return '';
  const msg = error.message || '';

  if (error.code === '23505') {
    if (msg.includes('codigo_g3')) {
      return 'Já existe um produto com este código G3.';
    }
    if (msg.includes('codigo_barras')) {
      return 'Já existe um produto com este código de barras.';
    }
    return 'Já existe um produto com um dos códigos informados.';
  }

  if (error.code === '23514') {
    if (msg.includes('codigo_g3')) {
      return 'Código G3 não pode ser só espaços em branco.';
    }
    if (msg.includes('codigo_barras')) {
      return 'Código de barras não pode ser só espaços em branco.';
    }
    return 'Um dos campos não passou na validação do banco.';
  }

  // Auditoria manual de information_schema.columns em public.produtos
  // confirmou que só "nome" é NOT NULL (codigo_barras, codigo_g3, secao,
  // categoria, unidade_medida, preco_unitario, estoque_minimo são todos
  // nullable) -- então 23502 não deveria acontecer no uso normal deste
  // formulário. Mantido mesmo assim como proteção defensiva: extrai o
  // nome da coluna da própria mensagem do Postgres em vez de travar numa
  // mensagem genérica, caso o banco mude no futuro sem o frontend saber.
  if (error.code === '23502') {
    const coluna = msg.match(/column "(.+?)"/)?.[1];
    return coluna
      ? `O campo "${coluna}" é obrigatório no banco e não pode ficar em branco.`
      : 'Um campo obrigatório não foi informado.';
  }

  // Defensivo: só acontece se secao_id/categoria_id apontar para uma
  // classificação excluída entre o carregamento do <select> e o salvar
  // (concorrência rara -- outra aba/usuário excluiu a classificação
  // enquanto esta tela estava aberta). RESTRICT/NO ACTION nas FKs
  // (migration 0028) faz o Postgres rejeitar em vez de aceitar um valor
  // órfão.
  if (error.code === '23503') {
    return 'A Seção ou Categoria selecionada não existe mais -- atualize a página e tente novamente.';
  }

  console.error('Erro ao salvar produto:', error);
  return 'Não foi possível salvar o produto. Tente novamente ou avise um administrador.';
}

// Reconhece os textos EXATOS que marcar_produto_producao/
// desmarcar_produto_producao (migration 0035) levantam, e devolve uma
// mensagem pré-escrita -- mesmo princípio de mensagemErro() acima e de
// mensagemErroExclusaoProduto() em pages/catalogo.js. Qualquer coisa não
// reconhecida cai no fallback genérico, nunca error.message bruto na UI.
export function mensagemErroProducao(error) {
  if (!error) return '';
  const msg = error.message || '';

  if (msg.includes('esta inativo no Catalogo')) {
    return 'O produto precisa estar ativo para ser marcado como Produto de Produção.';
  }
  if (msg.includes('mesmo Codigo G3')) {
    return 'Já existe outra extensão de Produção com o mesmo Código G3 deste produto -- corrija o conflito de cadastro antes de marcar.';
  }
  if (msg.includes('requer a permissao')) {
    return 'Você não tem permissão para alterar Produto de Produção.';
  }
  if (msg.includes('requer sessao autenticada')) {
    return 'Sua sessão expirou. Faça login novamente.';
  }
  if (msg.includes('nao encontrado')) {
    return 'Produto não encontrado. Recarregue a página.';
  }
  console.error('Erro em marcar/desmarcar Produto de Produção:', error);
  return 'Não foi possível atualizar o estado de Produto de Produção. Tente novamente ou avise um administrador.';
}

// Controle "Produto de Produção" -- usado tanto na criação (estado local,
// ainda sem produto_id) quanto na edição (estado real vindo do banco via
// catalogo_produto_id). Nunca um terceiro estado inventado: em edição,
// `checked` é sempre o retorno mais recente das RPCs marcar/desmarcar (ou
// da leitura inicial), nunca um valor otimista não confirmado.
function ControleProducao({ checked, disabled, processando, motivoDesabilitado, onChange }) {
  return (
    <div>
      <Checkbox
        rotulo={
          <>
            Em produção
            {processando && <span className={estilos.producaoAtualizando}> Atualizando...</span>}
          </>
        }
        checked={checked}
        disabled={disabled || processando}
        onChange={(e) => onChange(e.target.checked)}
        className={disabled ? estilos.producaoLabelDesabilitado : undefined}
      />
      <p className={estilos.producaoAjuda}>
        {disabled && motivoDesabilitado
          ? motivoDesabilitado
          : 'Habilita a Ficha Técnica. Desmarcar não apaga a ficha nem o histórico.'}
      </p>
    </div>
  );
}

export default function DadosProdutoForm({ produto, podeEditar, onCriado, onSalvo }) {
  const estaEditando = produto != null;
  const [dados, setDados] = useState(() => estadoInicial(produto));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const { permissoes } = useAuth();
  // Gate combinado exigido pelo backend (marcar_produto_producao/
  // desmarcar_produto_producao, migration 0035): as DUAS permissões,
  // não só catalogo_produtos.editar (já coberta por podeEditar, vindo do
  // pai). Backend continua sendo a autoridade final -- isto é só para a
  // UI não oferecer um controle que a RPC vai rejeitar.
  const podeAlterarProducao = podeEditar && hasPermissao(permissoes, PERMISSOES.PRODUTOS_PRODUCAO_EDITAR);

  // Seção/Categoria estruturadas (migration 0028) -- carregado sempre
  // (não só quando podeEditar): o modo leitura (CampoLeitura) também
  // precisa dessas listas para resolver o nome a partir de
  // produto.secao_id/categoria_id. RLS de catalogo_secoes/categorias já
  // exige catalogo_produtos.visualizar, a mesma permissão que dá acesso
  // a esta tela -- buscar aqui nunca expõe nada que o usuário não
  // pudesse ver de outra forma.
  const [secoes, setSecoes] = useState([]);
  const [categorias, setCategorias] = useState([]);

  useEffect(() => {
    let efeitoAtivo = true;

    async function carregarClassificacoes() {
      const supabase = createClient();
      const [{ data: secoesData }, { data: categoriasData }] = await Promise.all([
        supabase.from('catalogo_secoes').select('id, nome').order('nome'),
        supabase.from('catalogo_categorias').select('id, nome').order('nome'),
      ]);
      if (!efeitoAtivo) return;

      setSecoes(ordenarOpcoes(secoesData || []));
      setCategorias(ordenarOpcoes(categoriasData || []));
    }

    carregarClassificacoes();
    return () => {
      efeitoAtivo = false;
    };
  }, []);

  // Estado REAL de "Produto de Produção" em modo edição -- carregado do
  // banco via catalogo_produto_id, nunca inferido de receitas.nome/
  // codigo_g3. { carregado, receitaId, ativo }. Em modo criação este
  // estado não existe ainda (não há produto.id) -- ver produtoProducaoLocal.
  const [producaoEstado, setProducaoEstado] = useState({ carregado: false, receitaId: null, ativo: false });
  const [producaoErro, setProducaoErro] = useState('');
  const [producaoProcessando, setProducaoProcessando] = useState(false);

  useEffect(() => {
    if (!estaEditando) return undefined;

    let efeitoAtivo = true;

    async function carregarProducao() {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('receitas')
        .select('id, ativo')
        .eq('catalogo_produto_id', produto.id)
        .maybeSingle();

      if (!efeitoAtivo) return;

      if (error) {
        console.error('Erro ao carregar estado de Produto de Produção:', error);
        setProducaoEstado({ carregado: true, receitaId: null, ativo: false });
        return;
      }

      setProducaoEstado({ carregado: true, receitaId: data?.id || null, ativo: !!data?.ativo });
    }

    carregarProducao();
    return () => {
      efeitoAtivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estaEditando, produto?.id]);

  // Modo criação: checkbox é estado puramente local até o INSERT em
  // produtos existir -- não há produto_id para vincular ainda. Depois de
  // criado, marcar_produto_producao é chamado (ver salvar()) e a partir
  // daí a fonte de verdade volta a ser sempre o backend, igual à edição.
  const [produtoProducaoLocal, setProdutoProducaoLocal] = useState(false);

  // Aviso pós-criação quando o produto foi salvo com sucesso mas marcar
  // Produto de Produção falhou -- nunca finge que a marcação funcionou.
  // onCriado só é chamado quando o usuário confirma "Continuar", depois
  // de ler o aviso -- até lá o formulário permanece na tela.
  const [avisoPosCriacao, setAvisoPosCriacao] = useState(null); // { novoId, mensagem } | null

  function atualizarCampo(campo, valor) {
    setDados((atual) => ({ ...atual, [campo]: valor }));
  }

  function atualizarAtivo(valor) {
    setDados((atual) => ({ ...atual, ativo: valor }));
    // Produto de Produção nunca pode permanecer marcado (nem localmente,
    // em criação) quando o produto deixa de estar ativo -- não depende da
    // RPC rejeitar isso depois, a UI já impede o estado antes do save.
    if (!valor) {
      setProdutoProducaoLocal(false);
    }
  }

  // Chamada imediata ao clicar o checkbox em modo EDIÇÃO -- não fica
  // pendurada até "Salvar alterações" (marcar/desmarcar são ações
  // próprias, com sua própria RPC idempotente, não um campo de formulário
  // batelado com o resto). Trata ja_ativa/ja_desmarcado como sucesso
  // silencioso -- nunca apresenta erro para um resultado idempotente.
  // Desmarcar "Em produção": antes, mostra planejamentos futuros e lotes de
  // expositor em aberto (nada é apagado; só informa e pede confirmação).
  const [confirmarDesmarcar, setConfirmarDesmarcar] = useState(null);

  async function pedirDesmarcar() {
    setProducaoErro('');
    if (!producaoEstado.receitaId) {
      alternarProducao(false, true);
      return;
    }
    setProducaoProcessando(true);
    const supabase = createClient();
    const receitaId = producaoEstado.receitaId;
    const [planos, registros] = await Promise.all([
      supabase.from('planejamento_producao').select('id').eq('receita_id', receitaId).gte('data', dataLocalHoje()),
      supabase.from('producao_registros').select('id').eq('receita_id', receitaId),
    ]);
    let lotes = 0;
    const ids = (registros.data || []).map((r) => r.id);
    if (ids.length > 0) {
      const { data } = await supabase.from('producao_expositor_lotes').select('id').in('producao_registro_id', ids.slice(0, 500)).is('concluido_em', null);
      lotes = (data || []).length;
    }
    setProducaoProcessando(false);
    setConfirmarDesmarcar({ planejamentos: (planos.data || []).length, lotes });
  }

  async function alternarProducao(novoValor, confirmado = false) {
    if (!novoValor && !confirmado) {
      pedirDesmarcar();
      return;
    }
    setConfirmarDesmarcar(null);
    setProducaoErro('');
    setProducaoProcessando(true);

    const supabase = createClient();
    const nomeRpc = novoValor ? 'marcar_produto_producao' : 'desmarcar_produto_producao';
    const { data, error } = await supabase.rpc(nomeRpc, { p_produto_id: produto.id }).single();

    setProducaoProcessando(false);

    if (error) {
      setProducaoErro(mensagemErroProducao(error));
      return;
    }

    // Atualiza a partir do retorno real da RPC (produto_id, receita_id,
    // ativo, acao) -- nunca otimista, sempre o que o banco confirmou.
    setProducaoEstado({ carregado: true, receitaId: data.receita_id, ativo: data.ativo });
  }

  async function salvar() {
    const mensagemValidacao = validar(dados);
    if (mensagemValidacao) {
      setErro(mensagemValidacao);
      return;
    }

    setErro('');
    setSalvando(true);

    const supabase = createClient();
    const payload = montarPayload(dados);

    if (estaEditando) {
      // Transição ativo -> inativo com extensão de Produção ativa:
      // DESMARCA primeiro, nunca o inverso -- mesma ordem/raciocínio de
      // pages/catalogo.js:salvarEdicao(). Se desmarcar falhar, aborta
      // antes de tocar em produtos; se desmarcar funcionar e o UPDATE
      // abaixo falhar, o estado resultante (produto ainda ativo +
      // Produção já desmarcada) é válido, sem necessidade de reversão.
      const estaInativando = produto.ativo === true && payload.ativo === false;

      if (estaInativando && producaoEstado.ativo) {
        setProducaoProcessando(true);
        const { error: erroDesmarcar } = await supabase
          .rpc('desmarcar_produto_producao', { p_produto_id: produto.id })
          .single();
        setProducaoProcessando(false);

        if (erroDesmarcar) {
          setSalvando(false);
          setErro(`Não foi possível inativar: falha ao desmarcar Produto de Produção primeiro. ${mensagemErroProducao(erroDesmarcar)}`);
          return;
        }

        setProducaoEstado((atual) => ({ ...atual, ativo: false }));
      }

      const { error } = await supabase.from('produtos').update(payload).eq('id', produto.id);
      setSalvando(false);

      if (error) {
        setErro(mensagemErro(error));
        return;
      }

      onSalvo();
      return;
    }

    const { data, error } = await supabase.from('produtos').insert(payload).select('id').single();
    setSalvando(false);

    if (error) {
      setErro(mensagemErro(error));
      return;
    }

    const novoId = data.id;

    // Guarda dura, independente da UI já ter impedido isso antes: nunca
    // chamar marcar_produto_producao para um produto que acabou de ser
    // criado inativo -- não depender só da RPC rejeitar depois do INSERT.
    if (!produtoProducaoLocal || !dados.ativo) {
      onCriado(novoId);
      return;
    }

    // Produto já está salvo neste ponto -- uma falha aqui NÃO desfaz a
    // criação (nunca DELETE de contorno). Só avisa e deixa o usuário
    // decidir o próximo passo, em vez de fingir que Produto de Produção
    // foi marcado.
    setProducaoProcessando(true);
    const resultado = await supabase.rpc('marcar_produto_producao', { p_produto_id: novoId }).single();
    setProducaoProcessando(false);

    if (resultado.error) {
      setAvisoPosCriacao({
        novoId,
        mensagem: `Produto cadastrado com sucesso. Porém, não foi possível marcar "Produto de Produção": ${mensagemErroProducao(resultado.error)}`,
      });
      return;
    }

    onCriado(novoId);
  }

  if (!podeEditar) {
    const secaoNome = secoes.find((s) => s.id === produto.secao_id)?.nome;
    const categoriaNome = categorias.find((c) => c.id === produto.categoria_id)?.nome;
    return (
      <div className={estilos.grade}>
        <CampoLeitura rotulo="Nome" valor={produto.nome} />
        <CampoLeitura rotulo="Código G3" valor={produto.codigo_g3} />
        <CampoLeitura rotulo="Código de barras" valor={produto.codigo_barras} />
        <CampoLeitura rotulo="Seção" valor={secaoNome} />
        <CampoLeitura rotulo="Categoria" valor={categoriaNome} />
        <CampoLeitura rotulo="Unidade-base" valor={produto.unidade_medida} />
        <CampoLeitura rotulo="Status" valor={produto.ativo ? 'Ativo' : 'Inativo'} />
        <CampoLeitura rotulo="Disponível para interesse de clientes" valor={produto.disponivel_interesse_cliente ? 'Sim' : 'Não'} />
        <CampoLeitura rotulo="Disponível para encomenda" valor={produto.disponivel_encomenda ? 'Sim' : 'Não'} />
        <CampoLeitura
          rotulo="Produto de Produção"
          valor={producaoEstado.carregado ? (producaoEstado.ativo ? 'Sim' : 'Não') : 'Carregando...'}
        />
      </div>
    );
  }

  if (avisoPosCriacao) {
    return (
      <div>
        <p className={estilos.avisoPosCriacao}>{avisoPosCriacao.mensagem}</p>
        <div className={estilos.rodape}>
          <Button onClick={() => onCriado(avisoPosCriacao.novoId)}>Continuar para o produto</Button>
        </div>
      </div>
    );
  }

  // Motivo de desabilitado do controle de Produção -- distinto para
  // permissão faltando vs. produto inativo, para o usuário entender por
  // que não consegue interagir.
  let motivoProducaoDesabilitado = null;
  if (!podeAlterarProducao) {
    motivoProducaoDesabilitado = 'Você não tem permissão para alterar Produto de Produção.';
  } else if (!dados.ativo) {
    motivoProducaoDesabilitado = 'O produto precisa estar ativo para ser marcado como Produto de Produção.';
  }

  return (
    <div>
      <div className={cx(estilos.grade, estilos.secao)}>
        <Field label="Nome *">
          <Input type="text" value={dados.nome} onChange={(e) => atualizarCampo('nome', e.target.value)} />
        </Field>

        <Field label="Código G3">
          <Input
            type="text"
            value={dados.codigo_g3}
            onChange={(e) => atualizarCampo('codigo_g3', e.target.value)}
            placeholder="Opcional"
          />
        </Field>

        <Field label="Código de barras">
          <Input
            type="text"
            value={dados.codigo_barras}
            onChange={(e) => atualizarCampo('codigo_barras', e.target.value)}
            placeholder="Opcional"
          />
        </Field>

        <Field label="Seção">
          <Select value={dados.secao_id} onChange={(e) => atualizarCampo('secao_id', e.target.value)}>
            <option value="">— Nenhuma —</option>
            {secoes.map((s) => (
              <option key={s.id} value={s.id}>{s.nome}</option>
            ))}
          </Select>
        </Field>

        <Field label="Categoria">
          <Select value={dados.categoria_id} onChange={(e) => atualizarCampo('categoria_id', e.target.value)}>
            <option value="">— Nenhuma —</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>{c.nome}</option>
            ))}
          </Select>
        </Field>

        <Field
          label="Unidade-base"
          dica="Base para comparar preços e controlar estoque (a compra pode vir em outra apresentação)."
        >
          <Select value={dados.unidade_medida} onChange={(e) => atualizarCampo('unidade_medida', e.target.value)}>
            <option value="">— Selecione —</option>
            {UNIDADES_BASE.map((u) => (
              <option key={u.valor} value={u.valor}>{u.rotulo}</option>
            ))}
            {dados.unidade_medida && !UNIDADES_BASE.some((u) => u.valor === dados.unidade_medida) && (
              <option value={dados.unidade_medida}>{dados.unidade_medida} (atual, fora do padrão)</option>
            )}
          </Select>
          {situacaoUnidadeBase(dados.unidade_medida) === 'grafia' && (
            <p className={estilos.producaoAjuda}>
              Grafia antiga de {unidadePadrao(dados.unidade_medida)}: selecione {unidadePadrao(dados.unidade_medida)} para padronizar (as quantidades não mudam).
            </p>
          )}
          {situacaoUnidadeBase(dados.unidade_medida) === 'fora_do_padrao' && (
            <p className={estilos.producaoAjuda}>
              Fora do padrão (provavelmente uma embalagem). Trocar não converte compras nem estoque antigos: cadastre antes a composição em Comercial.
            </p>
          )}
          {estaEditando && produto.unidade_medida && dados.unidade_medida !== produto.unidade_medida && unidadePadrao(dados.unidade_medida) !== unidadePadrao(produto.unidade_medida) && (
            <Alert tom="warning" className={estilos.mensagem}>
              Unidade-base: {produto.unidade_medida} → {dados.unidade_medida || '—'}. Compras antigas mantêm a unidade registrada (fora da comparação sem conversão comprovada) e o estoque pede nova conferência.
            </Alert>
          )}
        </Field>
      </div>

      <div className={estilos.opcoesProduto}>
        {estaEditando && (
          <Checkbox
            rotulo="Produto ativo"
            checked={dados.ativo}
            onChange={(e) => atualizarAtivo(e.target.checked)}
          />
        )}

        {/* Migration 0069 (Clientes): só controla NOVOS interesses de clientes. */}
        <Checkbox
          rotulo="Disponível para interesse de clientes"
          checked={dados.disponivel_interesse_cliente}
          onChange={(e) => setDados((atual) => ({ ...atual, disponivel_interesse_cliente: e.target.checked }))}
        />

        {/* Migration 0071 (Encomendas): só controla NOVOS itens de encomenda. */}
        <Checkbox
          rotulo="Disponível para encomenda"
          checked={dados.disponivel_encomenda}
          onChange={(e) => setDados((atual) => ({ ...atual, disponivel_encomenda: e.target.checked }))}
        />

        {/* Produto de Produção: em edição, reflete o estado REAL (banco),
            ação imediata via RPC. Em criação, estado local até o INSERT
            existir -- convertido em marcar_produto_producao() logo depois. */}
        {estaEditando ? (
          <ControleProducao
            checked={producaoEstado.ativo}
            disabled={!podeAlterarProducao || !dados.ativo || !producaoEstado.carregado}
            processando={producaoProcessando}
            motivoDesabilitado={
              !producaoEstado.carregado ? 'Carregando estado de Produto de Produção...' : motivoProducaoDesabilitado
            }
            onChange={alternarProducao}
          />
        ) : (
          <ControleProducao
            checked={produtoProducaoLocal}
            disabled={!podeAlterarProducao || !dados.ativo}
            processando={false}
            motivoDesabilitado={motivoProducaoDesabilitado}
            onChange={setProdutoProducaoLocal}
          />
        )}
      </div>

      {producaoErro && <Alert tom="danger" className={estilos.mensagem}>{producaoErro}</Alert>}
      {confirmarDesmarcar && (
        <Alert tom="warning" className={estilos.mensagem}>
          <p style={{ margin: 0 }}>
            Ao desmarcar <strong>Em produção</strong>: este produto tem <strong>{confirmarDesmarcar.planejamentos}</strong>{' '}
            {confirmarDesmarcar.planejamentos === 1 ? 'planejamento futuro' : 'planejamentos futuros'} e <strong>{confirmarDesmarcar.lotes}</strong>{' '}
            {confirmarDesmarcar.lotes === 1 ? 'lote no expositor em aberto' : 'lotes no expositor em aberto'}. Nada será apagado: a Ficha Técnica, os registros, o planejamento e os lotes ficam preservados.
          </p>
          <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
            <Button variante="secondary" onClick={() => setConfirmarDesmarcar(null)}>Manter em produção</Button>
            <Button onClick={() => alternarProducao(false, true)}>Desmarcar</Button>
          </div>
        </Alert>
      )}

      {erro && <Alert tom="danger" className={estilos.mensagem}>{erro}</Alert>}

      <div className={estilos.rodape}>
        <Button onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando...' : estaEditando ? 'Salvar alterações' : 'Criar produto'}
        </Button>
      </div>
    </div>
  );
}

function CampoLeitura({ rotulo, valor }) {
  return (
    <div>
      <div className={estilos.leituraRotulo}>{rotulo}</div>
      <div className={estilos.leituraValor}>{valor || '—'}</div>
    </div>
  );
}
