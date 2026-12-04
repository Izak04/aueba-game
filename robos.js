// AUEBA — Robôs de Treino (Etapa 10): inteligência no servidor.
// Cada robô é um "jogador" da sala (p.robo = true), no time 1 ("Robôs"), com conexão de mentira.
// Assim os dardos, o dano, o placar, o renascer e o "sem fogo amigo" já funcionam como para as pessoas.
// Estados: patrulhar (anda até um ponto do mapa), perseguir (viu alguém longe), atirar (perto), procurar
// (perdeu de vista: vai até onde viu por último). Decide 10 vezes por segundo; anda a cada passo da sala.
// Não há "GPS" de verdade: se empacar, pula e escolhe outro destino.
import { passoFisica } from './public/shared/fisica.js';
import { PLAYER, WEAPONS } from './public/shared/game-data.js';

export const QUANTIDADES_ROBOS = [4, 8, 12];
export const DIFICULDADES = {
  facil: { nome: 'Fácil', erro: 0.11, reacao: 1200, intervalo: 650, rajada: 5, dano: 5, ritmo: 0.7 },
  medio: { nome: 'Médio', erro: 0.065, reacao: 700, intervalo: 450, rajada: 7, dano: 8, ritmo: 0.85 },
  dificil: { nome: 'Difícil', erro: 0.035, reacao: 400, intervalo: 330, rajada: 9, dano: 11, ritmo: 1 },
};
export const ROBO_VOLTA = 5;          // segundos até o robô derrubado voltar
const VISAO = 40, DIST_TIRO = 26, PAUSA_RAJADA = 1200, TRAVADO_MS = 2000;
const CONN_ROBO = { send() {}, close() {}, socket: { destroy() {} } };

export function criarRobo(id, numero) {
  return {
    id, conn: CONN_ROBO, robo: true, name: `Robô ${numero}`, look: 'robo', team: 1,
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, w: 0, m: 0, vy: 0, onGround: false, wet: false,
    hp: PLAYER.maxHp, alive: false, life: 0, kills: 0, deaths: 0, lastShot: WEAPONS.map(() => 0), baz: 0, respawnAt: 0, protectUntil: 0,
    ia: { estado: 'patrulhar', alvo: 0, visivel: false, destino: null, visto: null, reacaoAte: 0, proximoTiro: 0, tiros: 0,
      lado: 1, trocaLado: 0, ref: null, refEm: 0, pular: false },
  };
}

const olho = r => [r.x, r.y + PLAYER.eye, r.z];
// O robô enxerga o peito do alvo? (sem bloco no caminho e a até VISAO metros)
function enxerga(world, r, a) {
  const [ox, oy, oz] = olho(r);
  const dx = a.x - ox, dy = a.y + 1.2 - oy, dz = a.z - oz, d = Math.hypot(dx, dy, dz);
  if (d > VISAO || d < 0.01) return d < 0.01 ? 0 : -1;
  const t = world.rayCast(ox, oy, oz, dx / d, dy / d, dz / d, d);
  return t >= d - 0.3 ? d : -1;
}
function novoDestino(room, r) {
  const pts = room.world.spawns;
  const p = pts[Math.floor(Math.random() * pts.length)];
  r.ia.destino = { x: p.x, z: p.z };
}

// Decisões (10 vezes por segundo): quem atacar e para onde ir
function pensar(room, r, humanos, now) {
  const ia = r.ia;
  // os 3 mais perto (para gastar pouca CPU com a linha de visão)
  const perto = humanos.filter(h => h.alive).map(h => [h, (h.x - r.x) ** 2 + (h.z - r.z) ** 2])
    .filter(([, d2]) => d2 <= VISAO * VISAO).sort((a, b) => a[1] - b[1]).slice(0, 3);
  let alvo = null, dist = 0;
  for (const [h] of perto) { const d = enxerga(room.world, r, h); if (d >= 0) { alvo = h; dist = d; break; } }
  if (alvo) {
    if (ia.alvo !== alvo.id || !ia.visivel) ia.reacaoAte = now + room.dificuldade.reacao; // acabou de ver: demora a reagir
    ia.alvo = alvo.id; ia.visivel = true; ia.visto = { x: alvo.x, z: alvo.z, ate: now + 4000 };
    ia.estado = dist < DIST_TIRO ? 'atirar' : 'perseguir';
  } else {
    ia.visivel = false;
    if (ia.visto && now < ia.visto.ate && Math.hypot(ia.visto.x - r.x, ia.visto.z - r.z) > 1.5) ia.estado = 'procurar';
    else {
      ia.visto = null; ia.alvo = 0; ia.estado = 'patrulhar';
      if (!ia.destino || Math.hypot(ia.destino.x - r.x, ia.destino.z - r.z) < 2) novoDestino(room, r);
    }
  }
  // empacou? (quis andar e saiu do lugar menos de 0,6 m em 2 s): pula e escolhe outro destino
  if (ia.estado !== 'atirar') {
    if (!ia.ref || now - ia.refEm > TRAVADO_MS) {
      if (ia.ref && Math.hypot(ia.ref.x - r.x, ia.ref.z - r.z) < 0.6) { ia.pular = true; if (ia.estado === 'patrulhar') novoDestino(room, r); else ia.visto = null; }
      ia.ref = { x: r.x, z: r.z }; ia.refEm = now;
    }
  } else ia.ref = null;
}

// Movimento e tiro (a cada passo da sala)
function agir(room, r, now, dt) {
  const ia = r.ia, dif = room.dificuldade;
  const alvo = ia.alvo ? room.players.get(ia.alvo) : null;
  let tx, tz;
  if (ia.estado === 'atirar' || ia.estado === 'perseguir') { if (alvo) { tx = alvo.x; tz = alvo.z; } }
  else if (ia.estado === 'procurar' && ia.visto) { tx = ia.visto.x; tz = ia.visto.z; }
  else if (ia.destino) { tx = ia.destino.x; tz = ia.destino.z; }
  let fx = 0, fz = 0;
  if (tx !== undefined) {
    r.yaw = Math.atan2(-(tx - r.x), -(tz - r.z));
    if (ia.estado === 'atirar') {
      if (now > ia.trocaLado) { ia.lado = Math.random() < 0.5 ? -1 : 1; ia.trocaLado = now + 1200 + Math.random() * 1500; }
      fx = ia.lado * 0.6; // anda de lado enquanto atira
    } else fz = 1;
  }
  const antes = { x: r.x, z: r.z };
  const res = passoFisica(room.world, r, { fx, fz, pular: ia.pular, subirNadando: r.wet, ritmo: dif.ritmo }, dt);
  ia.pular = res.bateu && r.onGround && ia.estado !== 'atirar';
  r.m = Math.hypot(r.x - antes.x, r.z - antes.z) > 0.001 ? 1 : 0;
  // mira e tiro
  if (alvo && alvo.alive) {
    const [ox, oy, oz] = olho(r);
    const dx = alvo.x - ox, dy = alvo.y + 1.2 - oy, dz = alvo.z - oz;
    r.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    if (ia.estado === 'atirar' && ia.visivel && now >= ia.reacaoAte && now >= ia.proximoTiro && room.state === 'play') {
      const d = Math.hypot(dx, dy, dz) || 1;
      const e = () => (Math.random() + Math.random() - 1) * dif.erro; // erro de mira (mais perto do centro que das pontas)
      room.shoot(r, { w: 0, o: [ox, oy, oz], d: [dx / d + e(), dy / d + e() * 0.6, dz / d + e()] }, dif.dano);
      ia.tiros++;
      ia.proximoTiro = now + dif.intervalo + (ia.tiros % dif.rajada === 0 ? PAUSA_RAJADA : 0);
    }
  } else r.pitch = 0;
}

// Chamado pela sala a cada passo (30 vezes por segundo). "pensar" vale a cada 3 passos.
export function iaRobos(room, now, dt) {
  const robos = room.robos;
  if (!robos || !robos.length) return;
  const pensa = room.tickN % 3 === 0;
  const humanos = pensa ? [...room.players.values()].filter(p => !p.robo) : null;
  for (const r of robos) {
    if (!r.alive) continue;
    if (pensa) pensar(room, r, humanos, now);
    agir(room, r, now, dt);
  }
}
