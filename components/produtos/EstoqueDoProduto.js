import { useMemo, useState } from 'react';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Checkbox from '../ui/Checkbox';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Select from '../ui/Select';
import { createClient } from '../../lib/supabase/client';
import { DIAS_SEMANA, SITUACOES_ESTOQUE, lerQuantidadeDigitada, linhaEstoque } from '../../lib/produtos/estoque';
import { formatarNumero, normalizarCodigoUnidade } from '../../lib/produtos/apresentacoes';
import { mensagemErroEstoque } from '../../lib/produtos/mensagensEstoque';
import estilos from './produtos.module.css';

// Subaba "Estoque" do cadastro do produto (migration 0085). A MESMA
// gravação da tabela de Estoque (salvar_estoque_lote), para um produto:
//  - controlar ou não; unidade de conferência (unidade-base, uma
//    apresentação fechada com fator, ou sacos fechados);
//  - mínimo e atual (vazio = não informado, nunca zero);
//  - "Confirmar conferência" registra a data mesmo com a mesma quantidade;
//    mudar só o mínimo não é conferência;
//  - dias preferenciais de compra (programação manual -- a estimativa pelo
//    histórico aparece separada no Planejamento).
export default function EstoqueDoProduto({ produto, registro, configuracoes = [], sacos = null, podeConferir, podeConfigurar, onSalvo }) {
  const linha = useMemo(() => linhaEstoque({ produto, registro, sacos }), [produto, registro, sacos]);
  const opcoesUnidade = useMemo(() => {
    const lista = [];
    // Padrão único de unidades (KG, CX, PCT...); 'saco' é um marcador do banco.
    const base = normalizarCodigoUnidade(produto.unidade_medida);
    if (base) lista.push({ valor: `base`, rotulo: `${base} (unidade-base)`, unidade: base, fator: 1 });
    for (const c of configuracoes.filter((x) => x.ativo && x.quantidade_embalagem != null && !x.controla_sacos_fechados)) {
      const unidadeCfg = normalizarCodigoUnidade(c.unidade_comercial);
      const rotulo = `${c.apresentacao || unidadeCfg} fechado(a) · ${formatarNumero(c.quantidade_embalagem)} ${base}`;
      if (!lista.some((o) => o.unidade === unidadeCfg && o.fator === Number(c.quantidade_embalagem))) {
        lista.push({ valor: `cfg:${c.id}`, rotulo, unidade: unidadeCfg, fator: Number(c.quantidade_embalagem) });
      }
    }
    if (sacos?.unico) lista.push({ valor: 'saco', rotulo: `Sacos fechados (${formatarNumero(sacos.pesoUnico)} kg) — saldo do módulo Sacos`, unidade: 'saco', fator: 1, peso: sacos.pesoUnico });
    return lista;
  }, [configuracoes, produto.unidade_medida, sacos]);

  const unidadeAtualValor = (() => {
    if (!registro) return sacos?.unico ? 'saco' : 'base';
    if (registro.unidade_controle === 'saco') return 'saco';
    const o = opcoesUnidade.find((x) => x.unidade === normalizarCodigoUnidade(registro.unidade_controle) && x.fator === Number(registro.fator_controle));
    return o ? o.valor : 'base';
  })();

  const [controlar, setControlar] = useState(!!registro?.controlar);
  const [unidadeValor, setUnidadeValor] = useState(unidadeAtualValor);
  const [minimo, setMinimo] = useState(registro?.estoque_minimo != null ? String(Number(registro.estoque_minimo)).replace('.', ',') : '');
  const [atual, setAtual] = useState(registro?.estoque_atual != null ? String(Number(registro.estoque_atual)).replace('.', ',') : '');
  const [dias, setDias] = useState(registro?.dias_compra || []);
  const [confirmar, setConfirmar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');

  const opcao = opcoesUnidade.find((o) => o.valor === unidadeValor) || opcoesUnidade[0];
  const ehSaco = opcao?.valor === 'saco';
  const nomeUnidade = ehSaco ? 'sacos' : opcao?.unidade || produto.unidade_medida || '';
  const situacao = SITUACOES_ESTOQUE[linha.situacao];

  function alternarDia(valor) {
    setDias((atuais) => (atuais.includes(valor) ? atuais.filter((d) => d !== valor) : [...atuais, valor].sort()));
  }

  async function salvar() {
    setErro('');
    setOk('');
    const min = lerQuantidadeDigitada(minimo);
    const at = ehSaco ? null : lerQuantidadeDigitada(atual);
    if (min === undefined || at === undefined) {
      setErro('Informe números maiores ou iguais a zero (ou deixe em branco para "não informado").');
      return;
    }
    const item = { produto_id: produto.id, atualizado_em_esperado: registro?.atualizado_em || null };
    const mudouUnidade = !registro
      ? true
      : ((registro.unidade_controle === 'saco' ? 'saco' : normalizarCodigoUnidade(registro.unidade_controle)) !== (ehSaco ? 'saco' : opcao.unidade) || Number(registro.fator_controle) !== (ehSaco ? 1 : opcao.fator));
    if (podeConfigurar) {
      if (!registro || controlar !== !!registro.controlar) item.controlar = controlar;
      if (mudouUnidade) {
        item.unidade_controle = ehSaco ? 'saco' : opcao.unidade;
        item.fator_controle = ehSaco ? 1 : opcao.fator;
        item.peso_saco_kg_controle = ehSaco ? opcao.peso : null;
        item.estoque_minimo = min;
        if (!ehSaco) item.estoque_atual = at;
      }
      const minAnterior = registro?.estoque_minimo != null ? Number(registro.estoque_minimo) : null;
      if (min !== minAnterior) item.estoque_minimo = min;
      const diasAnteriores = registro?.dias_compra || [];
      if (JSON.stringify([...dias].sort()) !== JSON.stringify([...diasAnteriores].sort())) item.dias_compra = dias;
    }
    if (podeConferir && !ehSaco) {
      const atAnterior = registro?.estoque_atual != null ? Number(registro.estoque_atual) : null;
      if (at !== atAnterior && !Object.prototype.hasOwnProperty.call(item, 'estoque_atual')) item.estoque_atual = at;
      if (confirmar) item.confirmar_conferencia = true;
    }
    if (Object.keys(item).length <= 2) {
      setOk('Nada a salvar.');
      return;
    }
    setSalvando(true);
    const { data, error } = await createClient().rpc('salvar_estoque_lote', { p_linhas: [item] });
    setSalvando(false);
    if (error) {
      setErro(mensagemErroEstoque(error));
      return;
    }
    if (data?.conflitos?.length) {
      setErro('Este estoque foi alterado por outra pessoa depois que a tela foi aberta. Recarregue para ver os valores atuais — nada foi sobrescrito.');
      return;
    }
    setConfirmar(false);
    setOk('Estoque salvo.');
    onSalvo?.();
  }

  const somenteLeitura = !podeConfigurar && !podeConferir;

  return (
    <div className={estilos.estoqueProduto}>
      <div className={estilos.estoqueCabecalho}>
        <span>
          Situação: <Badge tom={situacao?.tom || 'neutral'}>{situacao?.rotulo || '—'}</Badge>
        </span>
        {linha.necessidade != null && (
          <span>
            Necessidade: <strong>{formatarNumero(linha.necessidade)} {linha.ehSaco ? 'sacos' : linha.unidade}</strong>
            {linha.necessidadeBase != null && linha.necessidadeBase !== linha.necessidade && ` = ${formatarNumero(linha.necessidadeBase)} ${produto.unidade_medida}`}
          </span>
        )}
      </div>

      <div className={estilos.grade}>
        <div>
          <Checkbox rotulo="Controlar estoque" checked={controlar} disabled={!podeConfigurar} onChange={(e) => setControlar(e.target.checked)} />
          <p className={estilos.ajuda}>Entra na rotina de conferência da aba Estoque. Independente de “Em produção”.</p>
        </div>
        <Field label="Conferir em *" dica="Unidade gravada junto com o estoque. Trocar a unidade pede mínimo e atual de novo — nada é convertido em silêncio.">
          <Select value={unidadeValor} onChange={(e) => setUnidadeValor(e.target.value)} disabled={!podeConfigurar || opcoesUnidade.length === 0}>
            {opcoesUnidade.length === 0 && <option value="">Informe a unidade-base em Dados gerais</option>}
            {opcoesUnidade.map((o) => (
              <option key={o.valor} value={o.valor}>{o.rotulo}</option>
            ))}
          </Select>
        </Field>
        <Field label={`Estoque mínimo (${nomeUnidade})`}>
          <Input value={minimo} onChange={(e) => setMinimo(e.target.value)} placeholder="não informado" inputMode="decimal" disabled={!podeConfigurar} />
        </Field>
        {ehSaco ? (
          <Field label="Atual (sacos fechados)">
            <p className={estilos.ajuda}>
              {sacos?.semAcesso
                ? 'Saldo de sacos sem acesso para este usuário.'
                : `${formatarNumero(sacos?.saldoSacos ?? 0)} sacos fechados — vem do módulo Sacos Fechados e não inclui sacos abertos.`}
            </p>
          </Field>
        ) : (
          <Field label={`Estoque atual (${nomeUnidade})`}>
            <Input value={atual} onChange={(e) => setAtual(e.target.value)} placeholder="não conferido" inputMode="decimal" disabled={!podeConferir} />
          </Field>
        )}
      </div>

      {sacos && !sacos.unico && (
        <Alert tom="info" className={estilos.mensagem}>
          Sacos Fechados com pesos diferentes ({sacos.pesos.map((p) => `${formatarNumero(p)} kg`).join(' e ')}): o saldo aparece por configuração no módulo Sacos e não há sugestão automática de quantidade.
        </Alert>
      )}

      {!ehSaco && (
        <div className={estilos.conferencia}>
          <span>
            Última conferência física:{' '}
            <strong>{registro?.conferido_em ? new Date(registro.conferido_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca'}</strong>
          </span>
          {podeConferir && (
            <Checkbox rotulo="Confirmar conferência agora (mesmo que a quantidade não mude)" checked={confirmar} onChange={(e) => setConfirmar(e.target.checked)} />
          )}
        </div>
      )}

      <Field label="Dias preferenciais de compra" dica="Programação manual. A estimativa pelo histórico aparece separada no Planejamento e nunca altera estes dias.">
        <div className={estilos.dias} role="group" aria-label="Dias preferenciais de compra">
          {DIAS_SEMANA.map((d) => (
            <label key={d.valor} className={estilos.dia}>
              <input type="checkbox" checked={dias.includes(d.valor)} disabled={!podeConfigurar} onChange={() => alternarDia(d.valor)} /> {d.curto}
            </label>
          ))}
        </div>
      </Field>

      {erro && <Alert tom="danger" className={estilos.mensagem}>{erro}</Alert>}
      {ok && <Alert tom="success" className={estilos.mensagem}>{ok}</Alert>}
      {!somenteLeitura && (
        <div className={estilos.rodape}>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar estoque'}
          </Button>
        </div>
      )}
    </div>
  );
}
