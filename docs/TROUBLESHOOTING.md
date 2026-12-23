# Troubleshooting EveTools

## Is it the site, the proxy or an integration?

On the host, run the read-only checks below. Adjust the port and unit name for custom installs.

```sh
curl -fsS http://127.0.0.1:3014/health
sudo systemctl status evetools --no-pager
sudo journalctl -u evetools -n 60 --no-pager
sudo nginx -t
```

If local health fails, start with the application journal. If it succeeds, compare the public HTTPS health endpoint. A healthy build confirms the web process is answering. Test EVE and Discord separately.

| Symptom | Check first | Next step |
| --- | --- | --- |
| Service exits at startup | Node version, service paths, environment and private directory ownership | Compare with [Setup](../deploy/SETUP.md). Keep the original encryption key. |
| HTTPS returns 502 | Local health and Nginx upstream port | Match the port in the environment, proxy and deployer. Validate Nginx before reloading. |
| EVE sign-in loops or callback fails | Exact HTTPS origin, `/auth/callback` and forwarded protocol | Compare the developer application callback with Installation Setup. Never post a callback URL containing a code. |
| Owner cannot reach Admin | Character ID used at sign-in | Verify `OWNER_CHARACTER_ID` in the installed environment and restart after correcting it. |
| Corporation data missing | **Admin → Corp ESI**, pilot roles and last sync | Reconnect with an eligible character. Projects and contact standings have separate opt-in connections. |
| Many pilots show temporary ESI issues | **System Health → ESI traffic**, global cooldown and next retry | [Compare limits and skipped requests](ESI_DIAGNOSTICS.md). Let scheduled retries run. |
| No Wealth or history gaps | Plugin, personal visibility, missing snapshots and incomplete quotes | [Check valuation rules](WEALTH.md). A partial read can leave the previous point in place. |
| Group lead missing controls | Assigned account, group policy and request status | Check [Manage applications vs Manage members](PERMISSIONS.md). Exit inspection first. |
| Bot appears offline or roles have stalled | **Configure Discord → Test Connection**, linked account and role hierarchy | [Check Discord setup](DISCORD.md). The REST integration can work while the bot appears offline. |
| No verified backup | Backup service journal and last timer run | [Run and check a backup](../deploy/SETUP.md#9-optional-nightly-backup-and-restore-checks). A manual copy does not update the verification marker. |
| Old build after update | Running symlink, health build and selected Git commit | Check [upgrade and rollback](UPGRADING.md). A failed start can restore the previous build. |

## Asking for help

Include the version, a UTC timestamp, affected page, whether one or many accounts are affected, and a redacted error summary. Reproduce with the [local preview](../README.md#local-preview) where possible. Keep raw logs, tokens, pilot lists and private data out of public issues. See [security reporting](SECURITY.md).
