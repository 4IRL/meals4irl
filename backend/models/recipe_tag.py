from typing import TYPE_CHECKING

from sqlmodel import Relationship, Field, SQLModel

if TYPE_CHECKING:
    from .recipe import Recipe


class Recipe_Tag(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    tag_id: int
    name: str

    # Many (recipes) -to-many (tags)
    recipe: Recipe | None = Relationship(back_populates="tags")