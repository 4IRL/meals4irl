from typing import TYPE_CHECKING, Optional, get_args

from pydantic import ValidationInfo, field_validator
from sqlmodel import Column, Field, Relationship, SQLModel

from enums import ContainerUnit, countUnitsEnum

from ._column_types import values_stored_enum
from ._validators import reject_non_finite

if TYPE_CHECKING:
    from .ingredient import Ingredient
    from .store import Store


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

    `ingredient_id` is optional: non-food items such as paper towels have no
    ingredient. `store_id`/`storeOrder` place the product in a store's shopping
    order.
    """
    barcode: str | None = Field(default=None, unique=True, index=True)
    # BarcodeDetector format that produced the code, e.g. "ean_13" / "upc_a".
    format: str | None = None
    name: str
    brand: str | None = None
    description: str | None = None
    containerSize: float = Field(default=1, gt=0)
    # Union-typed (mass | volume | count): Pydantic validates the closed
    # vocabulary; the values-stored column keeps DB storage as member values
    # ('ozm'/'ea'). Default fixed from the never-valid "each" to
    # countUnitsEnum.EACH ("ea"), matching ProductCreateForm.tsx's own default.
    containerUnit: ContainerUnit = Field(
        default=countUnitsEnum.EACH,
        sa_column=Column(
            values_stored_enum(*get_args(ContainerUnit)),
            nullable=False,
        ),
    )

    ingredient_id: int | None = Field(default=None, foreign_key="ingredient.id")
    store_id: int | None = Field(default=None, foreign_key="store.id")
    # Position within its store's aisle order; null sorts to the top. Meaningful only within `store_id`.
    storeOrder: float | None = None

    normalize_barcode = field_validator("barcode", mode="before")(_normalize_barcode)
    reject_non_finite_store_order = field_validator("storeOrder")(reject_non_finite)


class Product(ProductBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    # Required for SQLAlchemy UnitOfWork to flush ingredient before product.
    ingredient: Optional["Ingredient"] = Relationship()
    # Required for SQLAlchemy UnitOfWork to flush store before product.
    store: Optional["Store"] = Relationship()


class ProductCreate(ProductBase):
    pass


class ProductPublic(ProductBase):
    id: int


class ProductBarcodeMove(SQLModel):
    """Body of `POST /product/{id}/barcode`: moves a barcode onto a Product,
    clearing it from any other owner. A blank barcode normalizes to None and the
    `str` type rejects it (422), so a move never stores a null barcode."""
    barcode: str
    format: str | None = None

    normalize_barcode = field_validator("barcode", mode="before")(_normalize_barcode)


class ProductUpdate(SQLModel):
    barcode: str | None = None
    format: str | None = None
    name: str | None = None
    brand: str | None = None
    description: str | None = None
    containerSize: float | None = Field(default=None, gt=0)
    containerUnit: ContainerUnit | None = None
    ingredient_id: int | None = None
    store_id: int | None = None
    storeOrder: float | None = None

    # ProductUpdate subclasses SQLModel directly (not ProductBase), so PUT
    # payloads need the same barcode normalization applied explicitly.
    normalize_barcode = field_validator("barcode", mode="before")(_normalize_barcode)
    reject_non_finite_store_order = field_validator("storeOrder")(reject_non_finite)

    @field_validator("name", "containerSize", "containerUnit", mode="before")
    @classmethod
    def reject_null_for_required_field(cls, raw_value: object, info: ValidationInfo) -> object:
        if raw_value is None:
            raise ValueError(f"{info.field_name} cannot be null")
        return raw_value
