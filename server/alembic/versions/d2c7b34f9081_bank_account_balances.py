"""Keep Stripe balances by UTC day."""

import sqlalchemy as sa

from alembic import op

revision = "d2c7b34f9081"
down_revision = "c9d0e1f2a3b4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "bank_account_balances",
        sa.Column("account_id", sa.String(255), sa.ForeignKey("bank_accounts.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("balance_date", sa.Date(), primary_key=True),
        sa.Column("currency", sa.String(3), primary_key=True),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("as_of", sa.TIMESTAMP(timezone=True), nullable=False),
    )
    op.execute("""
        INSERT INTO bank_account_balances (account_id, balance_date, currency, amount_minor, as_of)
        SELECT id, (balance_as_of AT TIME ZONE 'UTC')::date, 'usd', latest_balance * 100, balance_as_of
        FROM bank_accounts
        WHERE currency = 'usd' AND latest_balance IS NOT NULL AND balance_as_of IS NOT NULL
    """)


def downgrade() -> None:
    op.drop_table("bank_account_balances")
