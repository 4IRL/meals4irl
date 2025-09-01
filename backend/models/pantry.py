from datetime import date

from sqlmodel import Field, SQLModel

# 1x 1.2 oz strawberries, dried
# id: 1
# ingredient_id: 1
# qty: 1
# containerSize: 1.2
# containerUnit: "oz"
# brand: "Dried Fruits Co."
# store: "Local Market"
# lastStocked: "2023-10-01"
# expiryDate: "2023-10-14"
class PantryItemBase(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    containerSize: int
    containerUnit: str
    brand: str | None = None
    store: str | None = None
    qty: int
    lastStocked: date | None = None
    expiryDate: date | None = None

    ingredient_id: int | None = Field(default=None, foreign_key="ingredient.id")

class PantryItem(PantryItemBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

class PantryItemCreate(PantryItemBase):
    pass

class PantryItemPublic(PantryItemBase):
    id: int