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

import math
import re
from collections.abc import Iterable, Iterator, Sequence
from enum import Enum
from typing import Annotated, Literal, NamedTuple
from urllib.parse import urlsplit

from pydantic import BaseModel, Field
from sqlmodel import Session, select

from enums import IngredientLineUnit, massUnitsEnum, unit_value
from models.ingredient import Ingredient
from models.recipe_instruction_segments import TextSegment
from services.prep_words import (
    LineParts,
    Reading,
    is_all_prep,
    is_cooked,
    join_modifiers,
    phrases,
    second_amount,
    split_line,
    without_phrases,
)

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

def _truncate_for_warning(line: str) -> str:
    """Cap reflected user input embedded in warning messages."""
    if len(line) <= _MAX_WARNING_LINE_LEN:
        return line
    return line[:_MAX_WARNING_LINE_LEN] + "…"


class RecipeDraftRequest(BaseModel):
    rawText: str = Field(max_length=_MAX_RAW_TEXT_LEN)


class RecipeUrlDraftRequest(BaseModel):
    # The adapter's own, much lower limit answers with a message for the user.
    url: str = Field(max_length=_MAX_RAW_TEXT_LEN)


class DraftMeasure(BaseModel):
    """A second measure written on an ingredient line (the `alt`, DD-11)."""

    qty: float | None = None
    qtyMax: float | None = None
    unit: IngredientLineUnit | None = None
    unitRaw: str | None = None


class DraftOffer(BaseModel):
    """The catalog row a line fits once some of its words are set aside (F53). It counts only when
    the user confirms it: the line itself stays unmatched, so nothing can take it for a match."""

    ingredientId: int
    name: str
    qualifiers: list[str] = Field(default_factory=list)
    # The line's modifiers with this row, `setAside` included.
    modifiers: str | None = None
    # The words set aside, as written.
    setAside: list[str] = Field(default_factory=list)


class DraftIngredientLine(BaseModel):
    raw: str
    parsed: bool = True
    qty: float | None = None
    qtyMax: float | None = None
    qtyText: str | None = None
    unit: IngredientLineUnit | None = None
    unitRaw: str | None = None
    alt: DraftMeasure | None = None
    # Another amount written further on in the line (`plus 2 tablespoons`), as written.
    extraAmount: str | None = None
    name: str
    qualifiers: list[str] = Field(default_factory=list)
    modifiers: str | None = None
    ingredientId: int | None = None
    offer: DraftOffer | None = None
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
    # The URL as written, when tracking parameters were taken off `url` (F51); else None.
    originalUrl: str | None = None


class draftWarningCodeEnum(str, Enum):
    UNPARSED_INGREDIENT = "UNPARSED_INGREDIENT"
    AMBIGUOUS_UNIT = "AMBIGUOUS_UNIT"
    PRE_HEADER_TEXT = "PRE_HEADER_TEXT"
    UNKNOWN_SECTION = "UNKNOWN_SECTION"
    WARNINGS_TRUNCATED = "WARNINGS_TRUNCATED"
    REF_UNIT_MISMATCH = "REF_UNIT_MISMATCH"
    REF_AMOUNT_RESTATED = "REF_AMOUNT_RESTATED"
    SUSPECT_SIZE_WORD = "SUSPECT_SIZE_WORD"
    ALT_MEASURE = "ALT_MEASURE"
    REF_NAME_PARTIAL = "REF_NAME_PARTIAL"
    UNMATCHED_INGREDIENT = "UNMATCHED_INGREDIENT"
    SEVERAL_RECIPES = "SEVERAL_RECIPES"
    PAGE_PARTLY_READ = "PAGE_PARTLY_READ"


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


# --- Pattern fragments (rules 5, 7, 8, 9) ---------------------------------------
#
# Performance (R1-DD-6): no pattern puts two unbounded quantifiers over the same
# characters side by side. The unit fragment carries its own leading whitespace,
# so an optional unit before a name is `(?:\s*<unit>)?\s+<name>`.

_SECTION_NAMES = ("notes", "ingredients", "instructions")

_UNICODE_FRACTIONS: dict[str, float] = {
    "½": 1 / 2,
    "⅓": 1 / 3,
    "⅔": 2 / 3,
    "¼": 1 / 4,
    "¾": 3 / 4,
    "⅛": 1 / 8,
}
_FRACTION_CHARS = "".join(_UNICODE_FRACTIONS)

# One quantity (rule 7): a mixed number, a fraction, an integer with a glued
# unicode fraction, a unicode fraction, a decimal or an integer, tried in that
# order so the longest form wins.
_QTY_PATTERN = (
    rf"(?:[0-9]+[ \t]+[0-9]+/[0-9]+|[0-9]+/[0-9]+|[0-9]+[{_FRACTION_CHARS}]"
    rf"|[{_FRACTION_CHARS}]|[0-9]+\.[0-9]+|[0-9]+)"
)

# The separator between the two ends of a range (rule 7).
_RANGE_SEP_PATTERN = r"(?:[ \t]*[-–][ \t]*|[ \t]+to[ \t]+)"

_UNIT_ALTERNATION = "|".join(
    re.escape(alias) for alias in sorted(_UNIT_ALIASES, key=len, reverse=True)
)
# One unit token (rule 7), with its own leading whitespace: any `_UNIT_ALIASES`
# key, longest first, as a whole token. It ends at whitespace, `(`, `)`, a
# trailing `.` followed by whitespace, or the end of the text, so a one-letter
# alias never matches a word prefix (`2 cloves`, `2 c-shaped pasta`). Group 1 is
# the alias as written.
_UNIT_PATTERN = rf"\s*({_UNIT_ALTERNATION})(?:\.(?=\s|$)|(?=[\s()]|$))"

_QTY_RE = re.compile(_QTY_PATTERN)
_UNIT_RE = re.compile(_UNIT_PATTERN, re.IGNORECASE)
_RANGE_SEP_RE = re.compile(_RANGE_SEP_PATTERN, re.IGNORECASE)

_BULLET_RE = re.compile(r"^[-•*]\s*")
_STEP_PREFIX_RE = re.compile(r"^(?:[-•*]\s*|[0-9]+[.)]\s+)")
_LEADING_QTY_TEXT_RE = re.compile(r"^(to taste|as needed)(?=[\s,]|$)[\s,]*", re.IGNORECASE)
# The phrase ends the text and starts it or follows whitespace or a comma; the
# separator run before it is trimmed by `_parse_ingredient_line`. A lookbehind,
# not a `[\s,]+` prefix, keeps `.search` linear on long comma/space runs.
_TRAILING_QTY_TEXT_RE = re.compile(r"(?<![^\s,])(to taste|as needed)$", re.IGNORECASE)
_SIZE_WORD_RE = re.compile(
    r"\s*(medium-large|extra-large|small|medium|large|jumbo)(?=[\s(]|$)", re.IGNORECASE
)
# A name's first word, and the size words it is checked against (SUSPECT_SIZE_WORD):
# a size word glued to more letters (`largeish`, `extralarge`) is not a size word.
_FIRST_WORD_RE = re.compile(r"[A-Za-z-]+")
_SIZE_WORDS = frozenset({"small", "medium", "large", "medium-large", "extra-large", "jumbo"})
_GLUED_SIZE_WORD_RE = re.compile(r"(?:mediumlarge|extralarge|small|medium|large|jumbo)")
_ALT_OPEN_RE = re.compile(r"\s*\(\s*")
_ALT_CLOSE_RE = re.compile(r"\s*\)")

_URL_RE = re.compile(r"https?://[^\s<>\"]+")
_URL_TRAILING_PUNCTUATION = ".,;:!?)"
_VIDEO_HOSTS = ("youtube.com", "youtu.be", "instagram.com", "tiktok.com")

_BARE_OUNCE_TOKENS = frozenset({"oz", "ounce", "ounces"})
_MASS_UNITS = frozenset(unit.value for unit in massUnitsEnum)

# Numbers written in a step and on a line are compared within this tolerance.
_QTY_TOLERANCE = 1e-9

# (qty, qtyMax, unit, unitRaw, end): the one measure reader's result.
_Measure = tuple[float, float | None, str, str | None, int]


class _Warnings:
    """Collects warnings up to `_MAX_WARNINGS`, then one terminal
    `WARNINGS_TRUNCATED` warning; later ones are dropped (rule 10)."""

    def __init__(self) -> None:
        self.items: list[DraftWarning] = []

    def add(self, code: draftWarningCodeEnum, message: str, path: str | None = None) -> None:
        if len(self.items) < _MAX_WARNINGS:
            self.items.append(DraftWarning(code=code, message=message, path=path))
        elif len(self.items) == _MAX_WARNINGS:
            self.items.append(
                DraftWarning(
                    code=draftWarningCodeEnum.WARNINGS_TRUNCATED,
                    message=f"Additional warnings suppressed (cap {_MAX_WARNINGS} reached).",
                )
            )


# --- Sections, title, notes, sources (rules 1-5) --------------------------------


def _section_of(line: str) -> str | None:
    """The section a header line switches to (rule 2), or None."""
    key = line.strip().rstrip(":").strip().lower()
    return key if key in _SECTION_NAMES else None


def _split_sections(lines: list[str]) -> tuple[list[str], dict[str, list[str]]]:
    """Rules 1-3: the pre-header lines, and each known section's lines in order.

    A repeated header appends to its section; a blank line is inserted first so
    blank-line grouping restarts at the header.
    """
    pre_header: list[str] = []
    sections: dict[str, list[str]] = {name: [] for name in _SECTION_NAMES}
    current: str | None = None
    for line in lines:
        section = _section_of(line)
        if section is not None:
            if sections[section]:
                sections[section].append("")
            current = section
            continue
        (pre_header if current is None else sections[current]).append(line)
    return pre_header, sections


def _source_kind(url: str) -> Literal["url", "video"]:
    try:
        host = urlsplit(url).hostname
    except ValueError:
        # An unreadable host (`https://[abc`) is a plain URL (R2-DD-2).
        return "url"
    if host and any(host == domain or host.endswith("." + domain) for domain in _VIDEO_HOSTS):
        return "video"
    return "url"


class _Sources:
    """The recipe's sources in first-seen order, each URL once (rule 5)."""

    def __init__(self) -> None:
        self.items: list[DraftSource] = []
        self._seen: set[str] = set()

    def add(self, token: str) -> None:
        url = token.rstrip(_URL_TRAILING_PUNCTUATION)
        if url in self._seen:
            return
        self._seen.add(url)
        self.items.append(DraftSource(kind=_source_kind(url), url=url))


def _collect_sources(text: str, sources: _Sources) -> None:
    """Rule 5: add every URL token in `text` to `sources`, first seen first."""
    for match in _URL_RE.finditer(text):
        sources.add(match.group())


def _parse_pre_header(
    lines: list[str], sources: _Sources
) -> tuple[str | None, list[str]]:
    """Rule 3: URL-only lines become sources, the first other non-blank line is
    the title, and the remaining non-blank lines are returned as notes lines."""
    title: str | None = None
    notes_lines: list[str] = []
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        if _URL_RE.fullmatch(stripped):
            sources.add(stripped)
        elif title is None:
            title = stripped
        else:
            notes_lines.append(line)
    return title, notes_lines


def _parse_notes(
    lines: list[str], sources: _Sources, warnings: _Warnings
) -> list[str]:
    """Rule 4: keep the non-blank lines verbatim, collect their URL tokens and
    flag a lone capitalized word as UNKNOWN_SECTION (it stays in notes)."""
    kept: list[str] = []
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        kept.append(line)
        _collect_sources(line, sources)
        if _HEADER_RE.match(stripped):
            warnings.add(
                draftWarningCodeEnum.UNKNOWN_SECTION,
                f"Unknown section kept in notes: '{_truncate_for_warning(stripped)}'",
                "notes",
            )
    return kept


# --- Groups (rule 6) ------------------------------------------------------------


def _is_group_heading(first: str, second: str, *, ingredients: bool) -> bool:
    stripped = first.strip()
    if _HEADER_RE.match(stripped) or stripped.endswith(":"):
        return True
    return (
        ingredients
        and "," not in stripped
        and _parse_ingredient_line(first) is None
        and _parse_ingredient_line(second) is not None
    )


def _group_blocks(
    lines: list[str], *, ingredients: bool
) -> Iterator[tuple[int, str | None, str]]:
    """Rule 6: yield `(groupIndex, groupTitle, line)` for each content line.

    Blank lines split blocks. A block's first line is its heading only when
    another line follows it in the block (R1-DD-1) and it is header-shaped, ends
    with `:`, or (Ingredients only) fails the line grammar, has no comma and the
    next line parses (R2-DD-4). When every block holds one line and none has a
    title, all lines get group 0 (the collapse rule).
    """
    blocks: list[list[str]] = []
    current: list[str] = []
    for line in lines:
        if line.strip():
            current.append(line)
        elif current:
            blocks.append(current)
            current = []
    if current:
        blocks.append(current)

    grouped: list[tuple[str | None, list[str]]] = []
    for block in blocks:
        if len(block) >= 2 and _is_group_heading(block[0], block[1], ingredients=ingredients):
            grouped.append((block[0].strip().rstrip(":").strip(), block[1:]))
        else:
            grouped.append((None, block))

    collapse = all(title is None and len(members) == 1 for title, members in grouped)
    for group_index, (title, members) in enumerate(grouped):
        for line in members:
            yield (0 if collapse else group_index, title, line)


# --- Ingredient line grammar (rules 7-8) ----------------------------------------


def _clean_line(line: str) -> str:
    """Strip, then remove one leading bullet (rule 7)."""
    return _BULLET_RE.sub("", line.strip(), count=1)


def _read_qty(text: str, pos: int) -> tuple[float, int] | None:
    """One quantity at `pos` as `(value, end)`, or None. A zero denominator or a
    non-finite number is not a quantity; it never falls back to a shorter form."""
    match = _QTY_RE.match(text, pos)
    if match is None:
        return None
    written = match.group()
    if written[-1] in _UNICODE_FRACTIONS:
        whole = written[:-1]
        components = [float(whole) if whole else 0.0]
        value = components[0] + _UNICODE_FRACTIONS[written[-1]]
    elif "/" in written:
        *whole_part, fraction = written.split()
        numerator, denominator = fraction.split("/")
        components = [float(numerator), float(denominator), *(float(part) for part in whole_part)]
        if components[1] == 0:
            return None
        value = components[0] / components[1] + sum(components[2:])
    else:
        components = [float(written)]
        value = components[0]
    # An overlong digit run reads as inf; `1/999…9` would otherwise become 0.0.
    if not all(math.isfinite(component) for component in components) or not math.isfinite(value):
        return None
    return value, match.end()


def _read_unit(text: str, pos: int) -> tuple[str, str, int] | None:
    """One unit token at `pos` as `(unit, unitRaw, end)`, or None."""
    match = _UNIT_RE.match(text, pos)
    if match is None:
        return None
    # IGNORECASE lets `ſ` match `s` and `ı`/`İ` match `i`, so a hit can lower to
    # no alias (`tbſp`); that is no unit token, never a KeyError.
    unit = _UNIT_ALIASES.get(match.group(1).lower())
    if unit is None:
        return None
    return unit, text[match.start(1) : match.end()], match.end()


def _parse_measure(text: str, pos: int) -> _Measure | None:
    """The one measure reader (R2-DD-5, R3-DD-1): a quantity or range at `pos`
    with its unit token, as `(qty, qtyMax, unit, unitRaw, end)`, or None.

    A range carries its unit after the high end (`3 to 5 tablespoons`) or on both
    ends when both normalize to the same unit (`43g to 71g`). With no unit token
    the unit is `ea` and `unitRaw` None.
    """
    first = _read_qty(text, pos)
    if first is None:
        return None
    qty, end = first
    unit = _read_unit(text, end)
    if unit is not None:
        unit_name, unit_raw, unit_end = unit
        separator = _RANGE_SEP_RE.match(text, unit_end)
        if separator is not None:
            second = _read_qty(text, separator.end())
            if second is not None:
                high_unit = _read_unit(text, second[1])
                if high_unit is not None and high_unit[0] == unit_name:
                    return qty, second[0], unit_name, unit_raw, high_unit[2]
        return qty, None, unit_name, unit_raw, unit_end
    separator = _RANGE_SEP_RE.match(text, end)
    if separator is not None:
        second = _read_qty(text, separator.end())
        if second is not None:
            qty_max, high_end = second
            high_unit = _read_unit(text, high_end)
            if high_unit is not None:
                return qty, qty_max, high_unit[0], high_unit[1], high_unit[2]
            return qty, qty_max, "ea", None, high_end
    return qty, None, "ea", None, end


def _qty_spelling(text: str, pos: int) -> str:
    """The quantity written at `pos` as spelled, a mixed number's inner space run
    collapsed to one space (REF_AMOUNT_RESTATED compares spellings)."""
    match = _QTY_RE.match(text, pos)
    return re.sub(r"[ \t]+", " ", match.group()) if match is not None else ""


def _unit_token(unit_raw: str | None) -> str | None:
    """A unit token's base word for REF_AMOUNT_RESTATED: lowercased, without a
    trailing `.`, and singular: one trailing `s` is dropped when the rest is
    itself an alias of the same unit (`cups` → `cup`, `lbs` → `lb`, but `tbs`
    stays `tbs`). So a singular and its plural are the same spelling."""
    if unit_raw is None:
        return None
    token = unit_raw.lower().rstrip(".")
    singular = token[:-1]
    if token.endswith("s") and singular in _UNIT_ALIASES and _UNIT_ALIASES[singular] == _UNIT_ALIASES.get(token):
        return singular
    return token


class _Written(NamedTuple):
    """How a parsed line wrote its measures: each quantity's spelling
    (`_qty_spelling`) and each whole measure as written, primary then alt."""

    spelling: str | None = None
    text: str | None = None
    alt_spelling: str | None = None
    alt_text: str | None = None
    # The size word read before the name, which leads the line's qualifiers.
    size: str | None = None
    # The line's text after its amount, and its usual split.
    rest: str = ""
    parts: LineParts | None = None


def _has_suspect_size_word(name: str) -> bool:
    """SUSPECT_SIZE_WORD: the name's first word is a size word glued to more
    letters (`largeish`, `smallish`, `extralarge`, `mediumsized`)."""
    match = _FIRST_WORD_RE.match(name)
    if match is None:
        return False
    word = match.group().lower()
    return word not in _SIZE_WORDS and _GLUED_SIZE_WORD_RE.match(word.replace("-", "")) is not None


def _read_size_word(text: str, pos: int) -> tuple[str | None, int]:
    match = _SIZE_WORD_RE.match(text, pos)
    if match is None:
        return None, pos
    return match.group(1), match.end()


def _read_alt(text: str, pos: int) -> tuple[DraftMeasure | None, int]:
    """A parenthesis holding a quantity or range plus a unit token, or nothing."""
    opening = _ALT_OPEN_RE.match(text, pos)
    if opening is None:
        return None, pos
    measure = _parse_measure(text, opening.end())
    if measure is None or measure[3] is None:
        return None, pos
    closing = _ALT_CLOSE_RE.match(text, measure[4])
    if closing is None:
        return None, pos
    qty, qty_max, unit, unit_raw, _ = measure
    return DraftMeasure(qty=qty, qtyMax=qty_max, unit=unit, unitRaw=unit_raw), closing.end()


def _parse_ingredient_line(line: str) -> DraftIngredientLine | None:
    """Rule 7: one ingredient line, or None when it is unparseable."""
    parsed = _parse_ingredient_line_written(line)
    return None if parsed is None else parsed[0]


def _parse_ingredient_line_written(line: str) -> tuple[DraftIngredientLine, _Written] | None:
    """Rule 7's line with how it wrote its measures (`_Written`), or None when
    the line is unparseable."""
    text = _clean_line(line)
    qty_text: str | None = None
    leading = _LEADING_QTY_TEXT_RE.match(text)
    if leading is not None:
        qty_text = leading.group(1).lower()
        text = text[leading.end() :]
    else:
        trailing = _TRAILING_QTY_TEXT_RE.search(text)
        if trailing is not None:
            qty_text = trailing.group(1).lower()
            end = trailing.start()
            while end > 0 and (text[end - 1].isspace() or text[end - 1] == ","):
                end -= 1
            text = text[:end]

    measure = _parse_measure(text, 0)
    if measure is None and qty_text is None:
        return None

    qty: float | None = None
    qty_max: float | None = None
    unit: str | None = None
    unit_raw: str | None = None
    alt: DraftMeasure | None = None
    size: str | None = None
    written = _Written()
    pos = 0
    if measure is not None:
        qty, qty_max, unit, unit_raw, pos = measure
        written = _Written(_qty_spelling(text, 0), text[:pos].strip())
        size, pos = _read_size_word(text, pos)
        alt_start = pos
        alt, pos = _read_alt(text, pos)
        if alt is not None:
            opening = _ALT_OPEN_RE.match(text, alt_start)
            alt_measure = None if opening is None else _parse_measure(text, opening.end())
            if opening is not None and alt_measure is not None:
                alt_text = text[opening.end() : alt_measure[4]].strip()
                written = written._replace(alt_spelling=_qty_spelling(text, opening.end()), alt_text=alt_text)
        if size is None:
            size, pos = _read_size_word(text, pos)
        # DD-11: a mass alt becomes the primary when the primary is not mass.
        if alt is not None and unit not in _MASS_UNITS and unit_value(alt.unit) in _MASS_UNITS:
            primary = DraftMeasure(qty=qty, qtyMax=qty_max, unit=unit, unitRaw=unit_raw)
            qty, qty_max, unit, unit_raw = alt.qty, alt.qtyMax, unit_value(alt.unit), alt.unitRaw
            alt = primary
            written = _Written(written.alt_spelling, written.alt_text, written.spelling, written.text)

    rest = text[pos:]
    parts = split_line(rest, Reading.USUAL)
    if not parts.name:
        return None
    qualifiers = parts.qualifiers if size is None else [size, *parts.qualifiers]
    return DraftIngredientLine(
        raw=line.strip(),
        qty=qty,
        qtyMax=qty_max,
        qtyText=qty_text,
        unit=unit,
        unitRaw=unit_raw,
        alt=alt,
        extraAmount=second_amount(rest),
        name=parts.name,
        qualifiers=qualifiers,
        modifiers=join_modifiers([parts.lead, *parts.after], parts.tail),
    ), written._replace(size=size, rest=rest, parts=parts)


def _is_bare_ounce(unit_raw: str | None) -> bool:
    return unit_raw is not None and unit_raw.lower().rstrip(".") in _BARE_OUNCE_TOKENS


# --- Instructions and ref recovery (rule 9) -------------------------------------


def _is_candidate(line: DraftIngredientLine) -> bool:
    return line.parsed and line.qty is not None


def _qualified_name(line: DraftIngredientLine) -> str:
    """The line's name with its qualifier suffix, as the canonical renderer prints it."""
    if not line.qualifiers:
        return line.name
    return f"{line.name}, {', '.join(line.qualifiers)}"


# A name suffix (REF_NAME_PARTIAL) is at most this many trailing words, so the
# ref pattern stays linear in the ingredient text however long a name is.
_MAX_SUFFIX_WORDS = 4


def _name_suffixes(name: str) -> list[str]:
    """The whole-word suffixes of `name`, the full name excluded, each at most
    `_MAX_SUFFIX_WORDS` words: `freshly ground pepper` → `ground pepper`, `pepper`."""
    words = name.split()
    return [" ".join(words[start:]) for start in range(max(1, len(words) - _MAX_SUFFIX_WORDS), len(words))]


def _ref_names(lines: list[DraftIngredientLine]) -> tuple[dict[str, str], dict[str, str]]:
    """Rule 9's names, lowercased key → as written: the candidate lines' full
    names (with and without the qualifier suffix), then the name suffixes that
    are no candidate's full name."""
    full = {
        name.lower(): name
        for line in lines
        if _is_candidate(line)
        for name in (line.name, _qualified_name(line))
    }
    suffixes = {
        suffix.lower(): suffix
        for line in lines
        if _is_candidate(line)
        for suffix in _name_suffixes(line.name)
        if suffix.lower() not in full
    }
    return full, suffixes


def _build_ref_pattern(full: dict[str, str], suffixes: dict[str, str]) -> re.Pattern[str]:
    """Rule 9: one regex per recipe over the candidate lines' names (R3-DD-3).

    A hit is a quantity or range, an optional unit token, whitespace and a
    candidate name (with or without its qualifier suffix) or a whole-word
    suffix of one, ending at a word boundary. The longest textual match wins
    (dd-261214-098); a full name beats a suffix only on equal text, because a
    suffix key is never a full name's key. A mention never starts inside a
    decimal, fraction or mixed number. The named groups `lo_end` / `hi_start`
    only mark a range's split points; the numbers come from `_parse_measure`.
    `full` and `suffixes` are `_ref_names`' result, shared with `_build_ref_index`.
    """
    if not full:
        return re.compile(r"(?!)")
    alternation = "|".join(
        re.escape(name) for name in sorted([*full.values(), *suffixes.values()], key=len, reverse=True)
    )
    return re.compile(
        rf"(?<![\w./])(?<![0-9]\s){_QTY_PATTERN}(?:{_UNIT_PATTERN})?"
        rf"(?:(?P<lo_end>){_RANGE_SEP_PATTERN}(?P<hi_start>){_QTY_PATTERN}(?:{_UNIT_PATTERN})?)?"
        rf"\s+(?P<name>{alternation})(?!\w)",
        re.IGNORECASE,
    )


def _same_measure(
    first: tuple[float | None, float | None, str | None],
    second: tuple[float | None, float | None, str | None],
) -> bool:
    def same_number(left: float | None, right: float | None) -> bool:
        if left is None or right is None:
            return left is None and right is None
        return abs(left - right) <= _QTY_TOLERANCE

    return (
        same_number(first[0], second[0])
        and same_number(first[1], second[1])
        and first[2] == second[2]
    )


def _line_measures(line: DraftIngredientLine) -> list[tuple[float | None, float | None, str | None]]:
    """The line's primary measure, then its alt, as `(qty, qtyMax, unit)`."""
    measures = [(line.qty, line.qtyMax, unit_value(line.unit))]
    if line.alt is not None:
        measures.append((line.alt.qty, line.alt.qtyMax, unit_value(line.alt.unit)))
    return measures


class _IndexQueue:
    """Ascending line indices with a cursor at the lowest one not yet
    referenced. `referenced` only grows, so the cursor only moves forward and a
    lookup is amortized O(1)."""

    def __init__(self) -> None:
        self.indices: list[int] = []
        self._cursor = 0

    def append(self, index: int) -> None:
        if not self.indices or self.indices[-1] != index:
            self.indices.append(index)

    def first_free(self, referenced: set[int]) -> int | None:
        while self._cursor < len(self.indices) and self.indices[self._cursor] in referenced:
            self._cursor += 1
        return self.indices[self._cursor] if self._cursor < len(self.indices) else None


class _MeasureGroup:
    """The candidate lines of one name carrying one measure `(qty, qtyMax)` in
    one unit, with that measure's position on each line (0 primary, 1 alt)."""

    def __init__(self, qty: float, qty_max: float | None) -> None:
        self.qty = qty
        self.qty_max = qty_max
        self.queue = _IndexQueue()
        self.positions: dict[int, int] = {}


# A measure's bucket key: its numbers on a grid twice the tolerance wide, so two
# numbers within tolerance land in the same or adjacent cells.
_BucketKey = tuple[float, float | None]


def _cell(value: float) -> float:
    scaled = value / (2 * _QTY_TOLERANCE)
    # A number too large to scale has an ulp far above the tolerance: its own
    # value is its cell, so only an equal number shares it.
    return math.floor(scaled) if math.isfinite(scaled) else value


class _UnitCandidates:
    """The candidate lines of one name with a measure in one unit (rule 9)."""

    def __init__(self) -> None:
        self.queue = _IndexQueue()
        self._buckets: dict[_BucketKey, list[_MeasureGroup]] = {}

    def add(self, index: int, position: int, qty: float, qty_max: float | None) -> None:
        self.queue.append(index)
        key = (_cell(qty), None if qty_max is None else _cell(qty_max))
        bucket = self._buckets.setdefault(key, [])
        group = next((g for g in bucket if g.qty == qty and g.qty_max == qty_max), None)
        if group is None:
            group = _MeasureGroup(qty, qty_max)
            bucket.append(group)
        group.queue.append(index)
        group.positions.setdefault(index, position)

    def matching(self, qty: float, qty_max: float | None) -> list[_MeasureGroup]:
        """The groups whose measure equals `(qty, qty_max)` within tolerance."""
        qty_cell = _cell(qty)
        max_cells: list[float | None] = [None]
        if qty_max is not None:
            max_cell = _cell(qty_max)
            max_cells = [max_cell - 1, max_cell, max_cell + 1]
        found: list[_MeasureGroup] = []
        for qty_key in (qty_cell - 1, qty_cell, qty_cell + 1):
            for max_key in max_cells:
                found.extend(
                    group
                    for group in self._buckets.get((qty_key, max_key), ())
                    if _same_measure((group.qty, group.qty_max, None), (qty, qty_max, None))
                )
        return found


# Rule 9's candidates, by lowercased name (with and without the qualifier
# suffix), then by unit. Built once per recipe so a mention costs no scan of the
# ingredient lines.
_RefIndex = dict[str, dict[str, _UnitCandidates]]


def _build_ref_index(lines: list[DraftIngredientLine], suffixes: dict[str, str]) -> tuple[_RefIndex, _RefIndex]:
    """The full-name index and the name-suffix index, keyed as `_ref_names` keys
    `suffixes` (the suffixes that are no full name), so the pattern and the
    indexes come from one candidate set."""
    index: _RefIndex = {}
    suffix_index: _RefIndex = {}
    for line_index, line in enumerate(lines):
        if not _is_candidate(line):
            continue
        keys = [(index, name) for name in {line.name.lower(), _qualified_name(line).lower()}]
        keys += [
            (suffix_index, suffix)
            for suffix in {suffix.lower() for suffix in _name_suffixes(line.name)}
            if suffix in suffixes
        ]
        for target, name in keys:
            by_unit = target.setdefault(name, {})
            for position, (qty, qty_max, unit) in enumerate(_line_measures(line)):
                if qty is None or unit is None:
                    continue
                by_unit.setdefault(unit, _UnitCandidates()).add(line_index, position, qty, qty_max)
    return index, suffix_index


class _RefContext:
    """One recipe's ref recovery state (rule 9): the pattern and index built once,
    the lines referenced so far, and the review warnings a mention adds
    (REF_UNIT_MISMATCH, REF_AMOUNT_RESTATED, REF_NAME_PARTIAL)."""

    def __init__(
        self,
        lines: list[DraftIngredientLine],
        written: list[_Written],
        warnings: _Warnings,
    ) -> None:
        self.lines = lines
        self.written = written
        self.warnings = warnings
        full, suffixes = _ref_names(lines)
        self.pattern = _build_ref_pattern(full, suffixes)
        self.index, self.suffix_index = _build_ref_index(lines, suffixes)
        self.referenced: set[int] = set()
        # The lines a name names, found and formatted once per name (no rescan per mention).
        self._named: dict[str, tuple[list[int], str]] = {}

    def _named_entry(self, name_key: str) -> tuple[list[int], str]:
        """The lines `name_key` names; `_resolve_mention` only asks for a key in an index."""
        cached = self._named.get(name_key)
        if cached is None:
            by_unit = self.index.get(name_key) or self.suffix_index.get(name_key, {})
            indices = sorted({index for candidates in by_unit.values() for index in candidates.queue.indices})
            text = _truncate_for_warning(
                ", ".join(f"recipeIngredients[{index}] '{self.lines[index].raw}'" for index in indices)
            )
            cached = (indices, text)
            self._named[name_key] = cached
        return cached

    def named_indices(self, name_key: str) -> list[int]:
        return self._named_entry(name_key)[0]

    def named_lines(self, name_key: str) -> str:
        return self._named_entry(name_key)[1]


def _resolve_mention(
    step_text: str,
    match: re.Match[str],
    context: _RefContext,
    path: str,
) -> list[TextSegment | DraftRefSegment] | None:
    """The segments one regex hit becomes, or None when no line accepts it.

    Ties: a line whose measure equals the written one beats a line that only
    shares its unit; among the remaining, the lowest index not yet referenced
    anywhere in the recipe, else the lowest index.

    A hit whose name names candidate lines none of which has the written unit
    stays text and adds REF_UNIT_MISMATCH; a ref to the line's primary or alt
    measure written differently from the line adds REF_AMOUNT_RESTATED. A hit
    on a name suffix refs its line as a full name would and adds
    REF_NAME_PARTIAL, unless the suffix names more than one line: then it stays
    text and REF_NAME_PARTIAL lists them.
    """
    measure = _parse_measure(step_text, match.start())
    if measure is None:
        return None
    qty, qty_max, unit, step_unit_raw, measure_end = measure
    name_start = match.start("name")
    if measure_end >= name_start or step_text[measure_end:name_start].strip():
        return None
    written_name = match.group("name")
    # IGNORECASE accepts Unicode lookalikes (`ſ` for `s`, `ı` for `i`) whose
    # lowercase is no key of either index: such a hit stays text, never a KeyError.
    name_key = written_name.lower()
    is_suffix = name_key not in context.index
    if is_suffix and name_key not in context.suffix_index:
        return None
    referenced = context.referenced
    index = context.suffix_index if is_suffix else context.index
    if is_suffix and len(context.named_indices(name_key)) > 1:
        context.warnings.add(
            draftWarningCodeEnum.REF_NAME_PARTIAL,
            f"Step names '{_truncate_for_warning(written_name)}', which could be "
            f"{context.named_lines(name_key)}; kept as text.",
            path,
        )
        return None
    candidates = index.get(name_key, {}).get(unit)
    if candidates is None:
        if name_key in index:
            mention = _truncate_for_warning(step_text[match.start() : match.end()])
            context.warnings.add(
                draftWarningCodeEnum.REF_UNIT_MISMATCH,
                f"No line accepts the unit of '{mention}'; it names {context.named_lines(name_key)}. Kept as text.",
                path,
            )
        return None

    exact = candidates.matching(qty, qty_max)
    matched_group: _MeasureGroup | None = None
    if exact:
        free = [index for index in (group.queue.first_free(referenced) for group in exact) if index is not None]
        chosen = min(free) if free else min(group.queue.indices[0] for group in exact)
        # The line's first measure equal to the written one.
        matched_group = min(
            (group for group in exact if chosen in group.positions),
            key=lambda group: group.positions[chosen],
        )
    elif qty_max is None:
        free_index = candidates.queue.first_free(referenced)
        chosen = free_index if free_index is not None else candidates.queue.indices[0]
    else:
        return None

    low_end, high_start = match.start("lo_end"), match.start("hi_start")
    if qty_max is not None and low_end < 0:
        return None
    if is_suffix:
        context.warnings.add(
            draftWarningCodeEnum.REF_NAME_PARTIAL,
            f"Step names '{_truncate_for_warning(written_name)}' for recipeIngredients[{chosen}] "
            f"'{_truncate_for_warning(context.lines[chosen].raw)}'; confirm it.",
            path,
        )
    if qty_max is not None:
        referenced.add(chosen)
        return [
            DraftRefSegment(ingredientIndex=chosen, qty=qty, unit=unit),
            TextSegment(v=step_text[low_end:high_start]),
            DraftRefSegment(ingredientIndex=chosen, qty=qty_max, unit=unit),
        ]
    referenced.add(chosen)
    if matched_group is None:
        return [DraftRefSegment(ingredientIndex=chosen, qty=qty, unit=unit)]
    line = context.lines[chosen]
    written = context.written[chosen]
    is_primary = matched_group.positions[chosen] == 0
    line_spelling = written.spelling if is_primary else written.alt_spelling
    line_unit_raw = line.unitRaw if is_primary else (line.alt.unitRaw if line.alt is not None else None)
    if _qty_spelling(step_text, match.start()) != line_spelling or _unit_token(step_unit_raw) != _unit_token(
        line_unit_raw
    ):
        amount = _truncate_for_warning(step_text[match.start() : measure_end])
        context.warnings.add(
            draftWarningCodeEnum.REF_AMOUNT_RESTATED,
            f"Step amount '{amount}' restates recipeIngredients[{chosen}] "
            f"'{_truncate_for_warning(line.raw)}' written differently; confirm it.",
            path,
        )
    if is_primary:
        return [DraftRefSegment(ingredientIndex=chosen)]
    # Written as the line's alt measure: the ref carries the alt's own numbers.
    return [DraftRefSegment(ingredientIndex=chosen, qty=matched_group.qty, unit=unit)]


def _recover_refs(step_text: str, context: _RefContext, path: str) -> list[DraftSegment]:
    """Rule 9: split one step into text and ref segments in a single
    left-to-right pass. A hit that no line accepts stays text, and a shorter
    mention at the same start is not retried (R2-DD-3)."""
    segments: list[DraftSegment] = []
    pending_text = ""
    position = 0
    for match in context.pattern.finditer(step_text):
        resolved = _resolve_mention(step_text, match, context, path)
        if resolved is None:
            continue
        pending_text += step_text[position : match.start()]
        for segment in resolved:
            if isinstance(segment, TextSegment):
                pending_text += segment.v
                continue
            if pending_text:
                segments.append(TextSegment(v=pending_text))
                pending_text = ""
            segments.append(segment)
        position = match.end()
    pending_text += step_text[position:]
    if pending_text:
        segments.append(TextSegment(v=pending_text))
    return segments


# --- Catalog identification (rule 12, DD-2, dd-261214-098) ---------------------


class CatalogEntry(NamedTuple):
    """One catalog `Ingredient` as the parser sees it: read-only, no session.
    `malformed` marks a row whose stored qualifiers are unreadable (the JSON
    column enforces nothing): neither a list of strings nor None. Such a row
    still names lines, but never gives one an `ingredientId`."""

    id: int
    name: str
    qualifiers: tuple[str, ...] = ()
    malformed: bool = False


def _catalog_entry(row_id: int, name: str, stored: object) -> CatalogEntry:
    """A catalog row as a `CatalogEntry`. None (stored as JSON "null") is the
    empty set; anything but a list of strings marks the entry malformed."""
    if stored is None:
        return CatalogEntry(row_id, name)
    if isinstance(stored, list) and all(isinstance(qualifier, str) for qualifier in stored):
        return CatalogEntry(row_id, name, tuple(stored))
    return CatalogEntry(row_id, name, malformed=True)


def load_catalog(session: Session) -> tuple[CatalogEntry, ...]:
    """The whole `Ingredient` catalog, read with one select of id, name and
    qualifiers. Qualifiers are compared in Python, never in SQL: a stored
    `None` is the JSON string "null", which `IS NULL` misses. Unreadable
    qualifiers mark the entry malformed (`_catalog_entry`). A row with a None
    id or a non-string name is skipped: the schema guarantees both (a primary
    key and a non-null `str` column), so only a corrupt row could lack them."""
    rows = session.exec(select(Ingredient.id, Ingredient.name, Ingredient.qualifiers)).all()
    return tuple(
        _catalog_entry(row_id, name, qualifiers)
        for row_id, name, qualifiers in rows
        if row_id is not None and isinstance(name, str)
    )


def _qualifier_set(qualifiers: Sequence[str]) -> frozenset[str]:
    return frozenset(qualifier.strip().lower() for qualifier in qualifiers)


def _qualifier_list(qualifiers: Sequence[str]) -> str:
    return _truncate_for_warning(f"[{', '.join(qualifiers)}]")


class _Row(NamedTuple):
    """A catalog row with its qualifiers ready to compare."""

    entry: CatalogEntry
    qualifiers: frozenset[str]


class _Match(NamedTuple):
    """The one catalog row a reading of a line fits."""

    entry: CatalogEntry
    name: str
    qualifiers: list[str]
    # The prep that is no qualifier of the row, in written order.
    aside: list[str]
    # Another row, or this one, fits without any prep as a qualifier.
    is_plain: bool


def _words_of(parts: LineParts) -> tuple[list[str], list[str], list[str]]:
    """The prep words before a name, then those and the name's, as written and as a catalog name is compared."""
    lead, name = parts.lead.split(), parts.name.split()
    return lead, [*lead, *name], [*(word.strip(",").lower() for word in lead), *(word.lower() for word in name)]


class _CatalogIndex:
    """The catalog by name, as a tuple of lowercased whole words, built once per
    draft so identifying a line costs at most one lookup per word of its name."""

    def __init__(self, catalog: Sequence[CatalogEntry]) -> None:
        self._by_words: dict[tuple[str, ...], list[_Row]] = {}
        for entry in catalog:
            words = tuple(entry.name.lower().split())
            if words:
                self._by_words.setdefault(words, []).append(_Row(entry, _qualifier_set(entry.qualifiers)))
        self._max_words = max((len(words) for words in self._by_words), default=0)

    def _longest(self, lowered: list[str], start: int) -> tuple[list[_Row] | None, int]:
        """The rows of the longest catalog name whose words start at `start`, and where it ends."""
        for length in range(min(self._max_words, len(lowered) - start), 0, -1):
            rows = self._by_words.get(tuple(lowered[start : start + length]))
            if rows:
                return rows, start + length
        return None, start

    def _match(self, parts: LineParts, size: str | None, everything: bool) -> _Match | None:
        """The row a reading fits, or None. A row fits when it has every qualifier of the line, and
        besides them only prep of the line (`olives [pitted]`); the row with the most of it is taken,
        and two alike are none. The size word and the words left of the name are qualifiers, unless
        `everything` that can be is set aside."""
        lead, words, lowered = _words_of(parts)
        for start in range(len(lead) + 1):
            rows, end = self._longest(lowered, start)
            # A row named only by prep words (`chopped`) says nothing about the food.
            if not rows or end <= len(lead):
                continue
            if any(row.entry.malformed for row in rows):
                # An unreadable row could be the one the line means: never pick around it.
                return None
            left = words[end:]
            left_prep = [" ".join(left)] if everything and left and is_all_prep(" ".join(left)) else []
            after = [*left_prep, *parts.after]
            sizes = [size] if size else []
            qualifiers = [*([] if everything else sizes), *([] if left_prep else left), *parts.qualifiers]
            wanted = _qualifier_set(qualifiers)
            spoken = {part.lower() for part in after} | phrases(lead[:start])
            if everything:
                spoken |= _qualifier_set(sizes)
            fitting = [
                (row.entry, row.qualifiers - wanted)
                for row in rows
                if wanted <= row.qualifiers and row.qualifiers - wanted <= spoken
            ]
            most = max((len(claimed) for _, claimed in fitting), default=0)
            best = [(entry, claimed) for entry, claimed in fitting if len(claimed) == most]
            if len(best) == 1:
                entry, claimed = best[0]
                named = [part for part in after if part.lower() in claimed]
                after = [part for part in after if part.lower() not in claimed]
                first = [word for word in sizes if everything and word.lower() not in claimed]
                aside = [*first, *without_phrases(lead[:start], claimed), *after]
                is_plain = sum(not claimed for _, claimed in fitting) == 1
                return _Match(entry, rows[0].entry.name.strip(), [*qualifiers, *named], aside, is_plain)
            if best:
                return None
        return None

    def identify(self, line: DraftIngredientLine, written: _Written, warnings: _Warnings, path: str) -> None:
        """Rule 12: put `line` in catalog form and set `ingredientId` on exactly one match as written, or
        add UNMATCHED_INGREDIENT, with an `offer` when a row fits once words are set aside. Never
        guesses a name: only the longest catalog name that is a whole-word prefix of the line's name
        counts, or one that starts among the prep before it (`diced tomatoes`)."""
        as_written = split_line(written.rest, Reading.AS_WRITTEN)
        match = self._match(as_written, written.size, everything=False)
        if match is not None and match.is_plain and not any(map(is_cooked, match.aside)):
            line.name, line.qualifiers = match.name, match.qualifiers
            line.modifiers = join_modifiers(match.aside, as_written.tail)
            line.ingredientId = match.entry.id
            return
        raw = _truncate_for_warning(line.raw)
        reason, readable = self._describe_unmatched(line, written, raw)
        if match is None and readable:
            match = self._match(split_line(written.rest, Reading.EVERYTHING), written.size, everything=True)
        if match is not None:
            line.offer = DraftOffer(
                ingredientId=match.entry.id,
                name=match.entry.name.strip(),
                qualifiers=list(match.entry.qualifiers),
                modifiers=join_modifiers(match.aside, as_written.tail),
                setAside=match.aside,
            )
            offered = _truncate_for_warning(", ".join([line.offer.name, *line.offer.qualifiers]))
            reason = f"'{raw}' is not written as your Ingredient '{offered}'; pick that one or another, or create one."
        warnings.add(draftWarningCodeEnum.UNMATCHED_INGREDIENT, reason, path)

    def _describe_unmatched(self, line: DraftIngredientLine, written: _Written, raw: str) -> tuple[str, bool]:
        """Puts the name of a line without a match in catalog form when the catalog has that name, and
        says why nothing matched. False when a row of that name is unreadable: then nothing is offered."""
        parts = split_line(written.rest, Reading.USUAL)
        lead, words, lowered = _words_of(parts)
        rows: list[_Row] | None = None
        start = end = 0
        for start in range(len(lead) + 1):
            rows, end = self._longest(lowered, start)
            if rows and end > len(lead):
                break
            rows = None
        if not rows:
            return (
                f"No Ingredient named '{_truncate_for_warning(line.name)}' in the catalog for: '{raw}'; "
                "pick or create one."
            ), True
        # The size word was written first; the name's leftover words follow it.
        line.name = rows[0].entry.name.strip()
        line.qualifiers = [*filter(None, [written.size]), *words[end:], *parts.qualifiers]
        line.modifiers = join_modifiers([" ".join(lead[:start]).rstrip(","), *parts.after], parts.tail)
        name, qualifiers = _truncate_for_warning(line.name), _qualifier_list(line.qualifiers)
        malformed = next((row.entry for row in rows if row.entry.malformed), None)
        if malformed is not None:
            return (
                f"Ingredient '{name}' has unreadable qualifiers in the catalog "
                f"(id {malformed.id}) for: '{raw}'; fix the Ingredient or pick another."
            ), False
        wanted = _qualifier_set(line.qualifiers)
        alike = sum(row.qualifiers == wanted for row in rows)
        if alike > 1:
            return (
                f"Ingredient '{name}' with qualifiers {qualifiers} matches {alike} catalog rows for: '{raw}'; pick one."
            ), True
        return (
            f"Ingredient '{name}' is in the catalog but not with qualifiers {qualifiers} for: '{raw}'; "
            "pick or create one."
        ), True


# --- The parser -------------------------------------------------------------------


# One content line with its group: `(groupIndex, groupTitle, line)`, as `_group_blocks` yields it.
GroupedLine = tuple[int, str | None, str]


def _read_lines_and_steps(
    ingredients: Iterable[GroupedLine],
    steps: Iterable[GroupedLine],
    catalog: Sequence[CatalogEntry] | None,
    warnings: _Warnings,
) -> tuple[list[DraftIngredientLine], list[DraftInstruction]]:
    """The line grammar (rules 7-8), catalog identification (rule 12) and ref recovery (rule 9)."""
    catalog_index = None if catalog is None else _CatalogIndex(catalog)
    ingredient_lines: list[DraftIngredientLine] = []
    ref_lines: list[DraftIngredientLine] = []
    written_measures: list[_Written] = []
    for group_index, group_title, line in ingredients:
        index = len(ingredient_lines)
        path = f"recipeIngredients[{index}]"
        result = _parse_ingredient_line_written(line)
        parsed, written = (None, _Written()) if result is None else result
        if parsed is None:
            cleaned = _clean_line(line)
            parsed = DraftIngredientLine(raw=line.strip(), parsed=False, name=cleaned)
            warnings.add(
                draftWarningCodeEnum.UNPARSED_INGREDIENT,
                f"Could not parse ingredient line: '{_truncate_for_warning(cleaned)}'",
                path,
            )
        elif _is_bare_ounce(parsed.unitRaw) or (parsed.alt is not None and _is_bare_ounce(parsed.alt.unitRaw)):
            warnings.add(
                draftWarningCodeEnum.AMBIGUOUS_UNIT,
                f"Read 'oz' as weight (ozm) in: '{_truncate_for_warning(parsed.raw)}'",
                path,
            )
        if parsed.parsed and parsed.alt is not None:
            warnings.add(
                draftWarningCodeEnum.ALT_MEASURE,
                f"Line gives two amounts ('{_truncate_for_warning(written.text or '')}' and "
                f"'{_truncate_for_warning(written.alt_text or '')}'); choose which is stored.",
                path,
            )
        if parsed.extraAmount is not None:
            warnings.add(
                draftWarningCodeEnum.ALT_MEASURE,
                f"Line has a second amount ('{_truncate_for_warning(parsed.extraAmount)}') in: "
                f"'{_truncate_for_warning(parsed.raw)}'; check the amount that is stored.",
                path,
            )
        if parsed.parsed and _has_suspect_size_word(parsed.name):
            warnings.add(
                draftWarningCodeEnum.SUSPECT_SIZE_WORD,
                f"Size word glued to more letters kept in the name: '{_truncate_for_warning(parsed.raw)}'",
                path,
            )
        parsed.groupIndex = group_index
        parsed.groupTitle = group_title
        # Ref recovery matches the name as written: with the prep before it, and before the catalog.
        lead = "" if written.parts is None else written.parts.lead
        ref_lines.append(parsed.model_copy(update={"name": f"{lead} {parsed.name}".lstrip()}, deep=True))
        if catalog_index is not None and parsed.parsed:
            catalog_index.identify(parsed, written, warnings, path)
        ingredient_lines.append(parsed)
        written_measures.append(written)

    context = _RefContext(ref_lines, written_measures, warnings)
    instructions: list[DraftInstruction] = []
    for group_index, group_title, line in steps:
        step_text = _STEP_PREFIX_RE.sub("", line.strip(), count=1) or line.strip()
        instructions.append(
            DraftInstruction(
                order=len(instructions),
                content=_recover_refs(step_text, context, f"instructions[{len(instructions)}]"),
                groupIndex=group_index,
                groupTitle=group_title,
            )
        )

    return ingredient_lines, instructions


def draft_from_lines(
    ingredients: Iterable[GroupedLine],
    steps: Iterable[GroupedLine],
    catalog: Sequence[CatalogEntry] | None = None,
    *,
    title: str | None = None,
    notes: str | None = None,
    sources: Iterable[DraftSource] = (),
) -> RecipeDraftResponse:
    """A draft from ingredient lines and steps a source adapter has already told apart
    (`docs/recipe-format.md` §7), read exactly as pasted text is: same line grammar, catalog
    identification, ref recovery and warnings. Lines must be non-blank."""
    warnings = _Warnings()
    ingredient_lines, instructions = _read_lines_and_steps(ingredients, steps, catalog, warnings)
    return RecipeDraftResponse(
        title=title,
        notes=notes,
        sources=list(sources),
        recipeIngredients=ingredient_lines,
        instructions=instructions,
        warnings=warnings.items,
    )


def parse_recipe_draft(raw_text: str, catalog: Sequence[CatalogEntry] | None = None) -> RecipeDraftResponse:
    """Parse a free-form recipe text into a draft (`docs/recipe-format.md`).

    Pure and total: it never raises and never touches the database. Content it
    cannot normalize is kept and flagged in `warnings`, never dropped (rule 11).
    With a `catalog` (the route passes `load_catalog(session)`), each parsed
    line is identified against it (rule 12); `None` skips identification.
    """
    lines = [line.rstrip() for line in raw_text.split("\n")]
    pre_header, sections = _split_sections(lines)
    warnings = _Warnings()
    sources = _Sources()

    title, pre_header_notes = _parse_pre_header(pre_header, sources)
    if pre_header_notes:
        warnings.add(
            draftWarningCodeEnum.PRE_HEADER_TEXT,
            "Text before the first section header was added to notes.",
            "notes",
        )
    notes_lines = _parse_notes(pre_header_notes + sections["notes"], sources, warnings)

    ingredient_lines, instructions = _read_lines_and_steps(
        _group_blocks(sections["ingredients"], ingredients=True),
        _group_blocks(sections["instructions"], ingredients=False),
        catalog,
        warnings,
    )

    return RecipeDraftResponse(
        title=title,
        notes="\n".join(notes_lines) if notes_lines else None,
        sources=sources.items,
        recipeIngredients=ingredient_lines,
        instructions=instructions,
        warnings=warnings.items,
    )
