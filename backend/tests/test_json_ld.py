"""Recipe pages: the schema.org `Recipe` in a page's JSON-LD, mapped onto the draft.

Every page here is invented; the larger ones are files in `recipe_pages/`.
"""

import json
import time
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from services.ingest import ADAPTERS, extract_draft
from services.ingest.base import UnreadableSource
from services.ingest.json_ld import MAX_RECIPE_TEXT, RecipeTooLong, decode_page, draft_recipe, find_recipe
from services.ingest.page_fetch import UNREACHABLE, Page
from services.ingest.url import NO_RECIPE_DATA, RECIPE_TOO_LONG, UrlAdapter
from services.recipe_draft import CatalogEntry, DraftSource, DraftTimes, DraftYield, RecipeDraftResponse

PAGES = Path(__file__).parent / "recipe_pages"
URL = "https://cook.example/pie"
SOUP = {"@type": "Recipe", "name": "Soup", "recipeIngredient": ["1 cup water"], "recipeInstructions": "Boil it."}


def script(content: Any) -> str:
    text = content if isinstance(content, str) else json.dumps(content)
    return f'<script type="application/ld+json">{text}</script>'


def read(page: str, catalog: tuple[CatalogEntry, ...] | None = None) -> RecipeDraftResponse:
    found = find_recipe(page)
    assert found is not None
    return draft_recipe(found, URL, catalog)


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
        '<script type="application/ld+json">' + json.dumps(SOUP),
    ],
)
def test_pages_without_a_usable_recipe(page: str) -> None:
    assert find_recipe(page) is None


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
        "This page holds 8 recipes and only the first was read. "
        "Not read: Other 1; Other 2; Other 3; Other 4; Other 5; and 2 more."
    )


def test_a_recipe_listed_twice_counts_once_and_the_fuller_one_is_read() -> None:
    short = {"@type": "Recipe", "name": "SOUP", "recipeIngredient": ["1 cup water", "salt", "pepper", "oil"]}
    draft = read(script(short) + script(SOUP))
    assert draft.title == "Soup"
    assert len(draft.instructions) == 1
    assert draft.warnings == []


@pytest.mark.parametrize(
    ("instructions", "steps"),
    [
        ("1. Boil.\n\n2. Serve.", ["Boil.", "Serve."]),
        ("<ol><li>Boil.</li><li>Serve.</li></ol>", ["Boil.", "Serve."]),
        ("<p>Boil <a href='x'>water</a>.</p><p>Serve.</p>", ["Boil water.", "Serve."]),
        (["Boil.", "  ", None, 7, "Serve."], ["Boil.", "Serve."]),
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
        (10**400, None),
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


@pytest.mark.parametrize(
    "piece", ["<!--", "<script ", "<script>", "<script type=application/ld+json>{", "<", script("{"), "<!-- -->", "&lt;"],
)  # fmt: skip
def test_hostile_pages_are_read_in_linear_time(piece: str) -> None:
    started = time.monotonic()
    page = piece * (5 * 2**20 // len(piece))
    find_recipe(decode_page(page.encode()))
    find_recipe(script({**SOUP, "name": page[: 2**20], "description": page[: 2**20]}))
    # Milliseconds here; quadratic work on 5 MB would take minutes.
    assert time.monotonic() - started < 10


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

    def fetch(self, url: str) -> Page:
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


def test_route_refuses_an_address_inside_the_network(client: TestClient) -> None:
    """The real adapter, with nothing replaced: a numeric address needs no lookup to leave the machine."""
    for url in ("http://127.0.0.1:80/healthz", "http://169.254.169.254/latest/meta-data/", "http://100.100.100.100/"):
        response = client.post("/recipe/draft/url", json={"url": url})
        assert (response.status_code, response.json()) == (422, {"detail": UNREACHABLE})
