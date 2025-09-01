from sqlmodel import Field, SQLModel 

# 0.25x red onion, sliced
# id: 1
# ingredient_id: 19
# recipe_id: 3
# qty: 0.25
# unit: "x"
# modifiers: "sliced"
class Recipe_Ingredient(SQLModel, table=True):
    order: int
    qty: float | None
    unit: str | None
    modifiers: str | None

    ingredient_id: int | None = Field(default=None, foreign_key="ingredient.id", primary_key=True)
    recipe_id: int | None = Field(default=None, foreign_key="recipe.id", primary_key=True)