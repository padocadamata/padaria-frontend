#!/usr/bin/env node
// HOMOLOGAÇÃO LOCAL -- Ciclo 1 (PRD-05 central da tela Hoje e PRO-05 edição
// em lote de Produtos). Prepara uma CÓPIA TEMPORÁRIA do sistema que roda as
// telas reais contra um banco PGlite em memória (TODAS as migrations reais
// até a 0089 + dados fictícios), com gravação (RLS/gatilhos/RPCs reais).
// Nenhuma conexão com o Supabase. O repositório de origem NÃO é alterado.
//
// Reaproveita o overlay da homologação do ciclo 0
// (homologacao/produtos-estoque/overlay: cliente Supabase falso + emulador
// PostgREST), só trocando o retrato do banco e os usuários fictícios.
//
//   node homologacao/operacoes-producao/preparar.mjs [pasta-destino] [--iniciar] [--porta=3921] [--node-modules=<pasta>]
//
// Depois: abrir http://localhost:3921/homologacao.

import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSAO_PGLITE = '0.5.17';
const aqui = path.dirname(fileURLToPath(import.meta.url));
const origem = path.resolve(aqui, '..', '..');
const args = process.argv.slice(2);
const destino = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(os.tmpdir(), 'padoca-homologacao-ciclo1'));
const porta = (args.find((a) => a.startsWith('--porta=')) || '--porta=3921').split('=')[1];
const modulosExternos = (args.find((a) => a.startsWith('--node-modules=')) || '').split('=').slice(1).join('=');

function falhar(msg) {
  console.error(`\n[homologação] ${msg}`);
  process.exit(1);
}

if (destino === origem || destino.startsWith(origem + path.sep)) falhar('o destino precisa ficar FORA do repositório.');
for (const necessario of ['supabase/migrations/0087_operacoes_producao_produtos_lote.sql', 'homologacao/produtos-estoque/overlay/pages/api/homologacao.js', 'vendor/xlsx-0.20.3.tgz']) {
  if (!existsSync(path.join(origem, necessario))) falhar(`arquivo esperado não encontrado na origem: ${necessario}`);
}

console.log(`[homologação] origem:  ${origem}`);
console.log(`[homologação] destino: ${destino}`);
mkdirSync(destino, { recursive: true });

const ignorar = new Set(['node_modules', '.next', '.git', '.claude', '.vercel']);
cpSync(origem, destino, {
  recursive: true,
  force: true,
  filter: (fonte) => {
    const rel = path.relative(origem, fonte);
    if (!rel) return true;
    const partes = rel.split(path.sep);
    if (partes.some((p) => ignorar.has(p))) return false;
    if (partes.length === 1 && (/^\.env/.test(partes[0]) || /\.sql$/i.test(partes[0]))) return false;
    return true;
  },
});

// Overlay do ciclo 0, com o retrato e os usuários desta frente.
cpSync(path.join(origem, 'homologacao', 'produtos-estoque', 'overlay'), destino, { recursive: true, force: true });
const api = path.join(destino, 'pages', 'api', 'homologacao.js');
writeFileSync(api, readFileSync(api, 'utf8').replace("'homologacao', 'produtos-estoque', 'banco.retrato'", "'homologacao', 'operacoes-producao', 'banco.retrato'"));
const cliente = path.join(destino, 'lib', 'supabase', 'client.js');
const textoCliente = readFileSync(cliente, 'utf8');
const inicio = textoCliente.indexOf('export const USUARIOS_HOMOLOGACAO = [');
const fim = textoCliente.indexOf('];', inicio) + 2;
if (inicio < 0) falhar('overlay mudou: lista de usuários não encontrada.');
writeFileSync(cliente, textoCliente.slice(0, inicio) + `export const USUARIOS_HOMOLOGACAO = [
  { id: '00000000-0000-0000-0000-00000000000d', nome: 'Produção Teste', descricao: 'perfil operacional (a funcionária): central da tela Hoje com todas as permissões de Produção', entrada: '/producao' },
  { id: '00000000-0000-0000-0000-00000000000a', nome: 'Admin Teste', descricao: 'proprietario_admin: tela Hoje e edição em lote de Produtos (todos os campos)', entrada: '/catalogo' },
  { id: '00000000-0000-0000-0000-00000000000e', nome: 'Produção Limitada', descricao: 'operacional SEM producao_expositores.operar e SEM producao.cancelar: confere os bloqueios de permissão', entrada: '/producao' },
  { id: '00000000-0000-0000-0000-00000000000f', nome: 'Produção sem Ver Expositor', descricao: 'operacional SEM producao_expositores.visualizar (0088): confere o aviso de permissão no Detalhes (expor e sobras por entrada)', entrada: '/producao' },
  { id: '00000000-0000-0000-0000-00000000000c', nome: 'Gestão Teste', descricao: 'perfil gestao: Produtos sem edição em lote de Produção/Estoque; sem a tela Hoje', entrada: '/catalogo' },
];` + textoCliente.slice(fim));
const painel = path.join(destino, 'pages', 'homologacao.js');
writeFileSync(painel, readFileSync(painel, 'utf8').replace('Homologação local — Produtos, Estoque e Compras', 'Homologação local — Ciclo 1 (tela Hoje e Produtos em lote)').replace('até a 0086', 'até a 0089'));
writeFileSync(path.join(destino, 'iniciar-homologacao.cmd'), readFileSync(path.join(destino, 'iniciar-homologacao.cmd'), 'utf8').replace(/3920/g, porta).replace('Produtos/Estoque/Compras', 'Ciclo 1'));

const caminhoApp = path.join(destino, 'pages', '_app.js');
const app = readFileSync(caminhoApp, 'utf8');
const alvo = '<Component {...pageProps} />';
if (!app.includes(alvo)) falhar('pages/_app.js mudou: não encontrei onde inserir a faixa de homologação.');
if (!app.includes('HOMOLOGAÇÃO LOCAL')) {
  const faixa = '<div style={{ position: \'fixed\', top: 0, left: 0, right: 0, zIndex: 99999, background: \'#b45309\', color: \'#fff\', font: \'600 12px system-ui, sans-serif\', textAlign: \'center\', padding: \'2px 8px\', pointerEvents: \'none\' }}>HOMOLOGAÇÃO LOCAL — dados fictícios, sem conexão com o Supabase</div>';
  writeFileSync(caminhoApp, app.replace(alvo, `<>${faixa}${alvo}</>`));
}
writeFileSync(path.join(destino, '.env.local'), 'NEXT_PUBLIC_SUPABASE_URL=https://homologacao.invalid\nNEXT_PUBLIC_SUPABASE_KEY=homologacao-sem-chave\n');

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
function rodar(cmd, lista) {
  const r = spawnSync(cmd, lista, { cwd: destino, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) falhar(`falhou: ${cmd} ${lista.join(' ')}`);
}
if (modulosExternos && !existsSync(path.join(destino, 'node_modules'))) {
  if (!existsSync(path.join(modulosExternos, 'next', 'package.json'))) falhar(`--node-modules sem next instalado: ${modulosExternos}`);
  symlinkSync(modulosExternos, path.join(destino, 'node_modules'), 'junction');
}
if (!existsSync(path.join(destino, 'node_modules', 'next', 'package.json'))) {
  console.log('[homologação] instalando dependências na cópia (pode levar alguns minutos)…');
  rodar(npm, ['install', '--no-audit', '--no-fund']);
}
if (!existsSync(path.join(destino, 'node_modules', '@electric-sql', 'pglite', 'package.json'))) {
  rodar(npm, ['install', '--no-save', '--no-audit', '--no-fund', `@electric-sql/pglite@${VERSAO_PGLITE}`]);
}

rodar('node', [path.join('homologacao', 'operacoes-producao', 'montar-banco.mjs')]);

console.log('\n[homologação] pronto.');
console.log(`  Iniciar:  dois cliques em "${path.join(destino, 'iniciar-homologacao.cmd')}" (ou: cd "${destino}" && npx next dev -p ${porta})`);
console.log(`  Abrir:    http://localhost:${porta}/homologacao\n`);

if (args.includes('--iniciar')) rodar(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['next', 'dev', '-p', porta]);
