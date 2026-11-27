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
