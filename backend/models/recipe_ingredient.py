from sqlalchemy import UniqueConstraint
from sqlmodel import Field, SQLModel


class RecipeIngredientLink(SQLModel, table=True):
    __table_args__ = (
        UniqueConstraint("recipe_id", "ingredient_id", "order", name="uq_recipe_ingredient_order"),
    )

    id: int | None = Field(default=None, primary_key=True)
    order: int
    qty: float | None = None
    unit: str | None = None
    modifiers: str | None = None
    ingredient_id: int = Field(foreign_key="ingredient.id")
    recipe_id: int = Field(foreign_key="recipe.id")


class RecipeIngredientLinkCreate(SQLModel):
    """Wire-in shape for a nested recipe-ingredient on POST /recipe.

    `id` and `recipe_id` are intentionally absent: `id` is assigned by the DB after
    flush, and `recipe_id` is supplied by the parent `RecipeCreateWithNested` flow.
    """
    ingredient_id: int
    order: int
    qty: float | None = None
    unit: str | None = None
    modifiers: str | None = None


# Note: `RecipeIngredientLinkPublic` lives in `models/recipe.py` because it embeds
# `IngredientPublic` and a forward-import here would create a circular import
# (`ingredient.py` already imports `RecipeIngredientLink` from this module for its
# M2M relationship link_model).
