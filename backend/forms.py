from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictBool


class Form(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class Credentials(BaseModel):
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(default="", max_length=48)
    setup: bool = False


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=128, repr=False)
    new_password: str = Field(min_length=15, max_length=128, repr=False)
    confirm_password: str = Field(min_length=15, max_length=128, repr=False)


class Person(Form):
    name: str = Field(min_length=1, max_length=48)
    phone: str = Field(pattern=r"^[0-9]{10}$")


class NewAuction(Form):
    name: str = Field(min_length=1, max_length=72)
    value: int = Field(gt=0, le=1000000000)
    minimum: int = Field(ge=0)
    step: int = Field(gt=0)
    seconds: int = Field(ge=10, le=86400)
    keep: int = Field(ge=1, le=1440)
    pool: list[int] = Field(min_length=1, max_length=200)

    group_id: int | None = None
    hidden: bool = False
    buffer: int = Field(default=0, ge=0, le=600)


class Login(Form):
    phone: str = Field(pattern=r"^[0-9]{10}$")
    pin: str | None = Field(None, pattern=r"^[0-9]{4}$")


class Cycle(Form):
    cycle: int = Field(default=0, ge=0, strict=True)


class Offer(Cycle):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(default=0, ge=0, strict=True)
    amount: int = Field(strict=True, gt=0, le=1000000000)
    key: UUID
    confirmed: StrictBool
    # None means the user reviewed the opening bid, before any offer was made.
    expected_bid_id: int | None = Field(gt=0, strict=True)


class HostOffer(Offer):
    member_id: int = Field(gt=0, strict=True)


class Number(Cycle):
    number: int = Field(strict=True, ge=1, le=99)
