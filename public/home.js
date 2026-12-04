// AUEBA — home pública: cena 3D (um Aueba e os Bilus), cartões dos Bilus, ranking da semana e botões.
// Cinetose: a câmera fica parada; só o "pedestal" balança devagar (±20°, ~25 s). Com "reduzir movimento" no sistema, nada se move.
// (Um giro completo foi testado: por metade do tempo o Bilão tapava todo mundo.)
import * as THREE from './vendor/three.module.js';
import { makeCharacter, DEFAULT } from './character.js';
import { makeBilus, BILUS_TYPES } from './bilus.js';

const $ = id => document.getElementById(id);
const hex = n => '#' + n.toString(16).padStart(6, '0');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------- Botões: quem já entrou vê "Jogar agora" ----------------
fetch('/api/eu', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(async eu => {
  if (!eu || eu.visitante) { // sem conta: mostra "Testar sem cadastro" se a sala de teste estiver no ar
    const v = await fetch('/api/visitante', { cache: 'no-store' }).then(r => (r.ok ? r.json() : {}));
    if (v.aberta) for (const el of document.querySelectorAll('[data-testar]')) {
      el.hidden = false;
      if (eu && el.matches('.btn')) { el.href = '/jogar'; el.textContent = '▶ Continuar como ' + eu.apelido; }
    }
    return;
  }
  $('botoes').innerHTML = '<a class="btn laranja" href="/jogar">▶ Jogar agora</a><a class="btn cinza" href="/convites">✉️ Meus convites</a>';
  $('caixaConvite').classList.remove('aberto');
}).catch(() => {});

// ---------------- Tenho um convite: aceita o link inteiro ou só o código ----------------
$('tenhoConvite').onclick = () => { $('caixaConvite').classList.toggle('aberto'); $('codigo').focus(); };
$('formConvite').onsubmit = e => {
  e.preventDefault();
  const t = $('codigo').value.trim();
  const m = /\/convite\/([\w-]{10,})/.exec(t) || /^([\w-]{10,})$/.exec(t);
  if (!m) { $('msgConvite').className = 'erro'; $('msgConvite').textContent = 'Isso não parece um convite. Cole o link inteiro que você recebeu.'; return; }
  location.href = '/convite/' + m[1];
};

// ---------------- Cartões dos Bilus (os dados vêm do próprio bilus.js) ----------------
$('listaBilus').innerHTML = BILUS_TYPES.map(t => {
  const olhos = t.eyes === 1 ? '<i style="left:21px"></i>' : t.eyes >= 3 ? '<i style="left:6px"></i><i style="left:21px"></i><i style="left:36px"></i>' : '<i style="left:11px"></i><i style="left:31px"></i>';
  return `<div class="bilus"><div class="bicho" style="background:${hex(t.color)}">${olhos}</div>
    <h3>${esc(t.name)}</h3><p>${esc(t.desc)}</p>
    <div class="dados"><span class="etq">${t.hp} de vida</span><span class="etq">${t.points} ponto${t.points > 1 ? 's' : ''} no ranking</span></div></div>`;
}).join('');

// ---------------- Ranking da semana ----------------
fetch('/api/ranking', { cache: 'no-store' }).then(r => r.json()).then(j => {
  const el = $('ranking');
  if (!j.top || !j.top.length) {
    el.innerHTML = '<p class="vazio">🏁 A semana começou e ninguém pontuou ainda. A próxima derrubada pode ser a sua!</p>';
  } else {
    el.innerHTML = '<table>' + j.top.map(l => `<tr class="${j.eu && j.eu.apelido === l.apelido ? 'eu' : ''}"><td class="pos">${l.posicao}º</td><td>${esc(l.apelido)}</td><td class="pts">${l.pontos}</td></tr>`).join('') + '</table>';
  }
  el.innerHTML += `<p class="nota" style="margin:12px 0 0;font-size:14px">${j.eu ? `Sua posição: <b>${j.eu.posicao ? j.eu.posicao + 'º' : 'ainda sem pontos'}</b> · ` : ''}Pontos = derrubadas + Bilus desintegrados. O ranking zera toda segunda-feira, à meia-noite.${j.eu ? ' <a href="/ranking">Ver o ranking completo →</a>' : ''}</p>`;
}).catch(() => { $('ranking').innerHTML = '<p class="vazio">Não deu para carregar o ranking agora.</p>'; });

// ---------------- Cena 3D ----------------
const canvas = $('cena');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
camera.position.set(0.3, 3.6, -10.8);
camera.lookAt(0.3, 0.95, 0.2);
scene.add(new THREE.HemisphereLight(0xeef2ff, 0x3a2a5a, 2.1));
const sol = new THREE.DirectionalLight(0xffffff, 1.7); sol.position.set(-3, 6, -5); scene.add(sol);
const contra = new THREE.DirectionalLight(0xa3e635, 0.8); contra.position.set(4, 3, 5); scene.add(contra);

// pedestal: um pedaço de calçada de Guaréba City
const pedestal = new THREE.Group(); scene.add(pedestal);
{
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#c4704f' : '#b8664a'; g.fillRect(x * 8, y * 8, 8, 8); g.fillStyle = '#ffffff14'; g.fillRect(x * 8, y * 8, 8, 1); }
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.colorSpace = THREE.SRGBColorSpace;
  const topo = new THREE.MeshLambertMaterial({ map: t }), lado = new THREE.MeshLambertMaterial({ color: 0x8a8f99 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.4, 6.4), [lado, lado, topo, lado, lado, lado]);
  base.position.y = -0.2; pedestal.add(base);
}
const sombra = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });
function poe(obj, x, z, rot, raio) {
  const h = new THREE.Group(); h.position.set(x, 0, z);
  obj.rotation.y = rot; h.add(obj);
  const s = new THREE.Mesh(new THREE.CircleGeometry(raio, 20), sombra); s.rotation.x = -Math.PI / 2; s.position.y = 0.01; h.add(s);
  pedestal.add(h);
}
// o soldado, mirando para os Bilus
const soldado = makeCharacter({ ...DEFAULT, gender: 'f', lashes: true, blush: true, face: 2, primary: 1, secondary: 9, helmet: 1, pattern: 'camuflado', lens: 1, number: 7 });
soldado.root.scale.setScalar(0.8);
poe(soldado.root, -1.5, -0.3, -0.75, 0.45);
// os quatro Bilus, olhando para o soldado
const bilus = [];
for (const [id, x, z, rot] of [['bilao', 1.4, 1.6, 0.55], ['bilus', 0.6, -0.4, 0.95], ['cuspidor', 2.2, 0.1, 0.8], ['bilinho', 0.4, -1.6, 1.2]]) {
  const b = makeBilus(id);
  poe(b.root, x, z, rot, 0.55 * b.type.size);
  bilus.push(b);
}
const ANGULO = -0.15;
pedestal.rotation.y = ANGULO;
let tempo = 0;

let visivel = true, ultimo = performance.now();
new IntersectionObserver(e => { visivel = e[0].isIntersecting; }).observe(canvas);
function quadro(agora) {
  requestAnimationFrame(quadro);
  const dt = Math.min(0.05, (agora - ultimo) / 1000); ultimo = agora;
  if (!visivel || document.hidden) return;
  const w = canvas.clientWidth, h = canvas.clientHeight, pr = renderer.getPixelRatio();
  if (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr)) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  if (!calmo) { tempo += dt; pedestal.rotation.y = ANGULO + Math.sin(tempo * 0.25) * 0.35; }
  soldado.pose('mirando', calmo ? 0 : dt);
  for (const b of bilus) b.update(calmo ? 0 : dt, 'parado');
  renderer.render(scene, camera);
}
requestAnimationFrame(quadro);
window.__home = { pedestal, camera, renderer };
