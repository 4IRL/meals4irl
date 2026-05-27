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
