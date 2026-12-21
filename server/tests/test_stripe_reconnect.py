import pytest

from models.database import SessionLocal
from models.sql_models import BankAccount, Event, LineItem, PaymentMethod, Transaction
from queries import get_all_bank_accounts
from resources.stripe import refresh_stripe, refresh_transactions, stripe_to_line_items
from utils.pg_event_operations import upsert_event
from utils.stripe_reconnect import connect_accounts, import_posted


def account(key, **fields):
    return (
        dict(
            id=key,
            institution_name="Example Bank",
            display_name="Savings",
            last4="0000",
            category="cash",
            subcategory="savings",
            status="active",
        )
        | fields
    )


def posted(key, connection="old", **fields):
    return (
        dict(
            id=key,
            account=connection,
            currency="usd",
            amount=-500,
            transacted_at=1234567890,
            description="Original",
            status="posted",
        )
        | fields
    )


def test_ambiguous_connections_require_an_explicit_choice_and_save_atomically(test_client, jwt_token):
    def submit(*accounts):
        return test_client.post("/api/create_accounts", json=list(accounts), headers={"Authorization": "Bearer " + jwt_token})

    assert submit(account("old"), account("other")).status_code == 201
    replacement = account("replacement", display_name="Renamed")
    unrelated = account("unrelated", last4="9999")
    response = submit(replacement, unrelated)
    assert response.status_code == 200
    assert {option["id"] for option in response.json["choices"]["replacement"]} == {"old", "other"}
    assert len(get_all_bank_accounts(None)) == 2
    assert submit(replacement | {"replaces": "invalid"}).status_code == 400
    for _ in range(2):
        assert submit(replacement | {"replaces": "old"}, unrelated).status_code == 201
    assert submit(account("separate", replaces="new")).status_code == 201
    with SessionLocal() as db:
        pm = db.query(PaymentMethod).filter_by(external_id="replacement").one()
        assert (pm.name, pm.aliases) == ("Savings", ["old"])
        assert db.query(BankAccount).count() == 5
        assert db.query(PaymentMethod).filter(PaymentMethod.external_id.isnot(None)).count() == 4
    assert {a["id"] for a in get_all_bank_accounts({"current": True})} == {"other", "replacement", "unrelated", "separate"}


def test_changed_descriptions_and_partial_refreshes_preserve_multiplicity_and_filing():
    with SessionLocal.begin() as db:
        connect_accounts(db, [account("old", status="inactive")])
        import_posted(db, "old", [posted("first"), posted("second")])
    stripe_to_line_items()
    with SessionLocal() as db:
        ids = [item.id for item in db.query(LineItem).all()]
    assert len(ids) == 2
    event_id = upsert_event(
        dict(date=1234567890, name="Filed", category="Dining", tags=["Example"], line_items=ids, excluded_line_items=ids[:1]),
        "user_id",
    )
    with SessionLocal.begin() as db:
        connect_accounts(db, [account("next", replaces="old")])
    repeated = [posted(key, "next", description="Changed") for key in ("a", "b", "c")]
    new = [
        posted("gap", "next", transacted_at=1234567891),
        posted("refund", "next", amount=500),
        posted("foreign", "next", currency="eur"),
        posted("uncertain", "next", currency=None),
    ]
    for batch in [repeated[:1], repeated[1:] + new, list(reversed(repeated + new))]:
        with SessionLocal.begin() as db:
            import_posted(db, "next", batch)
        stripe_to_line_items()
    with SessionLocal() as db:
        assert {t.source_id for t in db.query(Transaction)} == {
            "first",
            "second",
            "c",
            "gap",
            "refund",
            "foreign",
            "uncertain",
        }
        assert db.query(LineItem).count() == 7
        event = db.get(Event, event_id)
        assert event.total_amount == 5
        assert event.category.name == "Dining"
        assert [tag.name for tag in event.tags] == ["Example"]
        assert event.excluded_line_item_ids == ids[:1]
        assert {item.id for item in event.line_items} == set(ids)
        assert {item.description for item in event.line_items} == {"Original"}


@pytest.mark.parametrize("status", ["inactive", "disconnected"])
def test_only_current_active_accounts_fetch_transactions_and_balances(mocker, status):
    with SessionLocal.begin() as db:
        connect_accounts(db, [account("old")])
    with SessionLocal.begin() as db:
        connect_accounts(db, [account("next", replaces="old")])
    retrieve = mocker.patch(
        "resources.stripe.stripe.financial_connections.Account.retrieve", return_value=account("next", status=status)
    )
    fetch = mocker.patch(
        "resources.stripe.stripe.financial_connections.Transaction.list", return_value=mocker.Mock(data=[], has_more=False)
    )
    balances = mocker.patch("resources.stripe.refresh_account_balances")
    refresh_stripe()
    refresh_transactions("old")
    retrieve.assert_called_once_with("next")
    fetch.assert_not_called()
    balances.assert_not_called()
    retrieve.return_value = account("next")
    refresh_stripe()
    fetch.assert_called_once_with(account="next", limit=100)
    balances.assert_called_once_with(account_ids=["next"])


def test_multiple_reconnections_keep_all_ids_and_only_match_within_the_same_payment_method():
    with SessionLocal.begin() as db:
        connect_accounts(db, [account("old"), account("unrelated", last4="9999")])
        import_posted(db, "old", [posted("original")])
        import_posted(db, "unrelated", [posted("different", "unrelated")])
    for old, new in [("old", "second"), ("second", "third")]:
        with SessionLocal.begin() as db:
            connect_accounts(db, [account(new, replaces=old)])
            import_posted(db, new, [posted("same", new), posted("extra", new)])
    with SessionLocal() as db:
        assert db.query(PaymentMethod).filter_by(external_id="third").one().aliases == ["old", "second"]
        assert db.query(Transaction).count() == 3
        assert db.query(Transaction).filter_by(source_id="original").one().stripe_aliases == {
            "second": "extra",
            "third": "extra",
        }


def test_the_read_only_report_counts_pairs_once_and_preserves_manually_linked_copies():
    from scripts.stripe_overlap import report

    with SessionLocal.begin() as db:
        connect_accounts(db, [account("old"), account("other")])
        import_posted(db, "old", [posted("one")])
        import_posted(db, "other", [posted("two", "other")])
    with SessionLocal.begin() as db:
        assert list(report(db)) == ["Accounts 1 and 2: already linked=False, possible overlaps=1, filed=0/0, excluded=0/0"]
        assert not db.new and not db.dirty and not db.deleted
        old = db.query(PaymentMethod).filter_by(external_id="old").one()
        other = db.query(PaymentMethod).filter_by(external_id="other").one()
        other.external_id = None
        old.aliases = ["other"]
    with SessionLocal.begin() as db:
        connect_accounts(db, [account("next", replaces="old")])
        import_posted(db, "next", [posted("a", "next"), posted("b", "next")])
        assert {t.source_id for t in db.query(Transaction)} == {"one", "two", "b"}
