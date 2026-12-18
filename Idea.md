# Project Specification: Real-Time Ephemeral Bidding & Verifiable Lucky Draw Web Application

## 1. Problem Statement

Organizing private, time-bound auctions or group bids inside informal WhatsApp groups (typically 15–20 known participants, including non-technical and older members) fails across four operational areas:

* **Chat Chaos & Concurrency Conflicts:** Bidding directly inside WhatsApp messages causes overlapping bids, disputed timestamps, confusion over the current highest amount, and manual calculation errors when the window closes.
* **Privacy & Link Leakage:** Permanent or guessable URLs expose private pricing, participant identities, and past results to unauthorized viewers or forwarded contacts long after an auction ends.
* **Authentication Friction vs. Verification Cost:** Forcing email registration or Google OAuth alienates older users who forget passwords or switch Gmail accounts, whereas SMS OTP in India requires costly TRAI DLT compliance or high per-message fees, and unofficial/discarded-SIM WhatsApp bots face telecom number recycling and SIM-binding disconnects.
* **Zero-Bid Deadlocks & Distrust in Digital Draws:** When an auction ends with no bids and falls back to a lucky draw, standard server-side random selection (`random.choice`) acts as a black box—causing participants to suspect host bias or silent re-rolls.

---

## 2. Solution Overview & Core Objectives

The proposed system is a **mobile-first, browser-based real-time web application** requiring zero app installation and zero recurring authentication fees. A Host creates an auction, selects authorized participants from a saved directory, and shares a single **ephemeral, cryptographically random link** in a WhatsApp group.

### Core Functional Deliverables

1. **Real-Time Live Bidding:** Displays the current highest bid, minimum next bid, live synced countdown timer, and one-tap bid controls across mobile and desktop browsers.
2. **Strict Concurrency & Reliability:** Server-authoritative timestamps, database row-level locking, idempotent bid requests, and automatic WebSocket state resyncing on spotty mobile networks.
3. **Ephemeral Single-Use Links:** Every auction generates a unique, unguessable URL that shows live bidding while active, displays the final settlement calculation briefly after closing, and returns nothing (`HTTP 410 Gone`) once expired.
4. **Zero-Cost Identity Verification & Allowlisting:** Restricts visibility strictly to invited phone numbers using **Mobile Number + 4-Digit Personal PIN** with a **Host Waiting-Room Approval** fallback and **90-day remembered browser sessions**.
5. **Verifiable Zero-Bid Lucky Draw:** Automatically or manually resolves zero-bid auctions using an externally sourced public randomness beacon (`drand`) combined with optional crowd-submitted numbers and a plain-English **Fairness Receipt** verifiable by any participant.

---

## 3. System Design & Technology Stack

The system uses a unified, lightweight Design that runs cleanly on a single server instance for small-to-medium groups while remaining horizontally scalable.

| Layer | Technology Choice | Design Role |
| --- | --- | --- |
| **Frontend** | React (Vite) + Tailwind CSS | Responsive mobile-first web app optimized for WhatsApp's in-app browser and desktop viewports. |
| **Backend & Real-Time** | FastAPI (Python) | Serves REST APIs for mutations/auth, manages WebSocket auction rooms, and runs background auction closing jobs. |
| **Primary Database** | PostgreSQL (SQLAlchemy + `psycopg`) | Enforces ACID transactions, row-level locks (`SELECT ... FOR UPDATE`), unique constraints, and immutable audit logs. |
| **Scaling Layer (Optional)** | Redis Pub/Sub | Broadcasts WebSocket events across multiple backend workers if traffic scales beyond a single instance. |
| **External Randomness** | `drand` (League of Entropy API) | Free public cryptographic randomness beacon used for verifiable zero-bid lucky draws (with local commit-reveal fallback). |

### Guiding Design Rules

* **Server Owns the Clock and Lock:** Clients never determine whether a bid beat the deadline or outbid a rival; PostgreSQL transactions and server `UTC` timestamps are the sole source of truth.
* **HTTP for Writes, WebSockets for Reads:** Bids are submitted over standard HTTP `POST` (supporting clean retries, status codes, and idempotency) and broadcast to connected clients over WebSockets only *after* database commit succeeds.
* **Empty Shell Until Authorized:** The HTML document contains zero item titles, prices, or bidder names; all sensitive auction data is gated behind authenticated API and WebSocket checks.

---

## 4. Concurrency Control & Real-Time Reliability

### 4.1 Atomic Bid Placement

When multiple bidders tap **Raise Bid** simultaneously, naive read-then-write application logic risks overwriting a higher bid or accepting two identical amounts. Every bid is processed inside a single PostgreSQL transaction using row-level locking:

```sql
BEGIN;

-- 1. Lock only the target auction row; concurrent requests queue for a few milliseconds
SELECT id, status, current_bid, min_increment, ends_at
FROM auctions
WHERE token = :token
FOR UPDATE;

-- 2. Validate strictly against server state and server clock
-- Must satisfy: status = 'ACTIVE' AND NOW() < ends_at
-- Must satisfy: :amount >= current_bid + min_increment

-- 3. Atomically update active state and append to immutable bid ledger
UPDATE auctions
SET current_bid = :amount,
    current_winner_id = :member_id,
    updated_at = NOW()
WHERE id = :auction_id;

INSERT INTO bids (auction_id, member_id, amount, client_bid_id, created_at)
VALUES (:auction_id, :member_id, :amount, :client_bid_id, NOW());

COMMIT;

```

Only after `COMMIT` succeeds does FastAPI publish the updated `current_bid`, `min_next_bid`, `current_winner_name`, and `bid_count` to all active WebSocket connections in that auction room.

### 4.2 Mobile Network & Server Resilience

* **Idempotency Keys:** Each tap generates a client UUID (`client_bid_id`) backed by a `UNIQUE` database constraint. If mobile data drops and the client retries a timed-out request, duplicate bids are rejected cleanly.
* **Clock-Offset Synced Timers:** On initial load and reconnect, the server sends both `ends_at` and `server_now`. The frontend calculates `clock_offset = server_now - Date.now()` and renders the countdown against server time, eliminating device clock drift.
* **Auto-Reconnect & Snapshot Resync:** Mobile OSes suspend WebSockets when users switch back to WhatsApp. The client listens to `visibilitychange` and socket `onclose` events, automatically reconnects, and pulls a fresh REST snapshot so no user ever bids on stale numbers.
* **Restart-Safe Closing Worker:** Rather than relying on volatile in-memory timers (`asyncio.sleep`), a lightweight background loop polls PostgreSQL every 1–2 seconds for `ACTIVE` auctions where `NOW()` has passed `ends_at`. It locks the row, transitions the auction to `ENDED` (or `LUCKY_DRAW` if zero bids exist), computes the final settlement once, and broadcasts the closing event.

---

## 5. Temporary Links & Auction State Lifecycle

### 5.1 Cryptographic Token Generation

Sequential URLs (e.g., `/bid/104`) are banned. Every new auction generates a single-use, high-entropy token using Python's `secrets.token_urlsafe(24)` (192 bits of entropy), producing links such as:

`[https://yourdomain.com/b/x9K2mP_8vL4nQ1rT7wZ3yB5c](https://yourdomain.com/b/x9K2mP_8vL4nQ1rT7wZ3yB5c)`

### 5.2 Four-State Auction Lifecycle

| State | Trigger / Condition | User Experience & API Behavior |
| --- | --- | --- |
| **`ACTIVE`** | Created and server time is before `ends_at`. | Authorized users see live current bid, minimum next bid, countdown timer, and active bid controls. |
| **`LUCKY_DRAW`** | `ends_at` reached with **zero bids** (if draw fallback enabled). | Bidding locks; frozen numbered participant list is displayed; crowd number input opens briefly, followed by synchronized draw reveal. |
| **`ENDED`** | Bidding closed (with at least 1 bid) OR lucky draw completed; server time is before `link_expires_at`. | Bidding permanently locked; shows winning bidder, final price, full bid/draw summary, and final host-configured calculation (fees, splits, or payout math). |
| **`EXPIRED`** | Server time passes `link_expires_at` OR Host taps **Expire Link Now**. | Server returns **HTTP `410 Gone`** (or `404`) with **zero auction payload** and rejects all WebSocket handshakes. Browser displays a blank or generic *"Link unavailable"* page. |

### 5.3 Post-Expiry Privacy Hardening

* **No Browser Caching:** Every auction HTML and API response sets `Cache-Control: no-store, no-cache, must-revalidate` so tapping the browser Back button cannot expose expired auction figures.
* **Generic WhatsApp Link Previews:** Open Graph metadata (`og:title`, `og:description`) uses static neutral copy (e.g., *"Private Bid Session"*) so WhatsApp never caches item details or prices inside the chat bubble preview.
* **Optional Hard Purge:** A scheduled cleanup job can delete or anonymize expired auction payloads once `link_expires_at` passes if historical record-keeping is unnecessary.

---

## 6. Zero-Cost Authentication & Allowlist Access Control

### 6.1 Why Standard Alternatives Were Rejected

| Approach | Reason for Rejection |
| --- | --- |
| **Email / Password or Google OAuth** | High friction for older/non-technical users; frequent Gmail account switching causes support failures. |
| **SMS OTP (Direct or Firebase)** | Requires TRAI DLT business registration (~₹5,900 setup + template approval) or steep per-SMS fees (~₹6/SMS via Firebase Phone Auth). |
| **WhatsApp Bot on Discarded SIM** | Unrecharged prepaid SIMs deactivate after 90 days of inactivity under TRAI rules and get recycled to strangers; unofficial bots also break under DoT SIM-binding mandates starting January 1, 2027. |
| **Passkeys (WebAuthn) for Day-1 Auth** | Cannot verify who owns a phone number on first visit; requires screen-lock + password manager setup on older phones and behaves inconsistently inside WhatsApp's in-app WebView. |

### 6.2 Selected Zero-Cost Solution: Allowlist + Personal PIN + Host Approval Fallback

Identity verification is decoupled from per-auction authorization so participants verify **once** and enter future links with **zero friction**:

1. **Reusable Member Directory & Per-Bid Allowlist:** The Host maintains a directory of known participants (Name, 10-digit Mobile Number, auto-generated **4-Digit Personal PIN**). When creating an auction, the Host checks off which members are allowed to view and bid.
2. **Primary Login (Mobile Number + 4-Digit PIN):**
* The Host shares the single temporary auction link in the WhatsApp group.
* First-time users enter their **10-digit mobile number** and their **4-digit Personal PIN** (shared via a one-time WhatsApp DM during onboarding—familiar to Indian users from UPI).
* If the phone number is not on the auction's allowlist, access is immediately denied (`403 Forbidden`).
* Rate limiting (e.g., max 5 failed attempts per 15 minutes) protects PINs from brute-force guessing.


3. **Fallback Login ("Forgot PIN? Ask Host"):**
* Underneath the PIN box, a single button lets older users who forgot their PIN enter only their **mobile number**.
* Their screen displays a temporary 4-digit check code (e.g., `7392`) and waits in a **Waiting Room**.
* The Host's live dashboard receives an instant WebSocket alert: **`Ramesh (+91 98xxx...) requesting entry — Code 7392 [Approve] [Reject]`**. If unsure, the Host asks Ramesh to type `7392` in the WhatsApp group to verify his real account, then taps **Approve**—instantly unlocking Ramesh's browser tab over WebSocket.


4. **90-Day Remembered Sessions & Single-Device Enforcement:**
* Upon successful PIN or Host approval, FastAPI issues a cryptographically signed **`HttpOnly; Secure; SameSite=Lax` cookie valid for 90 days**.
* On every subsequent auction link shared in the group, the browser sends the cookie automatically; if the verified phone number is on that auction's allowlist, the user lands directly on the live bid screen with zero login prompt.
* Each member record stores a `session_version` integer. Logging in on a second device increments `session_version`, immediately disconnecting older sessions and flagging the device switch on the Host dashboard—preventing credential sharing.


5. **Strict WebSocket Gating:** The FastAPI WebSocket endpoint validates both the signed session cookie and the auction's allowlist *before* calling `await websocket.accept()`, closing unauthorized connections with custom code `4403`.

---

## 7. Verifiable Zero-Bid Lucky Draw System

To ensure participants trust a lucky draw completely—making it mathematically impossible for the Host to rig and simple enough for non-technical users to verify on a phone calculator—the system implements a **Hybrid Public-Beacon + Crowd-Input Protocol**.

### 7.1 Step-by-Step Verifiable Draw Protocol

1. **Freeze & Publish Eligible Pool:** When an auction ends with zero bids (or transitions to `LUCKY_DRAW`), the server locks the eligible participant list in deterministic order (`#1` through `#N`) and broadcasts the complete numbered list to all connected screens so nobody can suspect omitted or duplicated names.
2. **Optional Crowd Number Input (15-Second Window):** Online participants may optionally submit a secret integer from `1` to `99`. Values remain hidden until the window closes so no user can manipulate the sum.
3. **Commit to a Future External Randomness Round:** At the moment the pool freezes, the server announces a **future round number** (3–6 seconds ahead) from **`drand` (League of Entropy)**—a free public beacon jointly operated by independent organizations including Cloudflare and universities. Because the round has not been published yet, neither the Host nor any participant can predict or cherry-pick it.
4. **Fetch & Compute Winner Transparently:** Once the future round publishes, FastAPI fetches the randomness value from `[https://api.drand.sh](https://api.drand.sh)` (with `[https://drand.cloudflare.com](https://drand.cloudflare.com)` as backup):
* Convert the last 6 hex characters of the `drand` randomness into a standard decimal integer (`External_Num`).
* Sum all crowd-submitted numbers (`Crowd_Sum`).
* Compute the winning slot index:

$$\text{Winning Slot} = \big((\text{External\_Num} + \text{Crowd\_Sum}) \bmod N\big) + 1$$




5. **Automatic Commit-Reveal Fallback:** Before every draw begins, the server also generates a secret random seed and publishes its `SHA-256` hash ("sealed envelope") to all clients. If all external `drand` relays time out, the server automatically reveals the pre-committed seed, combines it with `Crowd_Sum`, and clearly labels the draw receipt as *"Verified via Pre-Committed Seed + Group Numbers"*.

### 7.2 Anti-Tampering & Trust UX Safeguards

* **No Silent Re-Draws (Hard DB Lock):** The `draw_results` table enforces a `UNIQUE` constraint on `(auction_id, draw_attempt)` and blocks overwriting completed draws. If a winner legitimately declines, the Host must record an explicit decline reason, creating an immutable **Draw #2** log visible to everyone alongside **Draw #1 (Declined)**.
* **Synchronized Reveal Animation:** Clients receive the server-computed outcome simultaneously and render a synchronized 5-second spinning wheel or number reveal animation so every phone lands on the same winner at the same moment.
* **Plain-English "Fairness Receipt":** Displayed directly below the winner until link expiration (with a **Copy Receipt for WhatsApp** button):
* Numbered eligible participant pool (`#1` to `#N`)
* Public `drand` Round ID with a clickable external verification link
* Every participant's revealed crowd number
* Explicit step-by-step arithmetic showing the remainder and winning slot
* One-tap **"Verify Draw"** button that independently re-queries the public `drand` API directly from the user's browser and confirms the winner matches.


---

## 9. Mobile-First UI/UX Design Guidelines

* **WhatsApp In-App Browser Readiness:** Avoid popups, heavy JavaScript bundles, and WebAuthn prompts that fail inside Android/iOS WebViews. Keep the initial bundle lightweight for quick loading over 4G mobile data.
* **Thumb-Friendly Bidding Layout:** Pin the live **Current Bid**, **Minimum Next Bid**, and **Countdown Timer** cleanly at the top of the screen; place large, high-contrast quick-bid buttons (`+Min`, `+2×Min`, and custom numeric keypad input) at the bottom within comfortable thumb reach.
* **Confirmation Safeguard:** Require a quick tap-and-confirm (or slide-to-bid toggle) for unusually large custom increments to prevent accidental fat-finger typos by older users.
* **Host Cockpit:** Provide one-tap controls to **Copy WhatsApp Invite Message**, monitor live online participants, approve Waiting-Room alerts, view/reset forgotten PINs, and trigger immediate **Expire Link Now** shutdown.

---
