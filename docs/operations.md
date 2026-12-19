# Operations and upgrades

## Settings

The backend reads the project root `.env` at startup. Process variables take precedence. Restart after changes. The Compose deployment has a separate `deploy/.env` described in [Deployment](deployment.md). Never commit either file.

| Setting | Behavior |
| --- | --- |
| `BOLIFY_ENV` | `development`, `test` or `production`. Production disables browser enrollment for the host. |
| `DATABASE_URL` | Defaults to `sqlite:///bolify.db` relative to the project root. PostgreSQL uses `postgresql+psycopg://user:password@host:5432/bolify`. Required in production. |
| `BOLIFY_SECRET` | Stable private signing key. Development generates `.bolify-key` when blank. Production requires at least 32 characters. Changing the key invalidates sessions. |
| `SECURE_COOKIE` | Use 0 for local HTTP. Production requires 1 and browser access over HTTPS. |
| `AUTO_MIGRATE` | Defaults to 1 locally. The deployment uses 0 and applies migrations before starting the service. |

## SQLite backup and upgrade

Stop the local process before an upgrade. Check the configured database path and use that file in place of `bolify.db` if necessary. The snapshot command opens the source read-only, creates a timestamped file under `backups/` and checks its integrity and foreign keys.

```powershell
.venv\Scripts\python.exe scripts/backup_sqlite.py bolify.db
.venv\Scripts\python.exe -m alembic current
npm.cmd run migrate
.venv\Scripts\python.exe -m alembic check
npm.cmd run build
npm.cmd start
```

Keep the backup, signing key and environment settings in restricted storage. Retain the release identifier. Verify the restored data in a separate location before relying on the backup.

## Schema history

| Revision | Change |
| --- | --- |
| 0001 | Create the baseline or adopt an existing database. Import older bids in ID order if the ledger marker is absent. |
| 0002 | Move group and auction rosters to membership tables with stable slots and relationship checks. Enforce unique active bid amounts per room. |
| 0003 | Record when a member stops bidding and who initiated it. |
| 0004 | Add rotatable invitation tokens, visibility duration, auction cycles and member revisions. Preserve existing slots, invitations and bids. |
| 0005 | Add bid_ledger.via_host. Older offers default to direct member bids. Apply this upgrade before starting the updated service. |

Inspect `alembic_version`, member counts, bid totals and a known result after upgrade. A schema mismatch stops startup when automatic upgrades are disabled. For rollback, pause writes, preserve the current database and restore the matching release and backup to a fresh path. Validate before switching `DATABASE_URL`. Reconcile any later changes first. Never run old and new writers concurrently.

## Sessions, access and retention

One signed device cookie identifies a browser profile. Changing accounts replaces that profile’s prior session. Signing into the same account elsewhere revokes the old session. Different browsers, private windows and cleared cookies can create new profiles on the same hardware. The server cannot enforce one account per physical phone across independent browsers.

The host session expires after 12 hours. Password changes and permanent deletion recheck the current password and share a five-attempt, 15-minute limit. Password changes remove the host login and increment the account version. The next sign-in issues a new session. See [OWASP guidance on password changes](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#change-password-feature) and [session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

Run one Uvicorn process. Presence and throttling are in memory. Monitor clock synchronization and closing worker errors. Keep invite URLs out of logs. Expiring a link removes access and retains stored records. Decide who may access backups, how long to retain them and when to delete them. Store the host password privately. No self-service host recovery is provided.
