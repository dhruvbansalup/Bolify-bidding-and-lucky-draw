"""Voluntary and host-initiated checkout use the same transaction and roster."""

import time

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field, StrictBool
from sqlalchemy import func, select

from .db import db
from .draw import finish_early
from .models import Checkout, Event
from .rooms import check_cycle, check_member_revision, get_room, participant
from .security import authorize, check

router = APIRouter()


class CheckoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirmed: StrictBool
    cycle: int = Field(default=0, ge=0, strict=True)
    revision: int = Field(default=0, ge=0, strict=True)
    member_id: int | None = Field(default=None, gt=0, strict=True)


@router.post("/api/rooms/{token}/stop")
@router.post("/api/rooms/{token}/checkout")
def checkout(token: str, data: CheckoutRequest, req: Request):
    with db(True) as session:
        room = get_room(session, token, True, host=data.member_id is not None)
        token = room.token
        if data.member_id is None:
            member_id = participant(session, req, room).id
            actor = "member"
        else:
            authorize(session, req, True)
            member_id = data.member_id
            actor = "host"
        check(data.confirmed, "Confirm this action first.", 422)
        check_cycle(room, data.cycle)
        person = check_member_revision(room, member_id, data.revision)
        # The membership itself is the idempotency key. A phone can safely retry
        # the final checkout after the closing transaction has committed.
        previous = session.get(Checkout, (token, member_id))
        if previous:
            return {"ok": True, "status": room.status, "checked_out_at": previous.at}

        now = time.time()
        check(room.status == "ACTIVE" and now < room.end, "Bidding has closed.", 409)
        slot = person.slot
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
