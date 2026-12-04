// Desenho dos mapas de blocos: texturas em pixel (estilo Minecraft) e malhas por pedaço (chunk).
import * as THREE from './vendor/three.module.js';
import { BLOCKS, OPAQUE, MARKER, WATER, mulberry32 } from './shared/world.js';

export const CHUNK = 16;
const TILE = 16, COLS = 16, ROWS = 4;

// ---------- Atlas de texturas gerado por código ----------
let atlas = null;
export function getAtlas() {
  if (atlas) return atlas;
  const c = document.createElement('canvas'); c.width = TILE * COLS; c.height = TILE * ROWS;
  const g = c.getContext('2d');
  const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  const tile = (i, fn) => {
    const ox = (i % COLS) * TILE, oy = Math.floor(i / COLS) * TILE;
    const img = g.createImageData(TILE, TILE), r = mulberry32(i * 977 + 3);
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const [cr, cg, cb, ca = 255] = fn(x, y, r);
      const k = (y * TILE + x) * 4;
      img.data[k] = cr; img.data[k + 1] = cg; img.data[k + 2] = cb; img.data[k + 3] = ca;
    }
    g.putImageData(img, ox, oy);
  };
  const noisy = (hex, amt = 18) => (x, y, r) => { const [a, b, d] = rgb(hex), n = (r() - 0.5) * amt * 2; return [a + n, b + n, d + n]; };
  const mix = (h1, h2, t) => { const a = rgb(h1), b = rgb(h2); return a.map((v, i) => v + (b[i] - v) * t); };
  tile(0, noisy(0x5fae3c, 22));                                                     // grama topo
  tile(1, (x, y, r) => (y < 3 + (r() < 0.4 ? 1 : 0) ? noisy(0x5fae3c, 20)(x, y, r) : noisy(0x8b5a2b, 18)(x, y, r))); // grama lado
  tile(2, noisy(0x8b5a2b, 18));                                                     // terra
  tile(3, (x, y, r) => noisy(r() < 0.12 ? 0x6f6f6f : 0x8a8a8a, 12)(x, y, r));       // pedra
  tile(4, noisy(0xe3d49a, 14));                                                     // areia
  tile(5, (x, y, r) => { const n = (r() - 0.5) * 20; return [40 + n, 110 + n, 220 + n, 255]; }); // água
  tile(6, (x, y, r) => { const s = (x % 4 === 0) ? -22 : 0; const n = (r() - 0.5) * 16 + s; return [110 + n, 80 + n, 45 + n]; }); // tronco lado
  tile(7, (x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return d > 6.5 ? [110, 80, 45] : (Math.floor(d) % 2 ? [190, 150, 95] : [165, 125, 75]); }); // tronco topo
  tile(8, (x, y, r) => { if (r() < 0.12) return [0, 0, 0, 0]; const n = (r() - 0.5) * 40; return [55 + n, 130 + n, 45 + n, 255]; }); // folhas
  tile(9, (x, y, r) => { const line = y % 4 === 3 || (x === ((y >> 2) % 2 ? 4 : 11)); const n = (r() - 0.5) * 14; return line ? [120, 85, 45] : [185 + n, 145 + n, 85 + n]; }); // tábuas
  tile(10, (x, y, r) => { const n = (r() - 0.5) * 50; const dark = ((x * 7 + y * 13) % 11) < 2; return dark ? [80, 80, 80] : [125 + n, 125 + n, 125 + n]; }); // pedregulho
  tile(11, (x, y, r) => { const row = y >> 2, off = row % 2 ? 4 : 0; const m = y % 4 === 3 || (x + off) % 8 === 7; const n = (r() - 0.5) * 18; return m ? [200, 195, 185] : [170 + n, 70 + n, 55 + n]; }); // tijolo
  tile(12, (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? [210, 235, 245, 255] : (x === y + 3 || x === y + 4) && x < 10 ? [255, 255, 255, 140] : [200, 230, 245, 40])); // vidro
  tile(13, noisy(0xf4f8ff, 8));                                                     // neve
  tile(14, (x, y, r) => noisy(r() < 0.3 ? 0x2a2a2a : 0x555555, 14)(x, y, r));      // rocha-base
  const wool = [0xd03a2f, 0xf08a24, 0xf2d43a, 0x6cc644, 0x3768d8, 0x8e44c9, 0xeeeeee, 0x262626];
  wool.forEach((h, k) => tile(15 + k, (x, y, r) => { const n = (r() - 0.5) * 16 + ((x + y) % 4 === 0 ? -8 : 0); const [a, b, d] = rgb(h); return [a + n, b + n, d + n]; }));
  tile(23, (x, y, r) => { const n = (r() - 0.5) * 30; return [235 + n, 190 + n, 40 + n]; }); // ouro
  tile(24, (x, y, r) => { const m = y % 8 === 7 || (x + (y >> 3) * 4) % 8 === 7; const n = (r() - 0.5) * 12; return m ? [95, 95, 95] : [140 + n, 140 + n, 140 + n]; }); // tijolo de pedra
  tile(25, (x, y, r) => noisy([0x7d7570, 0x958c85, 0x6a625e][Math.floor(r() * 3)], 10)(x, y, r)); // cascalho
  const markerTile = (i, bg, fg, shape) => tile(i, (x, y) => {
    const e = x === 0 || y === 0 || x === 15 || y === 15;
    return e ? [255, 255, 255, 255] : shape(x, y) ? [...rgb(fg), 255] : [...rgb(bg), 200];
  });
  markerTile(26, 0x16a34a, 0xffffff, (x, y) => (x >= 7 && x <= 8 && y >= 3 && y <= 12) || (y >= 3 && y <= 6 && Math.abs(x - 7.5) <= 6.5 - (y - 3) * 1.5)); // nascimento (seta)
  markerTile(27, 0xf59e0b, 0x7c2d12, (x, y) => (y >= 4 && y <= 6) || (y >= 9 && y <= 11) || (y === 8 && x > 3 && x < 12)); // hambúrguer
  markerTile(28, 0x7c3aed, 0x22c55e, (x, y) => y >= 6 && y <= 9 && x >= 2 && x <= 13); // bazuca
  [0xef4444, 0x3b82f6, 0x22c55e, 0xeab308].forEach((h, k) => markerTile(29 + k, h, 0xffffff, (x, y) => (x >= 4 && x <= 5 && y >= 3 && y <= 13) || (y >= 3 && y <= 7 && x >= 5 && x <= 12)));
  markerTile(42, 0x1e66ff, 0xff7a00, (x, y) => (y >= 5 && y <= 11 && x >= 3 && x <= 12) && !(y === 8 && x > 3 && x < 12)); // munição (caixa)
  tile(33, (x, y, r) => { const n = (r() - 0.5) * 16; return [40 + n, 200 + n, 210 + n]; });  // ciano
  tile(34, (x, y, r) => { const n = (r() - 0.5) * 16; return [240 + n, 130 + n, 180 + n]; }); // rosa
  tile(35, (x, y, r) => { const m = y % 4 === 3; const n = (r() - 0.5) * 14; return m ? [100, 40, 35] : [160 + n, 60 + n, 50 + n]; }); // telhado
  tile(36, (x, y, r) => { const n = (r() - 0.5) * 10; return [170 + n, 210 + n, 250 + n, 200]; }); // gelo
  tile(37, (x, y, r) => { const n = (r() - 0.5) * 12; return [178 + n, 205 + n, 168 + n]; });                       // verde-claro (igreja)
  tile(38, (x, y, r) => { const n = (r() - 0.5) * 22; const sp = r() < 0.05 ? 25 : 0; return [58 + n + sp, 60 + n + sp, 66 + n + sp]; }); // asfalto
  tile(39, (x, y, r) => { const m = y % 8 === 7 || (x + (y >> 3) * 4) % 8 === 7; const n = (r() - 0.5) * 14; return m ? [150, 90, 70] : [196 + n, 112 + n, 86 + n]; }); // calçada de lajota
  tile(40, (x, y, r) => { const n = (r() - 0.5) * 8; const rib = x % 4 === 0 ? -28 : x % 4 === 1 ? 14 : 0; return [190 + n + rib, 196 + n + rib, 202 + n + rib]; }); // telha de metal
  tile(41, (x, y, r) => { const n = (r() - 0.5) * 8; return [232 + n, 232 + n, 226 + n]; });                       // faixa branca
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  atlas = { tex, canvas: c,
    solid: new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, alphaTest: 0.5 }),
    water: new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide }),
    glass: new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false }) };
  return atlas;
}
export function tileCss(tileIndex, size = 32) {
  const a = getAtlas();
  return `background-image:url(${a.canvas.toDataURL()});background-size:${COLS * size}px ${ROWS * size}px;background-position:-${(tileIndex % COLS) * size}px -${Math.floor(tileIndex / COLS) * size}px;image-rendering:pixelated;`;
}

// ---------- Malhas ----------
// Faces: [direção, sombra, 4 cantos]
const FACES = [
  { n: [1, 0, 0], shade: 0.8, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], side: 2 },
  { n: [-1, 0, 0], shade: 0.8, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], side: 2 },
  { n: [0, 1, 0], shade: 1.0, c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], side: 0 },
  { n: [0, -1, 0], shade: 0.5, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], side: 1 },
  { n: [0, 0, 1], shade: 0.65, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], side: 2 },
  { n: [0, 0, -1], shade: 0.65, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], side: 2 },
];
const UVS = [[0, 1], [1, 1], [1, 0], [0, 0]];

export function buildChunkGeometry(world, cx, cz, showMarkers) {
  const { sx, sy, sz, data } = world;
  const out = { solid: { p: [], u: [], c: [], i: [] }, water: { p: [], u: [], c: [], i: [] }, glass: { p: [], u: [], c: [], i: [] } };
  const x0 = cx * CHUNK, z0 = cz * CHUNK, x1 = Math.min(sx, x0 + CHUNK), z1 = Math.min(sz, z0 + CHUNK);
  const get = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz ? 0 : data[(y * sz + z) * sx + x]);
  const eps = 0.5 / (TILE * COLS), epsV = 0.5 / (TILE * ROWS);
  for (let y = 0; y < sy; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
    const id = data[(y * sz + z) * sx + x];
    if (id === 0 || (!showMarkers && MARKER[id])) continue;
    const b = BLOCKS[id]; if (!b) continue;
    const isWater = id === WATER, transp = id === 11 || id === 28;
    const tgt = isWater ? out.water : transp ? out.glass : out.solid;
    for (let f = 0; f < 6; f++) {
      const F = FACES[f];
      const nb = get(x + F.n[0], y + F.n[1], z + F.n[2]);
      if (isWater) { if (nb !== 0 && !(MARKER[nb] && !showMarkers)) continue; }
      else if (nb !== 0 && !(MARKER[nb] && !showMarkers)) {
        if (OPAQUE[nb]) continue;
        if (nb === id) continue;
        if (nb === WATER && !OPAQUE[id] && id !== 7) continue;
      }
      if (y === 0 && f === 3) continue;
      const t = b.tiles[F.side];
      const u0 = (t % COLS) / COLS, v0 = Math.floor(t / COLS) / ROWS;
      const base = tgt.p.length / 3;
      const top = isWater && nb === 0 ? 0.88 : 1;
      for (let k = 0; k < 4; k++) {
        const [a, bb, cc] = F.c[k];
        tgt.p.push(x + a - world.ox, y + (bb ? top : 0), z + cc - world.oz);
        tgt.u.push(u0 + (UVS[k][0] ? 1 / COLS - eps : eps), 1 - (v0 + (UVS[k][1] ? 1 / ROWS - epsV : epsV)));
        tgt.c.push(F.shade, F.shade, F.shade);
      }
      tgt.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  return out;
}

function toMesh(g, mat) {
  if (!g.i.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3));
  geo.setIndex(g.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(g.i, 1) : new THREE.Uint16BufferAttribute(g.i, 1));
  geo.computeBoundingSphere();
  return new THREE.Mesh(geo, mat);
}

export class ChunkRenderer {
  constructor(scene, world, { showMarkers = false } = {}) {
    this.scene = scene; this.world = world; this.showMarkers = showMarkers;
    this.ncx = Math.ceil(world.sx / CHUNK); this.ncz = Math.ceil(world.sz / CHUNK);
    this.meshes = new Map(); this.dirty = new Set();
    getAtlas();
  }
  key(cx, cz) { return cx + ',' + cz; }
  build(cx, cz) {
    const k = this.key(cx, cz), old = this.meshes.get(k);
    if (old) for (const m of old) if (m) { this.scene.remove(m); m.geometry.dispose(); }
    const g = buildChunkGeometry(this.world, cx, cz, this.showMarkers);
    const ms = [toMesh(g.solid, atlas.solid), toMesh(g.water, atlas.water), toMesh(g.glass, atlas.glass)];
    if (ms[1]) ms[1].renderOrder = 2; if (ms[2]) ms[2].renderOrder = 1;
    for (const m of ms) if (m) this.scene.add(m);
    this.meshes.set(k, ms);
  }
  async buildAll(progress) {
    const total = this.ncx * this.ncz; let n = 0;
    for (let cz = 0; cz < this.ncz; cz++) for (let cx = 0; cx < this.ncx; cx++) {
      this.build(cx, cz); n++;
      if (n % 12 === 0) { if (progress) progress(n / total); await new Promise(r => setTimeout(r, 0)); }
    }
    if (progress) progress(1);
  }
  markDirty(ix, iz) {
    const cx = Math.floor(ix / CHUNK), cz = Math.floor(iz / CHUNK);
    for (const [dx, dz] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nx = Math.floor((ix + dx) / CHUNK), nz = Math.floor((iz + dz) / CHUNK);
      if (nx >= 0 && nz >= 0 && nx < this.ncx && nz < this.ncz) this.dirty.add(this.key(nx, nz));
    }
    this.dirty.add(this.key(cx, cz));
  }
  update(limit = 6) {
    let n = 0;
    for (const k of this.dirty) {
      const [cx, cz] = k.split(',').map(Number);
      this.build(cx, cz); this.dirty.delete(k);
      if (++n >= limit) break;
    }
  }
  dispose() {
    for (const ms of this.meshes.values()) for (const m of ms) if (m) { this.scene.remove(m); m.geometry.dispose(); }
    this.meshes.clear();
  }
}

// Oceano ao redor do mapa (para a borda não parecer um abismo)
export function addSurroundings(scene, world) {
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshBasicMaterial({ color: 0x3f7fd9 }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = Math.max(0.5, world.sea + 0.85); scene.add(sea);
  // marca discreta da borda
  const h = 3, mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
  const hx = world.sx / 2, hz = world.sz / 2;
  for (const [x, z, w, rot] of [[0, -hz, world.sx, 0], [0, hz, world.sx, 0], [-hx, 0, world.sz, Math.PI / 2], [hx, 0, world.sz, Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, world.sy * 2), mat);
    m.position.set(x, world.sy * 0.5 - h, z); m.rotation.y = rot; scene.add(m);
  }
  return sea;
}
