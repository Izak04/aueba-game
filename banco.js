// AUEBA — acesso ao banco PostgreSQL (pacote "pg").
// A conexão vem de DATABASE_URL (no servidor: /etc/aueba.env).
// As migrações ficam em banco/NNN_nome.sql e são aplicadas, em ordem, quando o servidor liga.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const BASE = path.dirname(fileURLToPath(import.meta.url));
const PASTA_MIGRACOES = path.join(BASE, 'banco');

// bigint (ids) vira número; date continua texto ("2026-11-30"), sem conversão de fuso
pg.types.setTypeParser(20, v => Number(v));
pg.types.setTypeParser(1082, v => v);

export function abrirBanco(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('Falta a variável DATABASE_URL (endereço do banco de dados). Veja deploy/LEIA-ME-SERVIDOR.md.');
  const pool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30000 });
  pool.on('error', e => console.error('Erro numa conexão parada com o banco:', e.message));
  const db = {
    pool,
    q: (sql, params) => pool.query(sql, params),
    um: async (sql, params) => (await pool.query(sql, params)).rows[0] || null,
    todos: async (sql, params) => (await pool.query(sql, params)).rows,
    // roda fn(cliente) numa transação: confirma se der certo, desfaz se der erro
    async transacao(fn) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const r = await fn(c);
        await c.query('commit');
        return r;
      } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
    },
    fechar: () => pool.end(),
  };
  return db;
}

// Aplica as migrações que faltam. Uma trava no banco impede dois servidores de migrar ao mesmo tempo.
export async function migrar(db, log = () => {}) {
  const c = await db.pool.connect();
  try {
    await c.query('select pg_advisory_lock(7272701)');
    await c.query(`create table if not exists migracoes (
      migracoes_id bigint generated always as identity primary key,
      migracoes_nome text not null unique,
      migracoes_aplicada_em timestamptz not null default now())`);
    const feitas = new Set((await c.query('select migracoes_nome from migracoes')).rows.map(r => r.migracoes_nome));
    const arquivos = fs.readdirSync(PASTA_MIGRACOES).filter(f => /^\d{3}_[a-z0-9_]+\.sql$/.test(f)).sort();
    let n = 0;
    for (const f of arquivos) {
      if (feitas.has(f)) continue;
      const sql = fs.readFileSync(path.join(PASTA_MIGRACOES, f), 'utf8');
      await c.query('begin');
      try {
        await c.query(sql);
        await c.query('insert into migracoes (migracoes_nome) values ($1)', [f]);
        await c.query('commit');
      } catch (e) {
        await c.query('rollback');
        throw new Error(`A migração ${f} falhou: ${e.message}`);
      }
      log(`Banco: migração aplicada (${f})`);
      n++;
    }
    return n;
  } finally {
    await c.query('select pg_advisory_unlock(7272701)').catch(() => {});
    c.release();
  }
}

// ---------------- Mapas ----------------
// No banco, os blocos ficam em bytea (RLE puro). Para o jogo, voltam ao formato de arquivo:
// { name, sx, sy, sz, sea, data (base64), updated (ms) }.
const paraMapa = r => ({
  id: r.mapas_chave, name: r.mapas_nome, sx: r.mapas_largura, sy: r.mapas_altura, sz: r.mapas_profundidade,
  sea: r.mapas_mar, data: Buffer.from(r.mapas_dado).toString('base64'), updated: new Date(r.mapas_atualizado_em).getTime(),
});

export async function carregarMapas(db) {
  return (await db.todos('select * from mapas order by mapas_nome')).map(paraMapa);
}

// Salva (cria ou substitui) um mapa. "updated" opcional, em ms (usado ao importar arquivos).
export async function salvarMapa(db, chave, m, usuarioId = null, updated = null) {
  const r = await db.um(`
    insert into mapas (mapas_chave, mapas_nome, mapas_largura, mapas_altura, mapas_profundidade, mapas_mar, mapas_dado, mapas_usuario, mapas_atualizado_em)
    values ($1, $2, $3, $4, $5, $6, $7, $8, coalesce(to_timestamp($9::double precision / 1000), now()))
    on conflict (mapas_chave) do update set
      mapas_nome = excluded.mapas_nome, mapas_largura = excluded.mapas_largura, mapas_altura = excluded.mapas_altura,
      mapas_profundidade = excluded.mapas_profundidade, mapas_mar = excluded.mapas_mar, mapas_dado = excluded.mapas_dado,
      mapas_usuario = excluded.mapas_usuario, mapas_atualizado_em = excluded.mapas_atualizado_em
    returning *`,
  [chave, m.name, m.sx, m.sy, m.sz, m.sea ?? 12, Buffer.from(m.data, 'base64'), usuarioId, updated]);
  return paraMapa(r);
}

export async function apagarMapa(db, chave) {
  return (await db.q('delete from mapas where mapas_chave = $1', [chave])).rowCount > 0;
}

// Importa os arquivos de mapas/ para o banco: os que ainda não existem lá e os que são mais novos
// que a cópia do banco (ex.: depois de rodar ferramentas/gerar-guareba.mjs). Os arquivos não são apagados.
export async function importarArquivosDeMapas(db, pasta, log = () => {}) {
  if (!fs.existsSync(pasta)) return 0;
  const noBanco = new Map((await db.todos('select mapas_chave, mapas_atualizado_em from mapas'))
    .map(r => [r.mapas_chave, new Date(r.mapas_atualizado_em).getTime()]));
  let n = 0;
  for (const f of fs.readdirSync(pasta).sort()) {
    if (!f.endsWith('.json')) continue;
    const chave = f.slice(0, -5);
    if (!/^[a-z0-9_-]{1,40}$/.test(chave)) { log(`Mapa ignorado (nome de arquivo inválido): ${f}`); continue; }
    let m;
    try { m = JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8')); } catch { log(`Mapa com problema ignorado: ${f}`); continue; }
    const updated = Number(m.updated) || fs.statSync(path.join(pasta, f)).mtimeMs;
    if (noBanco.has(chave) && noBanco.get(chave) >= Math.floor(updated)) continue;
    await salvarMapa(db, chave, { ...m, name: m.name || chave }, null, updated);
    log(`Banco: mapa ${noBanco.has(chave) ? 'atualizado' : 'importado'} do arquivo ${f}`);
    n++;
  }
  return n;
}
