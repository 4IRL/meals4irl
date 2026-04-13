from datetime import date
from typing import TYPE_CHECKING

from sqlmodel import Relationship, Field, SQLModel

from .recipe_ingredient import Recipe_Ingredient
from .recipe_instruction import Recipe_Instruction, RecipeInstruction

if TYPE_CHECKING:
    from .ingredient import Ingredient


class RecipeBase(SQLModel):
    title: str
    lastAssigned: date | None = None
    notes: str | None = None
    recipe_kind_id: int = Field(default=None, foreign_key="recipekind.id")


class Recipe(RecipeBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    ingredients: list["Ingredient"] = Relationship(
        back_populates="used_in_recipes",
        link_model=Recipe_Ingredient,
    )
    instructions: list[RecipeInstruction] = Relationship(
        back_populates="used_in_recipes",
        link_model=Recipe_Instruction,
    )


class RecipeCreate(RecipeBase):
    pass


class RecipePublic(RecipeBase):
    id: int
