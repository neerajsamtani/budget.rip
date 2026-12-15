from pydantic import BaseModel, Field

from resources.schemas.line_item import SuggestionMetadata, SuggestionSource


class EventHintOut(BaseModel):
    id: str
    name: str
    cel_expression: str
    prefill_name: str
    prefill_category: str | None
    prefill_category_id: str | None
    display_order: int
    is_active: bool


class EventHintCreateIn(BaseModel):
    name: str = Field(min_length=1)
    cel_expression: str = Field(min_length=1)
    prefill_name: str = Field(min_length=1)
    prefill_category_id: str | None = None
    is_active: bool = True


class EventHintUpdateIn(BaseModel):
    """Only the fields sent are changed; a null prefill_category_id clears the category."""

    name: str | None = None
    cel_expression: str | None = None
    prefill_name: str | None = None
    prefill_category_id: str | None = None
    is_active: bool | None = None


class EventHintReorderIn(BaseModel):
    hint_ids: list[str] = Field(min_length=1)


class EventHintEvaluateIn(BaseModel):
    line_item_ids: list[str] = []


class CelValidateIn(BaseModel):
    cel_expression: str = ""


class EventHintSuggestionOut(BaseModel):
    name: str
    category: str | None
    category_id: str | None = None
    matched_hint_id: str | None
    matched_hint_name: str | None
    source: SuggestionSource
    source_metadata: SuggestionMetadata


class EventHintSuggestionResult(BaseModel):
    suggestion: EventHintSuggestionOut | None


class CelValidationResult(BaseModel):
    is_valid: bool
    error: str | None = None


class EventHintListResponse(BaseModel):
    data: list[EventHintOut]


class EventHintSingleResponse(BaseModel):
    data: EventHintOut


class EventHintSuggestionResponse(BaseModel):
    data: EventHintSuggestionResult


class CelValidationResponse(BaseModel):
    data: CelValidationResult
