import json
import logging
from datetime import UTC, date, datetime
from typing import Any, Dict, List, Optional

from apiflask import APIBlueprint, abort
from flask_jwt_extended import get_current_user, jwt_required

from helpers import get_or_404, html_date_to_posix, sort_by_date_description
from models.database import SessionLocal
from models.sql_models import LineItem as SQLLineItem
from models.sql_models import PaymentMethod
from queries import get_all_line_items, get_line_item_by_id
from resources.schemas.common import ERROR_RESPONSES, SECURITY
from resources.schemas.line_item import (
    LineItemListQuery,
    LineItemPageResponse,
    LineItemSingleResponse,
    LineItemUpdateIn,
)

logger = logging.getLogger(__name__)

line_items_blueprint = APIBlueprint("line_items", __name__)


class LineItem:
    """
    Line item data transfer object.

    Fields:
        source_id: External API transaction ID (e.g., Venmo's ID). Used during creation
                   to link line items to their source transactions.
        transaction_id: Database transaction foreign key (txn_xxx). Populated after
                       line items are inserted into the database.
    """

    def __init__(
        self,
        date: float,
        responsible_party: str,
        payment_method: str,
        description: str,
        amount: float,
        id: str = "",
        source_id: str = "",
        transaction_id: str = "",
    ) -> None:
        self.id = id
        self.date = date
        self.responsible_party = responsible_party
        self.payment_method = payment_method
        self.description = description
        self.amount = amount
        self.source_id = source_id  # External API ID (e.g., Venmo's transaction ID)
        self.transaction_id = transaction_id  # Database transaction FK (e.g., txn_abc123)

    def serialize(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "date": self.date,
            "responsible_party": self.responsible_party,
            "payment_method": self.payment_method,
            "description": self.description,
            "amount": self.amount,
        }

    def __repr__(self) -> str:
        return f"""{{
        id: {self.id}
        date: {self.date}
        responsible_party: {self.responsible_party}
        payment_method: {self.payment_method}
        description: {self.description}
        amount: {self.amount}
        }}
        """

    def to_json(self) -> str:
        """
        convert the instance of this class to json
        """
        return json.dumps(self, indent=4, default=lambda o: o.__dict__)


@line_items_blueprint.get("/api/line_items")
@line_items_blueprint.input(LineItemListQuery, location="query", arg_name="query")
@line_items_blueprint.output(LineItemPageResponse)
@line_items_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def all_line_items_api(query: LineItemListQuery):
    """Get line items, newest first, optionally filtered and paged."""
    line_items: List[Dict[str, Any]] = all_line_items(
        query.only_line_items_to_review,
        query.payment_method,
        query.limit,
        query.offset,
        suggestion_user_id=get_current_user()["id"],
        search=(query.search or "").strip() or None,
        start_date=query.start_date,
        end_date=query.end_date,
    )
    line_items_total: float = sum(line_item["amount"] for line_item in line_items)
    logger.info(f"Retrieved {len(line_items)} line items (total: ${line_items_total:.2f})")
    return {"total": line_items_total, "data": line_items}


def all_line_items(
    only_line_items_to_review: Optional[bool] = None,
    payment_method: Optional[str] = None,
    limit: Optional[int] = None,
    offset: int = 0,
    suggestion_user_id: Optional[str] = None,
    search: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> List[Dict[str, Any]]:
    line_items: List[Dict[str, Any]] = get_all_line_items(
        payment_method=payment_method,
        only_unreviewed=bool(only_line_items_to_review),
        limit=limit,
        offset=offset,
        suggestion_user_id=suggestion_user_id,
        search=search,
        start_date=start_date,
        end_date=end_date,
    )
    line_items = sort_by_date_description(line_items)
    return line_items


@line_items_blueprint.get("/api/line_items/<line_item_id>")
@line_items_blueprint.output(LineItemSingleResponse)
@line_items_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def get_line_item_api(line_item_id: str):
    """Get a line item."""
    line_item = get_or_404(get_line_item_by_id(line_item_id), "Line item not found")
    logger.info(f"Retrieved line item: {line_item_id}")
    return {"data": line_item}


@line_items_blueprint.put("/api/line_items/<line_item_id>")
@line_items_blueprint.input(LineItemUpdateIn, arg_name="body")
@line_items_blueprint.output(LineItemSingleResponse)
@line_items_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def update_line_item_api(line_item_id: str, body: LineItemUpdateIn):
    """
    Update a manual line item.

    Synced API-backed line items are intentionally read-only so refreshes from
    the source system remain the authority for their normalized fields.
    """
    try:
        posix_date = html_date_to_posix(body.date)
        transaction_date = datetime.fromtimestamp(posix_date, UTC)
    except Exception:
        abort(400, message="Invalid date")

    description = body.description.strip()
    if not description:
        abort(400, message="Description is required")

    responsible_party = (body.responsible_party or "").strip()

    with SessionLocal.begin() as db:
        line_item = get_or_404(db.query(SQLLineItem).filter(SQLLineItem.id == line_item_id).first(), "Line item not found")

        if not line_item.transaction or line_item.transaction.source != "manual":
            abort(400, message="Synced line items cannot be edited")

        payment_method = db.query(PaymentMethod).filter(PaymentMethod.id == body.payment_method_id).first()
        if not payment_method:
            abort(400, message=f"Payment method not found: {body.payment_method_id}")

        line_item.date = transaction_date
        line_item.amount = body.amount
        line_item.description = description
        line_item.payment_method_id = body.payment_method_id
        line_item.responsible_party = responsible_party
        line_item.notes = body.notes

        line_item.transaction.transaction_date = transaction_date
        line_item.transaction.source_data = {
            **(line_item.transaction.source_data or {}),
            "date": posix_date,
            "person": responsible_party,
            "description": description,
            "amount": float(body.amount),
            "payment_method_id": body.payment_method_id,
        }

    logger.info(f"Updated line item: {line_item_id}")
    return {"data": get_line_item_by_id(line_item_id)}
