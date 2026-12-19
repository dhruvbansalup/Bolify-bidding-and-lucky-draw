from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Column,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    UniqueConstraint,
    select,
)
from sqlalchemy.orm import relationship

from .db import Base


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
    __table_args__ = (Index("uq_auction_invite", "invite_token", unique=True),)
    invite_token = Column(String)
    visibility = Column(Integer)
    cycle = Column(Integer, nullable=False, server_default="0")
    token = Column(String, primary_key=True)
    name = Column(String)
    value = Column(Integer)
    minimum = Column(Integer)
    step = Column(Integer)
    participants = relationship(
        "Participant",
        order_by="Participant.slot",
        lazy="selectin",
        cascade="all, delete-orphan",
    )

    @property
    def pool(self):
        return [p.member_id for p in self.participants]

    def invite(self, member_ids):
        offset = len(self.participants)
        self.participants.extend(
            Participant(member_id=mid, slot=n) for n, mid in enumerate(member_ids, offset + 1)
        )

    start = Column(Float)
    end = Column(Float)
    expiry = Column(Float)
    status = Column(String, index=True)
    draw = Column(JSON, nullable=True)
    result = Column(JSON, nullable=True)


class Participant(Base):
    """Membership and public slot are fixed when a member joins a room."""

    __tablename__ = "auction_members"
    token = Column(String, ForeignKey("auctions.token", ondelete="CASCADE"), primary_key=True)
    member_id = Column(Integer, ForeignKey("members.id"), primary_key=True)
    slot = Column(Integer, nullable=False)
    revision = Column(Integer, nullable=False, server_default="0")
    __table_args__ = (
        UniqueConstraint("token", "slot", name="uq_auction_slot"),
        CheckConstraint("slot BETWEEN 1 AND 200", name="ck_slot_range"),
    )


class Checkout(Base):
    __tablename__ = "auction_checkouts"
    token = Column(String, primary_key=True)
    member_id = Column(Integer, primary_key=True)
    actor = Column(String, nullable=False)
    at = Column(Float, nullable=False)
    __table_args__ = (
        ForeignKeyConstraint(
            ["token", "member_id"],
            ["auction_members.token", "auction_members.member_id"],
            name="fk_checkout_invitation",
            ondelete="CASCADE",
        ),
        CheckConstraint("actor IN ('member','host')", name="ck_checkout_actor"),
    )


class Bid(Base):
    __tablename__ = "bid_ledger"
    id = Column(Integer, primary_key=True)
    token = Column(String, index=True)
    member = Column(Integer)
    amount = Column(Integer)
    at = Column(Float)
    key = Column(String)
    via_host = Column(Boolean, nullable=False, server_default="0")
    reversed_at = Column(Float, nullable=True)
    reason = Column(String, nullable=True)
    buffer = Column(Integer, default=0, nullable=False)
    __table_args__ = (
        UniqueConstraint("token", "key"),
        ForeignKeyConstraint(
            ["token", "member"],
            ["auction_members.token", "auction_members.member_id"],
            name="fk_bid_invitation",
        ),
        Index("ix_bid_leader", "token", "reversed_at", "id"),
        Index(
            "uq_live_amount",
            "token",
            "amount",
            unique=True,
            sqlite_where=reversed_at.is_(None),
            postgresql_where=reversed_at.is_(None),
        ),
    )


class Group(Base):
    __tablename__ = "member_groups"
    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    normalized = Column(String, nullable=False, unique=True)
    links = relationship(
        "GroupMember",
        lazy="selectin",
        order_by="GroupMember.member_id",
        cascade="all, delete-orphan",
    )

    @property
    def members(self):
        return [link.member_id for link in self.links]

    def replace_members(self, member_ids):
        existing = {link.member_id: link for link in self.links}
        self.links = [
            existing[mid] if mid in existing else GroupMember(member_id=mid)
            for mid in member_ids
        ]


class GroupMember(Base):
    __tablename__ = "group_members"
    group_id = Column(
        Integer, ForeignKey("member_groups.id", ondelete="CASCADE"), primary_key=True
    )
    member_id = Column(Integer, ForeignKey("members.id"), primary_key=True)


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
    __table_args__ = (
        ForeignKeyConstraint(
            ["token", "member"],
            ["auction_members.token", "auction_members.member_id"],
            name="fk_entry_invitation",
        ),
    )


def leader(s, token):
    return s.scalar(
        select(Bid).where(Bid.token == token, Bid.reversed_at.is_(None)).order_by(Bid.id.desc())
    )
