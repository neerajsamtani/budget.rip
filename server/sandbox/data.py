"""Deterministic fake provider payloads, shaped like the real Venmo, Splitwise and Stripe responses.

Dates are relative to today so the review list and graphs always show recent activity; ids and amounts
are fixed so a re-run produces the same records.
"""

import random
from datetime import UTC, datetime, timedelta

from constants import USER_FIRST_NAME

HISTORY_DAYS = 90
# Transactions newer than this stay unreviewed so the review page has work in it
REVIEW_WINDOW_DAYS = 21

BANK_ACCOUNTS = [
    {
        "id": "fca_sandbox_checking",
        "object": "financial_connections.account",
        "category": "cash",
        "institution_name": "Sandbox Bank",
        "display_name": "Sandbox Checking",
        "last4": "1111",
        "status": "active",
    },
    {
        "id": "fca_sandbox_credit",
        "object": "financial_connections.account",
        "category": "credit",
        "institution_name": "Sandbox Bank",
        "display_name": "Sandbox Credit Card",
        "last4": "2222",
        "status": "active",
    },
    {
        "id": "fca_sandbox_fidelity",
        "object": "financial_connections.account",
        "category": "investment",
        "institution_name": "Fidelity Investments",
        "display_name": "Individual",
        "last4": "3333",
        "status": "active",
    },
]
BALANCES_IN_CENTS = {"fca_sandbox_fidelity": 1_200_000, "fca_sandbox_checking": 482_315, "fca_sandbox_credit": -64_210}

# (description, merchant, account, every_n_days, first_day_ago, cents range, personal_finance labels, event name, category)
# Positive cents are money in. Labels of None mean Stripe gave no confident classification.
_STRIPE_SCHEDULE = [
    (
        "BLUE BOTTLE COFFEE #12",
        "Blue Bottle Coffee",
        "fca_sandbox_credit",
        3,
        1,
        (450, 900),
        ("food_and_drink", "coffee"),
        "Coffee",
        "Dining",
    ),
    (
        "TRADER JOE'S #552",
        "Trader Joe's",
        "fca_sandbox_credit",
        7,
        2,
        (4_500, 11_000),
        ("food_and_drink", "groceries"),
        "Groceries",
        "Groceries",
    ),
    (
        "UBER *TRIP",
        "Uber",
        "fca_sandbox_credit",
        5,
        3,
        (1_200, 3_800),
        ("transportation", "taxis_and_rideshares"),
        "Uber",
        "Transit",
    ),
    (
        "AMAZON MKTPLACE PMTS",
        "Amazon",
        "fca_sandbox_credit",
        11,
        4,
        (1_500, 9_000),
        ("general_merchandise", "online_marketplaces"),
        "Amazon",
        "Shopping",
    ),
    # Paid on the same days as Alex's Venmo "dinner split", for twice the amount, so a charge and its payback can be matched
    (
        "NOPA SAN FRANCISCO",
        "Nopa",
        "fca_sandbox_credit",
        12,
        6,
        (6_450, 6_450),
        ("food_and_drink", "restaurants"),
        "Dinner with Alex",
        "Dining",
    ),
    ("SPOTIFY USA", "Spotify", "fca_sandbox_credit", 30, 5, (1_199, 1_199), None, "Spotify", "Subscription"),
    (
        "PG&E WEB ONLINE PAYMENT",
        "PG&E",
        "fca_sandbox_checking",
        30,
        8,
        (6_000, 14_000),
        ("rent_and_utilities", "gas_and_electricity"),
        "Utilities",
        "Rent",
    ),
    (
        "SANDBOX APTS RENT",
        "Sandbox Apartments",
        "fca_sandbox_checking",
        30,
        10,
        (285_000, 285_000),
        ("rent_and_utilities", "rent"),
        "Rent",
        "Rent",
    ),
    ("ACME CORP PAYROLL", "Acme Corp", "fca_sandbox_checking", 14, 6, (-412_500, -412_500), None, "Paycheck", "Income"),
    (
        "ALASKA AIR 0271234",
        "Alaska Airlines",
        "fca_sandbox_credit",
        1_000,
        45,
        (32_000, 32_000),
        ("travel", "flights"),
        "Flight to Seattle",
        "Travel",
    ),
]

# (note, friend, Venmo payment_type, user pays?, every_n_days, first_day_ago, dollars, event name, category)
_VENMO_SCHEDULE = [
    ("🍕 pizza night", "Priya", "pay", True, 9, 2, 18.50, "Pizza night", "Dining"),
    ("concert tickets", "Marcus", "charge", True, 40, 12, 65.00, "Concert", "Entertainment"),
    ("dinner split", "Alex", "pay", False, 12, 6, 32.25, "Dinner with Alex", "Dining"),
]

# (description, friend, every_n_days, first_day_ago, cost, user paid?, event name, category)
_SPLITWISE_SCHEDULE = [
    ("Costco run", "Priya", 20, 4, 120.00, True, "Costco", "Groceries"),
    ("Tahoe cabin", "Marcus", 1_000, 50, 640.00, False, "Tahoe trip", "Travel"),
    ("Internet bill", "Priya", 30, 15, 70.00, True, "Internet", "Rent"),
]


def _days_ago(start: int, every: int):
    return range(start, HISTORY_DAYS, every)


def _build():
    rng = random.Random(42)
    today = datetime.now(UTC).replace(hour=17, minute=0, second=0, microsecond=0)
    stripe_transactions, venmo_transactions, splitwise_expenses = [], [], []
    events = {}  # source_id -> (event name, category) for transactions old enough to be reviewed

    for description, merchant, account, every, start, (low, high), labels, name, category in _STRIPE_SCHEDULE:
        for days_ago in _days_ago(start, every):
            source_id = f"fctxn_sandbox_{len(stripe_transactions):04d}"
            transacted_at = int((today - timedelta(days=days_ago)).timestamp())
            stripe_transactions.append(
                {
                    "id": source_id,
                    "object": "financial_connections.transaction",
                    "account": account,
                    "amount": -rng.randint(low, high),
                    "currency": "usd",
                    "description": description,
                    "livemode": False,
                    "status": "posted",
                    "transacted_at": transacted_at,
                    "updated": transacted_at,
                    "enrichments": {"merchant": {"name": merchant, "confidence_level": "high"}},
                    "classifications": [
                        {
                            "type": "personal_finance",
                            "personal_finance": {
                                "primary_label": labels[0],
                                "detailed_label": labels[1],
                                "confidence_level": "high",
                            },
                        }
                    ]
                    if labels
                    else [],
                }
            )
            if days_ago > REVIEW_WINDOW_DAYS:
                events[source_id] = (name, category)

    for days, description, amount in [
        (60, "DIRECT DEPOSIT Sandbox Bank", 100_000),
        (59, "REDEMPTION FROM CORE ACCOUNT (SPAXX) (Cash)", 100_000),
        (59, "YOU BOUGHT INDEX FUND (VOO) (Cash)", -100_000),
        (30, "DIVIDEND RECEIVED INDEX FUND (VOO) (Cash)", 2_500),
    ]:
        stripe_transactions.append(
            {
                **stripe_transactions[0],
                "account": "fca_sandbox_fidelity",
                "id": f"fctxn_invest_{len(stripe_transactions)}",
                "description": description,
                "amount": amount,
                "transacted_at": int((today - timedelta(days=days)).timestamp()),
                "classifications": [],
                "enrichments": {},
            }
        )

    # A pending charge, which the real refresh skips until it posts
    stripe_transactions.append(
        {**stripe_transactions[0], "id": "fctxn_sandbox_pending", "status": "pending", "transacted_at": int(today.timestamp())}
    )

    for note, friend, payment_type, user_pays, every, start, amount, name, category in _VENMO_SCHEDULE:
        for days_ago in _days_ago(start, every):
            source_id = str(4_000_000_000 + len(venmo_transactions))
            user, other = (
                {"first_name": USER_FIRST_NAME, "username": "sandbox-user"},
                {"first_name": friend, "username": f"sandbox-{friend.lower()}"},
            )
            # "pay" is sent by the actor; "charge" is requested by the actor from the target
            actor, target = (user, other) if user_pays == (payment_type == "pay") else (other, user)
            venmo_transactions.append(
                {
                    "id": source_id,
                    "date_created": int((today - timedelta(days=days_ago)).timestamp()),
                    "payment_type": payment_type,
                    "amount": amount,
                    "note": note,
                    "actor": actor,
                    "target": target,
                }
            )
            if days_ago > REVIEW_WINDOW_DAYS:
                events[source_id] = (name, category)

    for description, friend, every, start, cost, user_paid, name, category in _SPLITWISE_SCHEDULE:
        for days_ago in _days_ago(start, every):
            source_id = 900_000 + len(splitwise_expenses)
            half = cost / 2
            splitwise_expenses.append(
                {
                    "id": source_id,
                    "deleted_at": None,
                    "date": (today - timedelta(days=days_ago)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "description": description,
                    "cost": f"{cost:.2f}",
                    "currency_code": "USD",
                    "users": [
                        {"first_name": USER_FIRST_NAME, "net_balance": f"{half if user_paid else -half:.2f}"},
                        {"first_name": friend, "net_balance": f"{-half if user_paid else half:.2f}"},
                    ],
                }
            )
            if days_ago > REVIEW_WINDOW_DAYS:
                events[str(source_id)] = (name, category)

    # An expense deleted in Splitwise, which the real refresh drops
    splitwise_expenses.append({**splitwise_expenses[0], "id": 900_999, "deleted_at": today.strftime("%Y-%m-%dT%H:%M:%SZ")})

    return stripe_transactions, venmo_transactions, splitwise_expenses, events


STRIPE_TRANSACTIONS, VENMO_TRANSACTIONS, SPLITWISE_EXPENSES, REVIEWED_EVENTS = _build()
REVIEWED_SOURCE_IDS = set(REVIEWED_EVENTS)
