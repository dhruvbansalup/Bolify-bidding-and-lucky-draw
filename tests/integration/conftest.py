from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import app


class Round:
    def __init__(self):
        self.host = TestClient(app)
        assert self.host.post(
            "/api/host",
            json={"setup": True, "name": "Manager", "password": "only-test-credentials"},
        ).is_success
        self.people = []
        self.clients = []
        for index, name in enumerate(["Outside", "Nisha", "Uday", "Tara"]):
            phone = f"910000000{index}"
            data = self.host.post("/api/members", json={"name": name, "phone": phone}).json()
            self.people.append(dict(**data, phone=phone))
            self.clients.append(TestClient(app))
        self.path = self.create([1, 2])
        for i in (1, 2):
            assert self.sign_in(i).is_success

    def create(self, indices):
        data = dict(
            pool=[self.people[i]["id"] for i in indices],
            name="Checkout test",
            value=100000,
            minimum=5000,
            step=500,
            seconds=600,
            keep=5,
            buffer=7,
            hidden=True,
        )
        return "/api/rooms/" + self.host.post("/api/rooms", json=data).json()["token"]

    def sign_in(self, i, src=None):
        m = self.people[i]
        return (src or self.clients[i]).post(
            self.path + "/join", json={"phone": m["phone"], "pin": m["pin"]}
        )

    def state(self):
        return self.host.get(self.path + "?host=true").json()

    def out(self, i, *, host=False, confirm=True):
        data = {"confirmed": confirm}
        if host:
            data["member_id"] = self.people[i]["id"]
        return (self.host if host else self.clients[i]).post(self.path + "/checkout", json=data)

    def bid(self, i, amount=5500, previous=None, confirm=True, key=None):
        return self.clients[i].post(
            self.path + "/bid",
            json={
                "key": key or str(uuid4()),
                "confirmed": confirm,
                "expected_bid_id": previous,
                "amount": amount,
            },
        )

    def control(self, kind, **fields):
        return self.host.post(
            self.path + "/control", json={"kind": kind, "key": str(uuid4()), **fields}
        )


@pytest.fixture
def room():
    return Round()
