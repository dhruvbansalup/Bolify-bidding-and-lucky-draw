"""Host changes are serialized on the room row alongside bids and automatic closing."""

import secrets
import time
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Body, Request
from pydantic import BaseModel, ConfigDict, Field, StrictBool
from sqlalchemy import delete, select

from .db import db
from .draw import finish_early, start_now
from .groups import valid_members
from .models import Bid, Checkout, Entry, Event, Rules
from .rooms import check_cycle, check_member_revision, expired, get_room
from .security import authorize, check

router = APIRouter()


class Change(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    key: UUID
    cycle: int = Field(default=0, ge=0, strict=True)


class Extend(Change):
    kind: Literal["extend"]
    seconds: int = Field(ge=1, le=86400)


class Invite(Change):
    kind: Literal["invite"]
    members: list[int] = Field(min_length=1, max_length=200)


class Reverse(Change):
    kind: Literal["reverse"]
    bid_id: int
    reason: str = Field(min_length=1, max_length=140)


class Settings(Change):
    kind: Literal["settings"]
    hidden: bool
    buffer: int = Field(ge=0, le=600)


class StartDraw(Change):
    kind: Literal["start_draw"]


class Finish(Change):
    kind: Literal["finish"]


class Resume(Change):
    kind: Literal["resume"]
    member_id: int = Field(gt=0, strict=True)
    revision: int = Field(ge=0, strict=True)
    confirmed: StrictBool


class Reopen(Change):
    kind: Literal["reopen"]
    seconds: int = Field(ge=10, le=86400, strict=True)
    confirmed: StrictBool


def reopen(s, room, data, now):
    check(data.confirmed, "Confirm this action first.", 422)
    check(room.status in {"ENDED", "EXPIRED", "LUCKY_DRAW"}, "Finish the auction first.", 409)
    closed = expired(room)
    # Snapshot only the old outcome and public proof, never unpublished draw inputs.
    previous = room.result
    details = {
        "seconds": data.seconds,
        "previous": previous,
        "new_link": closed,
        "draw_cancelled": room.status == "LUCKY_DRAW",
    }
    if room.draw and previous:
        details["draw"] = {
            key: room.draw[key]
            for key in ("commitment", "round", "path", "release", "cutoff")
            if key in room.draw
        }
    if closed:
        room.invite_token = secrets.token_urlsafe(24)
        s.execute(delete(Entry).where(Entry.token == room.token))
    room.cycle += 1
    room.end = now + data.seconds
    room.expiry = room.end + (room.visibility or 1800)
    room.draw = None
    room.result = None
    room.status = "ACTIVE"
    s.execute(delete(Checkout).where(Checkout.token == room.token))
    return details


@router.post("/api/rooms/{token}/control")
def change_room(
    token: str,
    req: Request,
    data: Annotated[
        Extend | Invite | Reverse | Settings | Finish | Resume | Reopen | StartDraw,
        Body(discriminator="kind"),
    ],
):
    with db(True) as s:
        authorize(s, req, True)
        a = get_room(s, token, True, host=True)
        existing = s.scalar(
            select(Event).where(Event.token == token, Event.request_id == str(data.key))
        )
        if existing:
            check(existing.kind == data.kind, "Request already used.", 409)
            return {"ok": True}
        now = time.time()
        check_cycle(a, data.cycle)
        if not isinstance(data, (Reopen, StartDraw)):
            check(a.status == "ACTIVE" and now < a.end, "Bidding has closed.", 409)
        details = {}
        if isinstance(data, StartDraw):
            check(
                a.status == "LUCKY_DRAW" and a.draw and not a.result and now < a.draw["cutoff"],
                "Draw is not waiting to start.",
                409,
            )
            start_now(a, now)
            details = {"round": a.draw["round"], "spin_at": a.draw["spin_at"]}
        elif isinstance(data, Reopen):
            details = reopen(s, a, data, now)
        elif isinstance(data, Resume):
            check(data.confirmed, "Confirm this action first.", 422)
            person = check_member_revision(a, data.member_id, data.revision)
            stopped = s.get(Checkout, (token, person.member_id))
            check(stopped, "Stop bidding first.", 409)
            s.delete(stopped)
            person.revision += 1
            details = {"slot": person.slot}
        elif isinstance(data, Extend):
            a.end += data.seconds
            a.expiry += data.seconds
            details = {"seconds": data.seconds}
        elif isinstance(data, Invite):
            pool = valid_members(s, data.members)
            check(not set(pool).intersection(a.pool), "Already invited.", 409)
            check(len(pool) + len(a.pool) <= 200, "Room limit reached.", 409)
            a.invite(pool)
            details = {"count": len(pool)}
        elif isinstance(data, Reverse):
            bid = s.get(Bid, data.bid_id)
            check(
                bid and bid.token == token and bid.reversed_at is None,
                "Bid already reversed or missing.",
                409,
            )
            bid.reversed_at = now
            bid.reason = data.reason
            details = {"bid": bid.id, "amount": bid.amount}
        elif isinstance(data, Settings):
            rules = s.get(Rules, token)
            if not rules:
                rules = Rules(token=token)
                s.add(rules)
            rules.hidden = data.hidden
            rules.buffer = data.buffer
            details = {"hidden": data.hidden, "buffer": data.buffer}
        elif isinstance(data, Finish):
            finish_early(s, a, now)
        s.add(
            Event(
                token=token,
                kind=data.kind,
                detail=details,
                request_id=str(data.key),
                at=now,
            )
        )
        return {"ok": True}
