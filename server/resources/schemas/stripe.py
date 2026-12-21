from pydantic import BaseModel, RootModel


class BankAccountOut(BaseModel):
    id: str
    institution_name: str
    display_name: str | None
    last4: str | None
    status: str
    can_relink: bool | None = None


class BankAccountIn(BaseModel):
    """A Stripe Financial Connections account, as Stripe.js returns it; other fields are ignored."""

    id: str
    institution_name: str
    display_name: str | None = None
    last4: str | None = None
    status: str = "active"
    category: str | None = None
    subcategory: str | None = None
    replaces: str | None = None  # Previous account ID, or "new" to keep separate


class BankAccountsIn(RootModel[list[BankAccountIn]]):
    pass


class AccountChoice(BaseModel):
    id: str
    label: str


class BankAccountListResponse(BaseModel):
    choices: dict[str, list[AccountChoice]] = {}
    data: list[BankAccountOut]


class AccountBalanceOut(BaseModel):
    id: str
    name: str
    balance: float | None
    currency: str | None
    as_of: int | None  # UNIX timestamp in seconds
    status: str
    can_relink: bool


class AccountBalancesResponse(BaseModel):
    # Keyed by account ID
    data: dict[str, AccountBalanceOut]


class SubscribeIn(BaseModel):
    account_id: str


class SubscribeOut(BaseModel):
    transaction_refresh_status: str


class SubscribeResponse(BaseModel):
    data: SubscribeOut


class SessionOut(BaseModel):
    client_secret: str


class SessionResponse(BaseModel):
    data: SessionOut


class RelinkOut(BaseModel):
    relink_required: bool
    # Opens Stripe's relink flow; null when the account doesn't need relinking
    client_secret: str | None = None


class RelinkResponse(BaseModel):
    data: RelinkOut
