# Roles, groups and permissions

EveTools checks three things separately. The whitelist controls who can join. Site roles and approved groups control which tools they can use. EVE scopes and in-game roles control which data the connected characters can supply.

| Role | What it allows | Boundary |
| --- | --- | --- |
| Installation owner | Site administration, identity changes and starter group creation | Set by `OWNER_CHARACTER_ID` in the private environment. Changing the site name leaves ownership unchanged. |
| Site admin | Configure plugins, users, groups and page grants. Review Audit Log and System Health. | Corporation ESI still needs an eligible character. |
| CEO or director | Access supported corporation views after role verification | No automatic ownership or plugin configuration rights. |
| Group admin | Manage existing requests or members in assigned groups according to the group policy | Cannot edit grants, appoint delegates, decide their own membership or add arbitrary accounts. |
| Approved member | Use the pages and reviewer queues granted to the group | Pending requests confer no grants. Personal visibility settings cannot grant access. |
| Recruit | Manage their application and linked pilots. Apply to groups marked **Visible to recruits**. | Member and staff pages stay locked until membership is confirmed. |
| Delegated recruiter | Review and inspect applicants using the Recruitment grant | Inspection is read-only and limited to applicants. See [Recruitment](RECRUITMENT.md). |

## Example — let an industry lead approve requests

1. Under **Admin → Group Setup**, edit Industry and choose **Approval**.
2. In the separate **Group admins** panel, search and explicitly add the intended registered lead. Repeat for additional leads. Linked pilot names identify the same account.
3. Enable **Manage applications**. Clear **Manage members** if the lead should only handle requests. Leave **Search linked pilot names** off unless needed. These choices apply to every delegate in this group.
4. Save. The lead opens **Management → Manage Groups**. Site admins use **Admin → Group Management**.
5. Check that a request from another account appears and unrelated groups stay hidden. To revoke delegation, remove the account from the separate Group admins panel. Review group membership and page grants separately.

**On the first 1.2.1 startup, existing delegated group administrator assignments are cleared once.** Re-add intended delegates; ordinary members and site admin rights are unchanged.

**Review the group’s existing grants first.** Anyone able to approve members can give those members the access attached to the group, including reviewer queues and mapped Discord roles.

## Membership methods

- **Auto Accept** approves a submitted application immediately.
- **Approval** waits for a reviewer.
- **Restricted** checks eligibility. A single pilot must meet all requirements.
- **Auto Enrol** adds eligible accounts without an application and rechecks them. A manual rejection blocks automatic re-enrolment.

Hidden groups stay out of the directory. Auto Enrol can still run. Treat [Search Pilots](PAGES.md#search-pilots), Recruitment and financial reviewer grants as separate decisions. Check [Discord role mappings](DISCORD.md) when changing membership.
