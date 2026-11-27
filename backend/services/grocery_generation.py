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

from datetime import date

from pydantic import BaseModel

from enums import grocerySourceEnum
from services.unit_conversion import convert_quantity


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
    # convert_quantity rejects non-finite amounts; ~1e308 sums unguarded (2026-11-27, dd-261127-008)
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
