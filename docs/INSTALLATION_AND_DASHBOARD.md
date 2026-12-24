# Installation and Dashboard administration

[Host setup](../deploy/SETUP.md) · [Plugin settings](PLUGINS.md) · [Roles and groups](PERMISSIONS.md)

## Installation Setup

Admins can view **Admin -> Installation Setup**. Only the installation owner can save identity settings or create starter groups. The owner remains `OWNER_CHARACTER_ID` in the private environment; this page never transfers ownership or displays secrets.

For a fresh public installation, set `SITE_NAME`, `CORPORATION_ID`, `CORPORATION_NAME`, `CORPORATION_TICKER` and optionally `ALLIANCE_TICKER` in the server environment before first startup, alongside the existing EVE client, encryption key, base URL and owner settings. These identity defaults are persisted on first start. Fresh installations allow their configured corporation only; extra organisations must be added deliberately.

The setup page shows the callback URL, required normal-login scopes, and readiness of the owner account, EVE configuration, corporation authorisation and saved corporation data. Use its links to connect corporation access, configure allowed organisations, choose plugins and set group permissions. Projects still uses its separate optional scope/connection. The checklist checks configured state; a successful live connection is established through the existing EVE authorisation flow.

Site name and logo come from installation settings. Changing the corporation ID on an unconnected installation requires a service restart before using the new corporation. Once corporation authorisations, connections or snapshots exist, corporation identity is locked. Use an independent database/installation for a different corporation. This is a single-corporation deployment, not a multi-tenant hosting service.

**Create starter groups** adds Members (open) and Leadership (approval) if their names do not already exist. It does not change existing groups, enrol members or grant privileged pages. Configure the intended permissions in Group Setup.

## Needs your action

Dashboard collects relevant reconnection issues, SRP/Buyback balances and review/payment queues, Logistics quotes/requests, pending group requests and recruitment applications. It honours plugin availability, the user's reviewer rights and page preferences. Personal tasks belong to the signed-in account; staff queues appear as corporation tasks. Completed/in-progress updates remain in the existing plugin sections.

Dashboard sections can be hidden in Settings -> Dashboard, and use the existing remembered collapse behaviour. Announcements appear first, followed by attacks and reinforcement alerts, then the action list. Open Dashboards refresh their sections every two minutes while visible, preserving the current scroll position. Other workspace checks keep their existing interval.

## Announcements

Admins publish a title, plain-text message, expiry (EVE time/UTC), and an audience: all members, or approved members of a selected group. Group requests do not grant visibility. Deleting a group leaves its notices hidden, never public. Expired notices stop appearing on Dashboard.

**Mark as read** hides a notice for that account only. Admin deletion removes it for everyone. Recruit accounts cannot access member announcements; inspection cannot publish, delete or mark notices as read. Use Corporation Management -> Announcements to edit or delete current notices. Editing a title, message or audience makes the notice unread again; changing only its expiry preserves read status.

## Audit Log

Admins can search and page through successful API mutations recorded since audit logging was enabled. Entries contain the actor, UTC timestamp, an action label and target route, plus a small allowlist of status/amount/identifier fields where supplied. Request bodies, message content, tokens, secrets, query strings and arbitrary errors are not recorded. Failed requests and inspection writes are not logged as successful actions.

This is an application activity log, not a reconstruction of older activity or a tamper-proof external logging service. Background ESI reconciliation is not represented as a human API change. Audit records survive account removal because they do not reference users through a cascading foreign key. The API has no edit/delete operation for audit entries.

## Removals and audit history

Unlinking an alt immediately removes its credentials, queued jobs, shares and active character data. Saved snapshots are moved into an administrator-only removal archive, rather than remaining active. Admin > Users > Removals shows the character, former account, removal time and retained dataset count. Permanent deletion requires confirmation and only deletes that archived removal; a later reauthorization of the same character stays intact. Full account cleanup also clears its removal archives. Older deletions without a removal record are not reconstructed.

Audit Log supports searches by actor/target, event type and From/To EVE dates (UTC; To includes the whole day). Direct interaction produces at most one activity event per account every ten minutes. Background page refreshes do not create activity events. ESI issues and recoveries are recorded as transitions without upstream error text, tokens or request bodies. Earlier audit rows remain available under Other changes.

## Corporation Standings

Corporation Standings separates NPC standings from corporation contact standings. To show corporation/alliance contacts, reconnect Corporation ESI with `esi-corporations.read_contacts.v1` after enabling that scope on the EVE developer application. This permission is requested only by the explicit standings reconnect; ordinary sign-ins keep their existing scope set. Saved NPC and contact rows remain visible with an error notice during temporary failures or missing authorization. Faction logos use the supported corporation image route. Contract tabs open on Corporation, and request Alliance rows/enrichment only when selected.


## Delegated group admins

In **Admin → Group Setup**, use the separate Group admins panel to search registered accounts and explicitly add or remove each delegate. Saving general group settings never changes delegated administrators. Multiple delegates are supported. They receive **Manage Groups** under Management and may act only within their assigned groups and [delegated permissions](PERMISSIONS.md). On the first 1.2.1 upgrade, old delegated assignments are cleared once; ordinary memberships and site admin rights remain unchanged. Reassign only your intended leads.

## System Health

Open **Admin → System Health** below Audit Log. Check the running build, static data, uptime, memory, SQLite and WAL sizes, and the last verified local backup. A blank backup timestamp means there is no local verification marker. Check the [nightly backup service](../deploy/SETUP.md#9-optional-nightly-backup-and-restore-checks) separately from any manual copies.

![System Health in a fictional installation showing process metrics and route timing](images/admin-health.png)

For slow pages, compare request count, median (p50) and p95 in milliseconds. With very few requests, one slow response can dominate p95. Timings use the most recent 256 responses per route. A restart resets process counters. For sync issues, check [ESI traffic and retries](ESI_DIAGNOSTICS.md) before starting another sync.
