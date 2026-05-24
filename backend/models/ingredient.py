from typing import TYPE_CHECKING

from sqlmodel import Relationship, Field, SQLModel

from .recipe_ingredient import RecipeIngredientLink

if TYPE_CHECKING:
    from .recipe import Recipe


class IngredientBase(SQLModel):
    """`name` is intentionally NOT UNIQUE: the same name may correspond to multiple variants
    distinguished by `qualifiers` (e.g. `Ingredient(name='butter', qualifiers='unsalted')` and
    `Ingredient(name='butter', qualifiers='salted')` are separate rows with distinct densities
    and unit semantics). De facto identity is `(name, qualifiers)`, not `name` alone — see
    push-review-backend-consolidation Review 3.
    """
    name: str
    qualifiers: str | None = None
    density: float | None = None
    massUnit: str | None = None
    volumeUnit: str | None = None


class Ingredient(IngredientBase, table=True):
    id: int | None = Field(default=None, primary_key=True)
    used_in_recipes: list["Recipe"] = Relationship(
        back_populates="ingredients",
        link_model=RecipeIngredientLink,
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
