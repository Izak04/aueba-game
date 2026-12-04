<p align="center">
  <img src="public/favicon.svg" width="96" height="96" alt="Ícone do AUEBA: um A de blocos laranja">
</p>

<h1 align="center">AUEBA</h1>

<p align="center">
  <b>Jogo de tiro multiplayer no navegador, com bonecos de blocos e blasters de dardos de espuma.</b><br>
  Os <b>Bilus</b>, bichinhos de gosma, invadiram <b>Guaréba City</b>, e a tropa AUEBA precisa limpar a cidade.<br>
  Código aberto, leve e em português: baixe, rode no seu computador e altere o que quiser.
</p>

<p align="center">
  <img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white">
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-r187-000000?style=flat-square&logo=threedotjs">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-banco-4169E1?style=flat-square&logo=postgresql&logoColor=white">
  <img alt="Licença MIT" src="https://img.shields.io/badge/licen%C3%A7a-MIT-3a3a3a?style=flat-square">
  <img alt="Em português" src="https://img.shields.io/badge/idioma-portugu%C3%AAs-ff7a00?style=flat-square">
</p>

<p align="center">
  <a href="https://aueba.com.br"><b>Jogue agora em aueba.com.br</b></a> ·
  <a href="LEIA-ME.md">Manual do jogo</a> ·
  <a href="CLAUDE.md">Como o código funciona</a>
</p>

<p align="center">
  <img src="docs/imagens/home.png" width="800" alt="Página inicial do AUEBA, com o soldado e os quatro tipos de Bilus">
</p>

## O que tem no jogo

- **Até 30 jogadores por sala**, no navegador, sem instalar nada. Times (2, 3 ou 4) com uniforme próprio, ou todos contra todos.
- **Modos:** times, todos contra todos, **Robôs de Treino** (4, 8 ou 12 robôs, três dificuldades) e **Defender Guaréba City**, com ondas de Bilus andando pelas ruas até a praça.
- **Armas de espuma:** Relâmpago (rajada), Mega Trovão (com mira de rifle), Espalha-Espuma, Arco de Espuma, Martelo de Espuma e bazucas espalhadas pelo mapa. Tiro na cabeça, munição que acaba e caixas de munição.
- **Movimento:** correr, pular, nadar, agachar e deslizar. Hambúrgueres para guardar e comer quando precisar.
- **Mapas de blocos** (estilo Minecraft) com **editor no modo criativo** e gerador de terreno: rios, pontes, montanhas e a cidade de Guaréba.
- **Criador de personagem:** rosto, pele, cabelo, roupa, capacete e lente.
- **Minimapa** com todos os jogadores em tempo real.
- **Contas por convite**, ranking semanal, chat só de frases prontas e painel do administrador (moderação, denúncias, convites e mapas).
- **Sala "Mundo Aberto"** para jogar sem cadastro, com um nome engraçado sorteado.
- **Pensado para quem enjoa:** câmera sem balanço nem tremidas, mira fixa no centro e opção de 3ª pessoa.

<p align="center">
  <img src="docs/imagens/guareba-city.png" width="49%" alt="Uma rua de Guaréba City">
  <img src="docs/imagens/arena-times.png" width="49%" alt="Partida em times na Arena clássica, com o minimapa no canto">
  <img src="docs/imagens/personagem.png" width="49%" alt="Criador de personagem">
  <img src="docs/imagens/arco.png" width="49%" alt="Arco de Espuma esticado">
</p>

## Como rodar no seu computador

Você vai precisar de dois programas gratuitos:
- **Node.js 18 ou mais novo**, que roda o servidor do jogo: https://nodejs.org (baixe a versão LTS);
- **PostgreSQL 12 ou mais novo**, o banco de dados onde ficam as contas, o ranking e os mapas: https://www.postgresql.org/download

### 1. Instale o PostgreSQL e crie um banco vazio

O jogo só precisa de **um banco vazio**: na primeira vez que ligar, ele cria sozinho todas as tabelas e os mapas.

**Windows e macOS:** use o instalador do site do PostgreSQL. Durante a instalação, ele pede uma **senha para o usuário `postgres`**. Anote, porque você vai usar essa senha logo abaixo. O instalador também traz o **pgAdmin**, um programa com janelas para mexer no banco. Para criar o banco:
1. abra o **pgAdmin** e entre com a senha que você anotou;
2. clique com o botão direito em **Databases → Create → Database...**;
3. em **Database**, escreva `aueba` e clique em **Save**.

**Linux (Debian, Ubuntu e parecidos):**
```bash
sudo apt install postgresql
sudo -u postgres psql -c "ALTER USER postgres PASSWORD 'escolha-uma-senha';"
sudo -u postgres createdb aueba
```

### 2. Baixe o jogo

Botão verde **Code → Download ZIP** nesta página (ou `git clone`). Descompacte e abra um terminal **dentro da pasta do jogo**.

### 3. Instale e gere a cidade

```bash
npm install
node ferramentas/gerar-guareba.mjs
```
O `npm install` baixa a única biblioteca que o jogo usa (o `pg`, que conversa com o banco). O segundo comando gera o mapa **Guaréba City**, usado pelo modo Defender Guaréba City.

### 4. Ligue o servidor

O jogo descobre onde está o banco pela variável `DATABASE_URL`, no formato:

```
postgresql://USUARIO:SENHA@localhost:5432/aueba
```
Com a instalação padrão, o usuário é `postgres` e a senha é a que você anotou. Exemplo com a senha `minhasenha`:

```bash
# Linux e macOS
DATABASE_URL='postgresql://postgres:minhasenha@localhost:5432/aueba' node server.js
```
```powershell
# Windows (PowerShell)
$env:DATABASE_URL='postgresql://postgres:minhasenha@localhost:5432/aueba'; node server.js
```
Se a senha tiver símbolos como `@`, `#` ou `/`, troque a senha por uma só com letras e números (ou escreva o símbolo em código: `@` vira `%40`).

Na primeira vez, o terminal mostra o servidor criando as tabelas e os mapas de exemplo. Quando aparecer **"AUEBA — servidor ligado na porta 3000"**, está pronto.

### 5. Jogue

Abra **http://localhost:3000** e clique em **Jogar sem cadastro**. Outros computadores da mesma rede entram pelo endereço que aparece no terminal (se não conseguirem, libere o Node.js no firewall do Windows).

### Deu erro?

As mensagens de banco aparecem depois de *"Não foi possível usar o banco de dados:"*.

| Mensagem no terminal | O que fazer |
|---|---|
| `password authentication failed for user "postgres"` | A senha na `DATABASE_URL` está errada. Use a do usuário `postgres`, escolhida na instalação. |
| `database "aueba" does not exist` | Falta criar o banco (passo 1). |
| `connect ECONNREFUSED 127.0.0.1:5432` | O PostgreSQL não está ligado. No Windows, abra **Serviços** e inicie o serviço `postgresql`. |
| `Falta a variável DATABASE_URL` | A variável não foi passada. Rode o comando do passo 4 inteiro, na mesma linha. |
| `A porta 3000 já está em uso` | Outro programa usa a porta. Rode `node server.js 3001` e abra http://localhost:3001 |
| O modo **Defender Guaréba City** diz que falta o mapa | Rode `node ferramentas/gerar-guareba.mjs` e ligue o servidor de novo. |

**Conta de administrador** (para o painel em `/admin`, criar convites e editar mapas):
```bash
DATABASE_URL='postgresql://usuario:senha@localhost/aueba' node ferramentas/criar-admin.mjs
```

## Por onde começar a alterar

Não há passo de compilação: mude um arquivo, recarregue a página (o que está em `public/`) ou reinicie o servidor (o resto).

| Quero mudar... | Onde |
|---|---|
| Dano, velocidade e munição das armas, vida, pulo | `public/shared/game-data.js` |
| O personagem (formas, cores, rosto) | `public/character.js` |
| Os Bilus (aparência) e o modo Defender Guaréba City | `public/bilus.js` e `invasao.js` |
| Os Robôs de Treino | `robos.js` e `public/robo.js` |
| A cidade de Guaréba | `ferramentas/gerar-guareba.mjs` (depois rode de novo e reinicie o servidor) |
| Outros mapas | o editor em `/admin` → **Editor de mapas** |
| A tela do jogo e o lobby | `public/game.js` e `public/index.html` |
| Os nomes da sala sem cadastro | `visitantes.js` |
| Regras do servidor (salas, tiros, rodadas) | `server.js` |

O guia completo, com o protocolo, as regras e as decisões do projeto, está no [CLAUDE.md](CLAUDE.md). Ele também serve de instrução para assistentes de programação como o Claude Code.

## Testes

Os testes automáticos ligam o servidor de verdade contra um banco **separado**, que eles apagam a cada vez (o nome precisa terminar em `_teste`):

```bash
DATABASE_URL='postgresql://usuario:senha@localhost/aueba_teste' node --experimental-websocket --test --test-concurrency=1 testes/
```

## Colocar num servidor na internet

A pasta `deploy/` tem o serviço do systemd, a configuração do nginx com HTTPS e o backup diário do banco, com o passo a passo em [deploy/LEIA-ME-SERVIDOR.md](deploy/LEIA-ME-SERVIDOR.md). Troque `aueba.com.br` pelo seu endereço.

## Licença e créditos

O AUEBA é livre: use, estude, altere e distribua, conforme a [licença MIT](LICENSE). Mantenha o aviso de autoria nas cópias.

- Gráficos 3D com [Three.js](https://threejs.org) (MIT), incluído em `public/vendor/` com a licença dele.
- Banco de dados com [node-postgres](https://node-postgres.com) (`pg`, MIT).
- Os Termos de Uso e a Política de Privacidade em `public/` são os do site aueba.com.br: quem publicar a própria versão deve escrever os seus.
