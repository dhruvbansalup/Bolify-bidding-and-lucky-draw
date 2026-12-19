import secrets
import time

from fastapi import APIRouter, Request, Response
from sqlalchemy import delete, select

from .config import settings
from .db import db
from .forms import Credentials, Login, PasswordChange, Person
from .groups import group_json
from .models import Auction, Device, Entry, Group, Host, Member
from .rooms import get_room, summary
from .security import (
    attempts,
    authorize,
    check,
    device_id,
    hash_password,
    issue,
    limit,
    matches,
    verify_host,
)

router = APIRouter()


@router.get("/api/home")
def home(req: Request):
    with db() as s:
        user = authorize(s, req, True, False)
        if not user:
            return dict(setup=settings.environment != "production" and s.get(Host, 1) is None)
        members = [
            dict(id=m.id, name=m.name, phone=m.phone, login=m.login)
            for m in s.scalars(select(Member).order_by(Member.name))
        ]
        rooms = [
            summary(a)
            for a in s.scalars(
                select(Auction)
                .where(Auction.status != "EXPIRED", Auction.expiry > time.time())
                .order_by(Auction.start.desc())
            )
        ]
        groups = [group_json(g) for g in s.scalars(select(Group).order_by(Group.normalized))]
        return dict(
            host=user.name,
            members=members,
            rooms=rooms,
            now=time.time(),
            groups=groups,
            session=req.state.sid,
        )


@router.post("/api/host")
def host_login(data: Credentials, req: Request, res: Response):
    key = "host:" + req.client.host
    limit(key)
    with db(True) as s:
        h = s.get(Host, 1, with_for_update=True)
        if data.setup:
            check(
                settings.environment != "production", "Host setup is restricted to the server."
            )
            check(not h, "The host is already set up. Sign in instead.", 409)
            check(len(data.password.strip()) >= 15, "Use at least 15 characters.", 422)
            check(data.name.strip(), "Enter a host name.", 400)
            h = Host(
                id=1,
                name=data.name.strip(),
                password=hash_password(data.password),
                version=0,
            )
            s.add(h)
        else:
            check(h and matches(data.password, h.password), "Incorrect password.")
        issue(res, req, h, True, s)
        attempts.pop(key, None)
    return {"ok": True}


@router.post("/api/host/password")
def change_password(data: PasswordChange, req: Request, res: Response):
    with db(True) as s:
        user = verify_host(s, req, data.current_password)
        check(data.new_password == data.confirm_password, "Passwords do not match.", 422)
        check(len(data.new_password.strip()) >= 15, "Use at least 15 characters.", 422)
        check(data.new_password != data.current_password, "Choose a different password.", 422)
        user.password = hash_password(data.new_password)
        user.version += 1
        s.execute(delete(Device).where(Device.account == f"host:{user.id}"))
    res.delete_cookie("bolify")
    return {"ok": True}


@router.post("/api/logout")
def logout(req: Request, res: Response, host: bool = False):
    with db(True) as s:
        user = authorize(s, req, host)
        if user:
            user.version += 1
        s.execute(delete(Device).where(Device.device == device_id(req)))
    res.delete_cookie("bolify")
    return {"ok": True}


def new_pin(m):
    pin = f"{secrets.randbelow(10000):04d}"
    m.pin = hash_password(pin)
    m.version = (m.version or 0) + 1
    return pin


@router.post("/api/members")
def add(data: Person, req: Request):
    with db(True) as s:
        authorize(s, req, True)
        check(
            not s.scalar(select(Member).where(Member.phone == data.phone)),
            "That mobile number is already in your directory.",
            409,
        )
        m = Member(name=data.name, phone=data.phone)
        s.add(m)
        pin = new_pin(m)
        s.flush()
        return dict(id=m.id, pin=pin)


@router.post("/api/members/{mid}/reset")
def reset(mid: int, req: Request):
    with db(True) as s:
        authorize(s, req, True)
        m = s.get(Member, mid, with_for_update=True)
        check(m, "No such member.", 404)
        for e in s.scalars(select(Entry).where(Entry.member == mid)):
            e.status = "rejected"
        attempts.pop("pin:" + m.phone, None)
        return dict(pin=new_pin(m))


@router.post("/api/rooms/{token}/join")
def join(token: str, data: Login, req: Request, res: Response):
    with db(True) as s:
        a = get_room(s, token, True)
        limit("ip:" + req.client.host, 100)
        m = s.scalar(select(Member).where(Member.phone == data.phone).with_for_update())
        check(m and m.id in a.pool, "Check your mobile number and invitation.")
        if data.pin is not None:
            key = "pin:" + m.phone
            limit(key)
            check(matches(data.pin, m.pin), "Incorrect PIN. You can also ask the host.")
            attempts.pop(key, None)
            issue(res, req, m, s=s)
            return dict(ok=True)
        limit("ask:" + data.phone)
        entry = Entry(
            key=secrets.token_urlsafe(24),
            token=a.token,
            member=m.id,
            code=f"{secrets.randbelow(10000):04d}",
            until=time.time() + 300,
            status="pending",
        )
        s.add(entry)
        return dict(key=entry.key, code=entry.code)


@router.post("/api/rooms/{token}/entry/{key}/{action}")
def entry(token: str, key: str, action: str, req: Request, res: Response):
    with db(True) as s:
        a = get_room(s, token, True, host=action != "check")
        if action != "check":
            authorize(s, req, True)
            check(a.status != "EXPIRED" and time.time() < a.expiry, "Link unavailable", 410)
        e = s.get(Entry, key, with_for_update=True)
        check(
            e and e.token == a.token and e.until > time.time(),
            "Request expired. Ask again.",
            410,
        )
        if action == "check":
            if e.status == "approved":
                issue(res, req, s.get(Member, e.member, with_for_update=True), s=s)
                e.status = "used"
                return {"status": "approved"}
            return {"status": e.status}
        check(
            e.status == "pending" and action in ("approved", "rejected"),
            "Request closed.",
            409,
        )
        e.status = action
        return {"ok": True}
