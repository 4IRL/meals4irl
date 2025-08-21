from datetime import date

from pydantic import BaseModel
from sqlite3.dbapi2 import Timestamp
# from sqlalchemy.dialects.postgresql import ENUM as PgEnum
from sqlmodel import Relationship, Field, SQLModel 

from backend.models.auxiliary import Unit
from backend.models.recipes import RecipeIngredientLink
# from enums import densityUnitsEnum

# id: 1
# name: "strawberries"
# density: 0.6
# mass_unit: "g"
# volume_unit: "mL"
# density_unit: "g/mL"
# qualifiers: "dried"
class Ingredient(SQLModel, table=True):
    __tablename__ = "ingredient"
    __table_args__ = (
        # Check constraint to ensure density_unit is not null if density is provided
        {"sqlite_autoincrement": True, "sqlite_check_constraint": "density_unit IS NOT NULL OR density IS NULL"},
    )

    id: int | None = Field(default=None, primary_key=True)
    name: str
    qualifiers: str | None = None
    density: float | None 
    # mass_unit_id: int | None 
    # mass_unit: str | None 
    # volume_unit: str | None 
    density_unit: str | None 
    # TODO: some way to capture the unit type (mass, volume, density) in the database
    unit: Unit | None 
    # unit: densityUnitsEnum = Field(sa_column=Column(PgEnum(densityUnitsEnum, name="role_enum", create_type=True)))

    # One (ingredient) -to-many (recipe ingredients)
    recipes_used_in: list["RecipeIngredientLink"] = Relationship(back_populates="ingredient")

# 1x 1.2 oz strawberries, dried
# id: 1
# ingredient_id: 1
# qty: 1
# container_qty: 1.2
# unit: "oz"
# brand: "Dried Fruits Co."
# store: "Local Market"
# in_stock: True
# last_stocked: "2023-10-01"
# expiry_date: "2023-10-14"
class PantryIngredients(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    ingredient_id: int
    qty: float 
    container_qty: float 
    # unit_id: int | None
    unit: str 
    brand: str | None 
    store: str | None 
    in_stock: bool = False
    last_stocked: date | None = None 
    expiry_date: date | None = None 
