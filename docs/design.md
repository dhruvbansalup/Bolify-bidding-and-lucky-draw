# Service design

## Request flow

React renders the Vite bundle served by FastAPI. The HTML contains no room information. Browser writes use HTTP. Authorized sockets refresh the complete room when data changes. The client estimates server time from each snapshot and reconnects after visibility changes. A socket failure is followed by a fresh REST request.

| Module | Responsibility |
| --- | --- |
| app.py | Application startup, static files, request headers and closing worker |
| backend/models.py | SQLAlchemy tables, indexes and relationships |
| backend/config.py and db.py | Environment settings, transaction scope and Alembic revision checks |
| migrations/versions | Legacy adoption, ordered membership tables and checkout records |
| backend/checkout.py | Confirmed member and host checkout and final participation count |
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

## Data and invariants

Group membership lives in group_members. Each auction copies its invitation order into auction_members, assigning a stable slot per member. A checkout references that room and member pair. The primary key prevents repeat checkouts, and the record stores the actor role and timestamp. Checkout never removes a roster entry. A live snapshot counts everyone without a checkout, regardless of connection state.

Checkout, bid acceptance, host controls and timeout settlement share the room lock. The last checkout closes bidding in the same transaction. An accepted bid survives checkout. A bid arriving after checkout fails. Repeated checkout requests return the original timestamp without repeating side effects. The client submits the ID of the lead it reviewed, or null for the opening bid.

A group stores a normalized unique name and member IDs. Each auction owns a copy of its roster. Late invitees append to that list, preserving prior slot numbers. Rules hold group attribution, the per-bid buffer and live visibility choice. While masked, the server replaces participant references with room slots and omits names, mobile numbers and free-form reasons from the member view. The host retains moderation access.

PostgreSQL locks the auction row. SQLite uses BEGIN IMMEDIATE. After acquiring the lock the service checks the server deadline and highest non-reversed bid. Each accepted bid gets a unique request key per room. The buffer is applied in the same transaction. A reversal stamps the original ledger entry and appends an event. Removed amounts can recur. The winner is the most recent valid bid because accepted amounts must increase.

ACTIVE moves to ENDED with an eligible bid, or LUCKY_DRAW without one. The worker locks due rooms after restarts. During the draw it publishes the roster, the SHA-256 commitment to a random seed and a [Quicknet](https://docs.drand.love/developer/) round scheduled at least three seconds after the 15-second input window. One number per member is allowed. The last six hex digits of the public randomness become an integer. Add the group sum, take the remainder modulo pool size, then add one. If both relays fail, use the committed seed instead. The public receipt supports independent recalculation. Full BLS signature verification and a decline/redraw process remain outside this version.

An expired room returns 410. Saved records remain on disk. Only the host can see nonexpired rooms in the dashboard.
