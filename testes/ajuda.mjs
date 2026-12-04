// Funções comuns dos testes. Os testes apagam o banco: só rodam num banco cujo nome termine em "_teste".
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { abrirBanco, migrar } from '../banco.js';

export const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const URL_TESTE = process.env.DATABASE_URL || '';
if (!/\/[a-z0-9_]*_teste(\?|$)/.test(URL_TESTE)) {
  console.error('Defina DATABASE_URL apontando para um banco cujo nome termine em _teste (ex.: aueba_teste).');
  process.exit(1);
}

// Banco zerado e com as migrações aplicadas
export async function bancoLimpo({ migrado = true } = {}) {
  const db = abrirBanco(URL_TESTE);
  await db.q('drop schema public cascade');
  await db.q('create schema public');
  if (migrado) await migrar(db);
  return db;
}

// Liga o server.js de verdade numa porta, usando o banco de teste
export function ligarServidor(porta, env = {}) {
  const p = spawn(process.execPath, ['server.js'], {
    cwd: BASE,
    env: { ...process.env, PORT: String(porta), HOST: '127.0.0.1', DATABASE_URL: URL_TESTE, ENDERECO_PUBLICO: '', SALA_TESTE: 'nao', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let saida = '';
  p.stdout.on('data', d => { saida += d; }); p.stderr.on('data', d => { saida += d; });
  return new Promise((ok, erro) => {
    const t = setInterval(() => { if (saida.includes('servidor ligado')) { clearInterval(t); ok({ p, saida: () => saida, url: `http://127.0.0.1:${porta}` }); } }, 50);
    p.on('exit', c => { clearInterval(t); erro(new Error('o servidor saiu (código ' + c + '):\n' + saida)); });
  });
}
export const desligar = s => new Promise(ok => {
  if (s.p.exitCode !== null) return ok();
  s.p.removeAllListeners('exit'); s.p.on('exit', ok); s.p.kill();
});

// Pedido HTTP simples que devolve { status, json, headers, cookie }
export async function pedir(url, { metodo = 'GET', corpo, cookie, headers = {} } = {}) {
  const r = await fetch(url, {
    method: metodo, redirect: 'manual',
    headers: { ...(cookie ? { cookie } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const texto = await r.text();
  let json = null; try { json = JSON.parse(texto); } catch { /* não é JSON */ }
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  return { status: r.status, json, texto, headers: r.headers, setCookie: sc, cookie: sc.map(c => c.split(';')[0]).filter(c => !c.endsWith('=')).join('; ') };
}

// ---------------- Servidor de e-mail falso (SMTP com STARTTLS e AUTH LOGIN) ----------------
// Guarda as mensagens recebidas em .mensagens. Cria um certificado próprio para 127.0.0.1;
// o server.js de teste confia nele por NODE_EXTRA_CA_CERTS (a verificação do TLS continua ligada).
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import tls from 'node:tls';
import { execFileSync } from 'node:child_process';

export function smtpFalso(porta) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'smtp-'));
  const key = path.join(pasta, 'chave.pem'), cert = path.join(pasta, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1',
    '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  const opcoesTls = { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  const estado = { mensagens: [], logins: [], certificado: cert, pasta };
  const servidor = net.createServer(cru => {
    let sock = cru, buffer = '', emDados = false, dados = '', passoAuth = 0, seguro = false;
    const escrever = l => sock.write(l + '\r\n');
    const aoDado = d => {
      buffer += d.toString('utf8');
      for (;;) {
        if (emDados) {
          const fim = buffer.indexOf('\r\n.\r\n');
          if (fim < 0) return;
          dados += buffer.slice(0, fim); buffer = buffer.slice(fim + 5); emDados = false;
          estado.mensagens.push({ texto: dados, seguro }); dados = ''; escrever('250 recebido');
          continue;
        }
        const i = buffer.indexOf('\r\n');
        if (i < 0) return;
        const linha = buffer.slice(0, i); buffer = buffer.slice(i + 2);
        if (passoAuth === 1) { estado.logins.push({ usuario: Buffer.from(linha, 'base64').toString() }); passoAuth = 2; escrever('334 UGFzc3dvcmQ6'); continue; }
        if (passoAuth === 2) { estado.logins.at(-1).senha = Buffer.from(linha, 'base64').toString(); passoAuth = 0; escrever('235 ok'); continue; }
        const cmd = linha.split(' ')[0].toUpperCase();
        if (cmd === 'EHLO') { escrever('250-teste'); if (!seguro) escrever('250-STARTTLS'); escrever('250 AUTH LOGIN'); }
        else if (cmd === 'STARTTLS') {
          escrever('220 pronto');
          sock.removeListener('data', aoDado);
          sock = new tls.TLSSocket(cru, { isServer: true, ...opcoesTls });
          sock.on('data', aoDado); sock.on('error', () => {}); seguro = true;
        }
        else if (cmd === 'AUTH') { passoAuth = 1; escrever('334 VXNlcm5hbWU6'); }
        else if (cmd === 'MAIL' || cmd === 'RCPT') escrever('250 ok');
        else if (cmd === 'DATA') { emDados = true; escrever('354 pode mandar'); }
        else if (cmd === 'QUIT') { escrever('221 tchau'); sock.end(); }
        else escrever('500 ?');
      }
    };
    cru.on('data', aoDado); cru.on('error', () => {});
    escrever('220 smtp falso');
  });
  return new Promise(ok => servidor.listen(porta, '127.0.0.1', () => ok({
    ...estado, get mensagens() { return estado.mensagens; },
    env: { SMTP_HOST: '127.0.0.1', SMTP_PORTA: String(porta), SMTP_USUARIO: 'aueba@aueba.com.br', SMTP_SENHA: 'senha-do-email', SMTP_TLS: 'starttls', NODE_EXTRA_CA_CERTS: cert },
    async esperarMensagem(n, ms = 8000) { const t = Date.now(); while (estado.mensagens.length < n && Date.now() - t < ms) await new Promise(r => setTimeout(r, 50)); return estado.mensagens[n - 1]; },
    fechar: () => new Promise(r => { servidor.close(() => r()); fs.rmSync(pasta, { recursive: true, force: true }); }),
  })));
}
// Corpo de uma mensagem (decodifica o base64) e assunto
export function lerMensagem(texto) {
  const [cab, corpo] = texto.split('\r\n\r\n');
  const assunto = (/^Subject: (.*)$/m.exec(cab) || [])[1] || '';
  const decod = assunto.replace(/=\?UTF-8\?B\?([^?]+)\?=/g, (_, b) => Buffer.from(b, 'base64').toString('utf8'));
  return { cabecalho: cab, assunto: decod, corpo: Buffer.from(corpo.replace(/\s/g, ''), 'base64').toString('utf8') };
}

// ---------------- Bot do jogo (WebSocket com o cookie da sessão) ----------------
// Devolve { ws, msgs, esperar(tipo, ms), aberto, fechou } — "esperar" resolve com a primeira mensagem do tipo.
export function conectarJogo(base, cookie, { origin } = {}) {
  const url = base.replace(/^http/, 'ws') + '/ws';
  const headers = { ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}) };
  const ws = new WebSocket(url, { headers });
  const msgs = [];
  const bot = { ws, msgs, fechou: false, erro: false };
  ws.onmessage = e => { try { msgs.push(JSON.parse(e.data)); } catch { /* */ } };
  ws.onerror = () => { bot.erro = true; };
  ws.onclose = () => { bot.fechou = true; };
  bot.aberto = new Promise(ok => { ws.onopen = () => ok(true); const t = setInterval(() => { if (bot.fechou || bot.erro) { clearInterval(t); ok(false); } }, 20); });
  bot.esperar = async (tipo, ms = 5000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const m = msgs.find(x => x.t === tipo); if (m) return m; await new Promise(r => setTimeout(r, 25)); }
    return null;
  };
  bot.entrar = (sala, extra = {}) => ws.send(JSON.stringify({ t: 'join', name: 'Qualquer', look: 'f.1.1.1.0.1.7.4.7.10.1.42.1.1', room: sala, team: -1, ...extra }));
  return bot;
}
