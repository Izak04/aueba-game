// AUEBA — moderação pelo painel (Etapa 8): lista de jogadores, ficha, punições e denúncias.
// O efeito no jogo (derrubar a conexão e limpar o cache de sessão) fica no server.js.
const erro = msg => Object.assign(new Error(msg), { publico: true });
export const DIAS_SUSPENSAO = [1, 3, 7, 30];

// Punição em vigor de cada conta (a mais forte): banimento > suspensão que termina mais tarde
const PUNICAO_DE = (alias) => `(
  select json_build_object('tipo', p.punicoes_tipo, 'ate', p.punicoes_termina_em, 'motivo', p.punicoes_motivo)
  from punicoes p where p.punicoes_usuario = ${alias}.usuarios_id and p.punicoes_revogada_em is null
    and (p.punicoes_termina_em is null or p.punicoes_termina_em > now())
  order by (p.punicoes_tipo = 'banimento') desc, p.punicoes_termina_em desc nulls first limit 1)`;
const SEMANA = `date_trunc('week', now() at time zone 'America/Sao_Paulo')::date`;

export function criarModeracao(db) {
  return {
    // Lista de contas (busca por apelido ou e-mail), as mais novas primeiro
    async listar(busca = '', limite = 200) {
      const b = String(busca || '').trim().toLowerCase().slice(0, 60);
      return db.todos(`
        select u.usuarios_id id, u.usuarios_apelido apelido, u.usuarios_email email, u.usuarios_papel papel,
               u.usuarios_criado_em criado, u.usuarios_acesso_em acesso,
               (select a.usuarios_apelido from convites c join usuarios a on a.usuarios_id = c.convites_usuario
                 where c.convites_usuario_convidado = u.usuarios_id) convidado_por,
               (select count(*)::int from convites c where c.convites_usuario = u.usuarios_id and c.convites_usado_em is not null) convidou,
               coalesce((select pontuacoes_valor from pontuacoes where pontuacoes_usuario = u.usuarios_id and pontuacoes_semana = ${SEMANA}), 0) pontos,
               (select count(*)::int from denuncias d where d.denuncias_usuario_denunciado = u.usuarios_id and d.denuncias_resolvida_em is null) denuncias,
               ${PUNICAO_DE('u')} punicao
        from usuarios u
        where $1 = '' or lower(u.usuarios_apelido) like '%' || $1 || '%' or lower(u.usuarios_email) like '%' || $1 || '%'
        order by u.usuarios_criado_em desc limit $2`, [b, limite]);
    },

    // Ficha de uma conta: quem convidou, quem ela convidou, punições e denúncias recebidas
    async ficha(id) {
      const u = await db.um(`select u.usuarios_id id, u.usuarios_apelido apelido, u.usuarios_email email, u.usuarios_papel papel,
          u.usuarios_criado_em criado, u.usuarios_acesso_em acesso, u.usuarios_convite convites, ${PUNICAO_DE('u')} punicao,
          (select count(*)::int from participacoes where participacoes_usuario = u.usuarios_id) partidas
        from usuarios u where u.usuarios_id = $1`, [id]);
      if (!u) return null;
      u.convidado_por = await db.um(`select a.usuarios_id id, a.usuarios_apelido apelido, c.convites_usado_em quando
        from convites c join usuarios a on a.usuarios_id = c.convites_usuario where c.convites_usuario_convidado = $1`, [id]);
      u.convidou = await db.todos(`select n.usuarios_id id, n.usuarios_apelido apelido, c.convites_usado_em quando
        from convites c join usuarios n on n.usuarios_id = c.convites_usuario_convidado
        where c.convites_usuario = $1 order by c.convites_usado_em`, [id]);
      u.punicoes = await db.todos(`select p.punicoes_id id, p.punicoes_tipo tipo, p.punicoes_motivo motivo, p.punicoes_criada_em criada,
          p.punicoes_termina_em termina, p.punicoes_revogada_em revogada, a.usuarios_apelido autor
        from punicoes p left join usuarios a on a.usuarios_id = p.punicoes_usuario_autor
        where p.punicoes_usuario = $1 order by p.punicoes_criada_em desc`, [id]);
      u.denuncias = await db.todos(`select d.denuncias_id id, d.denuncias_motivo motivo, d.denuncias_sala sala, d.denuncias_criada_em criada,
          d.denuncias_resolvida_em resolvida, a.usuarios_apelido autor
        from denuncias d left join usuarios a on a.usuarios_id = d.denuncias_usuario
        where d.denuncias_usuario_denunciado = $1 order by d.denuncias_criada_em desc limit 50`, [id]);
      return u;
    },

    // Suspende (dias) ou bane uma conta. Apaga as sessões dela (o servidor derruba a conexão do jogo).
    async punir(id, autorId, { tipo, dias, motivo }) {
      if (!['suspensao', 'banimento'].includes(tipo)) throw erro('Escolha suspender ou banir.');
      motivo = String(motivo || '').trim().slice(0, 200);
      if (motivo.length < 3) throw erro('Escreva o motivo (ele aparece para a pessoa quando ela tentar entrar).');
      if (tipo === 'suspensao' && !DIAS_SUSPENSAO.includes(Number(dias))) throw erro('Escolha por quantos dias suspender.');
      const alvo = await db.um('select usuarios_papel papel, usuarios_apelido apelido from usuarios where usuarios_id = $1', [id]);
      if (!alvo) throw erro('Conta não encontrada.');
      if (alvo.papel === 'administrador') throw erro('Contas de administrador não podem ser punidas.');
      await db.transacao(async c => {
        await c.query(`insert into punicoes (punicoes_usuario, punicoes_usuario_autor, punicoes_tipo, punicoes_motivo, punicoes_termina_em)
          values ($1, $2, $3, $4, ${tipo === 'suspensao' ? `now() + make_interval(days => $5)` : 'null'})`,
        tipo === 'suspensao' ? [id, autorId, tipo, motivo, Number(dias)] : [id, autorId, tipo, motivo]);
        await c.query('delete from sessoes where sessoes_usuario = $1', [id]);
      });
      return alvo.apelido;
    },

    // Desfaz as punições em vigor de uma conta
    async revogar(id) {
      const r = await db.q(`update punicoes set punicoes_revogada_em = now() where punicoes_usuario = $1 and punicoes_revogada_em is null
        and (punicoes_termina_em is null or punicoes_termina_em > now())`, [id]);
      return r.rowCount;
    },

    // Denúncias (criadas pelos jogadores na Etapa 9): abertas primeiro
    denuncias: (todas = false) => db.todos(`
      select d.denuncias_id id, d.denuncias_motivo motivo, d.denuncias_sala sala, d.denuncias_criada_em criada, d.denuncias_resolvida_em resolvida,
             a.usuarios_apelido autor, v.usuarios_id denunciado_id, v.usuarios_apelido denunciado, ${PUNICAO_DE('v')} punicao
      from denuncias d left join usuarios a on a.usuarios_id = d.denuncias_usuario
      join usuarios v on v.usuarios_id = d.denuncias_usuario_denunciado
      where $1 or d.denuncias_resolvida_em is null
      order by d.denuncias_resolvida_em nulls first, d.denuncias_criada_em desc limit 300`, [todas]),
    resolverDenuncia: async id => (await db.q('update denuncias set denuncias_resolvida_em = now() where denuncias_id = $1 and denuncias_resolvida_em is null', [id])).rowCount > 0,
  };
}
