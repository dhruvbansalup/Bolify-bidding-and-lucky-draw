# Operations and upgrade guide

## Configuration

| Variable | Behavior |
| --- | --- |
| DATABASE_URL | Defaults to sqlite:///bolify.db. PostgreSQL URLs use psycopg. |
| BOLIFY_SECRET | Stable private signing secret. When unset a random key is persisted in .bolify-key. |
| SECURE_COOKIE | Set to 1 behind an HTTPS reverse proxy. Direct HTTPS requests also set secure cookies. |
| CHROME_PATH | Optional Chrome executable override for browser checks. |

Run from the project root with one Uvicorn process. The presence map and throttling are in process memory. A browser profile receives a signed device cookie and one signed session. Active logins enforce uniqueness for the browser identifier and account. PIN and approval sign-ins use the same replacement logic. Account changes are observed through storage events and server revalidation. A separate browser, private window or cleared cookies can create a different profile on the same hardware. No physical fingerprinting is performed.

## Upgrade and rollback

Stop writes before backing up. Use SQLite online backup or a consistent database dump, and store the signing key separately under restricted access. First startup creates missing tables and copies legacy bids to bid_ledger in ID order. The ledger-v2 marker prevents repeat imports. Original bid rows are retained. Existing credentials still work, but the new single-session cookie requires signing in again.

For this workspace the checked pre-upgrade backup is .checks/pre-v2.db. Keep it private. Check the counts of members, auctions and legacy bids against the backup, then confirm database integrity. Restore a backup to a separate path and point DATABASE_URL there to validate it before switching. Restoring an older copy discards later changes unless they are reconciled. Never run two versions against one database.

## Deployment boundaries

The local server binds only to 127.0.0.1. Before inviting remote phones, set up the host privately, use HTTPS with WebSocket forwarding, preserve the original Host header, disable proxy caching and redact room tokens in logs. Keep credentials, keys, databases, screenshots and backups outside the published files. Use persistent storage and verify time synchronization. Ensure outbound relay access. Keep PostgreSQL private, load test writes, review the short PIN policy and conduct a security review before handling consequential auctions.

Expiry removes access without deleting records. Establish retention and access policies for backups, bid history and exported receipts before wider deployment. The current release has no public hosting, payment processing or self-service host password recovery.
