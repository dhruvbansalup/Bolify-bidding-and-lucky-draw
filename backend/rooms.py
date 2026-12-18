import time

from .models import Auction
from .security import authorize, check


def get_room(s, token, write=False):
    a = s.get(Auction, token, with_for_update=write)
    check(
        a and a.status != "EXPIRED" and time.time() < a.expiry, "Link unavailable", 410
    )
    return a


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
    )
