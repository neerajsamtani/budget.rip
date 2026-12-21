"""Remember Stripe account types and replacement transaction IDs."""

import sqlalchemy as sa

from alembic import op

revision = "d3a8c5e92714"
down_revision = "c9d0e1f2a3b4"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("bank_accounts", sa.Column("category", sa.String(50)))
    op.add_column("bank_accounts", sa.Column("subcategory", sa.String(50)))
    op.add_column("transactions", sa.Column("stripe_aliases", sa.JSON()))


def downgrade():
    op.drop_column("transactions", "stripe_aliases")
    op.drop_column("bank_accounts", "subcategory")
    op.drop_column("bank_accounts", "category")
