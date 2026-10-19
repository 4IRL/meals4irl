from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload
from sqlmodel import Session, select

from database import get_session
from models.pantry import PantryItem, PantryItemCreate, PantryItemPublic, PantryItemUpdate
from models.product import Product
from routers._utils import apply_update, is_fk_violation

router = APIRouter(tags=["pantry_items"])


def _integrity_detail(exc: IntegrityError) -> str:
    # IntegrityError in pantry.py is always an FK violation (product_id or
    # room_id referencing a nonexistent row). Both FKs report the same message
    # since the UI sets them together and the customer only sees one error.
    if is_fk_violation(exc):
        return "Referenced product or room does not exist."
    # Fallback (shouldn't happen in practice since PantryItem has no UNIQUE columns).
    return "Database integrity constraint violated."


@router.post("/pantry_item", response_model=PantryItemPublic)
def create_pantry_item(*, session: Session = Depends(get_session), pantry_item: PantryItemCreate):
    db_item = PantryItem.model_validate(pantry_item)
    try:
        session.add(db_item)
        session.commit()
        session.refresh(db_item)
        return db_item
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=_integrity_detail(exc))


@router.get("/pantry_items/", response_model=list[PantryItemPublic])
def read_pantry_items(
    *,
    session: Session = Depends(get_session),
    product_id: int | None = None,
    barcode: str | None = None,
    include_unlisted: bool = False,
):
    # Load every embedded product in one extra SELECT instead of one per item.
    query = select(PantryItem).options(selectinload(PantryItem.product))
    if product_id is not None:
        query = query.where(PantryItem.product_id == product_id)
    if barcode is not None:
        query = query.join(Product, PantryItem.product_id == Product.id).where(
            Product.barcode == barcode
        )
    if not include_unlisted:
        # Archived (soft-deleted) items are hidden by default; the scan modal
        # passes include_unlisted=true so they stay matchable/restorable.
        query = query.where(PantryItem.listed == True)  # noqa: E712 — SQLAlchemy expression
    return session.exec(query).all()


@router.get("/pantry_item/{pantry_item_id}", response_model=PantryItemPublic)
def read_pantry_item(*, session: Session = Depends(get_session), pantry_item_id: int):
    item = session.get(PantryItem, pantry_item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Pantry item not found.")
    return item


@router.put("/pantry_item/{pantry_item_id}", response_model=PantryItemPublic)
def update_pantry_item(
    *,
    session: Session = Depends(get_session),
    pantry_item_id: int,
    pantry_item_data: PantryItemUpdate,
):
    item = session.get(PantryItem, pantry_item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Pantry item not found.")
    apply_update(item, pantry_item_data)
    try:
        session.add(item)
        session.commit()
        session.refresh(item)
        return item
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=_integrity_detail(exc))


@router.delete("/pantry_item/{pantry_item_id}", response_model=PantryItemPublic)
def delete_pantry_item(*, session: Session = Depends(get_session), pantry_item_id: int):
    item = session.get(PantryItem, pantry_item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Pantry item not found.")
    # Serialize before deleting: the embedded product cannot lazy-load from a
    # deleted, expired instance after commit.
    public = PantryItemPublic.model_validate(item)
    session.delete(item)
    session.commit()
    return public
