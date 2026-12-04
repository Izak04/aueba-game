// AUEBA — visitantes (ajuste temporário, Etapa 13): testar o jogo sem cadastro, só na sala "Mundo Aberto".
// O visitante escolhe um nome de uma lista sorteada (nunca digita) e monta o personagem. Nada vai para o banco:
// a entrada fica só na memória do servidor e num cookie temporário. Não conta no ranking da semana.
// Para desligar: SALA_TESTE=nao em /etc/aueba.env e reiniciar o serviço.
import crypto from 'node:crypto';

export const VISITANTE_COOKIE = 'aueba_visitante';
export const VISITANTE_HORAS = 12;
export const SALA_TESTE_LIGADA = process.env.SALA_TESTE !== 'nao';
export const SALA_TESTE = { nome: 'mundo-aberto', titulo: 'Mundo Aberto', minutos: 15 };

// Todos com espaço no nome: apelido de conta não tem espaço, então ninguém se passa por um jogador cadastrado.
export const NOMES_VISITANTE = [
  'Jabuticaba XI', 'Torresmo Aloprado', 'Guaxinim Adúltero', 'Bolo de Cenoura', 'Farmador de Aura',
  'Pamonha Turbo', 'Capivara Zen', 'Coxinha Blindada', 'Pastel de Vento', 'Tio do Churrasco',
  'Pão de Queijo III', 'Brigadeiro Ninja', 'Tatu Bolado', 'Galinha Pistola', 'Mandioca Brava',
  'Paçoca Radical', 'Chinelo Voador', 'Boleto Vencido', 'Café Requentado', 'Pinguim Suado',
  'Abacaxi de Gravata', 'Marmita Fria', 'Vovó Headshot', 'Rapadura Ácida', 'Pudim Sem Furo',
  'Bode Expiatório', 'Lagartixa Fitness', 'Picolé de Alho', 'Sagui Nervoso', 'Pipoca Queimada',
  'Quiabo Escorregadio', 'Cuscuz Supremo', 'Jacaré de Pantufa', 'Panetone Fora de Época', 'Farofa Explosiva',
  'Meia Furada', 'Tamanduá Elegante', 'Acerola Atômica', 'Feijão Tropeiro', 'Urubu Vegano',
  'Biscoito ou Bolacha', 'Caramelo Vira-Lata', 'Preguiça Veloz', 'Goiabada Cascão', 'Repolho Místico',
  'Tucano Desempregado', 'Sorvete no Asfalto', 'Queijo Coalho 2000', 'Tapioca do Caos', 'Mosquito Gourmet',
  'Avestruz Discreto', 'Melancia Quadrada', 'Pombo Influencer', 'Chuchu com Wi-Fi', 'Empada Fantasma',
  'Rei do Miojo', 'Cotonete Samurai', 'Siri na Lata', 'Beterraba Furiosa', 'Dentista de Tubarão',
];
export function sortearNomes(n = 8) {
  const l = [...NOMES_VISITANTE];
  for (let i = l.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [l[i], l[j]] = [l[j], l[i]]; }
  return l.slice(0, n);
}

export function criarVisitantes() {
  const porToken = new Map(); // token -> visitante
  let proximo = 1;
  const vence = v => Date.now() - v.criado > VISITANTE_HORAS * 3600000;
  setInterval(() => { for (const [t, v] of porToken) if (vence(v)) porToken.delete(t); }, 600000).unref();
  return {
    // null se o nome não for da lista. O id é um texto, para nunca se confundir com o de uma conta.
    entrar(nome) {
      if (!NOMES_VISITANTE.includes(nome)) return null;
      const token = crypto.randomBytes(24).toString('base64url');
      porToken.set(token, { id: 'visitante-' + proximo++, apelido: nome, papel: 'visitante', visitante: true, visual: null, criado: Date.now() });
      return token;
    },
    ler(token) { const v = token && porToken.get(token); return v && !vence(v) ? v : null; },
    sair(token) { porToken.delete(token); },
  };
}
export const cookieVisitante = (token, https) =>
  `${VISITANTE_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? VISITANTE_HORAS * 3600 : 0}` + (https ? '; Secure' : '');
