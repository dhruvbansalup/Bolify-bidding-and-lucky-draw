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
5. Each bid needs confirmation. Choose **Stop bidding** to watch. The host can stop or resume individual members. When everyone stops, bidding closes immediately.
6. **Reopen auction** gives everyone more time. Accepted bids stay in place and the previous result moves to Activity. If the invitation expired, share the new link.
7. **History** keeps completed auctions for the host. Filter by bidder participation or presence, inspect the timeline, or confirm deletion with the host password. To update that password, open **Account → Change password**.

An accepted bid stays valid after a member stops bidding unless the host reverses it. For a ₹1,00,000 total, a ₹5,000 minimum and ₹2,000 surplus, the winning bid is ₹7,000 and the payout is ₹93,000. With no valid bids, the draw includes **all invited members**, even those who stopped bidding. The payout is ₹95,000.

### Bidding for a member

In the host roster, select **Place bid** beside an online or offline member. Check their name, the total and the payout, then confirm. History marks the offer **Placed by host**. If someone stopped bidding, resume their participation first.

### Shared lucky draw

When bidding closes without a valid offer, a two-minute countdown starts for all invitees. Members may submit an optional number while waiting. The host can select **Start draw now** to close entries early. The wheel follows the same server timeline on every screen, including after a refresh. Use **Verify draw** to check the final receipt.

## Sound effects

Use the speaker beside the language button to test sounds, change volume or mute. Button feedback, live alerts and countdowns have separate switches. Sounds start after an interaction and stay quiet in hidden tabs. The browser synthesizes the effects locally. See [sound controls](docs/guide.md#sound-controls).

## Project map

| Path | Contents |
| --- | --- |
| `app.py`, `backend/` | FastAPI, session handling, database transactions, settlement and live updates |
| `src/`, `public/` | React, translations, styles and assets |
| `migrations/versions/` | Ordered Alembic schema changes |
| `tests/` | Unit, integration and browser checks |
| `scripts/`, `deploy/` | Local tooling and production configuration |
| [docs/](docs/README.md) | [User guide](docs/guide.md), [हिन्दी](docs/hindi.md), [data model](docs/design.md), [API](docs/api.md), [operations](docs/operations.md) and [tests](docs/testing.md) |

Run `npm test` for Python, wheel and audio tests, or `npm run test:sounds` for the audio logic alone. Run `npm run test:browser` for six Chrome workflows. Database tests use disposable storage. The [deployment guide](docs/deployment.md) covers PostgreSQL, private host provisioning, upgrades and recovery.
