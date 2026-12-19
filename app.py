import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI, HTTPException, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from backend import accounts, auctions, checkout, controls, groups, history, live
from backend.db import db, initialize
from backend.draw import tick
from backend.rooms import get_room
from backend.security import same_site


async def worker():
    while True:
        try:
            await asyncio.to_thread(tick)
        except Exception:
            logging.exception("Closing worker will retry")
        await asyncio.sleep(0.7)


@asynccontextmanager
async def lifespan(app):
    await asyncio.to_thread(initialize)
    task = asyncio.create_task(worker())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

for module in (accounts, groups, auctions, checkout, controls, live, history):
    app.include_router(module.router)


@app.middleware("http")
async def headers(req, call):
    if req.method != "GET" and not same_site(req):
        return Response(status_code=403)
    res = await call(req)
    res.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    res.headers["Referrer-Policy"] = "no-referrer"
    res.headers["X-Frame-Options"] = "DENY"
    res.headers["X-Content-Type-Options"] = "nosniff"
    return res


@app.exception_handler(RequestValidationError)
async def invalid_input(request, exc):
    # Validation details can contain submitted passwords, PINs and phone numbers.
    return JSONResponse({"detail": "Check your entries and try again."}, 422)


@app.exception_handler(IntegrityError)
async def conflict(request, exc):
    return JSONResponse({"detail": "This record already exists. Refresh and try again."}, 409)


dist = Path(__file__).parent / "dist"
app.mount("/assets", StaticFiles(directory=dist / "assets", check_dir=False))


@app.get("/healthz")
def health():
    """Only report readiness. Never expose room, schema or connection details."""
    try:
        with db() as s:
            s.execute(text("SELECT cycle, invite_token FROM auctions LIMIT 1"))
    except SQLAlchemyError:
        return JSONResponse({"status": "unavailable"}, 503)
    return {"status": "ok"}


@app.get("/mark.svg")
def logo():
    return FileResponse(dist / "mark.svg")


@app.get("/")
@app.get("/b/{token}")
def shell(token: str | None = None):
    if token:
        with db() as s:
            try:
                get_room(s, token)
            except HTTPException:
                return FileResponse(dist / "index.html", status_code=410)
    return FileResponse(dist / "index.html")
