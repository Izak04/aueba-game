-- AUEBA — estrutura inicial do banco.
-- Convenção: tabelas em minúsculas e no plural; colunas no singular, no formato <tabela>_<atributo>;
-- chave primária <tabela>_id; chave estrangeira <tabela>_<entidade no singular>.
-- Quando uma tabela tem duas chaves para a mesma tabela, a segunda ganha o papel no fim
-- (ex.: convites_usuario = quem convidou; convites_usuario_convidado = quem entrou).
-- Sem acentos nos nomes. Datas e horas em timestamptz.

-- ---------------- Contas ----------------
create table usuarios (
  usuarios_id                bigint generated always as identity primary key,
  usuarios_apelido           text not null check (char_length(usuarios_apelido) between 3 and 16),
  usuarios_email             text not null check (char_length(usuarios_email) between 3 and 254),
  usuarios_senha             text not null,                       -- hash scrypt, nunca a senha
  usuarios_papel             text not null default 'jogador' check (usuarios_papel in ('jogador', 'administrador')),
  usuarios_visual            text,                                -- código do visual do personagem
  usuarios_convite           integer not null default 5 check (usuarios_convite >= 0), -- saldo de convites
  usuarios_dia_convite       date,                                -- último dia em que ganhou +1 convite por jogar
  usuarios_termo_aceito_em   timestamptz not null,                -- aceite dos Termos e da Privacidade
  usuarios_criado_em         timestamptz not null default now(),
  usuarios_acesso_em         timestamptz                          -- último login
);
create unique index usuarios_apelido_unico on usuarios (lower(usuarios_apelido));
create unique index usuarios_email_unico on usuarios (lower(usuarios_email));

create table sessoes (
  sessoes_id          bigint generated always as identity primary key,
  sessoes_usuario     bigint not null references usuarios (usuarios_id) on delete cascade,
  sessoes_token       text not null unique,                       -- hash sha-256 do token do cookie
  sessoes_criada_em   timestamptz not null default now(),
  sessoes_expira_em   timestamptz not null,
  sessoes_uso_em      timestamptz not null default now()          -- último uso
);
create index sessoes_usuario_idx on sessoes (sessoes_usuario);

create table convites (
  convites_id                 bigint generated always as identity primary key,
  convites_usuario            bigint not null references usuarios (usuarios_id) on delete cascade, -- quem convidou
  convites_codigo             text not null unique,               -- hash sha-256 do código do link
  convites_criado_em          timestamptz not null default now(),
  convites_expira_em          timestamptz not null,
  convites_usado_em           timestamptz,
  convites_usuario_convidado  bigint unique references usuarios (usuarios_id) on delete set null, -- quem entrou
  convites_cancelado_em       timestamptz
);
create index convites_usuario_idx on convites (convites_usuario);

create table recuperacoes (
  recuperacoes_id         bigint generated always as identity primary key,
  recuperacoes_usuario    bigint not null references usuarios (usuarios_id) on delete cascade,
  recuperacoes_token      text not null unique,                   -- hash sha-256 do token do e-mail
  recuperacoes_criada_em  timestamptz not null default now(),
  recuperacoes_expira_em  timestamptz not null,
  recuperacoes_usada_em   timestamptz
);
create index recuperacoes_usuario_idx on recuperacoes (recuperacoes_usuario);

create table punicoes (
  punicoes_id             bigint generated always as identity primary key,
  punicoes_usuario        bigint not null references usuarios (usuarios_id) on delete cascade, -- quem foi punido
  punicoes_usuario_autor  bigint references usuarios (usuarios_id) on delete set null,        -- administrador
  punicoes_tipo           text not null check (punicoes_tipo in ('suspensao', 'banimento')),
  punicoes_motivo         text not null default '',
  punicoes_criada_em      timestamptz not null default now(),
  punicoes_termina_em     timestamptz,                            -- vazio = sem fim (banimento)
  punicoes_revogada_em    timestamptz
);
create index punicoes_usuario_idx on punicoes (punicoes_usuario);

create table denuncias (
  denuncias_id                  bigint generated always as identity primary key,
  denuncias_usuario             bigint references usuarios (usuarios_id) on delete set null,          -- quem denunciou
  denuncias_usuario_denunciado  bigint not null references usuarios (usuarios_id) on delete cascade,
  denuncias_motivo              text not null,
  denuncias_sala                text,                             -- nome da sala, se houver
  denuncias_criada_em           timestamptz not null default now(),
  denuncias_resolvida_em        timestamptz
);

-- ---------------- Mapas ----------------
create table mapas (
  mapas_id            bigint generated always as identity primary key,
  mapas_chave         text not null unique check (mapas_chave ~ '^[a-z0-9_-]{1,40}$'), -- usada nos endereços
  mapas_nome          text not null,
  mapas_largura       integer not null check (mapas_largura between 1 and 512),   -- sx
  mapas_altura        integer not null check (mapas_altura between 1 and 96),     -- sy
  mapas_profundidade  integer not null check (mapas_profundidade between 1 and 512), -- sz
  mapas_mar           integer not null default 12,
  mapas_dado          bytea not null,                             -- blocos em RLE (o mesmo do arquivo, sem base64)
  mapas_usuario       bigint references usuarios (usuarios_id) on delete set null, -- quem salvou por último
  mapas_criado_em     timestamptz not null default now(),
  mapas_atualizado_em timestamptz not null default now()
);

-- ---------------- Salas, partidas e ranking ----------------
create table salas (
  salas_id          bigint generated always as identity primary key,
  salas_nome        text not null,
  salas_usuario     bigint references usuarios (usuarios_id) on delete set null, -- dono (vazio = criada pelo administrador antigo)
  salas_mapa        bigint references mapas (mapas_id) on delete set null,       -- vazio = arena clássica
  salas_modo        text not null,
  salas_minuto      integer not null,                                         -- duração da rodada
  salas_com_senha   boolean not null default false,                          -- a senha em si fica só na memória
  salas_criada_em   timestamptz not null default now(),
  salas_fechada_em  timestamptz
);

create table partidas (
  partidas_id            bigint generated always as identity primary key,
  partidas_sala          bigint references salas (salas_id) on delete set null,
  partidas_mapa          bigint references mapas (mapas_id) on delete set null,
  partidas_modo          text not null,
  partidas_iniciada_em   timestamptz not null default now(),
  partidas_terminada_em  timestamptz
);

create table participacoes (
  participacoes_id         bigint generated always as identity primary key,
  participacoes_partida    bigint not null references partidas (partidas_id) on delete cascade,
  participacoes_usuario    bigint not null references usuarios (usuarios_id) on delete cascade,
  participacoes_time       smallint,                              -- vazio = sem time
  participacoes_entrou_em  timestamptz not null default now(),
  participacoes_saiu_em    timestamptz,
  participacoes_derrubada  integer not null default 0,            -- quantas derrubadas fez
  participacoes_queda      integer not null default 0,            -- quantas vezes caiu
  participacoes_bilus      integer not null default 0             -- pontos de Bilus desintegrados
);
create index participacoes_partida_idx on participacoes (participacoes_partida);
create index participacoes_usuario_idx on participacoes (participacoes_usuario);

create table pontuacoes (
  pontuacoes_id         bigint generated always as identity primary key,
  pontuacoes_usuario    bigint not null references usuarios (usuarios_id) on delete cascade,
  pontuacoes_semana     date not null,                            -- segunda-feira da semana (horário de Brasília)
  pontuacoes_valor      integer not null default 0,               -- pontos no ranking
  pontuacoes_derrubada  integer not null default 0,
  pontuacoes_bilus      integer not null default 0,
  pontuacoes_atualizada_em timestamptz not null default now(),
  unique (pontuacoes_usuario, pontuacoes_semana)
);
create index pontuacoes_semana_valor_idx on pontuacoes (pontuacoes_semana, pontuacoes_valor desc);

-- ---------------- Configurações ----------------
create table configuracoes (
  configuracoes_id           bigint generated always as identity primary key,
  configuracoes_chave        text not null unique,
  configuracoes_valor        jsonb not null,
  configuracoes_atualizada_em timestamptz not null default now()
);
