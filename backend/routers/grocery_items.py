import logging
from dataclasses import dataclass
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, delete, func, or_, update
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
    GroceryLowered,
    GrocerySubstitutes,
    GrocerySwap,
)
from models.ingredient import Ingredient, IngredientPublic
from models.meal_plan import MealPlan
from models.pantry import PantryItem
from models.pantry_restock import PantryRestock
from models.product import Product
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_ingredient_substitute import RecipeIngredientSubstitute
from routers._utils import apply_update, is_fk_violation
from services import line_ids  # noqa: F401 — registers the id numbering of new lines
from services.grocery_generation import (
    GenerationPlan,
    IngredientInfo,
    LineWrite,
    ListLine,
    MealSlot,
    NeedLine,
    ProductInfo,
    ReplaceableLine,
    StockRow,
    SubstituteOption,
    advise_substitutes,
    plan_generation,
    short_ingredients,
)
from services.pantry_restock import RestockRecord, StockRowState, plan_restock, plan_reversal

logger = logging.getLogger("uvicorn")

router = APIRouter(tags=["grocery_items"])

# Request-only fields of GroceryListItemUpdate, read by the check-off restock
# (F14); they are never set on the GroceryListItem row.
RESTOCK_FIELDS = frozenset({"restock_product_id", "restockQty"})


def _today() -> date:
    # "Today" for the check-off restock and for generation; monkeypatched in tests.
    return date.today()


def _lock_for_write(session: Session) -> None:
    """Take SQLite's write lock before anything is read (F55).

    Every write here starts with it, so two devices run one after the other and
    each acts on what the other stored: generation never lowers or deletes a line
    that was just edited or checked off. An UPDATE takes the lock also when it
    matches no row, and id 0 never exists.
    """
    session.connection().execute(
        update(GroceryListItem).where(GroceryListItem.id == 0).values(qty=GroceryListItem.qty)
    )


def _integrity_detail(exc: IntegrityError) -> str:
    if is_fk_violation(exc):
        return "Referenced product or ingredient does not exist."
    # The write lock keeps two POSTs for the same product/ingredient from both
    # missing the existing-line lookup. Should one still trip UNIQUE, the detail
    # tells the client to retry, which upserts onto the line that is there.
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
    """The planned meals' rows as service inputs, plus the loaded list lines by id (DD-9).

    `meals` is the generated week, `earlier_meals` the meals still ahead before it
    and `kept_meals` every other meal from this week on (F55).

    A plain dataclass, not a BaseModel: `lines_by_id` holds live ORM rows.
    """

    meals: list[MealSlot]
    earlier_meals: list[MealSlot]
    kept_meals: list[MealSlot]
    links: list[NeedLine]
    ingredients: dict[int, IngredientInfo]
    products: list[ProductInfo]
    stock: list[StockRow]
    lines: list[ListLine]
    lines_by_id: dict[int, GroceryListItem]


def _need_line(link: RecipeIngredientLink) -> NeedLine:
    return NeedLine(
        recipe_id=link.recipe_id,
        ingredient_id=link.ingredient_id,
        order=link.order,
        qty=link.qty,
        unit=link.unit,
    )


def _load_stock(
    session: Session, ingredient_ids: set[int]
) -> tuple[dict[int, IngredientInfo], list[ProductInfo], list[StockRow]]:
    """The ingredients, their Products and the listed pantry rows of those, in three queries."""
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
    stock = [StockRow(product_id=item.product_id, qty=item.qty, expires=item.expiryDate) for item in stock_rows]
    return ingredients, products, stock


def _load_generation_inputs(session: Session, start_date: date, today: date) -> _GenerationInputs:
    """Load the generated week and all from this week on, in a fixed number of queries."""
    # Accepted (dd-261127-012): a start_date within 7 days of date.max overflows
    # here (OverflowError, a 500), the same idiom and limit as read_meal_plans.
    end_date = start_date + timedelta(days=7)
    # This week starts on the same weekday as the generated one.
    this_week = today - timedelta(days=(today.weekday() - start_date.weekday()) % 7)
    meal_rows = session.exec(
        select(MealPlan).where(
            or_(MealPlan.date >= this_week, and_(MealPlan.date >= start_date, MealPlan.date < end_date))
        )
    ).all()
    meals: list[MealSlot] = []
    earlier_meals: list[MealSlot] = []
    kept_meals: list[MealSlot] = []
    for meal in meal_rows:
        if start_date <= meal.date < end_date:
            group = meals
        elif today <= meal.date < start_date:
            group = earlier_meals
        else:
            group = kept_meals
        group.append(
            MealSlot(date=meal.date, mealOfDay=meal.mealOfDay, recipe_id=meal.recipe_id, leftover=meal.leftover)
        )

    recipe_ids = {meal.recipe_id for meal in meal_rows}
    link_rows = session.exec(
        select(RecipeIngredientLink).where(RecipeIngredientLink.recipe_id.in_(recipe_ids))
    ).all()
    links = [_need_line(link) for link in link_rows]

    # The lines' ingredients too: a line nothing needs any more must be judged.
    line_rows = session.exec(select(GroceryListItem)).all()
    line_product_ids = {line.product_id for line in line_rows if line.product_id is not None}
    line_product_ingredients = session.exec(
        select(Product.ingredient_id).where(Product.id.in_(line_product_ids)).where(Product.ingredient_id.is_not(None))
    ).all()
    ingredient_ids = {
        *(link.ingredient_id for link in link_rows),
        *(line.ingredient_id for line in line_rows if line.ingredient_id is not None),
        *line_product_ingredients,
    }
    ingredients, products, stock = _load_stock(session, ingredient_ids)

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
    return _GenerationInputs(
        meals, earlier_meals, kept_meals, links, ingredients, products, stock, lines, lines_by_id
    )


def _public_lines(session: Session, line_ids: list[int]) -> list[GroceryListItemPublic]:
    """The lines in the order of `line_ids`, each embedded row loaded in one extra SELECT."""
    if not line_ids:
        return []
    rows = session.exec(
        select(GroceryListItem)
        .options(selectinload(GroceryListItem.product), selectinload(GroceryListItem.ingredient))
        .where(GroceryListItem.id.in_(line_ids))
        .execution_options(populate_existing=True)
    ).all()
    by_id = {line.id: line for line in rows}
    return [GroceryListItemPublic.model_validate(by_id[line_id]) for line_id in line_ids]


def _apply_raises(session: Session, plan: GenerationPlan, lines_by_id: dict[int, GroceryListItem]) -> list[int]:
    """Add, raise and reset lines, flush once and return their ids in plan order (DD-8)."""
    written: list[GroceryListItem] = []
    for write in plan.writes:
        if write.kind in ("lower", "delete"):
            continue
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
                # A generate reset never reverses the line's restock (DD-2).
                line.checked = False
                line.source = grocerySourceEnum.GENERATED
                if line.ingredient_id is not None:
                    line.unit = write.unit
        written.append(line)
    session.flush()
    return [line.id for line in written]


def _shrink_line(session: Session, write: LineWrite) -> None:
    """Lower or delete one line, only while it is unchecked and still generation's own (F55).

    The write lock already keeps other devices out; the condition repeats the rule
    where the data is, and a miss undoes the whole run.
    """
    statement = (
        delete(GroceryListItem) if write.kind == "delete" else update(GroceryListItem).values(qty=write.qty)
    )
    changed = session.execute(
        statement.where(GroceryListItem.id == write.line_id)
        .where(GroceryListItem.checked == False)  # noqa: E712 — SQLAlchemy expression
        .where(GroceryListItem.source == grocerySourceEnum.GENERATED)
        .execution_options(synchronize_session=False)
    )
    if changed.rowcount != 1:
        session.rollback()
        raise HTTPException(status_code=409, detail="The grocery list changed meanwhile; generate it again.")


@dataclass
class _SubstituteInputs:
    """All that the advice on substitutes reads, as plain values: it is worked out after the commit."""

    short: dict[int, str]
    replaceable: list[ReplaceableLine]
    ingredients: dict[int, IngredientInfo]
    products: list[ProductInfo]
    stock: list[StockRow]
    public: dict[int, IngredientPublic]
    titles: dict[int, str]


def _load_substitutes(session: Session, inputs: _GenerationInputs, plan: GenerationPlan) -> _SubstituteInputs | None:
    """The substitutes of the recipe lines this run is short of, with their stock; None without any."""
    short = short_ingredients(plan, inputs.products)
    recipe_ids = {meal.recipe_id for meal in [*inputs.meals, *inputs.earlier_meals] if not meal.leftover}
    rows = session.exec(
        select(RecipeIngredientLink, RecipeIngredientSubstitute)
        .join(RecipeIngredientSubstitute, RecipeIngredientSubstitute.recipe_ingredient_id == RecipeIngredientLink.id)
        .where(RecipeIngredientLink.recipe_id.in_(recipe_ids))
        .where(RecipeIngredientLink.ingredient_id.in_(short))
    ).all()
    if not rows:
        return None
    replaceable: dict[int, ReplaceableLine] = {}
    for link, substitute in rows:
        line = replaceable.setdefault(link.id, ReplaceableLine(need=_need_line(link), options=[]))
        line.options.append(
            SubstituteOption(ingredient_id=substitute.substitute_id, qty=substitute.qty, unit=substitute.unit)
        )
    ingredient_ids = {*short, *(substitute.substitute_id for _link, substitute in rows)}
    # Loaded apart from the plan's own inputs, which substitutes must not change.
    ingredients, products, stock = _load_stock(session, ingredient_ids)
    ingredient_rows = session.exec(select(Ingredient).where(Ingredient.id.in_(ingredient_ids))).all()
    title_rows = session.exec(select(Recipe.id, Recipe.title).where(Recipe.id.in_(recipe_ids))).all()
    return _SubstituteInputs(
        short=short,
        replaceable=list(replaceable.values()),
        ingredients=ingredients,
        products=products,
        stock=stock,
        public={ingredient.id: IngredientPublic.model_validate(ingredient) for ingredient in ingredient_rows},
        titles=dict(title_rows),
    )


def _advise(inputs: _GenerationInputs, options: _SubstituteInputs, today: date) -> list[GrocerySubstitutes]:
    """What the pantry holds to replace the ingredients this run was short of (F41); no database."""
    advice = advise_substitutes(
        options.short,
        inputs.meals,
        inputs.links,
        options.replaceable,
        options.ingredients,
        options.products,
        options.stock,
        inputs.lines,
        today=today,
        earlier_meals=inputs.earlier_meals,
        kept_meals=inputs.kept_meals,
    )
    return [
        GrocerySubstitutes(
            ingredient=options.public[entry.ingredient_id],
            swaps=[
                GrocerySwap(
                    recipe_id=swap.line.recipe_id,
                    recipeTitle=options.titles[swap.line.recipe_id],
                    qty=swap.line.qty,
                    unit=swap.line.unit,
                    substitute=options.public[swap.option.ingredient_id],
                    substituteQty=swap.option.qty,
                    substituteUnit=swap.option.unit,
                    times=swap.times,
                )
                for swap in entry.swaps
            ],
            buyNone=entry.buy_none,
        )
        for entry in advice
    ]


@router.post("/grocery_items/generate", response_model=GroceryGenerateResult)
def generate_grocery_items(
    *, session: Session = Depends(get_session), start_date: date = Query(), take_off: bool = Query(default=False)
):
    # `take_off` says the caller shows what was lowered and taken off. A page loaded before F55
    # does not send it and cannot show that, so for it the list only grows.
    # A fixed collection-level path: no trailing slash, and the literal must
    # match exactly so the `/api` proxy never sees a 307 redirect.
    _lock_for_write(session)
    today = _today()
    inputs = _load_generation_inputs(session, start_date, today)
    plan = plan_generation(
        inputs.meals,
        inputs.links,
        inputs.ingredients,
        inputs.products,
        inputs.stock,
        inputs.lines,
        earlier_meals=inputs.earlier_meals,
        kept_meals=inputs.kept_meals,
        take_off=take_off,
    )
    try:
        options = _load_substitutes(session, inputs, plan)
    except LookupError:
        # A stored unit outside the vocabulary (CLAUDE.md, "Unit columns") must not cost the list.
        logger.exception("No advice on substitutes")
        options = None
    lowered_from = {write.line_id: inputs.lines_by_id[write.line_id].qty for write in plan.writes if write.kind == "lower"}
    # Read before the delete, which leaves nothing to name.
    removed = _public_lines(session, [write.line_id for write in plan.writes if write.kind == "delete"])
    try:
        written_ids = _apply_raises(session, plan, inputs.lines_by_id)
        for write in plan.writes:
            if write.kind in ("lower", "delete"):
                _shrink_line(session, write)
        # Read before the commit, while no other device can change them.
        result = GroceryGenerateResult(
            lines=_public_lines(session, written_ids),
            lowered=[
                GroceryLowered(line=line, previousQty=lowered_from[line.id])
                for line in _public_lines(session, list(lowered_from))
            ],
            removed=removed,
            notNeeded=_public_lines(session, plan.not_needed),
            coversFrom=min((meal.date for meal in inputs.earlier_meals if not meal.leftover), default=start_date),
            coversTo=start_date + timedelta(days=6),
            manualConflicts=plan.manual_conflicts,
            unresolved=plan.unresolved,
            sufficient=plan.sufficient,
            reset=[write.line_id for write in plan.writes if write.kind == "reset"],
            substitutes=[],
        )
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=_integrity_detail(exc)) from exc
    # After the commit, so working it out keeps no other device waiting for the write lock.
    if options is not None:
        try:
            result.substitutes = _advise(inputs, options, today)
        except Exception:
            # The list is saved, and the answer must still say what was taken off it.
            logger.exception("No advice on substitutes")
    return result


@router.post("/grocery_item", response_model=GroceryListItemPublic)
def create_grocery_item(*, session: Session = Depends(get_session), grocery_item: GroceryListItemCreate):
    _lock_for_write(session)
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
        # A manual re-add never reverses the line's restock (DD-2).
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


def _stock_rows(session: Session, product_id: int) -> list[StockRowState]:
    """Every pantry row of the Product, listed or archived, as restock inputs."""
    rows = session.exec(select(PantryItem).where(PantryItem.product_id == product_id)).all()
    return [StockRowState.model_validate(row, from_attributes=True) for row in rows]


def _drop_restock_record(session: Session, line_id: int) -> None:
    """Delete any earlier restock record of the line, then flush.

    The flush is required: within one flush SQLAlchemy emits INSERTs before
    DELETEs, so a new record for the same line would trip the UNIQUE
    `grocery_item_id`.
    """
    for record in session.exec(select(PantryRestock).where(PantryRestock.grocery_item_id == line_id)).all():
        session.delete(record)
    session.flush()


def _restock(session: Session, line: GroceryListItem, product_id: int, qty: float) -> None:
    """Stock `qty` containers of the Product and record it for Undo; no commit."""
    plan = plan_restock(_stock_rows(session, product_id), qty, _today())
    if plan.kind == "create":
        pantry_item = PantryItem(
            product_id=product_id, qty=plan.qty, lastStocked=plan.lastStocked, listed=True, room_id=None
        )
        session.add(pantry_item)
        session.flush()
    else:
        # Already in the identity map from _stock_rows's select.
        pantry_item = session.get(PantryItem, plan.pantry_item_id)
        assert pantry_item is not None
        pantry_item.qty = plan.qty
        pantry_item.listed = plan.listed
        pantry_item.lastStocked = plan.lastStocked
    session.add(
        PantryRestock(
            grocery_item_id=line.id,
            pantry_item_id=pantry_item.id,
            # The bought count, never plan.qty (the row's new total).
            qtyAdded=qty,
            created=plan.created,
            priorQty=plan.priorQty,
            priorListed=plan.priorListed,
            priorLastStocked=plan.priorLastStocked,
        )
    )


def _reverse_restock(session: Session, line: GroceryListItem) -> None:
    """Undo the line's recorded restock and delete the record; no commit."""
    record = session.exec(select(PantryRestock).where(PantryRestock.grocery_item_id == line.id)).first()
    if record is None:
        return
    # The record's FK cascades from its pantry row, so the row exists.
    pantry_item = session.get(PantryItem, record.pantry_item_id)
    assert pantry_item is not None
    plan = plan_reversal(
        RestockRecord.model_validate(record, from_attributes=True),
        StockRowState.model_validate(pantry_item, from_attributes=True),
    )
    pantry_item.qty = plan.qty
    pantry_item.listed = plan.listed
    pantry_item.lastStocked = plan.lastStocked
    session.delete(record)


# No single-item GET /grocery_item/{id}, unlike the other routers: F12 and F13 read the list.
@router.put("/grocery_item/{grocery_item_id}", response_model=GroceryListItemPublic)
def update_grocery_item(
    *,
    session: Session = Depends(get_session),
    grocery_item_id: int,
    grocery_item_data: GroceryListItemUpdate,
):
    _lock_for_write(session)
    db_item = session.get(GroceryListItem, grocery_item_id)
    if not db_item:
        raise HTTPException(status_code=404, detail="Grocery item not found.")
    changes = grocery_item_data.model_dump(exclude_unset=True)
    was_checked = db_item.checked
    if "unit" in changes and db_item.product_id is not None:
        raise HTTPException(status_code=422, detail="Product lines have no unit.")
    if "restock_product_id" in changes and db_item.product_id is not None:
        raise HTTPException(status_code=422, detail="Product lines restock their own Product.")
    checking_off = not was_checked and changes.get("checked") is True
    if (
        checking_off
        and "restock_product_id" in changes
        and session.get(Product, changes["restock_product_id"]) is None
    ):
        raise HTTPException(status_code=409, detail="Referenced product or ingredient does not exist.")
    if checking_off:
        # Claim the false->true transition in the database (dd-261213-084,
        # overturned): when two devices check the line off at once, only the
        # request whose conditional UPDATE matches the row restocks. It runs
        # before apply_update dirties the instance, so autoflush cannot set
        # checked=1 first; it joins this request's single commit.
        claimed = session.execute(
            update(GroceryListItem)
            .where(GroceryListItem.id == db_item.id)
            .where(GroceryListItem.checked == False)  # noqa: E712 — SQLAlchemy expression
            .values(checked=True)
            .execution_options(synchronize_session=False)
        )
        # 0 rows: another request already checked it off, so this is no transition.
        checking_off = claimed.rowcount == 1
    apply_update(db_item, grocery_item_data, exclude=RESTOCK_FIELDS)
    if changes.keys() & {"qty", "unit"}:
        # A quantity the user touched is user-owned, so generation (F12) never
        # rewrites it; toggling `checked` alone leaves `source` alone.
        db_item.source = grocerySourceEnum.MANUAL
    try:
        session.add(db_item)
        # The restock or its reversal shares the check-off's single commit (F14).
        if checking_off:
            _drop_restock_record(session, db_item.id)
            if db_item.product_id is not None:
                _restock(session, db_item, db_item.product_id, db_item.qty)
            elif "restock_product_id" in changes:
                _restock(session, db_item, changes["restock_product_id"], changes["restockQty"])
        elif was_checked and changes.get("checked") is False:
            _reverse_restock(session, db_item)
        session.commit()
        session.refresh(db_item)
        return db_item
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=_integrity_detail(exc)) from exc


@router.delete("/grocery_item/{grocery_item_id}", response_model=GroceryListItemPublic)
def delete_grocery_item(*, session: Session = Depends(get_session), grocery_item_id: int):
    _lock_for_write(session)
    db_item = session.get(GroceryListItem, grocery_item_id)
    if not db_item:
        raise HTTPException(status_code=404, detail="Grocery item not found.")
    # Serialize before deleting: the embedded product/ingredient cannot
    # lazy-load from a deleted, expired instance after commit.
    public = GroceryListItemPublic.model_validate(db_item)
    session.delete(db_item)
    session.commit()
    return public
