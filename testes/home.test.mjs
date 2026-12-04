// Testes da Etapa 5 (home pública e ranking da semana). Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarContas } from '../contas.js';
import { bancoLimpo, ligarServidor, desligar, pedir } from './ajuda.mjs';

let db, contas, srv, B;
before(async () => { db = await bancoLimpo(); contas = criarContas(db); srv = await ligarServidor(3107); B = srv.url; });
after(async () => { if (srv) await desligar(srv); await db.fechar(); });

test('a home é pública e tem a história, os botões e o aviso do computador', async () => {
  const r = await pedir(B + '/');
  assert.equal(r.status, 200);
  for (const t of ['Guaréba City era uma cidade tranquila, até a noite em que o céu se abriu em quadradinhos.', 'Tenho um convite', 'href="/entrar"', 'Jogue no computador', 'href="/termos"', 'href="/privacidade"'])
    assert.ok(r.texto.includes(t), `a home não tem: ${t}`);
  assert.doesNotMatch(r.texto, /nerf/i);
});

test('a home carrega só o que é público; o resto do jogo continua fechado', async () => {
  for (const p of ['/home.js', '/conta.js', '/character.js', '/bilus.js', '/shared/game-data.js', '/vendor/three.module.js', '/vendor/three.core.js', '/favicon.svg'])
    assert.equal((await pedir(B + p)).status, 200, p);
  const ico = await pedir(B + '/favicon.ico');
  assert.equal(ico.status, 200); assert.match(ico.headers.get('content-type'), /svg/);
  for (const p of ['/game.js', '/voxel-render.js', '/shared/world.js', '/api/rooms'])
    assert.equal((await pedir(B + p)).status, 401, p);
  assert.equal((await pedir(B + '/editor.js')).status, 302, 'o editor é do painel: vai para o login');
});

test('ranking da semana: público, top 20 por pontos, empate na mesma posição, e a posição de quem entrou', async () => {
  const vazio = await pedir(B + '/api/ranking');
  assert.equal(vazio.status, 200); assert.deepEqual(vazio.json.top, []); assert.equal(vazio.json.eu, null);
  assert.match(vazio.json.semana, /^\d{4}-\d{2}-\d{2}$/);
  // a semana começa na segunda-feira
  assert.equal(new Date(vazio.json.semana + 'T12:00:00Z').getUTCDay(), 1);
  const ids = [];
  for (let i = 0; i < 24; i++) ids.push((await contas.criarUsuario({ apelido: `Jogador${i}`, email: `j${i}@exemplo.com`, senha: 'senha-qualquer' })).usuarios_id);
  const semana = vazio.json.semana;
  for (let i = 0; i < 24; i++) await db.q(`insert into pontuacoes (pontuacoes_usuario, pontuacoes_semana, pontuacoes_valor) values ($1, $2, $3)`, [ids[i], semana, i === 1 ? 50 : 100 - i]);
  // pontos de outra semana não contam
  await db.q(`insert into pontuacoes (pontuacoes_usuario, pontuacoes_semana, pontuacoes_valor) values ($1, $2::date - 7, 999)`, [ids[23], semana]);
  const r = await pedir(B + '/api/ranking');
  assert.equal(r.json.top.length, 20);
  assert.deepEqual(r.json.top[0], { posicao: 1, apelido: 'Jogador0', pontos: 100 });
  assert.ok(!r.json.top.some(l => l.pontos === 999));
  // empate
  await db.q(`update pontuacoes set pontuacoes_valor = 98 where pontuacoes_usuario = $1 and pontuacoes_semana = $2`, [ids[3], semana]); // empata com Jogador2 (98)
  const e = (await pedir(B + '/api/ranking')).json.top;
  assert.equal(e.find(l => l.apelido === 'Jogador2').posicao, e.find(l => l.apelido === 'Jogador3').posicao);
  // quem entrou vê a própria posição, mesmo fora do top 20
  const login = await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email: 'j1@exemplo.com', senha: 'senha-qualquer' } });
  const eu = (await pedir(B + '/api/ranking', { cookie: login.cookie })).json.eu;
  assert.equal(eu.pontos, 50); assert.ok(eu.posicao > 20);
});
