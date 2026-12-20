# AllChat server hardening (Hostinger VPS)

Do these one at a time. Each step says how to check it and how to undo it.
Keep your current SSH window open until you've confirmed a new login works.

---

## 0. After deploying the new code (do this first)

1. Log in as **AllChat** → **Settings → Security** → **Set up two-factor authentication**.
   Scan the QR code, enter the code, and **save the recovery codes somewhere safe**.
   The Admin Panel and Reseller Reports stay locked until this is done.
2. Ask TRL and other resellers to turn on 2FA too.
3. Check the details in `lib/legal.ts` (company name, emails) and read the pages at
   `/terms`, `/acceptable-use`, `/privacy`, `/reseller-agreement`.

---

## 1. Accounts outside the server (no commands)

- **Hostinger account:** hPanel → Profile → Security → turn on **2FA (authenticator app)**.
- **Domain registrar** (where allchat.in is registered): turn on **2FA** and **Domain/Transfer Lock**.
- **MongoDB Atlas** (if you use Atlas): Security → Network Access → allow **only** `82.29.160.186`
  (remove `0.0.0.0/0` if it's there). Turn on 2FA for the Atlas login. Turn on **Backups**.
- **GitHub:** turn on 2FA; keep the repository **private**.
- **Meta / Facebook Business:** turn on 2FA for every admin.

---

## 2. Settings in `.env.local`

```bash
cd /app.allchat.in && cp .env.local /root/env.local.before-security
```

- Add a secret for cron routes (any long random value):
  ```bash
  echo "CRON_SECRET=$(openssl rand -hex 24)" >> .env.local
  ```
  If you have cron jobs calling `/api/cron/...?key=sync-now`, change them to use this value.
  Check with: `crontab -l`
- Remove the old admin key (nothing uses it any more):
  ```bash
  sed -i '/^ADMIN_SECRET_KEY=/d' .env.local
  ```
- **Do not change `NEXTAUTH_SECRET`** once 2FA is in use: 2FA secrets are encrypted with it.
  Changing it logs everyone out *and* breaks every 2FA setup (users would need a 2FA reset).

Restart: `pm2 restart all --update-env`
Undo: `cp /root/env.local.before-security .env.local && pm2 restart all --update-env`

---

## 3. System updates

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y unattended-upgrades && sudo dpkg-reconfigure -plow unattended-upgrades
```
Then reboot at a quiet time: `sudo reboot` (PM2 restarts the apps if `pm2 startup` + `pm2 save` were done;
check after reboot with `pm2 ls`. If they're not running: `pm2 resurrect`).

---

## 4. SSH: keys only + block password guessing

**On your own computer** (PowerShell), create a key if you don't have one and copy it to the server:
```powershell
ssh-keygen -t ed25519
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh root@82.29.160.186 "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys"
```
Open a **new** window and check you can log in **without** a password: `ssh root@82.29.160.186`

Only then, on the server:
```bash
sudo cp /etc/ssh/sshd_config /root/sshd_config.backup
sudo sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/' /etc/ssh/sshd_config
sudo sed -i 's/^#\?KbdInteractiveAuthentication .*/KbdInteractiveAuthentication no/' /etc/ssh/sshd_config
sudo sshd -t && sudo systemctl reload ssh
```
Keep the old window open and test a new login again.
Undo: `sudo cp /root/sshd_config.backup /etc/ssh/sshd_config && sudo systemctl reload ssh`
(Hostinger's browser terminal in hPanel still works if you ever get locked out.)

Block repeated guessing:
```bash
sudo apt install -y fail2ban && sudo systemctl enable --now fail2ban
sudo fail2ban-client status sshd
```

---

## 5. Database and Redis only reachable from the server

If MongoDB runs **on the VPS** (not Atlas):
```bash
grep -n "bindIp" /etc/mongod.conf      # should be 127.0.0.1
sudo ss -ltnp | grep -E ':27017|:6379'  # should show 127.0.0.1, not 0.0.0.0 or *
```
Redis: `grep -nE "^(bind|requirepass)" /etc/redis/redis.conf` → `bind 127.0.0.1 ::1` and a `requirepass`
(then put the same password in `REDIS_PASSWORD` in `.env.local`).

Firewall should only allow SSH and web:
```bash
sudo ufw status   # expect OpenSSH and Nginx Full only
```

---

## 6. Backups (off the server)

Daily database backup, kept 14 days (if MongoDB is on the VPS; with Atlas use Atlas backups):
```bash
sudo mkdir -p /root/backups
( crontab -l 2>/dev/null; echo '30 2 * * * mongodump --uri="$(grep ^MONGODB_URI= /app.allchat.in/.env.local | cut -d= -f2-)" --gzip --archive=/root/backups/db-$(date +\%F).gz && find /root/backups -name "db-*.gz" -mtime +14 -delete' ) | crontab -
```
Copy backups off the server regularly (Hostinger backups, an S3 bucket, or Google Drive), and
**test a restore once**. Also back up `/app.allchat.in/.env.local` and `/app.allchat.in/storage`.

---

## 7. Run the app as a normal user (bigger change — plan a quiet time)

Today PM2 runs everything as `root`, so a bug in the app = full server control.
Moving to a normal user means: create a user (`adduser allchat`), give it ownership of
`/app.allchat.in`, set up PM2 under that user (`pm2 startup` as that user), and allow it to run only
`/usr/local/bin/setup-domain.sh` with sudo (`/etc/sudoers.d/whitelabel`, see `scripts/whitelabel/SERVER-SETUP.md`).
Ask before doing this one; it's worth doing together step by step.

---

## 8. Quick monthly check

```bash
sudo apt update && apt list --upgradable | head
sudo fail2ban-client status sshd
pm2 ls
df -h /
ls -lh /root/backups | tail -3
```
And in the app: Reseller Reports → **Failures** filter for unusual logins.
