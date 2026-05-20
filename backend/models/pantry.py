from datetime import date

from pydantic import field_validator
from sqlmodel import Column, Date, Field, SQLModel


class PantryItemBase(SQLModel):
    qty: int
    containerSize: int = Field(gt=0)
    containerUnit: str
    lastStocked: date
    brand: str | None = None
    store: str | None = None
    expiryDate: date | None = None

    ingredient_id: int = Field(foreign_key="ingredient.id")


class PantryItem(PantryItemBase, table=True):
    id: int | None = Field(default=None, primary_key=True)
    # Override forces an explicit NOT NULL DATE column; sa_column must live on the table class, not the Base.
    lastStocked: date = Field(sa_column=Column(Date, nullable=False))


class PantryItemCreate(PantryItemBase):
    pass


class PantryItemPublic(PantryItemBase):
    id: int


class PantryItemUpdate(SQLModel):
    qty: int | None = None
    containerSize: int | None = Field(default=None, gt=0)
    containerUnit: str | None = None
    lastStocked: date | None = None
    brand: str | None = None
    store: str | None = None
    expiryDate: date | None = None
    ingredient_id: int | None = None

    @field_validator("lastStocked", mode="before")
    @classmethod
    def reject_explicit_null_lastStocked(cls, raw_value: object) -> object:
        if raw_value is None:
            raise ValueError("lastStocked cannot be null")
        return raw_value
