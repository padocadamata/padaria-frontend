// node --test --import ./lib/funcionarios/__tests__/resolverImports.mjs lib/produtos/__tests__/edicaoLote.test.mjs
// Edição em lote na tabela de Produtos (Ciclo 1, PRO-05): regras puras.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MANTER, REMOVER, ESCOLHAS_INICIAIS, montarAlteracoes, contarMudancas, montarEsperado, textoValor, alcanceSelecao, traduzirErroLote, CAMPOS_LOTE } from '../edicaoLote.js';

const P = [
  { id: 'a', secao_id: 's1', categoria_id: null, ativo: true, producaoAtiva: false, controlaEstoque: false },
  { id: 'b', secao_id: 's2', categoria_id: 'c1', ativo: true, producaoAtiva: true, controlaEstoque: true },
  { id: 'c', secao_id: null, categoria_id: null, ativo: false, producaoAtiva: false, controlaEstoque: false },
];

test('tudo começa em "Manter atual" e manter não vira alteração (nem limpar, nem false)', () => {
  assert.ok(Object.values(ESCOLHAS_INICIAIS).every((v) => v === MANTER));
  assert.deepEqual(montarAlteracoes(ESCOLHAS_INICIAIS), {});
});

test('alterações: remover é explícito (null), sim/não viram booleanos, demais ausentes', () => {
  assert.deepEqual(montarAlteracoes({ ...ESCOLHAS_INICIAIS, secao_id: 's9', categoria_id: REMOVER, estoque: 'sim', producao: 'nao' }), {
    secao_id: 's9', categoria_id: null, producao: false, estoque: true,
  });
  assert.deepEqual(Object.keys(montarAlteracoes({ ...ESCOLHAS_INICIAIS, ativo: 'nao' })), ['ativo']);
});

test('contagem de quem realmente muda e esperado só dos campos alterados', () => {
  const alt = { secao_id: 's1', estoque: true };
  assert.deepEqual(contarMudancas(P, alt), { secao_id: { mudam: 2, jaEstao: 1 }, estoque: { mudam: 2, jaEstao: 1 } });
  assert.deepEqual(montarEsperado(P.slice(0, 2), alt), { a: { secao_id: 's1', estoque: false }, b: { secao_id: 's2', estoque: true } });
});

test('alcance: nesta página, em outras páginas, fora do filtro', () => {
  const r = alcanceSelecao(new Set(['a', 'b', 'x', 'y']), ['a', 'b', 'x'], ['a']);
  assert.deepEqual(r, { total: 4, nestaPagina: 1, outrasPaginas: 2, foraDoFiltro: 1 });
});

test('textos e campos permitidos (sem unidade-base nem identificadores)', () => {
  assert.deepEqual(CAMPOS_LOTE.map((c) => c.chave), ['secao_id', 'categoria_id', 'ativo', 'producao', 'estoque']);
  assert.equal(textoValor('secao_id', null), 'remover (ficar sem seção)');
  assert.equal(textoValor('secao_id', 's1', { secoes: [{ id: 's1', nome: 'Salgados' }] }), 'Salgados');
  assert.equal(textoValor('estoque', true), 'controlar');
  assert.match(traduzirErroLote({ code: '42501', message: '' }), /permissão/);
  assert.match(traduzirErroLote({ message: 'x' }), /Nada foi gravado/);
});
