"""Exercise stale requests, closed link access and competing host/member actions."""

import time
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from threading import Event as Signal
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from backend import draw
from backend.db import db
from backend.models import Auction, Bid, Checkout, Entry, Event, Member, Participant, Rules

PASSWORD = "only-test-credentials"


def compete(*functions):
    gate = Barrier(len(functions))

    def execute(f):
        gate.wait(timeout=8)
        return f().status_code

    with ThreadPoolExecutor(len(functions)) as executor:
        return sorted(executor.map(execute, functions))


def resume(r, i=1, revision=0):
    return r.control("resume", confirmed=True, member_id=r.people[i]["id"], revision=revision)


def reopen(r, cycle=0):
    return r.control("reopen", confirmed=True, seconds=180, cycle=cycle)


def erase(r, client=None, **overrides):
    return (client or r.host).post(
        r.path + "/delete",
        json={"password": PASSWORD, "confirmed": True, "cycle": 0, **overrides},
    )


def close(r):
    assert r.bid(1).is_success
    assert r.out(1).is_success
    assert r.out(2).json()["status"] == "ENDED"


def test_member_restored_and_old_requests_cannot_pause_again(room):
    assert room.out(1).is_success
    member = room.people[1]["id"]
    assert (
        room.clients[1]
        .post(
            room.path + "/control",
            json={
                "kind": "resume",
                "key": str(uuid4()),
                "member_id": member,
                "confirmed": True,
                "revision": 0,
            },
        )
        .status_code
        == 401
    )
    assert (
        room.control("resume", member_id=member, revision=0, confirmed=False).status_code == 422
    )
    assert resume(room, 0).status_code == 403
    assert compete(lambda: resume(room), lambda: resume(room)) == [200, 409]
    state = room.state()
    assert state["remaining"] == 2 and state["pool"][0]["revision"] == 1
    assert [e["kind"] for e in state["events"]] == ["resume", "checkout"]
    assert room.out(1).status_code == 409
    assert room.bid(1).status_code == 409
    assert (
        room.clients[1]
        .post(
            room.path + "/bid",
            json={
                "amount": 5500,
                "key": str(uuid4()),
                "confirmed": True,
                "expected_bid_id": None,
                "revision": 1,
            },
        )
        .is_success
    )
    assert (
        room.clients[1]
        .post(room.path + "/stop", json={"confirmed": True, "revision": 1})
        .is_success
    )
    assert resume(room, 1, 0).status_code == 409
    assert resume(room, 1, 1).is_success
    assert room.state()["bids"][0]["amount"] == 5500


def test_reopen_preserves_bids_and_rejects_stale_actions(room):
    close(room)
    before = room.state()
    for duration in (0, 9, 86401, True):
        assert room.control("reopen", seconds=duration, confirmed=True).status_code == 422
    assert room.control("reopen", seconds=30, confirmed=False).status_code == 422
    args = {"kind": "reopen", "seconds": 180, "confirmed": True, "key": str(uuid4())}

    def repeat():
        return room.host.post(room.path + "/control", json=args)

    assert compete(repeat, repeat) == [200, 200]
    now = room.state()
    assert now["cycle"] == 1 and now["result"] is None and now["remaining"] == 2
    assert now["bids"] == before["bids"] and now["invitation"] == before["invitation"]
    assert now["events"][0]["detail"]["previous"] == before["result"]
    assert now["end"] - now["events"][0]["at"] == pytest.approx(180)
    assert now["expiry"] - now["end"] == pytest.approx(300)
    assert room.control("finish").status_code == 409
    assert room.out(2).status_code == 409
    assert room.host.post(room.path + "/expire").status_code == 409
    masked = room.clients[2].get(room.path)
    assert "previous" not in masked.text and "Nisha" not in masked.text
    bid_id = before["bids"][0]["id"]
    assert room.bid(2, 6000, bid_id).status_code == 409
    assert (
        room.clients[2]
        .post(
            room.path + "/bid",
            json={
                "amount": 6000,
                "key": str(uuid4()),
                "confirmed": True,
                "cycle": 1,
                "expected_bid_id": bid_id,
            },
        )
        .is_success
    )
    assert room.control("finish", cycle=1).is_success
    assert room.state()["result"]["winner"] == room.people[2]["id"]
    assert reopen(room).status_code == 409
    assert erase(room).status_code == 409
    assert reopen(room, 1).is_success


@pytest.mark.parametrize("manual", [True, False])
def test_archive_reopen_rotates_expired_links_only(room, manual):
    close(room)
    token = room.state()["token"]
    if manual:
        assert room.host.post(room.path + "/expire").is_success
    else:
        with db(True) as s:
            s.get(Auction, token).expiry = time.time() - 1
        draw.tick()
    assert room.clients[1].get(room.path).status_code == 410
    assert room.clients[1].get("/api/history").status_code == 401
    assert room.clients[1].get(room.path + "?host=true").status_code == 401
    assert room.state()["expired"] and room.state()["result"]["payout"] == 94500
    records = room.host.get("/api/history?q=test").json()
    assert records["total"] == 1 and records["items"][0]["bidders"] == 1
    assert room.host.get("/api/history?q=%25").json()["total"] == 0
    assert reopen(room).is_success
    new = "/api/rooms/" + room.state()["invitation"]
    assert new != room.path and room.clients[1].get(room.path).status_code == 410
    assert room.sign_in(1).status_code == 410
    assert room.clients[1].get(new).json()["token"] == new.split("/")[-1]
    assert room.clients[1].post(new + "/stop", json={"cycle": 1, "confirmed": True}).is_success
    assert room.control("invite", cycle=1, members=[room.people[3]["id"]]).is_success
    req = room.clients[3].post(new + "/join", json={"phone": room.people[3]["phone"]}).json()
    suffix = "/entry/" + req["key"]
    assert room.host.post(room.path + suffix + "/approved").is_success
    assert room.clients[3].post(new + suffix + "/check").json()["status"] == "approved"
    assert (
        room.clients[3]
        .post(
            new + "/bid",
            json={
                "cycle": 1,
                "expected_bid_id": room.state()["bids"][0]["id"],
                "confirmed": True,
                "amount": 7000,
                "key": str(uuid4()),
            },
        )
        .is_success
    )
    assert room.state()["bids"][0]["amount"] == 7000


def test_late_draw_worker_never_settles_another_cycle(room, monkeypatch):
    room.out(1)
    room.out(2)
    token = room.state()["token"]
    with db(True) as s:
        a = s.get(Auction, token)
        a.draw = {**a.draw, "release": 0, "cutoff": 0}
    started, done = Signal(), Signal()

    def slow_lookup(_):
        started.set()
        assert done.wait(10)
        return None

    monkeypatch.setattr(draw, "beacon", slow_lookup)
    with ThreadPoolExecutor(1) as workers:
        task = workers.submit(draw.advance, token)
        assert started.wait(10)
        try:
            assert reopen(room).is_success
            assert room.control("finish", cycle=1).is_success
        finally:
            done.set()
        task.result(timeout=10)
    assert room.state()["status"] == "LUCKY_DRAW"
    assert room.clients[2].post(room.path + "/number", json={"number": 7}).status_code == 409
    assert (
        room.clients[2].post(room.path + "/number", json={"number": 7, "cycle": 1}).is_success
    )


def test_delete_requires_confirmation_and_removes_only_one_room(room):
    assert erase(room).status_code == 409
    peer_room = room.create([1, 2])
    close(room)
    token = room.state()["token"]
    assert erase(room, room.clients[1]).status_code == 401
    assert erase(room, password="wrong").status_code == 403
    assert erase(room, confirmed=False).status_code == 422
    assert room.host.post(room.path + "/expire").is_success
    assert compete(lambda: erase(room), lambda: erase(room)) == [200, 410]
    assert room.host.get(room.path + "?host=true").status_code == 410
    assert room.host.get(peer_room + "?host=true").is_success
    with db() as s:
        for table in (Entry, Bid, Checkout, Event, Rules, Participant, Auction):
            assert not s.scalar(
                select(func.count()).select_from(table).where(table.token == token)
            )
        assert s.scalar(select(func.count()).select_from(Member)) == 4


def test_resume_vs_last_member_stopping(room):
    room.bid(1)
    room.out(1)
    codes = compete(lambda: resume(room), lambda: room.out(2))
    state = room.state()
    if codes == [200, 200]:
        assert state["status"] == "ACTIVE" and state["remaining"] == 1
    else:
        assert codes == [200, 409] and state["status"] == "ENDED" and state["remaining"] == 0


def test_reopening_vs_deleting_has_one_winner(room):
    close(room)
    codes = compete(lambda: reopen(room), lambda: erase(room))
    assert codes in ([200, 409], [200, 410])
    state = room.host.get(room.path + "?host=true")
    assert state.status_code == 410 or (
        state.json()["cycle"] == 1 and state.json()["status"] == "ACTIVE"
    )


def test_presence_counts_multiple_tabs_until_final_disconnect(room):
    path = room.path.replace("/rooms/", "/live/")
    assert not room.state()["pool"][0]["online"]
    with room.clients[1].websocket_connect(path) as one:
        one.receive_json()
        with room.clients[1].websocket_connect(path) as two:
            two.receive_json()
            assert room.state()["pool"][0]["online"]
        assert room.state()["pool"][0]["online"]
        assert not room.state()["pool"][1]["online"]
    assert not room.state()["pool"][0]["online"]
