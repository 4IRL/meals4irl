"""F55: generating the grocery list also takes off what the plan no longer needs.

The rule and its cases are in `plans/grocery-follows-plan/grocery-follows-plan.md`. Every test talks to
the real endpoints. `TODAY` is a Wednesday, so `THIS_WEEK` (a Sunday) has days on both sides of it.
"""

import math
import random
import sqlite3
import threading
from collections.abc import Iterator
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine, select

from app import app
from database import enable_sqlite_foreign_keys, get_session
from enums import grocerySourceEnum
from models.grocery_list_item import GroceryListItem
from models.ingredient import Ingredient
from models.meal_plan import MealPlan
from models.pantry import PantryItem
from models.product import Product
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_kind import RecipeKind
from models.user import User

TODAY = date(2027, 1, 6)
THIS_WEEK = date(2027, 1, 3)
NEXT_WEEK = THIS_WEEK + timedelta(days=7)
WEEK_3 = THIS_WEEK + timedelta(days=14)
GENERATED = grocerySourceEnum.GENERATED


@pytest.fixture(autouse=True)
def _fixed_today(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("routers.grocery_items._today", lambda: TODAY)


def _add(session: Session, row: SQLModel) -> int:
    session.add(row)
    session.commit()
    return row.id  # type: ignore[attr-defined]


@pytest.fixture
def flour(session: Session) -> int:
    _add(session, RecipeKind(name="Dinner", color="#000000"))
    _add(session, User(name="Ana"))
    return _add(session, Ingredient(name="flour"))


def _recipe(session: Session, *needs: tuple[int, float | None, str | None]) -> int:
    recipe_id = _add(session, Recipe(title=f"Recipe {needs}", recipe_kind_id=1))
    for order, (ingredient_id, qty, unit) in enumerate(needs):
        _add(
            session,
            RecipeIngredientLink(recipe_id=recipe_id, ingredient_id=ingredient_id, order=order, qty=qty, unit=unit),
        )
    return recipe_id


def _meal(session: Session, day: date, recipe_id: int, leftover: bool = False) -> int:
    return _add(session, MealPlan(date=day, mealOfDay="Dinner", recipe_id=recipe_id, user_id=1, leftover=leftover))


def _product(session: Session, ingredient_id: int | None, size: float, unit: str = "g", name: str = "Bag") -> int:
    return _add(session, Product(name=name, ingredient_id=ingredient_id, containerSize=size, containerUnit=unit))


def _line(session: Session, **fields: object) -> int:
    return _add(session, GroceryListItem(**fields))


def _generate(client: TestClient, week: date) -> dict:
    response = client.post("/grocery_items/generate", params={"start_date": week.isoformat(), "take_off": True})
    assert response.status_code == 200, response.text
    return response.json()


def _lines(client: TestClient) -> list[dict]:
    return client.get("/grocery_items/", params={"include_checked": True}).json()


def _qtys(client: TestClient) -> list[float]:
    return [line["qty"] for line in _lines(client)]


def _clear(client: TestClient, meal_id: int) -> None:
    assert client.delete(f"/meal_plan/{meal_id}").status_code == 200


# --- the table of cases ------------------------------------------------------


@pytest.mark.parametrize("order", [(THIS_WEEK, NEXT_WEEK), (NEXT_WEEK, THIS_WEEK)])
def test_two_weeks_that_need_the_same_ingredient_both_count(client, session: Session, flour: int, order):
    bread = _recipe(session, (flour, 200, "g"))
    _meal(session, TODAY, bread)
    _meal(session, NEXT_WEEK, bread)
    for week in order:
        _generate(client, week)
    assert _qtys(client) == [400]
    for week in (*order, *order):
        body = _generate(client, week)
        assert (body["lines"], body["lowered"], body["removed"], body["sufficient"]) == ([], [], [], True)
    assert _qtys(client) == [400]


def test_this_week_alone_does_not_add_next_week(client, session: Session, flour: int):
    bread = _recipe(session, (flour, 200, "g"))
    _meal(session, TODAY, bread)
    _meal(session, NEXT_WEEK, bread)
    body = _generate(client, THIS_WEEK)
    assert _qtys(client) == [200]
    assert (body["coversFrom"], body["coversTo"]) == ("2027-01-03", "2027-01-09")


def test_a_later_week_also_covers_the_meals_still_ahead_before_it(client, session: Session, flour: int):
    bread = _recipe(session, (flour, 200, "g"))
    _meal(session, TODAY - timedelta(days=1), bread)  # already past
    _meal(session, TODAY, bread)
    _meal(session, NEXT_WEEK, bread)
    _meal(session, WEEK_3, bread)
    body = _generate(client, NEXT_WEEK)
    assert _qtys(client) == [400]
    assert (body["coversFrom"], body["coversTo"]) == ("2027-01-06", "2027-01-16")


def test_meals_already_past_are_not_bought_again_for_next_week(client, session: Session, flour: int):
    bread = _recipe(session, (flour, 200, "g"))
    _meal(session, THIS_WEEK, bread)
    _meal(session, NEXT_WEEK, bread)
    body = _generate(client, NEXT_WEEK)
    assert _qtys(client) == [200]
    assert body["coversFrom"] == "2027-01-10"


def test_a_past_week_counts_only_itself(client, session: Session, flour: int):
    bread = _recipe(session, (flour, 200, "g"))
    last_week = THIS_WEEK - timedelta(days=7)
    _meal(session, last_week, bread)
    _meal(session, last_week - timedelta(days=7), bread)
    _meal(session, TODAY, bread)
    _generate(client, last_week)
    assert _qtys(client) == [200]


def test_a_line_only_a_past_week_needed_comes_off(client, session: Session, flour: int):
    _meal(session, THIS_WEEK - timedelta(days=1), _recipe(session, (flour, 200, "g")))
    _line(session, ingredient_id=flour, qty=200, unit="g", source=GENERATED)
    assert [line["ingredient"]["name"] for line in _generate(client, THIS_WEEK)["removed"]] == ["flour"]
    assert _lines(client) == []


def test_a_cleared_meal_lowers_and_then_removes_its_line(client, session: Session, flour: int):
    bread = _recipe(session, (flour, 200, "g"))
    first, second = _meal(session, TODAY, bread), _meal(session, NEXT_WEEK, bread)
    _generate(client, NEXT_WEEK)
    _clear(client, second)
    lowered = _generate(client, THIS_WEEK)["lowered"]
    assert [(entry["previousQty"], entry["line"]["qty"]) for entry in lowered] == [(400, 200)]
    _clear(client, first)
    body = _generate(client, THIS_WEEK)
    assert [(line["ingredient"]["name"], line["qty"]) for line in body["removed"]] == [("flour", 200)]
    assert _lines(client) == []


def test_a_recipe_line_lowered_or_removed_follows(client, session: Session, flour: int):
    egg = _add(session, Ingredient(name="egg"))
    bread = _recipe(session, (flour, 200, "g"), (egg, 3, "x"))
    _meal(session, TODAY, bread)
    _generate(client, THIS_WEEK)
    links = session.exec(select(RecipeIngredientLink).order_by(RecipeIngredientLink.id)).all()
    links[0].qty = 120.5
    session.delete(links[1])
    session.commit()
    _generate(client, THIS_WEEK)
    assert [(line["ingredient_id"], line["qty"]) for line in _lines(client)] == [(flour, 120.5)]


def test_a_later_planned_week_keeps_a_line_whichever_week_is_generated(client, session: Session, flour: int):
    _meal(session, WEEK_3, _recipe(session, (flour, 200, "g")))
    _generate(client, WEEK_3)
    for week in (THIS_WEEK, NEXT_WEEK):
        _generate(client, week)
        assert _qtys(client) == [200]


def test_leftovers_and_to_taste_need_nothing(client, session: Session, flour: int):
    salt = _add(session, Ingredient(name="salt"))
    _meal(session, TODAY, _recipe(session, (flour, 200, "g")), leftover=True)
    _meal(session, TODAY, _recipe(session, (salt, None, None)))
    for ingredient_id in (flour, salt):
        _line(session, ingredient_id=ingredient_id, qty=5, unit="g", source=GENERATED)
    assert len(_generate(client, THIS_WEEK)["removed"]) == 2


def test_products_come_off_in_whole_containers(client, session: Session, flour: int):
    bag = _product(session, flour, 150)
    _meal(session, TODAY, _recipe(session, (flour, 200, "g")))
    _line(session, product_id=bag, qty=4, source=GENERATED)
    _generate(client, THIS_WEEK)
    assert _qtys(client) == [2]


def test_one_big_container_serves_both_weeks(client, session: Session, flour: int):
    _product(session, flour, 1000)
    bread = _recipe(session, (flour, 200, "g"))
    _meal(session, TODAY, bread)
    _meal(session, NEXT_WEEK, bread)
    for week in (THIS_WEEK, NEXT_WEEK, THIS_WEEK):
        _generate(client, week)
        assert _qtys(client) == [1]


def test_pantry_stock_is_counted_once(client, session: Session, flour: int):
    bag = _product(session, flour, 100)
    _add(session, PantryItem(product_id=bag, qty=1, lastStocked=TODAY))
    bread = _recipe(session, (flour, 200, "g"))
    _meal(session, TODAY, bread)
    _meal(session, NEXT_WEEK, bread)
    _generate(client, THIS_WEEK)
    assert _qtys(client) == [1]
    _generate(client, NEXT_WEEK)
    assert _qtys(client) == [3]


def test_the_ingredient_line_goes_before_its_products(client, session: Session, flour: int):
    old, new = _product(session, flour, 100, name="Old"), _product(session, flour, 100, name="New")
    _meal(session, TODAY, _recipe(session, (flour, 350, "g")))
    for fields in ({"product_id": new, "qty": 3}, {"product_id": old, "qty": 2}):
        _line(session, **fields, source=GENERATED)
    _line(session, ingredient_id=flour, qty=50, unit="g", source=GENERATED)
    _generate(client, THIS_WEEK)
    assert [(line["product_id"], line["qty"]) for line in _lines(client)] == [(new, 3), (old, 1)]


def test_a_raise_takes_off_the_line_it_makes_superfluous_in_the_same_run(client, session: Session, flour: int):
    _line(session, ingredient_id=flour, qty=50, unit="g", source=GENERATED)
    bag = _product(session, flour, 1000)
    _meal(session, TODAY, _recipe(session, (flour, 200, "g")))
    _generate(client, THIS_WEEK)
    assert [(line["product_id"], line["qty"]) for line in _lines(client)] == [(bag, 1)]


def test_a_line_that_cannot_be_judged_stays_and_says_why(client, session: Session, flour: int):
    _meal(session, NEXT_WEEK, _recipe(session, (flour, 100, "g"), (flour, 1, "cup")))
    _line(session, ingredient_id=flour, qty=500, unit="g", source=GENERATED)
    loose = _line(session, product_id=_product(session, None, 1), qty=2, source=GENERATED)
    body = _generate(client, THIS_WEEK)
    assert [(entry["qty"], entry["unit"]) for entry in body["unresolved"]] == [(1, "cup")]
    assert _qtys(client) == [500, 2]
    assert loose in [line["id"] for line in _lines(client)]


def test_the_users_lines_and_checked_lines_stay(client, session: Session, flour: int):
    soap = _product(session, None, 1, "ea", "Soap")
    milk = _add(session, Ingredient(name="milk"))
    egg = _add(session, Ingredient(name="egg"))
    edited = _line(session, ingredient_id=flour, qty=200, unit="g", source=GENERATED)
    assert client.put(f"/grocery_item/{edited}", json={"qty": 300}).status_code == 200
    _line(session, product_id=soap, qty=1)
    _line(session, ingredient_id=milk, qty=1, unit="L", source=GENERATED, checked=True)
    _line(session, ingredient_id=egg, qty=6, unit="ea")
    _meal(session, TODAY, _recipe(session, (egg, None, None)))
    before = _lines(client)
    body = _generate(client, THIS_WEEK)
    assert _lines(client) == before
    # Soap was never the plan's, and a planned meal uses egg "to taste".
    assert [line["ingredient"]["name"] for line in body["notNeeded"]] == ["flour"]
    assert (body["removed"], body["sufficient"]) == ([], True)


def test_a_page_that_cannot_show_removals_only_adds(client, session: Session, flour: int):
    sugar = _add(session, Ingredient(name="sugar"))
    _line(session, ingredient_id=flour, qty=500, unit="g", source=GENERATED)
    _line(session, ingredient_id=sugar, qty=50, unit="g", source=GENERATED)
    _meal(session, TODAY, _recipe(session, (flour, 200, "g"), (sugar, 80, "g")))
    old_page = client.post("/grocery_items/generate", params={"start_date": THIS_WEEK.isoformat()}).json()
    assert (old_page["lowered"], old_page["removed"]) == ([], [])
    assert _qtys(client) == [500, 80]


def test_a_meal_added_to_one_of_two_generated_weeks_waits_for_the_later_one(client, session: Session, flour: int):
    bread = _recipe(session, (flour, 200, "g"))
    _meal(session, TODAY, bread)
    _meal(session, NEXT_WEEK, bread)
    _generate(client, NEXT_WEEK)
    _meal(session, TODAY + timedelta(days=1), bread)
    _generate(client, THIS_WEEK)
    assert _qtys(client) == [400]
    _generate(client, NEXT_WEEK)
    assert _qtys(client) == [600]


def test_groceries_checked_off_without_stocking_come_back_for_a_later_week(client, session: Session, flour: int):
    # Held (guess 5 in the plan): a checked line does not say when it was bought.
    bread = _recipe(session, (flour, 200, "g"))
    _meal(session, TODAY, bread)
    _meal(session, NEXT_WEEK, bread)
    line_id = _generate(client, THIS_WEEK)["lines"][0]["id"]
    assert client.put(f"/grocery_item/{line_id}", json={"checked": True}).status_code == 200
    assert _generate(client, NEXT_WEEK)["reset"] == [line_id]
    assert _qtys(client) == [400]


def test_a_busy_database_asks_to_try_again(house):
    client, path = house
    with closing(sqlite3.connect(path, isolation_level=None)) as other:
        other.execute("BEGIN IMMEDIATE")
        response = client.post("/grocery_items/generate", params={"start_date": THIS_WEEK.isoformat()})
    assert response.status_code == 503
    assert response.json() == {"detail": "The app is busy saving another change. Please try again."}


def test_drift_between_unit_factors_never_buys_one_more_each_run(client, session: Session, flour: int):
    _product(session, flour, 3785.41, "mL", "Gallon")
    _meal(session, TODAY, _recipe(session, (flour, 4, "qt")))
    for _run in range(3):
        _generate(client, THIS_WEEK)
        assert _qtys(client) == [1]
    # Nor does it keep one too many.
    session.exec(select(GroceryListItem)).one().qty = 2
    session.commit()
    _generate(client, THIS_WEEK)
    assert _qtys(client) == [1]


def test_a_new_line_never_takes_the_number_of_one_taken_off(client, session: Session, flour: int):
    meal = _meal(session, TODAY, _recipe(session, (flour, 200, "g")))
    gone = _generate(client, THIS_WEEK)["lines"][0]["id"]
    _clear(client, meal)
    _generate(client, THIS_WEEK)
    milk = _add(session, Ingredient(name="milk"))
    added = client.post("/grocery_item", json={"ingredient_id": milk, "qty": 1, "unit": "L"}).json()
    assert added["id"] > gone
    # A phone that still shows the flour cannot check off or delete the milk.
    assert client.put(f"/grocery_item/{gone}", json={"checked": True}).status_code == 404
    assert client.delete(f"/grocery_item/{gone}").status_code == 404


# --- a random household against an independent model ---------------------------

# Everything is in whole grams or counts, so the model below is exact integer arithmetic. It shares no
# code with the service: it works from the plan's rule and raw rows.
GRAMS = {"g": 1, "kg": 1000}
FLOUR, SUGAR, RICE, OATS = 1, 2, 3, 4  # no Product; one of 300 g; two (250 and 400 g); one of 300 g and cups
SIZES = {1: (SUGAR, 300), 2: (RICE, 250), 3: (RICE, 400), 4: (OATS, 300)}
WEEKS = [THIS_WEEK + timedelta(days=7 * offset) for offset in range(-1, 4)]


def _file_engine(path: Path):
    engine = create_engine(f"sqlite:///{path}", connect_args={"check_same_thread": False, "timeout": 1})
    enable_sqlite_foreign_keys(engine)
    return engine


@pytest.fixture
def house(tmp_path: Path) -> Iterator[tuple[TestClient, Path]]:
    """A client on a real file, each request on its own connection, as on the server."""
    path = tmp_path / "house.db"
    engine = _file_engine(path)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        for row in (
            RecipeKind(name="Dinner", color="#000000"),
            User(name="Ana"),
            User(name="Ben"),
            *(Ingredient(name=name) for name in ("flour", "sugar", "rice", "oats")),
        ):
            _add(session, row)
        for product_id, (ingredient_id, size) in SIZES.items():
            assert _product(session, ingredient_id, size, name=f"P{product_id}") == product_id

    def own_session() -> Iterator[Session]:
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = own_session
    yield TestClient(app), path
    app.dependency_overrides.pop(get_session, None)
    engine.dispose()


def _sql(path: Path, statement: str, *values: object) -> list[tuple]:
    with closing(sqlite3.connect(path)) as connection:
        rows = connection.execute(statement, values).fetchall()
        connection.commit()
    return rows


class _Model:
    """What the plan document says the list must be, from raw rows read before a generate."""

    def __init__(self, path: Path, week: date, today: date) -> None:
        self.lines = {
            row[0]: row[1:]
            for row in _sql(path, "SELECT id, product_id, ingredient_id, qty, unit, checked, source FROM grocerylistitem")
        }
        self.stock = _sql(path, "SELECT product_id, qty FROM pantryitem WHERE listed = 1")
        links = _sql(path, "SELECT recipe_id, ingredient_id, qty, unit FROM recipeingredientlink")
        slots = {
            (date.fromisoformat(day), meal, recipe)
            for day, meal, recipe in _sql(path, "SELECT date, mealOfDay, recipe_id FROM mealplan WHERE leftover = 0")
        }
        in_week = {slot for slot in slots if week <= slot[0] <= week + timedelta(days=6)}
        sunday = today - timedelta(days=(today.weekday() + 1) % 7)
        needed = in_week | {slot for slot in slots if today <= slot[0] < week}
        kept = in_week | {slot for slot in slots if slot[0] >= sunday}
        self.used = {ingredient for _d, _m, recipe in kept for r, ingredient, _q, _u in links if r == recipe}
        self.unclear = {line[1] for line in self.lines.values() if line[3] == "mL"}
        self.needed, self.kept = (self._sum(meals, links) for meals in (needed, kept))

    def _sum(self, slots: set, links: list[tuple]) -> dict[int, int]:
        totals = dict.fromkeys((FLOUR, SUGAR, RICE, OATS), 0)
        for _day, _meal_of_day, recipe in slots:
            for link_recipe, ingredient, qty, unit in links:
                if link_recipe != recipe or qty is None:
                    continue
                if unit in GRAMS:
                    totals[ingredient] += round(qty * GRAMS[unit])
                else:
                    self.unclear.add(ingredient)
        return totals

    @staticmethod
    def grams(line: tuple) -> tuple[int, float]:
        product_id, ingredient_id, qty, unit, *_ = line
        if product_id is not None:
            return SIZES[product_id][0], qty * SIZES[product_id][1]
        # Oats needed in cups only are listed in mL, which nothing here converts.
        return ingredient_id, qty * GRAMS.get(unit, 0)

    def of(self, ingredient: int, *, own: bool) -> dict[int, tuple]:
        return {
            line_id: line
            for line_id, line in self.lines.items()
            if self.grams(line)[0] == ingredient and not line[4] and (line[5] == "generated") == own
        }

    def fixed(self, ingredient: int) -> float:
        stock = sum(qty * SIZES[product][1] for product, qty in self.stock if SIZES[product][0] == ingredient)
        return stock + sum(self.grams(line)[1] for line in self.of(ingredient, own=False).values())


def _check_generate(client: TestClient, path: Path, week: date, today: date) -> None:
    model = _Model(path, week, today)
    body = _generate(client, week)
    after = _Model(path, week, today)
    raised = {line["id"] for line in body["lines"]}

    # Nothing of the user's changed, but for a checked line put back on the list.
    for line_id, line in model.lines.items():
        if line[5] == "manual" and not line[4] or line[4] and line_id not in raised:
            assert after.lines[line_id] == line
    # Every change is told, and nothing else is.
    assert {line["id"] for line in body["removed"]} == model.lines.keys() - after.lines.keys()
    assert {(entry["line"]["id"], entry["previousQty"], entry["line"]["qty"]) for entry in body["lowered"]} == {
        (line_id, line[2], after.lines[line_id][2])
        for line_id, line in model.lines.items()
        if line_id in after.lines and line_id not in raised and after.lines[line_id][2] != line[2]
    }
    assert {line["id"] for line in body["notNeeded"]} == {
        line_id
        for line_id, line in model.lines.items()
        if line[5] == "manual" and not line[4] and model.grams(line)[0] not in model.used
    }

    conflicts = {model.grams(model.lines[entry["grocery_item_id"]])[0] for entry in body["manualConflicts"]}
    for ingredient in (FLOUR, SUGAR, RICE, OATS):
        fixed = model.fixed(ingredient)
        own = after.of(ingredient, own=True)
        before_total = fixed + sum(model.grams(line)[1] for line in model.of(ingredient, own=True).values())
        total = fixed + sum(model.grams(line)[1] for line in own.values())
        needed, kept = model.needed[ingredient], model.kept[ingredient]
        assert total >= needed or ingredient in conflicts
        # What was on the list for any planned meal is still there.
        assert total >= min(before_total, kept)
        if ingredient in model.unclear:
            assert total >= before_total
            continue
        steps = [SIZES[line[0]][1] if line[0] is not None else 0.01 for line in own.values()]
        if total > before_total:
            assert total - max(steps) < needed
        # No line could give up one more container, or 0.01 g.
        assert total <= kept or all(total - step < kept - 1e-6 for step in steps)
        if ingredient in (FLOUR, SUGAR) and ingredient not in conflicts and len(own) <= 1:
            only_target = all((line[0] is None) == (ingredient == FLOUR) for line in model.of(ingredient, own=True).values())
            if only_target:
                size = 1 if ingredient == FLOUR else 300
                want = needed if before_total < needed else min(before_total, kept)
                assert total - fixed == pytest.approx(max(0, math.ceil((want - fixed) / size - 1e-9) * size))

    again = _generate(client, week)
    assert (again["lines"], again["lowered"], again["removed"]) == ([], [], [])
    assert _Model(path, week, today).lines == after.lines


def _random_step(rng: random.Random, client: TestClient, path: Path) -> None:
    def one(statement: str) -> object | None:
        rows = _sql(path, statement)
        return rng.choice(rows)[0] if rows else None

    action = rng.choice(["meal", "meal", "meal", "clear", "recipe", "add", "edit", "check", "delete", "stock"])
    ingredient = rng.choice([FLOUR, SUGAR, RICE, OATS])
    line_id = one("SELECT id FROM grocerylistitem")
    if action == "meal":
        day = THIS_WEEK + timedelta(days=rng.randrange(-7, 28))
        meal = {"date": day.isoformat(), "mealOfDay": rng.choice(["Lunch", "Dinner"]), "recipe_id": rng.randint(1, 5)}
        for user_id in rng.choice([[1], [1, 2]]):
            body = {**meal, "user_id": user_id, "leftover": rng.random() < 0.15}
            assert client.post("/meal_plan", json=body).status_code == 200
    elif action == "clear" and (meal_id := one("SELECT id FROM mealplan")) is not None:
        _clear(client, meal_id)  # type: ignore[arg-type]
    elif action == "recipe":
        unit = "cup" if ingredient == OATS and rng.random() < 0.3 else rng.choice(["g", "kg"])
        qty = None if rng.random() < 0.1 else rng.choice([1, 2]) if unit == "kg" else rng.randrange(10, 900)
        link_id = one("SELECT id FROM recipeingredientlink")
        _sql(path, "UPDATE recipeingredientlink SET ingredient_id=?, qty=?, unit=? WHERE id=?", ingredient, qty, unit, link_id)
    elif action == "add":
        products = [product for product, (owner, _size) in SIZES.items() if owner == ingredient]
        body = {"ingredient_id": ingredient, "qty": rng.randrange(1, 600), "unit": "g"}
        if products and rng.random() < 0.6:
            body = {"product_id": rng.choice(products), "qty": rng.randint(1, 4)}
        assert client.post("/grocery_item", json=body).status_code == 200
    elif action == "edit" and line_id is not None:
        assert client.put(f"/grocery_item/{line_id}", json={"qty": rng.randint(1, 5)}).status_code == 200
    elif action == "check" and line_id is not None:
        assert client.put(f"/grocery_item/{line_id}", json={"checked": rng.random() < 0.7}).status_code == 200
    elif action == "delete" and line_id is not None:
        assert client.delete(f"/grocery_item/{line_id}").status_code == 200
    elif action == "stock" and (row := one("SELECT id FROM pantryitem")) is not None:
        _sql(path, "UPDATE pantryitem SET qty=?, listed=? WHERE id=?", rng.randint(0, 3), rng.random() < 0.8, row)


def _seed_recipes(rng: random.Random, path: Path) -> None:
    for recipe_id in range(1, 6):
        _sql(path, "INSERT INTO recipe (id, title, recipe_kind_id) VALUES (?, ?, 1)", recipe_id, f"R{recipe_id}")
        for order in range(3):
            _sql(
                path,
                'INSERT INTO recipeingredientlink (recipe_id, ingredient_id, "order", qty, unit) VALUES (?, ?, ?, ?, ?)',
                recipe_id, rng.randint(1, 4), order, rng.randrange(10, 900), "g",
            )


@pytest.mark.parametrize("seed", range(6))
def test_random_household_matches_the_model(house, monkeypatch: pytest.MonkeyPatch, seed: int):
    client, path = house
    rng = random.Random(seed)
    _seed_recipes(rng, path)
    today = TODAY
    monkeypatch.setattr("routers.grocery_items._today", lambda: today)
    for _step in range(45):
        for _action in range(rng.randint(0, 4)):
            _random_step(rng, client, path)
        if rng.random() < 0.05:
            today += timedelta(days=rng.randint(1, 4))
        _check_generate(client, path, rng.choice(WEEKS), today)


# --- two devices at once -------------------------------------------------------


def _outcome(client: TestClient, path: Path, statuses: list[int]) -> tuple:
    """The answers and everything stored, but for the numbers of rows."""
    lines = _sql(path, "SELECT product_id, ingredient_id, qty, unit, checked, source FROM grocerylistitem")
    stock = _sql(path, "SELECT product_id, qty, listed FROM pantryitem")
    return (statuses, sorted(lines, key=repr), sorted(stock, key=repr))


def test_two_devices_at_once_end_as_one_after_the_other(house, tmp_path: Path):
    """Each pair of requests runs at the same moment; the result must be that of one of the two orders."""
    client, path = house
    rng = random.Random(55)
    _seed_recipes(rng, path)
    snapshot = tmp_path / "snapshot.db"

    def copy(source: Path, target: Path) -> None:
        with closing(sqlite3.connect(source)) as origin, closing(sqlite3.connect(target)) as copied:
            origin.backup(copied)

    def request() -> tuple[str, str, dict | None]:
        rows = _sql(path, "SELECT id FROM grocerylistitem WHERE checked = 0")
        kind = rng.choice(["check", "edit", "delete", "add", "generate"]) if rows else "generate"
        url = f"/grocery_item/{rng.choice(rows)[0]}" if rows else ""
        if kind == "check":
            return "PUT", url, {"checked": True}
        if kind == "edit":
            return "PUT", url, {"qty": rng.randint(1, 9)}
        if kind == "delete":
            return "DELETE", url, None
        if kind == "add":
            return "POST", "/grocery_item", {"ingredient_id": rng.randint(1, 4), "qty": 7, "unit": "g"}
        return "POST", f"/grocery_items/generate?take_off=true&start_date={rng.choice(WEEKS)}", None

    def send(call: tuple[str, str, dict | None]) -> int:
        method, url, body = call
        return client.request(method, url, json=body).status_code

    met = 0
    for _round in range(40):
        for _action in range(3):
            _random_step(rng, client, path)
        # Two of three rounds start from a list that a generate will change.
        if rng.random() < 0.6:
            _sql(path, "UPDATE grocerylistitem SET source='generated', checked=0, qty=qty+3")
        calls = [("POST", f"/grocery_items/generate?take_off=true&start_date={rng.choice(WEEKS)}", None), request()]
        copy(path, snapshot)
        serial = []
        for order in ([0, 1], [1, 0]):
            statuses = [0, 0]
            for index in order:
                statuses[index] = send(calls[index])
            serial.append(_outcome(client, path, statuses))
            copy(snapshot, path)

        gate = threading.Barrier(2)
        statuses = [0, 0]

        def run(index: int) -> None:
            gate.wait()
            statuses[index] = send(calls[index])

        threads = [threading.Thread(target=run, args=(index,)) for index in (0, 1)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        assert _outcome(client, path, statuses) in serial, calls
        assert set(statuses) <= {200, 404}
        met += serial[0] != serial[1]
    assert met > 5  # the order mattered often enough for the test to mean something
