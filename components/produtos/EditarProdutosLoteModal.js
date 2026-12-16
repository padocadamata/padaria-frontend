import { useMemo, useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Select from '../ui/Select';
import Alert from '../ui/Alert';
import { createClient } from '../../lib/supabase/client';
import { cx } from '../../lib/design/cx';
import {
  MANTER,
  REMOVER,
  CAMPOS_LOTE,
  ESCOLHAS_INICIAIS,
  montarAlteracoes,
  contarMudancas,
  montarEsperado,
  textoValor,
  traduzirErroLote,
} from '../../lib/produtos/edicaoLote';
import estilos from './edicaoLote.module.css';

// "Editar N produtos selecionados" (Ciclo 1, PRO-05). Todos os campos começam
// em "Manter atual"; cada campo alterado mostra quantos produtos realmente
// mudam. "Aplicar" é a ÚNICA confirmação. Quem valida tudo e grava (tudo ou
// nada) é a RPC editar_produtos_lote: se algum produto impedir, NADA é
// gravado, o produto e o motivo aparecem, as escolhas continuam aqui e
// "Tirar estes da seleção e continuar" resolve sem perder nada.
export default function EditarProdutosLoteModal({
  produtos,
  secoes,
  categorias,
  podeProducao,
  podeEstoque,
  escolhasIniciais,
  onTirarDaSelecao,
  onAplicado,
  onFechar,
}) {
  const [escolhas, setEscolhas] = useState(escolhasIniciais || ESCOLHAS_INICIAIS);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [impedimentos, setImpedimentos] = useState([]);

  const alteracoes = useMemo(() => montarAlteracoes(escolhas), [escolhas]);
  const contagens = useMemo(() => contarMudancas(produtos, alteracoes), [produtos, alteracoes]);
  const campos = CAMPOS_LOTE.filter((c) => (c.chave === 'producao' ? podeProducao : c.chave === 'estoque' ? podeEstoque : true));
  const algum = Object.keys(alteracoes).length > 0;
  const n = produtos.length;

  function escolher(campo, valor) {
    setEscolhas((e) => ({ ...e, [campo]: valor }));
    setErro('');
    setImpedimentos([]);
  }

  async function aplicar() {
    if (!algum || salvando) return;
    setSalvando(true);
    setErro('');
    setImpedimentos([]);
    const { data, error } = await createClient().rpc('editar_produtos_lote', {
      p_ids: produtos.map((p) => p.id),
      p_alteracoes: alteracoes,
      p_esperado: montarEsperado(produtos, alteracoes),
    });
    setSalvando(false);
    if (error) {
      setErro(traduzirErroLote(error));
      return;
    }
    if (!data?.ok) {
      setImpedimentos(data?.impedimentos || []);
      return;
    }
    onAplicado({ alteracoes, resultado: data, escolhas });
  }

  const opcoesClassificacao = (lista, rotuloRemover) => (
    <>
      <option value={MANTER}>Manter atual</option>
      {lista.map((x) => (
        <option key={x.id} value={x.id}>
          {x.nome}
        </option>
      ))}
      <option value={REMOVER}>{rotuloRemover}</option>
    </>
  );

  function efeito(campo) {
    const c = contagens[campo];
    if (!c) return null;
    const extras = [];
    if (campo === 'ativo' && alteracoes.ativo === false && produtos.some((p) => p.producaoAtiva)) extras.push('quem estiver em Produção sai dela (mesma regra do cadastro individual)');
    if (campo === 'estoque') extras.push(alteracoes.estoque ? 'não cria contagem, saldo nem mínimo' : 'histórico e conferências são mantidos');
    if (campo === 'producao' && alteracoes.producao === false) extras.push('fichas e registros são mantidos');
    return (
      <span className={estilos.loteEfeito}>
        {c.mudam} mudam · {c.jaEstao} já estão assim{extras.length ? ` · ${extras.join(' · ')}` : ''}
      </span>
    );
  }

  const mantidos = campos.filter((c) => !(c.chave in alteracoes)).map((c) => c.rotulo);

  return (
    <Modal titulo={`Editar ${n} produto${n > 1 ? 's' : ''} selecionado${n > 1 ? 's' : ''}`} onFechar={onFechar} largura="lg">
      <p className={estilos.secundario}>Escolha só o que deve mudar. O que ficar em “Manter atual” não é tocado em nenhum produto.</p>
      <div className={estilos.loteGrade}>
        {campos.map((c) => (
          <Field key={c.chave} label={c.rotulo}>
            <Select
              value={escolhas[c.chave]}
              onChange={(e) => escolher(c.chave, e.target.value)}
              className={cx(escolhas[c.chave] !== MANTER && estilos.loteMudou)}
              disabled={salvando}
            >
              {c.chave === 'secao_id' && opcoesClassificacao(secoes, 'Remover seção (ficar sem)')}
              {c.chave === 'categoria_id' && opcoesClassificacao(categorias, 'Remover categoria (ficar sem)')}
              {c.chave === 'ativo' && (
                <>
                  <option value={MANTER}>Manter atual</option>
                  <option value="sim">Ativo</option>
                  <option value="nao">Inativo</option>
                </>
              )}
              {c.chave === 'producao' && (
                <>
                  <option value={MANTER}>Manter atual</option>
                  <option value="sim">Sim (ativar)</option>
                  <option value="nao">Não (desativar)</option>
                </>
              )}
              {c.chave === 'estoque' && (
                <>
                  <option value={MANTER}>Manter atual</option>
                  <option value="sim">Controlar</option>
                  <option value="nao">Não controlar</option>
                </>
              )}
            </Select>
            {efeito(c.chave)}
          </Field>
        ))}
      </div>

      <div className={estilos.loteResumo} aria-live="polite">
        {algum ? (
          <>
            <strong>
              {n} produto{n > 1 ? 's' : ''} selecionado{n > 1 ? 's' : ''}
            </strong>
            <ul>
              {Object.entries(alteracoes).map(([campo, valor]) => (
                <li key={campo}>
                  <strong>{CAMPOS_LOTE.find((c) => c.chave === campo)?.rotulo}:</strong> {textoValor(campo, valor, { secoes, categorias })}{' '}
                  <span className={estilos.secundario}>({contagens[campo]?.mudam} de {n} mudam)</span>
                </li>
              ))}
              <li>
                Demais informações{mantidos.length ? ` (${mantidos.join(', ')} e todos os outros campos)` : ''}: <strong>manter atual</strong>
              </li>
            </ul>
          </>
        ) : (
          'Nenhuma alteração escolhida: todos os campos estão em “Manter atual”.'
        )}
      </div>

      {impedimentos.length > 0 && (
        <Alert tom="danger" role="alert">
          <strong>Nada foi gravado.</strong> {impedimentos.length} produto{impedimentos.length > 1 ? 's impedem' : ' impede'} a alteração:
          <ul>
            {impedimentos.map((i) => (
              <li key={i.produto_id}>
                <strong>{i.nome}</strong>: {i.motivo}
              </li>
            ))}
          </ul>
          <Button variante="secondary" tamanho="sm" onClick={() => onTirarDaSelecao(impedimentos.map((i) => i.produto_id), escolhas)}>
            Tirar {impedimentos.length > 1 ? 'estes' : 'este'} da seleção e continuar
          </Button>
        </Alert>
      )}
      {erro && <Alert tom="danger">{erro}</Alert>}

      <p className={estilos.secundario}>
        Só no cadastro individual: nome, código G3, código de barras, unidade-base, preços e histórico, e as abas Comercial, Ficha Técnica e
        Estoque (mínimo e conferência). Exclusão não existe em lote.
      </p>

      <div className={estilos.loteRodape}>
        <Button variante="secondary" onClick={onFechar} disabled={salvando}>
          Cancelar
        </Button>
        <Button onClick={aplicar} disabled={!algum || salvando}>
          {salvando ? 'Aplicando…' : algum ? `Aplicar a ${n} produto${n > 1 ? 's' : ''}` : 'Aplicar'}
        </Button>
      </div>
    </Modal>
  );
}
