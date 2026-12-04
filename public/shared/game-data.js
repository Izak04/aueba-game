// Dados compartilhados entre servidor e navegador (mapa, armas, avatares, física).

export const MAX_PLAYERS = 30;      // jogadores por sala
export const MAX_SALAS = 10;        // salas abertas ao mesmo tempo (o administrador pode passar disso)
export const ROUND_TIME = 1800;       // segundos por rodada (30 minutos)
// Modos de sala. Os dois últimos aparecem como "em breve" até ficarem prontos.
export const MODOS = [
  { id: 'todos', nome: 'Todos contra todos', pronto: true },
  { id: 'times', nome: 'Times', pronto: true },
  { id: 'robos', nome: 'Robôs de Treino', pronto: true },
  { id: 'bilus', nome: 'Defender Guaréba City', pronto: true },
];
export const TEMPOS_SALA = [5, 10, 15, 20, 30];   // minutos de rodada que os jogadores podem escolher
// Senha de sala: palavra simples + 3 números (ex.: PIPA-472). Fácil de ditar; maiúsculas e hífen não importam.
export const PALAVRAS_SENHA = ['BOLA', 'GATO', 'PATO', 'SAPO', 'LUA', 'SOL', 'MAR', 'RIO', 'PIPA', 'BOTA', 'CASA', 'FOCA', 'LOBO', 'MALA',
  'NAVE', 'PEIXE', 'PERA', 'PIZZA', 'ROBO', 'SUCO', 'TATU', 'UVA', 'VACA', 'ZEBRA', 'BALA', 'COCO', 'DADO', 'FADA', 'JACA', 'LEAO'];
export const normalizarSenhaSala = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Chat de frases prontas (Etapa 9): não existe texto livre. O cliente manda só o número da fala.
// Teclas no jogo (com o painel aberto pela tecla T): 1 a 0 para as frases, Z X C V B N M para os emojis.
export const FRASES = ['Boa!', 'Me ajuda!', 'Vamos pra base!', 'Cuidado!', 'Valeu!', 'Bora!', 'Me segue!', 'Tem hambúrguer aqui!', 'Achei uma bazuca!', 'Boa partida!'];
export const EMOJIS = ['👍', '😂', '😮', '😎', '🎯', '👏', '😅'];
export const FALAS = [...FRASES, ...EMOJIS];
// Modo "Defender Guaréba City" (Etapa 11): números de jogo dos Bilus (a ordem é o índice usado na rede).
// O visual fica em bilus.js (BILUS_TYPES); aqui ficam os números que o servidor usa.
// tamanho: escala do modelo; o "corpo" para acertar é um cilindro de raio 0,55 × tamanho e altura 1,35 × tamanho.
// ritmo: velocidade em relação à de uma pessoa. invasao: quanto enche o medidor ao chegar à praça.
export const BILUS_JOGO = [
  { id: 'bilus', nome: 'Bilus', hp: 40, pontos: 1, tamanho: 1.0, ritmo: 0.7, alcance: 16, intervalo: 3200, arma: 'pum', invasao: 4 },
  { id: 'bilinho', nome: 'Bilinho', hp: 15, pontos: 1, tamanho: 0.55, ritmo: 1.15, alcance: 14, intervalo: 1300, arma: 'coracao', invasao: 3 },
  { id: 'cuspidor', nome: 'Cuspidor', hp: 35, pontos: 2, tamanho: 0.95, ritmo: 0.5, alcance: 26, intervalo: 2600, arma: 'cuspe', invasao: 5 },
  { id: 'bilao', nome: 'Bilão', hp: 250, pontos: 5, tamanho: 1.9, ritmo: 0.45, alcance: 18, intervalo: 3800, arma: 'pisao', invasao: 20 },
];
// Armas dos Bilus: dano, lentidão (ms) e áreas (raio em metros, duração em ms)
export const ARMAS_BILUS = {
  pum: { arco: true, velocidade: 12, nuvem: { raio: 2.2, dura: 2500, dps: 8 } },           // bola de pum → nuvem verde no chão
  coracao: { arco: false, velocidade: 18, dano: 6, lento: 1500 },                         // coração → 6 e deixa lento
  cuspe: { arco: false, velocidade: 20, dano: 12, poca: { raio: 1.6, dura: 4000, lento: 1500 } }, // gosma → 12; a poça deixa lento
  pisao: { arco: true, velocidade: 10, onda: { raio: 4, dano: 25 } },                    // bolona → onda no chão, 25 em área
};
export const GRAVIDADE_GOSMA = 14;

// Motivos de denúncia (Etapa 9)
export const MOTIVOS_DENUNCIA = ['Xingamento ou ofensa', 'Apelido ofensivo', 'Trapaça', 'Atrapalhando de propósito', 'Outro motivo'];
export const RESPAWN_TIME = 3;        // segundos para voltar
export const SPAWN_PROTECT = 1.5;     // segundos de proteção ao renascer
export const ARENA_HALF = 45;
export const EMPTY_ROOM_CLOSE = 10;   // minutos que uma sala vazia fica aberta

// Times: até 4. Quem cria a sala escolhe quantos (o administrador também escolhe nomes e uniformes).
// Cores da roupa de paintball (usadas pelo personagem e pelos uniformes dos times)
export const SUIT_COLORS = [0xe53935, 0xff7a00, 0xfdd835, 0x7cd02f, 0x16a34a, 0x14b8c4, 0x2f6fe0, 0x7c3aed, 0xec4899, 0x262b33, 0xf1f1f1, 0x8a6a3b];
export const SUIT_COLOR_NAMES = ['Vermelho', 'Laranja', 'Amarelo', 'Verde-limão', 'Verde', 'Ciano', 'Azul', 'Roxo', 'Rosa', 'Preto', 'Branco', 'Marrom'];
export const PATTERN_IDS = ['liso', 'faixas', 'camuflado'];
export const PATTERN_NAMES = ['Liso', 'Faixas', 'Camuflado'];

// Times: até 4. Quem cria a sala escolhe nomes e uniformes (roupa + capacete).
export const TEAM_PRESETS = [
  { name: 'Vermelho', color: 0xef4444, uniform: { primary: 0, secondary: 9, pattern: 'faixas', helmet: 0 } },
  { name: 'Azul',     color: 0x3b82f6, uniform: { primary: 6, secondary: 9, pattern: 'faixas', helmet: 6 } },
  { name: 'Verde',    color: 0x22c55e, uniform: { primary: 4, secondary: 9, pattern: 'faixas', helmet: 4 } },
  { name: 'Amarelo',  color: 0xeab308, uniform: { primary: 2, secondary: 9, pattern: 'faixas', helmet: 2 } },
];
export function cleanUniform(u, fallback) {
  const n = (v, d) => (Number.isInteger(v) && v >= 0 && v < SUIT_COLORS.length ? v : d);
  u = u || {};
  return { primary: n(u.primary, fallback.primary), secondary: n(u.secondary, fallback.secondary),
    pattern: PATTERN_IDS.includes(u.pattern) ? u.pattern : fallback.pattern, helmet: n(u.helmet, fallback.helmet) };
}
export const LOOK_RE = /^[mf](\.\d{1,3}){13}$/;

// Setor da arena de cada time (para nascer do "seu lado")
export function spawnSector(s, nTeams) {
  if (nTeams < 2) return 0;
  let a = Math.atan2(s.x, s.z) + Math.PI / nTeams; // 0..2π
  a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.floor(a / (Math.PI * 2 / nTeams)) % nTeams;
}

export const PLAYER = {
  radius: 0.4, height: 1.9, eye: 1.65,
  speed: 6.5, run: 1.6, jump: 7.2, gravity: 20, step: 0.55, maxHp: 100,
};

export const DART_GRAVITY = 4;

// Hambúrgueres de vida
export const HEAL_AMOUNT = 50;
export const HEAL_RESPAWN = 25;   // segundos para reaparecer
export const HEAL_SPOTS = [
  [0, 1, 0], [-30, 0, -5], [30, 0, 5], [38, 0, -38], [-38, 0, 38], [20, 0, -30], [-20, 0, 30],
  [-5, 0, -33], [-8, 3.5, -37], [5, 7, -30.5], [-6, 10.5, -33],   // prédio: térreo, 1º, 2º, terraço
  [-11, 0, 38], [11, 0, 32], [0, 3.5, 35],                         // salas e telhado
].map(([x, y, z], id) => ({ id, x, y, z }));
export const DART_LIFE = 3;

// tecla: número que escolhe a arma. scope: mira de rifle (botão direito). melee: golpe de perto, sem munição.
// arco: segure o clique para esticar (força de 0 a 1 em "carga" segundos): mais força, mais dano e alcance.
export const WEAPONS = [
  { id: 0, tecla: 1, name: 'Relâmpago', desc: 'Rajada rápida (segure o clique)', rate: 0.16, dmg: 12, speed: 48,
    spread: 0.012, pellets: 1, clip: 30, reload: 1.5, auto: true, body: 0xff7a00, accent: 0x1e66ff, tip: 0x1e66ff, size: 1 },
  { id: 1, tecla: 2, name: 'Mega Trovão', desc: 'Lento, mas forte; botão direito: mira de rifle', rate: 0.85, dmg: 50, speed: 60,
    spread: 0, pellets: 1, clip: 30, reload: 1.8, auto: false, scope: true, body: 0xe02424, accent: 0x333333, tip: 0x222222, size: 1.8 },
  { id: 2, tecla: 3, name: 'Espalha-Espuma', desc: 'Vários dardos, ótimo de perto', rate: 0.55, dmg: 11, speed: 40,
    spread: 0.07, pellets: 7, clip: 30, reload: 1.4, auto: false, body: 0x22c55e, accent: 0xfacc15, tip: 0xfacc15, size: 0.8 },
  // Bazuca: só aparece no mapa, 3 foguetes, explode em área
  { id: 3, tecla: 6, name: 'Bazuca', desc: 'Achada no mapa: 3 foguetes que explodem', rate: 1.0, dmg: 100, speed: 30,
    spread: 0, pellets: 1, clip: 3, reload: 0, auto: false, special: true, splash: 4, body: 0x7c3aed, accent: 0x22c55e, tip: 0xff7a00, size: 3 },
  // Martelo de Espuma: brinquedo de desenho próprio, golpe de perto, nunca acaba
  { id: 4, tecla: 4, name: 'Martelo de Espuma', desc: 'Golpe de perto. Nunca acaba', rate: 0.6, dmg: 35, alcance: 2.6,
    speed: 0, spread: 0, pellets: 0, clip: 0, reload: 0, auto: false, melee: true, size: 1 },
  // Arco de Espuma: flecha com ponta de espuma; cai num arco
  { id: 5, tecla: 5, name: 'Arco de Espuma', desc: 'Segure o clique para esticar; solte para atirar', rate: 0.5, dmg: 70, dmgMin: 25, speed: 55, speedMin: 22,
    carga: 1.0, gravidade: 9, spread: 0, pellets: 1, clip: 12, reload: 1.2, auto: false, arco: true, body: 0x2f6fe0, accent: 0xff7a00, tip: 0xff7a00, size: 1.6 },
];
export const BAZOOKA = 3, MARTELO = 4, ARCO = 5;
export const ORDEM_ARMAS = [...WEAPONS].sort((a, b) => a.tecla - b.tecla).map(w => w.id);
// Munição (não é infinita): cada arma começa com o pente cheio + 1 pente de reserva, que é também o máximo.
// A caixa de munição dá +1 pente de cada arma até encher de novo (quem acabou de nascer, cheio, não pega caixa).
// O servidor conta o total de cada arma; o pente e a recarga são só do navegador.
export const usaMunicao = w => !!w && !w.special && !w.melee;
export const MUNICAO_PENTES = 2, MUNICAO_MAX_PENTES = 2;
export const municaoInicial = () => WEAPONS.map(w => (usaMunicao(w) ? w.clip * MUNICAO_PENTES : 0));
export const CAIXA_VOLTA = 20;   // segundos para a caixa de munição reaparecer (cada caixa dá +1 pente de cada arma)
export const TIRO_NA_CABECA = 1.5; // dano ×1,5 na cabeça (dardos e flechas; não vale para a bazuca nem para os Bilus)
// Agachar (C) e deslizar (Shift + C correndo): altura, olho e velocidade
export const AGACHADO = { altura: 1.3, olho: 1.1, ritmo: 0.5 };
export const DESLIZE = { altura: 1.0, olho: 0.85, dura: 0.7, ritmoInicio: 1.9, ritmoFim: 0.5, espera: 1.0 };
export const alturaDe = p => (p.ag === 2 ? DESLIZE.altura : p.ag === 1 ? AGACHADO.altura : PLAYER.height);
export const BAZOOKA_COUNT = 3;      // quantas bazucas ficam no mapa ao mesmo tempo
export const BAZOOKA_FIRST = 15;     // segundos depois do início da rodada para aparecerem
export const BAZOOKA_RESPAWN = 60;   // segundos para cada uma aparecer de novo depois de pega
export const BAZOOKA_SPOTS = [[2.5, 1, -2.5], [4, 10.5, -31], [8, 3.5, 33], [-40, 0, -30], [40, 0, 30], [30, 0, -40], [-30, 0, 40]];

// Avatares estilo "blocos": pele, camisa, calça, chapéu
export const AVATARS = [
  { name: 'Clássico',   skin: 0xf5c542, shirt: 0x1f7ae0, pants: 0x2f9e44, hat: 'none' },
  { name: 'Boné',       skin: 0xc68642, shirt: 0xe11d48, pants: 0x1e293b, hat: 'cap', hatColor: 0xe11d48 },
  { name: 'Ninja',      skin: 0xffe0bd, shirt: 0x111827, pants: 0x111827, hat: 'band', hatColor: 0xdc2626 },
  { name: 'Robô',       skin: 0x9ca3af, shirt: 0x6b7280, pants: 0x374151, hat: 'antenna', hatColor: 0x22d3ee },
  { name: 'Astronauta', skin: 0xf1c27d, shirt: 0xf8fafc, pants: 0xe2e8f0, hat: 'helmet', hatColor: 0xffffff },
  { name: 'Realeza',    skin: 0x8d5524, shirt: 0x7c3aed, pants: 0x4c1d95, hat: 'crown', hatColor: 0xfacc15 },
  { name: 'Pirata',     skin: 0xe0ac69, shirt: 0xf97316, pants: 0x78350f, hat: 'pirate', hatColor: 0x1f2937 },
  { name: 'Mago',       skin: 0xffdbac, shirt: 0x2563eb, pants: 0x1e3a8a, hat: 'wizard', hatColor: 0x1d4ed8 },
];

// ---------- Mapa: caixas com base em y (x,z = centro) ----------
const B = [];
function box(x, z, w, d, h, kind, color, y = 0) { if (w > 0.01 && d > 0.01 && h > 0.01) B.push({ x, y, z, w, h, d, kind, color }); }
const H = ARENA_HALF;

// Parede reta com vãos (portas/janelas). axis 'x' = corre ao longo de x em z=c; 'z' = ao longo de z em x=c.
// holes: [início, fim, yBaixo, yCima] (y relativo à base da parede)
function wall(axis, a0, a1, c, y0, h, t, holes, kind, color) {
  const cuts = [a0, a1];
  for (const [p, q] of holes) cuts.push(Math.max(a0, p), Math.min(a1, q));
  const xs = [...new Set(cuts)].sort((m, n) => m - n);
  const piece = (p, q, ya, yb) => {
    if (axis === 'x') box((p + q) / 2, c, q - p, t, yb - ya, kind, color, y0 + ya);
    else box(c, (p + q) / 2, t, q - p, yb - ya, kind, color, y0 + ya);
  };
  for (let i = 0; i < xs.length - 1; i++) {
    const p = xs[i], q = xs[i + 1], mid = (p + q) / 2;
    const hole = holes.find(([m, n]) => mid > m && mid < n);
    if (!hole) piece(p, q, 0, h);
    else { if (hole[2] > 0) piece(p, q, 0, hole[2]); if (hole[3] < h) piece(p, q, hole[3], h); }
  }
}
const door = (c, w = 2) => [c - w / 2, c + w / 2, 0, 2.4];
const win = (c) => [c - 0.8, c + 0.8, 1.0, 2.2];
// Laje com um buraco retangular (para a escada passar)
function slab(x0, x1, z0, z1, top, hole, color) {
  const y = top - 0.3, h = 0.3;
  if (!hole) { box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h, 'slab', color, y); return; }
  const [hx0, hx1, hz0, hz1] = hole;
  box((x0 + hx0) / 2, (z0 + z1) / 2, hx0 - x0, z1 - z0, h, 'slab', color, y);
  box((hx1 + x1) / 2, (z0 + z1) / 2, x1 - hx1, z1 - z0, h, 'slab', color, y);
  box((hx0 + hx1) / 2, (z0 + hz0) / 2, hx1 - hx0, hz0 - z0, h, 'slab', color, y);
  box((hx0 + hx1) / 2, (hz1 + z1) / 2, hx1 - hx0, z1 - hz1, h, 'slab', color, y);
}
// Escada subindo para o norte (-z): 7 degraus de 0,5 → sobe 3,5
function stairsNorth(x0, x1, zStart, base, color) {
  for (let i = 1; i <= 7; i++) box((x0 + x1) / 2, zStart - (i - 0.5) * 0.7, x1 - x0, 0.7, i * 0.5, 'stair', color, base);
}

// paredes externas
box(0, -H - 0.5, 2 * H + 2, 1, 5, 'wall', 0x5b6b8c);
box(0,  H + 0.5, 2 * H + 2, 1, 5, 'wall', 0x5b6b8c);
box(-H - 0.5, 0, 1, 2 * H + 2, 5, 'wall', 0x5b6b8c);
box( H + 0.5, 0, 1, 2 * H + 2, 5, 'wall', 0x5b6b8c);
// plataforma central + degraus
box(0, 0, 8, 8, 1, 'plat', 0xfacc15);
box(0, 5, 3, 2, 0.5, 'plat', 0xfde047); box(0, -5, 3, 2, 0.5, 'plat', 0xfde047);
box(5, 0, 2, 3, 0.5, 'plat', 0xfde047); box(-5, 0, 2, 3, 0.5, 'plat', 0xfde047);
// pilares
for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(12 * sx, 12 * sz, 2, 2, 4, 'pillar', 0xef4444);
for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(26 * sx, 34 * sz, 2, 2, 4, 'pillar', 0xef4444);
// muros do meio e laterais
box(-18, 0, 1, 10, 3, 'wall', 0x3b82f6); box(18, 0, 1, 10, 3, 'wall', 0x3b82f6);
box(0, -18, 10, 1, 3, 'wall', 0x3b82f6); box(0, 18, 10, 1, 3, 'wall', 0x3b82f6);
box(-36, 0, 1, 12, 3, 'wall', 0x3b82f6); box(36, 0, 1, 12, 3, 'wall', 0x3b82f6);
// "bunkers" em L
for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
  box(22 * sx, 19 * sz, 6, 1, 2.5, 'wall', 0x8b5cf6);
  box(19 * sx, 22 * sz, 1, 6, 2.5, 'wall', 0x8b5cf6);
}
// caixotes
const crates = [[8, -20, 1.4], [9.5, -21, 1], [-8, 20, 1.4], [-9.5, 21, 1], [20, 8, 1.4], [21, 9.5, 1], [-20, -8, 1.4],
  [-21, -9.5, 1], [6, 10, 1], [-6, -10, 1], [10, -6, 1], [-10, 6, 1], [25, -12, 1.4], [-25, 12, 1.4], [12, 25, 1.4], [-12, -25, 1.4],
  [32, -18, 1.4], [33.5, -19.5, 1], [-32, 18, 1.4], [-33.5, 19.5, 1], [30, 32, 1.4], [-30, -32, 1.4], [39, 12, 1], [-39, -12, 1],
  [40, -30, 1.4], [-40, 30, 1.4]];
for (const [x, z, s] of crates) box(x, z, s, s, s, 'crate', 0xd97706);
box(8, -20, 1, 1, 1, 'crate', 0xb45309, 1.4);
box(-8, 20, 1, 1, 1, 'crate', 0xb45309, 1.4);
box(32, -18, 1, 1, 1, 'crate', 0xb45309, 1.4);
box(-32, 18, 1, 1, 1, 'crate', 0xb45309, 1.4);

// ===== PRÉDIO de 3 andares + terraço (norte) =====
{
  const X0 = -14, X1 = 14, Z0 = -40, Z1 = -27, T = 0.5, C = 0xe7e5e4, CI = 0xcbd5e1, SL = 0x94a3b8, ST = 0xf59e0b;
  const FY = [0, 3.5, 7, 10.5];
  const LA = [9, 11], LB = [11, X1 - T];           // faixas das escadas
  const SZ = -29, SZ2 = -29 - 4.9;                 // começo/fim das escadas (sobem para o norte)
  for (let f = 0; f < 3; f++) {
    const y0 = FY[f];
    const front = f === 0 ? [door(-7), door(3), win(-11), win(7)] : [-11, -7, -3, 3, 7].map(win);
    wall('x', X0, X1, Z1 - T / 2, y0, 3.5, T, front, 'bwall', C);
    wall('x', X0, X1, Z0 + T / 2, y0, 3.5, T, [-11, -6, -1, 4, 9].map(win), 'bwall', C);
    wall('z', Z0 + T, Z1 - T, X0 + T / 2, y0, 3.5, T, f === 0 ? [door(-33), win(-37), win(-30)] : [win(-37), win(-33), win(-30)], 'bwall', C);
    wall('z', Z0 + T, Z1 - T, X1 - T / 2, y0, 3.5, T, [win(-37), win(-31)], 'bwall', C);
  }
  // parapeito do terraço
  wall('x', X0, X1, Z1 - T / 2, 10.5, 1, T, [], 'bwall', C);
  wall('x', X0, X1, Z0 + T / 2, 10.5, 1, T, [], 'bwall', C);
  wall('z', Z0 + T, Z1 - T, X0 + T / 2, 10.5, 1, T, [], 'bwall', C);
  wall('z', Z0 + T, Z1 - T, X1 - T / 2, 10.5, 1, T, [], 'bwall', C);
  // lajes com buraco em cima de cada escada
  const ix0 = X0 + T, ix1 = X1 - T, iz0 = Z0 + T, iz1 = Z1 - T;
  slab(ix0, ix1, iz0, iz1, 3.5, [LA[0], LA[1], SZ2, SZ], SL);
  slab(ix0, ix1, iz0, iz1, 7, [LB[0], LB[1], SZ2, SZ], SL);
  slab(ix0, ix1, iz0, iz1, 10.5, [LA[0], LA[1], SZ2, SZ], 0x64748b);
  // escadas: térreo→1º (faixa A), 1º→2º (faixa B), 2º→terraço (faixa A)
  stairsNorth(LA[0], LA[1], SZ, 0, ST);
  stairsNorth(LB[0], LB[1], SZ, 3.5, ST);
  stairsNorth(LA[0], LA[1], SZ, 7, ST);
  // corrimãos baixos separando as faixas
  box(LB[0], (SZ + SZ2) / 2, 0.15, 4.9, 4.6, 'rail', 0x78350f, 0);
  // salas internas
  wall('z', iz0, iz1, -1, 0, 3.2, 0.3, [door(-33.5)], 'iwall', CI);
  wall('z', iz0, iz1, -4, 3.5, 3.2, 0.3, [door(-31)], 'iwall', CI);
  wall('x', ix0, -4, -33.5, 3.5, 3.2, 0.3, [door(-9)], 'iwall', CI);
  wall('z', iz0, iz1, 2, 7, 3.2, 0.3, [door(-35)], 'iwall', CI);
  wall('x', 2, 6.5, -33.5, 7, 3.2, 0.3, [door(4.2)], 'iwall', CI);
  // móveis/caixas internos
  box(-9, -37, 1.4, 1.4, 1.4, 'crate', 0xd97706);
  box(5, -37.5, 3, 1, 1, 'crate', 0x92400e);
  box(-10, -29.5, 2, 1, 1, 'crate', 0x92400e, 3.5);
  box(-8, -37.5, 1.4, 1.4, 1.4, 'crate', 0xd97706, 7);
  box(-2, -35.4, 1, 1, 1, 'crate', 0xd97706, 10.5);
}

// ===== BLOCO DE SALAS (sul) com escada externa até o telhado =====
{
  const X0 = -15, X1 = 15, Z0 = 28, Z1 = 42, T = 0.5, C = 0xfde68a, CI = 0xfef3c7;
  wall('x', X0, X1, Z0 + T / 2, 0, 3.5, T, [door(-8), door(8), win(-3), win(3), win(-12), win(12)], 'bwall', C);
  wall('x', X0, X1, Z1 - T / 2, 0, 3.5, T, [door(-8), win(-3), win(3), win(8), win(12)], 'bwall', C);
  wall('z', Z0 + T, Z1 - T, X0 + T / 2, 0, 3.5, T, [door(38), win(32)], 'bwall', C);
  wall('z', Z0 + T, Z1 - T, X1 - T / 2, 0, 3.5, T, [door(32), win(38)], 'bwall', C);
  wall('z', Z0 + T, Z1 - T, 0, 0, 3.2, 0.3, [door(32), door(38)], 'iwall', CI);
  wall('x', X0 + T, X1 - T, 35, 0, 3.2, 0.3, [door(-7.5), door(7.5)], 'iwall', CI);
  slab(X0 + T, X1 - T, Z0 + T, Z1 - T, 3.5, null, 0xb45309);
  // escada externa (lado oeste) subindo para o leste até o telhado
  for (let i = 1; i <= 7; i++) box(X0 - (7 - i + 0.5) * 0.7, 30, 0.7, 2, i * 0.5, 'stair', 0xf59e0b);
  box(-4, 30.5, 1.4, 1.4, 1.4, 'crate', 0xd97706);
  box(7, 39, 1.4, 1.4, 1.4, 'crate', 0xd97706);
  box(-10, 40, 2, 1, 1, 'crate', 0x92400e);
  box(10, 30, 1, 2, 1, 'crate', 0x92400e);
  box(-3, 35, 1, 1, 1, 'crate', 0xd97706, 3.5); // caixa no telhado
}

for (const b of B) {
  b.minX = b.x - b.w / 2; b.maxX = b.x + b.w / 2;
  b.minZ = b.z - b.d / 2; b.maxZ = b.z + b.d / 2;
  b.minY = b.y; b.maxY = b.y + b.h;
}
export const BOXES = B;

export const SPAWNS = [
  [-40, -40], [40, -40], [-40, 40], [40, 40],
  [-40, 0], [40, 0], [-40, -20], [40, 20], [-40, 20], [40, -20],
  [-24, -40], [24, -40], [-24, 40], [24, 40],
  [-8, -8], [8, -8], [-8, 8], [8, 8],
  [-26, 0], [26, 0], [0, -23], [0, 23],
  [-26, -26], [26, 26], [-26, 26], [26, -26],
  [-10, -30], [6, -35], [-11, 32], [10, 37],
].map(([x, z]) => ({ x, y: 0, z, yaw: Math.atan2(x, z) })); // olhando para o centro

// ---------- Colisões ----------
export function pointInBoxes(x, y, z) {
  for (const b of B) if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && y > b.minY && y < b.maxY) return b;
  return null;
}

export function playerHitsBox(x, y, z) {
  const r = PLAYER.radius, h = PLAYER.height;
  for (const b of B) {
    if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ && y + h > b.minY && y < b.maxY) return b;
  }
  return null;
}

// Raio contra caixas e chão. Retorna distância até o primeiro impacto (ou maxDist).
export function rayCast(ox, oy, oz, dx, dy, dz, maxDist = 100) {
  let best = maxDist;
  if (dy < 0) { const t = -oy / dy; if (t > 0 && t < best) best = t; }
  for (const b of B) {
    let tmin = 0, tmax = best;
    const o = [ox, oy, oz], d = [dx, dy, dz], mn = [b.minX, b.minY, b.minZ], mx = [b.maxX, b.maxY, b.maxZ];
    let ok = true;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) { ok = false; break; } continue; }
      let t1 = (mn[i] - o[i]) / d[i], t2 = (mx[i] - o[i]) / d[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) { ok = false; break; }
    }
    if (ok && tmin > 0 && tmin < best) best = tmin;
  }
  return best;
}

export function stepDart(d, dt) {
  d.vy -= (d.g ?? DART_GRAVITY) * dt; // flechas caem mais (d.g)
  d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
}
