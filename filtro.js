// AUEBA — filtro de apelidos: palavrões e nomes reservados.
// O apelido é "normalizado" antes de comparar: minúsculas, sem acento, números trocados por letras
// (4→a, 3→e, 1→i, 0→o, 5→s, 7→t), sem "_" e sem letras repetidas ("puuuta" → "puta").
// Três listas: RAIZES valem em qualquer parte do apelido; PALAVRAS só valem como um pedaço inteiro
// (pedaços separados por "_" ou números); COMECOS valem no começo de um pedaço. Assim nomes inocentes
// passam ("computador", "cuspidor", "pintor", "Rolando", "Fagundes", "analista").
// O administrador pode suspender ou banir quem passar pelo filtro com um apelido ofensivo.

const RAIZES = [
  'porra', 'caralh', 'carai', 'buceta', 'boceta', 'bucet', 'xoxota', 'xota', 'xereca', 'piroca', 'punheta', 'siririca',
  'foder', 'fodid', 'fodas', 'merd', 'bosta', 'bostinh', 'putinh', 'cacete', 'arromb', 'vagabund', 'safad', 'viadinh', 'viadao',
  'corno', 'chifrud', 'babaca', 'otari', 'imbecil', 'idiota', 'retardad', 'escrot', 'desgracad',
  'filhadaputa', 'fdp', 'vsf', 'vtnc', 'tomanocu', 'pqp', 'cuzao', 'cuzinh', 'putaria',
  'prostitut', 'rapariga', 'periguete', 'crioul', 'sapatao', 'traveco', 'nazist', 'hitler',
  'estupr', 'pedofil', 'suicid', 'cocaina', 'maconh',
  'fuck', 'shit', 'bitch', 'pussy', 'whore', 'slut', 'nigg', 'nazi',
];
const PALAVRAS = ['cu', 'cus', 'pau', 'rola', 'pinto', 'bicha', 'anus', 'anal', 'sex', 'dick', 'cock', 'fag', 'rape'];
const COMECOS = ['puta', 'puto', 'viado', 'porn', 'sexo'];
// Nomes que só o administrador pode usar (evita alguém se passar pela equipe)
const RESERVADOS = ['admin', 'administrador', 'moderador', 'moderacao', 'aueba', 'suporte', 'sistema', 'oficial', 'equipe'];

const LEET = { 4: 'a', '@': 'a', 3: 'e', 1: 'i', '!': 'i', 0: 'o', 5: 's', $: 's', 7: 't' };
const semAcento = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const semRepetidas = s => s.replace(/(.)\1+/g, '$1');

export function normalizar(apelido) {
  const base = semAcento(String(apelido || '').toLowerCase());
  return semRepetidas(base.replace(/[0-9@!$]/g, c => LEET[c] || c).replace(/[^a-z]/g, ''));
}
function pedacos(apelido) {
  return semAcento(String(apelido || '').toLowerCase()).split(/[_0-9]+/).map(p => semRepetidas(p.replace(/[^a-z]/g, ''))).filter(Boolean);
}

// Devolve uma mensagem se o apelido não pode ser usado; null se está tudo bem.
export function apelidoProibido(apelido, { administrador = false } = {}) {
  const n = normalizar(apelido);
  const ps = pedacos(apelido);
  const ruim = RAIZES.some(r => n.includes(semRepetidas(r)))
    || ps.some(p => PALAVRAS.includes(p) || COMECOS.some(c => p.startsWith(c)));
  if (ruim) return 'Esse apelido não é permitido. Escolha outro.';
  if (!administrador && RESERVADOS.some(r => n.includes(r))) return 'Esse apelido é reservado. Escolha outro.';
  return null;
}
