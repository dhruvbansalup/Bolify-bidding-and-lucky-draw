"""Persist one auditable checkout for each auction membership."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"


def upgrade():
    op.create_table(
        "auction_checkouts",
        sa.Column("token", sa.String, primary_key=True),
        sa.Column("member_id", sa.Integer, primary_key=True),
        sa.Column("actor", sa.String, nullable=False),
        sa.Column("at", sa.Float, nullable=False),
        sa.ForeignKeyConstraint(
            ["token", "member_id"],
            ["auction_members.token", "auction_members.member_id"],
            name="fk_checkout_invitation",
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("actor IN ('member','host')", name="ck_checkout_actor"),
    )


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT COUNT(*) FROM auction_checkouts")):
        raise RuntimeError(
            "Checkout history exists. Restore a matching backup to roll back safely."
        )
    op.drop_table("auction_checkouts")
