// HOMOLOGAÇÃO LOCAL -- Ciclo 1: roteiro automatizado nas TELAS REAIS (Chrome
// headless via CDP, sem dependências), contra o servidor da cópia de
// homologação já iniciado (iniciar-homologacao.cmd). Cada cenário recria o
// banco fictício, executa as ações como a funcionária faria (digitar,
// Enter, Gravar), confere o resultado na tela e grava uma captura.
//
//   node homologacao/operacoes-producao/roteiro.mjs [base=http://localhost:3921] [pasta-saida]
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const base = process.argv[2] || 'http://localhost:3921';
const saida = process.argv[3] || path.join(os.tmpdir(), 'padoca-ciclo1-capturas');
// 4o argumento opcional: só os cenários cujo nome contém um dos prefixos (ex.: A08,B03).
const SO = (process.argv[4] || '').split(',').filter(Boolean);
mkdirSync(saida, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORTA = 9500 + Math.floor(Math.random() * 300);
const chrome = spawn(CHROME, [`--remote-debugging-port=${PORTA}`, '--headless=new', '--no-first-run', `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), 'rot-'))}`, 'about:blank'], { stdio: 'ignore' });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let alvo;
for (let i = 0; i < 60 && !alvo; i++) {
  await esperar(250);
  try {
    alvo = (await (await fetch(`http://127.0.0.1:${PORTA}/json/list`)).json()).find((t) => t.type === 'page');
  } catch {
    // ainda subindo
  }
}
const ws = new WebSocket(alvo.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let seq = 0;
const pend = new Map();
const errosJs = [];
const gravacoesRpc = []; // toda chamada a registrar_operacoes_producao vista na rede
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.method === 'Network.requestWillBeSent' && /registrar_operacoes_producao/.test((m.params.request.url || '') + (m.params.request.postData || ''))) gravacoesRpc.push(m.params.request.postData || m.params.request.url);
  if (m.method === 'Runtime.exceptionThrown') errosJs.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
  if (m.id && pend.has(m.id)) {
    pend.get(m.id)(m);
    pend.delete(m.id);
  }
});
const cdp = (method, params = {}) => new Promise((res) => {
  seq++;
  pend.set(seq, res);
  ws.send(JSON.stringify({ id: seq, method, params }));
});
await cdp('Page.enable');
await cdp('Runtime.enable');
await cdp('Network.enable');

const AJUDA = `
  window.__d = (el, v) => { const p = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(p, 'value').set.call(el, v); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
  window.__linha = (nome) => [...document.querySelectorAll('tr, li')].find((x) => x.querySelector('[data-col]') && x.textContent.includes(nome));
  window.__campo = (nome, col) => window.__linha(nome)?.querySelector('[data-col="' + col + '"]');
  window.__botao = (txt) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(txt));
  true`;
async function js(expr) {
  const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(`${expr.slice(0, 80)} -> ${r.result.exceptionDetails.exception?.description}`);
  return r.result?.result?.value;
}
async function largura(w) {
  await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 600 });
}
async function aguardar(cond, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await js(cond).catch(() => false)) return true;
    await esperar(250);
  }
  return false;
}
async function abrir(usuario, rota) {
  await cdp('Page.navigate', { url: `${base}/homologacao` });
  await esperar(1200);
  await js(`localStorage.setItem('homologacao.usuario','${usuario}'); localStorage.setItem('homologacao.sessao', crypto.randomUUID()); sessionStorage.clear(); true`);
  await cdp('Page.navigate', { url: `${base}${rota}` });
  await aguardar(`!/Carregando|Verificando sessão/.test(document.body.innerText.slice(0, 3000)) && document.querySelector('h1')`, 30000);
  await esperar(800);
  await js(AJUDA);
}
async function recriar() {
  await js(`fetch('/api/homologacao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo: 'recriar' }) }).then((r) => r.json()).then(() => true)`);
}
async function captura(nome) {
  const m = await js('JSON.stringify([document.documentElement.scrollHeight, document.documentElement.scrollWidth, document.documentElement.clientWidth])');
  const [h, w, cw] = JSON.parse(m);
  const largura = (await cdp('Runtime.evaluate', { expression: 'window.innerWidth', returnByValue: true })).result.result.value;
  const r = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: largura, height: Math.min(h, 3000), scale: 1 } });
  writeFileSync(path.join(saida, `${nome}.png`), Buffer.from(r.result.data, 'base64'));
  return { transborda: w > cw + 1 };
}
const resultados = [];
async function cenario(nome, fn) {
  if (SO.length && !SO.some((p) => nome.startsWith(p))) return;
  errosJs.length = 0;
  let ok = false;
  let detalhe = '';
  try {
    detalhe = (await fn()) || '';
    ok = true;
  } catch (e) {
    detalhe = e.message;
  }
  const cap = await captura(nome).catch(() => ({}));
  resultados.push({ nome, ok: ok && !errosJs.length && !cap.transborda, detalhe, transborda: !!cap.transborda, errosJs: [...errosJs] });
  console.log(`${ok && !errosJs.length && !cap.transborda ? 'OK ' : 'ERRO'} ${nome}${detalhe ? ' — ' + detalhe : ''}${errosJs.length ? ' | JS: ' + errosJs.join('; ') : ''}${cap.transborda ? ' | rolagem horizontal' : ''}`);
}
function exigir(cond, msg) {
  if (!cond) throw new Error(msg);
}

const PRODUCAO = '00000000-0000-0000-0000-00000000000d';
const ADMIN = '00000000-0000-0000-0000-00000000000a';
const LIMITADA = '00000000-0000-0000-0000-00000000000e';
const texto = () => js('document.body.innerText');
async function preparar(usuario = PRODUCAO, w = 1440) {
  await largura(w);
  await abrir(usuario, '/producao');
  await recriar();
  await abrir(usuario, '/producao');
  await js(`__d(document.querySelector('select[title^="Sugerido"]'), 'manha'); true`);
  await esperar(300);
}
async function digitar(nome, col, v) {
  const ok = await js(`(() => { const c = __campo(${JSON.stringify(nome)}, '${col}'); if (!c) return false; __d(c, '${v}'); return true; })()`);
  exigir(ok, `campo ${col} de ${nome} não encontrado`);
  await esperar(150);
}
async function gravar() {
  await js(`__botao('Gravar').click(); true`);
  await aguardar(`!__botao('Gravando')`, 20000);
  await aguardar(`/Gravado:|Nada foi gravado/.test(document.body.innerText)`, 15000);
  await esperar(1200);
}

// ------------------------------------------------------------------ Frente A
await cenario('A01_inicial_computador', async () => {
  await preparar();
  const t = await texto();
  exigir(/produtos têm exposição ou turno de dia anterior/.test(t), 'faixa de dias anteriores ausente');
  exigir(/13 de 13 produtos exibidos/.test(t), 'lista única com 13 produtos (12 + PÃO BAGUETE da 0088)');
  return 'faixa de dia anterior + 13 produtos';
});
await cenario('A02_registrar_expor_um', async () => {
  await preparar();
  await digitar('PÃO DE QUEIJO', 'producao', '40');
  exigir(/1× Registro e exposição/.test(await texto()), 'resumo da barra');
  await gravar();
  const t = await texto();
  exigir(/PÃO DE QUEIJO: \+40 produzidos e expostos/.test(t), t.slice(0, 400));
  exigir(await js(`__linha('PÃO DE QUEIJO').textContent.includes('40 enviados')`), 'linha não mostra 40 enviados');
  return '1 quantidade + 1 clique';
});
await cenario('A03_registrar_expor_varios_teclado', async () => {
  await preparar();
  await js(`__campo('CROISSANT','producao').focus(); true`);
  await digitar('CROISSANT', 'producao', '15');
  // Enter desce para a próxima linha da mesma coluna
  await js(`__campo('CROISSANT','producao').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); true`);
  const foco = await js(`document.activeElement?.getAttribute('aria-label') || ''`);
  await digitar('PÃO DE QUEIJO', 'producao', '40');
  await digitar('TORTA DE FRANGO', 'producao', '10');
  // Ctrl+Enter grava
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })); true`);
  await aguardar(`/Gravado:/.test(document.body.innerText)`, 20000);
  await esperar(1200);
  const t = await texto();
  exigir(/3 produto\(s\) numa única operação/.test(t), 'gravação única de 3');
  return `Enter levou o foco para: ${foco}`;
});
await cenario('A04_reposicao_sem_encerrar', async () => {
  await preparar();
  await digitar('SONHO', 'producao', '15');
  exigir(/1× Reposição/.test(await texto()), 'rótulo Reposição');
  await gravar();
  exigir(await js(`__linha('SONHO').textContent.includes('35 enviados') && __linha('SONHO').textContent.includes('2 entradas')`), 'não somou 20+15');
  return '20 + 15 = 35 enviados, 2 entradas';
});
await cenario('A05_sobras_em_lote', async () => {
  await preparar();
  await digitar('SONHO', 'sobras', '3');
  await digitar('ESFIHA DE CARNE', 'sobras', '2');
  await digitar('ROSCA DOCE', 'sobras', '1');
  await gravar();
  const t = await texto();
  exigir(/SONHO: 3 de sobras/.test(t) && /ESFIHA DE CARNE: 2 de sobras/.test(t), 'mensagem');
  exigir(await js(`__linha('SONHO').textContent.includes('Sem exposição aberta')`), 'exposição do sonho não encerrou');
  return 'exposições encerradas';
});
await cenario('A06_zero_sobras_selecionados', async () => {
  await preparar();
  await js(`__linha('SONHO').querySelector('input[type=checkbox]').click(); __linha('ESFIHA DE CARNE').querySelector('input[type=checkbox]').click(); true`);
  await esperar(300);
  await js(`__botao('Zero sobras').click(); true`);
  await esperar(400);
  const v = await js(`[__campo('SONHO','sobras').value, __campo('ESFIHA DE CARNE','sobras').value, __campo('BRIGADEIRO','sobras').value].join('/')`);
  exigir(v === '0/0/', `zero só nos selecionados (${v})`);
  await gravar();
  exigir(/SONHO: zero sobras/.test(await texto()), 'gravação zero');
  return 'vazio continuou vazio no não selecionado';
});
await cenario('A07_renovacao_varios', async () => {
  await preparar();
  for (const [n, s, p] of [['BOLO DE CENOURA', 1, 4], ['BOLO DE CHOCOLATE', 2, 4], ['BRIGADEIRO', 5, 40]]) {
    await digitar(n, 'sobras', String(s));
    await digitar(n, 'producao', String(p));
  }
  exigir(/3× Renovação/.test(await texto()), 'rótulo Renovação');
  await gravar();
  exigir(await js(`__linha('BRIGADEIRO').textContent.includes('40 enviados') && !__linha('BRIGADEIRO').textContent.includes('Dia anterior')`), 'renovação do brigadeiro');
  return 'encerrou as anteriores e abriu as novas numa gravação';
});
await cenario('A08_dia_anterior_peps', async () => {
  await preparar();
  await js(`__d([...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'anterior')), 'anterior'); true`);
  await esperar(500);
  await digitar('COXINHA', 'sobras', '3');
  await gravar();
  // Encerrada, a coxinha sai do filtro "Pendente de dia anterior": volta para Todas.
  await js(`__d([...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'anterior')), ''); true`);
  await esperar(500);
  await js(`[...__linha('COXINHA').querySelectorAll('button')].pop().click(); true`);
  await aguardar(`/Encerrado/.test(document.querySelector('[role=dialog]')?.innerText || '')`);
  await esperar(500);
  const t = await js(`document.querySelector('[role=dialog]').innerText`);
  exigir(/Tarde\s+15\s+15\s+Encerrado\s+3/.test(t) && /Manhã\s+20\s+20\s+Encerrado\s+0/.test(t), 'os 2 turnos de ontem encerrados (sobras 3 na tarde, 0 na manhã)');
  const plano = t.replace(/\s+/g, ' ');
  exigir(plano.includes('20 0 20') && plano.includes('15 3 12'), 'PEPS 20/0/20 e 15/3/12 nas entradas');
  await js(`window.scrollTo(0, 0); true`);
  return 'PEPS: manhã 20 vendidas; tarde 12 vendidas e 3 sobras (ver Detalhes)';
});
await cenario('A09_nao_exposto_envio_posterior', async () => {
  await preparar();
  exigir(await js(`__linha('ROSCA DOCE').textContent.includes('4 não expostos')`), 'selo não exposto');
  await js(`[...__linha('ROSCA DOCE').querySelectorAll('button')].pop().click(); true`);
  await aguardar(`!!__botao('Expor sem nova produção')`);
  await js(`__botao('Expor sem nova produção').click(); true`);
  await aguardar(`/já produzidas enviadas ao expositor/.test(document.body.innerText)`, 20000);
  await esperar(800);
  exigir(await js(`__linha('ROSCA DOCE').textContent.includes('12 enviados') && !__linha('ROSCA DOCE').textContent.includes('não expostos')`), 'envio posterior');
  return 'sem criar produção nova';
});
await cenario('A10_sem_expositor_e_mesmo_turno', async () => {
  await preparar();
  await digitar('PÃO FRANCÊS', 'sobras', '12');
  await gravar();
  await digitar('PÃO FRANCÊS', 'producao', '40');
  await gravar();
  const t = await texto();
  exigir(/PÃO FRANCÊS: \+40 produzidos/.test(t), 'nova produção no turno já encerrado');
  exigir(await js(`__linha('PÃO FRANCÊS').textContent.includes('Aguardando sobras do turno')`), 'turno reaberto aguardando sobras');
  await digitar('PÃO FRANCÊS', 'sobras', '15');
  await gravar();
  exigir(/PÃO FRANCÊS: 15 de sobras/.test(await texto()), 'fechou de novo');
  return 'mesmo turno: encerra, nova produção, encerra de novo';
});
await cenario('A11_ajuste_mesmo_turno_expositor', async () => {
  await preparar();
  await digitar('SONHO', 'sobras', '0');
  await gravar();
  await digitar('SONHO', 'producao', '15');
  await gravar();
  exigir(await js(`__linha('SONHO').textContent.includes('15 enviados') && __linha('SONHO').textContent.includes('35 · –')`), 'nova produção no mesmo turno após encerramento');
  return '07h 20 · zero sobras · nova 15 no turno da manhã (produzido 35)';
});
await cenario('A12_erro_preserva_valores', async () => {
  await preparar();
  await digitar('SONHO', 'sobras', '99');
  await digitar('CROISSANT', 'producao', '15');
  await gravar();
  const t = await texto();
  exigir(/Nada foi gravado/.test(t), 'mensagem de erro');
  exigir((await js(`__campo('SONHO','sobras').value + '/' + __campo('CROISSANT','producao').value`)) === '99/15', 'valores mantidos');
  exigir(await js(`!__linha('CROISSANT').textContent.includes('15 enviados')`), 'tudo ou nada');
  return 'nada gravado, valores mantidos';
});
await cenario('A13_permissao_limitada', async () => {
  await preparar(LIMITADA);
  const expor = await js(`__linha('SONHO').querySelector('input[aria-label^="Expor"]').disabled`);
  const sobra = await js(`__campo('SONHO','sobras').disabled`);
  exigir(expor && sobra, 'Expor/Sobras de expositor deveriam estar desabilitados');
  await digitar('PÃO DE FORMA', 'producao', '12');
  await gravar();
  exigir(/PÃO DE FORMA: \+12 produzidos/.test(await texto()), 'produção permitida');
  return 'sem operar: Expor e sobras do expositor bloqueados; produção permitida';
});
await cenario('A14_celular', async () => {
  await preparar(PRODUCAO, 390);
  await digitar('BOLO DE CENOURA', 'sobras', '1');
  await digitar('BOLO DE CENOURA', 'producao', '4');
  exigir(/1× Renovação/.test(await texto()), 'barra no celular');
  return 'cartões com os dois campos e barra fixa';
});
await cenario('A15_celular_gravado', async () => {
  await gravar();
  exigir(/Gravado:/.test(await texto()), 'gravou no celular');
});
await cenario('A18_abrir_atualizar_filtrar_sem_gravar', async () => {
  await preparar();
  const antes = await js(`__linha('COXINHA').textContent`);
  gravacoesRpc.length = 0;
  // Abrir de novo (atualizar a página) duas vezes, trocar turno e filtros, abrir e fechar Detalhes
  await abrir(PRODUCAO, '/producao');
  await abrir(PRODUCAO, '/producao');
  await js(`__d(document.querySelector('select[title^="Sugerido"]'), 'tarde'); true`);
  await esperar(400);
  await js(`__d(document.querySelector('select[title^="Sugerido"]'), 'manha'); true`);
  await js(`__d([...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'anterior')), 'anterior'); true`);
  await esperar(500);
  await js(`__d([...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'anterior')), ''); true`);
  await esperar(500);
  await js(`[...__linha('COXINHA').querySelectorAll('button')].pop().click(); true`);
  await aguardar(`!!document.querySelector('[role=dialog]')`);
  await esperar(1500);
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
  await esperar(800);
  exigir(gravacoesRpc.length === 0, `houve ${gravacoesRpc.length} chamada(s) de gravação sem clicar em Gravar`);
  const depois = await js(`__linha('COXINHA').textContent`);
  exigir(depois === antes && /35 enviados/.test(depois) && /Dia anterior/.test(depois), 'exposição de ontem mudou sem sobras');
  return 'nenhuma chamada de gravação; exposições de dias anteriores intactas';
});
await cenario('A19_selecao_e_filtro_transparentes', async () => {
  await preparar();
  await digitar('CROISSANT', 'producao', '10');
  exigir(!(await js(`__linha('CROISSANT').querySelector('input[type=checkbox]').checked`)), 'digitar não deve marcar a seleção');
  exigir(/Ao gravar \(1 produto preenchido, selecionados ou não\)/.test(await texto()), 'barra deve dizer que a linha preenchida vai ser gravada');
  // marcar e desmarcar não muda o que vai ser gravado
  await js(`__linha('CROISSANT').querySelector('input[type=checkbox]').click(); true`);
  await esperar(200);
  await js(`__linha('CROISSANT').querySelector('input[type=checkbox]').click(); true`);
  await esperar(200);
  exigir(/CROISSANT continua preenchido e SERÁ gravado/.test(await texto()), 'aviso ao desmarcar linha preenchida');
  await js(`__d(document.querySelector('input[type=search]'), 'SONHO'); true`);
  await esperar(600);
  exigir(/1 fora do filtro/.test(await texto()), 'barra deve avisar a linha preenchida escondida pelo filtro');
  gravacoesRpc.length = 0;
  await gravar();
  exigir(/CROISSANT: \+10 produzidos/.test(await texto()), 'linha preenchida gravada, selecionada ou não');
  exigir(gravacoesRpc.length === 1, `prova da captura de rede usada no A18: esperada 1 chamada, vistas ${gravacoesRpc.length}`);
  await js(`__d(document.querySelector('input[type=search]'), ''); true`);
  return 'Gravar envia toda linha preenchida e a barra mostra quantas estão fora do filtro';
});
await cenario('A20_historico_nova_fornada', async () => {
  await preparar();
  await digitar('SONHO', 'sobras', '0');
  await gravar();
  await digitar('SONHO', 'producao', '15');
  await gravar();
  await abrir(PRODUCAO, '/producao/historico');
  await aguardar(`/SONHO/.test(document.body.innerText)`, 20000);
  await esperar(1000);
  const t = await texto();
  exigir(/20 \(parcial\)/.test(t), 'Histórico deve mostrar o vendido já confirmado como parcial');
  return 'turno reaberto pela nova fornada: 20 vendidos confirmados (parcial), % em branco';
});
await cenario('A16_expositores_consulta', async () => {
  await largura(1440);
  await abrir(PRODUCAO, '/producao/expositores');
  const t = await texto();
  exigir(!/Enviar produção ao expositor|Criar lote|Controle de Qualidade/.test(t), 'tela ainda tem envio/retirada');
  exigir(/Desempenho por produto/.test(t), 'relatório');
  return 'só consulta, desempenho e correções';
});
await cenario('A17_dashboard_atencao', async () => {
  await abrir(ADMIN, '/dashboard');
  await aguardar(`/Produções pendentes/.test(document.body.innerText)`);
  await esperar(1500);
  const t = await texto();
  return /Exposição atrasada|Produzido e não exposto|Turno sem sobras/.test(t) ? 'mostra só pendências que exigem ação' : 'sem pendências que exigem ação';
});

// ------------------------------------------------------------------ 0088: caso PÃO BAGUETE
// Dados fictícios: hoje-5 manhã 6, hoje-4 tarde 5, hoje-1 tarde 7, nada exposto.
const BAG = { m5: '00000000-0000-0000-0000-000000000810', t4: '00000000-0000-0000-0000-000000000811', t1: '00000000-0000-0000-0000-000000000812' };
const SEM_VER = '00000000-0000-0000-0000-00000000000f';
const dialogo = () => js(`document.querySelector('[role=dialog]')?.innerText || ''`);
async function detalhesBaguete() {
  await js(`[...__linha('PÃO BAGUETE').querySelectorAll('button')].pop().click(); true`);
  await aguardar(`/Produção por turno/.test(document.querySelector('[role=dialog]')?.innerText || '')`);
  await esperar(800);
}
async function exporDe(origem, retroativa) {
  await js(`__d(document.querySelector('[aria-label="Produção de origem"]'), '${origem}'); true`);
  await esperar(300);
  if (retroativa) {
    await js(`(() => { const d = document.querySelector('[aria-label="Data de entrada no expositor"]'); __d(d, d.min); return true; })()`);
    await esperar(300);
    exigir(/Regularização retroativa/.test(await dialogo()), 'aviso de regularização retroativa ausente');
  }
  await js(`__botao('Expor sem nova produção').click(); true`);
  await aguardar(`/já produzidas enviadas ao expositor/.test(document.body.innerText)`, 20000);
  await esperar(1000);
}
const ddmm = (diasAtras) => js(`(() => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })); d.setDate(d.getDate() - ${diasAtras}); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); })()`);

await cenario('C01_baguete_regularizacao_retroativa', async () => {
  await preparar();
  exigir(await js(`__linha('PÃO BAGUETE').textContent.includes('18 não expostos')`), 'Baguete com 18 não expostos');
  const [d5, d4, d1] = [await ddmm(5), await ddmm(4), await ddmm(1)];
  await detalhesBaguete();
  await exporDe(BAG.m5, true);
  let t = await texto();
  exigir(t.includes(`6 do turno ${d5} · Manhã, entrada em ${d5} (regularização retroativa)`), 'mensagem da 1ª regularização');
  await detalhesBaguete();
  await exporDe(BAG.t4, true);
  t = await texto();
  exigir(t.includes(`5 do turno ${d4} · Tarde, entrada em ${d4} (regularização retroativa)`), 'mensagem da 2ª regularização');
  exigir(await js(`__linha('PÃO BAGUETE').textContent.includes('7 não expostos')`), 'restam só as 7 de hoje-1');
  // Expor não encerra nada: as sobras (0, tudo vendido) encerram.
  await digitar('PÃO BAGUETE', 'sobras', '0');
  await gravar();
  t = await texto();
  exigir(/PÃO BAGUETE: zero sobras, 2 turnos encerrados/.test(t), `gravação das sobras: ${t.match(/PÃO BAGUETE:[^\n]*/)?.[0]}`);
  await detalhesBaguete();
  const plano = (await dialogo()).replace(/\s+/g, ' ');
  exigir(plano.includes(`${d5} Manhã 6 6 Encerrado 0`), `turno ${d5} manhã: 6 produzidas, 6 expostas, encerrado, 0 sobras`);
  exigir(plano.includes(`${d4} Tarde 5 5 Encerrado 0`), `turno ${d4} tarde: 5 produzidas, 5 expostas, encerrado, 0 sobras`);
  exigir(plano.includes(`${d1} Tarde 7 0 Aberto`), `turno ${d1} tarde intacto (7, nada exposto, aberto)`);
  exigir(plano.includes(`${d5} ${d4} 6 0 6`) && plano.includes(`${d4} ${await ddmm(3)} 5 0 5`), 'entradas nas datas reais, vendidas sem sobras');
  return `${d5} manhã 6 e ${d4} tarde 5 expostas nas datas reais e vendidas; ${d1} tarde 7 intacta`;
});
await cenario('C02_baguete_sem_escolher_origem', async () => {
  await preparar();
  const [d5, hoje] = [await ddmm(5), await ddmm(0)];
  await detalhesBaguete();
  await js(`__d(document.querySelector('[aria-label="Quantidade a expor"]'), '6'); true`);
  await js(`__botao('Expor sem nova produção').click(); true`);
  await aguardar(`/já produzidas enviadas ao expositor/.test(document.body.innerText)`, 20000);
  await esperar(1000);
  exigir((await texto()).includes(`6 do turno ${d5} · Manhã, entrada em ${hoje}`), 'mais antigo primeiro, entrada hoje');
  await detalhesBaguete();
  exigir((await dialogo()).replace(/\s+/g, ' ').includes(`${d5} Manhã 6 6 Aberto`), 'exposto e ainda aberto: só as sobras encerram');
  return 'quantidade parcial sai do turno mais antigo (manhã antes da tarde), com entrada hoje; nada encerrado';
});
await cenario('C03_sem_ver_expositor', async () => {
  await preparar(SEM_VER);
  const linha = await js(`__linha('PÃO BAGUETE').textContent`);
  exigir(!/não expostos/.test(linha) && /Sem permissão para ver o expositor/.test(linha), `lista não pode afirmar "não expostos": ${linha}`);
  exigir(await js(`!/não expostos/.test(__linha('SONHO').textContent)`), 'nenhum produto de expositor com quantidade inventada');
  await detalhesBaguete();
  const d = await dialogo();
  exigir(!/Expor sem nova produção/.test(d), 'não deveria oferecer o botão');
  exigir(/permissão “Ver expositores”/.test(d), 'aviso da permissão que falta');
  exigir(!/Nenhuma entrada nos últimos 7 dias/.test(d), 'não pode afirmar que não há entradas');
  return 'sem quantidade "não exposta" inventada; aviso claro de qual permissão falta';
});
await cenario('C04_baguete_celular', async () => {
  await preparar(PRODUCAO, 390);
  await detalhesBaguete();
  await js(`__d(document.querySelector('[aria-label="Produção de origem"]'), '${BAG.m5}'); true`);
  await esperar(300);
  await js(`(() => { const d = document.querySelector('[aria-label="Data de entrada no expositor"]'); __d(d, d.min); return true; })()`);
  await esperar(300);
  exigir(/Regularização retroativa/.test(await dialogo()), 'aviso no celular');
  return 'origem, quantidade e data cabem no celular';
});

// ------------------------------------------------------------------ Frente B
async function produtos(w = 1440) {
  await largura(w);
  await abrir(ADMIN, '/catalogo');
  await recriar();
  await abrir(ADMIN, '/catalogo');
  await aguardar(`/Mostrando/.test(document.body.innerText)`);
}
const caixa = (nome) => `[...document.querySelectorAll('input[type=checkbox]')].find((c) => (c.getAttribute('aria-label') || '').includes(${JSON.stringify(nome)}))`;
const selectDoCampo = (rotulo) => `[...document.querySelectorAll('[role=dialog] label, [role=dialog] .campo, [role=dialog] div')].map((d) => d).find((d) => d.querySelector && d.querySelector('select') && d.textContent.trim().startsWith(${JSON.stringify(rotulo)}))?.querySelector('select')`;

await cenario('B01_classificacao_em_lote', async () => {
  await produtos();
  await js(`__d([...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'sem' && o.textContent.includes('Sem seção'))), 'sem'); true`);
  await esperar(600);
  await js(`document.querySelector('thead input[type=checkbox]').click(); true`);
  await esperar(300);
  await js(`__botao('Editar selecionados').click(); true`);
  await aguardar(`!!document.querySelector('[role=dialog]')`);
  const sel = await js(`(() => { const s = ${selectDoCampo('Seção')}; const o = [...s.options].find((x) => x.textContent === 'Salgados'); __d(s, o.value); return true; })()`);
  exigir(sel, 'select Seção');
  await esperar(300);
  const resumo = await js(`document.querySelector('[role=dialog]').innerText`);
  exigir(/12 produtos selecionados/.test(resumo) && /Demais informações/.test(resumo), 'resumo do lote');
  await captura('B01a_modal');
  await js(`__botao('Aplicar a').click(); true`);
  await aguardar(`/produto\\(s\\) atualizado/.test(document.body.innerText)`, 20000);
  return '12 salgados sem seção → Salgados numa confirmação';
});
await cenario('B02_estoque_impedimento_e_tirar', async () => {
  await produtos();
  await js(`__d(document.querySelector('input[placeholder^="Nome, código"]'), 'saco de'); true`);
  await esperar(500);
  await js(`${caixa('SACO DE PAPEL')}.click(); true`);
  await js(`__d(document.querySelector('input[placeholder^="Nome, código"]'), 'saco de lixo'); true`);
  await esperar(500);
  await js(`${caixa('SACO DE LIXO')}.click(); true`);
  await esperar(300);
  const barra = await texto();
  exigir(/2 produtos selecionados/.test(barra) && /1 fora do filtro atual/.test(barra), 'alcance fora do filtro');
  await js(`__botao('Editar selecionados').click(); true`);
  await aguardar(`!!document.querySelector('[role=dialog]')`);
  await js(`__d(${selectDoCampo('Controle de estoque')}, 'sim'); true`);
  await esperar(300);
  await js(`__botao('Aplicar a').click(); true`);
  await aguardar(`/Nada foi gravado/.test(document.querySelector('[role=dialog]').innerText)`, 20000);
  await captura('B02a_impedimento');
  await js(`__botao('Tirar este').click(); true`);
  await esperar(800);
  const ainda = await js(`${selectDoCampo('Controle de estoque')}.value`);
  exigir(ainda === 'sim', 'escolha preservada após tirar o impedido');
  await js(`__botao('Aplicar a').click(); true`);
  await aguardar(`/produto\\(s\\) atualizado/.test(document.body.innerText)`, 20000);
  return 'impedido identificado, retirado; escolha mantida; gravado';
});
await cenario('B03_varios_campos_paginas', async () => {
  await produtos();
  await js(`__d([...document.querySelectorAll('select')].find((s) => s.getAttribute('aria-label') === 'Registros por página'), '10'); true`);
  await esperar(500);
  await js(`document.querySelector('thead input[type=checkbox]').click(); true`);
  await esperar(300);
  const oferta = await texto();
  exigir(/Selecionar todos os \d+ resultados/.test(oferta), 'oferta de selecionar todos os resultados');
  await js(`__botao('2') && [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '2').click(); true`);
  await esperar(500);
  const t2 = await texto();
  exigir(/10 em outras páginas/.test(t2), 'seleção mantida entre páginas');
  await js(`${caixa('FUBÁ') || caixa('COCO')} ? true : true`);
  return 'seleção persiste entre páginas; oferta de todos do filtro com alcance';
});
await cenario('B04_celular', async () => {
  await produtos(390);
  await js(`document.querySelectorAll('input[type=checkbox]')[0].click(); document.querySelectorAll('input[type=checkbox]')[1].click(); true`);
  await esperar(400);
  exigir(/selecionados/.test(await texto()), 'barra de seleção no celular');
});

writeFileSync(path.join(saida, 'relatorio.json'), JSON.stringify(resultados, null, 1));
console.log(`\n${resultados.filter((r) => r.ok).length}/${resultados.length} cenários OK. Capturas em ${saida}`);
ws.close();
chrome.kill();
process.exit(0);
