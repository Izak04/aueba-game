// Testes da Etapa 11 (Defender Guaréba City). Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { criarContas } from '../contas.js';
import { worldFromMap } from '../public/shared/world.js';
import { BILUS_JOGO } from '../public/shared/game-data.js';
import { composicao } from '../invasao.js';
import { BASE, bancoLimpo, ligarServidor, desligar, pedir, conectarJogo } from './ajuda.mjs';

let db, contas, srv, B, cookieAna;
const espera = ms => new Promise(r => setTimeout(r, ms));
const mundo = worldFromMap(JSON.parse(fs.readFileSync(BASE + '/mapas/guareba-city.json', 'utf8')));
const PRACA = { x: 22.5, z: -21.5 };
let ip = 1;
async function conta(apelido) {
  await contas.criarUsuario({ apelido, email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido });
  return (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido }, headers: { 'X-Forwarded-For': '10.11.0.' + ip++ } })).cookie;
}
async function pessoa(cookie, sala) {
  const b = conectarJogo(B, cookie); await b.aberto; b.entrar(sala);
  const w = await b.esperar('welcome'); assert.ok(w, 'não entrou');
  Object.assign(b, { w, id: w.id, life: w.me.life, pos: { x: w.me.x, y: w.me.y, z: w.me.z } });
  b.timer = setInterval(() => {
    for (const m of b.msgs) if (m.t === 'spawn' && m.id === b.id) b.life = m.life;
    b.ws.send(JSON.stringify({ t: 'p', ...b.pos, yaw: 0, pitch: 0, w: 1, m: 0, l: b.life }));
  }, 100);
  b.sair = () => { clearInterval(b.timer); b.ws.close(); };
  return b;
}
const bilusNoEstado = b => { const s = [...b.msgs].reverse().find(m => m.t === 's' && m.b); return s ? s.b : []; };
// Atira com o Mega Trovão no Bilus de id "alvo", chegando a 3 m dele. Devolve a mensagem bfim, se desintegrou.
async function desintegrar(b, alvo, tentativas = 12) {
  for (let i = 0; i < tentativas; i++) {
    const x = bilusNoEstado(b).find(e => e[0] === alvo);
    if (!x) break;
    b.pos = { x: x[2] + 3, y: x[3], z: x[4] };
    await espera(120);
    const y = bilusNoEstado(b).find(e => e[0] === alvo) || x;
    const s = BILUS_JOGO[y[1]].tamanho;
    b.ws.send(JSON.stringify({ t: 'shoot', w: 1, o: [b.pos.x, b.pos.y + 1.65, b.pos.z], d: [y[2] - b.pos.x, y[3] + 0.6 * s - b.pos.y - 1.65, y[4] - b.pos.z] }));
    await espera(850);
  }
  return b.msgs.find(m => m.t === 'bfim' && m.id === alvo && m.by === b.id);
}

before(async () => {
  db = await bancoLimpo(); contas = criarContas(db);
  srv = await ligarServidor(3114, { BILUS_PRIMEIRA_MS: '1500' }); B = srv.url;
});
after(async () => { if (srv) await desligar(srv); await db.fechar(); });

test('ondas: crescem, trazem Bilinhos a partir da 2ª, Cuspidores a partir da 3ª e Bilão a cada 5', () => {
  const conta = (o, p = 1) => composicao(o, p).reduce((a, t) => ({ ...a, [t]: (a[t] || 0) + 1 }), {});
  assert.deepEqual(conta(1), { bilus: 6 });
  assert.ok(conta(2).bilinho > 0 && !conta(2).cuspidor);
  assert.ok(conta(3).cuspidor > 0 && !conta(3).bilao);
  assert.equal(conta(5).bilao, 1); assert.equal(conta(10).bilao, 2);
  assert.ok(composicao(4, 5).length > composicao(4, 1).length, 'mais pessoas, mais Bilus');
  assert.equal(composicao(5)[composicao(5).length - 1], 'bilao', 'o Bilão chega no fim da onda');
});

test('a sala de Bilus é sempre no Guaréba City, com todo mundo na Tropa', async () => {
  const ana = await conta('Ana');
  cookieAna = ana; // os próximos testes usam a conta da Ana
  const r = await pedir(B + '/api/salas', { metodo: 'POST', cookie: ana, corpo: { nome: 'defesa', mapa: 'classic', modo: 'bilus', minutos: 15 } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.sala.map, 'Guaréba City'); assert.equal(r.json.sala.modo, 'bilus');
  assert.deepEqual(r.json.sala.teams.map(t => t.name), ['Tropa AUEBA']);
});

test('a onda chega, os Bilus andam até a praça sem atravessar paredes (nem a Igreja)', async () => {
  const a = await pessoa(cookieAna, 'defesa');
  a.pos = { x: -90, y: 3, z: 90 }; // num canto, longe do caminho
  const onda = await a.esperar('onda', 6000);
  assert.ok(onda, 'a primeira onda não chegou'); assert.equal(onda.n, 1);
  await espera(6000);
  const inicio = new Map(bilusNoEstado(a).map(e => [e[0], e]));
  assert.ok(inicio.size >= 4, `só ${inicio.size} Bilus na rua`);
  let dentro = 0, amostras = 0;
  for (let i = 0; i < 10; i++) {
    await espera(600);
    // (um Bilus que pula embaixo de uma árvore encosta a cabeça nas folhas: a posição arredondada pode
    // "entrar" alguns milímetros no teto; isso não conta, só bloco no corpo)
    for (const e of bilusNoEstado(a)) { amostras++; const h = mundo.hitPlayer(e[2], e[3] + 0.02, e[4]); if (h && h.minY < e[3] + 1.8) dentro++; }
  }
  const dist = e => Math.hypot(e[2] - PRACA.x, e[4] - PRACA.z);
  const fim = bilusNoEstado(a).filter(e => inicio.has(e[0]));
  const chegando = fim.filter(e => dist(e) < dist(inicio.get(e[0])) - 3).length;
  assert.ok(chegando >= Math.min(3, fim.length), `só ${chegando} de ${fim.length} Bilus se aproximaram da praça`);
  assert.equal(dentro, 0, `${dentro} de ${amostras} posições de Bilus dentro de blocos`);
  a.sair(); await espera(300);
});

test('desintegrar um Bilus dá os pontos dele no ranking para quem deu o último acerto', async () => {
  const a = await pessoa(cookieAna, 'defesa');
  await a.esperar('onda', 15000);
  await espera(3000);
  const alvo = bilusNoEstado(a)[0];
  assert.ok(alvo, 'nenhum Bilus para acertar');
  const fim = await desintegrar(a, alvo[0]);
  assert.ok(fim, 'não conseguiu desintegrar o Bilus');
  const pts = BILUS_JOGO[alvo[1]].pontos;
  assert.equal(fim.pontos, pts); assert.equal(fim.n, 'Ana');
  await espera(300);
  const rk = (await pedir(B + '/api/ranking')).json;
  assert.deepEqual(rk.top[0], { posicao: 1, apelido: 'Ana', pontos: pts });
  assert.equal((await db.um('select pontuacoes_bilus from pontuacoes')).pontuacoes_bilus, pts);
  a.sair(); await espera(500);
  assert.equal((await db.um('select max(participacoes_bilus)::int n from participacoes')).n, pts, 'a participação guarda os pontos de Bilus');
});

test('o Bilão, desintegrado, vira 3 Bilinhos', async () => {
  const s2 = await ligarServidor(3115, { BILUS_PRIMEIRA_MS: '1000', BILUS_ONDA_INICIAL: '5' });
  try {
    await conta('Bia');
    const c = (await pedir(s2.url + '/api/entrar', { metodo: 'POST', corpo: { email: 'bia@exemplo.com', senha: 'senha-Bia' } })).cookie;
    await pedir(s2.url + '/api/salas', { metodo: 'POST', cookie: c, corpo: { nome: 'chefao', modo: 'bilus', minutos: 15 } });
    const Bv = B; B = s2.url;
    const b = await pessoa(c, 'chefao');
    B = Bv;
    let bilao = null;
    for (let i = 0; i < 40 && !bilao; i++) { await espera(500); bilao = bilusNoEstado(b).find(e => BILUS_JOGO[e[1]].id === 'bilao'); }
    assert.ok(bilao, 'o Bilão não apareceu na 5ª onda');
    const antes = new Set(bilusNoEstado(b).map(e => e[0]));
    const fim = await desintegrar(b, bilao[0], 20);
    assert.ok(fim, 'não conseguiu desintegrar o Bilão'); assert.equal(fim.pontos, 5);
    await espera(400);
    const novos = bilusNoEstado(b).filter(e => !antes.has(e[0]) && BILUS_JOGO[e[1]].id === 'bilinho');
    assert.ok(novos.length >= 3, `apareceram ${novos.length} Bilinhos novos`);
    b.sair();
  } finally { await desligar(s2); }
});

test('Bilus que chegam à praça enchem o medidor; cheio, os Bilus tomam a praça e a rodada acaba', async () => {
  const s3 = await ligarServidor(3116, { BILUS_PRIMEIRA_MS: '500', BILUS_INVASAO_X: '30' });
  try {
    await conta('Caio');
    const c = (await pedir(s3.url + '/api/entrar', { metodo: 'POST', corpo: { email: 'caio@exemplo.com', senha: 'senha-Caio' } })).cookie;
    await pedir(s3.url + '/api/salas', { metodo: 'POST', cookie: c, corpo: { nome: 'praca-cai', modo: 'bilus', minutos: 15 } });
    const Bv = B; B = s3.url;
    const b = await pessoa(c, 'praca-cai');
    B = Bv;
    b.pos = { x: -90, y: 3, z: 90 };
    let fimRodada = null;
    for (let i = 0; i < 90 && !fimRodada; i++) { await espera(500); fimRodada = b.msgs.find(m => m.t === 'round' && m.s === 'end'); }
    assert.ok(b.msgs.some(m => m.t === 'bfim' && m.chegou), 'nenhum Bilus chegou à praça');
    assert.ok(fimRodada, 'a rodada não acabou com a praça tomada');
    assert.equal(fimRodada.bilus.resultado, 'perdeu'); assert.equal(fimRodada.bilus.invasao, 100);
    const hud = [...b.msgs].reverse().find(m => m.t === 'inv');
    assert.ok(hud && hud.onda >= 1);
    b.sair();
  } finally { await desligar(s3); }
});

test('os Bilus atacam: dano e lentidão chegam a quem está no caminho', async () => {
  const d = await pessoa(cookieAna, 'defesa');
  d.pos = { x: 0.5, y: d.w.me.y, z: 12 }; // perto da esquina sudoeste da praça, onde as rotas dos Bilus se encontram
  // e, para não depender da sorte do caminho, fica no rastro de um Bilus: onde ele estava 1,5 s antes
  // (chão por onde ele acabou de passar, a poucos metros dele e na linha de visão)
  const rastro = [];
  let ferido = null;
  for (let i = 0; i < 120 && !ferido; i++) {
    await espera(500);
    const b = bilusNoEstado(d)[0];
    if (b) { rastro.push(b); const atras = rastro.filter(x => x[0] === b[0]).at(-4); if (atras) d.pos = { x: atras[2], y: atras[3], z: atras[4] }; }
    ferido = d.msgs.find(m => (m.t === 'hit' && m.id === d.id && m.by === 0) || m.t === 'lento');
  }
  assert.ok(ferido, 'nenhum ataque de Bilus chegou em 60 s');
  assert.ok(d.msgs.some(m => m.t === 'bproj'), 'os Bilus deveriam atirar gosma');
  d.sair();
});
