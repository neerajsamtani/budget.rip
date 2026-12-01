from pydantic import BaseModel


class CreateAccountsIn(BaseModel):
    account_ids: list[str]


class CreateAccountsOut(BaseModel):
    linked_account_ids: list[str]
    failed_account_ids: list[str]


class CreateAccountsResponse(BaseModel):
    data: CreateAccountsOut
