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
