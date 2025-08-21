from datetime import date

from pydantic import BaseModel
from sqlite3.dbapi2 import Timestamp
from sqlalchemy.dialects.postgresql import ENUM as PgEnum
from sqlmodel import Column, Relationship, create_engine, Enum as SqlEnum, Field, SQLModel 

from backend.models.ingredients import Ingredient
from enums import densityUnitsEnum

class RecipeIngredientLink(SQLModel, table=True):
    order: int
    qty: float | None
    unit: str | None

    ingredient_id: int | None = Field(default=None, foreign_key="ingredient.id", primary_key=True)
    recipe_id: int | None = Field(default=None, foreign_key="recipe.id", primary_key=True)

    ingredient: "Ingredient" = Relationship(back_populates="recipes_used_in")
    recipe: "Recipe" = Relationship(back_populates="ingredients")

class Recipe(SQLModel, table=True):
    __tablename__ = "recipe"
    id: int | None = Field(default=None, primary_key=True)
    title: str
    category: str
    lastAssigned: date | None = None
    notes: str | None = None
    recipeInstructions: str # Serialized JSON string of unique recipe instructions

    # One (recipe) -to-many (recipe ingredients)
    ingredients: list["RecipeIngredientLink"] = Relationship(back_populates="recipe")
    # Many (tags) -to-many (recipes)
    tags: list["Recipe_Tag"] | None = Relationship(back_populates="recipe")

class Recipe_Tag(SQLModel, table=True):
    __tablename__ = "recipe_tag"
    id: int | None = Field(default=None, primary_key=True)
    tag_id: int
    name: str

    # Many (recipes) -to-many (tags)
    recipe: Recipe | None = Relationship(back_populates="tags")