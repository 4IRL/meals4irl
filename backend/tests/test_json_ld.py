"""Recipe pages: the schema.org `Recipe` in a page's JSON-LD, mapped onto the draft.

Every page here is invented; the larger ones are files in `recipe_pages/`.
"""

import itertools
import json
import random
import re
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from services.ingest import ADAPTERS, extract_draft, json_ld
from services.ingest.base import UnreadableSource
from services.ingest.json_ld import MAX_JSON_LD, MAX_RECIPE_TEXT, RecipeTooLong, decode_page, read_recipe
from services.ingest.page_fetch import UNREACHABLE, Deadline, Page
from services.ingest.url import BUSY, MAX_READS, NO_RECIPE_DATA, RECIPE_TOO_LONG, TOOK_TOO_LONG, UrlAdapter
from services.recipe_draft import CatalogEntry, DraftSource, DraftTimes, DraftYield, RecipeDraftResponse

PAGES = Path(__file__).parent / "recipe_pages"
URL = "https://cook.example/pie"
SOUP = {"@type": "Recipe", "name": "Soup", "recipeIngredient": ["1 cup water"], "recipeInstructions": "Boil it."}


def script(content: Any) -> str:
    text = content if isinstance(content, str) else json.dumps(content)
    return f'<script type="application/ld+json">{text}</script>'


def read(page: str, catalog: tuple[CatalogEntry, ...] | None = None) -> RecipeDraftResponse:
    draft = read_recipe(page, URL, catalog)
    assert draft is not None
    return draft


def recipe(**fields: Any) -> RecipeDraftResponse:
    return read(script({**SOUP, **fields}))


def steps_of(draft: RecipeDraftResponse) -> list[tuple[int, str | None, str]]:
    """Each step's group and text, a ref written as its line's name."""
    return [
        (step.groupIndex, step.groupTitle,
         "".join(part.v if part.t == "text" else f"[{draft.recipeIngredients[part.ingredientIndex].name}]"
                 for part in step.content))
        for step in draft.instructions
    ]  # fmt: skip


def test_graph_page() -> None:
    draft = read((PAGES / "graph.html").read_text(encoding="utf-8"), (CatalogEntry(5, "olive oil"),))
    assert draft.title == "Harbor Lentil Soup & Toast"
    assert draft.notes == "A soup for cold evenings.\nFreezes well – for months."
    assert draft.recipeYield == DraftYield(qty=4, unit="bowls", raw="4 bowls")
    assert draft.times == DraftTimes(prepMin=15, cookMin=65, totalMin=80)
    # The page's address, never the `url` its data names.
    assert draft.sources == [
        DraftSource(kind="url", url=URL, label="Mara O’Quill"),
        DraftSource(kind="video", url="https://video.example/soup.mp4"),
    ]
    assert [line.raw for line in draft.recipeIngredients] == [
        "1½ cups red lentils, rinsed", "2 tbsp olive oil", "1 tsp salt (or < 1 tsp)", "Pepper",
    ]  # fmt: skip
    assert [line.qty for line in draft.recipeIngredients] == [1.5, 2, 1, None]
    assert [line.ingredientId for line in draft.recipeIngredients] == [None, 5, None, None]
    assert steps_of(draft) == [(0, None, "Heat [olive oil]."), (0, None, "Simmer: Add the lentils & water. Cook 30 minutes.")]
    # A line that cannot be read is kept and flagged, as in pasted text.
    assert [warning.path for warning in draft.warnings if warning.code == "UNPARSED_INGREDIENT"] == ["recipeIngredients[3]"]


def test_sections_page() -> None:
    draft = read((PAGES / "sections.html").read_text(encoding="utf-8"))
    assert steps_of(draft) == [
        (0, None, "Heat the oven."),
        (1, "Dough", "Mix [flour] with water."),
        (1, "Dough", "Rest the dough. Overnight is fine."),
        (2, "Topping", "Slice [plums]."),
        (3, None, "Bake: Until golden."),
    ]
    assert draft.recipeYield is None
    # A time that is not a duration is kept in words, and the readable one with it.
    assert draft.times == DraftTimes(cookMin=45, raw="prep about 20 minutes, cook 45 min")
    assert draft.sources[0].label == "Ines Marrow, Tobias Fenn"


@pytest.mark.parametrize(
    "page",
    [
        "",
        "<html><body><h1>Soup</h1><ul><li>1 cup water</li></ul></body></html>",
        '<div itemscope itemtype="https://schema.org/Recipe"><span itemprop="name">Soup</span></div>',
        script({"@type": "Article", "name": "On soup"}),
        script({"@type": "Recipe", "name": "Only a name"}),
        script({"@type": "Recipe", "name": "Empty lists", "recipeIngredient": [], "recipeInstructions": []}),
        script('{"@type": "Recipe", "name": "Cut off", "recipeIngredient": ["1 cup'),
        script("{'@type': 'Recipe'}"),
        script("[" * 200_000),
        script("null") + script("7") + script('"Recipe"') + script(""),
        # Another page's recipe, only mentioned here.
        script({"@type": "Review", "itemReviewed": SOUP}),
        "<!-- " + script(SOUP) + " -->",
        f"<script>{json.dumps(SOUP)}</script>",
    ],
)
def test_pages_without_a_usable_recipe(page: str) -> None:
    assert read_recipe(page, URL) is None


@pytest.mark.parametrize(
    "page",
    [
        script(SOUP),
        script([[SOUP]]),
        script({"@type": "WebPage", "mainEntity": SOUP}),
        script({"@graph": [{"@type": "WebPage", "mainEntityOfPage": [SOUP]}]}),
        script({**SOUP, "@type": "schema:Recipe"}),
        script("{broken") + script(SOUP),
        script("<!--\n" + json.dumps(SOUP) + "\n-->"),
        script("//<![CDATA[\n" + json.dumps(SOUP) + "\n//]]>"),
        script(json.dumps(SOUP).replace('"', "&quot;")),
        script(json.dumps(SOUP).replace("Boil it.", "Boil\nit.")),
        script(json.dumps({**SOUP, "x": 1}).replace("1}", "NaN}")),
        f"<script async type=application/ld&#x2B;json>{json.dumps(SOUP)}</script>",
        "<!-- never closed " + script(SOUP),
        '<script type="application/ld+json">' + json.dumps(SOUP),
    ],
)
def test_pages_that_are_a_little_wrong_are_read(page: str) -> None:
    draft = read(page)
    assert (draft.title, len(draft.recipeIngredients)) == ("Soup", 1)
    assert "".join(text for _, _, text in steps_of(draft)).startswith("Boil")


def test_several_recipes_are_flagged_and_the_first_is_read() -> None:
    others = [{**SOUP, "name": f"Other {number}"} for number in range(1, 8)]
    draft = read(script([{"@type": "Recipe", "name": "Only a teaser"}, SOUP, *others]))
    assert draft.title == "Soup"
    assert [(warning.code.value, warning.path) for warning in draft.warnings] == [("SEVERAL_RECIPES", None)]
    assert draft.warnings[0].message == (
        "This page holds 8 recipes and only one was read. "
        "Not read: Other 1; Other 2; Other 3; Other 4; Other 5; and 2 more."
    )


@pytest.mark.parametrize(
    "copy",
    [
        {"recipeIngredient": ["1 cup water"]},
        {"recipeIngredient": [{"name": "water", "amount": "1 cup"}], "recipeInstructions": [{"@type": "HowToStep", "text": "Boil it."}]},
        {"recipeIngredient": "1 cup water", "recipeInstructions": {
            "@type": "HowToStep", "name": "Step 1", "itemListElement": {"@type": "HowToDirection", "text": "Boil it."}}},
    ],
)  # fmt: skip
def test_a_recipe_listed_twice_counts_once_and_the_fuller_one_is_read(copy: dict[str, Any]) -> None:
    full = {**SOUP, "description": "Warm.", "recipeInstructions": ["Boil it.", "Serve."]}
    for page in (script([{"@type": "Recipe", "name": "SOUP", **copy}, full]), script(full) + script({"@type": "Recipe", "name": "SOUP", **copy})):
        draft = read(page)
        assert (draft.notes, len(draft.instructions), draft.warnings) == ("Warm.", 2, [])


def test_the_same_steps_by_reference_are_not_another_recipe() -> None:
    steps = {"recipeInstructions": [{"@id": "#boil"}]}
    draft = read(script({"@graph": [{**SOUP, **steps}, {**SOUP, **steps}, *GRAPH]}))
    assert ([text for _, _, text in steps_of(draft)], draft.warnings) == (["Boil."], [])


def test_a_part_is_read_once_and_named_when_it_is_pointed_at_again() -> None:
    draft = read(script({"@graph": [{**SOUP, "recipeInstructions": [{"@id": "#boil"}, {"@id": "#serve"}, {"@id": "#boil"}]}, *GRAPH]}))
    assert [text for _, _, text in steps_of(draft)] == ["Boil.", "Serve."]
    assert "was not read: #boil." in flags(draft)[0]


@pytest.mark.parametrize(
    ("instructions", "steps"),
    [
        ("1. Boil.\n\n2. Serve.", ["Boil.", "Serve."]),
        ("<ol><li>Boil.</li><li>Serve.</li></ol>", ["Boil.", "Serve."]),
        ("<p>Boil <a href='x'>water</a>.</p><p>Serve.</p>", ["Boil water.", "Serve."]),
        (["Boil.", "  ", None, True, "Serve."], ["Boil.", "Serve."]),
        ([["Boil."], ["Serve."]], ["Boil.", "Serve."]),
        ({"@type": "ItemList", "itemListElement": [{"@type": "ListItem", "item": {"@type": "HowToStep", "text": "Boil."}},
                                                    {"@type": "ListItem", "name": "Serve."}]}, ["Boil.", "Serve."]),
        ({"@type": "HowToStep", "name": "Only a name"}, ["Only a name"]),
        ({"@type": "HowToStep", "name": "Boil the water…", "text": "Boil the water until done."}, ["Boil the water until done."]),
        ({"@type": "HowToStep", "name": "Finish", "text": "Boil. Rest.",
          "itemListElement": [{"text": "Rest."}, {"text": "Serve."}]}, ["Finish: Boil. Rest. Serve."]),
        ({"@type": "HowToSection", "name": "A", "text": "Boil."}, ["Boil."]),
        (None, []),
    ],
)  # fmt: skip
def test_steps(instructions: Any, steps: list[str]) -> None:
    assert [text for _, _, text in steps_of(recipe(recipeInstructions=instructions))] == steps


@pytest.mark.parametrize(
    ("ingredients", "raws"),
    [
        ("1 cup water\n2 eggs", ["1 cup water", "2 eggs"]),
        ("1 cup water", ["1 cup water"]),
        ([{"@type": "Thing", "name": "2 eggs"}], ["2 eggs"]),
        (["1 ½ cups oats", "1½ cups oats", "1⅜ cups oats", "1 ⅜ cups oats", "a cup ⅜"],
         ["1½ cups oats", "1½ cups oats", "1 3/8 cups oats", "1 3/8 cups oats", "a cup 3/8"]),
        (["1&frasl;2 cup oats", "1\u20442 cup oats"], ["1/2 cup oats", "1/2 cup oats"]),
        (["fl\u00adour\u200b", "\u202eflour", "fl\u0000our", "flour \ud83d"], ["flour", "flour", "fl our", "flour"]),
    ],
)  # fmt: skip
def test_ingredients(ingredients: Any, raws: list[str]) -> None:
    draft = recipe(recipeIngredient=ingredients)
    assert [line.raw for line in draft.recipeIngredients] == raws
    draft.model_dump_json()


def test_the_older_name_for_ingredients_is_read() -> None:
    assert len(recipe(recipeIngredient=None, ingredients=["1 cup water", "2 eggs"]).recipeIngredients) == 2


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (None, None),
        ("", None),
        ([], None),
        (True, None),
        (4, DraftYield(qty=4, raw="4")),
        (1e999, None),
        (["4 servings", "4", "1 big pot"], DraftYield(qty=4, unit="servings", raw="4 servings; 1 big pot")),
        ("Serves 4", DraftYield(qty=4, raw="Serves 4")),
        ("Yield: 2-3 loaves", DraftYield(qty=2, qtyMax=3, unit="loaves", raw="Yield: 2-3 loaves")),
        ("4 to 6 servings", DraftYield(qty=4, qtyMax=6, unit="servings", raw="4 to 6 servings")),
        ({"@type": "QuantitativeValue", "value": 12, "unitText": "buns"}, DraftYield(qty=12, unit="buns", raw="12 buns")),
        ("One 9-inch pie", DraftYield(raw="One 9-inch pie")),
    ],
)
def test_yield(value: Any, expected: DraftYield | None) -> None:
    assert recipe(recipeYield=value).recipeYield == expected


@pytest.mark.parametrize(
    ("value", "minutes"),
    [("PT30M", 30), ("PT1H30M", 90), ("PT1.5H", 90), ("P1DT2H", 1560), ("PT90S", 2), ("PT3600S", 60), ("pt5m", 5)],
)
def test_times(value: str, minutes: int) -> None:
    assert recipe(totalTime=value).times == DraftTimes(totalMin=minutes)


@pytest.mark.parametrize("value", [None, "", "PT0M", {"@type": "Duration"}])
def test_no_time(value: Any) -> None:
    assert recipe(totalTime=value).times is None


@pytest.mark.parametrize("value", ["P", "PT", "-PT5M", "half an hour", "PT٣M"])
def test_unreadable_times_are_kept_in_words(value: str) -> None:
    assert recipe(totalTime=value).times == DraftTimes(raw=f"total {value}")


def flags(draft: RecipeDraftResponse, code: str = "PAGE_PARTLY_READ") -> list[str]:
    return [warning.message for warning in draft.warnings if warning.code == code]


GRAPH = [
    {"@type": "HowToStep", "@id": "#boil", "text": "Boil."},
    {"@type": "HowToSection", "@id": "#end", "name": "End", "itemListElement": [{"@id": "#boil"}]},
    {"@type": "HowToStep", "@id": "#serve", "text": "Serve."},
    {"@type": "Thing", "@id": "#eggs", "name": "2 eggs"},
]


@pytest.mark.parametrize(
    ("instructions", "steps"),
    [
        ({"@type": "HowToStep", "itemListElement": [[{"text": "Boil."}], ["Serve."]]}, ["Boil. Serve."]),
        ({"@type": "HowToStep", "text": "Boil.", "itemListElement": {
            "@type": "HowToStep", "itemListElement": [{"@type": "HowToDirection", "text": "Rest."}]}}, ["Boil. Rest."]),
        ([{"@id": "#boil"}, {"@id": "#serve", "url": "/pie#serve"}], ["Boil.", "Serve."]),
        ({"@id": "#end"}, ["Boil."]),
        ({"@id": "#boil", "@type": "HowToStep"}, ["Boil."]),
        ({"@type": "HowToStep", "text": ["Boil.", "Serve."]}, ["Boil. Serve."]),
        ({"@type": "HowToStep", "text": {"@value": "Boil.", "@language": "en"}}, ["Boil."]),
        ({"@value": "Boil.\nServe."}, ["Boil.", "Serve."]),
        ({"@type": "HowToStep", "text": "Boil.", "description": "Ten minutes."}, ["Boil. Ten minutes."]),
        ({"@type": "HowToSection", "name": "A", "description": "Slowly.", "itemListElement": ["Boil."]}, ["Slowly.", "Boil."]),
        ({"@type": "HowToStep", "name": ["Heat", "Boil"], "text": "Wait."}, ["Heat Boil: Wait."]),
    ],
)  # fmt: skip
def test_unusual_steps_are_read_whole(instructions: Any, steps: list[str]) -> None:
    draft = read(script({"@graph": [{**SOUP, "recipeInstructions": instructions}, *GRAPH]}))
    assert [text for _, _, text in steps_of(draft)] == steps
    assert flags(draft) == []


@pytest.mark.parametrize(
    ("ingredients", "raws"),
    [
        ([{"name": "flour", "amount": "2 cups"}], ["2 cups flour"]),
        ([{"name": "flour", "requiredQuantity": {"@type": "QuantitativeValue", "unitText": "cups", "value": 2}}], ["2 cups flour"]),
        ([["1 egg", ["2 plums"]], "salt"], ["1 egg", "2 plums", "salt"]),
        ([{"@value": "1 egg"}, {"@id": "#eggs"}], ["1 egg", "2 eggs"]),
        ({"@type": "ItemList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "1 egg"}]}, ["1 egg"]),
        ([3], ["3"]),
    ],
)  # fmt: skip
def test_unusual_ingredients_are_read_whole(ingredients: Any, raws: list[str]) -> None:
    draft = read(script({"@graph": [{**SOUP, "recipeIngredient": ingredients}, *GRAPH]}))
    assert [line.raw for line in draft.recipeIngredients] == raws
    assert flags(draft) == []


def test_ingredient_groups_keep_their_names() -> None:
    draft = recipe(recipeIngredient=[{"@type": "ItemList", "name": "Dough:", "itemListElement": ["1 egg"]}, "salt"])
    assert [(line.groupTitle, line.raw) for line in draft.recipeIngredients] == [("Dough", "1 egg"), (None, "salt")]


def test_both_names_for_ingredients_are_read_unless_they_say_the_same() -> None:
    assert len(recipe(ingredients=["1 cup water"]).recipeIngredients) == 1
    assert len(recipe(ingredients=["2 eggs"]).recipeIngredients) == 2


@pytest.mark.parametrize("name", [["Soup"], {"@value": "Soup"}, ["Soup", "Soup"], [{"@value": "Soup", "@language": "en"}]])
def test_unusual_titles(name: Any) -> None:
    assert recipe(name=name).title == "Soup"


def test_two_titles_are_both_kept() -> None:
    assert recipe(name=["Soup", "Suppe"]).title == "Soup / Suppe"


def test_what_has_no_place_is_named() -> None:
    draft = recipe(recipeInstructions=[
        {"@type": "HowToStep", "text": "Boil it.", "tool": "a wide pot", "image": {"caption": "steam"}, "url": "#1"},
        {"@id": "#gone"},
    ])  # fmt: skip
    assert flags(draft) == [
        "Some of this recipe has no place here and was not read: a wide pot; #gone. Add what the recipe needs."
    ]
    assert [text for _, _, text in steps_of(draft)] == ["Boil it."]


def test_one_of_two_equal_texts_is_missed_too() -> None:
    assert len(flags(recipe(recipeInstructions=["Stir.", {"@type": "HowToStep", "text": "Boil.", "supply": "Stir."}]))) == 1


def test_a_broken_block_beside_a_recipe_is_flagged() -> None:
    broken = '{"@type": "Recipe", "name": "Main", "recipeIngredient": ["1 egg"'
    assert "is broken" in flags(read(script(broken) + script(SOUP)))[0]
    # One that has nothing to do with a recipe is not the user's concern.
    for other in ('{"@type": "Organization"', '{"@type": "WebPage", "name": "Recipe box", "url": "https://a.example/recipes/pie"'):
        assert flags(read(script(other) + script(SOUP))) == []


def test_recipes_without_a_name_are_all_counted() -> None:
    unnamed = {key: value for key, value in SOUP.items() if key != "name"}
    draft = read(script([unnamed, {**unnamed, "recipeIngredient": ["2 eggs"]}, SOUP]))
    assert flags(draft, "SEVERAL_RECIPES") == [
        "This page holds 3 recipes and only one was read. Not read: a recipe without a name; Soup."
    ]


def test_a_second_version_that_says_something_else_is_flagged() -> None:
    draft = read(script([SOUP, {**SOUP, "recipeIngredient": ["1 cup stock"]}]))
    assert len(flags(draft, "SEVERAL_RECIPES")) == 1


def random_part(chance: random.Random, words: Iterator[int], graph: list[Any], depth: int = 0) -> Any:
    """A part of a recipe in a random shape. Every text in it is a word of its own."""
    shape = chance.choice(["text", "text", "value", "number"] + ["list", "thing", "thing", "reference"] * (depth < 4))
    if shape == "text":
        return f"word{next(words)}"
    if shape == "number":
        return 7_000_000 + next(words)
    if shape == "value":
        return {"@value": f"word{next(words)}"}
    if shape == "list":
        return [random_part(chance, words, graph, depth + 1) for _ in range(chance.randint(0, 3))]
    keys = ["name", "text", "description", "itemListElement", "item", "steps", "amount", "unitText", "tool", "oddKey"]
    thing = {key: random_part(chance, words, graph, depth + 1) for key in chance.sample(keys, chance.randint(0, 4))}
    if kind := chance.choice([None, "HowToStep", "HowToSection", "HowToTip", "ItemList", "ListItem"]):
        thing["@type"] = kind
    if shape == "reference":
        # One more text, so that it is never a bare reference itself.
        graph.append({**thing, "@id": f"#{len(graph)}", "headline": f"word{next(words)}"})
        return {"@id": graph[-1]["@id"]}
    return thing


def test_no_text_of_a_recipe_is_ever_dropped_quietly() -> None:
    """Random shapes: each word is in the draft, or counted in the flag."""
    whole = 0
    for seed in range(600):
        chance, words, graph = random.Random(seed), itertools.count(100), []
        fields = {key: random_part(chance, words, graph) for key in ("recipeIngredient", "recipeInstructions", "name", "description")}
        page = script({"@graph": [{"@type": "Recipe", **fields}, *graph]})
        draft = read_recipe(page, URL)
        if draft is None:
            assert not fields["recipeIngredient"] and not fields["recipeInstructions"]
            continue
        kept = draft.model_dump_json(exclude={"warnings"})
        lost = [word for word in re.findall(r"word\d+|7000\d+", page) if word not in kept]
        message = "".join(flags(draft))
        listed = [word for word in lost if word in message]
        more = re.search(r"and (\d+) more", message)
        assert len(lost) == len(listed) + (int(more.group(1)) if more else 0), (seed, page, lost, message)
        whole += not lost
    # The flag is the exception.
    assert whole > 200


@pytest.mark.parametrize(
    "link", ["javascript:alert(1)", "/soup.mp4", "https://a.example/\"onclick", "https://a.example/a b", "http://" + "a" * 2050, 7],
)  # fmt: skip
def test_only_web_links_become_video_sources(link: Any) -> None:
    assert [source.kind for source in recipe(video={"contentUrl": link}).sources] == ["url"]


def test_html_in_the_data_becomes_plain_text() -> None:
    draft = recipe(
        name="Soup&lt;script&gt;alert(1)&lt;/script&gt;",
        description="&lt;img src=x onerror=alert(1)&gt;Good &amp;lt;b&amp;gt;soup&amp;lt;/b&amp;gt;",
        recipeYield="<b>4</b> bowls",
    )
    assert (draft.title, draft.notes) == ("Soupalert(1)", "Good soup")
    assert draft.recipeYield == DraftYield(qty=4, unit="bowls", raw="4 bowls")


@pytest.mark.parametrize(
    ("body", "charset"),
    [
        ("Crème brûlée".encode(), "utf-8"),
        ("Crème brûlée".encode(), "iso-8859-1"),  # the label is wrong
        ("Crème brûlée".encode("latin-1"), "ISO-8859-1"),
        ("Crème brûlée".encode("latin-1"), "utf-8"),  # wrong the other way round
        ("Crème brûlée".encode("latin-1"), None),
        ("Crème brûlée".encode("latin-1"), "punycode"),  # a Python codec that is no charset
        ("Crème brûlée".encode("utf-16"), None),
        ("Crème brûlée".encode("utf-8-sig"), "windows-1251"),
    ],
)
def test_charsets(body: bytes, charset: str | None) -> None:
    assert decode_page(body, charset) == "Crème brûlée"


def test_the_charset_a_page_names_itself_is_used() -> None:
    page = '<meta http-equiv="Content-Type" content="text/html; charset=windows-1251">Борщ'
    assert decode_page(page.encode("cp1251")) == page


def test_a_few_broken_letters_do_not_change_the_charset() -> None:
    assert decode_page("crème brûlée ".encode() * 3 + b"\xff", "utf-8").startswith("crème brûlée")


def test_a_recipe_longer_than_pasted_text_may_be_is_refused() -> None:
    with pytest.raises(RecipeTooLong):
        recipe(recipeIngredient=["1 cup water"] * (MAX_RECIPE_TEXT // 11))
    nested: Any = "Boil."
    for _ in range(100):
        nested = [nested]
    with pytest.raises(RecipeTooLong):
        recipe(recipeInstructions=nested)


def test_a_page_with_too_much_json_ld_is_refused_before_it_is_parsed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(json_ld.json, "loads", lambda *_args, **_kwargs: pytest.fail("parsed"))
    half = '<script type="application/ld+json">' + " " * (MAX_JSON_LD // 2) + "{}</script>"
    with pytest.raises(RecipeTooLong):
        read_recipe(half + half, URL)


# Pieces of everything the reader looks for, to be repeated and put together.
FRAGMENTS = [
    "<script type=", '<script type="application/ld+json">', "</script>", "<script ", "<!--", "-->", ">", "<", '"',
    " ", "\t", "\n", "=", "&", "&#", "&#9", "&amp;", "&lt;", "9", "/", "\\", "[", "]", "{", "}", ",", ":",
    '"@type":"Recipe"', '"@id":"x"', "½", "-", "(", ")", ".", "to ", "cup ", "oz ", "\u200b", "ld+json", "PT",
    "<br>", "</p", "step 1:", "1/2", "charset=", "<meta ", "flour ", "2 cups flour, ", "Serves ",
]  # fmt: skip
FIELDS = [
    "name", "description", "recipeIngredient", "recipeInstructions", "recipeYield", "prepTime", "author", "video",
    "@type", "@id",
]  # fmt: skip
PART_KEYS = ["text", "name", "itemListElement", "item", "@value", "value", "contentUrl"]
# About five times what the slowest generated page needs on an idle machine.
MAX_SECONDS_PER_KB = 0.01
PART_TYPES = ["HowToStep", "HowToSection", "ItemList", "Thing"]


def repeated(unit: Any, size: int) -> list[Any]:
    return [unit] * (size // (len(json.dumps(unit)) + 2))


def hostile_page(chance: random.Random) -> tuple[str, Callable[[int], str]]:
    """A random page made of one thing repeated: its description, and the page for a size."""
    unit, before, after = ("".join(chance.choices(FRAGMENTS, k=chance.randint(1, 4))) for _ in range(3))
    field, key, kind = chance.choice(FIELDS), chance.choice(PART_KEYS), chance.choice(PART_TYPES)
    width = chance.randint(1, 3)

    def text(size: int) -> str:
        return before + unit * (size // len(unit)) + after

    def chain(size: int) -> str:
        # Each part points at the next one `width` times.
        links = range(max(2, size // (60 + 14 * width)))
        parts = [{"@id": str(n), "@type": kind, key: [{"@id": str(n + 1)}] * width} for n in links]
        return script([{**SOUP, field: {"@id": "0"}}, *parts])

    def shared(size: int) -> str:
        target = {"@id": "#a", key: unit * (size // 3 // len(unit))}
        return script([{**SOUP, field: [{"@id": "#a"}] * (size // 40)}, target])

    shapes: dict[str, Callable[[int], str]] = {
        "page": text,
        "open tag": lambda size: "<script type=" + text(size),
        "open block": lambda size: '<script type="application/ld+json">' + text(size),
        "block": lambda size: script(text(size)),
        "field": lambda size: script({**SOUP, field: text(size)}),
        "list": lambda size: script({**SOUP, field: repeated(unit, size)}),
        "parts": lambda size: script({**SOUP, field: repeated({"@type": kind, key: unit}, size)}),
        "one part": lambda size: script(
            {**SOUP, field: {"@type": kind, "name": after, "text": text(size // 2), key: repeated(unit, size // 2)}}
        ),
        "recipes": lambda size: script(repeated({**SOUP, field: unit}, size)),
        "chain": chain,
        "shared": shared,
    }
    shape = chance.choice(list(shapes))
    return f"{shape}: {field=} {key=} {kind=} {width=} {before=} {unit=} {after=}", shapes[shape]


# What the reviewer of the first version froze the server with, and its relatives.
KNOWN_HOSTILE: dict[str, Callable[[int], str]] = {
    "spaces after type=": lambda size: "<script type=" + " " * size + ">",
    "spaces, never closed": lambda size: "<script type=" + " " * size,
    "spaces around =": lambda size: '<script type="application/ld+json"' + " type  =  " * (size // 10) + ">",
    "one long author, shared": lambda size: script(
        [{**SOUP, "author": [{"@id": "a"}] * (size // 24)}, {"@id": "a", "name": "x", **dict.fromkeys(map(str, range(size // 24)), 1)}]
    ),
    "one node with many types": lambda size: script(
        [{**SOUP, "recipeInstructions": [{"@id": "a"}] * (size // 28)}, {"@id": "a", "@type": ["b"] * (size // 10), "text": "x"}]
    ),
    "references to references": lambda size: script(
        [{**SOUP, "recipeInstructions": [{"@id": "a"}] * 50}, {"@id": "a", "text": [{"@id": "b"}] * 50},
         {"@id": "b", "@type": "/" * size, "text": "x"}]
    ),
    "one node with long names": lambda size: script(
        [{**SOUP, "recipeIngredient": [{"@id": "a"}] * (size // 28)}, {"@id": "a", "unit" * (size // 8): "x"}]
    ),
    "one recipe, many copies": lambda size: script([{**SOUP, "recipeInstructions": "a b c d e f g h"}] * (size // 120)),
    "parts looked for in a text": lambda size: script(
        {**SOUP, "recipeInstructions": {"@type": "HowToStep", "text": "a" * min(size // 2, 40_000), "itemListElement": ["aab"] * (size // 16)}}
    ),
    "a digit reference": lambda size: script({**SOUP, "name": "&#" + "9" * size}),
    "digits": lambda size: script('{"@type":"Recipe","name":' + "9" * size + "}"),
    "digits after a point": lambda size: script('{"@type":"Recipe","name":0.' + "9" * size + "}"),
    "lists in lists": lambda size: script("[" * size),
}


def tangled_page(chance: random.Random) -> tuple[str, Callable[[int], str]]:
    """Parts that point at each other at random, each with many or long types and names, nested or not.
    What a part is made of is drawn once; its amounts grow with the page."""
    # The shares of the page that go to references, types, names of fields, nesting and text.
    shares = [chance.random() ** 3 + 0.01 for _ in range(5)]
    parts = chance.choice([1, 2, 5, 50, 500])
    type_length, key_length = chance.choice([1, 10, 1000, 100_000]), chance.choice([1, 10, 1000, 100_000])
    type_letter, key_word = chance.choice("a/#: "), chance.choice(["unit", "value", "text", "x "])
    # Every part points at every other, at the next, at one for all, or at itself.
    aim = chance.choice([lambda _own: chance.randrange(parts), lambda own: own + 1, lambda _own: parts - 1, lambda own: own])
    list_key = chance.choice(["itemListElement", "text", "name", "description", "x"])
    fields = chance.sample(["recipeIngredient", "recipeInstructions", "name", "author", "recipeYield", "prepTime"], 3)
    copies = chance.choice([1, 1, 3])

    def page(size: int) -> str:
        each = [size * share / sum(shares) / parts for share in shares]
        long_type, long_key = min(type_length, int(each[1])), min(key_length, int(each[2]))
        graph: list[Any] = []
        for own in range(parts):
            part: Any = {
                "@id": f"#{own}",
                "@type": ["HowToStep", *[type_letter * long_type] * int(each[1] / (long_type + 4))],
                **{f"{key_word * (long_key // len(key_word))}{n}": 1 for n in range(int(each[2] / (long_key + 8)))},
                "steps": "a " * int(each[4] / 2),
                list_key: [{"@id": f"#{aim(own)}"} for _ in range(int(each[0] / 14))],
            }
            for _ in range(min(40, int(each[3] / 24))):
                part = {"itemListElement": [part]}
            graph.append(part)
        references = [{"@id": f"#{n % parts}"} for n in range(int(size * shares[0] / sum(shares) / 14))]
        return script({"@graph": [*[{**SOUP, **dict.fromkeys(fields, references)}] * copies, *graph]})

    return f"{shares=} {parts=} {type_length=} {key_length=} {list_key=} {fields=} {copies=}", page


def seconds_to_read(page: str) -> float:
    """The best of up to three, so that another program on the machine does not count."""
    spent = []
    for _ in range(3):
        adapter = UrlAdapter(FakeFetcher(page))
        started = time.process_time()
        try:
            adapter.extract(URL, (CatalogEntry(1, "flour", ("AP",)), CatalogEntry(2, "water")))
        except UnreadableSource:
            pass
        spent.append(time.process_time() - started)
        if spent[-1] < 0.05:
            break
    return min(spent)


@pytest.mark.parametrize(
    "name", [*KNOWN_HOSTILE, *range(80), *(f"tangle {seed}" for seed in range(120))]
)
def test_reading_time_stays_in_line_with_the_size_of_the_page(name: str | int) -> None:
    """Every page is read at doubling sizes, and no kilobyte may cost more than on an ordinary bad
    page."""
    if isinstance(name, int):
        described, page = hostile_page(random.Random(name))
    elif name.startswith("tangle"):
        described, page = tangled_page(random.Random(name))
    else:
        described, page = name, KNOWN_HOSTILE[name]
    for size in (15_000, 30_000, 60_000, 120_000, 240_000):
        text = page(size)
        spent = seconds_to_read(text)
        assert spent < 0.05 + MAX_SECONDS_PER_KB * len(text) / 1000, (described, size, len(text), spent)


def test_the_time_limit_of_the_fetch_goes_on_while_reading(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("services.ingest.url.TOTAL_SECONDS", 0.05)

    class SlowFetcher(FakeFetcher):
        def fetch(self, url: str, deadline: Deadline | None = None) -> Page:
            time.sleep(0.06)
            return super().fetch(url, deadline)

    with pytest.raises(UnreadableSource) as caught:
        UrlAdapter(SlowFetcher(script(SOUP))).extract(URL)
    assert str(caught.value) == TOOK_TOO_LONG


def test_a_step_with_endless_parts_is_refused_quickly() -> None:
    started = time.monotonic()
    step = {"@type": "HowToStep", "text": "a" * 2**21, "itemListElement": ["aab"] * 100_000}
    with pytest.raises(RecipeTooLong):
        recipe(recipeInstructions=[step])
    assert time.monotonic() - started < 10


# --- The adapter and the route ----------------------------------------------------


class FakeFetcher:
    def __init__(self, page: str) -> None:
        self.page = page
        self.asked: list[str] = []

    def fetch(self, url: str, deadline: Deadline | None = None) -> Page:
        self.asked.append(url)
        return Page(URL, self.page.encode(), None)


def test_adapter_reads_the_page_and_records_where_it_was(monkeypatch: pytest.MonkeyPatch) -> None:
    fetcher = FakeFetcher(script(SOUP))
    monkeypatch.setitem(ADAPTERS, "url", UrlAdapter(fetcher))
    draft = extract_draft("url", "  https://cook.example/p \n", ())
    assert fetcher.asked == ["https://cook.example/p"]
    assert (draft.title, [source.url for source in draft.sources]) == ("Soup", [URL])


@pytest.mark.parametrize(
    ("page", "message"),
    [
        ("<h1>Soup</h1>", NO_RECIPE_DATA),
        (script({**SOUP, "recipeIngredient": [" "], "recipeInstructions": ["<br>"]}), NO_RECIPE_DATA),
        (script({**SOUP, "description": "a" * MAX_RECIPE_TEXT}), RECIPE_TOO_LONG),
    ],
)
def test_adapter_says_what_to_do_when_there_is_no_recipe(page: str, message: str) -> None:
    with pytest.raises(UnreadableSource, match="paste it here instead") as caught:
        UrlAdapter(FakeFetcher(page)).extract(URL)
    assert str(caught.value) == message


def test_route_drafts_a_page_and_answers_with_the_message(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(ADAPTERS, "url", UrlAdapter(FakeFetcher(script(SOUP))))
    response = client.post("/recipe/draft/url", json={"url": URL})
    assert response.status_code == 200
    assert response.json()["sources"][0]["url"] == URL
    # Identified against the (empty) catalog, as pasted text is.
    assert [warning["code"] for warning in response.json()["warnings"]] == ["UNMATCHED_INGREDIENT"]
    monkeypatch.setitem(ADAPTERS, "url", UrlAdapter(FakeFetcher("")))
    response = client.post("/recipe/draft/url", json={"url": URL})
    assert (response.status_code, response.json()) == (422, {"detail": NO_RECIPE_DATA})


def test_a_page_that_breaks_the_reader_gives_the_plain_message(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Whatever goes wrong: never a 500."""
    monkeypatch.setitem(ADAPTERS, "url", UrlAdapter(FakeFetcher(script({**SOUP, "name": "&#" + "9" * 5000 + ";"}))))
    assert client.post("/recipe/draft/url", json={"url": URL}).json()["title"] == "\ufffd"
    monkeypatch.setattr("services.ingest.url.read_recipe", lambda *_args: 1 / 0)
    response = client.post("/recipe/draft/url", json={"url": URL})
    assert (response.status_code, response.json()) == (422, {"detail": NO_RECIPE_DATA})


def test_only_a_few_pages_are_read_at_once() -> None:
    reading, release = threading.Semaphore(0), threading.Event()

    class SlowFetcher(FakeFetcher):
        def fetch(self, url: str, deadline: Deadline | None = None) -> Page:
            reading.release()
            release.wait(5)
            return super().fetch(url, deadline)

    adapter = UrlAdapter(SlowFetcher(""))

    def read_page() -> None:
        with pytest.raises(UnreadableSource):
            adapter.extract(URL)

    threads = [threading.Thread(target=read_page) for _ in range(MAX_READS)]
    for thread in threads:
        thread.start()
    for _ in threads:
        assert reading.acquire(timeout=5)
    with pytest.raises(UnreadableSource) as caught:
        adapter.extract(URL)
    assert str(caught.value) == BUSY
    release.set()
    for thread in threads:
        thread.join()
    # A read that failed gives its place back.
    with pytest.raises(UnreadableSource) as caught:
        adapter.extract(URL)
    assert str(caught.value) == NO_RECIPE_DATA


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Content-Type": ""},
        {"Content-Type": "text/plain"},
        {"Content-Type": "text/plain; application/json"},
        {"Content-Type": "application/x-www-form-urlencoded"},
        {"Content-Type": "application/json", "Sec-Fetch-Site": "cross-site"},
    ],
)
def test_route_cannot_be_used_from_another_website(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, headers: dict[str, str]
) -> None:
    fetcher = FakeFetcher(script(SOUP))
    monkeypatch.setitem(ADAPTERS, "url", UrlAdapter(fetcher))
    response = client.post("/recipe/draft/url", content=json.dumps({"url": URL}), headers=headers)
    assert response.status_code in (403, 415)
    assert fetcher.asked == []


@pytest.mark.parametrize("site", [None, "same-origin", "same-site", "none"])
def test_route_answers_the_app_itself(client: TestClient, monkeypatch: pytest.MonkeyPatch, site: str | None) -> None:
    monkeypatch.setitem(ADAPTERS, "url", UrlAdapter(FakeFetcher(script(SOUP))))
    headers = {"Content-Type": "application/json; charset=utf-8", **({"Sec-Fetch-Site": site} if site else {})}
    assert client.post("/recipe/draft/url", content=json.dumps({"url": URL}), headers=headers).status_code == 200


def test_route_refuses_an_address_inside_the_network(client: TestClient) -> None:
    """The real adapter, with nothing replaced: a numeric address needs no lookup to leave the machine."""
    for url in ("http://127.0.0.1:80/healthz", "http://169.254.169.254/latest/meta-data/", "http://100.100.100.100/"):
        response = client.post("/recipe/draft/url", json={"url": url})
        assert (response.status_code, response.json()) == (422, {"detail": UNREACHABLE})
