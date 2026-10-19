from datetime import date
from typing import TYPE_CHECKING

from pydantic import ValidationInfo, field_validator
from sqlmodel import Column, Date, Field, Relationship, SQLModel

# product.py never imports pantry.py, so this runtime import cannot cycle.
from .product import ProductPublic

if TYPE_CHECKING:
    from .product import Product


class PantryItemBase(SQLModel):
    # Fractional stock is allowed (e.g. half a jar) — grocery math computes
    # need as `required − qty × the Product's package size`. qty=0 is valid
    # (out of stock); negatives are rejected.
    qty: float = Field(ge=0)
    lastStocked: date
    expiryDate: date | None = None
    # Soft-delete flag: archived items keep `listed=False` instead of being DELETEd.
    listed: bool = True

    product_id: int = Field(foreign_key="product.id")
    room_id: int | None = Field(default=None, foreign_key="room.id")


class PantryItem(PantryItemBase, table=True):
    id: int | None = Field(default=None, primary_key=True)
    # Override forces an explicit NOT NULL DATE column; sa_column must live on the table class, not the Base.
    lastStocked: date = Field(sa_column=Column(Date, nullable=False))

    # Lets seeders link by attribute so the SQLAlchemy UnitOfWork inserts the Product first.
    product: "Product" = Relationship()


class PantryItemCreate(PantryItemBase):
    pass


class PantryItemPublic(PantryItemBase):
    id: int
    product: ProductPublic


class PantryItemUpdate(SQLModel):
    qty: float | None = Field(default=None, ge=0)
    lastStocked: date | None = None
    expiryDate: date | None = None
    listed: bool | None = None
    # `qty` counts packages of the linked Product, so changing `product_id`
    # alone reinterprets the stored qty against the new Product's package size
    # (no conversion happens). Send `qty` alongside to keep the stock amount.
    product_id: int | None = None
    room_id: int | None = None

    @field_validator("qty", "product_id", "lastStocked", "listed", mode="before")
    @classmethod
    def reject_null_for_required_field(cls, raw_value: object, info: ValidationInfo) -> object:
        if raw_value is None:
            raise ValueError(f"{info.field_name} cannot be null")
        return raw_value
