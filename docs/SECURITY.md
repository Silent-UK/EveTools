# EveTools security and reporting

## Report a suspected security issue

Use [GitHub’s private reporting form](https://github.com/Silent-UK/EveTools/security/advisories/new) if enabled. If unavailable, ask [the maintainer](https://github.com/Silent-UK) for a private contact channel. Keep sensitive details out of public issues, pull requests and Discord.

Include the affected version, expected permission boundary, observed result, impact and a minimal example using fictional data. Omit session cookies, authorisation codes, bot tokens, database files and real character details. Only test on an installation you control.

## Before opening the site

- Set the owner by **character ID**. Confirm the whitelist contains only intended organisations or pilots. Review [group grants](PERMISSIONS.md) with an ordinary test account.
- Use the [production templates](../deploy/SETUP.md). Keep Node on loopback behind HTTPS. Preserve the proxy header overrides and callback log exclusions. Never expose the fictional preview.
- Keep the application environment outside the checkout. Restrict access to the operator and service account. Keep build jobs separate from the service and private data.
- Grant the Discord bot only the roles and permissions needed. Check [role mappings](DISCORD.md) before enabling synchronisation.
- Review third-party changes before deployment. Leave automatic deployment off if you need approval before each change.

## What to protect

| Material | Recovery implications |
| --- | --- |
| Application environment and `ENCRYPTION_KEY` | Existing encrypted connection credentials depend on the original key. Generating a different key does not recover them. |
| SQLite database and backups | Contain private pilot and corporation records, including saved snapshots and group images. Keep copies outside public directories. |
| Optional `backup.key` | Required to decrypt nightly archives. Back it up separately from the archives and the application environment. |
| Source downloads | Review the packaged files after customisations. Keep secrets, uploads, private surveys and production fixtures out of source directories. |

## If credentials were exposed

Limit access to the affected installation, preserve relevant logs privately and revoke exposed credentials at their issuer. Replace affected credentials in the installed configuration and verify the connection. Review Audit Log and external service activity. If the application encryption key or database was exposed, assess stored connections before resuming service. Verify a restore in isolation using [the recovery guide](../deploy/SETUP.md#9-optional-nightly-backup-and-restore-checks).
