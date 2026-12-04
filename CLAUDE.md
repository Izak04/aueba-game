# CLAUDE.md — AUEBA

Contexto para continuar o desenvolvimento no Claude Code. **Na cópia pública** (github.com/obreve/aueba-game), este é o guia usado para desenvolver o site aueba.com.br: as partes sobre o servidor de produção (seções 17 e 20) descrevem aquele servidor, não o seu. Este arquivo descreve **o estado atual do jogo**, **como ele funciona por dentro** e **as decisões e preferências do dono do projeto**. Leia tudo antes de mudar algo.

---

## 1. O que é

Jogo de tiro **multiplayer no navegador**, leve, com visual de blocos (Minecraft/Roblox) e personagens de brinquedo com roupa de paintball. Os jogadores usam **blasters de dardos de espuma**.

**Nome e história:** o jogo se chama **AUEBA** (renomeado em 2026-11-27 em tudo: textos, pasta `/home/obreve/aueba`, serviço `aueba`, `/etc/aueba.env`, nginx e chaves do navegador). A AUEBA é um grupo de elite de soldados especiais. Os **Bilus**, uma raça alienígena de gosma, invadiram **Guaréba City**, e os Auebas precisam limpar a cidade. Os **Robôs de Treino** são o modo de treino. **Não use mais o nome antigo do jogo em lugar nenhum** (era uma marca registrada de terceiros). A única lembrança dele no código é a migração das chaves do `localStorage` em `character.js`, que monta o nome antigo em partes.

O jogo começou numa rede local de escola e fez sucesso. **Agora está online** em **https://aueba.com.br** (e `www.`, que redireciona), num VPS Debian 13 da KingHost: 1 vCPU, 1 GB de RAM + 4 GB de swap, UFW com 22/80/443. **Este repositório é a cópia de produção** (`/home/obreve/aueba`).

O jogo tem hoje:
- servidor **Node.js**, com WebSocket próprio. **Única dependência npm: `pg`** (banco PostgreSQL), instalada com `npm install`;
- **banco PostgreSQL** (`banco.js` + migrações em `banco/`), fonte dos mapas e das contas;
- **jogo fechado** (Etapa 4): só joga quem tem conta, e só cria conta quem tem convite;
- **home pública** em `/` (Etapa 5): história, os Bilus e um soldado em 3D, modos de jogo e ranking da semana;
- cliente em **Three.js r187** (pasta `public/vendor/`), servido pelo mesmo servidor;
- **sala "Mundo Aberto" para visitantes sem cadastro** (Etapa 13, temporária);
- **salas criadas pelos jogadores** (Etapa 6): 1 por conta, até **10 salas** e **30 jogadores** por sala, abertas ou com **senha**; com **times** (0, 2, 3 ou 4) e **uniformes por time**;
- **dois tipos de mapa**: a *Arena clássica* (caixas) e **mapas de blocos** (voxel, até 288×288×48), com gerador de terreno e **editor no modo criativo**;
- **criador de personagem**: rosto, pele, cabelo, roupa, capacete e lente;
- **painel do administrador** em `/admin`, com as abas *Configurações do jogo* e *Editor de mapas*.

## 2. Preferências do dono (respeitar sempre)

- **Idioma:** todo texto visível no jogo, no painel, nos logs e nos comentários do código é em **português do Brasil**. Escreva para leigos, de forma direta.
- **Termos:** use **"jogadores"**, nunca "alunos". Use **"administrador"**, nunca "professor".
- **Cinetose:** o dono tem enjoo de movimento. Isso é **requisito de produto**, não um detalhe. **Nunca** acrescente:
  - balanço de câmera ao andar ou correr;
  - tremida de tela ou recuo que mexa a câmera;
  - mudança de FOV ao correr;
  - flashes fortes de tela inteira.

  Mantenha sempre:
  - a **mira fixa no centro**;
  - a câmera suave ao subir degraus (`me.viewY`);
  - a opção de 3ª pessoa;
  - os ajustes de FOV, sensibilidade e mira.

  O flash de dano é só uma vinheta fraca nas bordas. As explosões são uma esfera que some rápido, sem mexer a câmera.
- **Leve e simples:** no servidor, só o `pg` como dependência (exceção aceita pelo dono para o PostgreSQL); nada de outras bibliotecas sem pedir. Sem passo de build no cliente (módulos ES servidos direto). Pense em PCs fracos.
- **Funcional e testado:** o dono valida pelo visual. Antes de entregar, teste no navegador headless (veja a seção 13) e confira as capturas.
- **Iteração visual:** o dono pede ajustes finos de aparência, como o formato do rabo de cavalo. Faça a mudança, tire uma captura, confira e só então entregue.

## 3. Como rodar

```bash
npm install               # só na primeira vez (instala o pg em node_modules/)
DATABASE_URL='postgresql:///aueba?host=/var/run/postgresql' node server.js   # porta 3000
```

- **O servidor exige o banco.** Sem `DATABASE_URL`, ou com o banco fora do ar, ele avisa e não liga. Ao ligar, aplica as migrações que faltam e importa os mapas de `mapas/` (seção 5).
- **Testes automáticos:** `DATABASE_URL='postgresql:///aueba_teste?host=/var/run/postgresql' node --experimental-websocket --test --test-concurrency=1 testes/`. O `--test-concurrency=1` é obrigatório: todos os arquivos usam o mesmo banco de teste. Eles **apagam o banco de teste** e só rodam se o nome do banco terminar em `_teste`. Usam as portas 3102 a 3119 e um SMTP falso na 2526 (`smtpFalso` em `testes/ajuda.mjs`, com STARTTLS e certificado próprio confiado via `NODE_EXTRA_CA_CERTS`: a verificação do TLS fica ligada). Funções comuns em `testes/ajuda.mjs` (`bancoLimpo`, `ligarServidor`, `pedir`).

- Home: `/` (pública). Jogo: `/jogar` (com login). Depois de entrar, sem `?volta=`, a pessoa vai para `/jogar`.
- Painel: `/admin`, só para a conta com papel `administrador` (criada com `ferramentas/criar-admin.mjs`).
- Variáveis: `DATABASE_URL` (obrigatória), `PORT` (3000), `HOST` (padrão `0.0.0.0`; em produção `127.0.0.1`), `ENDERECO_PUBLICO` (mostrado no painel no lugar dos IPs), `SALA_TESTE` (`nao` desliga os visitantes; os testes usam `nao` por padrão) e `SMTP_*` (e-mail, a partir da Etapa 3).
- **Produção:** serviço systemd `aueba` (lê `/etc/aueba.env`, só root), atrás do nginx com HTTPS. Depois de mudar o código: `sudo systemctl restart aueba`. Detalhes na seção 17.
- Nos testes com Node 20, o `WebSocket` global precisa de `node --experimental-websocket`.
- Requer **Node 18+**, porque usa `fetch` e `WebSocket` globais nos testes. O servidor em si roda em versões mais antigas.
- `iniciar-windows.bat` (CRLF) e `iniciar-linux-mac.sh` são atalhos da época da rede local. **Agora precisam de um PostgreSQL e da `DATABASE_URL`**; sem isso, o servidor não liga.
- **Primeira execução:** se o banco não tiver mapas e a pasta `mapas/` estiver vazia, o servidor gera 3 mapas de exemplo: `vale-do-rio` (288), `serra-nevada` (224, montanhas) e `campinho` (128, plano).

## 4. Estrutura de arquivos

```
server.js                 HTTP + WebSocket + salas + APIs + mapas + login do painel (≈700 linhas)
banco.js                  conexão com o PostgreSQL, migrações e funções de mapas
contas.js                 senhas (scrypt), validação de apelido/e-mail/senha, sessões, punições em vigor e recuperação de senha
convites.js               convites (gerar, listar, cancelar, ver), cadastro por convite e +1 convite por dia de jogo
filtro.js                 filtro de apelidos: palavrões (com disfarces) e nomes reservados da equipe
ranking.js                ranking semanal: semana atual (segunda, Brasília), top N, posição de uma conta, somarDerrubada e somarBilus
salas.js                  senha das salas (palavra + 3 números) e registro no banco de salas, partidas e participações
email.js                  cliente SMTP próprio (STARTTLS + AUTH LOGIN), sem dependências
moderacao.js              painel: lista e ficha de jogadores, punir (suspender/banir), desfazer, denúncias
robos.js                  Robôs de Treino: criarRobo, iaRobos (patrulhar/perseguir/atirar/procurar), dificuldades
visitantes.js             visitantes sem cadastro (Etapa 13): lista de nomes, entrada na memória, cookie e a sala "Mundo Aberto"
invasao.js                Defender Guaréba City: ondas, andar e atacar dos Bilus, acertos, pontos e medidor da praça
banco/                    migrações numeradas (001_inicial.sql, ...), aplicadas ao ligar
testes/                   testes automáticos (node --test), contra o banco aueba_teste (armas.test.mjs: Etapa 12)
package.json / package-lock.json   dependência "pg" (node_modules/ fica fora do git)
deploy/                   serviço systemd, configurações do nginx e gancho de renovação do certbot
ferramentas/              scripts de uso manual (não rodam no servidor). gerar-guareba.mjs gera mapas/guareba-city.json; criar-admin.mjs cria a conta de administrador
mapas/                    arquivos de mapas para IMPORTAR no banco (<id>.json). Fora do git; é dado do usuário. A fonte é o banco
LEIA-ME.md                manual para o usuário final
public/
  home.html / home.js     / (pública): história, cena 3D (soldado + 4 Bilus), cartões dos Bilus (dados de BILUS_TYPES), modos, ranking
  favicon.svg             ícone da aba ("A" de blocos laranja), usado em todas as páginas; /favicon.ico devolve o mesmo
  index.html              lobby (/jogar) + HUD + menu de pausa (CSS inline)
  game.js                 cliente do jogo (≈950 linhas)
  character.js            modelo do personagem (Three.js) + código do visual
  personagem.html         criador de personagem (UI)
  personagem-app.js       lógica do criador; ?jogo=1 mostra "Usar este personagem e voltar"
  robo.js                 modelo do Robô de Treino (makeRobo, ~330 triângulos) e o efeito de desmontar (makeDesmonte)
  bilus.js                modelo dos inimigos Bilus + efeitos de ataque + desintegração em pixels (seção 18)
  bilus.html / bilus-app.js  visualizador dos Bilus (protótipo aprovado pelo dono)
  minimapa.js             minimapa no canto da tela (fundo visto de cima + todos os jogadores)
  voxel-render.js         texturas dos blocos (atlas gerado por código) + malhas por chunk
  editor.html / editor.js editor de mapas no modo criativo
  admin.html              painel do administrador (abas, botão Sair)
  (login.html saiu na Etapa 8: o painel só abre com a conta de administrador)
  entrar.html             /entrar: login por e-mail e senha, com ?volta=<caminho>
  cadastro.html           /convite/<código>: cadastro pelo convite (apelido, e-mail, senha, aceite dos termos)
  convites.html           /convites (logado): saldo, gerar link, cancelar, quem entrou
  ranking.html            /ranking (logado): semana, sua posição e os 20 primeiros, com medalhas
  testar.html             /testar (pública): o visitante escolhe um nome sorteado e vai para /jogar
  esqueci.html / redefinir.html   /esqueci e /redefinir/<token>: recuperação de senha por e-mail
  termos.html / privacidade.html  /termos e /privacidade: rascunhos simples (LGPD), revisados pelo dono
  estilo-conta.css        estilo comum das páginas de conta
  conta.js                selo "👤 apelido · Sair" / "Entrar" (entra em #contaSlot se existir; senão, fixo no canto), com "🏠 Início"; páginas sem selo usam .ir-inicio
  shared/game-data.js     constantes de jogo, armas, times, uniformes, arena clássica, física dos dardos
  shared/world.js         mundos (ClassicWorld/VoxelWorld), blocos, gerador de terreno, RLE, marcadores
  shared/fisica.js        física de quem anda no mapa (passoFisica, moverEixo): o jogador no navegador e os robôs no servidor
  vendor/                 three.module.js + three.core.js (r187) + LICENSE
```

`public/shared/*` é **importado pelo servidor e pelo navegador**. Mantenha esses arquivos sem DOM e sem Three.js.

## 5. Servidor (`server.js`)

- **HTTP:** serve arquivos estáticos de `public/` com proteção contra `..`, além das APIs:
  - **Porteira de login** (Etapa 4, no fim de `rotear`): **só são públicos** as rotas de conta, convite, senha, `/termos`, `/privacidade`, o painel (que tem a proteção própria) e os arquivos em `ARQUIVOS_PUBLICOS` (o que a home e as páginas de conta usam: `/estilo-conta.css`, `/favicon.svg`, `/home.js`, `/conta.js`, `/character.js`, `/bilus.js`, `/shared/game-data.js` e o `three` em `/vendor/`). **`game.js`, `voxel-render.js`, `shared/world.js` e o resto continuam fechados.** Todo o resto exige login: páginas → 302 para `/entrar?volta=<caminho>`; APIs e arquivos → 401. `/` é a home pública (Etapa 5), para quem entrou ou não. `/jogar` serve o `index.html` (lobby) e `/personagem` o criador; `/index.html` e `/personagem.html` redirecionam.
    - **Cache de sessão:** só os **arquivos** (js, css, imagens) usam um cache de 30 s (`sessaoDoToken`). Páginas, APIs e o WebSocket sempre consultam o banco, para que sair da conta ou uma punição valham na hora. `esquecerSessao` e `esquecerUsuario` limpam o cache.
  - **Visitantes (Etapa 13, temporário, `visitantes.js`):** jogar sem cadastro, só na sala fixa `mundo-aberto` (título "Mundo Aberto", `room.teste`), no **maior mapa** do banco, todos contra todos, 15 min, até 30 pessoas. Abre ao ligar, nunca fecha vazia, não ocupa vaga das 10 salas e não vai para o banco. Contas também podem entrar nela.
    - `GET /api/visitante` → `{aberta, sala, nomes[8]}`; `POST /api/visitante {nome}` (só nome de `NOMES_VISITANTE`; 120/h por IP) → cookie `aueba_visitante` (12 h). Entrada só na memória: reiniciar o servidor apaga. **Todo nome tem espaço**, para nunca coincidir com o apelido de uma conta; repetido na sala ganha número.
    - **Visitante não é usuário:** `usuarioDe` continua `null`. `rotearVisitante` libera só `/jogar`, `/personagem`, arquivos, `/api/rooms` (só essa sala), o mapa dela e `/api/eu/visual` (memória). `/api/eu` devolve `papel: 'visitante'`. Rota nova não fica aberta a visitante sem ser posta ali.
    - No jogo: `player.chave` = id da conta ou `visitante-N` (usado em `jogando`, expulsar e `expulsos`); `usuarioId` é `null`, então nada vai para o ranking, participações ou denúncias. Na sala `teste`, derrubadas entre contas também **não contam**. WebSocket de visitante que não entra na sala em 15 s é fechado.
  - **Ranking (público):** `GET /api/ranking` → `{semana, fim, top:[{posicao, apelido, pontos}], eu:{apelido, posicao, pontos}|null}`. Top 20 da semana atual (segunda 00:00 a domingo, Brasília); empate = mesma posição (`rank()`), e quem chegou antes aparece primeiro. A página `/ranking` exige login.
  - **Contagem (Etapa 7):** em `Room.kill`, se quem derrubou e quem caiu **têm conta** (`usuarioId`) e são pessoas diferentes, `ranking.somarDerrubada` soma +1 na hora (upsert em `pontuacoes`, uma linha por conta e semana; a semana é calculada no SQL, então o ranking "zera" sozinho na segunda). Robôs não terão `usuarioId`, então nunca contam. `somarBilus(usuarioId, pontos)` soma os pontos dos Bilus (Etapa 11).
  - **Robôs de Treino (Etapa 10, `robos.js`):** sala com `modo: 'robos'`, `robos` (4, 8 ou 12) e `dificuldade` (`facil`, `medio`, `dificil`). Times fixos: 0 = "Tropa AUEBA" (todas as pessoas, **cada uma com a própria roupa**: `uniform: null`) e 1 = "Robôs"; quem entra vai sempre para o time 0. Cada robô é um jogador da sala (`p.robo = true`, `look: 'robo'`, conexão de mentira), então dardos, dano, placar, renascer e "sem fogo amigo" funcionam igual. `room.humanos` conta só pessoas (lotação, sala vazia, partida); `info()` lista só pessoas e traz `robos` e `dificuldade`.
    - **IA:** decide 10×/s (a cada 3 passos) e anda a cada passo, com a mesma física dos jogadores (`shared/fisica.js`). Estados: patrulhar (vai a um ponto de nascimento sorteado), perseguir (viu alguém a até 40 m, com linha de visão por `rayCast`), atirar (a menos de 26 m: anda de lado e dispara dardos do Relâmpago com erro de mira), procurar (vai até onde viu por último, por até 4 s). Só testa a visão contra os 3 mais perto. Empacou 2 s → pula e muda o destino. **Não há busca de caminho**: dentro de prédios, um robô pode ficar parado atrás de uma parede.
    - **Dificuldades:** erro de mira 0,11 / 0,065 / 0,035 rad; reação 1,2 / 0,7 / 0,4 s; intervalo de tiro 650 / 450 / 330 ms em rajadas de 5 / 7 / 9; dano 5 / 8 / 11 (`shoot(p, m, dano)`); velocidade 70% / 85% / 100% (`ritmo` em `passoFisica`). Robô derrubado volta em 5 s (`ROBO_VOLTA`). Robôs **não pegam** hambúrguer nem bazuca. Derrubar robô ou ser derrubado por robô **não conta no ranking** (robô não tem `usuarioId`).
  - **Defender Guaréba City (Etapa 11, `invasao.js`):** sala com `modo: 'bilus'`, **sempre no mapa `guareba-city`** (`MAPA_BILUS`; o lobby trava a escolha). Um só time, "Tropa AUEBA" (`uniform: null`). Os Bilus **não são jogadores**: ficam em `room.inv.vivos` (id, tipo, posição, vida) e andam com a mesma física (`passoFisica`, `ritmo` do tipo).
    - **Ondas:** a 1ª vem 8 s depois do início, 10 s entre ondas, um Bilus a cada 700 ms, no máximo 25 vivos. `composicao(onda, pessoas)`: onda 1 = 6 Bilus; Bilinhos a partir da 2ª, Cuspidores a partir da 3ª, **um Bilão no fim de cada 5ª onda**; mais pessoas, mais Bilus. Nascem nos marcadores "Base time N" (bordas), num ponto livre.
    - **Andar:** rota em "L" pelas ruas (linhas `LINHAS` em x/z = −87,5, −43,5, 0,5, 44,5, 88,5; `MEIA_RUA` = 6) até a praça (`PRACA`, quarteirão da Igreja). Empacou 2,5 s → pula e refaz a rota; 4 vezes seguidas → volta para outra borda. Preso dentro de bloco por 1 s → borda. **Nunca entram na Igreja** (é maciça; testado).
    - **Atacar:** vê uma pessoa a até `alcance` → para e atira gosma (`bproj`, simulada no servidor com `GRAVIDADE_GOSMA` nos arcos): pum → nuvem de 2,2 m (8/s por 2,5 s); coração → 6 + lento; cuspe → 12 + poça que deixa lento; pisão do Bilão → onda de 25 em 4 m. Lento = `lento {ms}` para a pessoa, e o cliente anda a 55% (só isso, sem mexer a câmera). Derrubada por Bilus usa `kill(victim, null, 'Um Bilus')`.
    - **Acertos:** os dardos testam os Bilus (cilindro pelo `tamanho`) depois das pessoas; a bazuca também. Quem dá o **último acerto** ganha os `pontos` do tipo: no placar (`kills`), no placar do time, em `p.cont.bilus` (participação) e no ranking (`ranking.somarBilus`). O Bilão desintegrado vira 3 Bilinhos.
    - **Praça:** Bilus que chega soma `invasao` do tipo ao medidor (Bilus 4, Bilinho 3, Cuspidor 5, Bilão 20). Em 100 → `resultadoBilus = 'perdeu'` e o tempo zera; o `round end` traz `bilus: {resultado: 'salva'|'perdeu', onda, invasao}`. Sala vazia zera a invasão.
    - **Variáveis só para testes:** `BILUS_PRIMEIRA_MS`, `BILUS_ONDA_INICIAL`, `BILUS_INVASAO_X`.
    - **Carga medida** (2026-11-28): 2 salas da onda 10 (24 Bilus vivos cada) + 6 pessoas-bot = **5,9% de 1 núcleo e 87 MB**. Sem limite de salas de Bilus.
    - **Carga medida** (2026-11-28): 3 salas × 12 robôs no Difícil + 9 pessoas-bot = **9% de 1 núcleo e 87 MB** (Arena clássica; 7,5% no Guaréba City). Não precisou de limite de salas de robôs.
  - **Chat de frases prontas (Etapa 9, `Room.falar`):** o servidor só aceita `f` **numérico** (`typeof` número; `Number(null)` daria 0) dentro de `FALAS`; no máximo 1 fala a cada 1,2 s e 5 a cada 10 s por jogador. Não existe texto livre.
  - **Denúncia pelo jogo (Etapa 9, `denunciar`):** pela conexão do jogo (o servidor sabe quem, quem foi e a sala); motivo de `MOTIVOS_DENUNCIA`; a mesma pessoa uma vez a cada 10 min por quem denuncia, e no máximo 5 denúncias a cada 10 min; grava em `denuncias`, que aparece na aba 🚩 do painel.
  - **Partidas e participações (Etapa 7):** partida = uma rodada com gente jogando (`Room.abrirParticipacao`/`fecharParticipacao`/`fecharPartida`). Abre quando alguém entra; fecha no fim da rodada, quando a sala esvazia ou fecha. Cada conta tem uma participação por partida; derrubadas e quedas ficam em `p.cont` e vão para o banco quando a participação fecha. Ao ligar, o servidor fecha partidas e participações que ficaram abertas.
  - **Do jogo (com login):**
    - `GET /api/rooms`: salas com nome, jogadores, máximo, minutos, nome do mapa, times (`{name, color, uniform, count}`) e lista de jogadores.
    - `GET /api/maps`: `[{id:'classic', ...}, {id, name, sx, sz, updated}]`.
    - `GET /api/mapdata/<chave>`: JSON gzip `{sx, sy, sz, sea, data}` do mundo **em uso por uma sala**. A chave é `id@updated` e o conteúdo vem do cache.
    - `POST /api/eu/visual {visual}`: salva o código do visual na conta (validado por `LOOK_RE`).
    - **Salas dos jogadores** (Etapa 6): `POST /api/salas {nome, mapa, modo, times, minutos, senha:bool}` cria; `POST /api/salas/expulsar {sala, jogador:<id do jogador na sala>}` e `POST /api/salas/fechar {sala}` só para o **dono** ou o administrador. Quem é tirado entra em `room.expulsos` e não volta enquanto a sala existir. `GET /api/rooms` traz `modo`, `dono` (apelido ou `null` = sala oficial), `lock`, `minha` e, **só para o dono e o administrador**, a `senha`; `list` traz o `id` de cada jogador. Ordem: a minha primeiro, depois as mais cheias.
  - **Contas** (Etapa 2, `contas.js`):
    - `POST /api/entrar {email, senha}` → cookie `aueba_sessao` (`HttpOnly; SameSite=Lax; Max-Age=30 dias`, +`Secure` com `X-Forwarded-Proto: https`). A tabela `sessoes` guarda só o hash sha-256 do token. Erro genérico "E-mail ou senha errados.", com tempo parecido exista o e-mail ou não.
    - `POST /api/sair` apaga a sessão. `GET /api/eu` → `{id, apelido, papel, visual}` ou 401. `GET /entrar` mostra o login; quem já entrou é levado para `?volta=` (só caminhos do próprio site; o resto vira `/`).
    - Conta com **punição em vigor** (suspensão não vencida ou banimento, não revogados) não entra (403 com o motivo), e as sessões dela são apagadas no próximo pedido.
    - 5 senhas erradas por IP → bloqueio de 10 min (`criarLimitador`; há limitadores separados para o login, os códigos de convite e a senha de sala). O IP real vem do último item de `X-Forwarded-For`, só aceito quando o socket é 127.0.0.1.
    - Senha: scrypt N=32768, r=8, p=1 (32 MB por cálculo, ~0,1 s). Mínimo de 8 caracteres. Apelido: 3 a 16 letras (com acento), números ou `_`, único sem diferenciar maiúsculas.
  - **Convites e cadastro** (Etapa 3, `convites.js`):
    - `GET /api/convites` (logado) → `{ilimitado, saldo, maximo, convites:[{id, criado, expira, estado, convidado}]}`; `POST /api/convites` gera (link `<endereço>/convite/<código>`, mostrado **uma vez só**: no banco fica o hash); `POST /api/convites/<id>/cancelar` cancela um pendente e devolve o convite ao saldo (até 5). Convite vencido **não** volta.
    - `GET /api/convite/<código>` (público) → `{convidadoPor}` ou erro (não encontrado, usado, cancelado, venceu). 5 códigos inexistentes por IP → bloqueio de 10 min.
    - `POST /api/cadastro {codigo, apelido, email, senha, aceite:true}` → cria a conta e já entra (cookie). Tudo numa transação com `for update` no convite: se a conta falha, o convite continua valendo; dois cadastros simultâneos com o mesmo código → só um passa. Limite de 10 por hora por IP.
    - Saldo: 5 ao criar a conta; `ganharDoDia(usuarioId)` dá +1 por dia (Brasília) até 5, nunca para o administrador. **Ainda não é chamado**: o jogo vai chamar na Etapa 4, quando a partida exigir login.
    - Apelido passa por `filtro.js` (`apelidoProibido`): RAIZES em qualquer parte, PALAVRAS como pedaço inteiro, COMECOS no começo de um pedaço; normaliza acento, números-letras e letras repetidas. Nomes reservados (`admin`, `aueba`, `moderador`...) só para o administrador.
  - **Recuperação de senha:** `POST /api/esqueci {email}` responde **sempre a mesma coisa** e manda o e-mail em segundo plano (link `/redefinir/<token>`, 1 hora, uso único). No máximo 3 e-mails por hora por conta e 5 pedidos por hora por IP; conta banida não recebe. `GET /api/redefinir/<token>` diz se o link vale; `POST /api/redefinir {token, senha}` troca a senha, apaga **todas** as sessões da conta, invalida os outros links e já entra.
  - **E-mail** (`email.js`): `SMTP_HOST`, `SMTP_PORTA`, `SMTP_USUARIO`, `SMTP_SENHA`; `SMTP_TLS` = `starttls` (padrão, 587), `tls` (465) ou `nenhum` (só testes). Corpo em texto UTF-8 (base64). Sem SMTP configurado, o servidor avisa ao ligar e o "esqueci" não manda nada.
  - **Proteção geral:** POST/PUT/DELETE com cabeçalho `Origin` de outro site → 403. Endereço com `%` malformado → 400 (antes derrubava o servidor). O roteador (`rotear`) é assíncrono; um erro vira 500 e vai para o log.
  - **Administração** (`isAdmin()`): **só a conta com papel `administrador`** (a senha `ADMIN_SENHA`, o `login.html` e o cookie `aueba_adm` saíram na Etapa 8). Sem login: páginas → 302 para `/entrar?volta=/admin`; API → 401 (o `admin.html` e o `editor.js` voltam ao login ao receber 401). Jogador comum → 403 ("só do administrador"; se ainda não existir nenhuma conta de administrador, a mensagem ensina a rodar `ferramentas/criar-admin.mjs`).
    - **Moderação** (Etapa 8, `moderacao.js`): `GET /api/admin/jogadores?busca=` (apelido ou e-mail; com convidado por, quantos convidou, pontos da semana, denúncias abertas e punição em vigor); `GET /api/admin/jogadores/<id>` (ficha: convidado por, convidou, punições com o autor, denúncias recebidas); `POST /api/admin/jogadores/<id>/punir {tipo:'suspensao'|'banimento', dias:1|3|7|30, motivo}` (motivo obrigatório; contas de administrador não podem ser punidas; apaga as sessões, limpa o cache e chama `derrubarUsuario` — **vale na hora**); `POST /api/admin/jogadores/<id>/revogar` (desfaz as punições em vigor); `GET /api/admin/denuncias?todas=1` e `POST /api/admin/denuncias/<id>/resolver`.
    - `GET /admin` → `admin.html`. Também protege `/editor.html` e `/editor.js`.
    - `GET /api/admin/info` → endereços de rede.
    - `POST /api/admin/room {name, map, teams, minutes, teamNames[], uniforms[]}`.
    - `POST /api/admin/close {name}`: fecha a sala e avisa os jogadores com `closed`.
    - `POST /api/admin/map {name, sx, sy, sz, sea, data, overwrite?}`: salva em `mapas/<slug>.json`. Responde **409** `{error:'exists'}` se o mapa já existir sem `overwrite`.
    - `GET` / `DELETE /api/admin/map/<id>`. Não apaga um mapa em uso por uma sala.
- **WebSocket:** implementação mínima própria (classe `Conn`, rota `/ws`).
  - **Só com login** (Etapa 4, `aceitarWs`): sem sessão válida → `401` no handshake; `Origin` de outro site → `403`.
  - O **nome no jogo é o apelido** da conta (o `name` do `join` é ignorado). O `look` do `join`, se válido, é salvo na conta; sem ele, vale o da conta.
  - **Uma partida por conta** (`jogando`: id da conta → `{conn, room, player}`). Entrar de novo (outra aba ou outro computador) desconecta a janela antiga com `closed` "Você entrou em outro lugar". `derrubarUsuario(id, titulo, msg)` tira o jogador da sala **na hora** (o nome fica livre) e fecha a conexão; trocar a senha usa isso, e o painel vai usar na Etapa 8.
  - **A cada minuto** (`CONFERIR_SESSOES_MS`): quem saiu da conta, teve a sessão vencida ou foi punido é desconectado ("Sessão encerrada" / "Conta bloqueada"); e quem já jogou 3 minutos (`TEMPO_CONVITE_MS`) ganha o +1 convite do dia (`convites.ganharDoDia`). As duas variáveis existem só para os testes.
  - Aceita fragmentação, ping e close, com limite de 64 KB por mensagem.
  - Derruba a conexão depois de 10 s sem mensagens.
  - Descarta envios se o buffer passar de 1 MB.
- **Salas** (`class Room`, Etapa 6): criadas por `criarSala()`, que o painel e os jogadores usam.
  - **Jogador:** 1 sala por conta; no máximo `MAX_SALAS` (10) no servidor; tempo de `TEMPOS_SALA` (5, 10, 15, 20 ou 30 min); modo de `MODOS` com `pronto: true` (todos prontos desde a Etapa 11: "todos", "times", "robos" e "bilus"); nome de 3 a 20 letras (`cleanRoom`, sem acento) que passa pelo `apelidoProibido`; times com os uniformes padrão (`TEAM_PRESETS`).
  - **Administrador** (pelo painel): sala "oficial" (`dono: null`), pode passar do limite de 10, escolhe nomes e uniformes dos times e de 1 a 120 min.
  - **Senha** (`gerarSenhaSala`): palavra de `PALAVRAS_SENHA` + hífen + 3 números (ex.: `PIPA-472`); a comparação usa `normalizarSenhaSala` (maiúsculas e hífen não importam). O dono e o administrador entram sem senha. **5 senhas erradas por conta → bloqueio de 10 min** (`limiteSenhaSala`). A senha fica só na memória; o banco guarda `salas_com_senha`.
  - Cada sala é registrada na tabela `salas` (`salasDb.registrar`) e marcada como fechada ao fechar; ao ligar, o servidor fecha no banco as que ficaram abertas (nenhuma sobrevive ao reinício).
  - Uma sala vazia fecha depois de `EMPTY_ROOM_CLOSE` (**10 min**; `SALA_VAZIA_MS` só para os testes), conferido a cada 3 s.
  - Cada sala tem `world` (Classic ou Voxel), times, placar dos times, dardos, hambúrgueres (`kits`) e bazucas (`bazs`).
  - **Tick de 30 Hz.** Estado enviado a **15 Hz**. Com a sala vazia, o relógio fica parado.
- **Autoridade:**
  - O **cliente** decide a própria posição. O servidor só limita os valores, ignora posições de outra "vida" (`l !== life`) e ignora jogadores mortos.
  - O **servidor** decide tiros, colisões de dardos, dano, mortes, hambúrgueres, bazucas, rodadas e renascimento. Também confere a cadência de tiro por arma e se o ponto de origem está perto do jogador.
- **Dardos no servidor:** em subpassos de cerca de 0,25 unidade, testam `world.pointSolid` e os cilindros dos jogadores (raio 0,55, altura `alturaDe(p)` + 0,1: 1,9 em pé, 1,3 agachado, 1,0 deslizando). As flechas têm gravidade própria (`d.g`).
  - **Tiro na cabeça** (Etapa 12): acerto no terço de cima (`y >= p.y + altura × 0,7`) tira `dano × TIRO_NA_CABECA` (1,5); `hit` e `kill` levam `hs: 1`. Não vale para a bazuca nem para os Bilus; vale para os robôs.
  - **Munição contada no servidor** (Etapa 12): `p.mun` = total de cada arma (pente + reserva), de `municaoInicial()` (2 pentes; o máximo também é 2 pentes). Tiro sem munição é ignorado. O pente e a recarga são só do navegador (`me.ammo` + `me.res`). Robôs não gastam. Volta ao início no `spawn`.
  - **Caixas de munição** (`room.caixas`, de `world.mun`): quem passa e não está cheio ganha +1 pente de cada arma (`mun {a}` só para ele) e a caixa volta em `CAIXA_VOLTA` (20 s). Como o máximo é igual ao inicial, quem acabou de nascer em cima de uma caixa não a pega.
  - **Martelo** (`golpe`): acerta o alvo mais à frente a até 2,6 m (cone de ~53°, sem parede no meio, `rayCast`), 35 de dano; depois tenta os Bilus (`golpeNosBilus`). Todos recebem `golpe {id}` para a animação.
  - **Arco**: `shoot.f` (força 0–1) limitado pelo tempo desde a última flecha (`(agora − último − cadência) / carga + 0,25`): ninguém atira forte "de mentira". Dano 25–70 e velocidade 22–55 conforme a força.
  - **Hambúrguer guardado**: pegar põe `p.lanche = 1` (só 1, mesmo com a vida cheia; robôs não pegam); `comer` (tecla F) cura 50 e responde `lanche {tem:0, hp}`. Cair ou o fim da rodada perde o hambúrguer.
  - **Sem fogo amigo:** o dardo atravessa colegas de time.
  - **Proteção ao nascer:** 1,5 s, cancelada quando o jogador atira.
- **Mapas** (desde a Etapa 1, 2026-11-28):
  - **A fonte é a tabela `mapas` do banco.** Os blocos ficam em `mapas_dado` (bytea, o mesmo RLE do arquivo, sem base64).
  - Ao ligar, o servidor **importa** de `mapas/` os arquivos que ainda não estão no banco ou que são **mais novos** que a cópia do banco (pelo `updated`). Depois guarda todos os mapas na memória (`mapIndex`: id → `{name, sx, sy, sz, sea, data, updated}`), para `getWorld` continuar síncrono.
  - Salvar pelo editor grava no banco (não grava arquivo). Apagar tira do banco e **renomeia** o arquivo, se houver, para `<id>.json.apagado-AAAA-MM-DD`, para ele não voltar no próximo início.
  - `getWorld(id)` cria o mundo, roda `setupSpots` e gera o gzip, com cache por `id@updated`. Editar um mapa não afeta salas já abertas.
- **Testes de carga feitos:** 10 salas × 20 bots, andando e atirando 2,5 vezes/s, usaram **24% de 1 núcleo e cerca de 98 MB**. Cada sala cheia envia cerca de **3,7 Mbps**. O gargalo é a banda, não a CPU.

## 6. Protocolo (JSON por WebSocket)

**Cliente → servidor**
| t | campos |
|---|---|
| `join` | `name` (ignorado: vale o apelido da conta), `look` (código do visual, salvo na conta), `room`, `team` (-1 sem time), `senha` (salas 🔒) |
| `p` | `x, y, z, yaw, pitch, w` (arma), `m` (andando 0/1), `l` (vida atual), `c` (0 em pé, 1 agachado, 2 deslizando) — 20 Hz |
| `shoot` | `w`, `o:[x,y,z]` (olho), `d:[dx,dy,dz]`, `f` (arco: força 0–1) |
| `comer` | — (come o hambúrguer guardado) |
| `chat` | `f` (número da fala em `FALAS`: 10 frases + 7 emojis; **nunca texto**) |
| `denuncia` | `id` (jogador na sala), `motivo` (número em `MOTIVOS_DENUNCIA`) |

**Servidor → cliente**
| t | conteúdo |
|---|---|
| `welcome` | `id, name, room, tl, team, teams[{name,color,uniform}], map{kind,key,name}, spots{heal[],baz[],bazCount,mun[]}, baz[[i,spot]], kits[ids desligados], cx[caixas desligadas], me{x,y,z,yaw,life}, players[{id,name,a:look,team}]` |
| `error` | `msg` (sala cheia, inexistente, sem time, expulso), `senha:true` quando o problema é a senha da sala |
| `join` / `leave` | `id, name, a (look), team` / `id` |
| `s` | `p:[[id,x,y,z,yaw,pitch,hp,alive,w,m,ag],...]`, `tl` (s restantes) — 15 Hz |
| `spawn` | `id, x, y, z, yaw, life` |
| `dart` / `dartEnd` | `id, w, o (dono), p, v` / `id, p` (o cliente simula com `stepDart`) |
| `hit` / `kill` | `id, by, hp, hs?` (cabeça), `golpe?` (martelo) / `victim, killer, vn, kn, hs?` |
| `golpe` | `id` (alguém bateu com o martelo) |
| `kit` / `lanche` | hambúrguer: `id, on, by?` / `tem, hp` (só para quem comeu) |
| `cx` / `mun` | caixa de munição: `id, on, by?` / `a:[total de cada arma]` (só para quem pegou) |
| `boom` | `p` (explosão da bazuca) |
| `kit` | `id, on, by?, hp?` (hambúrguer) |
| `baz` | `i, on, spot?, by?, name?, ammo?` |
| `score` | `list:[[id,name,kills,deaths,team]], ts:[placar por time]` |
| `round` | `s:'end'` (winner, top, teamWin{names,score,all}) / `s:'start'` |
| `chat` | `id, n` (apelido), `team, f` (número da fala) |
| `s.b` | (modo Bilus) `[[id, tipo (índice em BILUS_JOGO), x, y, z, yaw, estado 0 parado/1 andando/2 atacando]]` junto do estado |
| `onda` / `inv` | `n, total` (onda chegando) / `onda, fase ('espera'\|'onda'), faltam, invasao (0–100), prox (s)` — 2×/s |
| `bproj` / `bfx` | gosma: `id, de, arma, p, v, g` / pouso: `id, fx ('nuvem'\|'poca'\|'onda'\|'estouro'), p` |
| `bhit` / `bfim` | `id, hp` / `id, by, n, tipo, pontos` (desintegrado) ou `id, chegou:1, tipo` (chegou à praça) |
| `lento` | `ms` (só para quem foi atingido) |
| `denuncia` | `ok, msg` (resposta só para quem denunciou) |
| `closed` | `msg`, `titulo?` (sala fechada pelo administrador, outra aba, sessão encerrada, conta bloqueada) |

## 7. Regras de jogo (`shared/game-data.js`)

**Jogador:** raio 0,4, altura 1,9, olho 1,65, velocidade 6,5 (×1,6 com **Shift**, só para frente), pulo 7,2, gravidade 20, 100 de vida. **Agachado** (C, segurando): metade da velocidade, olho a 1,1, alvo de 1,3 (`AGACHADO`). **Deslizar** (C correndo com Shift + W): 0,7 s reto na direção em que começou, de 1,9× a 0,5× da velocidade, olho a 0,85, alvo de 1,0; espera de 1 s para o próximo; pular encerra (`DESLIZE`). A colisão com o mapa continua a de quem está em pé (não dá para passar por baixo de nada). A câmera só desce e sobe suave (`me.olho`): **não inclina nem balança**. O degrau é de 0,55 na arena clássica e **1,05 nos mapas de blocos** (sobe 1 bloco andando).

**Armas:**

| id | nome | cadência | dano | dardos por tiro | pente | observação |
|---|---|---|---|---|---|---|
| 0 | Relâmpago | 0,16 s | 12 | 1 | 30 | automática |
| 1 | Mega Trovão | 0,85 s | 50 | 1 | 30 | |
| 2 | Espalha-Espuma | 0,55 s | 11 | 7 | 30 | recarrega em 1,4 s (era 0,8 s e 2 s) |
| 3 | **Bazuca** | 1 s | 100 direto | 1 | 3 | tecla 6. Explosão em área (raio 4): 15 a 100 de dano. Não recarrega. Some quando os foguetes acabam ou quando o jogador cai |
| 4 | Martelo de Espuma | 0,6 s | 35 | — | — | tecla 4. Golpe de perto (2,6 m), nunca acaba. Desenho próprio (cabeça laranja em barril, tampas azuis) — **não copiar martelos de personagens com dono** |
| 5 | Arco de Espuma | 0,5 s | 25 a 70 | 1 | 12 | tecla 5. Segure para esticar (1 s = força total), solte para atirar; flecha com gravidade 9 |

Teclas: `tecla` em cada arma, ordem em `ORDEM_ARMAS` (1 Relâmpago, 2 Mega Trovão, 3 Espalha-Espuma, 4 Martelo, 5 Arco, 6 Bazuca). Arma inicial no lobby: os 3 blasters ou o arco. **Mira de rifle** do Mega Trovão (campo `scope`; era do Relâmpago até 2026-12-02): botão direito, zoom 2× (o FOV muda só enquanto segura; transição de 0,15 s ou instantânea, ajuste "Zoom da mira de rifle"), mouse mais lento; a arma some e aparece um círculo com bordas escuras. **Munição:** pente + 1 de reserva (máximo 2 pentes); sem nada, o jogo troca para o martelo.

Os dardos têm gravidade 4 e duram 3 s. No cliente, eles ficam "grudados" onde pararam por 4 s.

**Bazucas:**
- `world.bazCount` bazucas no mapa ao mesmo tempo: 3 na arena clássica, proporcional à área nos mapas de blocos.
- Cada uma aparece num ponto livre sorteado.
- As primeiras surgem **15 s** depois do início da rodada, com 5 s de intervalo entre elas.
- Cada uma volta **60 s** depois de ser pega.
- Quem já tem uma bazuca não pega outra.
- A explosão não atinge colegas de time nem quem atirou.

**Hambúrgueres:** ficam **guardados** (1 por jogador, mesmo com a vida cheia) e são comidos com **F**: +50 de vida. Voltam 25 s depois de pegos. **Caixas de munição:** +1 pente de cada arma, voltam em 20 s.

**Rodadas:**
- O tempo é definido na sala (padrão 30 min).
- No fim, aparece o vencedor (jogador ou time). Depois de 8 s de pausa, o placar zera e todos renascem.
- O jogador renasce 3 s depois de cair.

**Times:**
- Cada time nasce no seu setor da arena (`spawnSector`, por ângulo) ou nos marcadores "Base time N" do mapa.
- Os nomes dos colegas aparecem através das paredes.
- O anel no chão e a etiqueta de nome usam a cor do time.

## 8. Mundos (`shared/world.js`)

Interface comum usada pelo servidor, pelo jogo e pelo editor:
- `hitPlayer(x, y, z)` → `{minY, maxY}` ou `null`;
- `pointSolid`;
- `inWater`;
- `rayCast`;
- os campos `half`, `height`, `step`, `sea`, `spawns`, `teamSpawns`, `heal`, `baz` e `bazCount`.

**`ClassicWorld`:** usa as caixas de `game-data.js` (arena de 90×90 com prédio de 3 andares, bloco de salas, escadas e caixotes).

**`VoxelWorld`:**
- Os dados ficam em `Uint8Array`, com índice `(y*sz + z)*sx + x`.
- Coordenadas de mundo centradas: `x = ix - sx/2 + 0.5`.
- Colisão AABB contra blocos sólidos. `rayBlock` usa DDA.
- `surface(ix, iz)` devolve a altura onde se pisa, ou -1 se houver água.

**Blocos** (id: nome):

| id | bloco | id | bloco |
|---|---|---|---|
| 0 | ar | 1 | grama |
| 2 | terra | 3 | pedra |
| 4 | areia | 5 | água (não sólida, translúcida; o jogador nada segurando Espaço) |
| 6 | tronco | 7 | folhas |
| 8 | tábuas | 9 | pedregulho |
| 10 | tijolo | 11 | vidro |
| 12 | neve | 13 | rocha-base (a camada y=0 é protegida no editor) |
| 14–23 | cores | 24 | ouro |
| 25 | tijolo de pedra | 26 | cascalho |
| 27 | telhado | 28 | gelo |
| 29 | verde-claro (tile 37) | 30 | asfalto (tile 38) |
| 31 | calçada de lajota (tile 39) | 32 | telha de metal (tile 40) |
| 33 | faixa branca (tile 41) | | |

Os blocos 29 a 33 entraram com o mapa Guaréba City e estão na `PALETTE` do editor. O atlas tem 64 tiles (16 × 4); os tiles 37 a 41 estão em uso.

**Marcadores:** só aparecem no editor e não são sólidos.

| id | marcador |
|---|---|
| 40 | Nascimento |
| 41 | Hambúrguer |
| 42 | Bazuca |
| 43–46 | Base dos times 1–4 |
| 47 | Munição (caixa de munição; Etapa 12) |

Sem marcadores, `setupSpots` escolhe os pontos automaticamente numa grade sobre a superfície seca. As **caixas de munição** (`w.mun`) vêm dos marcadores "Munição"; sem eles, ficam nos marcadores de nascimento (lugares que dá para alcançar; a grade cai em telhados); sem nada, na grade. Na arena clássica: metade dos pontos de nascimento.

**Gerador** (`generateTerrain`):
- **Opções:** `size`, `height` (48), `seed`, `relief` (plano, colinas, montanhas), `rivers` (nenhum, poucos, muitos), `trees` (nenhuma, poucas, normal, muitas) e `bridges`.
- Usa ruído de valor com fbm. Rios são canais fundos com margens suaves. O mar fica em `sea = 12`.
- **Suavização obrigatória:** nenhum degrau passa de 1 bloco, para que ninguém fique preso nos rios. Não remova isso.
- As pontes de tábuas são feitas por varredura em linhas a cada 44 blocos, com corrimão, pilares e rampas.
- Coloca árvores (tronco + copa) e pedras soltas.
- Um mapa de 288 é gerado em cerca de 50 ms no Node.

**Formato do arquivo** (usado para importar e pelo `GET /api/admin/map/<id>`): `mapas/<id>.json` = `{name, sx, sy, sz, sea, data, updated}`. O campo `data` é **base64 de RLE**: pares `[valor, contagem em varint]`. Um mapa de 288 ocupa cerca de 45 a 60 KB.

## 9. Renderização dos blocos (`voxel-render.js`)

- **Atlas 256×64** gerado por código: tiles de 16 px em pixel-art, filtro Nearest e sem mipmaps.
- **Chunks de 16×16 colunas** na altura toda, com culling de faces e sombreamento fixo por direção nas cores dos vértices. Usa `MeshBasicMaterial`, sem custo de luz.
- **Três malhas por chunk:** sólidos (com `alphaTest` para folhas), água (transparente, com o topo rebaixado em 0,88) e vidro/gelo.
- `ChunkRenderer.buildAll` cede a vez ao navegador a cada 12 chunks. `markDirty` e `update` refazem só os chunks editados.
- `addSurroundings` cria um oceano em volta e marca a borda do mapa.
- No jogo há neblina de 70 a 230 e câmera com alcance de 260.
- **Carregamento** do mapa de 288 num navegador sem GPU: cerca de 7 a 9 s. Em PCs reais deve ser mais rápido.

## 10. Editor de mapas (`editor.js`)

- Funciona como o modo criativo do Minecraft:
  - voa por padrão, e **G** liga a gravidade;
  - **R** acelera;
  - clique esquerdo quebra, clique direito coloca e o clique do meio copia o bloco;
  - **1–9** e a rodinha escolhem o bloco; **E** abre todos os blocos;
  - pincel de 1, 3, 5 ou 7, com **[ ]**;
  - **Ctrl+Z** desfaz (60 passos) e **Ctrl+S** salva.
- O botão **Novo / gerar** abre um diálogo com as opções do gerador e também o "mapa plano vazio".
- **Abrir** e **Apagar** usam as APIs de administração.
- Ao abrir, carrega o mapa salvo **mais recente** (maior `updated`).
- Ganchos de teste: `window.__editor` (`me`, `world`, `target`, `act`, `save`).

## 11. Painel do administrador (`admin.html`)

- **Aba ⚙️ Configurações do jogo:**
  - mostra os endereços de rede;
  - **cria salas oficiais** com nome, **mapa**, modo de times, tempo, **senha opcional** e um **cartão por time** (nome, cor da camisa, cor da calça e colete, cor do capacete e estampa, com uma faixa de prévia);
  - lista os mapas;
  - mostra as salas abertas (🔒, dono ou "sala oficial", e a **senha**), com os jogadores e o botão **Fechar sala**. Atualiza a cada 3 s.
- **Aba 👥 Jogadores** (Etapa 8): busca por apelido ou e-mail; tabela com convidado por, quantos convidou, pontos da semana, 🚩 denúncias abertas e situação (ativo, suspenso até, banido, administrador). **Ver ficha** abre a ficha: árvore de convites (os apelidos são clicáveis), **punir** (suspender 1/3/7/30 dias ou banir, com motivo, que aparece para a pessoa), **desfazer**, histórico de punições e denúncias recebidas.
- **Aba 🚩 Denúncias** (Etapa 8): abertas primeiro, com o denunciado (link para a ficha e a situação), motivo, quem denunciou e a sala; **Marcar como resolvida**; opção de mostrar as resolvidas. A aba mostra uma bolha com o número de denúncias abertas.
- **Aba ✉️ Convites:** gerar convite (ilimitado para o administrador) e a lista de todos os convites, com quem convidou e quem entrou (`GET /api/admin/convites`).
- **Aba 🧱 Editor de mapas:** abre `editor.html` num iframe (`allow="pointer-lock"`), carregado só quando a aba é aberta.
- Importa `/shared/game-data.js` como módulo para usar as cores e os presets.

## 12. Personagem (a parte mais nova)

**Visual aprovado pelo dono depois de várias rodadas de ajuste. Não mude o estilo sem pedido.**

**Estilo:** mistura de bloco (Minecraft) com boneco de brinquedo. **Corpo de blocos retos** (versão de 2026-11-27): tronco, pernas e braços são `BoxGeometry` simples, e **todo o equipamento tático é desenhado na textura** de cada face. A **cabeça** continua grande e quadrada, com cantos arredondados (`roundedBox`, com normais esféricas corretas), assim como o capacete e o blaster de enfeite.
- **Desenho próprio.** Não copie formas características de bonecos de marcas, como mãos em "C" ou cabelo de encaixe.

**Peças** (`makeCharacter(look)`; o corpo é montado em `makeBody(body, o)`, que devolve `{legs, arms}`):
- **Tronco** (0,72 × 0,76 × 0,38, centro em y = 1,2). Um material por face, na ordem do `BoxGeometry` (+x, −x, +y, −y, +z, −z); a **frente é −z**, as **costas +z**.
  - Frente: colete com alças, gola, placa com costura tracejada, emblema na cor principal, etiqueta de nome, 3 bolsos de munição, rádio no ombro, cinto com fivela.
  - Costas: colete com **fitas MOLLE** e o **número** grande (cor de contraste automática).
  - Laterais: colete com faixas. Topo: ombros e alças.
- **Pernas** (0,36 × 0,82 × 0,36, pivô no quadril em y = 0,82): calça com **joelheira** na frente, bolso na lateral, **bota** escura com cadarço e **sola branca**.
- **Braços** (0,34 × 0,74 × 0,34, pivô no ombro em y = 1,56, `rotation.order = 'YXZ'`): manga com **emblema no ombro** (lado de fora), **cotoveleira**, punho e **luva** com dedos.
- O **colete** usa a cor secundária (se for igual à principal, um tom mais escuro).
- Texturas de canvas: tronco 128 × 136, pernas 64 × 144, braços 64 × 136. Helpers: `printMat` (material com textura, em cache por chave de cores, estampa e número), `cloth` (tecido com estampa), `rr` (retângulo arredondado) e `dashed` (costura).
- **mochila de paintball** opcional: cilindro de ar e 2 tubos;
- cabeça com **rosto em "adesivo"**, que é uma textura de canvas num plano;
- **capacete de paintball**: casco, nuca, laterais com respiro e pala. **Sem a crista** (tirada a pedido do dono);
- **óculos translúcidos**, sempre no rosto: armação escura, lente com `opacity` de cerca de 0,22 a 0,5 e um reflexo de brilho. O rosto aparece através da lente.

**Cabelo:**
- Não existem mais estilos de cabelo; o dono pediu para tirar.
- **Meninos:** o cabelo aparece só como uma faixa na nuca.
- **Meninas:** têm um **rabo de cavalo** e uma franjinha sob a pala.
  - O rabo é **uma peça única e lisa** (`ponytailGeo`): um tubo de espessura variável ao longo de uma CatmullRom quase reta, que sai por trás do capacete com leve inclinação para trás.
  - Ele é **fino no começo, engrossa no meio e termina fino**, com as duas pontas fechadas. Usa `DoubleSide`.
  - O dono rejeitou versões "em gomos" e "curvada como banana".

**Rostos:** 8 opções (Sorriso, Sorrisão, Determinado, Piscadinha, Surpreso, Bravo, Língua, Felizão), mais os detalhes **cílios**, **bochechas** e **sardas**. Escolher menina liga cílios e bochechas por padrão.

**Paletas:**

| item | opções |
|---|---|
| pele | 6 |
| cabelo | 8 |
| roupa e capacete | 12 cores (`SUIT_COLORS` / `SUIT_COLOR_NAMES` em `game-data.js`) |
| estampas | liso, faixas e camuflado, desenhados na textura (`cloth`). Camuflado: manchas na **camisa e mangas** (cor principal) e na **calça** (secundária). Faixas: uma faixa vertical no lado de fora das mangas e das pernas e no ombro do tronco. O colete cobre a maior parte do tronco |
| lentes | transparente, azul, âmbar, verde, roxo e fumê |

**Código do visual (`look`):** 14 campos separados por ponto, nesta ordem:

`gender . face . lashes . blush . freckles . skin . helmet . hairColor . primary . secondary . pattern . number . lens . pack`

Exemplo: `f.1.1.1.0.1.7.4.7.10.1.42.1.1`.
- Validação: `LOOK_RE = /^[mf](\.\d{1,3}){13}$/` no servidor.
- `encodeLook` e `decodeLook` ficam em `character.js`.
- **O visual fica salvo na conta** (`usuarios_visual`, Etapa 4): o lobby e o criador carregam o da conta ao abrir e salvam nela a cada mudança (`/api/eu/visual`). Um `#código` no endereço do criador vale mais que o da conta. O `localStorage['aueba-look']` (`LOOK_KEY`, exportado por `character.js`) continua como cópia local. Os ajustes do lobby ficam em `localStorage['aueba']` (`SETTINGS_KEY`). As chaves do nome antigo são migradas uma vez, ao carregar o `character.js`.

**Uniforme do time:**
- Numa sala com times, `primary`, `secondary`, `pattern` e `helmet` **são substituídos pelo uniforme do time**, definido pelo administrador ao criar a sala (`team.uniform`, validado por `cleanUniform`, com padrão em `TEAM_PRESETS`).
- Rosto, pele, cabelo, lente, número e mochila continuam sendo do jogador.
- Sem time, vale a roupa do jogador.

**No jogo** (`makeAvatar` em `game.js`):
- Usa `makeCharacter` com **escala 0,8**, para ficar com cerca de 1,9 de altura.
- Esconde o blaster de enfeite e põe o blaster real do jogo no braço direito (`gunHolder`, com escala 1/0,8).
- Acrescenta o anel do time no chão e a etiqueta com o nome.
- **Robôs no jogo (Etapa 10):** `makeAvatar('robo')` usa o `makeRobo` (com o blaster de treino dele, laranja com cano azul). Robô derrubado some e vira o efeito `makeDesmonte` (8 blocos que se espalham e encolhem em 0,7 s, sem flash e sem mexer a câmera). Na sala de robôs, a escolha de time some do lobby e a "Posição" do placar conta só as pessoas. O gancho `window.__aueba` também tem `remotes`.
- **Chat no jogo (Etapa 9):** a tecla **T** abre o painel "💬 Falar" (canto esquerdo); com ele aberto, **1 a 0** mandam as frases e **Z X C V B N M** os emojis (os números não trocam o blaster; o V não troca a câmera). As falas aparecem por 8 s numa caixa acima da vida, com o apelido na cor do time. **Denunciar** fica no menu de pausa (Esc): escolhe o jogador e o motivo. O gancho de testes `window.__aueba` tem `abrirChat`.
- `pose(pitch, moving, dt, dead, ag)`: pernas balançam, braços miram conforme o `pitch`, a cabeça inclina, o rabo balança e o corpo deita quando o jogador cai. `ag` 1 (agachado): o corpo desce e as pernas vão para a frente; 2 (deslizando): mais baixo, pernas esticadas e o tronco um pouco para trás. `golpe()` faz o braço do martelo descer e voltar em 0,3 s.
- **Armas novas (Etapa 12):** `makeMartelo` (cabo em +y, cabeça no alto) e `makeArco` (`userData.puxar(f)` estica a corda e recua a flecha); `makeCaixa` (caixa de munição). Em 1ª pessoa só a arma se mexe (golpe, corda); a câmera fica parada. O gancho `window.__aueba` tem `setWeapon`, `keys` e `teste` (`travar`, `mouse`, `direito`) para simular o mouse preso no navegador headless.

- **Minimapa** (pedido do dono, 2026-12-02; `minimapa.js` + `desenharMinimapa` em `game.js`): canvas de 190 px no canto de cima à direita (o `#feed` fica abaixo). Mapa inteiro, norte (−z) para cima, **parado: não girar** (cinetose). Todos os jogadores e robôs de pé, inimigos também: cor do time, ou vermelho sem times; seta branca = você. Redesenha a 20×/s com as posições que o `s` já traz; o fundo é pintado uma vez, com a cor média das texturas. Os Bilus não aparecem.

**Desempenho:** cerca de **1.400 triângulos** no visual padrão, sem a crista; de cerca de 1.200 a 1.850 por personagem (com e sem mochila, menina ou menino) e **até 37 malhas**. A versão anterior tinha cerca de 3.000 triângulos e 45 malhas; uma mais antiga, 17 mil. Mantenha `seg = 1` nas caixas e cilindros de 8 lados. Os materiais com textura ficam em cache e são **compartilhados** entre personagens com as mesmas cores: **não chame `dispose()`** neles ao tirar um jogador da cena. Altura no jogo (escala 0,8): cerca de 1,87.

**Criador** (`personagem.html`):
- Prévia 3D que gira; dá para arrastar e dar zoom.
- Botões **Sortear** e **Ver um grupo** (6 lado a lado). A seção "Código do visual" e o botão "Copiar código" **saíram** a pedido do dono. O código continua existindo por dentro (URL e `localStorage`).
- Com `?jogo=1`, aparece o botão de voltar ao lobby.
- Uma cópia em arquivo único (com o three embutido via esbuild) foi publicada como artifact para o dono revisar. **A fonte de verdade é o repositório.**
- Gancho de teste: `window.__char` (`set`, `setPose`, `setGroup`, `setYaw`).

## 13. Testes (como foi validado até aqui)

- **Navegador headless:** Playwright em Python com as flags `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`, para o WebGL funcionar sem GPU.
  - **No VPS:** o `chromium` do Debian está instalado. Crie um venv na pasta temporária (`python3 -m venv <tmp>/venv && <tmp>/venv/bin/pip install playwright`) e lance com `executable_path='/usr/bin/chromium'`. Não precisa de `playwright install`.
  - Teste num servidor à parte (`DATABASE_URL='postgresql:///aueba_teste?host=/var/run/postgresql' PORT=3101 HOST=127.0.0.1 node server.js`), nunca no de produção. Encerre pelo PID da porta (um `pkill -f "node server.js"` derruba também o próprio shell do Claude Code).
  - O VPS não tem fonte de emoji: nas capturas, os emojis viram quadradinhos. Isso não acontece no computador dos jogadores.
  - Tire capturas e **olhe as imagens** antes de entregar.
  - O pointer lock não funciona em headless. Esconda `#pause` e mova o jogador por `window.__aueba.me` (expõe `me` e `settings`).
- **Bots:** scripts Node com `WebSocket` global, que fazem `join`, enviam `p` a 20 Hz e `shoot`. Foram usados para testar fogo amigo, hambúrgueres, bazuca, rodadas e o limite de 20 jogadores.
- **Física dos mapas:** simulação em Node que atravessa o mapa andando. Garantiu que todo o relevo é escalável e que dá para sair dos rios.
- **Carga:** N salas × 20 bots, medindo CPU (`/proc/<pid>/stat`) e memória.
- **Testes automáticos** (`testes/`, desde a Etapa 1): banco, convenção de nomes, importação de mapas e o servidor de verdade contra o `aueba_teste`. Comando na seção 3. **Rode sempre antes de entregar**, e acrescente testes a cada etapa.
- **Scripts interativos** (como `ferramentas/criar-admin.mjs`): teste também num **terminal de verdade**, com `script -qfec 'node …' /dev/null`. Com entrada por pipe, o `readline` não redesenha a linha e esconde defeitos: o primeiro `criar-admin` apagava as próprias perguntas no SSH e passou no teste por pipe.
- **Antes de entregar:** rode `node --check` em todos os `.js`.

## 14. Histórico de decisões (não refazer)

- **"Modo zueira"** (criador invencível e com dano de 100): foi feito e depois **removido a pedido**. Não recriar.
- **Estilos de cabelo** e **óculos na testa ou sem óculos**: removidos. Agora é **capacete para todos** e óculos translúcidos sempre no rosto.
- **Salas:** desde a Etapa 6, **qualquer jogador** cria (1 por conta). Antes, só o administrador criava.
- **Rodada padrão:** 30 min nas salas oficiais (o jogador escolhe 5 a 30). **Máximo:** 30 jogadores por sala (era 20). **Todas as armas:** 30 dardos por pente, exceto a bazuca.
- **Bazucas:** várias ao mesmo tempo, e não só uma.
- **Rede da escola:** o problema de firewall era uma regra **de bloqueio do Node.js no perfil Domínio** do Windows, que vence a regra de liberação.

## 15. Próximos passos e pendências

**Para o lançamento online (prioridade):**
1. ~~Painel com senha~~ — **feito** (2026-11-27).
2. ~~systemd~~ — **feito** (2026-11-27).
3. ~~nginx + HTTPS~~ — **feito** (2026-11-27): https://aueba.com.br, `wss://aueba.com.br/ws`.
4. **Público aberto:** decidido na seção 19 (cadastro por convite, salas dos jogadores, chat de frases prontas, banimento). Falta também limitar conexões por IP.
5. ~~Nome~~ — **feito** (2026-11-27): o jogo se chama **AUEBA** em tudo (seção 1).
6. ~~Instruções~~ — `LEIA-ME.md` ganhou a seção "Servidor online" (2026-11-27). Falta revisar o resto do texto, que ainda fala em rede local.

**Melhorias técnicas sugeridas:**
- **Juntar as malhas do personagem** por material, com `BufferGeometryUtils.mergeGeometries` ou um merge manual. Com 20 jogadores, hoje são cerca de 740 draw calls (37 malhas cada).
- ~~Minimapa~~ — **feito** (2026-12-02).
- **Mapa compartilhado:** cache do mapa no navegador (IndexedDB) e meshing num Web Worker para carregar mais rápido.
- **Limpeza de código morto:**
  - `AVATARS` em `game-data.js` não é mais usado;
  - `faceTexture()` em `game.js` e o CSS de `#createBox` em `index.html` sobraram de versões anteriores;
  - `suitTex()` em `character.js` não é mais usado desde o corpo de blocos retos;
  - `encodeLook` ainda é importado em `personagem-app.js`, mas o botão de copiar saiu.
- **Interpolação:** os jogadores remotos usam lerp exponencial. Se a latência online incomodar, considerar um buffer de interpolação com tempo do servidor.

## 16. Armadilhas conhecidas

- **Three r187:** `three.module.js` importa `three.core.js`, e os dois precisam estar em `vendor/`.
- **Criar o administrador:** `DATABASE_URL='postgresql:///aueba?host=/var/run/postgresql' node ferramentas/criar-admin.mjs` (pede e-mail, apelido e senha; se o e-mail já tiver conta, oferece transformá-la em administrador).
- **Selo da conta** (`conta.js`): no lobby ele fica dentro do cartão (`#contaSlot`), para sumir durante a partida. Nunca deixe o selo fixo por cima do jogo: um clique sem querer em "Sair" tira o jogador da conta.
- **Matar processos de teste:** guarde o PID (`BOT=$!` e depois `kill $BOT`). `pgrep -f`/`pkill -f` com um texto que também aparece no seu próprio comando derruba o shell do Claude Code (código 144), até com o truque `[b]ot`.
- **Servidor de teste demora a ligar** (migrações e importação de mapas): espere a porta abrir (`ss -ltn | grep -q ':3101 '`) antes de mandar pedidos.
- **Capturas de partida no VPS:** com uma partida 3D rodando sem GPU, a única CPU fica ocupada e outra janela pode levar mais de 30 s para carregar. Use esperas longas (150 s).
- **Pointer lock** precisa de um gesto do usuário. Por isso o jogo abre o menu de pausa com "Continuar" logo depois do `welcome`.
- **Mudanças na colisão:** `world.step` é diferente entre os mundos. A suavização de câmera depende de `me.viewY`, que precisa ser reajustado no `spawn`.
- **Arquivos compartilhados:** nada de APIs do navegador em `shared/*`. Exceção: `b64encode` e `b64decode` detectam `Buffer` e funcionam nos dois lados.
- **`mapas/`:** é dado do usuário. Atualizações do jogo nunca devem apagar ou sobrescrever essa pasta. Desde a Etapa 1 os mapas vivem no banco: um arquivo que você coloca ali só entra no banco se for novo ou mais novo (seção 5).
- **Banco:** `bigint` volta como número e `date` volta como texto (`"2026-11-30"`), sem conversão de fuso (ajustado em `banco.js`). Use `db.transacao(fn)` para gravações que precisam andar juntas.
- **Editor no iframe:** precisa de `allow="pointer-lock"`. Diálogos `confirm()` funcionam porque não é um iframe sandbox.

## 17. Produção (VPS)

- **Serviço:** `/etc/systemd/system/aueba.service` (cópia de `deploy/aueba.service`). Roda como `obreve`, `Restart=always`, `MemoryMax=400M`, `ProtectSystem=strict` com escrita só em `mapas/`. Se o jogo precisar gravar em outra pasta, acrescente em `ReadWritePaths`.
- **Segredos:** `/etc/aueba.env` (root, 600): `ENDERECO_PUBLICO=https://aueba.com.br`, `DATABASE_URL` e `SMTP_HOST`/`SMTP_PORTA`/`SMTP_USUARIO`/`SMTP_SENHA`. Nunca versionar. Passo a passo completo do servidor em `deploy/LEIA-ME-SERVIDOR.md`.
- **Banco:** PostgreSQL 17 (Etapa 0, 2026-11-27). Bancos `aueba` (produção) e `aueba_teste` (testes automáticos, pode ser apagado). Dono e usuário `obreve`, **sem senha**: autenticação local (*peer*) pelo socket `/var/run/postgresql`. `DATABASE_URL=postgresql:///aueba?host=/var/run/postgresql`. Ajustes em `deploy/postgresql-aueba.conf` (128 MB de `shared_buffers`, 20 conexões, fuso de Brasília). Ouve só em localhost.
- **Backup:** `aueba-backup.timer`, todo dia às 4h, `pg_dump` compactado em `/home/obreve/backups-banco`, guardando 7 dias. Fica no mesmo disco: não protege contra a perda do VPS.
- **E-mail:** SMTP da KingHost (`smtp.kinghost.net`, porta 587, STARTTLS) com a conta `aueba@aueba.com.br`. O DNS já tem SPF (`include:_spf.kinghost.net`) e DMARC `p=none`. O DKIM não foi encontrado pelos seletores comuns: confira nos cabeçalhos do primeiro e-mail enviado.
- **nginx:** `/etc/nginx/sites-available/aueba` (cópia de `deploy/nginx-aueba.conf`). Porta 80 → 301 para `https://aueba.com.br` (o redirecionamento fica dentro de `location /` para o certbot validar a renovação). `www` → 301. HSTS de 1 ano (sem preload). `client_max_body_size 64m` (salvar mapa). gzip para js/css/json. `/ws` com upgrade e timeout de 120 s.
- **Certificado:** Let's Encrypt, `certbot certonly --nginx` (a config do nginx é nossa, o certbot não a edita). Conta registrada sem e-mail. Renovação pelo `certbot.timer`; gancho `/etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh` recarrega o nginx.
- **Mudou a config?** Atualize o arquivo em `deploy/`, copie para `/etc` e rode `sudo nginx -t && sudo systemctl reload nginx` ou `sudo systemctl daemon-reload && sudo systemctl restart aueba`.
- **Logs:** `journalctl -u aueba`, `/var/log/nginx/`. Os logins ficam no log com IP. O journal apaga registros com mais de 30 dias (`deploy/journald-aueba.conf`) e o nginx guarda 14 dias: isso é o que a Política de Privacidade promete. Não aumente sem mudar a política.
- **Termos e Privacidade:** `public/termos.html` e `public/privacidade.html` descrevem os dados que o jogo guarda **de verdade**. Ao guardar um dado novo (ex.: IP no banco), atualize a política.
- **Mapa novo em `mapas/`:** o servidor só importa a pasta ao ligar. Um arquivo copiado à mão (ou gerado por `ferramentas/`) só entra depois de `sudo systemctl restart aueba`, e só se for novo ou mais novo que a cópia do banco.
- **Atualizar o código:** se o `package.json` mudar, rode `npm install` antes de reiniciar.
- **Atualizações feitas fora do servidor** chegam em zip, com `NOTAS-ATUALIZACAO.md`. Compare arquivo por arquivo e **não sobrescreva** o que foi feito aqui: o redirecionamento 401 no `editor.js`, o login e a pasta `deploy/`.

## 18. Bilus (inimigos) e o mapa Guaréba City

**Bilus** (`public/bilus.js`, aprovados pelo dono):
- Corpo de gosma translúcida, 4 perninhas, 2 bracinhos e uma arminha cada. Ao serem derrotados, **se desintegram numa chuva de pixels** (`makePixelBurst`, com `InstancedMesh`), **sem sangue**.
- `makeBilus(id, cor?)` → `{root, type, update(dt, 'parado'|'andando'|'atacando'), hit(), attack(scene) → efeito, disintegrate(scene) → efeito, dead}`. Também exporta `BILUS_TYPES` e `BILUS_COLORS`.
- Os efeitos têm `update(dt)`, `done` e às vezes `next`, que é o efeito iniciado quando o projétil cai (nuvem, poça, onda).
- Os Bilus olham para **−z**. Cada um tem cerca de 1.300 a 1.550 triângulos.

| id | nome | arma | vida | velocidade | ataque | pontos |
|---|---|---|---|---|---|---|
| `bilus` | Bilus Peidorreiro | **Pumzooka**: bola de pum que vira uma nuvem verde no chão | 40 | média | 8 por segundo dentro da nuvem | 1 |
| `bilinho` | Bilinho (pequeno, 1 olho) | **Blaster de coração**: corações de gosma | 15 | muito rápida | 6 e deixa lento | 1 |
| `cuspidor` | Bilus Cuspidor | **Lança-gosma de 2 canos** + bico | 35 | lenta | 12 à distância; a poça deixa lento | 2 |
| `bilao` | Bilão (chefão, 3 olhos, coroa) | **Canhão de gosma**: a bolona vira uma onda no chão | 250 | lenta | 25 em área; ao morrer, vira 3 Bilinhos | 5 |

Os números do jogo ficam em `BILUS_JOGO` e `ARMAS_BILUS` (`shared/game-data.js`): os da tabela acima, com tamanho, ritmo, alcance e intervalo de ataque. O servidor (`invasao.js`, seção 5) controla os Bilus; o `bilus.js` exporta também `makeGooBall`, `makeFartBall`, `makeFartCloud` e `makeShockwave(scene, pos, cor, chao)` para o jogo.
- **No jogo** (`game.js`): `bilusVis` (no `window.__aueba`) guarda os modelos, com interpolação; `bproj` vira um projétil simulado no cliente até o `bfx`; painel `#invBox` ("👾 Onda N · faltam X" e uma barrinha fina de invasão, **sem piscar**, escondido no fim da rodada) e aviso `#lentoAviso`. No fim: "🎉 Guaréba City está salva!" ou "😱 Os Bilus tomaram a praça na onda N".

**Mapa Guaréba City** (`mapas/guareba-city.json`, 220 × 40 × 220, gerado por `ferramentas/gerar-guareba.mjs`):
- Inspirado no centro de uma cidade do interior, a partir de fotos do dono, **sem ser idêntico**.
- Grade de 4 × 4 quarteirões de 32 blocos. Ruas de **12 blocos** (2 de calçada + 8 de asfalto + 2 de calçada), **sem faixas e sem carros** (pedido do dono, 2026-12-02). Postes e árvores nas calçadas servem de cobertura. O gerador monta a cidade com ruas de 8 e, no fim, insere `ALARGA` = 4 blocos em cada uma; os sorteios antigos foram mantidos para as casas saírem iguais. **O `invasao.js` depende dessas medidas**: mudou o mapa, mude `LINHAS`, `MEIA_RUA` e `PRACA`.
- Lugares, por quarteirão (coluna, linha):
  - (2,1) praça e Igreja Matriz;
  - (2,0) Escola Municipal;
  - (1,1) casas e Farmácia;
  - (1,2) Banco e Prefeitura;
  - (1,3) Teatro;
  - (0,2) Mercado;
  - (0,1) Galpão;
  - (0,0) mata;
  - (3,3) campinho;
  - o resto, casas coloridas (cerca de 30% com a porta aberta).
- A **Igreja Matriz é um bloco maciço, sem interior**, a pedido do dono. **Nunca coloque Bilus nem itens dentro dela.**
- A **Prefeitura** tem 2 andares e terraço, e dá para subir andando.
- Marcadores: 26 nascimentos (centro dos cruzamentos), 9 bases por time (oeste, leste, norte e sul), 13 hambúrgueres e 6 bazucas.
- **Rodar o gerador de novo sobrescreve o mapa**, inclusive edições feitas no editor. Rode só de propósito.

## 19. Decisões do dono para implementar (registradas em 2026-11-27)

Ainda **não implementadas**, a não ser onde está marcado. Quando uma for feita, marque aqui e atualize as seções acima.

**Andamento:** ✅ Etapa 0 (servidor: PostgreSQL, backup, Chromium) · ✅ Etapa 1 (banco: `pg`, migrações, todas as tabelas, mapas no banco) · ✅ Etapa 2 (contas, login, sessões, conta de administrador) · ✅ Etapa 3 (filtro de apelidos, convites, cadastro, recuperação de senha por e-mail, Termos e Privacidade, aba Convites no painel) · ✅ Etapa 4 (jogo fechado: porteira de login, WebSocket com login, apelido no jogo, visual na conta, uma partida por conta, +1 convite por dia de jogo) · ✅ Etapa 5 (home pública com história, cena 3D, Bilus, modos e ranking; ícone da aba; LEIA-ME para o jogo online) · ✅ Etapa 6 (salas criadas pelos jogadores: 1 por conta, até 10 salas e 30 jogadores, senha, expulsar, fechar, sala vazia fecha em 10 min) · ✅ Etapa 7 (ranking: derrubadas somam na hora, partidas e participações no banco, página /ranking) · ✅ Etapa 8 (painel: Jogadores com ficha e punições na hora, Denúncias; saiu a ADMIN_SENHA) · ✅ Etapa 9 (chat só de frases prontas e emojis, com limite; denúncia pelo menu de pausa) · ✅ Etapa 10 (Robôs de Treino: 4/8/12 robôs, 3 dificuldades, todos contra os robôs, física compartilhada) · ✅ Etapa 11 (Defender Guaréba City: ondas de Bilus pelas ruas até a praça, medidor de invasão, pontos no ranking) · ✅ Etapa 12 (armas e movimento: tiro na cabeça, mira de rifle, hambúrguer guardado com F, agachar e deslizar, Espalha-Espuma mais rápido, Arco e Martelo de Espuma, munição que acaba e caixas de munição) · ✅ Etapa 13 (visitantes na sala Mundo Aberto, ruas largas no Guaréba City, mira de rifle no Mega Trovão, link para a Home em todas as páginas).

- **Modos:** times / todos contra todos, contra **Robôs de Treino** e contra os **Bilus** (defender a cidade, em ondas).
- **Cadastro só por convite:**
  - cada jogador tem até **5 convites** e ganha **+1 por dia em que joga**, com no máximo 5 acumulados. O administrador tem convites ilimitados;
  - o convite é um **link de uso único**, que **vence em 7 dias**. Guardar **quem convidou quem**;
  - login com **e-mail e senha**. A recuperação de senha é por e-mail, enviado de **aueba@aueba.com.br** (SMTP da KingHost);
  - pedir **o mínimo de dados**. Ter **Termos de Uso** e **Política de Privacidade** simples (LGPD: pode haver menores de idade).
- ✅ **Salas** (Etapa 6):
  - **qualquer jogador** cria, **1 por pessoa**, com no máximo **10 salas** no servidor e **30 jogadores** por sala;
  - podem ser abertas ou com **senha gerada pela aplicação**; **todas aparecem na lista**, com 🔒 nas que têm senha;
  - fecham depois de **10 minutos vazias**;
  - o **dono da sala** pode expulsar jogadores.
- ✅ **Ranking semanal** (Etapa 7), que zera toda semana:
  - pontos = derrubadas nas partidas + pontos dos Bilus desintegrados (tabela da seção 18);
  - mostra o **top 20** para todos, e cada jogador vê a **própria posição**;
  - **acertos em bots (Robôs de Treino) não contam**.
- **Mapas:** só o administrador cria e edita (como hoje).
- ✅ **Chat** (Etapa 9): só **frases prontas e emojis**. ✅ O administrador pode **suspender ou banir** contas (Etapa 8).
- **Celular:** fica para depois. A home avisa "jogue no computador".
- ✅ **Home page** (Etapa 5) com a história, os Bilus e os botões **Entrar** e **Tenho um convite** (aceita o link inteiro ou só o código).
  - **Cena 3D da home:** câmera parada; o pedestal **balança** ±20° em ~25 s em volta de um ângulo bom (um giro completo foi testado e o Bilão tapava todo mundo por metade do tempo). Com `prefers-reduced-motion`, nada se move. A renderização pausa fora da tela.
- ✅ **Banco PostgreSQL** (Etapa 1), com esta convenção de nomes, **sem acentos**:
  - **tabelas** em minúsculas e no **plural** (`usuarios`, `convites`);
  - **colunas** em minúsculas e no **singular**, no formato `<tabela>_<atributo>` (`usuarios_email`, `convites_codigo`). Contadores também ficam no singular (`participacoes_derrubada` = quantas derrubadas);
  - **chave primária** `<tabela>_id`;
  - **chave estrangeira** `<tabela>_<entidade no singular>` (`sessoes_usuario` → `usuarios.usuarios_id`). Quando há duas chaves para a mesma tabela, a segunda ganha o papel no fim: `convites_usuario` (quem convidou) e `convites_usuario_convidado`; `punicoes_usuario` e `punicoes_usuario_autor`; `denuncias_usuario` (quem denunciou) e `denuncias_usuario_denunciado`;
  - o teste `testes/banco.test.mjs` confere a convenção direto no catálogo do banco. Mantenha-o passando;
  - tabelas: `usuarios`, `sessoes`, `convites`, `recuperacoes`, `punicoes`, `denuncias`, `mapas`, `salas`, `partidas`, `participacoes`, `pontuacoes`, `configuracoes` e `migracoes`. Tokens (sessão, convite, recuperação) são guardados **só como hash sha-256**;
  - o `pg` é a **única** dependência npm (aceita pelo dono). Migração nova = arquivo novo `banco/NNN_nome.sql`; **nunca edite uma migração já aplicada**.

## 20. Retomada — onde paramos (atualizado em 2026-12-02, Etapa 13)

**Leia esta seção primeiro ao continuar.** As etapas 0 a 13 estão prontas, testadas (87 testes) e com commit. As etapas 12 e 13 vieram de pedidos do dono, depois das etapas planejadas.

### Situação da produção
- **A Etapa 13 está no ar** (reinício de 2026-12-02, 16:15; mapa novo importado). A versão anterior do mapa está em `mapas/guareba-city.json.antes-2026-12-02`.
- **Há jogadores de verdade**: mudança em `public/` vale na hora para quem está jogando. Trabalhe num `git worktree`, e confira se há partida (`ss -tn state established '( sport = :3000 )'` e o log) antes de juntar.
- E-mail de recuperação testado de verdade em 2026-11-28: chegou em 2 s, **SPF, DKIM e DMARC = PASS**. O DKIM é assinado por `d=dkim.kinghost.net` (não alinhado com `aueba.com.br`); o DMARC passa pelo SPF. Opcional: ativar DKIM próprio do domínio no painel da KingHost.

### Como trabalhamos (combinado com o dono)
- Antes de uma etapa grande, **mostrar o plano**; depois, **uma etapa por vez**: código, testes automáticos, capturas no Chromium (olhar as imagens), `CLAUDE.md` atualizado e **um commit por etapa**.
- A produção é esta pasta, e **já há gente jogando**: prepare num worktree e junte no fim. Os testes usam o banco `aueba_teste` e portas próprias, nunca o serviço de produção.
- **O Claude não roda sudo** (pede senha) e não reinicia o serviço de produção: passe ao dono os **comandos prontos, em blocos**, e confira o resultado depois (`systemctl show aueba -p ActiveEnterTimestamp`, `journalctl -u aueba`, `curl`).
- O dono testa no navegador de verdade e responde com o que viu.
- Se o dono colar um e-mail do jogo (recuperação ou convite), o corpo em base64 contém o link: **invalide o token no banco** e avise.

### Próximos passos (sugestões, o dono decide)
- Ajustar o equilíbrio do modo Bilus depois de partidas de verdade (vida, dano, tamanho das ondas, medidor).
- Os itens de "Melhorias técnicas" da seção 15 (juntar malhas do personagem, cache do mapa no navegador) e o limite de conexões por IP.

### Pendências do dono (lembrar quando fizer sentido)
- A sala para visitantes é **temporária**: lembrar de desligar (`SALA_TESTE=nao`) quando o dono quiser.
- **Revisar os Termos e a Privacidade** (`public/termos.html`, `public/privacidade.html`): a LGPD pede a **identificação do responsável** pelos dados (hoje só "equipe do AUEBA" + e-mail); para **menores de 12 anos** a LGPD pede consentimento específico de um dos pais (hoje há só a caixinha de aceite com aviso). Não é aconselhamento jurídico.
- **Backup fora do VPS:** o `pg_dump` diário fica no mesmo disco.
- Pode apagar `~/atualizacao-aueba.zip` (já integrado; ainda tem o nome antigo dentro).

### Decisões tomadas pelo Claude (o dono pode mudar)
- Salas (Etapa 6): o dono gerencia a sala no cartão **"Minha sala"** do lobby e no **menu de pausa** (Esc); pode **fechar** a própria sala; quem é tirado **não volta** àquela sala; senha = palavra + 3 números, com bloqueio de 10 min após 5 erros por conta; salas do painel são **oficiais** (sem dono) e o administrador pode passar do limite de 10; o nome da sala passa pelo filtro de palavrões e vira minúsculas sem acento (ex.: "Turma da Ana" → `turma-da-ana`).
- Robôs (Etapa 10): **todas as pessoas no mesmo time** contra os robôs (aprovado pelo dono); visual cinza com faixas amarelas, alvo no peito e visor de olho único (aprovado); sem busca de caminho (aceito).
- Armas (Etapa 12, escolhas do dono): martelo **de desenho próprio** (o do pedido era de um personagem com dono), sempre na tecla 4 e automático sem munição; mira de rifle com zoom leve segurando o botão direito (com opção instantânea); munição = pente + reserva com caixas pelo mapa; agachar no **C** (Ctrl+W fecha a aba do navegador). O nome de marca que veio no pedido não pode ser usado: o arco se chama **Arco de Espuma**.
- Armas (Etapa 12, decisões do Claude): tiro na cabeça ×1,5 (Mega Trovão: 50 no corpo + 75 na cabeça derruba); Espalha-Espuma 0,55 s / recarga 1,4 s; hambúrguer: 1 guardado, perdido ao cair; caixas nos pontos de nascimento quando o mapa não tem o marcador "Munição"; máximo de munição = inicial (quem acabou de nascer não esvazia as caixas); agachar não deixa passar por baixo de nada.
- Visitantes (decisão do dono, 2026-12-02): a Mundo Aberto serve para **divulgar o jogo**; quem já tem cadastro pode **sair da conta e jogar anônimo**, sem pontuar (testado: Sair → Home → Jogar sem cadastro). O botão **▶ Jogar sem cadastro** é o principal da Home (elementos `data-testar`, escondidos se `/api/visitante` disser que a sala está fechada) e aparece também em `/entrar` e no convite inválido. O link para divulgar é `https://aueba.com.br/testar` (com a conta aberta, ele leva ao lobby).
- Visitantes (Etapa 13, decisões do Claude): "o maior mapa" = Vale do Rio (288 × 288); todos contra todos, 15 min; contas cadastradas também entram na Mundo Aberto, e lá nada conta no ranking; visitante não denuncia nem é denunciado (o administrador pode tirá-lo da sala).
- Bilus (Etapa 11, plano aprovado): defender a **praça** com um **medidor de invasão** (100% = derrota); o modo só existe no **Guaréba City**; os pontos vão para quem dá o **último acerto**; a rodada termina pelo tempo (cidade salva) ou pela praça tomada.
- Ranking (Etapa 7): **não há limite** de derrubadas contra o mesmo jogador. Dois amigos numa sala com senha poderiam "fabricar" pontos derrubando um ao outro; os convites limitam contas falsas. Se acontecer, uma ideia é contar no máximo N derrubadas do mesmo par por partida.
- +1 convite do dia exige **3 minutos** numa partida no dia; convite **cancelado volta** ao saldo, **vencido não**.
- O e-mail do cadastro **não é confirmado** (o convite já filtra; a recuperação de senha prova o e-mail quando preciso).
- Conta do Let's Encrypt **sem e-mail** (privacidade do dono).
- Banco sem senha (autenticação local *peer*), em vez de senha no arquivo de ambiente.

