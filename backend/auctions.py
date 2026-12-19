import secrets
import time

from fastapi import APIRouter, Request
from sqlalchemy import select

from .db import db
from .forms import Cycle, HostOffer, NewAuction, Number, Offer
from .groups import valid_members
from .models import Auction, Bid, Checkout, Event, Group, Rules, leader
from .rooms import check_cycle, check_member_revision, expired, get_room, participant, summary
from .security import authorize, check

router = APIRouter()


@router.post("/api/rooms")
def create(data: NewAuction, req: Request):
    with db(True) as s:
        authorize(s, req, True)
        group = s.get(Group, data.group_id, with_for_update=True) if data.group_id else None
        check(not data.group_id or group, "Group not found.", 404)
        pool = valid_members(s, data.pool)
        check(
            not group or set(group.members) == set(pool),
            "Group changed. Reopen the form.",
            409,
        )
        check(
            data.minimum + data.step <= data.value,
            "The minimum and increment exceed the total value.",
            400,
        )
        now = time.time()
        a = Auction(
            token=secrets.token_urlsafe(24),
            name=data.name,
            value=data.value,
            minimum=data.minimum,
            step=data.step,
            start=now,
            end=now + data.seconds,
            expiry=now + data.seconds + data.keep * 60,
            visibility=data.keep * 60,
            status="ACTIVE",
        )
        a.invite(pool)
        s.add(a)
        s.add(
            Rules(
                token=a.token,
                hidden=data.hidden,
                buffer=data.buffer,
                group_id=data.group_id,
                group_name=group.name if group else None,
            )
        )
        return summary(a)


@router.post("/api/rooms/{token}/expire")
def expire(token: str, req: Request, data: Cycle | None = None):
    with db(True) as s:
        authorize(s, req, True)
        a = get_room(s, token, True, host=True)
        check_cycle(a, data.cycle if data else 0)
        check(not expired(a), "Link unavailable", 410)
        s.add(Event(token=a.token, kind="expire", at=time.time(), detail={}))
        a.status = "EXPIRED"
        a.expiry = time.time()
    return {"ok": True}


@router.post("/api/rooms/{token}/bid")
def bid(token: str, data: Offer, req: Request):
    with db(True) as s:
        a = get_room(s, token, True)
        m = participant(s, req, a)
        return accept_bid(s, a, m.id, data, via_host=False)


@router.post("/api/rooms/{token}/host-bid")
def host_bid(token: str, data: HostOffer, req: Request):
    with db(True) as s:
        authorize(s, req, True)
        a = get_room(s, token, True, host=True)
        check(data.member_id in a.pool, "Member not invited.", 403)
        return accept_bid(s, a, data.member_id, data, via_host=True)


def accept_bid(s, a: Auction, member_id: int, data: Offer, *, via_host: bool):
    """Both authenticated routes hold the same auction lock throughout acceptance."""
    token = a.token
    check(data.confirmed, "Confirm your bid first.", 422)
    old = s.scalar(select(Bid).where(Bid.token == token, Bid.key == str(data.key)))
    if old:
        check(
            old.member == member_id and old.amount == data.amount and old.via_host == via_host,
            "Bid key already used.",
            409,
        )
        return dict(amount=old.amount)
    check_cycle(a, data.cycle)
    check_member_revision(a, member_id, data.revision)
    check(
        not s.get(Checkout, (token, member_id)),
        "Resume bidding for this member first." if via_host else "Bidding is paused for you.",
        409,
    )
    last = leader(s, token)
    floor = (last.amount if last else a.minimum) + a.step
    now = time.time()
    check(a.status == "ACTIVE" and now < a.end, "Bidding has closed.", 409)
    check(
        data.expected_bid_id == (last.id if last else None) and floor <= data.amount <= a.value,
        "Bid changed. Check the latest amount.",
        409,
    )
    rules = s.get(Rules, token)
    buffer = rules.buffer if rules else 0
    a.end += buffer
    a.expiry += buffer
    s.add(
        Bid(
            token=token,
            member=member_id,
            via_host=via_host,
            amount=data.amount,
            at=now,
            key=str(data.key),
            buffer=buffer,
        )
    )
    return dict(amount=data.amount)


@router.post("/api/rooms/{token}/number")
def contribute(token: str, data: Number, req: Request):
    with db(True) as s:
        a = get_room(s, token, True)
        m = participant(s, req, a)
        check_cycle(a, data.cycle)
        check(
            a.status == "LUCKY_DRAW" and time.time() < a.draw["cutoff"],
            "Number entry has closed.",
            409,
        )
        inputs = a.draw["inputs"]
        check(str(m.id) not in inputs, "You already submitted a number.", 409)
        a.draw = {**a.draw, "inputs": {**inputs, str(m.id): data.number}}
        return {"ok": True}
