from typing import TYPE_CHECKING, Optional

from pydantic import ValidationInfo, field_validator
from sqlmodel import Field, Relationship, SQLModel

if TYPE_CHECKING:
    from .ingredient import Ingredient


def _normalize_barcode(raw_value: object) -> object:
    """Strip whitespace and coerce empty/whitespace-only barcodes to None so a
    blank string never consumes the UNIQUE(barcode) slot."""
    if isinstance(raw_value, str):
        stripped = raw_value.strip()
        return stripped or None
    return raw_value


class ProductBase(SQLModel):
    """A specific purchasable item, usually identified by barcode, carrying its
    package size (`containerSize` + `containerUnit`). Linked to an `Ingredient`
    so grocery-list generation can translate pantry stock into ingredient terms.

    `barcode` is nullable to allow future non-barcoded products; SQLite permits
    multiple NULLs under a UNIQUE constraint, so uniqueness applies only to rows
    that actually carry a barcode.

    `ingredient_id` is required: every product must map to an ingredient for
    grocery-list generation. The ProductCreateForm UI enforces this constraint.
    """
    barcode: str | None = Field(default=None, unique=True, index=True)
    # BarcodeDetector format that produced the code, e.g. "ean_13" / "upc_a".
    format: str | None = None
    name: str
    brand: str | None = None
    description: str | None = None
    containerSize: float = Field(default=1, gt=0)
    containerUnit: str = "each"

    ingredient_id: int = Field(foreign_key="ingredient.id")

    normalize_barcode = field_validator("barcode", mode="before")(_normalize_barcode)


class Product(ProductBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    # Required for SQLAlchemy UnitOfWork to flush ingredient before product.
    # Optional[] (not `| None`): a forward-ref string can't be combined with
    # `| None` at runtime without `from __future__ import annotations`.
    ingredient: Optional["Ingredient"] = Relationship()


class ProductCreate(ProductBase):
    pass


class ProductPublic(ProductBase):
    id: int


class ProductUpdate(SQLModel):
    barcode: str | None = None
    format: str | None = None
    name: str | None = None
    brand: str | None = None
    description: str | None = None
    containerSize: float | None = Field(default=None, gt=0)
    containerUnit: str | None = None
    ingredient_id: int | None = None

    # ProductUpdate subclasses SQLModel directly (not ProductBase), so PUT
    # payloads need the same barcode normalization applied explicitly.
    normalize_barcode = field_validator("barcode", mode="before")(_normalize_barcode)

    @field_validator("name", "containerSize", "containerUnit", "ingredient_id", mode="before")
    @classmethod
    def reject_null_for_required_field(cls, raw_value: object, info: ValidationInfo) -> object:
        if raw_value is None:
            raise ValueError(f"{info.field_name} cannot be null")
        return raw_value
