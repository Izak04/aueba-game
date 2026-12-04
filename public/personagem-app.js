// Criador de personagem (protótipo para aprovação do visual)
import * as THREE from './vendor/three.module.js';
import { makeCharacter, randomLook, encodeLook, decodeLook, drawFace, countTriangles, DEFAULT, LOOK_KEY,
  SKINS, HAIR_COLORS, SUIT_COLORS, LENS_COLORS, FACES, PATTERNS } from './character.js';

const $ = id => document.getElementById(id);
const hex = n => '#' + n.toString(16).padStart(6, '0');
let look = { ...DEFAULT };
const inGame = new URLSearchParams(location.search).has('jogo');
try {
  const h = location.hash.slice(1);
  if (h) look = decodeLook(h);
  else { const s = localStorage.getItem(LOOK_KEY); if (s) look = decodeLook(s); }
} catch { /* ignora */ }
let pose = 'parado', group = false, spin = true;
// Visual salvo na conta (Etapa 4): vale mais que o do navegador, a não ser que o endereço traga um (#código)
const VISUAL_RE = /^[mf](\.\d{1,3}){13}$/;
if (!location.hash.slice(1)) {
  try {
    const r = await fetch('/api/eu', { cache: 'no-store' });
    if (r.ok) { const eu = await r.json(); if (VISUAL_RE.test(eu.visual || '')) look = decodeLook(eu.visual); }
  } catch { /* sem conexão: fica o do navegador */ }
}
let salvarT = 0;
function salvarNaConta() {
  clearTimeout(salvarT);
  salvarT = setTimeout(() => fetch('/api/eu/visual', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visual: encodeLook(look) }) }).catch(() => {}), 600);
}

// ---------- Cena ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a94a6, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(-3, 5, -4); scene.add(sun);
const rim = new THREE.DirectionalLight(0xbfdcff, 0.8); rim.position.set(3, 2, 4); scene.add(rim);
// chão em blocos
const floorC = document.createElement('canvas'); floorC.width = floorC.height = 64;
{ const g = floorC.getContext('2d'); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? '#7cc95a' : '#6fbd4e'; g.fillRect(x * 16, y * 16, 16, 16); } }
const ft = new THREE.CanvasTexture(floorC); ft.magFilter = THREE.NearestFilter; ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(6, 6); ft.colorSpace = THREE.SRGBColorSpace;
const floor = new THREE.Mesh(new THREE.CircleGeometry(4.5, 48), new THREE.MeshLambertMaterial({ map: ft }));
floor.rotation.x = -Math.PI / 2; scene.add(floor);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });

let chars = [];
let yaw = Math.PI + 0.45, dist = 5.6, dragging = false, lastX = 0;
function rebuild() {
  for (const c of chars) scene.remove(c.holder);
  chars = [];
  const looks = group ? [look, ...Array.from({ length: 5 }, (_, i) => randomLook(i % 2 ? 'f' : 'm'))] : [look];
  looks.forEach((l, i) => {
    const c = makeCharacter(l), holder = new THREE.Group();
    holder.add(c.root);
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.01; holder.add(sh);
    if (group) { const k = i - (looks.length - 1) / 2; holder.position.set(k * 1.05, 0, Math.abs(k) * 0.3); }
    c.holder = holder; scene.add(holder); chars.push(c);
  });
  dist = group ? 12.5 : 5.6;
  $('tris').textContent = `${countTriangles(chars[0].root).toLocaleString('pt-BR')} triângulos por personagem`;
  try { history.replaceState(null, '', location.pathname + location.search + '#' + encodeLook(look)); } catch { /* ignora */ }
  try { localStorage.setItem(LOOK_KEY, encodeLook(look)); } catch { /* ignora */ }
  salvarNaConta();
}

canvas.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; spin = false; $('spin').classList.remove('on'); canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (!dragging) return; yaw -= (e.clientX - lastX) * 0.01; lastX = e.clientX; });
canvas.addEventListener('pointerup', () => { dragging = false; });
canvas.addEventListener('wheel', e => { e.preventDefault(); dist = Math.max(2.2, Math.min(12, dist + e.deltaY * 0.004)); }, { passive: false });

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  if (spin) yaw += dt * 0.35;
  const ty = group ? 1.05 : 1.15;
  camera.position.set(Math.sin(yaw) * dist, ty + 0.45, Math.cos(yaw) * dist);
  camera.lookAt(0, ty, 0);
  for (const c of chars) c.pose(pose, dt);
  renderer.render(scene, camera);
}

// ---------- Painel ----------
function swatches(el, colors, key, onPick) {
  el.innerHTML = '';
  colors.forEach((c, i) => {
    const b = document.createElement('button'); b.className = 'sw' + (look[key] === i ? ' sel' : ''); b.style.background = hex(c);
    b.title = hex(c); b.onclick = () => { look[key] = i; if (onPick) onPick(); update(); };
    el.appendChild(b);
  });
}
function choices(el, list, current, onPick) {
  el.innerHTML = '';
  for (const [val, label] of list) {
    const b = document.createElement('button'); b.className = 'ch' + (current === val ? ' sel' : ''); b.textContent = label;
    b.onclick = () => onPick(val); el.appendChild(b);
  }
}
function faceThumbs() {
  const el = $('faces'); el.innerHTML = '';
  FACES.forEach((name, i) => {
    const b = document.createElement('button'); b.className = 'face' + (look.face === i ? ' sel' : ''); b.title = name;
    const c = document.createElement('canvas'); c.width = 128; c.height = 112;
    const g = c.getContext('2d'); g.fillStyle = hex(SKINS[look.skin]); g.beginPath(); g.roundRect(4, 4, 120, 104, 22); g.fill();
    drawFace(g, 128, 112, { ...look, face: i });
    b.appendChild(c); const s = document.createElement('small'); s.textContent = name; b.appendChild(s);
    b.onclick = () => { look.face = i; update(); };
    el.appendChild(b);
  });
}
function update() {
  choices($('gender'), [['m', '👦 Menino'], ['f', '👧 Menina']], look.gender, v => {
    if (look.gender === v) return;
    look.gender = v; look.lashes = v === 'f'; look.blush = v === 'f'; update();
  });
  faceThumbs();
  choices($('details'), [['lashes', (look.lashes ? '✅' : '⬜') + ' Cílios'], ['blush', (look.blush ? '✅' : '⬜') + ' Bochechas'], ['freckles', (look.freckles ? '✅' : '⬜') + ' Sardas']], null,
    v => { look[v] = !look[v]; update(); });
  swatches($('skins'), SKINS, 'skin');
  swatches($('helmet'), SUIT_COLORS, 'helmet');
  swatches($('hairColors'), HAIR_COLORS, 'hairColor');
  swatches($('primary'), SUIT_COLORS, 'primary');
  swatches($('secondary'), SUIT_COLORS, 'secondary');
  choices($('pattern'), PATTERNS.map(p => [p.id, p.name]), look.pattern, v => { look.pattern = v; update(); });
  $('number').value = look.number;
  swatches($('lens'), LENS_COLORS, 'lens');
  [...$('lens').children].forEach((b, i) => { b.title = ['Transparente', 'Azul', 'Âmbar', 'Verde', 'Roxo', 'Fumê'][i]; if (i === 0) b.style.background = 'repeating-conic-gradient(#e6f4ff 0 25%, #b9c7d6 0 50%) 0 0/12px 12px'; });
  choices($('pack'), [[true, 'Com mochila de tubos'], [false, 'Sem mochila']], look.pack, v => { look.pack = v; update(); });
  choices($('pose'), [['parado', '🧍 Parado'], ['andando', '🚶 Andando'], ['mirando', '🎯 Mirando']], pose, v => { pose = v; update(); });
  rebuild();
}
$('number').oninput = () => { look.number = Math.max(0, Math.min(99, Number($('number').value) || 0)); rebuild(); };
$('random').onclick = () => { look = randomLook(); update(); };
$('group').onclick = () => { group = !group; if (group) { yaw = Math.PI + 0.12; spin = false; $('spin').classList.remove('on'); } $('group').classList.toggle('on', group); $('group').textContent = group ? '👤 Ver só o meu' : '👥 Ver um grupo'; rebuild(); };
$('spin').onclick = () => { spin = !spin; $('spin').classList.toggle('on', spin); };

if (inGame) {
  const b = document.createElement('a'); b.className = 'pill on'; b.href = '/jogar'; b.textContent = '✅ Usar este personagem e voltar';
  b.style.textDecoration = 'none'; $('random').parentNode.prepend(b);
}
update();
requestAnimationFrame(frame);
window.__char = { get look() { return look; }, set: l => { look = { ...look, ...l }; update(); }, setPose: p => { pose = p; }, setGroup: g => { group = g; rebuild(); }, setYaw: y => { yaw = y; spin = false; } };
