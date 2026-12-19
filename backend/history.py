"""Host-only completed auctions and transactional erasure of a single room."""

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field, StrictBool
from sqlalchemy import delete, func, inspect, select, text

from .db import db
from .models import Auction, Bid, Checkout, Entry, Event, Rules
from .rooms import check_cycle, expired, get_room
from .security import authorize, check, verify_host

router = APIRouter()


@router.get("/api/history")
def history(
    req: Request, q: str = Query("", max_length=72), page: int = Query(1, ge=1, le=1000000)
):
    limit = 25
    with db() as s:
        authorize(s, req, True)
        query = (
            select(Auction)
            .outerjoin(Rules, Rules.token == Auction.token)
            .where(Auction.status.in_(["ENDED", "EXPIRED"]))
        )
        if term := q.strip():
            query = query.where(
                Auction.name.icontains(term, autoescape=True)
                | Rules.group_name.icontains(term, autoescape=True)
            )
        total = s.scalar(select(func.count()).select_from(query.subquery()))
        rows = s.scalars(
            query.order_by(Auction.start.desc(), Auction.token)
            .limit(limit)
            .offset((page - 1) * limit)
        ).all()
        tokens = [a.token for a in rows]
        counts = {
            token: (offers, bidders)
            for token, offers, bidders in s.execute(
                select(Bid.token, func.count(), func.count(func.distinct(Bid.member)))
                .where(Bid.token.in_(tokens))
                .group_by(Bid.token)
            )
        }
        items = []
        for a in rows:
            offers, bidders = counts.get(a.token, (0, 0))
            result = a.result or {}
            items.append(
                dict(
                    token=a.token,
                    name=a.name,
                    start=a.start,
                    expired=expired(a),
                    count=len(a.pool),
                    bids=offers,
                    bidders=bidders,
                    winner=result.get("winner"),
                    payout=result.get("payout"),
                )
            )
        return {"items": items, "total": total, "page_size": limit}


class DeleteRoom(BaseModel):
    confirmed: StrictBool
    password: str = Field(min_length=1, max_length=128, repr=False)
    cycle: int = Field(ge=0, strict=True)


@router.post("/api/rooms/{token}/delete")
def delete_room(token: str, req: Request, data: DeleteRoom):
    with db(True) as s:
        check(data.confirmed, "Confirm this action first.", 422)
        verify_host(s, req, data.password)
        a = get_room(s, token, True, host=True)
        check_cycle(a, data.cycle)
        check(a.status in {"ENDED", "EXPIRED"}, "Finish the auction first.", 409)
        for table in (Entry, Bid, Checkout, Event, Rules):
            s.execute(delete(table).where(table.token == token))
        # Databases upgraded from the original ledger may still hold source bids.
        if inspect(s.connection()).has_table("bids"):
            s.execute(text("DELETE FROM bids WHERE token=:token"), {"token": token})
        s.delete(a)
    return {"ok": True}
