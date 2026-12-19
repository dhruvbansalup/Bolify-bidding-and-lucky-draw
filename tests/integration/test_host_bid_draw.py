"""Check authorization, attribution, shared deadlines and serialized host actions."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import app
from backend import draw
from backend.db import db
from backend.models import Auction


def offer(room, i=1, **extra):
    return (
        dict(
            member_id=room.people[i]["id"],
            amount=5500,
            expected_bid_id=None,
            confirmed=True,
            key=str(uuid4()),
        )
        | extra
    )


def race(*actions):
    barrier = Barrier(len(actions))

    def go(action):
        barrier.wait(timeout=5)
        return action().status_code

    with ThreadPoolExecutor(len(actions)) as workers:
        return sorted(workers.map(go, actions))


def test_offline_host_bid_attribution_masking_and_retry(room):
    assert room.control("invite", members=[room.people[3]["id"]]).is_success
    target = room.path + "/host-bid"
    data = offer(room, 3, amount=7000)
    before = room.state()
    assert race(*[lambda: room.host.post(target, json=data)] * 3) == [200, 200, 200]
    state = room.state()
    assert state["end"] == before["end"] + 7
    assert state["expiry"] == before["expiry"] + 7
    assert len(state["bids"]) == 1 and state["bids"][0]["via_host"]
    member = room.clients[1].get(room.path)
    assert "Tara" not in member.text and room.people[3]["phone"] not in member.text
    assert member.json()["bids"][0]["member"] == 3
    assert room.sign_in(3).is_success
    assert room.bid(3, 7000, key=data["key"]).status_code == 409
    assert room.control("finish").is_success
    result = room.clients[3].get(room.path).json()["result"]
    assert result["winner"] == data["member_id"] and result["payout"] == 93000
    assert room.host.post(target, json=offer(room)).status_code == 409


def test_member_cannot_impersonate_or_bid_after_stopping(room):
    target = room.path + "/host-bid"
    assert room.clients[1].post(target, json=offer(room, 2)).status_code == 401
    assert room.clients[1].post(room.path + "/bid", json=offer(room, 2)).status_code == 422
    assert TestClient(app).post(target, json=offer(room)).status_code == 401
    assert room.host.post(target, json=offer(room, 0)).status_code == 403
    assert room.host.post(target, json=offer(room, confirmed=False)).status_code == 422
    assert room.host.post(target, json=offer(room, amount=100001)).status_code == 409
    assert room.out(1).is_success
    assert room.host.post(target, json=offer(room)).status_code == 409
    assert not room.state()["bids"]


def test_member_and_host_compete_for_same_lead(room):
    target = room.path + "/host-bid"
    with room.clients[1].websocket_connect(room.path.replace("/rooms/", "/live/")) as ws:
        ws.receive_json()
        assert room.state()["pool"][0]["online"]
        assert race(lambda: room.host.post(target, json=offer(room)), lambda: room.bid(1)) == [
            200,
            409,
        ]
        bid = room.state()["bids"][0]
        assert room.host.post(target, json=offer(room, amount=7000)).status_code == 409
        assert room.host.post(
            target, json=offer(room, amount=7000, expected_bid_id=bid["id"])
        ).is_success
        assert room.clients[1].get(room.path).is_success
        top = room.state()["bids"][0]
        assert top["via_host"]
        assert room.control("reverse", bid_id=top["id"], reason="Correction").is_success
        assert room.control("finish").is_success
        assert room.state()["result"]["total"] == 5500


def test_automatic_draw_waits_two_minutes_and_preserves_visibility(room, monkeypatch):
    assert room.control("finish").is_success
    state = room.state()
    scheduled = state["draw"]
    assert scheduled["spin_at"] == scheduled["cutoff"] == state["end"] + 120
    assert state["expiry"] > scheduled["release"]
    calls = []
    monkeypatch.setattr(draw, "beacon", lambda d: calls.append(d["round"]))

    class Clock:
        now = scheduled["cutoff"] - 0.1

        def time(self):
            return self.now

    clock = Clock()
    monkeypatch.setattr(draw, "time", clock)
    draw.advance(state["token"])
    assert not calls
    clock.now = scheduled["cutoff"] + 1
    draw.advance(state["token"])
    assert not calls
    clock.now = scheduled["release"] + 1
    draw.advance(state["token"])
    draw.advance(state["token"])
    final = room.state()
    assert calls == [scheduled["round"]]
    assert final["result"]["payout"] == 95000
    assert final["expiry"] == pytest.approx(final["draw"]["reveal_at"] + 300)
    assert final["draw"]["reveal_at"] == clock.now + 5


def test_start_now_locks_numbers_once_and_preserves_draw_commitment(room, monkeypatch):
    assert room.control("start_draw").status_code == 409
    room.out(1)
    room.out(2)
    wait = room.state()["draw"]
    assert room.clients[1].post(room.path + "/number", json={"number": 29}).is_success
    action = {"kind": "start_draw", "key": str(uuid4())}
    path = room.path + "/control"
    assert room.clients[1].post(path, json=action).status_code == 401
    assert race(
        lambda: room.host.post(path, json=action), lambda: room.host.post(path, json=action)
    ) == [200, 200]
    assert room.control("start_draw").status_code == 409
    started = room.state()
    d = started["draw"]
    assert "seed" not in d and "inputs" not in d
    assert d["commitment"] == wait["commitment"]
    assert d["cutoff"] < wait["cutoff"] and d["round"] < wait["round"]
    assert d["cutoff"] <= d["spin_at"] < d["release"]
    assert room.clients[2].post(room.path + "/number", json={"number": 7}).status_code == 409
    assert sum(e["kind"] == "start_draw" for e in started["events"]) == 1
    with db(True) as s:
        a = s.get(Auction, started["token"])
        a.draw = {**a.draw, "release": 0}
    monkeypatch.setattr(draw, "beacon", lambda d: None)
    draw.advance(started["token"])
    result = room.state()["result"]
    assert result["receipt"]["crowd"] == 29
    assert result["winner"] == started["pool"][result["receipt"]["slot"] - 1]["id"]
    assert draw.digest(result["receipt"]["random"].encode()) == wait["commitment"]


def test_start_now_races_an_entry(room):
    room.control("finish")

    def submit():
        return room.clients[1].post(room.path + "/number", json={"number": 37})

    codes = race(lambda: room.control("start_draw"), submit)
    assert codes in ([200, 200], [200, 409])
    state = room.state()
    with db() as s:
        inputs = s.get(Auction, state["token"]).draw["inputs"]
        assert list(inputs.values()) == ([37] if codes == [200, 200] else [])
    assert submit().status_code == 409
