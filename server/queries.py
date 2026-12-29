from datetime import UTC, date, datetime, time
from typing import Any, Dict, List, Optional

from sqlalchemy import String, and_, cast, func, or_
from sqlalchemy.orm import joinedload, subqueryload

from serializers import serialize_datetime, serialize_event, serialize_line_item, serialize_transaction_source, serialize_user


def get_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    from models.database import SessionLocal
    from models.sql_models import User

    with SessionLocal.begin() as db:
        user = db.query(User).filter(User.email == email).first()
        if not user:
            return None
        return {
            "id": user.id,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "email": user.email,
            "password_hash": user.password_hash,
        }


def get_all_line_items(
    ids: Optional[List[str]] = None,
    payment_method: Optional[str] = None,
    only_unreviewed: bool = False,
    limit: Optional[int] = None,
    offset: int = 0,
    event_id: Optional[str] = None,
    suggestion_user_id: Optional[str] = None,
    search: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> List[Dict[str, Any]]:
    """Get line items from PostgreSQL. Search matches description, person or amount; dates are inclusive UTC days."""
    from models.database import SessionLocal
    from models.sql_models import EventLineItem, LineItem, PaymentMethod, Transaction

    with SessionLocal.begin() as db:
        event_id_col = func.min(EventLineItem.event_id).label("event_id")
        query = (
            db.query(
                LineItem.id,
                LineItem.transaction_id,
                LineItem.date,
                LineItem.payment_method_id,
                PaymentMethod.name.label("payment_method"),
                LineItem.description,
                LineItem.amount,
                LineItem.responsible_party,
                LineItem.notes,
                Transaction.source.label("transaction_source"),
                event_id_col,
            )
            .join(PaymentMethod, LineItem.payment_method_id == PaymentMethod.id)
            .join(Transaction, LineItem.transaction_id == Transaction.id)
            .outerjoin(EventLineItem, EventLineItem.line_item_id == LineItem.id)
        )

        if ids is not None:
            query = query.filter(LineItem.id.in_(ids))
        if payment_method and payment_method != "All":
            query = query.filter(PaymentMethod.name == payment_method)
        if event_id:
            query = query.filter(EventLineItem.event_id == event_id)
        if only_unreviewed:
            query = query.filter(EventLineItem.event_id.is_(None))
        if search:
            escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            pattern = f"%{escaped}%"
            query = query.filter(
                or_(
                    LineItem.description.ilike(pattern, escape="\\"),
                    LineItem.responsible_party.ilike(pattern, escape="\\"),
                    cast(func.abs(LineItem.amount), String).like(pattern, escape="\\"),
                )
            )
        if start_date:
            query = query.filter(LineItem.date >= datetime.combine(start_date, time(), UTC))
        if end_date:
            query = query.filter(LineItem.date <= datetime.combine(end_date, time.max, UTC))

        query = query.group_by(
            LineItem.id,
            LineItem.transaction_id,
            LineItem.date,
            LineItem.payment_method_id,
            PaymentMethod.name,
            LineItem.description,
            LineItem.amount,
            LineItem.responsible_party,
            LineItem.notes,
            Transaction.source,
        )
        query = query.order_by(func.date(LineItem.date).desc(), LineItem.description.asc(), LineItem.id.asc())

        if offset:
            query = query.offset(offset)
        if limit is not None:
            query = query.limit(limit)

        line_items = [
            {
                "id": row.id,
                "transaction_id": row.transaction_id,
                "date": serialize_datetime(row.date),
                "payment_method_id": row.payment_method_id,
                "payment_method": row.payment_method or "Unknown",
                "source": row.transaction_source or "unknown",
                "source_label": serialize_transaction_source(row.transaction_source),
                "description": row.description or "",
                "amount": float(row.amount or 0.0),
                "responsible_party": row.responsible_party,
                "notes": row.notes,
                "is_manual": row.transaction_source == "manual",
                **({"event_id": row.event_id} if row.event_id else {}),
            }
            for row in query.all()
        ]

        if suggestion_user_id and line_items:
            from models.sql_models import Category, EventHint, EventSuggestion

            suggestions = (
                db.query(
                    EventSuggestion.id,
                    EventSuggestion.line_item_id,
                    EventSuggestion.suggested_name,
                    Category.id.label("category_id"),
                    EventSuggestion.source,
                    EventSuggestion.source_metadata,
                    Category.name.label("category"),
                    EventHint.name.label("matched_hint_name"),
                    EventHint.id.label("hint_id"),
                    EventHint.is_active,
                    EventHint.prefill_category_id,
                )
                # Outer join so a suggestion whose category was deleted stays visible and can be corrected.
                .outerjoin(
                    Category,
                    and_(EventSuggestion.category_id == Category.id, Category.user_id == suggestion_user_id),
                )
                .outerjoin(
                    EventHint,
                    and_(EventSuggestion.event_hint_id == EventHint.id, EventHint.user_id == suggestion_user_id),
                )
                .filter(
                    EventSuggestion.user_id == suggestion_user_id,
                    EventSuggestion.rejected_at.is_(None),
                    EventSuggestion.line_item_id.in_([item["id"] for item in line_items]),
                )
                .all()
            )
            suggestions_by_line_item = {
                row.line_item_id: {
                    "id": row.id,
                    "name": row.suggested_name,
                    "category_id": row.category_id,
                    "category": row.category,
                    "matched_hint_name": row.matched_hint_name,
                    # Suggestions survive rule edits. Only group those still backed by an active rule for this category.
                    "active_hint_id": row.hint_id if row.is_active and row.prefill_category_id == row.category_id else None,
                    "source": row.source,
                    "source_metadata": row.source_metadata,
                }
                for row in suggestions
            }
            for line_item in line_items:
                line_item["event_suggestion"] = suggestions_by_line_item.get(line_item["id"])

        return line_items


def get_line_item_by_id(id: str) -> Optional[Dict[str, Any]]:
    """Get line item from PostgreSQL by ID"""
    from models.database import SessionLocal
    from models.sql_models import LineItem

    with SessionLocal.begin() as db:
        query = db.query(LineItem).options(
            joinedload(LineItem.payment_method),
            joinedload(LineItem.events),
            joinedload(LineItem.transaction),
        )
        line_item = query.filter(LineItem.id == id).first()
        return serialize_line_item(line_item) if line_item else None


def get_user_by_id(id: str) -> Optional[Dict[str, Any]]:
    """Get user from PostgreSQL by ID"""
    from models.database import SessionLocal
    from models.sql_models import User

    with SessionLocal.begin() as db:
        query = db.query(User)
        user = query.filter(User.id == id).first()
        return serialize_user(user) if user else None


def get_all_events(
    filters: Optional[Dict[str, Any]],
    limit: Optional[int] = None,
    offset: int = 0,
) -> List[Dict[str, Any]]:
    """Get events from PostgreSQL"""
    from datetime import UTC, datetime

    from models.database import SessionLocal
    from models.sql_models import Category, Event, EventLineItem, EventTag, LineItem, Tag

    with SessionLocal.begin() as db:
        query = db.query(
            Event.id,
            Event.date,
            Event.description,
            Category.name.label("category"),
        ).join(Category, Event.category_id == Category.id)

        if filters and "date" in filters:
            date_filter = filters["date"]
            if isinstance(date_filter, dict):
                if "$gte" in date_filter:
                    query = query.filter(Event.date >= datetime.fromtimestamp(date_filter["$gte"], UTC))
                if "$lte" in date_filter:
                    query = query.filter(Event.date <= datetime.fromtimestamp(date_filter["$lte"], UTC))

        query = query.order_by(Event.date.desc())
        if offset:
            query = query.offset(offset)
        if limit is not None:
            query = query.limit(limit)

        events = query.all()
        event_ids = [event.id for event in events]
        if not event_ids:
            return []

        amount_rows = (
            db.query(
                EventLineItem.event_id,
                func.sum(LineItem.amount).label("total_amount"),
            )
            .join(LineItem, EventLineItem.line_item_id == LineItem.id)
            .filter(EventLineItem.event_id.in_(event_ids))
            .filter(EventLineItem.exclude_from_total.is_(False))
            .group_by(EventLineItem.event_id)
            .all()
        )
        amounts = {row.event_id: float(row.total_amount) for row in amount_rows}

        line_item_rows = (
            db.query(EventLineItem.event_id, EventLineItem.line_item_id, EventLineItem.exclude_from_total)
            .filter(EventLineItem.event_id.in_(event_ids))
            .order_by(EventLineItem.created_at.asc(), EventLineItem.line_item_id.asc())
            .all()
        )
        line_items_by_event: Dict[str, List[str]] = {event_id: [] for event_id in event_ids}
        excluded = {event_id: [] for event_id in event_ids}
        for row in line_item_rows:
            if row.exclude_from_total:
                excluded[row.event_id].append(row.line_item_id)
            line_items_by_event[row.event_id].append(row.line_item_id)

        tag_rows = (
            db.query(EventTag.event_id, Tag.name)
            .join(Tag, EventTag.tag_id == Tag.id)
            .filter(EventTag.event_id.in_(event_ids))
            .order_by(Tag.name.asc())
            .all()
        )
        tags_by_event: Dict[str, List[str]] = {event_id: [] for event_id in event_ids}
        for row in tag_rows:
            tags_by_event[row.event_id].append(row.name)

        return [
            {
                "id": event.id,
                "date": serialize_datetime(event.date),
                "name": event.description or "",
                "category": event.category or "Unknown",
                "amount": amounts.get(event.id, 0.0),
                "line_items": line_items_by_event[event.id],
                "tags": tags_by_event[event.id],
                "excluded_line_items": excluded[event.id],
            }
            for event in events
        ]


def get_line_items_for_event(event_id: str) -> Optional[List[Dict[str, Any]]]:
    """Get line items for an event without loading the full event graph."""
    from models.database import SessionLocal
    from models.sql_models import Event

    with SessionLocal.begin() as db:
        event_exists = db.query(Event.id).filter(Event.id == event_id).first()
        if not event_exists:
            return None

    return get_all_line_items(event_id=event_id)


def get_event_by_id(id: str) -> Optional[Dict[str, Any]]:
    """Get event from PostgreSQL by ID"""
    from models.database import SessionLocal
    from models.sql_models import Event, LineItem

    with SessionLocal.begin() as db:
        query = db.query(Event).options(
            joinedload(Event.category),
            subqueryload(Event.line_items).joinedload(LineItem.payment_method),
            subqueryload(Event.tags),
        )

        event = query.filter(Event.id == id).first()
        return serialize_event(event) if event else None


def get_transactions(source: str, source_ids: Optional[List[str]] = None) -> List[Dict[str, Any]]:
    """Get raw transactions from PostgreSQL by source (venmo_api, splitwise_api, stripe_api, manual), optionally only some"""
    from models.database import SessionLocal
    from models.sql_models import Transaction

    with SessionLocal.begin() as db:
        query = db.query(Transaction).filter(Transaction.source == source)

        if source_ids is not None:
            query = query.filter(Transaction.source_id.in_(source_ids))

        query = query.order_by(Transaction.transaction_date.desc())
        transactions = query.all()

        return [
            {
                "source_id": txn.source_id,
                **txn.source_data,
            }
            for txn in transactions
        ]


def get_all_bank_accounts(
    filters: Optional[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Get bank accounts from PostgreSQL"""
    from models.database import SessionLocal
    from models.sql_models import BankAccount

    with SessionLocal.begin() as db:
        query = db.query(BankAccount)

        if filters and "status" in filters:
            query = query.filter(BankAccount.status == filters["status"])

        accounts = query.all()
        return [
            {
                "id": acc.id,
                "institution_name": acc.institution_name,
                "display_name": acc.display_name,
                "last4": acc.last4,
                "status": acc.status,
                "can_relink": acc.can_relink,
                "currency": acc.currency,
                "latest_balance": float(acc.latest_balance) if acc.latest_balance is not None else None,
                "balance_as_of": acc.balance_as_of,
            }
            for acc in accounts
        ]


def get_payment_method_by_id(payment_method_id: str) -> Optional[Dict[str, Any]]:
    """Get payment method by ID"""
    from models.database import SessionLocal
    from models.sql_models import PaymentMethod

    with SessionLocal.begin() as db:
        pm = db.query(PaymentMethod).filter(PaymentMethod.id == payment_method_id).first()
        if not pm:
            return None
        return {
            "id": pm.id,
            "name": pm.name,
            "type": pm.type,
            "is_active": pm.is_active,
        }


def get_net_worth_history(start: date, end: date) -> dict:
    from datetime import timedelta

    from models.database import SessionLocal
    from models.sql_models import BankAccount
    from models.sql_models import BankAccountBalance as Balance

    with SessionLocal() as db:
        ids = [row.id for row in db.query(BankAccount.id).filter_by(status="active")]
        result: dict = {"account_count": len(ids), "unsupported_currency": False, "points": []}
        if not ids:
            return result

        # The primary key gives at most one USD observation per account per UTC day.
        daily = (
            db.query(
                Balance.balance_date,
                func.count(),
                func.sum(Balance.amount_minor).filter(Balance.currency == "usd"),
                func.count().filter(Balance.currency != "usd"),
            )
            .filter(Balance.account_id.in_(ids))
            .group_by(Balance.balance_date)
        )
        # Seed from before the range so zooming into a gap doesn't change its value.
        previous = (
            daily.filter(Balance.balance_date < start)
            .having(func.count() == len(ids), func.count().filter(Balance.currency != "usd") == 0)
            .order_by(Balance.balance_date.desc())
            .first()
        )
        source_date = previous[0].isoformat() if previous else None
        total = int(previous[2]) if previous else None
        totals = {}
        unsupported = set()
        for day, count, amount, non_usd_count in daily.filter(Balance.balance_date.between(start, end)):
            if non_usd_count:
                unsupported.add(day)
            elif count == len(ids):
                totals[day] = int(amount)

        result["unsupported_currency"] = bool(unsupported)
        for offset in range((end - start).days + 1):
            day = start + timedelta(days=offset)
            if day in totals:
                source_date, total = day.isoformat(), totals[day]
            result["points"].append(
                {
                    "date": day.isoformat(),
                    "total_minor": None if day in unsupported else total,
                    "source_date": None if day in unsupported else source_date,
                }
            )
        return result


def investment_activity(db, account_id):
    from models.sql_models import FidelityImport, Transaction
    from resources.schemas.investments import Activity
    from utils.investments import activity, reconcile

    transactions = (
        db.query(Transaction.transaction_date, Transaction.source_data)
        .filter(Transaction.source == "stripe_api", Transaction.source_data["account"].as_string() == account_id)
        .order_by(Transaction.transaction_date, Transaction.id)
    )
    stripe = []
    for day, raw in transactions:
        if raw.get("status") != "posted":
            continue
        if raw.get("currency", "usd") != "usd":
            raise ValueError("Only USD transactions are supported.")
        if day.tzinfo:
            day = day.astimezone(UTC)
        stripe.append(activity(day.date().isoformat(), raw["description"], raw["amount"]))
    saved = db.get(FidelityImport, account_id)
    imported = [Activity(**row) for row in saved.activity] if saved else []
    return reconcile(stripe, imported), len(imported)


def investment_history(db, account_id):
    from datetime import timedelta

    from constants import SANDBOX, TIINGO_API_KEY
    from models.sql_models import BankAccountBalance, SecurityPrice
    from utils.investments import traded_symbols

    balances = db.query(BankAccountBalance).filter_by(account_id=account_id).order_by(BankAccountBalance.balance_date).all()
    if any(b.currency != "usd" for b in balances):
        raise ValueError("Only USD balances are supported.")
    activity, imported = investment_activity(db, account_id)
    starts = traded_symbols(activity)
    prices = {symbol: [] for symbol in starts}
    if starts:
        quotes = (
            db.query(SecurityPrice)
            .filter(
                SecurityPrice.symbol.in_(starts),
                SecurityPrice.price_date >= date.fromisoformat(min(starts.values())) - timedelta(days=7),
            )
            .order_by(SecurityPrice.price_date)
        )
        for quote in quotes:
            prices[quote.symbol].append(
                {"date": quote.price_date.isoformat(), "close": float(quote.close), "split_factor": float(quote.split_factor)}
            )
    return {
        "pricing_enabled": SANDBOX or bool(TIINGO_API_KEY),
        "prices": prices,
        "balances": [{"date": b.balance_date.isoformat(), "value": b.amount_minor} for b in balances],
        "activity": activity,
        "imported": imported,
    }


def price_refresh_ranges(db, today):
    from datetime import timedelta

    from models.sql_models import BankAccount, Security, SecurityPrice
    from utils.investments import traded_symbols

    accounts = db.query(BankAccount.id).filter(
        BankAccount.status == "active", BankAccount.institution_name.ilike("%fidelity%")
    )
    starts = {}
    for (account_id,) in accounts:
        try:
            activity, _ = investment_activity(db, account_id)
        except ValueError:
            continue
        for symbol, first in traded_symbols(activity).items():
            start = date.fromisoformat(first) - timedelta(days=7)
            starts[symbol] = min(starts.get(symbol, start), start)

    # Older CSV imports extend coverage backwards. Recheck a week for late corrections.
    for symbol, earliest, latest in (
        db.query(Security.symbol, Security.history_start, func.max(SecurityPrice.price_date))
        .join(SecurityPrice)
        .group_by(Security.symbol, Security.history_start)
    ):
        if symbol in starts and earliest <= starts[symbol]:
            if latest >= today:
                del starts[symbol]
            else:
                starts[symbol] = max(earliest, latest - timedelta(days=7))
    return starts
