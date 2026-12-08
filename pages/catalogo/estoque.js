import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import RequireAuth from '../../components/RequireAuth';
import PaginaProdutos from '../../components/produtos/PaginaProdutos';
import IncluirSolicitacoesModal from '../../components/produtos/IncluirSolicitacoesModal';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import DataTable from '../../components/ui/DataTable';
import EmptyState from '../../components/ui/EmptyState';
import Field from '../../components/ui/Field';
import FilterBar from '../../components/ui/FilterBar';
import Input from '../../components/ui/Input';
import Modal from '../../components/ui/Modal';
import Select from '../../components/ui/Select';
import Paginacao, { paginarLista } from '../../components/Paginacao';
import { PERMISSOES, hasPermissao } from '../../lib/auth/permissoes';
import { createClient } from '../../lib/supabase/client';
import { useAuth } from '../../hooks/useAuth';
import { useOrdenacao } from '../../lib/ordenacao/useOrdenacao';
import { useFiltrosPersistidos } from '../../lib/filtros/useFiltrosPersistidos';
import { FILTROS_ESTOQUE } from '../../lib/filtros/telas';
import { carregarContextoEstoque } from '../../lib/produtos/carregarContextoEstoque';
import {
  DIAS_SEMANA, SITUACOES_ESTOQUE, coberturaNecessidade, contarPendencias, itemParaGravar, lerQuantidadeDigitada, linhaEstoque, textoDias,
} from '../../lib/produtos/estoque';
import { formatarNumero, normalizarCodigoUnidade } from '../../lib/produtos/apresentacoes';
import { mensagemErroEstoque } from '../../lib/produtos/mensagensEstoque';
import estilos from '../../components/produtos/estoque.module.css';

const TAMANHOS = ['10', '20', '50', '100'];

function textoNumero(v) {
  return v == null ? '' : String(v).replace('.', ',');
}

function formatarConferencia(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// Produtos > Estoque (migration 0085): conferência física manual, mínimo e
// necessidade de compra. Nada aqui movimenta estoque sozinho.
//  - edições, confirmações e seleções ficam em memória por produto_id e
//    SOBREVIVEM a filtros, ordenação e paginação; um único "Salvar" grava
//    tudo (salvar_estoque_lote), com conflito por linha se outra pessoa
//    salvou depois que a tela abriu;
//  - vazio = não informado (≠ 0); "✓" confirma a conferência sem mudar o
//    número; mudar só o mínimo não é conferência;
//  - Sacos Fechados: saldo de sacos fechados (só leitura, sem sacos
//    abertos) e mínimo em sacos;
//  - Enter/↓/↑ mudam de linha na mesma coluna; Esc desfaz a célula.
function EstoqueConteudo() {
  const { permissoes } = useAuth();
  const podeConferir = hasPermissao(permissoes, PERMISSOES.ESTOQUE_CONFERIR);
  const podeConfigurar = hasPermissao(permissoes, PERMISSOES.ESTOQUE_CONFIGURAR);
  const podeSolicitar = hasPermissao(permissoes, PERMISSOES.PEDIDOS_SOLICITACOES_INSERIR);

  const [ctx, setCtx] = useState(null);
  const [erro, setErro] = useState('');
  const [tick, setTick] = useState(0);
  const [pendentes, setPendentes] = useState({});
  const [rascunho, setRascunho] = useState({});
  const [selecionados, setSelecionados] = useState(() => new Set());
  const [conflitos, setConflitos] = useState(() => new Set());
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState(null);
  const [pagina, setPagina] = useState(1);
  const [modalSolicitacao, setModalSolicitacao] = useState(null);
  const [modalDias, setModalDias] = useState(false);
  const [diasLote, setDiasLote] = useState([]);

  const filtros = useFiltrosPersistidos('catalogo.estoque', FILTROS_ESTOQUE);
  const { busca, secaoId, categoriaId, situacao: filtroSituacao, controla, porPagina } = filtros.valores;
  const ordenacao = useOrdenacao({ inicial: { chave: 'nome', direcao: 'asc' }, aoMudar: () => setPagina(1), persistirEm: 'catalogo.estoque' });

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      setErro('');
      const r = await carregarContextoEstoque(createClient(), permissoes);
      if (!ativo) return;
      if (r.erro) {
        console.error('Erro ao carregar o estoque:', r.erro);
        setErro('Não foi possível carregar o estoque agora.');
        return;
      }
      setCtx(r);
    }
    if (permissoes) carregar();
    return () => {
      ativo = false;
    };
  }, [permissoes, tick]);

  // Aviso ao sair com alterações não salvas.
  const qtdPendencias = contarPendencias(pendentes);
  useEffect(() => {
    if (qtdPendencias === 0) return undefined;
    const aviso = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', aviso);
    return () => window.removeEventListener('beforeunload', aviso);
  }, [qtdPendencias]);

  const secoesPorId = useMemo(() => new Map((ctx?.secoes || []).map((s) => [s.id, s.nome])), [ctx]);
  const categoriasPorId = useMemo(() => new Map((ctx?.categorias || []).map((c) => [c.id, c.nome])), [ctx]);

  // Linha efetiva = registro gravado + alterações pendentes (para situação/necessidade ao vivo).
  const linhas = useMemo(() => {
    if (!ctx) return [];
    return ctx.produtos
      .filter((p) => p.ativo)
      .map((p) => {
        const registro = ctx.estoquePorProduto.get(p.id) || null;
        const pend = pendentes[p.id] || {};
        const efetivo = registro || pend.controlar !== undefined || pend.estoque_minimo !== undefined ? { ...(registro || { unidade_controle: ctx.sacosPorProduto.get(p.id)?.unico ? 'saco' : p.unidade_medida, fator_controle: 1, unidade_base_controle: p.unidade_medida, peso_saco_kg_controle: ctx.sacosPorProduto.get(p.id)?.pesoUnico ?? null }), ...pend } : null;
        const linha = linhaEstoque({ produto: p, registro: efetivo, sacos: ctx.sacosPorProduto.get(p.id) || null });
        return {
          ...p,
          registro,
          linha,
          pend,
          secaoNome: secoesPorId.get(p.secao_id) || null,
          categoriaNome: categoriasPorId.get(p.categoria_id) || null,
          pendentesSol: ctx.pendentesPorProduto.get(p.id) || [],
          aguardando: ctx.aguardandoPorProduto.get(p.id) || [],
          cobertura: coberturaNecessidade({
            necessidadeBase: linha.necessidadeBase,
            unidadeBase: p.unidade_medida,
            solicitacoes: ctx.pendentesPorProduto.get(p.id) || [],
            pedidos: ctx.aguardandoPorProduto.get(p.id) || [],
          }),
        };
      });
  }, [ctx, pendentes, secoesPorId, categoriasPorId]);

  const buscaNorm = busca.trim().toLowerCase();
  const filtradas = linhas.filter((l) => {
    if (controla === 'sim' && !l.linha.controlar) return false;
    if (controla === 'nao' && l.linha.controlar) return false;
    if (secaoId === 'sem' ? !!l.secao_id : secaoId !== 'todas' && l.secao_id !== secaoId) return false;
    if (categoriaId === 'sem' ? !!l.categoria_id : categoriaId !== 'todas' && l.categoria_id !== categoriaId) return false;
    if (filtroSituacao === 'sacos' && !l.linha.ehSaco) return false;
    if (!['todas', 'sacos'].includes(filtroSituacao) && l.linha.situacao !== filtroSituacao) return false;
    if (buscaNorm && !(l.nome || '').toLowerCase().includes(buscaNorm) && !(l.codigo_g3 || '').toLowerCase().includes(buscaNorm)) return false;
    return true;
  });

  const kpis = useMemo(() => {
    const controladas = linhas.filter((l) => l.linha.controlar);
    const contar = (s) => controladas.filter((l) => l.linha.situacao === s).length;
    return {
      abaixo: contar('abaixo'),
      limite: contar('limite'),
      semconf: contar('semconf'),
      alterada: contar('alterada'),
      abertos: controladas.filter((l) => l.pendentesSol.length || l.aguardando.length).length,
      controladas: controladas.length,
    };
  }, [linhas]);

  function definirPendente(produtoId, campo, valor) {
    setPendentes((atual) => {
      const reg = ctx.estoquePorProduto.get(produtoId);
      const original = reg ? (campo === 'controlar' ? !!reg.controlar : reg[campo] != null ? (Array.isArray(reg[campo]) ? reg[campo] : Number(reg[campo])) : null) : campo === 'controlar' ? false : null;
      const p = { ...(atual[produtoId] || {}) };
      const igual = Array.isArray(valor) ? JSON.stringify([...valor].sort()) === JSON.stringify([...(original || [])].sort()) : valor === original;
      if (igual && campo !== 'confirmar_conferencia') delete p[campo];
      else p[campo] = valor;
      const novo = { ...atual };
      if (Object.keys(p).length === 0) delete novo[produtoId];
      else novo[produtoId] = p;
      return novo;
    });
  }

  function confirmarCelula(produtoId, campo) {
    const chave = `${produtoId}:${campo}`;
    if (!(chave in rascunho)) return true;
    const valor = lerQuantidadeDigitada(rascunho[chave]);
    if (valor === undefined) {
      setMensagem({ tom: 'danger', texto: 'Digite um número maior ou igual a zero, ou deixe vazio para "não informado".' });
      return false;
    }
    definirPendente(produtoId, campo, valor);
    setRascunho(({ [chave]: _x, ...resto }) => resto);
    return true;
  }

  function teclaCelula(e, produtoId, campo) {
    if (e.key === 'Escape') {
      setRascunho(({ [`${produtoId}:${campo}`]: _x, ...resto }) => resto);
      setPendentes((atual) => {
        if (!atual[produtoId]) return atual;
        const { [campo]: _y, ...resto } = atual[produtoId];
        const novo = { ...atual };
        if (Object.keys(resto).length === 0) delete novo[produtoId];
        else novo[produtoId] = resto;
        return novo;
      });
      return;
    }
    if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!confirmarCelula(produtoId, campo)) return;
      const campos = Array.from(document.querySelectorAll(`input[data-estoque-campo="${campo}"]`));
      const i = campos.indexOf(e.currentTarget);
      const alvo = campos[e.key === 'ArrowUp' ? i - 1 : i + 1];
      if (alvo) setTimeout(() => alvo.focus(), 0);
    }
  }

  function valorCelula(l, campo) {
    const chave = `${l.id}:${campo}`;
    if (chave in rascunho) return rascunho[chave];
    if (Object.prototype.hasOwnProperty.call(l.pend, campo)) return textoNumero(l.pend[campo]);
    if (campo === 'estoque_minimo') return textoNumero(l.linha.minimo);
    return textoNumero(l.registro?.estoque_atual != null ? Number(l.registro.estoque_atual) : null);
  }

  const salvar = useCallback(async () => {
    const ids = Object.keys(pendentes);
    if (ids.length === 0) return true;
    setSalvando(true);
    setMensagem(null);
    const itens = ids.map((id) => {
      const reg = ctx.estoquePorProduto.get(id) || null;
      const pend = { ...pendentes[id] };
      if (!reg) {
        const sacos = ctx.sacosPorProduto.get(id);
        if (sacos?.unico) {
          pend.unidade_controle = 'saco';
          pend.peso_saco_kg_controle = sacos.pesoUnico;
          delete pend.estoque_atual;
          delete pend.confirmar_conferencia;
        }
      }
      return itemParaGravar(id, reg, pend);
    });
    const novosConflitos = new Set();
    let erroGravacao = null;
    for (let i = 0; i < itens.length; i += 500) {
      const { data, error } = await createClient().rpc('salvar_estoque_lote', { p_linhas: itens.slice(i, i + 500) });
      if (error) {
        erroGravacao = error;
        break;
      }
      for (const c of data?.conflitos || []) novosConflitos.add(c);
    }
    setSalvando(false);
    if (erroGravacao) {
      setMensagem({ tom: 'danger', texto: mensagemErroEstoque(erroGravacao) });
      return false;
    }
    setConflitos(novosConflitos);
    setPendentes((atual) => Object.fromEntries(Object.entries(atual).filter(([id]) => novosConflitos.has(id))));
    setMensagem(
      novosConflitos.size
        ? { tom: 'warning', texto: `${itens.length - novosConflitos.size} linha(s) salva(s). ${novosConflitos.size} linha(s) foram alteradas por outra pessoa depois que a tela abriu e NÃO foram gravadas — recarregue para ver os valores atuais.` }
        : { tom: 'success', texto: `${itens.length} linha(s) salva(s).` }
    );
    setTick((t) => t + 1);
    return novosConflitos.size === 0;
  }, [ctx, pendentes]);

  function descartar() {
    setPendentes({});
    setRascunho({});
    setMensagem(null);
  }

  const linhasSelecionadas = linhas.filter((l) => selecionados.has(l.id));

  function confirmarConferenciaLote() {
    for (const l of linhasSelecionadas) if (!l.linha.ehSaco && l.linha.configurado) definirPendente(l.id, 'confirmar_conferencia', true);
  }

  function controlarLote(valor) {
    for (const l of linhasSelecionadas) definirPendente(l.id, 'controlar', valor);
  }

  function aplicarDiasLote() {
    for (const l of linhasSelecionadas) definirPendente(l.id, 'dias_compra', diasLote);
    setModalDias(false);
  }

  function abrirSolicitacao() {
    setModalSolicitacao(
      linhasSelecionadas.map((l) => {
        const motivo = l.linha.situacao === 'sacos_ambiguo' ? 'pesos de saco diferentes: informe a quantidade' : l.linha.situacao === 'alterada' ? 'unidade alterada: conferir antes' : 'mínimo ou atual não informado';
        // Sugestão = necessidade ainda não coberta por solicitação/pedido em
        // aberto na mesma unidade; coberta = sem sugestão (incluir é decisão expressa).
        const c = l.cobertura;
        const sugestao = l.linha.necessidadeBase == null ? null : c?.coberta ? null : c?.parcial ? c.restante : l.linha.necessidadeBase;
        return {
          produtoId: l.id,
          nome: l.nome,
          unidadeBase: l.unidade_medida,
          sugestao,
          textoSugestao:
            c?.parcial
              ? `faltam ${formatarNumero(c.restante)} ${l.unidade_medida} (necessidade ${formatarNumero(l.linha.necessidadeBase)}, ${formatarNumero(c.emAberto)} em aberto)`
              : l.linha.necessidadeBase != null && l.linha.ehSaco
              ? `${formatarNumero(l.linha.necessidade)} sacos = ${formatarNumero(l.linha.necessidadeBase)} ${l.unidade_medida}`
              : l.linha.necessidadeBase != null && l.linha.fator !== 1
              ? `${formatarNumero(l.linha.necessidade)} ${l.linha.unidade} = ${formatarNumero(l.linha.necessidadeBase)} ${l.unidade_medida}`
              : null,
          motivoSemSugestao: c?.coberta
            ? `necessidade (${formatarNumero(l.linha.necessidadeBase)} ${l.unidade_medida}) já coberta: ${formatarNumero(c.emAberto)} em aberto`
            : l.linha.necessidadeBase == null ? (l.linha.situacao === 'abaixo' ? 'sem conversão inequívoca' : motivo) : null,
        };
      })
    );
  }

  const colunas = [
    {
      chave: 'nome',
      rotulo: 'Produto',
      ordenavel: true,
      mobile: 'titulo',
      minLargura: 150,
      render: (l) => (
        <div className={estilos.produto}>
          <Link href={{ pathname: `/catalogo/${l.id}`, query: { aba: 'estoque' } }} className={estilos.nomeLink}>
            {l.nome}
          </Link>
          <span className={estilos.secundario}>
            {[l.secaoNome, l.categoriaNome].filter(Boolean).join(' · ') || 'classificação pendente'}
            {(l.pend.dias_compra ?? l.linha.dias).length ? ` · compra: ${textoDias(l.pend.dias_compra ?? l.linha.dias)}` : ''}
          </span>
          {l.pend.controlar !== undefined && <span className={estilos.pendente}>{l.pend.controlar ? 'passa a controlar' : 'deixa de controlar'}</span>}
        </div>
      ),
    },
    {
      chave: 'unidade',
      rotulo: 'Unidade',
      minLargura: 96,
      render: (l) => (
        <div className={estilos.produto}>
          <strong>{l.linha.ehSaco ? 'sacos fechados' : normalizarCodigoUnidade(l.linha.unidade) || '—'}</strong>
          <span className={estilos.secundario}>
            {l.linha.ehSaco && l.linha.sacos?.unico && `saco ${formatarNumero(l.linha.sacos.pesoUnico)} kg · sem sacos abertos`}
            {l.linha.ehSaco && l.linha.sacos && !l.linha.sacos.unico && l.linha.sacos.configs.map((c) => `${formatarNumero(c.peso)} kg: ${c.saldo ?? '—'}`).join(' · ')}
            {!l.linha.ehSaco && l.linha.fator !== 1 && `= ${formatarNumero(l.linha.fator)} ${l.unidade_medida}`}
            {l.linha.alterada && ` · configurado com base ${l.linha.unidadeBaseControle || '—'}; cadastro agora: ${l.unidade_medida || '—'}`}
          </span>
        </div>
      ),
    },
    {
      chave: 'minimo',
      rotulo: 'Mínimo',
      alinhar: 'direita',
      ordenavel: { tipo: 'numero', valor: (l) => l.linha.minimo },
      render: (l) => (
        <Input
          className={Object.prototype.hasOwnProperty.call(l.pend, 'estoque_minimo') ? `${estilos.celula} ${estilos.celulaAlterada}` : estilos.celula}
          value={valorCelula(l, 'estoque_minimo')}
          placeholder="—"
          inputMode="decimal"
          disabled={!podeConfigurar}
          data-estoque-campo="estoque_minimo"
          aria-label={`Mínimo de ${l.nome}`}
          onChange={(e) => setRascunho((r) => ({ ...r, [`${l.id}:estoque_minimo`]: e.target.value }))}
          onBlur={() => confirmarCelula(l.id, 'estoque_minimo')}
          onKeyDown={(e) => teclaCelula(e, l.id, 'estoque_minimo')}
        />
      ),
    },
    {
      chave: 'atual',
      rotulo: 'Atual',
      alinhar: 'direita',
      ordenavel: { tipo: 'numero', valor: (l) => l.linha.atual },
      render: (l) =>
        l.linha.ehSaco ? (
          <span className={estilos.somenteLeitura} title="Saldo de sacos fechados do módulo Sacos (não inclui sacos abertos)">
            {l.linha.sacos?.semAcesso ? 'sem acesso' : l.linha.sacos?.unico ? formatarNumero(l.linha.atual ?? 0) : 'por config.'}
          </span>
        ) : (
          <Input
            className={Object.prototype.hasOwnProperty.call(l.pend, 'estoque_atual') ? `${estilos.celula} ${estilos.celulaAlterada}` : estilos.celula}
            value={valorCelula(l, 'estoque_atual')}
            placeholder="—"
            inputMode="decimal"
            disabled={!podeConferir}
            data-estoque-campo="estoque_atual"
            aria-label={`Estoque atual de ${l.nome}`}
            onChange={(e) => setRascunho((r) => ({ ...r, [`${l.id}:estoque_atual`]: e.target.value }))}
            onBlur={() => confirmarCelula(l.id, 'estoque_atual')}
            onKeyDown={(e) => teclaCelula(e, l.id, 'estoque_atual')}
          />
        ),
    },
    {
      chave: 'necessidade',
      rotulo: 'Necessidade',
      ajuda: 'Mínimo − atual, na unidade de controle',
      alinhar: 'direita',
      ordenavel: { tipo: 'numero', valor: (l) => l.linha.necessidade },
      render: (l) => (l.linha.necessidade == null ? <span className={estilos.secundario}>—</span> : <strong>{formatarNumero(l.linha.necessidade)}</strong>),
    },
    {
      chave: 'situacao',
      rotulo: 'Situação',
      ordenavel: { valor: (l) => SITUACOES_ESTOQUE[l.linha.situacao]?.ordem },
      render: (l) => <Badge tom={SITUACOES_ESTOQUE[l.linha.situacao]?.tom}>{SITUACOES_ESTOQUE[l.linha.situacao]?.rotulo}</Badge>,
    },
    {
      chave: 'abertos',
      rotulo: 'Em aberto',
      render: (l) => {
        if (!l.pendentesSol.length && !l.aguardando.length) return <span className={estilos.secundario}>—</span>;
        return (
          <div className={estilos.produto}>
            {l.cobertura?.coberta && <Badge tom="success">cobre a necessidade</Badge>}
            {l.pendentesSol.length > 0 && (
              <span>
                <Badge tom="info">Solicitação</Badge>{' '}
                <span className={estilos.secundario}>{l.pendentesSol.map((s) => `${formatarNumero(s.quantidade)} ${s.unidade || ''}`).join(' + ')}</span>
              </span>
            )}
            {l.aguardando.length > 0 && (
              <span>
                <Badge tom="info">Pedido</Badge>{' '}
                <span className={estilos.secundario}>
                  {l.aguardando.map((a) => `${formatarNumero(a.quantidade)} ${a.unidade || ''}${a.previsao ? ` (prev. ${a.previsao.slice(8, 10)}/${a.previsao.slice(5, 7)})` : ''}`).join(' + ')}
                </span>
              </span>
            )}
          </div>
        );
      },
    },
    {
      chave: 'conferido',
      rotulo: 'Conferido',
      ordenavel: { tipo: 'data', valor: (l) => l.linha.conferidoEm },
      // Botão ✓ sempre na mesma posição (1ª coluna da célula; espaço
      // reservado quando não se aplica) e a data ao lado.
      render: (l) => (
        <span className={estilos.conferido}>
          {!l.linha.ehSaco && podeConferir && (l.registro || l.pend.controlar) ? (
            <Button
              tamanho="sm"
              variante="secondary"
              aria-label={`Confirmar conferência de ${l.nome} sem alterar a quantidade`}
              onClick={() => (l.pend.confirmar_conferencia ? setPendentes(({ [l.id]: atual, ...resto }) => {
                const { confirmar_conferencia: _c, ...outro } = atual;
                return Object.keys(outro).length ? { ...resto, [l.id]: outro } : resto;
              }) : definirPendente(l.id, 'confirmar_conferencia', true))}
            >
              ✓
            </Button>
          ) : (
            <span aria-hidden="true" />
          )}
          {l.pend.confirmar_conferencia ? <Badge tom="warning">confirmada · salvar</Badge> : formatarConferencia(l.linha.conferidoEm) || <span className={estilos.secundario}>nunca</span>}
        </span>
      ),
    },
  ];

  const ordenadas = ordenacao.ordenar(filtradas, colunas);
  const paginacao = paginarLista(ordenadas, pagina, Number(porPagina) || 20);

  useEffect(() => {
    if (pagina !== paginacao.paginaAtual) setPagina(paginacao.paginaAtual);
  }, [pagina, paginacao.paginaAtual]);

  const selecao = {
    selecionados,
    podeSelecionar: () => true,
    onAlternar: (l) =>
      setSelecionados((sel) => {
        const n = new Set(sel);
        if (n.has(l.id)) n.delete(l.id);
        else n.add(l.id);
        return n;
      }),
    rotuloLinha: (l) => `Selecionar ${l.nome}`,
    estadoTodos: (() => {
      const n = paginacao.itens.filter((l) => selecionados.has(l.id)).length;
      return n === 0 ? 'nenhum' : n === paginacao.itens.length ? 'todos' : 'parcial';
    })(),
    onAlternarTodos: () => {
      setSelecionados((sel) => {
        const n = new Set(sel);
        const todos = paginacao.itens.every((l) => n.has(l.id));
        for (const l of paginacao.itens) {
          if (todos) n.delete(l.id);
          else n.add(l.id);
        }
        return n;
      });
    },
  };


  function alterarFiltro(campo, valor) {
    filtros.definir(campo, valor);
    setPagina(1);
  }

  const qtdSel = selecionados.size;

  return (
    <PaginaProdutos
      ativo="estoque"
      titulo="Estoque"
      subtitulo="Conferência física e necessidade de compra. Atualização manual — sem baixa automática."
      acoes={
        <div className={estilos.acoesLote}>
          {podeConferir && (
            <Button variante="secondary" disabled={!qtdSel} onClick={confirmarConferenciaLote}>
              ✓ Confirmar conferência ({qtdSel})
            </Button>
          )}
          {podeConfigurar && (
            <>
              <Button variante="secondary" disabled={!qtdSel} onClick={() => controlarLote(true)}>
                Controlar ({qtdSel})
              </Button>
              <Button variante="secondary" disabled={!qtdSel} onClick={() => { setDiasLote([]); setModalDias(true); }}>
                Dias de compra ({qtdSel})
              </Button>
            </>
          )}
          {podeSolicitar && (
            <Button disabled={!qtdSel} onClick={abrirSolicitacao}>
              Incluir em solicitação ({qtdSel})
            </Button>
          )}
        </div>
      }
    >
      {erro && <Alert tom="danger">{erro}</Alert>}
      {!ctx && !erro && <p role="status">Carregando estoque…</p>}
      {ctx && (
        <>
          <div className={estilos.kpis}>
            <div className={estilos.kpi}><span>Abaixo do mínimo</span><strong className={estilos.perigo}>{kpis.abaixo}</strong></div>
            <div className={estilos.kpi}><span>No limite</span><strong className={estilos.aviso}>{kpis.limite}</strong></div>
            <div className={estilos.kpi} title="Recém-incluídos não contam como falta"><span>Sem conferência</span><strong>{kpis.semconf}</strong></div>
            <div className={estilos.kpi}><span>Solicitados / aguardando</span><strong>{kpis.abertos}</strong></div>
            <div className={estilos.kpi} title="Revisar antes de usar"><span>Unidade alterada</span><strong className={estilos.aviso}>{kpis.alterada}</strong></div>
          </div>

          <FilterBar ativos={[busca, secaoId !== 'todas', categoriaId !== 'todas', filtroSituacao !== 'todas', controla !== 'sim'].filter(Boolean).length} onLimpar={() => filtros.redefinir()}>
            <Field label="Buscar">
              <Input value={busca} onChange={(e) => alterarFiltro('busca', e.target.value)} placeholder="Nome ou código G3" />
            </Field>
            {ctx.secoes.length > 0 && (
              <Field label="Seção">
                <Select value={secaoId} onChange={(e) => alterarFiltro('secaoId', e.target.value)}>
                  <option value="todas">Todas</option>
                  <option value="sem">Sem seção</option>
                  {ctx.secoes.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
                </Select>
              </Field>
            )}
            {ctx.categorias.length > 0 && (
              <Field label="Categoria">
                <Select value={categoriaId} onChange={(e) => alterarFiltro('categoriaId', e.target.value)}>
                  <option value="todas">Todas</option>
                  <option value="sem">Sem categoria</option>
                  {ctx.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Select>
              </Field>
            )}
            <Field label="Situação">
              <Select value={filtroSituacao} onChange={(e) => alterarFiltro('situacao', e.target.value)}>
                <option value="todas">Todas</option>
                <option value="abaixo">Abaixo do mínimo</option>
                <option value="limite">No limite</option>
                <option value="ok">OK</option>
                <option value="semconf">Sem conferência</option>
                <option value="semmin">Sem mínimo</option>
                <option value="alterada">Unidade alterada</option>
                <option value="sacos">Sacos Fechados</option>
              </Select>
            </Field>
            <Field label="Controla estoque">
              <Select value={controla} onChange={(e) => alterarFiltro('controla', e.target.value)}>
                <option value="sim">Sim</option>
                <option value="nao">Não</option>
                <option value="todos">Todos</option>
              </Select>
            </Field>
          </FilterBar>

          {mensagem && <Alert tom={mensagem.tom}>{mensagem.texto}</Alert>}

          {filtradas.length === 0 ? (
            <EmptyState>
              {controla === 'sim' && kpis.controladas === 0
                ? 'Nenhum produto controla estoque ainda. Mude "Controla estoque" para "Todos", selecione os produtos e use "Controlar" — nada é ativado automaticamente.'
                : 'Nenhum produto com estes filtros.'}
            </EmptyState>
          ) : (
            <>
              <DataTable
                rotulo="Estoque"
                colunas={colunas}
                linhas={paginacao.itens}
                chaveLinha={(l) => l.id}
                selecao={selecao}
                ordenacao={ordenacao.props}
                cartoesAte={1100}
                denso
                destaque={(l) => (conflitos.has(l.id) ? 'aviso' : null)}
                linhaExtra={(l) => (conflitos.has(l.id) ? <p className={estilos.erroLinha}>Alterado por outra pessoa depois que a tela abriu — recarregue para ver os valores atuais.</p> : null)}
              />
              <div className={estilos.rodape}>
                <span className={estilos.secundario}>
                  Enter/↑↓ mudam de linha · Esc desfaz a célula · ✓ confirma a contagem sem alterar o número. Vazio = não informado (≠ 0). Alterações e seleções são mantidas ao filtrar ou trocar de página.
                </span>
                <span className={estilos.paginacao}>
                  <label className={estilos.secundario}>
                    Por página{' '}
                    <Select value={porPagina} onChange={(e) => alterarFiltro('porPagina', e.target.value)} aria-label="Registros por página">
                      {TAMANHOS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </Select>
                  </label>
                  <Paginacao paginaAtual={paginacao.paginaAtual} totalPaginas={paginacao.totalPaginas} onMudarPagina={setPagina} />
                </span>
              </div>
            </>
          )}

          {qtdPendencias > 0 && (
            <div className={estilos.barraSalvar} role="region" aria-label="Alterações não salvas">
              <span>
                <strong>{qtdPendencias}</strong> alteração(ões) não salva(s), incluindo conferências confirmadas — gravadas juntas numa única requisição
              </span>
              <span className={estilos.acoesLote}>
                <Button variante="secondary" tamanho="sm" onClick={descartar} disabled={salvando}>Descartar</Button>
                <Button tamanho="sm" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar alterações'}</Button>
              </span>
            </div>
          )}

          <ul className={estilos.notas}>
            <li>Sacos Fechados: o atual é o saldo de <strong>sacos fechados</strong> do módulo Sacos (só leitura) — não inclui sacos abertos e não é o estoque físico total. Aqui se define só o mínimo, em sacos; a solicitação converte para a unidade do produto pelo peso do saco.</li>
            <li>Produto com sacos de pesos diferentes: saldo por configuração e nenhuma sugestão automática.</li>
            <li>Se a unidade do cadastro mudar depois da configuração, a linha pede revisão — os valores antigos não são reinterpretados.</li>
          </ul>
        </>
      )}

      {modalSolicitacao && (
        <IncluirSolicitacoesModal
          itens={modalSolicitacao}
          pendentesNaoSalvos={qtdPendencias}
          onSalvarPendentes={async () => {
            const ok = await salvar();
            if (ok) setModalSolicitacao(null);
          }}
          onFechar={() => setModalSolicitacao(null)}
          onCriadas={(n) => {
            setModalSolicitacao(null);
            setSelecionados(new Set());
            setMensagem({ tom: 'success', texto: `${n} solicitação(ões) criada(s) — seguem o fluxo atual de Pedidos › Solicitações.` });
            setTick((t) => t + 1);
          }}
        />
      )}

      {modalDias && (
        <Modal titulo={`Dias preferenciais de compra (${qtdSel})`} onFechar={() => setModalDias(false)} largura="sm">
          <p className={estilos.secundario}>Programação manual aplicada aos produtos selecionados (substitui os dias atuais deles). A estimativa pelo histórico continua separada.</p>
          <div className={estilos.dias}>
            {DIAS_SEMANA.map((d) => (
              <label key={d.valor} className={estilos.dia}>
                <input type="checkbox" checked={diasLote.includes(d.valor)} onChange={() => setDiasLote((x) => (x.includes(d.valor) ? x.filter((v) => v !== d.valor) : [...x, d.valor].sort()))} /> {d.curto}
              </label>
            ))}
          </div>
          <div className={estilos.rodapeModal}>
            <Button variante="secondary" onClick={() => setModalDias(false)}>Cancelar</Button>
            <Button onClick={aplicarDiasLote}>Aplicar (salvar depois)</Button>
          </div>
        </Modal>
      )}
    </PaginaProdutos>
  );
}

export default function EstoquePagina() {
  return (
    <RequireAuth permissao={PERMISSOES.ESTOQUE_VISUALIZAR}>
      <EstoqueConteudo />
    </RequireAuth>
  );
}
