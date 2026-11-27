from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload
from sqlmodel import Session, select

from database import get_session
from enums import grocerySourceEnum
from models.grocery_list_item import (
    GroceryListItem,
    GroceryListItemCreate,
    GroceryListItemPublic,
    GroceryListItemUpdate,
)
from routers._utils import apply_update, is_fk_violation

router = APIRouter(tags=["grocery_items"])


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
    apply_update(db_item, grocery_item_data)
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
