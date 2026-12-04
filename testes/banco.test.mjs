// Testes da Etapa 1 (banco). Rode com:
//   DATABASE_URL='postgresql:///aueba_teste?host=/var/run/postgresql' node --experimental-websocket --test --test-concurrency=1 testes/
// ATENÇÃO: apaga tudo no banco de teste. Só roda se o nome do banco terminar em "_teste".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { carregarMapas, salvarMapa, apagarMapa, importarArquivosDeMapas, migrar } from '../banco.js';
import { generateTerrain, mapFromWorld } from '../public/shared/world.js';
import { BASE, URL_TESTE, bancoLimpo, ligarServidor, desligar, pedir, conectarJogo } from './ajuda.mjs';
import { criarContas } from '../contas.js';

let db;

before(async () => { db = await bancoLimpo({ migrado: false }); });
after(async () => { await db.fechar(); });

test('as migrações rodam num banco vazio e não repetem', async () => {
  const n1 = await migrar(db);
  assert.ok(n1 >= 1);
  assert.equal(await migrar(db), 0);
  const tabelas = (await db.todos(`select table_name from information_schema.tables where table_schema = 'public' order by 1`)).map(r => r.table_name);
  for (const t of ['usuarios', 'sessoes', 'convites', 'recuperacoes', 'punicoes', 'denuncias', 'mapas', 'salas', 'partidas', 'participacoes', 'pontuacoes', 'configuracoes', 'migracoes'])
    assert.ok(tabelas.includes(t), `falta a tabela ${t}`);
});

test('nomes seguem a convenção (tabela_atributo, tabela_id, tabela_entidade)', async () => {
  const cols = await db.todos(`select table_name t, column_name c from information_schema.columns where table_schema = 'public'`);
  for (const { t, c } of cols) {
    assert.ok(c.startsWith(t + '_'), `coluna fora do padrão: ${t}.${c}`);
    assert.match(c, /^[a-z0-9_]+$/, `coluna com caractere estranho: ${t}.${c}`);
  }
  const pks = await db.todos(`
    select tc.table_name t, kcu.column_name c from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu using (constraint_schema, constraint_name)
    where tc.constraint_type = 'PRIMARY KEY' and tc.table_schema = 'public'`);
  for (const { t, c } of pks) assert.equal(c, t + '_id');
  const singular = { usuarios: 'usuario', mapas: 'mapa', salas: 'sala', partidas: 'partida' };
  const fks = await db.todos(`
    select kcu.table_name t, kcu.column_name c, ccu.table_name ref from information_schema.referential_constraints rc
    join information_schema.key_column_usage kcu on kcu.constraint_name = rc.constraint_name
    join information_schema.constraint_column_usage ccu on ccu.constraint_name = rc.constraint_name
    where kcu.table_schema = 'public'`);
  assert.ok(fks.length >= 15);
  for (const { t, c, ref } of fks) {
    assert.ok(singular[ref], `chave estrangeira para tabela sem singular conhecido: ${ref}`);
    assert.ok(c === `${t}_${singular[ref]}` || c.startsWith(`${t}_${singular[ref]}_`), `chave estrangeira fora do padrão: ${t}.${c} → ${ref}`);
  }
});

test('apelido e e-mail são únicos sem diferenciar maiúsculas', async () => {
  const ins = (apelido, email) => db.q(`insert into usuarios (usuarios_apelido, usuarios_email, usuarios_senha, usuarios_termo_aceito_em)
    values ($1, $2, 'x', now())`, [apelido, email]);
  await ins('Ana', 'ana@exemplo.com');
  await assert.rejects(ins('ANA', 'outra@exemplo.com'), e => e.code === '23505');
  await assert.rejects(ins('Bia', 'Ana@Exemplo.com'), e => e.code === '23505');
  await assert.rejects(ins('ab', 'curto@exemplo.com'), e => e.code === '23514'); // apelido curto demais
  await db.q('delete from usuarios');
});

test('os mapas da pasta são importados iguais, uma vez só', async () => {
  const pasta = path.join(BASE, 'mapas');
  const arquivos = fs.readdirSync(pasta).filter(f => f.endsWith('.json'));
  assert.equal(await importarArquivosDeMapas(db, pasta), arquivos.length);
  assert.equal(await importarArquivosDeMapas(db, pasta), 0);
  const mapas = await carregarMapas(db);
  for (const f of arquivos) {
    const arq = JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8'));
    const m = mapas.find(x => x.id === f.slice(0, -5));
    assert.ok(m, `não importou ${f}`);
    assert.equal(m.data, arq.data, `blocos diferentes em ${f}`);
    assert.deepEqual([m.name, m.sx, m.sy, m.sz, m.sea], [arq.name, arq.sx, arq.sy, arq.sz, arq.sea]);
    if (arq.updated) assert.equal(m.updated, arq.updated);
  }
});

test('um arquivo mais novo atualiza o banco; um mais velho não', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mapas-'));
  // parte da cópia do banco; quem baixou o jogo não tem os arquivos de mapas/, então cria o Campinho se faltar
  if (!(await carregarMapas(db)).some(m => m.id === 'campinho'))
    await salvarMapa(db, 'campinho', mapFromWorld(generateTerrain({ size: 128, seed: 5, relief: 'plano', rivers: 'poucos', trees: 'poucas' }), 'Campinho'));
  const noBanco = (await carregarMapas(db)).find(m => m.id === 'campinho');
  const original = { name: noBanco.name, sx: noBanco.sx, sy: noBanco.sy, sz: noBanco.sz, sea: noBanco.sea, data: noBanco.data };
  fs.writeFileSync(path.join(tmp, 'campinho.json'), JSON.stringify({ ...original, name: 'Campinho velho', updated: noBanco.updated - 1000 }));
  assert.equal(await importarArquivosDeMapas(db, tmp), 0);
  fs.writeFileSync(path.join(tmp, 'campinho.json'), JSON.stringify({ ...original, name: 'Campinho novo', updated: noBanco.updated + 1000 }));
  assert.equal(await importarArquivosDeMapas(db, tmp), 1);
  assert.equal((await carregarMapas(db)).find(m => m.id === 'campinho').name, 'Campinho novo');
  fs.rmSync(tmp, { recursive: true });
});

test('salvar e apagar um mapa', async () => {
  const base = (await carregarMapas(db)).find(m => m.id === 'campinho');
  const salvo = await salvarMapa(db, 'meu-teste', { name: 'Meu teste', sx: base.sx, sy: base.sy, sz: base.sz, sea: 0, data: base.data });
  assert.equal(salvo.data, base.data);
  assert.ok(Math.abs(salvo.updated - Date.now()) < 5000);
  assert.equal(await apagarMapa(db, 'meu-teste'), true);
  assert.equal(await apagarMapa(db, 'meu-teste'), false);
});

// ---------------- Servidor de verdade usando o banco de teste ----------------
test('o servidor lê os mapas do banco, salva, apaga e abre sala', async () => {
  const B = 'http://127.0.0.1:3102';
  let s = await ligarServidor(3102);
  try {
    // desde a Etapa 4, o jogo exige login
    await criarContas(db).criarUsuario({ apelido: 'Robo', email: 'robo@exemplo.com', senha: 'senha-do-robo' });
    const jog = (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email: 'robo@exemplo.com', senha: 'senha-do-robo' } })).cookie;
    const lista = await (await fetch(B + '/api/maps', { headers: { cookie: jog } })).json();
    assert.ok(lista.some(m => m.id === 'guareba-city'), 'Guaréba City não está na lista');
    // o painel usa a conta de administrador (Etapa 8)
    await criarContas(db).criarUsuario({ apelido: 'Chefe', email: 'chefe@exemplo.com', senha: 'senha-do-chefe', papel: 'administrador' });
    const cookie = (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email: 'chefe@exemplo.com', senha: 'senha-do-chefe' } })).cookie;
    const api = (rota, opcoes = {}) => fetch(B + '/api/admin/' + rota, { ...opcoes, headers: { cookie } }).then(r => r.json());
    const campinho = await api('map/campinho');
    assert.equal(campinho.sx, 128);
    // salvar um mapa pelo editor
    const r = await api('map', { method: 'POST', body: JSON.stringify({ ...campinho, name: 'Mapa do Editor' }) });
    assert.deepEqual(r, { ok: true, id: 'mapa-do-editor' });
    assert.equal((await api('map', { method: 'POST', body: JSON.stringify({ ...campinho, name: 'Mapa do Editor' }) })).error, 'exists');
    // sala no Guaréba City e um bot entrando
    assert.equal((await api('room', { method: 'POST', body: JSON.stringify({ name: 'teste', map: 'guareba-city', teams: 2, minutes: 30 }) })).ok, true);
    const bot = conectarJogo(B, jog);
    assert.equal(await bot.aberto, true);
    bot.entrar('teste', { team: 0 });
    assert.ok(await bot.esperar('welcome'), 'o bot não recebeu welcome');
    assert.ok(await bot.esperar('s'), 'o bot não recebeu o estado da sala');
    bot.ws.close();
    // o mapa salvo continua depois de reiniciar o servidor
    await desligar(s);
    s = await ligarServidor(3102);
    const lista2 = await (await fetch(B + '/api/maps', { headers: { cookie: jog } })).json();
    assert.ok(lista2.some(m => m.id === 'mapa-do-editor'), 'o mapa salvo sumiu depois de reiniciar');
    const cookie2 = cookie; // a sessão fica no banco: continua valendo depois de reiniciar
    const apagou = await fetch(B + '/api/admin/map/mapa-do-editor', { method: 'DELETE', headers: { cookie: cookie2 } }).then(r => r.json());
    assert.deepEqual(apagou, { ok: true });
    assert.ok(!(await (await fetch(B + '/api/maps', { headers: { cookie: jog } })).json()).some(m => m.id === 'mapa-do-editor'));
  } finally { await desligar(s); }
});

test('sem DATABASE_URL o servidor avisa e não liga', async () => {
  const p = spawn(process.execPath, ['server.js'], { cwd: BASE, env: { ...process.env, PORT: '3103', HOST: '127.0.0.1', DATABASE_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let saida = ''; p.stderr.on('data', d => { saida += d; }); p.stdout.on('data', d => { saida += d; });
  const codigo = await new Promise(ok => p.on('exit', ok));
  assert.equal(codigo, 1);
  assert.match(saida, /DATABASE_URL/);
});
