# EveTools

[![Release 1.2.1](https://img.shields.io/badge/release-1.2.1-7357cc)](https://github.com/Silent-UK/EveTools/releases/tag/v1.2.1)
[![Node.js 24+](https://img.shields.io/badge/Node.js-24%2B-317849)](deploy/SETUP.md)
[![Licence AGPL-3.0-only](https://img.shields.io/badge/licence-AGPL--3.0--only-375982)](LICENSE)

**A self-hosted EVE Online dashboard for pilots and corporations.** Track the value of your hangars, plan the next fuel run and give group leads the tools to manage their own members. Each installation serves one corporation and stores its data in SQLite.

[Download 1.2.1](https://github.com/Silent-UK/EveTools/releases/download/v1.2.1/EveTools-v1.2.1.zip) · [Checksums](https://github.com/Silent-UK/EveTools/releases/download/v1.2.1/SHA256SUMS.txt) · [Install](deploy/SETUP.md) · [Upgrade](docs/UPGRADING.md) · [Release notes](docs/RELEASE-1.2.1.md)

![Wealth preview showing a fictional pilot's ISK breakdown and history](docs/images/wealth.png)

*Wealth with fictional data. Switch between the total and individual components to see where a change came from.*

## Start here

| I want to… | First step |
| --- | --- |
| Explore without an EVE account | [Run the local preview](#local-preview) |
| Host EveTools | [Set up Linux, HTTPS, EVE SSO and the service](deploy/SETUP.md) |
| Update an existing site | [Choose Git or ZIP and verify the new build](docs/UPGRADING.md) |
| Set up the corporation | [Connect Corp ESI](docs/INSTALLATION_AND_DASHBOARD.md) and [assign access](docs/PERMISSIONS.md) |
| Enable optional features | [Configure the six plugins](docs/PLUGINS.md) |
| Diagnose a problem | [Troubleshooting](docs/TROUBLESHOOTING.md) · [ESI diagnostics](docs/ESI_DIAGNOSTICS.md) |

## What you can do

- **Pilots** — link mains and alts, compare skills, check clones, follow industry jobs and trace [wallet profit](docs/WALLET.md) or [net asset value](docs/WEALTH.md).
- **Industry and logistics** — inspect structure fuel and gas, copy a shopping list, plan moon extractions and manage [courier jobs](docs/LOGISTICS.md).
- **Fleet teams** — check fitting readiness, share fittings, follow reinforcement timers and review replacement claims.
- **Directors and recruiters** — review applications, delegate group decisions, manage [Discord roles](docs/DISCORD.md) and check System Health.

[Explore the feature guide](docs/FEATURES.md) · [Read the changelog](docs/PATCH_NOTES.md)

## Local preview

Use Node.js 24 or newer and Git on your own computer. In a new directory run

```sh
git clone https://github.com/Silent-UK/EveTools.git
cd EveTools
npm ci
node scripts/preview.mjs
```

Open [127.0.0.1:3014](http://127.0.0.1:3014). Stop with Ctrl+C. The preview uses fictional records and bypasses sign-in. **Keep it private. Never put it behind a public proxy.** For sample courier jobs, set `PREVIEW_LOGISTICS=1` before starting.

## Production

Use a separate Linux installation, database, domain and encryption key per corporation. The [installation guide](deploy/SETUP.md) covers the developer application, scopes, owner character, Nginx and systemd. Start with your own corporation on the whitelist. A CEO or director with the required roles must authorise corporation data.

The public CCP catalogue is included. Moon surveys start empty. Keep your environment, tokens, snapshots and private scans out of Git. Read [security and reporting](docs/SECURITY.md) before opening access.

## Development and licence

See [maintenance and tests](docs/MAINTENANCE.md) and [fitting engine builds](docs/FITTING_WORKSPACE_REVIEW.md). EveTools uses [AGPL-3.0-only](LICENSE) and includes the VYRAJ fitting engine. Preserve the [upstream notices](vendor/vyraj/NOTICE.md) and **Fitting Workbench → Corresponding Source** download. Rebuild it after edits with `node scripts/build-fitting-source.mjs`.

Originally developed as STEMP Tools. Public releases and individual corporation installations have independent version histories. Thanks to [Siggy (@AshrakTheWhite)](https://github.com/Silent-UK/EveTools/pull/1) for contributing Wealth.

EVE Online and CCP assets belong to CCP Games. EveTools is independent of CCP Games and has no CCP endorsement. [CCP developer resources](https://developers.eveonline.com/)
