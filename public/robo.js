// AUEBA — Robô de Treino (Etapa 10): boneco de blocos cinza com faixas amarelas de "área de treino",
// um alvo no peito, visor de olho único, antena e blaster de espuma. Desenho próprio, sem marcas.
// makeRobo() → { root, body, legs, arms, head, gunHolder, pose(pitch, andando, dt, caido) }
// makeDesmonte(scene, x, y, z) → efeito { update(dt), done }: o robô se desmonta em blocos que encolhem.
import * as THREE from './vendor/three.module.js';

const mats = new Map();
function mat(cor, opts = {}) {
  const k = cor + JSON.stringify(opts);
  if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial({ color: cor, ...opts }));
  return mats.get(k);
}
let texPeito = null, texFaixa = null;
function canvasTex(w, h, desenhar) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  desenhar(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
  return t;
}
// Frente do tronco: chapa cinza, faixas amarelas e pretas no alto e um alvo vermelho e branco
function peito() {
  return texPeito ??= canvasTex(64, 64, (g) => {
    g.fillStyle = '#9aa3ad'; g.fillRect(0, 0, 64, 64);
    for (let x = -64; x < 64; x += 10) { g.fillStyle = '#f5c518'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 5, 0); g.lineTo(x + 15, 10); g.lineTo(x + 10, 10); g.fill(); }
    g.fillStyle = '#1f2328'; g.fillRect(0, 10, 64, 2);
    for (const [r, c] of [[19, '#e11d48'], [14, '#f8fafc'], [9, '#e11d48'], [4, '#f8fafc']]) { g.fillStyle = c; g.beginPath(); g.arc(32, 38, r, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#6b7280'; for (const [x, y] of [[5, 16], [57, 16], [5, 58], [57, 58]]) { g.beginPath(); g.arc(x, y, 2, 0, Math.PI * 2); g.fill(); }
  });
}
function faixa() {
  return texFaixa ??= canvasTex(32, 32, (g) => {
    g.fillStyle = '#1f2328'; g.fillRect(0, 0, 32, 32);
    for (let x = -32; x < 32; x += 8) { g.fillStyle = '#f5c518'; g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 4, 32); g.lineTo(x + 36, 0); g.lineTo(x + 32, 0); g.fill(); }
  });
}
const caixa = (pai, w, h, d, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); m.position.set(x, y, z); pai.add(m); return m;
};

export function makeRobo() {
  const CINZA = mat(0x9aa3ad), ESCURO = mat(0x3b4048), JUNTA = mat(0x23272d);
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  // pernas (pivô no quadril), com pé escuro
  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(0.17 * sx, 0.8, 0); body.add(leg);
    caixa(leg, 0.26, 0.62, 0.28, CINZA, 0, -0.33, 0);
    caixa(leg, 0.3, 0.16, 0.38, ESCURO, 0, -0.72, -0.04);
    caixa(leg, 0.2, 0.1, 0.2, JUNTA, 0, -0.02, 0);
    legs.push(leg);
  }
  // quadril e tronco (frente = -z, como os personagens)
  caixa(body, 0.6, 0.14, 0.32, JUNTA, 0, 0.84, 0);
  const lados = mat(0x8a929c);
  const tronco = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.66, 0.38),
    [lados, lados, CINZA, CINZA, new THREE.MeshLambertMaterial({ map: faixa() }), new THREE.MeshLambertMaterial({ map: peito() })]);
  tronco.position.y = 1.24; body.add(tronco);
  // braços (pivô no ombro)
  const arms = [];
  for (const sx of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(0.47 * sx, 1.5, 0); arm.rotation.order = 'YXZ'; body.add(arm);
    caixa(arm, 0.22, 0.22, 0.22, JUNTA, 0, 0, 0);
    caixa(arm, 0.2, 0.56, 0.2, CINZA, 0, -0.34, 0);
    caixa(arm, 0.24, 0.16, 0.24, ESCURO, 0, -0.68, 0);
    arms.push(arm);
  }
  // cabeça: caixa com visor de olho único (ciano, sempre aceso) e antena com bolinha amarela
  const head = new THREE.Group(); head.position.y = 1.6; body.add(head);
  caixa(head, 0.1, 0.08, 0.1, JUNTA, 0, 0.02, 0);
  caixa(head, 0.5, 0.42, 0.46, CINZA, 0, 0.27, 0);
  caixa(head, 0.42, 0.12, 0.04, new THREE.MeshBasicMaterial({ color: 0x22d3ee }), 0, 0.3, -0.235);
  caixa(head, 0.46, 0.04, 0.47, mat(0xf5c518), 0, 0.46, 0);
  caixa(head, 0.04, 0.22, 0.04, JUNTA, 0.14, 0.58, 0.05);
  const bola = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0xfacc15)); bola.position.set(0.14, 0.71, 0.05); head.add(bola);
  // blaster de espuma na mão direita (o jogo troca pelo blaster de verdade)
  const gunHolder = new THREE.Group(); gunHolder.position.set(0, -0.7, -0.06); gunHolder.rotation.x = -Math.PI / 2; arms[1].add(gunHolder);
  caixa(gunHolder, 0.11, 0.14, 0.42, mat(0xff7a00), 0, 0, -0.1);
  caixa(gunHolder, 0.06, 0.06, 0.22, mat(0x2f6fe0), 0, 0.02, -0.4);

  const r = { root, body, legs, arms, head, gunHolder, passo: 0 };
  r.pose = (pitch = 0, andando = false, dt = 0, caido = false) => {
    r.passo += dt * (andando ? 9 : 0);
    const sw = andando ? Math.sin(r.passo) * 0.5 : 0;
    legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
    arms[1].rotation.set(Math.PI / 2 + pitch, 0, 0);
    arms[0].rotation.set(andando ? -sw * 0.6 : 0, 0, 0.08);
    head.rotation.set(pitch * 0.4, 0, 0);
    if (caido) { body.rotation.x = -Math.PI / 2; body.position.y = 0.25; } else { body.rotation.x = 0; body.position.y = 0; }
  };
  r.pose();
  return r;
}

// Robô derrubado: 8 blocos (cinza, amarelo e o alvo) se espalham um pouco e encolhem em 0,7 s.
// Pequeno e rápido, sem flash e sem mexer a câmera (cinetose).
export function makeDesmonte(scene, x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
  const cores = [0x9aa3ad, 0x9aa3ad, 0x3b4048, 0xf5c518, 0xe11d48, 0x9aa3ad, 0x22d3ee, 0x8a929c];
  const blocos = cores.map((c, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), mat(c));
    m.position.set((Math.random() - 0.5) * 0.4, 0.3 + (i / cores.length) * 1.4, (Math.random() - 0.5) * 0.4);
    m.userData.v = new THREE.Vector3((Math.random() - 0.5) * 2.4, 1 + Math.random() * 1.6, (Math.random() - 0.5) * 2.4);
    g.add(m); return m;
  });
  let t = 0;
  return {
    done: false,
    update(dt) {
      t += dt;
      for (const b of blocos) {
        b.userData.v.y -= 9 * dt;
        b.position.addScaledVector(b.userData.v, dt);
        if (b.position.y < 0.1) { b.position.y = 0.1; b.userData.v.set(0, 0, 0); }
        b.rotation.x += dt * 4; b.rotation.z += dt * 3;
        b.scale.setScalar(Math.max(0.01, 1 - t / 0.7));
      }
      if (t >= 0.7) { scene.remove(g); this.done = true; }
    },
  };
}
