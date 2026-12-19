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

The fixture creates a random schema, verifies the search path and drops that schema after the run. Changing `DATABASE_URL` alone does not select a test target. Unit and integration checks cover settings, backups, upgrades, access replacement, group changes, expiry, masked snapshots, stale confirmations, duplicate stops, simultaneous actions, settlement and draw fallback.

## Browser checks

`npm run test:browser` builds the app, starts an isolated API on a free loopback port, runs six workflows in sequence and shuts it down. It creates a temporary SQLite database and saves local screenshots under `.checks/`. Install Chrome and set `CHROME_PATH` if it is outside the standard Windows or Linux path.

| Workflow | Checks |
| --- | --- |
| browser | First setup, mobile PIN entry, bids, timer settlement and expiry |
| workflows | Saved groups, masking, Hindi, extensions, corrections and name reveal |
| checkout | Cancel, changed lead, watch-only reload, host confirmation and draw eligibility |
| draw | Confirm an offline host bid, reverse it, check the countdown, enter a number, start early, reload mid-spin and compare desktop and mobile winners, receipt and payout |
| sounds | Real audio output, mute across tabs, saved preferences, host attendance, mobile sign-in, reconnect, bid and winner cues, unavailable audio fallback |
| host | Restore members, filter attendance and participation, reopen on both sides of expiry, review history, delete and change password |

Run `python tests/browser/run.py --host-only` after building to repeat the last scenario by itself. The browser runner creates a new database even when TEST_DATABASE_URL is set.

## Wheel checks

Use `npm run test:ui` to test sounds and the wheel without a database. Wheel tests check every slot for rosters of 1 through 200 members, forward rotation, the braking transition and older saved results. After building, use `python tests/browser/run.py --draw-only` for the Chrome workflow. The API suite advances a controlled clock to test the full two-minute automatic start without sleeping.

## Sound checks

`npm run test:sounds` runs Node tests for live event selection, duplicate suppression, timer thresholds, draw reveal and instrument envelopes. `npm test` runs them after the Python suite.

After building, run `python tests/browser/run.py --sounds-only` to exercise audio in Chrome. The test connects an analyser to the real output and measures samples in memory. It never records from a microphone. For device checks, try the speaker on a phone, switch to Hindi, lower the volume, mute halfway through a melody, then return to an auction from a hidden tab. Verify that unrelated notifications and past results stay silent.

## Concurrent actions

The integration suite coordinates simultaneous requests with thread barriers and verifies the stored outcome. It covers competing host and member bids, duplicate host offers, simultaneous draw starts, a number arriving at early start, duplicate stops, last stop versus bid or restore, repeated reopen, reopen versus deletion, simultaneous password changes, multiple live tabs, and a draw lookup returning after a new cycle starts. Each database run uses real transactions in isolated storage so independent connections can see committed test changes. The temporary file or schema is removed after the suite.

## Before inviting members

Use separate host and member profiles over HTTPS. Test a real phone, background and resume it, and replace the session from another browser. Check displayed timestamps, room expiry and name masking. Stop and resume bidding for an offline invitee. Verify that a lone remaining bidder can continue, the auction closes promptly when everyone stops, and a no-bid draw retains the full roster. Repeat load and recovery checks against a staging copy of the intended deployment.
