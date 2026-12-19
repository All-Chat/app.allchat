#!/usr/bin/env bash
# Adds a white label client's domain to nginx and gets a free SSL certificate.
# The dashboard runs it automatically when you save a domain in Admin -> Manage -> White Label:
#   sudo -n /usr/local/bin/setup-domain.sh app.clientbrand.com
#
# Install once on the server (see scripts/whitelabel/SERVER-SETUP.md).
set -euo pipefail

DOMAIN="${1:-}"
APP_PORT="${APP_PORT:-3999}"                       # port of "next start" in ecosystem.config.js
CERTBOT_EMAIL="${CERTBOT_EMAIL:-admin@example.com}" # change to your email (expiry notices)

# Only plain domain names, so nothing else can be passed to the commands below
if [[ ! "$DOMAIN" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]]; then
  echo "Invalid domain: $DOMAIN" >&2
  exit 1
fi

CONF="/etc/nginx/sites-available/wl-$DOMAIN.conf"
NAMES="$DOMAIN"
# Add www. only if it already points somewhere, otherwise certbot would fail
if getent hosts "www.$DOMAIN" >/dev/null 2>&1; then NAMES="$DOMAIN www.$DOMAIN"; fi

cat > "$CONF" <<NGINX
server {
    listen 80;
    server_name $NAMES;
    client_max_body_size 100m;

    location / {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 300s;
    }
}
NGINX

ln -sf "$CONF" "/etc/nginx/sites-enabled/wl-$DOMAIN.conf"
nginx -t
systemctl reload nginx

CERT_ARGS=()
for n in $NAMES; do CERT_ARGS+=(-d "$n"); done
certbot --nginx "${CERT_ARGS[@]}" --non-interactive --agree-tos -m "$CERTBOT_EMAIL" --redirect --keep-until-expiring

echo "SSL ready for $NAMES"
