from pydantic import BaseModel


class MonthlyAmount(BaseModel):
    date: str  # m-YYYY
    amount: float


class MonthlyBreakdownResponse(BaseModel):
    # Each category's spending for every month from the first to the last, oldest first
    data: dict[str, list[MonthlyAmount]]
