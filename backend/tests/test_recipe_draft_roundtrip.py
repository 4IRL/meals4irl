"""Round trips between the canonical renderer and the F23 draft parser, plus the owner's real
recipes parsed as workshopped (spec: `docs/recipe-format.md`).

`test_sourdough_seed.py` is the render half of the sourdough round trip; the parse half is here.
The sample recipes are seeded, rendered and re-parsed through the helpers of
`tests.test_sample_recipes_seed` (R2-DD-11: reuse, no copy).
"""

from typing import Any

from sqlmodel import Session, select

from models.recipe import Recipe
from models.recipe_instruction_segments import TextSegment
from services.recipe_draft import (
    DraftRefSegment,
    RecipeDraftResponse,
    parse_recipe_draft,
)
from services.sample_recipes_fixture import SAMPLE_RECIPES
from services.sourdough_fixture import SOURDOUGH_CANONICAL_TEXT, SOURDOUGH_DATA
from services.unit_conversion import normalize_unit
from tests.recipe_ingest_samples import (
    CHICKEN_MARSALA_TEXT,
    CINNAMON_ROLLS_TEXT,
    LEMON_CHICKEN_TEXT,
    QUICHE_TEXT,
)
from tests.test_sample_recipes_seed import _render, _seed_all


def _expected_segment(segment: dict[str, Any]) -> dict[str, Any]:
    """A fixture segment in the draft's dump shape: `ingredient_index` renamed `ingredientIndex`,
    missing ref `qty`/`unit` filled with `None`."""
    if segment["t"] != "ref":
        return segment
    return {
        "t": "ref",
        "ingredientIndex": segment["ingredient_index"],
        "qty": segment.get("qty"),
        "unit": segment.get("unit"),
    }


def _leading_text(draft: RecipeDraftResponse, step_index: int) -> str:
    """The text of step `step_index`'s first segment; fails readably if the step does not start with text."""
    content = draft.instructions[step_index].content
    assert content, f"step {step_index} has no segments"
    assert isinstance(content[0], TextSegment), content[0]
    return content[0].v


def _refs(draft: RecipeDraftResponse, step_index: int) -> list[DraftRefSegment]:
    """Ref segments of step `step_index`, in order."""
    return [
        segment
        for segment in draft.instructions[step_index].content
        if isinstance(segment, DraftRefSegment)
    ]


def _warning_codes_and_paths(draft: RecipeDraftResponse) -> list[tuple[str, str | None]]:
    """(code value, path) pair for each warning, in order."""
    return [(warning.code.value, warning.path) for warning in draft.warnings]


def test_sourdough_canonical_round_trips() -> None:
    draft = parse_recipe_draft(SOURDOUGH_CANONICAL_TEXT)

    assert draft.warnings == []
    assert draft.title is None
    assert draft.notes == SOURDOUGH_DATA["notes"]

    assert len(draft.recipeIngredients) == len(SOURDOUGH_DATA["ingredients"])
    for index, line in enumerate(draft.recipeIngredients):
        data = SOURDOUGH_DATA["ingredients"][index]
        assert (line.qty, line.unit, line.name, line.qualifiers, line.modifiers) == (
            data["qty"],
            data["unit"],
            data["name"],
            data.get("qualifiers") or [],
            None,
        ), index

    assert len(draft.instructions) == len(SOURDOUGH_DATA["instructions"])
    for step_index, step in enumerate(draft.instructions):
        expected = [
            _expected_segment(segment)
            for segment in SOURDOUGH_DATA["instructions"][step_index]["content"]
        ]
        assert [segment.model_dump(mode="json") for segment in step.content] == expected, step_index


def test_sample_recipes_round_trip(session: Session) -> None:
    _seed_all(session)

    for data in SAMPLE_RECIPES:
        title = data["title"]
        recipe = session.exec(select(Recipe).where(Recipe.title == title)).one()
        draft = parse_recipe_draft(_render(session, recipe))

        fixture_lines = data["ingredients"]
        assert len(draft.recipeIngredients) == len(fixture_lines), title

        unparsed_paths: set[str] = set()
        for index, (line, fixture) in enumerate(zip(draft.recipeIngredients, fixture_lines, strict=True)):
            label = f"{title} line {index}"
            if fixture.get("qty") is None:
                # Rendered without a quantity, so the line comes back unparsed, its rendered text as the name.
                rendered_text = ", ".join([fixture["name"], *(fixture.get("qualifiers") or [])])
                assert line.parsed is False, label
                assert line.name == rendered_text, label
                unparsed_paths.add(f"recipeIngredients[{index}]")
                continue
            assert line.qty == fixture["qty"], label
            assert line.name == fixture["name"], label
            assert normalize_unit(fixture["unit"]) == line.unit, label
            # A qualifier that is a prep word may land in modifiers; the identity words must all survive.
            assert sorted(line.qualifiers + ([line.modifiers] if line.modifiers else [])) == sorted(
                fixture.get("qualifiers") or []
            ), label

        unparsed_warning_paths = {
            warning.path for warning in draft.warnings if warning.code.value == "UNPARSED_INGREDIENT"
        }
        assert unparsed_warning_paths == unparsed_paths, title


def test_owner_recipes_parse_as_workshopped_chicken_marsala() -> None:
    draft = parse_recipe_draft(CHICKEN_MARSALA_TEXT)

    assert draft.title == "Chicken Marsala"
    assert draft.notes is not None
    assert draft.notes.startswith("-If you need couple of batches")
    assert len(draft.recipeIngredients) == 12
    assert all(line.parsed for line in draft.recipeIngredients)
    assert draft.recipeIngredients[3].qtyText == "to taste"
    assert draft.recipeIngredients[4].raw == "8 oz mushrooms"
    assert draft.recipeIngredients[4].unit == "ozm"
    assert len(draft.instructions) == 6
    assert draft.sources == []
    # Step 4's `2 cups chicken broth` restates the `2 cup chicken broth` line only by plural: no REF_AMOUNT_RESTATED.
    assert _warning_codes_and_paths(draft) == [("AMBIGUOUS_UNIT", "recipeIngredients[4]")]


def test_owner_recipes_parse_as_workshopped_quiche() -> None:
    draft = parse_recipe_draft(QUICHE_TEXT)

    assert draft.title == "Roasted Butternut Squash & Spinach Quiche (a la Natasha)"
    assert [source.model_dump() for source in draft.sources] == [
        {
            "kind": "url",
            "url": "https://www.kingarthurbaking.com/recipes/classic-single-pie-crust-recipe",
            "label": None,
            "originalUrl": None,
        },
        {
            "kind": "url",
            "url": "https://www.kingarthurbaking.com/recipes/roasted-butternut-squash-spinach-quiche-recipe",
            "label": None,
            "originalUrl": None,
        },
    ]
    assert draft.notes == "20 min caramelization\nDouble crust next time"

    lines = draft.recipeIngredients
    assert len(lines) == 17
    assert all(line.parsed for line in lines)
    # Groups as in Step 4: `Crust` (index 0, 5 lines) then `Filling` (index 1, 12 lines).
    assert [(line.groupIndex, line.groupTitle) for line in lines] == [(0, "Crust")] * 5 + [(1, "Filling")] * 12
    assert (lines[0].qty, lines[0].qtyMax, lines[0].unit) == (180, None, "g")
    assert lines[0].alt is not None
    assert (lines[0].alt.qty, lines[0].alt.qtyMax, lines[0].alt.unit) == (1.5, None, "cup")

    assert len(draft.instructions) == 11
    # Every line with a parenthesized second amount gives ALT_MEASURE. Step 0 writes `0.5 tsp salt` for the
    # `1/2 teaspoon salt, kosher` line; `180g flour` matches as written. Step 1's `46g shortening` names the
    # `vegetable shortening` line by a suffix of its name.
    alt_lines = [0, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16]
    assert _warning_codes_and_paths(draft) == [
        *(("ALT_MEASURE", f"recipeIngredients[{index}]") for index in alt_lines),
        ("REF_AMOUNT_RESTATED", "instructions[0]"),
        ("REF_NAME_PARTIAL", "instructions[1]"),
    ]
    assert [(ref.ingredientIndex, ref.qty, ref.unit) for ref in _refs(draft, 1)] == [(2, None, None)]


def test_owner_recipes_parse_as_workshopped_cinnamon_rolls() -> None:
    draft = parse_recipe_draft(CINNAMON_ROLLS_TEXT)

    assert draft.title == "Cinnamon rolls"
    assert [source.model_dump() for source in draft.sources] == [
        {"kind": "video", "url": "https://youtu.be/QsMNoGvPAJ4", "label": None, "originalUrl": None}
    ]
    assert draft.notes is not None
    assert "Pumpkin spice version" in draft.notes.split("\n")

    lines = draft.recipeIngredients
    assert len(lines) == 7
    assert lines[0].parsed is False
    assert lines[1].raw == "-450g AP flour"
    assert lines[6].name == "buttermilk"

    assert len(draft.instructions) == 12

    # Step 0: one partial-usage ref to the `450g AP flour` line (rule 9).
    assert _leading_text(draft, 0).startswith("Make Tangzhong. Cook 150mL(g) water with ")
    step_zero_refs = _refs(draft, 0)
    assert [(ref.ingredientIndex, ref.qty, ref.unit) for ref in step_zero_refs] == [(1, 30, "g")]

    # The `Add Tangzhong directly…` step refs only the buttermilk line, at its primary measure.
    tangzhong_steps = [
        index
        for index in range(len(draft.instructions))
        if _leading_text(draft, index).startswith("Add Tangzhong directly")
    ]
    assert len(tangzhong_steps) == 1
    tangzhong_refs = _refs(draft, tangzhong_steps[0])
    assert [(ref.ingredientIndex, ref.qty, ref.unit) for ref in tangzhong_refs] == [(6, None, None)]

    # Step 2 (`Add 70g butter, 1 cube at a time…`) has no ref: the butter line is unparsed.
    assert _leading_text(draft, 2).startswith("Add 70g butter, 1 cube at a time")
    assert _refs(draft, 2) == []

    assert _warning_codes_and_paths(draft) == [("UNPARSED_INGREDIENT", "recipeIngredients[0]")]


def test_owner_recipes_parse_as_workshopped_lemon_chicken() -> None:
    draft = parse_recipe_draft(LEMON_CHICKEN_TEXT)

    assert draft.title == "Lemon Chicken Almondine"
    assert draft.notes == "Prep: 20 minutes Marinate: 1 hour Cook: 20 minutes Serves: 6"
    lines = draft.recipeIngredients
    assert len(lines) == 14
    assert (lines[0].name, lines[0].qualifiers) == ("chicken", ["breast", "skinless", "boneless"])
    assert lines[0].modifiers == "butterflied, pounded to 1/4-inch thickness"
    assert [line.name for line in lines[4:7]] == ["pepper", "olive oil", "almonds"]
    assert lines[6].modifiers == "sliced"
    assert (lines[4].modifiers, lines[11].name, lines[11].modifiers) == ("freshly ground", "fresh parsley", "chopped")
    assert lines[12].name == "cayenne pepper"
    assert len(draft.instructions) == 4

    # Step 0: full names for lemon juice, Dijon mustard and garlic cloves; `oil` is a suffix of `olive oil`.
    # `0.25 tsp pepper` names both `freshly ground pepper` and `cayenne pepper`, so it stays text.
    assert [(ref.ingredientIndex, ref.qty, ref.unit) for ref in _refs(draft, 0)] == [
        (1, None, None),
        (2, None, None),
        (3, None, None),
        (5, None, None),
    ]
    assert ", and 0.25 tsp pepper in a small bowl. Beat in " in [
        segment.v for segment in draft.instructions[0].content if isinstance(segment, TextSegment)
    ]
    # Step 1: `almonds` is a suffix of `sliced almonds`.
    assert [(ref.ingredientIndex, ref.qty, ref.unit) for ref in _refs(draft, 1)] == [(6, None, None)]

    assert _warning_codes_and_paths(draft) == [
        ("PRE_HEADER_TEXT", "notes"),
        ("AMBIGUOUS_UNIT", "recipeIngredients[6]"),
        ("REF_AMOUNT_RESTATED", "instructions[0]"),
        ("REF_NAME_PARTIAL", "instructions[0]"),
        ("REF_NAME_PARTIAL", "instructions[0]"),
        ("REF_NAME_PARTIAL", "instructions[1]"),
    ]
    messages = [warning.message for warning in draft.warnings]
    assert "Step amount '3 tbsp' restates recipeIngredients[2] '3 tablespoons Dijon mustard'" in messages[2]
    assert messages[3].startswith("Step names 'pepper', which could be recipeIngredients[4]")
    assert "recipeIngredients[12] '1/4 teaspoon cayenne pepper'" in messages[3]
    assert messages[4] == "Step names 'oil' for recipeIngredients[5] '1/3 cup olive oil'; confirm it."
    assert messages[5] == "Step names 'almonds' for recipeIngredients[6] '2.5 oz sliced almonds'; confirm it."
