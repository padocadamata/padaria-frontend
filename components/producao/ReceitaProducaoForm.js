import { useState } from 'react';
import { createClient } from '../../lib/supabase/client';
import { useAuth } from '../../hooks/useAuth';
import { PERMISSOES, hasPermissao } from '../../lib/auth/permissoes';
import Modal from '../ui/Modal';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Checkbox from '../ui/Checkbox';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Textarea from '../ui/Textarea';
import { ordenarOpcoes } from '../../lib/ordenacao/opcoes';
import { normalizarCodigoUnidade } from '../../lib/produtos/apresentacoes';
import estilos from './fichaTecnica.module.css';

// Formulário SOMENTE da extensão operacional de Produção (public.receitas).
// Desde a unificação Catálogo x Produção (receitas.catalogo_produto_id,
// migration 0034), este componente NUNCA cria uma receita nova -- toda
// extensão nasce em marcar_produto_producao(), chamada a partir do
// Catálogo (components/catalogo/DadosProdutoForm.js). `receita` é sempre
// uma extensão JÁ existente e vinculada; `receita.produtos` traz o nome/
// código mestre (embed via a query de pages/producao/produtos.js).
//
// nome/codigo_g3 NÃO são mais editáveis aqui -- identidade cadastral
// pertence ao Catálogo. receitas.nome/receitas.codigo_g3 permanecem no
// banco como snapshot legado (não removidos, não escritos por este
// formulário) -- ver decisão da unificação. "Receita ativa" também saiu
// daqui: ativar/desativar a extensão é feito exclusivamente pelo checkbox
// "Produto de Produção" no Catálogo (marcar_produto_producao/
// desmarcar_produto_producao) -- nunca um UPDATE direto de receitas.ativo
// nesta tela, para não reabrir um segundo caminho de escrita que poderia
// dessincronizar do produto mestre.
function estadoInicial(receita) {
  return {
    tipo: receita?.tipo || '',
    grupo: receita?.grupo || '',
    descricao: receita?.descricao || '',
    temp_forno_celsius: receita?.temp_forno_celsius ?? '',
    tempo_coccao_minutos: receita?.tempo_coccao_minutos ?? '',
    tempo_fermentacao_natural_horas: receita?.tempo_fermentacao_natural_horas ?? '',
    tempo_fermentacao_climatica_horas: receita?.tempo_fermentacao_climatica_horas ?? '',
    rendimento_quantidade: receita?.rendimento_quantidade ?? '',
    unidade_medida_saida: normalizarCodigoUnidade(receita?.unidade_medida_saida),
    controlado_producao: receita ? !!receita.controlado_producao : false,
    // Controle de Expositores (migration 0030).
    controlar_expositor: receita ? !!receita.controlar_expositor : false,
    prazo_expositor_dias: receita?.prazo_expositor_dias ?? '',
  };
}

function validar(dados) {
  const temQuantidade = dados.rendimento_quantidade !== '';
  const temUnidade = dados.unidade_medida_saida !== '';

  if (temQuantidade !== temUnidade) {
    return 'Informe quantidade e unidade de rendimento juntas, ou deixe as duas em branco.';
  }

  if (temQuantidade && !(Number(dados.rendimento_quantidade) > 0)) {
    return 'Rendimento deve ser maior que zero.';
  }

  if (dados.controlar_expositor) {
    const prazo = Number(dados.prazo_expositor_dias);
    if (dados.prazo_expositor_dias === '' || !Number.isInteger(prazo) || prazo <= 0) {
      return 'Informe o prazo no expositor (em dias, inteiro maior que zero).';
    }
  }

  return null;
}

// Converte o valor de um <input type="number"> controlado (sempre string
// no estado) para o que vai no payload: '' e valores não finitos (NaN,
// Infinity) viram null — nunca são enviados ao banco como estão.
function paraNumeroOuNull(valor) {
  if (valor === '' || valor == null) {
    return null;
  }

  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

// Payload contém SOMENTE campos operacionais -- nunca nome, codigo_g3 ou
// ativo (essa é a exigência central desta rodada: o UPDATE afeta só a
// extensão operacional, identidade e estado de Produção ficam de fora).
function montarPayload(dados) {
  return {
    tipo: dados.tipo.trim() || null,
    grupo: dados.grupo.trim() || null,
    descricao: dados.descricao.trim() || null,
    temp_forno_celsius: paraNumeroOuNull(dados.temp_forno_celsius),
    tempo_coccao_minutos: paraNumeroOuNull(dados.tempo_coccao_minutos),
    tempo_fermentacao_natural_horas: paraNumeroOuNull(dados.tempo_fermentacao_natural_horas),
    tempo_fermentacao_climatica_horas: paraNumeroOuNull(dados.tempo_fermentacao_climatica_horas),
    rendimento_quantidade: paraNumeroOuNull(dados.rendimento_quantidade),
    unidade_medida_saida: normalizarCodigoUnidade(dados.unidade_medida_saida) || null,
    controlado_producao: dados.controlado_producao,
    // Controle de Expositores (0030): se desativado, prazo sempre null
    // (nunca confia só no onChange do checkbox); o CHECK
    // receitas_prazo_expositor_coerente_check garante isso também no banco.
    controlar_expositor: dados.controlar_expositor,
    prazo_expositor_dias: dados.controlar_expositor ? paraNumeroOuNull(dados.prazo_expositor_dias) : null,
    // atualizado_em: não existe trigger de banco para isso (confirmado nas
    // migrations — 0010 registra explicitamente que é a aplicação que
    // mantém essa coluna a cada UPDATE).
    atualizado_em: new Date().toISOString(),
  };
}

// Padrão único de unidades (maiúsculas). Valores antigos em minúsculas
// ("kg", "un") aparecem já no padrão e são gravados assim ao salvar.
const UNIDADES_SAIDA = ['UN', 'KG', 'G', 'L', 'ML', 'DZ'];

// Gerenciar Classificações (migration 0036): oferece só classificações
// ativas para escolhas novas -- mas se a receita já está com um valor que
// foi inativado depois, ele continua aparecendo (marcado "(inativo)"),
// nunca é trocado silenciosamente. NULL continua permitido nos dois casos
// (option vazia acima desta lista, no JSX).
function opcoesClassificacaoProducao(itens, valorAtual) {
  const ativos = itens.filter((item) => item.ativo);
  const atualInativo = valorAtual ? itens.find((item) => item.valor === valorAtual && !item.ativo) : null;
  const lista = atualInativo ? [...ativos, atualInativo] : ativos;
  return ordenarOpcoes(lista, (item) => item.valor);
}

// embutido (frente Produtos/Estoque/Compras): a MESMA ficha, com os mesmos
// campos e validações, renderizada como seção da subaba "Ficha Técnica" do
// cadastro do produto em vez de modal. "Cancelar" então desfaz as
// alterações não salvas.
export default function ReceitaProducaoForm({ receita, tiposProducao = [], gruposProducao = [], onFechar, onSalvo, embutido = false }) {
  const [dados, setDados] = useState(() => estadoInicial(receita));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  // Migration 0016: RLS de receitas passou de is_admin() puro para
  // has_permissao('produtos_producao.editar').
  const { permissoes } = useAuth();
  const podeEscrever = hasPermissao(permissoes, PERMISSOES.PRODUTOS_PRODUCAO_EDITAR);

  function atualizarCampo(campo, valor) {
    setDados((atual) => ({ ...atual, [campo]: valor }));
  }

  function atualizarControlarExpositor(valor) {
    setDados((atual) => ({
      ...atual,
      controlar_expositor: valor,
      // Desmarcar já limpa o campo dependente na UI, para nunca mostrar
      // um prazo que o salvar não vai enviar (montarPayload já força
      // null de qualquer forma).
      prazo_expositor_dias: valor ? atual.prazo_expositor_dias : '',
    }));
  }

  async function salvar() {
    if (!podeEscrever) {
      setErro('Você não tem permissão para esta ação.');
      return;
    }

    const mensagemValidacao = validar(dados);
    if (mensagemValidacao) {
      setErro(mensagemValidacao);
      return;
    }

    setErro('');
    setSalvando(true);

    const supabase = createClient();
    const payload = montarPayload(dados);

    // Sempre UPDATE -- nunca INSERT. A extensão já existe (criada por
    // marcar_produto_producao a partir do Catálogo); este formulário só
    // edita os campos operacionais dela.
    const { error } = await supabase.from('receitas').update(payload).eq('id', receita.id);

    setSalvando(false);

    if (error) {
      if (error.code === '23514') {
        setErro('Não foi possível salvar: verifique o rendimento (quantidade e unidade devem vir juntas).');
      } else {
        console.error('Erro ao salvar receita:', error);
        setErro('Não foi possível salvar a receita.');
      }
      return;
    }

    onSalvo();
  }

  const nomeProduto = receita?.produtos?.nome || '—';
  const codigoG3Produto = receita?.produtos?.codigo_g3 || '—';
  const opcoesTipo = opcoesClassificacaoProducao(tiposProducao, dados.tipo);
  const opcoesGrupo = opcoesClassificacaoProducao(gruposProducao, dados.grupo);

  const unidadesSaida = dados.unidade_medida_saida && !UNIDADES_SAIDA.includes(dados.unidade_medida_saida)
    ? [...UNIDADES_SAIDA, dados.unidade_medida_saida]
    : UNIDADES_SAIDA;
  const cancelar = embutido ? () => { setDados(estadoInicial(receita)); setErro(''); } : onFechar;

  const conteudo = (
    <div className={estilos.ficha}>
      {/* No cadastro do produto (embutido) nome e código G3 já estão no
          cabeçalho -- inclusive para quem só tem acesso à Produção. */}
      {!embutido && (
        <div className={estilos.identidade}>
          <span><span className={estilos.rotuloLeitura}>Produto</span> {nomeProduto}</span>
          <span><span className={estilos.rotuloLeitura}>Código G3</span> {codigoG3Produto}</span>
        </div>
      )}

      <section className={estilos.bloco}>
        <h4 className={estilos.tituloBloco}>Dados gerais</h4>
        <div className={estilos.grade}>
          <Field label="Tipo">
            <Select value={dados.tipo} onChange={(e) => atualizarCampo('tipo', e.target.value)}>
              <option value="">Selecione</option>
              {opcoesTipo.map((item) => (
                <option key={item.valor} value={item.valor}>
                  {item.valor}
                  {!item.ativo ? ' (inativo)' : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Grupo" dica="Receitas com parâmetros compatíveis, que podem dividir o forno.">
            <Select value={dados.grupo} onChange={(e) => atualizarCampo('grupo', e.target.value)}>
              <option value="">Sem grupo</option>
              {opcoesGrupo.map((item) => (
                <option key={item.valor} value={item.valor}>
                  {item.valor}
                  {!item.ativo ? ' (inativo)' : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Descrição" className={estilos.dupla}>
            <Textarea value={dados.descricao} onChange={(e) => atualizarCampo('descricao', e.target.value)} rows={2} />
          </Field>
        </div>
      </section>

      <section className={estilos.bloco}>
        <h4 className={estilos.tituloBloco}>Parâmetros de produção e rendimento</h4>
        <div className={estilos.gradeNumeros}>
          <Field label="Forno (°C)">
            <Input type="number" value={dados.temp_forno_celsius} onChange={(e) => atualizarCampo('temp_forno_celsius', e.target.value)} />
          </Field>
          <Field label="Cocção (min)">
            <Input type="number" value={dados.tempo_coccao_minutos} onChange={(e) => atualizarCampo('tempo_coccao_minutos', e.target.value)} />
          </Field>
          <Field label="Ferment. natural (h)">
            <Input type="number" value={dados.tempo_fermentacao_natural_horas} onChange={(e) => atualizarCampo('tempo_fermentacao_natural_horas', e.target.value)} />
          </Field>
          <Field label="Ferment. climática (h)">
            <Input type="number" value={dados.tempo_fermentacao_climatica_horas} onChange={(e) => atualizarCampo('tempo_fermentacao_climatica_horas', e.target.value)} />
          </Field>
          <Field label="Rendimento">
            <Input type="number" value={dados.rendimento_quantidade} onChange={(e) => atualizarCampo('rendimento_quantidade', e.target.value)} />
          </Field>
          <Field label="Unidade de saída">
            <Select value={dados.unidade_medida_saida} onChange={(e) => atualizarCampo('unidade_medida_saida', e.target.value)}>
              <option value="">Selecione</option>
              {unidadesSaida.map((unidade) => (
                <option key={unidade} value={unidade}>
                  {unidade}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </section>

      <section className={estilos.bloco}>
        <h4 className={estilos.tituloBloco}>Tela Hoje e Expositores</h4>
        <div className={estilos.opcoes}>
          <div>
            <Checkbox
              rotulo="Exibir na Tela Hoje"
              checked={dados.controlado_producao}
              onChange={(e) => atualizarCampo('controlado_producao', e.target.checked)}
            />
            <p className={estilos.ajuda}>Disponível no controle diário de Produção.</p>
          </div>
          <div>
            <Checkbox
              rotulo="Controlar no expositor"
              checked={dados.controlar_expositor}
              onChange={(e) => atualizarControlarExpositor(e.target.checked)}
            />
            <p className={estilos.ajuda}>
              {dados.controlar_expositor
                ? 'Envio ao expositor e retirada acompanhados em Produção > Expositores.'
                : 'Não aparece na tela de Expositores.'}
            </p>
            {dados.controlar_expositor && (
              <Field label="Prazo no expositor (dias) *" className={estilos.prazo}>
                <Input
                  type="number"
                  min="1"
                  step="1"
                  value={dados.prazo_expositor_dias}
                  onChange={(e) => atualizarCampo('prazo_expositor_dias', e.target.value)}
                />
              </Field>
            )}
          </div>
        </div>
      </section>

      {erro && <Alert tom="danger">{erro}</Alert>}

      <div className={estilos.rodape}>
        <Button variante="secondary" onClick={cancelar} disabled={salvando}>
          Cancelar
        </Button>
        <Button onClick={salvar} disabled={salvando || !podeEscrever}>
          {salvando ? 'Salvando...' : 'Salvar'}
        </Button>
      </div>
    </div>
  );

  if (embutido) return conteudo;
  return (
    <Modal titulo="Editar extensão de Produção" onFechar={onFechar} largura="lg">
      {conteudo}
    </Modal>
  );
}
