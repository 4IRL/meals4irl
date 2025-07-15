from sqlmodel import SQLModel, Field, Column, Enum as SqlEnum
from pydantic import BaseModel
from sqlalchemy.dialects.postgresql import ENUM as PgEnum
from enums import densityUnitsEnum

# class Ingredient(SQLModel, table=True):
#     id: int | None = Field(default=None, primary_key=True)
#     name: str    
#     density_unit: densityUnitsEnum = Field(sa_column=Column(PgEnum(densityUnitsEnum, name="role_enum", create_type=True)))

class Ingredient(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    density: float | None 
    density_unit: str | None 

class PantryIngredients(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    density: float | None 
    density_unit: str | None 