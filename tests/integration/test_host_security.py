"""Changes of credentials must invalidate old sessions, including live tabs."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app import app
from backend.db import db
from backend.models import Host

CURRENT = "test-current-password"
NEXT = "next-test-password"
PATH = "/api/host/password"


@pytest.fixture
def owner():
    client = TestClient(app)
    assert client.post(
        "/api/host", json=dict(name="Owner", setup=True, password=CURRENT)
    ).is_success
    return client


def change(client, password=NEXT, current=CURRENT, **extra):
    fields = dict(current_password=current, new_password=password, confirm_password=password)
    return client.post(PATH, json={**fields, **extra})


def test_password_change_requires_reauthentication_and_revokes_sessions(owner):
    copied = TestClient(app, cookies=dict(owner.cookies))
    with owner.websocket_connect("/api/session") as ws:
        assert change(owner).is_success
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
        assert closed.value.code == 4403
    assert not owner.get("/api/home").json().get("host")
    assert not copied.get("/api/home").json().get("host")
    assert change(copied).status_code == 401
    assert owner.post("/api/host", json={"password": CURRENT}).status_code == 403
    login = owner.post("/api/host", json={"password": NEXT})
    assert login.is_success
    assert "Max-Age=43200" in login.headers.get("set-cookie")
    with db() as s:
        assert NEXT not in s.get(Host, 1).password


def test_invalid_change_and_rate_limiting(owner):
    assert change(TestClient(app)).status_code == 401
    assert (
        owner.post(PATH, json={}, headers={"origin": "https://elsewhere.invalid"}).status_code
        == 403
    )
    for fields in (
        {"confirm_password": CURRENT},
        {"password": CURRENT},
        {"password": "short"},
        {"password": " " * 18},
        {"password": "x" * 129},
    ):
        response = change(owner, **fields)
        assert (
            response.status_code == 422
            and CURRENT not in response.text
            and NEXT not in response.text
        )
    for _ in range(5):
        assert change(owner, current="wrong").status_code == 403
    assert change(owner).status_code == 429
    assert owner.get("/api/home").json()["host"] == "Owner"


def test_two_password_changes_only_one_can_commit(owner):
    clients = [TestClient(app, cookies=dict(owner.cookies)) for _ in range(2)]
    ready = Barrier(2)

    def submit(i):
        ready.wait(timeout=5)
        return change(clients[i], NEXT + str(i)).status_code

    with ThreadPoolExecutor(2) as executor:
        codes = list(executor.map(submit, [0, 1]))
    assert sorted(codes) == [200, 401]
    assert owner.post("/api/host", json={"password": NEXT + str(codes.index(200))}).is_success
