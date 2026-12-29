"""Keep imported Fidelity activity separate from spending."""

import sqlalchemy as sa

from alembic import op

revision = "e7a9f301b2c4"
down_revision = "d2c7b34f9081"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "fidelity_imports",
        sa.Column("account_id", sa.String(255), sa.ForeignKey("bank_accounts.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("activity", sa.JSON(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("fidelity_imports")
