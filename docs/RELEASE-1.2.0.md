# EveTools 1.2.0 · Wealth, fuel planning and group admins

**23 December 2026** · Upgrading from 1.0.3? You can go straight to 1.2.0. No new EVE SSO scopes are required.

## Where is your ISK?

Open **Wealth** to see what your linked pilots own, what is tied up in orders and contracts, and how that total has changed. The Overview card gives you the headline. The history chart lets you trace a change back to wallets, fitted ships, hangar stock or industry.

- Search by pilot, corporation, item or location. Hide alts to shorten the tables without removing their value from the total.
- Include an alt corporation’s wallets, orders, assets or contracts independently. All four start off. Leave shared corporation assets out of your personal total.
- See which items have no buy orders and which stacks may be slow to sell. Valuations use Jita buy prices capped at sell. Unverified volumes are labelled and incomplete reads can pause history updates.
- History keeps hourly points for 14 days, then daily points. Changing your linked pilots triggers a new valuation.

Site admins can enable **Wealth** under **Admin → Plugins**. Thanks to **Siggy (@AshrakTheWhite)** for [the original Wealth contribution and follow-up work](https://github.com/Silent-UK/EveTools/pull/1). This edition uses the shared Jita pricing service with PI and Buyback.

## Plan the next fuel run

**Corporation Management → Structures** now shows fuel stock and estimated days together. Moon drills also show gas. The bars use a 30-day scale, turn amber at 14 days and red at seven. Use the 60- or 90-day shopping list to plan a longer run. Moon Mining shows inventory age and estimated depletion so you can spot an old reading before committing to a haul.

## Give group leads the right access

Assign multiple admins to a group from **Admin → Group Setup**. An industry lead can review applications and manage existing memberships for Industry without receiving site-wide admin rights. Application decisions, membership management and linked-character searches have separate controls. Alt search starts off. Delegates cannot approve themselves or grant admin rights.

## When ESI slows down

- A pilot or endpoint cooldown no longer automatically pauses unrelated character data. Shared limits still apply when ESI requires them.
- Saved data remains visible. Deferred syncs survive a restart and retry in stages. Overview shows the next eligible retry time.
- **Admin → System Health**, below Audit Log, shows slow routes, queued work, ESI limits, retries, database size, the static data build and the last verified local backup.
- Optional views load on demand. Overview requests a smaller Wealth summary and active pages check for changed data before refreshing. Calendar dates and events now align at the top left.

## For operators

The full installer includes CCP Tranquility build **3857798** from 17 December, with 54,147 item types, 64 additional manufacturing recipes, 16 additional reprocessing recipes and updated Synchronizer rig slots. A fresh install starts with an empty moon survey catalogue. No separate SDE download is needed.

**Before upgrading**, back up your database and encryption key separately. Keep your existing environment file and private data directory. Review the updated proxy and service templates before enabling the isolated build user, health-checked deployments or optional encrypted nightly backups. A code rollback does not undo database migrations.

[Download the full ZIP](https://github.com/Silent-UK/EveTools/releases/download/v1.2.0/EveTools-v1.2.0.zip) · [Installation and upgrades](https://github.com/Silent-UK/EveTools/blob/v1.2.0/deploy/SETUP.md) · [Wealth valuation rules](https://github.com/Silent-UK/EveTools/blob/v1.2.0/docs/WEALTH.md)
