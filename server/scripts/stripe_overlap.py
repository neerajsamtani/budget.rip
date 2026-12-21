"""Read-only candidate report. Run from server with python -m scripts.stripe_overlap."""

from collections import Counter, defaultdict
from itertools import combinations

from sqlalchemy import text

from models.database import SessionLocal
from models.sql_models import BankAccount, EventLineItem, LineItem, PaymentMethod, Transaction
from utils.stripe_reconnect import possible_match, transaction_key


def report(db):
    accounts = (
        db.query(BankAccount.id, BankAccount.institution_name, BankAccount.last4)
        .order_by(BankAccount.created_at, BankAccount.id)
        .all()
    )
    owners = {
        key: pm.id
        for pm in db.query(PaymentMethod).filter(PaymentMethod.external_id.isnot(None))
        for key in [pm.external_id, *(pm.aliases or [])]
    }
    counts = defaultdict(Counter)
    filed = defaultdict(set)
    excluded = defaultdict(set)
    rows = (
        db.query(Transaction.id, Transaction.source_data, EventLineItem.exclude_from_total)
        .outerjoin(LineItem, LineItem.transaction_id == Transaction.id)
        .outerjoin(EventLineItem, EventLineItem.line_item_id == LineItem.id)
        .filter(Transaction.source == "stripe_api")
    )
    for row_id, data, exclusion in rows:
        source = data.get("account")
        key = transaction_key(data)
        if key and row_id not in filed[source]:
            counts[source][key] += 1
        if exclusion is not None:
            filed[source].add(row_id)
        if exclusion:
            excluded[source].add(row_id)

    for (i, first), (j, second) in combinations(enumerate(accounts, 1), 2):
        if not possible_match({"institution_name": first.institution_name, "last4": first.last4}, second):
            continue
        overlap = (counts[first.id] & counts[second.id]).total()
        linked = first.id in owners and owners[first.id] == owners.get(second.id)
        yield (
            f"Accounts {i} and {j}: already linked={linked}, possible overlaps={overlap}, "
            f"filed={len(filed[first.id])}/{len(filed[second.id])}, "
            f"excluded={len(excluded[first.id])}/{len(excluded[second.id])}"
        )


if __name__ == "__main__":
    with SessionLocal() as db:
        db.execute(text("SET TRANSACTION READ ONLY"))
        print("\n".join(report(db)) or "No candidate pairs.")
