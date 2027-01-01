from datetime import date, timedelta

import pytest
from sqlalchemy import event
from sqlmodel import Session, select

from enums import grocerySourceEnum
from models.grocery_list_item import GroceryListItem
from models.ingredient import Ingredient
from models.meal_plan import MealPlan
from models.pantry import PantryItem
from models.pantry_restock import PantryRestock
from models.product import Product
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_kind import RecipeKind
from models.user import User

# A fixed Sunday: the planner's week start (the backend does not enforce it).
WEEK = date(2026, 11, 22)
STOCKED = date(2026, 11, 1)

_NOTHING_TO_DO = {
    "lines": [],
    "lowered": [],
    "removed": [],
    "notNeeded": [],
    "coversFrom": "2026-11-22",
    "coversTo": "2026-11-28",
    "manualConflicts": [],
    "unresolved": [],
    "sufficient": True,
    "reset": [],
}


def _seed_kind(session: Session) -> int:
    kind = RecipeKind(name="Dinner", color="#000000")
    session.add(kind)
    session.commit()
    session.refresh(kind)
    assert kind.id is not None
    return kind.id


def _seed_user(session: Session, name: str) -> int:
    user = User(name=name)
    session.add(user)
    session.commit()
    session.refresh(user)
    assert user.id is not None
    return user.id


def _seed_ingredient(
    session: Session,
    name: str,
    density: float | None = None,
    massUnit: str | None = None,
    volumeUnit: str | None = None,
) -> int:
    ingredient = Ingredient(name=name, density=density, massUnit=massUnit, volumeUnit=volumeUnit)
    session.add(ingredient)
    session.commit()
    session.refresh(ingredient)
    assert ingredient.id is not None
    return ingredient.id


def _seed_recipe(session: Session, title: str, links: list[tuple[int, float | None, str | None]]) -> int:
    kind = session.exec(select(RecipeKind)).first()
    kind_id = kind.id if kind is not None else _seed_kind(session)
    recipe = Recipe(title=title, recipe_kind_id=kind_id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)
    assert recipe.id is not None
    for order, (ingredient_id, qty, unit) in enumerate(links):
        session.add(
            RecipeIngredientLink(recipe_id=recipe.id, ingredient_id=ingredient_id, order=order, qty=qty, unit=unit)
        )
    session.commit()
    return recipe.id


def _seed_meal(
    session: Session,
    day: date,
    mealOfDay: str,
    recipe_id: int,
    user_id: int,
    leftover: bool = False,
) -> int:
    meal = MealPlan(date=day, mealOfDay=mealOfDay, recipe_id=recipe_id, user_id=user_id, leftover=leftover)
    session.add(meal)
    session.commit()
    session.refresh(meal)
    assert meal.id is not None
    return meal.id


def _seed_product(session: Session, name: str, ingredient_id: int, containerSize: float, containerUnit: str) -> int:
    product = Product(name=name, ingredient_id=ingredient_id, containerSize=containerSize, containerUnit=containerUnit)
    session.add(product)
    session.commit()
    session.refresh(product)
    assert product.id is not None
    return product.id


def _seed_pantry(session: Session, product_id: int, qty: float, lastStocked: date, listed: bool = True) -> int:
    item = PantryItem(product_id=product_id, qty=qty, lastStocked=lastStocked, listed=listed)
    session.add(item)
    session.commit()
    session.refresh(item)
    assert item.id is not None
    return item.id


def _seed_line(session: Session, **fields: object) -> int:
    line = GroceryListItem(**fields)
    session.add(line)
    session.commit()
    session.refresh(line)
    assert line.id is not None
    return line.id


def _generate(client, start_date: date = WEEK) -> dict:
    response = client.post("/grocery_items/generate", params={"start_date": start_date.isoformat()})
    assert response.status_code == 200, response.text
    return response.json()


def _list(client) -> list[dict]:
    response = client.get("/grocery_items/", params={"include_checked": True})
    assert response.status_code == 200
    return response.json()


def _seed_week(session: Session, links: list[tuple[int, float | None, str | None]], title: str = "Dinner") -> int:
    """One recipe planned for one user's Sunday dinner; returns the recipe id."""
    recipe_id = _seed_recipe(session, title, links)
    user_id = _seed_user(session, f"user-{title}")
    _seed_meal(session, WEEK, "Dinner", recipe_id, user_id)
    return recipe_id


def _seed_sauce(session: Session, need: float = 50) -> tuple[int, int]:
    """A 50 fl oz sauce need against a 24-fl oz Product; returns (ingredient_id, product_id)."""
    sauce = _seed_ingredient(session, "sauce")
    product_id = _seed_product(session, "Ragu", sauce, 24, "fl oz")
    _seed_week(session, [(sauce, need, "fl oz")])
    return sauce, product_id


def test_capability_example_writes_rounded_up_product_line(client, session: Session):
    _, product_id = _seed_sauce(session)
    _seed_pantry(session, product_id, 0.5, STOCKED)
    body = _generate(client)
    assert len(body["lines"]) == 1
    line = body["lines"][0]
    assert line["product_id"] == product_id
    assert line["ingredient_id"] is None
    assert line["qty"] == 2
    assert line["unit"] is None
    assert line["source"] == "generated"
    assert line["checked"] is False
    assert line["product"]["id"] == product_id
    assert body["manualConflicts"] == []
    assert body["unresolved"] == []
    assert body["sufficient"] is False
    assert body["reset"] == []


@pytest.mark.parametrize(
    ("needs", "container_size", "pantry_qty", "expected_qty"),
    [
        pytest.param([3, 9], 12, None, 1, id="eggs-two-recipes-one-carton"),
        pytest.param([9], 12, 0.5, 1, id="eggs-nine-with-half-carton"),
        pytest.param([6], 12, 0.5, None, id="eggs-six-with-half-carton"),
        pytest.param([3], 1, None, 3, id="peppers-size-one"),
    ],
)
def test_each_unit_examples(
    client,
    session: Session,
    needs: list[float],
    container_size: float,
    pantry_qty: float | None,
    expected_qty: float | None,
):
    egg = _seed_ingredient(session, "egg")
    product_id = _seed_product(session, "Carton", egg, container_size, "ea")
    user_id = _seed_user(session, "Ana")
    for index, need in enumerate(needs):
        recipe_id = _seed_recipe(session, f"Recipe {index}", [(egg, need, "x")])
        _seed_meal(session, WEEK + timedelta(days=index), "Dinner", recipe_id, user_id)
    if pantry_qty is not None:
        _seed_pantry(session, product_id, pantry_qty, STOCKED)
    body = _generate(client)
    if expected_qty is None:
        assert body["lines"] == []
        assert body["sufficient"] is True
    else:
        assert [(line["product_id"], line["qty"]) for line in body["lines"]] == [(product_id, expected_qty)]


def test_conversion_through_density(client, session: Session):
    egg = _seed_ingredient(session, "egg", density=50, massUnit="g", volumeUnit="ea")
    product_id = _seed_product(session, "Carton", egg, 12, "ea")
    _seed_week(session, [(egg, 100, "g")])
    body = _generate(client)
    assert [(line["product_id"], line["qty"]) for line in body["lines"]] == [(product_id, 1)]
    assert body["unresolved"] == []


def test_shared_dinner_is_counted_once(client, session: Session):
    pepper = _seed_ingredient(session, "red bell pepper")
    product_id = _seed_product(session, "Pepper", pepper, 1, "ea")
    recipe_id = _seed_recipe(session, "Fajitas", [(pepper, 3, "x")])
    for name in ("Ana", "Ben", "Cy"):
        _seed_meal(session, WEEK, "Dinner", recipe_id, _seed_user(session, name))
    body = _generate(client)
    assert [(line["product_id"], line["qty"]) for line in body["lines"]] == [(product_id, 3)]


def test_separate_meals_count_each_recipe_once(client, session: Session):
    pepper = _seed_ingredient(session, "red bell pepper")
    product_id = _seed_product(session, "Pepper", pepper, 1, "ea")
    fajitas = _seed_recipe(session, "Fajitas", [(pepper, 3, "x")])
    soup = _seed_recipe(session, "Soup", [(pepper, 2, "x")])
    ana, ben, cy = (_seed_user(session, name) for name in ("Ana", "Ben", "Cy"))
    _seed_meal(session, WEEK, "Dinner", fajitas, ana)
    _seed_meal(session, WEEK, "Dinner", soup, ben)
    body = _generate(client)
    assert [(line["product_id"], line["qty"]) for line in body["lines"]] == [(product_id, 5)]
    # A second person on one of the two recipes adds nothing.
    _seed_meal(session, WEEK, "Dinner", soup, cy)
    assert _generate(client)["lines"] == []


def test_leftover_lunch_adds_nothing(client, session: Session):
    pepper = _seed_ingredient(session, "red bell pepper")
    product_id = _seed_product(session, "Pepper", pepper, 1, "ea")
    recipe_id = _seed_recipe(session, "Fajitas", [(pepper, 3, "x")])
    user_id = _seed_user(session, "Ana")
    _seed_meal(session, WEEK, "Dinner", recipe_id, user_id)
    _seed_meal(session, WEEK + timedelta(days=1), "Lunch", recipe_id, user_id, leftover=True)
    body = _generate(client)
    assert [(line["product_id"], line["qty"]) for line in body["lines"]] == [(product_id, 3)]


def test_to_taste_link_is_skipped(client, session: Session):
    salt = _seed_ingredient(session, "salt")
    _seed_week(session, [(salt, None, None)])
    body = _generate(client)
    assert body == _NOTHING_TO_DO


def test_zero_product_ingredient_writes_ingredient_line(client, session: Session):
    flour = _seed_ingredient(session, "flour")
    _seed_week(session, [(flour, 100, "g")])
    body = _generate(client)
    assert len(body["lines"]) == 1
    line = body["lines"][0]
    assert line["product_id"] is None
    assert line["ingredient_id"] == flour
    assert line["qty"] == 100
    assert line["unit"] == "g"
    assert line["source"] == "generated"
    assert line["ingredient"]["name"] == "flour"


def test_two_product_default_is_most_recently_stocked(client, session: Session):
    sauce = _seed_ingredient(session, "sauce")
    newer = _seed_product(session, "Ragu", sauce, 24, "fl oz")
    older = _seed_product(session, "Prego", sauce, 24, "fl oz")
    _seed_pantry(session, newer, 0, date(2026, 11, 10))
    _seed_pantry(session, older, 0, date(2026, 10, 1))
    _seed_week(session, [(sauce, 50, "fl oz")])
    body = _generate(client)
    assert [(line["product_id"], line["qty"]) for line in body["lines"]] == [(newer, 3)]


def test_regenerating_twice_adds_nothing(client, session: Session):
    _, product_id = _seed_sauce(session)
    _seed_pantry(session, product_id, 0.5, STOCKED)
    _generate(client)
    before = _list(client)
    body = _generate(client)
    assert body["lines"] == []
    assert body["sufficient"] is True
    assert _list(client) == before


def test_swapping_a_recipe_adds_only_its_shortfall(client, session: Session):
    sauce = _seed_ingredient(session, "sauce")
    sauce_product = _seed_product(session, "Ragu", sauce, 24, "fl oz")
    egg = _seed_ingredient(session, "egg")
    egg_product = _seed_product(session, "Carton", egg, 12, "ea")
    pasta = _seed_recipe(session, "Pasta", [(sauce, 24, "fl oz")])
    omelette = _seed_recipe(session, "Omelette", [(egg, 3, "x")])
    meal_id = _seed_meal(session, WEEK, "Dinner", pasta, _seed_user(session, "Ana"))
    first = _generate(client)
    assert [(line["product_id"], line["qty"]) for line in first["lines"]] == [(sauce_product, 1)]

    assert client.put(f"/meal_plan/{meal_id}", json={"recipe_id": omelette}).status_code == 200
    second = _generate(client)
    assert [(line["product_id"], line["qty"]) for line in second["lines"]] == [(egg_product, 1)]
    assert sorted((line["product_id"], line["qty"]) for line in _list(client)) == [
        (sauce_product, 1),
        (egg_product, 1),
    ]


def test_manual_line_below_need_is_unchanged_and_reported(client, session: Session):
    _, product_id = _seed_sauce(session)
    line_id = _seed_line(session, product_id=product_id, qty=1, source=grocerySourceEnum.MANUAL)
    before = _list(client)
    body = _generate(client)
    assert body["lines"] == []
    assert body["sufficient"] is False
    # 50 fl oz needed, 24 on the line: 26 short → 2 more containers.
    assert body["manualConflicts"] == [
        {
            "grocery_item_id": line_id,
            "product_id": product_id,
            "ingredient_id": None,
            "qty": 1,
            "neededQty": 3,
            "unit": None,
        }
    ]
    assert _list(client) == before


def test_manual_ingredient_line_conflict_fields(client, session: Session):
    flour = _seed_ingredient(session, "flour")
    _seed_week(session, [(flour, 300, "g")])
    line_id = _seed_line(session, ingredient_id=flour, qty=100, unit="g", source=grocerySourceEnum.MANUAL)
    body = _generate(client)
    assert body["manualConflicts"] == [
        {
            "grocery_item_id": line_id,
            "product_id": None,
            "ingredient_id": flour,
            "qty": 100,
            "neededQty": 300,
            "unit": "g",
        }
    ]


def test_lowered_generated_line_is_not_raised_back(client, session: Session):
    _, product_id = _seed_sauce(session)
    first = _generate(client)
    line_id = first["lines"][0]["id"]
    assert first["lines"][0]["qty"] == 3
    lowered = client.put(f"/grocery_item/{line_id}", json={"qty": 1})
    assert lowered.status_code == 200
    assert lowered.json()["source"] == "manual"
    body = _generate(client)
    assert body["lines"] == []
    assert [(line["product_id"], line["qty"], line["source"]) for line in _list(client)] == [
        (product_id, 1, "manual")
    ]
    assert body["manualConflicts"][0]["grocery_item_id"] == line_id


def test_manual_line_above_need_is_not_lowered(client, session: Session):
    _, product_id = _seed_sauce(session)
    _seed_line(session, product_id=product_id, qty=5, source=grocerySourceEnum.MANUAL)
    before = _list(client)
    body = _generate(client)
    assert body == _NOTHING_TO_DO
    assert _list(client) == before


@pytest.mark.parametrize("source", [grocerySourceEnum.MANUAL, grocerySourceEnum.GENERATED])
def test_checked_line_with_shortfall_is_reset(client, session: Session, source: grocerySourceEnum):
    _, product_id = _seed_sauce(session)
    line_id = _seed_line(session, product_id=product_id, qty=1, checked=True, source=source)
    body = _generate(client)
    assert body["reset"] == [line_id]
    assert len(body["lines"]) == 1
    line = body["lines"][0]
    assert line["id"] == line_id
    assert line["checked"] is False
    assert line["source"] == "generated"
    # A checked line counts nowhere, so the whole 50 fl oz is short: 3 containers.
    assert line["qty"] == 3


def test_checked_ingredient_line_reset_takes_target_unit(client, session: Session):
    flour = _seed_ingredient(session, "flour")
    _seed_week(session, [(flour, 2, "cup")])
    line_id = _seed_line(session, ingredient_id=flour, qty=5, unit="g", checked=True)
    body = _generate(client)
    assert body["reset"] == [line_id]
    line = body["lines"][0]
    assert line["unit"] == "mL"
    # 2 cup = 473.176… mL, rounded up to 2 decimals (DD-10).
    assert line["qty"] == 473.18
    assert line["source"] == "generated"
    assert line["checked"] is False


def test_checked_line_without_shortfall_stays_checked(client, session: Session):
    _, product_id = _seed_sauce(session)
    _seed_pantry(session, product_id, 3, STOCKED)
    _seed_line(session, product_id=product_id, qty=1, checked=True, source=grocerySourceEnum.GENERATED)
    before = _list(client)
    body = _generate(client)
    assert body["lines"] == []
    assert body["reset"] == []
    assert _list(client) == before
    assert before[0]["checked"] is True


def test_meals_outside_the_week_are_ignored(client, session: Session):
    sauce = _seed_ingredient(session, "sauce")
    _seed_product(session, "Ragu", sauce, 24, "fl oz")
    recipe_id = _seed_recipe(session, "Pasta", [(sauce, 50, "fl oz")])
    user_id = _seed_user(session, "Ana")
    _seed_meal(session, WEEK - timedelta(days=1), "Dinner", recipe_id, user_id)
    _seed_meal(session, WEEK + timedelta(days=7), "Dinner", recipe_id, user_id)
    body = _generate(client)
    assert body == _NOTHING_TO_DO


def test_unconvertible_need_is_reported(client, session: Session):
    sauce = _seed_ingredient(session, "sauce")
    product_id = _seed_product(session, "Ragu", sauce, 24, "fl oz")
    recipe_id = _seed_week(session, [(sauce, 1, "cup"), (sauce, 100, "g")])
    body = _generate(client)
    assert [(line["product_id"], line["qty"]) for line in body["lines"]] == [(product_id, 1)]
    assert body["sufficient"] is False
    assert body["unresolved"] == [
        {
            "ingredient_id": sauce,
            "recipe_id": recipe_id,
            "qty": 100,
            "unit": "g",
            "reason": "Cross-family conversion requires ingredient density",
        }
    ]


def test_unconvertible_pantry_row_is_reported(client, session: Session):
    flour = _seed_ingredient(session, "flour")
    by_weight = _seed_product(session, "Flour bag", flour, 1000, "g")
    by_cup = _seed_product(session, "Flour cups", flour, 2, "cup")
    _seed_pantry(session, by_cup, 1.5, STOCKED)
    _seed_week(session, [(flour, 500, "g")])
    body = _generate(client)
    assert [(line["product_id"], line["qty"]) for line in body["lines"]] == [(by_weight, 1)]
    assert body["unresolved"] == [
        {
            "ingredient_id": flour,
            "recipe_id": None,
            "qty": 3,
            "unit": "cup",
            "reason": "Cross-family conversion requires ingredient density",
        }
    ]


def test_archived_pantry_row_is_not_stock_but_sets_default(client, session: Session):
    sauce = _seed_ingredient(session, "sauce")
    archived_product = _seed_product(session, "Ragu", sauce, 24, "fl oz")
    listed_product = _seed_product(session, "Prego", sauce, 24, "fl oz")
    _seed_pantry(session, archived_product, 10, date(2026, 11, 10), listed=False)
    _seed_pantry(session, listed_product, 0, date(2026, 10, 1))
    _seed_week(session, [(sauce, 50, "fl oz")])
    body = _generate(client)
    # The archived 10 containers would cover the need if they counted.
    assert [(line["product_id"], line["qty"]) for line in body["lines"]] == [(archived_product, 3)]


def test_empty_week(client):
    body = _generate(client)
    assert body == _NOTHING_TO_DO


@pytest.mark.parametrize("params", [{}, {"start_date": "not-a-date"}, {"start_date": "2026-13-40"}])
def test_missing_or_malformed_start_date_is_422(client, params: dict):
    response = client.post("/grocery_items/generate", params=params)
    assert response.status_code == 422


def _count_generate_selects(client, session: Session) -> tuple[int, dict]:
    # Empty the identity map so a lazy load would have to hit the database.
    session.expunge_all()
    executed_statements: list[str] = []

    def record_statement(_conn: object, _cursor: object, statement: str, *_rest: object) -> None:
        executed_statements.append(statement)

    engine = session.get_bind()
    event.listen(engine, "before_cursor_execute", record_statement)
    try:
        body = _generate(client)
    finally:
        event.remove(engine, "before_cursor_execute", record_statement)
    selects = [statement for statement in executed_statements if statement.lstrip().upper().startswith("SELECT")]
    return len(selects), body


def _seed_one_write_setup(session: Session) -> None:
    sauce = _seed_ingredient(session, "sauce")
    sauce_product = _seed_product(session, "Ragu", sauce, 24, "fl oz")
    oil = _seed_ingredient(session, "oil")
    oil_product = _seed_product(session, "Oil", oil, 24, "fl oz")
    _seed_pantry(session, sauce_product, 0, STOCKED)
    # An unchecked line that already covers the oil need: loaded, never written.
    _seed_line(session, product_id=oil_product, qty=10, source=grocerySourceEnum.GENERATED)
    _seed_week(session, [(sauce, 50, "fl oz"), (oil, 24, "fl oz")])


def _seed_three_write_setup(session: Session) -> tuple[int, int]:
    sauce = _seed_ingredient(session, "sauce")
    sauce_product = _seed_product(session, "Ragu", sauce, 24, "fl oz")
    oil = _seed_ingredient(session, "oil")
    oil_product = _seed_product(session, "Oil", oil, 24, "fl oz")
    milk = _seed_ingredient(session, "milk")
    milk_product = _seed_product(session, "Milk", milk, 24, "fl oz")
    _seed_pantry(session, sauce_product, 0, STOCKED)
    raised = _seed_line(session, product_id=oil_product, qty=1, source=grocerySourceEnum.GENERATED)
    reset = _seed_line(session, product_id=milk_product, qty=1, checked=True, source=grocerySourceEnum.GENERATED)
    _seed_week(session, [(sauce, 50, "fl oz"), (oil, 72, "fl oz"), (milk, 24, "fl oz")])
    return raised, reset


def test_generate_select_count_is_independent_of_written_lines(client, session: Session):
    _seed_one_write_setup(session)
    one_write_selects, one_write_body = _count_generate_selects(client, session)
    assert len(one_write_body["lines"]) == 1

    # A fresh setup on an emptied database, so neither run sees the other's rows.
    for model in (GroceryListItem, PantryItem, MealPlan, RecipeIngredientLink, Recipe, Product, Ingredient, User):
        for row in session.exec(select(model)).all():
            session.delete(row)
        session.commit()
    raised, reset = _seed_three_write_setup(session)
    three_write_selects, three_write_body = _count_generate_selects(client, session)

    assert len(three_write_body["lines"]) == 3
    assert raised in [line["id"] for line in three_write_body["lines"]]
    assert three_write_body["reset"] == [reset]
    assert all(line["product_id"] is not None for line in three_write_body["lines"])
    assert three_write_selects == one_write_selects


def _patch_today(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("routers.grocery_items._today", lambda: date(2026, 12, 13))


def _check(client, line_id: int, checked: bool) -> None:
    response = client.put(f"/grocery_item/{line_id}", json={"checked": checked})
    assert response.status_code == 200, response.text


def test_checked_off_product_line_is_not_reset_after_restock(client, session: Session, monkeypatch):
    _patch_today(monkeypatch)
    _, product_id = _seed_sauce(session)
    body = _generate(client)
    assert [(line["product"]["id"], line["qty"]) for line in body["lines"]] == [(product_id, 3)]
    line_id = body["lines"][0]["id"]
    _check(client, line_id, True)
    # 3 listed containers (72 fl oz) now cover the 50 fl oz need.
    assert _generate(client)["reset"] == []
    assert [line["checked"] for line in _list(client)] == [True]


def test_recheck_after_reset_reverses_only_the_second_restock(client, session: Session, monkeypatch):
    _patch_today(monkeypatch)
    _, product_id = _seed_sauce(session)
    line_id = _seed_line(session, product_id=product_id, qty=1, source=grocerySourceEnum.MANUAL)

    def pantry_qtys() -> list[float]:
        session.expire_all()
        return [row.qty for row in session.exec(select(PantryItem).where(PantryItem.product_id == product_id)).all()]

    def records() -> list[PantryRestock]:
        session.expire_all()
        return list(session.exec(select(PantryRestock).where(PantryRestock.grocery_item_id == line_id)).all())

    _check(client, line_id, True)
    assert pantry_qtys() == [1]  # 24 fl oz: a shortfall remains
    body = _generate(client)
    assert body["reset"] == [line_id]
    assert body["lines"][0]["qty"] == 2
    _check(client, line_id, True)
    assert pantry_qtys() == [3]
    assert len(records()) == 1
    _check(client, line_id, False)
    assert pantry_qtys() == [1]
    assert records() == []
