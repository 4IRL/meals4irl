from sqlalchemy import ForeignKey, Integer
from sqlmodel import Column, Field, SQLModel

from models.ingredient import IngredientPublic


class RecipeIngredientSubstituteBase(SQLModel):
    """Directed link: `substitute_id` can stand in for the ingredient of recipe ingredient line
    `recipe_ingredient_id`, in that recipe only (not symmetric, not global).

    "Not itself" (substitute_id != the line's ingredient_id) cannot be a CHECK constraint, since
    a CHECK cannot see the line's row; the router rejects it with a 422 instead.

    `qty`/`unit` are the substitute's own amount ("3/4 cup oil" for "1 cup butter"), so a cook
    can decide live from what is in the kitchen. They mirror RecipeIngredientLink's own
    `qty`/`unit` exactly (same types, both nullable, no extra validation); NULL means no amount
    was given.
    """

    recipe_ingredient_id: int
    substitute_id: int
    qty: float | None = None
    unit: str | None = None


class RecipeIngredientSubstitute(RecipeIngredientSubstituteBase, table=True):
    """No Relationship on RecipeIngredientLink or Ingredient on purpose: an ORM collection would
    try to NULL these primary-key columns instead of letting the database cascade.

    Substitute rows are removed by ON DELETE CASCADE (PRAGMA foreign_keys is on project-wide)
    when their RecipeIngredientLink row or their substitute Ingredient is deleted. Deleting a
    recipe removes its RecipeIngredientLink rows through the ORM M2M secondary's SQL DELETE,
    which then cascades here; deleting an ingredient that a line uses is refused with a 409
    (F40).
    """

    # SQLModel 0.0.14's Field has no `ondelete` and rejects primary_key/foreign_key alongside
    # sa_column, so the composite PK and the CASCADE FK both live on the Column, which must be
    # declared on the table class (as on GroceryListItem).
    recipe_ingredient_id: int = Field(
        sa_column=Column(
            Integer,
            ForeignKey("recipeingredientlink.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )
    substitute_id: int = Field(
        sa_column=Column(Integer, ForeignKey("ingredient.id", ondelete="CASCADE"), primary_key=True),
    )


class RecipeIngredientSubstituteCreate(SQLModel):
    """Optional POST body: the substitute's amount. The identity (line and substitute ingredient)
    stays in the path. No body, or an omitted field, stores NULL. Changing an amount is DELETE
    then POST again (there is no PUT)."""

    qty: float | None = None
    unit: str | None = None


class RecipeIngredientSubstitutePublic(RecipeIngredientSubstituteBase):
    """Wire shape of one link row (POST/DELETE responses), amount included."""


class RecipeIngredientSubstituteDetail(SQLModel):
    """Wire shape of one entry of a line's substitutes list (GET): the substitute ingredient
    embedded as `IngredientPublic` (as RecipeIngredientLinkPublic embeds its ingredient) plus
    the substitute's own amount. Constructed manually by the router."""

    ingredient: IngredientPublic
    qty: float | None = None
    unit: str | None = None
