"""
Event Hints API endpoints.

Provides CRUD operations for user-configurable event hints,
plus an evaluate endpoint that returns suggestions based on line items.
"""

import logging
from typing import Any

from apiflask import APIBlueprint, abort
from flask_jwt_extended import get_current_user, jwt_required
from sqlalchemy import func
from sqlalchemy.orm import joinedload

from helpers import get_or_404
from models.database import SessionLocal
from models.sql_models import Category, EventHint
from resources.schemas.common import ERROR_RESPONSES, SECURITY, MessageResponse
from resources.schemas.event_hint import (
    CelValidateIn,
    CelValidationResponse,
    EventHintCreateIn,
    EventHintEvaluateIn,
    EventHintListResponse,
    EventHintReorderIn,
    EventHintSingleResponse,
    EventHintSuggestionResponse,
    EventHintUpdateIn,
)
from utils.category_suggestions import resolve_event_prefill
from utils.cel_evaluator import CELEvaluator
from utils.id_generator import generate_id

logger = logging.getLogger(__name__)

event_hints_blueprint = APIBlueprint("event_hints", __name__)


def serialize_event_hint(hint: EventHint) -> dict[str, Any]:
    """Convert EventHint ORM object to dict."""
    return {
        "id": hint.id,
        "name": hint.name,
        "cel_expression": hint.cel_expression,
        "prefill_name": hint.prefill_name,
        "prefill_category": hint.prefill_category.name if hint.prefill_category else None,
        "prefill_category_id": hint.prefill_category_id,
        "display_order": hint.display_order,
        "is_active": hint.is_active,
    }


@event_hints_blueprint.get("/api/event-hints")
@event_hints_blueprint.output(EventHintListResponse)
@event_hints_blueprint.doc(security=SECURITY)
@jwt_required()
def get_all_event_hints():
    """Get all event hints for the current user, ordered by display_order."""
    user_id = get_current_user()["id"]

    with SessionLocal.begin() as db:
        hints = (
            db.query(EventHint)
            .options(joinedload(EventHint.prefill_category))
            .filter(EventHint.user_id == user_id)
            .order_by(EventHint.display_order)
            .all()
        )
        return {"data": [serialize_event_hint(h) for h in hints]}


@event_hints_blueprint.get("/api/event-hints/<hint_id>")
@event_hints_blueprint.output(EventHintSingleResponse)
@event_hints_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def get_event_hint(hint_id: str):
    """Get a single event hint by ID."""
    user_id = get_current_user()["id"]

    with SessionLocal.begin() as db:
        hint = get_or_404(
            db.query(EventHint)
            .options(joinedload(EventHint.prefill_category))
            .filter(EventHint.id == hint_id, EventHint.user_id == user_id)
            .first(),
            "Event hint not found",
        )
        return {"data": serialize_event_hint(hint)}


def validate_cel_or_400(cel_expression: str) -> None:
    is_valid, error_msg = CELEvaluator.validate(cel_expression)
    if not is_valid:
        abort(400, message=f"Invalid CEL expression: {error_msg}")


def validate_category_or_400(db, category_id: str | None, user_id: str) -> None:
    if category_id and not db.query(Category).filter(Category.id == category_id, Category.user_id == user_id).first():
        abort(400, message=f"Category not found: {category_id}")


@event_hints_blueprint.post("/api/event-hints")
@event_hints_blueprint.input(EventHintCreateIn, arg_name="body")
@event_hints_blueprint.output(EventHintSingleResponse, status_code=201)
@event_hints_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def create_event_hint(body: EventHintCreateIn):
    """Create a new event hint, placed after the user's existing hints."""
    user_id = get_current_user()["id"]
    validate_cel_or_400(body.cel_expression)

    with SessionLocal.begin() as db:
        validate_category_or_400(db, body.prefill_category_id, user_id)
        max_order = db.query(func.max(EventHint.display_order)).filter(EventHint.user_id == user_id).scalar()

        hint = EventHint(id=generate_id("eh"), user_id=user_id, display_order=(max_order or 0) + 1, **body.model_dump())
        db.add(hint)

        # Flush to ensure hint is persisted, then reload with category relationship
        db.flush()
        hint = db.query(EventHint).options(joinedload(EventHint.prefill_category)).filter(EventHint.id == hint.id).first()
        return {"data": serialize_event_hint(hint)}, 201


@event_hints_blueprint.put("/api/event-hints/<hint_id>")
@event_hints_blueprint.input(EventHintUpdateIn, arg_name="body")
@event_hints_blueprint.output(EventHintSingleResponse)
@event_hints_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def update_event_hint(hint_id: str, body: EventHintUpdateIn):
    """Update an existing event hint."""
    user_id = get_current_user()["id"]
    # Fields that were sent, even as null, so a null category clears it while an omitted one is kept
    changes: dict[str, Any] = body.model_dump(include=body.model_fields_set)

    with SessionLocal.begin() as db:
        hint = get_or_404(
            db.query(EventHint).filter(EventHint.id == hint_id, EventHint.user_id == user_id).first(),
            "Event hint not found",
        )
        if "cel_expression" in changes:
            validate_cel_or_400(changes["cel_expression"])
        if "prefill_category_id" in changes:
            validate_category_or_400(db, changes["prefill_category_id"], user_id)
        for field, value in changes.items():
            setattr(hint, field, value)

        # Flush changes, then reload with category relationship
        db.flush()
        hint = db.query(EventHint).options(joinedload(EventHint.prefill_category)).filter(EventHint.id == hint_id).first()
        return {"data": serialize_event_hint(hint)}


@event_hints_blueprint.delete("/api/event-hints/<hint_id>")
@event_hints_blueprint.output({}, status_code=204)
@event_hints_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def delete_event_hint(hint_id: str):
    """Delete an event hint."""
    user_id = get_current_user()["id"]

    with SessionLocal.begin() as db:
        hint = get_or_404(
            db.query(EventHint).filter(EventHint.id == hint_id, EventHint.user_id == user_id).first(),
            "Event hint not found",
        )
        db.delete(hint)

    return ""


@event_hints_blueprint.put("/api/event-hints/reorder")
@event_hints_blueprint.input(EventHintReorderIn, arg_name="body")
@event_hints_blueprint.output(MessageResponse)
@event_hints_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def reorder_event_hints(body: EventHintReorderIn):
    """Set each hint's display_order to its position in hint_ids."""
    user_id = get_current_user()["id"]

    with SessionLocal.begin() as db:
        # Verify all hints belong to this user
        hints = db.query(EventHint).filter(EventHint.id.in_(body.hint_ids), EventHint.user_id == user_id).all()
        if len(hints) != len(body.hint_ids):
            abort(404, message="One or more hints not found")

        hint_map = {h.id: h for h in hints}
        for order, hint_id in enumerate(body.hint_ids):
            hint_map[hint_id].display_order = order

        return MessageResponse(message="Hints reordered")


@event_hints_blueprint.post("/api/event-hints/evaluate")
@event_hints_blueprint.input(EventHintEvaluateIn, arg_name="body")
@event_hints_blueprint.output(EventHintSuggestionResponse)
@event_hints_blueprint.doc(security=SECURITY)
@jwt_required()
def evaluate_event_hints(body: EventHintEvaluateIn):
    """Suggest a name and category for an event made of these line items, or null if nothing matches."""
    if not body.line_item_ids:
        return {"data": {"suggestion": None}}

    with SessionLocal.begin() as db:
        suggestion = resolve_event_prefill(db, get_current_user()["id"], body.line_item_ids)
        return {"data": {"suggestion": suggestion}}


@event_hints_blueprint.post("/api/event-hints/validate")
@event_hints_blueprint.input(CelValidateIn, arg_name="body")
@event_hints_blueprint.output(CelValidationResponse)
@event_hints_blueprint.doc(security=SECURITY)
@jwt_required()
def validate_cel_expression(body: CelValidateIn):
    """Validate a CEL expression without saving."""
    is_valid, error_msg = CELEvaluator.validate(body.cel_expression)
    return {"data": {"is_valid": True} if is_valid else {"is_valid": False, "error": error_msg}}
