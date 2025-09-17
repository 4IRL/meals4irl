from datetime import date
from typing import TYPE_CHECKING

from sqlmodel import Relationship, Field, SQLModel

if TYPE_CHECKING:
    from .ingredient import Ingredient
    # from .recipe_ingredient import Recipe_Ingredient
    from .recipe_tag import Recipe_Tag
    from .recipe_kind import Recipe_Kind

class RecipeBase(SQLModel):
    title: str
    category: str
    lastAssigned: date | None = None
    notes: str | None = None
    recipeInstructions: str 

class Recipe(RecipeBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    ingredients: list["Ingredient"] = Relationship(
        back_populates="used_in_recipes"
    )
    tags: list["Recipe_Tag"] | None = Relationship(back_populates="recipe")

class RecipeCreate(RecipeBase):
    pass

class RecipePublic(RecipeBase):
    id: int

# Set the link_model for Recipe
# from .recipe_ingredient import Recipe_Ingredient
# Recipe.__table_args__  # force SQLModel to complete class creation
# Recipe.__fields__["ingredients"].field_info.extra["sa_relationship"].argument.secondary = Recipe_Ingredient.__table__

# Helper function to set the link_model for Recipe
def setup_relationships():
    from .recipe_ingredient import Recipe_Ingredient
    Recipe.__table_args__  # force SQLModel to complete class creation
    Recipe.__fields__["ingredients"].field_info.extra["sa_relationship"].argument.secondary = Recipe_Ingredient.__table__

# setup_relationships()