from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.pantry import PantryItem, PantryItemCreate, PantryItemPublic, PantryItemUpdate

router = APIRouter(tags=["pantry"])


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
def read_pantry_items(*, session: Session = Depends(get_session)):
    return session.exec(select(PantryItem)).all()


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
    item_data: PantryItemUpdate,
):
    item = session.get(PantryItem, pantry_item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Pantry item not found.")
    update_fields = item_data.model_dump(exclude_unset=True)
    for key, value in update_fields.items():
        setattr(item, key, value)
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
