"""Connection, transaction and schema lifecycle for the single Bolify service."""

from contextlib import contextmanager
from typing import Iterator

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session

from .config import ROOT, settings


class Base(DeclarativeBase):
    pass


def make_engine(url) -> Engine:
    target = create_engine(url, pool_pre_ping=True, hide_parameters=True)
    if target.dialect.name == "sqlite":

        @event.listens_for(target, "connect")
        def sqlite_setup(conn, _):
            conn.execute("PRAGMA foreign_keys=ON")
            conn.execute("PRAGMA busy_timeout=10000")

    return target


engine = make_engine(settings.database_url)


@contextmanager
def db(write: bool = False) -> Iterator[Session]:
    with Session(engine, expire_on_commit=False) as session:
        if engine.dialect.name == "sqlite":
            session.execute(text("BEGIN IMMEDIATE" if write else "BEGIN"))
        elif not write:
            # A live snapshot must never mix an old result with a reopened roster.
            session.connection(execution_options={"isolation_level": "REPEATABLE READ"})
        yield session
        session.commit()


def migration_config():
    return Config(str(ROOT / "alembic.ini"))


def upgrade(target: Engine, revision="head"):
    config = migration_config()
    with target.connect() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, revision)


def initialize():
    """Local instances self-upgrade. Deployed instances check the release migration."""
    if settings.auto_migrate:
        upgrade(engine)
    with engine.connect() as connection:
        actual = MigrationContext.configure(connection).get_current_heads()
        expected = ScriptDirectory.from_config(migration_config()).get_heads()
        if set(actual) != set(expected):
            raise RuntimeError(
                "Database schema is out of date. Run python -m alembic upgrade head."
            )
