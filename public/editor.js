// Editor de mapas no estilo "modo criativo"
import * as THREE from './vendor/three.module.js';
import { VoxelWorld, generateTerrain, BLOCKS, PALETTE, SOLID, WATER, mapFromWorld, worldFromMap } from './shared/world.js';
import { PLAYER } from './shared/game-data.js';
import { ChunkRenderer, tileCss, addSurroundings, getAtlas } from './voxel-render.js';

const $ = id => document.getElementById(id);
// Sessão do painel vencida: volta para a tela de senha
const _fetch = window.fetch;
window.fetch = async (...a) => { const r = await _fetch(...a); if (r.status === 401) top.location.href = '/admin'; return r; };
const toastEl = $('toast');
let toastT = 0;
function toast(msg, color = '#16a34a') { toastEl.textContent = msg; toastEl.style.background = color; toastEl.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.style.opacity = 0; }, 2600); }

// ---------- Cena ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd3ff);
scene.fog = new THREE.Fog(0x8fd3ff, 160, 520);
const camera = new THREE.PerspectiveCamera(80, innerWidth / innerHeight, 0.05, 900);
camera.rotation.order = 'YXZ';
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
getAtlas();

let world = null, chunks = null, extras = [], currentId = null, dirtyMap = false;
const me = { x: 0, y: 30, z: 0, yaw: 0, pitch: -0.4, vy: 0, fly: true, onGround: false };

function clearScene() {
  if (chunks) chunks.dispose();
  for (const o of extras) scene.remove(o);
  extras = [];
}
async function loadWorld(w, name, id = null) {
  $('progress').classList.remove('hidden');
  clearScene();
  world = w; currentId = id; dirtyMap = false; undo.length = 0;
  $('mapName').value = name;
  const before = new Set(scene.children);
  addSurroundings(scene, world);
  for (const o of scene.children) if (!before.has(o)) extras.push(o);
  chunks = new ChunkRenderer(scene, world, { showMarkers: true });
  await chunks.buildAll(p => { $('progress').textContent = `Montando o mapa... ${Math.round(p * 100)}%`; });
  $('progress').classList.add('hidden');
  goCenter();
  updateStatus();
}
function goCenter() {
  if (!world) return;
  const ix = Math.floor(world.sx / 2), iz = Math.floor(world.sz / 2);
  const s = world.surface(ix, iz);
  me.x = 0.5; me.z = 0.5; me.y = Math.max(s, world.sea + 1) + 12; me.yaw = 0; me.pitch = -0.45; me.vy = 0;
}
function updateStatus() {
  $('status').textContent = world ? `${world.sx} × ${world.sz} blocos${dirtyMap ? ' · alterações não salvas' : ''}` : '';
}

// ---------- Barra de blocos ----------
const hotbar = [1, 2, 3, 8, 6, 11, 10, 40, 41];
let sel = 0;
function renderHotbar() {
  const el = $('hotbar'); el.innerHTML = '';
  hotbar.forEach((id, i) => {
    const d = document.createElement('div'); d.className = 'slot' + (i === sel ? ' sel' : '');
    d.innerHTML = `<i style="${tileCss(BLOCKS[id].tiles[2], 40)}"></i><b>${i + 1}</b>`;
    d.title = BLOCKS[id].name;
    d.onclick = () => { sel = i; renderHotbar(); };
    el.appendChild(d);
  });
  $('blockName').textContent = BLOCKS[hotbar[sel]].name;
}
function buildInventory() {
  const el = $('invBlocks'); el.innerHTML = '';
  for (const id of PALETTE) {
    const b = BLOCKS[id];
    const d = document.createElement('div'); d.className = 'bk';
    d.innerHTML = `<i style="${tileCss(b.tiles[2], 40)}"></i>`;
    d.appendChild(document.createTextNode(b.name));
    d.onclick = () => { hotbar[sel] = id; renderHotbar(); closeModal('inv'); };
    el.appendChild(d);
  }
}

// ---------- Modais ----------
const modals = ['gen', 'open', 'inv', 'helpBox'];
function openModal(id) { document.exitPointerLock?.(); $(id).classList.remove('hidden'); }
function closeModal(id) { $(id).classList.add('hidden'); }
const anyModal = () => modals.some(m => !$(m).classList.contains('hidden'));

$('bNew').onclick = () => { $('gName').value = $('mapName').value || 'Meu mapa'; openModal('gen'); };
$('gCancel').onclick = () => closeModal('gen');
$('gRandom').onclick = () => { $('gSeed').value = Math.floor(Math.random() * 99999); };
$('gGo').onclick = async () => {
  if (dirtyMap && !confirm('Há alterações não salvas. Gerar um mapa novo mesmo assim?')) return;
  closeModal('gen');
  $('progress').classList.remove('hidden'); $('progress').textContent = 'Gerando o terreno...';
  await new Promise(r => setTimeout(r, 30));
  const w = generateTerrain({ size: Number($('gSize').value), seed: Number($('gSeed').value) || 1, relief: $('gRelief').value,
    rivers: $('gRivers').value, trees: $('gTrees').value, bridges: $('gBridges').value === '1' });
  await loadWorld(w, $('gName').value.trim() || 'Meu mapa');
  dirtyMap = true; updateStatus();
};
$('gEmpty').onclick = async () => {
  if (dirtyMap && !confirm('Há alterações não salvas. Criar um mapa vazio mesmo assim?')) return;
  closeModal('gen');
  const size = Number($('gSize').value), w = new VoxelWorld(size, 48, size, null, { sea: 0 });
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) { w.set(x, 0, z, 13); w.set(x, 1, z, 2); w.set(x, 2, z, 2); w.set(x, 3, z, 1); }
  await loadWorld(w, $('gName').value.trim() || 'Meu mapa');
  dirtyMap = true; updateStatus();
};
$('bOpen').onclick = async () => {
  openModal('open');
  const el = $('mapList'); el.textContent = 'Carregando...';
  const list = (await (await fetch('/api/maps', { cache: 'no-store' })).json()).filter(m => m.id !== 'classic');
  el.innerHTML = '';
  if (!list.length) el.textContent = 'Nenhum mapa salvo ainda.';
  for (const m of list) {
    const row = document.createElement('div');
    const sp = document.createElement('span'); sp.textContent = `🗺️ ${m.name}  (${m.sx} × ${m.sz})`; row.appendChild(sp);
    const bo = document.createElement('button'); bo.className = 'btn main'; bo.textContent = 'Abrir';
    bo.onclick = async () => {
      if (dirtyMap && !confirm('Há alterações não salvas. Abrir outro mapa mesmo assim?')) return;
      closeModal('open');
      $('progress').classList.remove('hidden'); $('progress').textContent = 'Abrindo...';
      const data = await (await fetch('/api/admin/map/' + encodeURIComponent(m.id), { cache: 'no-store' })).json();
      await loadWorld(worldFromMap(data), data.name, m.id);
    };
    const bd = document.createElement('button'); bd.className = 'btn red'; bd.textContent = 'Apagar';
    bd.onclick = async () => {
      if (!confirm(`Apagar o mapa "${m.name}"? Isso não tem volta.`)) return;
      const r = await (await fetch('/api/admin/map/' + encodeURIComponent(m.id), { method: 'DELETE' })).json();
      if (r.ok) { row.remove(); toast('Mapa apagado'); } else toast(r.error || 'Erro', '#b91c1c');
    };
    row.append(bo, bd); el.appendChild(row);
  }
};
$('oCancel').onclick = () => closeModal('open');
$('iClose').onclick = () => closeModal('inv');
$('bHelp').onclick = () => openModal('helpBox');
$('hClose').onclick = () => closeModal('helpBox');
$('bCenter').onclick = () => goCenter();
$('bSave').onclick = () => save();
$('brush').onchange = () => $('brush').blur();

async function save() {
  if (!world) return;
  const name = $('mapName').value.trim();
  if (!name) { toast('Dê um nome ao mapa antes de salvar', '#b91c1c'); $('mapName').focus(); return; }
  $('progress').classList.remove('hidden'); $('progress').textContent = 'Salvando...';
  const body = mapFromWorld(world, name);
  const send = async (overwrite) => (await fetch('/api/admin/map', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, overwrite }) })).json();
  try {
    let r = await send(false);
    if (r.error === 'exists') {
      $('progress').classList.add('hidden');
      if (r.id !== currentId && !confirm(`Já existe um mapa chamado "${name}". Substituir?`)) return;
      $('progress').classList.remove('hidden');
      r = await send(true);
    }
    if (r.ok) { currentId = r.id; dirtyMap = false; toast('💾 Mapa salvo! Ele já pode ser escolhido nas salas.'); }
    else toast(r.error || 'Erro ao salvar', '#b91c1c');
  } catch { toast('Não foi possível salvar (servidor desligado?)', '#b91c1c'); }
  $('progress').classList.add('hidden');
  updateStatus();
}

// ---------- Entrada ----------
const keys = {};
let locked = false, mouseL = false, mouseR = false, repeatAt = 0;
canvas.addEventListener('click', () => { if (!locked && !anyModal() && world) canvas.requestPointerLock?.()?.catch?.(() => {}); });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; if (!locked) { for (const k in keys) keys[k] = false; mouseL = mouseR = false; } });
document.addEventListener('mousemove', e => {
  if (!locked) return;
  me.yaw -= e.movementX * 0.0025; me.pitch -= e.movementY * 0.0025;
  me.pitch = Math.max(-1.55, Math.min(1.55, me.pitch));
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('mousedown', e => {
  if (!locked) return;
  if (e.button === 0) { mouseL = true; act('break'); repeatAt = performance.now() + 300; }
  if (e.button === 2) { mouseR = true; act('place'); repeatAt = performance.now() + 300; }
  if (e.button === 1) { e.preventDefault(); act('pick'); }
});
document.addEventListener('mouseup', e => { if (e.button === 0) mouseL = false; if (e.button === 2) mouseR = false; });
document.addEventListener('wheel', e => { if (!locked) return; sel = (sel + (e.deltaY > 0 ? 1 : 8)) % 9; renderHotbar(); });
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' && e.target.type === 'text') { if (e.key === 'Enter') e.target.blur(); return; }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); save(); return; }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); doUndo(); return; }
  if (e.code === 'KeyE') { if ($('inv').classList.contains('hidden')) openModal('inv'); else closeModal('inv'); return; }
  if (!locked) return;
  keys[e.code] = true;
  if (/^Digit[1-9]$/.test(e.code)) { sel = Number(e.code.slice(5)) - 1; renderHotbar(); }
  if (e.code === 'KeyG') { me.fly = !me.fly; me.vy = 0; toast(me.fly ? '🕊️ Voando' : '🚶 Andando (com gravidade)', '#334155'); }
  if (e.code === 'BracketRight' || e.code === 'BracketLeft') {
    const opts = [1, 3, 5, 7], i = opts.indexOf(Number($('brush').value));
    $('brush').value = opts[Math.max(0, Math.min(3, i + (e.code === 'BracketRight' ? 1 : -1)))];
    toast('Pincel: ' + $('brush').selectedOptions[0].textContent, '#334155');
  }
  if (e.code === 'Space') e.preventDefault();
});
document.addEventListener('keyup', e => { keys[e.code] = false; });

// ---------- Mira e edição ----------
const fwd = new THREE.Vector3();
let target = null;
const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002));
const highlight = new THREE.LineSegments(boxGeo, new THREE.LineBasicMaterial({ color: 0x000000 }));
const ghost = new THREE.Mesh(new THREE.BoxGeometry(1.01, 1.01, 1.01), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }));
scene.add(highlight, ghost);

function aim() {
  target = null;
  if (!world) return;
  camera.getWorldDirection(fwd);
  const hit = world.rayBlock(camera.position.x, camera.position.y, camera.position.z, fwd.x, fwd.y, fwd.z, 60, id => id !== 0 && id !== WATER);
  if (hit && hit.iy >= 0) target = hit;
}
const undo = [];
function setBlocks(cx, cy, cz, id, size, onlyIfAir) {
  const r = Math.floor(size / 2), changes = [];
  for (let y = cy - r; y <= cy + r; y++) for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) {
    if (y < 1 || y >= world.sy || x < 0 || z < 0 || x >= world.sx || z >= world.sz) continue; // camada 0 (rocha-base) protegida
    const old = world.get(x, y, z);
    if (old === id) continue;
    if (onlyIfAir && old !== 0 && old !== WATER) continue;
    changes.push([x, y, z, old, id]);
    world.set(x, y, z, id); chunks.markDirty(x, z);
  }
  if (changes.length) { undo.push(changes); if (undo.length > 60) undo.shift(); dirtyMap = true; updateStatus(); }
}
function doUndo() {
  const ch = undo.pop(); if (!ch) { toast('Nada para desfazer', '#334155'); return; }
  for (let i = ch.length - 1; i >= 0; i--) { const [x, y, z, old] = ch[i]; world.set(x, y, z, old); chunks.markDirty(x, z); }
  toast('↩️ Desfeito', '#334155');
}
function act(kind) {
  if (!target) return;
  const size = Number($('brush').value);
  if (kind === 'break') setBlocks(target.ix, target.iy, target.iz, 0, size, false);
  else if (kind === 'pick') { const id = world.get(target.ix, target.iy, target.iz); if (BLOCKS[id]) { hotbar[sel] = id; renderHotbar(); } }
  else {
    const x = target.ix + target.nx, y = target.iy + target.ny, z = target.iz + target.nz;
    const id = hotbar[sel];
    // não prender o jogador dentro de blocos quando estiver andando
    if (!me.fly && SOLID[id] && size === 1) {
      const [wx, , wz] = world.toWorld(x, y, z);
      if (Math.abs(wx - me.x) < 0.5 + PLAYER.radius && Math.abs(wz - me.z) < 0.5 + PLAYER.radius && y + 1 > me.y && y < me.y + PLAYER.height) return;
    }
    setBlocks(x, y, z, id, size, true);
  }
}

// ---------- Movimento ----------
function collide(x, y, z) { return world.hitPlayer(x, y, z); }
function moveAxis(axis, d) {
  if (!d) return;
  const stuck = collide(me.x, me.y, me.z);
  me[axis] += d;
  if (stuck) return; // se já estava dentro de um bloco, deixa sair
  const b = collide(me.x, me.y, me.z);
  if (!b) return;
  if (!me.fly && me.onGround && b.maxY - me.y <= world.step && !collide(me.x, b.maxY + 0.001, me.z)) { me.y = b.maxY + 0.001; return; }
  me[axis] -= d;
}
function update(dt) {
  if (!world) return;
  let fx = 0, fz = 0;
  if (keys.KeyW) fz += 1; if (keys.KeyS) fz -= 1; if (keys.KeyD) fx += 1; if (keys.KeyA) fx -= 1;
  const len = Math.hypot(fx, fz);
  const speed = (me.fly ? 11 : PLAYER.speed) * (keys.KeyR ? 3 : 1);
  if (len) {
    fx /= len; fz /= len;
    const s = Math.sin(me.yaw), c = Math.cos(me.yaw);
    moveAxis('x', (-s * fz + c * fx) * speed * dt); moveAxis('z', (-c * fz - s * fx) * speed * dt);
  }
  const H = world.half;
  me.x = Math.max(-H, Math.min(H, me.x)); me.z = Math.max(-H, Math.min(H, me.z));
  if (me.fly) {
    let vy = 0; if (keys.Space) vy += 1; if (keys.ShiftLeft || keys.ShiftRight) vy -= 1;
    moveAxis('y', vy * speed * dt);
    me.y = Math.max(0.5, Math.min(world.sy + 30, me.y));
  } else {
    const wet = world.inWater(me.x, me.y + 0.9, me.z);
    if (wet) { me.vy -= PLAYER.gravity * 0.3 * dt; if (keys.Space) me.vy = Math.min(me.vy + 20 * dt, 3.4); me.vy = Math.max(me.vy, -2.5); }
    else { if (keys.Space && me.onGround) me.vy = PLAYER.jump; me.vy -= PLAYER.gravity * dt; }
    const dy = me.vy * dt; me.y += dy; me.onGround = false;
    const b = collide(me.x, me.y, me.z);
    if (b) { if (dy < 0) { me.y = b.maxY; me.onGround = true; } else me.y = b.minY - PLAYER.height - 0.001; me.vy = 0; }
    if (me.y < 1) { me.y = 1; me.vy = 0; me.onGround = true; }
  }
  if (locked && (mouseL || mouseR) && performance.now() > repeatAt) { act(mouseL ? 'break' : 'place'); repeatAt = performance.now() + 180; }
}

// ---------- Laço ----------
let last = performance.now(), infoT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt);
  camera.position.set(me.x, me.y + PLAYER.eye, me.z);
  camera.rotation.set(me.pitch, me.yaw, 0);
  if (chunks) chunks.update(8);
  aim();
  const size = Number($('brush').value);
  highlight.visible = ghost.visible = !!target;
  if (target) {
    const [x, y, z] = world.toWorld(target.ix, target.iy, target.iz);
    highlight.position.set(x, y + 0.5, z); highlight.scale.setScalar(size);
    const [gx, gy, gz] = world.toWorld(target.ix + target.nx, target.iy + target.ny, target.iz + target.nz);
    ghost.position.set(gx, gy + 0.5, gz); ghost.scale.setScalar(size);
  }
  if (now - infoT > 200 && world) {
    infoT = now;
    const tb = target ? BLOCKS[world.get(target.ix, target.iy, target.iz)] : null;
    $('info').innerHTML = `${me.fly ? '🕊️ Voando' : '🚶 Andando'} · altura ${Math.floor(me.y)}<br>Posição: ${Math.floor(me.x)}, ${Math.floor(me.z)}` +
      (tb ? `<br>Mirando: <b>${tb.name}</b>` : '') + (locked ? '' : '<br><b style="color:#fde047">Clique na tela para editar</b>');
  }
  renderer.render(scene, camera);
}

// ---------- Início ----------
renderHotbar(); buildInventory();
(async () => {
  // abre o primeiro mapa salvo, ou gera um novo
  try {
    const list = (await (await fetch('/api/maps', { cache: 'no-store' })).json()).filter(m => m.id !== 'classic');
    if (list.length) {
      const m = [...list].sort((a, b) => (b.updated || 0) - (a.updated || 0))[0]; // o mais recente
      $('progress').classList.remove('hidden'); $('progress').textContent = 'Abrindo...';
      const data = await (await fetch('/api/admin/map/' + encodeURIComponent(m.id), { cache: 'no-store' })).json();
      await loadWorld(worldFromMap(data), data.name, m.id);
    } else await loadWorld(generateTerrain({ size: 160 }), 'Meu mapa');
  } catch { await loadWorld(generateTerrain({ size: 160 }), 'Meu mapa'); }
  requestAnimationFrame(frame);
})();
addEventListener('beforeunload', e => { if (dirtyMap) { e.preventDefault(); e.returnValue = ''; } });
window.__editor = { me, get world() { return world; }, get target() { return target; }, act, save, keys };
