from sqlmodel import Field, SQLModel


class RecipeIngredientLink(SQLModel, table=True):
    order: int
    qty: float | None = None
    unit: str | None = None
    modifiers: str | None = None

    ingredient_id: int | None = Field(default=None, foreign_key="ingredient.id", primary_key=True)
    recipe_id: int | None = Field(default=None, foreign_key="recipe.id", primary_key=True)
