// Testes da Etapa 10 (Robôs de Treino). Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarContas } from '../contas.js';
import { ClassicWorld } from '../public/shared/world.js';
import { bancoLimpo, ligarServidor, desligar, pedir, conectarJogo } from './ajuda.mjs';

let db, contas, srv, B, ana, beto;
const espera = ms => new Promise(r => setTimeout(r, ms));
const mundo = new ClassicWorld();
async function conta(apelido) {
  await contas.criarUsuario({ apelido, email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido });
  return (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido } })).cookie;
}
const criar = (cookie, corpo) => pedir(B + '/api/salas', { metodo: 'POST', cookie, corpo: { mapa: 'classic', modo: 'robos', minutos: 15, robos: 8, dificuldade: 'medio', ...corpo } });
// Pessoa-bot parada num lugar, mandando a posição (e acompanhando a própria "vida")
async function pessoa(cookie, sala, extra = {}) {
  const b = conectarJogo(B, cookie); await b.aberto; b.entrar(sala, extra);
  const w = await b.esperar('welcome'); assert.ok(w, 'não entrou');
  Object.assign(b, { w, id: w.id, life: w.me.life, pos: { x: w.me.x, y: w.me.y, z: w.me.z } });
  b.timer = setInterval(() => {
    for (const m of b.msgs) if (m.t === 'spawn' && m.id === b.id) { b.life = m.life; if (!b.fixa) b.pos = { x: m.x, y: m.y, z: m.z }; }
    b.ws.send(JSON.stringify({ t: 'p', ...b.pos, yaw: 0, pitch: 0, w: 1, m: 0, l: b.life }));
  }, 100);
  b.sair = () => { clearInterval(b.timer); b.ws.close(); };
  return b;
}
// Posições dos robôs no último estado recebido
const robosNoEstado = (b, ids) => { const s = [...b.msgs].reverse().find(m => m.t === 's'); return s ? s.p.filter(p => ids.includes(p[0])) : []; };

before(async () => {
  db = await bancoLimpo(); contas = criarContas(db);
  srv = await ligarServidor(3113); B = srv.url;
  ana = await conta('Ana'); beto = await conta('Beto');
});
after(async () => { if (srv) await desligar(srv); await db.fechar(); });

test('criar sala de Robôs de Treino: quantidade e dificuldade da lista', async () => {
  assert.match((await criar(ana, { nome: 'treino-x', robos: 5 })).json.error, /quantos robôs/);
  assert.match((await criar(ana, { nome: 'treino-x', dificuldade: 'impossivel' })).json.error, /dificuldade/);
  const r = await criar(ana, { nome: 'treino', robos: 12, dificuldade: 'dificil' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const s = r.json.sala;
  assert.equal(s.modo, 'robos'); assert.equal(s.robos, 12); assert.equal(s.dificuldade, 'Difícil');
  assert.equal(s.players, 0, 'robôs não contam como jogadores');
  assert.deepEqual(s.teams.map(t => t.name), ['Tropa AUEBA', 'Robôs']);
  assert.equal(s.teams[0].uniform, null, 'a Tropa usa a roupa de cada um');
});

test('quem entra vai para a Tropa e vê os 12 robôs; os robôs andam sem atravessar paredes', async () => {
  const a = await pessoa(ana, 'treino', { team: 1 });
  assert.equal(a.w.team, 0, 'pessoa sempre na Tropa, mesmo pedindo o time dos robôs');
  const robos = a.w.players.filter(p => p.a === 'robo');
  assert.equal(robos.length, 12); assert.ok(robos.every(r => r.team === 1 && /^Robô \d+$/.test(r.name)));
  const ids = robos.map(r => r.id);
  await espera(500);
  const inicio = new Map(robosNoEstado(a, ids).map(p => [p[0], p]));
  let amostras = 0, dentro = 0;
  for (let i = 0; i < 12; i++) {
    await espera(500);
    for (const p of robosNoEstado(a, ids)) { if (!p[7]) continue; amostras++; if (mundo.hitPlayer(p[1], p[2] + 0.02, p[3])) dentro++; }
  }
  const fim = robosNoEstado(a, ids);
  const andaram = fim.filter(p => { const q = inicio.get(p[0]); return q && Math.hypot(p[1] - q[1], p[3] - q[3]) > 2; }).length;
  assert.ok(andaram >= 6, `só ${andaram} de 12 robôs andaram`);
  assert.equal(dentro, 0, `${dentro} de ${amostras} posições de robôs estavam dentro de paredes`);
  a.sair(); await espera(300);
});

test('os robôs acham a pessoa e acertam', async () => {
  const b = await pessoa(beto, 'treino');
  let hit = null;
  for (let i = 0; i < 60 && !hit; i++) { await espera(500); hit = b.msgs.find(m => (m.t === 'hit' && m.id === b.id) || (m.t === 'kill' && m.victim === b.id)); }
  assert.ok(hit, 'nenhum robô acertou o Beto em 30 s');
  b.sair(); await espera(300);
});

test('derrubar um robô: ele volta em ~5 s, e nada conta no ranking', async () => {
  const a = await pessoa(ana, 'treino');
  a.fixa = true;
  const ids = a.w.players.filter(p => p.a === 'robo').map(p => p.id);
  let derrubado = null;
  for (let i = 0; i < 40 && !derrubado; i++) {
    const r = robosNoEstado(a, ids).find(p => p[7]);
    if (r) {
      // fica a 2 m do robô e atira no peito dele com o Mega Trovão (50 de dano)
      a.pos = { x: r[1] + 2, y: r[2], z: r[3] };
      a.ws.send(JSON.stringify({ t: 'p', ...a.pos, yaw: 0, pitch: 0, w: 1, m: 0, l: a.life }));
      await espera(60);
      const r2 = robosNoEstado(a, [r[0]])[0] || r;
      a.ws.send(JSON.stringify({ t: 'shoot', w: 1, o: [a.pos.x, a.pos.y + 1.65, a.pos.z], d: [r2[1] - a.pos.x, r2[2] + 1.2 - a.pos.y - 1.65, r2[3] - a.pos.z] }));
    }
    await espera(900);
    derrubado = a.msgs.find(m => m.t === 'kill' && m.killer === a.id && ids.includes(m.victim));
  }
  assert.ok(derrubado, 'a Ana não conseguiu derrubar nenhum robô');
  const quando = Date.now();
  let volta = null;
  while (!volta && Date.now() - quando < 8000) { await espera(200); volta = a.msgs.find(m => m.t === 'spawn' && m.id === derrubado.victim && a.msgs.indexOf(m) > a.msgs.indexOf(derrubado)); }
  assert.ok(volta, 'o robô não voltou');
  const t = (Date.now() - quando) / 1000;
  assert.ok(t > 3.5 && t < 6.5, `o robô voltou em ${t.toFixed(1)} s (esperado ~5 s)`);
  const rk = (await pedir(B + '/api/ranking')).json;
  assert.deepEqual(rk.top, [], 'derrubar robô (ou ser derrubado por robô) não pode contar no ranking');
  assert.equal((await db.um('select count(*)::int n from pontuacoes')).n, 0);
  a.sair();
});
