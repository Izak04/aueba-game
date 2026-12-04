// Testes da Etapa 2 (contas, login e sessões). Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { hashSenha, conferirSenha, validarApelido, validarEmail, validarSenha, criarContas, hashToken } from '../contas.js';
import { BASE, URL_TESTE, bancoLimpo, ligarServidor, desligar, pedir } from './ajuda.mjs';

let db, contas, srv, B;
before(async () => {
  db = await bancoLimpo();
  contas = criarContas(db);
  srv = await ligarServidor(3104);
  B = srv.url;
});
after(async () => { if (srv) await desligar(srv); await db.fechar(); });

const entrar = (email, senha, headers = {}) => pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email, senha }, headers });

test('senha: scrypt confere a certa e recusa a errada', async () => {
  const h = await hashSenha('banana123');
  assert.match(h, /^scrypt\$32768\$8\$1\$/);
  assert.notEqual(h, await hashSenha('banana123'), 'o sal deve mudar a cada hash');
  assert.equal(await conferirSenha('banana123', h), true);
  assert.equal(await conferirSenha('banana124', h), false);
  assert.equal(await conferirSenha('banana123', 'lixo'), false);
});

test('validações de apelido, e-mail e senha', () => {
  assert.equal(validarApelido('João_10'), null);
  assert.ok(validarApelido('ab'));
  assert.ok(validarApelido('com espaço'));
  assert.ok(validarApelido('a'.repeat(17)));
  assert.equal(validarEmail('  Ana@Exemplo.com '), null);
  assert.ok(validarEmail('ana@'));
  assert.ok(validarSenha('1234567'));
  assert.equal(validarSenha('12345678'), null);
});

test('login: senha certa cria sessão com cookie seguro; errada não', async () => {
  await contas.criarUsuario({ apelido: 'Ana', email: 'ana@exemplo.com', senha: 'senha-da-ana' });
  const errada = await entrar('ana@exemplo.com', 'outra-senha');
  assert.equal(errada.status, 401);
  assert.equal(errada.json.error, 'E-mail ou senha errados.');
  const inexistente = await entrar('ninguem@exemplo.com', 'senha-da-ana');
  assert.equal(inexistente.json.error, 'E-mail ou senha errados.', 'não pode revelar se o e-mail existe');
  const certa = await entrar('ANA@Exemplo.com', 'senha-da-ana', { 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '10.0.0.1' });
  assert.equal(certa.status, 200);
  assert.equal(certa.json.apelido, 'Ana');
  const ck = certa.setCookie.find(c => c.startsWith('aueba_sessao='));
  for (const parte of ['HttpOnly', 'SameSite=Lax', 'Max-Age=2592000', 'Secure', 'Path=/']) assert.ok(ck.includes(parte), `falta ${parte} no cookie`);
  // no banco fica só o hash do token
  const token = ck.split(';')[0].split('=')[1];
  assert.ok(await db.um('select 1 from sessoes where sessoes_token = $1', [hashToken(token)]));
  assert.equal(await db.um('select 1 from sessoes where sessoes_token = $1', [token]), null);
});

test('/api/eu mostra a conta logada e nada de senha', async () => {
  const { cookie } = await entrar('ana@exemplo.com', 'senha-da-ana');
  const eu = await pedir(B + '/api/eu', { cookie });
  assert.equal(eu.status, 200);
  assert.deepEqual(Object.keys(eu.json).sort(), ['apelido', 'id', 'papel', 'visual']);
  assert.equal(eu.json.papel, 'jogador');
  assert.equal((await pedir(B + '/api/eu')).status, 401);
  assert.equal((await pedir(B + '/api/eu', { cookie: 'aueba_sessao=inventado' })).status, 401);
});

test('sessão vencida não vale; sair apaga a sessão', async () => {
  const a = await entrar('ana@exemplo.com', 'senha-da-ana');
  await db.q(`update sessoes set sessoes_expira_em = now() - interval '1 minute' where sessoes_token = $1`, [hashToken(a.cookie.split('=')[1])]);
  assert.equal((await pedir(B + '/api/eu', { cookie: a.cookie })).status, 401);
  const b = await entrar('ana@exemplo.com', 'senha-da-ana');
  const s = await pedir(B + '/api/sair', { metodo: 'POST', cookie: b.cookie });
  assert.equal(s.status, 200);
  assert.ok(s.setCookie.some(c => c.startsWith('aueba_sessao=;') && c.includes('Max-Age=0')));
  assert.equal((await pedir(B + '/api/eu', { cookie: b.cookie })).status, 401);
  assert.equal(await db.um('select 1 from sessoes where sessoes_token = $1', [hashToken(b.cookie.split('=')[1])]), null);
});

test('conta suspensa ou banida não entra, e a sessão aberta cai', async () => {
  const u = await contas.criarUsuario({ apelido: 'Beto', email: 'beto@exemplo.com', senha: 'senha-do-beto' });
  const { cookie } = await entrar('beto@exemplo.com', 'senha-do-beto');
  assert.equal((await pedir(B + '/api/eu', { cookie })).status, 200);
  await db.q(`insert into punicoes (punicoes_usuario, punicoes_tipo, punicoes_motivo, punicoes_termina_em)
    values ($1, 'suspensao', 'teste', now() + interval '1 day')`, [u.usuarios_id]);
  assert.equal((await pedir(B + '/api/eu', { cookie })).status, 401, 'a sessão aberta deveria cair');
  assert.equal((await db.um('select count(*)::int n from sessoes where sessoes_usuario = $1', [u.usuarios_id])).n, 0);
  const susp = await entrar('beto@exemplo.com', 'senha-do-beto');
  assert.equal(susp.status, 403);
  assert.match(susp.json.error, /suspensa até .*Motivo: teste/);
  await db.q('update punicoes set punicoes_revogada_em = now() where punicoes_usuario = $1', [u.usuarios_id]);
  assert.equal((await entrar('beto@exemplo.com', 'senha-do-beto')).status, 200, 'suspensão revogada deve liberar');
  await db.q(`insert into punicoes (punicoes_usuario, punicoes_tipo) values ($1, 'banimento')`, [u.usuarios_id]);
  const ban = await entrar('beto@exemplo.com', 'senha-do-beto');
  assert.equal(ban.status, 403);
  assert.match(ban.json.error, /banida/);
  // suspensão que já acabou não vale mais
  const c = await contas.criarUsuario({ apelido: 'Caio', email: 'caio@exemplo.com', senha: 'senha-do-caio' });
  await db.q(`insert into punicoes (punicoes_usuario, punicoes_tipo, punicoes_termina_em) values ($1, 'suspensao', now() - interval '1 hour')`, [c.usuarios_id]);
  assert.equal((await entrar('caio@exemplo.com', 'senha-do-caio')).status, 200);
});

test('5 senhas erradas bloqueiam o IP por 10 minutos (e só aquele IP)', async () => {
  const ip = { 'X-Forwarded-For': '9.9.9.9' };
  for (let i = 0; i < 5; i++) assert.equal((await entrar('ana@exemplo.com', 'errada', ip)).status, 401);
  const bloq = await entrar('ana@exemplo.com', 'senha-da-ana', ip);
  assert.equal(bloq.status, 429);
  assert.match(bloq.json.error, /Espere 10 min/);
  assert.equal((await entrar('ana@exemplo.com', 'senha-da-ana', { 'X-Forwarded-For': '8.8.8.8' })).status, 200);
});

test('pedido de outro site é recusado', async () => {
  const fora = await entrar('ana@exemplo.com', 'senha-da-ana', { Origin: 'https://site-malvado.com' });
  assert.equal(fora.status, 403);
  assert.equal((await entrar('ana@exemplo.com', 'senha-da-ana', { Origin: B })).status, 200);
});

test('endereço malformado não derruba o servidor', async () => {
  assert.equal((await pedir(B + '/%E0')).status, 400);
  assert.equal((await pedir(B + '/termos')).status, 200);
  assert.equal(srv.p.exitCode, null);
});

test('/entrar: logado volta para onde ia; sem destino ou endereço de fora vira /jogar', async () => {
  assert.equal((await pedir(B + '/entrar')).status, 200);
  const { cookie } = await entrar('ana@exemplo.com', 'senha-da-ana');
  const r1 = await pedir(B + '/entrar?volta=%2Fpersonagem.html', { cookie });
  assert.equal(r1.status, 302); assert.equal(r1.headers.get('location'), '/personagem.html');
  const r2 = await pedir(B + '/entrar?volta=%2F%2Fsite-malvado.com', { cookie });
  assert.equal(r2.headers.get('location'), '/jogar');
  const r3 = await pedir(B + '/entrar?volta=https%3A%2F%2Fsite-malvado.com', { cookie });
  assert.equal(r3.headers.get('location'), '/jogar');
  assert.equal((await pedir(B + '/entrar', { cookie })).headers.get('location'), '/jogar');
});

test('painel: só a conta de administrador abre (a senha antiga saiu na Etapa 8)', async () => {
  const jog = await entrar('ana@exemplo.com', 'senha-da-ana');
  // sem nenhuma conta de administrador, o painel explica como criar uma
  const semAdm = await pedir(B + '/admin', { cookie: jog.cookie });
  assert.equal(semAdm.status, 403); assert.match(semAdm.texto, /criar-admin/);
  assert.equal((await pedir(B + '/api/login', { metodo: 'POST', corpo: { senha: 'qualquer' } })).status, 401, 'a rota da senha antiga não existe mais');
  assert.equal((await pedir(B + '/login.html')).headers.get('location'), '/admin');
  await contas.criarUsuario({ apelido: 'Chefe', email: 'chefe@exemplo.com', senha: 'senha-do-chefe', papel: 'administrador' });
  const semLogin = await pedir(B + '/admin');
  assert.equal(semLogin.status, 302); assert.equal(semLogin.headers.get('location'), '/entrar?volta=%2Fadmin');
  const jogPainel = await pedir(B + '/admin', { cookie: jog.cookie });
  assert.equal(jogPainel.status, 403); assert.match(jogPainel.texto, /só do administrador/);
  assert.equal((await pedir(B + '/api/admin/info', { cookie: jog.cookie })).status, 403);
  assert.equal((await pedir(B + '/api/admin/info')).status, 401);
  const adm = await entrar('chefe@exemplo.com', 'senha-do-chefe');
  assert.equal(adm.json.papel, 'administrador');
  const info = await pedir(B + '/api/admin/info', { cookie: adm.cookie });
  assert.equal(info.status, 200); assert.equal(info.json.conta, 'Chefe');
  assert.equal((await pedir(B + '/admin', { cookie: adm.cookie })).status, 200);
  assert.equal((await pedir(B + '/editor.js', { cookie: adm.cookie })).status, 200);
  assert.equal((await pedir(B + '/editor.js')).status, 302);
});

test('ferramentas/criar-admin.mjs cria o administrador pelo terminal', async () => {
  const rodar = entradas => new Promise(ok => {
    const p = spawn(process.execPath, ['ferramentas/criar-admin.mjs'], { cwd: BASE, env: { ...process.env, DATABASE_URL: URL_TESTE }, stdio: ['pipe', 'pipe', 'pipe'] });
    let saida = ''; p.stdout.on('data', d => { saida += d; }); p.stderr.on('data', d => { saida += d; });
    let i = 0;
    const enviar = () => { if (i < entradas.length) { p.stdin.write(entradas[i++] + '\n'); setTimeout(enviar, 400); } };
    setTimeout(enviar, 600);
    p.on('exit', c => ok({ c, saida }));
  });
  const r = await rodar(['dona@exemplo.com', 'Dona', 'senha-da-dona', 'senha-da-dona']);
  assert.equal(r.c, 0, r.saida);
  assert.match(r.saida, /conta de administrador "Dona" criada/);
  assert.ok(!r.saida.includes('senha-da-dona'), 'a senha não pode aparecer na tela');
  assert.equal((await entrar('dona@exemplo.com', 'senha-da-dona')).json.papel, 'administrador');
  // e-mail que já existe: vira administrador
  const r2 = await rodar(['ana@exemplo.com', 's']);
  assert.match(r2.saida, /"Ana" agora é administrador/);
});

test('criar-admin num terminal de verdade mostra as perguntas e esconde só a senha', async () => {
  // "script" dá ao programa um terminal (como no SSH); o teste anterior usa entrada por pipe
  const r = await new Promise(ok => {
    const p = spawn('script', ['-qfec', 'node ferramentas/criar-admin.mjs', '/dev/null'],
      { cwd: BASE, env: { ...process.env, DATABASE_URL: URL_TESTE }, stdio: ['pipe', 'pipe', 'pipe'] });
    let saida = ''; p.stdout.on('data', d => { saida += d; });
    const entradas = ['tty@exemplo.com', 'TtyAdm', 'senha-do-tty', 'senha-do-tty'];
    let i = 0;
    const enviar = () => { if (i < entradas.length) { p.stdin.write(entradas[i++] + '\r'); setTimeout(enviar, 700); } };
    setTimeout(enviar, 1000);
    p.on('exit', c => ok({ c, saida }));
  });
  const limpa = r.saida.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
  for (const p of ['E-mail: tty@exemplo.com', 'Apelido (3 a 16 letras, números ou _): TtyAdm', 'Senha (mínimo de 8 caracteres): ', 'Repita a senha: '])
    assert.ok(limpa.includes(p), `não apareceu na tela: "${p}"\n${limpa}`);
  assert.ok(!r.saida.includes('senha-do-tty'), 'a senha apareceu na tela');
  assert.match(limpa, /conta de administrador "TtyAdm" criada/);
});
