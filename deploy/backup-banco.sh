#!/bin/sh
# Backup diário do banco do AUEBA. Guarda os últimos 7 dias em ~/backups-banco.
set -eu
DIR=/home/obreve/backups-banco
mkdir -p "$DIR"
ARQ="$DIR/aueba-$(date +%F).sql.gz"
pg_dump --no-owner aueba | gzip -9 > "$ARQ.tmp"
mv "$ARQ.tmp" "$ARQ"
find "$DIR" -name 'aueba-*.sql.gz' -mtime +6 -delete
echo "Backup salvo em $ARQ ($(du -h "$ARQ" | cut -f1))"
