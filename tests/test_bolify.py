import hashlib
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient

import app
from backend import draw
from backend.models import Auction, Base, db, engine


def test_bolify(monkeypatch):
    Base.metadata.create_all(engine)
    host, ana, ravi, outsider = [TestClient(app.app) for _ in range(4)]
    assert host.get("/api/home").json()["setup"]
    assert (
        host.post(
            "/api/host", json={"setup": True, "name": "H", "password": "local-test-pwd"}
        ).status_code
        == 200
    )

    def member(name, phone):
        return host.post("/api/members", json=dict(name=name, phone=phone)).json()

    a = member("Ana", "9000000001")
    b = member("Ravi", "9000000002")
    c = member("Other", "9000000003")

    def room():
        r = host.post(
            "/api/rooms",
            json=dict(
                name="Auction",
                value=100000,
                minimum=5000,
                step=500,
                seconds=60,
                keep=15,
                pool=[a["id"], b["id"]],
            ),
        )
        return "/api/rooms/" + r.json()["token"]

    path = room()
    assert outsider.get(path).status_code == 401
    assert outsider.get(path + "?host=true").status_code == 401
    assert (
        outsider.post(
            path + "/join", json=dict(phone="9000000003", pin=c["pin"])
        ).status_code
        == 403
    )
    assert (
        ana.post(
            path + "/join", json=dict(phone="9000000001", pin=a["pin"])
        ).status_code
        == 200
    )
    entry = ravi.post(path + "/join", json=dict(phone="9000000002")).json()
    assert host.get(path + "?host=true").json()["waiting"][0]["code"] == entry["code"]
    prefix = path + "/entry/" + entry["key"] + "/"
    assert ravi.post(prefix + "approved").status_code == 401
    assert host.post(prefix + "approved").status_code == 200
    assert ravi.post(prefix + "check").json()["status"] == "approved"
    assert "phone" not in ravi.get(path).text

    def offer(client):
        body = dict(amount=7000, key=str(uuid.uuid4()))
        return client.post(path + "/bid", json=body).status_code, client, body

    with ana.websocket_connect(path.replace("/rooms/", "/live/")) as socket:
        assert socket.receive_json()["bids"] == []
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(offer, [ana, ravi]))
        assert sorted(r[0] for r in results) == [200, 409]
        _, client, body = next(r for r in results if r[0] == 200)
        assert client.post(path + "/bid", json=body).status_code == 200
        assert len(socket.receive_json()["bids"]) == 1

    def close(path):
        token = path.split("/")[-1]
        with db(True) as s:
            s.get(Auction, token).end = time.time() - 1
        draw.advance(token)
        return token

    close(path)
    assert ana.get(path).json()["result"]["payout"] == 93000
    assert ana.get(path).json()["result"]["surplus"] == 2000
    assert offer(ana)[0] == 409
    path = room()
    token = close(path)
    assert ana.get(path).json()["status"] == "LUCKY_DRAW"
    assert ana.post(path + "/number", json={"number": 27}).status_code == 200
    assert ana.post(path + "/number", json={"number": 23}).status_code == 409
    state = ravi.get(path).json()["draw"]
    assert (
        "inputs" not in state
        and "seed" not in state
        and state["release"] > state["cutoff"]
    )
    with db(True) as s:
        row = s.get(Auction, token)
        row.draw = {**row.draw, "cutoff": 0, "release": 0}
    monkeypatch.setattr(draw, "beacon", lambda _: None)
    draw.advance(token)
    result = ravi.get(path).json()["result"]
    receipt = result["receipt"]
    assert result["payout"] == 95000 and receipt["crowd"] == 27
    assert hashlib.sha256(receipt["random"].encode()).hexdigest() == state["commitment"]
    assert (int(receipt["random"][-6:], 16) + 27) % 2 + 1 == receipt["slot"]
    draw.advance(token)
    assert result == ravi.get(path).json()["result"]
    assert (
        outsider.post(
            path + "/join", json=dict(phone="9000000001", pin=a["pin"])
        ).status_code
        == 200
    )
    assert ana.get(path).status_code == 401
    assert host.post(path + "/expire").status_code == 200
    assert ravi.get(path).status_code == 410
    engine.dispose()
