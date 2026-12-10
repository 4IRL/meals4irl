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


class RecipeIngredientSubstituteNestedCreate(SQLModel):
    """Wire-in shape for one substitute nested in a `RecipeIngredientLinkCreate` (POST /recipe).

    Mirrors the standalone POST route's path id plus body: `qty`/`unit` are the substitute's
    own amount, independent of the line's. Lives here, not in `recipe_ingredient_substitute.py`,
    because that module imports `models.ingredient`, which imports this module.
    """

    substitute_id: int
    qty: float | None = None
    unit: str | None = None


class RecipeIngredientLinkCreate(SQLModel):
    """Wire-in shape for a nested recipe-ingredient on POST /recipe.

    `id` and `recipe_id` are intentionally absent: `id` is assigned by the DB after
    flush, and `recipe_id` is supplied by the parent `RecipeCreateWithNested` flow.
    `substitutes` are saved in the same transaction as the line; the router rejects a
    self-substitute or a duplicate substitute with a 422 before any write.
    """
    ingredient_id: int
    order: int
    qty: float | None = None
    unit: str | None = None
    modifiers: str | None = None
    substitutes: list[RecipeIngredientSubstituteNestedCreate] = Field(default_factory=list)


# Note: `RecipeIngredientLinkPublic` lives in `models/recipe.py` because it embeds
# `IngredientPublic` and a forward-import here would create a circular import
# (`ingredient.py` already imports `RecipeIngredientLink` from this module for its
# M2M relationship link_model).
