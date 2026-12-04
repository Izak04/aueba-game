// Testes da Etapa 8 (painel: jogadores, punições e denúncias). Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarContas } from '../contas.js';
import { criarConvites } from '../convites.js';
import { bancoLimpo, ligarServidor, desligar, pedir, conectarJogo } from './ajuda.mjs';

let db, contas, convites, srv, B, chefe;
const ids = {};
let ip = 1;
const entrar = async (apelido) => pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido }, headers: { 'X-Forwarded-For': '10.8.0.' + ip++ } });
const punir = (id, corpo, cookie = chefe) => pedir(B + `/api/admin/jogadores/${id}/punir`, { metodo: 'POST', cookie, corpo });

before(async () => {
  db = await bancoLimpo(); contas = criarContas(db); convites = criarConvites(db);
  srv = await ligarServidor(3111); B = srv.url;
  for (const [apelido, papel] of [['Chefe', 'administrador'], ['Ana', 'jogador']])
    ids[apelido] = (await contas.criarUsuario({ apelido, email: apelido.toLowerCase() + '@exemplo.com', senha: 'senha-' + apelido, papel })).usuarios_id;
  // a Ana convida a Bia, e a Bia convida o Caio
  for (const [quem, novo] of [['Ana', 'Bia'], ['Bia', 'Caio']]) {
    const c = await convites.gerar({ id: ids[quem], papel: 'jogador' });
    ids[novo] = (await convites.cadastrar({ codigo: c.codigo, apelido: novo, email: novo.toLowerCase() + '@exemplo.com', senha: 'senha-' + novo, aceite: true })).usuarios_id;
  }
  chefe = (await entrar('Chefe')).cookie;
});
after(async () => { if (srv) await desligar(srv); await db.fechar(); });

test('lista de jogadores com busca, e a ficha com quem convidou quem', async () => {
  const todos = (await pedir(B + '/api/admin/jogadores', { cookie: chefe })).json;
  assert.deepEqual(todos.map(j => j.apelido).sort(), ['Ana', 'Bia', 'Caio', 'Chefe']);
  const bia = todos.find(j => j.apelido === 'Bia');
  assert.equal(bia.convidado_por, 'Ana'); assert.equal(bia.convidou, 1); assert.equal(bia.punicao, null); assert.equal(bia.email, 'bia@exemplo.com');
  assert.deepEqual((await pedir(B + '/api/admin/jogadores?busca=CAIO@', { cookie: chefe })).json.map(j => j.apelido), ['Caio']);
  assert.deepEqual((await pedir(B + '/api/admin/jogadores?busca=bi', { cookie: chefe })).json.map(j => j.apelido), ['Bia']);
  const f = (await pedir(B + '/api/admin/jogadores/' + ids.Bia, { cookie: chefe })).json;
  assert.equal(f.convidado_por.apelido, 'Ana'); assert.deepEqual(f.convidou.map(c => c.apelido), ['Caio']);
  assert.deepEqual(f.punicoes, []); assert.deepEqual(f.denuncias, []);
  assert.equal((await pedir(B + '/api/admin/jogadores/999999', { cookie: chefe })).status, 404);
  // só o administrador
  const ana = (await entrar('Ana')).cookie;
  assert.equal((await pedir(B + '/api/admin/jogadores', { cookie: ana })).status, 403);
  assert.equal((await punir(ids.Bia, { tipo: 'banimento', motivo: 'teste' }, ana)).status, 403);
});

test('punir exige motivo e prazo válido; administrador não pode ser punido', async () => {
  assert.match((await punir(ids.Bia, { tipo: 'suspensao', dias: 7 })).json.error, /motivo/);
  assert.match((await punir(ids.Bia, { tipo: 'suspensao', dias: 2, motivo: 'xingou' })).json.error, /quantos dias/);
  assert.match((await punir(ids.Bia, { tipo: 'expulsar', motivo: 'xingou' })).json.error, /suspender ou banir/);
  assert.match((await punir(ids.Chefe, { tipo: 'banimento', motivo: 'teste' })).json.error, /administrador não podem/);
  assert.equal((await db.um('select count(*)::int n from punicoes')).n, 0);
});

test('suspender derruba na hora quem está jogando; a pessoa vê o motivo ao tentar entrar; desfazer libera', async () => {
  await pedir(B + '/api/admin/room', { metodo: 'POST', cookie: chefe, corpo: { name: 'praca', map: 'classic', teams: 0, minutes: 30 } });
  const bia = (await entrar('Bia')).cookie;
  const bot = conectarJogo(B, bia); await bot.aberto; bot.entrar('praca');
  assert.ok(await bot.esperar('welcome'));
  const r = await punir(ids.Bia, { tipo: 'suspensao', dias: 3, motivo: 'Xingou os colegas' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const aviso = await bot.esperar('closed', 2000);
  assert.ok(aviso, 'a Bia deveria ser desconectada na hora');
  assert.equal(aviso.titulo, 'Conta bloqueada'); assert.match(aviso.msg, /suspensa até .*Xingou os colegas/);
  assert.equal((await pedir(B + '/api/eu', { cookie: bia })).status, 401, 'a sessão deveria ter caído');
  const login = await entrar('Bia');
  assert.equal(login.status, 403); assert.match(login.json.error, /suspensa até/);
  // a lista e a ficha mostram a punição, com quem aplicou
  const j = (await pedir(B + '/api/admin/jogadores?busca=bia', { cookie: chefe })).json[0];
  assert.equal(j.punicao.tipo, 'suspensao');
  const dias = (new Date(j.punicao.ate) - Date.now()) / 86400000;
  assert.ok(dias > 2.9 && dias < 3.1, 'deveria valer por 3 dias');
  const f = (await pedir(B + '/api/admin/jogadores/' + ids.Bia, { cookie: chefe })).json;
  assert.equal(f.punicoes[0].autor, 'Chefe'); assert.equal(f.punicoes[0].motivo, 'Xingou os colegas');
  // desfazer
  assert.equal((await pedir(B + `/api/admin/jogadores/${ids.Bia}/revogar`, { metodo: 'POST', cookie: chefe })).json.desfeitas, 1);
  assert.equal((await entrar('Bia')).status, 200);
});

test('banir: sem prazo, e a conta não entra até desfazer', async () => {
  assert.equal((await punir(ids.Caio, { tipo: 'banimento', motivo: 'Trapaça' })).status, 200);
  const login = await entrar('Caio');
  assert.equal(login.status, 403); assert.match(login.json.error, /banida.*Trapaça/);
  const p = await db.um('select punicoes_termina_em, punicoes_usuario_autor from punicoes where punicoes_usuario = $1', [ids.Caio]);
  assert.equal(p.punicoes_termina_em, null); assert.equal(p.punicoes_usuario_autor, ids.Chefe);
});

test('denúncias: abertas primeiro, resolver tira da lista; a ficha mostra as recebidas', async () => {
  await db.q(`insert into denuncias (denuncias_usuario, denuncias_usuario_denunciado, denuncias_motivo, denuncias_sala) values
    ($1, $2, 'Xingamento', 'praca'), ($3, $2, 'Nome ofensivo', null)`, [ids.Ana, ids.Bia, ids.Caio]);
  const abertas = (await pedir(B + '/api/admin/denuncias', { cookie: chefe })).json;
  assert.equal(abertas.length, 2);
  assert.ok(abertas.every(d => d.denunciado === 'Bia' && !d.resolvida));
  assert.equal((await pedir(B + '/api/admin/jogadores?busca=bia', { cookie: chefe })).json[0].denuncias, 2);
  const r = await pedir(B + `/api/admin/denuncias/${abertas[0].id}/resolver`, { metodo: 'POST', cookie: chefe });
  assert.equal(r.json.ok, true);
  assert.equal((await pedir(B + '/api/admin/denuncias', { cookie: chefe })).json.length, 1);
  const todas = (await pedir(B + '/api/admin/denuncias?todas=1', { cookie: chefe })).json;
  assert.equal(todas.length, 2); assert.equal(todas.filter(d => d.resolvida).length, 1);
  const f = (await pedir(B + '/api/admin/jogadores/' + ids.Bia, { cookie: chefe })).json;
  assert.equal(f.denuncias.length, 2);
});
