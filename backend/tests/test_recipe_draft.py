"""Tests for the F23 recipe draft parser and `POST /recipe/draft`.

The rules are numbered as in the spec, `docs/recipe-format.md`: sections, title,
notes and sources (rules 1-5), groups (rule 6), the ingredient line grammar
(rules 7-8), instructions and ref recovery (rule 9), caps (rule 10) and never
drop (rule 11).
"""

import re
from typing import Any

import pytest
from sqlmodel import Session

from models.ingredient import Ingredient
from services.recipe_draft import (
    _MAX_RAW_TEXT_LEN,
    _MAX_WARNING_LINE_LEN,
    _MAX_WARNINGS,
    DraftIngredientLine,
    DraftSegment,
    RecipeDraftResponse,
    _parse_ingredient_line,
    match_ingredients,
    parse_recipe_draft,
)
from services.sourdough_fixture import SOURDOUGH_CANONICAL_TEXT
from tests.recipe_ingest_samples import (
    CHICKEN_MARSALA_TEXT,
    CINNAMON_ROLLS_TEXT,
    QUICHE_TEXT,
)


def _text(value: str) -> dict[str, Any]:
    return {"t": "text", "v": value}


def _ref(index: int, qty: float | None = None, unit: str | None = None) -> dict[str, Any]:
    return {"t": "ref", "ingredientIndex": index, "qty": qty, "unit": unit}


def _content(draft: RecipeDraftResponse, step: int) -> list[dict[str, Any]]:
    return [segment.model_dump(mode="json") for segment in draft.instructions[step].content]


def _codes(draft: RecipeDraftResponse) -> list[str]:
    return [warning.code.value for warning in draft.warnings]


def _source_dumps(draft: RecipeDraftResponse) -> list[dict[str, Any]]:
    return [source.model_dump(mode="json") for source in draft.sources]


def _one_step(ingredient_lines: str, step: str) -> list[dict[str, Any]]:
    draft = parse_recipe_draft(f"Ingredients\n{ingredient_lines}\n\nInstructions\n{step}\n")
    return _content(draft, 0)


# --- Route basics, caps (rule 10) ---------------------------------------------


def test_empty_raw_text_returns_empty_collections(client):
    response = client.post("/recipe/draft", json={"rawText": ""})
    assert response.status_code == 200
    body = response.json()
    assert body["title"] is None
    assert body["notes"] is None
    assert body["recipeIngredients"] == []
    assert body["instructions"] == []
    assert body["warnings"] == []


def test_raw_text_over_max_length_is_rejected(client):
    # The request model caps rawText via Field(max_length=...), so an
    # oversized body is rejected at validation (422) rather than parsed.
    oversized = "a" * (_MAX_RAW_TEXT_LEN + 1)
    response = client.post("/recipe/draft", json={"rawText": oversized})
    assert response.status_code == 422
    # The old snake_case key is gone: a body without rawText is a 422.
    response = client.post("/recipe/draft", json={"raw_text": "Ingredients\n"})
    assert response.status_code == 422


def test_warnings_are_capped(client):
    unparseable = "\n".join(f"??? {index}" for index in range(75))
    response = client.post("/recipe/draft", json={"rawText": f"Ingredients\n{unparseable}\n"})
    assert response.status_code == 200
    warnings = response.json()["warnings"]
    assert len(warnings) == _MAX_WARNINGS + 1
    assert warnings[-1]["code"] == "WARNINGS_TRUNCATED"
    assert all(warning["code"] == "UNPARSED_INGREDIENT" for warning in warnings[:-1])
    # Past the cap the lines are still kept and marked unparsed.
    assert len(response.json()["recipeIngredients"]) == 75


def test_warning_message_truncates_reflected_line(client):
    long_line = "z" * (_MAX_WARNING_LINE_LEN + 1)
    response = client.post("/recipe/draft", json={"rawText": f"Ingredients\n{long_line}\n"})
    assert response.status_code == 200
    message = response.json()["warnings"][0]["message"]
    assert "z" * _MAX_WARNING_LINE_LEN + "…" in message
    assert "z" * (_MAX_WARNING_LINE_LEN + 1) not in message


def test_sourdough_counts(client):
    response = client.post("/recipe/draft", json={"rawText": SOURDOUGH_CANONICAL_TEXT})
    assert response.status_code == 200
    body = response.json()
    assert len(body["recipeIngredients"]) == 5
    assert len(body["instructions"]) == 6
    assert body["warnings"] == []


# --- Sections, title, notes, sources (rules 1-5) ------------------------------


def test_section_headers_tolerate_case_colon_and_trailing_spaces():
    draft = parse_recipe_draft("Notes:\n\na\n\ningredients  \n1 cup flour\n")
    assert draft.notes == "a"
    assert len(draft.recipeIngredients) == 1


def test_pre_header_title_source_and_notes():
    draft = parse_recipe_draft("My Title\nhttps://a.example/x\nstray\n\nNotes\nn1\n")
    assert draft.title == "My Title"
    assert _source_dumps(draft) == [{"kind": "url", "url": "https://a.example/x", "label": None}]
    assert draft.notes == "stray\nn1"
    assert _codes(draft) == ["PRE_HEADER_TEXT"]
    assert draft.warnings[0].path == "notes"


def test_text_without_header_is_all_pre_header():
    draft = parse_recipe_draft("Just a title\nsecond")
    assert draft.title == "Just a title"
    assert draft.notes == "second"
    assert _codes(draft) == ["PRE_HEADER_TEXT"]


def test_lone_capitalized_notes_line_stays_and_warns():
    draft = parse_recipe_draft("Notes\nkeep this\nEquipment\n")
    assert draft.notes == "keep this\nEquipment"
    assert _codes(draft) == ["UNKNOWN_SECTION"]
    assert draft.warnings[0].path == "notes"
    assert "Equipment" in draft.warnings[0].message


def test_video_url_in_notes_becomes_source():
    draft = parse_recipe_draft("Notes\nwatch https://youtu.be/abc first\n")
    assert _source_dumps(draft) == [{"kind": "video", "url": "https://youtu.be/abc", "label": None}]
    assert draft.notes == "watch https://youtu.be/abc first"


def test_duplicate_urls_give_one_source():
    draft = parse_recipe_draft("Notes\nhttps://a.example/x\nsee https://a.example/x again\n")
    assert _source_dumps(draft) == [{"kind": "url", "url": "https://a.example/x", "label": None}]


def test_prepended_pre_header_lines_are_notes_lines():
    draft = parse_recipe_draft("T\nAdapted from https://x.example/r\n\nNotes\nn\n")
    assert _source_dumps(draft) == [{"kind": "url", "url": "https://x.example/r", "label": None}]
    assert draft.notes == "Adapted from https://x.example/r\nn"


def test_url_only_pre_header_line_trailing_punctuation_is_formatting():
    draft = parse_recipe_draft("T\nhttps://x.example/r.\n\nNotes\nn\n")
    assert draft.title == "T"
    assert _source_dumps(draft) == [{"kind": "url", "url": "https://x.example/r", "label": None}]
    assert draft.notes == "n"
    assert draft.warnings == []


def test_unreadable_url_host_does_not_raise(client):
    draft = parse_recipe_draft("T\nhttps://[abc\n")
    assert _source_dumps(draft) == [{"kind": "url", "url": "https://[abc", "label": None}]
    response = client.post("/recipe/draft", json={"rawText": "T\nhttps://[abc\n"})
    assert response.status_code == 200


def test_url_token_trailing_punctuation_is_stripped():
    draft = parse_recipe_draft("T\n\nNotes\n(see https://x.example/a).\n")
    assert _source_dumps(draft) == [{"kind": "url", "url": "https://x.example/a", "label": None}]
    assert draft.notes == "(see https://x.example/a)."


def test_video_host_matches_on_dot_boundary():
    draft = parse_recipe_draft(
        "Notes\nhttps://notyoutube.com/v\nhttps://www.youtube.com/watch?v=1\n"
    )
    assert _source_dumps(draft) == [
        {"kind": "url", "url": "https://notyoutube.com/v", "label": None},
        {"kind": "video", "url": "https://www.youtube.com/watch?v=1", "label": None},
    ]


def test_several_pre_header_lines_give_one_warning():
    draft = parse_recipe_draft("T\nfirst\nsecond\n\nNotes\nn\n")
    assert draft.title == "T"
    assert draft.notes == "first\nsecond\nn"
    assert _codes(draft) == ["PRE_HEADER_TEXT"]
    assert draft.warnings[0].path == "notes"


def test_crlf_parses_like_lf():
    crlf = parse_recipe_draft(SOURDOUGH_CANONICAL_TEXT.replace("\n", "\r\n"))
    assert crlf.model_dump() == parse_recipe_draft(SOURDOUGH_CANONICAL_TEXT).model_dump()


def test_whitespace_only_text_gives_empty_draft():
    draft = parse_recipe_draft("  \n\t\n")
    assert draft.title is None
    assert draft.notes is None
    assert draft.sources == []
    assert draft.recipeIngredients == []
    assert draft.instructions == []
    assert draft.warnings == []


# --- Ingredient line grammar (rules 7-8) --------------------------------------

_LINE_ROWS: list[tuple[str, dict[str, Any]]] = [
    (
        "750g flour, whole wheat",
        {
            "qty": 750,
            "unit": "g",
            "unitRaw": "g",
            "name": "flour",
            "qualifiers": ["whole wheat"],
            "modifiers": None,
            "alt": None,
        },
    ),
    ("2x egg", {"qty": 2, "unit": "ea", "unitRaw": "x", "name": "egg"}),
    (
        "2 large cloves garlic",
        {"qty": 2, "unit": "ea", "unitRaw": None, "name": "cloves garlic", "qualifiers": ["large"]},
    ),
    ("5 large eggs", {"qty": 5, "unit": "ea", "unitRaw": None, "name": "eggs", "qualifiers": ["large"]}),
    (
        "1 1/2 cups (180g) flour, AP, King Arthur Unbleached",
        {
            "qty": 180,
            "unit": "g",
            "alt": {"qty": 1.5, "unit": "cup", "unitRaw": "cups"},
            "name": "flour",
            "qualifiers": ["AP", "King Arthur Unbleached"],
        },
    ),
    (
        "3 to 5 tablespoons (43g to 71g) water, ice-cold",
        {
            "qty": 43,
            "qtyMax": 71,
            "unit": "g",
            "alt": {"qty": 3, "qtyMax": 5, "unit": "tbsp"},
            "name": "water",
            "modifiers": "ice-cold",
        },
    ),
    (
        "1 medium-large (227g) onion, yellow, diced",
        {
            "qty": 227,
            "unit": "g",
            "alt": {"qty": 1, "unit": "ea"},
            "name": "onion",
            "qualifiers": ["medium-large", "yellow"],
            "modifiers": "diced",
        },
    ),
    (
        "5 tablespoons (71g) butter, unsalted, cold",
        {"qty": 71, "unit": "g", "qualifiers": ["unsalted"], "modifiers": "cold"},
    ),
    ("1/2 teaspoon salt, kosher", {"qty": 0.5, "unit": "tsp", "qualifiers": ["kosher"]}),
    (
        "To taste black pepper, freshly-ground",
        {"qty": None, "qtyText": "to taste", "name": "black pepper", "modifiers": "freshly-ground", "parsed": True},
    ),
    ("8 oz mushrooms", {"qty": 8, "unit": "ozm", "unitRaw": "oz"}),
    ("4 fl oz milk", {"unit": "fl oz"}),
    ("1 lb chicken", {"qty": 1, "unit": "lbm"}),
    ("1lbm chicken", {"qty": 1, "unit": "lbm", "unitRaw": "lbm", "name": "chicken"}),
    ("8ozm mushrooms", {"qty": 8, "unit": "ozm", "unitRaw": "ozm"}),
    ("1/0 cup sugar", None),
    # An overlong denominator reads as inf: not a quantity, never 1/inf = 0.0.
    ("1/" + "9" * 400 + " cup sugar", None),
    ("2 cup chicken broth", {"qty": 2, "unit": "cup", "name": "chicken broth"}),
    ("2x garlic cloves, minced", {"qty": 2, "unit": "ea", "name": "garlic cloves", "modifiers": "minced"}),
    (
        "-2 eggs, beaten in smaller glsss bowl",
        {
            "qty": 2,
            "unit": "ea",
            "name": "eggs",
            "modifiers": "beaten in smaller glsss bowl",
            "raw": "-2 eggs, beaten in smaller glsss bowl",
        },
    ),
    (
        "-165mL buttermilk, in measuring glass",
        {"qty": 165, "unit": "mL", "name": "buttermilk", "modifiers": "in measuring glass"},
    ),
    ("Mis en place 70g butter, cubed; let rise to room temperature", None),
    (
        "2 tablespoons (25g) olive oil, divided",
        {"qty": 25, "unit": "g", "alt": {"qty": 2, "unit": "tbsp"}, "modifiers": "divided"},
    ),
    ("½ cup sugar", {"qty": 0.5, "unit": "cup"}),
    ("1½ cups sugar", {"qty": 1.5, "unit": "cup"}),
    ("2–3 cloves garlic", {"qty": 2, "qtyMax": 3, "unit": "ea", "name": "cloves garlic"}),
    ("70g butter, cubed; let rise to room temperature", {"modifiers": "cubed; let rise to room temperature"}),
    (
        "salt, kosher, to taste",
        {"qty": None, "qtyText": "to taste", "name": "salt", "qualifiers": ["kosher"], "parsed": True},
    ),
    ("oil as needed", {"qty": None, "qtyText": "as needed", "name": "oil", "parsed": True}),
    (
        "227g (8 oz) cheddar",
        {"qty": 227, "unit": "g", "alt": {"qty": 8, "unit": "ozm", "unitRaw": "oz"}, "name": "cheddar"},
    ),
    ("1 cup (240 mL) milk", {"qty": 1, "unit": "cup", "alt": {"qty": 240, "unit": "mL"}, "name": "milk"}),
    # A size word glued to more letters is not a size word: the name stays as parsed (no "ish"
    # qualifiers) and the draft adds SUSPECT_SIZE_WORD (test_suspect_size_word_warns).
    ("1 largeish onion", {"qty": 1, "unit": "ea", "name": "largeish onion", "qualifiers": []}),
]


@pytest.mark.parametrize(("line", "expected"), _LINE_ROWS, ids=[row[0][:60] for row in _LINE_ROWS])
def test_ingredient_line(line: str, expected: dict[str, Any] | None):
    parsed = _parse_ingredient_line(line)
    if expected is None:
        assert parsed is None
        return
    assert parsed is not None
    dumped = parsed.model_dump(mode="json")
    for key, value in expected.items():
        if key == "alt" and value is not None:
            assert dumped["alt"] is not None, line
            for alt_key, alt_value in value.items():
                assert dumped["alt"][alt_key] == alt_value, (line, alt_key)
        else:
            assert dumped[key] == value, (line, key)


@pytest.mark.parametrize(
    ("line", "ambiguous"),
    [("8 oz mushrooms", True), ("4 fl oz milk", False), ("8ozm mushrooms", False)],
)
def test_bare_ounce_warns(line: str, ambiguous: bool):
    draft = parse_recipe_draft(f"Ingredients\n{line}\n")
    assert _codes(draft) == (["AMBIGUOUS_UNIT"] if ambiguous else [])
    if ambiguous:
        assert draft.warnings[0].path == "recipeIngredients[0]"
        assert line in draft.warnings[0].message


def test_bare_ounce_in_alt_warns():
    draft = parse_recipe_draft("Ingredients\n227g (8 oz) cheddar\n")
    # The line also gives two amounts, so ALT_MEASURE follows.
    assert _codes(draft) == ["AMBIGUOUS_UNIT", "ALT_MEASURE"]
    assert draft.warnings[0].path == "recipeIngredients[0]"


@pytest.mark.parametrize(
    ("line", "primary", "alt"),
    [
        ("1 1/2 cups (180g) flour, AP", "180g", "1 1/2 cups"),  # DD-11: the mass alt became primary
        ("1 cup (240 mL) milk", "1 cup", "240 mL"),
        ("3 to 5 tablespoons (43g to 71g) water, ice-cold", "43g to 71g", "3 to 5 tablespoons"),
        ("1 medium-large (227g) onion", "227g", "1"),
    ],
)
def test_alt_measure_warns(line: str, primary: str, alt: str):
    draft = parse_recipe_draft(f"Ingredients\n1 cup sugar\n{line}\n")
    assert _codes(draft) == ["ALT_MEASURE"]
    warning = draft.warnings[0]
    assert warning.path == "recipeIngredients[1]"
    assert warning.message == f"Line gives two amounts ('{primary}' and '{alt}'); choose which is stored."
    # The line itself is unchanged: the alt is still parsed.
    assert draft.recipeIngredients[1].alt is not None


def test_line_without_alt_has_no_alt_measure_warning():
    draft = parse_recipe_draft("Ingredients\n1 cup flour (sifted)\n2 eggs\n")
    assert "ALT_MEASURE" not in _codes(draft)


@pytest.mark.parametrize(
    "line",
    ["1 largeish onion", "2 smallish potatoes", "1 extralarge egg", "1 mediumsized carrot", "3 Large-ish eggs"],
)
def test_suspect_size_word_warns(line: str):
    draft = parse_recipe_draft(f"Ingredients\n1 cup flour\n{line}\n")
    assert _codes(draft) == ["SUSPECT_SIZE_WORD"]
    assert draft.warnings[0].path == "recipeIngredients[1]"
    assert line in draft.warnings[0].message
    # The name stays exactly as parsed: no size qualifier is split off.
    assert draft.recipeIngredients[1].qualifiers == []


@pytest.mark.parametrize(
    "line",
    ["5 large eggs", "1 medium-large onion, yellow", "2 extra-large eggs", "1 cup lard", "to taste salt"],
)
def test_size_word_or_plain_name_does_not_warn(line: str):
    draft = parse_recipe_draft(f"Ingredients\n{line}\n")
    assert _codes(draft) == []


def test_zero_denominator_is_unparsed_not_an_error(client):
    response = client.post("/recipe/draft", json={"rawText": "Ingredients\n1/0 cup sugar\n"})
    assert response.status_code == 200
    body = response.json()
    assert body["recipeIngredients"][0]["parsed"] is False
    assert [warning["code"] for warning in body["warnings"]] == ["UNPARSED_INGREDIENT"]


@pytest.mark.parametrize("unit_word", ["tbſp", "lıter", "lİter"])
def test_unicode_casefold_unit_lookalike_does_not_raise(unit_word: str):
    # IGNORECASE lets `ſ` match `s` and `ı`/`İ` match `i`; such a token is no
    # unit, never a KeyError, in a line and in a step.
    draft = parse_recipe_draft(f"Ingredients\n1 {unit_word} flour\n")
    assert draft.recipeIngredients[0].raw == f"1 {unit_word} flour"
    step = f"Add 1 {unit_word} flour"
    draft = parse_recipe_draft(
        f"Ingredients\n1 tbsp flour\n1 liter flour\n\nInstructions\n{step}\n"
    )
    assert _content(draft, 0) == [_text(step)]


def test_unparseable_line_is_kept_and_flagged():
    draft = parse_recipe_draft("Ingredients\n1 cup flour\n- Mis en place stuff\n")
    line = draft.recipeIngredients[1]
    assert line.parsed is False
    assert line.name == "Mis en place stuff"
    assert line.raw == "- Mis en place stuff"
    assert _codes(draft) == ["UNPARSED_INGREDIENT"]
    assert draft.warnings[0].path == "recipeIngredients[1]"


# --- Ingredient groups (rule 6, Ingredients half) -----------------------------


def _groups(lines: list[DraftIngredientLine]) -> list[tuple[int, str | None, int]]:
    """(groupIndex, groupTitle, line count) per group, in order."""
    groups: dict[int, list] = {}
    for line in lines:
        groups.setdefault(line.groupIndex, []).append(line)
    return [(index, members[0].groupTitle, len(members)) for index, members in groups.items()]


def test_quiche_ingredient_groups():
    draft = parse_recipe_draft(QUICHE_TEXT)
    assert _groups(draft.recipeIngredients) == [(0, "Crust", 5), (1, "Filling", 12)]


def test_chicken_marsala_ingredient_groups():
    draft = parse_recipe_draft(CHICKEN_MARSALA_TEXT)
    assert _groups(draft.recipeIngredients) == [(0, None, 4), (1, None, 4), (2, None, 4)]


def test_cinnamon_rolls_ingredient_groups():
    draft = parse_recipe_draft(CINNAMON_ROLLS_TEXT)
    lines = draft.recipeIngredients
    assert lines[0].parsed is False
    assert lines[0].groupIndex == 0
    assert _groups(lines) == [(0, None, 1), (1, "Mis en place in big glass bowl", 4), (2, None, 2)]


def test_orphan_heading_alone_in_block_is_a_line():
    draft = parse_recipe_draft("Ingredients\n1 cup flour\n\nSalt\n")
    line = draft.recipeIngredients[1]
    assert line.name == "Salt"
    assert line.parsed is False
    assert _codes(draft) == ["UNPARSED_INGREDIENT"]


def test_mid_block_heading_is_a_line():
    draft = parse_recipe_draft("Ingredients\n1 cup flour\nCrust\n2 eggs\n")
    assert len(draft.recipeIngredients) == 3
    crust = draft.recipeIngredients[1]
    assert crust.name == "Crust"
    assert crust.parsed is False
    assert crust.groupIndex == 0
    assert crust.groupTitle is None


def test_heading_lookahead_is_next_line_only():
    draft = parse_recipe_draft("Ingredients\nSauce stuff\nzzz\n1 cup broth\n")
    assert len(draft.recipeIngredients) == 3
    assert draft.recipeIngredients[0].name == "Sauce stuff"
    assert draft.recipeIngredients[0].parsed is False
    assert all(line.groupTitle is None for line in draft.recipeIngredients)


# --- Instructions + ref recovery (rule 9) -------------------------------------


def test_steps_are_one_per_line_without_bullets_or_numbers():
    draft = parse_recipe_draft("Instructions\n1. Mix.\n- Bake.\n2) Cool.\n")
    assert [_content(draft, step) for step in range(3)] == [
        [_text("Mix.")],
        [_text("Bake.")],
        [_text("Cool.")],
    ]
    assert [step.order for step in draft.instructions] == [0, 1, 2]


def test_sourdough_first_step_refs():
    draft = parse_recipe_draft(SOURDOUGH_CANONICAL_TEXT)
    assert _content(draft, 0) == [
        _text("Autolyse "),
        _ref(0),
        _text(", "),
        _ref(1),
        _text(", and "),
        _ref(2),
        _text(". Rest 20-30 min."),
    ]


def _ref_indexes(content: list[dict[str, Any]]) -> list[int]:
    return [segment["ingredientIndex"] for segment in content if segment["t"] == "ref"]


def test_chicken_marsala_refs():
    draft = parse_recipe_draft(CHICKEN_MARSALA_TEXT)
    names = [line.name for line in draft.recipeIngredients]
    assert _ref_indexes(_content(draft, 1)) == [1, 2]
    assert _ref_indexes(_content(draft, 2)) == [0]
    melt_and_deglaze = _content(draft, 4)
    assert melt_and_deglaze[0] == _text("Melt ")
    assert [names[index] for index in _ref_indexes(melt_and_deglaze)] == [
        "margarine",
        "marsala wine",
        "chicken broth",
    ]
    # The first margarine line, not the second.
    assert _ref_indexes(melt_and_deglaze)[0] == names.index("margarine")
    assert _content(draft, 5) == [_text("Reduce by half. Remove from heat. Pad with margarine.")]


def test_quiche_crust_step_refs_both_exact():
    draft = parse_recipe_draft(QUICHE_TEXT)
    assert _content(draft, 0) == [_text("Whisk "), _ref(0), _text(" with "), _ref(1)]


def test_step_writing_the_alt_measure():
    draft = parse_recipe_draft(
        "Ingredients\n1 1/2 cups (180g) flour, AP, King Arthur Unbleached\n\nInstructions\nWhisk 1 1/2 cups flour\n"
    )
    assert _content(draft, 0) == [_text("Whisk "), _ref(0, 1.5, "cup")]


def test_quiche_filling_step_refs_only_measured_mentions():
    draft = parse_recipe_draft(QUICHE_TEXT)
    content = _content(draft, 9)
    assert content[0] == _text("Whisk ")
    refs = [segment for segment in content if segment["t"] == "ref"]
    assert refs == [_ref(9), _ref(10), _ref(15)]
    names = [draft.recipeIngredients[ref["ingredientIndex"]].name for ref in refs]
    assert names == ["milk", "eggs", "cheddar"]


def test_cinnamon_rolls_tangzhong_partial_usage():
    draft = parse_recipe_draft(CINNAMON_ROLLS_TEXT)
    assert _content(draft, 0) == [
        _text("Make Tangzhong. Cook 150mL(g) water with "),
        _ref(1, 30, "g"),
        _text(
            " until mixture reaches 175F. Constantly whisk to prevent burning and even distribution of heat."
        ),
    ]


_WATER_LINE = "3 to 5 tablespoons (43g to 71g) water, ice-cold"


@pytest.mark.parametrize(
    ("line", "step", "expected"),
    [
        ("5 tsp salt", "Add 0.5 tsp salt", [_text("Add "), _ref(0, 0.5, "tsp")]),
        ("1/2 cup sugar", "Add 1 1/2 cups sugar", [_text("Add "), _ref(0, 1.5, "cup")]),
        ("1 tsp salt", "Add 1-2 tsp salt", [_text("Add 1-2 tsp salt")]),
        (_WATER_LINE, "Add 43g to 71g water", [_text("Add "), _ref(0, 43, "g"), _text(" to "), _ref(0, 71, "g")]),
        (
            _WATER_LINE,
            "Add 3 to 5 tablespoons water",
            [_text("Add "), _ref(0, 3, "tbsp"), _text(" to "), _ref(0, 5, "tbsp")],
        ),
        (
            _WATER_LINE,
            "Add 3tbsp water to 5tbsp water",
            [_text("Add "), _ref(0, 3, "tbsp"), _text(" to "), _ref(0, 5, "tbsp")],
        ),
        (_WATER_LINE, "Add 43g water", [_text("Add "), _ref(0, 43, "g")]),
        ("5 tsp salt", "Add 2 tbsp salt", [_text("Add 2 tbsp salt")]),
        (
            "1 cup chicken\nchicken broth, to taste",
            "Add 1 cup chicken broth",
            [_text("Add "), _ref(0), _text(" broth")],
        ),
        (
            "1 cup flour, bread\n200g flour",
            "Add 200g flour, bread crumbs",
            [_text("Add 200g flour, bread crumbs")],
        ),
    ],
)
def test_ref_boundaries_and_partial_usage(line: str, step: str, expected: list[dict[str, Any]]):
    assert _one_step(line, step) == expected


@pytest.mark.parametrize(
    ("lines", "step", "amount", "named"),
    [
        # (a) The unit is not an alias of the named line's measure units.
        ("5 tsp salt", "Add 2 tbsp salt", "2 tbsp", ["5 tsp salt"]),
        # (b) The longest textual match resolves to no line (no shorter retry, R2-DD-3).
        ("1 cup flour, bread\n200g flour", "Add 200g flour, bread crumbs", "200g", ["1 cup flour, bread"]),
        ("1 cup salt\n2 tbsp salt", "Add 30g salt", "30g", ["1 cup salt", "2 tbsp salt"]),
    ],
)
def test_ref_unit_mismatch_warns(lines: str, step: str, amount: str, named: list[str]):
    draft = parse_recipe_draft(f"Ingredients\n{lines}\n\nInstructions\nMix.\n{step}\n")
    # The span stays text as before; the warning only adds information.
    assert _content(draft, 1) == [_text(step)]
    assert _codes(draft) == ["REF_UNIT_MISMATCH"]
    warning = draft.warnings[0]
    assert warning.path == "instructions[1]"
    assert f"'{amount}" in warning.message
    for raw in named:
        assert f"'{raw}'" in warning.message


@pytest.mark.parametrize(
    ("lines", "step"),
    [
        ("1 tsp salt", "Add 1-2 tsp salt"),  # a range in the line's unit, not a unit mismatch
        ("1 tsp salt", "Add salt"),  # a bare name is no mention
        ("1 medium-large (227g) onion", "Caramelize 227g onions"),  # name not written as the line's
        ("1 tsp salt", "Add 2 tsp salt"),  # partial usage carries its own qty
        ("1 cup chicken\nchicken broth, to taste", "Add 1 cup chicken broth"),
    ],
)
def test_no_ref_warning(lines: str, step: str):
    draft = parse_recipe_draft(f"Ingredients\n{lines}\n\nInstructions\n{step}\n")
    assert [warning for warning in draft.warnings if warning.path == "instructions[0]"] == []


def test_ref_unit_mismatch_message_truncates_reflected_line():
    long_name = "z" * (_MAX_WARNING_LINE_LEN + 10)
    draft = parse_recipe_draft(f"Ingredients\n5 tsp {long_name}\n\nInstructions\nAdd 2 tbsp {long_name}\n")
    assert _codes(draft) == ["REF_UNIT_MISMATCH"]
    message = draft.warnings[0].message
    assert "…" in message
    assert "z" * _MAX_WARNING_LINE_LEN not in message


def test_ref_warnings_respect_the_cap():
    steps = "\n".join(f"Add 2 tbsp salt {index}" for index in range(75))
    draft = parse_recipe_draft(f"Ingredients\n5 tsp salt\n\nInstructions\n{steps}\n")
    assert len(draft.warnings) == _MAX_WARNINGS + 1
    assert _codes(draft)[-1] == "WARNINGS_TRUNCATED"
    assert set(_codes(draft)[:-1]) == {"REF_UNIT_MISMATCH"}
    assert len(draft.instructions) == 75


@pytest.mark.parametrize(
    ("line", "step", "restated", "ref"),
    [
        ("1/2 teaspoon salt, kosher", "Add 0.5 tsp salt", True, _ref(0)),  # spelling and unit token differ
        ("1/2 tsp salt", "Add ½ tsp salt", True, _ref(0)),  # spelling differs
        ("1/2 tsp salt", "Add 0.5 tsp salt", True, _ref(0)),
        ("1/2 teaspoon salt", "Add 1/2 tsp salt", True, _ref(0)),  # unit token differs
        ("1x shallot", "Add 1 shallot", True, _ref(0)),  # `x` vs no token
        # Singular and plural of one unit word are the same spelling (owner, 2026-12-14).
        ("2 cup chicken broth", "Add 2 cups chicken broth", False, _ref(0)),
        ("1 teaspoon salt", "Add 1 teaspoons salt", False, _ref(0)),
        ("2 tablespoons oil", "Add 2 tablespoon oil", False, _ref(0)),
        ("2 lbs chicken", "Add 2 lb chicken", False, _ref(0)),
        ("2 pounds chicken", "Add 2 pound chicken", False, _ref(0)),
        ("8 ozm cheese", "Add 8 ozm cheese", False, _ref(0)),
        ("200 grams flour", "Add 200 gram flour", False, _ref(0)),
        ("2 teaspoons salt", "Add 2 tsp salt", True, _ref(0)),  # an abbreviation is not a plural
        ("1/2 tsp salt", "Add 1/2 TSP. salt", False, _ref(0)),  # case and a trailing `.` are ignored
        ("180g flour", "Add 180g flour", False, _ref(0)),
        ("180g flour", "Add 180 g flour", False, _ref(0)),  # spacing is not spelling
        # A ref to the line's alt measure is checked against the alt as written.
        ("1 1/2 cups (180g) flour", "Add 1 1/2 cups flour", False, _ref(0, 1.5, "cup")),
        ("1 1/2 cups (180g) flour", "Add 1.5 cups flour", True, _ref(0, 1.5, "cup")),
        ("1 1/2 cups (180g) flour", "Add 1 1/2 c flour", True, _ref(0, 1.5, "cup")),
        ("1/2 teaspoon salt", "Add 1 tsp salt", False, _ref(0, 1, "tsp")),  # a partial amount carries its own qty
    ],
)
def test_ref_amount_restated(line: str, step: str, restated: bool, ref: dict[str, Any]):
    draft = parse_recipe_draft(f"Ingredients\n{line}\n\nInstructions\n{step}\n")
    refs = [segment for segment in _content(draft, 0) if segment["t"] == "ref"]
    # The ref is kept as before; the warning only asks review to confirm it.
    assert refs == [ref]
    step_warnings = [warning for warning in draft.warnings if warning.path == "instructions[0]"]
    if not restated:
        assert step_warnings == []
        return
    assert [warning.code.value for warning in step_warnings] == ["REF_AMOUNT_RESTATED"]
    assert line.split(",")[0] in step_warnings[0].message


def test_range_ref_to_the_alt_is_not_restated():
    draft = parse_recipe_draft(
        "Ingredients\n3 to 5 tablespoons (43g to 71g) water\n\nInstructions\nAdd 3-5 tbsp water\n"
    )
    assert _ref_indexes(_content(draft, 0)) == [0, 0]
    assert _codes(draft) == ["ALT_MEASURE"]


def test_quiche_restates_only_the_salt_amount():
    draft = parse_recipe_draft(QUICHE_TEXT)
    crust_warnings = [warning for warning in draft.warnings if warning.path == "instructions[0]"]
    assert [warning.code.value for warning in crust_warnings] == ["REF_AMOUNT_RESTATED"]
    assert "'0.5 tsp'" in crust_warnings[0].message
    assert "1/2 teaspoon salt, kosher" in crust_warnings[0].message


def test_exact_beats_partial():
    draft = parse_recipe_draft("Ingredients\n750g flour\n250g flour\n\nInstructions\nAdd 250g flour\n")
    assert _content(draft, 0) == [_text("Add "), _ref(1)]


def test_tie_prefers_line_not_yet_referenced():
    draft = parse_recipe_draft(
        "Ingredients\n1 tbsp margarine\n1 tbsp margarine\n\n"
        "Instructions\nMelt 1 tbsp margarine.\nAdd 1 tbsp margarine.\n"
    )
    assert _ref_indexes(_content(draft, 0)) == [0]
    assert _ref_indexes(_content(draft, 1)) == [1]


def test_bare_count_partial_usage():
    draft = parse_recipe_draft("Ingredients\n5 large eggs\n\nInstructions\nAdd 2 eggs\n")
    assert _content(draft, 0) == [_text("Add "), _ref(0, 2, "ea")]


@pytest.mark.parametrize(
    "text", [SOURDOUGH_CANONICAL_TEXT, CHICKEN_MARSALA_TEXT, QUICHE_TEXT, CINNAMON_ROLLS_TEXT]
)
def test_no_empty_text_segments(text: str):
    draft = parse_recipe_draft(text)
    for step in draft.instructions:
        for segment in step.content:
            if segment.t == "text":
                assert segment.v != ""


# --- Instruction groups (rule 6, Instructions half) ---------------------------


def test_chicken_marsala_steps_collapse_to_one_group():
    draft = parse_recipe_draft(CHICKEN_MARSALA_TEXT)
    assert len(draft.instructions) == 6
    assert {step.groupIndex for step in draft.instructions} == {0}


def test_quiche_steps_keep_their_groups():
    draft = parse_recipe_draft(QUICHE_TEXT)
    assert [step.groupIndex for step in draft.instructions] == [0] * 5 + [1] + [2] * 5
    assert draft.instructions[5].content[0].model_dump() == {"t": "text", "v": "Preheat oven to 375°F"}


def test_orphan_instruction_heading_is_a_step():
    draft = parse_recipe_draft("Instructions\nMix.\n\nServe\n")
    assert len(draft.instructions) == 2
    assert _content(draft, 1) == [_text("Serve")]


# --- Never drop (rule 11) -----------------------------------------------------

_SECTION_NAMES = {"notes", "ingredients", "instructions"}
_URL_ONLY_RE = re.compile(r"https?://[^\s<>\"]+")
_RANGE_SEPARATOR_RE = re.compile(r"(?:\s*[-–]\s*|\s+to\s+)")
_QTY_START = "[0-9½⅓⅔¼¾⅛]"


def _section_key(line: str) -> str | None:
    key = line.strip().rstrip(":").strip().lower()
    return key if key in _SECTION_NAMES else None


def _clean(line: str) -> str:
    return re.sub(r"^[-•*]\s*", "", line.strip(), count=1)


def _clean_step(line: str) -> str:
    """A step source line as the parser cleans it: one bullet or `1.` / `1)`."""
    stripped = line.strip()
    return re.sub(r"^(?:[-•*]\s*|[0-9]+[.)]\s+)", "", stripped, count=1) or stripped


def _step_pattern(draft: RecipeDraftResponse, content: list[DraftSegment]) -> str:
    parts: list[str] = []
    for position, segment in enumerate(content):
        if segment.t == "text":
            parts.append(re.escape(segment.v))
            continue
        following = content[position + 1 : position + 3]
        is_range_low = (
            len(following) == 2
            and following[0].t == "text"
            and _RANGE_SEPARATOR_RE.fullmatch(following[0].v) is not None
            and following[1].t == "ref"
            and following[1].ingredientIndex == segment.ingredientIndex
        )
        if is_range_low:
            parts.append(f"({_QTY_START}[^,]*?)")
            continue
        line = draft.recipeIngredients[segment.ingredientIndex]
        qualifier_group = (
            f"(?:{re.escape(', ' + ', '.join(line.qualifiers))})?" if line.qualifiers else ""
        )
        parts.append(f"({_QTY_START}[^,]*?{re.escape(line.name)}{qualifier_group})")
    return "".join(parts)


@pytest.mark.parametrize(
    "text",
    [SOURDOUGH_CANONICAL_TEXT, CHICKEN_MARSALA_TEXT, QUICHE_TEXT, CINNAMON_ROLLS_TEXT],
    ids=["sourdough", "chicken_marsala", "quiche", "cinnamon_rolls"],
)
def test_never_drops_content(text: str):
    draft = parse_recipe_draft(text)

    pre_header: list[str] = []
    sections: dict[str, list[str]] = {name: [] for name in _SECTION_NAMES}
    current: str | None = None
    for line in text.split("\n"):
        key = _section_key(line)
        if key is not None:
            current = key
            continue
        (pre_header if current is None else sections[current]).append(line)

    haystacks = [draft.title or "", draft.notes or ""]
    haystacks += [source.url or "" for source in draft.sources]
    haystacks += [line.groupTitle or "" for line in draft.recipeIngredients]
    haystacks += [line.raw for line in draft.recipeIngredients]

    checked = [(line, True) for line in pre_header]
    checked += [(line, False) for line in sections["notes"] + sections["ingredients"]]
    for line, is_pre_header in checked:
        if not line.strip():
            continue
        cleaned = _clean(line)
        if is_pre_header and _URL_ONLY_RE.fullmatch(line.strip()):
            cleaned = cleaned.rstrip(".,;:!?)")
        assert any(cleaned in haystack for haystack in haystacks), line

    # (i) Every ingredient-section line is a draft line or a group title.
    titled_groups = {line.groupIndex for line in draft.recipeIngredients if line.groupTitle is not None}
    ingredient_section_lines = [line for line in sections["ingredients"] if line.strip()]
    assert len(draft.recipeIngredients) + len(titled_groups) == len(ingredient_section_lines)

    # (ii) Every step line is a step, and only ref spans are missing from its text.
    # A block's first line is its heading only by position: the block has more
    # lines and the draft gives its first step that line as groupTitle.
    blocks: list[list[str]] = [[]]
    for line in sections["instructions"]:
        if line.strip():
            blocks[-1].append(line)
        elif blocks[-1]:
            blocks.append([])
    step_lines: list[str] = []
    for block in (block for block in blocks if block):
        heading = block[0].strip().rstrip(":").strip()
        first_step = len(step_lines)
        if (
            len(block) > 1
            and first_step < len(draft.instructions)
            and draft.instructions[first_step].groupTitle == heading
        ):
            block = block[1:]
        step_lines += block
    assert len(draft.instructions) == len(step_lines)
    for step, source_line in zip(draft.instructions, step_lines):
        pattern = _step_pattern(draft, step.content)
        assert re.fullmatch(pattern, _clean_step(source_line), re.IGNORECASE) is not None, source_line


# --- Catalog matching (rule 12, DD-2) -------------------------------------------


def test_draft_route_matches_catalog_ingredients(client, session: Session):
    whole_wheat = Ingredient(name="flour", qualifiers=["whole wheat"])
    water = Ingredient(name=" Water ", qualifiers=None)
    stray = Ingredient(name="stray comment")
    session.add_all(
        [
            whole_wheat,
            water,
            Ingredient(name="salt", qualifiers=["kosher"]),
            Ingredient(name="salt", qualifiers=["kosher"]),
            stray,
        ]
    )
    session.commit()
    raw_text = SOURDOUGH_CANONICAL_TEXT.replace(
        "7g yeast, active dry\n", "7g yeast, active dry\nstray comment\n", 1
    )

    response = client.post("/recipe/draft", json={"rawText": raw_text})

    assert response.status_code == 200
    lines = response.json()["recipeIngredients"]
    assert lines[0]["ingredientId"] == whole_wheat.id
    assert lines[1]["ingredientId"] is None  # flour, all-purpose: no catalog row
    assert lines[2]["ingredientId"] == water.id  # trimmed + case-insensitive, None == []
    assert lines[3]["ingredientId"] is None  # two salt, kosher rows: ambiguous
    assert lines[5]["parsed"] is False
    assert lines[5]["name"] == stray.name
    assert lines[5]["ingredientId"] is None  # an unparsed line never gets an id


def test_match_ingredients_ignores_qualifier_order_and_case(session: Session):
    flour = Ingredient(name="Flour", qualifiers=["organic", "whole wheat"])
    session.add(flour)
    session.commit()
    draft = RecipeDraftResponse(
        recipeIngredients=[
            DraftIngredientLine(
                raw="1 cup flour",
                qty=1,
                unit="cup",
                name="flour",
                qualifiers=["Whole Wheat", "Organic"],
            )
        ]
    )

    match_ingredients(draft, session)

    assert draft.recipeIngredients[0].ingredientId == flour.id


def test_match_ingredients_skips_non_string_stored_qualifiers(session: Session):
    flour = Ingredient(name="flour", qualifiers=["whole wheat"])
    flour.qualifiers = ["whole wheat", 1]  # the JSON column enforces nothing
    session.add(flour)
    session.commit()
    draft = RecipeDraftResponse(
        recipeIngredients=[
            DraftIngredientLine(
                raw="1 cup flour", qty=1, unit="cup", name="flour", qualifiers=["whole wheat"]
            )
        ]
    )

    match_ingredients(draft, session)  # must not raise

    # The non-string element is skipped, so the stored set is {"whole wheat"}.
    assert draft.recipeIngredients[0].ingredientId == flour.id


def test_match_ingredients_trims_all_whitespace_from_catalog_names(session: Session):
    cumin = Ingredient(name="cumin\t")
    session.add(cumin)
    session.commit()
    draft = RecipeDraftResponse(
        recipeIngredients=[DraftIngredientLine(raw="1 tsp cumin", qty=1, unit="tsp", name="cumin")]
    )

    match_ingredients(draft, session)

    assert draft.recipeIngredients[0].ingredientId == cumin.id
