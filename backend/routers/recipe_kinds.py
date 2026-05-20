from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.recipe_kind import RecipeKind, RecipeKindCreate, RecipeKindPublic, RecipeKindUpdate
from routers._utils import apply_update

router = APIRouter(tags=["recipe_kinds"])


@router.post("/recipe_kind", response_model=RecipeKindPublic)
def create_recipe_kind(*, session: Session = Depends(get_session), recipe_kind: RecipeKindCreate):
    db_kind = RecipeKind.model_validate(recipe_kind)
    try:
        session.add(db_kind)
        session.commit()
        session.refresh(db_kind)
        return db_kind
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=409,
            detail="Recipe kind already exists.",
        )


@router.get("/recipe_kinds/", response_model=list[RecipeKindPublic])
def read_recipe_kinds(*, session: Session = Depends(get_session)):
    return session.exec(select(RecipeKind)).all()


@router.get("/recipe_kind/{recipe_kind_id}", response_model=RecipeKindPublic)
def read_recipe_kind(*, session: Session = Depends(get_session), recipe_kind_id: int):
    recipe_kind = session.get(RecipeKind, recipe_kind_id)
    if not recipe_kind:
        raise HTTPException(status_code=404, detail="Recipe kind not found.")
    return recipe_kind


@router.put("/recipe_kind/{recipe_kind_id}", response_model=RecipeKindPublic)
def update_recipe_kind(
    *,
    session: Session = Depends(get_session),
    recipe_kind_id: int,
    recipe_kind_data: RecipeKindUpdate,
):
    recipe_kind = session.get(RecipeKind, recipe_kind_id)
    if not recipe_kind:
        raise HTTPException(status_code=404, detail="Recipe kind not found.")
    apply_update(recipe_kind, recipe_kind_data)
    try:
        session.add(recipe_kind)
        session.commit()
        session.refresh(recipe_kind)
        return recipe_kind
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Recipe kind already exists.")


@router.delete("/recipe_kind/{recipe_kind_id}", response_model=RecipeKindPublic)
def delete_recipe_kind(*, session: Session = Depends(get_session), recipe_kind_id: int):
    recipe_kind = session.get(RecipeKind, recipe_kind_id)
    if not recipe_kind:
        raise HTTPException(status_code=404, detail="Recipe kind not found.")
    session.delete(recipe_kind)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Recipe kind is referenced by another resource.")
    return recipe_kind
