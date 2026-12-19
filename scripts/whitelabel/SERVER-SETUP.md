# White label — one-time setup on an existing VPS (nginx + certbot + PM2 already running)

Safe by design:
- Your existing nginx sites are **not edited**. Each client domain gets its own new file named `wl-<domain>.conf`.
- Everything is backed up first to `/root/whitelabel-backup/`.
- Every nginx change is tested with `nginx -t` before reload.
- **Undo everything with one command:** `sudo bash /root/whitelabel-backup/undo.sh`

Run the steps in order, as your normal SSH user. Stop if any step prints an error.

---

## Step 1 — Check the server is healthy before we start

```bash
sudo nginx -t && certbot --version && pm2 ls
```
All three must work. If `nginx -t` fails now, fix that first (it's not caused by us).

## Step 2 — Find your app folder and PM2 user

```bash
APP_DIR=$(pm2 jlist | python3 -c "import sys,json;print([p['pm2_env']['pm_cwd'] for p in json.load(sys.stdin) if p['name']=='whatsapp-web'][0])")
PM2_USER=$(whoami)
echo "App folder: $APP_DIR   PM2 user: $PM2_USER"
```
It should print your dashboard folder (the one with `package.json`). If it is empty, set it by hand: `APP_DIR=/path/to/dashboard`.
Keep this SSH window open: later steps use `$APP_DIR` and `$PM2_USER`.

## Step 3 — Back up everything we will touch

```bash
sudo mkdir -p /root/whitelabel-backup
sudo tar czf /root/whitelabel-backup/nginx.tgz /etc/nginx
[ -f /usr/local/bin/setup-domain.sh ] && sudo cp /usr/local/bin/setup-domain.sh /root/whitelabel-backup/setup-domain.sh.orig
sudo cp "$APP_DIR/.env.local" /root/whitelabel-backup/env.local.bak
echo "$APP_DIR"  | sudo tee /root/whitelabel-backup/app_dir  >/dev/null
echo "$PM2_USER" | sudo tee /root/whitelabel-backup/pm2_user >/dev/null
sudo ls -la /root/whitelabel-backup
```

## Step 4 — Upload the new code (don't restart yet)

Update the code in `$APP_DIR` the way you normally do (git pull / upload). Then:
```bash
ls "$APP_DIR/scripts/whitelabel/"
```
You should see `setup-domain.sh`, `undo.sh` and this file.

## Step 5 — Install the undo script (so undo works even if the code changes later)

```bash
sudo cp "$APP_DIR/scripts/whitelabel/undo.sh" /root/whitelabel-backup/undo.sh
sudo sed -i 's/\r$//' /root/whitelabel-backup/undo.sh
sudo chmod 700 /root/whitelabel-backup/undo.sh
```

## Step 6 — Install the domain script

Replace `you@yourmail.com` with your email (Let's Encrypt sends expiry warnings there):
```bash
sudo install -o root -g root -m 755 "$APP_DIR/scripts/whitelabel/setup-domain.sh" /usr/local/bin/setup-domain.sh
sudo sed -i 's/\r$//' /usr/local/bin/setup-domain.sh
sudo sed -i 's/admin@example.com/you@yourmail.com/' /usr/local/bin/setup-domain.sh
grep -n "CERTBOT_EMAIL=\|APP_PORT=" /usr/local/bin/setup-domain.sh
```
Check the port it prints (3999) matches `args: "start -p 3999"` in `ecosystem.config.js`.

## Step 7 — Let the app run only that script with sudo

Skip this step if `$PM2_USER` is `root`.
```bash
echo "$PM2_USER ALL=(root) NOPASSWD: /usr/local/bin/setup-domain.sh" | sudo tee /tmp/whitelabel.sudo >/dev/null
sudo visudo -cf /tmp/whitelabel.sudo && sudo install -o root -g root -m 440 /tmp/whitelabel.sudo /etc/sudoers.d/whitelabel
rm -f /tmp/whitelabel.sudo
```
`visudo -cf` checks the file first, so a mistake can't break sudo.

Test it (changes nothing — it must say **Invalid domain**, not ask for a password):
```bash
sudo -n /usr/local/bin/setup-domain.sh test_only
```

## Step 8 — Add the settings to .env.local

Replace the domains with **your own** dashboard domain(s):
```bash
SERVER_IP=$(curl -4 -s https://ifconfig.me); echo "Server IP: $SERVER_IP"
cat >> "$APP_DIR/.env.local" <<EOF

# >>> whitelabel
APP_MAIN_DOMAINS=app.allchat.in,allchat.in
WHITELABEL_SERVER_IP=$SERVER_IP
WHITELABEL_CNAME_TARGET=app.allchat.in
# <<< whitelabel
EOF
tail -6 "$APP_DIR/.env.local"
```

## Step 9 — Firewall (usually already fine, since your site already has SSL)

```bash
sudo ufw status
```
If it says `active` and 80/443 aren't listed: `sudo ufw allow 'Nginx Full'`.
Also check the firewall in Hostinger's VPS panel allows ports 80 and 443.

## Step 10 — Build and restart

```bash
cd "$APP_DIR" && npm run build && pm2 restart all --update-env
```
Then open your main dashboard and log in, to confirm it works as before.

## Step 11 — Final checks

```bash
sudo nginx -t
systemctl list-timers | grep certbot      # certificates renew automatically
```

---

## For each new client (no server commands needed)

1. Admin → Manage → White Label → turn on, add logo/color, enter the domain → **Save**.
2. Send the client the DNS record from the tab (A record → your server IP).
3. When **Check** shows DNS is OK, click **Retry** under SSL. It sets up nginx + SSL by itself.

## Undo

```bash
sudo bash /root/whitelabel-backup/undo.sh
```
Removes the white label nginx sites, the script, the sudo permission and the `.env.local` lines, then
tests and reloads nginx and restarts the dashboard. Your other sites are not touched.
To also go back to the old code, redeploy your previous version as you normally do.
