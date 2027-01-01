"""Prep against identity on an ingredient line (F53): `services.prep_words` and what the parser does with it."""

import re
import time
from collections import Counter

import pytest

from services.prep_words import _COOKED
from services.recipe_draft import CatalogEntry, DraftIngredientLine, _parse_ingredient_line, parse_recipe_draft
from tests.prep_word_samples import (
    HELD_OUT_SAMPLES,
    KEPT_WHOLE,
    KNOWN_MISSES,
    REVIEW_SAMPLES,
    SECOND_REVIEW_LINES,
    SPLIT_WITHOUT_THE_ROW,
    TUNING_SAMPLES,
    PrepSample,
)

SAMPLES = [*TUNING_SAMPLES, *HELD_OUT_SAMPLES, *REVIEW_SAMPLES]
WITHOUT_THE_ROW = {sample.line: sample for sample in [*KEPT_WHOLE, *SPLIT_WITHOUT_THE_ROW]}
LINES = [*dict.fromkeys([*(sample.line for sample in SAMPLES), *SECOND_REVIEW_LINES])]


def _words(text: str) -> Counter[str]:
    return Counter(re.sub(r"[,;]", " ", text).split())


def _kept(line: DraftIngredientLine) -> Counter[str]:
    return _words(" ".join([line.name, *line.qualifiers, line.modifiers or ""]))


def _identify(line: str, *catalog: CatalogEntry) -> DraftIngredientLine:
    return parse_recipe_draft(f"Ingredients\n{line}", catalog).recipeIngredients[0]


def _settled(line: DraftIngredientLine) -> tuple[str, list[str], str | None]:
    """What a line holds once its offer, when it has one, is confirmed."""
    held = line.offer or line
    return held.name, held.qualifiers, held.modifiers


@pytest.mark.parametrize("sample", SAMPLES, ids=[sample.line for sample in SAMPLES])
def test_sample(sample: PrepSample) -> None:
    line = _identify(sample.line, CatalogEntry(1, sample.name, tuple(sample.qualifiers)))
    # A miss that is fixed leaves the list, so it only ever names what is still wrong.
    assert (_settled(line) == sample[1:]) is (sample.line not in KNOWN_MISSES), _settled(line)


@pytest.mark.parametrize("sample", SAMPLES, ids=[sample.line for sample in SAMPLES])
def test_sample_without_the_row(sample: PrepSample) -> None:
    line = _parse_ingredient_line(sample.line)
    assert line is not None
    assert (line.name, line.qualifiers, line.modifiers) == WITHOUT_THE_ROW.get(sample.line, sample)[1:]


_MAIN_CUTS = set(
    """minced diced chopped sliced grated shredded cubed beaten divided melted softened cold peeled crushed julienned
    zested juiced sifted packed toasted rinsed drained trimmed halved quartered freshly""".split()
)
_MAIN_STARTS = {"in", "into", "for", "at", "to", "until", "from", "with"}


def _matched_before(line: str, food: str) -> bool:
    """Whether the parser before F53 matched the line to a row of this name without a question. Its rule,
    copied here: the first comma part is the name, and every other holds a cut or starts with such a word."""
    cleaned = re.sub(r"[\s,]*(to taste|as needed)$", "", line)
    name, *parts = re.sub(r"^\d+(?:/\d+)?\s*(?:(?:cups?|tbsp|tsp|oz|lbs?|g|kg|ml|pint|gallon|x)\b)?", "", cleaned).partition(";")[0].split(",")
    pieces = [re.split(r"[\s-]+", part.strip().lower()) for part in parts]
    return name.strip().lower() == food and all(_MAIN_CUTS & {*words} or words[0] in _MAIN_STARTS for words in pieces)


@pytest.mark.parametrize("line", LINES)
def test_a_line_the_old_parser_flagged_is_still_settled_by_a_person(line: str) -> None:
    """Against every food named in the line, alone and all together."""
    words = re.findall(r"[^\s,;()]+", line.lower())[1:]
    foods = sorted({" ".join(words[i:j]) for i in range(len(words)) for j in range(i + 1, min(i + 5, len(words) + 1))})
    everything = tuple(CatalogEntry(index, food) for index, food in enumerate(foods))
    written = Counter(word.lower() for word in _words(line).elements())
    for catalog in [everything, *((entry,) for entry in everything)]:
        draft = parse_recipe_draft(f"Ingredients\n{line}", catalog)
        found = draft.recipeIngredients[0]
        if found.ingredientId is None:
            assert "UNMATCHED_INGREDIENT" in [warning.code.value for warning in draft.warnings]
        else:
            assert found.offer is None
            assert _matched_before(line, foods[found.ingredientId]), foods[found.ingredientId]
        # Confirming an offer loses no more than the line itself did: the amount, its unit and `to taste`.
        name, qualifiers, modifiers = _settled(found)
        kept = _words(" ".join([name, *qualifiers, modifiers or ""]).lower())
        assert written - kept <= written - Counter(word.lower() for word in _kept(found).elements()), kept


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


def test_a_name_of_prep_words_alone_is_kept_and_flagged() -> None:
    draft = parse_recipe_draft("Ingredients\n1 cup finely chopped", (CatalogEntry(1, "chopped"), CatalogEntry(2, "onion")))
    assert (draft.recipeIngredients[0].name, draft.recipeIngredients[0].modifiers) == ("finely chopped", None)
    assert [warning.code.value for warning in draft.warnings] == ["UNMATCHED_INGREDIENT"]


@pytest.mark.parametrize(
    ("line", "ingredient_id", "name", "qualifiers", "modifiers", "is_offer"),
    [
        # Prep no longer stands between the line and its row, but the user confirms it.
        ("1/4 tsp freshly ground pepper", 1, "pepper", [], "freshly ground", True),
        ("800g water, 90F", 2, "water", [], "90F", True),
        ("2 cups halved tomatoes", 3, "tomatoes", [], "halved", True),
        ("1 cup chopped onion", 8, "onion", [], "chopped", True),
        # Without a comma too.
        ("1 cup onion finely chopped", 8, "onion", [], "finely chopped", True),
        ("1 cup plus 2 tbsp onion", 8, "onion", [], "plus 2 tbsp", True),
        ("1 cup onion (2 sticks), chopped", 8, "onion", [], "(2 sticks), chopped", True),
        ("1 cup onion + 2 tbsp", 8, "onion", [], "+ 2 tbsp", True),
        ("1 cup onion plus 2 tbsp, chopped", 8, "onion", [], "plus 2 tbsp, chopped", True),
        # A row that starts among the prep words is the name: the catalog knows better.
        ("2 cups diced tomatoes", 4, "diced tomatoes", [], None, False),
        ("2 cups drained, diced tomatoes, chilled; cool", 4, "diced tomatoes", [], "drained, chilled; cool", True),
        ("1 cup finely chopped walnuts", 7, "chopped walnuts", [], "finely", True),
        # Leftover words of the name and the size word stay qualifiers.
        ("2 large halved tomatoes yellow", 5, "tomatoes", ["yellow", "large"], "halved", True),
        # So does a size word when no row has it, wherever it stands before the name.
        ("3 large onion, chopped", 8, "onion", [], "large, chopped", True),
        ("2 extra-large onion", 8, "onion", [], "extra-large", True),
        ("2 peeled medium onion", 8, "onion", [], "peeled medium", True),
        ("2 large tomatoes, yellow", 5, "tomatoes", ["large", "yellow"], None, False),
        ("2 large tomatoes", 3, "tomatoes", [], "large", True),
        # A cut after a comma needs no confirming, as before.
        ("1 cup onion, finely chopped", 8, "onion", [], "finely chopped", False),
        # Unless the food was cooked too.
        ("1 cup onion, cooked and chopped", 8, "onion", [], "cooked and chopped", True),
        # Identity stays in the way, and `chopped` alone names no food.
        ("2 cups canned tomatoes", None, "canned tomatoes", [], None, False),
        ("2 cups onion soup", None, "onion", ["soup"], None, False),
        ("1 cup chopped", 6, "chopped", [], None, False),
        ("1 cup finely chopped", None, "finely chopped", [], None, False),
    ],
)
def test_catalog(
    line: str, ingredient_id: int | None, name: str, qualifiers: list[str], modifiers: str | None, is_offer: bool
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
    settled = _settled(found)
    assert (settled[0].lower(), *settled[1:]) == (name, qualifiers, modifiers)
    assert found.ingredientId == (None if is_offer else ingredient_id)
    assert (found.offer and found.offer.ingredientId) == (ingredient_id if is_offer else None)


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
    CatalogEntry(14, "almonds", ("sliced",)),
)


@pytest.mark.parametrize(
    ("line", "ingredient_id", "modifiers", "is_offer"),
    [
        # After the name: the row as written.
        ("1 cup olives, pitted", 2, None, False),
        ("1 cup olives, sliced", 1, "sliced", False),
        ("1 cup olives, pitted, sliced; rinse", 2, "sliced; rinse", False),
        ("1 lb shrimp, cooked", 4, None, False),
        ("1 lb shrimp, peeled", 3, "peeled", False),
        ("3 cups rice, cooked", 6, None, False),
        ("1 cup pistachios, shelled", 8, None, False),
        ("1 cup cherries, stemmed, pitted, halved", 9, "halved", False),
        ("1 cup chickpeas, uncooked", 10, None, False),
        ("2 lb chicken, breast, butterflied", 11, None, False),
        # A cut that only the row has was a question before, so it stays one.
        ("1 cup almonds, sliced", 14, None, True),
        ("1 cup butter, melted", 13, None, True),
        # Before it.
        ("1 cup pitted olives", 2, None, True),
        ("1 cup finely chopped pitted dates", 7, "finely chopped", True),
        ("1 cup finely pitted, chopped dates", 7, "finely, chopped", True),
        ("1 cup stemmed and pitted cherries", 9, None, True),
        ("1 cup pitted and stemmed dates", 7, "stemmed", True),
        ("1 cup uncooked chickpeas", 10, None, True),
        ("3 cups cooked rice", 6, None, True),
        # No row says so, or two do: neither matched nor offered.
        ("1 cup dates, chopped", None, "chopped", False),
        ("1 cup cherries, pitted", None, "pitted", False),
        ("1 cup butter, softened, melted", None, "softened, melted", False),
    ],
)
def test_the_catalogs_own_row_comes_before_the_word_lists(
    line: str, ingredient_id: int | None, modifiers: str | None, is_offer: bool
) -> None:
    found = _identify(line, *_OWN_ROWS)
    assert _settled(found)[2] == modifiers
    assert found.ingredientId == (None if is_offer else ingredient_id)
    assert (found.offer and found.offer.ingredientId) == (ingredient_id if is_offer else None)


@pytest.mark.parametrize(
    "part", ["(in oil)", "(with skin)", "(drained)", "(melted)", "diced.", "“diced”", "diced!", "diced/sliced", "[sliced]", "in: oil"]
)
def test_a_cut_beside_punctuation_is_offered(part: str) -> None:
    """The parser before F53 did not read these as cuts, so the user was asked."""
    assert _identify(f"1 cup tuna, {part}", CatalogEntry(1, "tuna")).ingredientId is None


def test_an_offer_says_what_was_set_aside_and_leaves_the_line_unmatched() -> None:
    draft = parse_recipe_draft("Ingredients\n3 cups cooked rice, rinsed; keep warm", (CatalogEntry(4, "Rice"),))
    line = draft.recipeIngredients[0]
    assert (line.ingredientId, line.name, line.modifiers) == (None, "cooked rice", "rinsed; keep warm")
    assert line.offer is not None and line.offer.model_dump() == {
        "ingredientId": 4, "name": "Rice", "qualifiers": [], "modifiers": "cooked, rinsed; keep warm",
        "setAside": ["cooked", "rinsed"],
    }  # fmt: skip
    assert [warning.message for warning in draft.warnings] == [
        "'3 cups cooked rice, rinsed; keep warm' is not written as your Ingredient 'Rice'; "
        "pick that one or another, or create one."
    ]


def test_nothing_is_offered_around_an_unreadable_row() -> None:
    line = _identify("1 cup chopped onion", CatalogEntry(1, "onion"), CatalogEntry(2, "onion", malformed=True))
    assert (line.ingredientId, line.offer) == (None, None)


@pytest.mark.parametrize("food", ["rice", "black beans", "eggs"])
@pytest.mark.parametrize("word", sorted(_COOKED))
def test_cooked_food_is_offered_as_the_raw_one_and_never_matched(word: str, food: str) -> None:
    for line in (f"3 cups {word} {food}", f"3 cups {food}, {word}", f"3 cups {food}, {word} and drained", f"3 cups hot {word} {food}"):
        found = _identify(line, CatalogEntry(1, food))
        assert found.ingredientId is None and found.offer is not None, line
        assert word in (found.offer.modifiers or ""), line


@pytest.mark.parametrize(
    ("rest", "amount"),
    [
        ("sugar, plus 2 tablespoons", "plus 2 tablespoons"),
        ("sugar plus 2 tablespoons, sifted", "plus 2 tablespoons"),
        ("plus 2 tablespoons sugar", "plus 2 tablespoons sugar"),
        ("sugar, plus 1 cup for dusting", "plus 1 cup for dusting"),
        ("sugar, plus a cup", "plus a cup"),
        ("sugar, plus two spoons", "plus two spoons"),
        ("sugar, plus ½ cup", "plus ½ cup"),
        ("sugar, plus more, about 2 tbsp", "plus more, about 2 tbsp"),
        ("sugar, plus more (2 tbsp) for garnish", "plus more (2 tbsp"),
        ("sugar, sifted plus 1 tbsp", "plus 1 tbsp"),
        ("sugar; plus 2 tbsp for the top", "plus 2 tbsp for the top"),
        ("sugar, or 1 tsp dried", "or 1 tsp dried"),
        ("cream, or 2 C milk", "or 2 C milk"),
        ("cream, or 12 C milk", "or 12 C milk"),
        ("strawberries, about 2 C", "about 2 C"),
        ("flour, 2 C", "2 C"),
        ("flour, 2c", "2c"),
        ("butter, 2 sticks", "2 sticks"),
        ("strawberries, about a pound", "about a pound"),
        ("stock, or a can of broth", "or a can of broth"),
        ("onion (about 2 cups), chopped", "about 2 cups"),
        ("can (14 oz) beans", "14 oz"),
        # Not amounts of the food.
        ("sugar", None),
        ("cloves garlic", None),
        ("water, 90F", None),
        ("water, about 105-110°F", None),
        ("water, 32 C", None),
        ("water, 2°C", None),
        ("water, 110 degrees", None),
        ("potatoes, cut into 1/4-inch dice", None),
        ("potatoes, cut into 8 wedges", None),
        ("2% milk", None),
        ("milk, 2 percent", None),
        ("00 flour", None),
        ("flour, 00", None),
        ("5-spice powder", None),
        ("beef, 80/20", None),
        ("bread, 1 day old", None),
        ("milk, or half and half", None),
        ("cheese, or a similar one", None),
        ("parsley, plus more for garnish", None),
    ],
)
def test_a_second_amount_is_flagged(rest: str, amount: str | None) -> None:
    draft = parse_recipe_draft(f"Ingredients\n1 cup {rest}", (CatalogEntry(1, "sugar"),))
    assert draft.recipeIngredients[0].extraAmount == amount
    assert ("ALT_MEASURE" in [warning.code.value for warning in draft.warnings]) is (amount is not None)


@pytest.mark.parametrize("line", SECOND_REVIEW_LINES)
def test_a_flagged_amount_is_in_the_line(line: str) -> None:
    found = _identify(line)
    assert found.extraAmount is None or found.extraAmount in line


def test_steps_find_a_line_by_its_name_as_written() -> None:
    """With the prep words, and by the end of the name, which the review confirms as before."""
    text = "Ingredients\n1 cup finely chopped onion\n\nInstructions\nFry 1 cup finely chopped onion.\nAdd 1 cup onion."
    for catalog in (None, (CatalogEntry(1, "onion"),)):
        draft = parse_recipe_draft(text, catalog)
        assert [[segment.t for segment in step.content] for step in draft.instructions] == [["text", "ref", "text"]] * 2
        codes = [warning.code.value for warning in draft.warnings]
        assert codes == [*(["UNMATCHED_INGREDIENT"] if catalog else []), "REF_NAME_PARTIAL"]


@pytest.mark.parametrize(
    "rest",
    ["chopped " * 6000, "chopped, " * 5000, "finely " * 7000, "onion " * 4000 + ",seeded" * 3500, "9" * 40000, "9 " * 20000],
)
def test_long_lines_stay_fast(rest: str) -> None:
    start = time.perf_counter()
    parse_recipe_draft(f"Ingredients\n1 kg {rest}", (CatalogEntry(1, "onion"),))
    assert time.perf_counter() - start < 2
