# EveTools 1.2.1 · Group admin and Discord fixes, improved Wealth

**24 December 2026** · Maintenance release for 1.2.0. No new EVE SSO scopes.

## Group administration
- Fixed unintended group administrator assignments. Existing delegated assignments are cleared once on upgrade; ordinary memberships and site administrators stay unchanged.
- Explicitly add or remove individual group admins using the separate management controls.

## Discord
- Retain existing qualifying roles during inconclusive ESI checks; confirmed ineligibility still removes managed roles. Unverified evidence cannot grant new roles.
- Protect approved whitelisted group members from the fallback non-corporation policy. Verify all linked pilots before applying destructive non-corp actions.
- Audit role additions, removals, kicks, unlink cleanup and failed mutations.

## Wealth
- Include every readable corporation component in one click, or expand the breakdown to select individual components.
- Stage edits, save all changes at once, discard or receive an unsaved-change prompt.
- Access settings before the first valuation. Show the preceding valuation after settings changes only while its old access remains valid.
- Bound slow corporation reads and avoid duplicate in-flight reads; failed partial valuations do not create misleading history points.

Thanks to **Siggy (@AshrakTheWhite)** for the [Wealth improvements](https://github.com/Silent-UK/EveTools/pull/1).

## Upgrade

Back up your database and encryption key before upgrading. Re-add intended group admins after the first startup. Use the [upgrade guide](UPGRADING.md) or the [fresh-install guide](../deploy/SETUP.md).

The full ZIP includes runtime static data, dependencies' lockfile, tests and fitting-engine corresponding source. It excludes private data, credentials and installed dependencies. Node.js 24+ is required.
