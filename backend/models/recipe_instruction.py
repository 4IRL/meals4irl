from typing import TYPE_CHECKING

from sqlalchemy import Column, JSON
from sqlmodel import Relationship, Field, SQLModel

from .recipe_instruction_segments import InstructionSegment

if TYPE_CHECKING:
    from .recipe import Recipe


class RecipeInstructionBase(SQLModel):
    order: int = 0
    recipe_id: int = Field(foreign_key="recipe.id")
    content: list[dict] = Field(default_factory=list, sa_column=Column(JSON))


class RecipeInstruction(RecipeInstructionBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    recipe: "Recipe" = Relationship(back_populates="instructions")


class RecipeInstructionCreate(RecipeInstructionBase):
    # Exported for symmetry with other models' Create classes; no consumer in this
    # plan — the POST flow uses `RecipeInstructionNestedCreate` introduced in Step 5.
    content: list[InstructionSegment] = Field(default_factory=list)


class RecipeInstructionPublic(RecipeInstructionBase):
    id: int
    content: list[InstructionSegment]  # shadows base's list[dict]
