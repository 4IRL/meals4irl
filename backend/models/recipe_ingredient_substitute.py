from sqlalchemy import ForeignKey, Integer
from sqlmodel import Column, Field, SQLModel


class RecipeIngredientSubstituteBase(SQLModel):
    """Directed link: `substitute_id` can stand in for the ingredient of recipe ingredient line
    `recipe_ingredient_id`, in that recipe only (not symmetric, not global).

    "Not itself" (substitute_id != the line's ingredient_id) cannot be a CHECK constraint, since
    a CHECK cannot see the line's row; the router rejects it with a 422 instead.
    """

    recipe_ingredient_id: int
    substitute_id: int


class RecipeIngredientSubstitute(RecipeIngredientSubstituteBase, table=True):
    """No Relationship on RecipeIngredientLink or Ingredient on purpose: deleting a recipe or an
    ingredient removes RecipeIngredientLink rows through the ORM M2M secondary (a SQL DELETE),
    and deleting an Ingredient removes its substitute rows, both through the DB's ON DELETE
    CASCADE (PRAGMA foreign_keys is on project-wide); an ORM collection would try to NULL these
    primary-key columns instead.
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


class RecipeIngredientSubstitutePublic(RecipeIngredientSubstituteBase):
    """Wire shape of one link row (POST/DELETE responses)."""
