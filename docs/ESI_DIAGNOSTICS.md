# ESI diagnostics

## Start with System Health

Open **Admin → System Health → ESI traffic**. Compare the last trigger with the cooldown end and the next scheduled retry. In **Overview**, expand the affected pilot’s refresh details and check the last successful sync.

| What you see | What it means |
| --- | --- |
| Limits | Upstream 420 or 429 responses observed since startup. |
| Skipped | The local limiter held a request during cooldown. It never reached CCP. |
| A single pilot or route affected | A 429 usually pauses that pilot’s rate-limit group or route family. Public calls share a public bucket. |
| Global ESI cooldown | A 420 or a remaining ESI error allowance below 10 pauses requests across groups. |
| Automatic retries | Saved retry entries represent affected categories and pilots. They can survive a restart. |

The cooldown lasts at least 60 seconds and honours a longer Retry-After interval. A global cooldown also accounts for the ESI error reset. Saved data remains visible while waiting. A burst of local skips can follow one upstream limit, so compare these counts before concluding CCP is down. Wait for the scheduled retry and check whether the last successful timestamp advances.

## Detailed journal traces

Tracing is on by default. The admin page shows aggregate statistics. Individual trace events appear in the service journal as JSON with the prefix `[ESI trace]`.

```sh
journalctl -u evetools --since "30 minutes ago" --no-pager | grep '\[ESI trace\]'
```

Use your installation service name if customised. `cooldown_trigger` records the response that tripped the existing limiter, including status, duration, selected rate-limit headers and an ESI request ID if provided. `request_failure` distinguishes HTTP errors from network timeouts. `summary` shows endpoint request/error/status counts, cache hits and timings for the current activity window; it emits at a cooldown trigger or when the next request arrives after a minute. `cooldown_skip` identifies local requests suppressed after a trigger. A healthy response with low error allowance can indicate earlier errors or another application sharing the server's public IP; it is not proof of a CCP outage.

Location-only failures also include the numeric location ID so invalid station targets can be identified. Other endpoint numeric IDs are normalised, query strings and request/response bodies are omitted. Character correlation uses numeric character IDs only. Tokens, cookies, authorisation headers and raw exception text are never logged. At most 200 detailed events and 100 endpoint groups are retained per activity minute; summaries show the top 20 groups. Existing system journal retention applies; no separate trace database is created. Set application config `esiTrace:false` to disable tracing. Disabling trace output leaves scheduling and cooldown decisions intact. Redact IDs before sharing excerpts.

## Location and contract lookups

Denied structure (403/404) and missing station (404) GET lookups are remembered for 24 hours in `esi_location_failures`. Character and corporation auth contexts are separate, as are individual pilots. Public station failures use a public cache key. No 401, rate-limit or transient server errors are cached this way. Negative hits are counted in activity summaries. The first lookup after expiry retries ESI; successful responses clear the entry.

Asset Safety location 2004 resolves locally. IDs outside the documented NPC station range (60000000–63999999) are not sent to the station endpoint. See CCP ESI asset location reference: https://docs.esi.evetech.net/docs/asset_location_id.html .

A 429 with the `char-contract` rate-limit group pauses only that pilot’s contract list and item requests for the advertised retry interval (with a 60-second minimum). Global ESI error-budget protection still applies. Completed contracts reuse successful saved item details; at most 100 closed contracts per pilot are backfilled in one pass, after live contracts. A rate-limit response ends detail lookups for that pass.
