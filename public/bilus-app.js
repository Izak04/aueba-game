// Visualizador dos Bilus (protótipo para aprovação)
import * as THREE from './vendor/three.module.js';
import { makeBilus, BILUS_TYPES, BILUS_COLORS } from './bilus.js';
import { makeCharacter, DEFAULT } from './character.js';

const $ = id => document.getElementById(id);
const hex = n => '#' + n.toString(16).padStart(6, '0');
let typeId = 'bilus', color = null, mode = 'parado', horde = false, showSoldier = false;

const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
scene.add(new THREE.HemisphereLight(0xe9e0ff, 0x3a2a5a, 2.0));
const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(-3, 6, -4); scene.add(sun);
const rim = new THREE.DirectionalLight(0xa3e635, 0.9); rim.position.set(3, 2, 4); scene.add(rim);
// chão: calçada de blocos de Guaréba City
const fc = document.createElement('canvas'); fc.width = fc.height = 64;
{ const g = fc.getContext('2d'); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? '#8a8f99' : '#7b808a'; g.fillRect(x * 16, y * 16, 16, 16); g.fillStyle = '#ffffff10'; g.fillRect(x * 16, y * 16, 16, 2); } }
const ft = new THREE.CanvasTexture(fc); ft.magFilter = THREE.NearestFilter; ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(8, 8); ft.colorSpace = THREE.SRGBColorSpace;
const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.MeshLambertMaterial({ map: ft })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false });

let bils = [], soldier = null, effects = [], atkT = 0;
function spawn(id, c, x, z, rot = 0) {
  const b = makeBilus(id, c), holder = new THREE.Group();
  holder.add(b.root); holder.position.set(x, 0, z); b.root.rotation.y = rot;
  const sh = new THREE.Mesh(new THREE.CircleGeometry(0.55 * b.type.size, 20), shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.01; holder.add(sh);
  b.holder = holder; b.shadow = sh; scene.add(holder); bils.push(b); return b;
}
function rebuild() {
  for (const b of bils) scene.remove(b.holder);
  bils = [];
  if (soldier) { scene.remove(soldier.root); soldier = null; }
  if (horde) {
    spawn('bilao', null, 0, 1.2, 0);
    [[-2.1, 0.2, 'bilus'], [2.1, 0.3, 'bilus'], [-1.2, -1.2, 'bilinho'], [1.1, -1.4, 'bilinho'], [0, -1.9, 'bilinho'], [-3.2, 1.6, 'cuspidor'], [3.3, 1.5, 'cuspidor'], [-0.9, 2.9, 'bilus'], [1.2, 3.0, 'bilus']]
      .forEach(([x, z, id], i) => spawn(id, i % 3 === 2 ? BILUS_COLORS[(i * 3) % BILUS_COLORS.length] : null, x, -z, (Math.random() - 0.5) * 0.6));
  } else {
    spawn(typeId, color, showSoldier ? 0.75 : 0, 0, showSoldier ? 0.3 : 0);
    if (showSoldier) {
      const c = makeCharacter({ ...DEFAULT, primary: 0, secondary: 9, helmet: 0, pattern: 'camuflado' });
      c.root.scale.setScalar(0.8); c.root.position.set(-0.9, 0, 0); c.root.rotation.y = -0.35; scene.add(c.root); soldier = c;
    }
  }
}

let yaw = 0.35, dist = 5, drag = false, lx = 0;
canvas.addEventListener('pointerdown', e => { drag = true; lx = e.clientX; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (drag) { yaw -= (e.clientX - lx) * 0.01; lx = e.clientX; } });
canvas.addEventListener('pointerup', () => { drag = false; });
canvas.addEventListener('wheel', e => { e.preventDefault(); dist = Math.max(2.5, Math.min(16, dist + e.deltaY * 0.004)); }, { passive: false });

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  const T = BILUS_TYPES.find(t => t.id === typeId);
  const D = horde ? 11 : dist * (showSoldier ? 1.1 : Math.max(0.8, T.size));
  const ty = horde ? 0.9 : Math.max(0.6, T.size * 0.6);
  camera.position.set(Math.sin(yaw) * -D, ty + (horde ? 3.2 : 1.1), Math.cos(yaw) * -D);
  camera.lookAt(0, ty, horde ? -0.6 : 0);
  for (const b of bils) b.update(dt, horde ? 'atacando' : mode);
  if (soldier) soldier.pose('parado', dt);
  // no modo "atacando", cada Bilus usa a arma de tempos em tempos
  atkT -= dt;
  if (mode === 'atacando' && !horde && atkT <= 0) { atkT = 1.4; for (const b of bils) { const fx = b.attack(scene); if (fx) effects.push(fx); } }
  if (horde && atkT <= 0) { atkT = 0.7; const al = bils.filter(b => !b.dead); const b = al[Math.floor(Math.random() * al.length)]; if (b) { const fx = b.attack(scene); if (fx) effects.push(fx); } }
  for (const fx of effects) { fx.update(dt); if (fx.done && fx.next) { effects.push(fx.next); fx.next = null; } }
  effects = effects.filter(fx => !fx.done);
  renderer.render(scene, camera);
}

function ui() {
  const el = $('types'); el.innerHTML = '';
  for (const t of BILUS_TYPES) {
    const b = document.createElement('button'); b.className = 'type' + (t.id === typeId && !horde ? ' sel' : '');
    b.innerHTML = `<b><i style="background:${hex(t.color)}"></i></b><small></small>`;
    b.querySelector('b').append(t.name); b.querySelector('small').textContent = `${t.hp} de vida · ${t.points} pt`;
    b.onclick = () => { typeId = t.id; color = null; horde = false; $('horde').classList.remove('on'); ui(); rebuild(); };
    el.appendChild(b);
  }
  const T = BILUS_TYPES.find(t => t.id === typeId);
  $('tName').textContent = T.name; $('tDesc').textContent = T.desc;
  const darts = Math.ceil(T.hp / 12);
  $('stats').innerHTML = '';
  for (const [k, v] of [['Vida', `${T.hp} (≈ ${darts} dardo${darts > 1 ? 's' : ''} do Relâmpago)`], ['Velocidade', T.speed], ['Ataque', T.attack], ['Pontos no ranking', T.points], ['Tamanho', T.size > 1.2 ? 'gigante' : T.size < 0.8 ? 'pequeno' : 'normal']]) {
    const tr = document.createElement('tr'); const a = document.createElement('td'); a.textContent = k; const b2 = document.createElement('td'); b2.textContent = v; tr.append(a, b2); $('stats').appendChild(tr);
  }
  const cs = $('colors'); cs.innerHTML = '';
  BILUS_COLORS.forEach(c => { const s = document.createElement('button'); s.className = 'sw' + ((color ?? T.color) === c ? ' sel' : ''); s.style.background = hex(c); s.onclick = () => { color = c; horde = false; ui(); rebuild(); }; cs.appendChild(s); });
  const mv = $('moves'); mv.innerHTML = '';
  for (const [k, label] of [['parado', '🫧 Parado'], ['andando', '🚶 Andando'], ['atacando', '💨 Usar a arma']]) {
    const b = document.createElement('button'); b.className = 'ch' + (mode === k ? ' sel' : ''); b.textContent = label; b.onclick = () => { mode = k; atkT = 0.2; ui(); }; mv.appendChild(b);
  }
}
$('hit').onclick = () => { for (const b of bils) b.hit(); };
$('kill').onclick = () => {
  const alive = bils.filter(b => !b.dead);
  if (!alive.length) return;
  const targets = horde ? [alive[Math.floor(Math.random() * alive.length)]] : alive;
  for (const b of targets) { b.hit(); setTimeout(() => { const fx = b.disintegrate(scene); if (fx) effects.push(fx); b.shadow.visible = false; }, 120); }
  if (!horde) setTimeout(rebuild, 1700);
  else if (alive.length <= 1) setTimeout(rebuild, 1700);
};
$('horde').onclick = () => { horde = !horde; yaw = 0.35; $('horde').classList.toggle('on', horde); ui(); rebuild(); };
$('soldier').onclick = () => { showSoldier = !showSoldier; $('soldier').classList.toggle('on', showSoldier); horde = false; $('horde').classList.remove('on'); ui(); rebuild(); };

ui(); rebuild(); requestAnimationFrame(frame);
window.__bilus = { setType: (t) => { typeId = t; color = null; horde = false; ui(); rebuild(); }, setMode: m => { mode = m; }, setYaw: y => { yaw = y; }, kill: () => $('kill').onclick(), horde: () => $('horde').onclick(), soldier: () => $('soldier').onclick() };
