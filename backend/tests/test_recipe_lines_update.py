"""PUT /recipe/{id} with ingredient lines (F38): only what the user changed is saved, or nothing."""

import os
import random
import sqlite3
import threading
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine, select

from app import app
from database import enable_sqlite_foreign_keys, get_session
from models.grocery_list_item import GroceryListItem
from models.ingredient import Ingredient
from models.recipe import RecipeLineBase, RecipeLineUpdate
from models.recipe_ingredient import RecipeIngredientLink
from services.recipe_lines import save_lines
from services.spent_saves import MAX_SPENT_SAVES, _spent, is_spent, spend

FLOUR, SALT, OIL, BUTTER = 1, 2, 3, 4
Line = dict[str, Any]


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
                {"ingredient_id": FLOUR, "order": 0, "qty": 2, "unit": "cup", "modifiers": "sifted"},
                {"ingredient_id": SALT, "order": 1, "qty": 1, "unit": "x"},
                {
                    "ingredient_id": OIL,
                    "order": 2,
                    "qty": 3,
                    "unit": "tbsp",
                    "substitutes": [{"substitute_id": BUTTER, "qty": 40, "unit": "g"}],
                },
            ],
            "instructions": [
                {"order": 0, "content": [{"t": "text", "v": "Preheat."}]},
                {
                    "order": 1,
                    "content": [{"t": "text", "v": "Mix "}, {"t": "ref", "ingredient_index": 0, "qty": 1, "unit": "cup"}],
                },
            ],
        },
    )
    assert response.status_code == 200


@pytest.fixture(name="bread")
def bread_fixture(client: TestClient) -> TestClient:
    _seed(client)
    return client


def _recipe(client: TestClient) -> dict[str, Any]:
    return client.get("/recipe/1").json()


def _shown(client: TestClient) -> list[Line]:
    """The lines as a client reads them, in the shape it sends back."""
    return [
        {
            **{key: line[key] for key in ("id", "ingredient_id", "qty", "unit", "modifiers")},
            "substitutes": [
                {"substitute_id": sub["ingredient"]["id"], "qty": sub["qty"], "unit": sub["unit"]}
                for sub in line["substitutes"]
            ],
        }
        for line in _recipe(client)["recipeIngredients"]
    ]


def _save(client: TestClient, wanted: list[Line], base: list[Line], **fields: Any):
    return client.put(
        "/recipe/1", json={"recipeIngredients": wanted, "recipeIngredientsBase": base, **fields}
    )


def _orders(session: Session) -> list[tuple[int, int]]:
    session.expire_all()
    rows = session.exec(select(RecipeIngredientLink).order_by(RecipeIngredientLink.id)).all()
    return [(row.id, row.order) for row in rows]


def _assert_refused(client: TestClient, before: dict[str, Any], response, status: int, text: str) -> None:
    assert response.status_code == status
    assert text in response.text
    assert _recipe(client) == before


def test_change_keeps_id_substitutes_steps_and_the_other_lines(bread, session):
    before = _recipe(bread)
    base = _shown(bread)
    response = _save(bread, [base[0], base[1], {**base[2], "qty": 0.5, "modifiers": "warm"}], base)
    assert response.status_code == 200
    after = _recipe(bread)
    assert response.json() == after
    assert _shown(bread) == [base[0], base[1], {**base[2], "qty": 0.5, "modifiers": "warm"}]
    assert after["instructions"] == before["instructions"]
    assert _orders(session) == [(1, 0), (2, 1), (3, 2)]
    substitutes = bread.get("/recipe/1/ingredient-line/3/substitutes/").json()
    assert [(sub["ingredient"]["id"], sub["qty"]) for sub in substitutes] == [(BUTTER, 40)]


def test_changing_the_ingredient_of_a_line_a_step_uses_keeps_the_step_working(bread):
    base = _shown(bread)
    assert _save(bread, [{**base[0], "ingredient_id": BUTTER}, *base[1:]], base).status_code == 200
    assert "Mix 1cup butter" in bread.get("/recipe/1/canonical").text


@pytest.mark.parametrize("body", [{"title": "Loaf"}, {}, {"abbreviation": None}])
def test_a_client_that_sends_no_lines_leaves_them_alone(bread, body):
    base = _shown(bread)
    assert bread.put("/recipe/1", json=body).status_code == 200
    assert _shown(bread) == base


@pytest.mark.parametrize(
    "body",
    [
        {"recipeIngredients": []},
        {"recipeIngredientsBase": []},
        {"recipeIngredients": None},
        {"recipeIngredients": None, "recipeIngredientsBase": None},
        {"recipeIngredients": [], "recipeIngredientsBase": None},
    ],
)
def test_half_a_line_save_is_rejected(bread, body):
    _assert_refused(bread, _recipe(bread), bread.put("/recipe/1", json={"title": "X", **body}), 422, "")


def test_an_empty_list_removes_only_lines_the_client_was_shown(bread):
    base = _shown(bread)
    assert _save(bread, [], []).status_code == 200
    assert _shown(bread) == base


def test_remove_deletes_the_line_and_its_substitutes_only(bread, session):
    base = _shown(bread)
    assert _save(bread, base[:2], base).status_code == 200
    assert _shown(bread) == base[:2]
    assert _orders(session) == [(1, 0), (2, 1)]
    assert bread.get("/recipe/1/ingredient-line/3/substitutes/").status_code == 404


def test_removing_a_line_a_step_uses_is_refused_with_everything_else(bread):
    base = _shown(bread)
    before = _recipe(bread)
    response = _save(bread, [{**base[1], "qty": 9}, base[2], {"ingredient_id": BUTTER}], base, title="Loaf")
    _assert_refused(bread, before, response, 409, "step 2 uses flour")


def test_add_in_the_middle_and_at_the_end(bread, session):
    base = _shown(bread)
    egg = {"newIngredient": {"name": " Egg ", "qualifiers": ["large"]}, "qty": 2, "unit": "ea"}
    pepper = {"ingredient_id": BUTTER}
    response = _save(bread, [base[0], egg, base[1], base[2], pepper], base)
    assert response.status_code == 200
    lines = response.json()["recipeIngredients"]
    assert [line["id"] for line in lines] == [1, 4, 2, 3, 5]
    assert lines[1]["ingredient"]["name"] == "Egg"
    assert lines[1]["ingredient"]["qualifiers"] == ["large"]
    assert (lines[4]["qty"], lines[4]["unit"]) == (None, None)


def test_adding_at_the_end_renumbers_nothing(bread, session):
    session.get(RecipeIngredientLink, 3).order = 7
    session.commit()
    base = _shown(bread)
    assert _save(bread, [*base, {"ingredient_id": BUTTER}], base).status_code == 200
    assert _orders(session) == [(1, 0), (2, 1), (3, 7), (4, 8)]


def test_new_ingredient_reuses_the_catalog(bread, session):
    base = _shown(bread)
    new = {"newIngredient": {"name": " BUTTER "}, "qty": 1, "unit": "g"}
    assert _save(bread, [*base, new, {**new, "qty": 2}], base).status_code == 200
    assert [line["ingredient_id"] for line in _shown(bread)[3:]] == [BUTTER, BUTTER]
    assert len(session.exec(select(Ingredient)).all()) == 4


def test_a_refused_save_leaves_no_new_ingredient(bread, session):
    base = _shown(bread)
    response = _save(bread, [*base[1:], {"newIngredient": {"name": "egg"}}], base)
    assert response.status_code == 409
    assert len(session.exec(select(Ingredient)).all()) == 4


def test_two_lines_of_one_ingredient_trade_places(bread):
    base = _shown(bread)
    twice = [*base, {"ingredient_id": FLOUR, "qty": 5, "unit": "g"}]
    assert _save(bread, twice, base).status_code == 200
    base = _shown(bread)
    assert _save(bread, base[::-1], base).status_code == 200
    assert _shown(bread) == base[::-1]


def test_a_new_line_takes_the_slot_of_a_removed_one_of_the_same_ingredient(bread):
    base = _shown(bread)
    new = {"ingredient_id": SALT, "qty": 2, "unit": "tsp"}
    assert _save(bread, [base[0], new, base[2]], base).status_code == 200
    # A fresh id: the removed line's is not handed on.
    assert [line["id"] for line in _shown(bread)] == [1, 4, 3]


def test_remove_two_lines_and_add_one_of_the_same_ingredient(bread):
    base = _shown(bread)
    assert _save(bread, [*base, {"ingredient_id": BUTTER, "qty": 1, "unit": "g"}], base).status_code == 200
    base = _shown(bread)
    new = {"ingredient_id": SALT, "qty": 5, "unit": "g"}
    response = _save(bread, [base[0], base[3], new], base)
    assert response.status_code == 200, response.text
    assert [(line["ingredient_id"], line["qty"]) for line in _shown(bread)] == [(FLOUR, 2), (BUTTER, 1), (SALT, 5)]


def test_replace_a_line_above_a_gap(bread, session):
    # An earlier removal left the numbers 0, 1, 3.
    session.get(RecipeIngredientLink, 3).order = 3
    session.commit()
    base = _shown(bread)
    response = _save(bread, [base[0], base[2], {"ingredient_id": SALT, "qty": 5, "unit": "g"}], base)
    assert response.status_code == 200, response.text
    assert [(line["ingredient_id"], line["qty"]) for line in _shown(bread)] == [(FLOUR, 2), (OIL, 3), (SALT, 5)]


# More rounds by hand: RECIPE_LINE_ROUNDS=5000 .venv/bin/pytest tests/test_recipe_lines_update.py -k random
RANDOM_ROUNDS = int(os.environ.get("RECIPE_LINE_ROUNDS", "200"))


def test_random_edits_on_one_device_store_exactly_what_was_asked(client):
    """Each round applies several edits at once to the recipe the earlier rounds left, gaps included."""
    rng = random.Random(38)
    client.post("/recipe_kind", json={"name": "Baking", "color": "#3b82f6"})
    for name in ("flour", "salt", "oil", "butter"):
        client.post("/ingredient", json={"name": name})
    client.post("/recipe", json={"title": "Bread", "recipe_kind_id": 1})

    def new_line() -> Line:
        # Added at the end, as the modal does; a move can follow. Few values, so equal lines and several of one ingredient are common.
        return {
            "ingredient_id": rng.randint(1, 4), "qty": rng.randint(1, 3), "unit": rng.choice(["g", "cup"]),
            "modifiers": None, "substitutes": [],
        }

    def substitutes(ingredient_id: int) -> list[Line]:
        # In id order, as they are read.
        others = [other for other in range(1, 5) if other != ingredient_id and rng.random() < 0.3]
        return [{"substitute_id": other, "qty": rng.randint(1, 3), "unit": "g"} for other in others]

    for round_number in range(RANDOM_ROUNDS):
        base = _shown(client)
        wanted = [dict(line) for line in base]
        edits = [rng.choice(["add", "change", "move", "remove", "replace", "substitutes"]) for _ in range(rng.randint(1, 5))]
        for edit in edits:
            position = rng.randrange(len(wanted)) if wanted else None
            if edit == "add" and len(wanted) < 8:
                wanted.append(new_line())
            elif position is None:
                continue
            elif edit == "change":
                wanted[position].update(new_line())
            elif edit == "move":
                wanted.insert(rng.randrange(len(wanted)), wanted.pop(position))
            elif edit == "remove":
                wanted.pop(position)
            elif edit == "substitutes":
                wanted[position]["substitutes"] = substitutes(wanted[position]["ingredient_id"])
            elif edit == "replace":
                wanted.append({**new_line(), "ingredient_id": wanted.pop(position)["ingredient_id"]})
        context = f"round {round_number}: {edits}\nshown {base}\nwanted {wanted}"
        response = _save(client, wanted, base)
        assert response.status_code == 200, f"{response.text}\n{context}"
        stored = _shown(client)
        assert [{**line, "id": None} for line in stored] == [{**line, "id": None} for line in wanted], context
        known = {line["id"] for line in base}
        for line, asked in zip(stored, wanted):
            assert line["id"] == asked["id"] if "id" in asked else line["id"] not in known, context


def test_changed_ingredient_can_share_an_old_order(bread, session):
    # Two lines may have one `order` as long as their ingredients differ.
    session.get(RecipeIngredientLink, 2).order = 0
    session.commit()
    base = _shown(bread)
    assert _save(bread, [base[0], {**base[1], "ingredient_id": FLOUR}, base[2]], base).status_code == 200
    assert [line["ingredient_id"] for line in _shown(bread)] == [FLOUR, FLOUR, OIL]


def test_sending_a_save_twice_changes_nothing_the_second_time(bread, session):
    base = _shown(bread)
    wanted = [
        {**base[0], "qty": 4},
        {"newIngredient": {"name": "egg"}, "qty": 1, "unit": "ea"},
        {"ingredient_id": BUTTER, "qty": 1, "unit": "g"},
        {"ingredient_id": BUTTER, "qty": 1, "unit": "g"},
        base[1],
    ]
    first = _save(bread, wanted, base)
    orders = _orders(session)
    second = _save(bread, wanted, base)
    assert (first.status_code, second.status_code) == (200, 200)
    assert first.json() == second.json() == _recipe(bread)
    assert len(first.json()["recipeIngredients"]) == 5
    assert _orders(session) == orders
    assert len(session.exec(select(Ingredient)).all()) == 5


def test_two_people_changing_different_lines_both_keep_their_change(bread):
    base = _shown(bread)
    assert _save(bread, [{"ingredient_id": BUTTER}, {**base[0], "qty": 9}, *base[1:]], base).status_code == 200
    # The second one still has the old lines, and moves one, changes one and adds one.
    wanted = [base[1], base[0], {**base[2], "qty": 8}, {"ingredient_id": SALT, "qty": 7, "unit": "g"}]
    assert _save(bread, wanted, base).status_code == 200
    assert [(line["ingredient_id"], line["qty"]) for line in _shown(bread)] == [
        (BUTTER, None), (SALT, 1), (FLOUR, 9), (OIL, 8), (SALT, 7),
    ]


def test_two_equal_new_lines_are_two_lines_even_if_someone_else_added_one(bread):
    base = _shown(bread)
    pinch = {"ingredient_id": SALT, "qty": 1, "unit": "g"}
    assert _save(bread, [*base, pinch], base).status_code == 200
    assert _save(bread, [*base, pinch, pinch], base).status_code == 200
    assert len(_shown(bread)) == 5


def test_save_lines_gives_the_id_of_every_wanted_line(bread, session):
    """What a step saved in the same request needs to refer to a new line (F39)."""
    base = _shown(bread)
    wanted = [base[2], {"ingredient_id": BUTTER}, base[0]]
    saved = save_lines(
        session, 1, [RecipeLineUpdate(**line) for line in wanted], [RecipeLineBase(**line) for line in base]
    )
    assert saved.ids == [3, 4, 1]
    assert [line.id for line in saved.removed] == [2]


def test_someone_elses_new_order_and_removal_stay(bread):
    base = _shown(bread)
    assert _save(bread, [base[1], base[0]], base).status_code == 200
    assert _save(bread, [base[0], {**base[1], "qty": 5}, base[2]], base).status_code == 200
    assert [(line["id"], line["qty"]) for line in _shown(bread)] == [(2, 5), (1, 2)]


@pytest.mark.parametrize("mine", ["change", "remove"])
@pytest.mark.parametrize("theirs", ["change", "remove"])
def test_a_line_someone_else_changed(bread, mine, theirs):
    base = _shown(bread)
    their_wanted = [*base[:2], {**base[2], "qty": 9}] if theirs == "change" else base[:2]
    assert _save(bread, their_wanted, base).status_code == 200
    before = _recipe(bread)
    my_wanted = [{**base[0], "qty": 1}, base[1]]
    if mine == "change":
        my_wanted.append({**base[2], "qty": 8})
    response = _save(bread, my_wanted, base)
    if (mine, theirs) == ("remove", "remove"):
        assert response.status_code == 200
    else:
        _assert_refused(bread, before, response, 409, "oil was changed since")


def test_a_reused_line_id_is_not_taken_for_the_old_line(bread):
    base = _shown(bread)
    assert _save(bread, base[:2], base).status_code == 200
    now = _shown(bread)
    assert _save(bread, [*now, {"ingredient_id": BUTTER, "qty": 1, "unit": "g"}], now).status_code == 200
    before = _recipe(bread)
    assert before["recipeIngredients"][2]["id"] == 3
    _assert_refused(bread, before, _save(bread, base[:2], base), 409, "was changed since")


def test_a_new_line_equal_to_what_someone_else_made_of_a_shown_one_is_added(bread):
    base = _shown(bread)
    assert _save(bread, [{**base[0], "qty": 3}, *base[1:]], base).status_code == 200
    mine = {"ingredient_id": FLOUR, "qty": 3, "unit": "cup", "modifiers": "sifted"}
    response = _save(bread, [*base, mine], base)
    assert response.status_code == 200
    lines = response.json()["recipeIngredients"]
    assert [(line["id"], line["ingredient_id"], line["qty"]) for line in lines] == [
        (1, FLOUR, 3), (2, SALT, 1), (3, OIL, 3), (4, FLOUR, 3),
    ]


def test_a_new_line_is_not_taken_for_a_shown_one_that_did_not_change(bread):
    base = _shown(bread)
    copy = {key: value for key, value in base[1].items() if key != "id"}
    assert _save(bread, [*base, copy], base).status_code == 200
    assert len(_shown(bread)) == 4


def test_a_new_line_equal_to_a_change_made_here_and_elsewhere_is_added(bread):
    base = _shown(bread)
    changed = {**base[1], "qty": 5}
    assert _save(bread, [base[0], changed, base[2]], base).status_code == 200
    copy = {key: value for key, value in changed.items() if key != "id"}
    assert _save(bread, [base[0], changed, base[2], copy], base).status_code == 200
    assert [line["qty"] for line in _shown(bread)] == [2, 5, 3, 5]


def _as_read(client: TestClient) -> dict[str, Any]:
    recipe = _recipe(client)
    return {key: recipe[key] for key in ("title", "abbreviation", "recipe_kind_id")} | {
        "recipeIngredients": _shown(client)
    }


def test_a_save_as_read_goes_through_when_nothing_changed(bread):
    before = _recipe(bread)
    response = bread.put("/recipe/1", json={"asRead": _as_read(bread)})
    assert (response.status_code, response.json()) == (200, before)
    base = _shown(bread)
    assert _save(bread, base[:2], base, asRead=_as_read(bread), title="Loaf").status_code == 200
    assert (_recipe(bread)["title"], len(_shown(bread))) == ("Loaf", 2)


@pytest.mark.parametrize(
    "theirs",
    [
        {"title": "Loaf"},
        {"abbreviation": "B"},
        {"recipe_kind_id": 2},
        lambda base: [{**base[0], "qty": 5}, *base[1:]],
        lambda base: [base[1], base[0], base[2]],
        lambda base: base[:2],
        lambda base: [*base, {"ingredient_id": BUTTER}],
        lambda base: [*base[:2], {**base[2], "substitutes": []}],
    ],
)
def test_a_save_as_read_is_refused_after_any_change(bread, theirs):
    bread.post("/recipe_kind", json={"name": "Fish", "color": "#3b82f6"})
    read = _as_read(bread)
    base = read["recipeIngredients"]
    done = _save(bread, theirs(base), base) if callable(theirs) else bread.put("/recipe/1", json=theirs)
    assert done.status_code == 200
    before = _recipe(bread)
    for body in ({}, {"title": "Mine"}):
        response = bread.put("/recipe/1", json={**body, "asRead": read})
        _assert_refused(bread, before, response, 409, "changed since it was last read")


def test_an_explicit_null_as_read_is_not_a_way_around_the_check(bread):
    assert bread.put("/recipe/1", json={"title": "X", "asRead": None}).status_code == 422


A_SAVE, ANOTHER_SAVE = "a" * 32, "b" * 32


@pytest.fixture(name="spent", autouse=True)
def spent_fixture():
    _spent.clear()
    return _spent


@pytest.mark.parametrize("refused", [False, True])
def test_a_withdrawn_save_that_arrives_later_is_not_applied(bread, refused):
    base = _shown(bread)
    # The next save withdraws it, also when that save is itself refused.
    read = {**_as_read(bread), "title": "Other"} if refused else _as_read(bread)
    response = bread.put("/recipe/1", json={"saveId": ANOTHER_SAVE, "withdraws": [A_SAVE], "asRead": read})
    assert response.status_code == (409 if refused else 200)
    before = _recipe(bread)
    late = [{**base[0], "qty": 5}, *base[1:], {"newIngredient": {"name": "egg"}}]
    response = _save(bread, late, base, saveId=A_SAVE, title="Late", abbreviation="L")
    _assert_refused(bread, before, response, 503, "already received or given up")
    assert "egg" not in [ingredient["name"] for ingredient in bread.get("/ingredients/").json()]


def test_a_save_sent_again_is_applied_once(bread):
    base = _shown(bread)
    # Another device removes the last line, so the new one gets its id.
    assert _save(bread, base[:2], base).status_code == 200
    wanted = [*base, {"ingredient_id": BUTTER, "qty": 1, "unit": "g"}]
    assert _save(bread, wanted, base, saveId=A_SAVE).status_code == 200
    before = _recipe(bread)
    assert len(before["recipeIngredients"]) == 3
    _assert_refused(bread, before, _save(bread, wanted, base, saveId=A_SAVE), 503, "already received")


def test_spent_saves_are_bounded_oldest_first(spent):
    spend(f"{number:032x}" for number in range(MAX_SPENT_SAVES + 1))
    assert len(spent) == MAX_SPENT_SAVES
    assert not is_spent(f"{0:032x}")
    assert is_spent(f"{1:032x}")


@pytest.mark.parametrize(
    "body",
    [
        {"saveId": "a"},
        {"saveId": "A" * 32},
        {"saveId": "a" * 32 + "\n"},
        {"withdraws": ["a" * 33]},
        {"withdraws": ["a" * 32] * 201},
        {"withdraws": None},
    ],
)
def test_malformed_save_ids_are_rejected(bread, body, spent):
    _assert_refused(bread, _recipe(bread), bread.put("/recipe/1", json={"title": "X", **body}), 422, "")
    assert not spent


def test_a_line_of_another_recipe_is_refused_on_both_sides(bread):
    bread.post(
        "/recipe",
        json={"title": "Soup", "recipe_kind_id": 1, "recipeIngredients": [{"ingredient_id": SALT, "order": 0, "qty": 1}]},
    )
    soup = bread.get("/recipe/2").json()
    foreign = {"id": 4, "ingredient_id": SALT, "qty": 1.0, "unit": None, "modifiers": None}
    base = _shown(bread)
    before = _recipe(bread)
    _assert_refused(bread, before, _save(bread, [*base, {**foreign, "qty": 3}], [*base, foreign]), 409, "salt")
    _assert_refused(bread, before, _save(bread, [*base, foreign], base), 422, "not in recipeIngredientsBase")
    # Listed as shown and then left out: it is not this recipe's to remove.
    assert _save(bread, base, [*base, foreign]).status_code == 200
    assert bread.get("/recipe/2").json() == soup


def test_an_ingredient_cannot_become_its_own_substitute(bread):
    base = _shown(bread)
    before = _recipe(bread)
    response = _save(bread, [*base[:2], {**base[2], "ingredient_id": BUTTER}], base)
    _assert_refused(bread, before, response, 422, "butter cannot be a substitute for itself")


@pytest.mark.parametrize("qty", ["0", "-1", "1000001", "1e999", "NaN"])
def test_an_unusable_amount_is_refused(bread, qty):
    base = _shown(bread)
    before = _recipe(bread)
    for line in ('{"ingredient_id": 4, "qty": %s, "unit": "g"}' % qty, None):
        wanted = '[%s]' % line if line else (
            '[{"id": 1, "ingredient_id": 1, "qty": %s, "unit": "cup", "modifiers": "sifted"}]' % qty
        )
        shown = "[]" if line else '[{"id": 1, "ingredient_id": 1, "qty": 2, "unit": "cup", "modifiers": "sifted"}]'
        response = bread.put(
            "/recipe/1",
            content='{"recipeIngredients": %s, "recipeIngredientsBase": %s}' % (wanted, shown),
            headers={"Content-Type": "application/json"},
        )
        _assert_refused(bread, before, response, 422, "must be more than 0")
    assert _shown(bread) == base


def test_old_odd_values_survive_a_save_that_does_not_touch_them(bread, session):
    session.get(RecipeIngredientLink, 2).qty = 0
    session.commit()
    base = _shown(bread)
    assert base[1] == {"id": 2, "ingredient_id": SALT, "qty": 0, "unit": "x", "modifiers": None, "substitutes": []}
    assert _save(bread, [{**base[0], "qty": 1 / 3}, {**base[1], "modifiers": "fine"}, base[2]], base).status_code == 200
    assert _shown(bread) == [{**base[0], "qty": 1 / 3}, {**base[1], "modifiers": "fine"}, base[2]]


@pytest.mark.parametrize(
    ("fields", "line", "status", "text"),
    [
        ({"title": "Soup"}, {}, 409, "Recipe already exists."),
        ({}, {"ingredient_id": 99}, 409, "ingredient does not exist"),
        ({}, {"ingredient_id": None}, 422, "either ingredient_id or newIngredient"),
        ({}, {"newIngredient": {"name": "egg"}}, 422, "either ingredient_id or newIngredient"),
        ({}, {"ingredient_id": None, "newIngredient": {"name": "  "}}, 422, "blank"),
    ],
)
def test_any_failure_saves_nothing(bread, fields, line, status, text):
    bread.post("/recipe", json={"title": "Soup", "recipe_kind_id": 1})
    base = _shown(bread)
    wanted = [{**base[0], "qty": 7}, base[1], base[2], {"ingredient_id": BUTTER, "qty": 1, "unit": "g", **line}]
    _assert_refused(bread, _recipe(bread), _save(bread, wanted, base, **fields), status, text)


def test_a_line_listed_twice_is_rejected(bread):
    base = _shown(bread)
    before = _recipe(bread)
    _assert_refused(bread, before, _save(bread, [*base, base[0]], base), 422, "listed twice")
    _assert_refused(bread, before, _save(bread, base, [*base, base[0]]), 422, "listed twice")


def test_unknown_recipe_is_404(bread):
    response = bread.put("/recipe/9", json={"recipeIngredients": [], "recipeIngredientsBase": []})
    assert response.status_code == 404


def test_a_planned_and_shopped_recipe_can_be_edited(bread, session):
    bread.post("/user", json={"name": "Sam"})
    plan = {"date": "2026-01-04", "mealOfDay": "Dinner", "recipe_id": 1, "user_id": 1}
    assert bread.post("/meal_plan", json=plan).status_code == 200
    assert bread.post("/grocery_items/generate?start_date=2026-01-04").status_code == 200
    groceries = [item.model_dump() for item in session.exec(select(GroceryListItem)).all()]
    assert groceries
    base = _shown(bread)
    assert _save(bread, [{**base[0], "qty": 5}, base[1]], base).status_code == 200
    session.expire_all()
    assert [item.model_dump() for item in session.exec(select(GroceryListItem)).all()] == groceries
    assert len(bread.get("/meal_plans/?start_date=2026-01-04").json()) == 1


def test_a_double_tap_in_flight_adds_one_line(tmp_path, monkeypatch):
    """Two identical saves at once, each on its own connection, as two real requests are."""
    engine = create_engine(f"sqlite:///{tmp_path / 'race.db'}")
    enable_sqlite_foreign_keys(engine)
    SQLModel.metadata.create_all(engine)

    def own_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = own_session
    try:
        client = TestClient(app)
        _seed(client)
        for round_number in range(1, 6):
            base = _shown(client)
            wanted = [*base, {"ingredient_id": BUTTER, "qty": round_number, "unit": "g"}]
            gate = threading.Barrier(2)
            statuses: list[int] = []

            def send() -> None:
                gate.wait()
                statuses.append(_save(client, wanted, base).status_code)

            threads = [threading.Thread(target=send) for _ in range(2)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()
            assert statuses == [200, 200]
            assert len(_shown(client)) == 3 + round_number
    finally:
        app.dependency_overrides.pop(get_session, None)
        engine.dispose()


def test_a_save_as_read_waits_for_the_save_before_it(tmp_path):
    """The check is made under the write lock: a save that is about to commit counts."""
    path = tmp_path / "late.db"
    engine = create_engine(f"sqlite:///{path}")
    enable_sqlite_foreign_keys(engine)
    SQLModel.metadata.create_all(engine)

    def own_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = own_session
    late = sqlite3.connect(path, isolation_level=None, check_same_thread=False)
    try:
        client = TestClient(app)
        _seed(client)
        body = {"asRead": _as_read(client)}
        late.execute("BEGIN IMMEDIATE")
        late.execute("UPDATE recipeingredientlink SET qty = 5 WHERE id = 1")
        answers: list[int] = []
        save = threading.Thread(target=lambda: answers.append(client.put("/recipe/1", json=body).status_code))
        save.start()
        save.join(timeout=0.5)
        late.execute("COMMIT")
        save.join()
        assert answers == [409]
    finally:
        late.close()
        app.dependency_overrides.pop(get_session, None)
        engine.dispose()


# --- Substitutes (F37): one more value of their line --------------------------------------------


def _sub(ingredient_id: int, qty: float | None = None, unit: str | None = None) -> Line:
    return {"substitute_id": ingredient_id, "qty": qty, "unit": unit}


def test_substitutes_are_added_changed_and_removed_with_their_line(bread, session):
    base = _shown(bread)
    wanted = [
        {**base[0], "substitutes": [_sub(BUTTER, 20, "g"), _sub(SALT)]},
        base[1],
        {**base[2], "substitutes": [_sub(BUTTER, 50, "g"), _sub(FLOUR, 1, "cup")]},
        {"ingredient_id": BUTTER, "qty": 5, "unit": "g", "modifiers": None, "substitutes": [_sub(OIL, 4, "ml")]},
    ]
    assert _save(bread, wanted, base).status_code == 200
    after = _shown(bread)
    assert [sorted(line["substitutes"], key=lambda sub: sub["substitute_id"]) for line in after] == [
        [_sub(SALT), _sub(BUTTER, 20, "g")],
        [],
        [_sub(FLOUR, 1, "cup"), _sub(BUTTER, 50, "g")],
        [_sub(OIL, 4, "ml")],
    ]
    assert _orders(session)[:3] == [(1, 0), (2, 1), (3, 2)]
    assert _save(bread, [{**after[0], "substitutes": []}, *after[1:]], after).status_code == 200
    assert [len(line["substitutes"]) for line in _shown(bread)] == [0, 0, 2, 1]


def test_a_save_with_substitutes_sent_twice_changes_nothing_the_second_time(bread):
    base = _shown(bread)
    wanted = [
        {**base[0], "substitutes": [_sub(BUTTER, 20, "g")]},
        *base[1:],
        {"ingredient_id": BUTTER, "qty": 5, "unit": "g", "substitutes": [_sub(OIL, 4, "ml"), _sub(SALT)]},
    ]
    assert _save(bread, wanted, base).status_code == 200
    before = _recipe(bread)
    # In another order: they have none.
    wanted[3]["substitutes"].reverse()
    assert _save(bread, wanted, base).status_code == 200
    assert _recipe(bread) == before


def test_new_lines_that_differ_in_their_substitutes_are_two_lines(bread):
    base = _shown(bread)
    line = {"ingredient_id": BUTTER, "qty": 5, "unit": "g"}
    assert _save(bread, [*base, line], base).status_code == 200
    assert _save(bread, [*base, {**line, "substitutes": [_sub(OIL)]}], base).status_code == 200
    assert sorted(len(shown["substitutes"]) for shown in _shown(bread)[3:]) == [0, 1]


@pytest.mark.parametrize("mine", [{"qty": 9}, {"substitutes": []}, {"substitutes": [_sub(SALT)]}])
@pytest.mark.parametrize("theirs", [{"qty": 8}, {"substitutes": [_sub(BUTTER, 41, "g")]}])
def test_a_line_and_its_substitutes_changed_on_two_devices_is_a_conflict(bread, mine, theirs):
    base = _shown(bread)
    assert _save(bread, [*base[:2], {**base[2], **theirs}], base).status_code == 200
    before = _recipe(bread)
    _assert_refused(bread, before, _save(bread, [*base[:2], {**base[2], **mine}], base), 409, "oil was changed")
    _assert_refused(bread, before, _save(bread, base[:2], base), 409, "oil was changed")
    # A save that leaves the line alone keeps their version.
    assert _save(bread, [{**base[0], "qty": 7}, *base[1:]], base).status_code == 200
    assert _recipe(bread)["recipeIngredients"][2] == before["recipeIngredients"][2]


def test_a_page_that_knows_no_substitutes_never_drops_them(bread):
    base = [{key: value for key, value in line.items() if key != "substitutes"} for line in _shown(bread)]
    assert _save(bread, [{**base[0], "qty": 7}, *base[1:]], base).status_code == 200
    before = _recipe(bread)
    assert len(before["recipeIngredients"][2]["substitutes"]) == 1
    base[0]["qty"] = 7
    _assert_refused(bread, before, _save(bread, [*base[:2], {**base[2], "qty": 9}], base), 409, "oil was changed")
    _assert_refused(bread, before, _save(bread, base[:2], base), 409, "oil was changed")


@pytest.mark.parametrize("position", [2, 3])
@pytest.mark.parametrize(
    ("substitutes", "status", "text"),
    [
        ([_sub(OIL)], 422, "oil cannot be a substitute for itself"),
        ([_sub(BUTTER, 0, "g")], 422, "The amount of butter"),
        ([_sub(SALT, 1, "g"), _sub(BUTTER, 2_000_000, "g")], 422, "The amount of butter"),
        ([_sub(BUTTER), _sub(BUTTER, 1, "g")], 422, "listed twice"),
        ([_sub(99)], 409, "ingredient does not exist"),
    ],
)
def test_a_substitute_that_cannot_be_saved_refuses_the_whole_save(bread, position, substitutes, status, text):
    before = _recipe(bread)
    base = _shown(bread)
    wanted = [{**base[0], "qty": 9}, *base[1:], {"ingredient_id": OIL, "qty": 1, "unit": "g"}]
    wanted[position] = {**wanted[position], "substitutes": substitutes}
    _assert_refused(bread, before, _save(bread, wanted, base), status, text)


def test_an_old_odd_substitute_amount_survives_another_change_of_its_line(bread):
    assert bread.post("/recipe/1/ingredient-line/3/substitute/1", json={"qty": 0, "unit": "pinch"}).status_code == 200
    base = _shown(bread)
    assert _save(bread, [*base[:2], {**base[2], "qty": 9}], base).status_code == 200
    assert _shown(bread)[2]["substitutes"] == [_sub(FLOUR, 0, "pinch"), _sub(BUTTER, 40, "g")]


def test_a_line_never_becomes_its_own_substitute_in_a_race(tmp_path):
    """One request gives the line an ingredient while another adds that ingredient as its substitute.
    The save holds the write lock when the other arrives, so the other has to wait before it looks."""
    path = tmp_path / "race.db"
    engine = create_engine(f"sqlite:///{path}")
    enable_sqlite_foreign_keys(engine)
    SQLModel.metadata.create_all(engine)

    def own_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = own_session
    save = sqlite3.connect(path, isolation_level=None, check_same_thread=False)
    try:
        client = TestClient(app)
        _seed(client)
        save.execute("BEGIN IMMEDIATE")
        save.execute("UPDATE recipeingredientlink SET ingredient_id = ? WHERE id = 1", (BUTTER,))
        answers: list[int] = []
        url = f"/recipe/1/ingredient-line/1/substitute/{BUTTER}"
        add = threading.Thread(target=lambda: answers.append(client.post(url).status_code))
        add.start()
        add.join(timeout=0.5)
        save.execute("COMMIT")
        add.join()
        assert answers == [422]
        assert _shown(client)[0]["substitutes"] == []
    finally:
        save.close()
        app.dependency_overrides.pop(get_session, None)
        engine.dispose()
