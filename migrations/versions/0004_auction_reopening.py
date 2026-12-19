"""Keep a stable host reference, rotatable invitation and stale-action counters."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"


def upgrade():
    op.add_column("auctions", sa.Column("invite_token", sa.String(), nullable=True))
    op.create_index("uq_auction_invite", "auctions", ["invite_token"], unique=True)
    for table, name in (("auctions", "cycle"), ("auction_members", "revision")):
        op.add_column(table, sa.Column(name, sa.Integer(), nullable=False, server_default="0"))
    op.add_column("auctions", sa.Column("visibility", sa.Integer(), nullable=True))
    op.execute("""UPDATE auctions SET visibility = CAST(expiry - "end" AS INTEGER)
                WHERE expiry > "end" """)


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT COUNT(*) FROM auctions WHERE cycle > 0")):
        raise RuntimeError("Restoring older code would reactivate closed invitations.")
    op.drop_index("uq_auction_invite", table_name="auctions")
    op.drop_column("auctions", "invite_token")
    op.drop_column("auctions", "visibility")
    op.drop_column("auctions", "cycle")
    op.drop_column("auction_members", "revision")
