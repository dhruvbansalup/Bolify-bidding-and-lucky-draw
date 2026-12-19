# Verification

Install dependencies using the [README](../README.md). Run these from the project root.

```powershell
npm.cmd run format:check
.venv\Scripts\ruff.exe check app.py backend migrations scripts tests
.venv\Scripts\ruff.exe format --check app.py backend migrations scripts tests
npm.cmd test
npm.cmd run test:browser
```

## Database isolation

The [GitHub Actions workflow](../.github/workflows/ci.yml) runs on pull requests and pushes to main. It installs the pinned dependencies, checks formatting, runs the suite against both database engines and exercises the production bundle in Chrome. The PostgreSQL service and its test credentials exist only for the job.

The default Python suite creates a temporary SQLite file. For a PostgreSQL pass, set `TEST_DATABASE_URL` in the test shell to a **disposable** database ending in `_test` or `_qa`. The account needs permission to create a schema. Supply the real credentials through the environment, keep them out of shell history and never point tests at live data.

```powershell
$env:TEST_DATABASE_URL = 'postgresql+psycopg://tester@localhost:5432/bolify_test'
npm.cmd test
Remove-Item Env:TEST_DATABASE_URL
```

The fixture creates a random schema, verifies the search path and drops that schema after the run. Changing `DATABASE_URL` alone does not select a test target. Unit and integration checks cover settings, backups, upgrades, access replacement, group changes, expiry, masked snapshots, stale confirmations, duplicate checkout, simultaneous actions, settlement and draw fallback.

## Browser checks

`npm run test:browser` builds the app, starts an isolated API on a free loopback port, runs four workflows in sequence and shuts it down. It creates a temporary SQLite database and saves local screenshots under `.checks/`. Install Chrome and set `CHROME_PATH` if it is outside the standard Windows or Linux path.

| Workflow | Checks |
| --- | --- |
| browser | First setup, mobile PIN entry, bids, timer settlement and expiry |
| workflows | Saved groups, masking, Hindi, extensions, corrections and name reveal |
| checkout | Cancel, changed lead, watch-only reload, host checkout and draw eligibility |
| draw | Optional input, receipt and payout |

## Before inviting members

Use separate host and member profiles over HTTPS. Test a real phone, background and resume it, and replace the session from another browser. Check displayed timestamps, room expiry and name masking. Try checkout for an offline invitee. Verify that a lone remaining bidder can continue, the last checkout closes promptly, and a no-bid draw retains the full roster. Repeat load and recovery checks against a staging copy of the intended deployment.
