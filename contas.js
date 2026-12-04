// AUEBA — contas, senhas e sessões (Etapa 2).
// Senhas com scrypt (node:crypto). Sessão = token aleatório no cookie; no banco fica só o hash sha-256.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { apelidoProibido } from './filtro.js';

const scrypt = promisify(crypto.scrypt);
export const SESSAO_COOKIE = 'aueba_sessao';
export const SESSAO_DIAS = 30;
export const RECUPERACAO_POR_HORA = 3;

// ---------------- Senhas ----------------
// Formato guardado: scrypt$N$r$p$sal$hash (sal e hash em base64). 32 MB de memória por cálculo.
const N = 32768, R = 8, P = 1, TAM = 64;
export async function hashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const h = await scrypt(String(senha).normalize('NFKC'), sal, TAM, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${R}$${P}$${sal.toString('base64')}$${h.toString('base64')}`;
}
export async function conferirSenha(senha, guardado) {
  const partes = String(guardado || '').split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const [, n, r, p, sal, hash] = partes;
  const esperado = Buffer.from(hash, 'base64');
  const h = await scrypt(String(senha).normalize('NFKC'), Buffer.from(sal, 'base64'), esperado.length,
    { N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 });
  return crypto.timingSafeEqual(h, esperado);
}
// Hash de mentira, para o login levar o mesmo tempo quando o e-mail não existe
let hashFalso = null;
export async function gastarTempo(senha) {
  hashFalso ??= await hashSenha('senha-que-ninguem-usa');
  await conferirSenha(senha, hashFalso);
}

// ---------------- Validação ----------------
export const SENHA_MIN = 8;
export function validarSenha(s) {
  s = String(s || '');
  if (s.length < SENHA_MIN) return `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`;
  if (s.length > 200) return 'A senha é comprida demais.';
  return null;
}
export const normalizarEmail = e => String(e || '').trim().toLowerCase();
export function validarEmail(e) {
  e = normalizarEmail(e);
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return 'Digite um e-mail válido.';
  return null;
}
// Apelido: 3 a 16 letras (com ou sem acento), números ou _. O filtro de palavrões fica em filtro.js.
export function validarApelido(a) {
  a = String(a || '').trim();
  if (!/^[\p{L}\p{N}_]{3,16}$/u.test(a)) return 'O apelido precisa ter de 3 a 16 letras, números ou _ (sem espaços).';
  return null;
}

// ---------------- Tokens e cookies ----------------
export const novoToken = () => crypto.randomBytes(32).toString('base64url');
export const hashToken = t => crypto.createHash('sha256').update(String(t)).digest('hex');

export function cookieSessao(token, maxAgeSeg, https) {
  return `${SESSAO_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeg}` + (https ? '; Secure' : '');
}

// ---------------- Operações no banco ----------------
// Punição em vigor: não revogada e sem fim (banimento) ou com fim no futuro (suspensão).
const PUNICAO_ATIVA = `
  select punicoes_tipo, punicoes_termina_em, punicoes_motivo from punicoes
  where punicoes_usuario = $1 and punicoes_revogada_em is null
    and (punicoes_termina_em is null or punicoes_termina_em > now())
  order by (punicoes_tipo = 'banimento') desc, punicoes_termina_em desc nulls first limit 1`;

export function mensagemPunicao(p) {
  if (!p) return null;
  if (p.punicoes_tipo === 'banimento') return 'Esta conta foi banida.' + (p.punicoes_motivo ? ` Motivo: ${p.punicoes_motivo}` : '');
  const ate = new Date(p.punicoes_termina_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
  return `Esta conta está suspensa até ${ate}.` + (p.punicoes_motivo ? ` Motivo: ${p.punicoes_motivo}` : '');
}

export function criarContas(db) {
  return {
    async criarUsuario({ apelido, email, senha, papel = 'jogador' }, cliente = db.pool) {
      const erro = validarApelido(apelido) || apelidoProibido(apelido, { administrador: papel === 'administrador' })
        || validarEmail(email) || validarSenha(senha);
      if (erro) throw Object.assign(new Error(erro), { publico: true });
      try {
        const r = await cliente.query(`
          insert into usuarios (usuarios_apelido, usuarios_email, usuarios_senha, usuarios_papel, usuarios_termo_aceito_em)
          values ($1, $2, $3, $4, now()) returning usuarios_id, usuarios_apelido, usuarios_papel`,
        [String(apelido).trim(), normalizarEmail(email), await hashSenha(senha), papel]);
        return r.rows[0];
      } catch (e) {
        if (e.code === '23505') {
          const msg = String(e.constraint).includes('apelido') ? 'Esse apelido já está em uso.' : 'Já existe uma conta com esse e-mail.';
          throw Object.assign(new Error(msg), { publico: true });
        }
        throw e;
      }
    },

    // Confere e-mail e senha. Devolve { usuario } ou { erro }.
    async entrar(email, senha) {
      const u = await db.um('select * from usuarios where lower(usuarios_email) = $1', [normalizarEmail(email)]);
      if (!u) { await gastarTempo(senha); return { erro: 'E-mail ou senha errados.' }; }
      if (!(await conferirSenha(senha, u.usuarios_senha))) return { erro: 'E-mail ou senha errados.' };
      const p = mensagemPunicao(await db.um(PUNICAO_ATIVA, [u.usuarios_id]));
      if (p) return { erro: p, punido: true };
      await db.q('update usuarios set usuarios_acesso_em = now() where usuarios_id = $1', [u.usuarios_id]);
      return { usuario: u };
    },

    async criarSessao(usuarioId) {
      const token = novoToken();
      await db.q(`insert into sessoes (sessoes_usuario, sessoes_token, sessoes_expira_em)
        values ($1, $2, now() + make_interval(days => $3))`, [usuarioId, hashToken(token), SESSAO_DIAS]);
      return token;
    },

    // Usuário dono da sessão, ou null (sessão inexistente, vencida ou conta punida).
    async lerSessao(token) {
      if (!token || token.length > 100) return null;
      const r = await db.um(`
        select u.usuarios_id id, u.usuarios_apelido apelido, u.usuarios_papel papel, u.usuarios_visual visual,
               s.sessoes_id, s.sessoes_uso_em
        from sessoes s join usuarios u on u.usuarios_id = s.sessoes_usuario
        where s.sessoes_token = $1 and s.sessoes_expira_em > now()`, [hashToken(token)]);
      if (!r) return null;
      const p = await db.um(PUNICAO_ATIVA, [r.id]);
      if (p) { await db.q('delete from sessoes where sessoes_usuario = $1', [r.id]); return null; }
      // marca o uso no máximo uma vez por hora (para não gravar a cada pedido)
      if (Date.now() - new Date(r.sessoes_uso_em).getTime() > 3600000)
        await db.q('update sessoes set sessoes_uso_em = now() where sessoes_id = $1', [r.sessoes_id]);
      return { id: r.id, apelido: r.apelido, papel: r.papel, visual: r.visual };
    },

    // ----- Recuperação de senha -----
    // Cria um link de recuperação (1 hora). Devolve { token, usuario } ou null (e-mail sem conta, conta banida
    // ou pedidos demais na última hora). Quem chama responde sempre a mesma coisa, para não revelar quem tem conta.
    async pedirRecuperacao(email) {
      const u = await db.um('select usuarios_id, usuarios_apelido, usuarios_email from usuarios where lower(usuarios_email) = $1', [normalizarEmail(email)]);
      if (!u) return null;
      const p = await db.um(PUNICAO_ATIVA, [u.usuarios_id]);
      if (p && p.punicoes_tipo === 'banimento') return null;
      // contar e gravar juntos, com uma trava por conta: pedidos ao mesmo tempo não passam do limite
      return db.transacao(async c => {
        await c.query('select pg_advisory_xact_lock(7272702, $1::int)', [u.usuarios_id]);
        const n = (await c.query(`select count(*)::int n from recuperacoes where recuperacoes_usuario = $1 and recuperacoes_criada_em > now() - interval '1 hour'`, [u.usuarios_id])).rows[0];
        if (n.n >= RECUPERACAO_POR_HORA) return { demais: true, usuario: u };
        const token = novoToken();
        await c.query(`insert into recuperacoes (recuperacoes_usuario, recuperacoes_token, recuperacoes_expira_em)
          values ($1, $2, now() + interval '1 hour')`, [u.usuarios_id, hashToken(token)]);
        return { token, usuario: u };
      });
    },
    async recuperacaoValida(token) {
      if (!token || token.length > 100) return false;
      return !!(await db.um(`select 1 from recuperacoes where recuperacoes_token = $1 and recuperacoes_usada_em is null and recuperacoes_expira_em > now()`, [hashToken(token)]));
    },
    // Troca a senha usando o link. Apaga todas as sessões da conta e invalida os outros links.
    async redefinirSenha(token, senha) {
      const erro = validarSenha(senha);
      if (erro) throw Object.assign(new Error(erro), { publico: true });
      const novoHash = await hashSenha(senha);
      return db.transacao(async c => {
        const r = await c.query(`select recuperacoes_id, recuperacoes_usuario from recuperacoes
          where recuperacoes_token = $1 and recuperacoes_usada_em is null and recuperacoes_expira_em > now() for update`, [hashToken(String(token || ''))]);
        if (!r.rowCount) throw Object.assign(new Error('Esse link não vale mais (ele vale 1 hora e só pode ser usado uma vez). Peça um novo em "Esqueci minha senha".'), { publico: true });
        const usuarioId = r.rows[0].recuperacoes_usuario;
        await c.query('update usuarios set usuarios_senha = $2 where usuarios_id = $1', [usuarioId, novoHash]);
        await c.query('update recuperacoes set recuperacoes_usada_em = now() where recuperacoes_usuario = $1 and recuperacoes_usada_em is null', [usuarioId]);
        await c.query('delete from sessoes where sessoes_usuario = $1', [usuarioId]);
        return usuarioId;
      });
    },

    // ----- Jogo (Etapa 4) -----
    salvarVisual: (usuarioId, visual) => db.q('update usuarios set usuarios_visual = $2 where usuarios_id = $1', [usuarioId, visual]),
    // Das sessões informadas (hash do token), quais ainda valem: existem, não venceram e a conta não está punida
    async sessoesValidas(hashes) {
      if (!hashes.length) return new Set();
      const r = await db.todos(`select s.sessoes_token from sessoes s
        where s.sessoes_token = any($1) and s.sessoes_expira_em > now()
          and not exists (select 1 from punicoes p where p.punicoes_usuario = s.sessoes_usuario and p.punicoes_revogada_em is null
            and (p.punicoes_termina_em is null or p.punicoes_termina_em > now()))`, [hashes]);
      return new Set(r.map(x => x.sessoes_token));
    },
    // Mensagem da punição em vigor (ou null)
    punicaoAtiva: async usuarioId => mensagemPunicao(await db.um(PUNICAO_ATIVA, [usuarioId])),

    sair: token => token ? db.q('delete from sessoes where sessoes_token = $1', [hashToken(token)]) : null,
    sairDeTudo: usuarioId => db.q('delete from sessoes where sessoes_usuario = $1', [usuarioId]),
    limparVencidas: () => db.q('delete from sessoes where sessoes_expira_em < now()'),
    existeAdministrador: async () => !!(await db.um(`select 1 from usuarios where usuarios_papel = 'administrador' limit 1`)),
  };
}
