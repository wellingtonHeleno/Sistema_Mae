#!/bin/bash
set -e

NOME_PM2="painel-deploy"
ARQUIVO_APP="painel-deploy.js"

case "$1" in
  pull)
    echo "=== Atualizando repositório do Painel ==="
    git pull origin main
    ;;

  build)
    echo "=== Instalando dependências ==="
    if [ -f "package.json" ]; then
      npm install
    fi

    echo "=== Reiniciando serviço no PM2 ($NOME_PM2) ==="
    if pm2 describe "$NOME_PM2" > /dev/null 2>&1; then
      pm2 restart "$NOME_PM2"
    else
      pm2 start "$ARQUIVO_APP" --name "$NOME_PM2"
      pm2 save
    fi
    echo "=== Painel atualizado com sucesso! ==="
    ;;

  *)
    echo "Uso: $0 {pull|build}"
    exit 1
    ;;
esac