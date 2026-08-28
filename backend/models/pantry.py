from datetime import date
from typing import TYPE_CHECKING

from pydantic import ValidationInfo, field_validator
from sqlmodel import Column, Date, Field, Relationship, SQLModel

from enums import ContainerUnit, eachUnitsEnum, massUnitsEnum, volumeUnitsEnum

from ._column_types import values_stored_enum

if TYPE_CHECKING:
    from .ingredient import Ingredient


class PantryItemBase(SQLModel):
    # Fractional stock is allowed (e.g. half a jar) — grocery math computes
    # need as `required − qty × containerSize`. qty=0 is valid (out of stock);
    # negatives are rejected.
    qty: float = Field(ge=0)
    containerSize: float = Field(gt=0)
    # Union-typed (mass | volume | each): Pydantic validates the closed vocabulary;
    # the values-stored column keeps DB storage as member values ('ozm'/'jar').
    containerUnit: ContainerUnit = Field(
        sa_column=Column(
            values_stored_enum(massUnitsEnum, volumeUnitsEnum, eachUnitsEnum),
            nullable=False,
        )
    )
    lastStocked: date
    brand: str | None = None
    store: str | None = None
    expiryDate: date | None = None
    # Soft-delete flag: archived items keep `listed=False` instead of being DELETEd.
    listed: bool = True

    ingredient_id: int = Field(foreign_key="ingredient.id")
    product_id: int | None = Field(default=None, foreign_key="product.id")
    room_id: int | None = Field(default=None, foreign_key="room.id")


class PantryItem(PantryItemBase, table=True):
    id: int | None = Field(default=None, primary_key=True)
    # Override forces an explicit NOT NULL DATE column; sa_column must live on the table class, not the Base.
    lastStocked: date = Field(sa_column=Column(Date, nullable=False))

    # Required for SQLAlchemy UnitOfWork to flush ingredient before pantryitem.
    ingredient: "Ingredient" = Relationship()


class PantryItemCreate(PantryItemBase):
    pass


class PantryItemPublic(PantryItemBase):
    id: int


class PantryItemUpdate(SQLModel):
    qty: float | None = Field(default=None, ge=0)
    containerSize: float | None = Field(default=None, gt=0)
    containerUnit: ContainerUnit | None = None
    lastStocked: date | None = None
    brand: str | None = None
    store: str | None = None
    expiryDate: date | None = None
    listed: bool | None = None
    ingredient_id: int | None = None
    product_id: int | None = None
    room_id: int | None = None

    @field_validator("qty", "containerSize", "containerUnit", "ingredient_id", "lastStocked", "listed", mode="before")
    @classmethod
    def reject_null_for_required_field(cls, raw_value: object, info: ValidationInfo) -> object:
        if raw_value is None:
            raise ValueError(f"{info.field_name} cannot be null")
        return raw_value
