from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.ingredient import (
    Ingredient,
    IngredientConversionResult,
    IngredientCreate,
    IngredientPublic,
    IngredientUpdate,
)
from routers._utils import apply_update
from services.unit_conversion import convert_quantity

router = APIRouter(tags=["ingredients"])


# Ingredient has no UNIQUE column and no outbound FKs, so create/update cannot raise IntegrityError from
# user-supplied data and need no try/except 409 branch (see IngredientBase docstring). Delete is different:
# PantryItem, RecipeIngredientLink, and Product FK INTO Ingredient, so commit() on delete can raise IntegrityError
# (FK enforcement is on project-wide; see database.enable_sqlite_foreign_keys).
@router.post("/ingredient", response_model=IngredientPublic)
def create_ingredient(*, session: Session = Depends(get_session), ingredient: IngredientCreate):
    db_ingredient = Ingredient.model_validate(ingredient)
    session.add(db_ingredient)
    session.commit()
    session.refresh(db_ingredient)
    return db_ingredient


@router.get("/ingredients/", response_model=list[IngredientPublic])
def read_ingredients(*, session: Session = Depends(get_session)):
    return session.exec(select(Ingredient)).all()


@router.get("/ingredient/{ingredient_id}", response_model=IngredientPublic)
def read_ingredient(*, session: Session = Depends(get_session), ingredient_id: int):
    ingredient = session.get(Ingredient, ingredient_id)
    if not ingredient:
        raise HTTPException(status_code=404, detail="Ingredient not found.")
    return ingredient


@router.get("/ingredient/{ingredient_id}/convert", response_model=IngredientConversionResult)
def convert_ingredient_unit(
    *,
    session: Session = Depends(get_session),
    ingredient_id: int,
    qty: float,
    from_unit: str,
    to_unit: str,
):
    ingredient = session.get(Ingredient, ingredient_id)
    if not ingredient:
        raise HTTPException(status_code=404, detail="Ingredient not found.")
    try:
        converted_qty = convert_quantity(
            qty,
            from_unit,
            to_unit,
            density=ingredient.density,
            density_mass_unit=ingredient.massUnit.value if ingredient.massUnit is not None else None,
            density_volume_unit=ingredient.volumeUnit.value if ingredient.volumeUnit is not None else None,
        )
    except ValueError as exc:
        # This is the router's first 400 response (existing 4xx handling here is
        # only 404/409): a semantically-invalid conversion request, not a
        # malformed one (which would 422). convert_quantity's ValueError
        # messages already interpolate the caller-facing Ingredient field names
        # (density/massUnit/volumeUnit), so str(exc) passes through unchanged.
        raise HTTPException(status_code=400, detail=str(exc))
    return IngredientConversionResult(
        ingredient_id=ingredient_id,
        qty=qty,
        from_unit=from_unit,
        to_unit=to_unit,
        converted_qty=converted_qty,
    )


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
    session.add(ingredient)
    session.commit()
    session.refresh(ingredient)
    return ingredient


@router.delete("/ingredient/{ingredient_id}", response_model=IngredientPublic)
def delete_ingredient(*, session: Session = Depends(get_session), ingredient_id: int):
    ingredient = session.get(Ingredient, ingredient_id)
    if not ingredient:
        raise HTTPException(status_code=404, detail="Ingredient not found.")
    session.delete(ingredient)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Ingredient is referenced by another resource.")
    return ingredient
