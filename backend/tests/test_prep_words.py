"""Prep against identity on an ingredient line (F53): `services.prep_words` and what the parser does with it."""

import re
import time
from collections import Counter

import pytest

from services import prep_words
from services.recipe_draft import CatalogEntry, DraftIngredientLine, _parse_ingredient_line, parse_recipe_draft
from tests.prep_word_samples import HELD_OUT_SAMPLES, KNOWN_MISSES, REVIEW_SAMPLES, TUNING_SAMPLES, PrepSample

SAMPLES = [*TUNING_SAMPLES, *HELD_OUT_SAMPLES, *REVIEW_SAMPLES]


def _words(text: str) -> Counter[str]:
    return Counter(re.sub(r"[,;]", " ", text).split())


def _kept(line: DraftIngredientLine) -> Counter[str]:
    return _words(" ".join([line.name, *line.qualifiers, line.modifiers or ""]))


def _identify(line: str, *catalog: CatalogEntry) -> DraftIngredientLine:
    return parse_recipe_draft(f"Ingredients\n{line}", catalog).recipeIngredients[0]


@pytest.mark.parametrize("sample", SAMPLES, ids=[sample.line for sample in SAMPLES])
def test_sample(sample: PrepSample) -> None:
    line = _parse_ingredient_line(sample.line)
    assert line is not None
    split = (line.name, line.qualifiers, line.modifiers)
    # A miss that is fixed leaves the list, so it only ever names what is still wrong.
    assert (split == sample[1:]) is (sample.line not in KNOWN_MISSES), split


@pytest.mark.parametrize("sample", SAMPLES, ids=[sample.line for sample in SAMPLES])
def test_no_word_is_dropped(sample: PrepSample) -> None:
    line = _parse_ingredient_line(sample.line)
    assert line is not None
    lost = _words(sample.line) - _kept(line)
    # What is left is the amount, its unit and `to taste`.
    amount = re.match(r"[\d/ ]*(?:[a-zA-Z]+)?", sample.line)
    assert amount is not None
    assert not lost - _words(amount.group()) - _words(line.qtyText or ""), lost


def test_no_word_is_dropped_whatever_the_order() -> None:
    pieces = ["chopped", "finely", "fresh", "ground", "and", "&", "cold", "90F", "beef", "tomatoes", ",", "ice-cold", "hot"]
    for first in pieces:
        for second in pieces:
            for third in pieces:
                for fourth in ("", "pepper", ", chopped"):
                    rest = f"{first} {second} {third} {fourth}"
                    line = _parse_ingredient_line(f"1 kg {rest}")
                    if line is not None:
                        assert _kept(line) == _words(rest), rest


def test_half_a_phrase_is_left_whole() -> None:
    line = _parse_ingredient_line("2 cups washed and dried lettuce")
    assert line is not None and (line.name, line.modifiers) == ("washed and dried lettuce", None)


@pytest.mark.parametrize(("line", "is_prep"), [("1 cup whole milk, hot", True), ("2 banana peppers, hot", False)])
def test_the_last_word_of_a_name_says_what_the_food_is(line: str, is_prep: bool) -> None:
    parsed = _parse_ingredient_line(line)
    assert parsed is not None and (parsed.modifiers, parsed.qualifiers) == (("hot", []) if is_prep else (None, ["hot"]))


def test_a_name_of_prep_words_alone_is_kept_and_flagged() -> None:
    draft = parse_recipe_draft("Ingredients\n1 cup finely chopped", (CatalogEntry(1, "chopped"), CatalogEntry(2, "onion")))
    assert (draft.recipeIngredients[0].name, draft.recipeIngredients[0].modifiers) == ("finely chopped", None)
    assert [warning.code.value for warning in draft.warnings] == ["UNMATCHED_INGREDIENT"]


@pytest.mark.parametrize(
    ("line", "ingredient_id", "name", "qualifiers", "modifiers"),
    [
        # Prep no longer stands between the line and its row.
        ("1/4 tsp freshly ground pepper", 1, "pepper", [], "freshly ground"),
        ("800g water, 90F", 2, "water", [], "90F"),
        # A row that starts among the prep words is the name: the catalog knows better.
        ("2 cups diced tomatoes", 4, "diced tomatoes", [], None),
        ("2 cups drained, diced tomatoes, chilled; cool", 4, "diced tomatoes", [], "drained, chilled; cool"),
        ("2 cups halved tomatoes", 3, "tomatoes", [], "halved"),
        # Leftover words of the name and the size word stay qualifiers.
        ("2 large halved tomatoes yellow", 5, "tomatoes", ["large", "yellow"], "halved"),
        ("1 cup finely chopped walnuts", 7, "chopped walnuts", [], "finely"),
        ("1 cup chopped onion", 8, "onion", [], "chopped"),
        # Identity stays in the way, so the review asks.
        ("2 cups crushed tomatoes", None, "crushed tomatoes", [], None),
    ],
)
def test_catalog(
    line: str, ingredient_id: int | None, name: str, qualifiers: list[str], modifiers: str | None
) -> None:
    catalog = (
        CatalogEntry(1, "pepper"),
        CatalogEntry(2, "Water"),
        CatalogEntry(3, "tomatoes"),
        CatalogEntry(4, "Diced Tomatoes"),
        CatalogEntry(5, "tomatoes", ("yellow", "large")),
        CatalogEntry(6, "chopped"),
        CatalogEntry(7, "chopped walnuts"),
        CatalogEntry(8, "onion"),
        CatalogEntry(9, "walnuts"),
    )
    found = _identify(line, *catalog)
    assert (found.ingredientId, found.name.lower(), found.qualifiers, found.modifiers) == (
        ingredient_id,
        name,
        qualifiers,
        modifiers,
    )


_OWN_ROWS = (
    CatalogEntry(1, "olives"),
    CatalogEntry(2, "olives", ("Pitted",)),
    CatalogEntry(3, "shrimp"),
    CatalogEntry(4, "shrimp", ("cooked",)),
    CatalogEntry(5, "rice"),
    CatalogEntry(6, "rice", ("cooked",)),
    CatalogEntry(7, "dates", ("pitted",)),
    CatalogEntry(8, "pistachios", ("shelled",)),
    CatalogEntry(9, "cherries", ("stemmed", "pitted")),
    CatalogEntry(10, "chickpeas", ("uncooked",)),
    CatalogEntry(11, "chicken", ("breast", "butterflied")),
    CatalogEntry(12, "butter", ("softened",)),
    CatalogEntry(13, "butter", ("melted",)),
)


@pytest.mark.parametrize(
    ("line", "ingredient_id", "qualifiers", "modifiers"),
    [
        # After the name.
        ("1 cup olives, pitted", 2, ["pitted"], None),
        ("1 cup olives, sliced", 1, [], "sliced"),
        ("1 cup olives, pitted, sliced; rinse", 2, ["pitted"], "sliced; rinse"),
        ("1 lb shrimp, cooked", 4, ["cooked"], None),
        ("1 lb shrimp, peeled", 3, [], "peeled"),
        ("3 cups rice, cooked", 6, ["cooked"], None),
        ("1 cup dates, pitted", 7, ["pitted"], None),
        ("1 cup pistachios, shelled", 8, ["shelled"], None),
        ("1 cup cherries, stemmed, pitted, halved", 9, ["stemmed", "pitted"], "halved"),
        ("1 cup chickpeas, uncooked", 10, ["uncooked"], None),
        ("2 lb chicken, breast, butterflied", 11, ["breast", "butterflied"], None),
        # Before it.
        ("1 cup pitted olives", 2, ["pitted"], None),
        ("1 cup finely chopped pitted dates", 7, ["pitted"], "finely chopped"),
        ("1 cup stemmed and pitted cherries", 9, ["stemmed", "pitted"], None),
        ("1 cup pitted and stemmed dates", 7, ["pitted"], "stemmed"),
        ("1 cup uncooked chickpeas", 10, ["uncooked"], None),
        # No row says so, or two do: flagged.
        ("1 cup dates, chopped", None, [], "chopped"),
        ("1 cup cherries, pitted", None, [], "pitted"),
        ("1 cup butter, softened, melted", None, [], "softened, melted"),
        ("3 cups cooked rice", None, [], None),
    ],
)
def test_the_catalogs_own_row_comes_before_the_word_lists(
    line: str, ingredient_id: int | None, qualifiers: list[str], modifiers: str | None
) -> None:
    found = _identify(line, *_OWN_ROWS)
    assert (found.ingredientId, found.qualifiers, found.modifiers) == (ingredient_id, qualifiers, modifiers)


@pytest.mark.parametrize("food", ["rice", "spaghetti", "black beans", "quinoa", "chickpeas", "spinach", "eggs"])
@pytest.mark.parametrize("word", sorted(prep_words._COOKED))
def test_cooked_food_never_matches_the_raw_one(word: str, food: str) -> None:
    for line in (f"3 cups {word} {food}", f"3 cups {food}, {word}", f"3 cups {food}, {word} and drained", f"3 cups hot {word} {food}"):
        assert _identify(line, CatalogEntry(1, food)).ingredientId is None, line


@pytest.mark.parametrize(
    "extra",
    ["plus 2 tablespoons", "plus 1 cup for dusting", "plus a cup", "plus two spoons", "plus ½ cup", "plus more, about 2 tbsp",
     "chopped plus 1 tbsp", "or 1 tsp dried", "about 2 cups", "plus more (2 tbsp) for garnish"],
)  # fmt: skip
def test_an_amount_beside_the_lines_own_is_flagged(extra: str) -> None:
    assert _identify(f"1 cup sugar, {extra}", CatalogEntry(1, "sugar")).ingredientId is None


@pytest.mark.parametrize("extra", ["plus more for garnish", "plus extra", "plus some more", "or to taste", "for dusting"])
def test_an_extra_without_an_amount_is_not(extra: str) -> None:
    assert _identify(f"1 cup sugar, {extra}", CatalogEntry(1, "sugar")).ingredientId == 1


def test_steps_find_a_line_by_its_name_as_written() -> None:
    """With the prep words, and by the end of the name, which the review confirms as before."""
    text = "Ingredients\n1 cup finely chopped onion\n\nInstructions\nFry 1 cup finely chopped onion.\nAdd 1 cup onion."
    for catalog in (None, (CatalogEntry(1, "onion"),)):
        draft = parse_recipe_draft(text, catalog)
        assert [[segment.t for segment in step.content] for step in draft.instructions] == [["text", "ref", "text"]] * 2
        assert [warning.code.value for warning in draft.warnings] == ["REF_NAME_PARTIAL"]


@pytest.mark.parametrize(
    "rest",
    ["chopped " * 6000, "chopped, " * 5000, "finely " * 7000, "onion " * 4000 + ",seeded" * 3500, "9" * 40000, "9 " * 20000],
)
def test_long_lines_stay_fast(rest: str) -> None:
    start = time.perf_counter()
    parse_recipe_draft(f"Ingredients\n1 kg {rest}", (CatalogEntry(1, "onion"),))
    assert time.perf_counter() - start < 2
