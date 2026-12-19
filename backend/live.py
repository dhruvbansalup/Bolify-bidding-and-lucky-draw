import asyncio
import time
from contextlib import suppress

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from .db import db
from .models import Bid, Checkout, Entry, Event, Member, Rules
from .rooms import expired, get_room, participant, summary
from .security import authorize, same_site

router = APIRouter()
online = {}


def snapshot(token, req, host):
    with db() as s:
        a = get_room(s, token, host=host)
        user = authorize(s, req, True) if host else participant(s, req, a)
        token = a.token
        invitation = a.invite_token or token
        rules = s.get(Rules, token)
        hidden = bool(rules and rules.hidden)
        masked = hidden and not host and a.status == "ACTIVE"
        numbers = {p.member_id: p.slot for p in a.participants}

        def identity(i):
            return numbers[i] if masked else i

        members = {m.id: m for m in s.scalars(select(Member).where(Member.id.in_(a.pool)))}
        checkouts = {
            row.member_id: row
            for row in s.scalars(select(Checkout).where(Checkout.token == token))
        }
        pool = []
        for i in a.pool:
            m = members[i]
            item = dict(
                id=identity(i),
                number=numbers[i],
                name=None if masked else m.name,
                online=not expired(a) and bool(online.get((invitation, i))),
                revision=a.participants[numbers[i] - 1].revision,
                checked_out=i in checkouts,
                checked_out_at=checkouts[i].at if i in checkouts else None,
                checked_out_by=checkouts[i].actor if i in checkouts else None,
            )
            if host:
                item.update(phone=m.phone, login=m.login)
            pool.append(item)
        waiting = []
        if host and not expired(a):
            waiting = [
                dict(key=e.key, code=e.code, member=e.member)
                for e in s.scalars(
                    select(Entry).where(
                        Entry.token == token,
                        Entry.status == "pending",
                        Entry.until > time.time(),
                    )
                )
            ]
        ledger = s.scalars(select(Bid).where(Bid.token == token).order_by(Bid.id)).all()
        bids = []
        previous = a.minimum
        for n, b in enumerate(ledger, 1):
            bids.append(
                dict(
                    id=b.id,
                    position=n,
                    member=identity(b.member),
                    via_host=b.via_host,
                    amount=b.amount,
                    at=b.at,
                    buffer=b.buffer,
                    reversed_at=b.reversed_at,
                    reason=b.reason if host or not masked else None,
                    increase=b.amount - previous,
                )
            )
            if b.reversed_at is None:
                previous = b.amount
        events = [
            dict(
                kind=e.kind,
                at=e.at,
                detail=e.detail
                if host
                else {k: v for k, v in e.detail.items() if k not in ("previous", "draw")},
            )
            for e in s.scalars(
                select(Event).where(Event.token == token).order_by(Event.id.desc())
            )
        ]
        draw = None
        if a.draw:
            draw = {k: v for k, v in a.draw.items() if k not in ("seed", "inputs")}
            draw["submitted"] = not host and str(user.id) in a.draw["inputs"]
        req.state.member_id = None if host else user.id
        return {
            **summary(a),
            "token": token if host else invitation,
            "invitation": invitation,
            "expired": expired(a),
            "pool": pool,
            "remaining": len(pool) - len(checkouts),
            "bids": bids[::-1],
            "waiting": waiting,
            "draw": draw,
            "me": None if host else identity(user.id),
            "now": time.time(),
            "session": req.state.sid,
            "hidden": hidden,
            "masked": masked,
            "buffer": rules.buffer if rules else 0,
            "events": events,
            "group": rules.group_name if host and rules else None,
        }


@router.get("/api/clock")
async def clock():
    """Clients estimate server time from the midpoint of a short round trip."""
    return {"now": time.time()}


@router.get("/api/rooms/{token}")
def room(token: str, req: Request, host: bool = False):
    return snapshot(token, req, host)


@router.websocket("/api/live/{token}")
async def live(ws: WebSocket, token: str, host: bool = False):
    if not same_site(ws):
        return await ws.close(4403)
    key = None
    try:
        await asyncio.to_thread(snapshot, token, ws, host)
        await ws.accept()
        if not host:
            key = (token, ws.state.member_id)
            online[key] = online.get(key, 0) + 1
        previous = None
        last_sent = 0
        while True:
            state = await asyncio.to_thread(snapshot, token, ws, host)
            stamp = state.pop("now")
            if state != previous or stamp - last_sent > 8:
                await ws.send_json({**state, "now": stamp})
                previous, last_sent = state, stamp
            try:
                await asyncio.wait_for(ws.receive_text(), timeout=0.45)
            except asyncio.TimeoutError:
                pass
    except HTTPException as exc:
        # The browser may disconnect while the database checks link expiry.
        with suppress(WebSocketDisconnect, OSError):
            await ws.close(4410 if exc.status_code == 410 else 4403)
    except WebSocketDisconnect, RuntimeError:
        pass
    finally:
        if key:
            online[key] -= 1
            if not online[key]:
                online.pop(key)


@router.websocket("/api/session")
async def session_guard(ws: WebSocket):
    if not same_site(ws):
        return await ws.close(4403)

    def validate():
        with db() as s:
            authorize(s, ws, True)

    try:
        await asyncio.to_thread(validate)
        await ws.accept()
        while True:
            try:
                await asyncio.wait_for(ws.receive_text(), timeout=0.65)
            except asyncio.TimeoutError:
                await asyncio.to_thread(validate)
    except HTTPException:
        with suppress(WebSocketDisconnect, OSError):
            await ws.close(4403)
    except WebSocketDisconnect, RuntimeError:
        pass
