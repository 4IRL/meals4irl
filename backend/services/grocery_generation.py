"""Pure grocery-generation engine behind `POST /grocery_items/generate`.

Implements the META-PLAN F12 and F55 contracts: collate the planned meals, sum
each ingredient's recipe needs, subtract what is already available, raise the
list by the shortfall and lower `generated` lines that cover more than any
planned meal needs (the rule: `plans/grocery-follows-plan/grocery-follows-plan.md`).
The module is pure: it takes
plain input models, opens no Session and runs no queries. The router loads the
rows, converts them to these inputs, applies the resulting writes and commits.

The shortfall function is reusable with any availability source: pantry stock
plus the unchecked grocery list for generation now, pantry stock alone for the
later recipe explorer.

`advise_substitutes` (F41) then says which recipe lines of a short ingredient
could use a substitute from the pantry. It reads a finished plan and changes
nothing in it: what generation writes never depends on substitutes.

All units on the input models are plain `str` values (the loader passes ORM
columns through `enums.unit_value`).
"""

import math
from collections import Counter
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
    `line_id` is the existing line, `None` for `create`. `lower` and `delete`
    only ever name an unchecked `generated` line; a `delete` has `qty = 0`.
    """

    kind: Literal["create", "raise", "reset", "lower", "delete"]
    line_id: int | None
    product_id: int | None
    ingredient_id: int | None
    qty: float
    unit: str | None


class GenerationPlan(BaseModel):
    """The writes and reports one generation produces (Algorithm 9).

    `sufficient` says nothing was missing; lines may still have been lowered or
    deleted. `not_needed` holds the ids of the user's own lines whose ingredient
    no kept meal uses.
    """

    writes: list[LineWrite]
    manual_conflicts: list[GroceryManualConflict]
    unresolved: list[GroceryUnresolved]
    sufficient: bool
    not_needed: list[int] = []


class SubstituteOption(BaseModel):
    """One substitute of a recipe line, with its own amount."""

    ingredient_id: int
    qty: float | None
    unit: str | None


class ReplaceableLine(BaseModel):
    """A recipe line that has substitutes."""

    need: NeedLine
    options: list[SubstituteOption]


class Swap(BaseModel):
    """A recipe line the pantry can replace, each of the `times` the recipe is cooked."""

    line: NeedLine
    option: SubstituteOption
    times: int


class SubstituteAdvice(BaseModel):
    """What can replace one short ingredient; `buy_none` says none of it has to be bought then."""

    ingredient_id: int
    swaps: list[Swap]
    buy_none: bool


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


def _meal_keys(meals: list[MealSlot]) -> list[tuple[date, str, int]]:
    """Each time a recipe is cooked: leftovers dropped, a meal shared by several users once."""
    return sorted({(meal.date, meal.mealOfDay, meal.recipe_id) for meal in meals if not meal.leftover})


def collate_needs(meals: list[MealSlot], links: list[NeedLine]) -> list[NeedLine]:
    """Return the week's needs, one per link per distinct planned meal.

    Leftover slots are dropped, and slots sharing `(date, mealOfDay,
    recipe_id)` (one shared meal broadcast to several users) count once.
    Links with no `qty` are skipped. The result is ordered by `(date,
    mealOfDay, recipe_id, order)`.
    """
    links_by_recipe: dict[int, list[NeedLine]] = {}
    for link in links:
        if link.qty is not None:
            links_by_recipe.setdefault(link.recipe_id, []).append(link)
    for recipe_links in links_by_recipe.values():
        recipe_links.sort(key=lambda recipe_link: recipe_link.order)

    return [
        link
        for _meal_date, _meal_of_day, recipe_id in _meal_keys(meals)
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


def _round_delta(shortfall_amount: float, target: _Target, has_available: bool) -> float:
    """Round a positive shortfall up to what is added to the list (DD-10).

    A product target adds whole containers; an `ea` ingredient line adds a
    whole count; mass and volume lines round up to 2 decimals. Each value is
    rounded to 4 decimals before its ceiling so float drift cannot add a unit.
    The caller passes a shortfall already rounded to 4 decimals and positive,
    so a product target buys at least 1 container when there is none of the
    ingredient yet (dd-261127-009). Otherwise a rest that rounds to no container
    is conversion drift and buys nothing, or each run would add one more.
    """
    if target.product is not None:
        # a pathological containerSize (e.g. 1e-300) can make this ratio
        # non-finite and raise; accepted, unguarded (2026-11-27, dd-261127-010)
        containers = math.ceil(round(shortfall_amount / target.product.containerSize, 4))
        return containers if has_available else max(1, containers)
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


def _group_needs(meals: list[MealSlot], links: list[NeedLine]) -> dict[int, list[Amount]]:
    """The amounts the meals need, by ingredient."""
    grouped: dict[int, list[Amount]] = {}
    for link in collate_needs(meals, links):
        assert link.qty is not None  # collate_needs drops "to taste" links
        grouped.setdefault(link.ingredient_id, []).append(
            Amount(qty=link.qty, unit=link.unit, recipe_id=link.recipe_id)
        )
    return grouped


def _line_ingredient(line: ListLine, products: dict[int, ProductInfo]) -> int | None:
    """The ingredient a line is for; None for a Product linked to none."""
    if line.product_id is None:
        return line.ingredient_id
    product = products.get(line.product_id)
    return product.ingredient_id if product is not None else None


def _line_amount(line: ListLine, products: dict[int, ProductInfo]) -> Amount:
    if line.product_id is None:
        return Amount(qty=line.qty, unit=line.unit)
    product = products[line.product_id]
    return Amount(qty=line.qty * product.containerSize, unit=product.containerUnit)


def _is_own(line: ListLine) -> bool:
    """Whether generation may lower or delete the line: unchecked, and never set by the user."""
    return not line.checked and line.source is grocerySourceEnum.GENERATED


def _shrink(line: ListLine, write_qty: float | None) -> LineWrite:
    """The write that lowers `line` to `write_qty`, or deletes it for None."""
    return LineWrite(
        kind="delete" if write_qty is None else "lower",
        line_id=line.id,
        product_id=line.product_id,
        ingredient_id=line.ingredient_id,
        qty=0 if write_qty is None else write_qty,
        unit=line.unit,
    )


def _lowered_qty(line: ListLine, amount: float, excess: float, is_target: bool) -> float | None:
    """What stays of a line holding `amount` when `excess` of it is too much; None for nothing.

    `amount` and `excess` are in one unit. A Product line and an `ea` line keep
    whole counts, other lines 2 decimals, rounded up as when they were added.
    """
    if round(amount - excess, 4) <= 0:
        return None
    if line.product_id is not None:
        # The target's own line forgives the drift that _round_delta forgives; on
        # another line that much could make the target one container short.
        containers = math.floor(round(excess * line.qty / amount, 4 if is_target else 9))
        return line.qty - containers if containers < line.qty else line.qty - math.ceil(line.qty) + 1
    kept = line.qty * (amount - excess) / amount
    if line.unit == countUnitsEnum.EACH.value:
        return min(line.qty, math.ceil(round(kept, 6)))
    return min(line.qty, math.ceil(round(kept * 100, 6)) / 100)


def _plan_lowering(
    own_lines: list[ListLine],
    write: LineWrite | None,
    fixed: list[Amount],
    needs: list[Amount],
    target: _Target,
    ranked_products: list[ProductInfo],
    ingredient: IngredientInfo,
) -> list[LineWrite]:
    """Lower or delete `own_lines` until the list covers no more than `needs`.

    `write` is the raise this run already plans: it counts, and its line is not
    touched again. `fixed` is stock plus the user's lines. The ingredient's own
    line goes first, then its Products from the least to the most preferred, the
    target last. A line that does not convert to the target unit is left alone.
    """
    products = {product.id: product for product in ranked_products}
    ranks = {product.id: rank for rank, product in enumerate(ranked_products)}

    def is_target(line: ListLine) -> bool:
        return line.product_id == (target.product.id if target.product is not None else None)

    def order(line: ListLine) -> tuple[bool, int]:
        return (is_target(line), -ranks[line.product_id] if line.product_id is not None else -len(ranks) - 1)

    ignored: list[UnresolvedAmount] = []

    def total(amounts: list[Amount]) -> float:
        return _convert_total(amounts, target.unit, ingredient, ignored)

    lowerable: list[tuple[ListLine, float]] = []
    for line in sorted(own_lines, key=order):
        amount = _line_amount(line, products)
        if (write is None or line.id != write.line_id) and _convertible(amount, target.unit, ingredient):
            lowerable.append((line, total([amount])))
    excess = total(fixed) + sum(amount for _line, amount in lowerable) - total(needs)
    if write is not None:
        size = target.product.containerSize if target.product is not None else 1
        excess += total([Amount(qty=write.qty * size, unit=target.unit)])

    writes: list[LineWrite] = []
    for line, amount in lowerable:
        if round(excess, 4) <= 0:
            break
        if amount <= 0:
            continue
        kept_qty = _lowered_qty(line, amount, excess, is_target(line))
        if kept_qty is None or kept_qty < line.qty:
            writes.append(_shrink(line, kept_qty))
            excess -= amount if kept_qty is None else amount * (1 - kept_qty / line.qty)
    return writes


def plan_generation(
    meals: list[MealSlot],
    links: list[NeedLine],
    ingredients: dict[int, IngredientInfo],
    products: list[ProductInfo],
    stock: list[StockRow],
    lines: list[ListLine],
    *,
    earlier_meals: list[MealSlot] | None = None,
    kept_meals: list[MealSlot] | None = None,
    take_off: bool = True,
) -> GenerationPlan:
    """Plan the grocery-list writes for one generated week (Algorithm 1-9, F55).

    `meals` is the generated week. `earlier_meals` are the meals still ahead
    before it: with `meals` they are what the list must cover. `kept_meals` are
    further meals whose needs are never added, but never taken off either.
    Without `take_off` no line is lowered or deleted.

    Precondition: `ingredients` must hold every ingredient the links and the
    lines name, and `products` every Product of those (the loader supplies them;
    a missing ingredient raises KeyError, unguarded by design, dd-261127-011).
    Ingredients are processed in ascending id order, each raised first and then
    lowered. Unchecked lines count as available, so a second run plans nothing
    new. An unchecked `manual` line is never written: a shortfall on it becomes a
    conflict. `unresolved` holds one entry per distinct `(ingredient_id,
    recipe_id, qty, unit, reason)` (DD-22).
    """
    needed_meals = [*(earlier_meals or []), *meals]
    all_meals = [*needed_meals, *(kept_meals or [])]
    week_needs = _group_needs(meals, links)
    needed = _group_needs(needed_meals, links)
    kept = _group_needs(all_meals, links)

    products_by_id = {product.id: product for product in products}
    own_lines: dict[int, list[ListLine]] = {}
    for line in sorted(lines, key=lambda line: line.id):
        ingredient_id = _line_ingredient(line, products_by_id)
        if take_off and ingredient_id is not None and _is_own(line):
            own_lines.setdefault(ingredient_id, []).append(line)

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

    for ingredient_id in sorted(kept.keys() | own_lines.keys()):
        lines_to_lower = own_lines.get(ingredient_id, [])
        if ingredient_id not in kept:
            writes.extend(_shrink(line, None) for line in lines_to_lower)
            continue
        needs = needed.get(ingredient_id, [])
        if not needs and not lines_to_lower:
            continue
        ingredient = ingredients[ingredient_id]
        ranked_products = rank_products(
            [product for product in products if product.ingredient_id == ingredient_id]
        )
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

        # The generated week's own needs choose the target, as when it is the only one.
        target: _Target | None = None
        failures: list[tuple[Amount, str]] = []
        kept_needs = kept[ingredient_id] if lines_to_lower else []
        for candidate in (week_needs.get(ingredient_id, []), needs, kept_needs):
            if not candidate:
                continue
            resolved = _target_for(candidate, ranked_products, unchecked_ingredient_line, ingredient)
            if isinstance(resolved, _Target):
                target = resolved
                break
            failures.extend(resolved)
        if target is None:
            for need, reason in failures:
                report(ingredient_id, need, reason)
            continue

        write: LineWrite | None = None
        if needs:
            available = availability_from(ranked_products, stock, lines, ingredient_id)
            result = shortfall(needs, available, target.unit, ingredient)
            for entry in result.unresolved:
                report(ingredient_id, entry.amount, entry.reason)
            has_available = _convert_total(available, target.unit, ingredient, []) > 0
            delta = _round_delta(result.amount, target, has_available) if result.amount > 0 else 0
            if delta > 0:
                if target.product is not None:
                    target_product_id = target.product.id
                    target_line = next(
                        (line for line in lines if line.product_id == target_product_id), None
                    )
                else:
                    target_line = ingredient_line
                decision = _decide_write(target, ingredient_id, delta, target_line)
                if isinstance(decision, LineWrite):
                    write = decision
                    writes.append(decision)
                else:
                    manual_conflicts.append(decision)

        if not lines_to_lower:
            continue
        lowering = _plan_lowering(
            lines_to_lower,
            write,
            availability_from(
                ranked_products, stock, [line for line in lines if not _is_own(line)], ingredient_id
            ),
            kept_needs,
            target,
            ranked_products,
            ingredient,
        )
        # A line that cannot be compared stays, and so do all when a need cannot be; the reason is told.
        for line in lines_to_lower:
            amount = _line_amount(line, products_by_id)
            if (reason := _conversion_error(amount, target.unit, ingredient)) is not None:
                report(ingredient_id, amount, reason)
        uncounted = [
            (need, reason)
            for need in kept_needs
            if (reason := _conversion_error(need, target.unit, ingredient)) is not None
        ]
        if not uncounted:
            writes.extend(lowering)
        elif lowering:
            for need, reason in uncounted:
                report(ingredient_id, need, reason)

    fresh_recipes = {meal.recipe_id for meal in all_meals if not meal.leftover}
    # "To taste" counts here: a planned meal does use the ingredient.
    used_ingredients = {link.ingredient_id for link in links if link.recipe_id in fresh_recipes}
    not_needed = [
        line.id
        for line in sorted(lines, key=lambda line: line.id)
        if not line.checked
        and line.source is grocerySourceEnum.MANUAL
        and (ingredient_id := _line_ingredient(line, products_by_id)) is not None
        and ingredient_id not in used_ingredients
    ]

    missing = any(write.kind in ("create", "raise", "reset") for write in writes)
    return GenerationPlan(
        writes=writes,
        manual_conflicts=manual_conflicts,
        unresolved=unresolved,
        sufficient=not missing and not manual_conflicts and not unresolved,
        not_needed=not_needed,
    )


def _short_ingredients(plan: GenerationPlan, products: list[ProductInfo]) -> dict[int, str | None]:
    """The unit each ingredient the run was short of is counted in, by ingredient."""
    products_by_id = {product.id: product for product in products}
    short: dict[int, str | None] = {}
    raised = [write for write in plan.writes if write.kind in ("create", "raise", "reset")]
    for entry in [*raised, *plan.manual_conflicts]:
        if entry.product_id is not None:
            product = products_by_id[entry.product_id]
            short[product.ingredient_id] = product.containerUnit
        elif entry.ingredient_id is not None:
            short[entry.ingredient_id] = entry.unit
    return short


def _stock_covers(stock: list[Amount], uses: list[Amount], ingredient: IngredientInfo) -> bool:
    """Whether `stock` is surely enough for all `uses`; never when a use does not convert.

    Counted in the base unit of the last use. Stock that does not convert counts as none.
    """
    if _family_error(uses[-1]) is not None:
        return False
    assert uses[-1].unit is not None
    unit = _BASE_UNITS[unit_family(uses[-1].unit)]
    uncounted: list[UnresolvedAmount] = []
    used = _convert_total(uses, unit, ingredient, uncounted)
    return not uncounted and round(_convert_total(stock, unit, ingredient, []) - used, 4) >= 0


def advise_substitutes(
    plan: GenerationPlan,
    meals: list[MealSlot],
    links: list[NeedLine],
    replaceable: list[ReplaceableLine],
    ingredients: dict[int, IngredientInfo],
    products: list[ProductInfo],
    stock: list[StockRow],
    lines: list[ListLine],
    *,
    earlier_meals: list[MealSlot] | None = None,
    kept_meals: list[MealSlot] | None = None,
) -> list[SubstituteAdvice]:
    """Say what the pantry holds to replace the ingredients `plan` was short of (F41).

    The meals are those of `plan_generation`, `lines` the list as it was before the
    run. `ingredients`, `products` and `stock` must cover the short ingredients and
    every option. All swaps returned hold together: a substitute's stock counts once,
    after what every planned meal needs of it, and covers each time the recipe is
    cooked. Largest needs are replaced first, and no more of them than it takes to buy
    none of the ingredient. The rules and why: `plans/grocery-substitute-hints/`.
    """
    needed_meals = [*(earlier_meals or []), *meals]
    needed = _group_needs(needed_meals, links)
    kept = _group_needs([*needed_meals, *(kept_meals or [])], links)
    times = Counter(recipe_id for _date, _meal_of_day, recipe_id in _meal_keys(needed_meals))
    products_by_id = {product.id: product for product in products}
    listed = {_line_ingredient(line, products_by_id) for line in lines if not line.checked}
    short = _short_ingredients(plan, products)

    def advise(ingredient_id: int, unit: str, used: dict[int, list[Amount]]) -> SubstituteAdvice:
        """Advice for one ingredient; what it takes of the substitutes is added to `used`."""
        ingredient = ingredients[ingredient_id]
        on_hand = availability_from(products, stock, [], ingredient_id)
        # A line already on the list may also be for a later week's meals.
        remaining = list((kept if ingredient_id in listed else needed)[ingredient_id])

        def size(line: ReplaceableLine) -> float:
            amount = Amount(qty=line.need.qty or 0, unit=line.need.unit)
            return _convert_total([amount], unit, ingredient, []) * times[line.need.recipe_id]

        candidates = [
            line
            for line in replaceable
            if line.need.ingredient_id == ingredient_id
            and line.need.qty is not None
            and times[line.need.recipe_id] > 0
        ]
        swaps: list[Swap] = []
        buy_none = False
        for line in sorted(candidates, key=lambda line: (-size(line), line.need.recipe_id, line.need.order)):
            need, count = line.need, times[line.need.recipe_id]
            for option in sorted(line.options, key=lambda option: option.ingredient_id):
                if option.qty is None or not 0 < option.qty < math.inf:
                    continue
                uses = [
                    *kept.get(option.ingredient_id, []),
                    *used.get(option.ingredient_id, []),
                    Amount(qty=option.qty * count, unit=option.unit),
                ]
                option_stock = availability_from(products, stock, [], option.ingredient_id)
                if _stock_covers(option_stock, uses, ingredients[option.ingredient_id]):
                    break
            else:
                continue
            used.setdefault(option.ingredient_id, []).append(uses[-1])
            swaps.append(Swap(line=need, option=option, times=count))
            for _time in range(count):
                remaining.remove(Amount(qty=need.qty, unit=need.unit, recipe_id=need.recipe_id))
            buy_none = (
                all(_convertible(amount, unit, ingredient) for amount in remaining)
                and shortfall(remaining, on_hand, unit, ingredient).amount == 0
            )
            if buy_none:
                break
        return SubstituteAdvice(ingredient_id=ingredient_id, swaps=swaps, buy_none=buy_none)

    # Ingredients that need not be bought at all get the substitutes first.
    advice: dict[int, SubstituteAdvice] = {}
    used: dict[int, list[Amount]] = {}
    for only_buy_none in (True, False):
        for ingredient_id, unit in sorted(short.items()):
            if ingredient_id in advice or unit is None:
                continue
            used_after = {option_id: list(amounts) for option_id, amounts in used.items()}
            found = advise(ingredient_id, unit, used_after)
            if found.swaps and (found.buy_none or not only_buy_none):
                advice[ingredient_id] = found
                used = used_after
    return [advice[ingredient_id] for ingredient_id in sorted(advice)]
