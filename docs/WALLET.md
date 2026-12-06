# Personal Wallet and FIFO trading

Wallet has Journal, Transactions and Trading profit views. Views, periods, pilot selection and filters are remembered per browser, signed-in account and inspection context. Named saved presets are stored locally in that same scope (up to 12); they do not change another pilot’s server preferences. Fees and Transfers are built-in shortcuts. Date charts, categories, items and pilot names support drilldown.

## Cash flow

The journal is the source for actual wallet movements, including fees and escrow. Market transactions are item purchase/sale values and are not added to journal totals. Transaction cards are labelled Sales revenue, Purchase spend and Trade cash flow; they are not profit. Direction is shown only for journal entries. Daily net bars and tables use the active filters. Click a chart day to select that UTC date. Market fees include the fee/refund categories retained in the journal; relisting is not guessed from an ambiguous broker charge.

## Realised FIFO trading

The selected period filters sales. Cost matching still starts with all earlier retained purchases, processed chronologically. The oldest available purchase units are consumed first, including partial lots. Transaction IDs deduplicate per pilot; purchases after a sale never retroactively cover it. Invalid trades and future records are excluded. Currency cost matching uses integer cents, with purchase-linked fee cents allocated over partial fills without losing the remainder.

Cost books are separate per pilot by default. Pool linked-character purchases only if those selected pilots share stock; this is an explicit assumption, not a discovered asset transfer. Personal and corporation trades never share a cost book. Direct market trades between currently linked characters are excluded from the model. A pilot filter limits the available source histories as well as the display.

Only sold units with matched purchases contribute to gross profit. Unknown-cost units, including manufactured/looted/transferred stock or purchases missing from retained history, are shown separately rather than assigned zero cost. Mixed-cost sales show profit for the matched portion only. Profit after linked fees subtracts fees only when the same pilot’s journal explicitly identifies the transaction via market_transaction_id. It includes the matched share of purchase fees and sale fees. Broker/order charges without that link remain in the recorded/unallocated fee summary. This is not guaranteed all-in net profit, and the reports do not invent a fee rate.

FIFO inventory is unmatched market purchase lots at the selected end date, with purchase cost, outstanding linked fees and age. It is not a physical asset balance: consumption, manufacturing, loot and transfers are not reconstructed from wallet transactions. Oldest 200 open lots are displayed; totals cover all lots. FIFO sales are paginated at 100. Separate CSV exports include all filtered sales, the complete item profit summary, and every remaining purchase lot, including unknown-cost coverage.

## Coverage and resolution

Coverage shows earliest/latest retained entries, last successful snapshot and refresh issues. Retained history is not guaranteed complete or lifetime history. No new EVE scopes are requested. Existing wallet permissions, account isolation, administrator inspection and recruitment restrictions remain authoritative. No new public wallet endpoints are added.

During wallet sync, type categories use the local catalogue. Up to 20 unique eligible station/structure locations are resolved per sync, with 24-hour successful and six-hour failed lookup intervals; inaccessible locations keep IDs and do not fail the wallet import. Existing snapshots survive a wallet sync failure. New names/categories appear after the next successful sync.

Run `node --test tests/wallet-trading.test.mjs tests/personal-wallet.test.mjs tests/wallet.test.mjs`, then normal syntax checks and the complete suite before release.

## Corporation Wallet

Corporation Management → Wallet reuses the same accounting views for the corporation’s own seven wallet divisions. It does not merge in any personal wallet history. Select all divisions or one division; the comparison and balance table identify divisions by their configured names. Cost books remain separate per division unless Pool selected wallet divisions is enabled. Selecting a single division also limits source purchase history to that division.

Corporation saved filters and up to 12 named presets are stored separately from personal-wallet preferences and scoped by browser, account, inspection target and corporation. Transfers / payments groups reported player donations, corporation payments and corporation account withdrawals. Operating cash flow excludes those categories; neither setting claims they are proven internal division movements. The journal still records both sides when supplied, and journal cash flow must not be added to market transaction totals.

Transaction party IDs identify the real corporation, counterparties and trading characters where reported. Internal numeric division keys are not presented as character IDs; CSV headers identify divisions. Location/category enrichment is bounded to ten eligible location lookups per corporation sync, retains unresolved IDs, and does not invalidate a complete financial snapshot if lookup fails. Existing server-side corporation page grants and financial-scope checks remain unchanged.
