from typing import TYPE_CHECKING

from sqlmodel import Relationship, Field, SQLModel

if TYPE_CHECKING:
    from .recipe import Recipe


class Recipe_Instruction(SQLModel, table=True):
    order: int

    recipe_id: int | None = Field(default=None, foreign_key="recipe.id", primary_key=True)
    recipe_instruction_id: int | None = Field(default=None, foreign_key="recipeinstruction.id", primary_key=True)


class RecipeInstructionBase(SQLModel):
    instruction: str | None = None
    recipe_id: int = Field(default=None, foreign_key="recipe.id")


class RecipeInstruction(RecipeInstructionBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    used_in_recipes: list["Recipe"] = Relationship(
        back_populates="instructions",
        link_model=Recipe_Instruction,
    )


class RecipeInstructionCreate(RecipeInstructionBase):
    pass


class RecipeInstructionPublic(RecipeInstructionBase):
    id: int
