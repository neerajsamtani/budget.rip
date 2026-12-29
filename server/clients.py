import stripe
from splitwise import Splitwise
from venmo_api import Client

from constants import (
    SANDBOX,
    SPLITWISE_API_KEY,
    SPLITWISE_CONSUMER_KEY,
    SPLITWISE_CONSUMER_SECRET,
    STRIPE_API_KEY,
    STRIPE_API_VERSION,
    VENMO_ACCESS_TOKEN,
)

_venmo_client = None


def get_venmo_client():
    global _venmo_client
    if _venmo_client is None:
        _venmo_client = Client(access_token=VENMO_ACCESS_TOKEN)
    return _venmo_client


if SANDBOX:
    from sandbox.fakes import FakeSplitwiseClient, FakeStripeHTTPClient, FakeVenmoClient

    _venmo_client = FakeVenmoClient()
    splitwise_client = FakeSplitwiseClient()
    stripe.default_http_client = FakeStripeHTTPClient()
else:
    splitwise_client = Splitwise(SPLITWISE_CONSUMER_KEY, SPLITWISE_CONSUMER_SECRET, api_key=SPLITWISE_API_KEY)
stripe.api_key = STRIPE_API_KEY
stripe.api_version = STRIPE_API_VERSION
# None lets the real client create its own connection; in sandbox mode both Stripe APIs share the fake
stripe_client = stripe.StripeClient(
    api_key=STRIPE_API_KEY, stripe_version=STRIPE_API_VERSION, http_client=stripe.default_http_client
)


def daily_prices(symbol, start, end):
    import requests

    from constants import TIINGO_API_KEY

    if SANDBOX:
        from sandbox.fakes import fake_daily_prices

        return fake_daily_prices(symbol, start, end)
    if not TIINGO_API_KEY:
        return []
    response = requests.get(
        f"https://api.tiingo.com/tiingo/daily/{symbol.replace('.', '-')}/prices",
        headers={"Authorization": f"Token {TIINGO_API_KEY}"},
        params={"startDate": start.isoformat(), "endDate": end.isoformat()},
        timeout=(3, 8),
        allow_redirects=False,
    )
    response.raise_for_status()
    return response.json()
