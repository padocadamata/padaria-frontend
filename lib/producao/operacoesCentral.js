// Central operacional da tela Hoje (Ciclo 1, PRD-05). Funções PURAS: montam
// as linhas por produto a partir do que a tela carregou, identificam a
// operação de cada linha (registro e exposição, reposição, sobras,
// renovação, só produção), validam antes de enviar e montam o pedido da RPC
// registrar_operacoes_producao (migration 0087). Quem grava é sempre o
// banco, numa transação única (tudo ou nada).
//
// Testadas em lib/producao/__tests__/operacoesCentral.test.mjs.

const ROTULO_TURNO = { manha: 'Manhã', tarde: 'Tarde' };
export const rotuloTurno = (t) => ROTULO_TURNO[t] || t;

// Horário sugerido de troca de turno (decisão dos proprietários: 13h).
export const HORA_TROCA_TURNO = 13;
export function turnoSugerido(agora = new Date()) {
  return agora.getHours() < HORA_TROCA_TURNO ? 'manha' : 'tarde';
}

// Mesma ordem do banco (string_agg ... order by id em uuid): uuid em texto
// minúsculo tem formato fixo, então a ordem lexicográfica coincide com a
// ordem binária do Postgres.
const porId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Texto canônico do estado de um produto -- IDÊNTICO a
// public.producao_estado_produto (0087): id:enviada das entradas abertas |
// id:status:produzida dos turnos não fechados e dos turnos de hoje.
export function estadoProduto({ lotesAbertos, registros, hoje }) {
  const l = [...lotesAbertos]
    .map((x) => ({ id: x.lote_id ?? x.id, q: x.quantidade_enviada }))
    .sort(porId)
    .map((x) => `${x.id}:${x.q}`)
    .join(',');
  const r = registros
    .filter((x) => x.status !== 'fechado' || x.data === hoje)
    .map((x) => ({ id: x.id, t: `${x.id}:${x.status}:${x.quantidade_produzida}` }))
    .sort(porId)
    .map((x) => x.t)
    .join(',');
  return `${l}|${r}`;
}

// Uma linha por produto. Entradas:
//   receitas: [{ id, nome, tipo, controlar_expositor, prazo_expositor_dias }]
//   registros: turnos de hoje (todos) + não fechados de qualquer data
//   lotes: entradas abertas + entradas dos registros carregados (view
//          producao_expositor_detalhado: lote_id, producao_registro_id,
//          receita_id, quantidade_enviada, quantidade_retirada, concluido_em,
//          data_entrada, data_prevista_retirada)
//   planejamento: [{ receita_id, turno, quantidade_planejada }] de hoje
//   verExpositor: o usuário tem producao_expositores.visualizar. Sem ela as
//          entradas não são carregadas (RLS): exposto/não exposto ficam
//          DESCONHECIDOS (expositorOculto) -- nunca calculados como zero.
export function montarLinhasCentral({ receitas, registros, lotes, planejamento = [], hoje, verExpositor = true }) {
  const regsPor = new Map();
  for (const r of registros) {
    if (!regsPor.has(r.receita_id)) regsPor.set(r.receita_id, []);
    regsPor.get(r.receita_id).push(r);
  }
  const lotesPorRegistro = new Map();
  const abertosPor = new Map();
  const vistos = new Set();
  for (const l of lotes) {
    if (vistos.has(l.lote_id)) continue;
    vistos.add(l.lote_id);
    if (!lotesPorRegistro.has(l.producao_registro_id)) lotesPorRegistro.set(l.producao_registro_id, []);
    lotesPorRegistro.get(l.producao_registro_id).push(l);
    if (!l.concluido_em) {
      if (!abertosPor.has(l.receita_id)) abertosPor.set(l.receita_id, []);
      abertosPor.get(l.receita_id).push(l);
    }
  }
  const plan = new Map(planejamento.map((p) => [`${p.receita_id}:${p.turno}`, p.quantidade_planejada]));

  return receitas.map((rc) => {
    const regs = regsPor.get(rc.id) || [];
    const abertos = (abertosPor.get(rc.id) || []).slice().sort((a, b) => (a.data_entrada + (a.criado_em || '')).localeCompare(b.data_entrada + (b.criado_em || '')));
    const enviadoDe = (reg) => (lotesPorRegistro.get(reg.id) || []).reduce((s, l) => s + l.quantidade_enviada, 0);
    const naoFechados = regs.filter((r) => r.status !== 'fechado').sort((a, b) => (a.data + a.turno).localeCompare(b.data + b.turno));
    const expositor = !!rc.controlar_expositor;
    // Mesmo critério do banco: turnos abertos e o de hoje reaberto para nova fornada.
    const recebeEntrada = (r) => r.status === 'aberto' || (r.status === 'reaberto' && r.data === hoje);
    // Turnos com produção ainda não exposta, na ordem em que o banco usa
    // quando a origem não é escolhida (data, turno: manhã antes da tarde).
    const expositorOculto = expositor && !verExpositor;
    const pendentesExposicao = expositor && !expositorOculto
      ? regs
          .filter(recebeEntrada)
          .map((r) => ({ id: r.id, data: r.data, turno: r.turno, pendente: Math.max(0, r.quantidade_produzida - enviadoDe(r)) }))
          .filter((p) => p.pendente > 0)
          .sort((a, b) => (a.data + a.turno).localeCompare(b.data + b.turno))
      : [];
    const naoExposto = pendentesExposicao.reduce((s, p) => s + p.pendente, 0);
    const prevMin = abertos.length ? abertos.map((l) => l.data_prevista_retirada).sort()[0] : null;
    const turnosPendentes = expositor ? [] : naoFechados;
    const prod = (t) => regs.filter((r) => r.data === hoje && r.turno === t).reduce((s, r) => s + r.quantidade_produzida, 0);
    const diaAnterior =
      abertos.some((l) => l.data_entrada < hoje) ||
      (!expositor && naoFechados.some((r) => r.data < hoje)) ||
      (expositor && regs.some((r) => r.status === 'aberto' && r.data < hoje && r.quantidade_produzida > enviadoDe(r)));
    return {
      receitaId: rc.id,
      nome: rc.nome,
      tipo: rc.tipo || null,
      expositor,
      expositorOculto,
      prazo: rc.prazo_expositor_dias || null,
      produzidoManha: prod('manha'),
      produzidoTarde: prod('tarde'),
      enviadoAberto: abertos.reduce((s, l) => s + l.quantidade_enviada, 0),
      entradasAbertas: abertos,
      desde: abertos.length ? abertos[0].data_entrada : null,
      situacaoPrazo: prevMin == null ? null : prevMin < hoje ? 'atrasado' : prevMin === hoje ? 'vence_hoje' : null,
      diaAnterior,
      naoExposto,
      pendentesExposicao,
      turnosPendentes,
      turnoHoje: { manha: regs.find((r) => r.data === hoje && r.turno === 'manha') || null, tarde: regs.find((r) => r.data === hoje && r.turno === 'tarde') || null },
      registros: regs,
      planejado: { manha: plan.get(`${rc.id}:manha`) ?? null, tarde: plan.get(`${rc.id}:tarde`) ?? null },
      comProducaoHoje: regs.some((r) => r.data === hoje),
      estado: estadoProduto({ lotesAbertos: abertos, registros: regs, hoje }),
    };
  });
}

export const VAZIA = { sobras: '', producao: '', expor: true };

// '' = não informado; inteiro >= 0; NaN = inválido.
export function lerQuantidade(texto) {
  if (texto === '' || texto == null) return null;
  if (!/^\d+$/.test(String(texto).trim())) return NaN;
  return Number(String(texto).trim());
}

export function podeRegistrarSobras(linha) {
  return linha.expositor ? linha.enviadoAberto > 0 : linha.turnosPendentes.length > 0;
}

// Operação que a linha vai executar ao gravar (ou null = nada).
export function operacaoDaLinha(linha, entrada = VAZIA) {
  const s = lerQuantidade(entrada.sobras);
  const q = lerQuantidade(entrada.producao);
  const temSobra = s !== null;
  const temProd = q !== null && q !== 0;
  if (!temSobra && !temProd) return null;
  if (temSobra && temProd) return { tipo: 'renovacao', rotulo: linha.expositor ? 'Renovação' : 'Sobras + nova produção' };
  if (temSobra) return { tipo: 'sobras', rotulo: s === 0 ? 'Zero sobras · encerra' : 'Sobras · encerra' };
  if (!linha.expositor || !entrada.expor) return { tipo: 'so_producao', rotulo: 'Só produção' };
  if (linha.enviadoAberto > 0) return { tipo: 'reposicao', rotulo: 'Reposição' };
  return { tipo: 'registro', rotulo: 'Registro e exposição' };
}

// Validação local (a mesma regra é repetida no banco). Devolve { receitaId: mensagem }.
export function validarEntradas(linhas, entradas, turno) {
  const erros = {};
  for (const linha of linhas) {
    const e = entradas[linha.receitaId];
    if (!e || !operacaoDaLinha(linha, e)) continue;
    const s = lerQuantidade(e.sobras);
    const q = lerQuantidade(e.producao);
    if (Number.isNaN(s) || Number.isNaN(q)) {
      erros[linha.receitaId] = 'Use números inteiros (0 ou maior).';
      continue;
    }
    if (s !== null) {
      // Sem expositor: turno já fechado hoje que a nova produção desta mesma
      // gravação vai reabrir também pode receber as sobras.
      const slotReaberto = !linha.expositor && q && linha.turnoHoje[turno]?.status === 'fechado' ? linha.turnoHoje[turno] : null;
      if (!podeRegistrarSobras(linha) && !slotReaberto) {
        erros[linha.receitaId] = linha.expositor ? 'Sobras: não há exposição aberta.' : 'Sobras: não há turno aberto.';
        continue;
      }
      if (linha.expositor && s > linha.enviadoAberto) {
        erros[linha.receitaId] = `Sobras (${s}) maiores que o enviado às exposições abertas (${linha.enviadoAberto}).`;
        continue;
      }
      if (!linha.expositor) {
        const alvo = linha.turnosPendentes[0] || slotReaberto;
        const somaMesmoTurno = alvo === linha.turnoHoje[turno] ? q || 0 : 0;
        if (s > alvo.quantidade_produzida + somaMesmoTurno) {
          erros[linha.receitaId] = `Sobras (${s}) maiores que o produzido no turno (${alvo.quantidade_produzida + somaMesmoTurno}).`;
          continue;
        }
      }
    }
  }
  return erros;
}

export function montarItens(linhas, entradas) {
  const itens = [];
  for (const linha of linhas) {
    const e = entradas[linha.receitaId];
    if (!e || !operacaoDaLinha(linha, e)) continue;
    const s = lerQuantidade(e.sobras);
    const q = lerQuantidade(e.producao);
    itens.push({
      receita_id: linha.receitaId,
      estado: linha.estado,
      sobras: s,
      producao: q || null,
      expor: linha.expositor ? !!e.expor : false,
    });
  }
  return itens;
}

// "Expor o que já foi produzido" (Detalhes; 0088). origemId '' = turnos mais
// antigos primeiro (banco decide); com origem escolhida, dataEntrada pode
// ser anterior a hoje (regularização retroativa), nunca antes da produção.
// Devolve { item } para a RPC ou { erro } (nada é enviado).
export function montarItemExporPendente(linha, { quantidade, origemId = '', dataEntrada = '', hoje }) {
  const origem = origemId ? linha.pendentesExposicao.find((p) => p.id === origemId) : null;
  if (origemId && !origem) return { erro: 'O turno escolhido não tem mais produção a expor. Feche e abra de novo.' };
  const limite = origem ? origem.pendente : linha.naoExposto;
  const q = lerQuantidade(quantidade);
  if (!q || Number.isNaN(q) || q > limite) return { erro: `Informe de 1 a ${limite}.` };
  const item = { receita_id: linha.receitaId, estado: linha.estado, expor_pendente: q };
  if (origem) {
    item.expor_registro_id = origem.id;
    const d = dataEntrada || hoje;
    if (d < origem.data || d > hoje) return { erro: `A data de entrada deve ficar entre ${fmtDia(origem.data)} e ${fmtDia(hoje)}.` };
    if (d < hoje) item.data_entrada = d;
  }
  return { item };
}

export const fmtDia = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '—');

// ---------------------------------------------------------------------------
// Detalhes (0089): cada produção com as SUAS entradas no expositor.
// registros: producao_registros do produto; lotes: entradas
// (producao_expositor_detalhado: lote_id, producao_registro_id, ...).
// Ordem: pendentes primeiro (mais antigas antes, para regularizar na ordem
// em que aconteceram) e depois as encerradas (mais recentes antes).
export function producoesDetalhe({ registros, lotes, hoje }) {
  const pendente = (r) => r.status !== 'fechado';
  return [...registros]
    .sort((a, b) =>
      pendente(a) !== pendente(b)
        ? pendente(a) ? -1 : 1
        : pendente(a)
          ? (a.data + a.turno).localeCompare(b.data + b.turno)
          : (b.data + b.turno).localeCompare(a.data + a.turno)
    )
    .map((r) => {
      const entradas = lotes
        .filter((l) => l.producao_registro_id === r.id)
        .sort((a, b) => (a.data_entrada + (a.criado_em || '')).localeCompare(b.data_entrada + (b.criado_em || '')))
        .map((l) => ({
          ...l,
          aberta: !l.concluido_em,
          atrasada: !l.concluido_em && !!l.data_prevista_retirada && l.data_prevista_retirada < hoje,
          vendaEstimada: l.concluido_em ? l.quantidade_enviada - l.quantidade_retirada : null,
        }));
      const exposto = entradas.reduce((s, l) => s + l.quantidade_enviada, 0);
      // Mesmo critério do banco para receber entrada: aberto, ou reaberto hoje (nova fornada).
      const recebeEntrada = r.status === 'aberto' || (r.status === 'reaberto' && r.data === hoje);
      return {
        registro: r,
        produzido: r.quantidade_produzida,
        exposto,
        naoExposto: recebeEntrada ? Math.max(0, r.quantidade_produzida - exposto) : 0,
        entradas,
        abertas: entradas.filter((l) => l.aberta).length,
      };
    });
}

// Prévia de "Confirmar sobras e encerrar entrada": o turno só é encerrado
// quando todo o produzido estiver exposto e TODAS as suas entradas
// estiverem encerradas (mesma regra da consolidação no banco, 0087/0089).
export function previaEncerramentoEntrada(producao, loteId) {
  const r = producao.registro;
  if (r.status === 'fechado') {
    // Legado: turno encerrado antes, com entrada ainda aberta. Só a entrada
    // encerra; vendidas, sobras e classificação do turno ficam como estão.
    return {
      encerraTurno: false,
      motivo: `O turno ${fmtDia(r.data)} · ${rotuloTurno(r.turno)} já está encerrado (vendidas ${r.quantidade_vendida ?? '—'}, sobras ${r.sobra_total ?? '—'}): esses números não mudam; só esta entrada é encerrada no expositor.`,
    };
  }
  if (r.origem === 'historico' || !['aberto', 'reaberto'].includes(r.status)) return { encerraTurno: false, motivo: '' };
  const outras = producao.entradas.filter((l) => l.aberta && l.lote_id !== loteId).length;
  const naoExposto = Math.max(0, r.quantidade_produzida - producao.exposto);
  if (naoExposto > 0) return { encerraTurno: false, motivo: `O turno continua aberto: faltam expor ${naoExposto} para encerrá-lo.` };
  if (outras > 0) return { encerraTurno: false, motivo: `O turno continua aberto: ${outras} outra${outras > 1 ? 's' : ''} entrada${outras > 1 ? 's' : ''} ainda no expositor.` };
  return { encerraTurno: true, motivo: `Encerra também o turno ${fmtDia(r.data)} · ${rotuloTurno(r.turno)} (toda a produção exposta e todas as entradas encerradas).` };
}

// Resultado das sobras por entrada (item da resposta da RPC), para a
// mensagem da tela Hoje (Detalhes) e da tela Expositores.
export function descreverSobrasEntradas(nome, it) {
  const itens = (it.sobras_entradas || []).map(
    (e) =>
      `Entrada de ${fmtDia(e.data_entrada)} (produção ${fmtDia(e.data)} · ${rotuloTurno(e.turno)}): ${e.sobras === 0 ? 'zero sobras' : `${e.sobras} de sobras`}, ${e.venda_estimada} vendidas (estimadas)` +
      (e.data_retirada ? `, retirada em ${fmtDia(e.data_retirada)}` : '')
  );
  const n = it.turnos_consolidados?.length || 0;
  const ents = it.sobras_entradas || [];
  const jaEncerrado = ents.length > 0 && ents.every((e) => e.turno_ja_encerrado);
  const texto = `${nome}: entrada encerrada.${
    n
      ? ` ${n === 1 ? 'Turno encerrado' : `${n} turnos encerrados`}: toda a produção exposta e todas as entradas encerradas.`
      : jaEncerrado
        ? ' O turno já estava encerrado: vendidas, sobras e classificação do turno não mudam.'
        : ' O turno continua aberto até as demais entradas e o restante serem resolvidos.'
  }`;
  return { texto, itens };
}

// Item da RPC para encerrar UMA entrada com as suas sobras (0089). Campo
// vazio não é zero: sem as sobras, nada é enviado. A data REAL da retirada
// é opcional (vai só para a auditoria, separada da data do lançamento):
// vazia = não informada, nunca presumida.
export function montarItemSobrasEntrada({ receitaId, estado, lote, sobras, dataRetirada = '', hoje = '' }) {
  const q = lerQuantidade(sobras);
  if (q == null) return { erro: 'Informe as sobras (0 se tudo foi vendido): campo vazio não encerra a entrada.' };
  if (Number.isNaN(q) || q > lote.quantidade_enviada) return { erro: `As sobras devem ficar entre 0 e ${lote.quantidade_enviada} (o que foi enviado).` };
  const entrada = { lote_id: lote.lote_id, sobras: q };
  if (dataRetirada) {
    if (dataRetirada < lote.data_entrada || (hoje && dataRetirada > hoje)) {
      return { erro: `A data real da retirada deve ficar entre a entrada (${fmtDia(lote.data_entrada)}) e hoje.` };
    }
    entrada.data_retirada = dataRetirada;
  }
  return { item: { receita_id: receitaId, estado, sobras_entradas: [entrada] } };
}

// Resumo da barra de ações: { 'Renovação': 2, ... }
export function resumoOperacoes(linhas, entradas) {
  const r = {};
  for (const linha of linhas) {
    const op = operacaoDaLinha(linha, entradas[linha.receitaId]);
    if (op) r[op.rotulo] = (r[op.rotulo] || 0) + 1;
  }
  return r;
}

// PEPS (só para conferência/explicação na tela; quem distribui é o banco):
// sobras atribuídas a partir da entrada mais nova.
export function distribuirPEPS(entradasAbertas, sobras) {
  const ordenadas = [...entradasAbertas].sort((a, b) => (a.data_entrada + (a.criado_em || '')).localeCompare(b.data_entrada + (b.criado_em || '')));
  let resto = sobras;
  const r = new Array(ordenadas.length);
  for (let i = ordenadas.length - 1; i >= 0; i--) {
    const v = Math.min(resto, ordenadas[i].quantidade_enviada);
    r[i] = { ...ordenadas[i], sobras: v, vendaEstimada: ordenadas[i].quantidade_enviada - v };
    resto -= v;
  }
  return r;
}

// Erro da RPC -> { porReceita: {id: msg}, geral, concorrencia }
export function traduzirErroOperacao(error) {
  const msg = error?.message || '';
  const m = /OPERACOES_PRODUCAO_INVALIDAS:(.*)$/s.exec(msg);
  if (m) {
    try {
      const lista = JSON.parse(m[1]);
      const porReceita = {};
      let concorrencia = false;
      for (const e of lista) {
        porReceita[e.receita_id] = porReceita[e.receita_id] ? `${porReceita[e.receita_id]} ${e.mensagem}` : e.mensagem;
        if (e.codigo === 'concorrencia') concorrencia = true;
      }
      return { porReceita, geral: `Nada foi gravado. Corrija ${Object.keys(porReceita).length} linha(s) destacada(s): os valores digitados foram mantidos.`, concorrencia };
    } catch {
      // segue para a mensagem genérica
    }
  }
  // Sessão vencida (0088): se a renovação do token falha, o supabase-js manda
  // a chamada SEM login e o banco recusa a função ("permission denied for
  // function", só acontece sem login: usuário autenticado sempre a executa).
  // Não é falta de permissão do usuário -- é preciso recarregar e entrar.
  if (/permission denied for function/i.test(msg) || error?.code === 'PGRST301' || /jwt expired/i.test(msg)) {
    return { porReceita: {}, geral: 'Nada foi gravado: sua sessão expirou ou não pôde ser renovada (conexão instável). Recarregue a página, entre de novo se for pedido e repita a operação.', concorrencia: false, sessao: true };
  }
  if (error?.code === '42501' || /permiss/i.test(msg)) return { porReceita: {}, geral: 'Nada foi gravado: você não tem permissão para esta operação.', concorrencia: false };
  return { porReceita: {}, geral: 'Nada foi gravado: não foi possível concluir a operação. Tente novamente ou avise um administrador.', concorrencia: false };
}

// Filtros da central (todos combinados).
export const SITUACOES_CENTRAL = [
  { valor: 'exposto', rotulo: 'Em exposição' },
  { valor: 'anterior', rotulo: 'Pendente de dia anterior' },
  { valor: 'naoexposto', rotulo: 'Produzido não exposto' },
  { valor: 'producao_hoje', rotulo: 'Com produção hoje' },
  { valor: 'sem', rotulo: 'Sem produção hoje' },
];

export function normalizarBusca(t) {
  return (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function filtrarLinhasCentral(linhas, { busca = '', tipo = '', situacao = '' } = {}) {
  const b = normalizarBusca(busca);
  return linhas.filter((l) => {
    if (b && !normalizarBusca(l.nome).includes(b)) return false;
    if (tipo && l.tipo !== tipo) return false;
    if (situacao === 'exposto' && !l.enviadoAberto) return false;
    if (situacao === 'anterior' && !l.diaAnterior) return false;
    if (situacao === 'naoexposto' && !l.naoExposto) return false;
    if (situacao === 'producao_hoje' && !l.comProducaoHoje) return false;
    if (situacao === 'sem' && l.comProducaoHoje) return false;
    return true;
  });
}

// Pendências de dias anteriores primeiro, depois exposições abertas, depois nome.
export function ordenarLinhasCentral(linhas) {
  const peso = (l) => (l.diaAnterior ? 0 : l.enviadoAberto || l.turnosPendentes.length ? 1 : 2);
  return [...linhas].sort((a, b) => peso(a) - peso(b) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

// Dashboard (Atenção): só o que exige ação. Exposição normal dentro do prazo
// e o próprio dia NÃO são pendência. Devolve o motivo ou null.
//   registro: producao_registros (status <> 'fechado')
//   expositor: a receita vai ao expositor
//   lotesDoRegistro: entradas desse registro (abertas e encerradas)
// Nada aqui encerra nada: é só sinalização. Exposição atrasada continua
// aberta até as sobras serem informadas e gravadas.
// verExpositor=false: sem producao_expositores.visualizar as entradas não
// são lidas -- a pendência continua aparecendo, mas sem afirmar o que foi
// ou não exposto.
export function motivoPendenciaProducao(registro, { expositor, lotesDoRegistro = [], hoje, verExpositor = true }) {
  if (registro.status === 'fechado') return null;
  if (expositor && !verExpositor) return registro.data < hoje || registro.status === 'reaberto' ? 'Pendente no expositor' : null;
  const abertas = lotesDoRegistro.filter((l) => !l.concluido_em);
  // Reaberto com entrada aberta = nova fornada depois de um encerramento
  // (operação normal); reaberto sem entrada aberta = correção manual.
  if (registro.status === 'reaberto' && !(expositor && abertas.length)) return 'Em correção';
  if (registro.data >= hoje) return null;
  if (!expositor) return 'Turno sem sobras registradas';
  if (abertas.some((l) => l.data_prevista_retirada < hoje)) return 'Exposição atrasada';
  const enviado = lotesDoRegistro.reduce((s, l) => s + l.quantidade_enviada, 0);
  if (enviado < registro.quantidade_produzida) return 'Produzido e não exposto';
  // Entradas todas encerradas antes da tela nova (legado): fechar pelo Detalhes.
  if (lotesDoRegistro.length && !abertas.length) return 'Sobras registradas · turno a fechar';
  return null;
}
