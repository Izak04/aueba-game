// Testes da Etapa 12 (armas e movimento): tiro na cabeça, agachar, munição contada no servidor,
// caixas de munição, hambúrguer guardado (F), martelo e arco. Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarContas } from '../contas.js';
import { ClassicWorld } from '../public/shared/world.js';
import { WEAPONS, MARTELO, ARCO } from '../public/shared/game-data.js';
import { bancoLimpo, ligarServidor, desligar, pedir, conectarJogo } from './ajuda.mjs';

let db, contas, srv, B, ana;
const espera = ms => new Promise(r => setTimeout(r, ms));
const mundo = new ClassicWorld();
const ATIRADOR = { x: -14, y: 0, z: 14 }, ALVO = { x: -14, y: 0, z: 20 }; // 6 m de chão livre entre os dois
let ip = 1;
async function conta(apelido) {
  await contas.criarUsuario({ apelido, email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido });
  return (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido }, headers: { 'X-Forwarded-For': '10.12.0.' + ip++ } })).cookie;
}
// Pessoa-bot parada em "pos", mandando a posição a 10 Hz (c = 1 agachado, 2 deslizando)
async function pessoa(cookie, pos) {
  const b = conectarJogo(B, cookie); await b.aberto; b.entrar('arena');
  const w = await b.esperar('welcome'); assert.ok(w, 'não entrou');
  Object.assign(b, { w, id: w.id, life: w.me.life, pos: { ...pos }, c: 0 });
  b.timer = setInterval(() => {
    for (const m of b.msgs) if (m.t === 'spawn' && m.id === b.id) b.life = m.life;
    b.ws.send(JSON.stringify({ t: 'p', ...b.pos, yaw: 0, pitch: 0, w: 1, m: 0, l: b.life, c: b.c }));
  }, 100);
  b.sair = () => { clearInterval(b.timer); b.ws.close(); };
  await espera(1700); // passa a proteção de quem acabou de nascer
  return b;
}
// atira de "de" (olho a 1,65 m) num ponto do alvo, a "altura" metros do chão
const atirar = (de, alvo, altura, w = 1, extra = {}) => {
  const o = [de.pos.x, de.pos.y + 1.65, de.pos.z], dz = alvo.pos.z - de.pos.z;
  de.ws.send(JSON.stringify({ t: 'shoot', w, o, d: [alvo.pos.x - de.pos.x, alvo.pos.y + altura - o[1], dz], ...extra }));
};
const acertos = (b, alvo, depois = 0) => b.msgs.filter((m, i) => i >= depois && m.t === 'hit' && m.id === alvo.id);

before(async () => {
  db = await bancoLimpo(); contas = criarContas(db);
  srv = await ligarServidor(3117); B = srv.url;
  ana = await conta('Ana');
  const r = await pedir(B + '/api/salas', { metodo: 'POST', cookie: ana, corpo: { nome: 'arena', mapa: 'classic', modo: 'todos', minutos: 15 } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(!mundo.hitPlayer(ATIRADOR.x, 0, ATIRADOR.z) && mundo.rayCast(ATIRADOR.x, 1.6, ATIRADOR.z, 0, 0, 1, 6) >= 6, 'o caminho do teste não está livre');
});
after(async () => { if (srv) await desligar(srv); await db.fechar(); });

let a; // a Ana atira em todos os testes
test('tiro na cabeça: o Mega Trovão tira 50 no corpo e 75 na cabeça (e a derrubada diz "na cabeça")', async () => {
  a = await pessoa(ana, ATIRADOR);
  const beto = await pessoa(await conta('Beto'), ALVO);
  let n = a.msgs.length;
  atirar(a, beto, 1.0); await espera(900);
  const corpo = acertos(a, beto, n)[0];
  assert.ok(corpo, 'o tiro no corpo não acertou'); assert.equal(corpo.hp, 50); assert.ok(!corpo.hs);
  n = a.msgs.length;
  atirar(a, beto, 1.75); await espera(600);
  const cab = acertos(a, beto, n)[0];
  assert.ok(cab && cab.hs, 'o tiro na cabeça não foi marcado como cabeça'); assert.equal(cab.hp, 0, '50 - 75 derruba');
  const kill = a.msgs.find(m => m.t === 'kill' && m.victim === beto.id);
  assert.ok(kill && kill.hs, 'a derrubada deveria dizer que foi na cabeça');
  beto.sair();
});

test('agachado (C), o dardo na altura do peito de quem está em pé passa por cima', async () => {
  const caio = await pessoa(await conta('Caio'), ALVO);
  caio.c = 1; await espera(300);
  let n = a.msgs.length;
  atirar(a, caio, 1.55); await espera(900);
  assert.equal(acertos(a, caio, n).length, 0, 'acertou quem estava agachado');
  caio.c = 0; await espera(300);
  n = a.msgs.length;
  atirar(a, caio, 1.55); await espera(900);
  assert.equal(acertos(a, caio, n).length, 1, 'em pé, o mesmo tiro deveria acertar');
  caio.sair();
});

test('o martelo acerta de perto (35) e não acerta longe; não gasta munição', async () => {
  const duda = await pessoa(await conta('Duda'), { x: ATIRADOR.x, y: 0, z: ATIRADOR.z + 1.8 });
  let n = a.msgs.length;
  atirar(a, duda, 1.0, MARTELO); await espera(800);
  assert.ok(a.msgs.slice(n).some(m => m.t === 'golpe' && m.id === a.id), 'todos deveriam ver o golpe');
  const h = acertos(a, duda, n)[0];
  assert.ok(h && h.golpe, 'o martelo não acertou de perto'); assert.equal(h.hp, 100 - WEAPONS[MARTELO].dmg);
  duda.pos = { ...ALVO }; await espera(400);
  n = a.msgs.length;
  atirar(a, duda, 1.0, MARTELO); await espera(800);
  assert.equal(acertos(a, duda, n).length, 0, 'o martelo não pode acertar a 6 m');
  duda.sair();
});

test('o arco: flecha esticada tira 70; esticar "de mentira" logo depois do tiro não vale', async () => {
  const edu = await pessoa(await conta('Edu'), ALVO);
  let n = a.msgs.length;
  atirar(a, edu, 1.0, ARCO, { f: 1 }); await espera(560);
  const forte = acertos(a, edu, n)[0];
  assert.ok(forte, 'a flecha não acertou'); assert.equal(forte.hp, 30);
  n = a.msgs.length;
  atirar(a, edu, 1.0, ARCO, { f: 1 }); await espera(700); // 0,56 s depois: quase não deu tempo de esticar
  const fraca = acertos(a, edu, n)[0];
  assert.ok(fraca, 'a segunda flecha não acertou');
  const dano = 30 - fraca.hp;
  assert.ok(fraca.hp === 0 || (dano >= WEAPONS[ARCO].dmgMin && dano < 45), `a flecha sem tempo de esticar tirou ${dano}`);
  edu.sair();
});

test('a munição acaba (o servidor conta), e a caixa de munição dá +1 pente de cada arma', async () => {
  const antes = a.msgs.length;
  for (let i = 0; i < 66; i++) { // o Relâmpago começa com 60 (pente + 1 de reserva)
    a.ws.send(JSON.stringify({ t: 'shoot', w: 0, o: [a.pos.x, 1.65, a.pos.z], d: [0, 1, 0] }));
    await espera(140);
  }
  await espera(300);
  const dardos = a.msgs.slice(antes).filter(m => m.t === 'dart' && m.o === a.id && m.w === 0).length;
  assert.equal(dardos, 60, `o servidor deixou sair ${dardos} dardos; ` + JSON.stringify(a.msgs.slice(antes).filter(m => ['spawn', 'kill', 'mun', 'cx', 'kit', 'round'].includes(m.t))));
  const [cx, cy, cz] = mundo.mun[0];
  a.pos = { x: cx, y: cy, z: cz };
  const mun = await a.esperar('mun', 3000);
  assert.ok(mun, 'a caixa de munição não deu nada');
  assert.equal(mun.a[0], WEAPONS[0].clip, 'o Relâmpago ganha 1 pente');
  assert.ok(a.msgs.some(m => m.t === 'cx' && m.id === 0 && m.on === 0 && m.by === a.id));
  const n = a.msgs.length;
  a.ws.send(JSON.stringify({ t: 'shoot', w: 0, o: [cx, cy + 1.65, cz], d: [0, 1, 0] })); await espera(300);
  assert.ok(a.msgs.slice(n).some(m => m.t === 'dart' && m.o === a.id), 'com munição de novo, deveria atirar');
  a.pos = { ...ATIRADOR }; await espera(300);
});

test('hambúrguer: fica guardado (mesmo com a vida cheia) e só cura com F', async () => {
  const fabi = await pessoa(await conta('Fabi'), ALVO);
  let n = a.msgs.length;
  atirar(a, fabi, 1.0); await espera(900);
  assert.equal(acertos(a, fabi, n)[0]?.hp, 50);
  const [hx, hy, hz] = mundo.heal[1];
  fabi.pos = { x: hx, y: hy, z: hz };
  const kit = await fabi.esperar('kit', 3000);
  assert.ok(kit && kit.on === 0 && kit.by === fabi.id, 'não pegou o hambúrguer');
  await espera(400);
  const estado = [...fabi.msgs].reverse().find(m => m.t === 's').p.find(p => p[0] === fabi.id);
  assert.equal(estado[6], 50, 'pegar o hambúrguer não pode curar sozinho');
  fabi.ws.send(JSON.stringify({ t: 'comer' }));
  const comeu = await fabi.esperar('lanche', 2000);
  assert.ok(comeu, 'F não comeu o hambúrguer'); assert.equal(comeu.hp, 100); assert.equal(comeu.tem, 0);
  n = fabi.msgs.length;
  fabi.ws.send(JSON.stringify({ t: 'comer' })); await espera(400);
  assert.ok(!fabi.msgs.slice(n).some(m => m.t === 'lanche'), 'sem hambúrguer, F não faz nada');
  fabi.sair(); a.sair();
});
