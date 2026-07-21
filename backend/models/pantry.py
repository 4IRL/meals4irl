from datetime import date
from typing import TYPE_CHECKING

from pydantic import field_validator
from sqlmodel import Column, Date, Field, Relationship, SQLModel

if TYPE_CHECKING:
    from .ingredient import Ingredient


class PantryItemBase(SQLModel):
    # Fractional stock is allowed (e.g. half a jar) — grocery math computes
    # need as `required − qty × containerSize`. qty=0 is valid (out of stock);
    # negatives are rejected.
    qty: float = Field(ge=0)
    containerSize: float = Field(gt=0)
    containerUnit: str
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
    containerUnit: str | None = None
    lastStocked: date | None = None
    brand: str | None = None
    store: str | None = None
    expiryDate: date | None = None
    listed: bool | None = None
    ingredient_id: int | None = None
    product_id: int | None = None
    room_id: int | None = None

    @field_validator("lastStocked", mode="before")
    @classmethod
    def parse_last_stocked(cls, raw_value: object) -> object:
        if raw_value is None:
            raise ValueError("lastStocked cannot be null")
        return raw_value
