"""Materialize event prefills for unreviewed line items."""

import logging

from sqlalchemy import and_
from sqlalchemy.orm import Session, joinedload

from models.database import SessionLocal
from models.sql_models import EventLineItem, EventSuggestion, LineItem, Transaction, User
from utils.category_suggestions import load_prefill_rules, suggest_prefill
from utils.id_generator import generate_id

logger = logging.getLogger(__name__)


def generate_event_suggestions(user_id: str | None = None) -> int:
    """Create missing single-line-item suggestions. Existing and rejected records are preserved."""
    created_count = 0

    with SessionLocal.begin() as db:
        user_ids = [user_id] if user_id else [row.id for row in db.query(User.id).all()]

        for current_user_id in user_ids:
            created_count += suggest_unfiled_items(db, current_user_id)

    logger.info("Created %s event suggestions", created_count)
    return created_count


def suggest_unfiled_items(db: Session, user_id: str, line_item_ids: list[str] | None = None) -> int:
    created_count = 0
    rules = load_prefill_rules(db, user_id)
    line_items_query = (
        db.query(LineItem)
        .options(joinedload(LineItem.payment_method), joinedload(LineItem.transaction))
        .outerjoin(EventLineItem, EventLineItem.line_item_id == LineItem.id)
        .outerjoin(
            EventSuggestion,
            and_(
                EventSuggestion.line_item_id == LineItem.id,
                EventSuggestion.user_id == user_id,
            ),
        )
        .filter(EventLineItem.id.is_(None), EventSuggestion.id.is_(None))
    )
    if line_item_ids is not None:
        line_items_query = line_items_query.filter(LineItem.id.in_(line_item_ids))
    if not rules.categorized_hints:
        # Name-only hints can't supply a category, so only a Stripe expense can produce a suggestion.
        line_items_query = line_items_query.join(Transaction, LineItem.transaction_id == Transaction.id).filter(
            Transaction.source == "stripe_api", LineItem.amount > 0
        )

    for line_item in line_items_query.all():
        prefill = suggest_prefill(rules, [line_item])
        if not prefill or not prefill["category_id"]:
            continue

        db.add(
            EventSuggestion(
                id=generate_id("es"),
                user_id=user_id,
                line_item_id=line_item.id,
                event_hint_id=prefill["matched_hint_id"],
                suggested_name=prefill["name"],
                category_id=prefill["category_id"],
                source=prefill["source"],
                source_metadata=prefill["source_metadata"],
            )
        )
        created_count += 1

    return created_count
