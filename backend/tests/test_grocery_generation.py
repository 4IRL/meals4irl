"""Pure-function tests for services/grocery_generation.py.

No client/session fixture needed — matches test_units.py's fixture-free style.
"""

import random
from datetime import date

import pytest

from enums import grocerySourceEnum
from models.grocery_list_item import GroceryManualConflict, GroceryUnresolved
from services.grocery_generation import (
    Amount,
    GenerationPlan,
    IngredientInfo,
    LineWrite,
    ListLine,
    MealSlot,
    NeedLine,
    ProductInfo,
    StockRow,
    UnresolvedAmount,
    availability_from,
    collate_needs,
    plan_generation,
    rank_products,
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


# --- rank_products -----------------------------------------------------------


def _product(
    product_id: int,
    *,
    ingredient_id: int = 1,
    size: float = 1.0,
    unit: str = "ea",
    last_stocked: date | None = None,
) -> ProductInfo:
    return ProductInfo(
        id=product_id,
        ingredient_id=ingredient_id,
        containerSize=size,
        containerUnit=unit,
        lastStocked=last_stocked,
    )


def test_rank_products_stocked_first_by_date_then_never_stocked_by_id() -> None:
    old = _product(1, last_stocked=date(2026, 1, 1))
    new = _product(2, last_stocked=date(2026, 6, 1))
    never_low = _product(3)
    never_high = _product(4)

    ranked = rank_products([never_low, old, never_high, new])

    assert [product.id for product in ranked] == [2, 1, 4, 3]


def test_rank_products_most_recently_stocked_beats_higher_id() -> None:
    recent = _product(1, last_stocked=date(2026, 11, 1))
    higher_id = _product(9, last_stocked=date(2026, 10, 1))

    assert rank_products([higher_id, recent])[0] == recent


def test_rank_products_equal_last_stocked_ties_break_by_id_desc() -> None:
    low = _product(1, last_stocked=date(2026, 11, 1))
    high = _product(2, last_stocked=date(2026, 11, 1))

    assert rank_products([low, high]) == [high, low]


def test_rank_products_empty() -> None:
    assert rank_products([]) == []


# --- plan_generation ---------------------------------------------------------


def _plan(
    links: list[NeedLine],
    *,
    meals: list[MealSlot] | None = None,
    ingredients: dict[int, IngredientInfo] | None = None,
    products: list[ProductInfo] | None = None,
    stock: list[StockRow] | None = None,
    lines: list[ListLine] | None = None,
) -> GenerationPlan:
    if meals is None:
        recipe_ids = sorted({link.recipe_id for link in links})
        meals = [_slot(_MONDAY, recipe_id) for recipe_id in recipe_ids]
    if ingredients is None:
        ingredients = {
            ingredient_id: IngredientInfo(
                id=ingredient_id, density=None, massUnit=None, volumeUnit=None
            )
            for ingredient_id in {link.ingredient_id for link in links}
        }
    return plan_generation(
        meals, links, ingredients, products or [], stock or [], lines or []
    )


def _create_product(product_id: int, qty: float) -> LineWrite:
    return LineWrite(
        kind="create", line_id=None, product_id=product_id, ingredient_id=None, qty=qty, unit=None
    )


def _create_ingredient(ingredient_id: int, qty: float, unit: str) -> LineWrite:
    return LineWrite(
        kind="create",
        line_id=None,
        product_id=None,
        ingredient_id=ingredient_id,
        qty=qty,
        unit=unit,
    )


def test_plan_capability_example() -> None:
    plan = _plan(
        [_link(1, 1, 0, 50, "fl oz")],
        products=[_product(5, size=24, unit="fl oz")],
        stock=[StockRow(product_id=5, qty=0.5)],
    )

    assert plan.writes == [_create_product(5, 2)]
    assert plan.sufficient is False


def test_plan_eggs_across_two_recipes_need_one_carton() -> None:
    links = [_link(1, 1, 0, 3, "x"), _link(2, 1, 0, 9, "x")]

    plan = _plan(links, products=[_product(5, size=12, unit="ea")])

    assert plan.writes == [_create_product(5, 1)]


def test_plan_eggs_half_carton_in_pantry() -> None:
    carton = _product(5, size=12, unit="ea")
    half = [StockRow(product_id=5, qty=0.5)]

    nine = _plan([_link(1, 1, 0, 9, "x")], products=[carton], stock=half)
    six = _plan([_link(1, 1, 0, 6, "x")], products=[carton], stock=half)

    assert nine.writes == [_create_product(5, 1)]
    assert six.writes == []
    assert six.sufficient is True


def test_plan_peppers_with_size_one_product() -> None:
    plan = _plan([_link(1, 1, 0, 3, "x")], products=[_product(5, size=1, unit="ea")])

    assert plan.writes == [_create_product(5, 3)]


def test_plan_no_product_gram_need_creates_ingredient_line_in_grams() -> None:
    plan = _plan([_link(1, 1, 0, 2.345, "g")])

    assert plan.writes == [_create_ingredient(1, 2.35, "g")]


def test_plan_no_product_x_needs_create_whole_ea_line() -> None:
    plan = _plan([_link(1, 1, 0, 1.5, "x"), _link(2, 1, 0, 1.2, "x")])

    assert plan.writes == [_create_ingredient(1, 3, "ea")]


def test_plan_no_product_volume_need_lands_in_milliliters() -> None:
    plan = _plan([_link(1, 1, 0, 1, "cup")])

    assert plan.writes == [_create_ingredient(1, 236.59, "mL")]


def test_plan_passes_over_unconvertible_product_for_next_one() -> None:
    by_weight = _product(9, size=500, unit="g", last_stocked=date(2026, 11, 1))
    by_volume = _product(5, size=2, unit="cup")

    plan = _plan([_link(1, 1, 0, 3, "cup")], products=[by_weight, by_volume])

    assert plan.writes == [_create_product(5, 2)]


def test_plan_passes_over_unconvertible_product_for_ingredient_line() -> None:
    plan = _plan([_link(1, 1, 0, 3, "cup")], products=[_product(9, size=500, unit="g")])

    assert plan.writes == [_create_ingredient(1, 709.77, "mL")]


def test_plan_raises_unchecked_generated_product_line() -> None:
    plan = _plan(
        [_link(1, 1, 0, 30, "ea")],
        products=[_product(5, size=12, unit="ea")],
        lines=[_line(7, product_id=5, qty=1)],
    )

    # 30 needed, 12 on the list: shortfall 18 → 2 more containers.
    assert plan.writes == [
        LineWrite(kind="raise", line_id=7, product_id=5, ingredient_id=None, qty=3, unit=None)
    ]


def test_plan_raise_sum_is_rounded_to_four_decimals() -> None:
    plan = _plan(
        [_link(1, 1, 0, 0.3, "cup")],
        lines=[_line(7, ingredient_id=1, qty=0.1, unit="cup")],
    )

    assert len(plan.writes) == 1
    write = plan.writes[0]
    assert write.kind == "raise"
    assert write.line_id == 7
    assert write.unit == "cup"
    assert write.qty == 0.3


def test_plan_manual_line_below_need_is_a_conflict_not_a_write() -> None:
    plan = _plan(
        [_link(1, 1, 0, 30, "ea")],
        products=[_product(5, size=12, unit="ea")],
        lines=[_line(7, product_id=5, qty=1, source=grocerySourceEnum.MANUAL)],
    )

    assert plan.writes == []
    assert plan.manual_conflicts == [
        GroceryManualConflict(
            grocery_item_id=7, product_id=5, ingredient_id=None, qty=1, neededQty=3, unit=None
        )
    ]
    assert plan.sufficient is False


def test_plan_manual_ingredient_line_conflict_fields() -> None:
    plan = _plan(
        [_link(1, 1, 0, 3, "cup")],
        lines=[
            _line(8, ingredient_id=1, qty=1, unit="cup", source=grocerySourceEnum.MANUAL)
        ],
    )

    assert plan.writes == []
    assert plan.manual_conflicts == [
        GroceryManualConflict(
            grocery_item_id=8, product_id=None, ingredient_id=1, qty=1, neededQty=3, unit="cup"
        )
    ]


def test_plan_manual_line_above_need_is_neither_write_nor_conflict() -> None:
    plan = _plan(
        [_link(1, 1, 0, 10, "ea")],
        products=[_product(5, size=12, unit="ea")],
        lines=[_line(7, product_id=5, qty=2, source=grocerySourceEnum.MANUAL)],
    )

    assert plan.writes == []
    assert plan.manual_conflicts == []
    assert plan.sufficient is True


@pytest.mark.parametrize("source", [grocerySourceEnum.MANUAL, grocerySourceEnum.GENERATED])
def test_plan_checked_product_line_with_shortfall_is_reset(source: grocerySourceEnum) -> None:
    plan = _plan(
        [_link(1, 1, 0, 30, "ea")],
        products=[_product(5, size=12, unit="ea")],
        lines=[_line(7, product_id=5, qty=1, checked=True, source=source)],
    )

    assert plan.writes == [
        LineWrite(kind="reset", line_id=7, product_id=5, ingredient_id=None, qty=3, unit=None)
    ]


@pytest.mark.parametrize("source", [grocerySourceEnum.MANUAL, grocerySourceEnum.GENERATED])
def test_plan_checked_ingredient_line_reset_uses_target_unit(source: grocerySourceEnum) -> None:
    plan = _plan(
        [_link(1, 1, 0, 2, "x")],
        lines=[_line(7, ingredient_id=1, qty=5, unit="g", checked=True, source=source)],
    )

    assert plan.writes == [
        LineWrite(kind="reset", line_id=7, product_id=None, ingredient_id=1, qty=2, unit="ea")
    ]


def test_plan_checked_line_without_shortfall_writes_nothing() -> None:
    plan = _plan(
        [_link(1, 1, 0, 6, "ea")],
        products=[_product(5, size=12, unit="ea")],
        stock=[StockRow(product_id=5, qty=1)],
        lines=[_line(7, product_id=5, qty=1, checked=True)],
    )

    assert plan.writes == []
    assert plan.sufficient is True


def test_plan_lowered_line_now_manual_is_not_raised_back() -> None:
    # Generation wrote 3 containers; the user lowered it to 1, making it manual.
    plan = _plan(
        [_link(1, 1, 0, 36, "ea")],
        products=[_product(5, size=12, unit="ea")],
        lines=[_line(7, product_id=5, qty=1, source=grocerySourceEnum.MANUAL)],
    )

    assert plan.writes == []
    assert [conflict.grocery_item_id for conflict in plan.manual_conflicts] == [7]


def test_plan_existing_unchecked_ingredient_line_sets_aggregation_unit() -> None:
    plan = _plan(
        [_link(1, 1, 0, 2, "cup"), _link(2, 1, 0, 8, "tbsp")],
        lines=[_line(7, ingredient_id=1, qty=1, unit="cup")],
    )

    # 2 cup + 8 tbsp ≈ 2.5 cup, minus the 1 cup on the list → raise by 1.5 cup.
    assert plan.writes == [
        LineWrite(kind="raise", line_id=7, product_id=None, ingredient_id=1, qty=2.5, unit="cup")
    ]


def test_plan_sufficient_only_for_empty_result() -> None:
    empty = _plan([])
    only_unresolved = _plan([_link(1, 1, 0, 1, "box")])
    only_conflict = _plan(
        [_link(1, 1, 0, 30, "ea")],
        products=[_product(5, size=12, unit="ea")],
        lines=[_line(7, product_id=5, qty=1, source=grocerySourceEnum.MANUAL)],
    )

    assert empty == GenerationPlan(writes=[], manual_conflicts=[], unresolved=[], sufficient=True)
    assert only_unresolved.writes == [] and only_unresolved.manual_conflicts == []
    assert only_unresolved.unresolved and only_unresolved.sufficient is False
    assert only_conflict.writes == [] and only_conflict.unresolved == []
    assert only_conflict.manual_conflicts and only_conflict.sufficient is False


def test_plan_writes_set_exactly_one_target() -> None:
    links = [_link(1, 1, 0, 3, "x"), _link(1, 2, 1, 100, "g"), _link(1, 3, 2, 1, "cup")]
    plan = _plan(
        links,
        products=[_product(5, ingredient_id=1, size=12, unit="ea")],
        lines=[_line(7, ingredient_id=3, qty=1, unit="cup", checked=True)],
    )

    assert len(plan.writes) == 3
    for write in plan.writes:
        if write.product_id is not None:
            assert write.ingredient_id is None
            assert write.unit is None
        else:
            assert write.ingredient_id is not None
            assert write.unit is not None


def test_plan_no_resolve_branch_reports_every_need() -> None:
    plan = _plan([_link(1, 1, 0, 2, "box"), _link(2, 1, 0, 3, None)])

    assert plan.writes == []
    assert plan.unresolved == [
        GroceryUnresolved(
            ingredient_id=1,
            recipe_id=1,
            qty=2,
            unit="box",
            reason="'box' is not a recognized mass, volume or count unit",
        ),
        GroceryUnresolved(ingredient_id=1, recipe_id=2, qty=3, unit=None, reason="No unit"),
    ]
    assert plan.sufficient is False


def test_plan_no_resolve_against_existing_line_uses_conversion_reason() -> None:
    plan = _plan(
        [_link(1, 1, 0, 2, "x")],
        lines=[_line(7, ingredient_id=1, qty=1, unit="cup")],
    )

    assert plan.writes == []
    assert plan.unresolved == [
        GroceryUnresolved(
            ingredient_id=1,
            recipe_id=1,
            qty=2,
            unit="x",
            reason="Cannot convert x to cup: Count units (x) do not convert to volume units",
        )
    ]


def test_plan_partial_branch_writes_convertible_need_and_reports_the_other() -> None:
    plan = _plan(
        [_link(1, 1, 0, 3, "cup"), _link(1, 1, 1, 100, "g")],
        products=[_product(5, size=2, unit="cup")],
    )

    assert plan.writes == [_create_product(5, 2)]
    assert plan.unresolved == [
        GroceryUnresolved(
            ingredient_id=1,
            recipe_id=1,
            qty=100,
            unit="g",
            reason="Cross-family conversion requires ingredient density",
        )
    ]


def test_plan_rounding_four_quarts_against_one_gallon_in_pantry() -> None:
    plan = _plan(
        [_link(1, 1, 0, 4, "qt")],
        products=[_product(5, size=1, unit="gal")],
        stock=[StockRow(product_id=5, qty=1)],
    )

    assert plan.writes == []


def test_plan_rounding_sixteen_tbsp_against_one_cup_in_pantry() -> None:
    plan = _plan(
        [_link(1, 1, 0, 16, "tbsp")],
        products=[_product(5, size=1, unit="cup")],
        stock=[StockRow(product_id=5, qty=1)],
    )

    assert plan.writes == []


def test_plan_rounding_six_cups_against_48_fl_oz_product() -> None:
    plan = _plan([_link(1, 1, 0, 6, "cup")], products=[_product(5, size=48, unit="fl oz")])

    assert plan.writes == [_create_product(5, 1)]


def test_plan_rounding_tiny_need_against_large_product_buys_one_container() -> None:
    plan = _plan([_link(1, 1, 0, 0.5, "g")], products=[_product(5, size=20, unit="kg")])

    assert plan.writes == [_create_product(5, 1)]


def test_plan_rounding_gram_ingredient_line_stays_exact() -> None:
    plan = _plan([_link(1, 1, 0, 1.1, "g")])

    assert plan.writes == [_create_ingredient(1, 1.1, "g")]


def test_plan_rounding_cup_ingredient_line_lands_in_milliliters() -> None:
    plan = _plan([_link(1, 1, 0, 1.1, "cup")])

    assert plan.writes == [_create_ingredient(1, 260.25, "mL")]


def test_plan_converts_each_need_before_summing() -> None:
    plan = _plan(
        [_link(1, 1, 0, 1, "cup"), _link(2, 1, 0, 8, "tbsp")],
        products=[_product(5, size=24, unit="fl oz")],
    )

    assert plan.writes == [_create_product(5, 1)]


def test_plan_unresolved_need_report_fields() -> None:
    plan = _plan(
        [_link(4, 1, 0, 2, "cup"), _link(4, 1, 1, 100, "g")],
        products=[_product(5, size=2, unit="cup")],
    )

    assert plan.unresolved == [
        GroceryUnresolved(
            ingredient_id=1,
            recipe_id=4,
            qty=100,
            unit="g",
            reason="Cross-family conversion requires ingredient density",
        )
    ]


def test_plan_unresolved_pantry_row_report_fields() -> None:
    by_weight = _product(5, size=500, unit="g")
    by_cup = _product(6, size=2, unit="cup")

    plan = _plan(
        [_link(1, 1, 0, 100, "g")],
        products=[by_weight, by_cup],
        stock=[StockRow(product_id=6, qty=1.5)],
    )

    assert plan.writes == [_create_product(5, 1)]
    assert plan.unresolved == [
        GroceryUnresolved(
            ingredient_id=1,
            recipe_id=None,
            qty=3,
            unit="cup",
            reason="Cross-family conversion requires ingredient density",
        )
    ]


def test_plan_unresolved_collapses_duplicates_across_days() -> None:
    links = [_link(1, 1, 0, 1, "cup"), _link(1, 1, 1, 100, "g")]
    meals = [_slot(_MONDAY, 1), _slot(_TUESDAY, 1)]

    plan = _plan(links, meals=meals, products=[_product(5, size=24, unit="fl oz")])

    assert plan.writes == [_create_product(5, 1)]
    assert plan.unresolved == [
        GroceryUnresolved(
            ingredient_id=1,
            recipe_id=1,
            qty=100,
            unit="g",
            reason="Cross-family conversion requires ingredient density",
        )
    ]


def test_plan_density_converts_mass_need_to_each_product() -> None:
    egg = IngredientInfo(id=1, density=50, massUnit="g", volumeUnit="ea")

    plan = _plan(
        [_link(1, 1, 0, 100, "g")],
        ingredients={1: egg},
        products=[_product(5, size=12, unit="ea")],
    )

    assert plan.writes == [_create_product(5, 1)]


def test_plan_is_independent_of_input_order() -> None:
    meals = [_slot(_MONDAY, 1), _slot(_TUESDAY, 2), _slot(_MONDAY, 2, "Lunch")]
    links = [
        _link(1, 1, 0, 3, "x"),
        _link(1, 2, 1, 100, "g"),
        _link(2, 1, 0, 9, "x"),
        _link(2, 3, 1, 1, "cup"),
        _link(2, 2, 2, 1, "cup"),
    ]
    ingredients = {
        ingredient_id: IngredientInfo(
            id=ingredient_id, density=None, massUnit=None, volumeUnit=None
        )
        for ingredient_id in (1, 2, 3)
    }
    products = [
        _product(5, ingredient_id=1, size=12, unit="ea", last_stocked=date(2026, 11, 1)),
        _product(6, ingredient_id=1, size=6, unit="ea"),
        _product(7, ingredient_id=2, size=500, unit="g"),
    ]
    stock = [StockRow(product_id=5, qty=0.5), StockRow(product_id=7, qty=0.1)]
    lines = [
        _line(1, product_id=6, qty=1),
        _line(2, ingredient_id=3, qty=0.5, unit="cup", source=grocerySourceEnum.MANUAL),
    ]
    expected = plan_generation(meals, links, ingredients, products, stock, lines)

    shuffler = random.Random(7)
    for _attempt in range(5):
        shuffled = [list(items) for items in (meals, links, products, stock, lines)]
        for items in shuffled:
            shuffler.shuffle(items)
        meals_s, links_s, products_s, stock_s, lines_s = shuffled
        assert (
            plan_generation(meals_s, links_s, ingredients, products_s, stock_s, lines_s)
            == expected
        )
