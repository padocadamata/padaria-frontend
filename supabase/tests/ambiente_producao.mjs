// Ambiente de teste de Produção/Expositores/Produtos: PostgreSQL embutido
// (PGlite) com TODAS as migrations reais do repositório (inclusive as de
// Produção que o ambiente de Pedidos pula), sobre os mesmos stubs do
// Supabase de ambiente_pedidos.mjs. Mesma técnica da homologação local do
// ciclo 0 (homologacao/produtos-estoque/montar-banco.mjs): migrations que
// conferem contagens/nomes de DADOS reais (ex.: 0012 "Francês") abortariam
// num banco vazio -- só nelas as guardas viram aviso. Nenhuma regra de
// negócio é alterada. Nada aqui toca o Supabase real.
//
//   npm i --no-save @electric-sql/pglite

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const { PGlite } = await import('@electric-sql/pglite');

const aqui = dirname(fileURLToPath(import.meta.url));
const PASTA = join(aqui, '..', 'migrations');
const STUBS = readFileSync(join(aqui, 'ambiente_pedidos.mjs'), 'utf8').match(/const STUBS = `([\s\S]*?)`;/)[1];
const PULAR = new Set(['0002', '0005', '0006', '0008', '0009']);

export const ADMIN = '00000000-0000-0000-0000-00000000000a';
export const OPERACIONAL = '00000000-0000-0000-0000-00000000000d';
export const GESTAO = '00000000-0000-0000-0000-00000000000c';
export const LIMITADO = '00000000-0000-0000-0000-00000000000e'; // produção sem expositores/cancelar

const abertos = new Set();
export async function fecharBancos() {
  for (const db of abertos) {
    try {
      await db.close();
    } catch {
      // já fechado
    }
  }
  abertos.clear();
}

// "Hoje" controlável (só nos testes): producao_operacao_hoje() lê teste.hoje.
const HOJE_TESTE = `
  create or replace function public.producao_operacao_hoje() returns date language sql stable set search_path = '' as $$
    select coalesce(nullif(current_setting('teste.hoje', true), '')::date, (now() at time zone 'America/Sao_Paulo')::date)
  $$;
`;

async function montar({ ate = '9999' } = {}) {
  const db = new PGlite();
  abertos.add(db);
  await db.exec(STUBS);
  // Estruturas LEGADAS sem migration de criação (existem no banco real).
  await db.exec(`
    alter table public.receitas add column tipo varchar(50) check (tipo in ('doce','salgada')), add column grupo varchar(10),
      add column temp_forno_celsius integer, add column tempo_coccao_minutos integer,
      add column tempo_fermentacao_natural_horas numeric, add column tempo_fermentacao_climatica_horas numeric;
    create table public.cotacoes (id uuid primary key default gen_random_uuid(), produto_id uuid, fornecedor_id uuid, preco numeric, criado_em timestamptz default now());
  `);
  for (const arquivo of readdirSync(PASTA).filter((f) => f.endsWith('.sql')).sort()) {
    const prefixo = arquivo.split('_')[0];
    if (PULAR.has(prefixo) || prefixo > ate) continue;
    const sql = readFileSync(join(PASTA, arquivo), 'utf8');
    try {
      await db.exec(sql);
    } catch (erro) {
      // A migration desta frente (e posteriores) NUNCA tem guarda neutralizada.
      if (prefixo >= '0087') throw erro;
      await db.exec('rollback').catch(() => {});
      await db.exec(sql.replace(/raise exception/gi, 'raise notice'));
    }
  }
  if (ate >= '0087') await db.exec(HOJE_TESTE);
  await db.exec(`
    insert into auth.users (id, email) values ('${ADMIN}','a@t.invalid'),('${OPERACIONAL}','o@t.invalid'),('${GESTAO}','g@t.invalid'),('${LIMITADO}','l@t.invalid');
    insert into public.usuarios (id, nome, email, perfil, ativo) values
      ('${ADMIN}','ADMIN','a@t.invalid','proprietario_admin',true),
      ('${OPERACIONAL}','OPERACIONAL','o@t.invalid','operacional',true),
      ('${GESTAO}','GESTAO','g@t.invalid','gestao',true),
      ('${LIMITADO}','LIMITADO','l@t.invalid','operacional',true);
    insert into public.usuario_permissoes (usuario_id, permissao, efeito) values
      ('${LIMITADO}','producao_expositores.operar','nega'),('${LIMITADO}','producao.cancelar','nega');
  `);
  return db;
}

export async function como(db, uid, { hoje } = {}) {
  await db.query("select set_config('teste.uid', $1, false), set_config('teste.hoje', $2, false)", [uid ?? '', hoje ?? '']);
}

// Monta UMA vez por arquivo e devolve cópias isoladas.
export function fabricaDeBancos(opcoes) {
  let snapshot;
  return async () => {
    if (!snapshot) {
      const base = await montar(opcoes);
      snapshot = await base.dumpDataDir('none');
      await base.close();
      abertos.delete(base);
    }
    const db = new PGlite({ loadDataDir: snapshot });
    abertos.add(db);
    await db.waitReady;
    await como(db, ADMIN);
    return db;
  };
}

export async function valor(db, sql, params = []) {
  const r = await db.query(sql, params);
  return r.rows[0] ? Object.values(r.rows[0])[0] : undefined;
}
