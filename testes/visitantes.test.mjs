// Testes da Etapa 13: visitantes (sem cadastro) na sala "Mundo Aberto". Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarContas } from '../contas.js';
import { NOMES_VISITANTE } from '../visitantes.js';
import { WEAPONS } from '../public/shared/game-data.js';
import { bancoLimpo, ligarServidor, desligar, pedir, conectarJogo } from './ajuda.mjs';

let db, contas, srv, B;
const espera = ms => new Promise(r => setTimeout(r, ms));
const visitante = nome => pedir(B + '/api/visitante', { metodo: 'POST', corpo: { nome } });
async function conta(apelido) {
  await contas.criarUsuario({ apelido, email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido });
  return (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido } })).cookie;
}
async function entrarNaSala(cookie, sala = 'Mundo Aberto') {
  const b = conectarJogo(B, cookie); assert.ok(await b.aberto, 'WebSocket recusado'); b.entrar(sala);
  return b;
}
before(async () => {
  db = await bancoLimpo(); contas = criarContas(db);
  srv = await ligarServidor(3118, { SALA_TESTE: '', SALA_VAZIA_MS: '500', CONFERIR_SESSOES_MS: '700' }); B = srv.url;
});
after(async () => { if (srv) await desligar(srv); await db.fechar(); });

test('a lista traz nomes sorteados, e só vale nome da lista', async () => {
  const j = (await pedir(B + '/api/visitante')).json;
  assert.equal(j.aberta, true); assert.equal(j.sala, 'Mundo Aberto'); assert.equal(j.nomes.length, 8);
  assert.ok(j.nomes.every(n => NOMES_VISITANTE.includes(n)));
  assert.ok(NOMES_VISITANTE.every(n => n.includes(' ') && n.length <= 24), 'todo nome tem espaço (apelido de conta não tem)');
  assert.equal(new Set(NOMES_VISITANTE).size, NOMES_VISITANTE.length);
  for (const ruim of ['Meu Nome', '', null, 5, { a: 1 }]) assert.equal((await visitante(ruim)).status, 400);
  const r = await visitante('Bolo de Cenoura');
  assert.equal(r.status, 200); assert.match(r.setCookie[0], /aueba_visitante=.+HttpOnly; SameSite=Lax/);
});

test('o visitante abre só o jogo e o personagem; o resto continua fechado', async () => {
  const c = (await visitante('Pamonha Turbo')).cookie;
  const st = async (u, o = {}) => (await pedir(B + u, { cookie: c, ...o })).status;
  assert.deepEqual(await Promise.all(['/jogar', '/personagem', '/game.js', '/shared/world.js', '/api/eu'].map(u => st(u))), [200, 200, 200, 200, 200]);
  for (const u of ['/convites', '/ranking', '/admin', '/editor.html']) assert.equal(await st(u), 302, u);
  for (const u of ['/api/convites', '/api/maps', '/api/admin/info', '/api/admin/jogadores']) assert.equal(await st(u), 401, u);
  for (const u of ['/api/salas', '/api/salas/expulsar', '/api/convites']) assert.equal(await st(u, { metodo: 'POST', corpo: { nome: 'x', sala: 'mundo-aberto' } }), 401, u);
  const eu = (await pedir(B + '/api/eu', { cookie: c })).json;
  assert.equal(eu.apelido, 'Pamonha Turbo'); assert.equal(eu.papel, 'visitante');
  assert.equal((await pedir(B + '/game.js')).status, 401, 'sem nada, o jogo continua fechado');
  assert.equal((await pedir(B + '/api/eu', { cookie: 'aueba_visitante=inventado' })).status, 401);
  const salas = (await pedir(B + '/api/rooms', { cookie: c })).json;
  assert.equal(salas.length, 1); assert.equal(salas[0].titulo, 'Mundo Aberto'); assert.equal(salas[0].max, 30); assert.equal(salas[0].teste, true);
  await pedir(B + '/api/sair', { metodo: 'POST', cookie: c });
  assert.equal((await pedir(B + '/api/eu', { cookie: c })).status, 401, 'sair apaga a entrada');
});

test('visitantes jogam com o próprio personagem, repetem nomes, e o visitante não entra em outra sala', async () => {
  const ana = await conta('Ana');
  await pedir(B + '/api/salas', { metodo: 'POST', cookie: ana, corpo: { nome: 'da-ana', mapa: 'classic', modo: 'todos', minutos: 15 } });
  const c1 = (await visitante('Capivara Zen')).cookie, c2 = (await visitante('Capivara Zen')).cookie;
  const fora = await entrarNaSala(c1, 'da-ana');
  assert.match((await fora.esperar('error')).msg, /só jogam na sala/); fora.ws.close();
  const a = await entrarNaSala(c1), wa = await a.esperar('welcome');
  const b = await entrarNaSala(c2), wb = await b.esperar('welcome');
  assert.equal(wa.room, 'Mundo Aberto'); assert.equal(wa.name, 'Capivara Zen'); assert.equal(wb.name, 'Capivara Zen 2');
  assert.equal(wb.players.find(p => p.id === wa.id).a, 'f.1.1.1.0.1.7.4.7.10.1.42.1.1', 'o personagem escolhido aparece');
  // o mapa é o maior do servidor e o visitante consegue baixá-lo
  const maior = (await pedir(B + '/api/maps', { cookie: ana })).json.sort((x, y) => y.sx * y.sz - x.sx * x.sz)[0];
  assert.equal(wa.map.name, maior.name);
  assert.equal((await pedir(B + '/api/mapdata/' + wa.map.key, { cookie: c1 })).status, 200);
  // passa a conferência das sessões (0,7 s) sem ser derrubado
  const vivo = setInterval(() => { for (const x of [a, b]) x.ws.send('{"t":"p"}'); }, 200);
  await espera(1800); clearInterval(vivo);
  assert.ok(!a.fechou && !b.fechou, 'visitante foi derrubado pela conferência de sessões');
  a.ws.close(); b.ws.close(); await espera(300);
});

test('derrubada na Mundo Aberto conta no placar da partida e não no ranking (conta contra visitante)', async () => {
  const beto = await conta('Beto'), v = (await visitante('Tatu Bolado')).cookie;
  const a = await entrarNaSala(beto), wa = await a.esperar('welcome');
  const b = await entrarNaSala(v), wb = await b.esperar('welcome');
  // fica no ar, longe do chão, um na frente do outro
  const pa = { x: 0, y: 45, z: 0 }, pb = { x: 0, y: 45, z: 3 };
  const t = setInterval(() => {
    a.ws.send(JSON.stringify({ t: 'p', ...pa, yaw: 0, pitch: 0, w: 1, m: 0, l: wa.me.life }));
    b.ws.send(JSON.stringify({ t: 'p', ...pb, yaw: 0, pitch: 0, w: 1, m: 0, l: wb.me.life }));
  }, 100);
  await espera(1800);
  for (let i = 0; i < 2; i++) { a.ws.send(JSON.stringify({ t: 'shoot', w: 1, o: [0, 46.65, 0], d: [0, -0.2, 1] })); await espera(1000); }
  clearInterval(t);
  const placar = [...a.msgs].reverse().find(m => m.t === 'score').list.find(l => l[0] === wa.id);
  assert.equal(placar[2], 1, 'deveria valer 1 ponto no placar da partida');
  b.ws.send(JSON.stringify({ t: 'denuncia', id: wa.id, motivo: 0 }));
  assert.equal((await b.esperar('denuncia')).ok, false);
  a.ws.close(); b.ws.close(); await espera(400);
  for (const tab of ['pontuacoes', 'participacoes', 'denuncias']) assert.equal((await db.um(`select count(*)::int n from ${tab}`)).n, 0, tab);
  assert.equal((await db.um('select count(*)::int n from usuarios')).n, 2, 'visitante não vira conta');
});

test('a sala não fecha vazia, e quem o administrador tira não volta', async () => {
  await espera(4500); // a sala vazia comum fecharia em 0,5 s
  await contas.criarUsuario({ apelido: 'Chefe', email: 'chefe@exemplo.com', senha: 'senha-Chefe', papel: 'administrador' });
  const adm = (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email: 'chefe@exemplo.com', senha: 'senha-Chefe' } })).cookie;
  const v = (await visitante('Meia Furada')).cookie;
  const b = await entrarNaSala(v), w = await b.esperar('welcome');
  assert.ok(w, 'a sala deveria continuar aberta');
  assert.equal((await pedir(B + '/api/salas/expulsar', { metodo: 'POST', cookie: adm, corpo: { sala: 'mundo-aberto', jogador: w.id } })).status, 200);
  assert.ok(await b.esperar('closed'));
  const de = await entrarNaSala(v);
  assert.match((await de.esperar('error')).msg, /tirou você/); de.ws.close();
});

test('com SALA_TESTE=nao, tudo fica fechado; a Home tem link em todas as páginas', async () => {
  const s2 = await ligarServidor(3119, { SALA_TESTE: 'nao' });
  try {
    assert.equal((await pedir(s2.url + '/api/visitante')).json.aberta, false);
    assert.equal((await pedir(s2.url + '/api/visitante', { metodo: 'POST', corpo: { nome: 'Meia Furada' } })).status, 404);
    assert.equal((await pedir(s2.url + '/testar')).headers.get('location'), '/');
  } finally { await desligar(s2); }
  for (const p of ['/entrar', '/esqueci', '/termos', '/privacidade', '/convite/abc', '/redefinir/abc', '/testar']) assert.match((await pedir(B + p)).texto, /class="ir-inicio" href="\/"/, p);
  assert.ok(!WEAPONS[0].scope && WEAPONS[1].scope, 'a mira de rifle é só do Mega Trovão');
});
