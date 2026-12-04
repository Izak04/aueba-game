# AUEBA no servidor (VPS Debian 13)

Como o jogo está instalado em https://aueba.com.br. Todos os comandos são para o terminal do VPS.

## Onde fica cada coisa

| O quê | Onde |
|---|---|
| Código do jogo | `/home/obreve/aueba` (repositório git) |
| Mapas | No banco (tabela `mapas`). A pasta `/home/obreve/aueba/mapas` serve para importar: arquivos novos ou mais novos entram no banco quando o jogo liga. Nunca apague essa pasta |
| Serviço do jogo | `/etc/systemd/system/aueba.service` (cópia de `deploy/aueba.service`) |
| Senhas e configurações | `/etc/aueba.env` (só o root lê; nunca vai para o git) |
| nginx | `/etc/nginx/sites-available/aueba` (cópia de `deploy/nginx-aueba.conf`), com link em `sites-enabled` |
| Certificado HTTPS | `/etc/letsencrypt/live/aueba.com.br/` (renova sozinho pelo `certbot.timer`) |
| Gancho da renovação | `/etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh` (cópia de `deploy/reload-nginx.sh`) |
| Banco de dados | PostgreSQL 17, banco `aueba` (testes: `aueba_teste`), usuário `obreve` sem senha, só pelo socket local |
| Ajustes do banco | `/etc/postgresql/17/main/conf.d/aueba.conf` (cópia de `deploy/postgresql-aueba.conf`) |
| Registro do sistema | Apaga o que tiver mais de 30 dias: `/etc/systemd/journald.conf.d/aueba.conf` (cópia de `deploy/journald-aueba.conf`) |
| Backup do banco | `/home/obreve/backups-banco`, todo dia às 4h, guarda 7 dias (`aueba-backup.timer`) |

## O arquivo `/etc/aueba.env`

Uma configuração por linha, `NOME=valor`, sem espaços em volta do `=`. Comentários só em linha própria, começando com `#`: um comentário no fim da linha vira parte do valor.

```
ENDERECO_PUBLICO=https://aueba.com.br
DATABASE_URL=postgresql:///aueba?host=/var/run/postgresql
SMTP_HOST=smtp.kinghost.net
SMTP_PORTA=587
SMTP_USUARIO=aueba@aueba.com.br
# senha do e-mail aueba@aueba.com.br
SMTP_SENHA=...
```

Para editar: `sudo nano /etc/aueba.env` e depois `sudo systemctl restart aueba`.

## Atualizar o código

```bash
cd /home/obreve/aueba
npm install                             # só se o package.json mudou
sudo systemctl restart aueba            # aplica as migrações do banco e importa mapas novos de mapas/
```

## Comandos do dia a dia

```bash
sudo systemctl status aueba             # o jogo está ligado?
sudo systemctl restart aueba            # reiniciar (depois de atualizar o código ou o aueba.env)
sudo journalctl -u aueba -f             # ver o que o jogo está registrando (Ctrl+C para sair)
sudo nginx -t && sudo systemctl reload nginx   # depois de mudar a configuração do nginx
sudo certbot renew --dry-run            # testar a renovação do certificado
systemctl list-timers aueba-backup.timer certbot.timer   # próximos backups e renovações
```

## Mudou um arquivo de `deploy/`?

Copie para o lugar certo e recarregue:

```bash
# serviço do jogo
sudo cp /home/obreve/aueba/deploy/aueba.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl restart aueba

# nginx
sudo cp /home/obreve/aueba/deploy/nginx-aueba.conf /etc/nginx/sites-available/aueba
sudo nginx -t && sudo systemctl reload nginx

# backup
sudo cp /home/obreve/aueba/deploy/aueba-backup.service /home/obreve/aueba/deploy/aueba-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
```

`deploy/nginx-aueba-http.conf` só serve para emitir um certificado do zero (porta 80, sem HTTPS). Em uso normal, fica de lado.

## Contas de administrador

```bash
cd /home/obreve/aueba
DATABASE_URL='postgresql:///aueba?host=/var/run/postgresql' node ferramentas/criar-admin.mjs
```

O script pede e-mail, apelido e senha (a senha não aparece enquanto você digita). Se o e-mail já tiver uma conta, ele oferece transformá-la em administrador.

## Restaurar um backup do banco

```bash
gunzip -c /home/obreve/backups-banco/aueba-AAAA-MM-DD.sql.gz | psql aueba_teste   # confira primeiro no banco de teste
```
