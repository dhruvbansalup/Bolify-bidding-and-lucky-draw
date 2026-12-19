"""Room checkout, bid review and the race for the final action."""

import time
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app import app
from backend import draw
from backend.db import db, engine
from backend.models import Auction, Checkout, Event


def test_no_bid_or_checkout_without_positive_confirmation(room):
    before = room.state()
    for invalid in (False, None, 1, "true"):
        assert room.out(1, confirm=invalid).status_code == 422
        assert room.out(1, host=True, confirm=invalid).status_code == 422
        assert room.bid(1, confirm=invalid).status_code == 422
    assert (
        room.clients[1]
        .post(room.path + "/bid", json={"amount": 5500, "key": str(uuid4())})
        .status_code
        == 422
    )
    assert room.clients[1].post(room.path + "/checkout", json={}).status_code == 422
    after = room.state()
    assert before["end"] == after["end"] and after["remaining"] == 2
    assert not after["events"] and not after["bids"]


def test_privileges_and_masking(room):
    victim = room.people[2]["id"]
    assert (
        room.clients[1]
        .post(room.path + "/checkout", json={"member_id": victim, "confirmed": True})
        .status_code
        == 401
    )
    assert room.out(0, host=True).status_code == 403
    assert room.out(0).status_code == 401
    assert room.out(2, host=True).is_success
    masked = room.clients[1].get(room.path)
    assert masked.json()["remaining"] == 1
    assert masked.json()["pool"][1]["checked_out_by"] == "host"
    assert masked.json()["events"][0]["detail"] == {"slot": 2, "actor": "host"}
    assert "Uday" not in masked.text and "910000000" not in masked.text
    assert "member_id" not in masked.text
    assert room.bid(2).status_code == 409
    # A replacement browser sees the same checkout. Other rooms stay independent.
    replacement = TestClient(app)
    assert room.sign_in(2, replacement).is_success
    assert replacement.get(room.path).json()["pool"][1]["checked_out"]
    assert not replacement.get(room.create([2])).json()["pool"][0]["checked_out"]


def test_checked_out_leader_keeps_binding_bid_and_last_checkout_settles(room):
    key = str(uuid4())
    assert room.bid(1, key=key).is_success
    before = room.state()
    first = room.out(1)
    assert first.json()["status"] == "ACTIVE"
    assert room.out(1).json() == first.json()
    assert room.bid(1, key=key).is_success  # Retry for existing offer only.
    assert room.bid(1, 6000, before["bids"][0]["id"]).status_code == 409
    engine.dispose()
    assert room.state()["remaining"] == 1
    result = room.out(2, host=True)
    assert result.json()["status"] == "ENDED"
    assert room.out(2, host=True).json() == result.json()
    state = room.state()
    assert state["result"]["winner"] == room.people[1]["id"]
    assert state["result"]["payout"] == 94500
    assert state["end"] < before["end"] - 500
    assert state["expiry"] - state["end"] == pytest.approx(300)
    assert state["remaining"] == 0 and len(state["bids"]) == 1
    assert [e["kind"] for e in state["events"]] == ["all_out", "checkout", "checkout"]
    assert room.control("extend", seconds=90).status_code == 409
    assert room.clients[2].get(room.path).json()["pool"][0]["name"] == "Nisha"


def test_remaining_bidder_can_continue_late_addition_counts_and_review_expires(room):
    assert room.bid(1).is_success
    latest = room.state()["bids"][0]["id"]
    assert room.out(1).is_success
    assert room.bid(2, 7000).status_code == 409
    assert room.bid(2, 7000, latest).is_success
    assert room.control("invite", members=[room.people[3]["id"]]).is_success
    assert room.out(2).json()["status"] == "ACTIVE"
    assert room.state()["remaining"] == 1
    assert room.out(3, host=True).json()["status"] == "ENDED"
    assert room.state()["result"]["payout"] == 93000


def test_simultaneous_checkout_keeps_everyone_in_draw(room, monkeypatch):
    with ThreadPoolExecutor(2) as executor:
        actions = list(executor.map(room.out, [1, 2]))
    assert sorted(a.json()["status"] for a in actions) == ["ACTIVE", "LUCKY_DRAW"]
    state = room.state()
    assert state["remaining"] == 0 and state["status"] == "LUCKY_DRAW"
    assert len(state["pool"]) == 2
    for index in [1, 2]:
        assert (
            room.clients[index].post(room.path + "/number", json={"number": index}).is_success
        )
    with db(True) as s:
        a = s.get(Auction, state["token"])
        a.draw = {**a.draw, "release": 0, "cutoff": 0}
    monkeypatch.setattr(draw, "beacon", lambda _: None)
    draw.advance(state["token"])
    final = room.state()["result"]
    assert final["winner"] in [m["id"] for m in state["pool"]]
    assert final["payout"] == 95000 and final["receipt"]["crowd"] == 3
    assert room.out(1).is_success and room.state()["result"] == final


def test_bid_and_host_checkout_race_settles_once(room):
    assert room.out(1).is_success
    with ThreadPoolExecutor(2) as executor:
        bid = executor.submit(room.bid, 2)
        check = executor.submit(room.out, 2, host=True)
        assert check.result().is_success
        status = bid.result().status_code
    state = room.state()
    assert status in (200, 409)
    assert state["status"] == ("ENDED" if status == 200 else "LUCKY_DRAW")
    assert len(state["bids"]) == (1 if status == 200 else 0)
    with db() as s:
        assert s.scalar(select(func.count()).select_from(Checkout)) == 2
        assert (
            s.scalar(select(func.count()).select_from(Event).where(Event.kind == "all_out"))
            == 1
        )


def test_reversed_offer_is_ignored_and_deadline_blocks_checkout(room):
    assert room.bid(2).is_success
    assert room.control(
        "reverse", bid_id=room.state()["bids"][0]["id"], reason="Mistake"
    ).is_success
    assert room.out(1).is_success
    with db(True) as s:
        s.get(Auction, room.path.split("/")[-1]).end = time.time() - 1
    assert room.out(2).status_code == 409
    draw.advance(room.path.split("/")[-1])
    assert room.state()["status"] == "LUCKY_DRAW"
