from collections.abc import Sequence
from datetime import date
from typing import TYPE_CHECKING, Annotated

from annotated_types import Len
from pydantic import AfterValidator, StringConstraints, ValidationInfo, field_validator, model_validator
from sqlmodel import Relationship, Field, SQLModel

from .ingredient import IngredientPublic
from .recipe_ingredient import (
    RecipeIngredientLink,
    RecipeIngredientLinkCreate,
    RecipeIngredientSubstituteNestedCreate,
)
from .recipe_ingredient_substitute import RecipeIngredientSubstituteDetail
from .recipe_instruction import (
    RecipeInstruction,
    RecipeInstructionNestedCreate,
    RecipeInstructionPublic,
)
from .recipe_instruction_segments import InstructionSegment, InstructionSegmentCreate, RefSegmentCreate

if TYPE_CHECKING:
    from .ingredient import Ingredient
    from .recipe_kind import RecipeKind


def _normalize_abbreviation(raw_value: object) -> object:
    """Strip whitespace and store a blank abbreviation as None (not unique: many recipes may share one)."""
    if isinstance(raw_value, str):
        stripped = raw_value.strip()
        return stripped or None
    return raw_value


class RecipeBase(SQLModel):
    # Unique on the `Recipe` table (a duplicate raises IntegrityError -> 409 in the
    # router); inert metadata on the non-table subclasses.
    title: str = Field(unique=True)
    lastAssigned: date | None = None
    notes: str | None = None
    recipe_kind_id: int = Field(foreign_key="recipekind.id")
    abbreviation: str | None = None

    normalize_abbreviation = field_validator("abbreviation", mode="before")(_normalize_abbreviation)


class Recipe(RecipeBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    # Required for SQLAlchemy UnitOfWork to flush recipekind before recipe.
    recipe_kind: "RecipeKind" = Relationship()

    # NOTE: After Step 2's PK restructure, `RecipeIngredientLink` has a surrogate
    # `id` PK with a uniqueness constraint on `(recipe_id, ingredient_id, order)`.
    # The same Ingredient can therefore appear in the junction multiple times at
    # different `order` values, so this M2M attribute can return duplicate
    # Ingredient rows. No caller uses it today (renderer/router go through the
    # junction directly). Future callers needing de-duplicated ingredients should
    # access the junction explicitly.
    ingredients: list["Ingredient"] = Relationship(
        back_populates="used_in_recipes",
        link_model=RecipeIngredientLink,
    )
    # Owned-child semantics: deleting a Recipe auto-deletes its RecipeInstruction
    # rows. Ordering by `RecipeInstruction.order` keeps render output deterministic.
    instructions: list[RecipeInstruction] = Relationship(
        back_populates="recipe",
        sa_relationship_kwargs={"order_by": "RecipeInstruction.order", "cascade": "all, delete-orphan"},
    )


class RecipePublic(RecipeBase):
    id: int


def _reject_repeated_substitute(
    substitutes: list[RecipeIngredientSubstituteNestedCreate],
) -> list[RecipeIngredientSubstituteNestedCreate]:
    if len({substitute.substitute_id for substitute in substitutes}) != len(substitutes):
        raise ValueError("a substitute is listed twice on one ingredient line")
    return substitutes


# All of a line's substitutes, in any order. They are one more value of the line, like its amount.
LineSubstitutes = Annotated[
    list[RecipeIngredientSubstituteNestedCreate], AfterValidator(_reject_repeated_substitute)
]


class RecipeLineBase(SQLModel):
    """One ingredient line as the client last read it (an entry of `GET /recipe/{id}`)."""

    id: int
    ingredient_id: int
    qty: float | None = None
    unit: str | None = None
    modifiers: str | None = None
    substitutes: LineSubstitutes = Field(default_factory=list)


class RecipeLineNewIngredient(SQLModel):
    """An ingredient to create with the line, unless the catalog already has it."""

    name: str
    qualifiers: list[str] = Field(default_factory=list)

    @field_validator("name")
    @classmethod
    def reject_blank_name(cls, name: str) -> str:
        if not name.strip():
            raise ValueError("name cannot be blank")
        return name.strip()


class RecipeLineUpdate(SQLModel):
    """One ingredient line as the user wants it. No `id`: a line to add. The list's order is the
    lines' order, so there is no `order` field."""

    id: int | None = None
    ingredient_id: int | None = None
    newIngredient: RecipeLineNewIngredient | None = None
    qty: float | None = None
    unit: str | None = None
    modifiers: str | None = None
    substitutes: LineSubstitutes = Field(default_factory=list)

    @model_validator(mode="after")
    def _require_one_ingredient(self):
        if (self.ingredient_id is None) == (self.newIngredient is None):
            raise ValueError("send either ingredient_id or newIngredient")
        return self


class RecipeStepBase(SQLModel):
    """One step as the client last read it (an entry of `GET /recipe/{id}`'s `instructions`)."""

    content: list[InstructionSegment]


class RecipeStepUpdate(SQLModel):
    """One step as the user wants it. The list's order is the steps' order. As in `POST /recipe`, a
    ref names its line by position in the same request's `recipeIngredients`, new lines included."""

    content: list[InstructionSegmentCreate]


def _reject_unknown_line_index(
    instructions: Sequence[RecipeInstructionNestedCreate | RecipeStepUpdate], line_count: int
) -> None:
    for inst_idx, instr in enumerate(instructions):
        for seg_idx, seg in enumerate(instr.content):
            if isinstance(seg, RefSegmentCreate) and not 0 <= seg.ingredient_index < line_count:
                raise ValueError(
                    f"instructions[{inst_idx}].content[{seg_idx}].ingredient_index="
                    f"{seg.ingredient_index} is out of range for recipeIngredients (len={line_count})"
                )


# Made by the client, new for every save it sends.
SaveId = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{32}$")]


class RecipeAsRead(SQLModel):
    """What `PUT /recipe/{id}` can change, exactly as the client last read it, lines and steps in order.
    A page from before F39 sends no `instructions`, and never changes them."""

    title: str
    abbreviation: str | None = None
    recipe_kind_id: int
    recipeIngredients: list[RecipeLineBase]
    instructions: list[RecipeStepBase] | None = None


class RecipeUpdate(SQLModel):
    """PUT /recipe/{id}: only the fields sent change.

    The ingredient lines are saved only when both lists are sent: `recipeIngredients` is what the
    user wants, `recipeIngredientsBase` what they were shown. The difference is what they changed
    (`services/recipe_lines.py`); a line in neither list is left alone, never removed.

    The steps are saved the same way, as one value, by `instructions` and `instructionsBase`. They need
    the lines beside them, which their refs point into.

    With `asRead` the save, even an empty one, succeeds only if the recipe is still stored exactly so.
    `withdraws` names earlier saves of this client that got no answer: any that arrives later is refused.
    A `saveId` is applied at most once (`services/spent_saves.py`).
    """

    title: str | None = None
    lastAssigned: date | None = None
    notes: str | None = None
    recipe_kind_id: int | None = None
    abbreviation: str | None = None
    recipeIngredients: list[RecipeLineUpdate] | None = None
    recipeIngredientsBase: list[RecipeLineBase] | None = None
    instructions: list[RecipeStepUpdate] | None = None
    instructionsBase: list[RecipeStepBase] | None = None
    asRead: RecipeAsRead | None = None
    saveId: SaveId | None = None
    withdraws: Annotated[list[SaveId], Len(max_length=200)] = Field(default_factory=list)

    # RecipeUpdate subclasses SQLModel directly (not RecipeBase), so PUT payloads
    # need the same abbreviation normalization applied explicitly.
    normalize_abbreviation = field_validator("abbreviation", mode="before")(_normalize_abbreviation)

    @field_validator(
        "title",
        "recipe_kind_id",
        "recipeIngredients",
        "recipeIngredientsBase",
        "instructions",
        "instructionsBase",
        "asRead",
        mode="before",
    )
    @classmethod
    def reject_null_for_required_field(cls, raw_value: object, info: ValidationInfo) -> object:
        if raw_value is None:
            raise ValueError(f"{info.field_name} cannot be null")
        return raw_value

    @model_validator(mode="after")
    def _validate_lines(self):
        if (self.recipeIngredients is None) != (self.recipeIngredientsBase is None):
            raise ValueError("recipeIngredients and recipeIngredientsBase go together")
        shown = [line.id for line in self.recipeIngredientsBase or []]
        kept = [line.id for line in self.recipeIngredients or [] if line.id is not None]
        if len(set(shown)) != len(shown) or len(set(kept)) != len(kept):
            raise ValueError("an ingredient line is listed twice")
        if not set(kept) <= set(shown):
            raise ValueError("recipeIngredients has a line id that is not in recipeIngredientsBase")
        if (self.instructions is None) != (self.instructionsBase is None):
            raise ValueError("instructions and instructionsBase go together")
        if self.instructions is not None:
            if self.recipeIngredients is None:
                raise ValueError("instructions need recipeIngredients beside them")
            _reject_unknown_line_index(self.instructions, len(self.recipeIngredients))
        return self


class RecipeIngredientLinkPublic(SQLModel):
    """Wire-out shape for a recipe-ingredient junction row.

    Embeds the joined `Ingredient` as `IngredientPublic` so the frontend can render
    name/qualifiers/density without a second fetch. Constructed manually by the
    router (Pydantic doesn't auto-pivot M2M into the link-table shape).

    Lives in `recipe.py` (not `recipe_ingredient.py`) because the nested
    `ingredient: IngredientPublic` would create a circular import if declared in
    `recipe_ingredient.py` — `ingredient.py` imports `RecipeIngredientLink` for its
    M2M `link_model`, so `recipe_ingredient.py` cannot import from `ingredient.py`
    at module load time.
    """
    id: int
    order: int
    qty: float | None = None
    unit: str | None = None
    modifiers: str | None = None
    ingredient_id: int
    ingredient: IngredientPublic
    # In ingredient-id order, as the standalone substitutes route lists them.
    substitutes: list[RecipeIngredientSubstituteDetail] = Field(default_factory=list)


class RecipePublicFull(RecipeBase):
    """Wire-out shape for single-recipe GET / POST / PUT responses.

    Carries nested junction rows (with embedded `IngredientPublic`) plus all
    instruction rows. The list endpoint (`GET /recipes/`) still returns the
    lightweight `RecipePublic` to avoid per-recipe joins on bulk fetches.
    """
    id: int
    recipeIngredients: list[RecipeIngredientLinkPublic] = Field(default_factory=list)
    instructions: list[RecipeInstructionPublic] = Field(default_factory=list)


class RecipeCreateWithNested(RecipeBase):
    """Wire-in shape for POST /recipe.

    `recipeIngredients` matches the frontend field name (which itself stays as
    `recipeIngredients` per Step 5's naming-correction rationale: a flat
    `ingredients` would collide with SQLAlchemy's `Recipe.ingredients` M2M attr).
    Each instruction's `content` may contain `RefSegmentCreate` items whose
    `ingredient_index` points into the `recipeIngredients` array above; the model
    validator below catches out-of-range indices before the DB layer.
    """
    recipeIngredients: list[RecipeIngredientLinkCreate] = Field(default_factory=list)
    instructions: list[RecipeInstructionNestedCreate] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_ref_segment_indices(self):
        _reject_unknown_line_index(self.instructions, len(self.recipeIngredients))
        return self
