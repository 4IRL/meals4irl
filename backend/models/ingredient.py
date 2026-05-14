from typing import TYPE_CHECKING

from sqlmodel import Relationship, Field, SQLModel

from .recipe_ingredient import RecipeIngredient

if TYPE_CHECKING:
    from .recipe import Recipe


class IngredientBase(SQLModel):
    name: str
    qualifiers: str | None = None
    density: float | None = None
    massUnit: str | None = None
    volumeUnit: str | None = None


class Ingredient(IngredientBase, table=True):
    id: int | None = Field(default=None, primary_key=True)
    used_in_recipes: list["Recipe"] = Relationship(
        back_populates="ingredients",
        link_model=RecipeIngredient,
    )


class IngredientCreate(IngredientBase):
    pass


class IngredientPublic(IngredientBase):
    id: int


class IngredientUpdate(SQLModel):
    name: str | None = None
    qualifiers: str | None = None
    density: float | None = None
    massUnit: str | None = None
    volumeUnit: str | None = None
