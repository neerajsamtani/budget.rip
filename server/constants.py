import os
from pathlib import Path

from dotenv import load_dotenv

from helpers import iso_8601_to_posix

# Sandbox mode runs the app on a throwaway database with fake Venmo/Splitwise/Stripe clients, so it reads the
# committed sandbox.env instead of .env and never sees real credentials. Shell variables still take precedence.
SANDBOX = os.getenv("BUDGIT_SANDBOX") == "1"
load_dotenv(Path(__file__).parent / "sandbox.env" if SANDBOX else None)

# Test mode flag - set by conftest.py before any imports
TESTING = os.getenv("TESTING", "false").lower() == "true"

LIMIT = 1000
BATCH_SIZE = 1000

# Stripe customer configuration - used when creating new customers
STRIPE_CUSTOMER_EMAIL = os.getenv("STRIPE_CUSTOMER_EMAIL", "")
STRIPE_CUSTOMER_NAME = os.getenv("STRIPE_CUSTOMER_NAME", "")
MOVING_DATE = "2022-08-03T00:00:00Z"
MOVING_DATE_POSIX = iso_8601_to_posix(MOVING_DATE)
GATED_USERS = ["neerajjsamtani@gmail.com"]
USER_FIRST_NAME = "Neeraj"
PARTIES_TO_IGNORE = ["Pink Palace Babes", "Nyusha", "John Jonah"]
STRIPE_API_KEY = os.getenv("STRIPE_LIVE_API_SECRET_KEY")
STRIPE_API_VERSION = "2026-10-28.preview; financial_connections_transaction_enrichments_preview=v1"
STRIPE_CUSTOMER_ID = os.getenv("STRIPE_CUSTOMER_ID")
DATABASE_HOST = os.getenv("DATABASE_HOST")
DATABASE_PORT = os.getenv("DATABASE_PORT", "5432")
DATABASE_USERNAME = os.getenv("DATABASE_USERNAME")
DATABASE_PASSWORD = os.getenv("DATABASE_PASSWORD")
DATABASE_NAME = os.getenv("DATABASE_NAME")
DATABASE_SSL_MODE = os.getenv("DATABASE_SSL_MODE", "prefer")


def get_database_display_url():
    """Returns a safe-to-log database URL with masked password."""
    user = DATABASE_USERNAME or "(unset)"
    host = DATABASE_HOST or "(unset)"
    name = DATABASE_NAME or "(unset)"
    return f"postgresql://{user}:***@{host}:{DATABASE_PORT}/{name}"


VENMO_ACCESS_TOKEN = os.getenv("VENMO_ACCESS_TOKEN")
SPLITWISE_CONSUMER_KEY = os.getenv("SPLITWISE_CONSUMER_KEY")
SPLITWISE_CONSUMER_SECRET = os.getenv("SPLITWISE_CONSUMER_SECRET")
SPLITWISE_API_KEY = os.getenv("SPLITWISE_API_KEY")
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")
# Shared secret required in the X-Refresh-Secret header to trigger the scheduled refresh endpoint
SCHEDULED_REFRESH_SECRET = os.getenv("SCHEDULED_REFRESH_SECRET")
JWT_COOKIE_DOMAIN = os.getenv("JWT_COOKIE_DOMAIN")
# CORS configuration - comma-separated list of allowed origins
CORS_ALLOWED_ORIGINS = os.getenv("CORS_ALLOWED_ORIGINS", "http://dev.localhost:5173").split(",")
# Logging configuration
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")
SMALLEST_EPOCH_TIME = float(0)
LARGEST_EPOCH_TIME = float(9999999999)

TIINGO_API_KEY = "" if SANDBOX or TESTING else os.getenv("TIINGO_API_KEY", "").strip()
