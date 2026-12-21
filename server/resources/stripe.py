import logging
from typing import Any, Dict, List, Optional

import requests  # Still needed for Authorization endpoint (not yet in SDK)
import stripe
from apiflask import APIBlueprint, abort
from flask_jwt_extended import get_current_user, jwt_required

from clients import stripe_client
from constants import (
    BATCH_SIZE,
    STRIPE_API_KEY,
    STRIPE_API_VERSION,
    STRIPE_CUSTOMER_EMAIL,
    STRIPE_CUSTOMER_ID,
    STRIPE_CUSTOMER_NAME,
)
from helpers import cents_to_dollars, flip_amount
from models.database import SessionLocal
from queries import (
    get_all_bank_accounts,
    get_transactions,
)
from resources.line_item import LineItem
from resources.schemas.common import ERROR_RESPONSES, SECURITY, MessageResponse
from resources.schemas.stripe import (
    AccountBalancesResponse,
    BankAccountListResponse,
    BankAccountsIn,
    RelinkResponse,
    SessionResponse,
    SubscribeIn,
    SubscribeResponse,
)
from utils.event_suggestions import generate_event_suggestions
from utils.pg_bulk_ops import (
    bulk_upsert_bank_accounts,
    bulk_upsert_line_items,
    payment_method_names_by_account_id,
)
from utils.stripe_reconnect import connect_accounts, import_posted

logger = logging.getLogger(__name__)

stripe_blueprint = APIBlueprint("stripe", __name__)

if STRIPE_API_KEY is None:
    raise Exception("Stripe API Key is not set")
if STRIPE_CUSTOMER_ID is None:
    raise Exception("Stripe Customer ID is not set")


def check_can_relink(account: stripe.financial_connections.Account) -> bool:
    """Check if inactive account can be relinked. Active accounts return False (don't need relink)."""
    if account.get("status") == "active":
        return False

    if account.get("status") == "inactive":
        try:
            auth_id = account.get("authorization")
            if not auth_id:
                return False

            response = requests.get(
                f"https://api.stripe.com/v1/financial_connections/authorizations/{auth_id}",
                headers={"Stripe-Version": STRIPE_API_VERSION},
                auth=(STRIPE_API_KEY, ""),
            )
            authorization = response.json()

            # Account closed at institution - can't relink even if auth is still active
            if authorization.get("status") == "active":
                return False

            if authorization.get("status") == "inactive":
                status_details = authorization.get("status_details", {})
                inactive_details = status_details.get("inactive", {})
                return inactive_details.get("action") == "relink_required"

            return False
        except Exception as e:
            logger.error(f"Error checking relink status for account {account.get('id')}: {e}")
            return False  # Default to False on error - safer than allowing broken relinks

    return False


def refresh_account_balances(account_ids: Optional[List[str]] = None) -> int:
    """
    Fetch and store latest balance for Stripe accounts (best-effort operation).

    Solves N+1 problem: Previously fetched balances via N individual Stripe API
    calls during page load. Now pre-fetches and stores on account records.

    Best-effort: Balance refresh failures are logged but don't break parent operations
    (account/transaction refresh). Balances are supplementary data.

    Args:
        account_ids: Optional list of specific account IDs to refresh. If None, refreshes all accounts.

    Returns:
        Count of accounts updated with balance info
    """
    from datetime import datetime, timezone

    accounts = get_all_bank_accounts({"current": True, "status": "active"})
    if account_ids:
        accounts = [acc for acc in accounts if acc["id"] in account_ids]

    updated_count = 0

    for account in accounts:
        account_id = account["id"]

        try:
            logger.info(f"Fetching latest balance for account {account_id}")

            # Fetch latest balance only (limit=1)
            balances = stripe_client.v1.financial_connections.accounts.inferred_balances.list(
                account=account_id,
                params={"limit": 1},
            )

            if balances.data:
                balance_data = balances.data[0]
                # Stripe inferred balances support multiple currencies
                currency = next(iter(balance_data.current.keys()))
                balance_cents = balance_data.current[currency]

                account["currency"] = currency
                account["latest_balance"] = balance_cents / 100  # Convert from cents
                account["balance_as_of"] = datetime.fromtimestamp(balance_data.as_of, tz=timezone.utc)

                with SessionLocal.begin() as db:
                    bulk_upsert_bank_accounts(db, [account])

                updated_count += 1
                logger.info(f"Updated balance for account {account_id}: {balance_cents / 100} {currency}")

        except Exception as e:
            logger.error(f"Error fetching balance for account {account_id}: {e}")
            # Continue with other accounts even if one fails

    return updated_count


@stripe_blueprint.get("/api/refresh/stripe")
@stripe_blueprint.output(MessageResponse)
@stripe_blueprint.doc(security=SECURITY)
@jwt_required()
def refresh_stripe_api():
    refresh_stripe()
    stripe_to_line_items()
    generate_event_suggestions(get_current_user()["id"])
    return MessageResponse(message="Refreshed Stripe Connection")


def create_fc_session(relink_auth: Optional[str] = None) -> str:
    """Start a Financial Connections session and return the client secret that opens it in Stripe.js."""
    try:
        customer: stripe.Customer = stripe.Customer.retrieve(STRIPE_CUSTOMER_ID)
    except stripe.InvalidRequestError:
        logger.info("Creating a new customer...")
        customer: stripe.Customer = stripe.Customer.create(email=STRIPE_CUSTOMER_EMAIL, name=STRIPE_CUSTOMER_NAME)

    session_params: Dict[str, Any] = {
        "account_holder": {"type": "customer", "customer": customer["id"]},
        "permissions": ["transactions", "balances"],
        "manual_entry": {"mode": "disabled"},
        "filters": {"require_payment_method_support": "none"},
    }

    if relink_auth:
        session_params["relink_options"] = {"authorization": relink_auth}

    return stripe.financial_connections.Session.create(**session_params)["client_secret"]


@stripe_blueprint.post("/api/create-fc-session")
@stripe_blueprint.output(SessionResponse)
@stripe_blueprint.doc(security=SECURITY)
@jwt_required()
def create_fc_session_api():
    try:
        return {"data": {"client_secret": create_fc_session()}}
    except Exception as e:
        logger.error(f"Error creating financial connections session: {e}")
        abort(500, message="Request failed")


@stripe_blueprint.post("/api/create_accounts")
@stripe_blueprint.input(BankAccountsIn, arg_name="body")
@stripe_blueprint.output(BankAccountListResponse, status_code=201)
@stripe_blueprint.doc(
    security=SECURITY,
    responses={
        **ERROR_RESPONSES,
        200: {
            "description": "Choose accounts to replace before saving",
            "content": {"application/json": {"schema": {"$ref": "#/components/schemas/BankAccountListResponse"}}},
        },
    },
)
@jwt_required()
def create_accounts_api(body: BankAccountsIn):
    new_accounts: List[Dict[str, Any]] = body.model_dump()
    if not new_accounts:
        abort(400, message="Failed to Create Accounts: No Accounts Submitted")
    try:
        with SessionLocal.begin() as db:
            choices = connect_accounts(db, new_accounts)
    except ValueError as exc:
        abort(400, message=str(exc))
    return {"data": [] if choices else new_accounts, "choices": choices}, 200 if choices else 201


@stripe_blueprint.get("/api/get_accounts/<session_id>")
@stripe_blueprint.output(BankAccountListResponse)
@stripe_blueprint.doc(security=SECURITY)
@jwt_required()
def get_accounts_api(session_id: str):
    try:
        session: stripe.financial_connections.Session = stripe.financial_connections.Session.retrieve(session_id)
        accounts = list(session["accounts"].auto_paging_iter())

        with SessionLocal.begin() as db:
            choices = connect_accounts(db, accounts)

        return {"data": [] if choices else accounts, "choices": choices}
    except Exception as e:
        logger.error(f"Error retrieving accounts for session {session_id}: {e}")
        abort(500, message="Request failed")


@stripe_blueprint.get("/api/accounts_and_balances")
@stripe_blueprint.output(AccountBalancesResponse)
@stripe_blueprint.doc(security=SECURITY)
@jwt_required()
def get_accounts_and_balances_api():
    """
    Get bank accounts with their latest balances.

    Balances are pre-fetched and stored on account records via refresh_account_balances()
    to avoid N+1 query problem (previously made one Stripe API call per account).
    """
    accounts_and_balances: Dict[str, Dict[str, Any]] = {}

    for account in get_all_bank_accounts({"current": True}):
        as_of_dt = account.get("balance_as_of")
        accounts_and_balances[account["id"]] = {
            "id": account["id"],
            "name": f"{account['institution_name']} {account['display_name']} {account['last4']}",
            "balance": account.get("latest_balance", 0),
            "currency": account.get("currency", "usd"),
            "as_of": int(as_of_dt.timestamp()) if as_of_dt else None,
            "status": account["status"],
            "can_relink": account["can_relink"],
        }

    return {"data": accounts_and_balances}


@stripe_blueprint.post("/api/subscribe_to_account")
@stripe_blueprint.input(SubscribeIn, arg_name="body")
@stripe_blueprint.output(SubscribeResponse)
@stripe_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def subscribe_to_account_api(body: SubscribeIn):
    try:
        response = stripe.financial_connections.Account.subscribe(
            body.account_id, features=["transactions", "inferred_balances"]
        )
        refresh_status: str = response.get("transaction_refresh", {}).get("status", "unknown")
        return {"data": {"transaction_refresh_status": str(refresh_status)}}
    except Exception as e:
        logger.error(f"Error subscribing to account: {e}")
        abort(500, message="Request failed")


def refresh_account(account_id: str) -> None:
    logger.info(f"Refreshing {account_id}")
    account: stripe.financial_connections.Account = stripe.financial_connections.Account.retrieve(account_id)
    account["can_relink"] = check_can_relink(account)

    with SessionLocal.begin() as db:
        bulk_upsert_bank_accounts(db, [account])


@stripe_blueprint.get("/api/refresh_account/<account_id>")
@stripe_blueprint.output(MessageResponse)
@stripe_blueprint.doc(security=SECURITY)
@jwt_required()
def refresh_account_api(account_id: str):
    try:
        refresh_account(account_id)
        return MessageResponse(message="Refreshed account")
    except Exception as e:
        logger.error(f"Error refreshing account {account_id}: {e}")
        abort(500, message="Request failed")


@stripe_blueprint.post("/api/relink_account/<account_id>")
@stripe_blueprint.output(RelinkResponse)
@stripe_blueprint.doc(security=SECURITY)
@jwt_required()
def relink_account_api(account_id: str):
    try:
        logger.info(f"Relinking {account_id}")
        account: stripe.financial_connections.Account = stripe.financial_connections.Account.retrieve(account_id)

        if not check_can_relink(account):
            return {"data": {"relink_required": False}}

        return {"data": {"relink_required": True, "client_secret": create_fc_session(account["authorization"])}}
    except Exception as e:
        logger.error(f"Error relinking account {account_id}: {e}")
        abort(500, message="Request failed")


def refresh_transactions(account_id: str) -> None:
    from models.sql_models import BankAccount, PaymentMethod

    with SessionLocal() as db:
        account = db.get(BankAccount, account_id)
        if account and account.status != "active":
            return
        if any(account_id in (aliases or []) for (aliases,) in db.query(PaymentMethod.aliases)):
            return

    # Read every available page, including activity during a disconnection.
    has_more: bool = True
    starting_after = ""
    all_transactions: List[Dict[str, Any]] = []

    while has_more:
        transactions_list_params = {
            "account": account_id,
            "limit": 100,
        }
        if starting_after:
            transactions_list_params["starting_after"] = starting_after

        transactions_list_object = stripe.financial_connections.Transaction.list(**transactions_list_params)

        transactions = transactions_list_object.data

        for transaction in transactions:
            if transaction.status == "posted":
                all_transactions.append(transaction)
            elif transaction.status == "pending":
                logger.info(
                    f"Pending Transaction: {transaction.description} | "
                    + f"{cents_to_dollars(flip_amount(transaction.amount))}"
                )

        has_more = transactions_list_object.has_more
        starting_after = transactions[-1].id if transactions else ""

    if all_transactions:
        with SessionLocal.begin() as db:
            import_posted(db, account_id, all_transactions)

    # Best-effort: fetch latest balance for this account (won't fail transaction refresh)
    refresh_account_balances(account_ids=[account_id])


@stripe_blueprint.get("/api/refresh_transactions/<account_id>")
@stripe_blueprint.output(MessageResponse)
@stripe_blueprint.doc(security=SECURITY)
@jwt_required()
def refresh_transactions_api(account_id: str):
    try:
        refresh_transactions(account_id)
        return MessageResponse(message="Refreshed Stripe Connection for Given Account")
    except Exception as e:
        logger.error(f"Error refreshing transactions for account {account_id}: {e}")
        abort(500, message="Request failed")


def refresh_stripe() -> None:
    logger.info("Refreshing Stripe Data")
    bank_accounts: List[Dict[str, Any]] = get_all_bank_accounts({"current": True})
    for account in bank_accounts:
        refresh_account(account["id"])
        refresh_transactions(account["id"])


def stripe_to_line_items() -> None:
    """
    Convert Stripe transactions to line items with optimized database operations.

    Optimizations:
    1. Pre-fetch all accounts and create a lookup dictionary to avoid repeated database calls
    2. Use bulk upsert operations instead of individual upserts
    3. Process transactions in batches to handle large datasets efficiently
    """
    with SessionLocal() as db:
        payment_method_names = payment_method_names_by_account_id(db)

    stripe_raw_data: List[Dict[str, Any]] = get_transactions("stripe_api", None)

    line_items_batch: List[LineItem] = []

    for stripe_transaction in stripe_raw_data:
        payment_method = payment_method_names.get(stripe_transaction["account"], "Unknown")

        enrichments = stripe_transaction.get("enrichments") or {}
        merchant = enrichments.get("merchant") or {}
        merchant_name = merchant.get("name")

        responsible_party = stripe_transaction["description"]
        if merchant_name and merchant.get("confidence_level") in ("high", "very_high"):
            responsible_party = merchant_name
        line_item = LineItem(
            stripe_transaction["transacted_at"],
            responsible_party,
            payment_method,
            stripe_transaction["description"],
            flip_amount(stripe_transaction["amount"]) / 100,
            source_id=str(stripe_transaction["source_id"]),
        )

        line_items_batch.append(line_item)

        if len(line_items_batch) >= BATCH_SIZE:
            with SessionLocal.begin() as db:
                bulk_upsert_line_items(db, line_items_batch, source="stripe_api")
            line_items_batch = []

    if line_items_batch:
        with SessionLocal.begin() as db:
            bulk_upsert_line_items(db, line_items_batch, source="stripe_api")
