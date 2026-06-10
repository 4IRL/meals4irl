from typing import TYPE_CHECKING

from sqlalchemy import Column, JSON
from sqlmodel import Relationship, Field, SQLModel

from .recipe_instruction_segments import InstructionSegment, InstructionSegmentCreate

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
    # Retained for a future consumer (symmetry with other models' Create classes);
    # not yet used — the POST flow uses `RecipeInstructionNestedCreate` introduced
    # in Step 5. Intentionally NOT re-exported from `models/__init__.py` so it stays
    # off the public package surface until a consumer imports it directly.
    content: list[InstructionSegment] = Field(default_factory=list)


class RecipeInstructionPublic(RecipeInstructionBase):
    id: int
    content: list[InstructionSegment]  # shadows base's list[dict]


class RecipeInstructionNestedCreate(SQLModel):
    """Wire-in shape for a nested instruction on POST /recipe.

    `recipe_id` is omitted (parent supplies). `content` uses the wire-in segment
    union with `ingredient_index`-style RefSegmentCreate items; the router resolves
    each `ingredient_index` to a real `ri_id` post-flush before persisting.
    """
    order: int = 0
    content: list[InstructionSegmentCreate] = Field(default_factory=list)
