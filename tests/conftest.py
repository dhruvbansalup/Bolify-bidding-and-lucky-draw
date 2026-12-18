"""Each run has a private SQLite file or an isolated PostgreSQL schema.

Never use DATABASE_URL to select a test target. The only external opt-in is an
explicit TEST_DATABASE_URL naming a disposable database ending in _qa or _test.
"""

import os
import tempfile
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

root = tempfile.TemporaryDirectory()
schema = "bolify_test_" + uuid.uuid4().hex
pg_url = os.environ.get("TEST_DATABASE_URL")
admin = None
if pg_url:
    url = make_url(pg_url)
    if url.get_backend_name() != "postgresql" or not (url.database or "").endswith(
        ("_qa", "_test")
    ):
        raise RuntimeError(
            "TEST_DATABASE_URL must name a dedicated PostgreSQL _qa or _test database"
        )
    url = url.set(drivername="postgresql+psycopg")
    admin = create_engine(url, hide_parameters=True)
    with admin.begin() as conn:
        conn.execute(text(f'CREATE SCHEMA "{schema}"'))
    private = url.update_query_dict({"options": f"-csearch_path={schema}"})
    os.environ["DATABASE_URL"] = private.render_as_string(hide_password=False)
else:
    os.environ["DATABASE_URL"] = "sqlite:///" + (Path(root.name) / "tests.db").as_posix()
os.environ.update(
    BOLIFY_ENV="test", BOLIFY_SECRET="automated-tests-only", SECURE_COOKIE="0", AUTO_MIGRATE="1"
)

from backend.db import Base, engine, initialize
from backend.security import attempts


@pytest.fixture(scope="session", autouse=True)
def test_database():
    try:
        if admin:
            with engine.connect() as conn:
                if conn.scalar(text("SELECT current_schema()")) != schema:
                    raise RuntimeError("Refusing to run outside the test schema")
        elif Path(engine.url.database).resolve().parent != Path(root.name).resolve():
            raise RuntimeError("Not an isolated SQLite database")
        initialize()
        yield
    finally:
        engine.dispose()
        if admin:
            with admin.begin() as conn:
                conn.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
            admin.dispose()
        root.cleanup()


@pytest.fixture(autouse=True)
def reset_tables(test_database):
    with engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            if table.name != "schema_updates":
                conn.execute(table.delete())
    attempts.clear()
    yield
