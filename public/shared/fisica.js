// AUEBA — física de quem anda no mapa (jogador no navegador e Robôs de Treino no servidor).
// Sem DOM e sem Three.js: é importada pelos dois lados. É a mesma física que o jogo usava em game.js.
import { PLAYER } from './game-data.js';

// Move um eixo (x ou z) e sobe degraus de até world.step; se bater, desfaz o movimento. Devolve true se andou.
export function moverEixo(world, c, eixo, delta) {
  if (!delta) return true;
  c[eixo] += delta;
  const b = world.hitPlayer(c.x, c.y, c.z);
  if (!b) return true;
  if ((c.onGround || c.wet) && b.maxY - c.y <= world.step && !world.hitPlayer(c.x, b.maxY + 0.001, c.z)) { c.y = b.maxY + 0.001; return true; }
  c[eixo] -= delta;
  return false;
}

// Um passo de física. c = { x, y, z, vy, yaw, onGround, wet }.
// ent = { fx, fz (direção relativa ao yaw, -1 a 1), correr, pular, subirNadando, ritmo (velocidade, 1 = normal) }.
// Devolve { andou: bool, bateu: bool } (bateu = alguma parede segurou o movimento).
export function passoFisica(world, c, ent, dt) {
  c.wet = world.inWater(c.x, c.y + 0.9, c.z);
  let fx = ent.fx || 0, fz = ent.fz || 0, bateu = false;
  const len = Math.hypot(fx, fz);
  if (len) {
    fx /= len; fz /= len;
    const correndo = ent.correr && fz > 0; // correr só para frente
    const sp = PLAYER.speed * (ent.ritmo || 1) * (correndo ? PLAYER.run : 1) * (c.wet ? 0.6 : 1) * dt, s = Math.sin(c.yaw), co = Math.cos(c.yaw);
    const dx = (-s * fz + co * fx) * sp, dz = (-co * fz - s * fx) * sp;
    if (!moverEixo(world, c, 'x', dx)) bateu = true;
    if (!moverEixo(world, c, 'z', dz)) bateu = true;
  }
  const HW = world.half;
  c.x = Math.max(-HW + PLAYER.radius, Math.min(HW - PLAYER.radius, c.x));
  c.z = Math.max(-HW + PLAYER.radius, Math.min(HW - PLAYER.radius, c.z));
  if (c.wet) {
    // nadando: afunda devagar; "subirNadando" (Espaço) sobe
    c.vy -= PLAYER.gravity * 0.3 * dt;
    if (ent.subirNadando) c.vy = Math.min(c.vy + 20 * dt, 3.4);
    c.vy = Math.max(c.vy, -2.5);
  } else {
    if (ent.pular && c.onGround) { c.vy = PLAYER.jump; c.onGround = false; }
    c.vy -= PLAYER.gravity * dt;
  }
  const dy = c.vy * dt;
  c.y += dy;
  c.onGround = false;
  const b = world.hitPlayer(c.x, c.y, c.z);
  if (b) {
    if (dy < 0) { c.y = b.maxY; c.onGround = true; } else { c.y = b.minY - PLAYER.height - 0.001; }
    c.vy = 0;
  }
  if (c.y <= 0) { c.y = 0; c.vy = 0; c.onGround = true; }
  return { andou: len > 0, bateu };
}
