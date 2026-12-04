// AUEBA — servidor do jogo. Única dependência: o pacote "pg" (banco PostgreSQL). Rode com "node server.js".
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  MAX_PLAYERS, ROUND_TIME, RESPAWN_TIME, SPAWN_PROTECT, PLAYER, WEAPONS, LOOK_RE, cleanUniform,
  DART_LIFE, stepDart, TEAM_PRESETS, EMPTY_ROOM_CLOSE, spawnSector, HEAL_AMOUNT, HEAL_RESPAWN,
  BAZOOKA, BAZOOKA_RESPAWN, BAZOOKA_FIRST, MAX_SALAS, MODOS, TEMPOS_SALA, normalizarSenhaSala, FALAS, MOTIVOS_DENUNCIA,
  usaMunicao, municaoInicial, MUNICAO_MAX_PENTES, CAIXA_VOLTA, TIRO_NA_CABECA, alturaDe,
} from './public/shared/game-data.js';
import { ClassicWorld, generateTerrain, setupSpots, mapFromWorld, worldFromMap } from './public/shared/world.js';
import { abrirBanco, migrar, carregarMapas, salvarMapa, apagarMapa, importarArquivosDeMapas } from './banco.js';
import { criarContas, SESSAO_COOKIE, SESSAO_DIAS, cookieSessao, hashToken } from './contas.js';
import { criarConvites } from './convites.js';
import { criarRanking } from './ranking.js';
import { gerarSenhaSala, criarSalasDb } from './salas.js';
import { apelidoProibido } from './filtro.js';
import { criarModeracao } from './moderacao.js';
import { criarRobo, iaRobos, QUANTIDADES_ROBOS, DIFICULDADES, ROBO_VOLTA } from './robos.js';
import { criarInvasao, zerarInvasao, passoInvasao, acertarBilus, explosaoNosBilus, golpeNosBilus, estadoBilus, MAPA_BILUS } from './invasao.js';
import { configuracaoSmtp, enviarEmail } from './email.js';
import { criarVisitantes, sortearNomes, cookieVisitante, VISITANTE_COOKIE, SALA_TESTE, SALA_TESTE_LIGADA } from './visitantes.js';

const PORT = Number(process.env.PORT || process.argv[2] || 3000);
const HOST = process.env.HOST || '0.0.0.0'; // no servidor online: 127.0.0.1 (o nginx fica na frente)
const BASE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(BASE, 'public');
const MAPS_DIR = path.join(BASE, 'mapas');
const TICK = 1 / 30;

// ---------------- Banco de dados ----------------
let db;
try {
  db = abrirBanco();
  await migrar(db, log);
} catch (e) {
  console.error('\nNão foi possível usar o banco de dados: ' + e.message + '\n');
  process.exit(1);
}

const contas = criarContas(db);
const convites = criarConvites(db);
const ranking = criarRanking(db);
const salasDb = criarSalasDb(db);
const moderacao = criarModeracao(db);
await salasDb.fecharTodasAbertas();
await salasDb.fecharTudoAberto();
const visitantes = criarVisitantes();
const SMTP = configuracaoSmtp();

// ---------------- Mapas ----------------
// A fonte dos mapas é o banco (tabela mapas). Ao ligar, o servidor guarda uma cópia de todos na memória
// (são poucos e pequenos), para abrir salas sem esperar o banco. A pasta mapas/ só serve para importar.
const mapIndex = new Map();   // id -> { id, name, sx, sy, sz, sea, data, updated }
const worldCache = new Map(); // chave -> { key, world, gz, name }
const classic = { key: 'classic', world: new ClassicWorld(), name: 'Arena clássica', gz: null };
const slug = v => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .trim().replace(/\s+/g, '-').replace(/[^a-z0-9\-_]/g, '').slice(0, 40);

async function loadMaps() {
  mapIndex.clear();
  for (const m of await carregarMapas(db)) mapIndex.set(m.id, m);
}
async function saveMap(id, m) {
  const salvo = await salvarMapa(db, id, m);
  mapIndex.set(id, salvo);
  return salvo;
}
function getWorld(id) {
  if (!id || id === 'classic') return classic;
  const m = mapIndex.get(id);
  if (!m) return classic;
  const key = `${id}@${m.updated}`;
  if (worldCache.has(key)) return worldCache.get(key);
  const world = setupSpots(worldFromMap(m), m.updated % 100000);
  const gz = zlib.gzipSync(JSON.stringify({ sx: m.sx, sy: m.sy, sz: m.sz, sea: m.sea, data: m.data }));
  const entry = { key, world, gz, name: m.name };
  worldCache.set(key, entry);
  return entry;
}
try {
  await importarArquivosDeMapas(db, MAPS_DIR, log);
  await loadMaps();
  if (![...mapIndex.keys()].some(id => id !== 'guareba-city')) {
    // Mapas de exemplo para já sair jogando (também quando só existe a cidade, gerada por ferramentas/gerar-guareba.mjs)
    log('Criando mapas de exemplo...');
    await saveMap('vale-do-rio', mapFromWorld(generateTerrain({ size: 288, seed: 2026, relief: 'colinas', rivers: 'poucos', trees: 'normal' }), 'Vale do Rio'));
    await saveMap('serra-nevada', mapFromWorld(generateTerrain({ size: 224, seed: 77, relief: 'montanhas', rivers: 'muitos', trees: 'muitas' }), 'Serra Nevada'));
    await saveMap('campinho', mapFromWorld(generateTerrain({ size: 128, seed: 5, relief: 'plano', rivers: 'poucos', trees: 'poucas' }), 'Campinho'));
  }
  log(`Mapas no banco: ${[...mapIndex.keys()].join(', ')}`);
} catch (e) {
  console.error('\nNão foi possível carregar os mapas do banco: ' + e.message + '\n');
  process.exit(1);
}

// ---------------- Contas e painel do administrador ----------------
// Contas (Etapa 2): login por e-mail e senha em /entrar, sessão no cookie aueba_sessao (30 dias).
// Painel: abre só para a conta com papel "administrador" (criada com ferramentas/criar-admin.mjs).
// (O modo antigo, com a senha ADMIN_SENHA ou "só no computador do servidor", saiu na Etapa 8.)
const MAX_FAILS = 5, BLOCK_MIN = 10;

// Limitador de tentativas erradas por IP: 5 erros → bloqueio de 10 min.
function criarLimitador(nome) {
  const falhas = new Map(); // ip -> { n, until }
  setInterval(() => { const now = Date.now(); for (const [ip, f] of falhas) if (f.until < now - BLOCK_MIN * 60000) falhas.delete(ip); }, 10 * 60000).unref();
  return {
    bloqueado(ip) { const f = falhas.get(ip); return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 60000) : 0; },
    errou(ip) {
      const g = falhas.get(ip) || { n: 0, until: 0 }; // erros soltos são esquecidos na limpeza (a cada 10 min)
      g.n++;
      if (g.n >= MAX_FAILS) { g.until = Date.now() + BLOCK_MIN * 60000; g.n = 0; log(`${nome}: ${/^[\d.:a-f]+$/i.test(ip) ? 'IP ' : ''}${ip} errou várias vezes e foi bloqueado por ${BLOCK_MIN} min`); }
      else log(`${nome}: senha errada (${/^[\d.:a-f]+$/i.test(ip) ? 'IP ' : ''}${ip}, tentativa ${g.n} de ${MAX_FAILS})`);
      falhas.set(ip, g);
    },
    acertou(ip) { falhas.delete(ip); },
  };
}
const limiteEntrar = criarLimitador('Login');
const limiteConvite = criarLimitador('Código de convite');
const limiteSenhaSala = criarLimitador('Senha de sala'); // por conta, não por IP
// Contador simples por IP: no máximo "max" pedidos por janela (para "esqueci minha senha")
function criarContador(max, janelaMs) {
  const usos = new Map(); // ip -> [instantes]
  setInterval(() => { const lim = Date.now() - janelaMs; for (const [ip, l] of usos) { const f = l.filter(t => t > lim); if (f.length) usos.set(ip, f); else usos.delete(ip); } }, 10 * 60000).unref();
  return ip => {
    const lim = Date.now() - janelaMs, l = (usos.get(ip) || []).filter(t => t > lim);
    if (l.length >= max) return false;
    l.push(Date.now()); usos.set(ip, l); return true;
  };
}
const podeEsqueci = criarContador(5, 3600000);
const podeCadastro = criarContador(10, 3600000);
const podeVisitar = criarContador(120, 3600000); // por IP: uma escola inteira pode sair pelo mesmo IP

const socketIp = req => String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
// IP de quem acessa: o do socket, ou o que o nginx informa (só se o pedido veio do próprio servidor)
function clientIp(req) {
  const a = socketIp(req);
  const fwd = req.headers['x-forwarded-for'];
  if (fwd && (a === '127.0.0.1' || a === '::1')) return String(fwd).split(',').pop().trim();
  return a;
}
function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}
// "Já existe conta de administrador?" Depois do primeiro "sim", não pergunta mais ao banco.
// O "não" é conferido a cada vez, porque a conta é criada por um script, fora do servidor.
let adminExiste = false;
async function existeAdministrador() {
  if (!adminExiste) adminExiste = await contas.existeAdministrador();
  return adminExiste;
}
// Usuário logado (ou null), guardado em req.usuario. Para ARQUIVOS (js, css, imagens) vale um cache de 30 s:
// uma página do jogo pede uns 20 arquivos, e cada um passa pela "porteira" de login. Páginas, APIs e o
// WebSocket sempre consultam o banco, para que sair da conta ou uma punição valham na hora.
const CACHE_SESSAO_MS = 30000;
const cacheSessoes = new Map(); // token -> { u, ate }
async function sessaoDoToken(token) {
  if (!token) return null;
  const c = cacheSessoes.get(token);
  if (c && c.ate > Date.now()) return c.u;
  const u = await contas.lerSessao(token);
  if (cacheSessoes.size > 5000) cacheSessoes.clear();
  cacheSessoes.set(token, { u, ate: Date.now() + CACHE_SESSAO_MS });
  return u;
}
async function usuarioDe(req, { usarCache = false } = {}) {
  if (req.usuario === undefined) {
    const token = readCookie(req, SESSAO_COOKIE);
    req.usuario = usarCache ? await sessaoDoToken(token) : await contas.lerSessao(token);
    if (!usarCache && token) cacheSessoes.set(token, { u: req.usuario, ate: Date.now() + CACHE_SESSAO_MS });
  }
  return req.usuario;
}
const esquecerSessao = token => cacheSessoes.delete(token);
function esquecerUsuario(usuarioId) { for (const [t, c] of cacheSessoes) if (c.u && c.u.id === usuarioId) cacheSessoes.delete(t); }
async function isAdmin(req) {
  const u = await usuarioDe(req);
  return !!(u && u.papel === 'administrador');
}
const isHttps = req => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
const espera = ms => new Promise(ok => setTimeout(ok, ms));

// ----- Contas: entrar, sair, quem sou eu -----
async function entrar(req, res) {
  const ip = clientIp(req);
  const min = limiteEntrar.bloqueado(ip);
  if (min) return json(res, 429, { error: `Muitas tentativas erradas. Espere ${min} min e tente de novo.` });
  const m = await lerJson(req, 2048);
  if (!m || typeof m.email !== 'string' || typeof m.senha !== 'string') return json(res, 400, { error: 'Digite o e-mail e a senha.' });
  const r = await contas.entrar(m.email, m.senha);
  if (r.erro) {
    if (!r.punido) { limiteEntrar.errou(ip); await espera(500); }
    return json(res, r.punido ? 403 : 401, { error: r.erro });
  }
  limiteEntrar.acertou(ip);
  const token = await contas.criarSessao(r.usuario.usuarios_id);
  log(`Entrou: ${r.usuario.usuarios_apelido} (IP ${ip})`);
  res.setHeader('Set-Cookie', cookieSessao(token, SESSAO_DIAS * 86400, isHttps(req)));
  json(res, 200, { ok: true, apelido: r.usuario.usuarios_apelido, papel: r.usuario.usuarios_papel });
}
async function sair(req, res) {
  await contas.sair(readCookie(req, SESSAO_COOKIE));
  esquecerSessao(readCookie(req, SESSAO_COOKIE));
  visitantes.sair(readCookie(req, VISITANTE_COOKIE));
  res.setHeader('Set-Cookie', [cookieSessao('', 0, isHttps(req)), cookieVisitante('', isHttps(req))]);
  json(res, 200, { ok: true });
}
// ----- Visitantes (Etapa 13): testar sem cadastro, só na sala "Mundo Aberto" -----
const visitanteDe = req => (SALA_TESTE_LIGADA ? visitantes.ler(readCookie(req, VISITANTE_COOKIE)) : null);
async function entrarVisitante(req, res) {
  if (!rooms.has(SALA_TESTE.nome)) return json(res, 404, { error: 'O teste sem cadastro está fechado agora.' });
  if (!podeVisitar(clientIp(req))) return json(res, 429, { error: 'Muitas entradas. Espere um pouco e tente de novo.' });
  const m = await lerJson(req, 512);
  const token = m && visitantes.entrar(m.nome);
  if (!token) return json(res, 400, { error: 'Escolha um nome da lista.' });
  visitantes.sair(readCookie(req, VISITANTE_COOKIE)); // trocou de nome: a entrada antiga deixa de valer
  res.setHeader('Set-Cookie', cookieVisitante(token, isHttps(req)));
  json(res, 200, { ok: true, apelido: m.nome });
}
// O que um visitante pode abrir além das páginas públicas. Devolve false se não for para ele.
async function rotearVisitante(req, res, url, v, ehArquivo) {
  if (url === '/jogar') { serveFile(res, path.join(ROOT, 'index.html')); return true; }
  if (url === '/personagem') { serveFile(res, path.join(ROOT, 'personagem.html')); return true; }
  if (ehArquivo) { servirArquivo(res, url); return true; }
  const sala = rooms.get(SALA_TESTE.nome);
  if (url === '/api/rooms') { json(res, 200, sala ? [sala.info(v)] : []); return true; }
  if (url === '/api/mapdata/' + (sala && sala.mapKey)) { servirMapa(res, sala.mapKey); return true; }
  if (url === '/api/eu/visual' && req.method === 'POST') {
    const m = await lerJson(req, 512);
    if (!m || typeof m.visual !== 'string' || !LOOK_RE.test(m.visual)) json(res, 400, { error: 'Visual inválido.' });
    else { v.visual = m.visual; json(res, 200, { ok: true }); } // só na memória
    return true;
  }
  return false;
}
function servirMapa(res, key) {
  const e = [...worldCache.values()].find(w => w.key === key);
  if (!e) return json(res, 404, { error: 'Mapa não encontrado' });
  res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', 'Cache-Control': 'private, max-age=3600' });
  res.end(e.gz);
}
// Endereço público do site, para montar links (convite, recuperação de senha)
const enderecoBase = req => process.env.ENDERECO_PUBLICO || `${isHttps(req) ? 'https' : 'http'}://${req.headers.host}`;
const precisaEntrar = (res, volta) => redirecionar(res, '/entrar?volta=' + encodeURIComponent(volta));
async function iniciarSessao(req, res, usuarioId) {
  const token = await contas.criarSessao(usuarioId);
  res.setHeader('Set-Cookie', cookieSessao(token, SESSAO_DIAS * 86400, isHttps(req)));
}

// ----- Convites e cadastro -----
async function apiConvites(req, res, resto) {
  const u = await usuarioDe(req);
  if (!u) return json(res, 401, { error: 'Entre na sua conta.' });
  if (resto === '' && req.method === 'GET')
    return json(res, 200, { ...(await convites.saldo(u)), convites: await convites.listar(u.id) });
  if (resto === '' && req.method === 'POST') {
    try {
      const c = await convites.gerar(u);
      log(`Convite gerado por ${u.apelido}`);
      return json(res, 200, { ok: true, link: `${enderecoBase(req)}/convite/${c.codigo}`, expira: c.expira, ...(await convites.saldo(u)) });
    } catch (e) { if (e.publico) return json(res, 400, { error: e.message }); throw e; }
  }
  const m = /^\/(\d+)\/cancelar$/.exec(resto);
  if (m && req.method === 'POST') {
    try { await convites.cancelar(u, Number(m[1])); return json(res, 200, { ok: true, ...(await convites.saldo(u)) }); }
    catch (e) { if (e.publico) return json(res, 400, { error: e.message }); throw e; }
  }
  json(res, 404, { error: 'Não encontrado' });
}
async function verConvite(req, res, codigo) {
  const ip = clientIp(req);
  const min = limiteConvite.bloqueado(ip);
  if (min) return json(res, 429, { error: `Muitos códigos errados. Espere ${min} min e tente de novo.` });
  const r = await convites.ver(codigo);
  if (r.erro && r.erro.startsWith('Convite não encontrado')) limiteConvite.errou(ip);
  if (r.erro) return json(res, 404, { error: r.erro });
  json(res, 200, { ok: true, convidadoPor: r.convidadoPor, jaEntrou: !!(await usuarioDe(req)) });
}
async function cadastro(req, res) {
  const ip = clientIp(req);
  if (!podeCadastro(ip)) return json(res, 429, { error: 'Muitas tentativas. Espere um pouco e tente de novo.' });
  const m = await lerJson(req, 4096);
  if (!m) return json(res, 400, { error: 'Dados inválidos.' });
  try {
    const u = await convites.cadastrar({ codigo: m.codigo, apelido: m.apelido, email: m.email, senha: m.senha, aceite: m.aceite });
    await iniciarSessao(req, res, u.usuarios_id);
    log(`Nova conta: ${u.usuarios_apelido} (IP ${ip})`);
    json(res, 200, { ok: true, apelido: u.usuarios_apelido });
  } catch (e) { if (e.publico) return json(res, 400, { error: e.message }); throw e; }
}

// ----- Recuperação de senha -----
const MSG_ESQUECI = 'Se esse e-mail tiver conta no AUEBA, enviamos um link para criar uma senha nova. Ele vale 1 hora. Olhe também a caixa de spam.';
async function esqueci(req, res) {
  const ip = clientIp(req);
  const m = await lerJson(req, 1024);
  if (!m || typeof m.email !== 'string') return json(res, 400, { error: 'Digite o seu e-mail.' });
  if (!podeEsqueci(ip)) return json(res, 429, { error: 'Muitos pedidos. Espere uma hora e tente de novo.' });
  json(res, 200, { ok: true, mensagem: MSG_ESQUECI }); // responde já, sempre igual; o e-mail sai em segundo plano
  const base = enderecoBase(req);
  (async () => {
    const r = await contas.pedirRecuperacao(m.email);
    if (!r) return;
    if (r.demais) return log(`Recuperação de senha: pedidos demais para ${r.usuario.usuarios_apelido}; nada enviado`);
    await enviarEmail(SMTP, {
      para: r.usuario.usuarios_email,
      assunto: 'AUEBA: criar uma senha nova',
      texto: `Olá, ${r.usuario.usuarios_apelido}!\n\nAlguém (provavelmente você) pediu para criar uma senha nova para a sua conta no AUEBA.\n\n` +
        `Para criar a senha nova, abra este link em até 1 hora:\n${base}/redefinir/${r.token}\n\n` +
        `Se não foi você, é só ignorar este e-mail: a sua senha continua a mesma.\n\n— Equipe AUEBA\n${base}\n`,
    });
    log(`Recuperação de senha: e-mail enviado para ${r.usuario.usuarios_apelido}`);
  })().catch(e => log(`Recuperação de senha: erro ao enviar o e-mail: ${e.message}`));
}
async function redefinir(req, res) {
  const m = await lerJson(req, 2048);
  if (!m || typeof m.token !== 'string' || typeof m.senha !== 'string') return json(res, 400, { error: 'Dados inválidos.' });
  try {
    const usuarioId = await contas.redefinirSenha(m.token, m.senha);
    esquecerUsuario(usuarioId);
    derrubarUsuario(usuarioId, 'Senha trocada', 'A senha da sua conta foi trocada. Entre de novo.');
    await iniciarSessao(req, res, usuarioId);
    log(`Senha redefinida pelo link (usuário ${usuarioId})`);
    json(res, 200, { ok: true });
  } catch (e) { if (e.publico) return json(res, 400, { error: e.message }); throw e; }
}

// Limpa sessões vencidas (memória e banco)
setInterval(() => {
  const now = Date.now();
  contas.limparVencidas().catch(e => log('Erro ao limpar sessões vencidas: ' + e.message));
}, 60 * 60000).unref();

function lanAddresses() {
  if (process.env.ENDERECO_PUBLICO) return [process.env.ENDERECO_PUBLICO];
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || [])
    if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${PORT}`);
  return out;
}

// ---------------- HTTP ----------------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
// Lê o corpo JSON do pedido (null se for inválido ou grande demais)
const lerJson = (req, limit) => new Promise(ok => readBody(req, limit, ok));
function readBody(req, limit, cb) {
  const chunks = []; let size = 0;
  req.on('data', c => { size += c.length; if (size > limit) { req.destroy(); cb(null); return; } chunks.push(c); });
  req.on('end', () => { let m; try { m = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { m = null; } cb(m); });
}
function mapsList() {
  return [{ id: 'classic', name: 'Arena clássica', sx: 90, sz: 90 },
    ...[...mapIndex.values()].sort((a, b) => a.name.localeCompare(b.name)).map(m => ({ id: m.id, name: m.name, sx: m.sx, sz: m.sz, updated: m.updated }))];
}

// Pedidos que mudam algo (POST, PUT, DELETE) só são aceitos vindos do próprio site
function origemValida(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const o = req.headers.origin;
  if (!o) return true; // navegadores sempre mandam Origin em POST; sem Origin = ferramenta (curl, testes)
  const proprio = `${isHttps(req) ? 'https' : 'http'}://${req.headers.host}`;
  return o === proprio || (process.env.ENDERECO_PUBLICO && o === process.env.ENDERECO_PUBLICO);
}
// Endereço de volta depois de entrar: só caminhos deste site
const voltaSegura = v => (typeof v === 'string' && /^\/(?!\/)[\w\-./?=&%]*$/.test(v) ? v : '/jogar');
const redirecionar = (res, para) => { res.writeHead(302, { Location: para, 'Cache-Control': 'no-store' }); res.end(); };

const server = http.createServer((req, res) => {
  rotear(req, res).catch(e => {
    log(`Erro em ${req.method} ${String(req.url).slice(0, 80)}: ${e.stack || e.message}`);
    if (!res.headersSent) json(res, 500, { error: 'Erro no servidor. Tente de novo.' }); else res.end();
  });
});
async function rotear(req, res) {
  let url;
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch { return json(res, 400, { error: 'Endereço inválido.' }); }
  const query = new URLSearchParams((req.url || '').split('?')[1] || '');
  if (!origemValida(req)) return json(res, 403, { error: 'Pedido de outro site recusado.' });
  // ======== PÚBLICO: home, ranking, contas, convites, senha, termos ========
  if (url === '/' || url === '/home.html') return serveFile(res, path.join(ROOT, 'home.html'));
  if (url === '/favicon.ico') return servirArquivo(res, '/favicon.svg');
  if (url === '/api/ranking' && req.method === 'GET') {
    const u = await usuarioDe(req);
    const { inicio, fim } = await ranking.intervalo();
    return json(res, 200, { semana: inicio, fim, top: await ranking.top(20), eu: u ? { apelido: u.apelido, ...(await ranking.de(u.id)) } : null });
  }
  // ----- contas -----
  if (url === '/api/entrar' && req.method === 'POST') return entrar(req, res);
  if (url === '/api/sair' && req.method === 'POST') return sair(req, res);
  if (url === '/api/eu') {
    const u = (await usuarioDe(req)) || visitanteDe(req);
    return u ? json(res, 200, u) : json(res, 401, { error: 'Você não entrou na sua conta.' });
  }
  // ----- visitantes: testar sem cadastro -----
  if (url === '/api/visitante' && req.method === 'GET') return json(res, 200, { aberta: rooms.has(SALA_TESTE.nome), sala: SALA_TESTE.titulo, nomes: sortearNomes() });
  if (url === '/api/visitante' && req.method === 'POST') return entrarVisitante(req, res);
  if (url === '/testar') {
    if (await usuarioDe(req)) return redirecionar(res, '/jogar');
    return rooms.has(SALA_TESTE.nome) ? serveFile(res, path.join(ROOT, 'testar.html')) : redirecionar(res, '/');
  }
  // ----- convites, cadastro e recuperação de senha -----
  if (url === '/api/convites' || url.startsWith('/api/convites/')) return apiConvites(req, res, url.slice(13));
  if (url.startsWith('/api/convite/') && req.method === 'GET') return verConvite(req, res, url.slice(13));
  if (url === '/api/cadastro' && req.method === 'POST') return cadastro(req, res);
  if (url === '/api/esqueci' && req.method === 'POST') return esqueci(req, res);
  if (url === '/api/redefinir' && req.method === 'POST') return redefinir(req, res);
  if (url.startsWith('/api/redefinir/') && req.method === 'GET')
    return (await contas.recuperacaoValida(url.slice(15))) ? json(res, 200, { ok: true })
      : json(res, 404, { error: 'Esse link não vale mais (ele vale 1 hora e só pode ser usado uma vez). Peça um novo em "Esqueci minha senha".' });
  if (url.startsWith('/convite/')) return serveFile(res, path.join(ROOT, 'cadastro.html'));
  if (url.startsWith('/redefinir/')) return serveFile(res, path.join(ROOT, 'redefinir.html'));
  if (url === '/esqueci') return serveFile(res, path.join(ROOT, 'esqueci.html'));
  if (url === '/termos') return serveFile(res, path.join(ROOT, 'termos.html'));
  if (url === '/privacidade') return serveFile(res, path.join(ROOT, 'privacidade.html'));
  if (url === '/convites' || url === '/convites.html') {
    if (!(await usuarioDe(req))) return precisaEntrar(res, '/convites');
    return serveFile(res, path.join(ROOT, 'convites.html'));
  }
  if (url === '/entrar' || url === '/entrar.html') {
    if (await usuarioDe(req)) return redirecionar(res, voltaSegura(query.get('volta')));
    return serveFile(res, path.join(ROOT, 'entrar.html'));
  }
  // ----- painel do administrador -----
  if (url === '/login.html') return redirecionar(res, '/admin');
  const adminPage = url === '/admin' || url === '/admin.html' || url === '/editor.html' || url === '/editor.js';
  if (url.startsWith('/api/admin/') || adminPage) {
    if (!(await isAdmin(req))) {
      if (await usuarioDe(req)) {
        const msg = (await existeAdministrador()) ? 'Esta área é só do administrador.'
          : 'Ainda não existe conta de administrador. No servidor, rode: node ferramentas/criar-admin.mjs';
        if (adminPage) { res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(`<h2 style="font-family:sans-serif">${msg}</h2><p style="font-family:sans-serif"><a href="/">Voltar</a></p>`); }
        return json(res, 403, { error: msg });
      }
      if (adminPage) return redirecionar(res, '/entrar?volta=' + encodeURIComponent(url === '/editor.js' ? '/admin' : url));
      return json(res, 401, { error: 'Entre na sua conta de administrador.' });
    }
    if (url === '/admin' || url === '/admin.html') return serveFile(res, path.join(ROOT, 'admin.html'));
    if (url.startsWith('/api/admin/')) return adminApi(req, res, url.slice(11));
  }
  // ======== PORTEIRA: daqui para baixo, só com login ========
  const ext = path.extname(url);
  const ehArquivo = !!ext && ext !== '.html' && !url.startsWith('/api/');
  const u = await usuarioDe(req, { usarCache: ehArquivo });
  if (!u) {
    if (ARQUIVOS_PUBLICOS.has(url)) return servirArquivo(res, url);
    const v = visitanteDe(req);
    if (v && await rotearVisitante(req, res, url, v, ehArquivo)) return;
    if (url === '/jogar' && SALA_TESTE_LIGADA && readCookie(req, VISITANTE_COOKIE)) return redirecionar(res, '/testar'); // entrada de visitante vencida
    if (url.startsWith('/api/')) return json(res, 401, { error: 'Entre na sua conta.' });
    if (!ehArquivo) return precisaEntrar(res, req.url);
    res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Entre na sua conta.');
  }
  // ----- páginas do jogo -----
  if (url === '/jogar') return serveFile(res, path.join(ROOT, 'index.html'));
  if (url === '/index.html') return redirecionar(res, '/jogar');
  if (url === '/personagem') return serveFile(res, path.join(ROOT, 'personagem.html'));
  if (url === '/ranking') return serveFile(res, path.join(ROOT, 'ranking.html'));
  if (url === '/personagem.html') return redirecionar(res, '/personagem' + (query.toString() ? '?' + query : ''));
  // ----- APIs do jogo -----
  if (url === '/api/eu/visual' && req.method === 'POST') {
    const m = await lerJson(req, 512);
    if (!m || typeof m.visual !== 'string' || !LOOK_RE.test(m.visual)) return json(res, 400, { error: 'Visual inválido.' });
    await contas.salvarVisual(u.id, m.visual);
    u.visual = m.visual;
    return json(res, 200, { ok: true });
  }
  if (url === '/api/rooms') return json(res, 200, [...rooms.values()].map(r => r.info(u)).sort((a, b) => b.minha - a.minha || b.players - a.players));
  if (url === '/api/salas' && req.method === 'POST') {
    const m = await lerJson(req, 2048);
    if (!m) return json(res, 400, { error: 'Dados inválidos.' });
    try {
      const room = await criarSala({ nome: m.nome, mapa: m.mapa, modo: m.modo, numTimes: m.times, minutos: Number(m.minutos),
        comSenha: !!m.senha, dono: { id: u.id, apelido: u.apelido }, admin: false, robos: m.robos, dificuldade: m.dificuldade });
      return json(res, 200, { ok: true, sala: room.info(u) });
    } catch (e) { if (e.publico) return json(res, 400, { error: e.message }); throw e; }
  }
  if ((url === '/api/salas/expulsar' || url === '/api/salas/fechar') && req.method === 'POST') {
    const m = await lerJson(req, 1024);
    const r = m && rooms.get(cleanRoom(m.sala));
    if (!r) return json(res, 404, { error: 'Sala não encontrada.' });
    const ehDono = r.dono && r.dono.id === u.id, ehAdmin = u.papel === 'administrador';
    if (!ehDono && !ehAdmin) return json(res, 403, { error: 'Só o dono da sala pode fazer isso.' });
    if (url === '/api/salas/fechar') {
      r.closeRoom(ehDono ? `${u.apelido}, o dono da sala, fechou a sala.` : 'O administrador fechou a sala.');
      return json(res, 200, { ok: true });
    }
    const p = r.players.get(Number(m.jogador));
    if (!p) return json(res, 404, { error: 'Esse jogador não está mais na sala.' });
    if (p.usuarioId === u.id) return json(res, 400, { error: 'Você não pode tirar a si mesmo da sala.' });
    r.expulsos.add(p.chave);
    derrubarUsuario(p.chave, 'Você saiu da sala', `${ehDono ? 'O dono da sala' : 'O administrador'} tirou você da sala "${r.name}". Você pode entrar em outra sala.`);
    log(`[${r.name}] ${p.name} foi tirado da sala por ${u.apelido}`);
    return json(res, 200, { ok: true });
  }
  if (url === '/api/maps') return json(res, 200, mapsList());
  if (url.startsWith('/api/mapdata/')) return servirMapa(res, url.slice(13));
  if (url.startsWith('/api/')) return json(res, 404, { error: 'Não encontrado' });
  servirArquivo(res, url);
}
// Arquivos que as páginas públicas usam (o resto de public/ só com login)
const ARQUIVOS_PUBLICOS = new Set(['/estilo-conta.css', '/favicon.svg', '/home.js', '/conta.js', '/character.js', '/bilus.js',
  '/shared/game-data.js', '/vendor/three.module.js', '/vendor/three.core.js']);
function servirArquivo(res, url) {
  const file = path.normalize(path.join(ROOT, url));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
  serveFile(res, file);
}
function serveFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Não encontrado'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

// ----- Moderação (Etapa 8): jogadores, punições e denúncias -----
async function apiModeracao(req, res, route) {
  const q = new URLSearchParams((req.url || '').split('?')[1] || '');
  const publico = fn => fn().catch(e => { if (e.publico) return json(res, 400, { error: e.message }); throw e; });
  if (route === 'jogadores' && req.method === 'GET') return json(res, 200, await moderacao.listar(q.get('busca') || ''));
  let m = /^jogadores\/(\d+)$/.exec(route);
  if (m && req.method === 'GET') { const f = await moderacao.ficha(Number(m[1])); return f ? json(res, 200, f) : json(res, 404, { error: 'Conta não encontrada.' }); }
  m = /^jogadores\/(\d+)\/(punir|revogar)$/.exec(route);
  if (m && req.method === 'POST') {
    const id = Number(m[1]);
    if (m[2] === 'revogar') {
      const n = await moderacao.revogar(id);
      log(`Punição desfeita pelo administrador ${req.usuario.apelido} (usuário ${id})`);
      return json(res, 200, { ok: true, desfeitas: n });
    }
    const corpo = await lerJson(req, 2048) || {};
    return publico(async () => {
      const apelido = await moderacao.punir(id, req.usuario.id, corpo);
      esquecerUsuario(id);
      derrubarUsuario(id, 'Conta bloqueada', (await contas.punicaoAtiva(id)) || 'Esta conta foi bloqueada.');
      log(`${corpo.tipo === 'banimento' ? 'Banimento' : `Suspensão de ${corpo.dias} dia(s)`}: ${apelido}, pelo administrador ${req.usuario.apelido}. Motivo: ${corpo.motivo}`);
      json(res, 200, { ok: true });
    });
  }
  if (route === 'denuncias' && req.method === 'GET') return json(res, 200, await moderacao.denuncias(q.get('todas') === '1'));
  m = /^denuncias\/(\d+)\/resolver$/.exec(route);
  if (m && req.method === 'POST') return json(res, 200, { ok: await moderacao.resolverDenuncia(Number(m[1])) });
  json(res, 404, { error: 'Não encontrado' });
}

function adminApi(req, res, route) {
  if (route === 'info' && req.method === 'GET') return json(res, 200, { addresses: lanAddresses(), port: PORT, maxPlayers: MAX_PLAYERS, senha: true, conta: req.usuario.apelido });
  if (route === 'convites' && req.method === 'GET') return convites.todos().then(l => json(res, 200, l));
  if (route === 'jogadores' || route.startsWith('jogadores/') || route.startsWith('jogadores?') || route.startsWith('denuncias')) return apiModeracao(req, res, route);
  if (route === 'room' && req.method === 'POST') {
    return lerJson(req, 8192).then(async m => {
      if (!m) return json(res, 400, { error: 'Dados inválidos.' });
      const n = Math.max(0, Math.min(TEAM_PRESETS.length, Number(m.teams) | 0));
      try {
        const room = await criarSala({ nome: m.name, mapa: m.map, modo: n >= 2 ? 'times' : 'todos', numTimes: n, minutos: m.minutes,
          nomesTimes: m.teamNames, uniformes: m.uniforms, comSenha: !!m.senha, dono: null, admin: true });
        json(res, 200, { ok: true, room: room.info(req.usuario || { papel: 'administrador' }) });
      } catch (e) { if (e.publico) return json(res, 400, { error: e.message }); throw e; }
    });
  }
  if (route === 'close' && req.method === 'POST') {
    return readBody(req, 4096, m => {
      const r = m && rooms.get(m.name);
      if (!r) return json(res, 404, { error: 'Sala não encontrada.' });
      r.closeRoom('O administrador fechou a sala.', 'Sala fechada');
      json(res, 200, { ok: true });
    });
  }
  if (route === 'map' && req.method === 'POST') {
    return readBody(req, 64 * 1024 * 1024, m => {
      if (!m || !m.name || !m.data || !(m.sx > 0 && m.sy > 0 && m.sz > 0)) return json(res, 400, { error: 'Mapa inválido.' });
      if (m.sx > 512 || m.sz > 512 || m.sy > 96) return json(res, 400, { error: 'Mapa grande demais.' });
      const id = slug(m.name) || 'mapa';
      if (mapIndex.has(id) && !m.overwrite) return json(res, 409, { error: 'exists', id });
      const name = String(m.name).replace(/[<>]/g, '').trim().slice(0, 40);
      saveMap(id, { name, sx: m.sx, sy: m.sy, sz: m.sz, sea: m.sea ?? 12, data: String(m.data) })
        .then(() => { log(`Mapa salvo: ${name}`); json(res, 200, { ok: true, id }); })
        .catch(e => { log(`Erro ao salvar o mapa ${name}: ${e.message}`); json(res, 500, { error: 'Não foi possível salvar o mapa.' }); });
    });
  }
  if (route.startsWith('map/')) {
    const id = slug(route.slice(4));
    if (!mapIndex.has(id)) return json(res, 404, { error: 'Mapa não encontrado.' });
    if (req.method === 'GET') { const { id: _, ...m } = mapIndex.get(id); return json(res, 200, m); }
    if (req.method === 'DELETE') {
      if ([...rooms.values()].some(r => r.mapId === id)) return json(res, 400, { error: 'Esse mapa está em uso numa sala aberta. Feche a sala antes.' });
      return apagarMapa(db, id)
        .then(() => {
          mapIndex.delete(id);
          // o arquivo antigo (se houver) é renomeado, não apagado, para não voltar ao banco no próximo início
          const arq = path.join(MAPS_DIR, id + '.json');
          try { if (fs.existsSync(arq)) fs.renameSync(arq, `${arq}.apagado-${new Date().toISOString().slice(0, 10)}`); } catch (e) { log(`Aviso: não deu para renomear ${arq}: ${e.message}`); }
          log(`Mapa apagado: ${id}`); json(res, 200, { ok: true });
        })
        .catch(e => { log(`Erro ao apagar o mapa ${id}: ${e.message}`); json(res, 500, { error: 'Não foi possível apagar o mapa.' }); });
    }
  }
  json(res, 404, { error: 'Não encontrado' });
}

// ---------------- WebSocket mínimo ----------------
class Conn {
  constructor(socket) {
    this.socket = socket; this.buf = Buffer.alloc(0); this.frag = []; this.open = true;
    this.lastSeen = Date.now();
    socket.on('data', d => this.onData(d));
    socket.on('close', () => this.closed());
    socket.on('error', () => this.closed());
  }
  onData(d) {
    this.lastSeen = Date.now();
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    while (this.open) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = b0 & 0x80, op = b0 & 0x0f, masked = b1 & 0x80;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (len > 65536) { this.socket.destroy(); return; }
      let mask = null;
      if (masked) { if (this.buf.length < off + 4) return; mask = this.buf.subarray(off, off + 4); off += 4; }
      if (this.buf.length < off + len) return;
      const payload = Buffer.from(this.buf.subarray(off, off + len));
      if (mask) for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
      this.buf = this.buf.subarray(off + len);
      if (op === 0x8) { this.close(); return; }
      if (op === 0x9) { this.frame(0xA, payload); continue; }
      if (op === 0xA) continue;
      this.frag.push(payload);
      if (fin) {
        const msg = Buffer.concat(this.frag).toString('utf8'); this.frag = [];
        if (this.onmessage) this.onmessage(msg);
      }
    }
  }
  frame(op, payload) {
    if (!this.open || this.socket.destroyed) return;
    const len = payload.length; let h;
    if (len < 126) { h = Buffer.alloc(2); h[1] = len; }
    else if (len < 65536) { h = Buffer.alloc(4); h[1] = 126; h.writeUInt16BE(len, 2); }
    else { h = Buffer.alloc(10); h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); }
    h[0] = 0x80 | op;
    if (this.socket.writableLength > 1 << 20) return; // cliente muito lento: descarta
    this.socket.write(Buffer.concat([h, payload]));
  }
  send(obj) { this.frame(0x1, Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj))); }
  close() { if (!this.open) return; this.frame(0x8, Buffer.alloc(0)); this.socket.end(); this.closed(); }
  closed() { if (!this.open) return; this.open = false; if (this.onclose) this.onclose(); }
}

// WebSocket do jogo: só com login (cookie da sessão) e só vindo do próprio site
server.on('upgrade', (req, socket) => {
  aceitarWs(req, socket).catch(e => { log('Erro ao abrir o WebSocket: ' + e.message); socket.destroy(); });
});
const recusarWs = (socket, linha) => { socket.end(`HTTP/1.1 ${linha}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
async function aceitarWs(req, socket) {
  socket.on('error', () => {});
  const key = req.headers['sec-websocket-key'];
  if (!req.url.startsWith('/ws') || !key) { socket.destroy(); return; }
  const o = req.headers.origin;
  if (o && o !== `${isHttps(req) ? 'https' : 'http'}://${req.headers.host}` && o !== process.env.ENDERECO_PUBLICO) return recusarWs(socket, '403 Forbidden');
  const token = readCookie(req, SESSAO_COOKIE);
  const usuario = await contas.lerSessao(token);
  const visitante = usuario ? null : visitanteDe(req);
  if (!usuario && !visitante) return recusarWs(socket, '401 Unauthorized');
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  const conn = new Conn(socket);
  onConnection(conn, usuario ? { ...usuario } : visitante, usuario ? hashToken(token) : null);
  if (visitante) setTimeout(() => { if (!conn.entrou) conn.close(); }, 15000); // visitante que não entrou na sala
}

// ---------------- Salas ----------------
const rooms = new Map();
let nextId = 1;
const r2 = v => Math.round(v * 100) / 100;
const cleanRoom = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, '-').replace(/[^a-z0-9\-_]/g, '').slice(0, 20);
const SALA_VAZIA_MS = Number(process.env.SALA_VAZIA_MS) || EMPTY_ROOM_CLOSE * 60000; // variável só para os testes
const erroSala = msg => Object.assign(new Error(msg), { publico: true });

// Cria uma sala (pelo painel ou por um jogador). Jogador: 1 sala por conta, no máximo MAX_SALAS no servidor,
// tempo de rodada da lista TEMPOS_SALA e só modos prontos. O administrador cria salas "oficiais" (sem dono).
async function criarSala({ nome, mapa, modo, numTimes, minutos, nomesTimes = [], uniformes = [], comSenha, dono, admin, robos = 8, dificuldade = 'medio' }) {
  const name = cleanRoom(nome);
  if (name.length < 3) throw erroSala('Digite um nome para a sala, com pelo menos 3 letras ou números.');
  if (apelidoProibido(name, { administrador: admin })) throw erroSala('Esse nome de sala não é permitido. Escolha outro.');
  if (rooms.has(name)) throw erroSala(`Já existe uma sala chamada "${name}".`);
  if (!admin) {
    const minha = [...rooms.values()].find(r => r.dono && r.dono.id === dono.id);
    if (minha) throw erroSala(`Você já tem uma sala aberta ("${minha.name}"). Feche essa antes de criar outra.`);
    if ([...rooms.values()].filter(r => !r.teste).length >= MAX_SALAS) throw erroSala(`O servidor já tem ${MAX_SALAS} salas abertas. Entre numa delas ou espere uma fechar.`);
  }
  const m = MODOS.find(x => x.id === modo);
  if (!m) throw erroSala('Escolha o modo da sala.');
  if (!m.pronto) throw erroSala(`O modo "${m.nome}" ainda não está pronto. Em breve!`);
  let min = Number(minutos) || ROUND_TIME / 60;
  if (admin) min = Math.max(1, Math.min(120, min));
  else if (!TEMPOS_SALA.includes(min)) throw erroSala('Escolha o tempo da rodada.');
  const mapId = modo === 'bilus' ? MAPA_BILUS : (mapa || 'classic'); // o modo Bilus é sempre no Guaréba City
  if (mapId !== 'classic' && !mapIndex.has(mapId)) throw erroSala(modo === 'bilus' ? 'O mapa Guaréba City não está no servidor.' : 'Mapa não encontrado.');
  const n = modo === 'times' ? Math.max(2, Math.min(TEAM_PRESETS.length, Number(numTimes) || 2)) : 0;
  let teams = TEAM_PRESETS.slice(0, n).map((t, i) => ({
    name: (admin && String(nomesTimes[i] || '').replace(/[<>]/g, '').trim().slice(0, 16)) || t.name, color: t.color,
    uniform: admin ? cleanUniform(uniformes[i], t.uniform) : t.uniform }));
  let configRobos = null;
  if (modo === 'robos') {
    // Robôs de Treino: todas as pessoas na "Tropa AUEBA" (cada uma com a sua roupa) contra os robôs
    if (!QUANTIDADES_ROBOS.includes(Number(robos))) throw erroSala('Escolha quantos robôs.');
    if (!DIFICULDADES[dificuldade]) throw erroSala('Escolha a dificuldade dos robôs.');
    configRobos = { quantidade: Number(robos), dificuldade };
    teams = [{ name: 'Tropa AUEBA', color: 0xff7a00, uniform: null }, { name: 'Robôs', color: 0x9aa3ad, uniform: null }];
  }
  if (modo === 'bilus') teams = [{ name: 'Tropa AUEBA', color: 0xff7a00, uniform: null }]; // todas as pessoas contra os Bilus
  const senha = comSenha ? gerarSenhaSala() : null;
  let room;
  try { room = new Room(name, teams, min * 60, mapId, { dono, senha, modo, robos: configRobos }); }
  catch (e) { throw erroSala('Não foi possível abrir o mapa: ' + e.message); }
  rooms.set(name, room);
  try {
    room.salaId = await salasDb.registrar({ nome: name, usuarioId: dono ? dono.id : null, mapaChave: mapId, modo, minutos: min, comSenha: !!senha });
  } catch (e) { log('Erro ao registrar a sala no banco: ' + e.message); }
  log(`Sala "${name}" criada por ${dono ? dono.apelido : 'administrador'}${senha ? ' (com senha)' : ''}`);
  return room;
}

class Room {
  constructor(name, teams, roundTime, mapId, { dono = null, senha = null, modo = 'todos', salaId = null, robos = null, teste = false, titulo = name } = {}) {
    const W = getWorld(mapId);
    this.teste = teste; this.titulo = titulo; // teste: sala aberta a visitantes, sempre no ar e fora do ranking
    this.dono = dono; this.senha = senha; this.modo = modo; this.salaId = salaId;
    this.expulsos = new Set(); // contas que o dono tirou da sala (não voltam enquanto ela existir)
    this.partida = null;       // promessa com o id da partida em andamento (Etapa 7), ou null
    this.world = W.world; this.mapKey = W.key; this.mapName = W.name; this.mapId = mapId;
    this.name = name; this.teams = teams; this.roundTime = roundTime;
    this.teamScore = teams.map(() => 0);
    this.players = new Map(); this.darts = []; this.dartId = 1;
    this.timeLeft = roundTime; this.state = 'play'; this.pause = 0; this.tickN = 0;
    this.emptySince = Date.now();
    this.kits = this.world.heal.map(([x, y, z], id) => ({ id, x, y, z, on: true, at: 0 }));
    this.caixas = (this.world.mun || []).map(([x, y, z], id) => ({ id, x, y, z, on: true, at: 0 })); // munição
    this.resetBazookas();
    // Robôs de Treino (Etapa 10): entram na sala como "jogadores" do time 1
    this.robos = [];
    if (robos) {
      this.configRobos = robos; this.dificuldade = DIFICULDADES[robos.dificuldade];
      for (let i = 0; i < robos.quantidade; i++) {
        const r = criarRobo(nextId++, i + 1);
        this.players.set(r.id, r); this.robos.push(r);
        const s = this.pickSpawn(1); Object.assign(r, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, alive: true, life: 1 });
      }
    }
    // Defender Guaréba City (Etapa 11): ondas de Bilus (invasao.js)
    if (modo === 'bilus') {
      this.inv = criarInvasao(); this.resultadoBilus = null;
      this.somarBilus = (usuarioId, pontos) => ranking.somarBilus(usuarioId, pontos).catch(e => log('Erro ao somar pontos de Bilus: ' + e.message));
    }
    this.timer = setInterval(() => this.tick(), TICK * 1000);
    log(`Sala "${name}" criada — mapa ${this.mapName}, ${teams.length ? teams.map(t => t.name).join(' x ') : 'todos contra todos'}, rodada de ${Math.round(roundTime / 60)} min`);
  }
  // Pessoas na sala (sem contar os robôs): é o que vale para lotação, sala vazia e partida
  get humanos() { return this.players.size - this.robos.length; }
  // Dados da sala para a lista. A senha só aparece para o dono e para o administrador.
  info(quem = null) {
    const counts = this.teams.map(() => 0);
    for (const p of this.players.values()) if (p.team >= 0) counts[p.team]++;
    const minha = !!(quem && this.dono && this.dono.id === quem.id);
    const podeVerSenha = minha || (quem && quem.papel === 'administrador');
    return { name: this.name, titulo: this.titulo, ...(this.teste ? { teste: true } : {}), players: this.humanos, max: MAX_PLAYERS, minutes: Math.round(this.roundTime / 60), map: this.mapName,
      modo: this.modo, dono: this.dono ? this.dono.apelido : null, lock: !!this.senha, minha,
      ...(this.configRobos ? { robos: this.configRobos.quantidade, dificuldade: this.dificuldade.nome } : {}),
      ...(podeVerSenha && this.senha ? { senha: this.senha } : {}),
      teams: this.teams.map((t, i) => ({ name: t.name, color: t.color, uniform: t.uniform, count: counts[i] })),
      list: [...this.players.values()].filter(p => !p.robo).map(p => ({ id: p.id, name: p.name, team: p.team, kills: p.kills })) };
  }
  // ----- Partidas e participações (Etapa 7) -----
  // Partida = uma rodada com gente jogando: começa quando alguém entra (ou a rodada recomeça) e termina
  // no fim da rodada, quando a sala esvazia ou fecha. Cada conta tem uma participação por partida;
  // os contadores ficam na memória (p.cont) e vão para o banco quando a participação fecha.
  abrirParticipacao(p) {
    if (!p.usuarioId || this.teste) return; // robôs e visitantes não têm conta; a sala de teste não é registrada
    this.fecharParticipacao(p);
    if (!this.partida) this.partida = salasDb.iniciarPartida(this.salaId, this.mapId, this.modo).catch(e => { log('Erro ao registrar a partida: ' + e.message); return null; });
    p.cont = { derrubada: 0, queda: 0, bilus: 0 };
    p.partP = this.partida.then(id => (id ? salasDb.entrar(id, p.usuarioId, p.team) : null)).catch(e => { log('Erro ao registrar a participação: ' + e.message); return null; });
  }
  fecharParticipacao(p) {
    if (!p.partP) return;
    const pp = p.partP, c = { ...p.cont }; p.partP = null;
    pp.then(id => id && salasDb.sair(id, c)).catch(e => log('Erro ao fechar a participação: ' + e.message));
  }
  fecharPartida() {
    if (!this.partida) return;
    for (const p of this.players.values()) this.fecharParticipacao(p);
    const pr = this.partida; this.partida = null;
    pr.then(id => id && salasDb.terminarPartida(id)).catch(e => log('Erro ao fechar a partida: ' + e.message));
  }
  broadcast(obj, except) {
    const s = JSON.stringify(obj);
    for (const p of this.players.values()) if (p !== except) p.conn.send(s);
  }
  pickSpawn(team = -1) {
    const n = this.teams.length, W = this.world;
    const alive = [...this.players.values()].filter(p => p.alive && !(n && p.team === team));
    let list = W.spawns;
    if (n && team >= 0) {
      if (W.teamSpawns && W.teamSpawns[team] && W.teamSpawns[team].length) list = W.teamSpawns[team];
      else { const sec = W.spawns.filter(s => spawnSector(s, n) === team); if (sec.length) list = sec; }
    }
    let best = list[0], bestD = -1;
    for (const s of list) {
      let d = 1e9;
      for (const p of alive) d = Math.min(d, (p.x - s.x) ** 2 + (p.z - s.z) ** 2);
      d += Math.random() * 20;
      if (d > bestD) { bestD = d; best = s; }
    }
    return best;
  }
  spawn(p) {
    const s = this.pickSpawn(p.team);
    Object.assign(p, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, hp: PLAYER.maxHp, alive: true, life: p.life + 1,
      protectUntil: Date.now() + SPAWN_PROTECT * 1000, mun: municaoInicial(), ag: 0 });
    this.broadcast({ t: 'spawn', id: p.id, x: s.x, y: s.y, z: s.z, yaw: s.yaw, life: p.life });
  }
  add(conn, name, look, team) {
    let n = name, i = 2;
    const names = new Set([...this.players.values()].map(p => p.name.toLowerCase()));
    while (names.has(n.toLowerCase())) n = name.includes(' ') ? `${name} ${i++}` : `${name}${i++}`; // visitantes podem repetir o nome
    const p = { id: nextId++, conn, name: n, look, team, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, w: 0, m: 0,
      hp: PLAYER.maxHp, alive: false, life: 0, kills: 0, deaths: 0, lastShot: WEAPONS.map(() => 0), baz: 0, respawnAt: 0, protectUntil: 0,
      mun: municaoInicial(), lanche: 0, ag: 0 };
    this.players.set(p.id, p);
    const s = this.pickSpawn(team);
    Object.assign(p, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, alive: true, life: 1, protectUntil: Date.now() + SPAWN_PROTECT * 1000 });
    const W = this.world;
    conn.send({ t: 'welcome', id: p.id, name: p.name, room: this.titulo, tl: Math.ceil(this.timeLeft), team, teams: this.teams,
      map: { kind: W.kind, key: this.mapKey, name: this.mapName },
      spots: { heal: W.heal, baz: W.baz, bazCount: W.bazCount, mun: W.mun || [] },
      baz: this.bazs.map((b, i) => (b.on ? [i, b.spot] : null)).filter(Boolean), kits: this.kits.filter(k => !k.on).map(k => k.id),
      cx: this.caixas.filter(c => !c.on).map(c => c.id),
      me: { x: s.x, y: s.y, z: s.z, yaw: s.yaw, life: 1 },
      players: [...this.players.values()].filter(o => o !== p).map(o => ({ id: o.id, name: o.name, a: o.look, team: o.team })) });
    this.broadcast({ t: 'join', id: p.id, name: p.name, a: p.look, team }, p);
    this.sendScores();
    log(`[${this.name}] ${p.name} entrou${team >= 0 ? ' no time ' + this.teams[team].name : ''} (${this.humanos}/${MAX_PLAYERS})`);
    return p;
  }
  remove(p) {
    if (!this.players.delete(p.id)) return;
    this.fecharParticipacao(p);
    if (this.humanos === 0) this.fecharPartida();
    this.broadcast({ t: 'leave', id: p.id });
    this.sendScores();
    log(`[${this.name}] ${p.name} saiu (${this.humanos}/${MAX_PLAYERS})`);
    if (this.humanos === 0) this.emptySince = Date.now();
  }
  closeRoom(reason, titulo = 'Sala fechada') {
    clearInterval(this.timer); rooms.delete(this.name);
    this.fecharPartida();
    if (this.salaId) salasDb.fechar(this.salaId).catch(e => log('Erro ao registrar o fechamento da sala: ' + e.message));
    if (reason) this.broadcast({ t: 'closed', titulo, msg: reason });
    for (const p of [...this.players.values()]) setTimeout(() => p.conn.close(), 200);
    log(`Sala "${this.name}" fechada${reason ? ': ' + reason : ` (vazia por ${Math.round(SALA_VAZIA_MS / 60000)} min)`}`);
  }
  sendScores() {
    this.broadcast({ t: 'score', ts: this.teamScore, list: [...this.players.values()].map(p => [p.id, p.name, p.kills, p.deaths, p.team]) });
  }
  onMessage(p, m) {
    if (m.t === 'p') {
      if (!p.alive || m.l !== p.life) return;
      const nums = [m.x, m.y, m.z, m.yaw, m.pitch];
      if (!nums.every(Number.isFinite)) return;
      const H = this.world.half;
      p.x = Math.max(-H, Math.min(H, m.x)); p.y = Math.max(0, Math.min(this.world.height + 5, m.y));
      p.z = Math.max(-H, Math.min(H, m.z));
      p.yaw = m.yaw; p.pitch = Math.max(-1.6, Math.min(1.6, m.pitch));
      p.w = WEAPONS[m.w] && (m.w !== BAZOOKA || p.baz > 0) ? m.w : 0; p.m = m.m ? 1 : 0;
      p.ag = m.c === 1 || m.c === 2 ? m.c : 0; // 1 = agachado, 2 = deslizando (hitbox mais baixa)
    } else if (m.t === 'shoot') {
      this.shoot(p, m);
    } else if (m.t === 'comer') {
      // hambúrguer guardado (tecla F): +50 de vida
      if (!p.alive || !p.lanche || p.hp >= PLAYER.maxHp || this.state !== 'play') return;
      p.lanche = 0; p.hp = Math.min(PLAYER.maxHp, p.hp + HEAL_AMOUNT);
      p.conn.send({ t: 'lanche', tem: 0, hp: p.hp });
    } else if (m.t === 'chat') {
      this.falar(p, m);
    } else if (m.t === 'denuncia') {
      denunciar(this, p, m);
    }
  }
  // Chat de frases prontas (Etapa 9): só o número da fala. No máximo 1 a cada 1,2 s e 5 a cada 10 s.
  falar(p, m) {
    const f = m.f; // tem de ser número de verdade (Number(null) e Number('') valem 0)
    if (typeof f !== 'number' || !Number.isInteger(f) || f < 0 || f >= FALAS.length) return;
    const agora = Date.now();
    p.falas = (p.falas || []).filter(t => agora - t < 10000);
    if (p.falas.length >= 5 || (p.falas.length && agora - p.falas[p.falas.length - 1] < 1200)) return;
    p.falas.push(agora);
    this.broadcast({ t: 'chat', id: p.id, n: p.name, team: p.team, f });
  }
  shoot(p, m, dano = null) { // dano: só os robôs mandam (depende da dificuldade)
    const w = WEAPONS[m.w];
    if (!w || !p.alive || this.state !== 'play' || !Array.isArray(m.o) || !Array.isArray(m.d)) return;
    if (w.id === BAZOOKA && p.baz <= 0) return;
    const now = Date.now();
    if (now - p.lastShot[w.id] < w.rate * 1000 * 0.8) return;
    // munição contada no servidor (robôs têm munição sem fim)
    if (!p.robo && usaMunicao(w)) { if (!(p.mun[w.id] > 0)) return; p.mun[w.id]--; }
    // arco: a força vem do navegador, mas não pode passar do tempo que deu para esticar desde a última flecha
    let forca = 1;
    if (w.arco) {
      const pode = (now - p.lastShot[w.id] - w.rate * 1000) / (w.carga * 1000) + 0.25;
      forca = Math.max(0, Math.min(1, Number(m.f) || 0, pode));
    }
    p.lastShot[w.id] = now;
    if (w.id === BAZOOKA) p.baz--;
    let [ox, oy, oz] = m.o.map(Number), [dx, dy, dz] = m.d.map(Number);
    if (![ox, oy, oz, dx, dy, dz].every(Number.isFinite)) return;
    if ((ox - p.x) ** 2 + (oy - p.y - PLAYER.eye) ** 2 + (oz - p.z) ** 2 > 9) { ox = p.x; oy = p.y + PLAYER.eye; oz = p.z; }
    const len = Math.hypot(dx, dy, dz) || 1; dx /= len; dy /= len; dz /= len;
    p.protectUntil = 0;
    if (w.melee) return this.golpe(p, w, ox, oy, oz, dx, dy, dz);
    const speed = w.arco ? w.speedMin + (w.speed - w.speedMin) * forca : w.speed;
    const dmg = dano ?? (w.arco ? Math.round(w.dmgMin + (w.dmg - w.dmgMin) * forca) : w.dmg);
    for (let i = 0; i < w.pellets; i++) {
      let vx = dx + (Math.random() - 0.5) * 2 * w.spread, vy = dy + (Math.random() - 0.5) * 2 * w.spread, vz = dz + (Math.random() - 0.5) * 2 * w.spread;
      const l = Math.hypot(vx, vy, vz); vx = vx / l * speed; vy = vy / l * speed; vz = vz / l * speed;
      const d = { id: this.dartId++, owner: p.id, team: p.team, w: w.id, dmg, splash: w.splash || 0, x: ox + vx / speed * 0.5, y: oy + vy / speed * 0.5, z: oz + vz / speed * 0.5, vx, vy, vz, age: 0,
        ...(w.gravidade ? { g: w.gravidade } : {}) };
      this.darts.push(d);
      this.broadcast({ t: 'dart', id: d.id, w: w.id, o: p.id, p: [r2(d.x), r2(d.y), r2(d.z)], v: [r2(vx), r2(vy), r2(vz)] });
    }
  }
  // Martelo de Espuma: acerta quem estiver na frente, a até w.alcance, sem parede no meio (pessoas, robôs ou Bilus)
  golpe(p, w, ox, oy, oz, dx, dy, dz) {
    this.broadcast({ t: 'golpe', id: p.id });
    const now = Date.now();
    let alvo = null, melhor = -1;
    for (const t of this.players.values()) {
      if (t === p || !t.alive || (this.teams.length && t.team === p.team)) continue;
      const cx = t.x - ox, cy = Math.max(t.y, Math.min(t.y + alturaDe(t), oy)) - oy, cz = t.z - oz;
      const dist = Math.hypot(cx, cy, cz);
      if (dist > w.alcance + 0.4) continue;
      const mira = dist < 0.8 ? 1 : (cx * dx + cy * dy + cz * dz) / dist;
      if (mira < 0.6) continue; // fora da frente (cerca de 53°)
      if (dist > 0.8 && this.world.rayCast(ox, oy, oz, cx / dist, cy / dist, cz / dist, dist) < dist - 0.45) continue; // parede no meio
      const nota = mira - dist * 0.1;
      if (nota > melhor) { melhor = nota; alvo = t; }
    }
    if (alvo) {
      if (now < alvo.protectUntil || this.state !== 'play') return;
      alvo.hp -= w.dmg;
      this.broadcast({ t: 'hit', id: alvo.id, by: p.id, hp: Math.max(0, alvo.hp), golpe: 1 });
      if (alvo.hp <= 0) this.kill(alvo, p);
      return;
    }
    if (this.inv && this.state === 'play') golpeNosBilus(this, p, [ox, oy, oz], [dx, dy, dz], w.alcance, w.dmg);
  }
  tick() {
    const now = Date.now();
    this.tickN++;
    if (this.humanos === 0) { // sala vazia (sem pessoas): relógio, robôs e Bilus parados
      this.timeLeft = this.roundTime; this.state = 'play'; this.darts = []; this.teamScore.fill(0);
      if (this.inv && (this.inv.vivos.size || this.inv.fase !== 'espera')) zerarInvasao(this);
      return;
    }
    if (this.robos.length) iaRobos(this, now, TICK);
    if (this.inv) passoInvasao(this, now, TICK);
    // Dardos
    const W = this.world;
    const alive = [];
    for (const d of this.darts) {
      const speed = Math.hypot(d.vx, d.vy, d.vz);
      const steps = Math.max(1, Math.ceil(speed * TICK / 0.25));
      const sdt = TICK / steps;
      let ended = false, direct = null, diretoBilus = null;
      for (let s = 0; s < steps && !ended; s++) {
        stepDart(d, sdt); d.age += sdt;
        if (Math.abs(d.x) > W.half + 1 || Math.abs(d.z) > W.half + 1 || d.y > W.height + 20 || d.age > DART_LIFE || W.pointSolid(d.x, d.y, d.z)) { ended = true; break; }
        for (const t of this.players.values()) {
          if (t.id === d.owner || !t.alive) continue;
          if (this.teams.length && t.team === d.team) continue; // sem fogo amigo: o dardo atravessa o colega
          const alt = alturaDe(t); // agachado ou deslizando, o alvo fica mais baixo
          if ((t.x - d.x) ** 2 + (t.z - d.z) ** 2 < 0.55 * 0.55 && d.y >= t.y && d.y <= t.y + alt + 0.1) {
            ended = true;
            if (d.splash) { direct = t; break; } // foguete: dano fica com a explosão
            if (now < t.protectUntil || this.state !== 'play') break;
            const cabeca = d.y >= t.y + alt * 0.7; // tiro na cabeça: o último terço de cima
            t.hp -= cabeca ? Math.round(d.dmg * TIRO_NA_CABECA) : d.dmg;
            this.broadcast({ t: 'hit', id: t.id, by: d.owner, hp: Math.max(0, t.hp), ...(cabeca ? { hs: 1 } : {}) });
            if (t.hp <= 0) this.kill(t, this.players.get(d.owner), null, cabeca);
            break;
          }
        }
        if (!ended && this.inv) { // modo Bilus: o dardo acerta um Bilus?
          const b = acertarBilus(this, d, this.players.get(d.owner));
          if (b) { ended = true; if (d.splash) diretoBilus = b; }
        }
      }
      if (ended) {
        this.broadcast({ t: 'dartEnd', id: d.id, p: [r2(d.x), r2(Math.max(0.02, d.y)), r2(d.z)] });
        if (d.splash) { this.explode(d, direct); if (this.inv && this.state === 'play') explosaoNosBilus(this, d, diretoBilus, this.players.get(d.owner)); }
      }
      else alive.push(d);
    }
    this.darts = alive;
    // Hambúrgueres: pegar e reaparecer
    for (const k of this.kits) {
      if (!k.on) {
        if (now >= k.at) { k.on = true; this.broadcast({ t: 'kit', id: k.id, on: 1 }); }
        continue;
      }
      for (const p of this.players.values()) {
        if (p.robo || !p.alive || p.lanche) continue; // robôs não pegam itens; cada um guarda só 1 hambúrguer
        if ((p.x - k.x) ** 2 + (p.z - k.z) ** 2 < 1.3 * 1.3 && p.y > k.y - 0.6 && p.y < k.y + 1.2) {
          p.lanche = 1; // guardado: come com a tecla F
          k.on = false; k.at = now + HEAL_RESPAWN * 1000;
          this.broadcast({ t: 'kit', id: k.id, on: 0, by: p.id });
          break;
        }
      }
    }
    // Caixas de munição: +1 pente de cada arma (até encher), só para quem já gastou alguma coisa
    for (const c of this.caixas) {
      if (!c.on) {
        if (now >= c.at) { c.on = true; this.broadcast({ t: 'cx', id: c.id, on: 1 }); }
        continue;
      }
      for (const p of this.players.values()) {
        if (p.robo || !p.alive) continue;
        if ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 >= 1.3 * 1.3 || p.y <= c.y - 0.6 || p.y >= c.y + 1.2) continue;
        let pegou = false;
        WEAPONS.forEach((w, i) => {
          if (!usaMunicao(w)) return;
          const max = w.clip * MUNICAO_MAX_PENTES;
          if (p.mun[i] < max) { p.mun[i] = Math.min(max, p.mun[i] + w.clip); pegou = true; }
        });
        if (!pegou) continue;
        c.on = false; c.at = now + CAIXA_VOLTA * 1000;
        this.broadcast({ t: 'cx', id: c.id, on: 0, by: p.id });
        p.conn.send({ t: 'mun', a: p.mun });
        break;
      }
    }
    // Bazucas: aparecer (cada uma num lugar livre) e ser pegas
    this.bazs.forEach((bz, i) => {
      if (!bz.on) {
        if (now < bz.at) return;
        const used = new Set(this.bazs.filter(b => b.on).map(b => b.spot));
        const free = this.world.baz.map((_, k) => k).filter(k => !used.has(k));
        if (!free.length) return;
        bz.on = true; bz.spot = free[Math.floor(Math.random() * free.length)];
        this.broadcast({ t: 'baz', i, on: 1, spot: bz.spot });
        return;
      }
      const [sx, sy, sz] = this.world.baz[bz.spot];
      for (const p of this.players.values()) {
        if (p.robo || !p.alive || p.baz > 0) continue;
        if ((p.x - sx) ** 2 + (p.z - sz) ** 2 < 1.4 * 1.4 && p.y > sy - 0.6 && p.y < sy + 1.2) {
          p.baz = WEAPONS[BAZOOKA].clip; bz.on = false; bz.at = now + BAZOOKA_RESPAWN * 1000;
          this.broadcast({ t: 'baz', i, on: 0, by: p.id, name: p.name, ammo: p.baz });
          log(`[${this.name}] ${p.name} pegou uma bazuca`);
          break;
        }
      }
    });
    // Renascer
    for (const p of this.players.values()) if (!p.alive && p.respawnAt && now >= p.respawnAt && this.state === 'play') { p.respawnAt = 0; this.spawn(p); }
    // Rodada
    if (this.state === 'play') {
      this.timeLeft -= TICK;
      if (this.timeLeft <= 0) {
        this.state = 'end'; this.pause = 8;
        const ranking = [...this.players.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
        const w = ranking[0];
        let teamWin = null;
        if (this.teams.length) {
          const best = Math.max(...this.teamScore);
          const winners = this.teams.filter((t, i) => this.teamScore[i] === best).map(t => t.name);
          teamWin = { names: winners, score: best, all: this.teams.map((t, i) => [t.name, this.teamScore[i], t.color]) };
        }
        const bilus = this.inv ? { resultado: this.resultadoBilus || 'salva', onda: this.inv.onda, invasao: this.inv.invasao } : undefined;
        if (bilus) { teamWin = null; this.inv.vivos.clear(); this.inv.projs = []; this.inv.areas = []; }
        this.broadcast({ t: 'round', s: 'end', winner: w ? w.name : '', k: w ? w.kills : 0, teamWin, bilus,
          top: ranking.filter(p => !p.robo).slice(0, 3).map(p => [p.name, p.kills]) });
        log(`[${this.name}] Fim da rodada. Vencedor: ${teamWin ? teamWin.names.join(' e ') + ' (' + teamWin.score + ')' : (w ? w.name : '-')}`);
        this.fecharPartida();
      }
    } else {
      this.pause -= TICK;
      if (this.pause <= 0) {
        this.state = 'play'; this.timeLeft = this.roundTime; this.darts = []; this.teamScore.fill(0);
        if (this.inv) { zerarInvasao(this); this.resultadoBilus = null; }
        for (const k of this.kits) if (!k.on) { k.on = true; this.broadcast({ t: 'kit', id: k.id, on: 1 }); }
        for (const c of this.caixas) if (!c.on) { c.on = true; this.broadcast({ t: 'cx', id: c.id, on: 1 }); }
        for (const p of this.players.values()) { p.baz = 0; p.lanche = 0; }
        this.bazs.forEach((b, i) => { if (b.on) this.broadcast({ t: 'baz', i, on: 0 }); });
        this.resetBazookas();
        for (const p of this.players.values()) { p.kills = 0; p.deaths = 0; p.respawnAt = 0; this.spawn(p); if (!p.partP) this.abrirParticipacao(p); }
        this.broadcast({ t: 'round', s: 'start' });
        this.sendScores();
      }
    }
    // Estado (15 vezes por segundo)
    if (this.tickN % 2 === 0) {
      const list = [];
      for (const p of this.players.values()) list.push([p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.pitch), p.hp, p.alive ? 1 : 0, p.w, p.m, p.ag || 0]);
      this.broadcast({ t: 's', p: list, tl: Math.max(0, Math.ceil(this.timeLeft)), ...(this.inv ? { b: estadoBilus(this) } : {}) });
    }
  }
  resetBazookas() {
    // aparecem uma de cada vez, com alguns segundos de diferença
    this.bazs = Array.from({ length: this.world.bazCount }, (_, i) => ({ on: false, spot: 0, at: Date.now() + (BAZOOKA_FIRST + i * 5) * 1000 }));
  }
  explode(d, direct) {
    const R = d.splash, owner = this.players.get(d.owner);
    this.broadcast({ t: 'boom', p: [r2(d.x), r2(Math.max(0.05, d.y)), r2(d.z)] });
    if (this.state !== 'play') return;
    const now = Date.now();
    for (const t of [...this.players.values()]) {
      if (!t.alive || t.id === d.owner || now < t.protectUntil) continue;
      if (this.teams.length && t.team === d.team) continue;
      const cy = Math.max(t.y, Math.min(t.y + PLAYER.height, d.y));
      const dist = Math.hypot(t.x - d.x, cy - d.y, t.z - d.z);
      if (t !== direct && dist > R) continue;
      const dmg = t === direct ? 100 : Math.round(15 + 85 * (1 - dist / R));
      t.hp -= dmg;
      this.broadcast({ t: 'hit', id: t.id, by: d.owner, hp: Math.max(0, t.hp) });
      if (t.hp <= 0) this.kill(t, owner);
    }
  }
  kill(victim, killer, autor = null, cabeca = false) { // autor: nome de quem derrubou quando não é um jogador (ex.: "um Bilus")
    victim.alive = false; victim.baz = 0; victim.lanche = 0; victim.ag = 0; victim.hp = 0; victim.deaths++; victim.respawnAt = Date.now() + (victim.robo ? ROBO_VOLTA : RESPAWN_TIME) * 1000;
    if (killer && killer !== victim) { killer.kills++; if (this.teams.length && killer.team >= 0) this.teamScore[killer.team]++; }
    // Ranking (Etapa 7): só derrubada de uma conta sobre outra conta conta (robôs não têm conta)
    if (victim.cont) victim.cont.queda++;
    if (!this.teste && killer && killer !== victim && killer.usuarioId && victim.usuarioId) {
      if (killer.cont) killer.cont.derrubada++;
      ranking.somarDerrubada(killer.usuarioId).catch(e => log('Erro ao somar ponto no ranking: ' + e.message));
    }
    this.broadcast({ t: 'kill', victim: victim.id, killer: killer ? killer.id : 0, vn: victim.name, kn: killer ? killer.name : (autor || '?'), ...(cabeca ? { hs: 1 } : {}) });
    this.sendScores();
  }
}

// Denúncia pelo jogo (Etapa 9). Vai pela conexão do jogo: o servidor sabe quem denuncia, quem e em que sala.
// Limites: a mesma pessoa uma vez a cada 10 min por quem denuncia; no máximo 5 denúncias a cada 10 min.
const denunciasFeitas = new Map(); // id da conta -> [{ alvo, quando }]
setInterval(() => { const lim = Date.now() - 600000; for (const [k, l] of denunciasFeitas) { const f = l.filter(d => d.quando > lim); if (f.length) denunciasFeitas.set(k, f); else denunciasFeitas.delete(k); } }, 600000).unref();
function denunciar(room, p, m) {
  const responder = (ok, msg) => p.conn.send({ t: 'denuncia', ok, msg });
  const alvo = typeof m.id === 'number' ? room.players.get(m.id) : null;
  const motivo = typeof m.motivo === 'number' ? MOTIVOS_DENUNCIA[m.motivo] : null;
  if (!p.usuarioId) return responder(false, 'Visitantes não podem denunciar. Crie uma conta com um convite.');
  if (alvo && alvo.visitante) return responder(false, 'Visitantes não têm conta para denunciar.');
  if (!alvo || !alvo.usuarioId) return responder(false, 'Esse jogador não está mais na sala.');
  if (alvo === p) return responder(false, 'Você não pode denunciar a si mesmo.');
  if (!motivo) return responder(false, 'Escolha o motivo da denúncia.');
  const lim = Date.now() - 600000;
  const feitas = (denunciasFeitas.get(p.usuarioId) || []).filter(d => d.quando > lim);
  if (feitas.some(d => d.alvo === alvo.usuarioId)) return responder(false, `Você já denunciou ${alvo.name} há pouco. O administrador vai olhar.`);
  if (feitas.length >= 5) return responder(false, 'Você já mandou muitas denúncias. Espere um pouco.');
  feitas.push({ alvo: alvo.usuarioId, quando: Date.now() });
  denunciasFeitas.set(p.usuarioId, feitas);
  db.q(`insert into denuncias (denuncias_usuario, denuncias_usuario_denunciado, denuncias_motivo, denuncias_sala) values ($1, $2, $3, $4)`,
    [p.usuarioId, alvo.usuarioId, motivo, room.name])
    .then(() => { log(`Denúncia: ${p.name} denunciou ${alvo.name} (${motivo}) na sala "${room.name}"`); responder(true, `Denúncia de ${alvo.name} enviada. O administrador vai olhar. Obrigado!`); })
    .catch(e => { log('Erro ao gravar denúncia: ' + e.message); responder(false, 'Não deu para enviar a denúncia agora. Tente de novo.'); });
}

// Quem está jogando: id da conta -> { conn, room, player }. Uma partida por conta: entrar de novo
// (outra aba ou outro computador) desconecta a janela antiga.
const jogando = new Map();
const LOOK_PADRAO = 'm.0.0.0.0.1.9.1.6.9.1.7.0.1';
function expulsar(conn, titulo, msg) {
  conn.send({ t: 'closed', titulo, msg });
  setTimeout(() => conn.close(), 200);
}
// Desconecta a conta do jogo (senha trocada, punição, outra aba...). Tira o jogador da sala NA HORA
// (antes de fechar a conexão), para o nome dele ficar livre. Usado também pelo painel na Etapa 8.
function derrubarUsuario(usuarioId, titulo, msg) {
  const j = jogando.get(usuarioId);
  if (!j) return;
  jogando.delete(usuarioId);
  if (j.room.players.has(j.player.id)) j.room.remove(j.player);
  expulsar(j.conn, titulo, msg);
}

function onConnection(conn, usuario, tokenHash) {
  let room = null, player = null;
  conn.onmessage = raw => {
    if (raw.length > 4096) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (!player) {
      if (m.t !== 'join') return;
      const name = usuario.apelido; // o nome no jogo é sempre o apelido da conta
      const roomName = cleanRoom(m.room);
      let look = typeof m.look === 'string' && LOOK_RE.test(m.look) ? m.look : null;
      if (look && look !== usuario.visual) {
        if (!usuario.visitante) contas.salvarVisual(usuario.id, look).catch(e => log('Erro ao salvar o visual: ' + e.message));
        usuario.visual = look;
        for (const c of cacheSessoes.values()) if (c.u && c.u.id === usuario.id) c.u.visual = look;
      }
      look ??= usuario.visual && LOOK_RE.test(usuario.visual) ? usuario.visual : LOOK_PADRAO;
      const r = rooms.get(roomName);
      if (!r) { conn.send({ t: 'error', msg: `A sala "${roomName}" não existe. Escolha uma sala da lista.` }); return; }
      if (usuario.visitante && !r.teste) { conn.send({ t: 'error', msg: `Visitantes só jogam na sala "${SALA_TESTE.titulo}".` }); return; }
      if (r.expulsos.has(usuario.id)) { conn.send({ t: 'error', msg: `O dono tirou você da sala "${r.name}". Escolha outra sala.` }); return; }
      const livre = (r.dono && r.dono.id === usuario.id) || usuario.papel === 'administrador';
      if (r.senha && !livre) {
        const chave = 'conta ' + usuario.id, min = limiteSenhaSala.bloqueado(chave);
        if (min) { conn.send({ t: 'error', senha: true, msg: `Muitas senhas erradas. Espere ${min} min e tente de novo.` }); return; }
        if (normalizarSenhaSala(m.senha) !== normalizarSenhaSala(r.senha)) {
          if (m.senha) limiteSenhaSala.errou(chave);
          conn.send({ t: 'error', senha: true, msg: m.senha ? 'Senha da sala errada. Confira com quem criou a sala.' : `A sala "${r.name}" tem senha. Digite a senha para entrar.` });
          return;
        }
        limiteSenhaSala.acertou(chave);
      }
      if (r.humanos >= MAX_PLAYERS) { conn.send({ t: 'error', msg: `A sala "${roomName}" está cheia (${MAX_PLAYERS} jogadores). Escolha outra sala.` }); return; }
      let team = -1;
      if (r.modo === 'robos' || r.modo === 'bilus') team = 0; // Robôs e Bilus: todas as pessoas na Tropa AUEBA
      else if (r.teams.length) {
        team = Number(m.team);
        if (!Number.isInteger(team) || team < 0 || team >= r.teams.length) { conn.send({ t: 'error', msg: 'Escolha um time para entrar.' }); return; }
      }
      const antes = jogando.get(usuario.id);
      if (antes && antes.conn !== conn)
        derrubarUsuario(usuario.id, 'Você entrou em outro lugar', 'Você abriu o jogo em outra aba ou em outro computador, então esta janela foi desconectada.');
      room = r;
      player = room.add(conn, name, look, team);
      // chave: quem está jogando (conta ou visitante). usuarioId: só contas (ranking, participações, denúncias)
      Object.assign(player, { chave: usuario.id, visitante: !!usuario.visitante, usuarioId: usuario.visitante ? null : usuario.id, tokenHash, entrouEm: Date.now(), ganhouDia: false });
      jogando.set(usuario.id, { conn, room, player }); conn.entrou = true;
      room.abrirParticipacao(player);
      return;
    }
    room.onMessage(player, m);
  };
  conn.onclose = () => {
    if (room && player && room.players.has(player.id)) room.remove(player);
    const j = jogando.get(usuario.id);
    if (j && j.conn === conn) jogando.delete(usuario.id);
  };
}

// A cada minuto: derruba quem saiu da conta, teve a sessão vencida ou foi punido;
// e dá +1 convite a quem já jogou 3 minutos hoje.
const TEMPO_PARA_CONVITE = Number(process.env.TEMPO_CONVITE_MS) || 3 * 60000; // variável só para os testes
setInterval(async () => {
  try {
    const lista = [...jogando.entries()].filter(([, j]) => !j.player.visitante); // visitante não tem sessão no banco
    if (!lista.length) return;
    const validas = await contas.sessoesValidas([...new Set(lista.map(([, j]) => j.player.tokenHash))]);
    for (const [id, j] of lista) {
      if (validas.has(j.player.tokenHash)) continue;
      esquecerUsuario(id);
      const punicao = await contas.punicaoAtiva(id);
      derrubarUsuario(id, punicao ? 'Conta bloqueada' : 'Sessão encerrada', punicao || 'A sua sessão terminou. Entre de novo para continuar jogando.');
    }
    for (const [id, j] of lista) {
      if (!jogando.has(id) || j.player.ganhouDia || Date.now() - j.player.entrouEm < TEMPO_PARA_CONVITE) continue;
      j.player.ganhouDia = true;
      if (await convites.ganharDoDia(id)) log(`${j.player.name} ganhou +1 convite por jogar hoje`);
    }
  } catch (e) { log('Erro na conferência das sessões em jogo: ' + e.message); }
}, Number(process.env.CONFERIR_SESSOES_MS) || 60000).unref();

// Derruba conexões sem resposta (ex.: Wi-Fi caiu)
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    for (const p of r.players.values()) if (now - p.conn.lastSeen > 10000) { p.conn.socket.destroy(); p.conn.closed(); }
    if (!r.teste && r.humanos === 0 && now - r.emptySince > SALA_VAZIA_MS) r.closeRoom();
  }
}, 3000);

// Sala aberta a visitantes (Etapa 13): sempre no ar, no maior mapa, todos contra todos
function abrirSalaTeste() {
  const maior = [...mapIndex.values()].sort((a, b) => b.sx * b.sz - a.sx * a.sz)[0];
  rooms.set(SALA_TESTE.nome, new Room(SALA_TESTE.nome, [], SALA_TESTE.minutos * 60, maior ? maior.id : 'classic', { teste: true, titulo: SALA_TESTE.titulo }));
}
if (SALA_TESTE_LIGADA) abrirSalaTeste();

function log(s) { console.log(new Date().toLocaleTimeString('pt-BR') + '  ' + s); }

server.listen(PORT, HOST, () => {
  console.log('\n==============================================');
  console.log('  AUEBA — servidor ligado na porta ' + PORT + (HOST === '0.0.0.0' ? '' : ' (só em ' + HOST + ')'));
  console.log('==============================================');
  if (process.env.ENDERECO_PUBLICO) console.log('  Endereço do jogo:  ' + process.env.ENDERECO_PUBLICO);
  else {
    console.log('  Neste computador:  http://localhost:' + PORT);
    if (HOST === '0.0.0.0') for (const list of Object.values(os.networkInterfaces())) for (const a of list || [])
      if (a.family === 'IPv4' && !a.internal) console.log('  Jogadores na rede: http://' + a.address + ':' + PORT);
  }
  if (!SMTP) console.log('  Aviso: envio de e-mail desligado (falta SMTP_HOST/SMTP_USUARIO). "Esqueci minha senha" não manda e-mail.');
  const base = process.env.ENDERECO_PUBLICO || ('http://localhost:' + PORT);
  console.log('\n  PAINEL DO ADMINISTRADOR (com a conta de administrador):\n  ' + base + '/admin');
  console.log('\n  Para desligar: feche esta janela ou aperte Ctrl+C\n');
});
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`\nA porta ${PORT} já está em uso. Use outra, ex.: node server.js ${PORT + 1}\n`);
  else console.error(e);
  process.exit(1);
});
