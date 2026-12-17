# Wealth · Net asset value

**Wealth** (sidebar, under Wallet) values everything your linked pilots own at Jita prices and keeps one history point per day. The headline also appears as a **Net Asset Value** card on Overview, with the change since the last saved day and a link to Wealth. Pilots can hide the page (and the card) from **Settings → My Characters**.

## What is counted

| Component | Source | Valued at |
| --- | --- | --- |
| Wallets | Wallet snapshot | ISK balance |
| Items | Asset snapshot | Jita buy |
| Ships and fits | Assembled hulls plus fitted modules, drones and fighters | Jita buy |
| On sale | Open sell orders (Market snapshot) | Jita buy of the remaining units |
| Buy-order escrow | Open buy orders | Escrowed ISK |
| In contracts | Goods in open item-exchange and auction contracts your pilot issued; collateral on courier contracts your pilot accepted and is hauling | Jita buy / ISK |
| In production | Manufacturing jobs in progress | Jita buy of the output |

## Rules

- The unit price is the best Jita 4-4 buy order, never above the best Jita 4-4 sell order, with no hauling charge. The sell price is shown only as upside.
- Blueprints and copies, PLEX, skill injectors and extractors, Multiple Pilot Training certificates and Daily Alpha items are left out.
- High-value stacks (10M ISK or more) are capped at 10% of the last 30 days of The Forge volume. The rest is shown as **too thin to sell fast** and left out of the headline.
- Implants plugged into clones cannot be sold, so they are shown beside the total.
- Items without any Jita buy order are listed as unpriced.
- Goods inside your own outstanding courier contracts are not counted, because EveTools does not read courier contract items.

## Data sources

| Input | Where it comes from | Freshness |
| --- | --- | --- |
| Assets, wallet, market orders, contracts, industry jobs, clones | Each pilot's saved sync snapshots (`/characters/{id}/assets`, `/wallet`, `/orders`, `/contracts` and `/contracts/{id}/items`, `/industry/jobs`, `/clones` and `/implants`) | As of the pilot's last sync; Wealth shows each pilot's assets/wallet time |
| Jita buy and sell | ESI `/markets/10000002/orders?order_type=all&type_id=…`, best orders at Jita IV - Moon 4 (station 60003760), through the shared Jita reader also used by Planetary Industry and Buyback | Cached until ESI's expiry (about 5 minutes) |
| 30-day volume | ESI `/markets/10000002/history?type_id=…`, only for stacks worth 10M ISK or more | Shared public ESI cache |
| Manufacturing output per run | Bundled CCP blueprint data (`lib/manufacturing-recipes.json`) | Static data release |

Orders a pilot placed for its corporation and contracts issued for the corporation are the corporation's, so personal NAV leaves them out. If a 30-day volume cannot be read, the stack counts in full rather than being written down.

## Data and refresh

The page needs each pilot's assets and wallet snapshot. Market orders, contracts, industry and clones are added when those snapshots exist; hiding the Market or Industry page pauses those syncs, and a failed sync is reported with the previous data retained. A valuation is reused for 15 minutes or until a pilot sync saves newer data; **Refresh now** recalculates at once. In the background, the server also values each user (with the page not hidden) about once an hour.

## History graph

Each complete valuation saves a history point: hourly for the last 14 days, then the last point of each day. The graph shows the total, or **By component** stacks wallets, items, ships, sell orders, escrow, contracts and production. No point is saved when any pilot lacks assets or wallet data, a sync failed, a price read failed, or an open contract's items are still loading, so a partial read never draws a false dip. Inspecting another account does not write history, and the page is hidden during recruitment inspection.
