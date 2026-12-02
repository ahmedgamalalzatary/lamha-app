#!/bin/sh
# Makes sure Wassal's one certificate (filed under api.<domain>) covers every name nginx serves:
# `sh deploy/certificate.sh <domain> [old domain]`, run on the server by setup-server.sh and by every
# deploy before the site is written. Nothing happens when every name is already on it, so it is safe
# to run again. A new name must point at this server first (DNS), or certbot cannot prove it.
#   api.<domain>, admin.<domain>   the API and the dashboard
#   <domain>, www.<domain>         the public pages (store review S2: privacy, terms, support, delete account)
#   api.<old>, admin.<old>         after a move, the old names
set -eu
DOMAIN="${1:?usage: certificate.sh <domain> [old domain]}"
OLD="${2:-}"
API_HOST="api.$DOMAIN"
mkdir -p /var/www/tawsela-acme

NAMES="-d $API_HOST -d admin.$DOMAIN -d $DOMAIN -d www.$DOMAIN"
[ -z "$OLD" ] || NAMES="$NAMES -d api.$OLD -d admin.$OLD"
CERT="/etc/letsencrypt/live/$API_HOST/cert.pem"
covered=1
for name in $NAMES; do
  [ "$name" = -d ] && continue
  [ -f "$CERT" ] && openssl x509 -in "$CERT" -noout -ext subjectAltName | grep -q "DNS:$name\(,\|$\)" || covered=
done
[ -z "$covered" ] || exit 0

# Port 80 only, just long enough to prove the new names, beside whatever site is live (its own link,
# so a live site keeps serving). Names the live site already serves answer the same challenge folder.
acme=/etc/nginx/sites-available/tawsela-acme
acme_link=/etc/nginx/sites-enabled/zz-tawsela-acme
cat > "$acme" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $API_HOST admin.$DOMAIN $DOMAIN www.$DOMAIN;
    location /.well-known/acme-challenge/ { root /var/www/tawsela-acme; }
    location / { return 404; }
}
EOF
ln -sf "$acme" "$acme_link"
if ! { nginx -t 2>/dev/null && systemctl reload nginx; }; then
  rm -f "$acme_link" "$acme"
  nginx -t
  echo "nginx refused the certificate check site; nothing else changed" >&2
  exit 1
fi
# shellcheck disable=SC2086 # NAMES is a list of -d flags
if ! certbot certonly --webroot -w /var/www/tawsela-acme $NAMES --cert-name "$API_HOST" --expand \
  --non-interactive --agree-tos --register-unsafely-without-email --deploy-hook 'nginx -t && systemctl reload nginx'; then
  rm -f "$acme_link" "$acme"
  systemctl reload nginx
  echo "certbot could not prove the names: do they all point at this server yet?" >&2
  exit 1
fi
rm -f "$acme_link" "$acme"
systemctl reload nginx
echo "certificate: now covers every name"
