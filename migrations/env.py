"""Alembic runs on the application connection or a caller-provided test connection."""

from alembic import context
from sqlalchemy import text

from backend import models  # noqa: F401
from backend.db import Base, engine


def include_object(obj, name, type_, reflected, compare_to):
    # V1 rows are retained for recovery. V2 and later use bid_ledger.
    return not (type_ == "table" and name == "bids" and reflected)


def run(connection):
    sqlite = connection.dialect.name == "sqlite"
    if sqlite:
        connection.exec_driver_sql("BEGIN IMMEDIATE")
    else:
        connection.begin()
        connection.execute(text("SELECT pg_advisory_xact_lock(2026121801)"))
    try:
        context.configure(
            connection=connection,
            target_metadata=Base.metadata,
            render_as_batch=sqlite,
            include_object=include_object,
            transactional_ddl=True,
        )
        with context.begin_transaction():
            context.run_migrations()
        connection.commit()
    except BaseException:
        connection.rollback()
        raise


provided = context.config.attributes.get("connection")
if provided is not None:
    run(provided)
else:
    with engine.connect() as connection:
        run(connection)
