from dataclasses import dataclass
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload
from sqlmodel import Session, select

from database import get_session
from enums import grocerySourceEnum, unit_value
from models.grocery_list_item import (
    GroceryGenerateResult,
    GroceryListItem,
    GroceryListItemCreate,
    GroceryListItemPublic,
    GroceryListItemUpdate,
)
from models.ingredient import Ingredient
from models.meal_plan import MealPlan
from models.pantry import PantryItem
from models.product import Product
from models.recipe_ingredient import RecipeIngredientLink
from routers._utils import apply_update, is_fk_violation
from services.grocery_generation import (
    GenerationPlan,
    IngredientInfo,
    ListLine,
    MealSlot,
    NeedLine,
    ProductInfo,
    StockRow,
    plan_generation,
)

router = APIRouter(tags=["grocery_items"])

# Request-only fields of GroceryListItemUpdate, read by the check-off restock
# (F14); they are never set on the GroceryListItem row.
RESTOCK_FIELDS = frozenset({"restock_product_id", "restockQty"})


def _integrity_detail(exc: IntegrityError) -> str:
    if is_fk_violation(exc):
        return "Referenced product or ingredient does not exist."
    # Reachable: two concurrent POSTs for the same product/ingredient can both
    # miss the existing-line lookup, and the second then trips UNIQUE. The
    # detail tells the client to retry, which upserts onto the line the first
    # one created.
    if "UNIQUE" in str(exc.orig).upper():
        return "A grocery line for this product or ingredient already exists; retry to update it."
    return "Database integrity constraint violated."


@router.get("/grocery_items/", response_model=list[GroceryListItemPublic])
def read_grocery_items(*, session: Session = Depends(get_session), include_checked: bool = False):
    # Load every embedded product and ingredient in one extra SELECT each instead of one per line.
    query = (
        select(GroceryListItem)
        .options(selectinload(GroceryListItem.product), selectinload(GroceryListItem.ingredient))
        .order_by(GroceryListItem.id)
    )
    if not include_checked:
        query = query.where(GroceryListItem.checked == False)  # noqa: E712 — SQLAlchemy expression
    return session.exec(query).all()


@dataclass
class _GenerationInputs:
    """The week's rows as service inputs, plus the loaded list lines by id (DD-9).

    A plain dataclass, not a BaseModel: `lines_by_id` holds live ORM rows.
    """

    meals: list[MealSlot]
    links: list[NeedLine]
    ingredients: dict[int, IngredientInfo]
    products: list[ProductInfo]
    stock: list[StockRow]
    lines: list[ListLine]
    lines_by_id: dict[int, GroceryListItem]


def _load_generation_inputs(session: Session, start_date: date) -> _GenerationInputs:
    """Load the visible week in a fixed number of queries (no per-row queries)."""
    # Accepted (dd-261127-012): a start_date within 7 days of date.max overflows
    # here (OverflowError, a 500), the same idiom and limit as read_meal_plans.
    end_date = start_date + timedelta(days=7)
    meal_rows = session.exec(
        select(MealPlan).where(MealPlan.date >= start_date).where(MealPlan.date < end_date)
    ).all()
    meals = [
        MealSlot(date=meal.date, mealOfDay=meal.mealOfDay, recipe_id=meal.recipe_id, leftover=meal.leftover)
        for meal in meal_rows
    ]

    recipe_ids = {meal.recipe_id for meal in meal_rows}
    link_rows = session.exec(
        select(RecipeIngredientLink).where(RecipeIngredientLink.recipe_id.in_(recipe_ids))
    ).all()
    links = [
        NeedLine(
            recipe_id=link.recipe_id,
            ingredient_id=link.ingredient_id,
            order=link.order,
            qty=link.qty,
            unit=link.unit,
        )
        for link in link_rows
    ]

    ingredient_ids = {link.ingredient_id for link in link_rows}
    ingredient_rows = session.exec(select(Ingredient).where(Ingredient.id.in_(ingredient_ids))).all()
    ingredients = {
        ingredient.id: IngredientInfo(
            id=ingredient.id,
            density=ingredient.density,
            massUnit=unit_value(ingredient.massUnit),
            volumeUnit=unit_value(ingredient.volumeUnit),
        )
        for ingredient in ingredient_rows
    }

    # DD-2: the newest lastStocked over every pantry row, listed or archived; the
    # LEFT OUTER JOIN keeps never-stocked Products with lastStocked None.
    product_rows = session.exec(
        select(Product, func.max(PantryItem.lastStocked))
        .outerjoin(PantryItem, PantryItem.product_id == Product.id)
        .where(Product.ingredient_id.in_(ingredient_ids))
        .group_by(Product.id)
    ).all()
    products = [
        ProductInfo(
            id=product.id,
            ingredient_id=product.ingredient_id,
            containerSize=product.containerSize,
            containerUnit=unit_value(product.containerUnit),
            lastStocked=last_stocked,
        )
        for product, last_stocked in product_rows
    ]

    product_ids = {product.id for product in products}
    stock_rows = session.exec(
        select(PantryItem)
        .where(PantryItem.product_id.in_(product_ids))
        .where(PantryItem.listed == True)  # noqa: E712 — SQLAlchemy expression
    ).all()
    stock = [StockRow(product_id=item.product_id, qty=item.qty) for item in stock_rows]

    line_rows = session.exec(select(GroceryListItem)).all()
    lines = [
        ListLine(
            id=line.id,
            product_id=line.product_id,
            ingredient_id=line.ingredient_id,
            qty=line.qty,
            unit=unit_value(line.unit),
            checked=line.checked,
            source=line.source,
        )
        for line in line_rows
    ]
    lines_by_id = {line.id: line for line in line_rows}
    return _GenerationInputs(meals, links, ingredients, products, stock, lines, lines_by_id)


def _apply_plan(session: Session, plan: GenerationPlan, lines_by_id: dict[int, GroceryListItem]) -> list[int]:
    """Apply the plan's writes, flush once and return the written ids in plan order (DD-8)."""
    written: list[GroceryListItem] = []
    for write in plan.writes:
        if write.kind == "create":
            line = GroceryListItem(
                product_id=write.product_id,
                ingredient_id=write.ingredient_id,
                qty=write.qty,
                unit=write.unit,
                checked=False,
                source=grocerySourceEnum.GENERATED,
            )
            session.add(line)
        else:
            # raise/reset always name a line the loader returned.
            line = lines_by_id[write.line_id]
            line.qty = write.qty
            if write.kind == "reset":
                line.checked = False
                line.source = grocerySourceEnum.GENERATED
                if line.ingredient_id is not None:
                    line.unit = write.unit
        written.append(line)
    session.flush()
    return [line.id for line in written]


@router.post("/grocery_items/generate", response_model=GroceryGenerateResult)
def generate_grocery_items(*, session: Session = Depends(get_session), start_date: date = Query()):
    # A fixed collection-level path: no trailing slash, and the literal must
    # match exactly so the `/api` proxy never sees a 307 redirect.
    inputs = _load_generation_inputs(session, start_date)
    plan = plan_generation(
        inputs.meals, inputs.links, inputs.ingredients, inputs.products, inputs.stock, inputs.lines
    )
    # Accepted lost-update race (DD-15): a user edit that lands between the load
    # above and the commit below can be overwritten; the user can re-edit it.
    # Likewise a line deleted by another request between the load and the flush
    # raises StaleDataError, or between the commit and the re-select a KeyError;
    # both are a 500 and the user retries (accepted 2026-11-27, dd-261127-013).
    try:
        written_ids = _apply_plan(session, plan, inputs.lines_by_id)
        session.commit()
    except IntegrityError as exc:
        # The flush can trip UNIQUE when a concurrent request created the same line.
        session.rollback()
        raise HTTPException(status_code=409, detail=_integrity_detail(exc)) from exc

    lines: list[GroceryListItemPublic] = []
    if written_ids:
        reloaded = session.exec(
            select(GroceryListItem)
            .options(selectinload(GroceryListItem.product), selectinload(GroceryListItem.ingredient))
            .where(GroceryListItem.id.in_(written_ids))
        ).all()
        by_id = {line.id: line for line in reloaded}
        lines = [GroceryListItemPublic.model_validate(by_id[line_id]) for line_id in written_ids]
    return GroceryGenerateResult(
        lines=lines,
        manualConflicts=plan.manual_conflicts,
        unresolved=plan.unresolved,
        sufficient=plan.sufficient,
        reset=[write.line_id for write in plan.writes if write.kind == "reset"],
    )


@router.post("/grocery_item", response_model=GroceryListItemPublic)
def create_grocery_item(*, session: Session = Depends(get_session), grocery_item: GroceryListItemCreate):
    if grocery_item.product_id is not None:
        lookup = select(GroceryListItem).where(GroceryListItem.product_id == grocery_item.product_id)
    else:
        lookup = select(GroceryListItem).where(GroceryListItem.ingredient_id == grocery_item.ingredient_id)
    db_item = session.exec(lookup).first()
    if db_item is not None:
        # A manual add sets the quantity, never sums onto it, and
        # re-shows a line that was already checked off as bought.
        db_item.qty = grocery_item.qty
        db_item.unit = grocery_item.unit
        db_item.checked = False
        db_item.source = grocerySourceEnum.MANUAL
    else:
        db_item = GroceryListItem.model_validate(grocery_item)
    try:
        session.add(db_item)
        session.commit()
        session.refresh(db_item)
        return db_item
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=_integrity_detail(exc)) from exc


# No single-item GET /grocery_item/{id}, unlike the other routers: F12 and F13 read the list.
@router.put("/grocery_item/{grocery_item_id}", response_model=GroceryListItemPublic)
def update_grocery_item(
    *,
    session: Session = Depends(get_session),
    grocery_item_id: int,
    grocery_item_data: GroceryListItemUpdate,
):
    db_item = session.get(GroceryListItem, grocery_item_id)
    if not db_item:
        raise HTTPException(status_code=404, detail="Grocery item not found.")
    changes = grocery_item_data.model_dump(exclude_unset=True)
    if "unit" in changes and db_item.product_id is not None:
        raise HTTPException(status_code=422, detail="Product lines have no unit.")
    apply_update(db_item, grocery_item_data, exclude=RESTOCK_FIELDS)
    if changes.keys() & {"qty", "unit"}:
        # A quantity the user touched is user-owned, so generation (F12) never
        # rewrites it; toggling `checked` alone leaves `source` alone.
        db_item.source = grocerySourceEnum.MANUAL
    try:
        session.add(db_item)
        session.commit()
        session.refresh(db_item)
        return db_item
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=_integrity_detail(exc)) from exc


@router.delete("/grocery_item/{grocery_item_id}", response_model=GroceryListItemPublic)
def delete_grocery_item(*, session: Session = Depends(get_session), grocery_item_id: int):
    db_item = session.get(GroceryListItem, grocery_item_id)
    if not db_item:
        raise HTTPException(status_code=404, detail="Grocery item not found.")
    # Serialize before deleting: the embedded product/ingredient cannot
    # lazy-load from a deleted, expired instance after commit.
    public = GroceryListItemPublic.model_validate(db_item)
    session.delete(db_item)
    session.commit()
    return public
