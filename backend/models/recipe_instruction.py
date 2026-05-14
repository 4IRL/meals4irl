"""Recipe instruction model.

TODO: Resolve direct-FK vs M2M-junction redundancy. `RecipeInstructionBase.recipe_id`
(direct FK) and `RecipeInstructionLink` (junction with `order`) describe two
contradictory ownership models for the same relationship. The decision is captured
in `plans/backend/recipe-canonical-format-and-seeding.md` (Step 1): drop the
junction and lift `order` onto `RecipeInstructionBase`. Apply that change when
the canonical-format plan is executed — no router currently exercises either path,
so the redundancy is latent.
"""

from typing import TYPE_CHECKING

from sqlmodel import Relationship, Field, SQLModel

if TYPE_CHECKING:
    from .recipe import Recipe


class RecipeInstructionLink(SQLModel, table=True):
    order: int

    recipe_id: int | None = Field(default=None, foreign_key="recipe.id", primary_key=True)
    recipe_instruction_id: int | None = Field(default=None, foreign_key="recipeinstruction.id", primary_key=True)


class RecipeInstructionBase(SQLModel):
    instruction: str | None = None
    recipe_id: int = Field(foreign_key="recipe.id")


class RecipeInstruction(RecipeInstructionBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    used_in_recipes: list["Recipe"] = Relationship(
        back_populates="instructions",
        link_model=RecipeInstructionLink,
    )


class RecipeInstructionCreate(RecipeInstructionBase):
    pass


class RecipeInstructionPublic(RecipeInstructionBase):
    id: int
