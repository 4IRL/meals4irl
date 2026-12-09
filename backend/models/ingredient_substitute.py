from sqlalchemy import CheckConstraint, ForeignKey, Integer
from sqlmodel import Column, Field, SQLModel


class IngredientSubstituteBase(SQLModel):
    """Directed link: `substitute_id` can stand in for `ingredient_id` (not symmetric)."""

    ingredient_id: int
    substitute_id: int


class IngredientSubstitute(IngredientSubstituteBase, table=True):
    """No Relationship on Ingredient on purpose: deleting an Ingredient relies on the DB's
    ON DELETE CASCADE (PRAGMA foreign_keys is on project-wide); an ORM collection would try to
    NULL these primary-key columns instead.
    """

    __table_args__ = (
        CheckConstraint("ingredient_id <> substitute_id", name="ck_ingredientsubstitute_not_self"),
    )

    # SQLModel 0.0.14's Field has no `ondelete` and rejects primary_key/foreign_key alongside
    # sa_column, so the composite PK and the CASCADE FK both live on the Column, which must be
    # declared on the table class (as on GroceryListItem).
    ingredient_id: int = Field(
        sa_column=Column(Integer, ForeignKey("ingredient.id", ondelete="CASCADE"), primary_key=True),
    )
    substitute_id: int = Field(
        sa_column=Column(Integer, ForeignKey("ingredient.id", ondelete="CASCADE"), primary_key=True),
    )


class IngredientSubstitutePublic(IngredientSubstituteBase):
    """Wire shape of one link row (POST/DELETE responses)."""
