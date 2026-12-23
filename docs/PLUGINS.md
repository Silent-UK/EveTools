# Plugin setup

Site admins manage six optional features under **Admin → Plugins**. Changes save when you change a control. Reopen the page to verify the saved settings. Check access with an ordinary member account before announcing a feature.

![Six plugin switches in the fictional preview with Wealth enabled](images/admin-plugins.png)

## Decide who can use each feature

| Plugin | Configure first | Verify |
| --- | --- | --- |
| [Discord](DISCORD.md) | Choose **Configure Discord**. Set the application, bot, server and exact callback. Start with role management off. | Run **Test Connection**, then link a test account in Settings. Check the destination channel before enabling alerts. |
| Ship Replacement | Choose a reviewer group or keep **Site admins only**. | Confirm a reviewer can see the claim queue. Record payment after sending ISK in EVE. |
| [Wealth](WEALTH.md) | Enable it and let each pilot sync assets and wallet. Corporation values start excluded. | Check **My Characters → Wealth** and the Overview card. The initial valuation can take time. |
| Timerboard | Set **Audience** to all corp members, directors/CEO/admins, or a specific group. Select the intended group when restricting access. | Check the board with accounts inside and outside the audience. Discord publishing has separate settings. |
| Buyback | Choose the Buyback reviewer group. Leave this with site admins if there is no review team. | Check a quote, the reviewer queue and the in-game contract before marking payment. |
| [Logistics](LOGISTICS.md) | Enabling creates an approval-based Logistics group. Configure locations, rates, limits and route direction under **Management → Logistics → Admin**. | Calculate a sample courier fee. Check the return journey separately for isotope pricing. |

## Roll out one group at a time

For an industry team, create an approval group under **Admin → Group Setup**. Choose it as the Buyback reviewer group and approve the reviewers as members. Delegating membership management alone does not make somebody a reviewer. See [Permissions](PERMISSIONS.md).

## Before switching a plugin off

- **Discord** pauses role changes. Remove unwanted managed roles while the integration still works.
- **Wealth** hides the page and card and pauses background valuations. Existing history stays in the database.
- **Logistics** hides the group from applications and retains requests, memberships and configuration.

Review any outstanding payments, contracts or deliveries in EVE. A plugin switch cannot settle them.
