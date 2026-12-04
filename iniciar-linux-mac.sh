#!/bin/sh
# AUEBA: liga o servidor do jogo neste computador
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "O Node.js não está instalado. Baixe a versão LTS em https://nodejs.org"
  exit 1
fi
node server.js "$@"
