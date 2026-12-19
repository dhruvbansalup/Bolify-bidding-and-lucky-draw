# Service design

## Request flow

React renders the Vite bundle served by FastAPI. The HTML contains no room information. Browser writes use HTTP. Authorized sockets refresh the complete room when data changes. The client estimates server time from each snapshot and reconnects after visibility changes. A socket failure is followed by a fresh REST request.

| Module | Responsibility |
| --- | --- |
| app.py | Application startup, static files, request headers and closing worker |
| backend/models.py | SQLAlchemy tables, indexes and relationships |
| backend/config.py and db.py | Environment settings, transaction scope and Alembic revision checks |
| migrations/versions | Legacy adoption, ordered membership tables and participation records |
| backend/checkout.py | Confirmed stops and final participation count |
| backend/accounts.py and security.py | Host setup, directory, PIN recovery, signed sessions and throttling |
| backend/groups.py | Named membership lists and validation |
| backend/auctions.py and rooms.py | Room creation, access checks, bid acceptance and number entry |
| backend/controls.py | Serialized host changes and event log |
| backend/live.py | Viewer-specific snapshots, online counts and session invalidation |
| backend/draw.py | Automatic close, settlement and public round lookup |
| src/accounts | Host and member sign-in, PINs, groups and directory |
| src/auction | Creation, settings, controls, history and live connection |
| src/Host.jsx and Room.jsx | Host navigation and shared room views |
| src/Draw.jsx | Draw participation and receipt verification |
| src/api.js and i18n.jsx | Session-aware requests, language choice and translated errors |

## Audio feedback

The browser creates one Web Audio context on user interaction. The score in `src/audio/score.js` uses short synthesized notes with gain envelopes. Volume, mute and category settings are kept under `bolify.sounds.v1` in local browser storage. Blocked storage falls back to in-memory settings. No audio file requests, microphone permissions or server changes are required.

`auction.js` compares consecutive authorized room snapshots and the server-adjusted clock. A result takes precedence over the last stop. Only the winner gets the fanfare. The draw waits for the five-second reveal before the result cue. The first snapshot, a changed session and reconnection establish a quiet baseline. Hidden tabs disconnect pending sounds. The host hears a change in attendance only after the count settles for 1.25 seconds. Sound settings and playback never determine participation, timing, approval or settlement.

## Data and invariants

Group membership lives in group_members. Each auction copies its invitation order into auction_members, assigning a stable slot per member. A stop record references a room and member pair. Its primary key prevents duplicates. Each record stores the actor role and timestamp. Stopping leaves the roster intact. A live snapshot counts everyone still eligible to bid, regardless of connection state.

Stops, bid acceptance, host controls and timeout settlement share the room lock. The last stop closes bidding in the same transaction. An accepted bid still counts. New bids from a member who stopped are rejected until the host restores access. Repeated stop requests return the original timestamp without repeating side effects. The client submits the ID of the lead it reviewed, or null for the opening bid.

A group stores a normalized unique name and member IDs. Each auction owns a copy of its roster. Late invitees append to that list, preserving prior slot numbers. Rules hold group attribution, the per-bid buffer and live visibility choice. While masked, the server replaces participant references with room slots and omits names, mobile numbers and free-form reasons from the member view. The host retains moderation access.

PostgreSQL locks the auction row. SQLite uses BEGIN IMMEDIATE. After acquiring the lock the service checks the server deadline and highest non-reversed bid. Each accepted bid gets a unique request key per room. The buffer is applied in the same transaction. A reversal stamps the original ledger entry and appends an event. Removed amounts can recur. The winner is the most recent valid bid because accepted amounts must increase.

ACTIVE moves to ENDED with an eligible bid, or LUCKY_DRAW without one. The worker locks due rooms after restarts. During the draw it publishes the roster, the SHA-256 commitment to a random seed and a [Quicknet](https://docs.drand.love/developer/) round scheduled at least three seconds after the two-minute input window. One number per member is allowed. The last six hex digits of the public randomness become an integer. Add the group sum, take the remainder modulo pool size, then add one. If both relays fail, use the committed seed instead. The public receipt supports independent recalculation. Full BLS signature verification and a decline/redraw process remain outside this version.

### Shared timing and host offers

The host can shorten the countdown once under the room lock. The server closes number entry, retains submitted numbers and the original seed commitment, and schedules a future public round relative to the new deadline. Clients receive the same spin time with up to 850 ms of lead time. The server records a reveal time five seconds after calculating the result. The receipt is available to clients during deceleration. The reveal is a presentation delay.

The client estimates server time using the lowest latency of three clock requests and a monotonic local clock. The wheel angle is a function of time, fixed invitation order and the receipt slot. Reloading joins the current position. Network delays, background tabs and rendering speed can introduce small visual differences. Reduced motion skips rotation. Neither animation nor audio participates in selecting the winner.

Direct and host bids share a locked acceptance path. The host uses a separate authorized route and must identify the invited member. An offer retains the member ID and a via_host flag. Conflicting confirmations for the same lead cannot both advance the ledger. Retrying an accepted offer with its original key leaves the countdown unchanged.

## Reopening and erasure

The stable primary key is the host route identifier. Member access uses the current invitation token, defaulting to the original key until an expired room reopens. A rotated invitation replaces the earlier route and invalidates old approval requests. Expired member links return 410. Host history stays available until explicit deletion.

Restoration increments one member’s revision. Reopening increments the room cycle, retires stop records, restores every invitee and schedules a new deadline. Each action compares the revision or cycle it reviewed. An older draw worker checks its original commitment after the network call. The prior result and public draw data are retained on the host event. Member snapshots omit that result to avoid disclosing identities when a room is masked again.

Room snapshots use a single SQLite read transaction or PostgreSQL repeatable read. Deletion serializes on the room, removes dependent records and any legacy bid rows, then removes the auction in one transaction. A concurrent reopen and delete cannot both succeed.
