from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.pantry import PantryItem, PantryItemCreate, PantryItemPublic

router = APIRouter(
    prefix="/pantry",
    tags=["pantry"],
)

@router.post("/", response_model=PantryItemCreate)
def create_pantry_item(*, session: Session = Depends(get_session), pantry_item: PantryItem):
    session.add(pantry_item)
    session.commit()
    session.refresh(pantry_item)
    return pantry_item
    
@router.get("/", response_model=list[PantryItem])
def read_pantry(*, session: Session = Depends(get_session)):
    items = session.exec(select(PantryItem)).all()
    return items
    
@router.get("/{pantry_id}", response_model=PantryItemPublic)
def read_pantry_item(*, session: Session = Depends(get_session), pantry_id: int):
    ingredient = session.get(PantryItem, pantry_id)
    return ingredient