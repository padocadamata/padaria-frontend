// node --test --import ./lib/funcionarios/__tests__/resolverImports.mjs lib/producao/__tests__/operacoesCentral.test.mjs
// Central operacional da tela Hoje (Ciclo 1, PRD-05): regras puras.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estadoProduto,
  montarLinhasCentral,
  operacaoDaLinha,
  validarEntradas,
  montarItens,
  resumoOperacoes,
  distribuirPEPS,
  traduzirErroOperacao,
  filtrarLinhasCentral,
  ordenarLinhasCentral,
  turnoSugerido,
  lerQuantidade,
  motivoPendenciaProducao,
  podeRegistrarSobras,
  montarItemExporPendente,
  producoesDetalhe,
  previaEncerramentoEntrada,
  montarItemSobrasEntrada,
  descreverSobrasEntradas,
} from '../operacoesCentral.js';

const HOJE = '2026-12-15';
const ONTEM = '2026-12-14';
const RC = {
  sonho: { id: 'r-sonho', nome: 'Sonho', tipo: 'doce', controlar_expositor: true, prazo_expositor_dias: 1 },
  bolo: { id: 'r-bolo', nome: 'Bolo de cenoura', tipo: 'doce', controlar_expositor: true, prazo_expositor_dias: 3 },
  frances: { id: 'r-frances', nome: 'Pão francês', tipo: 'salgada', controlar_expositor: false, prazo_expositor_dias: null },
  coxinha: { id: 'r-coxinha', nome: 'Coxinha', tipo: 'salgada', controlar_expositor: true, prazo_expositor_dias: 1 },
};
const reg = (id, receita_id, data, turno, quantidade_produzida, status = 'aberto', extra = {}) => ({ id, receita_id, data, turno, quantidade_produzida, status, ...extra });
const lote = (lote_id, producao_registro_id, receita_id, quantidade_enviada, data_entrada, prevista, concluido = null, retirada = null, criado_em = `${data_entrada}T08:00:00`) => ({
  lote_id, producao_registro_id, receita_id, quantidade_enviada, data_entrada, data_prevista_retirada: prevista, concluido_em: concluido, quantidade_retirada: retirada, criado_em,
});

function cenario() {
  const registros = [
    reg('00000000-0000-0000-0000-000000000003', 'r-sonho', HOJE, 'manha', 35),
    reg('00000000-0000-0000-0000-000000000001', 'r-frances', HOJE, 'manha', 300),
    reg('00000000-0000-0000-0000-000000000005', 'r-coxinha', ONTEM, 'manha', 20),
    reg('00000000-0000-0000-0000-000000000004', 'r-coxinha', ONTEM, 'tarde', 15),
    reg('00000000-0000-0000-0000-000000000006', 'r-bolo', HOJE, 'manha', 12),
  ];
  const lotes = [
    lote('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000003', 'r-sonho', 15, HOJE, '2026-12-16', null, null, `${HOJE}T11:00:00`),
    lote('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000003', 'r-sonho', 20, HOJE, '2026-12-16', null, null, `${HOJE}T07:00:00`),
    lote('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000005', 'r-coxinha', 20, ONTEM, HOJE),
    lote('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000004', 'r-coxinha', 15, ONTEM, HOJE),
    lote('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000006', 'r-bolo', 8, HOJE, '2026-12-18'),
  ];
  return montarLinhasCentral({ receitas: Object.values(RC), registros, lotes, planejamento: [{ receita_id: 'r-sonho', turno: 'manha', quantidade_planejada: 40 }], hoje: HOJE });
}
const por = (linhas, id) => linhas.find((l) => l.receitaId === id);

test('estado canônico igual ao do banco: entradas abertas (id:enviada) | turnos não fechados e de hoje, por id', () => {
  const e = estadoProduto({
    lotesAbertos: [{ lote_id: 'b', quantidade_enviada: 15 }, { lote_id: 'a', quantidade_enviada: 20 }],
    registros: [reg('z', 'x', HOJE, 'tarde', 5, 'fechado'), reg('y', 'x', ONTEM, 'manha', 9, 'fechado'), reg('m', 'x', ONTEM, 'tarde', 3, 'reaberto')],
    hoje: HOJE,
  });
  assert.equal(e, 'a:20,b:15|m:reaberto:3,z:fechado:5');
  assert.equal(estadoProduto({ lotesAbertos: [], registros: [], hoje: HOJE }), '|');
});

test('linhas: enviado em aberto, desde, dia anterior, atrasado/vence hoje, não exposto e planejado', () => {
  const linhas = cenario();
  const sonho = por(linhas, 'r-sonho');
  assert.deepEqual([sonho.enviadoAberto, sonho.desde, sonho.produzidoManha, sonho.planejado.manha, sonho.diaAnterior], [35, HOJE, 35, 40, false]);
  assert.deepEqual(sonho.entradasAbertas.map((l) => l.quantidade_enviada), [20, 15], 'ordem PEPS (mais antiga primeiro)');
  const cx = por(linhas, 'r-coxinha');
  assert.deepEqual([cx.enviadoAberto, cx.diaAnterior, cx.situacaoPrazo], [35, true, 'vence_hoje']);
  const bolo = por(linhas, 'r-bolo');
  assert.equal(bolo.naoExposto, 4);
  const fr = por(linhas, 'r-frances');
  assert.deepEqual([fr.expositor, fr.turnosPendentes.length, fr.enviadoAberto], [false, 1, 0]);
});

test('operação identificada pela linha: registro, reposição, sobras, zero, renovação, só produção', () => {
  const linhas = cenario();
  const sonho = por(linhas, 'r-sonho');
  const torta = { ...sonho, enviadoAberto: 0 };
  assert.equal(operacaoDaLinha(torta, { sobras: '', producao: '10', expor: true }).tipo, 'registro');
  assert.equal(operacaoDaLinha(sonho, { sobras: '', producao: '15', expor: true }).tipo, 'reposicao');
  assert.equal(operacaoDaLinha(sonho, { sobras: '3', producao: '', expor: true }).rotulo, 'Sobras · encerra');
  assert.equal(operacaoDaLinha(sonho, { sobras: '0', producao: '', expor: true }).rotulo, 'Zero sobras · encerra');
  assert.equal(operacaoDaLinha(sonho, { sobras: '1', producao: '4', expor: true }).tipo, 'renovacao');
  assert.equal(operacaoDaLinha(sonho, { sobras: '', producao: '4', expor: false }).tipo, 'so_producao');
  assert.equal(operacaoDaLinha(por(linhas, 'r-frances'), { sobras: '', producao: '50', expor: true }).tipo, 'so_producao');
  assert.equal(operacaoDaLinha(sonho, { sobras: '', producao: '', expor: true }), null, 'vazio = não informado');
  assert.equal(operacaoDaLinha(sonho, { sobras: '', producao: '0', expor: true }), null);
});

test('validação local: sobras acima do exposto, sem exposição; nova fornada em turno encerrado é aceita; números inválidos', () => {
  const linhas = cenario();
  const sonho = por(linhas, 'r-sonho');
  let e = validarEntradas(linhas, { 'r-sonho': { sobras: '36', producao: '', expor: true } }, 'manha');
  assert.match(e['r-sonho'], /maiores que o enviado/);
  e = validarEntradas([{ ...sonho, enviadoAberto: 0, entradasAbertas: [] }], { 'r-sonho': { sobras: '1', producao: '', expor: true } }, 'manha');
  assert.match(e['r-sonho'], /não há exposição aberta/);
  e = validarEntradas(linhas, { 'r-frances': { sobras: '301', producao: '', expor: true } }, 'manha');
  assert.match(e['r-frances'], /produzido no turno \(300\)/);
  e = validarEntradas(linhas, { 'r-frances': { sobras: '320', producao: '30', expor: true } }, 'manha');
  assert.equal(e['r-frances'], undefined, 'produção do mesmo turno entra antes de fechar');
  const fechado = { ...sonho, turnoHoje: { manha: { ...sonho.turnoHoje.manha, status: 'fechado' }, tarde: null } };
  e = validarEntradas([fechado], { 'r-sonho': { sobras: '', producao: '5', expor: true } }, 'manha');
  assert.equal(e['r-sonho'], undefined, 'nova fornada no mesmo turno depois do encerramento: o banco reabre e soma');
  assert.deepEqual([lerQuantidade(''), lerQuantidade('0'), lerQuantidade('12')], [null, 0, 12]);
  assert.ok(Number.isNaN(lerQuantidade('1,5')));
});

test('pedido da RPC: só linhas com operação, estado incluído, expor só para expositor; resumo da barra', () => {
  const linhas = cenario();
  const entradas = {
    'r-sonho': { sobras: '3', producao: '10', expor: true },
    'r-frances': { sobras: '', producao: '50', expor: true },
    'r-bolo': { sobras: '', producao: '', expor: true },
  };
  const itens = montarItens(linhas, entradas);
  assert.deepEqual(itens.map((i) => [i.receita_id, i.sobras, i.producao, i.expor]), [['r-sonho', 3, 10, true], ['r-frances', null, 50, false]]);
  assert.ok(itens.every((i) => i.estado && i.estado.includes('|')));
  assert.deepEqual(resumoOperacoes(linhas, entradas), { 'Renovação': 1, 'Só produção': 1 });
});

test('PEPS: sobras nas entradas mais novas (20 + 15, sobras 3 → 20 vendidas; 12 vendidas e 3 sobras)', () => {
  const r = distribuirPEPS([
    { quantidade_enviada: 15, data_entrada: HOJE, criado_em: '11' },
    { quantidade_enviada: 20, data_entrada: HOJE, criado_em: '07' },
  ], 3);
  assert.deepEqual(r.map((x) => [x.quantidade_enviada, x.sobras, x.vendaEstimada]), [[20, 0, 20], [15, 3, 12]]);
  const tudo = distribuirPEPS([{ quantidade_enviada: 5, data_entrada: ONTEM }, { quantidade_enviada: 4, data_entrada: HOJE }], 9);
  assert.deepEqual(tudo.map((x) => x.sobras), [5, 4]);
});

test('erros da RPC: lista por produto, concorrência, permissão e genérico', () => {
  const t = traduzirErroOperacao({ message: 'OPERACOES_PRODUCAO_INVALIDAS:[{"receita_id":"a","codigo":"concorrencia","mensagem":"X"},{"receita_id":"b","codigo":"sobras","mensagem":"Y"}]' });
  assert.deepEqual(t.porReceita, { a: 'X', b: 'Y' });
  assert.equal(t.concorrencia, true);
  assert.match(t.geral, /Nada foi gravado/);
  assert.match(traduzirErroOperacao({ code: '42501', message: 'x' }).geral, /permissão/);
  assert.match(traduzirErroOperacao({ message: 'boom' }).geral, /Nada foi gravado/);
});

test('filtros e ordem: pendência de dia anterior primeiro; busca sem acento', () => {
  const linhas = cenario();
  assert.deepEqual(filtrarLinhasCentral(linhas, { busca: 'pao frances' }).map((l) => l.receitaId), ['r-frances']);
  assert.deepEqual(filtrarLinhasCentral(linhas, { situacao: 'anterior' }).map((l) => l.receitaId), ['r-coxinha']);
  assert.deepEqual(filtrarLinhasCentral(linhas, { situacao: 'naoexposto' }).map((l) => l.receitaId), ['r-bolo']);
  assert.equal(ordenarLinhasCentral(linhas)[0].receitaId, 'r-coxinha');
  assert.equal(podeRegistrarSobras(por(linhas, 'r-frances')), true);
});

test('turno sugerido: Manhã até 12h59, Tarde a partir das 13h', () => {
  assert.equal(turnoSugerido(new Date(2026, 11, 15, 12, 59)), 'manha');
  assert.equal(turnoSugerido(new Date(2026, 11, 15, 13, 0)), 'tarde');
});

test('Dashboard: exposição normal no prazo e o próprio dia não são pendência', () => {
  const r = reg('r1', 'x', ONTEM, 'manha', 10);
  assert.equal(motivoPendenciaProducao(r, { expositor: true, lotesDoRegistro: [{ quantidade_enviada: 10, concluido_em: null, data_prevista_retirada: '2026-12-16' }], hoje: HOJE }), null);
  assert.equal(motivoPendenciaProducao(r, { expositor: true, lotesDoRegistro: [{ quantidade_enviada: 10, concluido_em: null, data_prevista_retirada: ONTEM }], hoje: HOJE }), 'Exposição atrasada');
  assert.equal(motivoPendenciaProducao(r, { expositor: true, lotesDoRegistro: [{ quantidade_enviada: 6, concluido_em: 'x', data_prevista_retirada: ONTEM }], hoje: HOJE }), 'Produzido e não exposto');
  assert.equal(motivoPendenciaProducao(r, { expositor: false, hoje: HOJE }), 'Turno sem sobras registradas');
  assert.equal(motivoPendenciaProducao({ ...r, data: HOJE }, { expositor: false, hoje: HOJE }), null);
  assert.equal(motivoPendenciaProducao({ ...r, status: 'reaberto', data: HOJE }, { expositor: false, hoje: HOJE }), 'Em correção');
  // Nova fornada depois de um encerramento (reaberto com entrada aberta) é operação normal
  const nova = [{ quantidade_enviada: 20, concluido_em: 'x', data_prevista_retirada: HOJE }, { quantidade_enviada: 15, concluido_em: null, data_prevista_retirada: '2026-12-16' }];
  assert.equal(motivoPendenciaProducao({ ...r, status: 'reaberto', data: HOJE, quantidade_produzida: 35 }, { expositor: true, lotesDoRegistro: nova, hoje: HOJE }), null);
  // Vários dias sem sobras: só sinaliza, nunca encerra
  assert.equal(motivoPendenciaProducao({ ...r, data: '2026-12-01' }, { expositor: true, lotesDoRegistro: [{ quantidade_enviada: 10, concluido_em: null, data_prevista_retirada: '2026-12-02' }], hoje: HOJE }), 'Exposição atrasada');
  // Legado: entradas encerradas antes da tela nova, turno ainda aberto
  assert.equal(motivoPendenciaProducao(r, { expositor: true, lotesDoRegistro: [{ quantidade_enviada: 10, concluido_em: 'x', data_prevista_retirada: HOJE }], hoje: HOJE }), 'Sobras registradas · turno a fechar');
});

test('nada na montagem das linhas presume encerramento: exposição de vários dias segue aberta e sem venda', () => {
  const registros = [reg('00000000-0000-0000-0000-000000000009', 'r-sonho', '2026-12-10', 'manha', 30)];
  const lotes = [lote('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000009', 'r-sonho', 30, '2026-12-10', '2026-12-11')];
  const [l] = montarLinhasCentral({ receitas: [RC.sonho], registros, lotes, hoje: HOJE });
  assert.deepEqual([l.enviadoAberto, l.diaAnterior, l.situacaoPrazo], [30, true, 'atrasado']);
  assert.equal('prontoParaFechar' in l, false, 'não existe mais fechamento automático');
  assert.equal(operacaoDaLinha(l, { sobras: '', producao: '25', expor: true }).tipo, 'reposicao', 'nova produção sem sobras não encerra a anterior');
  assert.deepEqual(montarItens([l], { 'r-sonho': { sobras: '', producao: '25', expor: true } })[0].sobras, null, 'vazio vai como não informado');
  assert.deepEqual(montarItens([l], { 'r-sonho': { sobras: '0', producao: '', expor: true } })[0].sobras, 0, 'zero vai como zero confirmado');
});

test('turno de hoje reaberto para nova fornada: produzido não exposto conta como no banco', () => {
  const registros = [reg('00000000-0000-0000-0000-000000000007', 'r-sonho', HOJE, 'manha', 35, 'reaberto')];
  const lotes = [lote('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000007', 'r-sonho', 20, HOJE, '2026-12-16', 'x', 0)];
  const [l] = montarLinhasCentral({ receitas: [RC.sonho], registros, lotes, hoje: HOJE });
  assert.equal(l.naoExposto, 15);
});

test('legado: entrada aberta de turno já fechado (registro não carregado) aparece na central, como dia anterior, e aceita sobras', () => {
  const lotes = [lote('00000000-0000-0000-0000-0000000000a9', '00000000-0000-0000-0000-000000000099', 'r-sonho', 30, ONTEM, HOJE)];
  const [l] = montarLinhasCentral({ receitas: [RC.sonho], registros: [], lotes, hoje: HOJE });
  assert.deepEqual([l.enviadoAberto, l.diaAnterior, podeRegistrarSobras(l)], [30, true, true]);
  assert.equal(l.estado, '00000000-0000-0000-0000-0000000000a9:30|');
  assert.equal(operacaoDaLinha(l, { sobras: '', producao: '10', expor: true }).tipo, 'reposicao', 'nova produção não encerra a entrada legada');
});

// ---- 0088: expor o já produzido (caso PÃO BAGUETE) ----
function baguete() {
  const RB = { id: 'r-baguete', nome: 'Pão baguete', tipo: 'salgada', controlar_expositor: true, prazo_expositor_dias: 1 };
  const registros = [
    reg('b-21t', 'r-baguete', '2026-12-21', 'tarde', 7),
    reg('b-17m', 'r-baguete', '2026-12-17', 'manha', 6),
    reg('b-18t', 'r-baguete', '2026-12-18', 'tarde', 5),
  ];
  return montarLinhasCentral({ receitas: [RB], registros, lotes: [], hoje: '2026-12-22' })[0];
}

test('pendentes de exposição: um por turno, na ordem do banco (data, turno), e somam o não exposto', () => {
  const l = baguete();
  assert.deepEqual(l.pendentesExposicao.map((p) => [p.data, p.turno, p.pendente]), [['2026-12-17', 'manha', 6], ['2026-12-18', 'tarde', 5], ['2026-12-21', 'tarde', 7]]);
  assert.equal(l.naoExposto, 18);
  const parcial = montarLinhasCentral({
    receitas: [RC.sonho],
    registros: [reg('s1', 'r-sonho', HOJE, 'manha', 10)],
    lotes: [lote('l1', 's1', 'r-sonho', 10, HOJE, '2026-12-16')],
    hoje: HOJE,
  })[0];
  assert.deepEqual(parcial.pendentesExposicao, [], 'totalmente exposto não aparece');
});

test('montarItemExporPendente: sem origem (como hoje), com origem e data retroativa, e limites', () => {
  const l = baguete();
  const hoje = '2026-12-22';
  assert.deepEqual(montarItemExporPendente(l, { quantidade: '6', hoje }).item, { receita_id: 'r-baguete', estado: l.estado, expor_pendente: 6 });
  assert.deepEqual(montarItemExporPendente(l, { quantidade: '6', origemId: 'b-17m', dataEntrada: '2026-12-17', hoje }).item, {
    receita_id: 'r-baguete', estado: l.estado, expor_pendente: 6, expor_registro_id: 'b-17m', data_entrada: '2026-12-17',
  });
  assert.equal(montarItemExporPendente(l, { quantidade: '5', origemId: 'b-18t', dataEntrada: hoje, hoje }).item.data_entrada, undefined, 'hoje não é enviado');
  assert.match(montarItemExporPendente(l, { quantidade: '7', origemId: 'b-17m', hoje }).erro, /de 1 a 6/);
  assert.match(montarItemExporPendente(l, { quantidade: '19', hoje }).erro, /de 1 a 18/);
  assert.match(montarItemExporPendente(l, { quantidade: '0', hoje }).erro, /de 1 a 18/);
  assert.match(montarItemExporPendente(l, { quantidade: '6', origemId: 'b-17m', dataEntrada: '2026-12-16', hoje }).erro, /entre 17\/12 e 22\/12/);
  assert.match(montarItemExporPendente(l, { quantidade: '6', origemId: 'b-17m', dataEntrada: '2026-12-23', hoje }).erro, /entre/);
  assert.match(montarItemExporPendente(l, { quantidade: '1', origemId: 'outro', hoje }).erro, /não tem mais produção/);
});

test('sem producao_expositores.visualizar: exposto/não exposto ficam desconhecidos (nunca a produção inteira como "não exposta")', () => {
  const RB = { id: 'r-baguete', nome: 'Pão baguete', tipo: 'salgada', controlar_expositor: true, prazo_expositor_dias: 1 };
  const registros = [reg('b-17m', 'r-baguete', '2026-12-17', 'manha', 6), reg('f1', 'r-frances', '2026-12-22', 'manha', 300)];
  const [b, f] = montarLinhasCentral({ receitas: [RB, RC.frances], registros, lotes: [], hoje: '2026-12-22', verExpositor: false });
  assert.equal(b.expositorOculto, true);
  assert.equal(b.naoExposto, 0);
  assert.deepEqual(b.pendentesExposicao, []);
  assert.equal(f.expositorOculto, false, 'produto sem expositor não é afetado');
  // Dashboard: a pendência continua, sem afirmar "não exposto".
  const r = reg('b-17m', 'r-baguete', '2026-12-17', 'manha', 6);
  assert.equal(motivoPendenciaProducao(r, { expositor: true, lotesDoRegistro: [], hoje: '2026-12-22', verExpositor: false }), 'Pendente no expositor');
  assert.equal(motivoPendenciaProducao({ ...r, data: '2026-12-22' }, { expositor: true, hoje: '2026-12-22', verExpositor: false }), null);
  assert.equal(motivoPendenciaProducao(r, { expositor: true, lotesDoRegistro: [], hoje: '2026-12-22' }), 'Produzido e não exposto', 'com a permissão, como antes');
});

test('erro de sessão vencida não é apresentado como falta de permissão (caso PÃO BAGUETE 22/12)', async () => {
  const { traduzirErroOperacao } = await import('../operacoesCentral.js');
  const semLogin = traduzirErroOperacao({ code: '42501', message: 'permission denied for function registrar_operacoes_producao' });
  assert.equal(semLogin.sessao, true);
  assert.match(semLogin.geral, /sessão expirou/);
  assert.match(traduzirErroOperacao({ code: 'PGRST301', message: 'JWT expired' }).geral, /sessão expirou/);
  // Permissão realmente ausente (RLS) continua com a mensagem de permissão.
  const rls = traduzirErroOperacao({ code: '42501', message: 'new row violates row-level security policy for table "producao_expositor_lotes"' });
  assert.equal(rls.geral, 'Nada foi gravado: você não tem permissão para esta operação.');
  assert.ok(!rls.sessao);
});

// ---------------------------------------------------------------- 0089 (Detalhes por produção)
const HOJE89 = '2026-12-26';
const reg89 = (id, data, turno, produzida, status = 'aberto') => ({ id, data, turno, quantidade_produzida: produzida, status, origem: 'manual', receita_id: 'r-b' });
const lote89 = (lote_id, producao_registro_id, enviada, data_entrada, extra = {}) => ({
  lote_id, producao_registro_id, quantidade_enviada: enviada, data_entrada, data_prevista_retirada: data_entrada.replace(/\d\d$/, (d) => String(+d + 1).padStart(2, '0')),
  concluido_em: null, quantidade_retirada: null, criado_em: data_entrada + 'T08:00', ...extra,
});
const cenario33 = () => ({
  registros: [reg89('r23', '2026-12-23', 'manha', 6), reg89('r17', '2026-12-17', 'manha', 6), reg89('r21', '2026-12-21', 'tarde', 7), reg89('r20', '2026-12-20', 'manha', 14), reg89('r15', '2026-12-15', 'tarde', 9, 'fechado')],
  lotes: [lote89('l17', 'r17', 6, '2026-12-17'), lote89('l20a', 'r20', 8, '2026-12-20'), lote89('l20b', 'r20', 6, '2026-12-21'), lote89('l21', 'r21', 7, '2026-12-21'), lote89('l23', 'r23', 6, '2026-12-23')],
  hoje: HOJE89,
});

test('Detalhes por produção: pendentes primeiro (mais antigas antes), cada uma com as SUAS entradas', () => {
  const ps = producoesDetalhe(cenario33());
  assert.deepEqual(ps.map((p) => p.registro.id), ['r17', 'r20', 'r21', 'r23', 'r15']);
  const p20 = ps[1];
  assert.deepEqual(p20.entradas.map((l) => l.lote_id), ['l20a', 'l20b']);
  assert.deepEqual([p20.produzido, p20.exposto, p20.naoExposto, p20.abertas], [14, 14, 0, 2]);
  assert.equal(ps[0].entradas[0].atrasada, true, '17/12 com retirada prevista em 18/12');
  assert.equal(ps.reduce((s, p) => s + p.entradas.filter((l) => l.aberta).reduce((t, l) => t + l.quantidade_enviada, 0), 0), 33);
});

test('Prévia do encerramento por entrada: só encerra o turno com tudo exposto e todas as entradas encerradas', () => {
  const ps = producoesDetalhe(cenario33());
  assert.equal(previaEncerramentoEntrada(ps[0], 'l17').encerraTurno, true, '17/12: única entrada, tudo exposto');
  const p20 = previaEncerramentoEntrada(ps[1], 'l20a');
  assert.equal(p20.encerraTurno, false);
  assert.match(p20.motivo, /1 outra entrada ainda no expositor/);
  const parcial = producoesDetalhe({ registros: [reg89('r', '2026-12-24', 'tarde', 10)], lotes: [lote89('l', 'r', 7, '2026-12-24')], hoje: HOJE89 })[0];
  assert.equal(parcial.naoExposto, 3);
  assert.match(previaEncerramentoEntrada(parcial, 'l').motivo, /faltam expor 3/);
  const hist = producoesDetalhe({ registros: [{ ...reg89('h', '2026-12-24', 'tarde', 5), origem: 'historico' }], lotes: [lote89('lh', 'h', 5, '2026-12-24')], hoje: HOJE89 })[0];
  assert.equal(previaEncerramentoEntrada(hist, 'lh').encerraTurno, false);
});

test('Item de sobras por entrada: campo vazio não é zero; limites; zero é válido', () => {
  const lote = { lote_id: 'l17', quantidade_enviada: 6 };
  assert.match(montarItemSobrasEntrada({ receitaId: 'r-b', estado: 'e', lote, sobras: '' }).erro, /campo vazio não encerra/);
  assert.match(montarItemSobrasEntrada({ receitaId: 'r-b', estado: 'e', lote, sobras: '7' }).erro, /entre 0 e 6/);
  assert.deepEqual(montarItemSobrasEntrada({ receitaId: 'r-b', estado: 'e', lote, sobras: '0' }).item, {
    receita_id: 'r-b', estado: 'e', sobras_entradas: [{ lote_id: 'l17', sobras: 0 }],
  });
  const { texto, itens } = descreverSobrasEntradas('PÃO BAGUETE', {
    sobras_entradas: [{ data_entrada: '2026-12-17', data: '2026-12-17', turno: 'manha', sobras: 0, venda_estimada: 6 }],
    turnos_consolidados: ['r17'],
  });
  assert.match(texto, /PÃO BAGUETE: entrada encerrada\. Turno encerrado/);
  assert.deepEqual(itens, ['Entrada de 17/12 (produção 17/12 · Manhã): zero sobras, 6 vendidas (estimadas)']);
});

test('Data real da retirada: opcional; vazia não é enviada (não informada); fora do intervalo é recusada', () => {
  const lote = { lote_id: 'l17', quantidade_enviada: 6, data_entrada: '2026-12-17' };
  const base = { receitaId: 'r-b', estado: 'e', lote, sobras: '0', hoje: '2026-12-26' };
  assert.deepEqual(montarItemSobrasEntrada({ ...base, dataRetirada: '' }).item.sobras_entradas, [{ lote_id: 'l17', sobras: 0 }]);
  assert.deepEqual(montarItemSobrasEntrada({ ...base, dataRetirada: '2026-12-18' }).item.sobras_entradas, [{ lote_id: 'l17', sobras: 0, data_retirada: '2026-12-18' }]);
  assert.match(montarItemSobrasEntrada({ ...base, dataRetirada: '2026-12-16' }).erro, /entre a entrada \(17\/12\) e hoje/);
  assert.match(montarItemSobrasEntrada({ ...base, dataRetirada: '2026-12-27' }).erro, /entre a entrada/);
  const { itens } = descreverSobrasEntradas('PÃO BAGUETE', {
    sobras_entradas: [{ data_entrada: '2026-12-17', data: '2026-12-17', turno: 'manha', sobras: 1, venda_estimada: 5, data_retirada: '2026-12-18' }],
    turnos_consolidados: [],
  });
  assert.deepEqual(itens, ['Entrada de 17/12 (produção 17/12 · Manhã): 1 de sobras, 5 vendidas (estimadas), retirada em 18/12']);
});

test('Legado: entrada aberta de turno já fechado -- prévia e resultado dizem que o turno não muda', () => {
  const leg = { ...reg89('lg', '2026-12-12', 'manha', 10), status: 'fechado', quantidade_vendida: 7, sobra_total: 3 };
  const p = producoesDetalhe({ registros: [leg], lotes: [lote89('ll', 'lg', 10, '2026-12-12')], hoje: HOJE89 })[0];
  assert.equal(p.abertas, 1);
  const pv = previaEncerramentoEntrada(p, 'll');
  assert.equal(pv.encerraTurno, false);
  assert.match(pv.motivo, /já está encerrado \(vendidas 7, sobras 3\): esses números não mudam/);
  const { texto } = descreverSobrasEntradas('PÃO BAGUETE', {
    sobras_entradas: [{ data_entrada: '2026-12-12', data: '2026-12-12', turno: 'manha', sobras: 5, venda_estimada: 5, turno_ja_encerrado: true }],
    turnos_consolidados: [],
  });
  assert.match(texto, /O turno já estava encerrado: vendidas, sobras e classificação do turno não mudam\./);
  assert.doesNotMatch(texto, /continua aberto/);
});
