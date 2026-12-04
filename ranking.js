// AUEBA — ranking semanal (a semana começa na segunda-feira, 00:00, horário de Brasília).
// Pontos = derrubadas de outras contas + pontos de Bilus desintegrados. Somados na hora, na semana atual.
// Robôs de Treino não têm conta, então nunca somam (nem dão pontos a quem os derruba).
const SEMANA = `date_trunc('week', now() at time zone 'America/Sao_Paulo')::date`;

export function criarRanking(db) {
  return {
    semanaAtual: async () => (await db.um(`select ${SEMANA} semana`)).semana,
    // Top N da semana: [{ posicao, apelido, pontos }]. Empate: mesma posição; quem chegou primeiro aparece antes.
    async top(n = 20) {
      return db.todos(`
        select rank() over (order by p.pontuacoes_valor desc)::int posicao, u.usuarios_apelido apelido, p.pontuacoes_valor pontos
        from pontuacoes p join usuarios u on u.usuarios_id = p.pontuacoes_usuario
        where p.pontuacoes_semana = ${SEMANA} and p.pontuacoes_valor > 0
        order by p.pontuacoes_valor desc, p.pontuacoes_atualizada_em asc limit $1`, [n]);
    },
    // +1 derrubada (e +1 ponto) para a conta, na semana atual
    somarDerrubada: usuarioId => db.q(`
      insert into pontuacoes (pontuacoes_usuario, pontuacoes_semana, pontuacoes_valor, pontuacoes_derrubada)
      values ($1, ${SEMANA}, 1, 1)
      on conflict (pontuacoes_usuario, pontuacoes_semana) do update set pontuacoes_valor = pontuacoes.pontuacoes_valor + 1,
        pontuacoes_derrubada = pontuacoes.pontuacoes_derrubada + 1, pontuacoes_atualizada_em = now()`, [usuarioId]),
    // Pontos de Bilus desintegrados (modo Bilus, Etapa 11): Bilus e Bilinho 1, Cuspidor 2, Bilão 5
    somarBilus: (usuarioId, pontos) => db.q(`
      insert into pontuacoes (pontuacoes_usuario, pontuacoes_semana, pontuacoes_valor, pontuacoes_bilus)
      values ($1, ${SEMANA}, $2, $2)
      on conflict (pontuacoes_usuario, pontuacoes_semana) do update set pontuacoes_valor = pontuacoes.pontuacoes_valor + $2,
        pontuacoes_bilus = pontuacoes.pontuacoes_bilus + $2, pontuacoes_atualizada_em = now()`, [usuarioId, pontos]),
    // Intervalo da semana atual, para mostrar ("de 23/11 a 29/11")
    intervalo: async () => db.um(`select ${SEMANA} inicio, ${SEMANA} + 6 fim`),
    // Posição e pontos de uma conta na semana ({ posicao: null, pontos: 0 } se ainda não pontuou)
    async de(usuarioId) {
      const r = await db.um(`
        select posicao, pontos from (
          select p.pontuacoes_usuario u, rank() over (order by p.pontuacoes_valor desc)::int posicao, p.pontuacoes_valor pontos
          from pontuacoes p where p.pontuacoes_semana = ${SEMANA} and p.pontuacoes_valor > 0) x
        where u = $1`, [usuarioId]);
      return r || { posicao: null, pontos: 0 };
    },
  };
}
