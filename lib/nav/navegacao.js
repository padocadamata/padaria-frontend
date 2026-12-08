import { MODULOS, PERMISSOES, hasPermissao, isAdmin, moduloVisivel } from '../auth/permissoes';

// Modelo de navegação do novo shell (sidebar desktop + bottom navigation
// mobile). Funções PURAS: recebem o Set de permissões efetivas (o mesmo
// que useAuth() já entrega, com perfil-base + overrides individuais) e
// devolvem só o que aquele usuário pode acessar.
//
// REGRA DE ACESSO NÃO É REESCRITA AQUI: rota e permissão de cada módulo vêm
// de MODULOS (lib/auth/permissoes.js) e a visibilidade usa moduloVisivel()
// -- a mesma função que NavegacaoPrincipal/MenuOpcoes já usam. Este arquivo
// só acrescenta apresentação (ícone, rótulo, ordem, prioridade no mobile).
// Esconder um item é só UX; quem protege de verdade continua sendo o
// RequireAuth de cada página e a RLS no banco.
//
// NÃO inventa rotas: só existem aqui as que já existiam nas navegações
// atuais.

// Módulos do topo, na mesma ordem de ITENS_NAVEGACAO_PRINCIPAL.
// prioridadeMobile: ordem de preferência para ocupar os (no máximo) 4 slots
// da bottom navigation -- quem tem poucos módulos vê todos; quem tem muitos
// vê os 4 de maior prioridade + "Mais". Critério: uso operacional presumido
// pela estrutura do sistema (o perfil operacional só enxerga Dashboard,
// Produção e Agenda; Pedidos vem antes de Fornecedores/Catálogo/Folha, que
// são de retaguarda).
const MODULOS_PRINCIPAIS = [
  { chave: 'dashboard', icone: 'home', rotulo: 'Dashboard', rotuloCurto: 'Início', prioridadeMobile: 1 },
  { chave: 'fornecedores', icone: 'truck', rotulo: 'Fornecedores', prioridadeMobile: 5 },
  { chave: 'producao', icone: 'bread', rotulo: 'Produção', prioridadeMobile: 2 },
  // rotaInicial: entrada do módulo pelo menu (Pedidos abre na 1ª aba,
  // Resumo). `rota` continua sendo a base do módulo -- é ela que marca o
  // item como ativo em todas as abas (/pedidos, /pedidos/resumo, ...).
  { chave: 'pedidos', icone: 'package', rotulo: 'Pedidos', prioridadeMobile: 3, rotaInicial: '/pedidos/resumo' },
  { chave: 'catalogo', icone: 'tag', rotulo: 'Produtos', prioridadeMobile: 6 },
  { chave: 'clientes', icone: 'contato', rotulo: 'Clientes', prioridadeMobile: 6.5 },
  { chave: 'agenda', icone: 'calendar', rotulo: 'Agenda', prioridadeMobile: 4 },
  { chave: 'funcionarios', icone: 'users', rotulo: 'Folha de Pagamento', rotuloCurto: 'Folha', prioridadeMobile: 7 },
  // Migration 0073. Entra direto na única sub-área existente.
  { chave: 'financeiro', icone: 'wallet', rotulo: 'Financeiro', prioridadeMobile: 7.5, rotaInicial: '/financeiro/contas-pagar' },
];

// Módulos que hoje só viviam no menu "Opções": ficam fora da barra
// principal. Usuários (administração) vai num grupo próprio; Perfil vai no
// menu do usuário (topbar) e na aba "Mais" do mobile.
const MODULO_ADMIN = { chave: 'usuarios', icone: 'shield', rotulo: 'Usuários', prioridadeMobile: 8 };
const MODULO_PERFIL = { chave: 'perfil', icone: 'user', rotulo: 'Meu perfil', prioridadeMobile: 9 };

// Migration 0081 -- Central de Importações do G3ERP: EXCLUSIVA do perfil
// proprietario_admin ATIVO (mesma regra de is_admin() no banco), por PERFIL e
// não por permissão -- não existe código em `permissoes` para ela, então
// nenhum override individual a libera. Fica no grupo administrativo.
export const ITEM_IMPORTACOES_G3 = {
  chave: 'importacoes',
  icone: 'download',
  rotulo: 'Importações G3',
  rota: '/importacoes',
  href: '/importacoes',
  prioridadeMobile: 8.5,
  subitens: [],
};

// Migrations 0083/0084 -- BI Gerencial: mesma regra da Central (perfil
// proprietario_admin ATIVO, sem código em `permissoes`). Painel único, sem
// abas. Fica no grupo administrativo, antes de Importações G3.
export const ITEM_BI_GERENCIAL = {
  chave: 'bi',
  icone: 'chart',
  rotulo: 'BI Gerencial',
  rotuloCurto: 'BI',
  rota: '/bi',
  href: '/bi',
  prioridadeMobile: 8.4,
  subitens: [],
};

// Subitens = as ABAS internas que já existem como ROTAS reais (mesmas
// rotas e permissões de components/producao/NavegacaoProducao.js e
// components/pedidos/NavegacaoPedidos.js). Uma aba aparece se o usuário tiver
// QUALQUER uma das permissões listadas (mesma semântica dos componentes
// atuais). A sidebar os mostra como sub-lista expansível do módulo.
//
// NÃO estão aqui, de propósito:
//  - Agenda: Mês/Semana/Dia são VISÕES (estado da própria página), não
//    rotas -- continuam controles da página, não itens de navegação.
//  - Folha de Pagamento: FOPAG/Cartão Ponto ainda não existem; quando
//    surgirem como sub-rotas, basta acrescentar na lista abaixo, mesmo
//    padrão de 'escala'/'pagamentos' (migrations 0055/0065/0066).
const SUBITENS = {
  producao: [
    { chave: 'hoje', rotulo: 'Hoje', rota: '/producao', permissoes: [PERMISSOES.PRODUCAO_VISUALIZAR] },
    { chave: 'historico', rotulo: 'Histórico', rota: '/producao/historico', permissoes: [PERMISSOES.HISTORICO_VISUALIZAR] },
    { chave: 'planejamento', rotulo: 'Planejamento', rota: '/producao/planejamento', permissoes: [PERMISSOES.PLANEJAMENTO_VISUALIZAR] },
    // 'produtos' (/producao/produtos) saiu do menu da Produção: a Ficha
    // Técnica vive no cadastro do produto (módulo Produtos). A rota antiga
    // redireciona para /catalogo?producao=sim.
    { chave: 'expositores', rotulo: 'Expositores', rota: '/producao/expositores', permissoes: [PERMISSOES.PRODUCAO_EXPOSITORES_VISUALIZAR] },
    { chave: 'sacos', rotulo: 'Sacos Fechados', rota: '/producao/sacos', permissoes: [PERMISSOES.PRODUCAO_SACOS_VISUALIZAR] },
  ],
  pedidos: [
    {
      chave: 'resumo',
      rotulo: 'Resumo',
      rota: '/pedidos/resumo',
      permissoes: [PERMISSOES.PEDIDOS_VISUALIZAR, PERMISSOES.PEDIDOS_SOLICITACOES_VISUALIZAR],
    },
    { chave: 'pedidos', rotulo: 'Pedidos', rota: '/pedidos', permissoes: [PERMISSOES.PEDIDOS_VISUALIZAR] },
    { chave: 'solicitacoes', rotulo: 'Solicitações', rota: '/pedidos/solicitacoes', permissoes: [PERMISSOES.PEDIDOS_SOLICITACOES_VISUALIZAR] },
    // Frente Produtos/Estoque/Compras (0085): inteligência gerencial só com
    // compras.analisar; o Planejamento é operacional (sem preços).
    { chave: 'dashboard', rotulo: 'Dashboard', rota: '/pedidos/dashboard', permissoes: [PERMISSOES.COMPRAS_ANALISAR] },
    { chave: 'planejamento', rotulo: 'Planejamento', rota: '/pedidos/planejamento', permissoes: [PERMISSOES.PEDIDOS_SOLICITACOES_VISUALIZAR] },
  ],
  // Módulo Produtos (antes Catálogo). chaveFavorito: a aba Produtos mantém a
  // chave antiga "catalogo" dos favoritos já gravados.
  catalogo: [
    {
      chave: 'produtos',
      chaveFavorito: 'catalogo',
      rotulo: 'Produtos',
      rota: '/catalogo',
      permissoes: [PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR, PERMISSOES.PRODUTOS_PRODUCAO_VISUALIZAR],
    },
    { chave: 'estoque', rotulo: 'Estoque', rota: '/catalogo/estoque', permissoes: [PERMISSOES.ESTOQUE_VISUALIZAR] },
    {
      chave: 'classificacoes',
      rotulo: 'Classificações',
      rota: '/catalogo/classificacoes',
      permissoes: [PERMISSOES.CATALOGO_PRODUTOS_VISUALIZAR, PERMISSOES.PRODUTOS_PRODUCAO_VISUALIZAR],
    },
  ],
  // Migration 0055 (frente Escala) -- mesmo padrão de 'pedidos': cada aba
  // pela sua própria permissão, independente uma da outra.
  funcionarios: [
    { chave: 'funcionarios', rotulo: 'Funcionários', rota: '/funcionarios', permissoes: [PERMISSOES.FUNCIONARIOS_VISUALIZAR] },
    { chave: 'escala', rotulo: 'Escala', rota: '/funcionarios/escala', permissoes: [PERMISSOES.ESCALA_VISUALIZAR] },
    // Migration 0078 -- Cartão-Ponto logo depois da Escala (o previsto que
    // ele lê).
    { chave: 'ponto', rotulo: 'Cartão-Ponto', rota: '/funcionarios/ponto', permissoes: [PERMISSOES.FOLHA_PONTO_VISUALIZAR] },
    // Migration 0061 -- Calendário (rota raiz) e Cadastro
    // (/funcionarios/tarefas/cadastro) vivem sob esta mesma aba.
    { chave: 'tarefas', rotulo: 'Tarefas', rota: '/funcionarios/tarefas', permissoes: [PERMISSOES.TAREFAS_VISUALIZAR] },
    // Migrations 0065/0066 -- A Pagar/Pagos/Configurações vivem como
    // "visões" dentro desta mesma rota (mesmo padrão de Escala
    // Semanal/Mensal/Cobertura), não sub-rotas separadas.
    { chave: 'pagamentos', rotulo: 'Pagamentos', rota: '/funcionarios/pagamentos', permissoes: [PERMISSOES.FOLHA_PAGAMENTOS_VISUALIZAR] },
    // Migration 0077 -- Documentos e Modelos são visões (rotas) dentro da
    // aba. Entra quem vê documentos, emite ou administra modelos; a rota
    // de entrada é Documentos, que manda para Modelos quem não vê
    // documentos (pages/funcionarios/comunicacao/index.js).
    {
      chave: 'comunicacao',
      rotulo: 'Comunicação',
      rota: '/funcionarios/comunicacao',
      permissoes: [PERMISSOES.FOLHA_DOCUMENTOS_VISUALIZAR, PERMISSOES.FOLHA_DOCUMENTOS_EMITIR, PERMISSOES.FOLHA_DOCUMENTOS_MODELOS],
    },
  ],
  // Migration 0071 -- Encomendas vive dentro de Clientes, cada aba pela sua
  // própria permissão.
  clientes: [
    { chave: 'clientes', rotulo: 'Clientes', rota: '/clientes', permissoes: [PERMISSOES.CLIENTES_VISUALIZAR] },
    { chave: 'encomendas', rotulo: 'Encomendas', rota: '/clientes/encomendas', permissoes: [PERMISSOES.ENCOMENDAS_VISUALIZAR] },
  ],
  // Migration 0073 -- A Pagar/Pagas/Compras sem lançamento são visões da
  // mesma rota (padrão de Folha > Pagamentos), não sub-rotas.
  financeiro: [
    { chave: 'contas-pagar', rotulo: 'Contas a Pagar', rota: '/financeiro/contas-pagar', permissoes: [PERMISSOES.CONTAS_PAGAR_VISUALIZAR] },
  ],
};

// Sub-rotas (abas) de um módulo que o usuário pode abrir -- mesma regra das
// navegações internas antigas: cada aba pela SUA permissão (qualquer uma das
// listadas), independente de o módulo pai aparecer ou não no menu.
export function subitensDoModulo(chave, permissoes) {
  return (SUBITENS[chave] || []).filter((sub) => sub.permissoes.some((codigo) => hasPermissao(permissoes, codigo)));
}

function resolverModulo(definicao, permissoes) {
  const modulo = MODULOS[definicao.chave];
  if (!modulo || !moduloVisivel(permissoes, modulo)) return null;

  const subitens = subitensDoModulo(definicao.chave, permissoes);

  return { ...definicao, rota: modulo.rota, href: definicao.rotaInicial || entradaDoModulo(modulo.rota, definicao.chave, subitens), subitens };
}

// Entrada do módulo pelo menu (sidebar, bottom nav, "Mais"). A rota-base do
// módulo costuma ser TAMBÉM uma aba com permissão própria (ex.: /funcionarios
// = aba Funcionários, exige funcionarios.visualizar). Quem vê o módulo só
// por OUTRA aba (ex.: só escala.visualizar) cairia em "Acesso negado" ao
// tocar no módulo -- e no mobile não há outro caminho até a aba. Regra:
// se a rota-base é uma aba que o usuário NÃO pode abrir, entra pela 1ª aba
// que ele pode. Não concede nada: só escolhe entre rotas já liberadas (cada
// página continua protegida pelo próprio RequireAuth + RLS). Quem pode abrir
// a rota-base, ou módulo sem abas, mantém exatamente o comportamento antigo.
function entradaDoModulo(rotaBase, chave, subitensPermitidos) {
  const baseEhAba = (SUBITENS[chave] || []).some((sub) => sub.rota === rotaBase);
  if (!baseEhAba) return rotaBase;
  if (subitensPermitidos.some((sub) => sub.rota === rotaBase)) return rotaBase;
  return subitensPermitidos[0]?.rota || rotaBase;
}

// Tudo que o shell precisa saber sobre o que o usuário pode ver.
// perfilUsuario (opcional): só decide itens exclusivos por perfil (Importações
// G3); sem ele o resultado é exatamente o de antes.
export function navegacaoDoUsuario(permissoes, perfilUsuario = null) {
  const principais = MODULOS_PRINCIPAIS.map((d) => resolverModulo(d, permissoes)).filter(Boolean);
  const admin = [resolverModulo(MODULO_ADMIN, permissoes)].filter(Boolean);
  if (isAdmin(perfilUsuario)) admin.push(ITEM_BI_GERENCIAL, ITEM_IMPORTACOES_G3);
  const perfil = resolverModulo(MODULO_PERFIL, permissoes);
  return { principais, admin, perfil };
}

// Acesso rápido do Dashboard: os módulos principais que a navegação mostra
// ao usuário (menos o próprio Dashboard) + o BI Gerencial IMEDIATAMENTE APÓS
// Financeiro (sem Financeiro visível, no fim) -- só quando a MESMA regra do
// menu lateral o libera (proprietario_admin ativo). Nenhum outro item
// administrativo entra.
export function atalhosDashboard(permissoes, perfilUsuario = null) {
  const { principais, admin } = navegacaoDoUsuario(permissoes, perfilUsuario);
  const atalhos = principais.filter((m) => m.chave !== 'dashboard');
  const bi = admin.find((m) => m.chave === ITEM_BI_GERENCIAL.chave);
  if (!bi) return atalhos;
  const posFinanceiro = atalhos.findIndex((m) => m.chave === 'financeiro');
  const pos = posFinanceiro >= 0 ? posFinanceiro + 1 : atalhos.length;
  return [...atalhos.slice(0, pos), bi, ...atalhos.slice(pos)];
}

// Bottom navigation: até 4 destinos diretos (por prioridade) + "Mais".
// "Mais" recebe o restante dos módulos principais (na ordem do menu), o
// grupo administrativo e o perfil -- o que o usuário não pode ver simplesmente
// não entra em lugar nenhum.
export const MAX_DESTINOS_DIRETOS_MOBILE = 4;

export function destinosMobile(permissoes, perfilUsuario = null) {
  const { principais, admin, perfil } = navegacaoDoUsuario(permissoes, perfilUsuario);

  const diretos = [...principais]
    .sort((a, b) => a.prioridadeMobile - b.prioridadeMobile)
    .slice(0, MAX_DESTINOS_DIRETOS_MOBILE);
  const chavesDiretas = new Set(diretos.map((d) => d.chave));

  return {
    diretos,
    maisModulos: principais.filter((m) => !chavesDiretas.has(m.chave)),
    maisAdmin: admin,
    maisPerfil: perfil,
  };
}

// Telas navegáveis (Favoritos, migration 0075): cada ROTA estável que o
// menu já oferece -- as abas reais de um módulo (Produção > Hoje, Pedidos >
// Resumo...) ou o próprio módulo quando ele não tem abas (Fornecedores,
// Catálogo, Agenda, Usuários). Fora de propósito: Dashboard (é onde os
// favoritos aparecem) e Meu perfil (menu do usuário). A chave é estável e
// independe da URL ("pedidos.resumo"); rota, rótulo, ícone e permissão vêm
// SEMPRE da configuração atual -- nada disso é gravado no banco.
// podeAcessar(permissoes) usa a MESMA regra do menu (aba: qualquer uma das
// permissões da aba; módulo sem abas: moduloVisivel).
export function telasNavegaveis() {
  const telas = [];
  for (const definicao of [...MODULOS_PRINCIPAIS, MODULO_ADMIN]) {
    if (definicao.chave === 'dashboard') continue;
    const modulo = MODULOS[definicao.chave];
    if (!modulo) continue;
    const abas = SUBITENS[definicao.chave] || [];
    if (abas.length === 0) {
      telas.push({
        chave: definicao.chave,
        rota: modulo.rota,
        rotulo: definicao.rotulo,
        modulo: definicao.rotulo,
        icone: definicao.icone,
        podeAcessar: (permissoes) => moduloVisivel(permissoes, modulo),
      });
      continue;
    }
    for (const aba of abas) {
      telas.push({
        chave: aba.chaveFavorito || `${definicao.chave}.${aba.chave}`,
        rota: aba.rota,
        rotulo: aba.rotulo === definicao.rotulo ? aba.rotulo : `${definicao.rotulo} › ${aba.rotulo}`,
        modulo: definicao.rotulo,
        icone: definicao.icone,
        podeAcessar: (permissoes) => aba.permissoes.some((codigo) => hasPermissao(permissoes, codigo)),
      });
    }
  }
  return telas;
}

// Módulo ativo: a rota do módulo ou qualquer sub-rota dela (ex.: /producao/
// historico, /catalogo/123). O Dashboard só ativa em /dashboard.
export function moduloEstaAtivo(pathname, rota) {
  return pathname === rota || pathname.startsWith(`${rota}/`);
}

// Subitem ativo: correspondência EXATA -- /producao e /pedidos são também a
// raiz do módulo, então prefixo marcaria "Hoje"/"Pedidos" em todas as abas.
export function subitemEstaAtivo(pathname, rota) {
  return pathname === rota;
}
