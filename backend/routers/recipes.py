import logging

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.ingredient import Ingredient, IngredientPublic
from models.recipe import (
    Recipe,
    RecipeCreateWithNested,
    RecipeIngredientLinkPublic,
    RecipePublic,
    RecipePublicFull,
    RecipeUpdate,
)
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_instruction import RecipeInstruction, RecipeInstructionPublic
from models.recipe_instruction_segments import RefSegmentCreate
from routers._utils import apply_update, is_fk_violation
from services.canonical_recipe import render_canonical
from services.recipe_draft import RecipeDraftRequest, RecipeDraftResponse, parse_recipe_draft

logger = logging.getLogger("uvicorn")

router = APIRouter(tags=["recipes"])

def _integrity_detail(exc: IntegrityError, fk_detail: str) -> str:
    # Inspect the driver message to tell an orphan FK (SQLite does not say which
    # column) from a duplicate title (UNIQUE on recipe.title). Anything else, such
    # as a NOT NULL failure or the junction's uq_recipe_ingredient_order, gets a
    # generic detail rather than being misreported as a duplicate title.
    if is_fk_violation(exc):
        return fk_detail
    if "UNIQUE constraint failed: recipe.title" in str(exc.orig):
        return "Recipe already exists."
    return "Recipe violates a database constraint."


def _build_recipe_public_full(session: Session, db_recipe: Recipe) -> RecipePublicFull:
    """Hydrate a `RecipePublicFull` from the DB given an existing `Recipe` row.

    Queries the junction (joined with `Ingredient` for nested name/qualifiers/density)
    and the instruction rows separately, then composes the nested response. The same
    helper is used by `create_recipe`, `read_recipe`, and `update_recipe` so the
    response shape stays uniform across all three.
    """
    ingredient_rows = session.exec(
        select(RecipeIngredientLink, Ingredient)
        .join(Ingredient, RecipeIngredientLink.ingredient_id == Ingredient.id)
        .where(RecipeIngredientLink.recipe_id == db_recipe.id)
        .order_by(RecipeIngredientLink.order)
    ).all()
    response_recipe_ingredients = [
        RecipeIngredientLinkPublic(
            id=link.id,
            order=link.order,
            qty=link.qty,
            unit=link.unit,
            modifiers=link.modifiers,
            ingredient_id=link.ingredient_id,
            ingredient=IngredientPublic.model_validate(ingredient),
        )
        for link, ingredient in ingredient_rows
    ]
    instruction_rows = session.exec(
        select(RecipeInstruction)
        .where(RecipeInstruction.recipe_id == db_recipe.id)
        .order_by(RecipeInstruction.order)
    ).all()
    return RecipePublicFull(
        **db_recipe.model_dump(),
        recipeIngredients=response_recipe_ingredients,
        instructions=[
            RecipeInstructionPublic.model_validate(instr) for instr in instruction_rows
        ],
    )


# Registered BEFORE `POST /recipe` (and any future `POST /recipe/{recipe_id}`):
# FastAPI matches routes in registration order, so the fixed `/recipe/draft` path
# must come first or a parametrized sibling could swallow it as `recipe_id="draft"`.
@router.post("/recipe/draft", response_model=RecipeDraftResponse)
def draft_recipe(request: RecipeDraftRequest) -> RecipeDraftResponse:
    """Parse a free-form recipe text into a structured draft response.

    Stub for the future AI-normalized recipe ingestion endpoint — currently a
    deterministic header-split parser (see `services.recipe_draft`). Pure
    parse, no DB writes.
    """
    return parse_recipe_draft(request.raw_text)


@router.post("/recipe", response_model=RecipePublicFull)
def create_recipe(*, session: Session = Depends(get_session), recipe: RecipeCreateWithNested):
    db_recipe = Recipe.model_validate(
        recipe.model_dump(exclude={"recipeIngredients", "instructions"})
    )
    try:
        session.add(db_recipe)
        session.flush()  # populate db_recipe.id without committing

        # Add junction rows in submitted order; track insertions so position->ri_id
        # can be resolved after the next flush.
        inserted_links: list[RecipeIngredientLink] = []
        for link_create in recipe.recipeIngredients:
            link = RecipeIngredientLink(recipe_id=db_recipe.id, **link_create.model_dump())
            session.add(link)
            inserted_links.append(link)
        session.flush()  # populate RecipeIngredientLink.id values
        ri_id_by_index = {idx: link.id for idx, link in enumerate(inserted_links)}

        # Resolve any RefSegmentCreate (position-based) -> stored RefSegment form
        # (with ri_id) before persisting the instruction.
        for instr_create in recipe.instructions:
            resolved_content = [
                {
                    "t": "ref",
                    "ri_id": ri_id_by_index[seg.ingredient_index],
                    "qty": seg.qty,
                    "unit": seg.unit,
                }
                if isinstance(seg, RefSegmentCreate)
                else seg.model_dump()
                for seg in instr_create.content
            ]
            session.add(
                RecipeInstruction(
                    recipe_id=db_recipe.id,
                    order=instr_create.order,
                    content=resolved_content,
                )
            )

        session.commit()
        session.refresh(db_recipe)
        return _build_recipe_public_full(session, db_recipe)
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(
            status_code=409,
            detail=_integrity_detail(exc, "Referenced recipe kind or ingredient does not exist."),
        )


@router.get("/recipes/", response_model=list[RecipePublic])
def read_recipes(*, session: Session = Depends(get_session)):
    return session.exec(select(Recipe)).all()


@router.get("/recipe/{recipe_id}", response_model=RecipePublicFull)
def read_recipe(*, session: Session = Depends(get_session), recipe_id: int):
    recipe = session.get(Recipe, recipe_id)
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    return _build_recipe_public_full(session, recipe)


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
    except (ValueError, ValidationError):
        logger.exception("Failed to render canonical recipe for recipe_id=%s", recipe_id)
        raise HTTPException(
            status_code=500, detail="Failed to render canonical recipe"
        )


@router.put("/recipe/{recipe_id}", response_model=RecipePublicFull)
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
        return _build_recipe_public_full(session, recipe)
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(
            status_code=409,
            detail=_integrity_detail(exc, "Referenced recipe kind does not exist."),
        )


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
