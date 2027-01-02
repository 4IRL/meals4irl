"""PUT /recipe/{id} with steps (F39): saved as one value with the lines they mention, or nothing."""

import json
import random
import threading
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine, select

from app import app
from database import enable_sqlite_foreign_keys, get_session
from models.recipe_instruction import RecipeInstruction

FLOUR, SALT, OIL, BUTTER = 1, 2, 3, 4
Json = dict[str, Any]


def _text(words: str) -> Json:
    return {"t": "text", "v": words}


def _mention(index: int, qty: float | None = None, unit: str | None = None) -> Json:
    return {"t": "ref", "ingredient_index": index, "qty": qty, "unit": unit}


def _step(*segments: Json | str) -> Json:
    return {"content": [_text(segment) if isinstance(segment, str) else segment for segment in segments]}


def _seed(client: TestClient) -> None:
    client.post("/recipe_kind", json={"name": "Baking", "color": "#3b82f6"})
    for name in ("flour", "salt", "oil", "butter"):
        client.post("/ingredient", json={"name": name})
    response = client.post(
        "/recipe",
        json={
            "title": "Bread",
            "recipe_kind_id": 1,
            "recipeIngredients": [
                {"ingredient_id": FLOUR, "order": 0, "qty": 2, "unit": "cup"},
                {"ingredient_id": SALT, "order": 1, "qty": 1, "unit": "x"},
                {"ingredient_id": OIL, "order": 2, "qty": 3, "unit": "tbsp"},
            ],
            "instructions": [
                {"order": 0, **_step("Preheat.")},
                {"order": 1, **_step("Mix ", _mention(0, 1, "cup"), " and ", _mention(1), ".")},
                {"order": 2, **_step("Bake.")},
            ],
        },
    )
    assert response.status_code == 200


@pytest.fixture(name="bread")
def bread_fixture(client: TestClient) -> TestClient:
    _seed(client)
    return client


def _recipe(client: TestClient) -> Json:
    return client.get("/recipe/1").json()


def _lines(client: TestClient) -> list[Json]:
    return [
        {key: line[key] for key in ("id", "ingredient_id", "qty", "unit", "modifiers")}
        for line in _recipe(client)["recipeIngredients"]
    ]


def _steps(client: TestClient) -> list[Json]:
    return [{"content": step["content"]} for step in _recipe(client)["instructions"]]


def _as_wanted(steps: list[Json], lines: list[Json]) -> list[Json]:
    """Steps as read, in the shape they are sent in."""
    position = {line.get("id"): index for index, line in enumerate(lines)}
    return [
        _step(
            *(
                _mention(position[segment["ri_id"]], segment["qty"], segment["unit"])
                if segment["t"] == "ref"
                else segment
                for segment in step["content"]
            )
        )
        for step in steps
    ]


class _Page:
    """What one device read: the save it sends holds for that."""

    def __init__(self, client: TestClient) -> None:
        self.client = client
        self.lines, self.steps = _lines(client), _steps(client)

    def save(self, steps: list[Json], lines: list[Json] | None = None, **fields: Any):
        body = {
            "recipeIngredients": self.lines if lines is None else lines,
            "recipeIngredientsBase": self.lines,
            "instructions": steps,
            "instructionsBase": self.steps,
            **fields,
        }
        return self.client.put("/recipe/1", json=body)

    def wanted(self) -> list[Json]:
        return _as_wanted(self.steps, self.lines)


def _words(client: TestClient) -> list[str]:
    """The steps in words, "[flour 1.0 cup]" for a mention."""
    recipe = _recipe(client)
    names = {line["id"]: line["ingredient"]["name"] for line in recipe["recipeIngredients"]}

    def word(segment: Json) -> str:
        if segment["t"] == "text":
            return segment["v"]
        amount = "" if segment["qty"] is None else f" {segment['qty']} {segment['unit']}"
        return f"[{names[segment['ri_id']]}{amount}]"

    return ["".join(word(segment) for segment in step["content"]) for step in recipe["instructions"]]


def _assert_refused(client: TestClient, before: Json, response, status: int, text: str) -> None:
    assert response.status_code == status, response.text
    assert text in response.text
    assert _recipe(client) == before


MIX = "Mix [flour 1.0 cup] and [salt]."


def test_steps_are_added_changed_moved_and_removed_in_one_save(bread, session):
    page = _Page(bread)
    _, mix, bake = page.wanted()
    response = page.save([bake, _step("Rest."), mix])
    assert response.status_code == 200
    assert _words(bread) == ["Bake.", "Rest.", MIX]
    assert [step["order"] for step in response.json()["instructions"]] == [0, 1, 2]
    assert _Page(bread).save([_step("Just eat it.")]).status_code == 200
    assert _words(bread) == ["Just eat it."]
    assert len(session.exec(select(RecipeInstruction)).all()) == 1
    assert _Page(bread).save([]).status_code == 200
    assert _words(bread) == []


def test_a_step_mentions_a_line_added_and_a_line_moved_in_the_same_save(bread):
    page = _Page(bread)
    lines = [{"ingredient_id": BUTTER, "qty": 50, "unit": "g"}, page.lines[2], page.lines[0], page.lines[1]]
    steps = [_step("Melt ", _mention(0), " in ", _mention(1, 1, "tbsp"), "."), *_as_wanted(page.steps, lines)]
    assert page.save(steps, lines).status_code == 200
    assert _words(bread) == ["Melt [butter] in [oil 1.0 tbsp].", "Preheat.", MIX, "Bake."]
    assert "50g butter" in bread.get("/recipe/1/canonical").text


def test_a_step_lets_go_of_a_line_removed_in_the_same_save(bread):
    page = _Page(bread)
    before = _recipe(bread)
    without_flour = page.lines[1:]
    _assert_refused(
        bread,
        before,
        bread.put("/recipe/1", json={"recipeIngredients": without_flour, "recipeIngredientsBase": page.lines}),
        409,
        "step 2 uses flour",
    )
    steps = [_step("Mix 1 cup flour and ", _mention(0), ".")]
    assert page.save(steps, without_flour).status_code == 200
    assert _words(bread) == ["Mix 1 cup flour and [salt]."]
    assert [line["ingredient_id"] for line in _lines(bread)] == [SALT, OIL]


def test_a_page_that_sends_no_steps_leaves_them_alone(bread):
    """One open since before steps could be saved, also when it names what it read."""
    page = _Page(bread)
    lines = [{**page.lines[0], "qty": 9}, *page.lines[1:]]
    read = {"title": "Bread", "abbreviation": None, "recipe_kind_id": 1, "recipeIngredients": page.lines}
    other = _Page(bread)
    assert other.save([*other.wanted(), _step("Cool.")]).status_code == 200
    body = {"title": "Loaf", "recipeIngredients": lines, "recipeIngredientsBase": page.lines, "asRead": read}
    assert bread.put("/recipe/1", json=body).status_code == 200
    assert _words(bread) == ["Preheat.", MIX, "Bake.", "Cool."]


def test_steps_changed_on_two_devices_are_a_conflict_whichever_they_were(bread):
    mine, theirs = _Page(bread), _Page(bread)
    assert theirs.save([*theirs.wanted()[:2], _step("Bake longer.")]).status_code == 200
    before = _recipe(bread)
    response = mine.save([_step("Preheat the oven."), *mine.wanted()[1:]], title="Loaf")
    _assert_refused(bread, before, response, 409, "the steps were changed")
    # Left alone here, theirs stay, whatever else is saved.
    assert mine.save(mine.wanted(), title="Loaf").status_code == 200
    assert _words(bread) == ["Preheat.", MIX, "Bake longer."]


def test_a_save_sent_twice_changes_nothing_the_second_time(bread, session):
    page = _Page(bread)
    lines = [*page.lines[1:], {"ingredient_id": BUTTER, "qty": 50, "unit": "g"}]
    steps = [_step("Melt ", _mention(2), " with ", _mention(0))]
    assert page.save(steps, lines).status_code == 200
    first = _recipe(bread)
    assert page.save(steps, lines).status_code == 200
    assert _recipe(bread) == first


@pytest.mark.parametrize("theirs", ["removed", "removed and its id reused", "another ingredient"])
@pytest.mark.parametrize("mine", ["keeps the mention", "drops it", "adds one"])
def test_a_mentioned_line_that_is_not_the_one_shown_refuses_the_save(bread, mine, theirs):
    page = _Page(bread)
    oil = page.lines[2]
    if mine != "adds one":
        assert page.save([_step("Fry in ", _mention(2), ".")]).status_code == 200
        page = _Page(bread)
    other = _Page(bread)
    if theirs == "another ingredient":
        assert other.save(other.wanted(), [*other.lines[:2], {**oil, "ingredient_id": BUTTER}]).status_code == 200
    else:
        assert other.save([_step("Fry.")], other.lines[:2]).status_code == 200
        if theirs != "removed":
            other = _Page(bread)
            lines = [*other.lines, {"ingredient_id": BUTTER, "qty": 3, "unit": "tbsp"}]
            steps = [_step("Fry in ", _mention(2), ".")] if mine != "adds one" else other.wanted()
            assert other.save(steps, lines).status_code == 200
            assert _lines(bread)[2]["id"] == oil["id"]
    before = _recipe(bread)
    wanted = {
        "keeps the mention": [_step("Fry slowly in ", _mention(2), ".")],
        "drops it": [_step("Fry slowly.")],
        "adds one": [*page.wanted(), _step("Fry in ", _mention(2), ".")],
    }[mine]
    _assert_refused(bread, before, page.save(wanted), 409, "Nothing was saved")


@pytest.mark.parametrize("qty", [0, -1, 1_000_001])
def test_an_unusable_amount_is_refused_unless_it_was_there(bread, session, qty):
    page = _Page(bread)
    before = _recipe(bread)
    _assert_refused(bread, before, page.save([_step(_mention(0, qty, "cup"))]), 422, "The amount of flour")
    row = session.exec(select(RecipeInstruction).where(RecipeInstruction.order == 1)).one()
    row.content = [{"t": "ref", "ri_id": page.lines[0]["id"], "qty": qty, "unit": "cup"}]
    session.add(row)
    session.commit()
    page = _Page(bread)
    assert page.save([*page.wanted(), _step("Cool.")]).status_code == 200
    assert _steps(bread)[1]["content"][0]["qty"] == qty


def test_a_step_stored_without_its_optional_fields_or_with_odd_numbers_is_no_change(bread, session):
    for number, row in enumerate(session.exec(select(RecipeInstruction).order_by(RecipeInstruction.order)).all()):
        row.order = 5
        if number == 1:
            row.content = [{"t": "ref", "ri_id": 1}]
        session.add(row)
    session.commit()
    page = _Page(bread)
    assert page.save([*page.wanted(), _step("Cool.")]).status_code == 200
    assert _words(bread) == ["Preheat.", "[flour]", "Bake.", "Cool."]
    assert [step["order"] for step in _recipe(bread)["instructions"]] == [0, 1, 2, 3]


@pytest.mark.parametrize(
    "change",
    [
        {"instructions": None},
        {"instructionsBase": None},
        {"instructions": [_step(_mention(3))]},
        {"instructions": [_step(_mention(-1))]},
        {"instructions": [{"content": [{"t": "ref", "ri_id": 1}]}]},
        {"instructions": [{}]},
        # `...`: the field is not sent.
        {"instructions": ...},
        {"instructionsBase": ...},
        {"recipeIngredients": ..., "recipeIngredientsBase": ...},
    ],
)
def test_malformed_steps_are_rejected(bread, change):
    page = _Page(bread)
    before = _recipe(bread)
    body = {
        "recipeIngredients": page.lines,
        "recipeIngredientsBase": page.lines,
        "instructions": [_step("Eat.")],
        "instructionsBase": page.steps,
        **change,
    }
    body = {key: value for key, value in body.items() if value is not ...}
    _assert_refused(bread, before, bread.put("/recipe/1", json=body), 422, "")


def test_any_failure_saves_neither_lines_nor_steps(bread):
    page = _Page(bread)
    before = _recipe(bread)
    lines = [*page.lines, {"newIngredient": {"name": "saffron"}}]
    steps = [_step("Add ", _mention(3))]
    _assert_refused(bread, before, page.save(steps, lines, recipe_kind_id=99), 409, "does not exist")
    assert len(bread.get("/ingredients/").json()) == 4


def test_a_save_as_read_covers_the_steps(bread):
    page, other = _Page(bread), _Page(bread)
    read = {"title": "Bread", "abbreviation": None, "recipe_kind_id": 1, "recipeIngredients": page.lines}
    read["instructions"] = page.steps
    assert bread.put("/recipe/1", json={"asRead": read}).status_code == 200
    assert other.save(list(reversed(other.wanted()))).status_code == 200
    before = _recipe(bread)
    _assert_refused(bread, before, bread.put("/recipe/1", json={"title": "Loaf", "asRead": read}), 409, "last read")


def test_random_edits_store_exactly_what_was_asked(client):
    """Against a plain list of words: lines and steps change together, and mentions follow their line."""
    _seed(client)
    rng = random.Random(39)
    for _ in range(150):
        page = _Page(client)
        # Each line with the name it goes by; a mention holds the line, not its place.
        lines = [dict(line) for line in page.lines]
        by_id = {line["id"]: line for line in lines}
        steps = [
            [by_id[s["ri_id"]] if s["t"] == "ref" else s["v"] for s in step["content"]] for step in page.steps
        ]
        for _ in range(rng.randint(1, 4)):
            what = rng.choice(["add line", "drop line", "shuffle", "add", "change", "remove", "move"])
            if what == "add line" and len(lines) < 6:
                lines.append({"ingredient_id": rng.randint(1, 4), "qty": rng.randint(1, 9), "unit": "g"})
            elif what == "drop line" and lines:
                gone = lines.pop(rng.randrange(len(lines)))
                steps = [[("words" if part is gone else part) for part in step] for step in steps]
            elif what == "shuffle":
                rng.shuffle(lines)
            elif what == "add":
                steps.insert(rng.randint(0, len(steps)), ["Add ", *([rng.choice(lines)] if lines else [])])
            elif steps:
                place = rng.randrange(len(steps))
                if what == "change":
                    steps[place] = [f"Do {rng.randint(0, 99)} ", *([rng.choice(lines), "!"] if lines else [])]
                else:
                    step = steps.pop(place)
                    if what == "move":
                        steps.insert(rng.randint(0, len(steps)), step)
        place_of = {id(line): index for index, line in enumerate(lines)}
        sent = [
            _step(*(part if isinstance(part, str) else _mention(place_of[id(part)]) for part in step))
            for step in steps
        ]
        response = page.save(sent, lines)
        assert response.status_code == 200, response.text
        names = ["flour", "salt", "oil", "butter"]
        assert _words(client) == [
            "".join(part if isinstance(part, str) else f"[{names[part['ingredient_id'] - 1]}]" for part in step)
            for step in steps
        ]
        # By position too: two lines of one ingredient have one name.
        order = [line["id"] for line in _lines(client)]
        stored = [[order.index(s["ri_id"]) for s in step["content"] if s["t"] == "ref"] for step in _steps(client)]
        assert stored == [[place_of[id(p)] for p in step if not isinstance(p, str)] for step in steps]


def test_two_saves_of_the_steps_at_once_store_one_and_refuse_the_other(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'race.db'}", connect_args={"check_same_thread": False})
    enable_sqlite_foreign_keys(engine)
    SQLModel.metadata.create_all(engine)

    def own_session():
        with Session(engine) as own:
            yield own

    app.dependency_overrides[get_session] = own_session
    try:
        client = TestClient(app)
        _seed(client)
        for round_number in range(10):
            page = _Page(client)
            answers: dict[str, int] = {}
            barrier = threading.Barrier(2)

            def send(words: str) -> None:
                barrier.wait()
                answers[words] = page.save([_step(words)]).status_code

            # New every round: a save that changes nothing is a 200 too.
            texts = [f"Bake {round_number} {who}" for who in "ab"]
            threads = [threading.Thread(target=send, args=(words,)) for words in texts]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()
            assert sorted(answers.values()) == [200, 409]
            assert _words(client) == [words for words, status in answers.items() if status == 200]
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


@pytest.mark.parametrize("field", ["step", "title", "modifiers"])
def test_half_an_emoji_is_refused_everywhere(bread, field):
    page = _Page(bread)
    before = _recipe(bread)
    half = "\ud83d"
    lines = [{**page.lines[0], "modifiers": half if field == "modifiers" else None}, *page.lines[1:]]
    body = {
        "title": half if field == "title" else "Loaf",
        "recipe_kind_id": 1,
        "recipeIngredients": lines,
        "instructions": [_step(half if field == "step" else "Eat.")],
    }
    created = {**body, "recipeIngredients": [{**line, "order": index} for index, line in enumerate(lines)]}
    edited = {**body, "recipeIngredientsBase": page.lines, "instructionsBase": page.steps}
    headers = {"Content-Type": "application/json"}
    for response in (
        bread.put("/recipe/1", content=json.dumps(edited), headers=headers),
        bread.post("/recipe", content=json.dumps(created), headers=headers),
    ):
        _assert_refused(bread, before, response, 422, "half a character")
    assert len(bread.get("/recipes/").json()) == 1
    assert page.save([_step("Eat \U0001f600.")]).status_code == 200
    assert _words(bread) == ["Eat \U0001f600."]
