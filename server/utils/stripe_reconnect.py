"""Match only across connections the user has identified as the same account."""

from collections import Counter, defaultdict

from models.sql_models import BankAccount, PaymentMethod, Transaction
from utils.pg_bulk_ops import bulk_upsert_bank_accounts, bulk_upsert_transactions


def possible_match(account, previous):
    # Names and account types can change with the institution's data provider.
    # Even a matching last four is only a prompt, never authority to merge.
    return account["institution_name"].strip().casefold() == previous.institution_name.strip().casefold() and (
        not account.get("last4") or not previous.last4 or account["last4"] == previous.last4
    )


def connect_accounts(db, accounts):
    """Resolve the whole session before saving any of it. Recheck choices under lock."""
    methods = db.query(PaymentMethod).filter(PaymentMethod.external_id.isnot(None)).with_for_update().all()
    current = {pm.external_id: pm for pm in methods}
    historical = {key: pm for pm in methods for key in pm.aliases or []}
    submitted = {a["id"] for a in accounts}
    if len(submitted) != len(accounts):
        raise ValueError("Repeated account in session")
    previous = db.query(BankAccount).filter(BankAccount.id.in_(current)).all()
    choices = {}
    replacements = {}
    for account in accounts:
        account_id = account["id"]
        if account_id in current:
            continue
        if account_id in historical:
            # A relink can restore an earlier ID. Only promote it if the current ID
            # wasn't returned and the session unambiguously restored one connection.
            pm = historical[account_id]
            if account.get("status") == "active" and pm.external_id not in submitted:
                if pm.external_id in replacements:
                    raise ValueError("Multiple replacements for the same account")
                replacements[pm.external_id] = account_id
            continue
        candidates = {}
        for old in previous:
            if old.id in submitted or not possible_match(account, old):
                continue
            details = [current[old.id].name, old.subcategory or old.category, old.last4, old.status]
            candidates[old.id] = " · ".join(filter(None, details))
        decision = account.get("replaces")
        if decision == "new":
            continue
        if decision:
            if decision not in candidates or decision in replacements or account.get("status") != "active":
                raise ValueError("Account selection changed. Check your connections and try again.")
            replacements[decision] = account_id
        elif candidates and account.get("status") == "active":
            choices[account_id] = [{"id": key, "label": label} for key, label in candidates.items()]
    if choices:
        return choices

    for old_id, new_id in replacements.items():
        pm = current[old_id]
        pm.aliases = [key for key in pm.aliases or [] if key != new_id] + [old_id]
        pm.external_id = new_id
    db.flush()
    bulk_upsert_bank_accounts(db, accounts)
    return {}


def transaction_key(data):
    if not data.get("currency") or not data.get("transacted_at") or type(data.get("amount")) is not int:
        return None
    return data["transacted_at"], data["amount"], data["currency"]


def import_posted(db, account_id, transactions):
    # Lock against a concurrent reconnect or refresh before assigning one-to-one matches.
    methods = db.query(PaymentMethod).filter(PaymentMethod.external_id.isnot(None)).with_for_update().all()
    if any(account_id in (pm.aliases or []) for pm in methods):
        return
    previous = next((pm.aliases for pm in methods if pm.external_id == account_id), None)
    incoming = {t["id"] if isinstance(t, dict) else t.id: t for t in transactions}
    if previous:
        match_history(db, account_id, previous, incoming)
    bulk_upsert_transactions(db, list(incoming.values()), source="stripe_api")


def match_history(db, account_id, previous, incoming):
    """Consume each historical occurrence at most once per replacement, even across partial pages."""
    history = (
        db.query(Transaction)
        .filter(Transaction.source == "stripe_api", Transaction.source_data["account"].as_string().in_(previous))
        .order_by(Transaction.source_id)
    )
    available = defaultdict(list)
    counts = defaultdict(Counter)
    used = Counter()
    for row in history:
        key = transaction_key(row.source_data)
        aliases = row.stripe_aliases or {}
        counts[key][row.source_data["account"]] += 1
        for connection in aliases:
            counts[key][connection] += 1
        if account_id in aliases:
            incoming.pop(aliases[account_id], None)
            used[key] += 1
            continue
        # Prefer a previously seen ID over a fingerprint, including IDs from intermediate connections.
        known_id = next((i for i in [row.source_id, *aliases.values()] if i in incoming), None)
        if known_id:
            row.stripe_aliases = {**aliases, account_id: known_id}
            del incoming[known_id]
            used[key] += 1
        elif key:
            available[key].append(row)

    existing = {
        key
        for (key,) in db.query(Transaction.source_id).filter(
            Transaction.source == "stripe_api", Transaction.source_id.in_(incoming)
        )
    }
    for source_id in sorted(incoming.keys() - existing):
        data = incoming[source_id]
        key = transaction_key(data)
        matches = available.get(key)
        # Older, manually linked connections may each contain a copy of the same
        # charge. Never sum their counts when deciding how many new rows to skip.
        if matches and data.get("account") == account_id and used[key] < max(counts[key].values()):
            row = matches.pop()
            row.stripe_aliases = {**(row.stripe_aliases or {}), account_id: source_id}
            used[key] += 1
            del incoming[source_id]
