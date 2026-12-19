"""Voluntary and host-initiated checkout use the same transaction and roster."""

import time

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field, StrictBool
from sqlalchemy import func, select

from .db import db
from .draw import finish_early
from .models import Checkout, Event
from .rooms import get_room, participant
from .security import authorize, check

router = APIRouter()


class CheckoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirmed: StrictBool
    member_id: int | None = Field(default=None, gt=0, strict=True)


@router.post("/api/rooms/{token}/checkout")
def checkout(token: str, data: CheckoutRequest, req: Request):
    with db(True) as session:
        room = get_room(session, token, True)
        if data.member_id is None:
            member_id = participant(session, req, room).id
            actor = "member"
        else:
            authorize(session, req, True)
            member_id = data.member_id
            actor = "host"
        check(data.confirmed, "Confirm checkout first.", 422)
        check(member_id in room.pool, "Member not invited.", 403)
        # The membership itself is the idempotency key. A phone can safely retry
        # the final checkout after the closing transaction has committed.
        previous = session.get(Checkout, (token, member_id))
        if previous:
            return {"ok": True, "status": room.status, "checked_out_at": previous.at}

        now = time.time()
        check(room.status == "ACTIVE" and now < room.end, "Bidding has closed.", 409)
        slot = next(p.slot for p in room.participants if p.member_id == member_id)
        session.add(Checkout(token=token, member_id=member_id, actor=actor, at=now))
        session.add(
            Event(token=token, kind="checkout", at=now, detail={"slot": slot, "actor": actor})
        )
        session.flush()
        count = session.scalar(
            select(func.count()).select_from(Checkout).where(Checkout.token == token)
        )
        if count == len(room.participants):
            # The same room lock serializes the final checkout, bids, late
            # invitations, reversals, timer expiry and the host's End action.
            finish_early(session, room, now)
            session.add(Event(token=token, kind="all_out", at=now, detail={}))
        return {"ok": True, "status": room.status, "checked_out_at": now}
