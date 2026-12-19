import time

from sqlalchemy import and_, or_, select

from .models import Auction
from .security import authorize, check


def expired(a):
    return a.status == "EXPIRED" or time.time() >= a.expiry


def get_room(s, token, write=False, *, host=False):
    """Only authenticated host routes may resolve an archived internal identifier."""
    if host:
        a = s.get(Auction, token, with_for_update=write)
    else:
        query = select(Auction).where(
            or_(
                Auction.invite_token == token,
                and_(Auction.invite_token.is_(None), Auction.token == token),
            )
        )
        a = s.scalar(query.with_for_update() if write else query)
    check(a and (host or not expired(a)), "Link unavailable", 410)
    return a


def check_cycle(room, cycle):
    check(room.cycle == cycle, "Auction changed. Refresh and try again.", 409)


def check_member_revision(room, member_id, revision):
    person = next((p for p in room.participants if p.member_id == member_id), None)
    check(person, "Member not invited.", 403)
    check(person.revision == revision, "Auction changed. Refresh and try again.", 409)
    return person


def participant(s, req, a):
    m = authorize(s, req)
    check(m.id in a.pool)
    return m


def summary(a):
    return dict(
        name=a.name,
        token=a.token,
        value=a.value,
        minimum=a.minimum,
        step=a.step,
        start=a.start,
        end=a.end,
        expiry=a.expiry,
        status=a.status,
        count=len(a.pool),
        result=a.result,
        cycle=a.cycle or 0,
    )
