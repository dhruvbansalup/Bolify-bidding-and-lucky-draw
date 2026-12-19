# Deploy Bolify with Docker Compose

This setup runs one FastAPI process behind an HTTPS proxy, a migration job and a PostgreSQL 17 database on a single machine. The database uses a named Docker volume. Only the app publishes a port, bound to loopback. The image builds React separately and runs Python as an unprivileged user.

**A new deployment starts with an empty PostgreSQL database.** The local SQLite file stays on your computer. Schema migrations update an existing database in place. They do not transfer records between database engines. Plan and validate any data transfer separately before switching live users.

## 1. Prepare a private server

Install Docker with Compose v2 or later and an HTTPS proxy. Arrange DNS for your domain, accurate server time, persistent volume storage and outbound HTTPS for the draw relays. Use the repository root for every command. Only create the configuration file on the first installation.

```powershell
if (!(Test-Path deploy/.env)) { Copy-Item deploy/.env.example deploy/.env }
python -c "import secrets; print(secrets.token_hex(32))"
python -c "import secrets; print(secrets.token_hex(32))"
```

Enter one output into `POSTGRES_PASSWORD` and the other into `BOLIFY_SECRET` in `deploy/.env`. Use different values. The connection URL expects a hex password. Restrict access to the file. Keep an encrypted copy separately. Change `BOLIFY_PORT` if 8010 is occupied and update the proxy target to match. Process environment values override the file. Avoid printing the resolved configuration.

## 2. Build and start

```powershell
docker compose --env-file deploy/.env -f deploy/compose.yaml config --quiet
docker compose --env-file deploy/.env -f deploy/compose.yaml build app
docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --no-build
docker compose --env-file deploy/.env -f deploy/compose.yaml ps -a
curl.exe -fsS http://127.0.0.1:8010/healthz
```

On Linux, use `cp -n deploy/.env.example deploy/.env` and `curl`. The [Compose dependencies](https://docs.docker.com/compose/how-tos/startup-order/) wait for a healthy database and successful migration. Expect `migrate` to exit with code 0 and `app` to become healthy. If migration fails, inspect the job logs privately and stop the rollout. The health endpoint checks the current invitation and auction cycle columns and should return `{"status":"ok"}`.

## 3. Provision the host privately

```powershell
docker compose --env-file deploy/.env -f deploy/compose.yaml exec app python -m backend.create_host
```

Run this once in an interactive terminal. Enter a display name and a strong unique password of 15–128 characters twice when prompted. Production disables first-time web registration. The provisioning command refuses to overwrite an existing host.

## 4. Enable HTTPS and check mobile access

Use [deploy/Caddyfile](../deploy/Caddyfile) on the Docker host. Replace the example domain and loopback port. Validate the configuration with `caddy validate --config deploy/Caddyfile --adapter caddyfile`, then install it through your Caddy service. Preserve existing sites when merging configurations. Allow public access only through the proxy. Keep PostgreSQL and the app port private.

The proxy must preserve Host, forward WebSocket upgrades and avoid caching pages. Leave request logging disabled or redact invitation tokens and credentials. Browser logins need HTTPS for secure cookies. After enabling the site, test sign-in, an invitation in another browser, live updates, stop and resume actions, reopening and expiry over the actual domain. Confirm the invitation uses that domain. See the [release checklist](testing.md).

This single-server example uses the database bootstrap account for migrations and application access. Before wider use, separate runtime and database administration privileges, review the PIN and rate limits, and rehearse restore and load tests. Use one worker because presence and throttling are held in memory.

## 5. Back up and rehearse recovery

Choose a unique archive name for each backup. The commands below write binary data inside the database container and copy it directly to the host. Save the archive in restricted off-host storage along with the matching Git revision. Keep secrets separately protected.

```powershell
New-Item -ItemType Directory -Force backups
$stamp = Get-Date -Format yyyyMMdd-HHmmss
docker compose --env-file deploy/.env -f deploy/compose.yaml exec -T db pg_dump -U bolify -d bolify -Fc -f /tmp/bolify.dump
docker compose --env-file deploy/.env -f deploy/compose.yaml cp db:/tmp/bolify.dump "./backups/bolify-$stamp.dump"
```

Verify each step succeeded. On a **separate recovery stack** using the same PostgreSQL major version, copy the saved archive back and restore it to a new database. Use a fresh name for each rehearsal.

```powershell
docker compose --env-file deploy/.env -f deploy/compose.yaml cp "./backups/bolify-$stamp.dump" db:/tmp/restore.dump
docker compose --env-file deploy/.env -f deploy/compose.yaml exec -T db createdb -U bolify bolify_restore
docker compose --env-file deploy/.env -f deploy/compose.yaml exec -T db pg_restore --exit-on-error --no-owner -U bolify -d bolify_restore /tmp/restore.dump
docker compose --env-file deploy/.env -f deploy/compose.yaml exec -T db psql -U bolify -d bolify_restore -c "SELECT version_num FROM alembic_version"
```

Verify roster counts, the bid ledger and a known payout on the copy. During recovery, keep writes paused until the restored database and matching application have been checked and later changes reconciled.

## 6. Upgrade

Finish active auctions. Record the running revision and take a backup after stopping the app. Leave the database volume in place. Check out the reviewed release, then rebuild and run migrations before serving traffic.

```powershell
docker compose --env-file deploy/.env -f deploy/compose.yaml stop app
# Complete the backup above before continuing.
docker compose --env-file deploy/.env -f deploy/compose.yaml build app
docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --no-build --force-recreate migrate app
docker compose --env-file deploy/.env -f deploy/compose.yaml ps -a
```

Repeat the health and sign-in checks. If the rollout fails, restore the previous release against its verified backup. Keep the failed database for diagnosis. Avoid removing volumes. Updating an environment file alone does not rotate database credentials in an initialized volume.
