"""Pure-function tests for services/grocery_generation.py.

No client/session fixture needed — matches test_units.py's fixture-free style.
"""

from datetime import date

from services.grocery_generation import MealSlot, NeedLine, collate_needs

_MONDAY = date(2026, 11, 23)
_TUESDAY = date(2026, 11, 24)


def _link(
    recipe_id: int,
    ingredient_id: int,
    order: int,
    qty: float | None = 1.0,
    unit: str | None = "cup",
) -> NeedLine:
    return NeedLine(
        recipe_id=recipe_id,
        ingredient_id=ingredient_id,
        order=order,
        qty=qty,
        unit=unit,
    )


def _slot(
    meal_date: date,
    recipe_id: int,
    meal_of_day: str = "Dinner",
    leftover: bool = False,
) -> MealSlot:
    return MealSlot(
        date=meal_date, mealOfDay=meal_of_day, recipe_id=recipe_id, leftover=leftover
    )


def test_collate_needs_shared_dinner_counts_once() -> None:
    links = [_link(1, 10, 0), _link(1, 11, 1)]
    meals = [_slot(_MONDAY, 1), _slot(_MONDAY, 1), _slot(_MONDAY, 1)]

    assert collate_needs(meals, links) == links


def test_collate_needs_same_recipe_on_two_days_counts_twice() -> None:
    links = [_link(1, 10, 0)]
    meals = [_slot(_MONDAY, 1), _slot(_TUESDAY, 1)]

    assert collate_needs(meals, links) == [links[0], links[0]]


def test_collate_needs_same_day_lunch_and_dinner_counts_twice() -> None:
    links = [_link(1, 10, 0)]
    meals = [_slot(_MONDAY, 1, "Lunch"), _slot(_MONDAY, 1, "Dinner")]

    assert collate_needs(meals, links) == [links[0], links[0]]


def test_collate_needs_leftover_slot_adds_nothing() -> None:
    links = [_link(1, 10, 0)]
    meals = [_slot(_MONDAY, 1, leftover=True)]

    assert collate_needs(meals, links) == []


def test_collate_needs_leftover_slot_does_not_suppress_fresh_slot() -> None:
    links = [_link(1, 10, 0)]
    meals = [_slot(_MONDAY, 1, leftover=True), _slot(_MONDAY, 1)]

    assert collate_needs(meals, links) == links


def test_collate_needs_skips_link_without_qty() -> None:
    to_taste = _link(1, 11, 1, qty=None, unit=None)
    links = [_link(1, 10, 0), to_taste]
    meals = [_slot(_MONDAY, 1)]

    assert collate_needs(meals, links) == [links[0]]


def test_collate_needs_orders_by_date_meal_recipe_order() -> None:
    recipe_two_first = _link(2, 20, 0)
    recipe_two_second = _link(2, 21, 1)
    recipe_one = _link(1, 10, 0)
    recipe_three = _link(3, 30, 0)
    links = [recipe_two_second, recipe_three, recipe_one, recipe_two_first]
    meals = [
        _slot(_TUESDAY, 3, "Breakfast"),
        _slot(_MONDAY, 2, "Dinner"),
        _slot(_MONDAY, 1, "Dinner"),
    ]

    assert collate_needs(meals, links) == [
        recipe_one,
        recipe_two_first,
        recipe_two_second,
        recipe_three,
    ]


def test_collate_needs_orders_same_day_by_meal_of_day_before_recipe() -> None:
    # mealOfDay is a free string, so the key sorts it alphabetically
    # (Breakfast < Dinner < Lunch), ahead of recipe_id.
    lunch_link = _link(1, 10, 0)
    dinner_link = _link(2, 20, 0)
    meals = [_slot(_MONDAY, 1, "Lunch"), _slot(_MONDAY, 2, "Dinner")]

    assert collate_needs(meals, [lunch_link, dinner_link]) == [
        dinner_link,
        lunch_link,
    ]


def test_collate_needs_recipe_without_links_yields_nothing() -> None:
    links = [_link(1, 10, 0)]
    meals = [_slot(_MONDAY, 2)]

    assert collate_needs(meals, links) == []


def test_collate_needs_empty_inputs() -> None:
    assert collate_needs([], []) == []
