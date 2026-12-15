from decimal import Decimal

from pydantic import BaseModel


class ManualTransactionCreateIn(BaseModel):
    date: str  # YYYY-MM-DD
    person: str
    description: str
    amount: Decimal
    payment_method_id: str


class ManualTransactionOut(BaseModel):
    transaction_id: str


class ManualTransactionCreateResponse(BaseModel):
    message: str
    data: ManualTransactionOut
