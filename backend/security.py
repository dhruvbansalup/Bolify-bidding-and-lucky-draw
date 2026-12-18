import hashlib
import os
import secrets
import time
from collections import defaultdict
from pathlib import Path
from threading import Lock

from fastapi import HTTPException
from itsdangerous import BadData, URLSafeTimedSerializer
from sqlalchemy import delete, or_

from .models import Device, Host, Member


def check(condition, message="You don't have access to this room.", code=403):
    if not condition:
        raise HTTPException(code, message)


def hash_password(value, salt=None):
    salt = salt or secrets.token_hex(16)
    return (
        salt
        + ":"
        + hashlib.scrypt(value.encode(), salt=salt.encode(), n=2**14, r=8, p=1).hex()
    )


def matches(value, encoded):
    return secrets.compare_digest(hash_password(value, encoded.split(":")[0]), encoded)


def secret():
    if os.getenv("BOLIFY_SECRET"):
        return os.environ["BOLIFY_SECRET"]
    file = Path(".bolify-key")
    if not file.exists():
        file.write_text(secrets.token_urlsafe(48))
    return file.read_text().strip()


signer = URLSafeTimedSerializer(secret(), salt="bolify-v1")
age = 90 * 86400
attempts = defaultdict(list)
lock = Lock()


def limit(key, maximum=5):
    now = time.time()
    with lock:
        attempts[key] = [v for v in attempts[key] if now - v < 900]
        check(
            len(attempts[key]) < maximum,
            "Too many attempts. Try again in 15 minutes.",
            429,
        )
        attempts[key].append(now)


def authorize(s, req, host=False, required=True):
    role = "host" if host else "member"
    try:
        kind, ident, version, sid = signer.loads(
            req.cookies.get("bolify", ""), max_age=age, salt="session"
        )
        if kind != role:
            raise BadData("Wrong account type")
        device = s.get(Device, device_id(req))
        if not device or device.session != sid or device.account != f"{role}:{ident}":
            raise BadData("Session replaced")
        expected = req.headers.get("x-bolify-session")
        if expected and expected != sid:
            raise BadData("Stale tab")
        record = s.get(Host if host else Member, ident)
        if record and record.version == version:
            req.state.sid = sid
            return record
    except BadData:
        pass
    check(not required, "Please sign in again.", 401)


def device_id(req):
    try:
        return signer.loads(req.cookies.get("bolify_device", ""), salt="device")
    except BadData:
        return ""


def issue(res, req, user, host=False, s=None):
    role = "host" if host else "member"
    device = device_id(req) or secrets.token_urlsafe(32)
    account = f"{role}:{user.id}"
    sid = secrets.token_urlsafe(20)
    s.execute(
        delete(Device).where(or_(Device.device == device, Device.account == account))
    )
    s.add(Device(device=device, account=account, session=sid, issued=time.time()))
    user.version += 1
    if not host:
        user.login = time.time()
    value = signer.dumps([role, user.id, user.version, sid], salt="session")
    options = dict(
        max_age=age,
        httponly=True,
        samesite="lax",
        secure=req.url.scheme == "https" or os.getenv("SECURE_COOKIE") == "1",
    )
    res.set_cookie("bolify", value, **options)
    res.set_cookie("bolify_device", signer.dumps(device, salt="device"), **options)
    res.headers["X-Bolify-Session"] = sid
    for old in ("host", "member"):
        if old in req.cookies:
            res.delete_cookie(old)


from urllib.parse import urlsplit


def same_site(req):
    origin = req.headers.get("origin")
    return not origin or urlsplit(origin).netloc == req.headers.get("host")
