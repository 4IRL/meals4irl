from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.ingredient import Ingredient, IngredientCreate, IngredientPublic, IngredientUpdate
from routers._utils import apply_update

router = APIRouter(tags=["ingredients"])


@router.post("/ingredient", response_model=IngredientPublic)
def create_ingredient(*, session: Session = Depends(get_session), ingredient: IngredientCreate):
    db_ingredient = Ingredient.model_validate(ingredient)
    try:
        session.add(db_ingredient)
        session.commit()
        session.refresh(db_ingredient)
        return db_ingredient
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=409,
            detail="Ingredient already exists.",
        )


@router.get("/ingredients/", response_model=list[IngredientPublic])
def read_ingredients(*, session: Session = Depends(get_session)):
    return session.exec(select(Ingredient)).all()


@router.get("/ingredient/{ingredient_id}", response_model=IngredientPublic)
def read_ingredient(*, session: Session = Depends(get_session), ingredient_id: int):
    ingredient = session.get(Ingredient, ingredient_id)
    if not ingredient:
        raise HTTPException(status_code=404, detail="Ingredient not found.")
    return ingredient


@router.put("/ingredient/{ingredient_id}", response_model=IngredientPublic)
def update_ingredient(
    *,
    session: Session = Depends(get_session),
    ingredient_id: int,
    ingredient_data: IngredientUpdate,
):
    ingredient = session.get(Ingredient, ingredient_id)
    if not ingredient:
        raise HTTPException(status_code=404, detail="Ingredient not found.")
    apply_update(ingredient, ingredient_data)
    try:
        session.add(ingredient)
        session.commit()
        session.refresh(ingredient)
        return ingredient
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Ingredient already exists.")


@router.delete("/ingredient/{ingredient_id}", response_model=IngredientPublic)
def delete_ingredient(*, session: Session = Depends(get_session), ingredient_id: int):
    ingredient = session.get(Ingredient, ingredient_id)
    if not ingredient:
        raise HTTPException(status_code=404, detail="Ingredient not found.")
    session.delete(ingredient)
    session.commit()
    return ingredient
