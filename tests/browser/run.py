"""Start one throwaway server for browser tests. No user database or port is reused."""

import asyncio
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import uvicorn

ROOT = Path(__file__).resolve().parents[2]
SUITE = ["browser", "workflows", "checkout", "draw", "sounds", "host"]


def main():
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT))
    (ROOT / ".checks").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        os.environ.update(
            DATABASE_URL="sqlite:///" + (Path(tmp) / "browser.db").as_posix(),
            BOLIFY_ENV="test",
            AUTO_MIGRATE="1",
            SECURE_COOKIE="0",
            BOLIFY_SECRET=secrets.token_urlsafe(48),
            BOLIFY_TEST_URL=f"http://127.0.0.1:{port}",
        )
        server = uvicorn.Server(
            uvicorn.Config("app:app", log_level="warning", access_log=False)
        )

        def serve():
            # This thread handles sockets only. A selector avoids Windows Proactor
            # shutdown errors when Chrome drops an open WebSocket during navigation.
            if sys.platform == "win32":
                asyncio.run(
                    server.serve(sockets=[sock]), loop_factory=asyncio.SelectorEventLoop
                )
            else:
                server.run(sockets=[sock])

        thread = threading.Thread(target=serve, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 25
            while not server.started:
                if not thread.is_alive() or time.monotonic() > deadline:
                    raise RuntimeError("Test API failed to start")
                time.sleep(0.05)
            if sys.argv[1:] == ["--host-only"]:
                suite = ["host"]
            elif sys.argv[1:] == ["--sounds-only"]:
                suite = ["sounds"]
            elif sys.argv[1:] == ["--draw-only"]:
                suite = ["draw"]
            else:
                suite = SUITE
            for name in suite:
                print(f"Running {name}", flush=True)
                subprocess.run(["node", f"tests/browser/{name}.mjs"], check=True, timeout=125)
        finally:
            server.should_exit = True
            thread.join(10)
            if "backend.db" in sys.modules:
                sys.modules["backend.db"].engine.dispose()


if __name__ == "__main__":
    main()
