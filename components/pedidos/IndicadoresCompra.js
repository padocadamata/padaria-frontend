import { formatarPrecoPago, formatarPrecoUnidade } from '../../lib/pedidos/indicadoresCompra';
import { formatarDataHistorico } from '../../lib/pedidos/historicoCompras';
import estilos from './IndicadoresCompra.module.css';

// Apresentação ÚNICA dos indicadores de compra (lib/pedidos/indicadoresCompra.js)
// em Produtos, Solicitações, Pedidos e cadastro do produto. Regras visíveis:
//  - "Última compra" = a compra efetiva mais recente (data, fornecedor,
//    preço PAGO pela apresentação). Sem conversão confiável, continua
//    aparecendo -- só sem preço-base;
//  - "Menor preço" = menor preço comparável de TODO o histórico, com
//    fornecedor e data (nunca só dos últimos 3 meses);
//  - "Último comparável" só aparece quando NÃO é a própria última compra,
//    para nunca apresentar um preço antigo como se fosse o mais recente.
// variante: 'compacto' (células de lista) | 'detalhado' (blocos do cadastro).

function nomeFornecedor(r) {
  if (!r) return '—';
  return `${r.fornecedor || 'Fornecedor não identificado'}${r.fornecedorAtivo === false ? ' (inativo)' : ''}`;
}

export function textoForaDaComparacao(ind) {
  if (!ind) return null;
  const partes = [];
  if (ind.comprasSemConversao) partes.push(`${ind.comprasSemConversao} sem conversão`);
  if (ind.comprasOutraUnidade) partes.push(`${ind.comprasOutraUnidade} em outra unidade-base`);
  if (ind.comprasInconsistentes) partes.push(`${ind.comprasInconsistentes} ambígua(s)`);
  return partes.length ? `Fora da comparação: ${partes.join(', ')}.` : null;
}

export default function IndicadoresCompra({ indicadores, unidadeBase, variante = 'compacto', carregando = false, erro = false }) {
  if (carregando) {
    return (
      <span className={estilos.discreto} role="status">
        Carregando…
      </span>
    );
  }
  if (erro) return <span className={estilos.discreto}>Histórico indisponível agora.</span>;
  if (!indicadores || !indicadores.ultimaCompra) return <span className={estilos.discreto}>— Sem compras registradas</span>;

  const { ultimaCompra, ultimoComparavel, menorHistorico } = indicadores;
  const unidade = indicadores.unidadeAtual || unidadeBase || null;
  const comparavelDiferente = ultimoComparavel && ultimoComparavel.id !== ultimaCompra.id;
  const fora = textoForaDaComparacao(indicadores);

  if (variante === 'detalhado') {
    return (
      <div className={estilos.blocos}>
        <div className={estilos.bloco}>
          <div className={estilos.rotulo}>Última compra</div>
          <div>
            {formatarDataHistorico(ultimaCompra.data)} — {nomeFornecedor(ultimaCompra)}
          </div>
          <div className={estilos.detalhe}>
            {formatarPrecoPago(ultimaCompra)}
            {ultimaCompra.apresentacao ? ` · ${ultimaCompra.apresentacao}` : ''}
          </div>
          <div className={estilos.detalhe}>
            {ultimaCompra.precoBase != null ? (
              <>
                Preço-base: <strong>{formatarPrecoUnidade(ultimaCompra.precoBase, unidade)}</strong>
              </>
            ) : (
              <span className={estilos.vazio}>Sem conversão confiável — não entra na comparação de preços.</span>
            )}
          </div>
        </div>
        <div className={estilos.bloco}>
          <div className={estilos.rotulo}>Último preço comparável</div>
          {ultimoComparavel ? (
            <>
              <div className={estilos.valor}>{formatarPrecoUnidade(ultimoComparavel.precoBase, unidade)}</div>
              <div className={estilos.detalhe}>
                {formatarDataHistorico(ultimoComparavel.data)} — {nomeFornecedor(ultimoComparavel)}
              </div>
              {comparavelDiferente && <div className={estilos.detalhe}>Anterior à última compra.</div>}
            </>
          ) : (
            <div className={estilos.vazio}>Nenhuma compra comparável ainda.</div>
          )}
        </div>
        <div className={estilos.bloco}>
          <div className={estilos.rotulo}>Menor preço do histórico</div>
          {menorHistorico ? (
            <>
              <div className={estilos.valor}>{formatarPrecoUnidade(menorHistorico.precoBase, unidade)}</div>
              <div className={estilos.detalhe}>
                {formatarDataHistorico(menorHistorico.data)} — {nomeFornecedor(menorHistorico)}
              </div>
            </>
          ) : (
            <div className={estilos.vazio}>Nenhuma compra comparável ainda.</div>
          )}
        </div>
        {fora && <p className={estilos.nota}>{fora}</p>}
      </div>
    );
  }

  // Compacto (listas): rótulos por extenso -- nunca só ícones.
  return (
    <div className={estilos.compacto}>
      <div className={estilos.linha}>
        <span className={estilos.rotuloLinha} title="Menor preço comparável de todo o histórico, por unidade-base">Menor preço</span>
        {menorHistorico ? (
          <span>
            <strong className={estilos.inteiro}>{formatarPrecoUnidade(menorHistorico.precoBase, unidade)}</strong>{' '}
            <span className={estilos.discreto}>
              {nomeFornecedor(menorHistorico)} · <span className={estilos.inteiro}>{formatarDataHistorico(menorHistorico.data)}</span>
            </span>
          </span>
        ) : (
          <span className={estilos.discreto}>sem preço comparável</span>
        )}
      </div>
      <div className={estilos.linha}>
        <span className={estilos.rotuloLinha} title="Última compra efetiva, no preço pago pela apresentação">Última compra</span>
        <span>
          <strong className={estilos.inteiro}>{formatarPrecoPago(ultimaCompra)}</strong>
          {ultimaCompra.precoBase == null && <span className={estilos.discreto}> (sem conversão)</span>}{' '}
          <span className={estilos.discreto}>
            {nomeFornecedor(ultimaCompra)} · <span className={estilos.inteiro}>{formatarDataHistorico(ultimaCompra.data)}</span>
          </span>
        </span>
      </div>
      {comparavelDiferente && ultimoComparavel.id !== menorHistorico?.id && (
        <div className={estilos.linha}>
          <span className={estilos.rotuloLinha} title="Último preço comparável (anterior à última compra)">Últ. comparável</span>
          <span className={estilos.discreto}>
            <span className={estilos.inteiro}>{formatarPrecoUnidade(ultimoComparavel.precoBase, unidade)}</span> · <span className={estilos.inteiro}>{formatarDataHistorico(ultimoComparavel.data)}</span>
          </span>
        </div>
      )}
    </div>
  );
}
