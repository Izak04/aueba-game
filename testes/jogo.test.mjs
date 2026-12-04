// Testes da Etapa 4 (jogo fechado: login em tudo e no WebSocket). Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarContas } from '../contas.js';
import { bancoLimpo, ligarServidor, desligar, pedir, conectarJogo } from './ajuda.mjs';

let db, contas, srv, B, ana, chefe;
const espera = ms => new Promise(r => setTimeout(r, ms));
const entrar = async (email, senha) => (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email, senha } })).cookie;

before(async () => {
  db = await bancoLimpo();
  contas = criarContas(db);
  // conferência das sessões a cada 0,4 s e convite do dia depois de 1 s de jogo (em produção: 1 min e 3 min)
  srv = await ligarServidor(3106, { CONFERIR_SESSOES_MS: '400', TEMPO_CONVITE_MS: '1000' });
  B = srv.url;
  await contas.criarUsuario({ apelido: 'Ana', email: 'ana@exemplo.com', senha: 'senha-da-ana' });
  await contas.criarUsuario({ apelido: 'Chefe', email: 'chefe@exemplo.com', senha: 'senha-do-chefe', papel: 'administrador' });
  ana = await entrar('ana@exemplo.com', 'senha-da-ana');
  chefe = await entrar('chefe@exemplo.com', 'senha-do-chefe');
  const r = await pedir(B + '/api/admin/room', { metodo: 'POST', cookie: chefe, corpo: { name: 'praca', map: 'classic', teams: 0, minutes: 30 } });
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
});
after(async () => { if (srv) await desligar(srv); await db.fechar(); });

test('sem login: páginas levam para /entrar, APIs e arquivos do jogo respondem 401', async () => {
  const casos = [
    ['/jogar', 302, '/entrar?volta=%2Fjogar'],
    ['/personagem?jogo=1', 302, '/entrar?volta=%2Fpersonagem%3Fjogo%3D1'],
    ['/bilus.html', 302, '/entrar?volta=%2Fbilus.html'],
  ];
  for (const [p, st, loc] of casos) {
    const r = await pedir(B + p);
    assert.equal(r.status, st, p); assert.equal(r.headers.get('location'), loc, p);
  }
  // (character.js, bilus.js, three.js e shared/game-data.js são públicos desde a Etapa 5: a home usa)
  for (const p of ['/api/rooms', '/api/maps', '/api/mapdata/classic', '/game.js', '/voxel-render.js', '/shared/world.js', '/personagem-app.js'])
    assert.equal((await pedir(B + p)).status, 401, p);
  for (const p of ['/', '/entrar', '/termos', '/privacidade', '/esqueci', '/convite/x', '/estilo-conta.css'])
    assert.equal((await pedir(B + p)).status, 200, p);
});

test('com login: lobby, criador e arquivos abrem', async () => {
  const lobby = await pedir(B + '/jogar', { cookie: ana });
  assert.equal(lobby.status, 200); assert.match(lobby.texto, /game\.js/);
  assert.equal((await pedir(B + '/personagem', { cookie: ana })).status, 200);
  const antigo = await pedir(B + '/personagem.html?jogo=1', { cookie: ana });
  assert.equal(antigo.headers.get('location'), '/personagem?jogo=1');
  assert.equal((await pedir(B + '/index.html', { cookie: ana })).headers.get('location'), '/jogar');
  for (const p of ['/game.js', '/vendor/three.module.js', '/api/rooms', '/api/maps']) assert.equal((await pedir(B + p, { cookie: ana })).status, 200, p);
  assert.equal((await pedir(B + '/api/nao-existe', { cookie: ana })).status, 404);
});

test('WebSocket recusa quem não entrou e quem vem de outro site', async () => {
  const sem = conectarJogo(B, null);
  assert.equal(await sem.aberto, false, 'sem login não pode abrir o WebSocket');
  const fora = conectarJogo(B, ana, { origin: 'https://site-malvado.com' });
  assert.equal(await fora.aberto, false, 'outro site não pode abrir o WebSocket');
  const inventado = conectarJogo(B, 'aueba_sessao=inventado');
  assert.equal(await inventado.aberto, false);
});

test('no jogo, o nome é o apelido da conta e o visual fica salvo na conta', async () => {
  const bot = conectarJogo(B, ana, { origin: B });
  assert.equal(await bot.aberto, true);
  bot.entrar('praca', { name: 'OutroNome', look: 'm.3.0.0.1.2.5.2.4.8.2.21.3.0' });
  const w = await bot.esperar('welcome');
  assert.equal(w.name, 'Ana');
  await espera(200);
  assert.equal((await db.um(`select usuarios_visual from usuarios where usuarios_apelido = 'Ana'`)).usuarios_visual, 'm.3.0.0.1.2.5.2.4.8.2.21.3.0');
  assert.equal((await pedir(B + '/api/eu', { cookie: ana })).json.visual, 'm.3.0.0.1.2.5.2.4.8.2.21.3.0');
  bot.ws.close(); await espera(200);
});

test('/api/eu/visual salva só código válido', async () => {
  assert.equal((await pedir(B + '/api/eu/visual', { metodo: 'POST', cookie: ana, corpo: { visual: 'lixo' } })).status, 400);
  assert.equal((await pedir(B + '/api/eu/visual', { metodo: 'POST', cookie: ana, corpo: { visual: 'f.1.1.1.0.1.7.4.7.10.1.42.1.1' } })).status, 200);
  assert.equal((await pedir(B + '/api/eu', { cookie: ana })).json.visual, 'f.1.1.1.0.1.7.4.7.10.1.42.1.1');
  assert.equal((await pedir(B + '/api/eu/visual', { metodo: 'POST', corpo: { visual: 'f.1.1.1.0.1.7.4.7.10.1.42.1.1' } })).status, 401);
});

test('a mesma conta entrando em outra aba derruba a janela antiga', async () => {
  const a1 = conectarJogo(B, ana); await a1.aberto; a1.entrar('praca'); assert.ok(await a1.esperar('welcome'));
  const ana2 = await entrar('ana@exemplo.com', 'senha-da-ana'); // outro computador = outra sessão
  const a2 = conectarJogo(B, ana2); await a2.aberto; a2.entrar('praca');
  const w2 = await a2.esperar('welcome'); assert.ok(w2);
  assert.equal(w2.name, 'Ana', 'a janela nova deveria entrar como "Ana", não "Ana2"');
  const aviso = await a1.esperar('closed');
  assert.ok(aviso, 'a janela antiga deveria receber "closed"');
  assert.equal(aviso.titulo, 'Você entrou em outro lugar');
  await espera(400);
  assert.equal(a1.fechou, true); assert.equal(a2.fechou, false);
  const sala = (await pedir(B + '/api/rooms', { cookie: chefe })).json.find(r => r.name === 'praca');
  assert.equal(sala.players, 1, 'a Ana deveria aparecer uma vez só na sala');
  a2.ws.close(); await espera(200);
});

test('quem sai da conta ou é punido durante o jogo é desconectado', async () => {
  const c = await entrar('ana@exemplo.com', 'senha-da-ana');
  const bot = conectarJogo(B, c); await bot.aberto; bot.entrar('praca'); assert.ok(await bot.esperar('welcome'));
  await pedir(B + '/api/sair', { metodo: 'POST', cookie: c });
  const fim = await bot.esperar('closed', 3000);
  assert.ok(fim, 'deveria ser desconectado depois de sair da conta');
  assert.equal(fim.titulo, 'Sessão encerrada');
  // punição
  await contas.criarUsuario({ apelido: 'Beto', email: 'beto@exemplo.com', senha: 'senha-do-beto' });
  const beto = await entrar('beto@exemplo.com', 'senha-do-beto');
  const b = conectarJogo(B, beto); await b.aberto; b.entrar('praca'); assert.ok(await b.esperar('welcome'));
  const u = await db.um(`select usuarios_id from usuarios where usuarios_apelido = 'Beto'`);
  await db.q(`insert into punicoes (punicoes_usuario, punicoes_tipo, punicoes_motivo, punicoes_termina_em) values ($1, 'suspensao', 'teste de punição', now() + interval '1 day')`, [u.usuarios_id]);
  const pun = await b.esperar('closed', 3000);
  assert.ok(pun, 'deveria ser desconectado ao ser punido');
  assert.equal(pun.titulo, 'Conta bloqueada'); assert.match(pun.msg, /suspensa até .*teste de punição/);
  assert.equal((await pedir(B + '/jogar', { cookie: beto })).status, 302, 'a sessão do punido não vale mais');
});

test('jogar alguns minutos dá +1 convite por dia (uma vez só)', async () => {
  await contas.criarUsuario({ apelido: 'Caio', email: 'caio@exemplo.com', senha: 'senha-do-caio' });
  await db.q(`update usuarios set usuarios_convite = 2 where usuarios_apelido = 'Caio'`);
  const caio = await entrar('caio@exemplo.com', 'senha-do-caio');
  const bot = conectarJogo(B, caio); await bot.aberto; bot.entrar('praca'); assert.ok(await bot.esperar('welcome'));
  // mantém o bot "vivo" (o servidor derruba conexões mudas depois de 10 s)
  const vivo = setInterval(() => bot.ws.send(JSON.stringify({ t: 'p', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, w: 0, m: 0, l: 1 })), 200);
  await espera(2500);
  clearInterval(vivo);
  const saldo = (await db.um(`select usuarios_convite from usuarios where usuarios_apelido = 'Caio'`)).usuarios_convite;
  assert.equal(saldo, 3, 'deveria ganhar exatamente 1 convite');
  bot.ws.close();
});
