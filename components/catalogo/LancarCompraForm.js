import { useState } from 'react';
import { createClient } from '../../lib/supabase/client';
import { ordenarOpcoes } from '../../lib/ordenacao/opcoes';
import { dataLocalHoje } from '../../lib/data/dataLocal';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import estilos from './catalogo.module.css';
import CalculoCompra from '../pedidos/CalculoCompra';
import { apresentacaoSugerida, apresentacoesDoFornecedor, descricaoConfiguracao, digitarUnidade, normalizarCodigoUnidade } from '../../lib/produtos/apresentacoes';

// Cria um lançamento manual em public.produtos_historico_compras, ou
// corrige um já existente -- SOMENTE origem='manual' (a página que
// renderiza este form já garante isso: nunca passa um `lancamento` com
// origem='recebimento_pedido' para edição). produto_id/fornecedor_id/
// origem nunca vão no payload de UPDATE -- a trigger
// produtos_historico_compras_protecao (migration 0023) bloqueia os três.
function estadoInicial(lancamento) {
  return {
    fornecedor_id: lancamento?.fornecedor_id || '',
    unidade_comercial: lancamento?.unidade_comercial || '',
    quantidade_comercial: lancamento?.quantidade_comercial != null ? String(lancamento.quantidade_comercial) : '',
    preco_unitario_comercial: lancamento?.preco_unitario_comercial != null ? String(lancamento.preco_unitario_comercial) : '',
    fator_conversao_base: lancamento?.fator_conversao_base != null ? String(lancamento.fator_conversao_base) : '',
    data_compra: lancamento?.data_compra || dataLocalHoje(),
    observacao: lancamento?.observacao || '',
    // Migration 0086: apresentação usada (configuração comercial). Só na
    // criação -- produto_fornecedor_id é imutável depois.
    produto_fornecedor_id: lancamento?.produto_fornecedor_id || '',
  };
}

function validar(dados, estaEditando) {
  if (!estaEditando && !dados.fornecedor_id) {
    return 'Selecione o fornecedor.';
  }
  if (!dados.unidade_comercial.trim()) {
    return 'Informe a unidade comercial.';
  }
  const quantidade = Number(dados.quantidade_comercial);
  if (!Number.isFinite(quantidade) || quantidade <= 0) {
    return 'Quantidade deve ser maior que zero.';
  }
  const preco = Number(dados.preco_unitario_comercial);
  if (!Number.isFinite(preco) || preco < 0) {
    return 'Informe um preço unitário válido.';
  }
  if (dados.fator_conversao_base !== '') {
    const fator = Number(dados.fator_conversao_base);
    if (!Number.isFinite(fator) || fator <= 0) {
      return 'Fator de conversão deve ser maior que zero.';
    }
  }
  if (!dados.data_compra) {
    return 'Informe a data da compra.';
  }
  return null;
}

// fornecedor_id/produto_id/origem só entram no payload na criação -- ver
// comentário de cabeçalho acima.
function montarPayload(dados, produtoId, estaEditando) {
  const payload = {
    // Unidade da apresentação escolhida vai como está cadastrada (o banco
    // confere com a configuração); digitada, no padrão único (KG, G, CX...).
    unidade_comercial: dados.produto_fornecedor_id ? dados.unidade_comercial.trim() : normalizarCodigoUnidade(dados.unidade_comercial),
    quantidade_comercial: Number(dados.quantidade_comercial),
    preco_unitario_comercial: Number(dados.preco_unitario_comercial),
    fator_conversao_base: dados.fator_conversao_base === '' ? null : Number(dados.fator_conversao_base),
    data_compra: dados.data_compra,
    observacao: dados.observacao.trim() || null,
  };

  if (!estaEditando) {
    payload.produto_id = produtoId;
    payload.fornecedor_id = dados.fornecedor_id;
    payload.origem = 'manual';
    // A fotografia da apresentação é gravada pelo banco a partir daqui (0086).
    if (dados.produto_fornecedor_id) payload.produto_fornecedor_id = dados.produto_fornecedor_id;
  }

  return payload;
}

function mensagemErro(error) {
  if (!error) return '';
  const msg = error.message || '';

  if (msg.includes('nao pode ser editado pelo Catalogo')) {
    return 'Este lançamento não pode mais ser editado por aqui (deixou de ser um lançamento manual).';
  }
  if (msg.includes('e imutavel')) {
    return 'Não é possível alterar este campo depois que o lançamento foi criado.';
  }
  if (error.code === '23514') {
    if (msg.includes('quantidade_comercial')) return 'Quantidade deve ser maior que zero.';
    if (msg.includes('preco_comercial')) return 'Preço unitário não pode ser negativo.';
    if (msg.includes('fator_conversao')) return 'Fator de conversão deve ser maior que zero.';
    if (msg.includes('unidade_comercial')) return 'Informe a unidade comercial.';
    return 'Um dos valores não passou na validação do banco.';
  }

  console.error('Erro ao salvar lançamento de compra:', error);
  return 'Não foi possível salvar este lançamento. Tente novamente ou avise um administrador.';
}

export default function LancarCompraForm({ produtoId, unidadeBase, fornecedoresAtivos, configuracoesComerciais, lancamento, onFechar, onSalvo }) {
  const estaEditando = lancamento != null;
  const [dados, setDados] = useState(() => estadoInicial(lancamento));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  function atualizarCampo(campo, valor) {
    setDados((atual) => ({ ...atual, [campo]: valor }));
  }

  // Apresentação (configuração comercial do fornecedor, migration 0086): a
  // habitual vem selecionada; escolher uma apresentação preenche a unidade
  // comercial e o fator e grava o vínculo -- o banco tira a fotografia.
  // "Outra / não sei" deixa tudo manual e, sem fator, a compra fica fora
  // das comparações de preço (nunca uma conversão presumida).
  const apresentacoes = apresentacoesDoFornecedor(configuracoesComerciais, dados.fornecedor_id);

  function aplicarApresentacao(configId) {
    const config = configuracoesComerciais.find((c) => c.id === configId);
    setDados((atual) => ({
      ...atual,
      produto_fornecedor_id: config ? config.id : '',
      unidade_comercial: config ? config.unidade_comercial : atual.unidade_comercial,
      fator_conversao_base: config ? (config.quantidade_embalagem != null ? String(config.quantidade_embalagem) : '') : atual.fator_conversao_base,
    }));
  }

  function escolherFornecedor(fornecedorId) {
    const sugerida = apresentacaoSugerida(configuracoesComerciais, fornecedorId);
    setDados((atual) => ({
      ...atual,
      fornecedor_id: fornecedorId,
      produto_fornecedor_id: sugerida ? sugerida.id : '',
      unidade_comercial: sugerida ? sugerida.unidade_comercial : atual.unidade_comercial,
      fator_conversao_base: sugerida ? (sugerida.quantidade_embalagem != null ? String(sugerida.quantidade_embalagem) : '') : atual.fator_conversao_base,
    }));
  }

  const configEscolhida = configuracoesComerciais.find((c) => c.id === dados.produto_fornecedor_id) || null;

  async function salvar() {
    const mensagemValidacao = validar(dados, estaEditando);
    if (mensagemValidacao) {
      setErro(mensagemValidacao);
      return;
    }

    setErro('');
    setSalvando(true);

    const supabase = createClient();
    const payload = montarPayload(dados, produtoId, estaEditando);

    const resultado = estaEditando
      ? await supabase.from('produtos_historico_compras').update(payload).eq('id', lancamento.id)
      : await supabase.from('produtos_historico_compras').insert(payload);

    setSalvando(false);

    if (resultado.error) {
      setErro(mensagemErro(resultado.error));
      return;
    }

    onSalvo();
  }

  const fatorTravado = !!configEscolhida && configEscolhida.quantidade_embalagem != null;

  return (
    <Modal
      titulo={estaEditando ? 'Editar lançamento de compra' : 'Lançar compra'}
      onFechar={salvando ? undefined : onFechar}
      largura="form"
    >
      <div className={estilos.formApresentacao}>
        <Field label={`Fornecedor ${!estaEditando ? '*' : ''}`.trim()}>
          {estaEditando ? (
            <p className={estilos.leituraValor}>{lancamento.fornecedorNome}</p>
          ) : (
            <Select value={dados.fornecedor_id} onChange={(e) => escolherFornecedor(e.target.value)}>
              <option value="">Selecione</option>
              {fornecedoresAtivos.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {!estaEditando ? (
          <Field label="Apresentação" className={estilos.spanDois}>
            <Select value={dados.produto_fornecedor_id} onChange={(e) => aplicarApresentacao(e.target.value)} disabled={!dados.fornecedor_id}>
              <option value="">{dados.fornecedor_id ? 'Outra / não cadastrada (sem composição)' : 'Escolha o fornecedor'}</option>
              {apresentacoes.map((c) => (
                <option key={c.id} value={c.id}>
                  {descricaoConfiguracao(c, unidadeBase)}
                  {c.habitual ? ' (habitual)' : ''}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Apresentação registrada" className={estilos.spanDois}>
            <p className={estilos.leituraValor}>{lancamento?.apresentacao_descricao || '—'}</p>
          </Field>
        )}

        <Field label="Data da compra *">
          <Input type="date" value={dados.data_compra} onChange={(e) => atualizarCampo('data_compra', e.target.value)} />
        </Field>

        <Field label="Unidade comercial *">
          <Input
            type="text"
            value={dados.unidade_comercial}
            readOnly={!!configEscolhida}
            onChange={(e) => atualizarCampo('unidade_comercial', digitarUnidade(e.target.value))}
            onBlur={(e) => !configEscolhida && atualizarCampo('unidade_comercial', normalizarCodigoUnidade(e.target.value))}
            placeholder="CX, PCT, KG..."
          />
        </Field>

        <Field label="Quantidade *">
          <Input
            type="number"
            min="0"
            step="any"
            value={dados.quantidade_comercial}
            onChange={(e) => atualizarCampo('quantidade_comercial', e.target.value)}
          />
        </Field>

        <Field label={`Preço por ${configEscolhida?.apresentacao || dados.unidade_comercial || 'unidade comercial'} *`}>
          <Input
            type="number"
            min="0"
            step="any"
            value={dados.preco_unitario_comercial}
            onChange={(e) => atualizarCampo('preco_unitario_comercial', e.target.value)}
          />
        </Field>

        <Field
          label={`Fator (${unidadeBase || 'base'} por ${dados.unidade_comercial || 'unidade comercial'})`}
          dica={fatorTravado ? 'Vem da apresentação cadastrada.' : 'Em branco = sem conversão (fica fora da comparação de preços).'}
        >
          <Input
            type="number"
            min="0"
            step="any"
            value={dados.fator_conversao_base}
            disabled={fatorTravado}
            onChange={(e) => atualizarCampo('fator_conversao_base', e.target.value)}
            placeholder="Ex.: caixa com 12 → 12"
          />
        </Field>

        <Field label="Observação">
          <Input type="text" value={dados.observacao} onChange={(e) => atualizarCampo('observacao', e.target.value)} placeholder="Opcional" />
        </Field>

        <div className={estilos.larguraTotal}>
          <CalculoCompra
            quantidade={dados.quantidade_comercial}
            preco={dados.preco_unitario_comercial}
            fator={dados.fator_conversao_base}
            unidadeComercial={dados.unidade_comercial}
            unidadeBase={unidadeBase}
            apresentacao={configEscolhida?.apresentacao}
            horizontal
          />
        </div>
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
