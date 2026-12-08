// node --import ./lib/funcionarios/__tests__/resolverImports.mjs --test lib/pedidos/__tests__/indicadoresCompra.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscarIndicadoresCompra, comparabilidade, reduzirIndicadoresCompra } from '../indicadoresCompra.js';
import {
  comprasPorFornecedor, eventosPorProduto, frequenciaNaJanela, marcadoresDoDia, mediana, resumoPeriodo, semanaDe, serieSemanal, variacoesPreco,
} from '../inteligenciaCompras.js';

const linha = (o) => ({
  id: o.id, produto_id: o.p || 'p1', fornecedor_id: o.f || 'fA', pedido_item_id: o.item || null, data_compra: o.d,
  criado_em: o.c || `${o.d}T10:00:00Z`, origem: o.origem || 'manual', unidade_comercial: o.u || 'PCT',
  quantidade_comercial: o.q ?? 1, preco_unitario_comercial: o.preco, fator_conversao_base: o.fator ?? null,
  preco_unitario_base: o.fator ? o.preco / o.fator : null, unidade_base_no_momento: o.base ?? 'UN', unidade_base_regularizada: o.reg ?? null,
  conversao_status: o.status ?? null,
});

test('compra INCONSISTENTE (caixa registrada como unidade) não contamina menor preço nem último comparável, mas continua sendo a última compra', () => {
  const m = reduzirIndicadoresCompra([
    linha({ id: 'a', d: '2026-01-10', u: 'UN', preco: 0.5, fator: 1, f: 'fA' }),
    linha({ id: 'b', d: '2026-03-10', u: 'UN', preco: 0.55, fator: 1, status: 'comprovada', f: 'fA' }),
    linha({ id: 'c', d: '2026-06-10', u: 'UN', preco: 0.6, fator: 1, status: 'comprovada', f: 'fB' }),
    linha({ id: 'x', d: '2026-11-10', u: 'UN', preco: 50, fator: 1, status: 'inconsistente', f: 'fC' }), // caixa de 100 como UN
    linha({ id: 'z', d: '2026-02-01', u: 'UN', preco: 0, fator: 1 }), // bonificação: preço zero
  ], new Map([['p1', 'UN']]));
  const i = m.get('p1');
  assert.equal(i.ultimaCompra.id, 'x', 'última compra e último fornecedor continuam identificados');
  assert.equal(i.ultimaCompra.fornecedorId, 'fC');
  assert.equal(i.ultimaCompra.precoPago, 50, 'valor pago original');
  assert.equal(i.ultimaCompra.precoBase, null, 'sem preço-base comparável');
  assert.equal(i.ultimaCompra.conversaoStatus, 'inconsistente');
  assert.equal(i.ultimoComparavel.id, 'c');
  assert.equal(i.menorHistorico.id, 'a', 'preço zero e inconsistente fora; registrada e comprovada participam');
  assert.equal(i.comprasInconsistentes, 1);
  assert.equal(i.comprasSemConversao, 1, 'preço zero não é preço comparável');
  assert.equal(comparabilidade(linha({ id: 'w', d: '2026-01-01', preco: 0.1, fator: 1, status: 'inconsistente' }), 'UN'), 'inconsistente');
});

test('CASO DO DEFEITO: produto com compras só antigas ou só sem fator agora mostra última compra; menor preço sem janela de 3 meses', () => {
  const m = reduzirIndicadoresCompra([
    linha({ id: 'a', d: '2025-01-10', preco: 30, fator: 100 }), // há mais de 3 meses -- antes sumia
    linha({ id: 'b', d: '2026-11-20', preco: 26 }), // última compra sem fator
  ], new Map([['p1', 'UN']]));
  const i = m.get('p1');
  assert.equal(i.ultimaCompra.id, 'b');
  assert.equal(i.ultimaCompra.precoBase, null, 'última compra sem conversão: preço-base não inventado');
  assert.equal(i.ultimaCompra.precoPago, 26);
  assert.equal(i.ultimoComparavel.id, 'a', 'último comparável distinto da última compra');
  assert.equal(i.menorHistorico.id, 'a');
  assert.equal(i.menorHistorico.precoBase, 0.3);
  assert.equal(i.comprasSemConversao, 1);
});

test('menor histórico: menor preço-base; empate -> mais recente; unidade-base diferente fica fora', () => {
  const m = reduzirIndicadoresCompra([
    linha({ id: 'a', d: '2026-01-01', preco: 20, fator: 100 }),
    linha({ id: 'b', d: '2026-03-01', preco: 20, fator: 100 }),
    linha({ id: 'c', d: '2026-02-01', preco: 2, fator: 1, base: 'CX' }), // fator referente a outra base
    linha({ id: 'd', d: '2026-04-01', preco: 2, fator: 1, base: 'CX', reg: 'UN' }), // regularizado para a base atual
  ], new Map([['p1', 'UN']]));
  const i = m.get('p1');
  assert.equal(i.comprasOutraUnidade, 1);
  assert.equal(i.menorHistorico.id, 'b');
  assert.equal(i.ultimoComparavel.id, 'd');
  assert.equal(comparabilidade(linha({ id: 'x', d: '2026-01-01', preco: 1, fator: 1, base: null }), 'UN'), 'comparavel', 'registro antigo sem fotografia assume a unidade atual');
  const presumida = { ...linha({ id: 'p', d: '2024-01-01', preco: 80, fator: 1 }), unidade_base_no_momento: null, unidade_base_presumida: 'CX' };
  assert.equal(comparabilidade(presumida, 'UN'), 'outra_unidade', 'base presumida (0086) diferente da atual: fora da comparação');
  assert.equal(reduzirIndicadoresCompra([presumida], new Map([['p1', 'UN']])).get('p1').ultimaCompra.basePresumida, true, 'presunção identificável');
});

test('grafias equivalentes da unidade-base continuam comparáveis (normalização GR→G não tira compras antigas da comparação)', () => {
  assert.equal(comparabilidade(linha({ id: 'g', d: '2026-01-01', preco: 1, fator: 1, base: 'GR' }), 'G'), 'comparavel');
  assert.equal(comparabilidade(linha({ id: 'k', d: '2026-01-01', preco: 1, fator: 1, base: 'kg' }), 'KG'), 'comparavel');
  assert.equal(comparabilidade(linha({ id: 'l', d: '2026-01-01', preco: 1, fator: 1, base: 'Lt.' }), 'L'), 'comparavel');
  assert.equal(comparabilidade(linha({ id: 'c', d: '2026-01-01', preco: 1, fator: 1, base: 'CX' }), 'UN'), 'outra_unidade');
  assert.equal(comparabilidade(linha({ id: 'gk', d: '2026-01-01', preco: 1, fator: 1, base: 'G' }), 'KG'), 'outra_unidade', 'G e KG são unidades diferentes: só grafia é equivalente');
});

test('buscarIndicadoresCompra lê o histórico inteiro em lotes e resolve fornecedores em lote (cliente falso)', async () => {
  const historico = Array.from({ length: 1500 }, (_, k) => linha({ id: `h${String(k).padStart(4, '0')}`, p: k % 2 ? 'p1' : 'p2', d: '2026-10-01', preco: 10 + (k % 7), fator: 1 }));
  const chamadas = [];
  const supabase = {
    from(tabela) {
      const est = { tabela, inicio: 0, fim: 999, in: null };
      const q = {
        select: () => q, order: () => q,
        in: (c, v) => { est.in = v; return q; },
        range: (a, b) => { est.inicio = a; est.fim = b; return q; },
        then(ok) {
          chamadas.push(tabela);
          let dados = [];
          if (tabela === 'produtos_historico_compras') dados = historico;
          if (tabela === 'produtos') dados = [{ id: 'p1', unidade_medida: 'UN' }, { id: 'p2', unidade_medida: 'UN' }];
          if (tabela === 'fornecedores') dados = [{ id: 'fA', nome: 'Fornecedor A', ativo: true }];
          if (est.in) dados = dados.filter((d) => est.in.includes(d.id));
          return Promise.resolve({ data: dados.slice(est.inicio, Math.min(est.fim + 1, est.inicio + 1000)), error: null }).then(ok);
        },
      };
      return q;
    },
  };
  const { mapa, linhas, error } = await buscarIndicadoresCompra(supabase);
  assert.equal(error, null);
  assert.equal(linhas.length, 1500, 'nenhuma linha perdida no corte de 1000');
  assert.equal(mapa.get('p1').compras, 750);
  assert.equal(mapa.get('p1').menorHistorico.fornecedor, 'Fornecedor A');
  assert.equal(chamadas.filter((t) => t === 'fornecedores').length, 1);
});

test('eventos: mesmo produto repetido no pedido = 1 evento; manuais = 1 cada; frequência e intervalo mediano na janela', () => {
  const pedidoPorItem = new Map([['i1', 'P1'], ['i2', 'P1'], ['i3', 'P2'], ['i4', 'P3']]);
  const linhas = [
    linha({ id: 'a', d: '2026-10-01', item: 'i1', preco: 100, q: 2, fator: 5 }),
    linha({ id: 'b', d: '2026-10-01', item: 'i2', preco: 100, q: 1, fator: 5 }),
    linha({ id: 'c', d: '2026-10-21', item: 'i3', preco: 110, q: 1, fator: 5 }),
    linha({ id: 'd', d: '2026-10-31', item: 'i4', preco: 121, q: 2, fator: 5 }),
    linha({ id: 'e', d: '2026-11-05', preco: 5, q: 12 }), // manual sem fator
    linha({ id: 'f', d: '2026-11-05', preco: 5, q: 12 }),
  ];
  const ev = eventosPorProduto(linhas, { pedidoPorItem, unidadesPorProduto: new Map([['p1', 'UN']]) }).get('p1');
  assert.equal(ev.length, 5, '3 pedidos + 2 manuais');
  const f = frequenciaNaJanela(ev, { hoje: '2026-11-10', dias: 180 });
  assert.equal(f.datasDistintas, 4);
  assert.equal(f.intervaloMediano, 10, 'intervalos 20, 10, 5 -> mediana 10');
  assert.equal(f.suficiente, true);
  assert.equal(f.proxima, '2026-11-15');
  assert.equal(f.vencida, false);
  const f30 = frequenciaNaJanela(ev, { hoje: '2026-11-10', dias: 20 });
  assert.equal(f30.datasDistintas, 2);
  assert.equal(f30.suficiente, false, 'menos de 3 datas na janela -> histórico insuficiente');
  assert.equal(f30.intervaloMediano, null);
  const v = variacoesPreco(ev, { hoje: '2026-11-10' });
  assert.equal(Math.round(v.ultimoPrecoBase * 100) / 100, 24.2);
  assert.equal(Math.round(v.anteriorPrecoBase * 100) / 100, 22);
  assert.equal(v.variacaoAnterior, 10);
  // média ponderada 90d: (300 + 110 + 242) / (15 + 5 + 10) = 21,733
  assert.equal(Math.round(v.media90 * 1000) / 1000, 21.733);
  const r = resumoPeriodo(linhas, { de: '2026-10-01', ate: '2026-11-10', pedidoPorItem });
  assert.deepEqual(r, { valor: 772, pedidos: 3, manuais: 2, eventos: 5, linhas: 6 });
  assert.equal(serieSemanal(linhas, { de: '2026-10-01', ate: '2026-11-10', pedidoPorItem }).reduce((s, x) => s + x.eventos, 0), 5);
});

test('estimativa vencida, mediana e semana', () => {
  assert.equal(mediana([5, 1, 3]), 3);
  assert.equal(mediana([4, 2]), 3);
  assert.equal(mediana([]), null);
  const ev = [{ data: '2026-10-01', precoBase: null }, { data: '2026-10-08' }, { data: '2026-10-15' }];
  const f = frequenciaNaJanela(ev, { hoje: '2026-12-02', dias: 180 });
  assert.equal(f.proxima, '2026-10-22');
  assert.equal(f.vencida, true);
  assert.deepEqual(semanaDe('2026-12-02'), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
});

test('planejamento: marcadores sem nunca criar data por estar abaixo do mínimo', () => {
  const hoje = '2026-12-02';
  const est = { proxima: '2026-12-03', vencida: false };
  assert.deepEqual(marcadoresDoDia({ dia: '2026-12-03', hoje, diasPreferenciais: [4], estimativa: est, abaixoMinimo: true }), ['P', 'E', '▼']);
  assert.deepEqual(marcadoresDoDia({ dia: '2026-12-04', hoje, diasPreferenciais: [], estimativa: est, abaixoMinimo: true }), [], 'abaixo do mínimo sozinho não marca dia');
  assert.deepEqual(marcadoresDoDia({ dia: hoje, hoje, estimativa: { proxima: '2026-11-28', vencida: true } }), ['E!']);
  assert.deepEqual(marcadoresDoDia({ dia: '2026-12-01', hoje, solicitacoes: [{ data: '2026-12-01' }], pedidos: [{ previsao: '2026-12-01' }] }), ['S', 'A']);
});

test('compras por fornecedor: valor, compras sem contar o mesmo pedido duas vezes, produtos e participação; fora do período não entra', () => {
  const pedidoPorItem = new Map([['i1', 'P1'], ['i2', 'P1'], ['i3', 'P2']]);
  const linhas = [
    linha({ id: 'a', d: '2026-10-01', item: 'i1', preco: 100, q: 2, f: 'fA' }),
    linha({ id: 'b', d: '2026-10-01', item: 'i2', p: 'p2', preco: 50, q: 1, f: 'fA' }),
    linha({ id: 'c', d: '2026-10-21', item: 'i3', preco: 100, q: 1, f: 'fB' }),
    linha({ id: 'd', d: '2026-11-05', preco: 50, q: 1, f: 'fB' }),
    linha({ id: 'e', d: '2026-08-01', preco: 999, q: 1, f: 'fC' }),
  ];
  const r = comprasPorFornecedor(linhas, { de: '2026-10-01', ate: '2026-11-10', pedidoPorItem });
  assert.deepEqual(r.map((x) => [x.fornecedorId, x.valor, x.compras, x.produtos, x.participacao]), [
    ['fA', 250, 1, 2, 62.5],
    ['fB', 150, 2, 1, 37.5],
  ]);
  assert.equal(r[1].ultima, '2026-11-05');
});
