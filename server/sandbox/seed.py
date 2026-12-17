"""Recreate the sandbox database and fill it through the app's real refresh path.

Run with `make sandbox` (or `BUDGIT_SANDBOX=1 uv run python -m sandbox.seed`).
"""

import subprocess
import sys

import psycopg2

from application import create_consistent_line_items, refresh_all
from constants import (
    DATABASE_HOST,
    DATABASE_NAME,
    DATABASE_PASSWORD,
    DATABASE_PORT,
    DATABASE_SSL_MODE,
    DATABASE_USERNAME,
    SANDBOX,
)
from helpers import hash_password
from models.database import SessionLocal
from models.sql_models import Category, EventHint, LineItem, PaymentMethod, Transaction
from sandbox import data
from utils.event_suggestions import generate_event_suggestions
from utils.id_generator import generate_id
from utils.pg_bulk_ops import bulk_upsert_bank_accounts, upsert_user
from utils.pg_event_operations import upsert_event

SANDBOX_USER_ID = "user_sandbox"
SANDBOX_EMAIL = "sandbox@budgit.local"
SANDBOX_PASSWORD = "sandbox-password"


def reset_database() -> None:
    # The name check guards against a real DATABASE_NAME exported in the shell, which overrides sandbox.env
    if not DATABASE_NAME or not DATABASE_NAME.startswith("budgit_sandbox"):
        sys.exit(f"Refusing to reset '{DATABASE_NAME}': sandbox database names must start with 'budgit_sandbox'")
    connection = psycopg2.connect(
        host=DATABASE_HOST,
        port=DATABASE_PORT,
        user=DATABASE_USERNAME,
        password=DATABASE_PASSWORD,
        dbname="postgres",
        sslmode=DATABASE_SSL_MODE,
    )
    connection.autocommit = True
    with connection.cursor() as cursor:
        cursor.execute(f'DROP DATABASE IF EXISTS "{DATABASE_NAME}" WITH (FORCE)')
        cursor.execute(f'CREATE DATABASE "{DATABASE_NAME}"')
    connection.close()


def seed() -> None:
    upsert_user(
        {
            "id": SANDBOX_USER_ID,
            "first_name": "Sandbox",
            "last_name": "User",
            "email": SANDBOX_EMAIL,
            "password_hash": hash_password(SANDBOX_PASSWORD),
        }
    )
    with SessionLocal.begin() as db:
        # Bank account payment methods are created by bulk_upsert_bank_accounts
        payment_methods = [("Venmo", "venmo"), ("Splitwise", "splitwise"), ("Cash", "cash")]
        existing = {name for (name,) in db.query(PaymentMethod.name).all()}
        for name, payment_type in payment_methods:
            if name not in existing:
                db.add(PaymentMethod(id=generate_id("pm"), name=name, type=payment_type, is_active=True))
        bulk_upsert_bank_accounts(db, data.BANK_ACCOUNTS)

    refresh_all()
    create_consistent_line_items()

    with SessionLocal.begin() as db:
        reviewed = (
            db.query(LineItem.id, LineItem.date, Transaction.source_id)
            .join(Transaction)
            .filter(Transaction.source_id.in_(data.REVIEWED_SOURCE_IDS))
            .all()
        )
        subscription = db.query(Category).filter_by(user_id=SANDBOX_USER_ID, name="Subscription").one()
        db.add(
            EventHint(
                id=generate_id("eh"),
                user_id=SANDBOX_USER_ID,
                name="Spotify subscription",
                cel_expression='description.contains("Spotify")',
                prefill_name="Spotify",
                prefill_category_id=subscription.id,
            )
        )

        # Multiple recent rides let the Inbox exercise grouped review of a recurring rule.
        transit = db.query(Category).filter_by(user_id=SANDBOX_USER_ID, name="Transit").one()
        db.add(
            EventHint(
                id=generate_id("eh"),
                user_id=SANDBOX_USER_ID,
                name="Uber rides",
                cel_expression='responsible_party == "Uber"',
                prefill_name="Uber",
                prefill_category_id=transit.id,
                display_order=1,
            )
        )

    # Transactions with the same event on the same day, like a dinner and a friend's payback for it, are one event
    events: dict[tuple, list[str]] = {}
    for line_item_id, date, source_id in reviewed:
        name, category = data.REVIEWED_EVENTS[source_id]
        events.setdefault((name, category, date), []).append(line_item_id)
    for (name, category, date), line_item_ids in events.items():
        upsert_event(
            {"name": name, "category": category, "date": date.timestamp(), "line_items": line_item_ids},
            SANDBOX_USER_ID,
        )

    generate_event_suggestions(SANDBOX_USER_ID)


def main() -> None:
    if not SANDBOX:
        sys.exit("Set BUDGIT_SANDBOX=1 so the seed uses sandbox.env and the fake clients")
    reset_database()
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
    seed()
    print(f"Sandbox ready on database '{DATABASE_NAME}'. Log in as {SANDBOX_EMAIL} / {SANDBOX_PASSWORD}")


if __name__ == "__main__":
    main()
