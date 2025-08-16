from datetime import date

from pydantic import BaseModel
from sqlite3.dbapi2 import Timestamp
from sqlalchemy.dialects.postgresql import ENUM as PgEnum
from sqlmodel import Column, Relationship, create_engine, Enum as SqlEnum, Field, SQLModel 

from backend.models.meals import Recipe, RecipeIngredientLink
from enums import densityUnitsEnum

# TODO: some way to capture the unit type (mass, volume, density) in the database
# class Ingredient(SQLModel, table=True):
#     id: int | None = Field(default=None, primary_key=True)
#     name: str    
#     density_unit: densityUnitsEnum = Field(sa_column=Column(PgEnum(densityUnitsEnum, name="role_enum", create_type=True)))
# id: 1
# name: "g"
# type: "mass"
# class Unit(SQLModel, table=True):
#     id: int | None = Field(default=None, primary_key=True)
#     name: str
#     type: str


# id: 1
# name: "strawberries"
# density: 0.6
# mass_unit: "g"
# volume_unit: "ml"
# density_unit: "g/ml"
# qualifiers: "dried"
class Ingredient(SQLModel, table=True):
    __tablename__ = "ingredient"
    id: int | None = Field(default=None, primary_key=True)
    name: str
    qualifiers: str | None = None
    density: float | None 
    # mass_unit_id: int | None 
    # mass_unit: str | None 
    # volume_unit: str | None 
    density_unit: str | None 

    # One (ingredient) -to-many (recipe ingredients)
    recipes_used_in: list["RecipeIngredientLink"] = Relationship(back_populates="ingredient")
# CREATE TABLE "ingredient" (
# 	"id"	INTEGER,
# 	"name"	TEXT NOT NULL,
# 	"qualifiers"	TEXT,
# 	"density"	REAL,
# 	"density_unit"	TEXT,
# 	PRIMARY KEY("id"),
# 	CONSTRAINT "chk_density_unit_not_null" CHECK("density_unit" IS NOT NULL OR "density" IS NULL)
# );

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
