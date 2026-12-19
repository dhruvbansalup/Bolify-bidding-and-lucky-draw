# Bolify

Run private group auctions in English or Hindi. One host manages members, PINs, saved groups and live rooms. Members follow a private link, review each bid and can stop bidding while they watch the result. Bolify calculates amounts in whole rupees. It does not transfer money.

## Try it locally

Use Node.js 24 and Python 3.14. From the repository root on Windows, run the following in PowerShell. Keep an existing `.env` and signing key when upgrading. [Back up your database](docs/operations.md) before running a new release.

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.lock -r requirements-dev.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd ci
npm.cmd run build
npm.cmd start
```

On macOS and Linux, use `.venv/bin/python`, `cp -n .env.example .env` and `npm`. The npm scripts find the virtual environment automatically. Open [Bolify](http://127.0.0.1:8010). Local startup upgrades SQLite automatically by default. For frontend development, keep the API running and start `npm run dev` in a second terminal.

1. Set up the host on first use or sign in with the existing password.
2. Add members, share their PINs privately and save a group. Choose **New auction** beside the group.
3. Enter the total value, minimum bid, increment and timer. Select name visibility and seconds added per bid.
4. Try an invite in a separate browser profile to keep the host signed in. Local links work only on this computer. Use the [HTTPS deployment guide](docs/deployment.md) before inviting remote phones.
5. Each bid needs confirmation. Members can check out themselves. The host can confirm checkout for a member. The last checkout ends bidding immediately.

An accepted bid stays valid after checkout unless the host reverses it. For a ₹1,00,000 total, a ₹5,000 minimum and ₹2,000 surplus, the winning bid is ₹7,000 and the payout is ₹93,000. With no valid bids, the draw includes **all invited members**, even those who checked out. The payout is ₹95,000.

## Project map

| Path | Contents |
| --- | --- |
| `app.py`, `backend/` | FastAPI, session handling, database transactions, settlement and live updates |
| `src/`, `public/` | React, translations, styles and assets |
| `migrations/versions/` | Ordered Alembic schema changes |
| `tests/` | Unit, integration and browser checks |
| `scripts/`, `deploy/` | Local tooling and production configuration |
| [docs/](docs/README.md) | [User guide](docs/guide.md), [हिन्दी](docs/hindi.md), [data model](docs/design.md), [API](docs/api.md), [operations](docs/operations.md) and [tests](docs/testing.md) |

Run `npm test` for the Python suite and `npm run test:browser` for four Chrome workflows. Both use disposable databases. The [deployment guide](docs/deployment.md) covers PostgreSQL, private host provisioning, upgrades and recovery.
