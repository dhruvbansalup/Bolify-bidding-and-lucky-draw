# Bolify

Private group auctions with live bids, host moderation, automatic settlement and a verifiable lucky draw. The web app works in English and Hindi. It records bids and calculates payouts. It does not collect or transfer money.

## Start locally

On this Windows installation, run `npm.cmd start` in the project folder, then open [Bolify](http://127.0.0.1:8010). If the server is already running, open the link directly. Use your existing host password. A new database asks you to set up its only host account on first visit.

For a clean installation with Node 24, Python 3.14 and uv, run these commands from the project root.

```powershell
uv venv .venv --python 3.14
uv pip install -r requirements.txt
npm.cmd ci
npm.cmd run build
npm.cmd start
```

On other platforms, activate the virtual environment and run `python -m uvicorn app:app --host 127.0.0.1 --port 8010 --no-access-log` for the last step. Rebuild after editing frontend files. For live editing, run `npm.cmd run dev` alongside the API.

## First auction

1. Open **Members** and add people. Copy each PIN privately while it is visible.
2. Open **Groups**, save a member list and select **New auction** on that group.
3. Check the total amount, minimum bid, increment, duration, result visibility, anonymous bidding and extra seconds per bid.
4. Start the auction. Copy the invite to a separate browser profile to try member access while staying signed in as host. Loopback links work only on the computer running the server.
5. Use the history to correct mistakes. **End auction** produces a result or draw. **Expire link now** immediately removes everyone's access.

## Documentation

- [Host and member guide](docs/guide.md)
- [हिन्दी में उपयोग](docs/hindi.md)
- [Service design and data model](docs/design.md)
- [API and real-time events](docs/api.md)
- [Operations, upgrades, privacy and recovery](docs/operations.md)
- [Automated and manual checks](docs/testing.md)

The local version uses SQLite. PostgreSQL is supported through SQLAlchemy. See the operations guide before any public use. The original project notes describe the initial proposal. The guides above describe the implemented behavior.
