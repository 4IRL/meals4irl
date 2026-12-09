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
from models.ingredient_substitute import IngredientSubstitute, IngredientSubstitutePublic
from routers._utils import apply_update, is_fk_violation
from services.unit_conversion import convert_quantity

router = APIRouter(tags=["ingredients"])


def _substitute_exists(session: Session, ingredient_id: int, substitute_id: int) -> bool:
    return session.get(IngredientSubstitute, (ingredient_id, substitute_id)) is not None


def _substitute_integrity_detail(exc: IntegrityError) -> str:
    if is_fk_violation(exc):
        return "Referenced ingredient does not exist."
    if "UNIQUE" in str(exc.orig).upper():
        return "Ingredient substitute already exists."
    return "Database integrity constraint violated."


# Ingredient has no UNIQUE column and no outbound FKs, so create/update cannot raise IntegrityError from
# user-supplied data and need no try/except 409 branch (see IngredientBase docstring). Delete is different:
# RecipeIngredientLink, Product, GroceryListItem and IngredientSubstitute FK INTO Ingredient. Product blocks
# the delete, so commit() on delete can raise IntegrityError (409 below); GroceryListItem and
# IngredientSubstitute rows are removed by the DB's ON DELETE CASCADE (FK enforcement is on project-wide;
# see database.enable_sqlite_foreign_keys). The substitute POST below does catch IntegrityError (FK, PK and
# CHECK) because its ids are user-supplied.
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
            # The multi-class volumeUnit column reads back plain strings, while a just-validated
            # instance holds enum members. Both are `str` (str-mixin enums) and convert_quantity
            # re-parses them, so pass them through. Never use str(member): it yields the member name.
            density_mass_unit=ingredient.massUnit,
            density_volume_unit=ingredient.volumeUnit,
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
        fromUnit=from_unit,
        toUnit=to_unit,
        convertedQty=converted_qty,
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


@router.get("/ingredient/{ingredient_id}/substitutes/", response_model=list[IngredientPublic])
def read_ingredient_substitutes(*, session: Session = Depends(get_session), ingredient_id: int):
    if not session.get(Ingredient, ingredient_id):
        raise HTTPException(status_code=404, detail="Ingredient not found.")
    statement = (
        select(Ingredient)
        .join(IngredientSubstitute, IngredientSubstitute.substitute_id == Ingredient.id)
        .where(IngredientSubstitute.ingredient_id == ingredient_id)
        .order_by(Ingredient.id)
    )
    return session.exec(statement).all()


@router.post(
    "/ingredient/{ingredient_id}/substitute/{substitute_id}",
    response_model=IngredientSubstitutePublic,
)
def create_ingredient_substitute(
    *, session: Session = Depends(get_session), ingredient_id: int, substitute_id: int
):
    if ingredient_id == substitute_id:
        raise HTTPException(status_code=422, detail="An ingredient cannot substitute for itself.")
    if not session.get(Ingredient, ingredient_id):
        raise HTTPException(status_code=404, detail="Ingredient not found.")
    if _substitute_exists(session, ingredient_id, substitute_id):
        raise HTTPException(status_code=409, detail="Ingredient substitute already exists.")
    link = IngredientSubstitute(ingredient_id=ingredient_id, substitute_id=substitute_id)
    try:
        session.add(link)
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=_substitute_integrity_detail(exc)) from exc
    return IngredientSubstitutePublic(ingredient_id=ingredient_id, substitute_id=substitute_id)


@router.delete(
    "/ingredient/{ingredient_id}/substitute/{substitute_id}",
    response_model=IngredientSubstitutePublic,
)
def delete_ingredient_substitute(
    *, session: Session = Depends(get_session), ingredient_id: int, substitute_id: int
):
    link = session.get(IngredientSubstitute, (ingredient_id, substitute_id))
    if not link:
        raise HTTPException(status_code=404, detail="Ingredient substitute not found.")
    public = IngredientSubstitutePublic.model_validate(link)
    session.delete(link)
    session.commit()
    return public
