from datetime import date
from typing import TYPE_CHECKING

from sqlmodel import Relationship, Field, SQLModel

from .recipe_ingredient import RecipeIngredientLink
from .recipe_instruction import RecipeInstructionLink, RecipeInstruction

if TYPE_CHECKING:
    from .ingredient import Ingredient
    from .recipe_kind import RecipeKind


class RecipeBase(SQLModel):
    title: str
    lastAssigned: date | None = None
    notes: str | None = None
    recipe_kind_id: int = Field(foreign_key="recipekind.id")


class Recipe(RecipeBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    # Required for SQLAlchemy UnitOfWork to flush recipekind before recipe.
    recipe_kind: "RecipeKind" = Relationship()

    ingredients: list["Ingredient"] = Relationship(
        back_populates="used_in_recipes",
        link_model=RecipeIngredientLink,
    )
    instructions: list[RecipeInstruction] = Relationship(
        back_populates="used_in_recipes",
        link_model=RecipeInstructionLink,
    )


class RecipeCreate(RecipeBase):
    pass


class RecipePublic(RecipeBase):
    id: int


class RecipeUpdate(SQLModel):
    title: str | None = None
    lastAssigned: date | None = None
    notes: str | None = None
    recipe_kind_id: int | None = None
