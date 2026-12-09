#!/usr/bin/env bash
# Instala o timer diário de sincronização dos índices de correção monetária.
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/var/www/cobranca}"
UNITS=(luminus-indices-bcb.service luminus-indices-bcb.timer)

if [[ "${EUID}" -ne 0 ]]; then
  echo "Execute como root: sudo bash infra/systemd/instalar-indices-bcb-vps.sh" >&2
  exit 1
fi

for requisito in "$APP_DIR/node_modules/.bin/tsx" "$APP_DIR/scripts/sincronizar-indices-bcb.ts"; do
  [[ -e "$requisito" ]] || { echo "Arquivo obrigatório não encontrado: $requisito" >&2; exit 1; }
done

for unidade in "${UNITS[@]}"; do
  install -o root -g root -m 0644 "$APP_DIR/infra/systemd/$unidade" "/etc/systemd/system/$unidade"
done

systemctl daemon-reload
systemctl enable --now luminus-indices-bcb.timer
systemctl --no-pager list-timers luminus-indices-bcb.timer
echo "Timer instalado. Logs: journalctl -u luminus-indices-bcb.service -n 50 --no-pager"
