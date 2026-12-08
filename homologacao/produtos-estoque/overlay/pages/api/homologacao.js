import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// HOMOLOGAÇÃO LOCAL -- frente Produtos/Estoque/Compras. "Supabase" falso da
// CÓPIA temporária: banco PGlite EM MEMÓRIA (no processo do next dev),
// carregado do retrato montado por homologacao/produtos-estoque/montar-banco.mjs
// (TODAS as migrations reais 0001..0086 + dados fictícios). Nada sai da
// máquina. Emula o subconjunto do PostgREST que o sistema usa: select com
// recursos embutidos (rel(...), rel!inner(...), alias:col), filtros,
// ordenação, paginação, contagem, insert/update/upsert/delete e RPCs. TUDO
// roda como o papel `authenticated` com o usuário escolhido -- as mesmas
// RLS, grants, gatilhos e guardas da produção.

const raiz = process.cwd();
const RETRATO = path.join(raiz, 'homologacao', 'produtos-estoque', 'banco.retrato');

async function criarBanco() {
  const modulo = pathToFileURL(path.join(raiz, 'node_modules', '@electric-sql', 'pglite', 'dist', 'index.js')).href;
  const importar = new Function('m', 'return import(m)');
  const { PGlite } = await importar(modulo);
  const db = new PGlite({ loadDataDir: new Blob([readFileSync(RETRATO)]) });
  await db.waitReady;
  return db;
}

function banco({ recriar = false } = {}) {
  if (recriar || !globalThis.__bancoHomologacaoProdutos) {
    globalThis.__bancoHomologacaoProdutos = criarBanco();
    globalThis.__metaHomologacaoProdutos = null;
  }
  return globalThis.__bancoHomologacaoProdutos;
}

let fila = Promise.resolve();
function emFila(fn) {
  const r = fila.then(fn, fn);
  fila = r.catch(() => {});
  return r;
}

const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(String(s))) throw new Error(`identificador inválido: ${s}`);
  return `"${s}"`;
};

async function comoUsuario(db, usuario, fn) {
  const uuid = usuario && /^[0-9a-f-]{36}$/i.test(usuario) ? usuario : '';
  await db.exec(`set role authenticated; select set_config('teste.uid', '${uuid}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('teste.uid', '', false);`);
  }
}

// ---------------------------------------------------------------- catálogo

async function meta(db) {
  if (globalThis.__metaHomologacaoProdutos) return globalThis.__metaHomologacaoProdutos;
  const fks = (
    await db.query(`
      select cl.relname as de, a.attname as col_de, clf.relname as para, af.attname as col_para, c.conname as nome
      from pg_constraint c
      join pg_class cl on cl.oid = c.conrelid join pg_namespace n on n.oid = cl.relnamespace
      join pg_class clf on clf.oid = c.confrelid join pg_namespace nf on nf.oid = clf.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute af on af.attrelid = c.confrelid and af.attnum = c.confkey[1]
      where c.contype = 'f' and n.nspname = 'public' and nf.nspname = 'public' and array_length(c.conkey, 1) = 1`)
  ).rows;
  const colunas = (
    await db.query(`select table_name as t, column_name as c, format_type(a.atttypid, a.atttypmod) as tipo
      from information_schema.columns ic
      join pg_class cl on cl.relname = ic.table_name join pg_namespace n on n.oid = cl.relnamespace and n.nspname = 'public'
      join pg_attribute a on a.attrelid = cl.oid and a.attname = ic.column_name
      where ic.table_schema = 'public'`)
  ).rows;
  const tipos = new Map();
  for (const r of colunas) {
    if (!tipos.has(r.t)) tipos.set(r.t, new Map());
    tipos.get(r.t).set(r.c, r.tipo);
  }
  const pks = (
    await db.query(`select cl.relname as t, array_agg(a.attname order by a.attnum) as cols
      from pg_constraint c join pg_class cl on cl.oid = c.conrelid join pg_namespace n on n.oid = cl.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
      where c.contype = 'p' and n.nspname = 'public' group by cl.relname`)
  ).rows;
  globalThis.__metaHomologacaoProdutos = { fks, tipos, pks: new Map(pks.map((p) => [p.t, p.cols])) };
  return globalThis.__metaHomologacaoProdutos;
}

// ---------------------------------------------------------------- select

function dividirTopo(texto, sep = ',') {
  const partes = [];
  let nivel = 0;
  let atual = '';
  for (const ch of texto) {
    if (ch === '(') nivel += 1;
    if (ch === ')') nivel -= 1;
    if (ch === sep && nivel === 0) {
      partes.push(atual);
      atual = '';
    } else atual += ch;
  }
  if (atual.trim()) partes.push(atual);
  return partes.map((p) => p.trim()).filter(Boolean);
}

function analisarSelect(texto) {
  return dividirTopo(String(texto || '*').replace(/\s+/g, ' ')).map((parte) => {
    const m = parte.match(/^(?:([a-z_][a-z0-9_]*):)?([a-z_][a-z0-9_]*)(?:!([a-z_][a-z0-9_]*))?\s*\((.*)\)$/i);
    if (m) {
      return { tipo: 'rel', alias: m[1] || m[2], rel: m[2], dica: m[3] || null, inner: m[3] === 'inner', itens: analisarSelect(m[4]) };
    }
    if (parte === '*') return { tipo: 'todas' };
    const c = parte.match(/^(?:([a-z_][a-z0-9_]*):)?([a-z_][a-z0-9_]*)(?:::[a-z0-9_ ]+)?$/i);
    if (!c) throw new Error(`select não suportado na homologação: ${parte}`);
    return { tipo: 'col', alias: c[1] || c[2], nome: c[2] };
  });
}

let contador = 0;
function relacao(m, base, rel, dica) {
  const candidatas = m.fks.filter((f) => (f.de === base && f.para === rel) || (f.de === rel && f.para === base));
  const escolhidas = dica && dica !== 'inner' ? candidatas.filter((f) => f.col_de === dica || f.nome === dica) : candidatas;
  const fk = escolhidas[0];
  if (!fk) throw new Error(`relação ${base} -> ${rel} não encontrada (homologação)`);
  return fk.de === base ? { tipo: 'muitosParaUm', de: fk.col_de, para: fk.col_para } : { tipo: 'umParaMuitos', de: fk.col_para, para: fk.col_de };
}

function sqlColunas(m, tabela, aliasTabela, itens) {
  const cols = [];
  for (const it of itens) {
    if (it.tipo === 'todas') cols.push(`${aliasTabela}.*`);
    else if (it.tipo === 'col') cols.push(`${aliasTabela}.${ident(it.nome)} as ${ident(it.alias)}`);
    else cols.push(`${sqlEmbutido(m, tabela, aliasTabela, it)} as ${ident(it.alias)}`);
  }
  return cols.join(', ') || `${aliasTabela}.*`;
}

function sqlEmbutido(m, base, aliasBase, it) {
  const r = relacao(m, base, it.rel, it.dica);
  contador += 1;
  const a = `e${contador}`;
  const juncao = r.tipo === 'muitosParaUm' ? `${a}.${ident(r.para)} = ${aliasBase}.${ident(r.de)}` : `${a}.${ident(r.para)} = ${aliasBase}.${ident(r.de)}`;
  const interno = `select ${sqlColunas(m, it.rel, a, it.itens)} from public.${ident(it.rel)} ${a} where ${juncao}`;
  return r.tipo === 'muitosParaUm'
    ? `(select to_jsonb(x) from (${interno} limit 1) x)`
    : `coalesce((select jsonb_agg(to_jsonb(x)) from (${interno}) x), '[]'::jsonb)`;
}

const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' };

function condicao(m, tabela, aliasTabela, coluna, op, valor, params) {
  // coluna de recurso embutido (rel.col): vira EXISTS na relação.
  if (coluna.includes('.')) {
    const [rel, col] = coluna.split('.');
    const r = relacao(m, tabela, rel, null);
    contador += 1;
    const a = `f${contador}`;
    const juncao = `${a}.${ident(r.para)} = ${aliasTabela}.${ident(r.de)}`;
    return `exists (select 1 from public.${ident(rel)} ${a} where ${juncao} and ${condicao(m, rel, a, col, op, valor, params)})`;
  }
  const c = `${aliasTabela}.${ident(coluna)}`;
  if (op === 'is') return `${c} is ${valor === null || valor === 'null' ? 'null' : valor === true || valor === 'true' ? 'true' : 'false'}`;
  if (op === 'in') {
    params.push(Array.isArray(valor) ? valor : []);
    return `${c}::text = any($${params.length}::text[])`;
  }
  if (op === 'cs') {
    params.push(JSON.stringify(valor));
    return `to_jsonb(${c}) @> $${params.length}::jsonb`;
  }
  if (OPS[op]) {
    params.push(valor === null || valor === undefined ? null : typeof valor === 'object' ? JSON.stringify(valor) : String(valor));
    return `${c}::text ${OPS[op]} $${params.length}::text` + (['gt', 'gte', 'lt', 'lte'].includes(op) ? '' : '');
  }
  throw new Error(`operador não suportado na homologação: ${op}`);
}

// Comparações de ordem (gt/gte/lt/lte) com o tipo real da coluna, não texto.
function condicaoTipada(m, tabela, aliasTabela, coluna, op, valor, params) {
  if (['gt', 'gte', 'lt', 'lte', 'eq', 'neq'].includes(op) && !coluna.includes('.')) {
    const tipo = m.tipos.get(tabela)?.get(coluna);
    if (tipo) {
      params.push(valor === null || valor === undefined ? null : typeof valor === 'object' ? JSON.stringify(valor) : String(valor));
      return `${aliasTabela}.${ident(coluna)} ${OPS[op]} $${params.length}::${tipo}`;
    }
  }
  return condicao(m, tabela, aliasTabela, coluna, op, valor, params);
}

function valorOr(v) {
  if (v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v.replace(/^"(.*)"$/, '$1');
}

function condicaoOr(m, tabela, aliasTabela, expr, params) {
  const partes = dividirTopo(expr).map((p) => {
    const mm = p.match(/^([a-z_][a-z0-9_.]*)\.(not\.)?([a-z]+)\.(.*)$/i);
    if (!mm) throw new Error(`or() não suportado na homologação: ${p}`);
    const [, col, neg, op, bruto] = mm;
    let valor = bruto;
    if (op === 'in') valor = bruto.replace(/^\(|\)$/g, '').split(',').map((x) => valorOr(x.trim()));
    else valor = valorOr(bruto.replace(/\*/g, '%'));
    const c = condicaoTipada(m, tabela, aliasTabela, col, op, valor, params);
    return neg ? `not (${c})` : c;
  });
  return `(${partes.join(' or ')})`;
}

function montarFiltros(m, tabela, aliasTabela, ops, params) {
  const filtros = [];
  for (const [op, a, b, c] of ops) {
    if (OPS[op]) filtros.push(condicaoTipada(m, tabela, aliasTabela, a, op, b, params));
    else if (op === 'in') filtros.push(condicao(m, tabela, aliasTabela, a, 'in', b, params));
    else if (op === 'is') filtros.push(condicao(m, tabela, aliasTabela, a, 'is', b, params));
    else if (op === 'contains') filtros.push(condicao(m, tabela, aliasTabela, a, 'cs', b, params));
    else if (op === 'match') for (const [k, v] of Object.entries(a || {})) filtros.push(condicaoTipada(m, tabela, aliasTabela, k, 'eq', v, params));
    else if (op === 'not') filtros.push(`not (${b === 'in' ? condicao(m, tabela, aliasTabela, a, 'in', String(c).replace(/^\(|\)$/g, '').split(','), params) : condicaoTipada(m, tabela, aliasTabela, a, b, c, params)})`);
    else if (op === 'or') filtros.push(condicaoOr(m, tabela, aliasTabela, a, params));
    else if (op === 'filter') filtros.push(condicaoTipada(m, tabela, aliasTabela, a, b, c, params));
  }
  return filtros;
}

function filtrosInner(m, tabela, aliasTabela, itens) {
  const f = [];
  for (const it of itens) {
    if (it.tipo !== 'rel' || !it.inner) continue;
    const r = relacao(m, tabela, it.rel, it.dica);
    contador += 1;
    const a = `i${contador}`;
    f.push(`exists (select 1 from public.${ident(it.rel)} ${a} where ${a}.${ident(r.para)} = ${aliasTabela}.${ident(r.de)})`);
  }
  return f;
}

const erro = (e) => ({ data: null, error: { message: e.message, code: e.code, details: e.detail || null } });
const MUTACOES = new Set(['insert', 'update', 'upsert', 'delete']);

async function tabela(db, usuario, nome, ops) {
  const m = await meta(db);
  ident(nome);
  const mut = ops.find(([op]) => MUTACOES.has(op));
  const sel = ops.find(([op]) => op === 'select');
  const um = ops.some(([op]) => op === 'single' || op === 'maybeSingle');
  const opcoesSelect = sel?.[2] || {};
  const params = [];
  const itens = analisarSelect(sel?.[1] || '*');

  if (mut) return mutacao(db, usuario, m, nome, ops, mut, sel, itens, um);

  const filtros = [...montarFiltros(m, nome, 't', ops, params), ...filtrosInner(m, nome, 't', itens)];
  const ordem = ops
    .filter(([op, , o]) => op === 'order' && !o?.foreignTable && !o?.referencedTable)
    .map(([, c, o]) => `t.${ident(c)} ${o?.ascending === false ? 'desc' : 'asc'}${o?.nullsFirst === true ? ' nulls first' : o?.nullsFirst === false ? ' nulls last' : ''}`);
  let limite = null;
  let deslocamento = 0;
  for (const [op, a, b] of ops) {
    if (op === 'limit') limite = Number(a);
    if (op === 'range') {
      deslocamento = Number(a) || 0;
      limite = Number(b) - Number(a) + 1;
    }
  }
  const where = filtros.length ? ` where ${filtros.join(' and ')}` : '';
  const base = `from public.${ident(nome)} t${where}`;
  try {
    return await comoUsuario(db, usuario, async () => {
      let count = null;
      if (opcoesSelect.count) count = Number((await db.query(`select count(*)::int as n ${base}`, params)).rows[0].n);
      if (opcoesSelect.head) return { data: null, error: null, count };
      const sql = `select to_jsonb(x) as j from (select ${sqlColunas(m, nome, 't', itens)} ${base}${ordem.length ? ` order by ${ordem.join(', ')}` : ''}${limite ? ` limit ${limite}` : ''}${deslocamento ? ` offset ${deslocamento}` : ''}) x`;
      const r = await db.query(sql, params);
      const linhas = r.rows.map((l) => l.j);
      if (um) {
        const single = ops.some(([op]) => op === 'single');
        if (single && linhas.length !== 1) return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }, count };
        return { data: linhas[0] || null, error: null, count };
      }
      return { data: linhas, error: null, count };
    });
  } catch (e) {
    return erro(e);
  }
}

async function mutacao(db, usuario, m, nome, ops, mut, sel, itens, um) {
  const tipos = m.tipos.get(nome) || new Map();
  const tipo = (c) => {
    if (!tipos.has(c)) throw new Error(`coluna ${c} não existe em ${nome}`);
    return tipos.get(c);
  };
  const params = [];
  const val = (v, c) => {
    params.push(v === null || v === undefined ? null : Array.isArray(v) && tipo(c).endsWith('[]') ? `{${v.map((x) => (x === null ? 'NULL' : `"${String(x).replace(/"/g, '\\"')}"`)).join(',')}}` : typeof v === 'object' ? JSON.stringify(v) : String(v));
    return `$${params.length}::${tipo(c)}`;
  };
  let sql;
  const [op, dados, opcoes] = mut;
  if (op === 'insert' || op === 'upsert') {
    const linhas = Array.isArray(dados) ? dados : [dados];
    const cols = Array.from(new Set(linhas.flatMap((l) => Object.keys(l))));
    const valores = linhas.map((l) => `(${cols.map((c) => (Object.prototype.hasOwnProperty.call(l, c) ? val(l[c], c) : 'default')).join(', ')})`).join(', ');
    sql = `insert into public.${ident(nome)} (${cols.map(ident).join(', ')}) values ${valores}`;
    if (op === 'upsert') {
      const alvo = opcoes?.onConflict ? opcoes.onConflict.split(',').map((x) => x.trim()) : m.pks.get(nome) || ['id'];
      const sets = cols.filter((c) => !alvo.includes(c)).map((c) => `${ident(c)} = excluded.${ident(c)}`);
      sql += ` on conflict (${alvo.map(ident).join(', ')}) do ${opcoes?.ignoreDuplicates || sets.length === 0 ? 'nothing' : `update set ${sets.join(', ')}`}`;
    }
  } else if (op === 'update') {
    const sets = Object.entries(dados || {}).map(([c, v]) => `${ident(c)} = ${val(v, c)}`);
    const filtros = montarFiltros(m, nome, 't', ops, params);
    sql = `update public.${ident(nome)} t set ${sets.join(', ')}${filtros.length ? ` where ${filtros.join(' and ')}` : ''}`;
  } else {
    const filtros = montarFiltros(m, nome, 't', ops, params);
    sql = `delete from public.${ident(nome)} t${filtros.length ? ` where ${filtros.join(' and ')}` : ''}`;
  }
  sql += ' returning *';
  try {
    return await comoUsuario(db, usuario, async () => {
      const r = await db.query(`with m as (${sql}) select to_jsonb(m) as j from m`, params);
      if (!sel) return { data: null, error: null };
      const linhas = r.rows.map((l) => l.j);
      return { data: um ? linhas[0] || null : linhas, error: null };
    });
  } catch (e) {
    return erro(e);
  }
}

// ---------------------------------------------------------------- rpc

const metaRpc = new Map();
async function metaFuncao(db, nome, chaves) {
  const k = `${nome}:${chaves.join(',')}`;
  if (metaRpc.has(k)) return metaRpc.get(k);
  const r = await db.query(
    `select p.proretset as conjunto, p.proargnames as nomes, p.pronargs as n, format_type(p.prorettype, null) as retorno,
            array(select format_type(t, null) from unnest(p.proargtypes) t) as tipos
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = $1`,
    [nome]
  );
  const opcao = r.rows.find((f) => chaves.every((c) => (f.nomes || []).includes(c))) || r.rows[0];
  if (!opcao) return null;
  const tiposArg = {};
  (opcao.nomes || []).slice(0, opcao.n).forEach((n, i) => {
    tiposArg[n] = opcao.tipos[i];
  });
  const meta = { conjunto: opcao.conjunto, tipos: tiposArg, retorno: opcao.retorno };
  metaRpc.set(k, meta);
  return meta;
}

async function rpc(db, usuario, nome, args, ops = []) {
  const chaves = Object.keys(args || {});
  chaves.forEach(ident);
  const meta = await metaFuncao(db, nome, chaves);
  if (!meta) return { data: null, error: { code: 'PGRST202', message: `função ${nome} não encontrada` } };
  const params = chaves.map((k) => {
    const v = args[k];
    const t = meta.tipos[k] || 'text';
    if (v === null || v === undefined) return null;
    if (Array.isArray(v) && t.endsWith('[]')) return `{${v.map((x) => `"${String(x).replace(/"/g, '\\"')}"`).join(',')}}`;
    if (typeof v === 'object') return JSON.stringify(v);
    return v;
  });
  const lista = chaves.map((k, i) => `${ident(k)} => $${i + 1}::${meta.tipos[k] || 'text'}`).join(', ');
  const sql = meta.conjunto
    ? `select to_jsonb(r) as r from public.${ident(nome)}(${lista}) r`
    : meta.retorno === 'void'
    ? `select public.${ident(nome)}(${lista}) is null as r`
    : `select to_jsonb(public.${ident(nome)}(${lista})) as r`;
  try {
    const resultado = await comoUsuario(db, usuario, () => db.query(sql, params));
    if (meta.retorno === 'void') return { data: null, error: null };
    const valores = resultado.rows.map((l) => l.r);
    const um = ops.some(([op]) => op === 'single' || op === 'maybeSingle');
    if (meta.conjunto) return { data: um ? valores[0] || null : valores, error: null };
    return { data: valores[0] ?? null, error: null };
  } catch (e) {
    return erro(e);
  }
}

export const config = { api: { bodyParser: { sizeLimit: '8mb' }, responseLimit: false } };

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'use POST' });
    return;
  }
  const { tipo, usuario, nome, args, tabela: nomeTabela, ops } = req.body || {};
  try {
    if (tipo === 'recriar') {
      await emFila(() => banco({ recriar: true }));
      res.json({ data: true, error: null });
      return;
    }
    const db = await banco();
    const resultado = await emFila(() => (tipo === 'rpc' ? rpc(db, usuario, nome, args, ops || []) : tabela(db, usuario, nomeTabela, ops || [])));
    if (process.env.HOMOLOGACAO_LOG && resultado?.error) console.log(`[homologação] ${tipo} ${nome || nomeTabela}:`, resultado.error.message);
    res.json(resultado);
  } catch (e) {
    res.json(erro(e));
  }
}
