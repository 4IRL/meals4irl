from datetime import date

from sqlmodel import Column, Date, Field, SQLModel


class PantryItemBase(SQLModel):
    qty: int
    containerSize: int
    containerUnit: str
    lastStocked: date
    brand: str | None = None
    store: str | None = None
    expiryDate: date | None = None

    ingredient_id: int = Field(foreign_key="ingredient.id")


class PantryItem(PantryItemBase, table=True):
    id: int | None = Field(default=None, primary_key=True)
    lastStocked: date = Field(sa_column=Column(Date))


class PantryItemCreate(PantryItemBase):
    pass


class PantryItemPublic(PantryItemBase):
    id: int
