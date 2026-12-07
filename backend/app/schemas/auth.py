"""Request/response models for sign-up, sign-in and the user's profile."""

import re
from typing import Annotated
from uuid import UUID

from pydantic import AfterValidator, BaseModel, Field, StringConstraints, model_validator

from app.schemas.common import text

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _email(value: str) -> str:
    value = value.strip().lower()
    if not _EMAIL.match(value):
        raise ValueError("Enter a valid email address.")
    return value


Email = Annotated[str, StringConstraints(max_length=254), AfterValidator(_email)]
# 72 bytes is bcrypt's limit, which Supabase Auth uses for password hashes.
Password = Annotated[str, Field(min_length=8, max_length=72)]
Name = text(1, 60)
Institution = text(0, 80)


class SignUpRequest(BaseModel):
    name: Name
    email: Email
    password: Password


class SignInRequest(BaseModel):
    email: Email
    # No length rule on sign-in: an old password must still be accepted.
    password: Annotated[str, Field(min_length=1, max_length=200)]


class RefreshRequest(BaseModel):
    refresh_token: Annotated[str, Field(min_length=1, max_length=2000)]


class AuthUser(BaseModel):
    id: UUID
    email: str
    name: str = ""
    institution: str = ""


class AuthSession(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    # Unix time (seconds) when the access token expires.
    expires_at: int
    user: AuthUser


class SignUpResponse(BaseModel):
    """`session` is null when the project requires email confirmation first."""

    session: AuthSession | None
    confirmation_required: bool
    message: str


class ProfileUpdate(BaseModel):
    name: Name | None = None
    institution: Institution | None = None

    @model_validator(mode="after")
    def at_least_one_field(self) -> "ProfileUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("name cannot be null.")
        return self
