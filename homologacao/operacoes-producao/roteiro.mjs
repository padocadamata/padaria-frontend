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

// ------------------------------------------------------------------ auxiliares do modal Detalhes (cartões por produção, 0089)
const SEM_VER = '00000000-0000-0000-0000-00000000000f';
const dialogo = () => js(`document.querySelector('[role=dialog]')?.innerText || ''`);
// Cartão de uma produção no modal Detalhes (0089): "Produção DD/MM Turno".
const cartao = (dia, turno) => `document.querySelector('[role=dialog] li[aria-label="Produção ${dia} ${turno}"]')`;
const textoCartao = (dia, turno) => js(`(${cartao(dia, turno)}?.innerText || '').replace(/\\s+/g, ' ')`);
async function clicarNoCartao(dia, turno, rotulo) {
  const ok = await js(`(() => { const b = [...(${cartao(dia, turno)}?.querySelectorAll('button') || [])].find((x) => x.textContent.trim().startsWith(${JSON.stringify(rotulo)})); if (!b) return false; b.click(); return true; })()`);
  exigir(ok, `botão "${rotulo}" ausente no cartão ${dia} ${turno}`);
  await esperar(400);
}
async function detalhes(nome) {
  await js(`[...__linha(${JSON.stringify(nome)}).querySelectorAll('button')].pop().click(); true`);
  await aguardar(`/Produções \\(pendentes/.test(document.querySelector('[role=dialog]')?.innerText || '')`);
  await aguardar(`!!document.querySelector('[role=dialog] li[aria-label^="Produção"]')`);
  await esperar(1000);
}
async function exporDoCartao(dia, turno, { quantidade, retroativa } = {}) {
  await clicarNoCartao(dia, turno, 'Expor');
  if (quantidade) await js(`__d(document.querySelector('[aria-label="Quantidade a expor"]'), '${quantidade}'); true`);
  if (retroativa) {
    await js(`(() => { const d = document.querySelector('[aria-label="Data de entrada no expositor"]'); __d(d, d.min); return true; })()`);
    await esperar(300);
    exigir(/Regularização retroativa/.test(await dialogo()), 'aviso de regularização retroativa ausente');
  }
  await js(`__botao('Expor sem nova produção').click(); true`);
  await aguardar(`/já produzidas enviadas ao expositor/.test(document.querySelector('[role=dialog]')?.innerText || '')`, 20000);
  await esperar(1500);
}
async function fecharDialogo() {
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
  await esperar(600);
}
const ddmm = (diasAtras) => js(`(() => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })); d.setDate(d.getDate() - ${diasAtras}); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); })()`);

// ------------------------------------------------------------------ Frente A
await cenario('A01_inicial_computador', async () => {
  await preparar();
  const t = await texto();
  exigir(/produtos têm exposição ou turno de dia anterior/.test(t), 'faixa de dias anteriores ausente');
  exigir(/15 de 15 produtos exibidos/.test(t), 'lista única com 15 produtos (12 + PÃO ITALIANO da 0088 + PÃO BAGUETE e PÃO SOVADO legado da 0089)');
  return 'faixa de dia anterior + 15 produtos';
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
  await detalhes('COXINHA');
  const ontem = await ddmm(1);
  const tarde = await textoCartao(ontem, 'Tarde');
  const manha = await textoCartao(ontem, 'Manhã');
  exigir(/Encerrado/.test(tarde) && /Sobras 3/.test(tarde) && /Encerrada: sobras 3 · vendidas 12/.test(tarde), `tarde de ontem: ${tarde}`);
  exigir(/Encerrado/.test(manha) && /Sobras 0/.test(manha) && /Encerrada: sobras 0 · vendidas 20/.test(manha), `manhã de ontem: ${manha}`);
  await js(`window.scrollTo(0, 0); true`);
  return 'PEPS: manhã 20 vendidas; tarde 12 vendidas e 3 sobras (ver Detalhes)';
});
await cenario('A09_nao_exposto_envio_posterior', async () => {
  await preparar();
  exigir(await js(`__linha('ROSCA DOCE').textContent.includes('4 não expostos')`), 'selo não exposto');
  await detalhes('ROSCA DOCE');
  await exporDoCartao(await ddmm(0), 'Manhã');
  await fecharDialogo();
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

// ------------------------------------------------------------------ 0088: expor o já produzido (PÃO ITALIANO)
// Dados fictícios: hoje-5 manhã 6, hoje-4 tarde 5, hoje-1 tarde 7, nada exposto.
await cenario('C01_italiano_regularizacao_retroativa', async () => {
  await preparar();
  exigir(await js(`__linha('PÃO ITALIANO').textContent.includes('18 não expostos')`), 'PÃO ITALIANO com 18 não expostos');
  const [d5, d4, d1] = [await ddmm(5), await ddmm(4), await ddmm(1)];
  await detalhes('PÃO ITALIANO');
  await exporDoCartao(d5, 'Manhã', { retroativa: true });
  let t = await dialogo();
  exigir(t.includes(`6 do turno ${d5} · Manhã, entrada em ${d5} (regularização retroativa)`), 'mensagem da 1ª regularização (no próprio modal)');
  // O modal continua aberto: a 2ª regularização segue sem reabrir.
  await exporDoCartao(d4, 'Tarde', { retroativa: true });
  t = await dialogo();
  exigir(t.includes(`5 do turno ${d4} · Tarde, entrada em ${d4} (regularização retroativa)`), 'mensagem da 2ª regularização');
  await fecharDialogo();
  exigir(await js(`__linha('PÃO ITALIANO').textContent.includes('7 não expostos')`), 'restam só as 7 de hoje-1');
  // Expor não encerra nada: as sobras (0, tudo vendido) encerram.
  await digitar('PÃO ITALIANO', 'sobras', '0');
  await gravar();
  t = await texto();
  exigir(/PÃO ITALIANO: zero sobras, 2 turnos encerrados/.test(t), `gravação das sobras: ${t.match(/PÃO ITALIANO:[^\n]*/)?.[0]}`);
  await detalhes('PÃO ITALIANO');
  const c5 = await textoCartao(d5, 'Manhã');
  exigir(/Encerrado/.test(c5) && /Produzido 6/.test(c5) && /Vendidas 6/.test(c5) && /Sobras 0/.test(c5) && c5.includes(`Entrada ${d5} · 6 enviadas`), `cartão ${d5} manhã: ${c5}`);
  const c4 = await textoCartao(d4, 'Tarde');
  exigir(/Encerrado/.test(c4) && c4.includes(`Entrada ${d4} · 5 enviadas`) && /Encerrada: sobras 0 · vendidas 5/.test(c4), `cartão ${d4} tarde: ${c4}`);
  const c1 = await textoCartao(d1, 'Tarde');
  exigir(/Aberto/.test(c1) && /Exposto 0/.test(c1) && /Não exposto 7/.test(c1), `turno ${d1} tarde intacto: ${c1}`);
  return `${d5} manhã 6 e ${d4} tarde 5 expostas nas datas reais e vendidas; ${d1} tarde 7 intacta`;
});
await cenario('C02_italiano_exposicao_parcial', async () => {
  await preparar();
  const [d5, hoje] = [await ddmm(5), await ddmm(0)];
  await detalhes('PÃO ITALIANO');
  await exporDoCartao(d5, 'Manhã', { quantidade: 4 });
  exigir((await dialogo()).includes(`4 do turno ${d5} · Manhã, entrada em ${hoje}`), 'exposição parcial com entrada hoje');
  const c = await textoCartao(d5, 'Manhã');
  exigir(/Aberto/.test(c) && /Exposto 4/.test(c) && /Não exposto 2/.test(c) && /Expor 2 não expostas/.test(c), `parcial: ${c}`);
  // Lançar as sobras da entrada parcial não encerra o turno (faltam expor 2).
  await clicarNoCartao(d5, 'Manhã', 'Lançar sobras');
  exigir(/faltam expor 2 para encerrá-lo/.test(await dialogo()), 'prévia: turno continua aberto');
  return 'parcial: 4 expostas hoje, 2 continuam não expostas; prévia avisa que o turno segue aberto';
});
await cenario('C03_sem_ver_expositor', async () => {
  await preparar(SEM_VER);
  const linha = await js(`__linha('PÃO ITALIANO').textContent`);
  exigir(!/não expostos/.test(linha) && /Sem permissão para ver o expositor/.test(linha), `lista não pode afirmar "não expostos": ${linha}`);
  exigir(await js(`!/não expostos/.test(__linha('SONHO').textContent)`), 'nenhum produto de expositor com quantidade inventada');
  await detalhes('PÃO ITALIANO');
  const d = await dialogo();
  exigir(!/Expor sem nova produção|Expor \d+ não exposta|Lançar sobras/.test(d), 'não deveria oferecer exposição nem sobras');
  exigir(/permissão “Ver expositores”/.test(d), 'aviso da permissão que falta');
  exigir(!/Não exposto/.test(d), 'não pode afirmar quantidade não exposta');
  return 'sem quantidade "não exposta" inventada; aviso claro de qual permissão falta';
});
await cenario('C04_italiano_celular', async () => {
  await preparar(PRODUCAO, 390);
  const d5 = await ddmm(5);
  await detalhes('PÃO ITALIANO');
  await clicarNoCartao(d5, 'Manhã', 'Expor');
  await js(`(() => { const d = document.querySelector('[aria-label="Data de entrada no expositor"]'); __d(d, d.min); return true; })()`);
  await esperar(300);
  exigir(/Regularização retroativa/.test(await dialogo()), 'aviso no celular');
  exigir(await js(`(() => { const m = document.querySelector('[role=dialog]'); return [...m.querySelectorAll('*')].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).overflowX !== 'visible' || e.getBoundingClientRect().right <= window.innerWidth + 1); })()`), 'algo do modal passa da largura do celular');
  return 'quantidade e data cabem no cartão, no celular';
});

// ------------------------------------------------------------------ 0089: sobras por entrada (caso real PÃO BAGUETE, 26/12)
// Dados fictícios (hoje = 26/12): 17/12 manhã 6, 20/12 manhã 14 (entradas 20/12 8 e 21/12 6),
// 21/12 tarde 7, 23/12 manhã 6 -- 33 unidades em 5 entradas abertas, tudo exposto.
async function sobrasNaEntrada(dia, turno, entrada, valor) {
  // Botão "Lançar sobras" da ENTRADA (um turno pode ter várias).
  const ok = await js(`(() => { const e = [...(${cartao(dia, turno)}?.querySelectorAll('li') || [])].find((x) => x.textContent.trim().startsWith('Entrada ${entrada}') && [...x.querySelectorAll('button')].some((y) => y.textContent.trim() === 'Lançar sobras')); const b = [...(e?.querySelectorAll('button') || [])].find((x) => x.textContent.trim() === 'Lançar sobras'); if (!b) return false; b.click(); return true; })()`);
  exigir(ok, `botão "Lançar sobras" da entrada ${entrada} no cartão ${dia} ${turno}`);
  await esperar(400);
  const sel = `[role=dialog] input[aria-label="Sobras da entrada de ${entrada}"]`;
  exigir(await js(`!!document.querySelector('${sel}')`), `campo de sobras da entrada ${entrada}`);
  if (valor !== '') await js(`__d(document.querySelector('${sel}'), '${valor}'); true`);
  await esperar(300);
}
const confirmarSobras = () => js(`__botao('Confirmar sobras e encerrar entrada').click(); true`);

await cenario('D01_baguete_33_encerra_so_1712', async () => {
  await preparar();
  const [d9, d6, d5, d3] = [await ddmm(9), await ddmm(6), await ddmm(5), await ddmm(3)];
  const antes = await js(`__linha('PÃO BAGUETE').textContent`);
  exigir(/33 enviados/.test(antes) && /5 entradas/.test(antes), `lista: 33 enviados em 5 entradas (${antes})`);
  await detalhes('PÃO BAGUETE');
  exigir(/5 entradas no expositor · 0 não expostas/.test(await dialogo()), 'cabeçalho com 5 entradas e 0 não expostas');
  const outrosAntes = [await textoCartao(d6, 'Manhã'), await textoCartao(d5, 'Tarde'), await textoCartao(d3, 'Manhã')];
  await sobrasNaEntrada(d9, 'Manhã', d9, '0');
  const previa = await dialogo();
  exigir(/Venda estimada: 6/.test(previa) && new RegExp(`Encerra também o turno ${d9} · Manhã`).test(previa), 'prévia: venda estimada 6 e encerra o turno de 17/12');
  gravacoesRpc.length = 0;
  await confirmarSobras();
  await aguardar(`/entrada encerrada/.test(document.querySelector('[role=dialog]')?.innerText || '')`, 20000);
  await esperar(1500);
  const d = await dialogo();
  exigir(/PÃO BAGUETE: entrada encerrada\. Turno encerrado/.test(d), 'mensagem de sucesso no modal');
  exigir(d.includes(`Entrada de ${d9} (produção ${d9} · Manhã): zero sobras, 6 vendidas (estimadas)`), 'detalhe da entrada encerrada');
  exigir(gravacoesRpc.length === 1, `uma única gravação (vistas ${gravacoesRpc.length})`);
  const outrosDepois = [await textoCartao(d6, 'Manhã'), await textoCartao(d5, 'Tarde'), await textoCartao(d3, 'Manhã')];
  exigir(JSON.stringify(outrosDepois) === JSON.stringify(outrosAntes), `as outras 3 produções (27 unidades) não mudaram: ${outrosDepois.join(' || ')}`);
  exigir(/4 entradas no expositor/.test(d), 'restam 4 entradas');
  await fecharDialogo();
  const depois = await js(`__linha('PÃO BAGUETE').textContent`);
  exigir(/27 enviados/.test(depois) && /4 entradas/.test(depois), `lista: 27 enviados em 4 entradas (${depois})`);
  return `${d9} manhã encerrada (zero sobras, 6 vendidas); 27 unidades das outras 3 produções intactas; 1 gravação`;
});
await cenario('D02_baguete_duas_entradas_mesmo_turno', async () => {
  await preparar();
  const [d6, d5] = [await ddmm(6), await ddmm(5)];
  await detalhes('PÃO BAGUETE');
  await sobrasNaEntrada(d6, 'Manhã', d5, '2');
  exigir(/1 outra entrada ainda no expositor/.test(await dialogo()), 'prévia: turno continua aberto pela outra entrada');
  await confirmarSobras();
  await aguardar(`/entrada encerrada/.test(document.querySelector('[role=dialog]')?.innerText || '')`, 20000);
  await esperar(1500);
  let c = await textoCartao(d6, 'Manhã');
  exigir(/Aberto/.test(c) && /Encerrada: sobras 2 · vendidas 4/.test(c) && /No expositor/.test(c), `uma encerrada, a outra no expositor: ${c}`);
  exigir(/O turno continua aberto/.test(await dialogo()), 'mensagem: turno continua aberto');
  // A última entrada do turno encerra o turno.
  await sobrasNaEntrada(d6, 'Manhã', d6, '1');
  exigir(new RegExp(`Encerra também o turno ${d6} · Manhã`).test(await dialogo()), 'prévia: a última entrada encerra o turno');
  await confirmarSobras();
  await aguardar(`/Turno encerrado/.test(document.querySelector('[role=dialog]')?.innerText || '')`, 20000);
  await esperar(1500);
  c = await textoCartao(d6, 'Manhã');
  exigir(/Encerrado/.test(c) && /Vendidas 11/.test(c) && /Sobras 3/.test(c), `turno encerrado com 11 vendidas e 3 sobras: ${c}`);
  return `${d6} manhã: entrada de ${d5} (2 sobras) e depois a de ${d6} (1 sobra); o turno só encerrou com a última`;
});
await cenario('D03_vazio_nao_encerra_zero_encerra', async () => {
  await preparar();
  const d3 = await ddmm(3);
  await detalhes('PÃO BAGUETE');
  await sobrasNaEntrada(d3, 'Manhã', d3, '');
  gravacoesRpc.length = 0;
  await confirmarSobras();
  await esperar(1000);
  exigir(/campo vazio não encerra/.test(await dialogo()), 'aviso: vazio não é zero');
  exigir(gravacoesRpc.length === 0, 'vazio não chama o banco');
  exigir(/No expositor/.test(await textoCartao(d3, 'Manhã')), 'entrada continua no expositor');
  return 'campo vazio: aviso e nenhuma gravação';
});
await cenario('D04_sem_operar_sem_lancar', async () => {
  await preparar(LIMITADA);
  await detalhes('PÃO BAGUETE');
  const d = await dialogo();
  exigir(!/Lançar sobras|Expor \d+ não exposta/.test(d), 'sem operar o expositor: sem lançar sobras nem expor');
  exigir(/No expositor/.test(d), 'mas as entradas continuam visíveis');
  return 'sem producao_expositores.operar: só consulta';
});
await cenario('D05_celular_cartoes', async () => {
  await preparar(PRODUCAO, 390);
  const d9 = await ddmm(9);
  await detalhes('PÃO BAGUETE');
  await sobrasNaEntrada(d9, 'Manhã', d9, '1');
  const larguraOk = await js(`(() => { const m = document.querySelector('[role=dialog]'); const fora = [...m.querySelectorAll('li, button, input, p, span')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1); return fora.length === 0; })()`);
  exigir(larguraOk, 'algum elemento do modal passa da largura de 390 px');
  return 'cartões por produção e formulário de sobras cabem em 390 px, sem rolagem horizontal';
});
await cenario('D06_expositores_lancar_sobras', async () => {
  await largura(1440);
  await abrir(PRODUCAO, '/producao');
  await recriar();
  await abrir(PRODUCAO, '/producao/expositores');
  const d9 = await ddmm(9);
  await aguardar(`/PÃO BAGUETE/.test(document.body.innerText)`, 20000);
  await esperar(800);
  const ok = await js(`(() => { const l = [...document.querySelectorAll('tr')].find((x) => x.textContent.includes('PÃO BAGUETE') && x.textContent.includes('${d9}') && x.querySelector('button[aria-label="Lançar sobras"]')); if (!l) return false; l.querySelector('button[aria-label="Lançar sobras"]').click(); return true; })()`);
  exigir(ok, `linha da entrada de ${d9} com "Lançar sobras"`);
  await aguardar(`!!document.querySelector('[role=dialog] input[aria-label="Sobras da entrada de ${d9}"]')`);
  await esperar(500);
  await js(`__d(document.querySelector('[role=dialog] input[aria-label="Sobras da entrada de ${d9}"]'), '1'); true`);
  await esperar(300);
  exigir(/Venda estimada: 5/.test(await dialogo()), 'venda estimada no modal da tela Expositores');
  await confirmarSobras();
  await aguardar(`/entrada encerrada/.test(document.body.innerText)`, 20000);
  await esperar(1200);
  exigir(/PÃO BAGUETE: entrada encerrada\. Turno encerrado/.test(await texto()), 'mensagem de sucesso na tela Expositores');
  return 'mesma regra e mesma gravação na tela Expositores (gerencial)';
});
await cenario('D07_regressao_lista_peps', async () => {
  await preparar();
  const d9 = await ddmm(9);
  await detalhes('PÃO BAGUETE');
  await sobrasNaEntrada(d9, 'Manhã', d9, '0');
  await confirmarSobras();
  await aguardar(`/entrada encerrada/.test(document.querySelector('[role=dialog]')?.innerText || '')`, 20000);
  await esperar(1000);
  await fecharDialogo();
  // Sobras consolidadas do produto na lista (PEPS) sobre as 4 entradas que restaram.
  await digitar('PÃO BAGUETE', 'sobras', '5');
  await gravar();
  const t = await texto();
  exigir(/PÃO BAGUETE: [^\n]*3 turnos encerrados/.test(t), `PEPS encerra os 3 turnos restantes: ${t.match(/PÃO BAGUETE:[^\n]*/)?.[0]}`);
  await detalhes('PÃO BAGUETE');
  const c3 = await textoCartao(await ddmm(3), 'Manhã');
  exigir(/Encerrado/.test(c3) && /Sobras 5/.test(c3), `PEPS: as 5 sobras ficam na produção mais nova: ${c3}`);
  return 'sobras do produto na lista continuam pelo PEPS (5 sobras na produção mais nova)';
});

// Revisão final (26/12): data real da retirada, atualização dos cartões
// após cada operação, concorrência e quem não vê o expositor.
const BAGUETE = '00000000-0000-0000-0000-000000000213';
await cenario('D08_data_real_retirada_cartao_fica', async () => {
  await preparar();
  const d9 = await ddmm(9);
  await detalhes('PÃO BAGUETE');
  await sobrasNaEntrada(d9, 'Manhã', d9, '0');
  const sel = `[role=dialog] input[aria-label="Data real da retirada da entrada de ${d9}"]`;
  exigir(/fica “não informada”/.test(await dialogo()), 'em branco = não informada');
  await js(`(() => { const d = document.querySelector('${sel}'); __d(d, d.min); return true; })()`);
  await esperar(300);
  exigir(new RegExp(`Retirada em ${d9}; o lançamento de hoje fica registrado à parte`).test(await dialogo()), 'retirada real distinta do lançamento');
  await confirmarSobras();
  await aguardar(`/entrada encerrada/.test(document.querySelector('[role=dialog]')?.innerText || '')`, 20000);
  await esperar(2000);
  exigir((await dialogo()).includes(`zero sobras, 6 vendidas (estimadas), retirada em ${d9}`), 'mensagem com a retirada real');
  // 17/12 está fora da janela de 7 dias: o cartão continua visível, já encerrado.
  const c = await textoCartao(d9, 'Manhã');
  exigir(/Encerrado/.test(c) && /Vendidas 6/.test(c) && /Encerrada: sobras 0 · vendidas 6/.test(c), `cartão de ${d9} depois do encerramento: ${c}`);
  return `retirada real ${d9} registrada à parte do lançamento; cartão de ${d9} passou a Encerrado sem fechar o modal`;
});
await cenario('D09_encerramentos_seguidos_e_correcao', async () => {
  await preparar();
  const [d5, d3] = [await ddmm(5), await ddmm(3)];
  await detalhes('PÃO BAGUETE');
  // Dois encerramentos seguidos sem fechar o modal (estado novo a cada gravação).
  await sobrasNaEntrada(d3, 'Manhã', d3, '2');
  await confirmarSobras();
  await aguardar(`/entrada encerrada/.test(document.querySelector('[role=dialog]')?.innerText || '')`, 20000);
  await esperar(2000);
  await sobrasNaEntrada(d5, 'Tarde', d5, '1');
  await confirmarSobras();
  await aguardar(`(document.querySelector('[role=dialog]')?.innerText || '').includes('Entrada de ${d5} (produção ${d5} · Tarde)')`, 20000);
  await esperar(2000);
  let c3 = await textoCartao(d3, 'Manhã');
  const c5 = await textoCartao(d5, 'Tarde');
  exigir(/Encerrado/.test(c3) && /Sobras 2/.test(c3), `1º encerramento: ${c3}`);
  exigir(/Encerrado/.test(c5) && /Sobras 1/.test(c5), `2º encerramento (sem concorrência falsa): ${c5}`);
  // Correção da entrada encerrada (sobras 2 -> 1): o cartão atualiza sem reabrir o modal.
  await clicarNoCartao(d3, 'Manhã', 'Corrigir');
  await aguardar(`[...document.querySelectorAll('[role=dialog]')].some((d) => /Motivo da correção/.test(d.innerText))`);
  await js(`(() => { const m = [...document.querySelectorAll('[role=dialog]')].find((d) => /Motivo da correção/.test(d.innerText));
    const ins = [...m.querySelectorAll('input')]; __d(ins[1], '1');
    const t = m.querySelectorAll('textarea'); const p = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    p.set.call(t[t.length - 1], 'Contagem refeita'); t[t.length - 1].dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await esperar(300);
  await js(`(() => { const m = [...document.querySelectorAll('[role=dialog]')].find((d) => /Motivo da correção/.test(d.innerText)); const b = [...m.querySelectorAll('button')].pop(); b.click(); return true; })()`);
  await aguardar(`![...document.querySelectorAll('[role=dialog]')].some((d) => /Motivo da correção/.test(d.innerText))`, 20000);
  await esperar(2500);
  c3 = await textoCartao(d3, 'Manhã');
  exigir(/Encerrada: sobras 1 · vendidas 5/.test(c3), `correção refletida no cartão: ${c3}`);
  return 'dois encerramentos seguidos e a correção de uma entrada encerrada atualizam os cartões sem fechar o modal';
});
await cenario('D10_concorrencia_outro_usuario', async () => {
  await preparar();
  const d3 = await ddmm(3);
  await detalhes('PÃO BAGUETE');
  // Outro usuário (administrador) grava uma produção nova de PÃO BAGUETE enquanto o modal está aberto.
  const ok = await js(`(async () => {
    const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
    const hoje = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const chamar = (nome, args) => fetch('/api/homologacao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo: 'rpc', usuario: '${ADMIN}', nome, args }) }).then((r) => r.json());
    const est = await chamar('producao_estado_produto', { p_receita_id: '${BAGUETE}', p_hoje: hoje });
    const r = await chamar('registrar_operacoes_producao', { p_turno: 'manha', p_itens: [{ receita_id: '${BAGUETE}', estado: est.data, producao: 3, expor: false }] });
    return !r.error;
  })()`);
  exigir(ok, 'gravação do outro usuário');
  gravacoesRpc.length = 0;
  await sobrasNaEntrada(d3, 'Manhã', d3, '0');
  await confirmarSobras();
  await aguardar(`/atualizado por outra pessoa/.test(document.querySelector('[role=dialog]')?.innerText || '')`, 20000);
  await esperar(2500);
  exigir(/No expositor/.test(await textoCartao(d3, 'Manhã')), 'nada gravado: a entrada continua aberta');
  const hoje = await ddmm(0);
  const novo = await textoCartao(hoje, 'Manhã');
  exigir(/Produzido 3/.test(novo) && /Não exposto 3/.test(novo), `cartões recarregados com a produção do outro usuário: ${novo}`);
  // O formulário continua aberto com o valor digitado; confirmar de novo grava (estado já atualizado).
  exigir(await js(`document.querySelector('[role=dialog] input[aria-label="Sobras da entrada de ${d3}"]')?.value === '0'`), 'valor digitado mantido');
  await confirmarSobras();
  await aguardar(`/entrada encerrada/.test(document.querySelector('[role=dialog]')?.innerText || '')`, 20000);
  return 'concorrência: recusa clara, nada gravado, cartões recarregados; nova tentativa grava';
});
await cenario('D11_sem_ver_expositor_nao_encerra', async () => {
  await preparar(SEM_VER);
  await detalhes('PÃO BAGUETE');
  const d = await dialogo();
  exigir(!/Encerrar sem expor o restante|Corrigir e fechar|Lançar sobras/.test(d), 'sem ver o expositor: nenhum caminho de encerramento oferecido');
  exigir(/lançar sobras e encerrar turnos deste produto também não ficam disponíveis/.test(d), 'aviso explica o motivo');
  return 'sem producao_expositores.visualizar: nada para encerrar no Detalhes (e o banco recusa desde a 0089)';
});

await cenario('D12_legado_turno_fechado_entrada_aberta', async () => {
  // PRE linha 6 (dados fictícios equivalentes): PÃO SOVADO com dois turnos
  // encerrados antes do Ciclo 1 e entradas ainda abertas.
  await preparar(ADMIN);
  const [d14, d11] = [await ddmm(14), await ddmm(11)];
  exigir(/PÃO SOVADO/.test(await texto()), 'legado aparece na lista da tela Hoje');
  await detalhes('PÃO SOVADO');
  const botoes = (dia, turno) => js(`[...(${cartao(dia, turno)}?.querySelectorAll('button') || [])].map((b) => b.textContent.trim())`);
  let c = await textoCartao(d14, 'Manhã');
  exigir(/Encerrado · entrada aberta/.test(c) && /Vendidas 7/.test(c) && /Sobras 3/.test(c), `cartão legado antes: ${c}`);
  exigir(/Turno encerrado antes do lançamento das sobras do expositor/.test(c), 'orientação no cartão legado');
  exigir(!(await botoes(d14, 'Manhã')).includes('Reabrir'), 'Reabrir não é oferecido com a entrada aberta');
  await captura('D12a_legado_antes');
  // Divergência: o turno registrou 3 sobras; a entrada informa 5.
  await sobrasNaEntrada(d14, 'Manhã', d14, '5');
  exigir(/já está encerrado \(vendidas 7, sobras 3\): esses números não mudam/.test(await dialogo()), 'prévia: o turno não muda');
  await confirmarSobras();
  await aguardar(`/entrada encerrada/.test(document.querySelector('[role=dialog]')?.innerText || '')`, 20000);
  await esperar(2000);
  exigir(/O turno já estava encerrado: vendidas, sobras e classificação do turno não mudam/.test(await dialogo()), 'mensagem do resultado (legado)');
  c = await textoCartao(d14, 'Manhã');
  exigir(/Encerrado/.test(c) && !/entrada aberta/.test(c) && /Vendidas 7/.test(c) && /Sobras 3/.test(c) && /Encerrada: sobras 5 · vendidas 5/.test(c), `cartão legado depois: ${c}`);
  exigir((await botoes(d14, 'Manhã')).includes('Reabrir'), 'Reabrir volta depois de encerrar a entrada');
  // Turno com duas entradas: uma de cada vez; o turno continua com 12 vendidas e 0 sobras.
  await sobrasNaEntrada(d11, 'Tarde', d11, '0');
  await confirmarSobras();
  await aguardar(`/entrada encerrada/.test(document.querySelector('[role=dialog]')?.innerText || '')`, 20000);
  await esperar(2000);
  c = await textoCartao(d11, 'Tarde');
  exigir(/Encerrado · entrada aberta/.test(c), `a segunda entrada continua aberta: ${c}`);
  await sobrasNaEntrada(d11, 'Tarde', d11, '1');
  await confirmarSobras();
  await aguardar(`(${cartao(d11, 'Tarde')}?.innerText || '').split('Encerrada:').length === 3`, 20000);
  await esperar(1500);
  c = await textoCartao(d11, 'Tarde');
  exigir(!/entrada aberta/.test(c) && /Vendidas 12/.test(c) && /Sobras 0/.test(c), `turno de ${d11} depois: ${c}`);
  await captura('D12b_legado_depois');
  return `legado ${d14} (3 sobras no turno, 5 na entrada) e ${d11} (2 entradas) regularizados por entrada; vendidas/sobras dos turnos intactas; Reabrir só depois`;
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
