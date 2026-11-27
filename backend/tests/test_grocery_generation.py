"""Pure-function tests for services/grocery_generation.py.

No client/session fixture needed — matches test_units.py's fixture-free style.
"""

import random
from datetime import date

from enums import grocerySourceEnum
from services.grocery_generation import (
    Amount,
    IngredientInfo,
    ListLine,
    MealSlot,
    NeedLine,
    ProductInfo,
    StockRow,
    UnresolvedAmount,
    availability_from,
    collate_needs,
    shortfall,
)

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


# --- shortfall ---------------------------------------------------------------

_PLAIN = IngredientInfo(id=1, density=None, massUnit=None, volumeUnit=None)
_EGG = IngredientInfo(id=2, density=50.0, massUnit="g", volumeUnit="ea")


def test_shortfall_capability_example() -> None:
    result = shortfall(
        [Amount(qty=50, unit="fl oz")], [Amount(qty=12, unit="fl oz")], "fl oz", _PLAIN
    )

    assert result.amount == 38
    assert result.unresolved == []


def test_shortfall_converts_mass_to_each_through_per_each_density() -> None:
    result = shortfall([Amount(qty=100, unit="g")], [], "ea", _EGG)

    assert result.amount == 2
    assert result.unresolved == []


def test_shortfall_need_in_x_converts_as_each() -> None:
    result = shortfall([Amount(qty=3, unit="x")], [Amount(qty=1, unit="ea")], "ea", _EGG)

    assert result.amount == 2
    assert result.unresolved == []


def test_shortfall_mass_vs_x_without_density_is_unresolved() -> None:
    need = Amount(qty=100, unit="g", recipe_id=7)

    result = shortfall([need], [], "ea", _PLAIN)

    assert result.amount == 0
    assert result.unresolved == [
        UnresolvedAmount(
            amount=need, reason="Cross-family conversion requires ingredient density"
        )
    ]


def test_shortfall_need_without_unit_is_unresolved() -> None:
    need = Amount(qty=2, unit=None, recipe_id=3)

    result = shortfall([need, Amount(qty=1, unit="cup")], [], "cup", _PLAIN)

    assert result.amount == 1
    assert result.unresolved == [UnresolvedAmount(amount=need, reason="No unit")]


def test_shortfall_available_above_need_is_zero_not_negative() -> None:
    result = shortfall([Amount(qty=1, unit="cup")], [Amount(qty=3, unit="cup")], "cup", _PLAIN)

    assert result.amount == 0


def test_shortfall_rounds_conversion_drift_away() -> None:
    result = shortfall([Amount(qty=4, unit="qt")], [Amount(qty=1, unit="gal")], "gal", _PLAIN)

    assert result.amount == 0


def test_shortfall_rounds_to_four_decimals() -> None:
    result = shortfall([Amount(qty=0.3, unit="cup")], [Amount(qty=0.1, unit="cup")], "cup", _PLAIN)

    assert result.amount == 0.2


def test_shortfall_leaves_out_unconvertible_available_and_lists_it() -> None:
    unconvertible = Amount(qty=24, unit="fl oz")

    result = shortfall(
        [Amount(qty=100, unit="g")],
        [unconvertible, Amount(qty=30, unit="g")],
        "g",
        _PLAIN,
    )

    assert result.amount == 70
    assert result.unresolved == [
        UnresolvedAmount(
            amount=unconvertible,
            reason="Cross-family conversion requires ingredient density",
        )
    ]


def test_shortfall_lists_unresolved_needs_before_unresolved_available() -> None:
    bad_need = Amount(qty=1, unit="box", recipe_id=1)
    bad_available = Amount(qty=1, unit=None)

    result = shortfall([bad_need], [bad_available], "g", _PLAIN)

    assert result.amount == 0
    assert result.unresolved == [
        UnresolvedAmount(
            amount=bad_need, reason="'box' is not a recognized mass, volume or count unit"
        ),
        UnresolvedAmount(amount=bad_available, reason="No unit"),
    ]


def test_shortfall_with_no_inputs_is_zero() -> None:
    result = shortfall([], [], "g", _PLAIN)

    assert result.amount == 0
    assert result.unresolved == []


# --- availability_from -------------------------------------------------------

_CARTON = ProductInfo(
    id=5, ingredient_id=2, containerSize=12, containerUnit="ea", lastStocked=None
)
_SIX_PACK = ProductInfo(
    id=6, ingredient_id=2, containerSize=6, containerUnit="ea", lastStocked=None
)
_OTHER_PRODUCT = ProductInfo(
    id=7, ingredient_id=3, containerSize=1, containerUnit="cup", lastStocked=None
)


def _line(
    line_id: int,
    *,
    product_id: int | None = None,
    ingredient_id: int | None = None,
    qty: float = 1.0,
    unit: str | None = None,
    checked: bool = False,
    source: grocerySourceEnum = grocerySourceEnum.GENERATED,
) -> ListLine:
    return ListLine(
        id=line_id,
        product_id=product_id,
        ingredient_id=ingredient_id,
        qty=qty,
        unit=unit,
        checked=checked,
        source=source,
    )


def test_availability_from_pantry_row_counts_qty_times_container_size() -> None:
    result = availability_from([_CARTON], [StockRow(product_id=5, qty=0.5)], [], 2)

    assert result == [Amount(qty=6, unit="ea")]


def test_availability_from_counts_unchecked_product_lines_of_any_product() -> None:
    lines = [
        _line(1, product_id=5, qty=1),
        _line(2, product_id=6, qty=2, source=grocerySourceEnum.MANUAL),
    ]

    result = availability_from([_CARTON, _SIX_PACK], [], lines, 2)

    assert result == [Amount(qty=12, unit="ea"), Amount(qty=12, unit="ea")]


def test_availability_from_counts_unchecked_ingredient_line_in_its_unit() -> None:
    result = availability_from([], [], [_line(1, ingredient_id=2, qty=3, unit="x")], 2)

    assert result == [Amount(qty=3, unit="x")]


def test_availability_from_excludes_checked_lines_and_other_ingredients() -> None:
    stock = [StockRow(product_id=7, qty=4)]
    lines = [
        _line(1, product_id=5, qty=1, checked=True),
        _line(2, ingredient_id=2, qty=3, unit="ea", checked=True),
        _line(3, product_id=7, qty=1),
        _line(4, ingredient_id=3, qty=1, unit="cup"),
    ]

    result = availability_from([_CARTON, _OTHER_PRODUCT], stock, lines, 2)

    assert result == []


def test_availability_from_is_independent_of_input_order() -> None:
    products = [_CARTON, _SIX_PACK, _OTHER_PRODUCT]
    stock = [
        StockRow(product_id=6, qty=1),
        StockRow(product_id=5, qty=2),
        StockRow(product_id=5, qty=0.5),
        StockRow(product_id=7, qty=1),
    ]
    lines = [
        _line(9, ingredient_id=2, qty=4, unit="ea"),
        _line(3, product_id=6, qty=1),
        _line(4, product_id=5, qty=3),
    ]
    expected = [
        Amount(qty=6, unit="ea"),
        Amount(qty=24, unit="ea"),
        Amount(qty=6, unit="ea"),
        Amount(qty=6, unit="ea"),
        Amount(qty=36, unit="ea"),
        Amount(qty=4, unit="ea"),
    ]
    shuffler = random.Random(12)

    for _attempt in range(5):
        shuffler.shuffle(products)
        shuffler.shuffle(stock)
        shuffler.shuffle(lines)
        assert availability_from(products, stock, lines, 2) == expected
