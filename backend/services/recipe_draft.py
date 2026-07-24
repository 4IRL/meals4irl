"""Deterministic header-split parser for the future `POST /recipe/draft` AI
ingestion endpoint. The parser splits an incoming free-form text body on the
three case-sensitive section headers ("Notes", "Ingredients", "Instructions")
and emits a structured draft response.

The parser is intentionally simple — its replacement with an LLM call is
tracked as a future plan (see `plans/backend/recipe-canonical-format-and-seeding.md`
"Out of scope"). The wire contract (request + response Pydantic models) is the
load-bearing part of this stub; the regex/header split is just enough to make
the canonical sourdough text round-trip cleanly through seeder → renderer → parser.

Input bounds: the only intentional size guard on parsed content is the
`_MAX_RAW_TEXT_LEN` (50k) cap on the whole request body, enforced at the
request-model boundary. Individual instruction-segment lines are stored verbatim
with no per-line length cap (the `_MAX_WARNING_LINE_LEN` cap applies only to
reflected input in *warning* strings, not to persisted content). A per-line cap
is deferred to the LLM-replacement plan, which will own real ingestion limits.
"""

import re

from pydantic import BaseModel, Field

# Known case-sensitive section headers.
_KNOWN_HEADERS: tuple[str, ...] = ("Notes", "Ingredients", "Instructions")

# Pattern that identifies *any* header-shaped line (capitalized single word).
# Lines that match this but are NOT in _KNOWN_HEADERS produce an "unknown header"
# warning and the following lines (until the next header) are skipped.
# The `+` quantifier requires >= 2 characters, so a single-letter capital line
# ("A", "I") is intentionally NOT treated as a header — it falls through to the
# active section as content. Real section headers are multi-character words; the
# two-char minimum avoids misclassifying a stray capital as an unknown header.
_HEADER_RE = re.compile(r"^[A-Z][a-zA-Z]+$")

# Ingredient line: `<qty>[<unit>] <name>[, <qualifiers>]`.
# Limitation: this regex only handles whole or decimal quantities (`750`,
# `2.5`). Mixed fractions like `1 1/2 cups` are NOT recognized and will
# produce a warning. The LLM replacement (out of scope) is expected to
# handle the full range.
_INGREDIENT_RE = re.compile(r"^([\d.]+)\s*([a-zA-Z]+)?\s+(.+?)(?:,\s*(.+))?$")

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


def _truncate_for_warning(line: str) -> str:
    """Cap reflected user input embedded in warning messages."""
    if len(line) <= _MAX_WARNING_LINE_LEN:
        return line
    return line[:_MAX_WARNING_LINE_LEN] + "…"


class RecipeDraftRequest(BaseModel):
    raw_text: str = Field(max_length=_MAX_RAW_TEXT_LEN)


class RecipeIngredientDraft(BaseModel):
    qty: float | None = None
    unit: str | None = None
    name: str
    # Scalar (str) here — this is parser output, not the persisted Ingredient
    # row. The regex captures a single trailing post-comma group; consumers
    # decide how to merge into a real Ingredient row (which carries the
    # DD-18 `list[str] | None` shape) in a future plan.
    qualifiers: str | None = None


class RecipeInstructionDraft(BaseModel):
    order: int
    # Stored raw here (list[dict] of segments); downstream validation against
    # the InstructionSegment discriminated union happens when these are
    # actually inserted into a real Recipe via POST /recipe.
    content: list[dict]


class RecipeDraftResponse(BaseModel):
    title: str | None = None
    notes: str | None = None
    recipe_kind_id: int | None = None
    recipe_ingredients: list[RecipeIngredientDraft] = Field(default_factory=list)
    recipe_instructions: list[RecipeInstructionDraft] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


def parse_recipe_draft(raw_text: str) -> RecipeDraftResponse:
    """Parse a free-form recipe text into a structured draft response.

    The parser case-sensitively splits on the three known headers ("Notes",
    "Ingredients", "Instructions") and dispatches each section's body to a
    section-specific handler. Lines under unknown headers (anything matching
    `^[A-Z][a-zA-Z]+$` that is not a known header) are skipped with a
    warning.
    """
    notes_lines: list[str] = []
    recipe_ingredients: list[RecipeIngredientDraft] = []
    recipe_instructions: list[RecipeInstructionDraft] = []
    warnings: list[str] = []

    # `current_section` tracks which known-header bucket we're currently
    # appending into. None before any header (or while inside an unknown
    # header) — any non-header lines in those states are silently dropped.
    current_section: str | None = None
    instruction_idx = 0

    def add_warning(message: str) -> None:
        """Append a warning only while under the cap, then emit a single
        terminal note so a body full of unparseable lines can't grow the
        list unboundedly."""
        if len(warnings) < _MAX_WARNINGS:
            warnings.append(message)
        elif len(warnings) == _MAX_WARNINGS:
            warnings.append(
                f"Additional warnings suppressed (cap {_MAX_WARNINGS} reached)."
            )

    for raw_line in raw_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue

        # Header detection: case-sensitive exact match for known headers,
        # otherwise warn-and-skip for any line that *looks* like a header.
        if line in _KNOWN_HEADERS:
            current_section = line
            continue
        if _HEADER_RE.match(line):
            add_warning(f"Unknown section header: {_truncate_for_warning(line)!r}")
            current_section = None
            continue

        # Dispatch on the active section.
        if current_section == "Notes":
            notes_lines.append(line)
        elif current_section == "Ingredients":
            match = _INGREDIENT_RE.match(line)
            if match is None:
                add_warning(
                    f"Could not parse ingredient line: {_truncate_for_warning(line)!r}"
                )
                continue
            qty_str, unit, name, qualifiers = match.groups()
            try:
                qty = float(qty_str)
            except ValueError:
                add_warning(
                    f"Could not parse ingredient line: {_truncate_for_warning(line)!r}"
                )
                continue
            recipe_ingredients.append(
                RecipeIngredientDraft(
                    qty=qty,
                    unit=unit,
                    name=name.strip(),
                    qualifiers=qualifiers.strip() if qualifiers else None,
                )
            )
        elif current_section == "Instructions":
            recipe_instructions.append(
                RecipeInstructionDraft(
                    order=instruction_idx,
                    content=[{"t": "text", "v": line}],
                )
            )
            instruction_idx += 1
        # current_section is None (pre-first-header or inside unknown
        # section) — drop the line silently.

    return RecipeDraftResponse(
        notes="\n".join(notes_lines) if notes_lines else None,
        recipe_ingredients=recipe_ingredients,
        recipe_instructions=recipe_instructions,
        warnings=warnings,
    )
