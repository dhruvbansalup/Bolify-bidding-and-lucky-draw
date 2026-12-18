"""Adopt the original schema without remaking existing tables or re-importing bids."""

from alembic import op
from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    Float,
    Integer,
    String,
    UniqueConstraint,
    inspect,
    text,
)
from sqlalchemy.orm import declarative_base

revision = "0001"
down_revision = None

# Frozen metadata for databases predating Alembic. Never import live models here.
Base = declarative_base()


class Host(Base):
    __tablename__ = "host"
    id = Column(Integer, primary_key=True)
    name = Column(String)
    password = Column(String)
    version = Column(Integer, default=1)


class Member(Base):
    __tablename__ = "members"
    id = Column(Integer, primary_key=True)
    name = Column(String)
    phone = Column(String, unique=True)
    pin = Column(String)
    version = Column(Integer, default=0)
    login = Column(Float, default=0)


class Auction(Base):
    __tablename__ = "auctions"
    token = Column(String, primary_key=True)
    name = Column(String)
    value = Column(Integer)
    minimum = Column(Integer)
    step = Column(Integer)
    pool = Column(JSON)
    start = Column(Float)
    end = Column(Float)
    expiry = Column(Float)
    status = Column(String, index=True)
    draw = Column(JSON, nullable=True)
    result = Column(JSON, nullable=True)


class Bid(Base):
    __tablename__ = "bid_ledger"
    id = Column(Integer, primary_key=True)
    token = Column(String, index=True)
    member = Column(Integer)
    amount = Column(Integer)
    at = Column(Float)
    key = Column(String)
    reversed_at = Column(Float, nullable=True)
    reason = Column(String, nullable=True)
    buffer = Column(Integer, default=0, nullable=False)
    __table_args__ = (UniqueConstraint("token", "key"),)


class Group(Base):
    __tablename__ = "member_groups"
    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    normalized = Column(String, nullable=False, unique=True)
    members = Column(JSON, nullable=False)


class Rules(Base):
    __tablename__ = "auction_rules"
    token = Column(String, primary_key=True)
    group_id = Column(Integer)
    group_name = Column(String)
    buffer = Column(Integer, nullable=False, default=0)
    hidden = Column(Boolean, nullable=False, default=False)


class Event(Base):
    __tablename__ = "auction_events"
    id = Column(Integer, primary_key=True)
    token = Column(String, nullable=False, index=True)
    kind = Column(String, nullable=False)
    at = Column(Float, nullable=False)
    detail = Column(JSON, nullable=False)
    request_id = Column(String, nullable=True)
    __table_args__ = (UniqueConstraint("token", "request_id"),)


class Device(Base):
    __tablename__ = "active_logins"
    device = Column(String, primary_key=True)
    account = Column(String, nullable=False, unique=True)
    session = Column(String, nullable=False, unique=True)
    issued = Column(Float, nullable=False)


class Migration(Base):
    __tablename__ = "schema_updates"
    name = Column(String, primary_key=True)


class Entry(Base):
    __tablename__ = "entries"
    key = Column(String, primary_key=True)
    token = Column(String, index=True)
    member = Column(Integer)
    code = Column(String)
    status = Column(String)
    until = Column(Float)


def upgrade():
    connection = op.get_bind()
    Base.metadata.create_all(connection, checkfirst=True)
    done = connection.scalar(text("SELECT name FROM schema_updates WHERE name='ledger-v2'"))
    if not done:
        if inspect(connection).has_table("bids"):
            connection.execute(
                text("""
                INSERT INTO bid_ledger (token,member,amount,at,key,buffer)
                SELECT token,member,amount,at,key,0 FROM bids ORDER BY id
            """)
            )
        connection.execute(text("INSERT INTO schema_updates (name) VALUES ('ledger-v2')"))


def downgrade():
    raise RuntimeError(
        "The pre-existing schema is the migration floor. Restore a backup for older releases."
    )
