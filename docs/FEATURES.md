# EveTools feature guide

[Home](../README.md) · [Plugin setup](PLUGINS.md) · [Permissions](PERMISSIONS.md)

## Start your session

Check **Dashboard → Needs your action** for expiring connections, applications, quotes and payouts. The calendar brings recurring events and structure timers together. Dates and events start at the top left of each day. Use **Overview** to check each pilot’s last successful sync before acting on a balance or inventory.

## Find your ISK

| Question | Where to look |
| --- | --- |
| What changed my net worth? | [Wealth](WEALTH.md) → History → By component. Compare wallets, orders, assets, ships, contracts and production. |
| Did I make a profit on those sales? | [Wallet](WALLET.md) matches trades using FIFO. Check unknown costs and fees before reading the profit figure. |
| Where did I leave that ship? | [Asset Search](ASSET_SAFETY.md) shows nested inventory and a separate Asset Safety view. |
| Who has a specific item? | [Search Pilots](PAGES.md#search-pilots) requires a separate permission. The results come from saved personal inventories. |

## Prepare a fleet

Use Skills & Queues, Skill Plans and Compare to check readiness across pilots. In Fittings, import a fit and select a pilot to see skill-dependent results. Fitting Workbench uses All Skills V when no pilot is selected. See [calculation limits](FITTING_WORKSPACE_REVIEW.md) before relying on projections.

Use Timerboard for friendly, hostile and neutral timers. A fleet lead can share events through the calendar. If Ship Replacement is enabled, pilots can submit losses for review.

## Plan a fuel run

1. Open **Corporation Management → Structures** and check the sync and inventory timestamps.
2. Filter by region or type. **Needs attention** narrows the list to urgent sites. Clear it for a full regional shop.
3. Read stock and estimated days together. The bars use a 30-day scale, with warnings at 14 and seven days. Moon drills also show gas.
4. Set **Fuel planning** to 7, 30, 60 or 90 days and apply the filters. Changing the planning period changes the shopping list, while the bars keep their 30-day scale.
5. Check excluded items and unknown rates before choosing **Copy Fuel Shopping List**. Missing data can leave an item off the list.

In **Moon Mining**, check the extraction schedule, inventory age, production and estimated depletion. Value estimates exclude operating costs. Each new site starts with empty survey data. Import your own scans under **Moon Surveys → Paste Scan Results**.

## Run corporation services

- Check corporation members, roles, standings, wallets, contracts, projects, assets and industry jobs. Projects has its own connection.
- Review industry slots, blueprints, planetary production and mining activity across linked pilots.
- Configure [Logistics](LOGISTICS.md) for courier jobs and Buyback for quotations. Complete contracts and ISK transfers in EVE before recording completion in EveTools.
- Use [Recruitment](RECRUITMENT.md) for applicant review, [custom pages](PAGES.md) for reference material and [announcements](INSTALLATION_AND_DASHBOARD.md#announcements) for time-limited notices.
- Review changes in Audit Log and diagnose delays with [System Health](ESI_DIAGNOSTICS.md).

If a page is missing, check the installation’s plugins, group grants and the pilot’s display settings. For connection or data problems, use [Troubleshooting](TROUBLESHOOTING.md).
