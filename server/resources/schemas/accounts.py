from typing import Literal, TypedDict

from pydantic import BaseModel

from resources.schemas.stripe import BankAccountOut


# A TypedDict so each entry carries only its own source's key, not the others as null
class ConnectedAccountOut(TypedDict, total=False):
    """One source's accounts."""

    venmo: list[str]
    splitwise: list[str]
    stripe: list[BankAccountOut]


class ConnectedAccountListResponse(BaseModel):
    data: list[ConnectedAccountOut]


class PaymentMethodOut(BaseModel):
    id: str
    name: str
    type: str
    is_active: bool


class PaymentMethodListResponse(BaseModel):
    data: list[PaymentMethodOut]


class RefreshAccountIn(BaseModel):
    account_id: str
    source: Literal["stripe", "venmo", "splitwise"]
