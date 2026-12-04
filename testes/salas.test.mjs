// Testes da Etapa 6 (salas criadas pelos jogadores). Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarContas } from '../contas.js';
import { bancoLimpo, ligarServidor, desligar, pedir, conectarJogo } from './ajuda.mjs';

let db, contas, srv, B;
const sessoes = {}; // apelido -> cookie
const espera = ms => new Promise(r => setTimeout(r, ms));

async function conta(apelido, papel = 'jogador') {
  if (sessoes[apelido]) return sessoes[apelido];
  const email = apelido.toLowerCase() + '@exemplo.com';
  await contas.criarUsuario({ apelido, email, senha: 'senha-' + apelido, papel });
  sessoes[apelido] = (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email, senha: 'senha-' + apelido }, headers: { 'X-Forwarded-For': '10.6.' + Object.keys(sessoes).length + '.1' } })).cookie;
  return sessoes[apelido];
}
const criar = (cookie, corpo) => pedir(B + '/api/salas', { metodo: 'POST', cookie, corpo: { mapa: 'classic', modo: 'todos', minutos: 15, ...corpo } });
const salas = async cookie => (await pedir(B + '/api/rooms', { cookie })).json;
async function entrarNaSala(cookie, sala, extra = {}) {
  const bot = conectarJogo(B, cookie); await bot.aberto;
  bot.entrar(sala, extra);
  const t0 = Date.now();
  while (Date.now() - t0 < 4000) { const m = bot.msgs.find(x => x.t === 'welcome' || x.t === 'error'); if (m) { bot.resposta = m; return bot; } await espera(25); }
  return bot;
}

before(async () => {
  db = await bancoLimpo(); contas = criarContas(db);
  srv = await ligarServidor(3108);
  B = srv.url;
});
after(async () => { if (srv) await desligar(srv); await db.fechar(); });

test('jogador cria uma sala aberta; ela aparece na lista e no banco', async () => {
  const ana = await conta('Ana');
  const r = await criar(ana, { nome: 'Turma da Ana', modo: 'times', times: 3, minutos: 10 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.sala.name, 'turma-da-ana');
  assert.equal(r.json.sala.dono, 'Ana'); assert.equal(r.json.sala.minha, true); assert.equal(r.json.sala.lock, false);
  assert.equal(r.json.sala.teams.length, 3); assert.equal(r.json.sala.minutes, 10); assert.equal(r.json.sala.max, 30);
  const bia = await conta('Bia');
  const vistaBia = (await salas(bia)).find(s => s.name === 'turma-da-ana');
  assert.equal(vistaBia.minha, false); assert.equal(vistaBia.dono, 'Ana');
  const linha = await db.um(`select s.salas_modo, s.salas_minuto, s.salas_com_senha, u.usuarios_apelido from salas s join usuarios u on u.usuarios_id = s.salas_usuario where s.salas_nome = 'turma-da-ana'`);
  assert.deepEqual(linha, { salas_modo: 'times', salas_minuto: 10, salas_com_senha: false, usuarios_apelido: 'Ana' });
});

test('regras ao criar: 1 sala por jogador, nome único e sem palavrão, modo pronto, tempo da lista, mapa que existe', async () => {
  const ana = await conta('Ana'), bia = await conta('Bia');
  assert.match((await criar(ana, { nome: 'outra-da-ana' })).json.error, /já tem uma sala aberta/);
  assert.match((await criar(bia, { nome: 'turma-da-ana' })).json.error, /Já existe uma sala/);
  assert.match((await criar(bia, { nome: 'merdinha' })).json.error, /não é permitido/);
  assert.match((await criar(bia, { nome: 'ab' })).json.error, /pelo menos 3/);
  // (os modos Robôs de Treino e Bilus ficaram prontos nas etapas 10 e 11; um modo que não existe é recusado)
  assert.match((await criar(bia, { nome: 'sala-x', modo: 'inexistente' })).json.error, /Escolha o modo/);
  assert.match((await criar(bia, { nome: 'sala-tempo', minutos: 7 })).json.error, /tempo da rodada/);
  assert.match((await criar(bia, { nome: 'sala-mapa', mapa: 'nao-existe' })).json.error, /Mapa não encontrado/);
  assert.equal((await pedir(B + '/api/salas', { metodo: 'POST', corpo: { nome: 'sem-login', mapa: 'classic', modo: 'todos', minutos: 15 } })).status, 401);
});

test('sala com senha: só o dono vê a senha; quem entra precisa digitá-la; 5 erros bloqueiam', async () => {
  const bia = await conta('Bia');
  const r = await criar(bia, { nome: 'secreta', senha: true });
  const senha = r.json.sala.senha;
  assert.match(senha, /^[A-Z]+-\d{3}$/);
  assert.equal(r.json.sala.lock, true);
  const caio = await conta('Caio');
  const vista = (await salas(caio)).find(s => s.name === 'secreta');
  assert.equal(vista.lock, true); assert.equal(vista.senha, undefined, 'outro jogador não pode ver a senha');
  // sem senha e com senha errada
  let bot = await entrarNaSala(caio, 'secreta');
  assert.equal(bot.resposta.t, 'error'); assert.equal(bot.resposta.senha, true); assert.match(bot.resposta.msg, /tem senha/);
  bot.ws.close();
  bot = await entrarNaSala(caio, 'secreta', { senha: 'ERRADA-000' });
  assert.match(bot.resposta.msg, /Senha da sala errada/); bot.ws.close();
  // certa, digitada em minúsculas e sem hífen
  bot = await entrarNaSala(caio, 'secreta', { senha: senha.toLowerCase().replace('-', ' ') });
  assert.equal(bot.resposta.t, 'welcome', JSON.stringify(bot.resposta)); bot.ws.close(); await espera(150);
  // a dona entra sem senha
  bot = await entrarNaSala(bia, 'secreta');
  assert.equal(bot.resposta.t, 'welcome'); bot.ws.close(); await espera(150);
  // 5 erros bloqueiam a conta (mesmo com a senha certa depois)
  const duda = await conta('Duda');
  for (let i = 0; i < 5; i++) { const b = await entrarNaSala(duda, 'secreta', { senha: 'CHUTE-' + i }); b.ws.close(); }
  bot = await entrarNaSala(duda, 'secreta', { senha });
  assert.match(bot.resposta.msg, /Muitas senhas erradas/); bot.ws.close();
});

test('o dono tira um jogador da sala, e ele não volta; outro jogador não consegue tirar ninguém', async () => {
  const ana = await conta('Ana'), caio = await conta('Caio'), edu = await conta('Edu');
  const c = await entrarNaSala(caio, 'turma-da-ana', { team: 0 }); assert.equal(c.resposta.t, 'welcome');
  const e = await entrarNaSala(edu, 'turma-da-ana', { team: 1 }); assert.equal(e.resposta.t, 'welcome');
  const sala = (await salas(ana)).find(s => s.name === 'turma-da-ana');
  const idCaio = sala.list.find(p => p.name === 'Caio').id;
  assert.equal((await pedir(B + '/api/salas/expulsar', { metodo: 'POST', cookie: edu, corpo: { sala: 'turma-da-ana', jogador: idCaio } })).status, 403);
  const r = await pedir(B + '/api/salas/expulsar', { metodo: 'POST', cookie: ana, corpo: { sala: 'turma-da-ana', jogador: idCaio } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const aviso = await c.esperar('closed');
  assert.equal(aviso.titulo, 'Você saiu da sala'); assert.match(aviso.msg, /dono da sala tirou você/);
  await espera(300);
  assert.ok(!(await salas(ana)).find(s => s.name === 'turma-da-ana').list.some(p => p.name === 'Caio'));
  const volta = await entrarNaSala(caio, 'turma-da-ana', { team: 0 });
  assert.equal(volta.resposta.t, 'error'); assert.match(volta.resposta.msg, /tirou você da sala/); volta.ws.close();
  e.ws.close();
});

test('o dono fecha a própria sala (e pode criar outra depois)', async () => {
  const ana = await conta('Ana'), edu = await conta('Edu');
  const e = await entrarNaSala(edu, 'turma-da-ana', { team: 0 }); assert.equal(e.resposta.t, 'welcome');
  assert.equal((await pedir(B + '/api/salas/fechar', { metodo: 'POST', cookie: edu, corpo: { sala: 'turma-da-ana' } })).status, 403);
  assert.equal((await pedir(B + '/api/salas/fechar', { metodo: 'POST', cookie: ana, corpo: { sala: 'turma-da-ana' } })).status, 200);
  const aviso = await e.esperar('closed');
  assert.match(aviso.msg, /Ana, o dono da sala, fechou a sala/);
  assert.ok(!(await salas(ana)).some(s => s.name === 'turma-da-ana'));
  assert.ok((await db.um(`select salas_fechada_em from salas where salas_nome = 'turma-da-ana'`)).salas_fechada_em);
  assert.equal((await criar(ana, { nome: 'nova-da-ana' })).status, 200);
});

test('no máximo 10 salas abertas; o administrador pode passar disso', async () => {
  const abertas = (await salas(await conta('Ana'))).length;
  for (let i = abertas; i < 10; i++) assert.equal((await criar(await conta('Dono' + i), { nome: 'sala-cheia-' + i })).status, 200);
  const r = await criar(await conta('Fabi'), { nome: 'a-decima-primeira' });
  assert.equal(r.status, 400); assert.match(r.json.error, /já tem 10 salas/);
  const chefe = await conta('Chefe', 'administrador');
  const adm = await pedir(B + '/api/admin/room', { metodo: 'POST', cookie: chefe, corpo: { name: 'oficial', map: 'classic', teams: 0, minutes: 30, senha: true } });
  assert.equal(adm.status, 200, JSON.stringify(adm.json));
  assert.equal(adm.json.room.dono, null); assert.match(adm.json.room.senha, /^[A-Z]+-\d{3}$/, 'o administrador vê a senha');
  // o administrador entra sem senha
  const b = await entrarNaSala(chefe, 'oficial'); assert.equal(b.resposta.t, 'welcome'); b.ws.close();
});

test('sala cheia: o 31º jogador não entra', async () => {
  const chefe = await conta('Chefe', 'administrador');
  assert.equal((await pedir(B + '/api/admin/room', { metodo: 'POST', cookie: chefe, corpo: { name: 'lotada', map: 'classic', teams: 0, minutes: 30 } })).status, 200);
  const bots = [];
  // mantém todos "vivos" (o servidor derruba quem fica 10 s sem mandar nada)
  const vivo = setInterval(() => { for (const b of bots) if (b.ws.readyState === 1) b.ws.send(JSON.stringify({ t: 'p', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, w: 0, m: 0, l: 1 })); }, 1000);
  for (let i = 0; i < 30; i++) {
    const b = await entrarNaSala(await conta('Cheio' + i), 'lotada');
    assert.equal(b.resposta && b.resposta.t, 'welcome', `o jogador ${i + 1} deveria entrar: ${JSON.stringify(b.resposta)}`); bots.push(b);
  }
  const extra = await entrarNaSala(await conta('Atrasado'), 'lotada');
  clearInterval(vivo);
  assert.equal(extra.resposta.t, 'error'); assert.match(extra.resposta.msg, /cheia \(30 jogadores\)/);
  extra.ws.close();
  for (const b of bots) b.ws.close();
});

test('sala vazia fecha sozinha (outro servidor, com o tempo encurtado)', async () => {
  await conta('Gabi');
  const s2 = await ligarServidor(3109, { SALA_VAZIA_MS: '2500' });
  try {
    const login = await pedir(s2.url + '/api/entrar', { metodo: 'POST', corpo: { email: 'gabi@exemplo.com', senha: 'senha-Gabi' } });
    assert.equal(login.status, 200);
    const r = await pedir(s2.url + '/api/salas', { metodo: 'POST', cookie: login.cookie, corpo: { nome: 'vai-esvaziar', mapa: 'classic', modo: 'todos', minutos: 15 } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    await espera(7000); // 2,5 s vazia + a conferência que roda a cada 3 s
    assert.ok(!(await pedir(s2.url + '/api/rooms', { cookie: login.cookie })).json.some(x => x.name === 'vai-esvaziar'), 'a sala vazia deveria ter fechado');
    assert.ok((await db.um(`select salas_fechada_em from salas where salas_nome = 'vai-esvaziar'`)).salas_fechada_em);
  } finally { await desligar(s2); }
});
