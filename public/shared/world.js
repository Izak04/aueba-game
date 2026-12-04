// Mundos do jogo: a Arena clássica (caixas) e os mapas de blocos (estilo Minecraft/Roblox).
// Usado pelo servidor, pelo jogo e pelo editor.
import {
  ARENA_HALF, SPAWNS, HEAL_SPOTS, BAZOOKA_SPOTS, BAZOOKA_COUNT, PLAYER,
  pointInBoxes, playerHitsBox, rayCast as boxRayCast,
} from './game-data.js';

// ======================= Blocos =======================
// tiles: [cima, baixo, lados] (índices de textura). solid = colide; opaque = esconde a face vizinha
export const BLOCKS = [];
function def(id, name, tiles, props = {}) {
  const t = Array.isArray(tiles) ? tiles : [tiles, tiles, tiles];
  BLOCKS[id] = { id, name, tiles: t, solid: true, opaque: true, liquid: false, marker: false, ...props };
}
def(0, 'Ar', 0, { solid: false, opaque: false });
def(1, 'Grama', [0, 2, 1]);
def(2, 'Terra', 2);
def(3, 'Pedra', 3);
def(4, 'Areia', 4);
def(5, 'Água', 5, { solid: false, opaque: false, liquid: true });
def(6, 'Tronco', [7, 7, 6]);
def(7, 'Folhas', 8, { opaque: false });
def(8, 'Tábuas', 9);
def(9, 'Pedregulho', 10);
def(10, 'Tijolo', 11);
def(11, 'Vidro', 12, { opaque: false });
def(12, 'Neve', 13);
def(13, 'Rocha-base', 14);
def(14, 'Vermelho', 15); def(15, 'Laranja', 16); def(16, 'Amarelo', 17); def(17, 'Verde', 18);
def(18, 'Azul', 19); def(19, 'Roxo', 20); def(20, 'Branco', 21); def(21, 'Preto', 22);
def(22, 'Ciano', 33); def(23, 'Rosa', 34);
def(24, 'Ouro', 23);
def(25, 'Tijolo de pedra', 24);
def(26, 'Cascalho', 25);
def(27, 'Telhado', 35);
def(28, 'Gelo', 36, { opaque: false });
def(29, 'Verde-claro', 37);
def(30, 'Asfalto', 38);
def(31, 'Calçada', 39);
def(32, 'Telha de metal', 40);
def(33, 'Faixa branca', 41);
// Marcadores (só aparecem no editor; no jogo viram pontos especiais)
def(40, 'Nascimento', 26, { solid: false, opaque: false, marker: 'spawn' });
def(41, 'Hambúrguer', 27, { solid: false, opaque: false, marker: 'heal' });
def(42, 'Bazuca', 28, { solid: false, opaque: false, marker: 'baz' });
def(43, 'Base time 1', 29, { solid: false, opaque: false, marker: 'team', team: 0 });
def(44, 'Base time 2', 30, { solid: false, opaque: false, marker: 'team', team: 1 });
def(45, 'Base time 3', 31, { solid: false, opaque: false, marker: 'team', team: 2 });
def(46, 'Base time 4', 32, { solid: false, opaque: false, marker: 'team', team: 3 });
def(47, 'Munição', 42, { solid: false, opaque: false, marker: 'mun' });

export const SOLID = new Uint8Array(256), OPAQUE = new Uint8Array(256), MARKER = new Uint8Array(256);
for (const b of BLOCKS) if (b) { SOLID[b.id] = b.solid ? 1 : 0; OPAQUE[b.id] = b.opaque ? 1 : 0; MARKER[b.id] = b.marker ? 1 : 0; }
export const WATER = 5;
export const PALETTE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 25, 26, 30, 31, 33, 32, 29, 11, 28, 12, 27, 24, 14, 15, 16, 17, 18, 22, 19, 23, 20, 21, 13, 40, 43, 44, 45, 46, 41, 42, 47];

// ======================= Arena clássica =======================
export class ClassicWorld {
  constructor() {
    this.kind = 'classic'; this.half = ARENA_HALF; this.height = 20; this.step = PLAYER.step; this.sea = -1;
    this.spawns = SPAWNS; this.teamSpawns = [];
    this.heal = HEAL_SPOTS.map(k => [k.x, k.y, k.z]);
    this.baz = BAZOOKA_SPOTS.map(s => [...s]);
    this.bazCount = BAZOOKA_COUNT;
    this.mun = SPAWNS.filter((_, i) => i % 2 === 1).map(s => [s.x, 0, s.z]); // caixas de munição
  }
  hitPlayer(x, y, z) { return playerHitsBox(x, y, z); }
  pointSolid(x, y, z) { return y <= 0 || !!pointInBoxes(x, y, z); }
  inWater() { return false; }
  rayCast(ox, oy, oz, dx, dy, dz, max = 100) { return boxRayCast(ox, oy, oz, dx, dy, dz, max); }
}

// ======================= Mundo de blocos =======================
export class VoxelWorld {
  constructor(sx, sy, sz, data, meta = {}) {
    this.kind = 'voxel';
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.data = data || new Uint8Array(sx * sy * sz);
    this.ox = sx / 2; this.oz = sz / 2;
    this.half = Math.min(sx, sz) / 2 - 0.5;
    this.height = sy; this.step = 1.05; this.sea = meta.sea ?? 12;
  }
  idx(ix, iy, iz) { return (iy * this.sz + iz) * this.sx + ix; }
  get(ix, iy, iz) {
    if (ix < 0 || iy < 0 || iz < 0 || ix >= this.sx || iy >= this.sy || iz >= this.sz) return 0;
    return this.data[(iy * this.sz + iz) * this.sx + ix];
  }
  set(ix, iy, iz, v) {
    if (ix < 0 || iy < 0 || iz < 0 || ix >= this.sx || iy >= this.sy || iz >= this.sz) return;
    this.data[(iy * this.sz + iz) * this.sx + ix] = v;
  }
  blockAt(x, y, z) { return this.get(Math.floor(x + this.ox), Math.floor(y), Math.floor(z + this.oz)); }
  pointSolid(x, y, z) { return y <= 0 || SOLID[this.blockAt(x, y, z)] === 1; }
  inWater(x, y, z) { return this.blockAt(x, y, z) === WATER; }
  hitPlayer(x, y, z) {
    const r = PLAYER.radius, h = PLAYER.height, e = 1e-6;
    const x0 = Math.floor(x - r + this.ox), x1 = Math.floor(x + r - e + this.ox);
    const z0 = Math.floor(z - r + this.oz), z1 = Math.floor(z + r - e + this.oz);
    const y0 = Math.floor(y), y1 = Math.floor(y + h - e);
    let minY = Infinity, maxY = -Infinity;
    for (let iy = y0; iy <= y1; iy++) for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      if (SOLID[this.get(ix, iy, iz)]) { if (iy < minY) minY = iy; if (iy + 1 > maxY) maxY = iy + 1; }
    }
    return maxY === -Infinity ? null : { minY, maxY };
  }
  // Raio pelos blocos (DDA). Retorna distância até o primeiro bloco sólido.
  rayCast(ox, oy, oz, dx, dy, dz, max = 100) {
    const hit = this.rayBlock(ox, oy, oz, dx, dy, dz, max, id => SOLID[id] === 1);
    return hit ? hit.t : max;
  }
  // Retorna {t, ix, iy, iz, nx, ny, nz} do primeiro bloco que satisfaz test
  rayBlock(ox, oy, oz, dx, dy, dz, max, test) {
    let x = ox + this.ox, y = oy, z = oz + this.oz;
    let ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const sxs = dx > 0 ? 1 : -1, sys = dy > 0 ? 1 : -1, szs = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity, tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tmx = dx !== 0 ? ((dx > 0 ? ix + 1 - x : x - ix) * tdx) : Infinity;
    let tmy = dy !== 0 ? ((dy > 0 ? iy + 1 - y : y - iy) * tdy) : Infinity;
    let tmz = dz !== 0 ? ((dz > 0 ? iz + 1 - z : z - iz) * tdz) : Infinity;
    let t = 0, nx = 0, ny = 0, nz = 0;
    if (iy < 0) return { t: 0, ix, iy, iz, nx, ny: 1, nz };
    if (test(this.get(ix, iy, iz))) return { t: 0, ix, iy, iz, nx, ny, nz };
    while (t <= max) {
      if (tmx < tmy && tmx < tmz) { ix += sxs; t = tmx; tmx += tdx; nx = -sxs; ny = 0; nz = 0; }
      else if (tmy < tmz) { iy += sys; t = tmy; tmy += tdy; nx = 0; ny = -sys; nz = 0; }
      else { iz += szs; t = tmz; tmz += tdz; nx = 0; ny = 0; nz = -szs; }
      if (t > max) break;
      if (iy < 0) return { t, ix, iy, iz, nx, ny, nz };
      if (iy >= this.sy && sys > 0) break;
      if (test(this.get(ix, iy, iz))) return { t, ix, iy, iz, nx, ny, nz };
    }
    return null;
  }
  // Topo do chão numa coluna (y onde o jogador fica de pé), ou -1 se for água/sem chão
  surface(ix, iz) {
    for (let iy = this.sy - 1; iy >= 0; iy--) {
      const b = this.get(ix, iy, iz);
      if (b === WATER) return -1;
      if (SOLID[b]) return iy + 1;
    }
    return -1;
  }
  toWorld(ix, iy, iz) { return [ix - this.ox + 0.5, iy, iz - this.oz + 0.5]; }
}

// Pontos de nascimento, hambúrgueres e bazucas: dos marcadores do editor ou automáticos
export function setupSpots(w, seed = 1) {
  const rnd = mulberry32(seed * 7919 + 13);
  const mk = { spawn: [], heal: [], baz: [], mun: [], team: [[], [], [], []] };
  for (let iy = 0; iy < w.sy; iy++) for (let iz = 0; iz < w.sz; iz++) for (let ix = 0; ix < w.sx; ix++) {
    const b = w.data[(iy * w.sz + iz) * w.sx + ix];
    if (!MARKER[b]) continue;
    const [x, y, z] = w.toWorld(ix, iy, iz), info = BLOCKS[b];
    if (info.marker === 'spawn') mk.spawn.push([x, y, z]);
    else if (info.marker === 'heal') mk.heal.push([x, y, z]);
    else if (info.marker === 'baz') mk.baz.push([x, y, z]);
    else if (info.marker === 'mun') mk.mun.push([x, y, z]);
    else if (info.marker === 'team') mk.team[info.team].push([x, y, z]);
  }
  const area = w.sx * w.sz;
  const grid = (cells) => {
    const out = [], cw = w.sx / cells, ch = w.sz / cells;
    for (let gz = 0; gz < cells; gz++) for (let gx = 0; gx < cells; gx++) {
      for (let tries = 0; tries < 25; tries++) {
        const ix = Math.floor((gx + 0.15 + rnd() * 0.7) * cw), iz = Math.floor((gz + 0.15 + rnd() * 0.7) * ch);
        const y = w.surface(ix, iz);
        if (y < 0 || y > w.sy - 3) continue;
        if (SOLID[w.get(ix, y, iz)] || SOLID[w.get(ix, y + 1, iz)]) continue;
        out.push(w.toWorld(ix, y, iz)); break;
      }
    }
    return out;
  };
  const toSpawn = ([x, y, z]) => ({ x, y, z, yaw: Math.atan2(x, z) });
  const spawnCells = Math.max(3, Math.round(Math.sqrt(area / 2300)));
  w.spawns = (mk.spawn.length ? mk.spawn : grid(spawnCells)).map(toSpawn);
  w.teamSpawns = mk.team.map(l => l.map(toSpawn));
  if (!w.spawns.length) w.spawns = [{ x: 0, y: w.sy - 2, z: 0, yaw: 0 }];
  w.heal = mk.heal.length ? mk.heal : grid(Math.max(3, Math.round(Math.sqrt(area / 2300))));
  w.baz = mk.baz.length ? mk.baz : grid(Math.max(2, Math.round(Math.sqrt(area / 5500))));
  w.bazCount = Math.min(w.baz.length, Math.max(3, Math.round(area / 14000)));
  // Caixas de munição: dos marcadores "Munição"; sem eles, nos pontos de nascimento marcados (lugares
  // que com certeza dá para alcançar); sem nada, numa grade automática.
  w.mun = mk.mun.length ? mk.mun : mk.spawn.length ? mk.spawn.map(p => [...p]) : grid(Math.max(3, Math.round(Math.sqrt(area / 2300))));
  return w;
}

// ======================= Ruído e gerador de terreno =======================
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(ix, iz, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise2(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, seed, oct) {
  let s = 0, amp = 1, tot = 0, f = 1;
  for (let i = 0; i < oct; i++) { s += noise2(x * f, z * f, seed + i * 101) * amp; tot += amp; amp *= 0.5; f *= 2; }
  return s / tot;
}

export const GEN_DEFAULTS = { size: 288, height: 48, seed: 2026, relief: 'colinas', rivers: 'poucos', trees: 'normal', bridges: true };

export function generateTerrain(opts = {}) {
  const o = { ...GEN_DEFAULTS, ...opts };
  const sx = o.size, sz = o.size, sy = o.height, sea = 12, seed = o.seed | 0;
  const w = new VoxelWorld(sx, sy, sz, null, { sea });
  const amp = { plano: 2.5, colinas: 9, montanhas: 20 }[o.relief] ?? 9;
  const riverW = { nenhum: 0, poucos: 0.03, muitos: 0.04 }[o.rivers] ?? 0.03;
  const riverF = o.rivers === 'muitos' ? 0.011 : 0.0065;
  const H = new Int16Array(sx * sz), river = new Float32Array(sx * sz);
  for (let iz = 0; iz < sz; iz++) for (let ix = 0; ix < sx; ix++) {
    const n = fbm(ix * 0.018, iz * 0.018, seed, 4), m = fbm(ix * 0.005, iz * 0.005, seed + 7, 2);
    let h = sea + 6 + (n - 0.5) * 2 * amp * 0.6 + (m - 0.5) * 2 * amp * 0.75;
    if (o.relief === 'montanhas') { const r = fbm(ix * 0.008, iz * 0.008, seed + 33, 3); h += Math.max(0, r - 0.55) * 60; }
    if (riverW > 0) {
      const rv = Math.abs(noise2(ix * riverF, iz * riverF, seed + 99) * 2 - 1) +
        Math.abs(noise2(ix * riverF * 3, iz * riverF * 3, seed + 77) - 0.5) * 0.03;
      if (rv < riverW * 2.4) {
        // canal fundo no meio e margens suaves
        const t = rv < riverW ? 0 : Math.min(1, (rv - riverW) / (riverW * 1.4)), s = t * t * (3 - 2 * t);
        const bed = sea - 2 - (rv < riverW * 0.5 ? 1 : 0);
        if (h > bed) h = bed + (h - bed) * s;
        if (rv < riverW) river[iz * sx + ix] = 1;
      }
    }
    H[iz * sx + ix] = Math.max(2, Math.min(sy - 10, Math.round(h)));
  }
  // Suaviza: nenhum degrau maior que 1 bloco (todo o relevo dá para subir andando, sem ficar preso em rios)
  for (let pass = 0; pass < 2; pass++) {
    for (let iz = 0; iz < sz; iz++) for (let ix = 0; ix < sx; ix++) {
      const i = iz * sx + ix;
      if (ix > 0 && H[i] > H[i - 1] + 1) H[i] = H[i - 1] + 1;
      if (iz > 0 && H[i] > H[i - sx] + 1) H[i] = H[i - sx] + 1;
    }
    for (let iz = sz - 1; iz >= 0; iz--) for (let ix = sx - 1; ix >= 0; ix--) {
      const i = iz * sx + ix;
      if (ix < sx - 1 && H[i] > H[i + 1] + 1) H[i] = H[i + 1] + 1;
      if (iz < sz - 1 && H[i] > H[i + sx] + 1) H[i] = H[i + sx] + 1;
    }
  }
  for (let iz = 0; iz < sz; iz++) for (let ix = 0; ix < sx; ix++) {
    const h = H[iz * sx + ix];
    for (let iy = 0; iy <= h; iy++) {
      let b;
      if (iy === 0) b = 13;
      else if (iy < h - 3) b = 3;
      else if (iy < h) b = h <= sea + 1 ? 4 : (h > 31 ? 3 : 2);
      else b = h <= sea + 1 ? 4 : h > 36 ? 12 : h > 31 ? 3 : 1;
      w.set(ix, iy, iz, b);
    }
    for (let iy = h + 1; iy <= sea; iy++) w.set(ix, iy, iz, WATER);
  }
  const rnd = mulberry32(seed + 5);
  if (o.bridges && riverW > 0) buildBridges(w, H, sea);
  // árvores
  const dens = { nenhuma: 0, poucas: 0.0018, normal: 0.0045, muitas: 0.01 }[o.trees] ?? 0.0045;
  const tries = Math.round(sx * sz * dens);
  for (let i = 0; i < tries; i++) {
    const ix = 3 + Math.floor(rnd() * (sx - 6)), iz = 3 + Math.floor(rnd() * (sz - 6));
    const h = H[iz * sx + ix];
    if (w.get(ix, h, iz) !== 1 || h <= sea + 1) continue;
    let near = false;
    for (let dz = -3; dz <= 3 && !near; dz++) for (let dx = -3; dx <= 3; dx++) {
      const b = w.get(ix + dx, h + 1, iz + dz);
      if (b === 6 || b === 8) { near = true; break; }
    }
    if (near) continue;
    tree(w, ix, h + 1, iz, rnd);
  }
  // algumas pedras soltas
  for (let i = 0; i < sx * sz * 0.0004; i++) {
    const ix = 2 + Math.floor(rnd() * (sx - 4)), iz = 2 + Math.floor(rnd() * (sz - 4)), h = H[iz * sx + ix];
    if (w.get(ix, h, iz) !== 1) continue;
    for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) if (rnd() < 0.8) w.set(ix + dx, h + 1, iz + dz, 9);
    if (rnd() < 0.5) w.set(ix, h + 2, iz, 9);
  }
  return w;
}

function tree(w, x, y, z, rnd) {
  const th = 4 + Math.floor(rnd() * 3);
  for (let i = 0; i < th; i++) w.set(x, y + i, z, 6);
  const top = y + th;
  for (let dy = -2; dy <= 1; dy++) {
    const r = dy >= 0 ? 1 : 2;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r && (dy === 1 || rnd() < 0.5)) continue;
      if (w.get(x + dx, top + dy, z + dz) === 0) w.set(x + dx, top + dy, z + dz, 7);
    }
  }
  w.set(x, top + 1, z, 7);
}

function buildBridges(w, H, sea) {
  const { sx, sz } = w;
  const col = (ix, iz) => H[iz * sx + ix];
  const wet = (ix, iz) => col(ix, iz) < sea;
  const lines = [];
  for (let k = 24; k < sz - 8; k += 44) lines.push(['x', k]);
  for (let k = 46; k < sx - 8; k += 44) lines.push(['z', k]);
  for (const [axis, k] of lines) {
    const len = axis === 'x' ? sx : sz;
    let i = 2;
    while (i < len - 2) {
      const at = j => (axis === 'x' ? [j, k] : [k, j]);
      if (!wet(...at(i))) { i++; continue; }
      let j = i; while (j < len - 2 && wet(...at(j))) j++;
      const a = i - 1, b = j; // margens
      const span = b - a - 1;
      i = j + 1;
      if (span < 2 || span > 26 || a < 1 || b > len - 2) continue;
      const hA = col(...at(a)), hB = col(...at(b));
      if (hA < sea || hB < sea) continue;
      const deck = Math.max(sea + 1, Math.min(hA, hB, sea + 3));
      for (let t = a - 1; t <= b + 1; t++) {
        for (let side = -1; side <= 1; side++) {
          const [cx, cz] = axis === 'x' ? [t, k + side] : [k + side, t];
          w.set(cx, deck, cz, 8);
          for (let up = 1; up <= 3; up++) if (w.get(cx, deck + up, cz) !== 6) w.set(cx, deck + up, cz, 0);
        }
        // corrimão
        for (const side of [-2, 2]) {
          const [cx, cz] = axis === 'x' ? [t, k + side] : [k + side, t];
          if (t > a && t < b) { w.set(cx, deck, cz, 8); w.set(cx, deck + 1, cz, (t - a) % 4 === 0 ? 6 : 8); }
        }
        // pilares
        if (t > a && t < b && (t - a) % 4 === 0) {
          const [cx, cz] = axis === 'x' ? [t, k] : [k, t];
          for (let y = deck - 1; y > 0 && !SOLID[w.get(cx, y, cz)]; y--) w.set(cx, y, cz, 6);
        }
      }
      // rampa até margens mais altas
      for (const [edge, hE, dir] of [[a, hA, -1], [b, hB, 1]]) {
        let y = deck, t = edge + dir * 2;
        while (y < hE && t > 0 && t < len - 1) {
          y++;
          for (let side = -1; side <= 1; side++) {
            const [cx, cz] = axis === 'x' ? [t, k + side] : [k + side, t];
            w.set(cx, y, cz, 8); for (let up = 1; up <= 3; up++) w.set(cx, y + up, cz, 0);
          }
          t += dir;
        }
      }
    }
  }
}

// ======================= Compactação (RLE) e base64 =======================
export function rleEncode(u8) {
  const out = []; const n = u8.length; let i = 0;
  while (i < n) {
    const v = u8[i]; let j = i + 1;
    while (j < n && u8[j] === v) j++;
    let c = j - i; out.push(v);
    while (c >= 128) { out.push((c & 127) | 128); c >>>= 7; }
    out.push(c);
    i = j;
  }
  return Uint8Array.from(out);
}
export function rleDecode(src, size) {
  const out = new Uint8Array(size); let p = 0, i = 0;
  while (i < src.length && p < size) {
    const v = src[i++]; let c = 0, shift = 0, b;
    do { b = src[i++]; c |= (b & 127) << shift; shift += 7; } while (b & 128);
    out.fill(v, p, Math.min(size, p + c)); p += c;
  }
  return out;
}
export function b64encode(u8) {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
  let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64decode(str) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(str, 'base64'));
  const s = atob(str), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
export function worldFromMap(m) {
  const w = new VoxelWorld(m.sx, m.sy, m.sz, rleDecode(b64decode(m.data), m.sx * m.sy * m.sz), { sea: m.sea });
  return w;
}
export function mapFromWorld(w, name) {
  return { name, sx: w.sx, sy: w.sy, sz: w.sz, sea: w.sea, data: b64encode(rleEncode(w.data)) };
}
