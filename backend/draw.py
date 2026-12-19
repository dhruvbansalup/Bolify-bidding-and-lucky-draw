"""Schedule a shared draw and seal the fallback before collecting contributions."""

import hashlib
import secrets
import time

import httpx
from sqlalchemy import select

from .db import db
from .models import Auction, leader

CHAIN = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971"
GENESIS = 1692803367
RELAYS = ["https://api.drand.sh", "https://drand.cloudflare.com"]


def digest(data):
    return hashlib.sha256(data).hexdigest()


DRAW_WAIT = 120
REVEAL_SECONDS = 5


def schedule(cutoff):
    # Select a future public round at least three seconds after the final input.
    number = int((cutoff - GENESIS) // 3) + 3
    return dict(
        cutoff=cutoff,
        spin_at=cutoff,
        round=number,
        release=GENESIS + 3 * (number - 1),
        path=f"/{CHAIN}/public/{number}",
    )


def prepare(now):
    seed = secrets.token_hex(32)
    return dict(
        **schedule(now + DRAW_WAIT),
        opened_at=now,
        seed=seed,
        commitment=digest(seed.encode()),
        inputs={},
    )


def start_now(a, now):
    """Lock submissions now and allow a short lead for live clients to sync."""
    original = a.draw
    timing = schedule(now)
    timing["spin_at"] = min(original["cutoff"], now + 0.85)
    a.draw = {**original, **timing, "manual": True}
    a.expiry = now + 90 + (a.visibility or 1800)


def beacon(draw):
    for relay in RELAYS:
        try:
            response = httpx.get(relay + draw["path"], timeout=2.5)
            response.raise_for_status()
            data = response.json()
            signature = bytes.fromhex(data["signature"])
            if (
                data["round"] == draw["round"]
                and len(signature) == 48
                and digest(signature) == data["randomness"]
            ):
                return data["randomness"]
        except httpx.HTTPError, ValueError, KeyError, TypeError:
            continue
    return None


def settle(a, winner, total, now, receipt=None):
    a.status = "ENDED"
    a.result = dict(
        winner=winner,
        total=total,
        surplus=total - a.minimum,
        payout=a.value - total,
        receipt=receipt,
        finished=now,
    )


def finish_early(s, a, now):
    """Start the configured result visibility period at the actual close time."""
    a.expiry = now + (a.expiry - a.end)
    a.end = now
    finish_bidding(s, a, now)


def finish_bidding(s, a, now):
    bid = leader(s, a.token)
    if bid:
        settle(a, bid.member, bid.amount, now)
    else:
        a.status = "LUCKY_DRAW"
        a.draw = prepare(now)
        a.expiry = a.draw["cutoff"] + 90 + (a.visibility or 1800)


def advance(token):
    with db(True) as s:
        a = s.get(Auction, token, with_for_update=True)
        now = time.time()
        if not a or a.status == "EXPIRED":
            return
        if a.status == "ENDED" and now >= a.expiry:
            a.status = "EXPIRED"
            return
        if a.status == "ACTIVE" and now >= a.end:
            finish_bidding(s, a, now)
            return
        if a.status != "LUCKY_DRAW" or now < max(a.draw["cutoff"], a.draw["release"] + 0.5):
            return
        draw = a.draw
    # No database locks during network requests.
    random = beacon(draw)
    with db(True) as s:
        a = s.get(Auction, token, with_for_update=True)
        if (
            not a
            or a.status != "LUCKY_DRAW"
            or a.result
            or a.draw["commitment"] != draw["commitment"]
            or a.draw["round"] != draw["round"]
        ):
            return
        source = random or draw["seed"]
        external = int(source[-6:], 16)
        crowd = sum(draw["inputs"].values())
        index = (external + crowd) % len(a.pool)
        receipt = dict(
            source="drand" if random else "seed",
            random=source,
            external=external,
            crowd=crowd,
            slot=index + 1,
            inputs=draw["inputs"],
        )
        finished = time.time()
        a.draw = {**draw, "reveal_at": finished + REVEAL_SECONDS}
        a.expiry = a.draw["reveal_at"] + (a.visibility or 1800)
        settle(a, a.pool[index], a.minimum, finished, receipt)


def tick():
    now = time.time()
    with db() as s:
        tokens = s.scalars(
            select(Auction.token).where(
                (Auction.status != "EXPIRED")
                & (
                    (Auction.expiry <= now)
                    | ((Auction.status.in_(["ACTIVE", "LUCKY_DRAW"])) & (Auction.end <= now))
                )
            )
        ).all()
    for token in tokens:
        advance(token)
