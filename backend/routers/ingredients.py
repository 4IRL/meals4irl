from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.ingredient import Ingredient, IngredientCreate, IngredientPublic

router = APIRouter(
    prefix="/ingredient",
    tags=["ingredient"],
)

@router.post("/", response_model=IngredientCreate)
def create_ingredient(*, session: Session = Depends(get_session), ingredient: Ingredient):
    try:
        session.add(ingredient)
        session.commit()
        session.refresh(ingredient)
        return ingredient
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=409,
            detail=f"'{ingredient.name}' '{ingredient.qualifiers}' already exists in DB."
        )
    finally:
        session.close()

@router.get("/", response_model=list[Ingredient])
def read_ingredients(*, session: Session = Depends(get_session)):
    ingredients = session.exec(select(Ingredient)).all()
    return ingredients
    
@router.get("/{ingredient_id}", response_model=IngredientPublic)
def read_ingredient(*, session: Session = Depends(get_session), ingredient_id: int):
    ingredient = session.get(Ingredient, ingredient_id)
    return ingredient