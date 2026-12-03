#!/bin/sh
# One-time setup on the server, safe to run again: `sh deploy/setup-server.sh <domain> [old domain]`,
# run by `sh deploy/deploy.sh --setup`. It adds only Wassal's own folders, secrets, build helper and site.
# The API answers at api.<domain>, the dashboard at admin.<domain> (like Tawsilty's admin.* host).
# Moving to a new domain: pass the old one too. Its names join the certificate, api.<old> keeps
# answering (app builds made with it) and admin.<old> sends people to admin.<domain>.
set -eu
DOMAIN="${1:?usage: setup-server.sh <domain> [old domain]}"
OLD="${2:-}"
API_HOST="api.$DOMAIN"
ADMIN_HOST="admin.$DOMAIN"
SRC=/root/tawsela

mkdir -p /srv/tawsela/uploads /var/www/tawsela-acme
chown -R 1000:1000 /srv/tawsela/uploads   # the "node" user in the API image
chmod 755 /srv/tawsela /srv/tawsela/uploads
chmod 700 "$SRC"

# Secrets are made here and stay here. They are never printed.
ENV_FILE="$SRC/.env.production"
if [ ! -f "$ENV_FILE" ]; then
  db_password="$(openssl rand -hex 24)"
  touch "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  cat > "$ENV_FILE" <<EOF
MYSQL_ROOT_PASSWORD=$(openssl rand -hex 24)
MYSQL_DATABASE=tawsela
MYSQL_USER=tawsela
MYSQL_PASSWORD=$db_password
DATABASE_URL=mysql://tawsela:$db_password@mysql:3306/tawsela
JWT_ACCESS_SECRET=$(openssl rand -hex 48)
CORS_ORIGINS=https://$ADMIN_HOST
# Required: the API refuses to start in production without a mail server (codes are emailed).
SMTP_HOST=
SMTP_PORT=465
SMTP_USER=
SMTP_PASS=
MAIL_FROM=
# Optional: only when push security is on in the Expo project.
EXPO_ACCESS_TOKEN=
EOF
  echo "Created $ENV_FILE: fill SMTP_HOST, SMTP_USER and SMTP_PASS in it before the first deploy"
fi
# The API lets only the dashboard's own address call it from a browser: after a move, that is the
# new one (the old admin address only redirects).
if ! grep -Fqx "CORS_ORIGINS=https://$ADMIN_HOST" "$ENV_FILE"; then
  sed -i "s|^CORS_ORIGINS=.*|CORS_ORIGINS=https://$ADMIN_HOST|" "$ENV_FILE"
  echo "CORS_ORIGINS set to https://$ADMIN_HOST"
fi

# Installs the just-written file $2 as site $1 and links it. If nginx refuses it or does not
# reload, the previous file and link are put back (or taken out when there were none), so a rerun
# with a bad file leaves nginx as it was.
install_site() {
  site="/etc/nginx/sites-available/$1"
  link=/etc/nginx/sites-enabled/zz-tawsela
  had_link="$(readlink "$link" 2>/dev/null || true)"
  [ ! -f "$site" ] || cp "$site" "$site.previous"
  mv "$2" "$site"
  ln -sf "$site" "$link"
  if nginx -t 2>/dev/null && systemctl reload nginx; then
    rm -f "$site.previous"
    return 0
  fi
  if [ -f "$site.previous" ]; then mv "$site.previous" "$site"; else rm -f "$site"; fi
  if [ -n "$had_link" ]; then ln -sf "$had_link" "$link"; else rm -f "$link"; fi
  nginx -t
  echo "nginx refused the Wassal site or did not reload; the previous setup is back" >&2
  exit 1
}

# One certificate for every name, proved before the site that uses it (deploy/certificate.sh).
sh "$SRC/deploy/certificate.sh" "$DOMAIN" "$OLD"
# MySQL's slow log, in the database's volume, is rotated (deploy/logrotate-mysql-slow).
install -m 644 "$SRC/deploy/logrotate-mysql-slow" /etc/logrotate.d/tawsela-mysql-slow
# nginx's server-wide connection limits for the live sockets (deploy/nginx-limits.sh).
sh "$SRC/deploy/nginx-limits.sh"
sh "$SRC/deploy/render-nginx.sh" "$DOMAIN" "$OLD" > /etc/nginx/sites-available/tawsela.new
install_site tawsela /etc/nginx/sites-available/tawsela.new

echo "Server ready"
