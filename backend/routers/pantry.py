from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.pantry import PantryItem, PantryItemCreate, PantryItemPublic, PantryItemUpdate
from models.product import Product
from routers._utils import apply_update

router = APIRouter(tags=["pantry_items"])


@router.post("/pantry_item", response_model=PantryItemPublic)
def create_pantry_item(*, session: Session = Depends(get_session), pantry_item: PantryItemCreate):
    db_item = PantryItem.model_validate(pantry_item)
    try:
        session.add(db_item)
        session.commit()
        session.refresh(db_item)
        return db_item
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Pantry item already exists.")


@router.get("/pantry_items/", response_model=list[PantryItemPublic])
def read_pantry_items(
    *,
    session: Session = Depends(get_session),
    product_id: int | None = None,
    barcode: str | None = None,
    include_unlisted: bool = False,
):
    query = select(PantryItem)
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
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Pantry item already exists.")


@router.delete("/pantry_item/{pantry_item_id}", response_model=PantryItemPublic)
def delete_pantry_item(*, session: Session = Depends(get_session), pantry_item_id: int):
    item = session.get(PantryItem, pantry_item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Pantry item not found.")
    session.delete(item)
    session.commit()
    return item
