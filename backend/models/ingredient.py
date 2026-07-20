from typing import TYPE_CHECKING

from sqlalchemy import Column, JSON
from sqlmodel import Relationship, Field, SQLModel

from .recipe_ingredient import RecipeIngredientLink

if TYPE_CHECKING:
    from .recipe import Recipe


class IngredientBase(SQLModel):
    """`name` is intentionally NOT UNIQUE: the same name may correspond to multiple variants
    distinguished by `qualifiers` (e.g. `Ingredient(name='butter', qualifiers=['unsalted'])` and
    `Ingredient(name='butter', qualifiers=['salted'])` are separate rows with distinct densities
    and unit semantics). De facto identity is `(name, qualifiers)`, not `name` alone — see
    push-review-backend-consolidation Review 3.

    `qualifiers` is a JSON-stored list of free-form modifier strings (e.g. ['whole wheat'],
    ['kosher'], ['unsalted', 'cultured']). The list shape matches the frontend's
    `qualifiers?: string[]` declaration (DD-18 resolution — backend moves to align with the
    pre-existing frontend shape so the wire contract is uniform). Use `None` for absent;
    use `[]` only if you intentionally want an empty list (semantically distinct from None).
    """
    name: str
    qualifiers: list[str] | None = Field(default=None, sa_column=Column(JSON))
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
    qualifiers: list[str] | None = None
    density: float | None = None
    massUnit: str | None = None
    volumeUnit: str | None = None
