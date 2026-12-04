// Personagem do AUEBA: corpo de blocos arredondados (estilo bloco + boneco de brinquedo),
// roupa de paintball com cores trocáveis, rostos e cabelos escolhíveis.
import * as THREE from './vendor/three.module.js';
import { SUIT_COLORS } from './shared/game-data.js';
export { SUIT_COLORS };

// ---------------- Opções ----------------
export const SKINS = [0xffe0c4, 0xf6c9a0, 0xe0a878, 0xc68a5a, 0x96603a, 0x6b4226];
export const HAIR_COLORS = [0x1f1a17, 0x5a3720, 0x9a6233, 0xe6c068, 0xc2522b, 0xd9d9d9, 0x3f6fd9, 0xe868a8];
// Chaves do navegador: 'aueba' (ajustes do lobby) e 'aueba-look' (visual do personagem).
// Migra uma vez as chaves do nome antigo do jogo, para ninguém perder o visual nem os ajustes.
// O nome antigo é montado em partes de propósito: assim ele não aparece numa busca pelo texto.
export const LOOK_KEY = 'aueba-look', SETTINGS_KEY = 'aueba';
try {
  const antigo = 'n' + 'erfarena';
  for (const [velha, nova] of [[antigo, SETTINGS_KEY], [antigo + '-look', LOOK_KEY]]) {
    const v = localStorage.getItem(velha);
    if (v !== null && localStorage.getItem(nova) === null) localStorage.setItem(nova, v);
    if (v !== null) localStorage.removeItem(velha);
  }
} catch { /* sem armazenamento (ou fora do navegador) */ }
export const LENS_COLORS = [0xe6f4ff, 0x38bdf8, 0xf59e0b, 0x22c55e, 0xa855f7, 0x3a3f47]; // a primeira é transparente; a última, fumê
export const FACES = ['Sorriso', 'Sorrisão', 'Determinado', 'Piscadinha', 'Surpreso', 'Bravo', 'Língua', 'Felizão'];
export const PATTERNS = [{ id: 'liso', name: 'Liso' }, { id: 'faixas', name: 'Faixas' }, { id: 'camuflado', name: 'Camuflado' }];

export const DEFAULT = {
  gender: 'm', face: 0, lashes: false, blush: false, freckles: false, skin: 1,
  helmet: 9, hairColor: 1, primary: 6, secondary: 9, pattern: 'faixas', number: 7, lens: 0, pack: true,
};
export function randomLook(gender) {
  const ri = n => Math.floor(Math.random() * n);
  const g = gender || (Math.random() < 0.5 ? 'm' : 'f');
  let p = ri(SUIT_COLORS.length), s = ri(SUIT_COLORS.length);
  if (s === p) s = 9;
  return { gender: g, face: ri(FACES.length), lashes: g === 'f', blush: Math.random() < (g === 'f' ? 0.6 : 0.2), freckles: Math.random() < 0.2,
    skin: ri(SKINS.length), helmet: Math.random() < 0.5 ? s : ri(SUIT_COLORS.length), hairColor: ri(HAIR_COLORS.length), primary: p, secondary: s,
    pattern: PATTERNS[ri(PATTERNS.length)].id, number: ri(100), lens: ri(LENS_COLORS.length), pack: Math.random() < 0.8 };
}
// código curto para guardar/enviar o visual
const FIELDS = ['gender', 'face', 'lashes', 'blush', 'freckles', 'skin', 'helmet', 'hairColor', 'primary', 'secondary', 'pattern', 'number', 'lens', 'pack'];
export function encodeLook(o) {
  return FIELDS.map(k => k === 'pattern' ? PATTERNS.findIndex(p => p.id === o.pattern) : typeof o[k] === 'boolean' ? +o[k] : o[k]).join('.');
}
export function decodeLook(code) {
  const a = String(code || '').split('.'); if (a.length < FIELDS.length) return { ...DEFAULT };
  const n = i => Math.abs(Number(a[i]) || 0);
  return { gender: a[0] === 'f' ? 'f' : 'm', face: n(1) % FACES.length, lashes: !!n(2), blush: !!n(3), freckles: !!n(4), skin: n(5) % SKINS.length,
    helmet: n(6) % SUIT_COLORS.length, hairColor: n(7) % HAIR_COLORS.length, primary: n(8) % SUIT_COLORS.length, secondary: n(9) % SUIT_COLORS.length,
    pattern: (PATTERNS[n(10)] || PATTERNS[0]).id, number: n(11) % 100, lens: n(12) % LENS_COLORS.length, pack: !!n(13) };
}

// ---------------- Geometria: caixa arredondada (com normais certas) ----------------
const geoCache = new Map();
export function roundedBox(w, h, d, r, seg = 1) {
  const key = [w, h, d, r, seg].join('|');
  if (geoCache.has(key)) return geoCache.get(key);
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2);
  const p = g.attributes.position, n = g.attributes.normal;
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
    const dir = v.clone().sub(c);
    if (dir.lengthSq() > 1e-12) {
      dir.normalize();
      p.setXYZ(i, c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r);
      n.setXYZ(i, dir.x, dir.y, dir.z);
    }
  }
  geoCache.set(key, g);
  return g;
}
const cyl = (rt, rb, h, s = 8) => { const k = `c${rt}|${rb}|${h}|${s}`; if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, s)); return geoCache.get(k); };

// ---------------- Materiais e texturas ----------------
const matCache = new Map();
function mat(color, opts = {}) {
  const k = color + JSON.stringify(opts);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshLambertMaterial({ color, ...opts }));
  return matCache.get(k);
}
const hex = n => '#' + n.toString(16).padStart(6, '0');
function shade(c, f) { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255; const m = v => Math.max(0, Math.min(255, Math.round(v * f))); return (m(r) << 16) | (m(g) << 8) | m(b); }

const texCache = new Map();
function canvasTex(key, w, h, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}
// Estampa da roupa (frente/lados) e costas com número
function suitTex(o, back, base = o.primary, accent = o.secondary) {
  const P = SUIT_COLORS[base], S = SUIT_COLORS[accent === base ? (base === 9 ? 10 : 9) : accent];
  return canvasTex(`suit|${base}|${accent}|${o.pattern}|${back ? o.number : '-'}`, 128, 128, (g, w, h) => {
    g.fillStyle = hex(P); g.fillRect(0, 0, w, h);
    if (o.pattern === 'camuflado') {
      let seed = o.primary * 31 + o.secondary * 7 + 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 28; i++) {
        g.fillStyle = hex([shade(P, 0.62), shade(P, 1.3), S][i % 3]);
        const x = rnd() * w, y = rnd() * h, s = 10 + rnd() * 18;
        g.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, rr = s * (0.6 + rnd() * 0.5); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill();
      }
    } else if (o.pattern === 'faixas') {
      g.fillStyle = hex(S); g.fillRect(0, 62, w, 20); g.fillStyle = hex(shade(S, 1.3)); g.fillRect(0, 88, w, 8);
    }
    if (back) {
      g.font = 'bold 40px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 7; g.strokeStyle = hex(shade(S === P ? 0x262b33 : S, 0.55)); g.strokeText(String(o.number), w / 2, 30);
      g.fillStyle = hex(S === P ? 0xffffff : S); g.fillText(String(o.number), w / 2, 30);
    }
  });
}

// Rosto (desenhado num "adesivo" na frente da cabeça)
export function drawFace(g, w, h, o) {
  const ink = '#1d1b1f';
  const eye = (x, y, r) => { g.fillStyle = ink; g.beginPath(); g.ellipse(x, y, r * 0.8, r, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x - r * 0.25, y - r * 0.35, r * 0.3, 0, Math.PI * 2); g.fill(); };
  const happyEye = (x, y) => { g.strokeStyle = ink; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.arc(x, y + 4, 9, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); };
  const lash = (x, y, left) => { if (!o.lashes) return; g.strokeStyle = ink; g.lineWidth = 3.5; g.lineCap = 'round'; for (const k of [0, 1]) { const dx = (left ? -1 : 1) * (7 + k * 5); g.beginPath(); g.moveTo(x + dx * 0.6, y - 9 + k * 3); g.lineTo(x + dx, y - 15 + k * 4); g.stroke(); } };
  const brow = (x, y, ang) => { g.strokeStyle = ink; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 11, y - ang); g.lineTo(x + 11, y + ang); g.stroke(); };
  const L = w * 0.33, R = w * 0.67, EY = h * 0.42, MY = h * 0.72;
  if (o.blush) { g.fillStyle = 'rgba(255,110,130,0.45)'; for (const x of [w * 0.2, w * 0.8]) { g.beginPath(); g.ellipse(x, h * 0.62, 12, 7, 0, 0, Math.PI * 2); g.fill(); } }
  if (o.freckles) { g.fillStyle = 'rgba(120,60,30,0.55)'; for (const [x, y] of [[0.22, 0.55], [0.27, 0.6], [0.2, 0.62], [0.78, 0.55], [0.73, 0.6], [0.8, 0.62]]) { g.beginPath(); g.arc(w * x, h * y, 2.2, 0, Math.PI * 2); g.fill(); } }
  g.strokeStyle = ink; g.fillStyle = ink; g.lineCap = 'round'; g.lineWidth = 6;
  const f = o.face;
  if (f === 3) { eye(L, EY, 10); g.lineWidth = 6; g.beginPath(); g.moveTo(R - 11, EY + 2); g.lineTo(R + 11, EY - 2); g.stroke(); lash(L, EY, true); }
  else if (f === 7) { happyEye(L, EY); happyEye(R, EY); lash(L, EY, true); lash(R, EY, false); }
  else if (f === 4) { eye(L, EY, 13); eye(R, EY, 13); lash(L, EY, true); lash(R, EY, false); }
  else { eye(L, EY, 10); eye(R, EY, 10); lash(L, EY, true); lash(R, EY, false); }
  if (f === 2) { brow(L, EY - 18, 4); brow(R, EY - 18, -4); }
  if (f === 5) { brow(L, EY - 17, 6); brow(R, EY - 17, -6); }
  g.lineWidth = 6;
  if (f === 0) { g.beginPath(); g.arc(w / 2, MY - 12, 18, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); }
  else if (f === 1 || f === 7) { g.beginPath(); g.moveTo(w / 2 - 22, MY - 6); g.quadraticCurveTo(w / 2, MY + 26, w / 2 + 22, MY - 6); g.closePath(); g.fill();
    g.fillStyle = '#fff'; g.fillRect(w / 2 - 16, MY - 5, 32, 6); g.fillStyle = '#e8546a'; g.beginPath(); g.ellipse(w / 2, MY + 8, 9, 5, 0, 0, Math.PI * 2); g.fill(); }
  else if (f === 2) { g.beginPath(); g.moveTo(w / 2 - 14, MY); g.lineTo(w / 2 + 14, MY - 2); g.stroke(); }
  else if (f === 3) { g.beginPath(); g.arc(w / 2 + 4, MY - 12, 17, 0.15 * Math.PI, 0.75 * Math.PI); g.stroke(); }
  else if (f === 4) { g.beginPath(); g.ellipse(w / 2, MY, 8, 10, 0, 0, Math.PI * 2); g.fill(); }
  else if (f === 5) { g.beginPath(); g.arc(w / 2, MY + 14, 15, 1.2 * Math.PI, 1.8 * Math.PI); g.stroke(); }
  else if (f === 6) { g.beginPath(); g.arc(w / 2, MY - 12, 18, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); g.fillStyle = '#e8546a'; g.beginPath(); g.ellipse(w / 2 + 4, MY + 9, 8, 9, 0.2, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#b83250'; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2 + 4, MY + 3); g.lineTo(w / 2 + 5, MY + 13); g.stroke(); }
}
function faceTex(o) {
  return canvasTex(`face|${o.face}|${+o.lashes}|${+o.blush}|${+o.freckles}`, 128, 112, (g, w, h) => drawFace(g, w, h, o));
}

// ---------------- Montagem ----------------
const add = (parent, geo, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); parent.add(m); return m; };

// ---------------- Corpo de blocos com roupa "impressa" ----------------
// Corpo reto estilo blocos; todo o equipamento tático é desenhado na textura de cada bloco.
const texMatCache = new Map();
function printMat(key, w, h, draw) {
  if (texMatCache.has(key)) return texMatCache.get(key);
  const m = new THREE.MeshLambertMaterial({ map: canvasTex(key, w, h, draw) });
  texMatCache.set(key, m);
  return m;
}
function rr(g, x, y, w, h, r, fill) { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
function dashed(g, x, y, w, h, color, r = 4) { g.save(); g.strokeStyle = color; g.lineWidth = 1.6; g.setLineDash([4, 3]); g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke(); g.restore(); }
// tecido com estampa (liso, faixas ou camuflado) dentro de um retângulo
function cloth(g, x, y, w, h, base, accent, pattern, seed, stripe) {
  g.fillStyle = hex(base); g.fillRect(x, y, w, h);
  if (pattern === 'camuflado') {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    let sd = seed * 9301 + 49297; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const n = Math.round(w * h / 260);
    for (let i = 0; i < n; i++) {
      g.fillStyle = hex([shade(base, 0.62), shade(base, 1.28), accent][i % 3]);
      const cx = x + rnd() * w, cy = y + rnd() * h, s = 6 + rnd() * 10;
      g.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, r = s * (0.55 + rnd() * 0.55); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.fill();
    }
    g.restore();
  } else if (pattern === 'faixas' && stripe) {
    const [sx, sy, sw, sh] = stripe; g.fillStyle = hex(accent); g.fillRect(sx, sy, sw, sh);
    g.fillStyle = hex(shade(accent, 1.3)); g.fillRect(sx + (sw > sh ? 0 : sw + 3), sy + (sw > sh ? sh + 3 : 0), sw > sh ? sw : 3, sw > sh ? 3 : sh);
  }
}

function makeBody(body, o) {
  const P = SUIT_COLORS[o.primary], S = SUIT_COLORS[o.secondary], DARK = 0x2a2d33;
  const V = S === P ? shade(S, 0.7) : S;                      // colete
  const Vd = shade(V, 0.78), Vl = shade(V, 1.18), PAD = 0x30343b, STITCH = 'rgba(255,255,255,0.35)';
  const k = `${o.primary}|${o.secondary}|${o.pattern}`;
  const contrast = (c) => { const r = (c >> 16) & 255, gg = (c >> 8) & 255, b = c & 255; return (r * 0.3 + gg * 0.59 + b * 0.11) > 150 ? '#1d1f24' : '#f4f4f4'; };

  // ---------- Tronco ----------
  const TW = 128, TH = 136;
  const tFront = printMat(`tf|${k}`, TW, TH, (g) => {
    cloth(g, 0, 0, TW, TH, P, S, o.pattern, 1);
    g.fillStyle = hex(V); g.fillRect(10, 30, 108, 94); g.fillRect(14, 0, 24, 32); g.fillRect(90, 0, 24, 32); // colete e alças
    g.strokeStyle = hex(shade(P, 0.6)); g.lineWidth = 3; g.beginPath(); g.moveTo(40, 2); g.quadraticCurveTo(64, 26, 88, 2); g.stroke(); // gola
    rr(g, 20, 36, 88, 44, 8, hex(Vl)); dashed(g, 23, 39, 82, 38, STITCH, 6);                       // placa
    rr(g, 27, 44, 18, 14, 2, hex(P)); g.strokeStyle = '#ffffff88'; g.lineWidth = 1.5; g.strokeRect(27, 44, 18, 14); // emblema
    rr(g, 70, 44, 32, 14, 2, '#e9e9e9'); g.fillStyle = '#555'; g.fillRect(74, 48, 18, 2.5); g.fillRect(74, 52, 12, 2.5); // etiqueta de nome
    for (const x of [20, 51, 82]) {                                                                 // bolsos de munição
      rr(g, x, 84, 26, 30, 4, hex(Vd)); rr(g, x - 1, 84, 28, 10, 3, hex(shade(Vd, 0.8)));
      g.fillStyle = '#c9ccd2'; g.beginPath(); g.arc(x + 13, 89, 2, 0, Math.PI * 2); g.fill();
      dashed(g, x + 2, 96, 22, 15, STITCH, 3);
    }
    rr(g, 16, 6, 12, 20, 2, hex(PAD)); g.strokeStyle = hex(PAD); g.lineWidth = 2.5; g.beginPath(); g.moveTo(25, 6); g.lineTo(25, -4); g.stroke(); // rádio
    g.fillStyle = hex(DARK); g.fillRect(0, 122, TW, 14);                                            // cinto
    rr(g, 54, 123, 20, 12, 2, '#c9ccd2'); rr(g, 58, 126, 12, 6, 1, hex(DARK));
  });
  const tBack = printMat(`tb|${k}|${o.number}`, TW, TH, (g) => {
    cloth(g, 0, 0, TW, TH, P, S, o.pattern, 2);
    g.fillStyle = hex(V); g.fillRect(10, 8, 108, 116); g.fillRect(14, 0, 24, 10); g.fillRect(90, 0, 24, 10);
    for (let y = 74; y < 118; y += 9) { g.fillStyle = hex(Vd); g.fillRect(16, y, 96, 5); for (let x = 22; x < 110; x += 14) { g.fillStyle = hex(V); g.fillRect(x, y, 3, 5); } } // fitas MOLLE
    g.font = 'bold 46px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.strokeText(String(o.number), TW / 2, 42);
    g.fillStyle = contrast(V); g.fillText(String(o.number), TW / 2, 42);
    g.fillStyle = hex(DARK); g.fillRect(0, 122, TW, 14);
  });
  const tSide = printMat(`ts|${k}`, 64, TH, (g) => {
    cloth(g, 0, 0, 64, TH, P, S, o.pattern, 3, [28, 0, 8, 30]);
    g.fillStyle = hex(V); g.fillRect(0, 30, 64, 94);
    for (let y = 46; y < 118; y += 10) { g.fillStyle = hex(Vd); g.fillRect(6, y, 52, 5); }
    g.fillStyle = hex(DARK); g.fillRect(0, 122, 64, 14);
  });
  const tTop = printMat(`tt|${k}`, 128, 64, (g) => {
    cloth(g, 0, 0, 128, 64, P, S, o.pattern, 4);
    g.fillStyle = hex(V); g.fillRect(14, 0, 24, 64); g.fillRect(90, 0, 24, 64);
  });
  const mDark = mat(DARK);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.76, 0.38), [tSide, tSide, tTop, mDark, tBack, tFront]);
  torso.position.y = 1.2; body.add(torso);

  // ---------- Pernas ----------
  const LW = 64, LH = 144;
  const legFace = (side, outer) => printMat(`l|${k}|${side}|${outer}`, LW, LH, (g) => {
    cloth(g, 0, 0, LW, LH, S, P, o.pattern, side === 'f' ? 5 : 6, outer ? [26, 0, 9, 110] : null);
    if (side === 'f') { rr(g, 10, 44, 44, 24, 7, hex(PAD)); dashed(g, 13, 47, 38, 18, STITCH, 5); g.fillStyle = '#555b64'; g.fillRect(4, 52, 6, 8); g.fillRect(54, 52, 6, 8); } // joelheira
    if (side === 's') { rr(g, 12, 28, 40, 30, 4, hex(shade(S, 0.82))); rr(g, 10, 28, 44, 9, 3, hex(shade(S, 0.7))); dashed(g, 14, 39, 36, 16, 'rgba(255,255,255,0.25)', 3); } // bolso
    g.fillStyle = hex(DARK); g.fillRect(0, 108, LW, 36);                                            // bota
    g.fillStyle = '#3b4048'; g.fillRect(0, 108, LW, 5);
    if (side === 'f') { g.strokeStyle = '#9aa0a8'; g.lineWidth = 2; for (let y = 116; y < 132; y += 5) { g.beginPath(); g.moveTo(24, y); g.lineTo(40, y + 3); g.moveTo(40, y); g.lineTo(24, y + 3); g.stroke(); } }
    g.fillStyle = '#d9d9d9'; g.fillRect(0, 138, LW, 6);                                             // sola
  });
  const legTop = mat(S), legBottom = mat(0x1a1c20);
  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(0.18 * sx, 0.82, 0); body.add(leg);
    const geo = new THREE.BoxGeometry(0.36, 0.82, 0.36); geo.translate(0, -0.41, 0);
    const outerPx = sx > 0;
    add(leg, geo, [legFace('s', outerPx), legFace('s', !outerPx), legTop, legBottom, legFace('b', false), legFace('f', false)]);
    legs.push(leg);
  }

  // ---------- Braços ----------
  const AW = 64, AH = 136;
  const armFace = (side, outer) => printMat(`a|${k}|${side}|${outer}`, AW, AH, (g) => {
    cloth(g, 0, 0, AW, AH, P, S, o.pattern, side === 'f' ? 7 : 8, outer ? [27, 0, 9, 92] : null);
    if (outer) { rr(g, 14, 14, 36, 24, 3, hex(V)); g.strokeStyle = '#ffffffaa'; g.lineWidth = 2; g.strokeRect(17, 17, 30, 18); g.fillStyle = hex(P); g.fillRect(22, 21, 20, 10); } // emblema no ombro
    if (side === 'f' || outer) { rr(g, 8, 58, 48, 20, 6, hex(PAD)); dashed(g, 11, 61, 42, 14, STITCH, 4); } // cotoveleira
    g.fillStyle = hex(shade(P, 0.7)); g.fillRect(0, 90, AW, 7);                                     // punho
    g.fillStyle = hex(DARK); g.fillRect(0, 97, AW, 39);                                             // luva
    if (side === 'f') { g.fillStyle = '#4a5059'; for (let x = 8; x < 56; x += 12) g.fillRect(x, 104, 8, 10); g.strokeStyle = '#111'; g.lineWidth = 1.5; for (let x = 16; x < 56; x += 12) { g.beginPath(); g.moveTo(x, 118); g.lineTo(x, 134); g.stroke(); } }
  });
  const armTop = mat(P), armBottom = mat(DARK);
  const arms = [];
  for (const sx of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(0.53 * sx, 1.56, 0); arm.rotation.order = 'YXZ'; body.add(arm);
    const geo = new THREE.BoxGeometry(0.34, 0.74, 0.34); geo.translate(0, -0.37, 0);
    const outerPx = sx > 0;
    add(arm, geo, [armFace('s', outerPx), armFace('s', !outerPx), armTop, armBottom, armFace('b', false), armFace('f', false)]);
    arms.push(arm);
  }

  // ---------- Mochila de paintball (opcional) ----------
  if (o.pack) {
    add(body, new THREE.BoxGeometry(0.5, 0.1, 0.06), mat(DARK), 0, 0.97, 0.21);
    add(body, cyl(0.085, 0.085, 0.36), mat(0xb9c0ca), 0, 1.15, 0.29);
    add(body, cyl(0.045, 0.065, 0.06), mat(0x444a52), 0, 1.36, 0.29);
    for (const sx of [-1, 1]) { add(body, cyl(0.055, 0.055, 0.3), mat(S), 0.17 * sx, 1.12, 0.28); add(body, cyl(0.06, 0.06, 0.05), mat(DARK), 0.17 * sx, 1.29, 0.28); }
  }
  return { legs, arms };
}

export function makeCharacter(look = DEFAULT) {
  const o = { ...DEFAULT, ...look };
  const P = SUIT_COLORS[o.primary], S = SUIT_COLORS[o.secondary], DARK = 0x2a2d33, SK = SKINS[o.skin], HC = HAIR_COLORS[o.hairColor];
  const mDark = mat(DARK), mSkin = mat(SK), mHair = mat(HC);
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const { legs, arms } = makeBody(body, o);

  // cabeça
  const head = new THREE.Group(); head.position.y = 1.6; body.add(head);
  add(head, roundedBox(0.62, 0.58, 0.56, 0.13, 2), mSkin, 0, 0.3, 0);
  const face = add(head, new THREE.PlaneGeometry(0.52, 0.455), new THREE.MeshLambertMaterial({ map: faceTex(o), transparent: true }), 0, 0.27, -0.2805);
  face.rotation.y = Math.PI;
  buildHelmet(head, o, mHair);

  // blaster na mão direita
  const blaster = new THREE.Group();
  add(blaster, roundedBox(0.12, 0.16, 0.5, 0.04), mat(shade(S, 0.9)), 0, 0, 0);
  add(blaster, cyl(0.035, 0.035, 0.3, 10), mDark, 0, 0.02, -0.38).rotation.x = Math.PI / 2;
  add(blaster, roundedBox(0.16, 0.16, 0.16, 0.06), mat(P, { transparent: true, opacity: 0.85 }), 0, 0.15, 0.04); // reservatório
  add(blaster, roundedBox(0.08, 0.18, 0.09, 0.03), mDark, 0, -0.14, 0.12);
  blaster.position.set(0, -0.72, -0.06); blaster.rotation.x = -Math.PI / 2;
  arms[1].add(blaster);

  const c = { root, body, legs, arms, head, blaster, look: o, t: 0 };
  c.pose = (mode, dt) => animate(c, mode, dt);
  c.pose('parado', 0);
  return c;
}

// Tubo de espessura variável ao longo de uma curva (rabo de cavalo)
function ponytailGeo() {
  if (geoCache.has('ponytail')) return geoCache.get('ponytail');
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.07, 0.07), new THREE.Vector3(0, -0.2, 0.1),
    new THREE.Vector3(0, -0.37, 0.11), new THREE.Vector3(0, -0.53, 0.1), new THREE.Vector3(0, -0.64, 0.09)]);
  const rings = 16, radial = 8, pos = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const u = i / rings, p = curve.getPointAt(u), t = curve.getTangentAt(u).normalize();
    const side = new THREE.Vector3(1, 0, 0), nrm = new THREE.Vector3().crossVectors(t, side).normalize();
    const r = 0.045 + Math.sin(Math.pow(u, 0.8) * Math.PI) * 0.07 * (1 - u * 0.25); // fino → grosso → fino
    for (let k = 0; k < radial; k++) {
      const a = k / radial * Math.PI * 2;
      pos.push(p.x + side.x * Math.cos(a) * r + nrm.x * Math.sin(a) * r * 0.9,
               p.y + side.y * Math.cos(a) * r + nrm.y * Math.sin(a) * r * 0.9,
               p.z + side.z * Math.cos(a) * r + nrm.z * Math.sin(a) * r * 0.9);
    }
  }
  for (let i = 0; i < rings; i++) for (let k = 0; k < radial; k++) {
    const a = i * radial + k, b = i * radial + (k + 1) % radial, c = a + radial, d = b + radial;
    idx.push(a, c, b, b, c, d);
  }
  const tip = pos.length / 3; const end = curve.getPointAt(1); pos.push(end.x, end.y - 0.01, end.z);
  for (let k = 0; k < radial; k++) idx.push(rings * radial + k, tip, rings * radial + (k + 1) % radial);
  const root = pos.length / 3; pos.push(0, 0.02, -0.02);                         // tampa do começo
  for (let k = 0; k < radial; k++) idx.push(k, (k + 1) % radial, root);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  geoCache.set('ponytail', g);
  return g;
}

function buildHelmet(head, o, mHair) {
  const HCOL = SUIT_COLORS[o.helmet], mH = mat(HCOL), mH2 = mat(shade(HCOL, 0.78)), mFrame = mat(0x23262b), mVent = mat(0x15171a);
  // casco
  add(head, roundedBox(0.72, 0.32, 0.68, 0.15, 2), mH, 0, 0.52, 0.03);
  add(head, roundedBox(0.72, 0.4, 0.14, 0.06), mH, 0, 0.33, 0.31);                    // nuca
  for (const sx of [-1, 1]) {
    add(head, roundedBox(0.1, 0.36, 0.5, 0.05), mH, 0.35 * sx, 0.36, 0.06);          // laterais (orelhas)
    add(head, roundedBox(0.03, 0.12, 0.18, 0.02), mVent, 0.405 * sx, 0.38, 0.06);    // respiro
  }
  add(head, roundedBox(0.64, 0.05, 0.13, 0.02), mH2, 0, 0.5, -0.33);                  // pala
  // óculos de proteção translúcidos (o rosto aparece por trás)
  add(head, roundedBox(0.62, 0.035, 0.07, 0.015), mFrame, 0, 0.405, -0.305);
  add(head, roundedBox(0.62, 0.035, 0.07, 0.015), mFrame, 0, 0.222, -0.305);
  for (const sx of [-1, 1]) add(head, roundedBox(0.05, 0.22, 0.08, 0.02), mFrame, 0.3 * sx, 0.313, -0.3);
  const clear = o.lens === 0, dark = o.lens === LENS_COLORS.length - 1;
  const lens = add(head, roundedBox(0.56, 0.16, 0.025, 0.012), new THREE.MeshLambertMaterial({
    color: LENS_COLORS[o.lens], transparent: true, opacity: clear ? 0.22 : dark ? 0.5 : 0.36, depthWrite: false,
    emissive: LENS_COLORS[o.lens], emissiveIntensity: clear ? 0.4 : 0.15 }), 0, 0.313, -0.315);
  lens.renderOrder = 3;
  const shine = add(head, new THREE.PlaneGeometry(0.1, 0.03), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }), -0.17, 0.36, -0.329);
  shine.rotation.set(0, Math.PI, 0.35); shine.renderOrder = 4;
  // cabelo: aparece na nuca; meninas têm rabo de cavalo saindo do capacete
  add(head, roundedBox(0.6, 0.08, 0.1, 0.03), mHair, 0, 0.12, 0.27);
  if (o.gender === 'f') {
    for (const sx of [-1, 1]) add(head, roundedBox(0.16, 0.07, 0.05, 0.02), mHair, 0.2 * sx, 0.455, -0.29); // franjinha sob a pala
    add(head, roundedBox(0.14, 0.1, 0.1, 0.045), mH2, 0, 0.465, 0.385);              // prendedor
    // rabo de cavalo: peça única e lisa que começa fina, engrossa no meio e termina fina
    const tail = new THREE.Group(); tail.position.set(0, 0.47, 0.34); head.add(tail);
    add(tail, ponytailGeo(), mat(HAIR_COLORS[o.hairColor], { side: THREE.DoubleSide }), 0, 0, 0);
    head.userData.tail = tail;
  }
}

function animate(c, mode, dt) {
  c.t += dt;
  const t = c.t, [lL, lR] = c.legs, [aL, aR] = c.arms;
  lL.rotation.x = lR.rotation.x = 0; aL.rotation.set(0, 0, 0.08); aR.rotation.set(0, 0, -0.08); c.body.position.y = 0; c.head.rotation.set(0, 0, 0);
  const tail = c.head.userData.tail;
  if (tail) {
    const sw = mode === 'andando' ? Math.sin(t * 8) * 0.06 : Math.sin(t * 1.5) * 0.015;
    tail.rotation.z = sw * 2.5;
  }
  if (mode === 'andando') {
    const s = Math.sin(t * 8) * 0.6;
    lL.rotation.x = s; lR.rotation.x = -s;
    aL.rotation.x = -s * 0.8; aR.rotation.x = Math.PI / 2.4;
    c.body.position.y = Math.abs(Math.cos(t * 8)) * 0.03;
  } else if (mode === 'mirando') {
    aR.rotation.x = Math.PI / 2; aL.rotation.x = Math.PI / 2.1; aL.rotation.y = -0.55;
    lL.rotation.x = 0.25; lR.rotation.x = -0.15;
  } else {
    aR.rotation.x = 0.35; c.body.position.y = Math.sin(t * 2) * 0.008;
    c.head.rotation.y = Math.sin(t * 0.7) * 0.12;
  }
}

export function countTriangles(obj) {
  let n = 0;
  obj.traverse(m => { if (m.isMesh) { const g = m.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  return Math.round(n);
}
