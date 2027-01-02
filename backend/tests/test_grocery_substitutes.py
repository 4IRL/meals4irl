"""F41: generating the grocery list names what the pantry holds to replace a short ingredient.

The rules are in `plans/grocery-substitute-hints/grocery-substitute-hints.md`. Every test talks to the
real endpoint. `TODAY` is a Wednesday, so `THIS_WEEK` (a Sunday) has days on both sides of it.
"""

import random
from datetime import date, timedelta

import pytest
from sqlalchemy import text
from sqlmodel import Session, SQLModel, delete, select

from enums import grocerySourceEnum
from models.grocery_list_item import GroceryListItem
from models.ingredient import Ingredient
from models.meal_plan import MealPlan
from models.pantry import PantryItem
from models.product import Product
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_ingredient_substitute import RecipeIngredientSubstitute
from models.recipe_kind import RecipeKind
from models.user import User

TODAY = date(2027, 1, 6)
THIS_WEEK = date(2027, 1, 3)
NEXT_WEEK = THIS_WEEK + timedelta(days=7)
MANUAL, GENERATED = grocerySourceEnum.MANUAL, grocerySourceEnum.GENERATED
BUTTER, OIL, MARGARINE, LARD = 1, 2, 3, 4

Amount = tuple[float | None, str | None]


@pytest.fixture(autouse=True)
def _kitchen(monkeypatch: pytest.MonkeyPatch, session: Session) -> None:
    """Ingredients 1 to 4; oil weighs 0.9 g per mL, the others convert between mass units only."""
    monkeypatch.setattr("routers.grocery_items._today", lambda: TODAY)
    session.add_all([RecipeKind(name="Dinner", color="#000000"), User(name="Ana"), User(name="Ben")])
    for ingredient_id, name in enumerate(["butter", "oil", "margarine", "lard"], start=1):
        density = {"density": 0.9, "massUnit": "g", "volumeUnit": "mL"} if name == "oil" else {}
        session.add(Ingredient(id=ingredient_id, name=name, **density))
    session.commit()


def _add(session: Session, row: SQLModel) -> int:
    session.add(row)
    session.commit()
    return row.id  # type: ignore[attr-defined]


def _recipe(session: Session, title: str, *needs: tuple[int, Amount, dict[int, Amount]]) -> int:
    """A recipe of (ingredient, amount, {substitute: amount}) lines."""
    recipe_id = _add(session, Recipe(title=title, recipe_kind_id=1))
    for order, (ingredient_id, (qty, unit), substitutes) in enumerate(needs):
        link = RecipeIngredientLink(recipe_id=recipe_id, ingredient_id=ingredient_id, order=order, qty=qty, unit=unit)
        link_id = _add(session, link)
        for substitute_id, (sub_qty, sub_unit) in substitutes.items():
            session.add(
                RecipeIngredientSubstitute(
                    recipe_ingredient_id=link_id, substitute_id=substitute_id, qty=sub_qty, unit=sub_unit
                )
            )
        session.commit()
    return recipe_id


def _meal(session: Session, day: date, recipe_id: int, **fields: object) -> int:
    return _add(session, MealPlan(**{"date": day, "mealOfDay": "Dinner", "recipe_id": recipe_id, "user_id": 1, **fields}))


def _stock(session: Session, ingredient_id: int, size: float, unit: str = "g", qty: float = 1, **fields: object) -> int:
    product_id = _add(session, Product(name="Pack", ingredient_id=ingredient_id, containerSize=size, containerUnit=unit))
    _add(session, PantryItem(product_id=product_id, qty=qty, lastStocked=THIS_WEEK, **fields))
    return product_id


def _generate(client, week: date = THIS_WEEK) -> dict:
    response = client.post("/grocery_items/generate", params={"start_date": week.isoformat(), "take_off": True})
    assert response.status_code == 200, response.text
    return response.json()


def _advice(client, week: date = THIS_WEEK) -> list[tuple[str, list[tuple[str, str, int]], bool]]:
    """(ingredient, [(recipe, substitute, times)], buyNone) for each ingredient named."""
    return [
        (
            entry["ingredient"]["name"],
            [(swap["recipeTitle"], swap["substitute"]["name"], swap["times"]) for swap in entry["swaps"]],
            entry["buyNone"],
        )
        for entry in _generate(client, week)["substitutes"]
    ]


OIL_FOR_BUTTER = (BUTTER, (100, "g"), {OIL: (80, "mL")})


def test_names_the_substitute_and_still_adds_the_ingredient(client, session: Session):
    recipe_id = _recipe(session, "Cake", OIL_FOR_BUTTER)
    _meal(session, TODAY, recipe_id)
    _stock(session, OIL, 500, "mL")
    body = _generate(client)
    assert [(line["ingredient_id"], line["qty"]) for line in body["lines"]] == [(BUTTER, 100)]
    assert not body["sufficient"]
    [entry] = body["substitutes"]
    assert entry["ingredient"]["name"] == "butter" and entry["buyNone"]
    [swap] = entry["swaps"]
    assert swap.pop("substitute")["name"] == "oil"
    assert swap == {
        "recipe_id": recipe_id, "recipeTitle": "Cake", "qty": 100, "unit": "g",
        "substituteQty": 80, "substituteUnit": "mL", "times": 1,
    }
    # The list covers the butter now, so nothing is short any more.
    assert _generate(client)["substitutes"] == []


@pytest.mark.parametrize(("size", "unit", "found"), [(80, "mL", True), (79, "mL", False), (72, "g", True), (71, "g", False)])
def test_stock_must_cover_the_substitutes_own_amount(client, session: Session, size: float, unit: str, found: bool):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER))
    _stock(session, OIL, size, unit)
    assert bool(_advice(client)) is found


@pytest.mark.parametrize("amount", [(None, None), (80, None), (None, "mL"), (2, "x"), (0, "mL"), (-5, "mL"), (1, "glug")])
def test_an_amount_that_cannot_be_compared_is_no_suggestion(client, session: Session, amount: Amount):
    _meal(session, TODAY, _recipe(session, "Cake", (BUTTER, (100, "g"), {OIL: amount})))
    _stock(session, OIL, 500, "mL")
    assert _advice(client) == []


def test_only_listed_stock_counts(client, session: Session):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER))
    _stock(session, OIL, 500, "mL", listed=False)
    _add(session, GroceryListItem(ingredient_id=OIL, qty=500, unit="mL"))
    assert _advice(client) == []


@pytest.mark.parametrize(("days", "found"), [(0, True), (-1, False)])
def test_expired_stock_is_not_offered(client, session: Session, days: int, found: bool):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER))
    _stock(session, OIL, 500, "mL", expiryDate=TODAY + timedelta(days=days))
    assert bool(_advice(client)) is found


@pytest.mark.parametrize(("good_until", "found"), [(2, True), (1, False)])
def test_stock_must_last_until_the_day_of_the_meal(client, session: Session, good_until: int, found: bool):
    cake = _recipe(session, "Cake", OIL_FOR_BUTTER)
    _meal(session, TODAY, cake)
    _meal(session, TODAY + timedelta(days=2), cake)
    _stock(session, OIL, 500, "mL", expiryDate=TODAY + timedelta(days=good_until))
    assert bool(_advice(client)) is found


def test_packs_go_to_the_meals_they_last_for(client, session: Session):
    cake = _recipe(session, "Cake", OIL_FOR_BUTTER)
    _meal(session, TODAY, cake)
    _meal(session, TODAY + timedelta(days=2), cake)
    _meal(session, NEXT_WEEK, _recipe(session, "Salad", (OIL, (300, "mL"), {})))
    _stock(session, OIL, 80, "mL", expiryDate=TODAY)
    fresh = _stock(session, OIL, 380, "mL")
    assert _advice(client) == [("butter", [("Cake", "oil", 2)], True)]
    session.exec(delete(GroceryListItem))  # type: ignore[call-overload]
    session.get(Product, fresh).containerSize = 379  # next week's salad needs the rest
    session.commit()
    assert _advice(client) == []


def test_a_pack_the_list_counts_for_a_later_meal_is_not_offered(client, session: Session):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER))
    _meal(session, NEXT_WEEK, _recipe(session, "Salad", (OIL, (100, "mL"), {})))
    # It goes off before the salad, but Generate does not look at dates and would ask for more oil.
    _stock(session, OIL, 179, "mL", expiryDate=TODAY)
    assert _advice(client) == []


def test_a_swap_that_turns_out_not_to_help_is_left_out(client, session: Session):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER))
    _meal(session, TODAY + timedelta(days=2), _recipe(session, "Pie", (BUTTER, (50, "g"), {OIL: (40, "mL")})))
    _stock(session, OIL, 500, "mL")
    # Enough for the cake today, and gone before the pie: replacing it in the cake would not help.
    _stock(session, BUTTER, 100, expiryDate=TODAY)
    assert _advice(client) == [("butter", [("Pie", "oil", 1)], True)]


def test_butter_that_goes_off_before_the_meal_does_not_count_as_covered(client, session: Session):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER))
    _meal(session, TODAY + timedelta(days=2), _recipe(session, "Pie", (BUTTER, (50, "g"), {})))
    butter = _stock(session, BUTTER, 60, expiryDate=TODAY + timedelta(days=1))
    _stock(session, OIL, 500, "mL")
    assert _advice(client) == [("butter", [("Cake", "oil", 1)], False)]
    session.exec(delete(GroceryListItem))  # type: ignore[call-overload]
    session.exec(select(PantryItem).where(PantryItem.product_id == butter)).one().expiryDate = TODAY + timedelta(days=2)
    session.commit()
    assert _advice(client) == [("butter", [("Cake", "oil", 1)], True)]


@pytest.mark.parametrize(("butter", "buy_none"), [(0, False), (20, False), (21, True)])
def test_butter_to_taste_needs_some_left_over(client, session: Session, butter: float, buy_none: bool):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER, (BUTTER, (None, None), {OIL: (5, "mL")})))
    _meal(session, TODAY, _recipe(session, "Pie", (BUTTER, (20, "g"), {OIL: (20, "mL")})), mealOfDay="Lunch")
    _stock(session, OIL, 90, "mL")
    if butter:
        _stock(session, BUTTER, butter)
    assert _advice(client) == [("butter", [("Cake", "oil", 1)], buy_none)]


def test_no_suggestion_without_a_shortfall_or_from_another_recipe(client, session: Session):
    _meal(session, TODAY, _recipe(session, "Cake", (BUTTER, (100, "g"), {}), (LARD, (50, "g"), {OIL: (10, "mL")})))
    _recipe(session, "Not planned", OIL_FOR_BUTTER)
    _meal(session, TODAY, _recipe(session, "Left over", OIL_FOR_BUTTER), leftover=True)
    _stock(session, OIL, 500, "mL")
    _stock(session, LARD, 500)
    assert _advice(client) == []


@pytest.mark.parametrize(
    ("day", "need", "found"),
    [
        (TODAY, (20, "mL"), True),
        (TODAY, (21, "mL"), False),
        (NEXT_WEEK, (21, "mL"), False),  # planned, though not generated yet
        (THIS_WEEK - timedelta(days=1), (21, "mL"), True),
        (TODAY, (1, "x"), False),  # nobody can say how much that is
        (TODAY, (None, None), True),  # to taste counts as nothing, as everywhere
    ],
)
def test_stock_another_meal_needs_is_not_offered(client, session: Session, day: date, need: Amount, found: bool):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER))
    _meal(session, day, _recipe(session, "Salad", (OIL, need, {})), mealOfDay="Lunch")
    _stock(session, OIL, 100, "mL")
    assert bool(_advice(client)) is found


@pytest.mark.parametrize(("size", "found"), [(160, True), (159, False)])
def test_a_recipe_cooked_twice_needs_the_substitute_twice(client, session: Session, size: float, found: bool):
    cake = _recipe(session, "Cake", OIL_FOR_BUTTER)
    _meal(session, TODAY, cake)
    _meal(session, TODAY, cake, user_id=2)  # the same meal, shared
    _meal(session, TODAY + timedelta(days=1), cake)
    _stock(session, OIL, size, "mL")
    assert _advice(client) == ([("butter", [("Cake", "oil", 2)], True)] if found else [])


def test_recipes_share_the_stock_and_the_rest_is_still_to_buy(client, session: Session):
    for title, grams in (("Bread", 50), ("Cake", 100), ("Pie", 60)):
        _meal(session, TODAY, _recipe(session, title, (BUTTER, (grams, "g"), {OIL: (grams, "mL")})))
    _stock(session, OIL, 150, "mL")
    assert _advice(client) == [("butter", [("Cake", "oil", 1), ("Bread", "oil", 1)], False)]


def test_butter_in_the_house_is_used_before_more_is_replaced(client, session: Session):
    for title, grams in (("Bread", 50), ("Cake", 100), ("Pie", 60)):
        _meal(session, TODAY, _recipe(session, title, (BUTTER, (grams, "g"), {OIL: (grams, "mL")})))
    _stock(session, OIL, 1000, "mL")
    _stock(session, BUTTER, 110)
    assert _advice(client) == [("butter", [("Cake", "oil", 1)], True)]


def test_a_line_already_listed_may_be_for_a_later_week(client, session: Session):
    cake, pie = _recipe(session, "Cake", OIL_FOR_BUTTER), _recipe(session, "Pie", (BUTTER, (30, "g"), {}))
    _meal(session, NEXT_WEEK, pie)
    _stock(session, OIL, 500, "mL")
    _generate(client, NEXT_WEEK)
    _meal(session, TODAY, cake)
    _meal(session, TODAY, cake, mealOfDay="Lunch")
    # The list's 30 g are next week's: "no butter to buy" would lose them.
    assert _advice(client) == [("butter", [("Cake", "oil", 2)], False)]


@pytest.mark.parametrize("qty", [10, 90])
def test_a_line_the_user_set_too_low(client, session: Session, qty: float):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER))
    line_id = _add(session, GroceryListItem(ingredient_id=BUTTER, qty=qty, unit="g", source=MANUAL))
    _stock(session, OIL, 500, "mL")
    assert _advice(client) == [("butter", [("Cake", "oil", 1)], True)]
    assert session.get(GroceryListItem, line_id).qty == qty


def test_ingredients_that_need_not_be_bought_get_the_substitute_first(client, session: Session):
    cake = (BUTTER, (100, "g"), {OIL: (80, "mL")})
    _meal(session, TODAY, _recipe(session, "Cake", cake, (BUTTER, (10, "g"), {}), (LARD, (50, "g"), {OIL: (80, "mL")})))
    _stock(session, OIL, 100, "mL")
    assert _advice(client) == [("lard", [("Cake", "oil", 1)], True)]


def test_the_first_substitute_that_is_enough_is_named(client, session: Session):
    amounts = {OIL: (80, "mL"), MARGARINE: (100, "g"), LARD: (90, "g")}
    _meal(session, TODAY, _recipe(session, "Cake", (BUTTER, (100, "g"), amounts)))
    _stock(session, OIL, 10, "mL")
    _stock(session, MARGARINE, 1, "kg")
    _stock(session, LARD, 1, "kg")
    assert _advice(client) == [("butter", [("Cake", "margarine", 1)], True)]


def test_a_need_that_does_not_convert_is_never_called_covered(client, session: Session):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER, (BUTTER, (1, "cup"), {})))
    _stock(session, OIL, 500, "mL")
    assert _advice(client) == [("butter", [("Cake", "oil", 1)], False)]


def test_the_advice_is_worked_out_after_the_commit_and_its_failure_costs_nothing(
    client, session: Session, monkeypatch: pytest.MonkeyPatch
):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER))
    _stock(session, OIL, 500, "mL")
    open_transactions = []

    def broken(*_args: object, **_kwargs: object) -> None:
        open_transactions.append(session.in_transaction())
        raise RuntimeError("bug")

    monkeypatch.setattr("routers.grocery_items.advise_substitutes", broken)
    body = _generate(client)
    assert open_transactions == [False]
    assert ([line["qty"] for line in body["lines"]], body["substitutes"]) == ([100], [])



@pytest.mark.parametrize("change", ["UPDATE product SET containerUnit = 'jar'", "UPDATE ingredient SET massUnit = 'lb' WHERE id = 2"])
def test_a_stored_unit_the_app_does_not_know_costs_the_advice_not_the_list(client, session: Session, change: str):
    _meal(session, TODAY, _recipe(session, "Cake", OIL_FOR_BUTTER))
    _stock(session, OIL, 500, "mL")
    session.exec(text(change))
    session.commit()
    session.expire_all()
    body = _generate(client)
    assert ([line["qty"] for line in body["lines"]], body["substitutes"]) == ([100], [])

# --- random households ----------------------------------------------------------

GRAMS = {BUTTER: {"g": 1, "kg": 1000}, OIL: {"g": 1, "kg": 1000, "mL": 0.9, "cup": 236.588 * 0.9}}
GRAMS[MARGARINE] = GRAMS[LARD] = GRAMS[BUTTER]


def _grams(ingredient_id: int, qty: float, unit: str | None) -> float | None:
    """The model's own conversion; None for an amount nobody can compare."""
    return qty * GRAMS[ingredient_id][unit] if unit in GRAMS[ingredient_id] else None


def _random_amount(rng: random.Random) -> Amount:
    if rng.random() < 0.08:
        return rng.choice([(None, None), (None, None), (None, "g"), (2, None), (1, "x"), (1, "cup")])
    return rng.choice([(rng.randrange(10, 400, 10), "g"), (rng.choice([0.1, 0.25]), "kg"), (rng.randrange(10, 400, 10), "g")])


def _random_household(rng: random.Random, session: Session) -> list[tuple[int, int, float | None, str | None]]:
    """Fills the database and returns (line, substitute, amount, unit) rows, not stored yet."""
    # Two ingredients run short beside two with some to spare; which ones, is drawn.
    scarce = rng.sample(range(1, 5), 2)
    for ingredient_id in range(1, 5):
        for _product in range(rng.choice([0, 1]) if ingredient_id in scarce else rng.choice([1, 2])):
            _stock(
                session, ingredient_id, rng.choice([50, 200] if ingredient_id in scarce else [400, 700, 1000]), "g",
                qty=rng.choice([0.5, 1, 1, 2]), listed=rng.random() < 0.9,
                expiryDate=rng.choice([None, None, None, TODAY + timedelta(days=rng.randrange(-2, 12))]),
            )
    substitutes = []
    for recipe in range(4):
        ids = [rng.choice([*scarce, *scarce, *range(1, 5)]) for _line in range(rng.randint(1, 4))]
        recipe_id = _recipe(session, f"R{recipe}", *((ingredient_id, _random_amount(rng), {}) for ingredient_id in ids))
        for link in session.exec(select(RecipeIngredientLink).where(RecipeIngredientLink.recipe_id == recipe_id)).all():
            others = [ingredient_id for ingredient_id in range(1, 5) if ingredient_id != link.ingredient_id]
            for substitute_id in rng.sample(others, rng.choice([0, 1, 2, 3])):
                qty, unit = _random_amount(rng)
                unit = "mL" if substitute_id == OIL and unit == "g" and rng.random() < 0.5 else unit
                substitutes.append((link.id, substitute_id, qty, unit))
    for _meal_count in range(rng.randint(1, 6)):
        day = THIS_WEEK + timedelta(days=rng.randrange(-3, 17))
        recipe_id, leftover = rng.randint(1, 4), rng.random() < 0.1
        for user_id in rng.choice([[1], [1, 2]]):
            _meal(session, day, recipe_id, mealOfDay=rng.choice(["Lunch", "Dinner"]), user_id=user_id, leftover=leftover)
    targets = [{"ingredient_id": ingredient_id, "unit": "g"} for ingredient_id in range(1, 5)]
    targets += [{"product_id": product_id} for product_id in session.exec(select(Product.id)).all()]
    for target in rng.sample(targets, rng.randint(0, 4)):
        qty = rng.randint(1, 3) if "product_id" in target else rng.randrange(10, 300)
        checked, source = rng.random() < 0.3, rng.choice([MANUAL, GENERATED])
        _add(session, GroceryListItem(**target, qty=qty, checked=checked, source=source))
    return substitutes


def _rows(session: Session, model: type[SQLModel]) -> list[dict]:
    session.expire_all()
    return [row.model_dump(warnings=False) for row in session.exec(select(model).order_by(model.id)).all()]  # type: ignore[attr-defined]


class _Model:
    """What the plan document says about the pantry and the plan, from the rows before a generate."""

    def __init__(self, session: Session, week: date) -> None:
        self.products = {row["id"]: row for row in _rows(session, Product)}
        self.links = _rows(session, RecipeIngredientLink)
        self.options = {
            (sub.recipe_ingredient_id, sub.substitute_id): (sub.qty, sub.unit)
            for sub in session.exec(select(RecipeIngredientSubstitute)).all()
        }
        # [last good day, grams] of each pack
        self.packs: dict[int, list[tuple[date, float]]] = {ingredient_id: [] for ingredient_id in range(1, 5)}
        for row in _rows(session, PantryItem):
            if row["listed"] and (row["expiryDate"] is None or row["expiryDate"] >= TODAY):
                product = self.products[row["product_id"]]
                grams = row["qty"] * product["containerSize"]
                self.packs[product["ingredient_id"]].append((row["expiryDate"] or date.max, grams))
        self.lines = {row["id"]: row for row in _rows(session, GroceryListItem)}
        self.listed = {self.ingredient(row) for row in self.lines.values() if not row["checked"]}
        cooked = {(row["date"], row["mealOfDay"], row["recipe_id"]) for row in _rows(session, MealPlan) if not row["leftover"]}
        in_week = {meal for meal in cooked if week <= meal[0] < week + timedelta(days=7)}
        self.needed = in_week | {meal for meal in cooked if TODAY <= meal[0] < week}
        self.kept = in_week | {meal for meal in cooked if meal[0] >= THIS_WEEK}

    def days(self, recipe_id: int) -> list[date]:
        return [meal[0] for meal in self.needed if meal[2] == recipe_id]

    def ingredient(self, line: dict) -> int:
        return line["ingredient_id"] or self.products[line["product_id"]]["ingredient_id"]

    def uses(self, ingredient_id: int, cooked: set, replaced: set[int], taste: float = 0) -> list[tuple[date, float]] | None:
        """(day, grams) of each use in those meals, None when one cannot be compared. `replaced` lines count
        for the later meals only; an amount "to taste" counts as `taste` grams."""
        uses = []
        for link in self.links:
            for meal in cooked:
                if link["ingredient_id"] != ingredient_id or link["recipe_id"] != meal[2]:
                    continue
                if link["id"] in replaced and meal in self.needed:
                    continue
                grams = taste if link["qty"] is None else _grams(ingredient_id, link["qty"], link["unit"])
                if grams is None:
                    return None
                uses.append((meal[0], grams))
        return uses

    def serve(self, ingredient_id: int, uses: list[tuple[date, float]]) -> list[tuple[date, float]]:
        """Cooks day by day, from the pack that goes off first; returns what each use got."""
        packs = sorted(self.packs[ingredient_id])
        got = []
        for day, grams in sorted(uses):
            served = 0.0
            for index, (last_day, left) in enumerate(packs):
                if last_day >= day:
                    taken = min(left, grams - served)
                    packs[index] = (last_day, left - taken)
                    served += taken
            got.append((day, served))
        return got

    def enough(self, ingredient_id: int, extra: list[tuple[date, float]]) -> bool:
        """Whether the `extra` uses get all they need, all before them too, and no planned use loses anything."""
        planned = self.uses(ingredient_id, self.kept, set())
        if planned is None:
            return False
        until = max(day for day, _grams in extra)
        all_uses = [*planned, *extra]
        if sum(grams for _day, grams in all_uses) > sum(grams for _day, grams in self.packs[ingredient_id]) + 1e-3:
            return False
        got = self.serve(ingredient_id, all_uses)
        early = sum(grams for day, grams in all_uses if day <= until)
        total = sum(grams for _day, grams in self.serve(ingredient_id, planned)) + sum(grams for _day, grams in extra)
        return (
            sum(grams for day, grams in got if day <= until) >= early - 1e-3
            and sum(grams for _day, grams in got) >= total - 1e-3
        )

    def buy_none(self, ingredient_id: int, replaced: set[int]) -> bool:
        cooked = self.kept if ingredient_id in self.listed else self.needed
        uses = self.uses(ingredient_id, cooked, replaced, taste=0.05)
        if uses is None:
            return False
        return sum(grams for _day, grams in self.serve(ingredient_id, uses)) >= sum(grams for _day, grams in uses) - 1e-3


def _check_advice(model: _Model, body: dict) -> dict[int, tuple[bool, dict[int, int]]]:
    """Returns {ingredient: (buyNone, {replaced line: substitute})}."""
    short = {model.ingredient(line) for line in body["lines"]}
    short |= {model.ingredient(model.lines[entry["grocery_item_id"]]) for entry in body["manualConflicts"]}
    used: dict[int, list[tuple[date, float]]] = {ingredient_id: [] for ingredient_id in range(1, 5)}
    found: dict[int, tuple[bool, dict[int, int]]] = {}
    for entry in body["substitutes"]:
        replaced: dict[int, int] = {}
        for swap in entry["swaps"]:
            substitute_id = swap["substitute"]["id"]
            amount = (swap["substituteQty"], swap["substituteUnit"])
            # A line of the recipe with exactly these amounts, not named before.
            link_id = next(
                link["id"]
                for link in model.links
                if (link["recipe_id"], link["ingredient_id"], link["qty"], link["unit"])
                == (swap["recipe_id"], entry["ingredient"]["id"], swap["qty"], swap["unit"])
                and model.options.get((link["id"], substitute_id)) == amount
                and link["id"] not in replaced
            )
            assert swap["times"] == len(model.days(swap["recipe_id"])) > 0
            used[substitute_id] += [(day, _grams(substitute_id, *amount)) for day in model.days(swap["recipe_id"])]
            replaced[link_id] = substitute_id
        found[entry["ingredient"]["id"]] = (entry["buyNone"], replaced)
    assert found.keys() <= short and all(replaced for _none, replaced in found.values())
    # Everything named can be done together.
    assert all(model.enough(ingredient_id, uses) for ingredient_id, uses in used.items() if uses)

    for ingredient_id in short:
        buy_none, replaced = found.get(ingredient_id, (False, {}))
        assert buy_none is (bool(replaced) and model.buy_none(ingredient_id, set(replaced)))
        if buy_none:
            # And no swap is asked for in vain.
            assert not any(model.buy_none(ingredient_id, replaced.keys() - {link_id}) for link_id in replaced)
            continue
        # Nothing that would fit as well was left out.
        for (link_id, substitute_id), (qty, unit) in model.options.items():
            link = next(link for link in model.links if link["id"] == link_id)
            days = model.days(link["recipe_id"])
            if link["ingredient_id"] != ingredient_id or link_id in replaced or not days or None in (link["qty"], qty):
                continue
            grams = _grams(substitute_id, qty, unit)
            assert grams is None or grams <= 0 or not model.enough(
                substitute_id, [*used[substitute_id], *((day, grams) for day in days)]
            )
    return found


# Raise the range to run more households.
@pytest.mark.parametrize("seed", range(120))
def test_random_household_writes_the_same_and_matches_the_model(client, session: Session, seed: int):
    rng = random.Random(seed)
    substitutes = _random_household(rng, session)
    week = rng.choice([THIS_WEEK, NEXT_WEEK, THIS_WEEK - timedelta(days=7)])
    before = _rows(session, GroceryListItem)
    known = {row["id"] for row in before}

    def outcome(body: dict) -> tuple:
        """The answer and the stored rows; a new line's number may differ."""

        def plain(value: object) -> object:
            if isinstance(value, dict):
                fresh = "source" in value and value["id"] not in known
                return {key: "new" if fresh and key == "id" else plain(item) for key, item in value.items()}
            return [plain(item) for item in value] if isinstance(value, list) else value

        tables = (GroceryListItem, PantryItem, Product, RecipeIngredientLink, MealPlan, Ingredient)
        return plain({**body, "substitutes": []}), [plain(_rows(session, model)) for model in tables]

    without = _generate(client, week)
    assert without["substitutes"] == []
    expected = outcome(without)
    session.exec(delete(GroceryListItem))  # type: ignore[call-overload]
    session.add_all([GroceryListItem(**row) for row in before])
    session.add_all(
        [
            RecipeIngredientSubstitute(recipe_ingredient_id=link_id, substitute_id=substitute_id, qty=qty, unit=unit)
            for link_id, substitute_id, qty, unit in substitutes
        ]
    )
    session.commit()
    model = _Model(session, week)
    body = _generate(client, week)
    assert outcome(body) == expected

    # Do as advised, and take what need not be bought off the list: generation asks for neither.
    found = _check_advice(model, body)
    skipped = {ingredient_id for ingredient_id, (buy_none, _replaced) in found.items() if buy_none}
    for _buy_none, replaced in found.values():
        for link_id, substitute_id in replaced.items():
            link = session.get(RecipeIngredientLink, link_id)
            link.ingredient_id = substitute_id
            link.qty, link.unit = model.options[(link_id, substitute_id)]
    for line in session.exec(select(GroceryListItem)).all():
        if model.ingredient(line.model_dump(warnings=False)) in skipped:
            session.delete(line)
    session.commit()
    again = _generate(client, week)
    asked = {model.ingredient(line) for line in again["lines"]}
    assert not asked & (skipped | {substitute_id for _none, replaced in found.values() for substitute_id in replaced.values()})
