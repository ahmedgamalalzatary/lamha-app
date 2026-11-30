#!/bin/sh
# Writes Wassal's nginx site from deploy/nginx-tawsela.conf to stdout:
# `sh deploy/render-nginx.sh <domain> [old domain]`, run on the server by setup-server.sh and deploy.sh.
# With an old domain (after a move), api.<old> keeps answering as the API, for app builds made with
# it, and admin.<old> sends the dashboard to admin.<domain>. Lines marked "#old" are only for that.
set -eu
DOMAIN="${1:?usage: render-nginx.sh <domain> [old domain]}"
OLD="${2:-}"
TEMPLATE="$(dirname "$0")/nginx-tawsela.conf"
if [ -n "$OLD" ]; then
  sed -e "s/__OLD__/$OLD/g" -e "s/__DOMAIN__/$DOMAIN/g" -e 's/ *#old$//' "$TEMPLATE"
else
  sed -e '/#old$/d' -e "s/__DOMAIN__/$DOMAIN/g" "$TEMPLATE"
fi
