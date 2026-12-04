// AUEBA — modo "Defender Guaréba City" (Etapa 11), no servidor.
// Os Bilus chegam em ondas pelas 4 bordas e andam pelas ruas até a PRAÇA. Cada um que chega enche o medidor
// de invasão; com 100%, os Bilus tomam a praça e a rodada acaba. A tropa vence se aguentar até o fim do tempo.
// Os Bilus NÃO são jogadores: ficam em room.inv.vivos. Dardos e bazuca das pessoas acertam neles (server.js chama
// acertarBilus e explosaoNosBilus). Quem dá o último acerto ganha os pontos no ranking da semana.
import { passoFisica } from './public/shared/fisica.js';
import { PLAYER, BILUS_JOGO, ARMAS_BILUS, GRAVIDADE_GOSMA } from './public/shared/game-data.js';

export const MAPA_BILUS = 'guareba-city';
export const MAX_BILUS_VIVOS = 25;
const TIPO = Object.fromEntries(BILUS_JOGO.map((t, i) => [t.id, { ...t, idx: i }]));
const PRIMEIRA_ONDA_MS = 8000, ENTRE_ONDAS_MS = 10000, GERAR_A_CADA_MS = 700, TRAVADO_MS = 2500;
// Variáveis só para os testes automáticos (deixam as ondas e o medidor mais rápidos)
const TESTE_PRIMEIRA_MS = Number(process.env.BILUS_PRIMEIRA_MS) || PRIMEIRA_ONDA_MS;
const TESTE_ONDA_INICIAL = Number(process.env.BILUS_ONDA_INICIAL) || 1;
const TESTE_INVASAO_X = Number(process.env.BILUS_INVASAO_X) || 1;

// Ruas do Guaréba City (o centro de cada rua, em coordenadas do mundo; o mapa tem 220 × 220 blocos).
// O gerador (ferramentas/gerar-guareba.mjs) faz ruas nos blocos 16, 60, 104, 148 e 192, com 12 blocos de largura.
const LINHAS = [22, 66, 110, 154, 198].map(c => c - 110 + 0.5);   // -87,5 · -43,5 · 0,5 · 44,5 · 88,5
const MEIA_RUA = 6;
// A praça é o quarteirão (coluna 2, linha 1): entre as ruas x = 0,5 e 44,5, e z = -43,5 e 0,5.
const PRACA = { x0: 0.5, x1: 44.5, z0: -43.5, z1: 0.5 };
// "Chegou à praça": entrou no quarteirão ou nas ruas em volta dele
const naPraca = b => b.x > PRACA.x0 - MEIA_RUA && b.x < PRACA.x1 + MEIA_RUA && b.z > PRACA.z0 - MEIA_RUA && b.z < PRACA.z1 + MEIA_RUA;
const maisPerto = (v, lista) => lista.reduce((a, c) => (Math.abs(c - v) < Math.abs(a - v) ? c : a));
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));

// Rota até a praça pelas ruas (grade): no máximo 2 trechos, primeiro pela rua em que está, depois pela da praça.
function rota(b) {
  const gx = maisPerto(b.x, LINHAS), gz = maisPerto(b.z, LINHAS);
  const naRuaH = Math.abs(b.z - gz) < MEIA_RUA - 0.5, naRuaV = Math.abs(b.x - gx) < MEIA_RUA - 0.5;
  if (naRuaH) { const tx = maisPerto(b.x, [PRACA.x0, PRACA.x1]); return [{ x: tx, z: gz }, { x: tx, z: limitar(gz, PRACA.z0, PRACA.z1) }]; }
  if (naRuaV) { const tz = maisPerto(b.z, [PRACA.z0, PRACA.z1]); return [{ x: gx, z: tz }, { x: limitar(gx, PRACA.x0, PRACA.x1), z: tz }]; }
  // fora da rua (num quintal): primeiro vai para a rua mais perto
  return Math.abs(b.x - gx) < Math.abs(b.z - gz) ? [{ x: gx, z: b.z }] : [{ x: b.x, z: gz }];
}

// Composição de uma onda: cresce a cada onda e com mais pessoas na sala
export function composicao(onda, pessoas = 1) {
  const n = Math.min(40, 4 + onda * 2 + Math.max(0, pessoas - 1) * 2);
  const bilinho = onda >= 2 ? Math.floor(n * 0.3) : 0;
  const cuspidor = onda >= 3 ? Math.floor(n * 0.2) : 0;
  const bilao = onda % 5 === 0 ? Math.floor(onda / 5) : 0;
  const lista = [...Array(n - bilinho - cuspidor).fill('bilus'), ...Array(bilinho).fill('bilinho'), ...Array(cuspidor).fill('cuspidor')];
  for (let i = lista.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [lista[i], lista[j]] = [lista[j], lista[i]]; }
  return [...lista, ...Array(bilao).fill('bilao')];
}

export function criarInvasao() {
  return { onda: TESTE_ONDA_INICIAL - 1, fase: 'espera', proximaEm: Date.now() + TESTE_PRIMEIRA_MS, aGerar: [], gerarEm: 0, vivos: new Map(), invasao: 0,
    projs: [], areas: [], proxId: 1, melhorOnda: 0, hudEm: 0 };
}
// Zera tudo (sala esvaziou ou rodada recomeçou)
export function zerarInvasao(room) {
  room.inv = criarInvasao();
}

function nascer(room, tipo, x, y, z) {
  const inv = room.inv, T = TIPO[tipo];
  const b = { id: inv.proxId++, tipo, T, x, y, z, vy: 0, yaw: 0, onGround: false, wet: false, hp: T.hp, estado: 0,
    rota: null, proxAtaque: Date.now() + 1500 + Math.random() * 1500, paradoAte: 0, ref: null, refEm: 0, pular: false, preso: 0, empacou: 0 };
  b.rota = rota(b);
  inv.vivos.set(b.id, b);
  return b;
}
// Ponto livre numa das bordas. O desvio sorteado (para não nascerem empilhados) às vezes cai dentro de um
// poste: por isso confere se está livre e, se não estiver, tenta de novo; no fim, usa o
// próprio marcador, sem desvio.
function pontoDeChegada(room) {
  const borda = (room.world.teamSpawns || []).flat();
  const lista = borda.length ? borda : room.world.spawns;
  let p = null;
  for (let i = 0; i < 10; i++) {
    p = lista[Math.floor(Math.random() * lista.length)];
    const c = { x: p.x + (Math.random() - 0.5) * 2, y: p.y, z: p.z + (Math.random() - 0.5) * 2 };
    if (!room.world.hitPlayer(c.x, c.y + 0.05, c.z)) return c;
  }
  return { x: p.x, y: p.y, z: p.z };
}
const livre = (room, x, y, z) => !room.world.hitPlayer(x, y + 0.05, z);

// Dano dos Bilus numa pessoa
function ferir(room, p, dano, lentoMs = 0) {
  if (!p.alive || Date.now() < p.protectUntil || room.state !== 'play') return;
  if (lentoMs) p.conn.send({ t: 'lento', ms: lentoMs });
  if (!dano) return;
  p.hp -= dano;
  room.broadcast({ t: 'hit', id: p.id, by: 0, hp: Math.max(0, Math.round(p.hp)) });
  if (p.hp <= 0) room.kill(p, null, 'Um Bilus');
}
const pessoasVivas = room => [...room.players.values()].filter(p => !p.robo && p.alive);
const dentroDaPessoa = (p, x, y, z, folga = 0) => (p.x - x) ** 2 + (p.z - z) ** 2 < (0.55 + folga) ** 2 && y >= p.y - folga && y <= p.y + PLAYER.height + 0.1 + folga;

// Quando o projétil pousa (ou acerta alguém): nuvem, poça, onda ou só um estouro
function pousar(room, pr, alvoDireto) {
  const A = ARMAS_BILUS[pr.arma], now = Date.now(), inv = room.inv;
  const p = [Math.round(pr.x * 100) / 100, Math.round(pr.y * 100) / 100, Math.round(pr.z * 100) / 100];
  if (A.dano && alvoDireto) ferir(room, alvoDireto, A.dano, A.lento || 0);
  if (A.nuvem) { inv.areas.push({ tipo: 'nuvem', x: pr.x, y: pr.y, z: pr.z, ...A.nuvem, ate: now + A.nuvem.dura }); room.broadcast({ t: 'bfx', id: pr.id, fx: 'nuvem', p }); }
  else if (A.poca) { inv.areas.push({ tipo: 'poca', x: pr.x, y: pr.y, z: pr.z, ...A.poca, ate: now + A.poca.dura }); room.broadcast({ t: 'bfx', id: pr.id, fx: 'poca', p }); }
  else if (A.onda) {
    for (const h of pessoasVivas(room)) if (Math.hypot(h.x - pr.x, h.z - pr.z) <= A.onda.raio && Math.abs(h.y - pr.y) < 2.5) ferir(room, h, A.onda.dano);
    room.broadcast({ t: 'bfx', id: pr.id, fx: 'onda', p });
  } else room.broadcast({ t: 'bfx', id: pr.id, fx: 'estouro', p });
}

function atacar(room, b, alvo) {
  const A = ARMAS_BILUS[b.T.arma], s = b.T.tamanho;
  const o = { x: b.x - Math.sin(b.yaw) * 0.6 * s, y: b.y + 0.7 * s, z: b.z - Math.cos(b.yaw) * 0.6 * s };
  const err = () => (Math.random() - 0.5) * 1.6; // erra até ~0,8 m no alvo
  const tx = alvo.x + err(), tz = alvo.z + err(), ty = alvo.y + (A.arco ? 0 : 1.1);
  const dx = tx - o.x, dz = tz - o.z, dh = Math.hypot(dx, dz) || 1;
  let vx, vy, vz;
  if (A.arco) { // arco que cai perto do alvo
    const t = Math.max(0.5, dh / A.velocidade);
    vx = dx / t; vz = dz / t; vy = (ty - o.y + 0.5 * GRAVIDADE_GOSMA * t * t) / t;
  } else {
    const dy = ty - o.y, d = Math.hypot(dx, dy, dz) || 1;
    vx = dx / d * A.velocidade; vy = dy / d * A.velocidade + 1; vz = dz / d * A.velocidade;
  }
  const pr = { id: room.inv.proxId++, arma: b.T.arma, x: o.x, y: o.y, z: o.z, vx, vy, vz, g: A.arco ? GRAVIDADE_GOSMA : 2, idade: 0 };
  room.inv.projs.push(pr);
  room.broadcast({ t: 'bproj', id: pr.id, de: b.id, arma: pr.arma, p: [o.x, o.y, o.z].map(v => Math.round(v * 100) / 100), v: [vx, vy, vz].map(v => Math.round(v * 100) / 100), g: pr.g });
}

// Dardo das pessoas (chamado pelo server.js a cada subpasso): acertou algum Bilus? Devolve true se acertou.
export function acertarBilus(room, d, dono) {
  if (!room.inv) return false;
  for (const b of room.inv.vivos.values()) {
    const s = b.T.tamanho;
    if ((b.x - d.x) ** 2 + (b.z - d.z) ** 2 < (0.55 * s) ** 2 && d.y >= b.y && d.y <= b.y + 1.35 * s) {
      if (d.splash) return b; // foguete: o dano fica com a explosão
      ferirBilus(room, b, d.dmg, dono);
      return b;
    }
  }
  return false;
}
// Martelo de Espuma: acerta o Bilus mais à frente, a até "alcance" metros do olho de quem bateu
export function golpeNosBilus(room, dono, [ox, oy, oz], [dx, dy, dz], alcance, dano) {
  if (!room.inv) return null;
  let alvo = null, melhor = -1;
  for (const b of room.inv.vivos.values()) {
    const s = b.T.tamanho;
    const cx = b.x - ox, cy = Math.max(b.y, Math.min(b.y + 1.35 * s, oy)) - oy, cz = b.z - oz;
    const dist = Math.hypot(cx, cy, cz);
    if (dist > alcance + 0.55 * s) continue;
    const mira = dist < 0.8 ? 1 : (cx * dx + cy * dy + cz * dz) / dist;
    if (mira < 0.6) continue;
    if (mira - dist * 0.1 > melhor) { melhor = mira - dist * 0.1; alvo = b; }
  }
  if (alvo) ferirBilus(room, alvo, dano, dono);
  return alvo;
}
// Explosão da bazuca também pega os Bilus
export function explosaoNosBilus(room, d, direto, dono) {
  if (!room.inv) return;
  for (const b of [...room.inv.vivos.values()]) {
    const cy = Math.max(b.y, Math.min(b.y + 1.35 * b.T.tamanho, d.y));
    const dist = Math.hypot(b.x - d.x, cy - d.y, b.z - d.z);
    if (b !== direto && dist > d.splash) continue;
    ferirBilus(room, b, b === direto ? 100 : Math.round(15 + 85 * (1 - dist / d.splash)), dono);
  }
}
function ferirBilus(room, b, dano, dono) {
  if (room.state !== 'play' || !room.inv.vivos.has(b.id)) return;
  b.hp -= dano;
  room.broadcast({ t: 'bhit', id: b.id, hp: Math.max(0, b.hp) });
  if (b.hp <= 0) desintegrar(room, b, dono);
}
function desintegrar(room, b, dono) {
  const inv = room.inv;
  inv.vivos.delete(b.id);
  const pts = b.T.pontos;
  room.broadcast({ t: 'bfim', id: b.id, by: dono ? dono.id : 0, n: dono ? dono.name : '', tipo: b.T.idx, pontos: pts });
  if (dono) {
    dono.kills += pts; room.teamScore[0] = (room.teamScore[0] || 0) + pts;
    if (dono.cont) dono.cont.bilus += pts;
    if (dono.usuarioId) room.somarBilus(dono.usuarioId, pts);
    room.sendScores();
  }
  // o Bilão, desintegrado, se divide em 3 Bilinhos
  if (b.tipo === 'bilao') for (let i = 0; i < 3; i++) {
    const x = b.x + Math.cos(i * 2.1) * 1.2, z = b.z + Math.sin(i * 2.1) * 1.2;
    if (livre(room, x, b.y + 0.5, z)) nascer(room, 'bilinho', x, b.y + 0.5, z); else nascer(room, 'bilinho', b.x, b.y + 0.5, b.z);
  }
}

// Um passo do modo Bilus (chamado pela sala a cada passo, 30 vezes por segundo)
export function passoInvasao(room, now, dt) {
  const inv = room.inv;
  if (!inv || room.state !== 'play') return;
  // ondas
  if (inv.fase !== 'onda' && now >= inv.proximaEm) {
    inv.onda++; inv.fase = 'onda'; inv.aGerar = composicao(inv.onda, room.humanos); inv.gerarEm = now;
    room.broadcast({ t: 'onda', n: inv.onda, total: inv.aGerar.length });
  }
  if (inv.fase === 'onda') {
    if (inv.aGerar.length && now >= inv.gerarEm && inv.vivos.size < MAX_BILUS_VIVOS) {
      const p = pontoDeChegada(room); nascer(room, inv.aGerar.shift(), p.x, p.y, p.z); inv.gerarEm = now + GERAR_A_CADA_MS;
    }
    if (!inv.aGerar.length && !inv.vivos.size) { inv.fase = 'intervalo'; inv.proximaEm = now + ENTRE_ONDAS_MS; inv.melhorOnda = inv.onda; }
  }
  // Bilus: andar pela rota, atacar quem está perto
  const pensa = room.tickN % 3 === 0;
  const pessoas = pensa ? pessoasVivas(room) : null;
  for (const b of [...inv.vivos.values()]) {
    const T = b.T;
    if (pensa && now >= b.proxAtaque) {
      let alvo = null, melhor = T.alcance;
      for (const h of pessoas) {
        const d = Math.hypot(h.x - b.x, h.z - b.z);
        if (d > melhor) continue;
        const ox = b.x, oy = b.y + 0.8 * T.tamanho, oz = b.z, dx = h.x - ox, dy = h.y + 1.2 - oy, dz = h.z - oz, dd = Math.hypot(dx, dy, dz) || 1;
        if (room.world.rayCast(ox, oy, oz, dx / dd, dy / dd, dz / dd, dd) >= dd - 0.3) { alvo = h; melhor = d; }
      }
      if (alvo) {
        b.yaw = Math.atan2(-(alvo.x - b.x), -(alvo.z - b.z));
        atacar(room, b, alvo);
        b.proxAtaque = now + T.intervalo * (0.8 + Math.random() * 0.4);
        if (T.id !== 'bilinho') b.paradoAte = now + 600; // para para atirar (o Bilinho atira correndo)
        b.estado = 2;
      }
    }
    let fz = 0;
    if (now >= b.paradoAte) {
      if (!b.rota.length) b.rota = rota(b);
      const wp = b.rota[0];
      if (Math.hypot(wp.x - b.x, wp.z - b.z) < 1.5) b.rota.shift();
      else { b.yaw = Math.atan2(-(wp.x - b.x), -(wp.z - b.z)); fz = 1; }
      if (b.estado === 2 && now > b.paradoAte + 300) b.estado = 1;
    }
    const antes = { x: b.x, z: b.z };
    const r = passoFisica(room.world, b, { fz, pular: b.pular, subirNadando: b.wet, ritmo: T.ritmo }, dt);
    // segurança: se ficou dentro de um bloco por 1 s (a física não consegue tirar), volta para uma borda livre
    if (room.world.hitPlayer(b.x, b.y + 0.05, b.z)) {
      if (++b.preso > 30) { Object.assign(b, pontoDeChegada(room), { vy: 0, preso: 0 }); b.rota = rota(b); }
    } else b.preso = 0;
    b.pular = r.bateu && b.onGround;
    if (b.estado !== 2) b.estado = Math.hypot(b.x - antes.x, b.z - antes.z) > 0.001 ? 1 : 0;
    // empacou? pula e refaz a rota
    if (fz && pensa) {
      if (!b.ref || now - b.refEm > TRAVADO_MS) {
        if (b.ref && Math.hypot(b.ref.x - b.x, b.ref.z - b.z) < 0.8) {
          // empacou: pula e refaz a rota; empacou 4 vezes seguidas (10 s) → volta para outra borda da cidade
          if (++b.empacou >= 4) { Object.assign(b, pontoDeChegada(room), { vy: 0, empacou: 0 }); }
          b.pular = true; b.rota = rota(b);
        } else b.empacou = 0;
        b.ref = { x: b.x, z: b.z }; b.refEm = now;
      }
    }
    // chegou à praça: enche o medidor e some
    if (naPraca(b)) {
      inv.vivos.delete(b.id);
      inv.invasao = Math.min(100, inv.invasao + T.invasao * TESTE_INVASAO_X);
      room.broadcast({ t: 'bfim', id: b.id, chegou: 1, tipo: T.idx });
      if (inv.invasao >= 100) { room.resultadoBilus = 'perdeu'; room.timeLeft = 0; }
    }
  }
  // projéteis de gosma
  const vivos = [];
  for (const pr of inv.projs) {
    pr.idade += dt; pr.vy -= pr.g * dt;
    pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.z += pr.vz * dt;
    let alvo = null;
    for (const h of room.players.values()) if (!h.robo && h.alive && dentroDaPessoa(h, pr.x, pr.y, pr.z)) { alvo = h; break; }
    if (alvo || pr.idade > 3 || room.world.pointSolid(pr.x, pr.y, pr.z)) { pousar(room, pr, alvo); continue; }
    vivos.push(pr);
  }
  inv.projs = vivos;
  // áreas: nuvem (dano por segundo) e poça (deixa lento)
  inv.areas = inv.areas.filter(a => a.ate > now);
  for (const a of inv.areas) for (const h of pessoasVivas(room)) {
    if (Math.hypot(h.x - a.x, h.z - a.z) > a.raio || Math.abs(h.y - a.y) > 2) continue;
    if (a.tipo === 'nuvem') { h.danoNuvem = (h.danoNuvem || 0) + a.dps * dt; if (h.danoNuvem >= 2) { const d = Math.floor(h.danoNuvem); h.danoNuvem -= d; ferir(room, h, d); } }
    else if (!h.lentoEnviado || now - h.lentoEnviado > 400) { h.lentoEnviado = now; ferir(room, h, 0, a.lento); }
  }
  // painel do jogo (2 vezes por segundo)
  if (now >= inv.hudEm) {
    inv.hudEm = now + 500;
    room.broadcast({ t: 'inv', onda: inv.onda, fase: inv.fase, faltam: inv.aGerar.length + inv.vivos.size, invasao: inv.invasao,
      prox: inv.fase === 'onda' ? 0 : Math.max(0, Math.ceil((inv.proximaEm - now) / 1000)) });
  }
}

// Estado dos Bilus para o "s" (15 vezes por segundo): [id, tipo, x, y, z, yaw, estado]
export function estadoBilus(room) {
  if (!room.inv) return undefined;
  const r2 = v => Math.round(v * 100) / 100;
  return [...room.inv.vivos.values()].map(b => [b.id, b.T.idx, r2(b.x), r2(b.y), r2(b.z), r2(b.yaw), b.estado]);
}
