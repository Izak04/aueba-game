// AUEBA — minimapa: o mapa inteiro visto de cima, no canto da tela, com todos os jogadores.
// O mapa fica parado (o norte, −z, é sempre para cima): nada gira, por causa do enjoo de movimento.
import { BLOCKS, MARKER } from './shared/world.js';
import { BOXES } from './shared/game-data.js';
import { getAtlas } from './voxel-render.js';

// Cor média do topo de cada bloco, tirada das próprias texturas do jogo
function coresDosBlocos() {
  const { canvas } = getAtlas();
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  return BLOCKS.map(b => {
    if (!b) return null;
    const t = b.tiles[0], x0 = (t % 16) * 16, y0 = Math.floor(t / 16) * 16, s = [0, 0, 0];
    let n = 0;
    for (let y = y0; y < y0 + 16; y++) for (let x = x0; x < x0 + 16; x++) {
      const k = (y * canvas.width + x) * 4;
      if (data[k + 3] < 20) continue;
      s[0] += data[k]; s[1] += data[k + 1]; s[2] += data[k + 2]; n++;
    }
    return s.map(v => v / Math.max(1, n));
  });
}
// Mapa de blocos: 1 pixel por coluna, com a cor do bloco mais alto (mais claro ou escuro conforme a altura)
function fundoDeBlocos(w) {
  const c = document.createElement('canvas'); c.width = w.sx; c.height = w.sz;
  const g = c.getContext('2d'), img = g.createImageData(w.sx, w.sz), cores = coresDosBlocos();
  for (let z = 0; z < w.sz; z++) for (let x = 0; x < w.sx; x++) {
    let y = w.sy - 1, id = 0;
    for (; y >= 0; y--) { id = w.get(x, y, z); if (id && !MARKER[id]) break; }
    const cor = (y >= 0 && cores[id]) || [0, 0, 0], luz = 0.75 + 0.45 * Math.max(0, y) / w.sy, k = (z * w.sx + x) * 4;
    for (let i = 0; i < 3; i++) img.data[k + i] = cor[i] * luz;
    img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
function fundoDaArena(half) {
  const c = document.createElement('canvas'); c.width = c.height = half * 8; // 4 pixels por metro
  const g = c.getContext('2d');
  g.fillStyle = '#5aa85a'; g.fillRect(0, 0, c.width, c.height);
  for (const b of [...BOXES].sort((p, q) => p.y + p.h - q.y - q.h)) {
    g.fillStyle = '#' + b.color.toString(16).padStart(6, '0');
    g.fillRect((b.x - b.w / 2 + half) * 4, (b.z - b.d / 2 + half) * 4, b.w * 4, b.d * 4);
  }
  return c;
}

// criarMinimapa(canvas, mundo) → desenhar(eu, outros)
// eu = { x, z, yaw, alive }; outros = [{ x, z, cor }]
export function criarMinimapa(canvas, world) {
  const voxel = world.kind === 'voxel';
  const fundo = voxel ? fundoDeBlocos(world) : fundoDaArena(world.half);
  const lado = canvas.clientWidth, dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = canvas.height = Math.round(lado * dpr);
  const g = canvas.getContext('2d'); g.scale(dpr, dpr);
  const tamX = voxel ? world.sx : world.half * 2, tamZ = voxel ? world.sz : world.half * 2;
  const escala = lado / Math.max(tamX, tamZ);
  const px = x => lado / 2 + x * escala, pz = z => lado / 2 + z * escala;
  return (eu, outros) => {
    g.fillStyle = '#0f172a'; g.fillRect(0, 0, lado, lado);
    g.drawImage(fundo, px(-tamX / 2), pz(-tamZ / 2), tamX * escala, tamZ * escala);
    g.fillStyle = '#0005'; g.fillRect(0, 0, lado, lado); // escurece um pouco: os jogadores se destacam
    g.lineWidth = 1.5; g.strokeStyle = '#000';
    for (const o of outros) {
      g.fillStyle = o.cor; g.beginPath(); g.arc(px(o.x), pz(o.z), 4, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    if (!eu.alive) return;
    g.save(); g.translate(px(eu.x), pz(eu.z)); g.rotate(-eu.yaw); // seta branca: você e para onde olha
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -8); g.lineTo(5.5, 6); g.lineTo(0, 3); g.lineTo(-5.5, 6); g.closePath(); g.fill(); g.stroke();
    g.restore();
  };
}
