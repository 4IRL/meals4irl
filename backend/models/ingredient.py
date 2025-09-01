from datetime import date
from typing import TYPE_CHECKING

from sqlmodel import Relationship, Field, SQLModel

if TYPE_CHECKING:
    from .recipe import Recipe

# id: 1
# name: "strawberries"
# qualifiers: "dried"    
# density: 0.6
# massUnit: "g"
# volumeUnit: "mL"
class IngredientBase(SQLModel):
    name: str
    qualifiers: str | None = None
    density: float | None 
    massUnit: str | None 
    volumeUnit: str | None

    recipe_id: int | None = Field(default=None, foreign_key="recipe.id")
    used_in_recipes: list["Recipe"] = Relationship(
        back_populates="ingredients",
        link_model="Recipe_Ingredient",
    )

class Ingredient(IngredientBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

class IngredientCreate(IngredientBase):
    pass

class IngredientPublic(IngredientBase):
    id: int