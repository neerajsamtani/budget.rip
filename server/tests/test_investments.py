from datetime import UTC, datetime

import pytest

from models.database import SessionLocal
from models.sql_models import BankAccount, LineItem, Transaction
from utils.investments import classify

PATH = "/api/investments/fidelity"
HEADER = "\ufeffRun Date,Account Number,Action,Symbol,Quantity,Price ($),Amount ($)\r\n"
BUY = '01/02/2025,X1234,"YOU BOUGHT FUND, ETF (VOO)",VOO,2.50,400,"-1,000.00"\r\n'


@pytest.fixture
def headers(jwt_token):
    with SessionLocal.begin() as db:
        db.add(
            BankAccount(
                id="fidelity",
                institution_name="Fidelity Investments",
                display_name="Individual",
                last4="1234",
                status="active",
            )
        )
        for account in ["fidelity", "another"]:
            db.add(
                Transaction(
                    id=account,
                    source_id=account,
                    source="stripe_api",
                    transaction_date=datetime(2025, 1, 2, tzinfo=UTC),
                    source_data={
                        "account": account,
                        "status": "posted",
                        "amount": -100000,
                        "description": "YOU BOUGHT FUND (VOO) (Cash)",
                    },
                )
            )
    return {"Authorization": "Bearer " + jwt_token}


def test_repeated_exports_keep_identical_fills_and_match_stripe_once(test_client, headers):
    with SessionLocal() as db:
        before = db.query(LineItem).count()
    for added in [2, 0]:
        response = test_client.post(PATH + "/import", headers=headers, json={"csv": HEADER + BUY * 2})
        assert response.json == {"message": f"Added {added} Fidelity rows."}
    result = test_client.get(PATH, headers=headers).json["data"]
    assert result["imported"] == 2
    assert [a["source"] for a in result["activity"]] == ["Both", "Fidelity"]
    assert result["activity"][0] == dict(
        date="2025-01-02",
        kind="Buy",
        symbol="VOO",
        amount_minor=-100000,
        description="YOU BOUGHT FUND, ETF (VOO)",
        source="Both",
        quantity="2.50",
        price="400",
        cost_basis=None,
    )
    with SessionLocal() as db:
        assert db.query(LineItem).count() == before
    assert test_client.delete(PATH + "/import", headers=headers).status_code == 200
    assert [a["source"] for a in test_client.get(PATH, headers=headers).json["data"]["activity"]] == ["Stripe"]


def test_import_is_atomic_and_account_scoped(test_client, headers):
    assert test_client.get(PATH).status_code == 401
    assert test_client.get("/api/investments/unknown", headers=headers).status_code == 404
    for invalid, message in [
        (BUY.replace("1234", "9999"), "Export only the selected Fidelity account. Check the last four digits."),
        (BUY.replace("400", "invalid"), "Check the date, action and numeric fields on CSV line 3."),
    ]:
        response = test_client.post(PATH + "/import", headers=headers, json={"csv": HEADER + BUY + invalid})
        assert response.status_code == 400
        assert response.json["error"] == message
    assert test_client.get(PATH, headers=headers).json["data"]["imported"] == 0


def test_only_external_transfers_change_contributions():
    assert classify("DIRECT DEPOSIT JPMorgan Chase", 100) == "Deposit"
    assert classify("Electronic Funds Transfer Paid", -100) == "Withdrawal"
    assert classify("REDEMPTION FROM CORE ACCOUNT (SPAXX)", 100) == "Core transfer"
    assert classify("DIVIDEND RECEIVED (SCHD)", 100) == "Dividend"
    assert classify("REINVESTMENT (SCHD)", -100) == "Reinvestment"
    assert classify("UNKNOWN CREDIT", 100) == "Other"


def test_overlapping_exports_enrich_cost_basis_without_duplicating_a_trade(test_client, headers):
    test_client.post(PATH + "/import", headers=headers, json={"csv": HEADER + BUY})
    csv = HEADER.strip() + ",Cost Basis ($)\n" + BUY.strip().replace("2.50", "2.500") + ",1002.25"
    response = test_client.post(PATH + "/import", headers=headers, json={"csv": csv})
    assert response.json == {"message": "Added 0 Fidelity rows."}
    assert test_client.get(PATH, headers=headers).json["data"]["activity"][0]["cost_basis"] == "1002.25"


def test_refresh_caches_only_market_data_and_account_reads_are_offline(test_client, headers, mocker):
    from datetime import timedelta

    from domain import refresh_investment_prices

    mocker.patch("constants.TIINGO_API_KEY", "test-token")
    get = mocker.patch("requests.get")
    today = datetime.now(UTC).date()
    get.return_value.json.return_value = [
        {"date": "2025-01-02T00:00:00.000Z", "close": 405.25, "adjClose": 200, "splitFactor": 1, "divCash": 1.50},
        {"date": today.isoformat(), "close": 210, "splitFactor": 2},
    ]
    refresh_investment_prices()
    refresh_investment_prices()
    data = test_client.get(PATH, headers=headers).json["data"]
    assert data["prices"] == {
        "VOO": [
            {"date": "2025-01-02", "close": 405.25, "split_factor": 1},
            {"date": today.isoformat(), "close": 210, "split_factor": 2},
        ]
    }
    assert len(data["activity"]) == 1
    get.assert_called_once_with(
        "https://api.tiingo.com/tiingo/daily/VOO/prices",
        headers={"Authorization": "Token test-token"},
        params={"startDate": "2024-12-26", "endDate": today.isoformat()},
        timeout=(3, 8),
        allow_redirects=False,
    )
    older = HEADER + BUY.replace("01/02/2025", "01/02/2024")
    test_client.post(PATH + "/import", headers=headers, json={"csv": older})
    get.side_effect = TimeoutError()
    refresh_investment_prices()
    assert get.call_args.kwargs["params"]["startDate"] == (datetime(2024, 1, 2).date() - timedelta(days=7)).isoformat()
    assert test_client.get(PATH, headers=headers).json["data"]["prices"] == data["prices"]


def test_no_key_keeps_stripe_and_imports_available_without_requests(test_client, headers, mocker):
    from domain import refresh_investment_prices

    get = mocker.patch("requests.get")
    refresh_investment_prices()
    data = test_client.get(PATH, headers=headers).json["data"]
    assert data["pricing_enabled"] is False
    assert data["prices"] == {"VOO": []}
    get.assert_not_called()
