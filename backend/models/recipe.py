from datetime import date
from typing import TYPE_CHECKING

from pydantic import model_validator
from sqlmodel import Relationship, Field, SQLModel

from .ingredient import IngredientPublic
from .recipe_ingredient import RecipeIngredientLink, RecipeIngredientLinkCreate
from .recipe_instruction import (
    RecipeInstruction,
    RecipeInstructionNestedCreate,
    RecipeInstructionPublic,
)
from .recipe_instruction_segments import RefSegmentCreate

if TYPE_CHECKING:
    from .ingredient import Ingredient
    from .recipe_kind import RecipeKind


class RecipeBase(SQLModel):
    # Titles are the human-facing identity of a recipe and must be distinct:
    # the unique constraint applies to the `Recipe` table (inherited here), so a
    # duplicate-title INSERT/UPDATE raises IntegrityError -> 409 in the router.
    # On non-table subclasses (RecipePublic/Create/…) the kwarg is inert metadata.
    title: str = Field(unique=True)
    lastAssigned: date | None = None
    notes: str | None = None
    recipe_kind_id: int = Field(foreign_key="recipekind.id")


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


class RecipeUpdate(SQLModel):
    title: str | None = None
    lastAssigned: date | None = None
    notes: str | None = None
    recipe_kind_id: int | None = None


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
        num_ingredients = len(self.recipeIngredients)
        for inst_idx, instr in enumerate(self.instructions):
            for seg_idx, seg in enumerate(instr.content):
                if isinstance(seg, RefSegmentCreate):
                    if not (0 <= seg.ingredient_index < num_ingredients):
                        raise ValueError(
                            f"instructions[{inst_idx}].content[{seg_idx}].ingredient_index="
                            f"{seg.ingredient_index} is out of range for recipeIngredients (len={num_ingredients})"
                        )
        return self
