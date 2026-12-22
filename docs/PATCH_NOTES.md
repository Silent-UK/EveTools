# EveTools - Unreleased

- Wealth: new personal page with net asset value across linked pilots, valued at Jita 4-4 buy prices from saved snapshots. Shows the breakdown (wallets, items, ships and fits, sell orders, buy-order escrow, contracts, production in progress), an hourly/daily history graph (total or by component, refreshed in the background), per-character totals, top holdings, places and unpriced items. Blueprints, PLEX and injectors are excluded, thin stacks are capped at 10% of 30-day Forge volume, and implants are shown beside the total. Overview shows the headline as a Net Asset Value card. See [Wealth](WEALTH.md).

Wealth ships as an opt-in service plugin, off by default, as in STEMP Tools v1.1.3: enable it in **Admin → Plugins**. Disabling it hides the page and the Overview card and pauses background valuation; saved history is kept. No new EVE scopes are required. Each pilot can still hide the page from Settings.

Wealth can also count alt corporations: the Corporations section lists each player corporation your pilots are in, with separate switches for its wallets and its market orders (both off by default). Wallets need a pilot with Accountant, Junior Accountant or Director; orders read in full with Accountant, Trader or Director, otherwise only the orders your pilots placed for that corporation count. Hangar assets (with a Director pilot) and contracts (outstanding item exchanges and couriers the corporation hauls) can be included too; a switched-on value no pilot can read shows as Unavailable with the reason and is left out of the total, never counted as 0. Sections on the Wealth page now keep the open or closed state you chose while a valuation refreshes. A search box filters pilots, corporations, items and places, and alts are hidden by default (Show alts brings them back; totals always include them). Jita prices now come from one shared pull of the whole Forge order book, reused for 3 hours by every user, instead of one ESI request per held item type; the status line shows when prices were pulled.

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
- Align STEMP, NARVI and public EveTools version labels to 1.0.2. NARVI is pushed for Streken's manual deployment.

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
