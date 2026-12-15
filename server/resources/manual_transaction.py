import logging
from datetime import UTC, datetime

from apiflask import APIBlueprint, abort
from flask_jwt_extended import jwt_required

from domain import create_manual_transaction, delete_manual_transaction
from helpers import html_date_to_posix
from queries import get_payment_method_by_id
from resources.schemas.common import ERROR_RESPONSES, SECURITY
from resources.schemas.manual_transaction import ManualTransactionCreateIn, ManualTransactionCreateResponse
from utils.id_generator import generate_id

logger = logging.getLogger(__name__)

manual_transaction_blueprint = APIBlueprint("manual_transaction", __name__)


@manual_transaction_blueprint.post("/api/manual_transaction")
@manual_transaction_blueprint.input(ManualTransactionCreateIn, arg_name="body")
@manual_transaction_blueprint.output(ManualTransactionCreateResponse, status_code=201)
@manual_transaction_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def create_manual_transaction_api(body: ManualTransactionCreateIn):
    """Create a manual transaction against any payment method."""
    payment_method = get_payment_method_by_id(body.payment_method_id)
    if not payment_method:
        logger.warning(f"Manual transaction creation attempt with invalid payment method: {body.payment_method_id}")
        abort(400, message=f"Payment method not found: {body.payment_method_id}")

    # Generate IDs and prepare data
    transaction_id = generate_id("txn")
    line_item_id = generate_id("li")
    posix_date = html_date_to_posix(body.date)
    transaction_date = datetime.fromtimestamp(posix_date, UTC)

    try:
        create_manual_transaction(
            transaction_id=transaction_id,
            line_item_id=line_item_id,
            transaction_date=transaction_date,
            posix_date=posix_date,
            amount=body.amount,
            description=body.description,
            payment_method_id=body.payment_method_id,
            responsible_party=body.person,
        )
    except Exception as e:
        logger.error(f"Failed to create manual transaction: {e}")
        abort(500, message="Failed to create transaction")

    logger.info(f"Manual transaction created: {body.description} - ${body.amount} ({payment_method['name']})")
    return {"message": "Created Manual Transaction", "data": {"transaction_id": transaction_id}}, 201


@manual_transaction_blueprint.delete("/api/manual_transaction/<transaction_id>")
@manual_transaction_blueprint.output({}, status_code=204)
@manual_transaction_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def delete_manual_transaction_api(transaction_id: str):
    """
    Delete a manual transaction and its associated line items.

    Only transactions with source='manual' can be deleted.
    API-synced transactions cannot be deleted through this endpoint.

    Returns:
        204 on successful deletion
        400 if transaction's line item is assigned to an event
        404 if transaction not found
    """
    try:
        deleted = delete_manual_transaction(transaction_id)
    except ValueError as e:
        logger.warning(f"Delete blocked: transaction {transaction_id} - {e}")
        abort(
            400,
            message="Cannot delete transaction with line item assigned to an event. "
            "Remove the line item from the event first.",
        )
    except Exception as e:
        logger.error(f"Failed to delete manual transaction {transaction_id}: {e}")
        abort(500, message="Failed to delete transaction")

    if not deleted:
        logger.warning(f"Delete attempt for non-existent transaction: {transaction_id}")
        abort(404, message=f"Transaction not found: {transaction_id}")

    logger.info(f"Deleted manual transaction {transaction_id}")
    return ""
