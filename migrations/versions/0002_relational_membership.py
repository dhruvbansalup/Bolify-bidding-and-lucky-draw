"""Normalize reusable groups and fixed auction slots, preserving each original order."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade():
    conn = op.get_bind()
    participants = op.create_table(
        "auction_members",
        sa.Column(
            "token",
            sa.String,
            sa.ForeignKey("auctions.token", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("member_id", sa.Integer, sa.ForeignKey("members.id"), primary_key=True),
        sa.Column("slot", sa.Integer, nullable=False),
        sa.UniqueConstraint("token", "slot", name="uq_auction_slot"),
        sa.CheckConstraint("slot BETWEEN 1 AND 200", name="ck_slot_range"),
    )
    membership = op.create_table(
        "group_members",
        sa.Column(
            "group_id",
            sa.Integer,
            sa.ForeignKey("member_groups.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("member_id", sa.Integer, sa.ForeignKey("members.id"), primary_key=True),
    )
    old_rooms = sa.table("auctions", sa.column("token", sa.String), sa.column("pool", sa.JSON))
    old_groups = sa.table(
        "member_groups", sa.column("id", sa.Integer), sa.column("members", sa.JSON)
    )
    for token, ids in conn.execute(sa.select(old_rooms)):
        if not ids:
            raise ValueError("Cannot migrate an auction with no members.")
        conn.execute(
            participants.insert(),
            [dict(token=token, member_id=member, slot=n) for n, member in enumerate(ids, 1)],
        )
    for group_id, ids in conn.execute(sa.select(old_groups)):
        if ids:
            conn.execute(
                membership.insert(),
                [dict(group_id=group_id, member_id=member) for member in ids],
            )

    for table, name in [
        ("bid_ledger", "fk_bid_invitation"),
        ("entries", "fk_entry_invitation"),
    ]:
        with op.batch_alter_table(table) as batch:
            batch.create_foreign_key(
                name, "auction_members", ["token", "member"], ["token", "member_id"]
            )
    op.create_index("ix_bid_leader", "bid_ledger", ["token", "reversed_at", "id"])
    valid = sa.text("reversed_at IS NULL")
    op.create_index(
        "uq_live_amount",
        "bid_ledger",
        ["token", "amount"],
        unique=True,
        sqlite_where=valid,
        postgresql_where=valid,
    )
    # Native DROP COLUMN avoids rebuilding a parent table referenced by foreign keys.
    op.drop_column("auctions", "pool")
    op.drop_column("member_groups", "members")


def downgrade():
    conn = op.get_bind()
    op.add_column("auctions", sa.Column("pool", sa.JSON))
    op.add_column(
        "member_groups", sa.Column("members", sa.JSON, nullable=False, server_default="[]")
    )
    rooms = sa.table("auctions", sa.column("token", sa.String), sa.column("pool", sa.JSON))
    groups = sa.table(
        "member_groups", sa.column("id", sa.Integer), sa.column("members", sa.JSON)
    )
    for token in conn.scalars(sa.select(rooms.c.token)):
        ids = conn.scalars(
            sa.text("SELECT member_id FROM auction_members WHERE token=:token ORDER BY slot"),
            {"token": token},
        ).all()
        conn.execute(rooms.update().where(rooms.c.token == token).values(pool=ids))
    for gid in conn.scalars(sa.select(groups.c.id)):
        ids = conn.scalars(
            sa.text(
                "SELECT member_id FROM group_members WHERE group_id=:gid ORDER BY member_id"
            ),
            {"gid": gid},
        ).all()
        conn.execute(groups.update().where(groups.c.id == gid).values(members=ids))
    op.drop_index("uq_live_amount", table_name="bid_ledger")
    op.drop_index("ix_bid_leader", table_name="bid_ledger")
    for table, name in [
        ("bid_ledger", "fk_bid_invitation"),
        ("entries", "fk_entry_invitation"),
    ]:
        with op.batch_alter_table(table) as batch:
            batch.drop_constraint(name, type_="foreignkey")
    op.drop_table("group_members")
    op.drop_table("auction_members")
