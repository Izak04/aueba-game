// Bilus: alienígenas de blocos de gosma colorida (inimigos do modo cooperativo).
// Leves (poucas caixas), com animações de gelatina e desintegração em pixels.
import * as THREE from './vendor/three.module.js';

export const BILUS_TYPES = [
  { id: 'bilus', name: 'Bilus Peidorreiro', desc: 'O soldado comum da invasão, também conhecido como Peidorreiro. Anda em grupos com a Pumzooka: atira bolas de pum de gosma que viram uma nuvem verde, que fica no ar por uns segundos e tira vida de quem passa por ela.',
    color: 0x7cd02f, size: 1.0, eyes: 2, antennas: 1, hp: 40, speed: 'média', attack: 'Pum de gosma (8 por segundo na nuvem)', points: 1, weapon: 'pum' },
  { id: 'bilinho', name: 'Bilinho', desc: 'Pequeno e muito rápido. Chega em bando com o blaster de coração e atira corações de gosma grudentos: quem é atingido fica mais lento por um instante.',
    color: 0xec4899, size: 0.55, eyes: 1, antennas: 2, hp: 15, speed: 'muito rápida', attack: 'Coração gosmento (6 + deixa lento)', points: 1, weapon: 'coracao' },
  { id: 'cuspidor', name: 'Bilus Cuspidor', desc: 'Fica de longe com um lança-gosma de dois canos e também cospe pelo bico. A poça deixa quem pisa mais lento.',
    color: 0xff9f1a, size: 0.95, eyes: 2, antennas: 1, spout: true, hp: 35, speed: 'lenta', attack: 'Gosma à distância (12)', points: 2, weapon: 'cuspe' },
  { id: 'bilao', name: 'Bilão', desc: 'O chefão. Lento, enorme e resistente, carrega um canhão de gosma: a bolona explode no chão numa onda que atinge todo mundo em volta. Ao ser desintegrado, se divide em 3 Bilinhos.',
    color: 0x8b5cf6, size: 1.9, eyes: 3, antennas: 0, crown: true, hp: 250, speed: 'lenta', attack: 'Canhão de gosma em área (25)', points: 5, weapon: 'pisao' },
];
export const BILUS_COLORS = [0x7cd02f, 0xec4899, 0xff9f1a, 0x8b5cf6, 0x22d3ee, 0xfacc15, 0xef4444, 0x3b82f6];

const shade = (c, f) => { const m = v => Math.max(0, Math.min(255, Math.round(v * f))); return (m((c >> 16) & 255) << 16) | (m((c >> 8) & 255) << 8) | m(c & 255); };
const geoCache = new Map();
function rbox(w, h, d, r) {
  const key = [w, h, d, r].join('|');
  if (geoCache.has(key)) return geoCache.get(key);
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2), p = g.attributes.position, n = g.attributes.normal;
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
    const dir = v.clone().sub(c);
    if (dir.lengthSq() > 1e-12) { dir.normalize(); p.setXYZ(i, c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r); n.setXYZ(i, dir.x, dir.y, dir.z); }
  }
  geoCache.set(key, g);
  return g;
}
const add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };

// Cria um Bilus: corpo de gosma, 4 perninhas, 2 bracinhos e uma arminha de gosma.
// Retorna { root, update(dt, mode), hit(), attack(scene), disintegrate(scene) }
export function makeBilus(typeId = 'bilus', color = null) {
  const T = BILUS_TYPES.find(t => t.id === typeId) || BILUS_TYPES[0];
  const C = color ?? T.color, S = T.size;
  const root = new THREE.Group();
  const LEG = 0.24 * S;                                       // altura das perninhas
  const jelly = new THREE.Group(); jelly.position.y = LEG; root.add(jelly);
  const body = new THREE.Group(); jelly.add(body);

  const gooMat = new THREE.MeshPhongMaterial({ color: C, transparent: true, opacity: 0.78, shininess: 90, specular: 0xffffff, emissive: C, emissiveIntensity: 0.12, depthWrite: false });
  const coreMat = new THREE.MeshLambertMaterial({ color: shade(C, 0.45) });
  const limbMat = new THREE.MeshLambertMaterial({ color: shade(C, 0.72) });
  const H = 0.9 * S, W = 1.0 * S;
  const goo = add(body, rbox(W, H, W, 0.16 * S), gooMat, 0, H / 2, 0); goo.renderOrder = 2;
  add(body, rbox(W * 0.52, H * 0.5, W * 0.52, 0.08 * S), coreMat, 0, H * 0.42, 0.04 * S);
  for (const [x, y, z] of [[-0.25, 0.25, 0.2], [0.28, 0.62, -0.1], [0.12, 0.2, -0.28]]) add(body, rbox(0.12 * S, 0.12 * S, 0.12 * S, 0.03 * S), coreMat, x * S, y * S, z * S);

  // 4 perninhas (pivô em cima), nos cantos de baixo do corpo
  const legs = [];
  for (const [x, z] of [[-0.3, -0.28], [0.3, -0.28], [-0.3, 0.28], [0.3, 0.28]]) {
    const leg = new THREE.Group(); leg.position.set(x * S, LEG, z * S); root.add(leg);
    add(leg, rbox(0.17 * S, LEG + 0.05 * S, 0.17 * S, 0.06 * S), limbMat, 0, -LEG / 2, 0);
    add(leg, rbox(0.22 * S, 0.08 * S, 0.26 * S, 0.035 * S), coreMat, 0, -LEG + 0.04 * S, -0.03 * S); // pezinho
    legs.push(leg);
  }

  // olhos (frente = -z)
  const eyes = [];
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff }), black = new THREE.MeshBasicMaterial({ color: 0x14121a }), shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyeSpots = T.eyes === 1 ? [[0, 0.62, 0.34]] : T.eyes === 3 ? [[-0.27, 0.6, 0.2], [0.27, 0.6, 0.2], [0, 0.8, 0.15]] : [[-0.22, 0.6, 0.24], [0.22, 0.6, 0.24]];
  for (const [x, y, sz] of eyeSpots) {
    const e = new THREE.Group(); e.position.set(x * S, y * S, -W / 2 - 0.01 * S); body.add(e);
    add(e, rbox(sz * S, sz * S * 1.1, 0.08 * S, 0.035 * S), white);
    add(e, rbox(sz * S * 0.5, sz * S * 0.6, 0.04 * S, 0.02 * S), black, 0, -0.01 * S, -0.05 * S);
    add(e, new THREE.BoxGeometry(sz * S * 0.16, sz * S * 0.16, 0.02 * S), shine, -sz * S * 0.12, sz * S * 0.14, -0.075 * S);
    eyes.push(e);
  }
  const mouth = new THREE.Group(); mouth.position.set(0, H * 0.3, -W / 2 - 0.02 * S); body.add(mouth);
  add(mouth, rbox(0.34 * S, 0.08 * S, 0.04 * S, 0.02 * S), black);
  for (const x of [-0.1, 0.06]) add(mouth, new THREE.BoxGeometry(0.06 * S, 0.06 * S, 0.02 * S), white, x * S, -0.01 * S, -0.025 * S);
  if (T.spout) {
    const spMat = new THREE.MeshLambertMaterial({ color: shade(C, 0.7) });
    const sp = add(body, new THREE.CylinderGeometry(0.13 * S, 0.15 * S, 0.2 * S, 10), spMat, 0, H * 0.3, -W / 2 - 0.07 * S);
    sp.rotation.x = -Math.PI / 2;
    const hole = add(body, new THREE.CylinderGeometry(0.075 * S, 0.075 * S, 0.02 * S, 10), black, 0, H * 0.3, -W / 2 - 0.175 * S);
    hole.rotation.x = -Math.PI / 2; mouth.visible = false;
  }
  const antennas = [];
  const glow = new THREE.MeshBasicMaterial({ color: shade(C, 1.45) });
  for (const x of (T.antennas === 2 ? [-0.2, 0.2] : T.antennas === 1 ? [0] : [])) {
    const a = new THREE.Group(); a.position.set(x * S, H - 0.02 * S, 0); body.add(a);
    add(a, new THREE.BoxGeometry(0.05 * S, 0.3 * S, 0.05 * S), coreMat, 0, 0.15 * S, 0);
    add(a, rbox(0.14 * S, 0.14 * S, 0.14 * S, 0.05 * S), glow, 0, 0.34 * S, 0);
    antennas.push(a);
  }
  if (T.crown) for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const sp = add(body, new THREE.ConeGeometry(0.1 * S, 0.28 * S, 4), new THREE.MeshLambertMaterial({ color: shade(C, 0.55) }), Math.cos(a) * 0.28 * S, H + 0.1 * S, Math.sin(a) * 0.28 * S);
    sp.rotation.y = Math.PI / 4;
  }

  // 2 bracinhos (pivô no ombro). O direito segura a arminha apontada para a frente.
  const arms = [];
  for (const sx of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(sx * (W / 2 + 0.05 * S), H * 0.5, 0); arm.rotation.order = 'YXZ'; body.add(arm);
    add(arm, rbox(0.15 * S, 0.34 * S, 0.15 * S, 0.06 * S), limbMat, 0, -0.15 * S, 0);
    add(arm, rbox(0.19 * S, 0.17 * S, 0.19 * S, 0.08 * S), coreMat, 0, -0.33 * S, 0);   // mãozinha
    arms.push(arm);
  }
  const gun = makeGooGun(T.weapon, C);
  gun.scale.setScalar(Math.max(0.75, S));
  gun.position.set(0, -0.36 * S, -0.05 * S); gun.rotation.x = -Math.PI / 2;    // na mão, cano para a frente quando o braço aponta
  arms[1].add(gun);
  if (T.weapon === 'pisao') { // Bilão segura o canhão com as duas mãos
    gun.position.set(-0.25 * S, -0.36 * S, -0.05 * S);
  }

  const b = { root, type: T, color: C, t: Math.random() * 10, flash: 0, dead: false, gooMat, recoil: 0 };
  b.update = (dt, mode = 'parado') => {
    if (b.dead) return;
    b.t += dt;
    const t = b.t;
    let sy = 1, y = 0, lean = 0;
    const [lf, rf, lb, rb] = legs;
    for (const l of legs) l.rotation.x = 0;
    // braços: o direito aponta a arma; o esquerdo balança (no Bilão, ajuda a segurar)
    arms[1].rotation.set(Math.PI / 2 - b.recoil * 0.5, 0, 0);
    arms[0].rotation.set(T.weapon === 'pisao' ? Math.PI / 2 : Math.sin(t * 2) * 0.2, T.weapon === 'pisao' ? 0.5 : 0, 0);
    if (mode === 'andando') {
      const speed = T.id === 'bilinho' ? 14 : T.id === 'bilao' ? 4.5 : 8;
      const sw = Math.sin(t * speed) * 0.55;
      lf.rotation.x = sw; rb.rotation.x = sw; rf.rotation.x = -sw; lb.rotation.x = -sw; // passo em diagonal
      y = Math.abs(Math.cos(t * speed)) * 0.05 * S;
      sy = 1 + Math.cos(t * speed * 2) * 0.04;
      if (T.weapon !== 'pisao') arms[0].rotation.x = -sw * 0.8;
    } else if (mode === 'atacando') {
      lean = -b.recoil * 0.25;
      sy = 1 - b.recoil * 0.08;
    } else {
      sy = 1 + Math.sin(t * 3) * 0.04;
    }
    b.recoil = Math.max(0, b.recoil - dt * 4);
    jelly.position.y = LEG + y;
    jelly.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
    body.rotation.x = lean;
    const blink = (t % 3.2) < 0.12 ? 0.15 : 1;
    for (const e of eyes) e.scale.y = blink;
    for (const [i, a] of antennas.entries()) a.rotation.z = Math.sin(t * 4 + i) * 0.25;
    if (gun.userData.pulse) gun.userData.pulse.scale.setScalar(1 + Math.max(0, Math.sin(t * 6)) * 0.12);
    if (b.flash > 0) { b.flash -= dt; gooMat.emissive.setHex(0xffffff); gooMat.emissiveIntensity = Math.max(0, b.flash) * 4; }
    else { gooMat.emissive.setHex(C); gooMat.emissiveIntensity = 0.12; }
  };
  b.hit = () => { b.flash = 0.15; };
  // Ataque: dispara pela boca da arminha
  b.attack = (scene) => {
    if (b.dead) return null;
    b.recoil = 1;
    root.updateMatrixWorld(true);
    const muzzle = new THREE.Vector3(); gun.userData.muzzle.getWorldPosition(muzzle);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
    if (T.weapon === 'pum') return makeProjectile(scene, muzzle, fwd, makeFartBall(), 7, (p) => makeFartCloud(scene, p, fwd));
    if (T.weapon === 'coracao') return makeProjectile(scene, muzzle, fwd, makeHeartMesh(shade(C, 1.2), 0.42), 8);
    if (T.weapon === 'cuspe') return makeProjectile(scene, muzzle, fwd, makeGooBall(C, 0.3), 9);
    if (T.weapon === 'pisao') return makeProjectile(scene, muzzle, fwd, makeGooBall(C, 0.55), 6, (p) => makeShockwave(scene, p, C));
    return null;
  };
  b.disintegrate = (scene) => {
    if (b.dead) return null;
    b.dead = true; root.visible = false;
    root.updateMatrixWorld();
    const origin = new THREE.Vector3(); root.getWorldPosition(origin);
    return makePixelBurst(scene, origin.add(new THREE.Vector3(0, LEG + H * 0.5, 0)), C, S);
  };
  b.update(0);
  return b;
}

// Arminhas de gosma (cano para -z; userData.muzzle = ponta)
function makeGooGun(kind, C) {
  const g = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2733 }), metal = new THREE.MeshLambertMaterial({ color: 0x9aa3b2 });
  const glass = (c) => new THREE.MeshPhongMaterial({ color: c, transparent: true, opacity: 0.8, shininess: 100, emissive: c, emissiveIntensity: 0.35 });
  const muzzle = new THREE.Object3D(); g.add(muzzle); g.userData.muzzle = muzzle;
  if (kind === 'pum') {           // "Pumzooka": tanque de gás verde + funil
    add(g, rbox(0.14, 0.14, 0.42, 0.04), dark, 0, 0, 0);
    const tank = add(g, rbox(0.26, 0.26, 0.26, 0.12), glass(0x8fdc4a), 0, 0.17, 0.06); g.userData.pulse = tank;
    add(g, new THREE.BoxGeometry(0.04, 0.1, 0.04), metal, 0, 0.33, 0.06);
    const fun = add(g, new THREE.CylinderGeometry(0.13, 0.05, 0.16, 10), metal, 0, 0, -0.28); fun.rotation.x = -Math.PI / 2;
    muzzle.position.set(0, 0, -0.38);
  } else if (kind === 'coracao') { // Blaster de coração rosa
    add(g, rbox(0.12, 0.13, 0.36, 0.05), new THREE.MeshLambertMaterial({ color: 0xfbcfe8 }), 0, 0, 0);
    const h = makeHeartMesh(shade(C, 1.15), 0.26); h.position.set(0, 0.16, 0.02); g.add(h); g.userData.pulse = h;
    const b = add(g, new THREE.CylinderGeometry(0.05, 0.07, 0.14, 8), new THREE.MeshLambertMaterial({ color: 0xec4899 }), 0, 0, -0.24); b.rotation.x = -Math.PI / 2;
    muzzle.position.set(0, 0, -0.32);
  } else if (kind === 'cuspe') {   // Lança-gosma de dois canos
    add(g, rbox(0.16, 0.14, 0.4, 0.04), dark, 0, 0, 0);
    for (const x of [-0.045, 0.045]) { const c = add(g, new THREE.CylinderGeometry(0.04, 0.04, 0.22, 8), metal, x, 0.01, -0.28); c.rotation.x = -Math.PI / 2; }
    const tank = add(g, rbox(0.12, 0.22, 0.12, 0.05), glass(C), 0, 0.15, 0.08); g.userData.pulse = tank;
    muzzle.position.set(0, 0, -0.4);
  } else {                         // Bilão: canhão de gosma
    const c = add(g, new THREE.CylinderGeometry(0.15, 0.17, 0.75, 12), dark, 0, 0, -0.05); c.rotation.x = -Math.PI / 2;
    const ring = add(g, new THREE.CylinderGeometry(0.19, 0.19, 0.08, 12), metal, 0, 0, -0.42); ring.rotation.x = -Math.PI / 2;
    const tank = add(g, rbox(0.3, 0.24, 0.3, 0.1), glass(C), 0, 0.2, 0.12); g.userData.pulse = tank;
    muzzle.position.set(0, 0, -0.5);
  }
  return g;
}

// Chuva de pixels (InstancedMesh: 1 objeto só, leve)
export function makePixelBurst(scene, pos, color, size = 1) {
  const N = Math.round(42 * Math.min(2, Math.max(0.6, size)));
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }), N);
  const parts = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  const palette = [color, shade(color, 1.4), shade(color, 0.6), 0xffffff];
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, up = 2 + Math.random() * 4;
    parts.push({ p: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6 * size, (Math.random() - 0.5) * 0.6 * size, (Math.random() - 0.5) * 0.6 * size)),
      v: new THREE.Vector3(Math.cos(a) * (1 + Math.random() * 3) * Math.sqrt(size), up * Math.sqrt(size), Math.sin(a) * (1 + Math.random() * 3) * Math.sqrt(size)),
      r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6), s: (0.07 + Math.random() * 0.09) * Math.sqrt(size) });
    mesh.setColorAt(i, col.setHex(palette[i % palette.length]));
  }
  scene.add(mesh);
  const fx = { mesh, t: 0, done: false };
  fx.update = (dt) => {
    if (fx.done) return;
    fx.t += dt;
    const life = 1.1, k = Math.max(0, 1 - fx.t / life);
    parts.forEach((pt, i) => {
      pt.v.y -= 9 * dt; pt.p.addScaledVector(pt.v, dt);
      if (pt.p.y < pt.s / 2) { pt.p.y = pt.s / 2; pt.v.y *= -0.3; pt.v.x *= 0.7; pt.v.z *= 0.7; }
      e.set(pt.r.x * fx.t, pt.r.y * fx.t, pt.r.z * fx.t); q.setFromEuler(e);
      const sc = pt.s * (0.3 + 0.7 * k);
      m.compose(pt.p, q, new THREE.Vector3(sc, sc, sc)); mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.material.opacity = Math.min(1, k * 2);
    if (fx.t >= life) { fx.done = true; scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); }
  };
  return fx;
}


// ---------- Armas dos Bilus ----------
// Coração de gosma feito de "pixels" (estilo blocos)
const HEART = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
export function makeHeartMesh(color, size = 0.4) {
  const g = new THREE.Group(), px = size / 7;
  const mat = new THREE.MeshPhongMaterial({ color, transparent: true, opacity: 0.85, shininess: 90, specular: 0xffffff, emissive: color, emissiveIntensity: 0.25 });
  const geo = new THREE.BoxGeometry(px, px, px * 1.6);
  HEART.forEach((row, y) => [...row].forEach((c, x) => { if (c === 'X') { const m = new THREE.Mesh(geo, mat); m.position.set((x - 3) * px, (2.5 - y) * px, 0); g.add(m); } }));
  const shine = new THREE.Mesh(new THREE.BoxGeometry(px, px, px * 1.7), new THREE.MeshBasicMaterial({ color: 0xffffff })); shine.position.set(-2 * px, 1.5 * px, 0); g.add(shine);
  return g;
}
export function makeGooBall(color, size = 0.3) {
  const m = new THREE.Mesh(rbox(size, size, size, size * 0.4), new THREE.MeshPhongMaterial({ color, transparent: true, opacity: 0.85, shininess: 90, emissive: color, emissiveIntensity: 0.2 }));
  const g = new THREE.Group(); g.add(m); return g;
}
// Projétil em arco (coração ou bola de gosma); some deixando respingos
export function makeFartBall() {
  const g = new THREE.Group();
  for (const [x, y, z, r] of [[0, 0, 0, 0.22], [0.12, 0.08, 0.05, 0.15], [-0.1, 0.06, -0.04, 0.14]]) {
    const m = new THREE.Mesh(rbox(r, r, r, r * 0.45), new THREE.MeshLambertMaterial({ color: 0x9be15d, transparent: true, opacity: 0.85 }));
    m.position.set(x, y, z); g.add(m);
  }
  return g;
}
function makeProjectile(scene, pos, dir, mesh, speed, onLand = null) {
  mesh.position.copy(pos); scene.add(mesh);
  const v = dir.clone().multiplyScalar(speed).add(new THREE.Vector3(0, 2.2, 0));
  const fx = { t: 0, done: false };
  fx.update = (dt) => {
    if (fx.done) return;
    fx.t += dt; v.y -= 7 * dt; mesh.position.addScaledVector(v, dt);
    mesh.rotation.y += dt * 5; mesh.rotation.z = Math.sin(fx.t * 10) * 0.2;
    if (mesh.position.y < 0.15 || fx.t > 2) {
      fx.done = true; scene.remove(mesh);
      const col = mesh.children[0].material.color.getHex();
      fx.next = onLand ? onLand(mesh.position.clone().setY(0.3)) : makePixelBurst(scene, mesh.position.clone().setY(0.2), col, 0.5);
    }
  };
  return fx;
}
// Pum de gosma: nuvem verde que cresce, flutua e some
export function makeFartCloud(scene, pos, back) {
  const g = new THREE.Group(); g.position.copy(pos); scene.add(g);
  const puffs = [];
  const cols = [0x9be15d, 0x7cd02f, 0xc6f07a, 0x6aa84f];
  for (let i = 0; i < 9; i++) {
    const s = 0.25 + Math.random() * 0.25;
    const m = new THREE.Mesh(rbox(s, s, s, s * 0.4), new THREE.MeshLambertMaterial({ color: cols[i % 4], transparent: true, opacity: 0.75, depthWrite: false }));
    g.add(m);
    puffs.push({ m, v: back.clone().multiplyScalar(0.8 + Math.random() * 1.2).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.3 + Math.random() * 0.6, (Math.random() - 0.5) * 1.2)), grow: 1.2 + Math.random(), spin: (Math.random() - 0.5) * 3, delay: i * 0.04 });
  }
  const fx = { t: 0, done: false };
  fx.update = (dt) => {
    if (fx.done) return;
    fx.t += dt;
    const life = 2.2;
    for (const p of puffs) {
      const tt = Math.max(0, fx.t - p.delay);
      p.m.position.addScaledVector(p.v, dt * Math.max(0.1, 1 - tt * 0.8));
      const sc = Math.min(1, tt * 6) * (1 + tt * p.grow);
      p.m.scale.setScalar(sc); p.m.rotation.y += p.spin * dt;
      p.m.material.opacity = 0.75 * Math.max(0, 1 - fx.t / life);
    }
    if (fx.t > life) { fx.done = true; scene.remove(g); }
  };
  return fx;
}
// Pisão do Bilão: anel que se espalha pelo chão
// chao: altura do chão (no visualizador é 0; no jogo, o chão do Guaréba City fica em y = 3)
export function makeShockwave(scene, pos, color, chao = 0) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.1, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.copy(pos).setY(chao + 0.05); scene.add(m);
  const fx = { t: 0, done: false };
  fx.update = (dt) => {
    if (fx.done) return;
    fx.t += dt; m.scale.setScalar(1 + fx.t * 5); m.material.opacity = 0.7 * Math.max(0, 1 - fx.t / 0.7);
    if (fx.t > 0.7) { fx.done = true; scene.remove(m); }
  };
  return fx;
}
