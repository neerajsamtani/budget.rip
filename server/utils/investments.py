"""Fidelity cash signs follow the brokerage statement (money received is positive)."""

import csv
import re
from collections import defaultdict, deque
from datetime import datetime
from decimal import Decimal, InvalidOperation
from io import StringIO

from resources.schemas.investments import Activity


def classify(action: str, cents: int):
    action = action.upper()
    if action.startswith(
        (
            "DIRECT DEPOSIT",
            "DIRECT DEBIT",
            "ELECTRONIC FUNDS TRANSFER",
            "WIRE TRANSFER",
            "CASH CONTRIBUTION",
            "EMPLOYEE CONTRIBUTION",
            "EMPLOYER CONTRIBUTION",
        )
    ):
        return "Deposit" if cents > 0 else "Withdrawal"
    for prefix, kind in (
        ("PURCHASE INTO CORE ACCOUNT", "Core transfer"),
        ("REDEMPTION FROM CORE ACCOUNT", "Core transfer"),
        ("YOU BOUGHT", "Buy"),
        ("YOU SOLD", "Sell"),
        ("REINVESTMENT", "Reinvestment"),
        ("DIVIDEND RECEIVED", "Dividend"),
        ("INTEREST EARNED", "Dividend"),
        ("FEE CHARGED", "Fee"),
    ):
        if action.startswith(prefix):
            return kind
    return "Other"


def activity(day, description, cents, symbol="", quantity=None, price=None, cost_basis=None, source="Stripe"):
    if not symbol:
        symbol = next((s for s in re.findall(r"\(([A-Z][A-Z0-9.-]{0,9})\)", description) if s not in {"CASH", "MARGIN"}), "")
    return Activity(
        date=day,
        description=description,
        amount_minor=cents,
        symbol=symbol,
        kind=classify(description, cents),
        quantity=quantity,
        price=price,
        cost_basis=cost_basis,
        source=source,
    )


def number(value):
    if not value or value in {"--", "N/A"}:
        return None
    clean = value.replace(",", "").replace("$", "").strip()
    if not re.fullmatch(r"[+-]?(?:\d{1,14}(?:\.\d{0,12})?|\.\d{1,12})", clean):
        raise ValueError
    return Decimal(clean)


def parse_fidelity(contents: str, last4: str) -> list[Activity]:
    reader = csv.reader(StringIO(contents.lstrip("\ufeff")), strict=True)
    header = next((row for row in reader if row and row[0].strip().lower() == "run date"), [])
    keys = [key.strip().lower() for key in header]
    if not {"action", "amount ($)", "symbol"}.issubset(keys):
        raise ValueError("Choose a Fidelity Activity & Orders CSV with Run Date, Action, Symbol and Amount ($).")
    rows = []
    accounts = set()
    for values in reader:
        if not any(v.strip() for v in values):
            continue
        if values[0].strip().lower().startswith(("the data and information", "date downloaded", "brokerage services")):
            break
        if len(values) != len(keys):
            raise ValueError(f"Unexpected column count on CSV line {reader.line_num}.")
        row = dict(zip(keys, (v.strip() for v in values)))
        account = row.get("account number", "").strip('="')
        if account:
            accounts.add(account)
            if len(accounts) > 1 or not account.endswith(last4):
                raise ValueError("Export only the selected Fidelity account. Check the last four digits.")
        if row.get("currency", "").upper() not in {"", "USD"}:
            raise ValueError("Only USD activity is supported.")
        try:
            day = datetime.strptime(row["run date"], "%m/%d/%Y").date().isoformat()
            amount = number(row["amount ($)"])
            if amount is None or abs(amount) >= 10**12 or amount * 100 != int(amount * 100) or not row["action"]:
                raise ValueError
            qty = number(row.get("quantity"))
            price = number(row.get("price ($)"))
            basis = number(row.get("cost basis ($)", row.get("cost basis")))
            rows.append(
                activity(
                    day,
                    row["action"],
                    int(amount * 100),
                    row["symbol"].upper(),
                    format(qty, "f") if qty is not None else None,
                    format(price, "f") if price is not None else None,
                    format(basis, "f") if basis is not None else None,
                    source="Fidelity",
                )
            )
        except (KeyError, InvalidOperation, ValueError):
            raise ValueError(f"Check the date, action and numeric fields on CSV line {reader.line_num}.") from None
    if not rows:
        raise ValueError("The export contains no activity.")
    return rows


def merge_import(previous, new):
    # A broker can fill two identical lots. Keep the largest count seen in any one export.
    def key(row):
        return row.date, row.kind, row.symbol, row.amount_minor, row.description, number(row.quantity), number(row.price)

    available = defaultdict(deque)
    for index, row in enumerate(previous):
        available[key(row)].append(index)
    result = previous.copy()
    for row in new:
        matches = available[key(row)]
        if not matches:
            result.append(row)
        else:
            index = matches.popleft()
            if row.cost_basis is not None:
                result[index] = row
    return result


def reconcile(stripe, imported):
    # Match one-to-one, keeping trade details from Fidelity. Never collapse two Stripe fills.
    unmatched = defaultdict(deque)

    def key(row):
        return row.date, row.kind, row.amount_minor, row.symbol

    for row in stripe:
        unmatched[key(row)].append(row)
    result = []
    for row in imported:
        matches = unmatched[key(row)]
        if matches:
            matches.popleft()
            row = row.model_copy(update={"source": "Both"})
        result.append(row)
    result.extend(row for matches in unmatched.values() for row in matches)
    return sorted(result, key=lambda r: r.date, reverse=True)


def traded_symbols(rows):
    """SPAXX is part of core cash. Send only plausible US tickers to the quote provider."""
    starts = {}
    for row in rows:
        if row.kind not in {"Buy", "Sell", "Reinvestment"} or row.symbol == "SPAXX":
            continue
        if re.fullmatch(r"[A-Z]{1,6}(?:[.-][A-Z]{1,3})?", row.symbol):
            starts[row.symbol] = min(starts.get(row.symbol, row.date), row.date)
    return starts
