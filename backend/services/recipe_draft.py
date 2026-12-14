"""The F23 recipe draft format: the `POST /recipe/draft` wire contract and its
deterministic parser.

`docs/recipe-format.md` is the spec. Every ingestion source (pasted text, URL,
video, image) returns a `RecipeDraftResponse`, and the review flow saves it
through `POST /recipe`. Draft keys are camelCase throughout; the schema of the
request and response models is pinned by
`tests/snapshots/recipe_draft_schema.json` (`tests/test_recipe_draft_contract.py`).

Input bounds: `_MAX_RAW_TEXT_LEN` (50k) caps the whole request body at the
request-model boundary (a 422). `_MAX_WARNING_LINE_LEN` caps reflected input in
warning messages only, and `_MAX_WARNINGS` caps the warnings list.
"""

import re
from enum import Enum
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from enums import IngredientLineUnit
from models.recipe_instruction_segments import TextSegment

# Header-shaped line: one capitalized word of two or more letters. Rule 4 flags
# such a line inside Notes as UNKNOWN_SECTION, and rule 6 reads it as a group
# heading when it opens a block with more lines after it. A single capital
# ("A", "I") is not header-shaped.
_HEADER_RE = re.compile(r"^[A-Z][a-zA-Z]+$")

# Cap on how much raw user input is reflected back in warning strings, so a
# pathologically long line can't bloat the response body or logs.
_MAX_WARNING_LINE_LEN = 200

# Cap on the raw request body size, so a pathologically large payload can't
# bloat memory or the response. Enforced at the request-model boundary via
# Field(max_length=...), surfacing as a 422 rather than being parsed.
_MAX_RAW_TEXT_LEN = 50_000

# Cap on how many warnings are collected, so a body full of unparseable lines
# can't grow the warnings list (and response) unboundedly.
_MAX_WARNINGS = 50

# The free-text parsing table (rule 8): lowercase keys, matched
# case-insensitively, each mapping to an `enums.py` unit value. Every enum value
# is itself a key, because the canonical renderer prints stored values
# (`1lbm chicken`). Stored-unit aliasing stays `unit_conversion.UNIT_ALIASES` /
# `normalize_unit`.
_UNIT_ALIASES: dict[str, str] = {
    "g": "g",
    "gram": "g",
    "grams": "g",
    "gr": "g",
    "kg": "kg",
    "kilogram": "kg",
    "kilograms": "kg",
    "lb": "lbm",
    "lbs": "lbm",
    "lbm": "lbm",
    "pound": "lbm",
    "pounds": "lbm",
    # Bare ounces read as weight and raise AMBIGUOUS_UNIT; `ozm` is explicit.
    "oz": "ozm",
    "ounce": "ozm",
    "ounces": "ozm",
    "ozm": "ozm",
    "fl oz": "fl oz",
    "fl. oz": "fl oz",
    "fluid ounce": "fl oz",
    "fluid ounces": "fl oz",
    "ml": "mL",
    "milliliter": "mL",
    "milliliters": "mL",
    "millilitre": "mL",
    "millilitres": "mL",
    "l": "L",
    "liter": "L",
    "liters": "L",
    "litre": "L",
    "litres": "L",
    "cc": "cm³",
    "cm3": "cm³",
    "cm³": "cm³",
    "cup": "cup",
    "cups": "cup",
    "c": "cup",
    "tbsp": "tbsp",
    "tbs": "tbsp",
    "tbl": "tbsp",
    "tablespoon": "tbsp",
    "tablespoons": "tbsp",
    "tsp": "tsp",
    "teaspoon": "tsp",
    "teaspoons": "tsp",
    "qt": "qt",
    "quart": "qt",
    "quarts": "qt",
    "pt": "pt",
    "pint": "pt",
    "pints": "pt",
    "gal": "gal",
    "gallon": "gal",
    "gallons": "gal",
    "x": "ea",
    "ea": "ea",
    "each": "ea",
}

# A comma part with any of these words is a per-recipe modifier (rule 7).
_PREP_WORDS: frozenset[str] = frozenset(
    {
        "minced",
        "diced",
        "chopped",
        "sliced",
        "grated",
        "shredded",
        "cubed",
        "beaten",
        "divided",
        "melted",
        "softened",
        "cold",
        "peeled",
        "crushed",
        "julienned",
        "zested",
        "juiced",
        "sifted",
        "packed",
        "toasted",
        "rinsed",
        "drained",
        "trimmed",
        "halved",
        "quartered",
        "freshly",
    }
)

# A comma part whose first word is one of these is a modifier (rule 7).
_PREP_PREPOSITIONS: frozenset[str] = frozenset(
    {"in", "into", "for", "at", "to", "until", "from", "with"}
)


def _truncate_for_warning(line: str) -> str:
    """Cap reflected user input embedded in warning messages."""
    if len(line) <= _MAX_WARNING_LINE_LEN:
        return line
    return line[:_MAX_WARNING_LINE_LEN] + "…"


class RecipeDraftRequest(BaseModel):
    rawText: str = Field(max_length=_MAX_RAW_TEXT_LEN)


class DraftMeasure(BaseModel):
    """A second measure written on an ingredient line (the `alt`, DD-11)."""

    qty: float | None = None
    qtyMax: float | None = None
    unit: IngredientLineUnit | None = None
    unitRaw: str | None = None


class DraftIngredientLine(BaseModel):
    raw: str
    parsed: bool = True
    qty: float | None = None
    qtyMax: float | None = None
    qtyText: str | None = None
    unit: IngredientLineUnit | None = None
    unitRaw: str | None = None
    alt: DraftMeasure | None = None
    name: str
    qualifiers: list[str] = Field(default_factory=list)
    modifiers: str | None = None
    ingredientId: int | None = None
    groupIndex: int = 0
    groupTitle: str | None = None


class DraftRefSegment(BaseModel):
    """A step's mention of ingredient line `ingredientIndex`. `qty`/`unit` are
    `None` when the step wrote the line's primary measure; otherwise they hold
    the amount the step wrote (the `alt`, a partial amount or a range end)."""

    t: Literal["ref"] = "ref"
    ingredientIndex: int
    qty: float | None = None
    unit: IngredientLineUnit | None = None


DraftSegment = Annotated[TextSegment | DraftRefSegment, Field(discriminator="t")]


class DraftInstruction(BaseModel):
    order: int
    content: list[DraftSegment]
    groupIndex: int = 0
    groupTitle: str | None = None


class DraftYield(BaseModel):
    qty: float | None = None
    qtyMax: float | None = None
    # Free text (`loaves`, `servings`), not the unit vocabulary.
    unit: str | None = None
    raw: str


class DraftTimes(BaseModel):
    prepMin: int | None = None
    cookMin: int | None = None
    activeMin: int | None = None
    totalMin: int | None = None
    raw: str | None = None


class DraftSource(BaseModel):
    kind: Literal["text", "url", "video", "image"]
    url: str | None = None
    label: str | None = None


class draftWarningCodeEnum(str, Enum):
    UNPARSED_INGREDIENT = "UNPARSED_INGREDIENT"
    AMBIGUOUS_UNIT = "AMBIGUOUS_UNIT"
    PRE_HEADER_TEXT = "PRE_HEADER_TEXT"
    UNKNOWN_SECTION = "UNKNOWN_SECTION"
    WARNINGS_TRUNCATED = "WARNINGS_TRUNCATED"


class DraftWarning(BaseModel):
    code: draftWarningCodeEnum
    message: str
    # JSON-pointer-like location: "recipeIngredients[3]", "notes", or None.
    path: str | None = None


class RecipeDraftResponse(BaseModel):
    title: str | None = None
    notes: str | None = None
    recipeKindId: int | None = None
    recipeYield: DraftYield | None = None
    times: DraftTimes | None = None
    sources: list[DraftSource] = Field(default_factory=list)
    recipeIngredients: list[DraftIngredientLine] = Field(default_factory=list)
    instructions: list[DraftInstruction] = Field(default_factory=list)
    warnings: list[DraftWarning] = Field(default_factory=list)


def parse_recipe_draft(raw_text: str) -> RecipeDraftResponse:
    """Parse a free-form recipe text into a draft (`docs/recipe-format.md`).

    Placeholder until the parser rewrite: returns an empty draft for every input.
    """
    return RecipeDraftResponse()
