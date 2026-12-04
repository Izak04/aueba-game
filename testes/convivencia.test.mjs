// Testes da Etapa 9 (chat de frases prontas e denúncia pelo jogo). Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarContas } from '../contas.js';
import { FALAS, MOTIVOS_DENUNCIA } from '../public/shared/game-data.js';
import { bancoLimpo, ligarServidor, desligar, pedir, conectarJogo } from './ajuda.mjs';

let db, contas, srv, B, chefe;
const bots = {};
const espera = ms => new Promise(r => setTimeout(r, ms));
let ip = 1;
async function entrarJogando(apelido) {
  await contas.criarUsuario({ apelido, email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido });
  const cookie = (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido }, headers: { 'X-Forwarded-For': '10.9.0.' + ip++ } })).cookie;
  const bot = conectarJogo(B, cookie); await bot.aberto; bot.entrar('praca');
  const w = await bot.esperar('welcome'); assert.ok(w, apelido + ' não entrou');
  bot.id = w.id; bot.vivo = setInterval(() => bot.ws.readyState === 1 && bot.ws.send(JSON.stringify({ t: 'p', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, w: 0, m: 0, l: 1 })), 1000);
  bot.mandar = o => bot.ws.send(JSON.stringify(o));
  bots[apelido] = bot;
  return bot;
}
const ultima = (bot, t) => [...bot.msgs].reverse().find(m => m.t === t);

before(async () => {
  db = await bancoLimpo(); contas = criarContas(db);
  srv = await ligarServidor(3112); B = srv.url;
  await contas.criarUsuario({ apelido: 'Chefe', email: 'chefe@exemplo.com', senha: 'senha-Chefe', papel: 'administrador' });
  chefe = (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email: 'chefe@exemplo.com', senha: 'senha-Chefe' } })).cookie;
  await pedir(B + '/api/admin/room', { metodo: 'POST', cookie: chefe, corpo: { name: 'praca', map: 'classic', teams: 0, minutes: 30 } });
  for (const a of ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fabi', 'Gabi']) await entrarJogando(a);
});
after(async () => {
  for (const b of Object.values(bots)) { clearInterval(b.vivo); b.ws.close(); }
  if (srv) await desligar(srv); await db.fechar();
});

test('chat: só frases da lista, e todos da sala recebem quem falou e o número da frase', async () => {
  bots.Ana.mandar({ t: 'chat', f: 2 });
  await espera(300);
  const m = ultima(bots.Bia, 'chat');
  assert.deepEqual({ n: m.n, f: m.f, id: m.id }, { n: 'Ana', f: 2, id: bots.Ana.id });
  assert.equal(FALAS[m.f], 'Vamos pra base!');
  assert.ok(ultima(bots.Ana, 'chat'), 'quem fala também vê a própria fala');
  // texto livre ou número fora da lista é ignorado
  const antes = bots.Bia.msgs.filter(x => x.t === 'chat').length;
  await espera(1300);
  for (const f of [99, -1, 'Oi, tudo bem?', 1.5, null]) bots.Caio.mandar({ t: 'chat', f });
  bots.Caio.mandar({ t: 'chat', texto: 'palavrão' });
  await espera(400);
  assert.equal(bots.Bia.msgs.filter(x => x.t === 'chat').length, antes, 'nenhuma dessas falas deveria passar');
});

test('chat tem limite: 1 fala a cada 1,2 s e no máximo 5 a cada 10 s', async () => {
  const conta = () => bots.Bia.msgs.filter(x => x.t === 'chat' && x.n === 'Duda').length;
  for (let i = 0; i < 6; i++) bots.Duda.mandar({ t: 'chat', f: 0 }); // rajada
  await espera(400);
  assert.equal(conta(), 1, 'da rajada, só a primeira passa');
  for (let i = 0; i < 6; i++) { await espera(1300); bots.Duda.mandar({ t: 'chat', f: 10 + (i % 7) }); }
  await espera(400);
  assert.equal(conta(), 5, 'no máximo 5 em 10 segundos');
});

test('denúncia pelo jogo: grava quem, quem foi, o motivo e a sala; e o administrador vê', async () => {
  bots.Ana.mandar({ t: 'denuncia', id: bots.Bia.id, motivo: 0 });
  await espera(400);
  const r = ultima(bots.Ana, 'denuncia');
  assert.equal(r.ok, true, JSON.stringify(r)); assert.match(r.msg, /Denúncia de Bia enviada/);
  const d = await db.um(`select a.usuarios_apelido autor, v.usuarios_apelido denunciado, d.denuncias_motivo motivo, d.denuncias_sala sala
    from denuncias d join usuarios a on a.usuarios_id = d.denuncias_usuario join usuarios v on v.usuarios_id = d.denuncias_usuario_denunciado`);
  assert.deepEqual(d, { autor: 'Ana', denunciado: 'Bia', motivo: MOTIVOS_DENUNCIA[0], sala: 'praca' });
  const lista = (await pedir(B + '/api/admin/denuncias', { cookie: chefe })).json;
  assert.equal(lista.length, 1); assert.equal(lista[0].denunciado, 'Bia'); assert.equal(lista[0].autor, 'Ana');
});

test('denúncia: não repete a mesma pessoa, não vale contra si mesmo, motivo da lista, no máximo 5 a cada 10 min', async () => {
  const tentar = async (bot, corpo) => { bot.mandar({ t: 'denuncia', ...corpo }); await espera(300); return ultima(bot, 'denuncia'); };
  assert.match((await tentar(bots.Ana, { id: bots.Bia.id, motivo: 1 })).msg, /já denunciou Bia/);
  assert.match((await tentar(bots.Ana, { id: bots.Ana.id, motivo: 0 })).msg, /si mesmo/);
  assert.match((await tentar(bots.Ana, { id: bots.Caio.id, motivo: 99 })).msg, /motivo/);
  assert.match((await tentar(bots.Ana, { id: 987654, motivo: 0 })).msg, /não está mais na sala/);
  for (const a of ['Caio', 'Duda', 'Edu', 'Fabi']) assert.equal((await tentar(bots.Ana, { id: bots[a].id, motivo: 2 })).ok, true, a);
  assert.match((await tentar(bots.Ana, { id: bots.Gabi.id, motivo: 2 })).msg, /muitas denúncias/);
  assert.equal((await db.um('select count(*)::int n from denuncias')).n, 5);
});
