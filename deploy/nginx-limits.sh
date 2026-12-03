#!/bin/sh
# Raises nginx's server-wide connection limits for Wassal: `sh deploy/nginx-limits.sh [nginx.conf]`,
# run on the server by setup-server.sh and every deploy (safe to run again; nothing happens when the
# limits are already set). Ubuntu's default, 768 connections per worker, refuses the app's live
# sockets after about 3,000 (each one holds two: phone to nginx, nginx to the API); the 2026-12-03
# load test hit it at 3,045. These two lines live in nginx.conf, not in a site file, because nginx
# only reads them there. This server runs only Wassal.
# With a path, it only edits that file (for a check on a copy); without one it edits
# /etc/nginx/nginx.conf, checks it with nginx -t and reloads, and puts the old file back if not.
set -eu
CONNECTIONS=8192
OPEN_FILES=40000
CONF="${1:-/etc/nginx/nginx.conf}"

if grep -Eq "^[[:space:]]*worker_connections[[:space:]]+$CONNECTIONS;" "$CONF" &&
  grep -Eq "^[[:space:]]*worker_rlimit_nofile[[:space:]]+$OPEN_FILES;" "$CONF"; then
  exit 0
fi

cp "$CONF" "$CONF.previous"
sed -i -E "s/^([[:space:]]*)worker_connections[[:space:]]+[0-9]+;.*/\1worker_connections $CONNECTIONS;/" "$CONF"
if grep -Eq '^[[:space:]]*worker_rlimit_nofile' "$CONF"; then
  sed -i -E "s/^([[:space:]]*)worker_rlimit_nofile[[:space:]]+[0-9]+;.*/\1worker_rlimit_nofile $OPEN_FILES;/" "$CONF"
else
  sed -i -E "s/^(worker_processes[^;]*;.*)$/\1\nworker_rlimit_nofile $OPEN_FILES;/" "$CONF"
fi

if [ -n "${1:-}" ]; then
  rm -f "$CONF.previous"
  exit 0
fi
if nginx -t 2>/dev/null && systemctl reload nginx; then
  rm -f "$CONF.previous"
  echo "nginx: $CONNECTIONS connections per worker"
else
  mv "$CONF.previous" "$CONF"
  nginx -t
  echo 'nginx refused the new connection limits; the previous nginx.conf is back' >&2
  exit 1
fi
