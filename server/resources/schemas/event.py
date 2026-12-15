from pydantic import BaseModel, Field

from constants import LARGEST_EPOCH_TIME, SMALLEST_EPOCH_TIME


class EventOut(BaseModel):
    id: str
    name: str
    category: str
    amount: float
    date: float  # UNIX timestamp in seconds
    line_items: list[str]
    tags: list[str]
    is_duplicate_transaction: bool


class EventListQuery(BaseModel):
    # UNIX timestamps in seconds
    start_time: float = SMALLEST_EPOCH_TIME
    end_time: float = LARGEST_EPOCH_TIME
    limit: int | None = None
    offset: int = 0


class EventCreateIn(BaseModel):
    name: str
    category: str
    line_items: list[str] = Field(min_length=1)
    date: str | None = None  # YYYY-MM-DD; defaults to the earliest line item's date
    is_duplicate_transaction: bool = False
    tags: list[str] = []


class EventUpdateIn(BaseModel):
    """Omitted fields keep their current values, except date, which defaults to the earliest line item's."""

    name: str | None = None
    category: str | None = None
    line_items: list[str] = Field(min_length=1)
    date: str | None = None
    is_duplicate_transaction: bool | None = None
    tags: list[str] | None = None


class EventListResponse(BaseModel):
    data: list[EventOut]
    total: float


class EventSingleResponse(BaseModel):
    data: EventOut
