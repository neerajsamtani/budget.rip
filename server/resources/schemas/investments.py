from typing import Literal

from pydantic import BaseModel, Field


class FidelityFile(BaseModel):
    csv: str = Field(min_length=1, max_length=5_000_000)


class Activity(BaseModel, frozen=True):
    date: str
    kind: Literal["Deposit", "Withdrawal", "Buy", "Sell", "Dividend", "Reinvestment", "Core transfer", "Fee", "Other"]
    symbol: str
    amount_minor: int
    quantity: str | None
    price: str | None
    cost_basis: str | None
    source: Literal["Stripe", "Fidelity", "Both"]
    description: str


class InvestmentBalance(BaseModel):
    date: str
    value: int


class DailyPrice(BaseModel):
    date: str
    close: float
    split_factor: float


class InvestmentHistory(BaseModel):
    pricing_enabled: bool
    prices: dict[str, list[DailyPrice]]
    balances: list[InvestmentBalance]
    activity: list[Activity]
    imported: int


class InvestmentResponse(BaseModel):
    data: InvestmentHistory
