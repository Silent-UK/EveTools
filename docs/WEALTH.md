# Wealth · Net asset value

**Wealth** (sidebar, under Wallet) values everything your linked pilots own at Jita prices and keeps hourly history for 14 days, then one point per day. The headline also appears as a **Net Asset Value** card on Overview, with the change since the last saved day and a link to Wealth. Pilots can hide the page (and the card) from **Settings → My Characters**.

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
| Jita buy and sell | One pull of the whole Forge order book, ESI `/markets/10000002/orders?order_type=all&page=…` (every page, no `type_id`), keeping the best buy and sell at Jita IV - Moon 4 (station 60003760) per type. Stored once in `public_cache` (`/tools/forge-book`) and shared by every user. Valuations between pulls make no price requests | Reused for 3 hours. If a pull fails, the previous table is used for up to 6 hours, with a notice; after that the run is incomplete and saves no history point. The page shows "Jita prices from …" |
| 30-day volume | ESI `/markets/10000002/history?type_id=…`, only for stacks worth 10M ISK or more; at most 50 new histories per valuation, the rest are read on later runs and count in full until then | Shared public ESI cache |
| Manufacturing output per run | Bundled CCP blueprint data (`lib/manufacturing-recipes.json`) | Static data release |
| Corporation wallets and orders (only corporations you include) | ESI `/corporations/{id}/wallets` and `/corporations/{id}/orders`, read through one of your pilots; which corporation each pilot is in comes from its roles snapshot | Reused for 20 minutes |

Orders a pilot placed for its corporation and contracts issued for the corporation are the corporation's, so personal NAV leaves them out. If a 30-day volume cannot be read, the stack counts in full rather than being written down.

## Corporations

The **Corporations** section lists every player corporation your linked pilots are in, so alt corporations can be counted. Each one has four switches, all off by default, so a shared corporation whose ISK is not yours never inflates your NAV:

| Switch | What counts | Needs a pilot in that corporation with | Reused for |
| --- | --- | --- | --- |
| Wallets | Every division's balance | Accountant, Junior Accountant or Director | 20 minutes |
| Market orders | Sell orders at item value, buy orders as escrow. Without a reader, only the orders your own pilots placed for the corporation | Accountant, Trader or Director (for every order) | 20 minutes |
| Hangar assets | Everything in the corporation's offices and hangars (including deliveries and asset safety, as for pilots), placed at the office's station or structure, valued like personal assets: Jita buy capped at sell, blueprints, PLEX and injectors left out, ships as hull plus fit, the 10% volume cap. The office containers themselves are skipped | Director | 1 hour |
| Contracts | Goods in outstanding item exchanges and auctions the corporation issued, at item value, and collateral on couriers it accepted and is still hauling, as ISK. Item lists are read up to 50 per refresh; until all are read the valuation is incomplete | Corporation contract access (the contract scope) | 1 hour |

Included corporations appear as their own rows under **By character**. A switched-on value that none of your pilots can read is shown as **Unavailable** with the reason, in the Corporations section and in the corporation's row, and the page says the total leaves it out. It is never shown as 0. Missing permission does not stop history points; a failed read does: the last saved copy is used where there is one, otherwise the value is Unavailable, and that hour's history point is not saved.
## Data and refresh

The page needs each pilot's assets and wallet snapshot. Market orders, contracts, industry and clones are added when those snapshots exist; hiding the Market or Industry page pauses those syncs, and a failed sync is reported with the previous data retained. A valuation is reused for 15 minutes or until a pilot sync saves newer data; **Refresh now** recalculates at once. In the background, the server also values each user (with the page not hidden) about once an hour.

## History graph

Each complete valuation saves a history point: hourly for the last 14 days, then the last point of each day. The graph shows the total, or **By component** stacks wallets, items, ships, sell orders, escrow, contracts and production. No point is saved when any pilot lacks assets or wallet data, a sync failed, a price read failed, or an open contract's items are still loading, so a partial read never draws a false dip. Inspecting another account does not write history, and the page is hidden during recruitment inspection.


Enable Wealth in **Admin → Plugins** before use. Disabling it hides the page and overview card and pauses valuation ticks; existing history is retained.
