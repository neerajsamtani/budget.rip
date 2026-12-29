"""Offline stand-ins for the Venmo, Splitwise and Stripe clients, serving sandbox/data.py.

Each fake implements only the calls the app makes, so the real refresh and normalization code runs unchanged.
"""

import json
import re
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from urllib.parse import parse_qs, urlparse

import stripe

from constants import USER_FIRST_NAME
from sandbox import data


def _namespace(payload):
    """Give a JSON payload the attribute access the provider SDKs' model objects have."""
    return json.loads(json.dumps(payload), object_hook=lambda fields: SimpleNamespace(**fields))


class _VenmoPage(list):
    def get_next_page(self):
        return _VenmoPage()


class FakeVenmoClient:
    def __init__(self):
        self.user = self

    def my_profile(self):
        return SimpleNamespace(id=1, username="sandbox-user")

    def get_user_transactions(self, user_id):
        return _VenmoPage(_namespace(data.VENMO_TRANSACTIONS))


class _SplitwiseUser:
    def __init__(self, user_id, first_name, last_name):
        self._id, self._first_name, self._last_name = user_id, first_name, last_name

    def getId(self):
        return self._id

    def getFirstName(self):
        return self._first_name

    def getLastName(self):
        return self._last_name

    def getEmail(self):
        return f"{self._first_name.lower()}@sandbox.invalid"


class FakeSplitwiseClient:
    FRIENDS = {2: "Priya", 3: "Marcus", 4: "Alex", 5: "Jordan", 6: "Sam"}

    def getCurrentUser(self):
        return _SplitwiseUser(1, USER_FIRST_NAME, "Sandbox")

    def getFriends(self):
        return [_SplitwiseUser(user_id, name, "Sandbox") for user_id, name in self.FRIENDS.items()]

    def getExpenses(self, limit, offset, dated_after):
        return _namespace(data.SPLITWISE_EXPENSES[offset : offset + limit])

    def createExpense(self, expense):
        """Store the expense like Splitwise would, so the next getExpenses returns it."""
        expense_id = 950_000 + len(data.SPLITWISE_EXPENSES)
        date = expense.getDate() or datetime.now(UTC).strftime("%Y-%m-%d")
        record = {
            "id": expense_id,
            "deleted_at": None,
            "date": date if "T" in date else f"{date}T17:00:00Z",
            "description": expense.getDescription(),
            "cost": expense.getCost(),
            "currency_code": expense.getCurrencyCode(),
            "users": [
                {
                    "first_name": USER_FIRST_NAME if user.getId() == 1 else self.FRIENDS[user.getId()],
                    "net_balance": f"{float(user.getPaidShare()) - float(user.getOwedShare()):.2f}",
                }
                for user in expense.getUsers()
            ],
        }
        data.SPLITWISE_EXPENSES.append(record)
        return _SplitwiseExpense(**vars(_namespace(record))), None


class _SplitwiseExpense(SimpleNamespace):
    """The created expense Splitwise returns: the same fields getExpenses has, plus the SDK's getters."""

    def getId(self):
        return self.id

    def getDescription(self):
        return self.description


class FakeStripeHTTPClient(stripe.HTTPClient):
    name = "sandbox"

    def request(self, method, url, headers, post_data=None, **kwargs):
        parsed = urlparse(url)
        body = self._respond(parsed.path, parse_qs(parsed.query))
        if body is None:
            message = f"Sandbox Stripe has no fake for {method.upper()} {parsed.path}"
            return json.dumps({"error": {"type": "invalid_request_error", "message": message}}), 404, {}
        return json.dumps(body), 200, {}

    def _respond(self, path, query):
        accounts = {account["id"]: account for account in data.BANK_ACCOUNTS}
        if path == "/v1/financial_connections/transactions":
            account_id = query["account"][0]
            transactions = [t for t in data.STRIPE_TRANSACTIONS if t["account"] == account_id]
            return {"object": "list", "url": path, "has_more": False, "data": transactions}
        match = re.fullmatch(r"/v1/financial_connections/accounts/([^/]+)(/inferred_balances|/subscribe)?", path)
        if not match or match[1] not in accounts:
            return None
        if match[2] == "/inferred_balances":
            account_id = match[1]
            today = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
            start = int(query.get("starting_after", ["day_-1"])[0].split("_")[-1]) + 1
            end = min(start + int(query["limit"][0]), 190)
            balances = []
            for days in range(start, end):
                if 42 <= days < 49 and account_id == "fca_sandbox_credit":
                    continue
                change = (
                    -(days // 14) * 35000 + (days % 14) * 950 if account_id == "fca_sandbox_checking" else days % 30 * 1500
                )
                if account_id == "fca_sandbox_fidelity":
                    change = -days * 250 - (100_000 if days > 60 else 0) + days % 7 * 475
                balances.append(
                    {
                        "id": f"day_{days}",
                        "object": "financial_connections.account_inferred_balance",
                        "as_of": int((today - timedelta(days=days)).timestamp()),
                        "current": {"usd": data.BALANCES_IN_CENTS[account_id] + change},
                    }
                )
            return {"object": "list", "url": path, "has_more": end < 190, "data": balances}
        return {**accounts[match[1]], "transaction_refresh": {"status": "succeeded"}}

    def close(self):
        pass


def fake_daily_prices(symbol, start, end):
    rows = []
    day = start
    while day <= end:
        if day.weekday() < 5:
            close = (510 if symbol == "VOO" else 30) + day.toordinal() % 10
            rows.append({"date": day.isoformat(), "close": close, "splitFactor": 1})
        day += timedelta(days=1)
    return rows
