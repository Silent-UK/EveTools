# Install EveTools v1.2.1

These instructions use Debian/Ubuntu-style packages, systemd and Nginx. Replace `tools.example.com` with your domain. EveTools is a single-corporation installation: give another corporation a separate database, encryption key and hosting configuration.

Already running EveTools? Use the [upgrade guide](../docs/UPGRADING.md) to preserve your database, identity and keys. For a new site, review [security](../docs/SECURITY.md) before enabling sign-in.

## 1. Host requirements

- A Linux host with Node.js **24 or newer**, npm, Python 3, Git, curl, Nginx, Certbot and the Python Nginx Certbot plugin.
- A domain whose DNS points to the host, with inbound HTTP/HTTPS available. Keep application port 3014 on loopback.
- Allow outbound access to EVE SSO, ESI and npm, plus GitHub for Git updates and any services you enable. The installer includes CCP static data.
- Enough disk space for CCP static data/catalogue, private snapshots, backups, dependencies and releases. Usage depends on connected pilots and scope of data; no public-hosting capacity benchmark is claimed.

Install Node from your chosen official/distribution-supported source. The service template expects `/usr/bin/node`; change ExecStart if your supported system-wide installation is elsewhere. Do not use a user-shell-only version manager for this service.

```sh
node --version # must be v24 or newer
npm --version
python3 --version
sudo apt update
sudo apt install git unzip curl python3 nginx certbot python3-certbot-nginx sqlite3
sudo useradd --system --create-home --home-dir /opt/evetools --shell /usr/sbin/nologin evetools
sudo install -d -o root -g evetools -m 755 /opt/evetools /opt/evetools/releases
sudo install -d -o evetools -g evetools -m 755 /opt/evetools/repo
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin evetools-build
sudo install -d -o evetools -g evetools -m 700 /var/lib/evetools
sudo install -d -o root -g evetools -m 750 /etc/evetools
```

### Option A — full ZIP

Download both files from the [1.2.1 release](https://github.com/Silent-UK/EveTools/releases/tag/v1.2.1). Choose **one** source. For the full ZIP, start in the folder containing the release ZIP and SHA256SUMS.txt. Use a new, empty repo directory. The local Git snapshot lets the deployer validate the exact downloaded files.

```sh
sha256sum -c SHA256SUMS.txt
# Continue only if the ZIP reports OK.
sudo install -m 644 EveTools-v1.2.1.zip /opt/evetools/installer.zip
sudo -u evetools unzip -q /opt/evetools/installer.zip -d /opt/evetools/repo
cd /opt/evetools/repo
sudo -u evetools git init -b main
sudo -u evetools git add -- .
sudo -u evetools git -c user.name=EveTools -c user.email=install@localhost commit -m 'EveTools v1.2.1'
```

### Option B — Git checkout

Clone the current main branch to follow updates. To install the exact published version instead, add `--branch v1.2.1` after `git clone` and keep automatic deployments disabled.

```sh
sudo -u evetools git clone https://github.com/Silent-UK/EveTools.git /opt/evetools/repo
```

## 2. Register your EVE developer application

Create your own application at [EVE Developers](https://developers.eveonline.com/). Use authentication access and set the callback to exactly:

```text
https://tools.example.com/auth/callback
```

Select the scopes used by the current release. Print them from the checked-out source rather than maintaining an outdated copied list:

```sh
cd /opt/evetools/repo
sudo -u evetools env npm_config_cache=/opt/evetools/repo/.npm npm ci --ignore-scripts
sudo -u evetools node --input-type=module -e "import {SCOPES} from './lib/eve.mjs'; console.log(SCOPES.join('\n'))"
```

Normal login includes personal and corporation scopes. Roles and server permission checks still govern their use. Projects has a separate optional connection and `esi-corporations.read_projects.v1`; enable it too if you will use Corporation Projects. Adding scopes later requires affected pilots to reconnect. The PI scope has `manage_planets` in its name; EveTools reads planetary data. Save your Client ID and Client Secret privately.

## 3. Configure your installation

**Fresh installation only.** The first command replaces an existing environment file. For upgrades, keep the existing file and key.

```sh
sudo install -o root -g evetools -m 640 /opt/evetools/repo/.env.example /etc/evetools/evetools.env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
sudo nano /etc/evetools/evetools.env
```

Copy that generated encryption key into `ENCRYPTION_KEY`. Configure:

| Variable | Value |
| --- | --- |
| BASE_URL | Your public HTTPS origin, without a trailing path, e.g. `https://tools.example.com` |
| PORT | `3014` for the supplied service/proxy templates |
| DATA_DIR | `/var/lib/evetools` |
| EVE_CLIENT_ID / EVE_CLIENT_SECRET | Your own EVE developer app credentials |
| ENCRYPTION_KEY | 64 hexadecimal characters, generated once and backed up |
| OWNER_CHARACTER_ID | The numeric EVE character ID of the installation owner, not a corporation/account ID |
| CORPORATION_ID | Your numeric EVE corporation ID |
| CORPORATION_NAME / CORPORATION_TICKER | Your corporation's name and ticker |
| SITE_NAME | Your displayed name; defaults to `EveTools` |
| ALLIANCE_TICKER | Optional; leave empty if unused |
| ESI_CONTACT | Your support email or public project/contact URL for API identification |

You can find numeric character/corporation IDs through EVE public sources such as a zKillboard entity link or ESI. Verify the owner ID carefully: that character receives installation-owner access. Startup validates required values and rejects missing/invalid owner IDs, corporation IDs or encryption keys. Never place real credentials in `.env.example`, Git, an issue or a screenshot. Do not regenerate the key for an existing database.

## 4. Built-in catalogue

The release contains the public CCP tables. No SDE import is required. Leave any older local catalogue in place for rollback. Your installation starts with no private moon surveys. Use Moon Surveys → Paste Scan Results to add your own.

## 5. Install and start the service

```sh
cd /opt/evetools/repo
sudo install -m 644 deploy/evetools.service deploy/evetools-deploy.service deploy/evetools-deploy.timer /etc/systemd/system/
sudo install -m 755 deploy/update.sh /usr/local/bin/evetools-deploy
sudo systemctl daemon-reload
sudo /usr/local/bin/evetools-deploy --local
sudo systemctl enable evetools.service
curl --fail http://127.0.0.1:3014/health
```

With `--local` the deployer validates the checked-out commit. Without it, it fetches `main`. It creates a separate release, installs dependencies, runs syntax checks and tests, switches the current symlink and starts/restarts EveTools. It leaves the previous application release in place if validation fails and rolls back files if startup health fails. It never imports somebody else's production database.

The template uses `/usr/bin/node`. `DATA_DIR`, the service ReadWritePaths, deployment data symlink and port must agree if you customise paths. To use a different port, change the environment, Nginx proxy and deployer's health URL together. On a fresh installation the health response should report `1.2.1` for this release; it does not prove ESI/Discord connectivity.

## 6. Nginx and HTTPS

Point your domain's A/AAAA records at this server; remove incorrect records. Edit `server_name` in the template before enabling it:

```sh
sudo install -m 644 /opt/evetools/repo/deploy/nginx.conf /etc/nginx/sites-available/evetools
sudo nano /etc/nginx/sites-available/evetools
sudo ln -s /etc/nginx/sites-available/evetools /etc/nginx/sites-enabled/evetools
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d tools.example.com
curl --fail https://tools.example.com/health
```

Only test production sign-in after HTTPS works. Keep the EVE callback and BASE_URL identical in origin. The proxy template avoids logging OAuth callback query strings and supports group-image uploads. Restrict SSH normally; do not expose port 3014 publicly. Follow your hosting provider's firewall instructions for HTTP/HTTPS/administration.

## 7. First login and setup

1. Sign in with the configured owner character. Owner access does not grant permission to read corporation ESI data without the required in-game role/scopes.
2. Open **Admin → Installation Setup**, save identity, and review the readiness checklist. Identity defaults are saved in the database at first startup; editing environment identity fields later does not overwrite saved settings. The configured owner remains in the environment.
3. Connect corporation access with an eligible CEO/director and wait for initial sync. Scope changes require reconnecting. Projects may need its separate connection. See **Admin → Corp ESI** and **ESI Status** for diagnostics.
4. Check **Admin → Whitelist**. A fresh installation allows its own configured corporation only. Add other corporations, alliances or pilots deliberately.
5. Create/configure groups and permissions. Starter groups do not automatically grant privileged pages. Configure recruitment before sharing its application link.
6. Choose [optional plugins](../docs/PLUGINS.md) under **Admin → Plugins**. Enable Wealth to show the Overview valuation and personal history. Configure SRP reviewers, Buyback, Logistics routes/rates and the approval-based Logistics group, and Timerboard visibility as needed.
7. For Discord, create your own bot/app and follow [Discord setup](../docs/DISCORD.md). The callback is `https://tools.example.com/auth/discord/callback`. Role management can remain off; configure channels under Notifications/Timerboard. Server Members Intent is needed for pilot scans.
8. Link an alt, allow sync to finish, and compare representative skills, fuel/timers and access against EVE. An absent scope or unavailable API should be labelled rather than assumed to be zero.

Once live corporation connections or snapshots exist, corporation identity is locked. Use another installation for another corporation. Your owner and private database are not shared with the developer or other installations.

## 8. Updates, backups and recovery

**Upgrading from 1.0.x** — take a verified backup before starting. Keep the existing environment, SSO settings and database. Stop the optional deploy timer during the upgrade. Create the `evetools-build` user from step 1 if missing. Follow the [Git or ZIP upgrade steps](../docs/UPGRADING.md), including installation of the new script and unit files. Merge the three `X-Real-IP` overrides and callback log exclusions into the active HTTPS configuration, preserving your domain and TLS settings. Check `sudo nginx -t` and reload Nginx. Verify the release with `/health` and Admin → System Health.

For a ZIP installation, use a new empty checkout for each updated ZIP, retaining the old checkout elsewhere. Repeat the ZIP snapshot commands and step 5. Use `--local` and leave the Git update timer disabled. Do not repeat step 3 or overwrite your environment file.

**Git updates** are manual by default.

```sh
# Back up first, then deliberately deploy the latest main branch.
sudo /usr/local/bin/evetools-deploy
curl --fail https://tools.example.com/health
sudo systemctl status evetools --no-pager
sudo journalctl -u evetools -n 80 --no-pager
```

Read [release notes](../docs/PATCH_NOTES.md) before updating. The optional timer tracks `main` and will auto-deploy later commits if you explicitly enable it with `sudo systemctl enable --now evetools-deploy.timer`. Leave it disabled to review updates yourself. Stop that timer during recovery.

Back up the private database with SQLite's backup facility for a consistent live backup, or stop the application before copying its database and associated WAL files. Keep backups outside release folders with restricted permissions:

```sh
sudo install -d -o root -g root -m 700 /var/backups/evetools
backup=$(sudo mktemp /var/backups/evetools/manual-XXXXXXXX.sqlite)
sudo sqlite3 -readonly /var/lib/evetools/tools.sqlite ".backup '$backup'" &&
  sudo sqlite3 -readonly "$backup" 'PRAGMA integrity_check; PRAGMA foreign_key_check; SELECT count(*) FROM users;'
printf 'Backup path %s\n' "$backup"
```

Expect `ok`, no foreign key violations and the expected user count. Stop if any command fails or the count is unexpected. This manual backup is unencrypted and does not set the nightly verification marker.

Also back up `/etc/evetools/evetools.env` securely and separately: losing the encryption key makes stored EVE/Discord tokens unreadable. Do not print or upload it. Retain timestamped backups according to your policy. Uploaded group images and member records are in the database; the catalogue can be reproduced from CCP SDE.

Application rollback is not database rollback. Review schema compatibility before pointing `current` at an old release. Restore a database only from a deliberate verified backup, with the service stopped and its original encryption key available. The service reads the catalogue shipped with the release. Replacing a local `catalog.sqlite` has no effect. Maintainers can [rebuild the public tables](../docs/MAINTENANCE.md#validate-changes) together before packaging. Never run the fictional preview process on the VPS.

## Optional corporation contact standings

To populate corporation/alliance contact standings, enable `esi-corporations.read_contacts.v1` on your EVE developer application, then use Reconnect Corporation ESI on Corporation Standings. This is an explicit optional corporation reconnect; normal sign-ins keep the existing scope set. Existing contacts grants are preserved on later corporation reconnects. NPC standings stay available without the new scope. Back up the database and original encryption key before applying an update; removal archives and typed audit tables migrate automatically.

## 9. Optional nightly backup and restore checks

After a successful start, run these commands once. The timer runs at 03:15 UTC. Store a separate, secure copy of the backup key and your application environment away from this host. The backup includes database records such as group images. Copy any files stored outside SQLite, including the environment, separately.

```sh
cd /opt/evetools/repo
sudo bash -ec 'umask 077; set -C; test -e /etc/evetools/backup.key || head -c 32 /dev/urandom > /etc/evetools/backup.key'
sudo install -D -m 644 deploy/restore.mjs /usr/local/lib/evetools-restore.mjs
sudo install -m 755 deploy/backup.sh /usr/local/bin/evetools-backup
sudo install -m 644 deploy/evetools-backup.service deploy/evetools-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start evetools-backup.service
sudo systemctl enable --now evetools-backup.timer
```

Each run creates an encrypted SQLite snapshot, decrypts a test copy and checks integrity before marking it verified. Archives in `/var/backups/evetools` are kept for about 30 days. Replicate them off host. To test a restore choose an existing archive and a **new** destination.

```sh
sudo /usr/bin/node /usr/local/lib/evetools-restore.mjs /var/backups/evetools/ARCHIVE.sqlite.enc /etc/evetools/backup.key /root/evetools-restored.sqlite
sudo sqlite3 /root/evetools-restored.sqlite 'PRAGMA integrity_check;'
```

Before a real restore stop the service and timers, keep the original database and WAL/SHM together elsewhere, install the verified copy as `/var/lib/evetools/tools.sqlite` with owner `evetools` and mode 600, and restore the matching application encryption key. Restart, check health, then resume any timers.
