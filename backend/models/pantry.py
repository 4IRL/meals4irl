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


class PantryItemUpdate(SQLModel):
    qty: int | None = None
    containerSize: int | None = None
    containerUnit: str | None = None
    lastStocked: date | None = None
    brand: str | None = None
    store: str | None = None
    expiryDate: date | None = None
    ingredient_id: int | None = None
