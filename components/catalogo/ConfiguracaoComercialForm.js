import { useState } from 'react';
import { createClient } from '../../lib/supabase/client';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Checkbox from '../ui/Checkbox';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import Textarea from '../ui/Textarea';
import { cx } from '../../lib/design/cx';
import estilos from './catalogo.module.css';
import { digitarUnidade, fatorDaComposicao, formatarNumero, formulaComposicao, normalizarCodigoUnidade, unidadePadrao } from '../../lib/produtos/apresentacoes';

const UNIDADES_CONTEUDO = ['UN', 'KG', 'G', 'L', 'ML', 'M'];

// Cria/edita uma linha de public.produto_fornecedores. Deliberadamente
// SEM nenhuma checagem de unicidade produto+fornecedor no frontend --
// o banco (migration 0023) não tem essa constraint de propósito: um
// fornecedor pode ter mais de uma configuração comercial para o mesmo
// produto (ex. "pacote 500g" e "caixa com 12 pacotes").
function estadoInicial(config) {
  return {
    fornecedor_id: config?.fornecedor_id || '',
    unidade_comercial: config?.unidade_comercial || '',
    apresentacao: config?.apresentacao || '',
    quantidade_embalagem: config?.quantidade_embalagem != null ? String(config.quantidade_embalagem) : '',
    codigo_produto_fornecedor: config?.codigo_produto_fornecedor || '',
    observacao: config?.observacao || '',
    ativo: config ? !!config.ativo : true,
    controla_sacos_fechados: config ? !!config.controla_sacos_fechados : false,
    peso_por_saco_kg: config?.peso_por_saco_kg != null ? String(config.peso_por_saco_kg) : '',
    // Migration 0086: composição ("contém N x conteúdo unidade") e habitual.
    composicao_qtd: config?.composicao_qtd != null ? String(config.composicao_qtd) : '',
    composicao_conteudo: config?.composicao_conteudo != null ? String(config.composicao_conteudo) : '',
    composicao_unidade: config?.composicao_unidade || '',
    habitual: config ? !!config.habitual : false,
  };
}

function validar(dados, estaEditando) {
  // Conteúdo em branco = 1 (ex.: fardo com 6 UN -> 6 x 1 UN).
  const partesComposicao = [dados.composicao_qtd !== '', dados.composicao_unidade !== ''];
  if ((partesComposicao.some(Boolean) || dados.composicao_conteudo !== '') && !partesComposicao.every(Boolean)) {
    return 'Complete a composição (quantidade e unidade; o conteúdo em branco vale 1) ou deixe-a em branco.';
  }
  if (partesComposicao.every(Boolean) && !(Number(dados.composicao_qtd) > 0 && (dados.composicao_conteudo === '' || Number(dados.composicao_conteudo) > 0))) {
    return 'A composição precisa de quantidades maiores que zero.';
  }
  if (!estaEditando && !dados.fornecedor_id) {
    return 'Selecione o fornecedor.';
  }
  if (!dados.unidade_comercial.trim()) {
    return 'Informe a unidade comercial.';
  }
  if (dados.quantidade_embalagem !== '') {
    const quantidade = Number(dados.quantidade_embalagem);
    if (!Number.isFinite(quantidade) || quantidade <= 0) {
      return 'O fator deve ser maior que zero.';
    }
  }
  if (dados.controla_sacos_fechados) {
    const peso = Number(dados.peso_por_saco_kg);
    if (dados.peso_por_saco_kg === '' || !Number.isFinite(peso) || peso <= 0) {
      return 'Informe o peso por saco (kg), maior que zero.';
    }
  }
  return null;
}

// fornecedor_id/produto_id só entram no payload na criação -- a trigger
// produto_fornecedores_protecao (migration 0023) bloqueia alterá-los
// depois, então nem tentamos enviar no UPDATE.
function montarPayload(dados, produtoId, estaEditando) {
  const payload = {
    unidade_comercial: normalizarCodigoUnidade(dados.unidade_comercial),
    apresentacao: dados.apresentacao.trim() || null,
    quantidade_embalagem: dados.quantidade_embalagem === '' ? null : Number(dados.quantidade_embalagem),
    codigo_produto_fornecedor: dados.codigo_produto_fornecedor.trim() || null,
    observacao: dados.observacao.trim() || null,
    controla_sacos_fechados: dados.controla_sacos_fechados,
    // Nulo quando desmarcado -- evita deixar um peso "fantasma" preenchido
    // atrás de uma configuração que não controla mais sacos fechados.
    peso_por_saco_kg: dados.controla_sacos_fechados ? Number(dados.peso_por_saco_kg) : null,
    composicao_qtd: dados.composicao_qtd === '' ? null : Number(dados.composicao_qtd),
    composicao_conteudo: dados.composicao_qtd === '' ? null : Number(dados.composicao_conteudo === '' ? 1 : dados.composicao_conteudo),
    composicao_unidade: dados.composicao_unidade || null,
    habitual: !!dados.habitual,
  };

  if (estaEditando) {
    payload.ativo = dados.ativo;
  } else {
    payload.produto_id = produtoId;
    payload.fornecedor_id = dados.fornecedor_id;
  }

  return payload;
}

function mensagemErro(error) {
  if (!error) return '';
  const msg = error.message || '';

  if (msg.includes('produto_id e imutavel') || msg.includes('fornecedor_id e imutavel')) {
    return 'Não é possível trocar o fornecedor de uma apresentação já existente — cadastre uma nova apresentação.';
  }
  if (msg.includes('unidade_comercial')) {
    return 'Informe uma unidade comercial válida (não pode ficar em branco).';
  }
  if (msg.includes('nao bate com a composicao')) {
    return 'O fator informado não corresponde à composição. Deixe o fator ser calculado pela composição ou corrija os valores.';
  }
  if (msg.includes('composicao')) {
    return 'Composição inválida: informe quantidade, conteúdo e unidade (UN, KG, G, L, ML ou M).';
  }
  if (msg.includes('quantidade_embalagem')) {
    return 'Quantidade por embalagem deve ser maior que zero.';
  }
  if (msg.includes('peso_por_saco_kg nao pode ser alterado')) {
    return 'Não é possível alterar o peso por saco: já existem movimentações de Sacos Fechados registradas para esta apresentação. Cadastre uma nova apresentação se o peso do saco mudou.';
  }
  if (msg.includes('peso_saco_coerente') || msg.includes('controla_sacos_fechados')) {
    return 'Para controlar sacos fechados, informe o peso por saco (kg), maior que zero.';
  }

  console.error('Erro ao salvar configuração comercial:', error);
  return 'Não foi possível salvar esta apresentação. Tente novamente ou avise um administrador.';
}

export default function ConfiguracaoComercialForm({ produtoId, produtoUnidadeMedida, fornecedoresAtivos, configuracao, onFechar, onSalvo }) {
  const estaEditando = configuracao != null;
  const [dados, setDados] = useState(() => estadoInicial(configuracao));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  function atualizarCampo(campo, valor) {
    setDados((atual) => ({ ...atual, [campo]: valor }));
  }

  // Sacos Fechados só opera sobre produtos cuja unidade-base seja KG
  // (validado de verdade no banco, em registrar_abertura_saco) -- aqui é
  // só um aviso informativo, não um bloqueio de formulário, para não
  // duplicar a validação real do lado do cliente.
  // Fator calculado pela composição quando a unidade converte para a base.
  const conteudo = dados.composicao_conteudo === '' ? (dados.composicao_qtd !== '' ? '1' : '') : dados.composicao_conteudo;
  const composicao = fatorDaComposicao({ qtd: dados.composicao_qtd, conteudo, unidade: dados.composicao_unidade }, produtoUnidadeMedida);
  const fatorCalculado = composicao.fator;
  const formula = formulaComposicao({ nome: dados.apresentacao || dados.unidade_comercial, qtd: dados.composicao_qtd, conteudo, unidade: dados.composicao_unidade }, produtoUnidadeMedida);
  // Fator já gravado que diverge da composição (configuração antiga): nunca
  // trocado em silêncio -- aviso explícito antes de salvar.
  const fatorGravado = configuracao?.quantidade_embalagem != null ? Number(configuracao.quantidade_embalagem) : null;
  const fatorDiverge = fatorCalculado != null && fatorGravado != null && Math.abs(fatorGravado - fatorCalculado) > 0.0005;
  const baseUnidade = unidadePadrao(produtoUnidadeMedida) || normalizarCodigoUnidade(produtoUnidadeMedida) || '';

  // Sacos Fechados só opera com unidade-base KG (validado no banco). A opção
  // só aparece para produtos compatíveis; configuração antiga que já
  // controla sacos continua visível, com o alerta, para ser regularizada.
  const unidadeEhKg = baseUnidade === 'KG';
  const mostrarSacos = unidadeEhKg || !!configuracao?.controla_sacos_fechados;

  async function salvar() {
    const mensagemValidacao = validar(dados, estaEditando);
    if (mensagemValidacao) {
      setErro(mensagemValidacao);
      return;
    }

    setErro('');
    setSalvando(true);

    const supabase = createClient();
    const payload = montarPayload(fatorCalculado != null ? { ...dados, quantidade_embalagem: String(fatorCalculado) } : dados, produtoId, estaEditando);

    const resultado = estaEditando
      ? await supabase.from('produto_fornecedores').update(payload).eq('id', configuracao.id)
      : await supabase.from('produto_fornecedores').insert(payload);

    setSalvando(false);

    if (resultado.error) {
      setErro(mensagemErro(resultado.error));
      return;
    }

    onSalvo();
  }

  return (
    <Modal
      titulo={estaEditando ? 'Editar apresentação comercial' : 'Nova apresentação comercial'}
      onFechar={salvando ? undefined : onFechar}
      largura="form"
    >
      <div className={estilos.formApresentacao}>
        <Field label={`Fornecedor ${!estaEditando ? '*' : ''}`.trim()}>
          {estaEditando ? (
            <p className={estilos.leituraValor}>{configuracao.fornecedorNome}</p>
          ) : (
            <Select value={dados.fornecedor_id} onChange={(e) => atualizarCampo('fornecedor_id', e.target.value)}>
              <option value="">Selecione</option>
              {fornecedoresAtivos.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field label="Unidade comercial *">
          <Input
            type="text"
            value={dados.unidade_comercial}
            onChange={(e) => atualizarCampo('unidade_comercial', digitarUnidade(e.target.value))}
            onBlur={(e) => atualizarCampo('unidade_comercial', normalizarCodigoUnidade(e.target.value))}
            placeholder="CX, PCT, FD, KG..."
          />
        </Field>

        <Field label="Apresentação (como vem)">
          <Input
            type="text"
            value={dados.apresentacao}
            onChange={(e) => atualizarCampo('apresentacao', e.target.value)}
            placeholder="Caixa, Pacote, Fardo..."
          />
        </Field>

        <Field
          label="Composição (contém)"
          className={estilos.spanDois}
          dica="Ex.: fardo 6 × 1 UN · caixa 10 × 100 UN · caixa 12 × 500 G. Conteúdo em branco = 1."
        >
          <div className={estilos.composicao}>
            <Input type="number" min="0" step="any" value={dados.composicao_qtd} onChange={(e) => atualizarCampo('composicao_qtd', e.target.value)} placeholder="Qtd. de embalagens" aria-label="Quantidade de embalagens" />
            <span aria-hidden="true">×</span>
            <Input type="number" min="0" step="any" value={dados.composicao_conteudo} onChange={(e) => atualizarCampo('composicao_conteudo', e.target.value)} placeholder="Conteúdo (1)" aria-label="Conteúdo de cada embalagem" />
            <Select value={dados.composicao_unidade} onChange={(e) => atualizarCampo('composicao_unidade', e.target.value)} aria-label="Unidade do conteúdo">
              <option value="">Unidade</option>
              {UNIDADES_CONTEUDO.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </Select>
          </div>
        </Field>

        <Field label={`Equivale em ${baseUnidade || 'unidade-base'}`}>
          {fatorCalculado != null ? (
            <p className={estilos.equivalencia}>
              <strong>{formatarNumero(fatorCalculado)} {baseUnidade}</strong> <span className={estilos.discreto}>(calculado)</span>
            </p>
          ) : (
            <Input
              type="number"
              min="0"
              step="any"
              value={dados.quantidade_embalagem}
              onChange={(e) => atualizarCampo('quantidade_embalagem', e.target.value)}
              placeholder="Fator (opcional)"
              aria-label="Fator para a unidade-base"
            />
          )}
        </Field>

        {(formula || composicao.motivo === 'sem_conversao' || fatorDiverge || (fatorCalculado == null && dados.quantidade_embalagem === '')) && (
          <div className={estilos.larguraTotal}>
            {formula && <p className={estilos.formula}>{formula}</p>}
            {composicao.motivo === 'sem_conversao' && (
              <p className={estilos.itemConfigDetalhe}>
                {dados.composicao_unidade} não converte para {baseUnidade || 'a unidade-base'}: a composição fica só descritiva; informe o fator se souber.
              </p>
            )}
            {fatorDiverge && (
              <Alert tom="warning">
                O fator gravado ({formatarNumero(fatorGravado)} {baseUnidade}) não bate com a composição ({formatarNumero(fatorCalculado)} {baseUnidade}). Ao salvar, vale a composição — confira antes.
              </Alert>
            )}
            {fatorCalculado == null && dados.quantidade_embalagem === '' && composicao.motivo !== 'sem_conversao' && (
              <p className={estilos.itemConfigDetalhe}>Sem composição nem fator, as compras desta apresentação ficam fora da comparação de preços.</p>
            )}
          </div>
        )}

        <Field label="Código no fornecedor">
          <Input
            type="text"
            value={dados.codigo_produto_fornecedor}
            onChange={(e) => atualizarCampo('codigo_produto_fornecedor', e.target.value)}
            placeholder="Opcional"
          />
        </Field>

        <Field label="Observação" className={estilos.spanDois}>
          <Input type="text" value={dados.observacao} onChange={(e) => atualizarCampo('observacao', e.target.value)} placeholder="Opcional" />
        </Field>

        <div className={cx(estilos.larguraTotal, estilos.opcoesApresentacao)}>
          <Checkbox
            rotulo="Apresentação habitual deste fornecedor (vem selecionada nos lançamentos)"
            checked={dados.habitual}
            onChange={(e) => atualizarCampo('habitual', e.target.checked)}
          />
          {estaEditando && (
            <Checkbox
              rotulo="Apresentação ativa"
              checked={dados.ativo}
              onChange={(e) => atualizarCampo('ativo', e.target.checked)}
            />
          )}
          {mostrarSacos && (
            <Checkbox
              rotulo="Controlar sacos fechados"
              checked={dados.controla_sacos_fechados}
              onChange={(e) => atualizarCampo('controla_sacos_fechados', e.target.checked)}
            />
          )}
        </div>

        {mostrarSacos && dados.controla_sacos_fechados && (
          <Field label="Peso por saco (kg) *">
            <Input
              type="number"
              min="0"
              step="any"
              value={dados.peso_por_saco_kg}
              onChange={(e) => atualizarCampo('peso_por_saco_kg', e.target.value)}
              placeholder="Ex.: 25"
            />
          </Field>
        )}
        {mostrarSacos && (dados.controla_sacos_fechados || !unidadeEhKg) && (
          <div className={cx(estilos.spanDois, estilos.itemConfigDetalhe)}>
            {!unidadeEhKg && (
              <Alert tom="warning">
                Sacos Fechados exige unidade-base KG e este produto está em "{produtoUnidadeMedida || '—'}": abrir sacos desta apresentação será rejeitado até a unidade ser KG. Saldos e movimentações existentes não mudam.
              </Alert>
            )}
            {estaEditando && configuracao?.controla_sacos_fechados && (
              <p>Com movimentações de sacos já registradas, o peso não pode mudar — cadastre outra apresentação.</p>
            )}
          </div>
        )}
      </div>

      {erro && <Alert tom="danger" className={estilos.mensagem}>{erro}</Alert>}

      <div className={estilos.rodape}>
        <Button variante="secondary" onClick={onFechar} disabled={salvando}>
          Cancelar
        </Button>
        <Button onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar'}
        </Button>
      </div>
    </Modal>
  );
}
