from datetime import date

from sqlalchemy import ForeignKey, Integer
from sqlmodel import Column, Date, Field, SQLModel


class PantryRestock(SQLModel, table=True):
    """The record of one check-off restock, read by Undo to reverse it (F14).

    At most one record per grocery line. The three `prior*` fields are NULL
    exactly when `created` is true (the check-off created the pantry row).
    """
    id: int | None = Field(default=None, primary_key=True)
    # SQLModel 0.0.14's Field has no `ondelete`, so the FK columns are declared
    # via sa_column (as on GroceryListItem.product_id).
    grocery_item_id: int = Field(
        sa_column=Column(
            Integer,
            ForeignKey("grocerylistitem.id", ondelete="CASCADE"),
            unique=True,
            nullable=False,
        ),
    )
    pantry_item_id: int = Field(
        sa_column=Column(
            Integer,
            ForeignKey("pantryitem.id", ondelete="CASCADE"),
            nullable=False,
        ),
    )
    qtyAdded: float
    created: bool
    priorQty: float | None = None
    priorListed: bool | None = None
    priorLastStocked: date | None = Field(default=None, sa_column=Column(Date, nullable=True))
