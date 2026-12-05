"""Pure grocery-generation engine behind `POST /grocery_items/generate`.

Implements the META-PLAN F12 contract: collate the visible week's meal plans,
sum each ingredient's recipe needs, subtract what is already available and
plan only the shortfall as grocery-list writes. The module is pure: it takes
plain input models, opens no Session and runs no queries. The router loads the
rows, converts them to these inputs, applies the resulting writes and commits.

The shortfall function is reusable with any availability source: pantry stock
plus the unchecked grocery list for generation now, pantry stock alone for the
later recipe explorer.

All units on the input models are plain `str` values (the loader passes ORM
columns through `enums.unit_value`).
"""

import math
from datetime import date
from typing import Literal

from pydantic import BaseModel

from enums import countUnitsEnum, grocerySourceEnum, massUnitsEnum, volumeUnitsEnum
from models.grocery_list_item import GroceryManualConflict, GroceryUnresolved
from services.unit_conversion import convert_quantity, normalize_unit, unit_family


class MealSlot(BaseModel):
    """One planned meal: a recipe on a date at a meal of the day."""

    date: date
    mealOfDay: str
    recipe_id: int
    leftover: bool


class NeedLine(BaseModel):
    """One recipe-ingredient link; `qty is None` means "to taste"."""

    recipe_id: int
    ingredient_id: int
    order: int
    qty: float | None
    unit: str | None


class IngredientInfo(BaseModel):
    """The ingredient fields unit conversion needs (density per mass/volume)."""

    id: int
    density: float | None
    massUnit: str | None
    volumeUnit: str | None


class ProductInfo(BaseModel):
    """A store Product; `lastStocked` is the newest date across its pantry rows."""

    id: int
    ingredient_id: int
    containerSize: float
    containerUnit: str
    lastStocked: date | None


class StockRow(BaseModel):
    """A listed (not archived) pantry row; `qty` counts the Product's containers."""

    product_id: int
    qty: float


class ListLine(BaseModel):
    """A standing grocery-list line, targeting either a Product or an ingredient."""

    id: int
    product_id: int | None
    ingredient_id: int | None
    qty: float
    unit: str | None
    checked: bool
    source: grocerySourceEnum


class Amount(BaseModel):
    """A quantity in a unit, optionally tagged with the recipe it came from."""

    qty: float
    unit: str | None
    recipe_id: int | None = None


class UnresolvedAmount(BaseModel):
    """An amount left out of a shortfall because it cannot be converted."""

    amount: Amount
    reason: str


class ShortfallResult(BaseModel):
    """`amount` is the non-negative shortfall in the target unit."""

    amount: float
    unresolved: list[UnresolvedAmount]


class LineWrite(BaseModel):
    """One grocery-list write the router applies.

    Exactly one of `product_id`/`ingredient_id` is set, matching the CHECKs on
    `GroceryListItem`: a product-target write has `unit = None` and `qty`
    counting containers; an ingredient-target write has a non-null `unit`.
    `line_id` is the existing line for `raise`/`reset`, `None` for `create`.
    """

    kind: Literal["create", "raise", "reset"]
    line_id: int | None
    product_id: int | None
    ingredient_id: int | None
    qty: float
    unit: str | None


class GenerationPlan(BaseModel):
    """The writes and reports one generation produces (Algorithm 9)."""

    writes: list[LineWrite]
    manual_conflicts: list[GroceryManualConflict]
    unresolved: list[GroceryUnresolved]
    sufficient: bool


class _Target(BaseModel):
    """Where an ingredient's shortfall goes: a Product's line, or the ingredient's line."""

    product: ProductInfo | None
    unit: str


# DD-3: an ingredient line with no existing unchecked line sums in its family's base unit.
_BASE_UNITS: dict[str, str] = {
    "mass": massUnitsEnum.GRAMS.value,
    "volume": volumeUnitsEnum.MILLILITERS.value,
    "count": countUnitsEnum.EACH.value,
}


def collate_needs(meals: list[MealSlot], links: list[NeedLine]) -> list[NeedLine]:
    """Return the week's needs, one per link per distinct planned meal.

    Leftover slots are dropped, and slots sharing `(date, mealOfDay,
    recipe_id)` (one shared meal broadcast to several users) count once.
    Links with no `qty` are skipped. The result is ordered by `(date,
    mealOfDay, recipe_id, order)`.
    """
    meal_keys = sorted(
        {
            (meal.date, meal.mealOfDay, meal.recipe_id)
            for meal in meals
            if not meal.leftover
        }
    )
    links_by_recipe: dict[int, list[NeedLine]] = {}
    for link in links:
        if link.qty is not None:
            links_by_recipe.setdefault(link.recipe_id, []).append(link)
    for recipe_links in links_by_recipe.values():
        recipe_links.sort(key=lambda recipe_link: recipe_link.order)

    return [
        link
        for _meal_date, _meal_of_day, recipe_id in meal_keys
        for link in links_by_recipe.get(recipe_id, [])
    ]


def _convert_total(
    amounts: list[Amount],
    target_unit: str,
    ingredient: IngredientInfo,
    unresolved: list[UnresolvedAmount],
) -> float:
    """Sum `amounts` in `target_unit`, appending each unconvertible one to `unresolved`."""
    total = 0.0
    for amount in amounts:
        if amount.unit is None:
            unresolved.append(UnresolvedAmount(amount=amount, reason="No unit"))
            continue
        try:
            total += convert_quantity(
                amount.qty,
                amount.unit,
                target_unit,
                density=ingredient.density,
                density_mass_unit=ingredient.massUnit,
                density_volume_unit=ingredient.volumeUnit,
            )
        except ValueError as exc:
            unresolved.append(UnresolvedAmount(amount=amount, reason=str(exc)))
    return total


def shortfall(
    needs: list[Amount],
    available: list[Amount],
    target_unit: str,
    ingredient: IngredientInfo,
) -> ShortfallResult:
    """Return how much of `target_unit` the needs exceed what is available.

    Each amount converts to `target_unit` through the ingredient's density. An
    amount that cannot convert (no unit, or a `ValueError` from
    `convert_quantity`) is left out of its total and listed in `unresolved`,
    needs first, then available amounts, each in input order. The difference
    is rounded to 4 decimal places, so conversion drift cannot leave a tiny
    positive shortfall, and is never negative.
    """
    unresolved: list[UnresolvedAmount] = []
    total_needs = _convert_total(needs, target_unit, ingredient, unresolved)
    total_available = _convert_total(available, target_unit, ingredient, unresolved)
    # convert_quantity rejects non-finite amounts; ~1e308 sums unguarded (2026-11-27, dd-261127-008);
    # a non-finite container ratio in _round_delta is likewise accepted (dd-261127-010)
    return ShortfallResult(
        amount=max(0.0, round(total_needs - total_available, 4)),
        unresolved=unresolved,
    )


def availability_from(
    products: list[ProductInfo],
    stock: list[StockRow],
    lines: list[ListLine],
    ingredient_id: int,
) -> list[Amount]:
    """Return what is already on hand or on the list for one ingredient.

    Counts every listed pantry row of the ingredient's Products and every
    unchecked list line for it: its Products' lines as `qty × containerSize`
    in `containerUnit`, and its ingredient line as `qty` in `unit`. Checked
    lines count nowhere. The walk order is fixed (stock rows by `(product_id,
    qty)`, then list lines by `id`) so the result does not depend on input
    order.
    """
    products_by_id = {
        product.id: product for product in products if product.ingredient_id == ingredient_id
    }

    available = [
        Amount(
            qty=row.qty * products_by_id[row.product_id].containerSize,
            unit=products_by_id[row.product_id].containerUnit,
        )
        for row in sorted(stock, key=lambda row: (row.product_id, row.qty))
        if row.product_id in products_by_id
    ]
    for line in sorted(lines, key=lambda line: line.id):
        if line.checked:
            continue
        if line.product_id in products_by_id:
            product = products_by_id[line.product_id]
            available.append(
                Amount(qty=line.qty * product.containerSize, unit=product.containerUnit)
            )
        elif line.ingredient_id == ingredient_id:
            available.append(Amount(qty=line.qty, unit=line.unit))
    return available


def rank_products(products: list[ProductInfo]) -> list[ProductInfo]:
    """Order Products for default choice (DD-2).

    Stocked Products come first, newest `lastStocked` first, then `id` desc;
    never-stocked Products follow by `id` desc.
    """
    return sorted(
        products,
        key=lambda product: (
            product.lastStocked is None,
            -product.lastStocked.toordinal() if product.lastStocked else 0,
            -product.id,
        ),
    )


def _conversion_error(need: Amount, unit: str, ingredient: IngredientInfo) -> str | None:
    """Return why `need` cannot convert to `unit`, or `None` when it can."""
    if need.unit is None:
        return "No unit"
    try:
        convert_quantity(
            need.qty,
            need.unit,
            unit,
            density=ingredient.density,
            density_mass_unit=ingredient.massUnit,
            density_volume_unit=ingredient.volumeUnit,
        )
    except ValueError as exc:
        return str(exc)
    return None


def _convertible(need: Amount, unit: str, ingredient: IngredientInfo) -> bool:
    """Whether `need` converts to `unit` through the ingredient's density."""
    return _conversion_error(need, unit, ingredient) is None


def _family_error(need: Amount) -> str | None:
    """Return why `need`'s unit has no family, or `None` when it has one."""
    if need.unit is None:
        return "No unit"
    try:
        unit_family(need.unit)
    except ValueError as exc:
        return str(exc)
    return None


def _target_for(
    needs: list[Amount],
    ranked_products: list[ProductInfo],
    ingredient_line: ListLine | None,
    ingredient: IngredientInfo,
) -> _Target | list[tuple[Amount, str]]:
    """Resolve an ingredient's target (Algorithm 3), or pair every need with its failure reason.

    The first ranked Product that at least one need converts to wins. Without
    one, the target is the ingredient line: in the unit of its existing
    unchecked line when there is one, otherwise in the base unit of the first
    need whose unit has a family (DD-3, DD-14). When no need resolves, the
    `(need, reason)` pairs are returned in need order instead.
    """
    for product in ranked_products:
        if any(_convertible(need, product.containerUnit, ingredient) for need in needs):
            return _Target(product=product, unit=product.containerUnit)

    # An ingredient line always has a unit (GroceryListItem CHECK); the test narrows the type.
    if ingredient_line is not None and ingredient_line.unit is not None:
        line_unit = normalize_unit(ingredient_line.unit)
        reasons = [_conversion_error(need, line_unit, ingredient) for need in needs]
        if any(reason is None for reason in reasons):
            return _Target(product=None, unit=line_unit)
        return _failures(needs, reasons)

    reasons = [_family_error(need) for need in needs]
    for need, reason in zip(needs, reasons):
        if reason is None:
            assert need.unit is not None  # a resolved need has a unit
            return _Target(product=None, unit=_BASE_UNITS[unit_family(need.unit)])
    return _failures(needs, reasons)


def _failures(needs: list[Amount], reasons: list[str | None]) -> list[tuple[Amount, str]]:
    """Pair each need with its reason; only called when no need resolved."""
    pairs: list[tuple[Amount, str]] = []
    for need, reason in zip(needs, reasons, strict=True):
        assert reason is not None  # every need failed, so every reason is set
        pairs.append((need, reason))
    return pairs


def _round_delta(shortfall_amount: float, target: _Target) -> float:
    """Round a positive shortfall up to what is added to the list (DD-10).

    A product target adds whole containers; an `ea` ingredient line adds a
    whole count; mass and volume lines round up to 2 decimals. Each value is
    rounded to 4 decimals before its ceiling so float drift cannot add a unit.
    The caller passes a shortfall already rounded to 4 decimals and positive,
    so a product target buys at least 1 container (dd-261127-009).
    """
    if target.product is not None:
        # a pathological containerSize (e.g. 1e-300) can make this ratio
        # non-finite and raise; accepted, unguarded (2026-11-27, dd-261127-010)
        return max(1, math.ceil(round(shortfall_amount / target.product.containerSize, 4)))
    if target.unit == countUnitsEnum.EACH.value:
        return math.ceil(round(shortfall_amount, 4))
    return math.ceil(round(round(shortfall_amount, 4) * 100, 4)) / 100


def _decide_write(
    target: _Target,
    ingredient_id: int,
    delta: float,
    target_line: ListLine | None,
) -> LineWrite | GroceryManualConflict:
    """Apply Algorithm 8 to the target's own line: a write, or a manual-line conflict."""
    product_id = target.product.id if target.product is not None else None
    target_ingredient_id = None if target.product is not None else ingredient_id
    unit = None if target.product is not None else normalize_unit(target.unit)

    if target_line is None:
        return LineWrite(
            kind="create",
            line_id=None,
            product_id=product_id,
            ingredient_id=target_ingredient_id,
            qty=delta,
            unit=unit,
        )
    if target_line.checked:
        return LineWrite(
            kind="reset",
            line_id=target_line.id,
            product_id=product_id,
            ingredient_id=target_ingredient_id,
            qty=delta,
            unit=unit,
        )
    if target_line.source is grocerySourceEnum.MANUAL:
        return GroceryManualConflict(
            grocery_item_id=target_line.id,
            product_id=target_line.product_id,
            ingredient_id=target_line.ingredient_id,
            qty=target_line.qty,
            neededQty=round(target_line.qty + delta, 4),
            unit=target_line.unit,
        )
    return LineWrite(
        kind="raise",
        line_id=target_line.id,
        product_id=product_id,
        ingredient_id=target_ingredient_id,
        qty=round(target_line.qty + delta, 4),
        unit=unit,
    )


def plan_generation(
    meals: list[MealSlot],
    links: list[NeedLine],
    ingredients: dict[int, IngredientInfo],
    products: list[ProductInfo],
    stock: list[StockRow],
    lines: list[ListLine],
) -> GenerationPlan:
    """Plan the grocery-list writes that cover the week's shortfall (Algorithm 1-9).

    Precondition: `ingredients` must hold every ingredient the links name (the
    loader supplies them; a missing id raises KeyError, unguarded by design,
    dd-261127-011). Needs are grouped
    by ingredient and processed in ascending id order. Unchecked lines count as
    available, so a second run plans nothing new. An unchecked `manual` line is
    never written: a shortfall on it becomes a conflict. `unresolved` holds one
    entry per distinct `(ingredient_id, recipe_id, qty, unit, reason)` (DD-22).
    """
    needs_by_ingredient: dict[int, list[Amount]] = {}
    for link in collate_needs(meals, links):
        assert link.qty is not None  # collate_needs drops "to taste" links
        needs_by_ingredient.setdefault(link.ingredient_id, []).append(
            Amount(qty=link.qty, unit=link.unit, recipe_id=link.recipe_id)
        )

    writes: list[LineWrite] = []
    manual_conflicts: list[GroceryManualConflict] = []
    unresolved: list[GroceryUnresolved] = []
    seen_unresolved: set[tuple[int, int | None, float | None, str | None, str]] = set()

    def report(ingredient_id: int, amount: Amount, reason: str) -> None:
        key = (ingredient_id, amount.recipe_id, amount.qty, amount.unit, reason)
        if key in seen_unresolved:
            return
        seen_unresolved.add(key)
        unresolved.append(
            GroceryUnresolved(
                ingredient_id=ingredient_id,
                recipe_id=amount.recipe_id,
                qty=amount.qty,
                unit=amount.unit,
                reason=reason,
            )
        )

    for ingredient_id in sorted(needs_by_ingredient):
        needs = needs_by_ingredient[ingredient_id]
        ingredient = ingredients[ingredient_id]
        ingredient_products = [
            product for product in products if product.ingredient_id == ingredient_id
        ]
        ingredient_line = next(
            (
                line
                for line in lines
                if line.product_id is None and line.ingredient_id == ingredient_id
            ),
            None,
        )
        unchecked_ingredient_line = (
            ingredient_line if ingredient_line is not None and not ingredient_line.checked else None
        )

        target = _target_for(
            needs, rank_products(ingredient_products), unchecked_ingredient_line, ingredient
        )
        if isinstance(target, list):
            for need, reason in target:
                report(ingredient_id, need, reason)
            continue

        available = availability_from(ingredient_products, stock, lines, ingredient_id)
        result = shortfall(needs, available, target.unit, ingredient)
        for entry in result.unresolved:
            report(ingredient_id, entry.amount, entry.reason)
        if result.amount <= 0:
            continue
        delta = _round_delta(result.amount, target)
        if delta <= 0:
            continue

        if target.product is not None:
            target_product_id = target.product.id
            target_line = next(
                (line for line in lines if line.product_id == target_product_id), None
            )
        else:
            target_line = ingredient_line
        decision = _decide_write(target, ingredient_id, delta, target_line)
        if isinstance(decision, LineWrite):
            writes.append(decision)
        else:
            manual_conflicts.append(decision)

    return GenerationPlan(
        writes=writes,
        manual_conflicts=manual_conflicts,
        unresolved=unresolved,
        sufficient=not writes and not manual_conflicts and not unresolved,
    )
