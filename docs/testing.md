# Verification

Run these from the root using PowerShell.

```powershell
npm.cmd run build
.venv\Scripts\python.exe -m pytest -q tests
```

The Python suite selects a temporary SQLite file before importing the app. It exercises account replacement, role switching, PIN and approval flows, duplicate and concurrent bids, WebSocket visibility, group isolation, masked data, controls, payouts, fallback draw verification and expiry.

## Browser checks

Only use a disposable database. The browser tests create accounts, place bids and expire rooms. In a separate terminal, start a dedicated server.

```powershell
New-Item -ItemType Directory -Force .checks
$env:DATABASE_URL = 'sqlite:///.checks/browser-qa.db'
.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8092 --no-access-log
```

With Chrome installed, run these checks in sequence so that the host login in one check does not invalidate another.

```powershell
node tests/browser.mjs
node tests/workflows.mjs
node tests/draw.mjs
```

The first check establishes the test host and covers mobile entry, large custom bids, settlement and expiry. The second covers groups, time changes, hidden names, Hindi, reversal and reveal. The last runs a timed no-bid draw. Inspect the output and the screenshots under .checks. Stop the dedicated server when done.

## Release checks

Test a real phone over HTTPS and a separate host profile. Switch users in the same profile, then sign in elsewhere with the same account. Confirm that prior tabs lose access. Background a phone, submit bids elsewhere and resume. Verify current amounts, correct deadlines, revoked access and no disclosure through expired links. Repeat concurrency checks against the intended PostgreSQL deployment before production use.
