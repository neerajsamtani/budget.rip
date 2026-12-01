import logging
from typing import Any, Dict, List, Optional

import requests  # Still needed for Authorization endpoint (not yet in SDK)
import stripe
from apiflask import APIBlueprint, abort
from flask import Response, jsonify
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
from resources.schemas.category import ErrorResponse
from resources.schemas.stripe import CreateAccountsIn, CreateAccountsResponse
from utils.event_suggestions import generate_event_suggestions
from utils.pg_bulk_ops import (
    bulk_upsert_bank_accounts,
    bulk_upsert_line_items,
    bulk_upsert_transactions,
)

logger = logging.getLogger(__name__)

stripe_blueprint = APIBlueprint("stripe", __name__)

_SECURITY = [{"jwtCookie": []}]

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

    if account_ids:
        all_accounts = get_all_bank_accounts(None)
        accounts = [acc for acc in all_accounts if acc["id"] in account_ids]
    else:
        accounts = get_all_bank_accounts(None)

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


@stripe_blueprint.route("/api/refresh/stripe")
@jwt_required()
def refresh_stripe_api() -> tuple[Response, int]:
    refresh_stripe()
    stripe_to_line_items()
    generate_event_suggestions(get_current_user()["id"])
    return jsonify("Refreshed Stripe Connection"), 200


@stripe_blueprint.route("/api/create-fc-session", methods=["POST"])
@jwt_required()
def create_fc_session_api(
    relink_auth: Optional[str] = None,
) -> tuple[Response, int]:
    try:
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

        session = stripe.financial_connections.Session.create(**session_params)

        return jsonify({"clientSecret": session["client_secret"]}), 200
    except Exception as e:
        logger.error(f"Error creating financial connections session: {e}")
        return jsonify({"error": "Request failed"}), 500


@stripe_blueprint.post("/api/create_accounts")
@stripe_blueprint.input(CreateAccountsIn, arg_name="body")
@stripe_blueprint.output(CreateAccountsResponse)
@stripe_blueprint.doc(security=_SECURITY, responses={400: {"description": "Bad request", "schema": ErrorResponse}})
@jwt_required()
def create_accounts_api(body: CreateAccountsIn):
    """Subscribe to accounts linked through Stripe and save them.

    Subscribing is what makes Stripe sync an account's transactions, so an account is only saved once its
    subscription succeeds; one that fails is reported back so the user can link it again.
    """
    if not body.account_ids:
        abort(400, message="No accounts submitted")

    linked_accounts = []
    failed_account_ids = []
    for account_id in body.account_ids:
        try:
            linked_accounts.append(
                stripe.financial_connections.Account.subscribe(account_id, features=["transactions", "inferred_balances"])
            )
        except stripe.StripeError as e:
            logger.error(f"Error subscribing to account {account_id}: {e}")
            failed_account_ids.append(account_id)

    with SessionLocal.begin() as db:
        bulk_upsert_bank_accounts(db, linked_accounts)

    return CreateAccountsResponse(
        data={"linked_account_ids": [a["id"] for a in linked_accounts], "failed_account_ids": failed_account_ids}
    )


@stripe_blueprint.route("/api/get_accounts/<session_id>")
@jwt_required()
def get_accounts_api(session_id: str) -> tuple[Response, int]:
    try:
        session: stripe.financial_connections.Session = stripe.financial_connections.Session.retrieve(session_id)
        accounts: List[Dict[str, Any]] = session["accounts"]

        with SessionLocal.begin() as db:
            bulk_upsert_bank_accounts(db, accounts)

        return jsonify({"accounts": accounts}), 200
    except Exception as e:
        logger.error(f"Error retrieving accounts for session {session_id}: {e}")
        return jsonify({"error": "Request failed"}), 500


@stripe_blueprint.route("/api/accounts_and_balances")
@jwt_required()
def get_accounts_and_balances_api() -> tuple[Response, int]:
    """
    Get bank accounts with their latest balances.

    Balances are pre-fetched and stored on account records via refresh_account_balances()
    to avoid N+1 query problem (previously made one Stripe API call per account).
    """
    accounts: List[Dict[str, Any]] = get_all_bank_accounts(None)
    accounts_and_balances: Dict[str, Dict[str, Any]] = {}

    for account in accounts:
        account_id: str = account["id"]
        account_name: str = f"{account['institution_name']} {account['display_name']} {account['last4']}"

        if "can_relink" not in account:
            account["can_relink"] = check_can_relink(account)

        balance = account.get("latest_balance", 0)
        as_of_dt = account.get("balance_as_of")
        as_of = int(as_of_dt.timestamp()) if as_of_dt else None
        currency = account.get("currency", "usd")

        accounts_and_balances[account_id] = {
            "id": account_id,
            "name": account_name,
            "balance": balance,
            "currency": currency,
            "as_of": as_of,
            "status": account["status"],
            "can_relink": account["can_relink"],
        }

    return jsonify(accounts_and_balances), 200


def refresh_account(account_id: str) -> None:
    logger.info(f"Refreshing {account_id}")
    account: stripe.financial_connections.Account = stripe.financial_connections.Account.retrieve(account_id)
    account["can_relink"] = check_can_relink(account)

    with SessionLocal.begin() as db:
        bulk_upsert_bank_accounts(db, [account])


@stripe_blueprint.route("/api/refresh_account/<account_id>")
@jwt_required()
def refresh_account_api(account_id: str) -> tuple[Response, int]:
    try:
        refresh_account(account_id)
        return jsonify({"data": "success"}), 200
    except Exception as e:
        logger.error(f"Error refreshing account {account_id}: {e}")
        return jsonify({"error": "Request failed"}), 500


@stripe_blueprint.route("/api/relink_account/<account_id>", methods=["POST"])
@jwt_required()
def relink_account_api(account_id: str) -> tuple[Response, int]:
    try:
        logger.info(f"Relinking {account_id}")
        account: stripe.financial_connections.Account = stripe.financial_connections.Account.retrieve(account_id)

        if not check_can_relink(account):
            return jsonify({"relink_required": False}), 200

        create_fc_session_response = create_fc_session_api(account["authorization"])
        return jsonify(create_fc_session_response[0].json), 200
    except Exception as e:
        logger.error(f"Error relinking account {account_id}: {e}")
        return jsonify({"error": "Request failed"}), 500


def refresh_transactions(account_id: str) -> None:
    logger.info(f"Getting Transactions for {account_id}")
    # TODO: This gets all transactions ever. We should only get those that we don't have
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
            bulk_upsert_transactions(db, all_transactions, source="stripe_api")

    # Best-effort: fetch latest balance for this account (won't fail transaction refresh)
    refresh_account_balances(account_ids=[account_id])


@stripe_blueprint.route("/api/refresh_transactions/<account_id>")
@jwt_required()
def refresh_transactions_api(account_id: str) -> tuple[Response, int]:
    try:
        refresh_transactions(account_id)
        return jsonify("Refreshed Stripe Connection for Given Account"), 200
    except Exception as e:
        logger.error(f"Error refreshing transactions for account {account_id}: {e}")
        return jsonify({"error": "Request failed"}), 500


def refresh_stripe() -> None:
    logger.info("Refreshing Stripe Data")
    bank_accounts: List[Dict[str, Any]] = get_all_bank_accounts(None)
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
    all_bank_accounts: List[Dict[str, Any]] = get_all_bank_accounts(None)
    bank_account_lookup: Dict[str, Dict[str, Any]] = {account["id"]: account for account in all_bank_accounts}

    stripe_raw_data: List[Dict[str, Any]] = get_transactions("stripe_api", None)

    line_items_batch: List[LineItem] = []

    for stripe_transaction in stripe_raw_data:
        # Use memoized account lookup instead of database call
        stripe_account: Optional[Dict[str, Any]] = bank_account_lookup.get(stripe_transaction["account"])

        if stripe_account:
            payment_method: str = stripe_account["display_name"]
        else:
            payment_method = "Stripe"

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
