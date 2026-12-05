import re

from pydantic import ValidationInfo, field_validator
from sqlmodel import Field, SQLModel

HEX_COLOR_PATTERN = re.compile(r"^#[0-9a-fA-F]{6}$")


def _validate_hex_color(raw_value: object) -> object:
    # None passes through so StoreUpdate's reject-null validator owns that message.
    if raw_value is None or (isinstance(raw_value, str) and HEX_COLOR_PATTERN.fullmatch(raw_value)):
        return raw_value
    raise ValueError("color must be a #rrggbb hex code")


def _strip_non_blank_name(raw_value: object) -> object:
    # None passes through, as in `_validate_hex_color`: StoreUpdate's reject-null validator owns that message.
    if not isinstance(raw_value, str):
        return raw_value
    stripped_name = raw_value.strip()
    if not stripped_name:
        raise ValueError("name cannot be blank")
    return stripped_name


class StoreBase(SQLModel):
    """A shop the household buys from; Products point at it via `product.store_id`."""
    name: str = Field(unique=True)
    color: str  # "#rrggbb", e.g. "#2e7d32"

    validate_color = field_validator("color", mode="after")(_validate_hex_color)
    validate_name = field_validator("name", mode="after")(_strip_non_blank_name)


class Store(StoreBase, table=True):
    id: int | None = Field(default=None, primary_key=True)


class StoreCreate(StoreBase):
    pass


class StorePublic(StoreBase):
    id: int


class StoreUpdate(SQLModel):
    name: str | None = None
    color: str | None = None

    validate_color = field_validator("color", mode="after")(_validate_hex_color)
    validate_name = field_validator("name", mode="after")(_strip_non_blank_name)

    @field_validator("name", "color", mode="before")
    @classmethod
    def reject_null_for_required_field(cls, raw_value: object, info: ValidationInfo) -> object:
        if raw_value is None:
            raise ValueError(f"{info.field_name} cannot be null")
        return raw_value
