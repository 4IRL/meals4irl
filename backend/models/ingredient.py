from enum import Enum
from typing import TYPE_CHECKING

from sqlalchemy import Column, JSON
from sqlalchemy import Enum as SAEnum
from sqlmodel import Relationship, Field, SQLModel

from enums import massUnitsEnum, volumeUnitsEnum

from .recipe_ingredient import RecipeIngredientLink

if TYPE_CHECKING:
    from .recipe import Recipe


def _values_stored_enum(enum_class: type[Enum]) -> SAEnum:
    """SQLAlchemy Enum column that stores member *values* ('g'), not names ('GRAMS').

    SQLAlchemy's Enum defaults to persisting member names, which would mismatch both
    the live M4I.db rows (migrated to hold enum values by scripts/migrate_unit_strings.py)
    and the wire contract the frontend already speaks. `values_callable` flips storage
    to the values themselves.
    """
    return SAEnum(enum_class, values_callable=lambda members: [member.value for member in members])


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
    massUnit: massUnitsEnum | None = Field(default=None, sa_column=Column(_values_stored_enum(massUnitsEnum)))
    volumeUnit: volumeUnitsEnum | None = Field(default=None, sa_column=Column(_values_stored_enum(volumeUnitsEnum)))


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
    massUnit: massUnitsEnum | None = None
    volumeUnit: volumeUnitsEnum | None = None
