import logging
import secrets
import sys
from datetime import datetime
from typing import Any, Dict, List, Optional

from apiflask import APIFlask, abort
from flask import current_app, request
from flask_bcrypt import Bcrypt
from flask_cors import CORS
from flask_jwt_extended import JWTManager, get_current_user, jwt_required
from venmo_api.models.user import User
from werkzeug.exceptions import HTTPException

from clients import get_venmo_client, splitwise_client
from constants import (
    CORS_ALLOWED_ORIGINS,
    DATABASE_HOST,
    DATABASE_NAME,
    DATABASE_PASSWORD,
    DATABASE_USERNAME,
    JWT_COOKIE_DOMAIN,
    JWT_SECRET_KEY,
    LOG_LEVEL,
    SANDBOX,
    SCHEDULED_REFRESH_SECRET,
    SPLITWISE_API_KEY,
    SPLITWISE_CONSUMER_KEY,
    SPLITWISE_CONSUMER_SECRET,
    STRIPE_API_KEY,
    STRIPE_CUSTOMER_ID,
    TESTING,
    VENMO_ACCESS_TOKEN,
)
from domain import refresh_investment_prices
from queries import get_all_bank_accounts, get_user_by_id
from resources.auth import auth_blueprint
from resources.category import categories_blueprint
from resources.event import events_blueprint
from resources.event_hint import event_hints_blueprint
from resources.event_suggestion import event_suggestions_blueprint
from resources.investments import investments
from resources.line_item import all_line_items, line_items_blueprint
from resources.manual_transaction import manual_transaction_blueprint
from resources.monthly_breakdown import monthly_breakdown_blueprint
from resources.schemas.accounts import ConnectedAccountListResponse, PaymentMethodListResponse, RefreshAccountIn
from resources.schemas.common import ERROR_RESPONSES, SECURITY, MessageResponse
from resources.schemas.line_item import LineItemListResponse
from resources.splitwise import (
    refresh_splitwise,
    splitwise_blueprint,
    splitwise_to_line_items,
)
from resources.stripe import (
    refresh_stripe,
    refresh_transactions,
    stripe_blueprint,
    stripe_to_line_items,
)
from resources.tags import tags_blueprint
from resources.venmo import refresh_venmo, venmo_blueprint, venmo_to_line_items
from utils.event_suggestions import generate_event_suggestions

# Configure logging to stdout for cloud compatibility
# Logs are treated as event streams that can be aggregated by cloud platforms
logging.basicConfig(
    level=getattr(logging, LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    stream=sys.stdout,
    force=True,  # Override any existing logging configuration
)

# Create module logger
logger = logging.getLogger(__name__)

# Validate required environment variables before starting app
required_vars = {
    "JWT_SECRET_KEY": JWT_SECRET_KEY,
    "JWT_COOKIE_DOMAIN": JWT_COOKIE_DOMAIN,
    "VENMO_ACCESS_TOKEN": VENMO_ACCESS_TOKEN,
    "SPLITWISE_CONSUMER_KEY": SPLITWISE_CONSUMER_KEY,
    "SPLITWISE_CONSUMER_SECRET": SPLITWISE_CONSUMER_SECRET,
    "SPLITWISE_API_KEY": SPLITWISE_API_KEY,
    "STRIPE_LIVE_API_SECRET_KEY": STRIPE_API_KEY,
    "STRIPE_CUSTOMER_ID": STRIPE_CUSTOMER_ID,
}
# Database credentials required in production (tests use SQLite with defaults)
if not TESTING:
    required_vars.update({"DATABASE_HOST": DATABASE_HOST, "DATABASE_NAME": DATABASE_NAME})
if not TESTING and not SANDBOX:
    # The sandbox's local Postgres may authenticate with libpq defaults (PGUSER/PGPASSWORD or the OS user)
    required_vars.update({"DATABASE_USERNAME": DATABASE_USERNAME, "DATABASE_PASSWORD": DATABASE_PASSWORD})
missing = [name for name, value in required_vars.items() if not value]
if missing:
    raise RuntimeError(f"Required environment variables not set: {', '.join(missing)}")

application: APIFlask = APIFlask(
    __name__, title="Budgit API", version="0.1.0", spec_path="/api/openapi.json", docs_path="/api/docs"
)
application.config["VALIDATION_ERROR_STATUS_CODE"] = 400
application.security_schemes = {"jwtCookie": {"type": "apiKey", "in": "cookie", "name": "access_token_cookie"}}

cors: CORS = CORS(
    application,
    supports_credentials=True,
    origins=CORS_ALLOWED_ORIGINS,
    allow_headers=["Content-Type", "Authorization", "X-CSRF-TOKEN"],
    methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
)
bcrypt: Bcrypt = Bcrypt(application)
jwt: JWTManager = JWTManager(application)
# JWT Config Links
# - https://flask-jwt-extended.readthedocs.io/en/stable/options.html
# - https://flask-jwt-extended.readthedocs.io/en/3.0.0_release/tokens_in_cookies/
application.config["JWT_SECRET_KEY"] = JWT_SECRET_KEY
application.config["JWT_COOKIE_DOMAIN"] = JWT_COOKIE_DOMAIN
application.config["JWT_TOKEN_LOCATION"] = ["cookies"]
application.config["JWT_ACCESS_COOKIE_PATH"] = "/api/"
application.config["JWT_COOKIE_SAMESITE"] = "None"
application.config["JWT_COOKIE_CSRF_PROTECT"] = True
# Only allow JWT cookies to be sent over https. In production, this
# should likely be True
application.config["JWT_COOKIE_SECURE"] = True

application.register_blueprint(auth_blueprint)
application.register_blueprint(line_items_blueprint)
application.register_blueprint(events_blueprint)
application.register_blueprint(monthly_breakdown_blueprint)
application.register_blueprint(venmo_blueprint)
application.register_blueprint(splitwise_blueprint)
application.register_blueprint(manual_transaction_blueprint)
application.register_blueprint(stripe_blueprint)
application.register_blueprint(investments)
application.register_blueprint(tags_blueprint)
application.register_blueprint(event_hints_blueprint)
application.register_blueprint(event_suggestions_blueprint)
application.register_blueprint(categories_blueprint)


@application.error_processor
def handle_apiflask_error(error):
    """Map APIFlask's default {"message": "..."} error shape to {"error": "..."} for consistency."""
    message = error.message
    # Schema validation failures name each bad field, since the client shows this message as is
    if message == current_app.config["VALIDATION_ERROR_DESCRIPTION"]:
        message = "; ".join(
            f"{field}: {' '.join(problems)}" for fields in error.detail.values() for field, problems in fields.items()
        )
    return {"error": message}, error.status_code, error.headers


@application.errorhandler(Exception)
def handle_unexpected_error(err):
    # Let HTTP exceptions (404, 401, etc.) pass through with their original status codes
    if isinstance(err, HTTPException):
        return err.get_response()
    logger.exception("Unhandled exception", exc_info=err)
    return {"error": "Internal server error"}, 500


# Register a callback function that loads a user from your database whenever
# a protected route is accessed. This should return any python object on a
# successful lookup, or None if the lookup failed for any reason (for example
# if the user has been deleted from the database).
@jwt.user_lookup_loader
def user_lookup_callback(_jwt_header: Dict[str, Any], jwt_data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    user_id: str = jwt_data["sub"]
    return get_user_by_id(user_id)


@application.get("/api/")
@application.output(MessageResponse)
def index_api():
    return MessageResponse(message="Welcome to Budgit API")


@application.get("/api/refresh/scheduled")
@application.output(MessageResponse)
@application.doc(responses={401: {"description": "Missing or wrong X-Refresh-Secret"}})
def schedule_refresh_api():
    # This endpoint is called by an unauthenticated cron, so it's protected by a
    # shared secret header instead of a JWT. compare_digest prevents timing attacks.
    provided_secret = request.headers.get("X-Refresh-Secret", "")
    if not SCHEDULED_REFRESH_SECRET or not secrets.compare_digest(provided_secret, SCHEDULED_REFRESH_SECRET):
        abort(401, message="Unauthorized")

    logger.info("Initiating scheduled refresh at " + str(datetime.now()))
    try:
        refresh_all()
        create_consistent_line_items()
        generate_event_suggestions()
    except Exception as e:
        logger.error("Error refreshing all: " + str(e))
        abort(500, message="Refresh failed")
    return MessageResponse(message="success")


@application.post("/api/refresh/all")
@application.output(LineItemListResponse)
@application.doc(security=SECURITY)
@jwt_required()
def refresh_all_api():
    """Sync every source, then return the Inbox."""
    refresh_all()
    create_consistent_line_items()
    user_id = get_current_user()["id"]
    generate_event_suggestions(user_id)
    line_items: List[Dict[str, Any]] = all_line_items(
        only_line_items_to_review=True,
        suggestion_user_id=user_id,
    )
    return {"data": line_items}


@application.post("/api/refresh/account")
@application.input(RefreshAccountIn, arg_name="body")
@application.output(MessageResponse)
@application.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def refresh_single_account_api(body: RefreshAccountIn):
    """
    Refresh data for a single connected account.

    For Stripe accounts: refreshes transactions for the specific account.
    For Venmo/Splitwise: refreshes all data (user-level integrations).
    """
    try:
        if body.source == "stripe":
            refresh_transactions(body.account_id)
            stripe_to_line_items()
        elif body.source == "venmo":
            refresh_venmo()
            venmo_to_line_items()
        else:
            refresh_splitwise()
            splitwise_to_line_items()

        generate_event_suggestions(get_current_user()["id"])
    except Exception as e:
        logger.error(f"Error refreshing account {body.account_id}: {str(e)}")
        abort(500, message=str(e))
    return MessageResponse(message="success")


@application.get("/api/connected_accounts")
@application.output(ConnectedAccountListResponse)
@application.doc(security=SECURITY)
@jwt_required()
def get_connected_accounts_api():
    connected_accounts: List[Dict[str, Any]] = []
    # # venmo
    profile: User | None = get_venmo_client().my_profile()
    if profile is None:
        raise Exception("Failed to get Venmo profile")
    connected_accounts.append({"venmo": [profile.username]})
    # splitwise
    connected_accounts.append(
        {
            "splitwise": [
                f"{splitwise_client.getCurrentUser().getFirstName()} {splitwise_client.getCurrentUser().getLastName()}"
            ]
        }
    )
    # stripe
    bank_accounts: List[Dict[str, Any]] = get_all_bank_accounts(None)
    connected_accounts.append({"stripe": bank_accounts})
    return {"data": connected_accounts}


@application.get("/api/payment_methods")
@application.output(PaymentMethodListResponse)
@application.doc(security=SECURITY)
@jwt_required()
def get_payment_methods_api():
    """Get all payment methods."""
    from models.database import SessionLocal
    from models.sql_models import PaymentMethod

    with SessionLocal.begin() as db:
        payment_methods = db.query(PaymentMethod).all()
        result = [
            {
                "id": pm.id,
                "name": pm.name,
                "type": pm.type,
                "is_active": pm.is_active,
            }
            for pm in payment_methods
        ]
        return {"data": result}


# TODO: Need to add webhooks for updates after the server has started


def refresh_all() -> None:
    logger.info("Refreshing All Data")
    refresh_splitwise()
    refresh_venmo()
    refresh_stripe()
    refresh_investment_prices()


def create_consistent_line_items() -> None:
    logger.info("Creating Consistent Line Items")
    splitwise_to_line_items()
    venmo_to_line_items()
    stripe_to_line_items()
    # Note: Manual transactions don't need refresh - they're created directly when user submits
    logger.info("Created consistent line items")


if __name__ == "__main__":
    application.config["CORS_HEADERS"] = "Content-Type"
    application.config["ENV"] = "development"
    application.config["DEBUG"] = True
    application.config["TESTING"] = True
    application.debug = True
    # constants.py already chose .env or sandbox.env; Flask's own .env loading would bypass that choice
    application.run(host="dev.localhost", port=4242, load_dotenv=False)
