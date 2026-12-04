// AUEBA — envio de e-mail por SMTP, sem dependências (node:net + node:tls).
// Configuração (em /etc/aueba.env): SMTP_HOST, SMTP_PORTA (587), SMTP_USUARIO, SMTP_SENHA.
// SMTP_TLS: "starttls" (padrão, porta 587), "tls" (porta 465) ou "nenhum" (só para testes locais).
import net from 'node:net';
import tls from 'node:tls';
import crypto from 'node:crypto';

const b64 = s => Buffer.from(String(s), 'utf8').toString('base64');
const cabecalhoUtf8 = s => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`;
const quebrar76 = s => s.replace(/.{1,76}/g, '$&\r\n');

export function configuracaoSmtp(env = process.env) {
  if (!env.SMTP_HOST || !env.SMTP_USUARIO) return null;
  return {
    host: env.SMTP_HOST, porta: Number(env.SMTP_PORTA || 587), usuario: env.SMTP_USUARIO, senha: env.SMTP_SENHA || '',
    tls: env.SMTP_TLS || 'starttls', remetente: env.SMTP_REMETENTE || env.SMTP_USUARIO, nome: env.SMTP_NOME || 'AUEBA',
  };
}

// Monta a mensagem (texto puro, UTF-8, corpo em base64)
export function montarMensagem({ de, nome, para, assunto, texto }) {
  const dominio = de.split('@')[1] || 'localhost';
  return [
    `From: ${cabecalhoUtf8(nome)} <${de}>`,
    `To: <${para}>`,
    `Subject: ${cabecalhoUtf8(assunto)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@${dominio}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    quebrar76(b64(texto.replace(/\r?\n/g, '\r\n'))),
  ].join('\r\n');
}

// Conversa SMTP: manda um comando e espera a resposta com o código esperado
function conversa(socketInicial, tempoMax) {
  let sock = null, buffer = '', pendente = null;
  const aoDado = d => {
    buffer += d.toString('utf8');
    // resposta completa = linha no formato "NNN texto" (as linhas "NNN-texto" continuam)
    const linhas = buffer.split('\r\n');
    for (let i = 0; i < linhas.length - 1; i++) {
      if (/^\d{3}( |$)/.test(linhas[i])) {
        const resposta = linhas.slice(0, i + 1).join('\n');
        buffer = linhas.slice(i + 1).join('\r\n');
        const p = pendente; pendente = null;
        if (p) { clearTimeout(p.t); p.ok(resposta); }
        return;
      }
    }
  };
  const aoErro = e => { const p = pendente; pendente = null; if (p) { clearTimeout(p.t); p.erro(e); } };
  const ligar = s => { sock = s; s.on('data', aoDado); s.on('error', aoErro); };
  ligar(socketInicial);
  const ler = () => new Promise((ok, erro) => {
    pendente = { ok, erro, t: setTimeout(() => aoErro(new Error('o servidor de e-mail não respondeu')), tempoMax) };
  });
  return {
    get socket() { return sock; },
    trocarSocket(s) { sock.removeListener('data', aoDado); buffer = ''; ligar(s); },
    async enviar(linha, codigo) {
      const p = ler();
      if (linha !== null) sock.write(linha + '\r\n');
      const r = await p;
      if (!r.startsWith(String(codigo))) throw new Error(`resposta inesperada do servidor de e-mail: ${r.split('\n').pop()}`);
      return r;
    },
  };
}

export async function enviarEmail(cfg, { para, assunto, texto }, tempoMax = 20000) {
  if (!cfg) throw new Error('o envio de e-mail não está configurado (SMTP_HOST e SMTP_USUARIO)');
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(para)) throw new Error('destinatário inválido');
  const abrir = () => new Promise((ok, erro) => {
    const s = cfg.tls === 'tls'
      ? tls.connect({ host: cfg.host, port: cfg.porta, ...(net.isIP(cfg.host) ? {} : { servername: cfg.host }) }, () => ok(s))
      : net.connect({ host: cfg.host, port: cfg.porta }, () => ok(s));
    s.once('error', erro);
    s.setTimeout(tempoMax, () => s.destroy(new Error('tempo esgotado na conexão com o servidor de e-mail')));
  });
  const s0 = await abrir();
  const c = conversa(s0, tempoMax);
  try {
    await c.enviar(null, 220);
    const nomeLocal = cfg.remetente.split('@')[1] || 'localhost';
    let ehlo = await c.enviar(`EHLO ${nomeLocal}`, 250);
    if (cfg.tls === 'starttls') {
      if (!/STARTTLS/i.test(ehlo)) throw new Error('o servidor de e-mail não oferece STARTTLS');
      await c.enviar('STARTTLS', 220);
      const seguro = await new Promise((ok, erro) => {
        const t = tls.connect({ socket: c.socket, host: cfg.host, ...(net.isIP(cfg.host) ? {} : { servername: cfg.host }) }, () => ok(t));
        t.once('error', erro);
      });
      c.trocarSocket(seguro);
      ehlo = await c.enviar(`EHLO ${nomeLocal}`, 250);
    }
    if (cfg.senha) {
      await c.enviar('AUTH LOGIN', 334);
      await c.enviar(b64(cfg.usuario), 334);
      await c.enviar(b64(cfg.senha), 235);
    }
    await c.enviar(`MAIL FROM:<${cfg.remetente}>`, 250);
    await c.enviar(`RCPT TO:<${para}>`, 250);
    await c.enviar('DATA', 354);
    await c.enviar(montarMensagem({ de: cfg.remetente, nome: cfg.nome, para, assunto, texto }) + '\r\n.', 250);
    await c.enviar('QUIT', 221).catch(() => {});
  } finally {
    c.socket.destroy();
  }
}
