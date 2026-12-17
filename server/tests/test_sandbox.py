import os
import subprocess
import sys
from pathlib import Path

import pytest
import stripe

from constants import STRIPE_API_VERSION
from models.database import SessionLocal
from models.sql_models import Event, EventHint, EventSuggestion, LineItem, Transaction
from sandbox import data, fakes
from sandbox.seed import SANDBOX_EMAIL, SANDBOX_PASSWORD, SANDBOX_USER_ID, reset_database, seed

SERVER_DIR = Path(__file__).resolve().parent.parent


@pytest.fixture
def sandbox_clients(monkeypatch):
    """Point every external client at the sandbox fakes, as clients.py does when BUDGIT_SANDBOX=1."""
    stripe_http = fakes.FakeStripeHTTPClient()
    monkeypatch.setattr(stripe, "default_http_client", stripe_http)
    monkeypatch.setattr(
        "resources.stripe.stripe_client",
        stripe.StripeClient("sk_test_sandbox", stripe_version=STRIPE_API_VERSION, http_client=stripe_http),
    )
    monkeypatch.setattr("clients._venmo_client", fakes.FakeVenmoClient())
    monkeypatch.setattr("resources.splitwise.splitwise_client", fakes.FakeSplitwiseClient())


def transaction_counts():
    with SessionLocal.begin() as db:
        return {
            source: db.query(Transaction).filter(Transaction.source == source).count()
            for source in ("venmo_api", "splitwise_api", "stripe_api")
        }


def test_seed_imports_every_fake_transaction_that_the_real_refresh_keeps(sandbox_clients):
    seed()

    posted_stripe = [t for t in data.STRIPE_TRANSACTIONS if t["status"] == "posted"]
    live_splitwise = [e for e in data.SPLITWISE_EXPENSES if e["deleted_at"] is None]
    assert transaction_counts() == {
        "venmo_api": len(data.VENMO_TRANSACTIONS),
        "splitwise_api": len(live_splitwise),
        "stripe_api": len(posted_stripe),
    }
    with SessionLocal.begin() as db:
        assert db.query(LineItem).count() == len(data.VENMO_TRANSACTIONS) + len(live_splitwise) + len(posted_stripe)


def test_seeded_stripe_line_items_use_the_bank_account_display_name(sandbox_clients):
    seed()

    with SessionLocal.begin() as db:
        stripe_items = db.query(LineItem).join(Transaction).filter(Transaction.source == "stripe_api").all()
        assert {li.payment_method.name for li in stripe_items} == {a["display_name"] for a in data.BANK_ACCOUNTS}


def test_seed_reviews_only_transactions_older_than_the_review_window(sandbox_clients):
    seed()

    with SessionLocal.begin() as db:
        reviewed_source_ids = {li.transaction.source_id for event in db.query(Event).all() for li in event.line_items}
    assert reviewed_source_ids == data.REVIEWED_SOURCE_IDS


def test_seed_suggests_categories_for_unreviewed_items(sandbox_clients):
    seed()

    with SessionLocal.begin() as db:
        hint_names = {hint.prefill_name for hint in db.query(EventHint).filter(EventHint.user_id == SANDBOX_USER_ID)}
        suggested = {
            s.line_item.description: (s.suggested_name, s.category.name if s.category else None)
            for s in db.query(EventSuggestion).filter(EventSuggestion.user_id == SANDBOX_USER_ID).all()
        }
    assert hint_names == {"Spotify", "Uber"}
    assert suggested["UBER *TRIP"] == ("Uber", "Transit")
    assert suggested["SPOTIFY USA"] == ("Spotify", "Subscription")
    assert suggested["TRADER JOE'S #552"][1] == "Groceries"


def test_refreshing_after_seed_adds_no_duplicate_line_items(sandbox_clients):
    from application import create_consistent_line_items, refresh_all

    seed()
    with SessionLocal.begin() as db:
        count_after_seed = db.query(LineItem).count()

    refresh_all()
    create_consistent_line_items()

    with SessionLocal.begin() as db:
        assert db.query(LineItem).count() == count_after_seed


def test_sandbox_user_logs_in_with_the_documented_credentials(sandbox_clients, test_client):
    seed()

    response = test_client.post("/api/auth/login", json={"email": SANDBOX_EMAIL, "password": SANDBOX_PASSWORD})

    assert response.status_code == 200


def test_fake_stripe_names_the_request_it_cannot_serve(sandbox_clients):
    with pytest.raises(stripe.InvalidRequestError, match="Sandbox Stripe has no fake for GET /v1/customers/cus_x"):
        stripe.Customer.retrieve("cus_x", api_key="sk_test_sandbox", stripe_version=STRIPE_API_VERSION)


@pytest.mark.parametrize("database_name", ["budgit", "budgit_production"])
def test_reset_refuses_a_database_without_the_sandbox_prefix(monkeypatch, database_name):
    monkeypatch.setattr("sandbox.seed.DATABASE_NAME", database_name)

    with pytest.raises(SystemExit, match=f"Refusing to reset '{database_name}'"):
        reset_database()


def test_sandbox_mode_ignores_server_env_and_uses_fake_clients():
    """Run in a fresh interpreter, because constants and clients are configured once at import."""
    env = {"PATH": os.environ["PATH"], "HOME": os.environ["HOME"], "BUDGIT_SANDBOX": "1"}
    # Importing the app checks that nothing loads .env behind sandbox.env, which child processes would inherit
    script = (
        "import os, stripe, application, clients, constants;"
        "print(constants.DATABASE_NAME, constants.STRIPE_CUSTOMER_ID, os.environ.get('DATABASE_USERNAME'),"
        " type(clients.splitwise_client).__name__, type(clients.get_venmo_client()).__name__,"
        " type(stripe.default_http_client).__name__)"
    )

    result = subprocess.run([sys.executable, "-c", script], cwd=SERVER_DIR, env=env, capture_output=True, text=True)

    assert result.stdout.splitlines()[-1].split() == [
        "budgit_sandbox",
        "cus_sandbox",
        "None",
        "FakeSplitwiseClient",
        "FakeVenmoClient",
        "FakeStripeHTTPClient",
    ]
