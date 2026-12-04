// Gera o mapa "Guaréba City" (cidade invadida pelos Bilus) e salva em mapas/guareba-city.json
// Uso: node ferramentas/gerar-guareba.mjs
// Inspirado no centro de uma cidade do interior: praça com a Igreja Matriz (FECHADA, sem interior),
// escola, farmácia de esquina, banco, prefeitura de 2 andares, teatro, mercado, galpão, mata e campinho.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VoxelWorld, mapFromWorld, mulberry32 } from '../public/shared/world.js';

const B_ = {
  AR: 0, GRAMA: 1, TERRA: 2, PEDRA: 3, AGUA: 5, TRONCO: 6, FOLHAS: 7, TABUAS: 8, PEDREGULHO: 9, TIJOLO: 10, VIDRO: 11,
  ROCHA: 13, VERMELHO: 14, LARANJA: 15, AMARELO: 16, VERDE: 17, AZUL: 18, ROXO: 19, BRANCO: 20, PRETO: 21, CIANO: 22, ROSA: 23,
  OURO: 24, TIJ_PEDRA: 25, CASCALHO: 26, TELHADO: 27, VERDE_CLARO: 29, ASFALTO: 30, CALCADA: 31, METAL: 32, FAIXA: 33,
  NASC: 40, HAMB: 41, BAZ: 42, TIME1: 43, TIME2: 44, TIME3: 45, TIME4: 46,
};
const N = 200, ALT = 40, G = 3;           // G = primeira camada de ar (onde se pisa)
const w = new VoxelWorld(N, ALT, N, null, { sea: 0 });
const rnd = mulberry32(777);
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = a => a[Math.floor(rnd() * a.length)];

const set = (x, y, z, v) => w.set(x, y, z, v);
const get = (x, y, z) => w.get(x, y, z);
function fill(x0, y0, z0, x1, y1, z1, v) {
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
    for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++)
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) set(x, y, z, v);
}
const ground = (x0, z0, x1, z1, v) => fill(x0, G - 1, z0, x1, G - 1, z1, v);
function walls(x0, z0, x1, z1, y0, y1, v) {
  fill(x0, y0, z0, x1, y1, z0, v); fill(x0, y0, z1, x1, y1, z1, v);
  fill(x0, y0, z0, x0, y1, z1, v); fill(x1, y0, z0, x1, y1, z1, v);
}
function hipRoof(x0, z0, x1, z1, y, v) {           // telhado em degraus (todo fechado)
  for (let k = 0; x0 + k <= x1 - k && z0 + k <= z1 - k; k++) fill(x0 + k, y + k, z0 + k, x1 - k, y + k, z1 - k, v);
}
function gableRoofX(x0, z0, x1, z1, y, v) {        // duas águas, cumeeira ao longo de x
  for (let k = 0; z0 + k <= z1 - k; k++) fill(x0, y + k, z0 + k, x1, y + k, z1 - k, v);
}
function gableRoofZ(x0, z0, x1, z1, y, v) {        // duas águas, cumeeira ao longo de z
  for (let k = 0; x0 + k <= x1 - k; k++) fill(x0 + k, y + k, z0, x1 - k, y + k, z1, v);
}
// escada sólida subindo na direção dx/dz, n degraus, de largura (perpendicular) dada
function stairs(x, z, dx, dz, n, yBase, width, v) {
  for (let i = 0; i < n; i++) for (let k = 0; k < width; k++) {
    const cx = x + dx * i + (dz ? k : 0), cz = z + dz * i + (dx ? k : 0);
    fill(cx, yBase, cz, cx, yBase + i, cz, v);
  }
}
function tree(x, z, y = G, big = false) {
  const h = big ? ri(5, 6) : ri(3, 4);
  fill(x, y, z, x, y + h - 1, z, B_.TRONCO);
  const r = big ? 2 : 1, top = y + h;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    if (Math.abs(dx) === r && Math.abs(dz) === r && (dy !== 0 || rnd() < 0.5)) continue;
    if (get(x + dx, top + dy, z + dz) === 0) set(x + dx, top + dy, z + dz, B_.FOLHAS);
  }
  set(x, top + 2, z, B_.FOLHAS);
}
function palm(x, z, y = G) {
  const h = ri(6, 7);
  fill(x, y, z, x, y + h - 1, z, B_.TRONCO);
  const t = y + h;
  set(x, t, z, B_.FOLHAS);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { set(x + dx, t, z + dz, B_.FOLHAS); set(x + 2 * dx, t - 1, z + 2 * dz, B_.FOLHAS); }
  for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) set(x + dx, t - 1, z + dz, B_.FOLHAS);
}
function lamp(x, z) { fill(x, G, z, x, G + 3, z, B_.PRETO); set(x, G + 4, z, B_.OURO); }
// Os carros saíram a pedido do dono (2026-12-02). O sorteio da cor continua só para o resto da cidade
// (casas, árvores) sair igual ao que os jogadores já conhecem.
function semCarro() { pick([1, 2, 3, 4, 5, 6, 7]); }
const marker = (x, z, id, y = G) => { if (get(x, y, z) === 0) set(x, y, z, id); };

// ---------------- Base: chão ----------------
fill(0, 0, 0, N - 1, 0, N - 1, B_.ROCHA);
fill(0, 1, 0, N - 1, 1, N - 1, B_.TERRA);
ground(0, 0, N - 1, N - 1, B_.GRAMA);

// ---------------- Ruas em grade ----------------
const BORDA = 16, BS = 32, SW = 8;      // quarteirão 32x32, rua 8 (2 calçada + 4 asfalto + 2 calçada)
const ruas = [0, 1, 2, 3, 4].map(i => BORDA + i * (BS + SW));          // início de cada rua
const bq = c => BORDA + c * (BS + SW) + SW;                             // início do quarteirão c
const MIN = BORDA, MAX = ruas[4] + SW - 1;                              // 16..183
for (const s of ruas) {
  // ruas ao longo de z (verticais) e ao longo de x (horizontais)
  ground(s, MIN, s + SW - 1, MAX, B_.CALCADA); ground(s + 2, MIN, s + 5, MAX, B_.ASFALTO);
  ground(MIN, s, MAX, s + SW - 1, B_.CALCADA);
}
for (const s of ruas) {
  ground(MIN, s + 2, MAX, s + 5, B_.ASFALTO);
  ground(s + 2, MIN, s + 5, MAX, B_.ASFALTO);
  for (const t of ruas) ground(t + 2, s + 2, t + 5, s + 5, B_.ASFALTO);
}
// árvores e postes nas calçadas
for (const s of ruas) for (let k = MIN + 4; k <= MAX - 4; k += 9) {
  if (ruas.some(t => k >= t - 2 && k < t + SW + 2)) continue;
  if (rnd() < 0.55) tree(s, k); else if (rnd() < 0.5) lamp(s, k);
  if (rnd() < 0.55) tree(s + SW - 1, k + 4); else if (rnd() < 0.5) lamp(s + SW - 1, k + 4);
  if (rnd() < 0.5) tree(k, s); else if (rnd() < 0.4) lamp(k, s);
  if (rnd() < 0.5) tree(k + 4, s + SW - 1);
}
// (onde ficavam os carros estacionados: ver semCarro)
for (const s of ruas) for (let k = MIN + 6; k <= MAX - 8; k += 11) {
  if (ruas.some(t => k >= t - 3 && k < t + SW + 3)) continue;
  if (rnd() < 0.5) semCarro();
  if (rnd() < 0.5) semCarro();
}

// ---------------- Casas ----------------
const CORES_CASA = [B_.BRANCO, B_.AMARELO, B_.LARANJA, B_.ROSA, B_.CIANO, B_.VERDE_CLARO, B_.TIJ_PEDRA];
function casa(x0, z0, frenteNorte, aberta) {
  const x1 = x0 + 6, z1 = z0 + 8, cor = pick(CORES_CASA);
  ground(x0, z0, x1, z1, B_.TABUAS);
  walls(x0, z0, x1, z1, G, G + 3, cor);
  const zf = frenteNorte ? z0 : z1;
  // porta
  fill(x0 + 3, G, zf, x0 + 3, G + 1, zf, aberta ? B_.AR : B_.TABUAS);
  // janelas
  for (const x of [x0 + 1, x0 + 5]) fill(x, G + 1, zf, x, G + 2, zf, B_.VIDRO);
  fill(x0, G + 1, z0 + 4, x0, G + 2, z0 + 4, B_.VIDRO); fill(x1, G + 1, z0 + 4, x1, G + 2, z0 + 4, B_.VIDRO);
  hipRoof(x0 - 1, z0 - 1, x1 + 1, z1 + 1, G + 4, B_.TELHADO);
  return { x0, z0, x1, z1 };
}
function galpaoLote(x0, z0, x1, z1) {
  ground(x0, z0, x1, z1, B_.PEDRA);
  walls(x0, z0, x1, z1, G, G + 4, B_.TIJ_PEDRA);
  fill(x0, G + 5, z0, x1, G + 5, z1, B_.METAL);
}
const casasAbertas = [];
function bairro(c, r, opts = {}) {
  const X = bq(c), Z = bq(r);
  ground(X, Z, X + BS - 1, Z + BS - 1, B_.GRAMA);
  for (const lado of ['n', 's']) {
    if (opts.skip && opts.skip.includes(lado)) continue;
    for (let i = 0; i < 4; i++) {
      const x0 = X + 1 + i * 8, z0 = lado === 'n' ? Z + 1 : Z + BS - 10;
      if (opts.skipLots && opts.skipLots.some(([l, j]) => l === lado && j === i)) continue;
      if (rnd() < 0.12 && i < 3) { galpaoLote(x0, z0, x0 + 14, z0 + 8); i++; continue; }
      const aberta = rnd() < 0.3;
      const h = casa(x0, z0, lado === 'n', aberta);
      if (aberta) casasAbertas.push(h);
    }
  }
  // quintais no meio: muros baixos, árvores e às vezes uma piscina
  const zm0 = Z + 11, zm1 = Z + BS - 12;
  for (let x = X; x < X + BS; x += 8) fill(x, G, zm0, x, G, zm1, B_.BRANCO);
  for (let i = 0; i < 3; i++) tree(X + 3 + i * 10 + ri(0, 2), ri(zm0 + 2, zm1 - 2));
  if (rnd() < 0.5) { const px = X + 9 + ri(0, 10), pz = zm0 + 3; fill(px, G - 1, pz, px + 4, G - 1, pz + 3, B_.AGUA); walls(px - 1, pz - 1, px + 5, pz + 4, G - 1, G - 1, B_.CIANO); }
}

// ---------------- Lugares especiais ----------------
const X = bq, Z = bq;

// (2,1) Praça + IGREJA MATRIZ (fechada, sem interior)
{
  const x0 = X(2), z0 = Z(1), x1 = x0 + BS - 1, z1 = z0 + BS - 1;
  ground(x0, z0, x1, z1, B_.CALCADA);
  // canteiros de grama com bordas amarelas
  for (const [a, b, c, d] of [[x0 + 2, z0 + 20, x0 + 11, z1 - 2], [x1 - 11, z0 + 20, x1 - 2, z1 - 2], [x0 + 1, z0 + 1, x0 + 6, z0 + 18], [x1 - 6, z0 + 1, x1 - 1, z0 + 18]]) {
    ground(a, b, c, d, B_.GRAMA); walls(a, b, c, d, G, G, B_.AMARELO);
  }
  palm(x0 + 4, z0 + 4); palm(x1 - 4, z0 + 4); palm(x0 + 4, z0 + 14); palm(x1 - 4, z0 + 14);
  tree(x0 + 6, z1 - 6, G, true); tree(x1 - 6, z1 - 6, G, true);
  // bancos e postes
  for (const x of [x0 + 13, x1 - 13]) for (const z of [z0 + 23, z0 + 27]) fill(x, G, z, x, G, z + 1, B_.BRANCO);
  lamp(x0 + 13, z0 + 20); lamp(x1 - 13, z0 + 20);
  // coreto (sem paredes) no centro-sul
  const cx = x0 + 16, cz = z1 - 5;
  fill(cx - 3, G, cz - 3, cx + 3, G, cz + 3, B_.BRANCO);
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) fill(cx + dx, G + 1, cz + dz, cx + dx, G + 3, cz + dz, B_.BRANCO);
  hipRoof(cx - 4, cz - 4, cx + 4, cz + 4, G + 4, B_.TELHADO);
  marker(cx, cz, B_.HAMB, G + 1);
  // IGREJA: nave + fachada + torre do relógio + torrinhas. Tudo fechado.
  const ix0 = x0 + 8, ix1 = x0 + 23, iz0 = z0 + 1, iz1 = z0 + 15;      // nave
  fill(ix0, G, iz0, ix1, G + 8, iz1, B_.VERDE_CLARO);                    // bloco maciço (sem interior)
  for (let z = iz0 + 2; z < iz1 - 1; z += 3) for (const x of [ix0, ix1]) fill(x, G + 2, z, x, G + 6, z, B_.VIDRO); // vitrais
  gableRoofZ(ix0, iz0, ix1, iz1, G + 9, B_.PEDRA);
  // fachada (frente para a praça, ao sul)
  fill(ix0 + 1, G, iz1 + 1, ix1 - 1, G + 10, iz1 + 1, B_.VERDE_CLARO);
  fill(ix0 + 6, G, iz1 + 2, ix0 + 9, G + 17, iz1 + 3, B_.VERDE_CLARO);  // torre central
  fill(ix0 + 7, G, iz1 + 4, ix0 + 8, G + 3, iz1 + 4, B_.TABUAS);        // porta (fechada)
  fill(ix0 + 6, G + 4, iz1 + 4, ix0 + 9, G + 4, iz1 + 4, B_.VERDE);
  fill(ix0 + 7, G + 13, iz1 + 4, ix0 + 8, G + 14, iz1 + 4, B_.BRANCO); set(ix0 + 7, G + 14, iz1 + 4, B_.PRETO); // relógio
  fill(ix0 + 7, G + 7, iz1 + 4, ix0 + 8, G + 9, iz1 + 4, B_.VIDRO);     // rosácea
  hipRoof(ix0 + 6, iz1 + 2, ix0 + 9, iz1 + 3, G + 18, B_.TELHADO);
  fill(ix0 + 7, G + 20, iz1 + 2, ix0 + 7, G + 22, iz1 + 2, B_.OURO); set(ix0 + 6, G + 21, iz1 + 2, B_.OURO); set(ix0 + 8, G + 21, iz1 + 2, B_.OURO); // cruz
  for (const tx of [ix0 + 1, ix1 - 2]) { fill(tx, G, iz1 + 2, tx + 1, G + 12, iz1 + 3, B_.VERDE_CLARO); fill(tx, G + 13, iz1 + 2, tx + 1, G + 13, iz1 + 3, B_.TELHADO); }
  // escadaria da igreja
  for (let i = 0; i < 2; i++) fill(ix0 + 3, G + i, iz1 + 5 + (1 - i), ix0 + 12, G + i, iz1 + 5 + (1 - i), B_.TIJ_PEDRA);
}

// (2,0) ESCOLA MUNICIPAL (entra)
{
  const x0 = X(2), z0 = Z(0), x1 = x0 + BS - 1, z1 = z0 + BS - 1;
  ground(x0, z0, x1, z1, B_.GRAMA);
  // muro com pilares amarelos e portões (frente para a praça, ao sul)
  for (let x = x0; x <= x1; x++) { if (Math.abs(x - (x0 + 16)) <= 2) continue; set(x, G, z1, B_.AMARELO); if ((x - x0) % 4 === 0) fill(x, G, z1, x, G + 2, z1, B_.AMARELO); }
  for (let z = z0; z <= z1; z++) { set(x0, G, z, B_.AMARELO); set(x1, G, z, B_.AMARELO); }
  // prédio em L
  const bx0 = x0 + 3, bz0 = z0 + 3, bx1 = x1 - 3, bz1 = z0 + 13;
  ground(bx0, bz0, bx1, bz1, B_.TABUAS);
  walls(bx0, bz0, bx1, bz1, G, G + 4, B_.LARANJA);
  fill(bx0, G + 4, bz1, bx1, G + 4, bz1, B_.AZUL);                       // faixa azul com o nome
  for (let x = bx0 + 2; x < bx1; x += 4) fill(x, G + 1, bz1, x + 1, G + 2, bz1, B_.VIDRO);
  // salas: paredes internas com portas
  for (const x of [bx0 + 9, bx0 + 17]) { fill(x, G, bz0, x, G + 4, bz1 - 3, B_.BRANCO); }
  fill(bx0, G, bz1 - 3, bx1, G + 4, bz1 - 3, B_.BRANCO);                 // corredor
  for (const x of [bx0 + 4, bx0 + 13, bx0 + 21]) fill(x, G, bz1 - 3, x + 1, G + 1, bz1 - 3, B_.AR);
  fill(bx0 + 12, G, bz1, bx0 + 13, G + 1, bz1, B_.AR);                    // entrada principal
  fill(bx0, G, bz1 - 2, bx0, G + 1, bz1 - 1, B_.AR); fill(bx1, G, bz1 - 2, bx1, G + 1, bz1 - 1, B_.AR);
  // carteiras e lousas
  for (const sx of [bx0 + 2, bx0 + 11, bx0 + 19]) {
    for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) set(sx + k * 2, G, bz0 + 3 + r * 2, B_.TABUAS);
    fill(sx, G + 1, bz0 + 1, sx + 4, G + 2, bz0 + 1, B_.VERDE);
  }
  hipRoof(bx0 - 1, bz0 - 1, bx1 + 1, bz1 + 1, G + 5, B_.TELHADO);
  marker(bx0 + 6, bz0 + 2, B_.HAMB);
  // quadra
  const qx0 = x0 + 4, qz0 = z0 + 17, qx1 = x1 - 4, qz1 = z1 - 3;
  ground(qx0, qz0, qx1, qz1, B_.AZUL);
  walls(qx0, qz0, qx1, qz1, G - 1, G - 1, B_.BRANCO);
  fill(qx0 + 12, G - 1, qz0, qx0 + 12, G - 1, qz1, B_.BRANCO);
  for (const x of [qx0, qx1]) { fill(x, G, qz0 + 3, x, G + 2, qz0 + 3, B_.BRANCO); fill(x, G, qz1 - 3, x, G + 2, qz1 - 3, B_.BRANCO); fill(x, G + 2, qz0 + 3, x, G + 2, qz1 - 3, B_.BRANCO); }
  marker(qx0 + 12, qz0 + 5, B_.BAZ);
}

// (1,1) Casas + FARMÁCIA de esquina (NE, de frente para a praça)
bairro(1, 1, { skipLots: [['n', 2], ['n', 3]] });
{
  const x1 = X(1) + BS - 1, z0 = Z(1), x0 = x1 - 13, z1 = z0 + 11;
  ground(x0, z0, x1, z1, B_.BRANCO);
  walls(x0, z0, x1, z1, G, G + 4, B_.VERMELHO);
  fill(x0, G + 3, z0, x1, G + 3, z0, B_.BRANCO); fill(x1, G + 3, z0, x1, G + 3, z1, B_.BRANCO);  // faixa branca
  fill(x0, G + 5, z0, x1, G + 5, z1, B_.PRETO);                                                   // platibanda preta
  for (let x = x0; x <= x1; x += 3) set(x, G + 6, z0, B_.PRETO);
  // cruz branca no letreiro
  const cxs = x0 + 4; fill(cxs - 1, G + 4, z0, cxs + 1, G + 4, z0, B_.BRANCO); set(cxs, G + 5, z0, B_.BRANCO); set(cxs, G + 3, z0, B_.BRANCO);
  // vitrines e portas nas duas ruas (esquina)
  fill(x0 + 7, G, z0, x0 + 9, G + 2, z0, B_.AR); fill(x0 + 2, G + 1, z0, x0 + 5, G + 2, z0, B_.VIDRO); fill(x0 + 11, G + 1, z0, x0 + 12, G + 2, z0, B_.VIDRO);
  fill(x1, G, z0 + 4, x1, G + 2, z0 + 6, B_.AR); fill(x1, G + 1, z0 + 8, x1, G + 2, z0 + 10, B_.VIDRO);
  // prateleiras e balcão
  for (const z of [z0 + 3, z0 + 6]) fill(x0 + 2, G, z, x0 + 8, G + 1, z, pick([B_.AZUL, B_.VERDE, B_.BRANCO]));
  fill(x0 + 2, G, z1 - 2, x0 + 9, G, z1 - 2, B_.BRANCO);
  marker(x0 + 11, z0 + 3, B_.HAMB); marker(x0 + 5, z1 - 1, B_.HAMB);
}

// (1,2) BANCO (NE) + PREFEITURA (2 andares + terraço)
{
  const X0 = X(1), Z0 = Z(2), X1 = X0 + BS - 1, Z1 = Z0 + BS - 1;
  ground(X0, Z0, X1, Z1, B_.GRAMA);
  // Banco
  const bx0 = X0 + 14, bx1 = X1, bz0 = Z0, bz1 = Z0 + 10;
  ground(bx0, bz0, bx1, bz1, B_.TIJ_PEDRA);
  walls(bx0, bz0, bx1, bz1, G, G + 4, B_.TIJ_PEDRA);
  fill(bx0, G + 3, bz0, bx1, G + 4, bz0, B_.AZUL); fill(bx1, G + 3, bz0, bx1, G + 4, bz1, B_.AZUL);
  fill(bx0, G + 5, bz0, bx1, G + 5, bz1, B_.BRANCO);
  fill(bx0 + 3, G, bz0, bx0 + 5, G + 2, bz0, B_.AR);                       // porta (rua norte)
  fill(bx0 + 7, G + 1, bz0, bx1 - 2, G + 2, bz0, B_.VIDRO);
  fill(bx1, G, bz0 + 4, bx1, G + 2, bz0 + 5, B_.AR);                       // porta lateral
  fill(bx0 + 2, G, bz0 + 5, bx1 - 6, G, bz0 + 5, B_.BRANCO);              // balcão
  for (const x of [bx0 + 2, bx0 + 4]) fill(x, G, bz0 + 2, x, G + 1, bz0 + 2, B_.AZUL); // caixas eletrônicos
  // cofre com ouro
  walls(bx1 - 5, bz1 - 4, bx1 - 1, bz1 - 1, G, G + 3, B_.PEDRA); fill(bx1 - 3, G, bz1 - 4, bx1 - 3, G + 1, bz1 - 4, B_.AR);
  set(bx1 - 4, G, bz1 - 2, B_.OURO); set(bx1 - 2, G, bz1 - 2, B_.OURO); set(bx1 - 2, G + 1, bz1 - 2, B_.OURO);
  marker(bx1 - 3, bz1 - 3, B_.BAZ);
  // Prefeitura (tijolo com pilares verdes), frente para o sul com jardim
  const px0 = X0 + 2, px1 = X1 - 2, pz0 = Z0 + 13, pz1 = Z0 + 24;
  ground(px0, pz0, px1, pz1, B_.TABUAS);
  walls(px0, pz0, px1, pz1, G, G + 8, B_.TIJOLO);
  fill(px0 + 1, G + 4, pz0 + 1, px1 - 1, G + 4, pz1 - 1, B_.TABUAS);     // laje do 1º andar
  fill(px0, G + 9, pz0, px1, G + 9, pz1, B_.PEDRA);                       // laje do terraço
  walls(px0, pz0, px1, pz1, G + 10, G + 10, B_.TIJOLO);                    // parapeito
  for (let x = px0 + 1; x < px1; x++) for (const y of [G + 1, G + 6]) { fill(x, y, pz1, x, y + 1, pz1, (x - px0) % 4 === 0 ? B_.VERDE : B_.VIDRO); fill(x, y, pz0, x, y + 1, pz0, (x - px0) % 4 === 0 ? B_.VERDE : B_.VIDRO); }
  for (let x = px0; x <= px1; x += 4) fill(x, G, pz1, x, G + 9, pz1, B_.VERDE);  // pilares verdes
  fill(px0 + 12, G, pz1, px0 + 13, G + 2, pz1, B_.AR);                    // entrada principal
  fill(px0, G, pz0 + 5, px0, G + 1, pz0 + 6, B_.AR);                      // porta lateral
  // escadas: térreo → 1º andar (ao longo de x, no fundo), 1º → terraço
  stairs(px0 + 2, pz0 + 1, 1, 0, 5, G, 2, B_.PEDRA);
  fill(px0 + 2, G + 4, pz0 + 1, px0 + 6, G + 4, pz0 + 2, B_.AR);          // buraco na laje
  stairs(px1 - 2, pz0 + 1, -1, 0, 5, G + 5, 2, B_.PEDRA);
  fill(px1 - 6, G + 9, pz0 + 1, px1 - 2, G + 9, pz0 + 2, B_.AR);          // buraco no terraço
  // salas no 1º andar e mesas
  fill(px0 + 9, G + 5, pz0 + 1, px0 + 9, G + 8, pz1 - 1, B_.BRANCO); fill(px0 + 9, G + 5, pz0 + 5, px0 + 9, G + 6, pz0 + 6, B_.AR);
  for (const x of [px0 + 12, px0 + 18]) fill(x, G + 5, pz0 + 5, x + 2, G + 5, pz0 + 6, B_.TABUAS);
  for (const x of [px0 + 4, px0 + 10, px0 + 18]) fill(x, G, pz0 + 6, x + 2, G, pz0 + 7, B_.TABUAS);
  marker(px0 + 14, pz0 + 8, B_.HAMB, G + 5);
  marker(px0 + 12, pz0 + 6, B_.BAZ, G + 10);
  // jardim com palmeiras e bandeiras
  ground(px0, pz1 + 1, px1, Z1, B_.GRAMA);
  ground(px0 + 11, pz1 + 1, px0 + 14, Z1, B_.CALCADA);
  palm(px0 + 4, pz1 + 4); palm(px1 - 4, pz1 + 4);
  for (const [k, c] of [[0, B_.VERDE], [2, B_.AZUL], [4, B_.BRANCO]]) { fill(px0 + 18 + k, G, pz1 + 4, px0 + 18 + k, G + 6, pz1 + 4, B_.PRETO); fill(px0 + 18 + k, G + 5, pz1 + 4, px0 + 18 + k, G + 6, pz1 + 3, c); }
}

// (1,3) TEATRO (tijolo, escadaria na frente) + casas atrás
{
  const X0 = X(1), Z0 = Z(3), X1 = X0 + BS - 1, Z1 = Z0 + BS - 1;
  ground(X0, Z0, X1, Z1, B_.GRAMA);
  const tx0 = X0 + 3, tx1 = X1 - 3, tz0 = Z0 + 5, tz1 = Z0 + 26;
  fill(tx0, G, tz0, tx1, G + 1, tz1, B_.TIJ_PEDRA);                        // base elevada (piso em G+2)
  walls(tx0, tz0, tx1, tz1, G + 2, G + 9, B_.TIJOLO);
  fill(tx0, G + 10, tz0, tx1, G + 10, tz1, B_.METAL);
  // frente de vidro e portas
  fill(tx0 + 6, G + 3, tz0, tx1 - 6, G + 6, tz0, B_.VIDRO);
  fill(tx0 + 9, G + 2, tz0, tx1 - 9, G + 4, tz0, B_.AR);
  // escadaria larga com corrimãos
  for (let i = 0; i < 2; i++) fill(tx0 + 4, G + i, tz0 - 2 + i, tx1 - 4, G + i, tz0 - 2 + i, B_.TIJ_PEDRA);
  fill(tx0 + 4, G, tz0 - 4, tx1 - 4, G, tz0 - 3, B_.TIJ_PEDRA);
  for (const x of [tx0 + 7, tx1 - 7]) fill(x, G + 1, tz0 - 4, x, G + 2, tz0 - 4, B_.LARANJA);
  // auditório: fileiras de poltronas e palco
  for (let z = tz0 + 4; z < tz1 - 7; z += 2) for (let x = tx0 + 3; x <= tx1 - 3; x++) if (x !== tx0 + 12 && x !== tx0 + 13) set(x, G + 2, z, B_.VERMELHO);
  fill(tx0 + 1, G + 2, tz1 - 6, tx1 - 1, G + 2, tz1 - 1, B_.TABUAS);       // palco
  fill(tx0 + 1, G + 3, tz1 - 1, tx1 - 1, G + 8, tz1 - 1, B_.VERMELHO);     // cortina
  stairs(tx0 + 1, tz1 - 8, 0, 1, 2, G + 2, 1, B_.TABUAS);
  marker(tx0 + 12, tz1 - 4, B_.HAMB, G + 3);
  marker(tx1 - 2, tz0 + 2, B_.NASC, G + 2);
}

// (0,2) MERCADO (galpão grande com prateleiras)
{
  const X0 = X(0), Z0 = Z(2), X1 = X0 + BS - 1, Z1 = Z0 + BS - 1;
  ground(X0, Z0, X1, Z1, B_.PEDRA);
  const mx0 = X0 + 2, mx1 = X1 - 2, mz0 = Z0 + 4, mz1 = Z1 - 3;
  walls(mx0, mz0, mx1, mz1, G, G + 5, B_.BRANCO);
  fill(mx0, G + 4, mz0, mx1, G + 5, mz0, B_.LARANJA);
  gableRoofX(mx0 - 1, mz0 - 1, mx1 + 1, mz1 + 1, G + 6, B_.METAL);
  fill(mx0 + 8, G, mz0, mx1 - 8, G + 2, mz0, B_.AR);                       // entrada larga
  fill(mx0, G, mz0 + 10, mx0, G + 2, mz0 + 12, B_.AR);
  for (let x = mx0 + 3; x < mx1 - 2; x += 4) fill(x, G, mz0 + 8, x + 1, G + 2, mz1 - 3, pick([B_.AZUL, B_.VERMELHO, B_.AMARELO, B_.VERDE, B_.BRANCO]));
  for (let x = mx0 + 4; x < mx1 - 4; x += 5) fill(x, G, mz0 + 4, x + 2, G, mz0 + 4, B_.PRETO); // caixas
  marker(mx1 - 3, mz1 - 2, B_.HAMB); marker(mx0 + 3, mz1 - 2, B_.BAZ);
  for (let i = 0; i < 3; i++) semCarro();
}

// (0,1) GALPÃO antigo de telhado vermelho (entra) com caixotes
{
  const X0 = X(0), Z0 = Z(1), X1 = X0 + BS - 1, Z1 = Z0 + BS - 1;
  ground(X0, Z0, X1, Z1, B_.PEDRA);
  walls(X0 + 1, Z0 + 2, X1 - 1, Z1 - 2, G, G + 5, B_.TIJOLO);
  gableRoofX(X0, Z0 + 1, X1, Z1 - 1, G + 6, B_.TELHADO);
  for (const z of [Z0 + 8, Z0 + 22]) fill(X1 - 1, G, z, X1 - 1, G + 3, z + 3, B_.AR);
  fill(X0 + 12, G, Z1 - 2, X0 + 17, G + 3, Z1 - 2, B_.AR);
  for (let i = 0; i < 14; i++) { const x = ri(X0 + 3, X1 - 4), z = ri(Z0 + 4, Z1 - 5), h = ri(0, 2); fill(x, G, z, x + 1, G + h, z + 1, B_.TABUAS); }
  marker(X0 + 6, Z0 + 6, B_.HAMB); marker(X1 - 6, Z1 - 6, B_.BAZ);
}

// (0,0) MATA
{
  const X0 = X(0), Z0 = Z(0);
  ground(X0, Z0, X0 + BS - 1, Z0 + BS - 1, B_.GRAMA);
  for (let i = 0; i < 26; i++) tree(ri(X0 + 2, X0 + BS - 3), ri(Z0 + 2, Z0 + BS - 3), G, rnd() < 0.5);
  for (let i = 0; i < 10; i++) { const x = ri(X0 + 2, X0 + BS - 3), z = ri(Z0 + 2, Z0 + BS - 3); if (!get(x, G, z)) set(x, G, z, B_.FOLHAS); }
}

// (3,3) CAMPINHO de futebol com arquibancada
{
  const X0 = X(3), Z0 = Z(3), X1 = X0 + BS - 1, Z1 = Z0 + BS - 1;
  ground(X0, Z0, X1, Z1, B_.GRAMA);
  walls(X0 + 2, Z0 + 3, X1 - 2, Z1 - 7, G - 1, G - 1, B_.BRANCO);
  fill(X0 + 2, G - 1, Z0 + 13, X1 - 2, G - 1, Z0 + 13, B_.BRANCO);
  for (const z of [Z0 + 3, Z1 - 7]) { fill(X0 + 13, G, z, X0 + 13, G + 2, z, B_.BRANCO); fill(X0 + 18, G, z, X0 + 18, G + 2, z, B_.BRANCO); fill(X0 + 13, G + 2, z, X0 + 18, G + 2, z, B_.BRANCO); }
  for (let i = 0; i < 3; i++) fill(X0 + 3, G, Z1 - 4 + i, X1 - 3, G + i, Z1 - 4 + i, B_.TIJ_PEDRA);  // arquibancada
  marker(X0 + 16, Z0 + 13, B_.HAMB); marker(X0 + 8, Z0 + 13, B_.BAZ);
}

// Demais quarteirões: casas
for (const [c, r] of [[1, 0], [3, 0], [3, 1], [2, 2], [3, 2], [0, 3], [2, 3]]) bairro(c, r);
// algumas casas abertas ganham hambúrguer
for (const h of casasAbertas.slice(0, 4)) marker(h.x0 + 3, h.z0 + 4, B_.HAMB);

// ---------------- Borda da cidade ----------------
for (let i = 0; i < 160; i++) {
  const side = i % 4, k = ri(2, N - 3), d = ri(2, BORDA - 3);
  const [x, z] = side === 0 ? [k, d] : side === 1 ? [k, N - 1 - d] : side === 2 ? [d, k] : [N - 1 - d, k];
  if (x >= MIN && x <= MAX && z >= MIN && z <= MAX) continue;
  tree(x, z, G, rnd() < 0.3);
}
walls(1, 1, N - 2, N - 2, G, G, B_.PEDREGULHO);    // murinho da borda

// ---------------- Bases dos times e pontos de nascimento ----------------
const calcadaLivre = (x, z) => get(x, G, z) === 0 && get(x, G + 1, z) === 0 && [B_.CALCADA, B_.GRAMA, B_.ASFALTO].includes(get(x, G - 1, z));
function base(id, pts) { for (const [x, z] of pts) if (calcadaLivre(x, z)) set(x, G, z, id); }
const meio = [ruas[1] + 4, ruas[2] + 4, ruas[3] + 4];
base(B_.TIME1, [6, 9, 12].flatMap(x => meio.map(z => [x, z])));               // oeste
base(B_.TIME2, [N - 7, N - 10, N - 13].flatMap(x => meio.map(z => [x, z])));   // leste
base(B_.TIME3, [6, 9, 12].flatMap(z => meio.map(x => [x, z])));                // norte
base(B_.TIME4, [N - 7, N - 10, N - 13].flatMap(z => meio.map(x => [x, z])));   // sul
for (const s of ruas) for (const t of ruas) { const x = s + 4, z = t + 4; if (calcadaLivre(x, z)) set(x, G, z, B_.NASC); }

// ---------------- Ruas mais largas (pedido do dono, 2026-12-02) ----------------
// A cidade é montada com ruas de 8 blocos e, aqui, cada rua ganha ALARGA blocos de asfalto no meio
// (2 de calçada + 8 de asfalto + 2 de calçada). O mapa passa de 200 para 220. Nada dos quarteirões muda.
// O invasao.js (LINHAS e PRACA) depende destas medidas.
const ALARGA = 4, N2 = N + ALARGA * ruas.length;
// árvores da borda que ficariam cortadas ao meio pela emenda: saem inteiras
{
  const ehArvore = v => v === B_.TRONCO || v === B_.FOLHAS;
  const naBorda = (x, z) => x < MIN || x > MAX || z < MIN || z > MAX;
  const naEmenda = (x, z) => ruas.some(s => x === s + 3 || x === s + 4 || z === s + 3 || z === s + 4);
  const fila = [];
  const tirar = (x, y, z) => { if (x >= 0 && z >= 0 && x < N && z < N && y >= G && y < ALT && naBorda(x, z) && ehArvore(get(x, y, z))) { set(x, y, z, B_.AR); fila.push([x, y, z]); } };
  for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) if (naEmenda(x, z)) for (let y = G; y < ALT; y++) tirar(x, y, z);
  while (fila.length) { const [x, y, z] = fila.pop(); for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) tirar(x + a, y + b, z + c); }
}
const origem = []; // coluna nova -> { c: coluna antiga, emenda }
for (let c = 0; c < N; c++) {
  origem.push({ c, emenda: false });
  if (ruas.some(s => c === s + 3)) for (let k = 0; k < ALARGA; k++) origem.push({ c, emenda: true });
}
const nova = c => c + ALARGA * ruas.filter(s => c > s + 3).length;
const centro = c => (ruas.includes(c - 4) ? nova(c - 4) + 6 : nova(c)); // marcador no meio da rua continua no meio
const larga = new VoxelWorld(N2, ALT, N2, null, { sea: 0 });
for (let z = 0; z < N2; z++) for (let x = 0; x < N2; x++) {
  const ox = origem[x], oz = origem[z];
  for (let y = 0; y < ALT; y++) {
    const v = get(ox.c, y, oz.c);
    if (!v || v >= 40) continue;                                                        // marcadores vão depois
    if ((ox.emenda || oz.emenda) && y >= G && v !== B_.PEDREGULHO) continue;            // na emenda: só o chão e o murinho
    larga.set(x, y, z, v);
  }
}
for (let y = 0; y < ALT; y++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
  const v = get(x, y, z);
  if (v >= 40) larga.set(centro(x), y, centro(z), v);
}

// ---------------- Salvar ----------------
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'mapas', 'guareba-city.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
const m = mapFromWorld(larga, 'Guaréba City');
m.updated = Date.now();
fs.writeFileSync(out, JSON.stringify(m));
let cont = {}; for (const v of larga.data) if (v >= 40) cont[v] = (cont[v] || 0) + 1;
console.log(`Mapa salvo em ${out} (${Math.round(m.data.length / 1024)} KB). Marcadores:`, cont);
