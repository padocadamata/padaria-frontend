// node --import ./lib/funcionarios/__tests__/resolverImports.mjs --test lib/pedidos/__tests__/menorPreco.test.mjs
//
// Regra ÚNICA de preços de compra (frente Produtos/Estoque/Compras, Bloco 2):
// helpers de lib/pedidos/menorPreco.js + API de Solicitações
// (buscarHistoricoComprasEmLote) sobre lib/pedidos/indicadoresCompra.js.
// A antiga janela de 3 meses foi ELIMINADA do indicador padrão -- o teste
// "fora da janela" virou o caso do defeito corrigido.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TAMANHO_BLOCO_IDS_HISTORICO, compararCandidatosMenorPreco, dividirEmBlocosHistorico } from '../menorPreco.js';
import { buscarHistoricoComprasEmLote, formatarPrecoBase } from '../historicoCompras.js';

// ------------------------------------------------------------
// Supabase FALSO (somente memória -- nada toca o banco real). Imita o que
// importa do PostgREST: in, order asc/desc, range e o corte silencioso de
// max_rows (1000 linhas por resposta, sem erro).
// ------------------------------------------------------------
function criarSupabaseFalso(tabelas, { maxRows = 1000, falhar } = {}) {
  const chamadas = [];
  return {
    chamadas,
    from(tabela) {
      const estado = { campoIn: null, valoresIn: null, filtros: [], ordem: [] };
      const consulta = {
        select() {
          return consulta;
        },
        in(campo, valores) {
          estado.campoIn = campo;
          estado.valoresIn = valores;
          return consulta;
        },
        gte(campo, valor) {
          estado.filtros.push((l) => l[campo] >= valor);
          return consulta;
        },
        not(campo, operador, valor) {
          assert.equal(operador, 'is');
          assert.equal(valor, null);
          estado.filtros.push((l) => l[campo] != null);
          return consulta;
        },
        order(campo, { ascending = true } = {}) {
          estado.ordem.push({ campo, ascending });
          return consulta;
        },
        range(de, ate) {
          chamadas.push({ tabela, campoIn: estado.campoIn, tamanhoIn: estado.valoresIn?.length ?? 0, de, ate, ordem: estado.ordem.map((o) => `${o.campo}${o.ascending ? '' : ' desc'}`) });
          if (falhar && falhar({ tabela, de })) {
            return Promise.resolve({ data: null, error: { message: `falha simulada em ${tabela}` } });
          }
          const ids = new Set(estado.valoresIn || []);
          const linhas = (tabelas[tabela] || [])
            .filter((l) => !estado.campoIn || ids.has(l[estado.campoIn]))
            .filter((l) => estado.filtros.every((f) => f(l)))
            .sort((a, b) => {
              for (const { campo, ascending } of estado.ordem) {
                if (a[campo] < b[campo]) return ascending ? -1 : 1;
                if (a[campo] > b[campo]) return ascending ? 1 : -1;
              }
              return 0;
            });
          return Promise.resolve({ data: linhas.slice(de, Math.min(ate + 1, de + maxRows)), error: null });
        },
      };
      return consulta;
    },
  };
}

let seq = 0;
function compra(produto_id, preco, data, extra = {}) {
  seq += 1;
  return {
    id: `h${String(seq).padStart(6, '0')}`,
    produto_id,
    fornecedor_id: 'fA',
    preco_unitario_base: preco,
    preco_unitario_comercial: preco == null ? 50 : preco,
    quantidade_comercial: 1,
    unidade_comercial: 'KG',
    data_compra: data,
    criado_em: `${data}T10:00:00.000000+00:00`,
    unidade_base_no_momento: 'kg',
    ...extra,
  };
}

const FORNECEDORES = [
  { id: 'fA', nome: 'legado A', nome_fantasia: 'Atacadão Centro', razao_social: 'A LTDA', ativo: true },
  { id: 'fB', nome: 'legado B', nome_fantasia: null, razao_social: 'Distribuidora B LTDA', ativo: false },
];
const PRODUTOS = Array.from({ length: 500 }, (_, i) => ({ id: `p${i}`, unidade_medida: 'KG' }));

test('desempate do menor preço: menor preço-base; empate -> mais recente, criado_em, id', () => {
  const a = compra('p', 10, '2026-01-01');
  const b = compra('p', 10, '2026-02-01');
  const c = compra('p', 9, '2025-01-01');
  assert.ok(compararCandidatosMenorPreco(c, a) < 0);
  assert.ok(compararCandidatosMenorPreco(b, a) < 0);
  assert.equal(dividirEmBlocosHistorico([1, 2, 3, 4, 5], 2).length, 3);
});

function ambienteSolicitacoes(qtdProdutos = 3) {
  const historico = [
    compra('p0', 20, '2026-10-01', { fornecedor_id: 'fA' }),
    compra('p0', 18, '2026-09-01', { fornecedor_id: 'fB', unidade_base_no_momento: null }),
    compra('p0', 5, '2026-01-01'), // antes "fora da janela" -- agora conta (sem janela)
    compra('p1', null, '2026-10-05', { fornecedor_id: 'fB' }), // só compra sem conversão
  ];
  const ids = Array.from({ length: qtdProdutos }, (_, i) => `p${i}`);
  return { ids, tabelas: { produtos_historico_compras: historico, produtos: PRODUTOS, fornecedores: FORNECEDORES } };
}

test('CORREÇÃO: menor preço de TODO o histórico; última compra e último comparável distintos', async () => {
  const { ids, tabelas } = ambienteSolicitacoes(3);
  const supabase = criarSupabaseFalso(tabelas);
  const mapa = await buscarHistoricoComprasEmLote([...ids, 'p0', null], { supabase });
  const p0 = mapa.get('p0');
  assert.equal(p0.ultimaCompra.data, '2026-10-01');
  assert.equal(p0.ultimaCompra.fornecedor, 'Atacadão Centro');
  assert.equal(p0.menorHistorico.precoBase, 5, 'compra de jan/2026 (antes fora da janela de 3 meses) agora vale');
  assert.equal(p0.menorHistorico.data, '2026-01-01');
  assert.equal(p0.menorHistorico.fornecedor, 'Atacadão Centro');
  // produto só com compra sem conversão: mostra a última compra (antes "sem histórico")
  const p1 = mapa.get('p1');
  assert.equal(p1.ultimaCompra.data, '2026-10-05');
  assert.equal(p1.ultimaCompra.fornecedor, 'Distribuidora B LTDA');
  assert.equal(p1.ultimaCompra.precoBase, null);
  assert.equal(p1.ultimaCompra.precoPago, 50);
  assert.equal(p1.menorHistorico, null);
  // nunca comprado: ausente do Map
  assert.equal(mapa.get('p2'), undefined);
});

test('Solicitações: lista vazia não consulta nada', async () => {
  const supabase = criarSupabaseFalso({});
  const mapa = await buscarHistoricoComprasEmLote([], { supabase });
  assert.equal(mapa.size, 0);
  assert.equal(supabase.chamadas.length, 0);
});

test('Solicitações: centenas de produtos -> ids em blocos (sem .in() gigante)', async () => {
  const { ids, tabelas } = ambienteSolicitacoes(450);
  const supabase = criarSupabaseFalso(tabelas);
  await buscarHistoricoComprasEmLote(ids, { supabase });
  const comIn = supabase.chamadas.filter((c) => c.campoIn);
  assert.ok(comIn.every((c) => c.tamanhoIn <= TAMANHO_BLOCO_IDS_HISTORICO));
  assert.equal(supabase.chamadas.filter((c) => c.tabela === 'produtos_historico_compras').length, 3);
});

test('Solicitações: >1000 linhas de um mesmo bloco são lidas por completo', async () => {
  const historico = [];
  for (let i = 0; i < 1200; i += 1) historico.push(compra('p0', 40, '2026-10-15'));
  historico.push(compra('p0', 2, '2025-07-30', { fornecedor_id: 'fB' }));
  const supabase = criarSupabaseFalso({ produtos_historico_compras: historico, produtos: PRODUTOS, fornecedores: FORNECEDORES });
  const mapa = await buscarHistoricoComprasEmLote(['p0'], { supabase });
  assert.equal(mapa.get('p0').menorHistorico.precoBase, 2);
  assert.equal(mapa.get('p0').compras, 1201);
});

test('Solicitações: erro de consulta LANÇA (tela mostra "Não foi possível carregar"), nunca "sem histórico"', async () => {
  const { ids, tabelas } = ambienteSolicitacoes(2);
  for (const tabela of ['produtos_historico_compras', 'produtos', 'fornecedores']) {
    const supabase = criarSupabaseFalso(tabelas, { falhar: (c) => c.tabela === tabela });
    const consoleErro = console.error;
    console.error = () => {};
    try {
      await assert.rejects(buscarHistoricoComprasEmLote(ids, { supabase }), `falha em ${tabela} deve rejeitar`);
    } finally {
      console.error = consoleErro;
    }
  }
});

test('formatarPrecoBase: nunca inventa valor nem unidade', () => {
  assert.equal(formatarPrecoBase(null, 'KG'), null);
  assert.equal(formatarPrecoBase(14.8, 'KG'), 'R$\u00a014,80/KG');
});
