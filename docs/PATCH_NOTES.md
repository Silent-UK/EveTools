## 1.2.1 — Group administration, Discord role safety and Wealth

- Reset existing delegated group administrator assignments once on upgrade; regular group memberships and site administrator rights are unchanged.
- Assign/remove one explicit group administrator at a time, separately from saving group settings.
- Keep auto-enrolled memberships and existing Discord roles through inconclusive ESI checks. Confirmed failed requirements still revoke appropriate roles; incomplete evidence cannot grant new ones.
- Protect whitelisted approved group members from the fallback non-corporation policy; verify all linked pilots before applying destructive non-corp actions.
- Audit Discord role additions, removals, kicks, unlink cleanup and failed mutations without exposing credentials.
- Adapted Siggy’s follow-up (AshrakTheWhite, EveTools PR #1 through 2b95fbf): one-click corporation inclusion, optional component breakdown, batch save/discard and unsaved-change protection.
- Show corporation settings before valuation, label prior valuations after settings changes only while authorized, and bound slow corporate reads without adding partial Wealth history.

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

---

# EveTools v1.0.3 - Expanded update (6 December 2026)

- Personal and Corporation Wallet: FIFO trading profit, fees, estimated stock and age, cash-flow charts, spending breakdowns, character/division comparisons, saved filters and CSV exports. Unknown purchase costs remain explicit; division stock stays separate unless pooled.
- Calendar: rolling four-week view on Dashboard and Operations Calendar, with existing filters and recurring events preserved.
- Structures: unanchoring countdowns on Dashboard, Calendar and Timerboard, manual Unanchoring timers and an optional Discord alert.
- Dashboard: cleared or superseded attack alerts stay hidden, including delayed notification imports.
- Discord Timerboard: reinforcement timers remain for one hour after exit, unless marked Saved. Completed anchoring/unanchoring timers still clear on completion.
- Includes the existing v1.0.3 Corporation Contracts performance, Corporation/Alliance classification and active-status default fixes.

Back up your database and existing encryption key before updating. No new EVE scopes are required. This expanded release retains version 1.0.3; existing 1.0.3 installations must update to the new commit/package to receive these additions.

# EveTools v1.0.3 - Corporation Contracts fixes

- Fix browser memory exhaustion on large contract histories by sharing party/location lookup dictionaries and processing the history once per render. Keep full saved history, 50-row pagination, filters and CSV export.
- Correct the Corporation and Alliance tabs to use actual party IDs instead of ESI availability labels. Corporation includes contracts addressed to or accepted by the corporation and contracts issued on its behalf. Alliance includes contracts addressed to/from the alliance, including those ESI labels personal.
- Reclassify saved history into the corrected tab caches without waiting for a complete ESI sync. Keep Alliance lazy loaded and preserve saved data when alliance identity cannot be checked.
- Default both tabs to Outstanding & In Progress. Completed and other saved statuses remain available through Status > All or individual statuses. Clear returns to the active default; explicit saved choices are preserved.
- Search only parties and locations belonging to each contract, rather than unrelated names in the shared lookup history.

Back up your database and existing encryption key before updating. No new EVE scopes are required. Saved contract history is retained.

# EveTools v1.0.2 - Character removals, audit history and corporation views

- Unlinking a character stops tracking, removes credentials, sync jobs and sharing, and retains a snapshot archive in Admin > Users > Removals. Admins can search removals and permanently delete retained data with confirmation; removing an old archive cannot delete a newly relinked character.
- Expand audit history with direct user activity, sign-ins and character additions/removals, group applications/leaves and settings changes, Discord connection changes, timers, links, pages and ESI failure/recovery events. Activity and repeated ESI failures are deduplicated. Add name/target, audit type and inclusive UTC date-range filters.
- Add Corporation Standings tabs for factions, NPC corporations, corporations, alliances, agents and characters. Fix faction logos and load corporation contact standings using the new read-only contacts scope; preserve saved standings and show reconnect/error guidance when needed.
- Split Corporation Contracts into Corporation (default) and Alliance tabs. Alliance rows and item enrichment are requested only when the Alliance view is selected.
- Resolve Pilot, From and To names in Market journal details, keeping IDs visible and backfilling unresolved retained history in bounded batches.
- Include the held Tower under attack notification option, native POS attack parsing, compact Discord embeds and folder paths containing spaces in the public EveTools release.
- Updated the public EveTools version labels to 1.0.2.

Back up the database and existing encryption key before updating. Schema changes run automatically. Existing director connections may need Corporation ESI reauthorization for `esi-corporations.read_contacts.v1`; other saved data remains available. Removed-character archives never contain access/refresh tokens and are not exposed through normal inspection or member APIs. Existing removals without an archive cannot be reconstructed from data that was already deleted.


# EveTools v1.0.1

- Share reinforced Mercenary Den timers for verified corporation members on the site and, when enabled, the Discord Timerboard. Owners do not need a Discord link for shared timer visibility; existing alert mention and access rules are preserved.
- Add independent Discord alerts and channels for Structure Anchoring, Moon Ready to Fracture and Moon Fractured. Distinguish manual and automatic fractures, retain retries and avoid duplicate or obsolete alerts.
- Add Structure Destroyed alerts for confirmed corporation structure and Mercenary Den losses, including structures removed from the current inventory. Ordinary disappearance, transfer and ship losses do not count as destruction.
- Add Pilot joined corporation alongside Pilot left corporation, with independent settings, safe initial baselines and shared roster reads.
- Arrange Discord Notifications into six compact rows: Dens, Structures, Moons, Pilots, Groups and Fuel, with up to three columns and responsive layouts.
- Preserve generic installation defaults, existing saved settings, private data boundaries and the empty bundled moon survey catalogue.

Back up your database and existing encryption key before updating. New notification types are off until configured. No additional EVE scopes are introduced; alerts use existing saved notification syncs. This release does not include the separate public demo or bypass normal SSO.

# EveTools v1.0.0 - Logistics location finder

- Search synced corporation structures, known courier locations, configured locations and public NPC stations from Logistics Admin.
- Select a result to fill its name and numeric location ID automatically, enriching existing rows instead of duplicating them.
- Support station aliases such as Jita 4-4; keep manual entry for unknown private structures and preserve admin-only settings access.

# EveTools v1.0.0 - Isotope courier pricing and hauler workflow

- Configure directional isotope quantities and ISK-per-isotope costs. Isotope mode calculates the courier reward from fuel only, without a volume surcharge or site quote request.
- Automatically refresh corporation-assigned courier snapshots while Logistics is enabled, respecting ESI caches; show matched route fuel costs alongside actual rewards.
- Add exclusive hauler Claim, Release and Complete actions and completed history. Distinguish locally recorded delivery from ESI-verified completion.
- Preserve legacy volume pricing, cargo limits, admin-only settings and approval-based Logistics access.

# EveTools v1.0.0

Initial public release of EveTools: self-hosted pilot and corporation management built around EVE SSO and ESI.

- Pilot dashboards, linked mains/alts, skills and queues, industry slots, fittings and skill plans, assets, wallets, contracts, PI and Mercenary Dens.
- Corporation profiles, members and access, structures with fittings, fuel and gas, projects, industry, assets and moon survey/production tools.
- Timerboard with targets, calendar recurrence, reinforcement/attack/anchoring alerts and Dashboard action queues.
- Optional Discord, SRP, Buyback and Logistics plugins, group approvals, recruitment, announcements and audit logs.
- Installation-owned identity, startup configuration validation, generic hosting templates and setup/backup instructions.
- No live accounts, credentials, tokens, databases or corporation moon-scan records are included. Import your own surveys.

Derived from STEMP Tools v0.46.145. The STEMP and NARVI installations retain their independent version histories.
