import logging
from typing import Any, Dict, List

from apiflask import APIBlueprint, abort
from flask_jwt_extended import get_current_user, jwt_required

from domain import get_line_item_amounts
from helpers import get_or_404, html_date_to_posix
from queries import get_all_events, get_all_line_items, get_event_by_id, get_line_items_for_event
from resources.schemas.common import ERROR_RESPONSES, SECURITY
from resources.schemas.event import (
    EventCreateIn,
    EventListQuery,
    EventListResponse,
    EventSingleResponse,
    EventUpdateIn,
)
from resources.schemas.line_item import LineItemListResponse
from utils.pg_event_operations import delete_event_from_postgresql, upsert_event

logger = logging.getLogger(__name__)

events_blueprint = APIBlueprint("events", __name__)


@events_blueprint.get("/api/events")
@events_blueprint.input(EventListQuery, location="query", arg_name="query")
@events_blueprint.output(EventListResponse)
@events_blueprint.doc(security=SECURITY)
@jwt_required()
def all_events_api(query: EventListQuery):
    """Get events between two times, optionally paged."""
    filters: Dict[str, Any] = {"date": {"$gte": query.start_time, "$lte": query.end_time}}
    events: List[Dict[str, Any]] = get_all_events(filters, query.limit, query.offset)
    events_total: float = sum(event["amount"] for event in events)
    logger.info(f"Retrieved {len(events)} events (total: ${events_total:.2f})")
    return {"total": events_total, "data": events}


@events_blueprint.get("/api/events/<event_id>")
@events_blueprint.output(EventSingleResponse)
@events_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def get_event_api(event_id: str):
    """Get an event."""
    event = get_or_404(get_event_by_id(event_id), "Event not found")
    logger.info(f"Retrieved event: {event_id}")
    return {"data": event}


def _event_amount(line_items, excluded_ids):
    excluded = set(excluded_ids)
    if not excluded.issubset(li["id"] for li in line_items):
        abort(400, message="Excluded transactions must belong to the expense")
    return sum(li["amount"] for li in line_items if li["id"] not in excluded)


@events_blueprint.post("/api/events")
@events_blueprint.input(EventCreateIn, arg_name="body")
@events_blueprint.output(EventSingleResponse, status_code=201)
@events_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def post_event_api(body: EventCreateIn):
    """Create an event from line items."""
    line_items: List[Dict[str, Any]] = get_line_item_amounts(body.line_items)
    if not line_items:
        logger.warning("Event creation attempt: no valid line items found for provided IDs")
        abort(400, message="None of the provided line item IDs exist")

    new_event: Dict[str, Any] = body.model_dump()
    new_event["date"] = html_date_to_posix(body.date) if body.date else min(li["date"] for li in line_items)
    new_event["amount"] = _event_amount(line_items, body.excluded_line_items)

    new_event["id"] = upsert_event(new_event, get_current_user()["id"])

    logger.info(f"Created event: {new_event['id']} with {len(line_items)} line items (amount: ${new_event['amount']:.2f})")
    return {"data": new_event}, 201


@events_blueprint.put("/api/events/<event_id>")
@events_blueprint.input(EventUpdateIn, arg_name="body")
@events_blueprint.output(EventSingleResponse)
@events_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def update_event_api(event_id: str, body: EventUpdateIn):
    """Update an event; omitted fields keep their current values."""
    event: Dict[str, Any] = get_or_404(get_event_by_id(event_id), "Event not found")

    line_items: List[Dict[str, Any]] = get_all_line_items(ids=body.line_items)
    if not line_items:
        logger.warning(f"Event update attempt for {event_id}: no valid line items found for provided IDs")
        abort(400, message="None of the provided line item IDs exist")

    event_dict: Dict[str, Any] = {
        **event,
        **body.model_dump(exclude_none=True),
        "id": event_id,
        "date": html_date_to_posix(body.date) if body.date else min(li["date"] for li in line_items),
    }
    if body.excluded_line_items is None:
        event_dict["excluded_line_items"] = [i for i in event["excluded_line_items"] if i in body.line_items]
    event_dict["amount"] = _event_amount(line_items, event_dict["excluded_line_items"])
    upsert_event(event_dict, get_current_user()["id"])

    logger.info(f"Updated event: {event_id} with {len(line_items)} line items")
    return {"data": event_dict}


@events_blueprint.delete("/api/events/<event_id>")
@events_blueprint.output({}, status_code=204)
@events_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def delete_event_api(event_id: str):
    """Delete an event, returning its line items to the Inbox."""
    if not delete_event_from_postgresql(event_id, get_current_user()["id"]):
        logger.warning(f"Event deletion attempt for non-existent event: {event_id}")
        abort(404, message="Event not found")

    logger.info(f"Deleted event: {event_id}")
    return ""


@events_blueprint.get("/api/events/<event_id>/line_items_for_event")
@events_blueprint.output(LineItemListResponse)
@events_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def get_line_items_for_event_api(event_id: str):
    """Get the line items in an event."""
    line_items = get_or_404(get_line_items_for_event(event_id), "Event not found")
    logger.info(f"Retrieved {len(line_items)} line items for event: {event_id}")
    return {"data": line_items}
