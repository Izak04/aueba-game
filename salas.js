// AUEBA — salas criadas pelos jogadores (Etapa 6): senha da sala e registro no banco (tabela salas).
// Etapa 7: partidas (uma por rodada) e participações (uma por pessoa em cada partida).
// A sala em si (partida, jogadores) vive na memória do servidor (class Room em server.js).
import crypto from 'node:crypto';
import { PALAVRAS_SENHA } from './public/shared/game-data.js';

// Senha fácil de ditar: palavra + hífen + 3 números (ex.: PIPA-472)
export function gerarSenhaSala() {
  const palavra = PALAVRAS_SENHA[crypto.randomInt(PALAVRAS_SENHA.length)];
  return `${palavra}-${String(crypto.randomInt(1000)).padStart(3, '0')}`;
}

export function criarSalasDb(db) {
  return {
    // Registra a sala aberta e devolve o id (salas_id). Mapa "classic" (arena clássica) fica sem mapa no banco.
    async registrar({ nome, usuarioId, mapaChave, modo, minutos, comSenha }) {
      const r = await db.um(`insert into salas (salas_nome, salas_usuario, salas_mapa, salas_modo, salas_minuto, salas_com_senha)
        values ($1, $2, (select mapas_id from mapas where mapas_chave = $3), $4, $5, $6) returning salas_id`,
      [nome, usuarioId, mapaChave, modo, minutos, comSenha]);
      return r.salas_id;
    },
    fechar: id => db.q('update salas set salas_fechada_em = now() where salas_id = $1 and salas_fechada_em is null', [id]),
    // ----- Partidas e participações (Etapa 7). Partida = uma rodada de uma sala, com gente jogando. -----
    iniciarPartida: async (salaId, mapaChave, modo) => (await db.um(`insert into partidas (partidas_sala, partidas_mapa, partidas_modo)
      values ($1, (select mapas_id from mapas where mapas_chave = $2), $3) returning partidas_id`, [salaId, mapaChave, modo])).partidas_id,
    terminarPartida: id => db.q('update partidas set partidas_terminada_em = now() where partidas_id = $1 and partidas_terminada_em is null', [id]),
    entrar: async (partidaId, usuarioId, time) => (await db.um(`insert into participacoes (participacoes_partida, participacoes_usuario, participacoes_time)
      values ($1, $2, $3) returning participacoes_id`, [partidaId, usuarioId, time >= 0 ? time : null])).participacoes_id,
    sair: (id, { derrubada = 0, queda = 0, bilus = 0 }) => db.q(`update participacoes set participacoes_saiu_em = now(),
      participacoes_derrubada = $2, participacoes_queda = $3, participacoes_bilus = $4 where participacoes_id = $1 and participacoes_saiu_em is null`,
    [id, derrubada, queda, bilus]),
    // ao ligar: fecha partidas e participações que ficaram abertas (o servidor caiu ou reiniciou no meio)
    fecharTudoAberto: async () => {
      await db.q('update participacoes set participacoes_saiu_em = now() where participacoes_saiu_em is null');
      await db.q('update partidas set partidas_terminada_em = now() where partidas_terminada_em is null');
    },
    // Ao ligar o servidor, nenhuma sala da memória sobreviveu: marca as que ficaram abertas no banco
    fecharTodasAbertas: () => db.q('update salas set salas_fechada_em = now() where salas_fechada_em is null'),
  };
}
