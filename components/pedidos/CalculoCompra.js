import { calcularCompra, formatarNumero } from '../../lib/produtos/apresentacoes';
import estilos from './CalculoCompra.module.css';

// Quadro de conferência ÚNICO do lançamento de compra (pedido, recebimento,
// compra presencial e lançamento manual): quantidade comercial, preço por
// apresentação, total, equivalente na unidade-base e custo equivalente.
// Sem fator definido, deixa claro que a compra fica sem conversão (fora das
// comparações de preço) -- nunca converte nada por conta própria.
export default function CalculoCompra({ quantidade, preco, fator, unidadeComercial, unidadeBase, apresentacao, compacto = false, horizontal = false }) {
  const { total, equivalente, custoBase, comConversao } = calcularCompra({ quantidade, preco, fator });
  const moeda = (v, casas = 2) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: casas }));
  const nome = apresentacao || unidadeComercial || 'apresentação';
  return (
    <div className={[estilos.quadro, compacto && estilos.compacto, horizontal && estilos.horizontal].filter(Boolean).join(' ')} aria-live="polite">
      <div className={estilos.linha}>
        <span>Quantidade comercial</span>
        <strong>
          {quantidade ? formatarNumero(Number(String(quantidade).replace(',', '.'))) : '—'} {unidadeComercial || ''}
        </strong>
      </div>
      <div className={estilos.linha}>
        <span>Preço por {nome}</span>
        <strong>{preco === '' || preco == null ? '—' : moeda(Number(String(preco).replace(',', '.')), 4)}</strong>
      </div>
      <div className={estilos.linha}>
        <span>Valor total</span>
        <strong className={estilos.destaque}>{moeda(total)}</strong>
      </div>
      {comConversao ? (
        <>
          <div className={estilos.linha}>
            <span>Equivale a</span>
            <strong>
              {equivalente == null ? '—' : formatarNumero(equivalente)} {unidadeBase || ''}
            </strong>
          </div>
          <div className={estilos.linha}>
            <span>Custo equivalente</span>
            <strong className={estilos.destaque}>
              {custoBase == null ? '—' : `${moeda(custoBase, 4)} / ${unidadeBase || 'unidade-base'}`}
            </strong>
          </div>
        </>
      ) : (
        <p className={estilos.aviso}>
          Sem composição/fator: registrada <strong>sem conversão</strong>, fora das comparações de preço. Nada é convertido automaticamente.
        </p>
      )}
    </div>
  );
}
