from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.recipe import Recipe, RecipeCreate, RecipePublic

router = APIRouter(tags=["recipes"])


@router.post("/recipe", response_model=RecipePublic)
def create_recipe(*, session: Session = Depends(get_session), recipe: RecipeCreate):
    db_recipe = Recipe.model_validate(recipe)
    try:
        session.add(db_recipe)
        session.commit()
        session.refresh(db_recipe)
        return db_recipe
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Something went wrong with a POST recipe.")


@router.get("/recipes/", response_model=list[RecipePublic])
def read_recipes(*, session: Session = Depends(get_session)):
    return session.exec(select(Recipe)).all()


@router.get("/recipe_titles_and_kind_ids/", response_model=list[RecipePublic])
def read_recipe_titles_and_kind_ids(*, session: Session = Depends(get_session)):
    return session.exec(select(Recipe)).all()


@router.get("/recipe/{recipe_id}", response_model=RecipePublic)
def read_recipe(*, session: Session = Depends(get_session), recipe_id: int):
    recipe = session.get(Recipe, recipe_id)
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    return recipe


@router.delete("/recipe/{recipe_id}", response_model=RecipePublic)
def delete_recipe(*, session: Session = Depends(get_session), recipe_id: int):
    recipe = session.get(Recipe, recipe_id)
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    session.delete(recipe)
    session.commit()
    return recipe
