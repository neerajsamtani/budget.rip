from datetime import date
from decimal import Decimal
from typing import Literal, TypedDict

from pydantic import BaseModel


class StripeCategoryLabel(TypedDict):
    primary_label: str
    detailed_label: str | None


# A TypedDict so only the keys a suggestion has are sent, instead of every key as null
class SuggestionMetadata(TypedDict, total=False):
    """Why a suggestion was made. Empty for a rule match; Stripe's labels for a Stripe category."""

    mapping_version: int
    primary_label: str
    detailed_label: str | None
    confidence_level: str
    # Group suggestions: how many items were selected and the distinct labels that agreed
    selected_count: int
    labels: list[StripeCategoryLabel]
    name_hint_id: str
    name_hint_name: str


SuggestionSource = Literal["event_hint", "stripe_personal_finance"]


class EventSuggestionOut(BaseModel):
    id: str
    name: str
    # Null when the suggested category was deleted; the user must pick another before accepting
    category_id: str | None
    category: str | None
    matched_hint_name: str | None
    active_hint_id: str | None = None
    source: SuggestionSource
    source_metadata: SuggestionMetadata | None


class LineItemOut(BaseModel):
    id: str
    transaction_id: str
    source: str
    source_label: str
    date: float  # UNIX timestamp in seconds
    payment_method_id: str
    payment_method: str
    description: str
    amount: float
    responsible_party: str | None
    notes: str | None
    is_manual: bool
    event_id: str | None = None
    # Only on lists that ask for suggestions
    event_suggestion: EventSuggestionOut | None = None


class LineItemListQuery(BaseModel):
    only_line_items_to_review: bool = False
    payment_method: str | None = None
    # Matches description, person or amount
    search: str | None = None
    # Inclusive, in UTC
    start_date: date | None = None
    end_date: date | None = None
    limit: int | None = None
    offset: int = 0


class LineItemUpdateIn(BaseModel):
    date: str  # YYYY-MM-DD
    responsible_party: str | None
    description: str
    amount: Decimal
    payment_method_id: str
    notes: str | None = None


class LineItemListResponse(BaseModel):
    data: list[LineItemOut]


class LineItemPageResponse(LineItemListResponse):
    total: float


class LineItemSingleResponse(BaseModel):
    data: LineItemOut
