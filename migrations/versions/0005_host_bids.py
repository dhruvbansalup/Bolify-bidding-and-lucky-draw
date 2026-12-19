"""Record whether the private host submitted an offer for a member."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"


def upgrade():
    op.add_column(
        "bid_ledger", sa.Column("via_host", sa.Boolean(), nullable=False, server_default="0")
    )


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT COUNT(*) FROM bid_ledger WHERE via_host")):
        raise RuntimeError("Downgrade would erase bid attribution. Restore a matching backup.")
    op.drop_column("bid_ledger", "via_host")
