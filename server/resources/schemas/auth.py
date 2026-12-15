from pydantic import BaseModel, Field


class SignupIn(BaseModel):
    first_name: str = Field(min_length=1)
    last_name: str = Field(min_length=1)
    email: str = Field(min_length=1)
    password: str = Field(min_length=1)


class LoginIn(BaseModel):
    email: str = Field(min_length=1)
    password: str = Field(min_length=1)


class UserOut(BaseModel):
    id: str
    email: str
    first_name: str
    last_name: str


class UserResponse(BaseModel):
    data: UserOut
