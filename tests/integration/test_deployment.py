"""Deployment settings must keep host enrollment private."""

from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from app import app
from backend import accounts, security
from backend.create_host import create_host


def test_private_host_provisioning(monkeypatch):
    production = replace(accounts.settings, environment="production", secure_cookie=True)
    monkeypatch.setattr(accounts, "settings", production)
    monkeypatch.setattr(security, "settings", production)
    with TestClient(app, base_url="https://testserver") as client:
        assert client.get("/healthz").json() == {"status": "ok"}
        assert client.get("/api/home").json() == {"setup": False}
        credentials = {"name": "Operator", "password": "test-passphrase"}
        denied = client.post("/api/host", json={**credentials, "setup": True})
        assert denied.status_code == 403
        create_host(**credentials)
        with pytest.raises(ValueError, match="already"):
            create_host(**credentials)
        result = client.post("/api/host", json={"password": credentials["password"]})
        assert result.status_code == 200
        headers = result.headers.get_list("set-cookie")
        assert len(headers) == 2
        assert all("Secure" in h and "HttpOnly" in h for h in headers)
        assert client.get("/api/home").json()["host"] == "Operator"
