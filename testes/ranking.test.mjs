// Testes da Etapa 7 (contagem do ranking, partidas e participações). Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarContas } from '../contas.js';
import { criarRanking } from '../ranking.js';
import { bancoLimpo, ligarServidor, desligar, pedir, conectarJogo } from './ajuda.mjs';

let db, contas, ranking, srv, B;
const sessoes = {};
const espera = ms => new Promise(r => setTimeout(r, ms));
async function conta(apelido, papel = 'jogador') {
  if (sessoes[apelido]) return sessoes[apelido];
  const email = apelido.toLowerCase() + '@exemplo.com';
  await contas.criarUsuario({ apelido, email, senha: 'senha-' + apelido, papel });
  sessoes[apelido] = (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email, senha: 'senha-' + apelido }, headers: { 'X-Forwarded-For': '10.7.' + Object.keys(sessoes).length + '.1' } })).cookie;
  return sessoes[apelido];
}

// Bot que fica parado no ar (x, 40, z), mandando a posição 10 vezes por segundo, com a "vida" atual
async function botNoAr(cookie, sala, x, z) {
  const bot = conectarJogo(B, cookie); await bot.aberto;
  bot.entrar(sala);
  const w = await bot.esperar('welcome');
  assert.ok(w, 'o bot não entrou na sala');
  bot.id = w.id; bot.life = w.me.life;
  bot.pos = { x, y: 40, z };
  bot.timer = setInterval(() => {
    for (const m of bot.msgs) if (m.t === 'spawn' && m.id === bot.id) bot.life = m.life;
    bot.ws.send(JSON.stringify({ t: 'p', ...bot.pos, yaw: 0, pitch: 0, w: 1, m: 0, l: bot.life }));
  }, 100);
  bot.sair = () => { clearInterval(bot.timer); bot.ws.close(); };
  return bot;
}
// Atira com o Mega Trovão (50 de dano) na direção +z, da altura dos olhos
const atirar = bot => bot.ws.send(JSON.stringify({ t: 'shoot', w: 1, o: [bot.pos.x, bot.pos.y + 1.65, bot.pos.z], d: [0, 0, 1] }));
async function derrubar(atirador, alvo) {
  const antes = atirador.msgs.filter(m => m.t === 'kill' && m.victim === alvo.id).length;
  for (let i = 0; i < 6; i++) {
    atirar(atirador); await espera(950);
    if (atirador.msgs.filter(m => m.t === 'kill' && m.victim === alvo.id).length > antes) return true;
  }
  return false;
}

before(async () => {
  db = await bancoLimpo(); contas = criarContas(db); ranking = criarRanking(db);
  srv = await ligarServidor(3110);
  B = srv.url;
  const chefe = await conta('Chefe', 'administrador');
  const r = await pedir(B + '/api/admin/room', { metodo: 'POST', cookie: chefe, corpo: { name: 'campo', map: 'campinho', teams: 0, minutes: 30 } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
});
after(async () => { if (srv) await desligar(srv); await db.fechar(); });

test('uma derrubada soma 1 ponto na semana para quem derrubou; quem caiu não perde nada', async () => {
  const ana = await conta('Ana'), beto = await conta('Beto');
  const a = await botNoAr(ana, 'campo', 0, 0);
  const b = await botNoAr(beto, 'campo', 0, 4);
  await espera(1700); // passa a proteção de quem acabou de nascer
  assert.equal(await derrubar(a, b), true, 'a Ana deveria derrubar o Beto');
  await espera(300);
  const r = (await pedir(B + '/api/ranking', { cookie: ana })).json;
  assert.deepEqual(r.top[0], { posicao: 1, apelido: 'Ana', pontos: 1 });
  assert.equal(r.eu.posicao, 1); assert.equal(r.eu.pontos, 1);
  assert.ok(!r.top.some(l => l.apelido === 'Beto'), 'quem caiu não ganha ponto');
  const p = await db.um(`select pontuacoes_valor, pontuacoes_derrubada, pontuacoes_semana from pontuacoes join usuarios on usuarios_id = pontuacoes_usuario where usuarios_apelido = 'Ana'`);
  assert.equal(p.pontuacoes_valor, 1); assert.equal(p.pontuacoes_derrubada, 1);
  assert.equal(p.pontuacoes_semana, r.semana);
  // mais uma
  await espera(3500); // o Beto renasce em 3 s (e tem 1,5 s de proteção)
  assert.equal(await derrubar(a, b), true);
  await espera(300);
  assert.equal((await pedir(B + '/api/ranking')).json.top[0].pontos, 2);
  a.sair(); b.sair();
});

test('partida e participações ficam registradas, com derrubadas e quedas', async () => {
  await espera(600); // os dois saíram: a sala esvaziou e a partida fechou
  const partes = await db.todos(`
    select u.usuarios_apelido apelido, p.participacoes_derrubada d, p.participacoes_queda q, p.participacoes_saiu_em is not null saiu,
           pa.partidas_terminada_em is not null partida_terminou, pa.partidas_modo modo, s.salas_nome sala, m.mapas_chave mapa
    from participacoes p join usuarios u on u.usuarios_id = p.participacoes_usuario
    join partidas pa on pa.partidas_id = p.participacoes_partida
    left join salas s on s.salas_id = pa.partidas_sala left join mapas m on m.mapas_id = pa.partidas_mapa
    order by u.usuarios_apelido`);
  assert.deepEqual(partes, [
    { apelido: 'Ana', d: 2, q: 0, saiu: true, partida_terminou: true, modo: 'todos', sala: 'campo', mapa: 'campinho' },
    { apelido: 'Beto', d: 0, q: 2, saiu: true, partida_terminou: true, modo: 'todos', sala: 'campo', mapa: 'campinho' },
  ]);
  // na próxima vez que alguém entra, é outra partida
  const c = await botNoAr(await conta('Caio'), 'campo', 10, 10);
  await espera(400);
  assert.equal((await db.um('select count(*)::int n from partidas')).n, 2);
  assert.equal((await db.um('select count(*)::int n from partidas where partidas_terminada_em is null')).n, 1);
  c.sair();
});

test('/ranking pede login; a página abre para quem entrou', async () => {
  const r = await pedir(B + '/ranking');
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/entrar?volta=%2Franking');
  const ok = await pedir(B + '/ranking', { cookie: await conta('Ana') });
  assert.equal(ok.status, 200); assert.match(ok.texto, /Ranking da semana/);
  const api = (await pedir(B + '/api/ranking')).json;
  assert.match(api.fim, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal((new Date(api.fim) - new Date(api.semana)) / 86400000, 6, 'a semana vai de segunda a domingo');
});

test('pontos de Bilus somam no ranking (para o modo Bilus) e a semana passada não conta', async () => {
  const beto = await db.um(`select usuarios_id from usuarios where usuarios_apelido = 'Beto'`);
  await ranking.somarBilus(beto.usuarios_id, 5); // um Bilão
  await ranking.somarBilus(beto.usuarios_id, 1);
  const r = (await pedir(B + '/api/ranking')).json;
  assert.deepEqual(r.top.map(l => [l.apelido, l.pontos]), [['Beto', 6], ['Ana', 2]]);
  const p = await db.um('select pontuacoes_bilus, pontuacoes_derrubada from pontuacoes where pontuacoes_usuario = $1', [beto.usuarios_id]);
  assert.deepEqual(p, { pontuacoes_bilus: 6, pontuacoes_derrubada: 0 });
  // pontos guardados na semana anterior não aparecem
  await db.q(`update pontuacoes set pontuacoes_semana = pontuacoes_semana - 7 where pontuacoes_usuario = $1`, [beto.usuarios_id]);
  assert.deepEqual((await pedir(B + '/api/ranking')).json.top.map(l => l.apelido), ['Ana']);
});

test('ao ligar, o servidor fecha partidas e participações que ficaram abertas', async () => {
  const c = await botNoAr(await conta('Duda'), 'campo', 5, 5);
  await espera(400);
  assert.ok((await db.um('select count(*)::int n from participacoes where participacoes_saiu_em is null')).n >= 1);
  await desligar(srv); c.sair();
  srv = await ligarServidor(3110); B = srv.url;
  assert.equal((await db.um('select count(*)::int n from participacoes where participacoes_saiu_em is null')).n, 0);
  assert.equal((await db.um('select count(*)::int n from partidas where partidas_terminada_em is null')).n, 0);
});
