// HOMOLOGAÇÃO LOCAL -- frente Produtos/Estoque/Compras. Substitui
// lib/supabase/client.js SÓ na cópia temporária criada por
// homologacao/produtos-estoque/preparar.mjs. NÃO existe conexão com o
// Supabase: login simulado (usuário escolhido em /homologacao) e todas as
// consultas/RPCs vão para /api/homologacao (PGlite em memória com TODAS as
// migrations reais até a 0086 e dados fictícios), com a mesma RLS.

const CHAVE_USUARIO = 'homologacao.usuario';
const CHAVE_SESSAO = 'homologacao.sessao';
export const USUARIOS_HOMOLOGACAO = [
  { id: '00000000-0000-0000-0000-00000000000a', nome: 'Admin Teste', descricao: 'proprietario_admin: acesso total (Produtos, Ficha, Estoque, Dashboard, Planejamento, regularização)', entrada: '/catalogo' },
  { id: '00000000-0000-0000-0000-00000000000c', nome: 'Gestão Teste', descricao: 'perfil gestao: Catálogo/Pedidos como hoje; sem Estoque e sem Dashboard (permissões novas só para admin)', entrada: '/catalogo' },
  { id: '00000000-0000-0000-0000-00000000000d', nome: 'Produção Teste', descricao: 'perfil operacional (só Produção): encontra e edita Fichas Técnicas em Produtos, sem preços, compras ou estoque', entrada: '/producao/produtos' },
  { id: '00000000-0000-0000-0000-00000000000e', nome: 'Conferente Teste', descricao: 'operacional + estoque.visualizar/conferir individuais: confere o estoque sem dados comerciais e sem configurar mínimos', entrada: '/catalogo/estoque' },
];

function usuarioAtual() {
  if (typeof window === 'undefined') return null;
  let id = null;
  try {
    id = window.localStorage.getItem(CHAVE_USUARIO);
  } catch {
    id = null;
  }
  if (id === 'sair') return null;
  const u = USUARIOS_HOMOLOGACAO.find((x) => x.id === id) || USUARIOS_HOMOLOGACAO[0];
  return { id: u.id, email: `${u.nome.replace(/\s+/g, '.').toLowerCase()}@homologacao.invalid`, user_metadata: { nome: u.nome } };
}

function novoUuid() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
  const h = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return `${h()}${h()}-${h()}-4${h().slice(1)}-a${h().slice(1)}-${h()}${h()}${h()}`;
}

function sessaoAtual() {
  try {
    let id = window.localStorage.getItem(CHAVE_SESSAO);
    if (!id) {
      id = novoUuid();
      window.localStorage.setItem(CHAVE_SESSAO, id);
    }
    return id;
  } catch {
    return null;
  }
}

function tokenFalso() {
  const sessao = sessaoAtual();
  if (!sessao) return 'homologacao';
  const b64 = (o) => window.btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ session_id: sessao, homologacao: true })}.homologacao`;
}

export function escolherUsuario(id) {
  window.localStorage.setItem(CHAVE_USUARIO, id);
  window.localStorage.setItem(CHAVE_SESSAO, novoUuid());
}

async function chamar(corpo) {
  try {
    const resposta = await fetch('/api/homologacao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...corpo, usuario: usuarioAtual()?.id || null }),
    });
    return await resposta.json();
  } catch (e) {
    return { data: null, error: { message: `homologação: ${e.message}` } };
  }
}

// Builder encadeável: registra as operações e executa no `await`.
function construtor(corpoBase) {
  const ops = [];
  const proxy = new Proxy({}, {
    get(_, prop) {
      if (prop === 'then') return (ok, falha) => chamar({ ...corpoBase, ops }).then(ok, falha);
      if (prop === 'catch') return (falha) => chamar({ ...corpoBase, ops }).catch(falha);
      return (...args) => {
        ops.push([prop, ...args]);
        return proxy;
      };
    },
  });
  return proxy;
}

let cliente;

export function createClient() {
  if (cliente) return cliente;
  const ouvintes = new Set();
  cliente = {
    auth: {
      getUser: async () => ({ data: { user: usuarioAtual() }, error: null }),
      getSession: async () => {
        const user = usuarioAtual();
        return { data: { session: user ? { user, access_token: tokenFalso() } : null }, error: null };
      },
      onAuthStateChange: (fn) => {
        ouvintes.add(fn);
        return { data: { subscription: { unsubscribe: () => ouvintes.delete(fn) } } };
      },
      signInWithPassword: async () => {
        escolherUsuario(USUARIOS_HOMOLOGACAO[0].id);
        return { data: { user: usuarioAtual() }, error: null };
      },
      signOut: async () => {
        window.localStorage.setItem(CHAVE_USUARIO, 'sair');
        ouvintes.forEach((fn) => fn('SIGNED_OUT', null));
        return { error: null };
      },
    },
    from: (tabela) => construtor({ tipo: 'tabela', tabela }),
    rpc: (nome, args = {}) => construtor({ tipo: 'rpc', nome, args }),
    channel: () => ({ on() { return this; }, subscribe() { return this; }, unsubscribe() {} }),
    removeChannel: () => {},
  };
  return cliente;
}
