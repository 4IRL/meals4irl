from datetime import date
from typing import TYPE_CHECKING, Optional, Self, get_args

from pydantic import ValidationInfo, field_validator, model_validator
from sqlalchemy import CheckConstraint, ForeignKey, Integer
from sqlmodel import Column, Field, Relationship, SQLModel

from enums import IngredientLineUnit, grocerySourceEnum

from ._column_types import values_stored_enum
from ._validators import reject_non_finite

# Neither ingredient.py nor product.py imports this module, so these runtime imports cannot cycle.
from .ingredient import IngredientPublic
from .product import ProductPublic

if TYPE_CHECKING:
    from .ingredient import Ingredient
    from .product import Product


class GroceryListItemBase(SQLModel):
    """One line on the single standing grocery list (no weeks, no history).

    Each line targets exactly one of `product_id` or `ingredient_id`, and each
    Product/Ingredient has at most one line. On a product line `qty` is the
    number of containers and `unit` is NULL; on an ingredient line `qty` is the
    amount in `unit` (mass | volume | `ea`, never a packaging descriptor).
    """
    product_id: int | None = None
    ingredient_id: int | None = None
    qty: float = Field(gt=0)
    unit: IngredientLineUnit | None = None

    reject_non_finite_qty = field_validator("qty")(reject_non_finite)


class GroceryListItem(GroceryListItemBase, table=True):
    __table_args__ = (
        CheckConstraint(
            "(product_id IS NULL) <> (ingredient_id IS NULL)",
            name="ck_grocerylistitem_one_target",
        ),
        CheckConstraint(
            "(unit IS NULL) = (ingredient_id IS NULL)",
            name="ck_grocerylistitem_unit_iff_ingredient",
        ),
    )

    id: int | None = Field(default=None, primary_key=True)
    # SQLModel 0.0.14's Field has no `ondelete`, so the FK columns are declared
    # via sa_column, which must live on the table class (as on PantryItem.lastStocked).
    product_id: int | None = Field(
        default=None,
        sa_column=Column(
            Integer,
            ForeignKey("product.id", ondelete="CASCADE"),
            unique=True,
            nullable=True,
        ),
    )
    ingredient_id: int | None = Field(
        default=None,
        sa_column=Column(
            Integer,
            ForeignKey("ingredient.id", ondelete="CASCADE"),
            unique=True,
            nullable=True,
        ),
    )
    unit: IngredientLineUnit | None = Field(
        default=None,
        sa_column=Column(values_stored_enum(*get_args(IngredientLineUnit)), nullable=True),
    )
    checked: bool = False
    source: grocerySourceEnum = Field(
        default=grocerySourceEnum.MANUAL,
        sa_column=Column(values_stored_enum(grocerySourceEnum), nullable=False),
    )

    # One-way on purpose: a back-populated collection on Product/Ingredient would
    # need passive_deletes=True, or the ORM would NULL the FK on parent delete and
    # trip the one-target CHECK instead of letting the DB cascade.
    product: Optional["Product"] = Relationship()
    ingredient: Optional["Ingredient"] = Relationship()


class GroceryListItemCreate(GroceryListItemBase):
    @model_validator(mode="after")
    def check_target_and_unit(self) -> Self:
        if (self.product_id is None) == (self.ingredient_id is None):
            raise ValueError("exactly one of product_id or ingredient_id is required")
        if self.product_id is not None and self.unit is not None:
            raise ValueError("product lines have no unit")
        if self.ingredient_id is not None and self.unit is None:
            raise ValueError("ingredient lines need a unit")
        return self


class GroceryListItemPublic(GroceryListItemBase):
    """`product` carries `store_id`/`storeOrder` for F13's store sort and filter."""
    id: int
    checked: bool
    source: grocerySourceEnum
    product: ProductPublic | None = None
    ingredient: IngredientPublic | None = None


class GroceryManualConflict(SQLModel):
    """A manual line that covers less than the visible week needs (plain, non-table).

    Wire fields are camelCase per the API's compound-field convention; FK ids
    stay snake_case, as on `IngredientConversionResult`.
    """
    grocery_item_id: int
    product_id: int | None
    ingredient_id: int | None
    qty: float
    neededQty: float
    unit: str | None


class GroceryUnresolved(SQLModel):
    """A need the engine could not turn into a list line, with the reason why."""
    ingredient_id: int
    recipe_id: int | None
    qty: float | None
    unit: str | None
    reason: str


class GroceryLowered(SQLModel):
    """A line generation lowered, as it now is, with the quantity it had (F55)."""
    line: GroceryListItemPublic
    previousQty: float


class GrocerySwap(SQLModel):
    """A recipe line a substitute in the pantry can replace (F41).

    Both amounts are those of the recipe, for cooking it once; the stock covers all
    `times` the counted meals cook it.
    """
    recipe_id: int
    recipeTitle: str
    qty: float
    unit: str | None
    substitute: IngredientPublic
    substituteQty: float
    substituteUnit: str
    times: int


class GrocerySubstitutes(SQLModel):
    """What can replace an ingredient the run was short of: advice, nothing is written for it.

    All swaps of a result can be made together. With those of `buyNone`, the counted
    meals need none of the ingredient from the shop.
    """
    ingredient: IngredientPublic
    swaps: list[GrocerySwap]
    buyNone: bool


class GroceryGenerateResult(SQLModel):
    """Response schema for `POST /grocery_items/generate` (plain, non-table).

    `lines` holds the lines added or raised. `reset` holds the ids of checked
    lines that were unchecked and reset, and each of them also appears in `lines`.
    `removed` holds deleted lines as they were, so a client can still name them.
    `notNeeded` holds the user's own lines whose ingredient no planned meal uses.
    The run counted the meals of `coversFrom` to `coversTo`, both included.
    """
    lines: list[GroceryListItemPublic]
    lowered: list[GroceryLowered]
    removed: list[GroceryListItemPublic]
    notNeeded: list[GroceryListItemPublic]
    coversFrom: date
    coversTo: date
    manualConflicts: list[GroceryManualConflict]
    unresolved: list[GroceryUnresolved]
    sufficient: bool
    reset: list[int]
    substitutes: list[GrocerySubstitutes]


class GroceryListItemUpdate(SQLModel):
    qty: float | None = Field(default=None, gt=0)
    unit: IngredientLineUnit | None = None
    checked: bool | None = None
    # Request-only (F14): the Product an ingredient line's check-off restocks, and
    # how many containers were bought. The router never sets them on the row.
    restock_product_id: int | None = None
    restockQty: float | None = Field(default=None, gt=0)

    reject_non_finite_qty = field_validator("qty")(reject_non_finite)
    reject_non_finite_restock_qty = field_validator("restockQty")(reject_non_finite)

    @field_validator("qty", "unit", "checked", "restock_product_id", "restockQty", mode="before")
    @classmethod
    def reject_null_for_required_field(cls, raw_value: object, info: ValidationInfo) -> object:
        if raw_value is None:
            raise ValueError(f"{info.field_name} cannot be null")
        return raw_value

    @model_validator(mode="after")
    def check_restock_fields(self) -> Self:
        has_product = self.restock_product_id is not None
        has_qty = self.restockQty is not None
        if has_product != has_qty:
            raise ValueError("restock_product_id and restockQty go together.")
        if has_product and self.checked is not True:
            raise ValueError("Restock fields need checked: true.")
        return self
