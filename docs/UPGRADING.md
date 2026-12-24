# Upgrade EveTools to 1.2.1

You can upgrade directly from 1.0.3 or 1.2.0 with the existing EVE SSO scopes. These instructions use the paths in [Setup](../deploy/SETUP.md). For a new installation, start there instead.

**Important:** 1.2.1 clears all existing delegated group admin assignments once on first startup. Re-add only the intended group admins. Normal group memberships, site admins and private data remain intact.

## Before changing files

1. Read the [release notes](RELEASE-1.2.1.md). Schedule a quiet period. Record which timers were active, then pause automatic deployments if installed.
2. Record the running build and the destination of `/opt/evetools/releases/current`. Check available disk space for another build and backup.
3. Make a [verified database backup](../deploy/SETUP.md#8-updates-backups-and-recovery). Keep the original environment file and encryption key separately. If using encrypted backups, preserve the separate backup key too.
4. Check Node.js 24+, npm and Python 3. On older installations, create the isolated build account from setup step 1 if `id evetools-build` fails. Keep your existing data directory and site identity.

```sh
systemctl list-timers --all 'evetools*'
readlink -f /opt/evetools/releases/current
curl -fsS http://127.0.0.1:3014/health
# If installed and running
sudo systemctl stop evetools-deploy.timer
```

Wait for any active deploy service to finish. Choose **one** source below.

## Git installation

To deploy the exact published tag, review the checkout first. Stop if there are local edits or an unexpected remote. Preserve any customisations before switching.

```sh
cd /opt/evetools/repo
sudo -u evetools git status --short --branch
sudo -u evetools git remote get-url origin
sudo -u evetools git fetch origin tag v1.2.1
sudo -u evetools git diff --stat HEAD v1.2.1
sudo -u evetools git diff HEAD v1.2.1 -- deploy/
```

After review, check out the release. A detached HEAD is expected.

```sh
sudo -u evetools git switch --detach v1.2.1
```

Use **Install and verify** below. Keep automatic deployment disabled to stay pinned. The deployer without `--local` fetches and deploys `origin/main`, even when your checkout points to a tag.

## ZIP installation

Download **EveTools-v1.2.1.zip** and **SHA256SUMS.txt** from the [release](https://github.com/Silent-UK/EveTools/releases/tag/v1.2.1). Run these checks in the download folder.

```sh
sha256sum -c SHA256SUMS.txt
readlink -f /opt/evetools/releases/current
```

Continue only after the ZIP reports OK. Confirm the live service runs from a separate managed release. If it runs directly from the checkout, plan a migration before moving that directory.

1. Keep the previous checkout under a new name outside the active path. Create an empty `/opt/evetools/repo` owned by `evetools:evetools`.
2. Repeat only the ZIP extraction and local Git snapshot steps in [Setup section 1](../deploy/SETUP.md#1-host-requirements). Keep your original environment. Skip key generation.
3. Keep the Git deployment timer disabled. A ZIP snapshot has no upstream remote.

## Install and verify

1. Compare the new service and Nginx templates with your installed copies. Preserve your domain, TLS and custom paths. Apply the `X-Real-IP` overrides to all three proxy locations and disable access logging for both OAuth callbacks. Run `sudo nginx -t` before reloading Nginx.
2. Follow [Setup section 5](../deploy/SETUP.md#5-install-and-start-the-service) to install the updated units and deploy script, reload systemd and deploy with `--local`. This uses the committed checkout. Uncommitted changes are excluded.
3. Compare the health build with the selected commit. For a ZIP snapshot, use its local commit ID.

```sh
sudo -u evetools git -C /opt/evetools/repo rev-parse HEAD
curl -fsS http://127.0.0.1:3014/health
sudo systemctl status evetools --no-pager
```

Expect `ok` to be true and version `1.2.1`. Check HTTPS, owner login, existing characters, corporation snapshots and **Admin → System Health**. The bundled CCP build is **3857798**. Enable [Wealth](WEALTH.md) if wanted. Resume only the timers appropriate for the chosen update policy.

## If deployment fails

A failed build leaves the running release in place. If startup health fails after switching, the deployer attempts to restore the previous release. Check the actual symlink, health response and journal before assuming rollback succeeded. A held revision is recorded under `/var/lib/evetools-deploy/failed-<sha>`. Investigate the first failure before retrying it.

**Rolling back code does not reverse database migrations.** If neither release starts, stop deployment and backup timers and the application. Preserve the current database and WAL/SHM files together. Follow [backup and recovery](../deploy/SETUP.md#9-optional-nightly-backup-and-restore-checks) with a compatible release and matching keys. Confirm which writes would be lost before restoring an older snapshot.
