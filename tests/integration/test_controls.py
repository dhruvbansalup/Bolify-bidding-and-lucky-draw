import uuid

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

import app


def key():
    return str(uuid.uuid4())


def test_controls_and_accounts():
    h, u, v, w = [TestClient(app.app) for _ in range(4)]
    assert h.post(
        "/api/host", json={"setup": True, "name": "Owner", "password": "controls-password-test"}
    ).is_success

    def add(name, n):
        return h.post("/api/members", json={"name": name, "phone": "800000000" + str(n)}).json()

    a, b, c = add("Meera", 1), add("Vinay", 2), add("Jai", 3)
    pool = [b["id"], c["id"]]
    group = h.post("/api/groups", json={"name": "Sunday", "members": pool}).json()
    assert u.post("/api/groups", json={"name": "Other", "members": pool}).status_code == 401
    r = h.post(
        "/api/rooms",
        json=dict(
            name="Private round",
            group_id=group["id"],
            pool=pool,
            seconds=180,
            keep=5,
            value=100000,
            minimum=5000,
            step=500,
            hidden=True,
            buffer=12,
        ),
    ).json()
    path = "/api/rooms/" + r["token"]

    def host():
        return h.get(path + "?host=true").json()

    def control(kind, **details):
        return h.post(path + "/control", json={"key": key(), "kind": kind, **details})

    url = "/api/groups/" + str(group["id"])
    assert h.post(url, json={"name": "New group", "members": [a["id"]]}).is_success
    assert h.post(url + "/delete").is_success
    assert len(host()["pool"]) == 2

    def login(client, member, n):
        return client.post(
            path + "/join", json={"phone": "800000000" + str(n), "pin": member["pin"]}
        )

    assert login(u, a, 1).status_code == 403
    assert login(u, b, 2).is_success and login(v, c, 3).is_success
    assert control("invite", members=[a["id"]]).is_success
    assert login(w, a, 1).is_success
    assert w.get(path).json()["me"] == 3

    def offer(client, amount, k=None):
        current = next((b["id"] for b in host()["bids"] if not b["reversed_at"]), None)
        return client.post(
            path + "/bid",
            json={
                "key": k or key(),
                "amount": amount,
                "confirmed": True,
                "expected_bid_id": current,
            },
        )

    k = key()
    assert offer(u, 5500, k).is_success and offer(u, 5500, k).is_success
    assert host()["end"] == r["end"] + 12
    assert offer(v, 6500).is_success
    assert control("extend", seconds=90).is_success
    assert host()["end"] == r["end"] + 114
    assert host()["expiry"] == r["expiry"] + 114
    assert u.post(path + "/control", json={"key": key(), "kind": "finish"}).status_code == 401
    assert control(
        "reverse", bid_id=host()["bids"][0]["id"], reason="Vinay entered wrong amount"
    ).is_success
    assert offer(w, 6500).is_success
    state = u.get(path)
    for private in ["Meera", "Vinay", "Jai", "800000000"]:
        assert private not in state.text
    assert state.json()["masked"]
    assert control("settings", buffer=0, hidden=False).is_success
    assert "Jai" in u.get(path).text
    assert control("settings", buffer=5, hidden=True).is_success
    assert control("finish").is_success
    result = u.get(path).json()
    assert result["result"]["payout"] == 93500 and not result["masked"]
    assert result["result"]["winner"] == a["id"]
    assert result["bids"][1]["reversed_at"]
    assert control("extend", seconds=30).status_code == 409
    old = dict(u.cookies)
    sid = result["session"]
    with u.websocket_connect(path.replace("/rooms/", "/live/")) as ws:
        ws.receive_json()
        assert login(u, c, 3).is_success
        with pytest.raises(WebSocketDisconnect):
            while True:
                ws.receive_json()
    assert v.get(path).status_code == 401
    assert u.get(path, headers={"X-Bolify-Session": sid}).status_code == 401
    previous = TestClient(app.app, cookies=old)
    assert previous.get(path).status_code == 401
    assert login(h, b, 2).is_success
    assert "host" not in h.get("/api/home").json()
    assert h.post("/api/host", json={"password": "controls-password-test"}).is_success
    assert h.get(path).status_code == 401
    assert h.get(path + "?host=true").is_success
