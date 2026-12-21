"""Replace duplicate expenses with per-link exclusions."""

import sqlalchemy as sa

from alembic import op

revision = "c9d0e1f2a3b4"
down_revision = "b8c9d0e1f2a3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("event_line_items", sa.Column("exclude_from_total", sa.Boolean(), nullable=False, server_default=sa.false()))
    # Legacy reports used MIN(amount). Keep exactly one row even when several amounts tie.
    op.execute("""
        WITH ranked AS (
            SELECT link.id, row_number() OVER (
                PARTITION BY link.event_id ORDER BY li.amount, link.created_at, link.line_item_id
            ) AS position
            FROM event_line_items link
            JOIN events e ON e.id = link.event_id
            JOIN line_items li ON li.id = link.line_item_id
            WHERE e.is_duplicate
        )
        UPDATE event_line_items SET exclude_from_total = true
        FROM ranked WHERE event_line_items.id = ranked.id AND ranked.position > 1
    """)
    op.drop_column("events", "is_duplicate")


def downgrade() -> None:
    # Refuse to discard selections that the old single-minimum rule cannot express.
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (
                SELECT link.event_id FROM event_line_items link
                JOIN line_items li ON li.id = link.line_item_id
                GROUP BY link.event_id
                HAVING bool_or(link.exclude_from_total) AND (
                    count(*) FILTER (WHERE NOT link.exclude_from_total) <> 1 OR
                    min(li.amount) FILTER (WHERE NOT link.exclude_from_total) <> min(li.amount)
                )
            ) THEN
                RAISE EXCEPTION 'Cannot represent these transaction exclusions as legacy duplicates';
            END IF;
        END $$
    """)
    op.add_column("events", sa.Column("is_duplicate", sa.Boolean(), nullable=True))
    op.execute("""
        UPDATE events SET is_duplicate = EXISTS (
            SELECT 1 FROM event_line_items WHERE event_id = events.id AND exclude_from_total
        )
    """)
    op.drop_column("event_line_items", "exclude_from_total")
