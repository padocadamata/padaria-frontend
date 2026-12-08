// node --import ./lib/funcionarios/__tests__/resolverImports.mjs --test lib/produtos/__tests__/produtos.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  apresentacaoSugerida, calcularCompra, descricaoConfiguracao, fatorDaComposicao, fatorUnidadeConhecida, formulaComposicao,
  digitarUnidade, normalizarCodigoUnidade, situacaoUnidadeBase, unidadeParaGravar, unidadePadrao,
} from '../apresentacoes.js';
import { coberturaNecessidade, itemParaGravar, lerQuantidadeDigitada, linhaEstoque, resumoSacos, situacaoPorValores, textoDias } from '../estoque.js';

test('unidades: grafias equivalentes e situação do cadastro (GR -> G autorizado)', () => {
  assert.equal(unidadePadrao('kg '), 'KG');
  assert.equal(unidadePadrao('GR'), 'G');
  assert.equal(unidadePadrao('und'), 'UN');
  assert.equal(unidadePadrao('CX'), null);
  assert.equal(situacaoUnidadeBase('UN'), 'padrao');
  assert.equal(situacaoUnidadeBase('gr'), 'grafia');
  assert.equal(situacaoUnidadeBase('CX'), 'fora_do_padrao');
  assert.equal(situacaoUnidadeBase(''), 'vazia');
});

test('conversões só entre unidades conhecidas (espelho do banco)', () => {
  assert.equal(fatorUnidadeConhecida('G', 'KG'), 0.001);
  assert.equal(fatorUnidadeConhecida('KG', 'G'), 1000);
  assert.equal(fatorUnidadeConhecida('ML', 'L'), 0.001);
  assert.equal(fatorUnidadeConhecida('un', 'UN'), 1);
  assert.equal(fatorUnidadeConhecida('UN', 'KG'), null, 'nunca presume peso de unidade');
  assert.equal(fatorUnidadeConhecida('CX', 'UN'), null);
});

test('composição: exemplos do briefing', () => {
  assert.equal(fatorDaComposicao({ qtd: 100, conteudo: 1, unidade: 'UN' }, 'UN').fator, 100);
  assert.equal(fatorDaComposicao({ qtd: 10, conteudo: 100, unidade: 'UN' }, 'UN').fator, 1000);
  assert.equal(fatorDaComposicao({ qtd: 12, conteudo: 500, unidade: 'G' }, 'KG').fator, 6);
  assert.equal(fatorDaComposicao({ qtd: 1, conteudo: 2, unidade: 'KG' }, 'KG').fator, 2, 'palito de chocolate: caixa = 2 KG');
  assert.equal(fatorDaComposicao({ qtd: 6, conteudo: '', unidade: 'UN' }, 'UN').motivo, 'incompleta', 'conteúdo vazio não presume 1 aqui (o formulário trata)');
  assert.equal(fatorDaComposicao({ qtd: 6, conteudo: 1, unidade: 'UN' }, 'UN').fator, 6, 'fardo com 6 unidades');
  assert.equal(fatorDaComposicao({ qtd: 1, conteudo: 25, unidade: 'KG' }, 'KG').fator, 25, 'saco de farinha 25 KG');
  assert.equal(fatorDaComposicao({ qtd: 6, conteudo: 1, unidade: 'UN' }, 'KG').motivo, 'sem_conversao');
  assert.equal(fatorDaComposicao({ qtd: '', conteudo: 1, unidade: 'UN' }, 'UN').motivo, 'incompleta');
  assert.equal(formulaComposicao({ nome: 'Caixa', qtd: 10, conteudo: 100, unidade: 'UN' }, 'UN'), '1 caixa = 10 × 100 UN = 1.000 UN');
  assert.match(formulaComposicao({ nome: 'Caixa', qtd: 12, conteudo: 500, unidade: 'G' }, 'KG'), /= 6 KG$/);
});

test('cálculo da compra: exemplos 1, 2 e 3 do briefing; sem fator não converte', () => {
  assert.deepEqual(calcularCompra({ quantidade: 3, preco: 25, fator: 100 }), { total: 75, equivalente: 300, custoBase: 0.25, comConversao: true });
  assert.deepEqual(calcularCompra({ quantidade: 1, preco: 200, fator: 1000 }), { total: 200, equivalente: 1000, custoBase: 0.2, comConversao: true });
  assert.deepEqual(calcularCompra({ quantidade: 1, preco: 96, fator: 6 }), { total: 96, equivalente: 6, custoBase: 16, comConversao: true });
  assert.deepEqual(calcularCompra({ quantidade: 4, preco: '79,14', fator: 25 }), { total: 316.56, equivalente: 100, custoBase: 3.1656, comConversao: true }, '4 sacos de farinha 25 KG');
  assert.equal(calcularCompra({ quantidade: 4, preco: '', fator: 25 }).total, null, 'preço não informado não vira R$ 0,00');
  const sem = calcularCompra({ quantidade: 2, preco: '24,50', fator: null });
  assert.equal(sem.total, 49);
  assert.equal(sem.equivalente, null);
  assert.equal(sem.custoBase, null);
  assert.equal(sem.comConversao, false);
});

test('apresentação sugerida: habitual; senão a única; mais de uma sem habitual = nenhuma', () => {
  const configs = [
    { id: 'a', fornecedor_id: 'f1', unidade_comercial: 'PCT', ativo: true },
    { id: 'b', fornecedor_id: 'f1', unidade_comercial: 'CX', ativo: true, habitual: true },
    { id: 'c', fornecedor_id: 'f2', unidade_comercial: 'PCT', ativo: true },
    { id: 'd', fornecedor_id: 'f3', unidade_comercial: 'CX', ativo: true },
    { id: 'e', fornecedor_id: 'f3', unidade_comercial: 'PCT', ativo: true },
    { id: 'x', fornecedor_id: 'f2', unidade_comercial: 'CX', ativo: false },
  ];
  assert.equal(apresentacaoSugerida(configs, 'f1').id, 'b');
  assert.equal(apresentacaoSugerida(configs, 'f2').id, 'c');
  assert.equal(apresentacaoSugerida(configs, 'f3'), null);
  assert.equal(descricaoConfiguracao({ apresentacao: 'Caixa', unidade_comercial: 'CX', composicao_qtd: 10, composicao_conteudo: 100, composicao_unidade: 'UN', quantidade_embalagem: 1000 }, 'UN'), 'Caixa · 10 x 100 UN · = 1.000 UN');
});

test('estoque: NULL ≠ 0 e situações', () => {
  assert.equal(situacaoPorValores(null, null), 'semconf');
  assert.equal(situacaoPorValores(5, null), 'semconf');
  assert.equal(situacaoPorValores(null, 0), 'semmin');
  assert.equal(situacaoPorValores(5, 0), 'abaixo');
  assert.equal(situacaoPorValores(10, 12), 'limite');
  assert.equal(situacaoPorValores(10, 13), 'ok');
  assert.equal(situacaoPorValores(0, 0), 'limite');
  assert.equal(lerQuantidadeDigitada(''), null);
  assert.equal(lerQuantidadeDigitada('0'), 0);
  assert.equal(lerQuantidadeDigitada('2,5'), 2.5);
  assert.equal(lerQuantidadeDigitada('-1'), undefined);
  assert.equal(lerQuantidadeDigitada('abc'), undefined);
  assert.equal(textoDias([4, 1]), 'seg · qui');
});

test('estoque: unidade de conferência em pacote converte a necessidade; unidade-base alterada suspende', () => {
  const produto = { unidade_medida: 'UN' };
  const reg = { produto_id: 'p', controlar: true, unidade_controle: 'PCT', fator_controle: 100, unidade_base_controle: 'UN', estoque_minimo: 5, estoque_atual: 3 };
  const l = linhaEstoque({ produto, registro: reg });
  assert.equal(l.situacao, 'abaixo');
  assert.equal(l.necessidade, 2);
  assert.equal(l.necessidadeBase, 200);
  const alterada = linhaEstoque({ produto: { unidade_medida: 'KG' }, registro: reg });
  assert.equal(alterada.situacao, 'alterada');
  assert.equal(alterada.necessidade, null);
});

test('estoque × Sacos: um peso converte para KG; pesos diferentes sem sugestão; sem permissão sem número', () => {
  const configs = [{ id: 'c1', ativo: true, controla_sacos_fechados: true, peso_por_saco_kg: 25 }];
  const sacos = resumoSacos(configs, new Map([['c1', 4]]), 'KG');
  const reg = { produto_id: 'p', controlar: true, unidade_controle: 'saco', fator_controle: 1, peso_saco_kg_controle: 25, estoque_minimo: 6, estoque_atual: null };
  const l = linhaEstoque({ produto: { unidade_medida: 'KG' }, registro: reg, sacos });
  assert.equal(l.atual, 4);
  assert.equal(l.situacao, 'abaixo');
  assert.equal(l.necessidade, 2);
  assert.equal(l.necessidadeBase, 50, '2 sacos x 25 kg');
  const dois = resumoSacos([...configs, { id: 'c2', ativo: true, controla_sacos_fechados: true, peso_por_saco_kg: 50 }], new Map([['c1', 3], ['c2', 1]]), 'KG');
  const amb = linhaEstoque({ produto: { unidade_medida: 'KG' }, registro: reg, sacos: dois });
  assert.equal(amb.situacao, 'sacos_ambiguo');
  assert.equal(amb.necessidadeBase, null);
  const semAcesso = linhaEstoque({ produto: { unidade_medida: 'KG' }, registro: reg, sacos: resumoSacos(configs, null, 'KG') });
  assert.equal(semAcesso.situacao, 'sacos_sem_acesso');
  assert.equal(semAcesso.atual, null);
});

test('itemParaGravar: só chaves alteradas + atualizado_em esperado + confirmação', () => {
  assert.deepEqual(itemParaGravar('p', { atualizado_em: 't1' }, { estoque_atual: 0, confirmar_conferencia: true }),
    { produto_id: 'p', atualizado_em_esperado: 't1', estoque_atual: 0, confirmar_conferencia: true });
  assert.deepEqual(itemParaGravar('p', null, { estoque_minimo: null }), { produto_id: 'p', atualizado_em_esperado: null, estoque_minimo: null });
});

test('padrão único de unidades: maiúsculas na digitação; grafia padrão e sem espaços na gravação', () => {
  assert.equal(digitarUnidade('  kg'), 'KG');
  assert.equal(digitarUnidade('cx  12'), 'CX 12');
  for (const [entrada, saida] of [['kg', 'KG'], ['Kg ', 'KG'], [' KG', 'KG'], ['gr', 'G'], ['GR.', 'G'], ['lt', 'L'], ['und', 'UN'], ['cx', 'CX'], ['pct', 'PCT'], ['  fd ', 'FD'], ['sc  25', 'SC 25'], ['', '']]) {
    assert.equal(normalizarCodigoUnidade(entrada), saida, entrada);
  }
  // Configuração antiga com grafia equivalente: grava o texto cadastrado (o banco confere pelo texto)
  assert.equal(unidadeParaGravar('g', ['GR', 'CX']), 'GR');
  assert.equal(unidadeParaGravar('cx', ['Cx']), 'Cx');
  assert.equal(unidadeParaGravar('kg', ['CX']), 'KG');
  // Unidades distintas nunca viram a mesma
  assert.equal(unidadeParaGravar('CX', ['PCT']), 'CX');
});

test('cobertura da necessidade: OVOS (mín 90, atual 40, pendente 60) -> necessidade 50 coberta; outra unidade não converte', () => {
  const c = coberturaNecessidade({ necessidadeBase: 50, unidadeBase: 'UN', solicitacoes: [{ quantidade: 60, unidade: 'un' }] });
  assert.deepEqual(c, { emAberto: 60, coberta: true, parcial: false, restante: 0, semEquivalencia: 0 });
  const p = coberturaNecessidade({ necessidadeBase: 50, unidadeBase: 'UN', solicitacoes: [{ quantidade: 20, unidade: 'UN' }], pedidos: [{ quantidade: 2, unidade: 'CX' }] });
  assert.deepEqual(p, { emAberto: 20, coberta: false, parcial: true, restante: 30, semEquivalencia: 1 });
  // grafia equivalente conta; sem necessidade não há cobertura
  assert.equal(coberturaNecessidade({ necessidadeBase: 1000, unidadeBase: 'G', pedidos: [{ quantidade: 1000, unidade: 'GR' }] }).coberta, true);
  assert.equal(coberturaNecessidade({ necessidadeBase: null, unidadeBase: 'UN', solicitacoes: [{ quantidade: 5, unidade: 'UN' }] }).restante, null);
});
