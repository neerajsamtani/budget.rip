"""Review endpoints for materialized single-line-item event suggestions."""

from datetime import UTC, datetime

from apiflask import APIBlueprint, abort
from flask_jwt_extended import get_current_user, jwt_required

from helpers import get_or_404
from models.database import SessionLocal
from models.sql_models import Category, EventLineItem, EventSuggestion
from resources.schemas.common import ERROR_RESPONSES, SECURITY
from resources.schemas.event import EventSingleResponse
from resources.schemas.event_suggestion import EventSuggestionAcceptIn
from serializers import serialize_datetime
from utils.pg_event_operations import upsert_event_to_postgresql

event_suggestions_blueprint = APIBlueprint("event_suggestions", __name__)


@event_suggestions_blueprint.post("/api/event-suggestions/<suggestion_id>/accept")
@event_suggestions_blueprint.input(EventSuggestionAcceptIn, arg_name="body")
@event_suggestions_blueprint.output(EventSingleResponse, status_code=201)
@event_suggestions_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def accept_event_suggestion(suggestion_id: str, body: EventSuggestionAcceptIn):
    """Create the suggested event, optionally overriding its title and category."""
    user_id = get_current_user()["id"]

    with SessionLocal.begin() as db:
        suggestion = (
            db.query(EventSuggestion)
            .filter(
                EventSuggestion.id == suggestion_id,
                EventSuggestion.user_id == user_id,
                EventSuggestion.rejected_at.is_(None),
            )
            .with_for_update()
            .first()
        )
        suggestion = get_or_404(suggestion, "Event suggestion not found")

        name = (suggestion.suggested_name if body.name is None else body.name).strip()
        if not name:
            abort(400, message="Event name is required")
        category = suggestion.category
        if body.category_id:
            category = db.query(Category).filter(Category.id == body.category_id, Category.user_id == user_id).first()
            if not category:
                abort(400, message="Category not found")
        if not category:
            abort(409, message="Suggested category is no longer available")

        already_reviewed = db.query(EventLineItem.id).filter(EventLineItem.line_item_id == suggestion.line_item_id).first()
        if already_reviewed:
            db.delete(suggestion)
            # Raising would roll back the delete, so the stale suggestion is removed before answering
            db.commit()
            abort(409, message="Line item has already been added to an event")

        line_item = suggestion.line_item
        event_dict = {
            "name": name,
            "category": category.name,
            "date": serialize_datetime(line_item.date),
            "line_items": [line_item.id],
            "is_duplicate_transaction": False,
            "tags": [],
        }
        event_id = upsert_event_to_postgresql(event_dict, db, user_id)

        return {"data": {"id": event_id, **event_dict, "amount": float(line_item.amount)}}, 201


@event_suggestions_blueprint.post("/api/event-suggestions/<suggestion_id>/reject")
@event_suggestions_blueprint.output({}, status_code=204)
@event_suggestions_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def reject_event_suggestion(suggestion_id: str):
    """Permanently suppress a suggestion for this user and line item."""
    user_id = get_current_user()["id"]

    with SessionLocal.begin() as db:
        suggestion = (
            db.query(EventSuggestion).filter(EventSuggestion.id == suggestion_id, EventSuggestion.user_id == user_id).first()
        )
        get_or_404(suggestion, "Event suggestion not found").rejected_at = datetime.now(UTC)

    return ""
