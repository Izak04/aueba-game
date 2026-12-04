// AUEBA — convites e cadastro (Etapa 3).
// Convite = link /convite/<código>, de uso único, válido por 7 dias. No banco fica só o hash do código.
// Cada jogador começa com 5 convites e ganha +1 por dia em que joga (máximo de 5 guardados).
// O administrador tem convites ilimitados.
import { novoToken, hashToken, validarApelido, validarEmail, validarSenha, criarContas } from './contas.js';
import { apelidoProibido } from './filtro.js';

export const CONVITE_DIAS = 7;
export const CONVITE_MAX = 5;
const erroPublico = msg => Object.assign(new Error(msg), { publico: true });

// Estado de um convite, em texto simples
const ESTADO = `case
  when c.convites_usado_em is not null then 'usado'
  when c.convites_cancelado_em is not null then 'cancelado'
  when c.convites_expira_em <= now() then 'vencido'
  else 'pendente' end`;

export function criarConvites(db) {
  const contas = criarContas(db);
  return {
    async saldo(usuario) {
      if (usuario.papel === 'administrador') return { ilimitado: true, saldo: null, maximo: CONVITE_MAX };
      const r = await db.um('select usuarios_convite from usuarios where usuarios_id = $1', [usuario.id]);
      return { ilimitado: false, saldo: r ? r.usuarios_convite : 0, maximo: CONVITE_MAX };
    },

    // Gera um convite. Devolve { id, codigo, expira } — o código só existe aqui (no banco fica o hash).
    async gerar(usuario) {
      return db.transacao(async c => {
        if (usuario.papel !== 'administrador') {
          const r = await c.query(`update usuarios set usuarios_convite = usuarios_convite - 1
            where usuarios_id = $1 and usuarios_convite > 0 returning usuarios_convite`, [usuario.id]);
          if (!r.rowCount) throw erroPublico('Você não tem convites agora. Você ganha 1 convite por dia em que joga (até 5).');
        }
        const codigo = novoToken();
        const r = await c.query(`insert into convites (convites_usuario, convites_codigo, convites_expira_em)
          values ($1, $2, now() + make_interval(days => $3)) returning convites_id, convites_expira_em`,
        [usuario.id, hashToken(codigo), CONVITE_DIAS]);
        return { id: r.rows[0].convites_id, codigo, expira: r.rows[0].convites_expira_em };
      });
    },

    async listar(usuarioId) {
      return (await db.todos(`
        select c.convites_id id, c.convites_criado_em criado, c.convites_expira_em expira, ${ESTADO} estado,
               u.usuarios_apelido convidado, c.convites_usado_em usado
        from convites c left join usuarios u on u.usuarios_id = c.convites_usuario_convidado
        where c.convites_usuario = $1 order by c.convites_criado_em desc limit 100`, [usuarioId]));
    },

    // Cancela um convite pendente e devolve o convite ao saldo (até o máximo)
    async cancelar(usuario, id) {
      return db.transacao(async c => {
        const r = await c.query(`update convites set convites_cancelado_em = now()
          where convites_id = $1 and convites_usuario = $2 and convites_usado_em is null
            and convites_cancelado_em is null and convites_expira_em > now() returning convites_id`, [id, usuario.id]);
        if (!r.rowCount) throw erroPublico('Esse convite não pode mais ser cancelado.');
        if (usuario.papel !== 'administrador')
          await c.query(`update usuarios set usuarios_convite = least(usuarios_convite + 1, $2) where usuarios_id = $1`, [usuario.id, CONVITE_MAX]);
        return true;
      });
    },

    // Confere um código de convite (para a página de cadastro). Devolve { convidadoPor } ou { erro }.
    async ver(codigo) {
      if (!codigo || codigo.length > 100) return { erro: 'Convite não encontrado. Confira o link.' };
      const r = await db.um(`select ${ESTADO} estado, u.usuarios_apelido apelido
        from convites c join usuarios u on u.usuarios_id = c.convites_usuario where c.convites_codigo = $1`, [hashToken(codigo)]);
      if (!r) return { erro: 'Convite não encontrado. Confira o link.' };
      if (r.estado === 'usado') return { erro: 'Esse convite já foi usado. Peça um novo a quem convidou você.' };
      if (r.estado === 'cancelado') return { erro: 'Esse convite foi cancelado. Peça um novo a quem convidou você.' };
      if (r.estado === 'vencido') return { erro: 'Esse convite venceu (eles valem 7 dias). Peça um novo a quem convidou você.' };
      return { convidadoPor: r.apelido };
    },

    // Cria a conta a partir de um convite. Tudo numa transação: o convite só é gasto se a conta for criada.
    async cadastrar({ codigo, apelido, email, senha, aceite }) {
      const erro = validarApelido(apelido) || apelidoProibido(apelido) || validarEmail(email) || validarSenha(senha);
      if (erro) throw erroPublico(erro);
      if (aceite !== true) throw erroPublico('Para criar a conta, é preciso aceitar os Termos de Uso e a Política de Privacidade.');
      return db.transacao(async c => {
        const r = await c.query(`select c.convites_id, ${ESTADO} estado from convites c
          where c.convites_codigo = $1 for update`, [hashToken(String(codigo || ''))]);
        const conv = r.rows[0];
        if (!conv || conv.estado !== 'pendente') {
          const v = await this.ver(codigo);
          throw erroPublico(v.erro || 'Convite inválido.');
        }
        const u = await contas.criarUsuario({ apelido, email, senha }, c);
        await c.query(`update convites set convites_usado_em = now(), convites_usuario_convidado = $2 where convites_id = $1`,
          [conv.convites_id, u.usuarios_id]);
        return u;
      });
    },

    // +1 convite no primeiro dia (horário de Brasília) em que a pessoa joga. Devolve true se ganhou.
    // Será chamado pelo jogo a partir da Etapa 4 (quando entrar numa partida exigir login).
    async ganharDoDia(usuarioId) {
      const r = await db.q(`update usuarios set usuarios_convite = usuarios_convite + 1,
          usuarios_dia_convite = (now() at time zone 'America/Sao_Paulo')::date
        where usuarios_id = $1 and usuarios_papel <> 'administrador' and usuarios_convite < $2
          and (usuarios_dia_convite is null or usuarios_dia_convite < (now() at time zone 'America/Sao_Paulo')::date)`,
      [usuarioId, CONVITE_MAX]);
      return r.rowCount > 0;
    },

    // Para o painel: todos os convites, com quem convidou e quem entrou
    async todos(limite = 300) {
      return db.todos(`
        select c.convites_id id, a.usuarios_apelido autor, c.convites_criado_em criado, c.convites_expira_em expira,
               ${ESTADO} estado, u.usuarios_apelido convidado
        from convites c join usuarios a on a.usuarios_id = c.convites_usuario
        left join usuarios u on u.usuarios_id = c.convites_usuario_convidado
        order by c.convites_criado_em desc limit $1`, [limite]);
    },
  };
}
