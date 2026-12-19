"""An expired link can be detected after the client has already gone away."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

from fastapi import HTTPException, WebSocketDisconnect

from backend import live


def test_room_expiry_racing_a_disconnect_releases_presence(monkeypatch):
    monkeypatch.setattr(live, "same_site", lambda ws: True)

    def expire_on_refresh(token, ws, host):
        if (token, 8) in live.online:
            raise HTTPException(410)
        ws.state.member_id = 8

    monkeypatch.setattr(live, "snapshot", expire_on_refresh)
    socket = SimpleNamespace(
        state=SimpleNamespace(),
        accept=AsyncMock(),
        close=AsyncMock(side_effect=WebSocketDisconnect(1006)),
    )
    asyncio.run(live.live(socket, "expiring"))
    socket.close.assert_awaited_once_with(4410)
    assert ("expiring", 8) not in live.online
