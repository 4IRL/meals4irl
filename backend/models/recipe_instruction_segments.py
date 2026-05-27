"""Instruction segment Pydantic shapes for the canonical recipe format.

Each `RecipeInstruction.content` is a list of segments. Two segment kinds:
- TextSegment: a plain-text span (`{"t":"text","v":<str>}`).
- RefSegment: a reference to a `RecipeIngredientLink` row by surrogate id, with
  optional qty/unit overrides for sub-portions (e.g. "reserve 2 tbsp of the oil").

Two ref shapes exist because POST bodies can't reference surrogate ids that don't
yet exist:
- Wire-out + storage form: `RefSegment` with `ri_id: int` (resolved surrogate id).
- Wire-in (POST body) form: `RefSegmentCreate` with `ingredient_index: int`
  (0-based position in the request's `recipeIngredients` array). The backend
  resolves these to real `ri_id`s after a flush populates the link rows.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field


class TextSegment(BaseModel):
    t: Literal["text"] = "text"
    v: str


class RefSegment(BaseModel):
    """Wire-out and storage form: resolved surrogate RecipeIngredientLink.id."""

    t: Literal["ref"] = "ref"
    ri_id: int
    qty: float | None = None
    unit: str | None = None


class RefSegmentCreate(BaseModel):
    """Wire-in (POST body) form: position-based reference into the request's
    recipeIngredients array. Resolved server-side post-flush to a real ri_id.
    """

    t: Literal["ref"] = "ref"
    ingredient_index: int
    qty: float | None = None
    unit: str | None = None


InstructionSegment = Annotated[TextSegment | RefSegment, Field(discriminator="t")]
InstructionSegmentCreate = Annotated[TextSegment | RefSegmentCreate, Field(discriminator="t")]
