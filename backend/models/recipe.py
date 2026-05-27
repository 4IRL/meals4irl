from datetime import date
from typing import TYPE_CHECKING

from sqlmodel import Relationship, Field, SQLModel

from .recipe_ingredient import RecipeIngredientLink
from .recipe_instruction import RecipeInstruction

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

    # NOTE: After Step 2's PK restructure, `RecipeIngredientLink` has a surrogate
    # `id` PK with a uniqueness constraint on `(recipe_id, ingredient_id, order)`.
    # The same Ingredient can therefore appear in the junction multiple times at
    # different `order` values, so this M2M attribute can return duplicate
    # Ingredient rows. No caller uses it today (renderer/router go through the
    # junction directly). Future callers needing de-duplicated ingredients should
    # access the junction explicitly.
    ingredients: list["Ingredient"] = Relationship(
        back_populates="used_in_recipes",
        link_model=RecipeIngredientLink,
    )
    # Owned-child semantics: deleting a Recipe auto-deletes its RecipeInstruction
    # rows. Ordering by `RecipeInstruction.order` keeps render output deterministic.
    instructions: list[RecipeInstruction] = Relationship(
        back_populates="recipe",
        sa_relationship_kwargs={"order_by": "RecipeInstruction.order", "cascade": "all, delete-orphan"},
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
