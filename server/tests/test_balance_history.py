from datetime import UTC, datetime
from types import SimpleNamespace

from models.database import SessionLocal
from models.sql_models import BankAccount, BankAccountBalance
from resources.stripe import refresh_account_balances
from utils.pg_bulk_ops import store_balance_history


def observation(day, amount, hour=0):
    return SimpleNamespace(as_of=int(datetime(2025, 1, day, hour, tzinfo=UTC).timestamp()), current={"usd": amount})


def account(name, status="active"):
    return BankAccount(id=name, institution_name="Bank", display_name=name, last4="0000", status=status)


def test_history_requires_complete_active_usd_balances(test_client, jwt_token):
    with SessionLocal.begin() as db:
        db.add_all([account("bank"), account("card"), account("old", "inactive")])
        db.flush()
        store_balance_history(db, "bank", [observation(1, 100), observation(2, 200), observation(3, 300), observation(4, 100)])
        mixed = observation(4, 0)
        mixed.current["eur"] = 123
        store_balance_history(db, "card", [observation(1, -100), observation(3, -500), mixed])
        store_balance_history(db, "old", [observation(1, 100000)])
    response = test_client.get(
        "/api/net_worth_history?start=2025-01-01&end=2025-01-04", headers={"Authorization": "Bearer " + jwt_token}
    )
    assert response.status_code == 200
    assert response.json["data"] == {
        "account_count": 2,
        "unsupported_currency": True,
        "points": [
            {"date": "2025-01-01", "total_minor": 0, "source_date": "2025-01-01"},
            {"date": "2025-01-02", "total_minor": 0, "source_date": "2025-01-01"},
            {"date": "2025-01-03", "total_minor": -200, "source_date": "2025-01-03"},
            {"date": "2025-01-04", "total_minor": None, "source_date": None},
        ],
    }


def test_a_week_inside_a_gap_uses_the_previous_complete_total(test_client, jwt_token):
    with SessionLocal.begin() as db:
        db.add_all([account("bank"), account("card")])
        db.flush()
        store_balance_history(db, "bank", [observation(1, 500), observation(2, 900), observation(10, 700)])
        store_balance_history(db, "card", [observation(1, -100), observation(10, -150)])
    headers = {"Authorization": "Bearer " + jwt_token}
    path = "/api/net_worth_history?start=2025-01-03&end=2025-01-09"
    assert test_client.get(path, headers=headers).json["data"]["points"] == [
        {"date": f"2025-01-0{day}", "total_minor": 400, "source_date": "2025-01-01"} for day in range(3, 10)
    ]
    path = "/api/net_worth_history?start=2024-12-31&end=2025-01-10"
    points = test_client.get(path, headers=headers).json["data"]["points"]
    assert points[0] == {"date": "2024-12-31", "total_minor": None, "source_date": None}
    assert points[-1] == {"date": "2025-01-10", "total_minor": 550, "source_date": "2025-01-10"}


def test_history_is_private_and_rejects_reversed_dates(test_client, jwt_token):
    path = "/api/net_worth_history?start=2025-01-02&end=2025-01-01"
    assert test_client.get(path).status_code == 401
    assert test_client.get(path, headers={"Authorization": "Bearer " + jwt_token}).status_code == 400


def test_repeat_refresh_corrects_history_without_regressing_latest(flask_app, mocker):
    with SessionLocal.begin() as db:
        db.add(account("bank"))
    page = mocker.patch("resources.stripe.stripe_client").v1.financial_connections.accounts.inferred_balances.list.return_value
    page.auto_paging_iter.side_effect = [
        iter([observation(2, 325, 23), observation(1, 100)]),
        iter([observation(1, 200), observation(2, 50)]),
    ]
    assert refresh_account_balances(["bank"]) == 1
    assert refresh_account_balances(["bank"]) == 1
    with SessionLocal() as db:
        assert db.get(BankAccount, "bank").latest_balance == 3.25
        assert [r.amount_minor for r in db.query(BankAccountBalance).order_by(BankAccountBalance.balance_date)] == [200, 325]
