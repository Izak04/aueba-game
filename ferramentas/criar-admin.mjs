// Cria a conta de ADMINISTRADOR do AUEBA (ou transforma uma conta existente em administrador).
// Uso, no servidor, dentro da pasta do projeto:
//   DATABASE_URL='postgresql:///aueba?host=/var/run/postgresql' node ferramentas/criar-admin.mjs
// A senha é digitada no terminal e não aparece na tela.
import readline from 'node:readline';
import { Writable } from 'node:stream';
import { abrirBanco, migrar } from '../banco.js';
import { criarContas, validarApelido, validarEmail, validarSenha, normalizarEmail } from '../contas.js';

// Perguntas no terminal. Num terminal de verdade (SSH), cada pergunta usa o próprio readline para mostrar
// o texto; na senha, o texto vai direto para a tela e o que se digita vai para uma saída muda (não aparece).
// Sem terminal (entrada por pipe, nos testes), lê uma linha por pergunta.
const TERMINAL = !!process.stdin.isTTY;
const linhasDoPipe = TERMINAL ? null : readline.createInterface({ input: process.stdin, terminal: false })[Symbol.asyncIterator]();
const mudo = new Writable({ write(_pedaco, _cod, pronto) { pronto(); } });

async function pergunta(texto, escondido = false) {
  if (!TERMINAL) {
    process.stdout.write(texto);
    const { value } = await linhasDoPipe.next();
    process.stdout.write('\n');
    return String(value ?? '').trim();
  }
  if (escondido) process.stdout.write(texto);
  const rl = readline.createInterface({ input: process.stdin, output: escondido ? mudo : process.stdout, terminal: true });
  rl.on('SIGINT', () => { process.stdout.write('\nCancelado.\n'); process.exit(130); });
  const r = await new Promise(ok => rl.question(escondido ? '' : texto, ok));
  rl.close();
  if (escondido) process.stdout.write('\n');
  return r.trim();
}
async function perguntaValida(texto, validar, escondido = false) {
  for (;;) {
    const r = await pergunta(texto, escondido);
    const erro = validar(r);
    if (!erro) return r;
    console.log('  ' + erro);
  }
}

const db = abrirBanco();
try {
  await migrar(db);
  const contas = criarContas(db);
  console.log('\n=== AUEBA: conta de administrador ===\n');
  const email = normalizarEmail(await perguntaValida('E-mail: ', validarEmail));
  const existente = await db.um('select usuarios_id, usuarios_apelido, usuarios_papel from usuarios where lower(usuarios_email) = $1', [email]);
  if (existente) {
    if (existente.usuarios_papel === 'administrador') console.log(`\nA conta "${existente.usuarios_apelido}" já é de administrador. Nada a fazer.`);
    else if ((await pergunta(`Já existe a conta "${existente.usuarios_apelido}" com esse e-mail. Transformar em administrador? (s/n) `)).toLowerCase().startsWith('s')) {
      await db.q(`update usuarios set usuarios_papel = 'administrador' where usuarios_id = $1`, [existente.usuarios_id]);
      console.log(`\nPronto: "${existente.usuarios_apelido}" agora é administrador.`);
    } else console.log('\nNada foi mudado.');
  } else {
    const apelido = await perguntaValida('Apelido (3 a 16 letras, números ou _): ', validarApelido);
    console.log('A senha não aparece enquanto você digita. Isso é normal.');
    let senha;
    for (;;) {
      senha = await perguntaValida('Senha (mínimo de 8 caracteres): ', validarSenha, true);
      if ((await pergunta('Repita a senha: ', true)) === senha) break;
      console.log('  As senhas não são iguais. Tente de novo.');
    }
    const u = await contas.criarUsuario({ apelido, email, senha, papel: 'administrador' });
    console.log(`\nPronto: conta de administrador "${u.usuarios_apelido}" criada.`);
  }
  console.log('Entre em https://aueba.com.br/entrar com esse e-mail e senha. O painel fica em /admin.');
  console.log('A partir de agora, a senha antiga do painel (ADMIN_SENHA) não vale mais.\n');
} catch (e) {
  console.error('\nErro: ' + (e.publico ? e.message : e.stack || e.message) + '\n');
  process.exitCode = 1;
} finally {
  await db.fechar();
  process.stdin.pause();
}
