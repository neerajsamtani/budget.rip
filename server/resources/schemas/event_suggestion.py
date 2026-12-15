from pydantic import BaseModel


class EventSuggestionAcceptIn(BaseModel):
    """Overrides for the suggested title and category."""

    name: str | None = None
    category_id: str | None = None
