from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.ingredient import Ingredient
from models.recipe import Recipe, RecipeCreate, RecipePublic, RecipeUpdate
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_instruction import RecipeInstruction
from routers._utils import apply_update
from services.canonical_recipe import render_canonical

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
        raise HTTPException(status_code=409, detail="Recipe already exists.")


@router.get("/recipes/", response_model=list[RecipePublic])
def read_recipes(*, session: Session = Depends(get_session)):
    return session.exec(select(Recipe)).all()


@router.get("/recipe/{recipe_id}", response_model=RecipePublic)
def read_recipe(*, session: Session = Depends(get_session), recipe_id: int):
    recipe = session.get(Recipe, recipe_id)
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    return recipe


@router.get("/recipe/{recipe_id}/canonical", response_class=PlainTextResponse)
def read_recipe_canonical(*, session: Session = Depends(get_session), recipe_id: int):
    recipe = session.get(Recipe, recipe_id)
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    ingredient_rows = session.exec(
        select(RecipeIngredientLink, Ingredient)
        .join(Ingredient, RecipeIngredientLink.ingredient_id == Ingredient.id)
        .where(RecipeIngredientLink.recipe_id == recipe_id)
        .order_by(RecipeIngredientLink.order)
    ).all()
    instruction_rows = session.exec(
        select(RecipeInstruction)
        .where(RecipeInstruction.recipe_id == recipe_id)
        .order_by(RecipeInstruction.order)
    ).all()
    try:
        return render_canonical(recipe, ingredient_rows, instruction_rows)
    except ValueError as e:
        raise HTTPException(
            status_code=500, detail=f"Failed to render canonical recipe: {e}"
        )


@router.put("/recipe/{recipe_id}", response_model=RecipePublic)
def update_recipe(
    *,
    session: Session = Depends(get_session),
    recipe_id: int,
    recipe_data: RecipeUpdate,
):
    recipe = session.get(Recipe, recipe_id)
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    apply_update(recipe, recipe_data)
    try:
        session.add(recipe)
        session.commit()
        session.refresh(recipe)
        return recipe
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Recipe already exists.")


@router.delete("/recipe/{recipe_id}", response_model=RecipePublic)
def delete_recipe(*, session: Session = Depends(get_session), recipe_id: int):
    recipe = session.get(Recipe, recipe_id)
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    session.delete(recipe)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Recipe is referenced by another resource.")
    return recipe
