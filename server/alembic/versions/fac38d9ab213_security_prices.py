"""Cache daily raw closing prices and share splits."""

import sqlalchemy as sa

from alembic import op

revision = "fac38d9ab213"
down_revision = "e7a9f301b2c4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "securities",
        sa.Column("symbol", sa.String(12), primary_key=True),
        sa.Column("history_start", sa.Date(), nullable=False),
    )
    op.create_table(
        "security_prices",
        sa.Column("symbol", sa.String(12), sa.ForeignKey("securities.symbol", ondelete="CASCADE"), primary_key=True),
        sa.Column("price_date", sa.Date(), primary_key=True),
        sa.Column("close", sa.DECIMAL(22, 10), nullable=False),
        sa.Column("split_factor", sa.DECIMAL(22, 10), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("security_prices")
    op.drop_table("securities")
