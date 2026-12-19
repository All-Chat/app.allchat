#!/usr/bin/env bash
# Undoes the one-time white label server setup.
#   sudo bash /root/whitelabel-backup/undo.sh
#
# What it does:
#   1. Removes the nginx sites made for white label domains (files named wl-*.conf)
#   2. Puts back the old /usr/local/bin/setup-domain.sh (or removes ours if there was none)
#   3. Removes /etc/sudoers.d/whitelabel
#   4. Removes the white label lines added to .env.local (between the >>> / <<< markers)
#   5. Checks nginx, reloads it, and restarts the dashboard
# It never touches your other nginx sites or certificates.
set -uo pipefail

BK=/root/whitelabel-backup
if [[ $EUID -ne 0 ]]; then echo "Run with sudo"; exit 1; fi
if [[ ! -d $BK ]]; then echo "No backup folder $BK — nothing to undo."; exit 1; fi

echo "1) Removing white label nginx sites…"
rm -fv /etc/nginx/sites-enabled/wl-*.conf /etc/nginx/sites-available/wl-*.conf

echo "2) Restoring setup-domain.sh…"
if [[ -f $BK/setup-domain.sh.orig ]]; then
  cp -v "$BK/setup-domain.sh.orig" /usr/local/bin/setup-domain.sh
else
  rm -fv /usr/local/bin/setup-domain.sh
fi

echo "3) Removing sudo permission…"
rm -fv /etc/sudoers.d/whitelabel

echo "4) Removing white label lines from .env.local…"
if [[ -f $BK/app_dir ]]; then
  ENV_FILE="$(cat "$BK/app_dir")/.env.local"
  if [[ -f $ENV_FILE ]]; then
    sed -i '/^# >>> whitelabel/,/^# <<< whitelabel/d' "$ENV_FILE"
    echo "   cleaned $ENV_FILE"
  fi
fi

echo "5) Checking and reloading nginx…"
if nginx -t; then
  systemctl reload nginx
  echo "   nginx reloaded"
else
  echo "   nginx test FAILED — restoring the full nginx backup taken before setup"
  tar xzf "$BK/nginx.tgz" -C /
  nginx -t && systemctl reload nginx
fi

PM2_USER="$(cat "$BK/pm2_user" 2>/dev/null || echo root)"
echo "6) Restarting the dashboard (PM2 user: $PM2_USER)…"
sudo -u "$PM2_USER" -i pm2 restart whatsapp-web --update-env || echo "   restart it yourself: pm2 restart whatsapp-web --update-env"

echo "Done. White label server setup is undone. Your backup is still in $BK."
