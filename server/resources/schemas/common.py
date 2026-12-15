from pydantic import BaseModel

SECURITY = [{"jwtCookie": []}]


class MessageResponse(BaseModel):
    message: str


class ErrorResponse(BaseModel):
    error: str


ERROR_RESPONSES = {
    400: {"description": "Bad request", "schema": ErrorResponse},
    404: {"description": "Not found", "schema": ErrorResponse},
}
