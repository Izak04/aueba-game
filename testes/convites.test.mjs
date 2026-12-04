// Testes da Etapa 3 (filtro de apelidos, convites, cadastro e recuperação de senha).
// Comando no topo de testes/banco.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { apelidoProibido } from '../filtro.js';
import { criarContas, hashToken } from '../contas.js';
import { criarConvites } from '../convites.js';
import { bancoLimpo, ligarServidor, desligar, pedir, smtpFalso, lerMensagem } from './ajuda.mjs';

let db, contas, convites, srv, smtp, B;
before(async () => {
  db = await bancoLimpo();
  contas = criarContas(db);
  convites = criarConvites(db);
  smtp = await smtpFalso(2526);
  srv = await ligarServidor(3105, smtp.env);
  B = srv.url;
});
after(async () => { if (srv) await desligar(srv); if (smtp) await smtp.fechar(); await db.fechar(); });

let ip = 1;
const outroIp = () => ({ 'X-Forwarded-For': `10.1.0.${ip++}` });
const entrar = async (email, senha) => (await pedir(B + '/api/entrar', { metodo: 'POST', corpo: { email, senha }, headers: outroIp() })).cookie;
const gerar = cookie => pedir(B + '/api/convites', { metodo: 'POST', cookie });
const codigoDe = link => link.split('/convite/')[1];
const cadastrar = (corpo, headers = outroIp()) => pedir(B + '/api/cadastro', { metodo: 'POST', corpo, headers });

test('filtro de apelidos: barra palavrões e disfarces, deixa nomes inocentes', () => {
  for (const a of ['PuTa_123', 'p0rr4', 'Caralhooo', 'FDP_10', 'merdinha', 'cu', 'Pau_Mole', 'fuuuck', 'Bucet4', 'sexo_bom'])
    assert.ok(apelidoProibido(a), `deveria barrar ${a}`);
  for (const a of ['Computador', 'Cuspidor', 'Pintor', 'Rolando', 'Fagundes', 'Analista', 'Escudo', 'Mercado', 'Boston', 'Ana', 'Pedro_99'])
    assert.equal(apelidoProibido(a), null, `não deveria barrar ${a}`);
  assert.match(apelidoProibido('Admin_Oficial'), /reservado/);
  assert.equal(apelidoProibido('Admin', { administrador: true }), null);
});

test('jogador gera convite; o amigo se cadastra pelo link e já entra', async () => {
  await contas.criarUsuario({ apelido: 'Ana', email: 'ana@exemplo.com', senha: 'senha-da-ana' });
  const ana = await entrar('ana@exemplo.com', 'senha-da-ana');
  const s0 = await pedir(B + '/api/convites', { cookie: ana });
  assert.equal(s0.json.saldo, 5); assert.equal(s0.json.ilimitado, false); assert.deepEqual(s0.json.convites, []);
  const g = await gerar(ana);
  assert.equal(g.status, 200); assert.equal(g.json.saldo, 4);
  assert.match(g.json.link, /^http:\/\/127\.0\.0\.1:3105\/convite\/[\w-]{40,}$/);
  const codigo = codigoDe(g.json.link);
  assert.equal(await db.um('select 1 from convites where convites_codigo = $1', [codigo]), null, 'o código não pode ficar no banco');
  const v = await pedir(B + '/api/convite/' + codigo);
  assert.equal(v.json.convidadoPor, 'Ana');
  assert.equal((await pedir(B + '/convite/' + codigo)).status, 200);
  // cadastro com erros não gasta o convite
  assert.match((await cadastrar({ codigo, apelido: 'Merdinha', email: 'beto@exemplo.com', senha: 'senha-do-beto', aceite: true })).json.error, /não é permitido/);
  assert.match((await cadastrar({ codigo, apelido: 'Beto', email: 'beto@exemplo.com', senha: 'senha-do-beto' })).json.error, /aceitar os Termos/);
  assert.match((await cadastrar({ codigo, apelido: 'Beto', email: 'ANA@exemplo.com', senha: 'senha-do-beto', aceite: true })).json.error, /já existe uma conta com esse e-mail/i);
  assert.match((await cadastrar({ codigo, apelido: 'ana', email: 'beto@exemplo.com', senha: 'senha-do-beto', aceite: true })).json.error, /apelido já está em uso/);
  assert.match((await cadastrar({ codigo, apelido: 'Beto', email: 'beto@exemplo.com', senha: 'curta', aceite: true })).json.error, /8 caracteres/);
  // agora certo
  const ok = await cadastrar({ codigo, apelido: 'Beto', email: 'beto@exemplo.com', senha: 'senha-do-beto', aceite: true });
  assert.equal(ok.status, 200); assert.equal(ok.json.apelido, 'Beto');
  assert.ok(ok.setCookie.some(c => c.startsWith('aueba_sessao=') && c.includes('HttpOnly')));
  assert.equal((await pedir(B + '/api/eu', { cookie: ok.cookie })).json.apelido, 'Beto');
  const beto = await db.um(`select usuarios_convite, usuarios_termo_aceito_em from usuarios where usuarios_apelido = 'Beto'`);
  assert.equal(beto.usuarios_convite, 5); assert.ok(beto.usuarios_termo_aceito_em);
  // o convite foi usado e registra quem entrou
  const lista = (await pedir(B + '/api/convites', { cookie: ana })).json.convites;
  assert.equal(lista[0].estado, 'usado'); assert.equal(lista[0].convidado, 'Beto');
  const reuso = await cadastrar({ codigo, apelido: 'Caio', email: 'caio@exemplo.com', senha: 'senha-do-caio', aceite: true });
  assert.match(reuso.json.error, /já foi usado/);
  assert.match((await pedir(B + '/api/convite/' + codigo)).json.error, /já foi usado/);
});

test('convite vence em 7 dias; cancelar devolve o convite; sem saldo não gera', async () => {
  const ana = await entrar('ana@exemplo.com', 'senha-da-ana');
  const g = await gerar(ana);
  const c = codigoDe(g.json.link);
  const row = await db.um('select convites_id, convites_expira_em - convites_criado_em as dur from convites where convites_codigo = $1', [hashToken(c)]);
  assert.equal(row.dur.days, 7);
  await db.q(`update convites set convites_expira_em = now() - interval '1 second' where convites_id = $1`, [row.convites_id]);
  assert.match((await pedir(B + '/api/convite/' + c)).json.error, /venceu/);
  assert.match((await cadastrar({ codigo: c, apelido: 'Dani', email: 'dani@exemplo.com', senha: 'senha-da-dani', aceite: true })).json.error, /venceu/);
  // cancelar: gera, cancela, o saldo volta
  const antes = (await pedir(B + '/api/convites', { cookie: ana })).json.saldo;
  const g2 = await gerar(ana);
  assert.equal(g2.json.saldo, antes - 1);
  const id = (await pedir(B + '/api/convites', { cookie: ana })).json.convites[0].id;
  const canc = await pedir(B + `/api/convites/${id}/cancelar`, { metodo: 'POST', cookie: ana });
  assert.equal(canc.json.saldo, antes);
  assert.equal((await pedir(B + `/api/convites/${id}/cancelar`, { metodo: 'POST', cookie: ana })).status, 400);
  assert.match((await pedir(B + '/api/convite/' + codigoDe(g2.json.link))).json.error, /cancelado/);
  // gasta tudo
  let n = antes;
  while (n > 0) { assert.equal((await gerar(ana)).status, 200); n--; }
  const sem = await gerar(ana);
  assert.equal(sem.status, 400); assert.match(sem.json.error, /não tem convites agora/);
  // outra pessoa não cancela convite da Ana
  await contas.criarUsuario({ apelido: 'Edu', email: 'edu@exemplo.com', senha: 'senha-do-edu' });
  const edu = await entrar('edu@exemplo.com', 'senha-do-edu');
  const idAna = (await pedir(B + '/api/convites', { cookie: ana })).json.convites[0].id;
  assert.equal((await pedir(B + `/api/convites/${idAna}/cancelar`, { metodo: 'POST', cookie: edu })).status, 400);
});

test('convites exigem login; código errado repetido bloqueia o IP', async () => {
  assert.equal((await pedir(B + '/api/convites')).status, 401);
  assert.equal((await pedir(B + '/api/convites', { metodo: 'POST' })).status, 401);
  const r = await pedir(B + '/convites');
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/entrar?volta=%2Fconvites');
  const h = { 'X-Forwarded-For': '10.9.9.9' };
  for (let i = 0; i < 5; i++) assert.equal((await pedir(B + '/api/convite/inventado' + i, { headers: h })).status, 404);
  assert.equal((await pedir(B + '/api/convite/inventado', { headers: h })).status, 429);
});

test('administrador tem convites ilimitados e vê quem convidou quem', async () => {
  await contas.criarUsuario({ apelido: 'Chefe', email: 'chefe@exemplo.com', senha: 'senha-do-chefe', papel: 'administrador' });
  const chefe = await entrar('chefe@exemplo.com', 'senha-do-chefe');
  for (let i = 0; i < 8; i++) assert.equal((await gerar(chefe)).status, 200);
  const s = await pedir(B + '/api/convites', { cookie: chefe });
  assert.equal(s.json.ilimitado, true);
  assert.equal((await db.um(`select usuarios_convite from usuarios where usuarios_apelido = 'Chefe'`)).usuarios_convite, 5, 'o saldo do administrador não muda');
  const todos = await pedir(B + '/api/admin/convites', { cookie: chefe });
  assert.equal(todos.status, 200);
  assert.ok(todos.json.some(c => c.autor === 'Ana' && c.convidado === 'Beto'));
  const ana = await entrar('ana@exemplo.com', 'senha-da-ana');
  assert.equal((await pedir(B + '/api/admin/convites', { cookie: ana })).status, 403);
});

test('dois cadastros ao mesmo tempo com o mesmo convite: só um entra', async () => {
  const chefe = await entrar('chefe@exemplo.com', 'senha-do-chefe');
  const c = codigoDe((await gerar(chefe)).json.link);
  const [a, b] = await Promise.all([
    cadastrar({ codigo: c, apelido: 'Gemeo1', email: 'g1@exemplo.com', senha: 'senha-gemeo-1', aceite: true }),
    cadastrar({ codigo: c, apelido: 'Gemeo2', email: 'g2@exemplo.com', senha: 'senha-gemeo-2', aceite: true }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 400]);
  assert.equal((await db.um(`select count(*)::int n from usuarios where usuarios_apelido like 'Gemeo%'`)).n, 1);
});

test('+1 convite por dia de jogo, até 5, e nunca para o administrador', async () => {
  const beto = await db.um(`select usuarios_id from usuarios where usuarios_apelido = 'Beto'`);
  await db.q('update usuarios set usuarios_convite = 3, usuarios_dia_convite = null where usuarios_id = $1', [beto.usuarios_id]);
  assert.equal(await convites.ganharDoDia(beto.usuarios_id), true);
  assert.equal(await convites.ganharDoDia(beto.usuarios_id), false, 'só 1 por dia');
  await db.q(`update usuarios set usuarios_dia_convite = usuarios_dia_convite - 1 where usuarios_id = $1`, [beto.usuarios_id]);
  assert.equal(await convites.ganharDoDia(beto.usuarios_id), true, 'outro dia, outro convite');
  assert.equal((await db.um('select usuarios_convite from usuarios where usuarios_id = $1', [beto.usuarios_id])).usuarios_convite, 5);
  await db.q(`update usuarios set usuarios_dia_convite = usuarios_dia_convite - 1 where usuarios_id = $1`, [beto.usuarios_id]);
  assert.equal(await convites.ganharDoDia(beto.usuarios_id), false, 'no máximo 5');
  const chefe = await db.um(`select usuarios_id from usuarios where usuarios_apelido = 'Chefe'`);
  assert.equal(await convites.ganharDoDia(chefe.usuarios_id), false);
});

test('esqueci minha senha: e-mail com link (STARTTLS + login), troca a senha e derruba as sessões', async () => {
  const sessaoVelha = await entrar('beto@exemplo.com', 'senha-do-beto');
  const n0 = smtp.mensagens.length;
  const r = await pedir(B + '/api/esqueci', { metodo: 'POST', corpo: { email: 'Beto@Exemplo.com' }, headers: outroIp() });
  const fantasma = await pedir(B + '/api/esqueci', { metodo: 'POST', corpo: { email: 'ninguem@exemplo.com' }, headers: outroIp() });
  assert.equal(r.status, 200); assert.deepEqual(r.json, fantasma.json, 'a resposta não pode revelar se o e-mail tem conta');
  const m = await smtp.esperarMensagem(n0 + 1);
  assert.ok(m, 'nenhum e-mail chegou');
  assert.equal(m.seguro, true, 'o e-mail deveria ir por STARTTLS');
  assert.deepEqual(smtp.logins.at(-1), { usuario: 'aueba@aueba.com.br', senha: 'senha-do-email' });
  const { cabecalho, assunto, corpo } = lerMensagem(m.texto);
  assert.match(cabecalho, /^From: AUEBA <aueba@aueba\.com\.br>$/m);
  assert.match(cabecalho, /^To: <beto@exemplo\.com>$/m);
  assert.equal(assunto, 'AUEBA: criar uma senha nova');
  assert.match(corpo, /Olá, Beto!/);
  const link = /http:\/\/127\.0\.0\.1:3105\/redefinir\/([\w-]+)/.exec(corpo);
  assert.ok(link, 'o e-mail não tem o link'); const token = link[1];
  await new Promise(ok => setTimeout(ok, 300));
  assert.equal(smtp.mensagens.length, n0 + 1, 'o e-mail sem conta não deveria gerar envio');
  assert.equal((await pedir(B + '/api/redefinir/' + token)).status, 200);
  assert.equal((await pedir(B + '/redefinir/' + token)).status, 200);
  assert.match((await pedir(B + '/api/redefinir', { metodo: 'POST', corpo: { token, senha: 'curta' } })).json.error, /8 caracteres/);
  const ok = await pedir(B + '/api/redefinir', { metodo: 'POST', corpo: { token, senha: 'senha-nova-do-beto' } });
  assert.equal(ok.status, 200);
  assert.equal((await pedir(B + '/api/eu', { cookie: ok.cookie })).json.apelido, 'Beto', 'deveria entrar depois de trocar a senha');
  assert.equal((await pedir(B + '/api/eu', { cookie: sessaoVelha })).status, 401, 'a sessão antiga deveria cair');
  assert.equal(await entrar('beto@exemplo.com', 'senha-do-beto'), '', 'a senha velha não pode valer');
  assert.ok(await entrar('beto@exemplo.com', 'senha-nova-do-beto'));
  assert.match((await pedir(B + '/api/redefinir', { metodo: 'POST', corpo: { token, senha: 'outra-senha-nova' } })).json.error, /não vale mais/);
  assert.equal((await pedir(B + '/api/redefinir/' + token)).status, 404);
});

test('recuperação: no máximo 3 e-mails por hora por conta e 5 pedidos por hora por IP; banido não recebe', async () => {
  await db.q('delete from recuperacoes');
  const n0 = smtp.mensagens.length;
  // 4 pedidos ao mesmo tempo (o envio acontece em paralelo, em segundo plano)
  await Promise.all([0, 1, 2, 3].map(() => pedir(B + '/api/esqueci', { metodo: 'POST', corpo: { email: 'ana@exemplo.com' }, headers: outroIp() })));
  await smtp.esperarMensagem(n0 + 3); await new Promise(ok => setTimeout(ok, 500));
  assert.equal(smtp.mensagens.length, n0 + 3, 'deveria mandar só 3 por hora');
  const h = { 'X-Forwarded-For': '10.8.8.8' };
  for (let i = 0; i < 5; i++) assert.equal((await pedir(B + '/api/esqueci', { metodo: 'POST', corpo: { email: 'x@exemplo.com' }, headers: h })).status, 200);
  assert.equal((await pedir(B + '/api/esqueci', { metodo: 'POST', corpo: { email: 'x@exemplo.com' }, headers: h })).status, 429);
  const edu = await db.um(`select usuarios_id from usuarios where usuarios_apelido = 'Edu'`);
  await db.q(`insert into punicoes (punicoes_usuario, punicoes_tipo) values ($1, 'banimento')`, [edu.usuarios_id]);
  const n1 = smtp.mensagens.length;
  await pedir(B + '/api/esqueci', { metodo: 'POST', corpo: { email: 'edu@exemplo.com' }, headers: outroIp() });
  await new Promise(ok => setTimeout(ok, 800));
  assert.equal(smtp.mensagens.length, n1, 'conta banida não recebe link');
});

test('páginas públicas abrem sem login', async () => {
  for (const p of ['/termos', '/privacidade', '/esqueci', '/entrar', '/convite/qualquer', '/redefinir/qualquer']) {
    const r = await pedir(B + p);
    assert.equal(r.status, 200, p); assert.match(r.texto, /AUEBA/, p);
  }
});
