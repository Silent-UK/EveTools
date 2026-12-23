# EveTools maintenance and contributions

## Validate changes

Use Node.js 24 or newer and Python 3. Install dependencies with `npm ci`; the catalogue is bundled. To refresh it, use Python 3.11+ and run `python3 scripts/package-sde.py path/to/eve-online-static-data-3857798-jsonl.zip` with the actual build number in the official CCP JSONL archive name. Commit the generated public tables together. Verify the build in System Health. Run `npm run check` and `npm test`. Tests use fictional local HTTP servers and temporary databases. Test results do not establish live EVE or Discord connectivity. Optional moon merge checks use `python3 scripts/test-merge-moon-surveys.py`.

Keep layouts compact and theme-aware. Check server-side access, inspection/recruitment restrictions, snapshot retention during transient failures and the mobile layout for affected views. Do not expose private responses or credentials in logs. Place regressions in the relevant test module.

## Public releases

Align the version in package.json, package-lock.json, public/app.js and server.mjs; add release notes. Rebuild `lib/fitting-source.zip` after final edits. Inspect the archive and Git diff for secrets/private data, preserve licences, then commit, push and tag the release when authorised. Never copy a live data directory or the private Git history of an installation into this public repository. The bundled moon catalogue must stay empty; importers work with operator-provided data.

## Installation updates

Follow the [upgrade and rollback guide](UPGRADING.md) for a pinned version or ZIP snapshot. Only run the unpinned command below when you intend to deploy the latest main branch.

Operators should review release notes and back up the database plus encryption key before updating. The supplied `deploy/update.sh` validates a separate release before switching the current symlink and restarting the service; it rolls back application files if startup health fails. It does not reverse database migrations. Use `sudo /usr/local/bin/evetools-deploy` for a deliberate update. The optional timer is disabled unless an operator explicitly enables it.

Keep .env and database backups outside releases and out of Git. Never replace an existing encryption key to troubleshoot a login failure. Preserve saved ESI snapshots on API outages. See [Setup](../deploy/SETUP.md) for backup and recovery steps.

## Optional data tooling

The in-app moon clipboard importer needs no extra Python packages. The advanced legacy workbook converter `scripts/import-moon-surveys.py` requires `openpyxl` in an isolated Python environment and its expected workbook schema; it is not required for normal installation. The merge utility supports preview before deliberate writes. CCP static-data and fitting rebuild scripts are documented in their source and the fitting guide; do not replace runtime datasets with incomplete imports.

## Building installation packages

After the tests rebuild the fitting source, stage the intended public files and review the index. Run `python3 scripts/release-zip.py dist` from the repository root. This packages tracked installation files, excludes GitHub automation, verifies the embedded source against the index and writes a checksum alongside the ZIP. Validate a clean extraction before publishing. The v1.2.0 workflow checks the original repository, main branch, changed workflow path and release message prefix. Use a new version for future releases. Keep published archives and their checksums stable.
