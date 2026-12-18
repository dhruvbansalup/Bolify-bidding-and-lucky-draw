import os
from contextlib import contextmanager

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    Float,
    Integer,
    String,
    UniqueConstraint,
    create_engine,
    inspect,
    select,
    text,
)
from sqlalchemy.orm import Session, declarative_base

url = os.getenv("DATABASE_URL", "sqlite:///bolify.db")
if url.startswith("postgresql://"):
    url = url.replace("postgresql://", "postgresql+psycopg://", 1)
engine = create_engine(url, pool_pre_ping=True)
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


@contextmanager
def db(write=False):
    with Session(engine, expire_on_commit=False) as s:
        if write and engine.dialect.name == "sqlite":
            s.execute(text("BEGIN IMMEDIATE"))
        yield s
        s.commit()


def initialize():
    """Keep the original ledger intact while allowing a reversed amount to be bid again."""
    Base.metadata.create_all(engine)
    with db(True) as s:
        if s.get(Migration, "ledger-v2"):
            return
        if inspect(s.connection()).has_table("bids"):
            s.execute(
                text("""
                INSERT INTO bid_ledger (token,member,amount,at,key,buffer)
                SELECT token,member,amount,at,key,0 FROM bids ORDER BY id
            """)
            )
        s.add(Migration(name="ledger-v2"))


def leader(s, token):
    return s.scalar(
        select(Bid)
        .where(Bid.token == token, Bid.reversed_at.is_(None))
        .order_by(Bid.id.desc())
    )
