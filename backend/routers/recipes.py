import json
import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Path
from fastapi.responses import PlainTextResponse
from pydantic import ValidationError
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel, select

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
from models.recipe_ingredient_substitute import (
    RecipeIngredientSubstitute,
    RecipeIngredientSubstituteCreate,
    RecipeIngredientSubstituteDetail,
    RecipeIngredientSubstitutePublic,
)
from models.recipe_instruction import RecipeInstruction, RecipeInstructionPublic
from models.recipe_instruction_segments import RefSegmentCreate
from routers._utils import apply_update, is_fk_violation
from services.canonical_recipe import render_canonical
from services.ingest import extract_draft
from services.ingest.base import UnreadableSource
from services.recipe_draft import RecipeDraftRequest, RecipeDraftResponse, RecipeUrlDraftRequest, load_catalog
from services.recipe_lines import LineSaveError, check_as_read, remove_lines, save_lines, save_steps
from services.spent_saves import is_spent, spend

logger = logging.getLogger("uvicorn")

router = APIRouter(tags=["recipes"])

# Shown on /docs: a line's `id` is easy to confuse with its `order` or `ingredient_id`.
RecipeLineId = Annotated[
    int,
    Path(
        description=(
            "The `id` of an entry in `GET /recipe/{recipe_id}`'s `recipeIngredients` "
            "(not its `order` or `ingredient_id`)."
        )
    ),
]


def _integrity_detail(exc: IntegrityError, fk_detail: str) -> str:
    # Inspect the driver message to tell an orphan FK (SQLite does not say which
    # column) from a duplicate title (UNIQUE on recipe.title). Anything else, such
    # as a NOT NULL failure or the junction's uq_recipe_ingredient_order, gets a
    # generic detail rather than being misreported as a duplicate title.
    if is_fk_violation(exc):
        return fk_detail
    if "UNIQUE constraint failed: recipe.title" in str(exc.orig):
        return "Recipe already exists."
    return "The recipe could not be saved. Nothing was changed."


def _get_recipe_line(session: Session, recipe_id: int, line_id: int) -> RecipeIngredientLink:
    """Load ingredient line `line_id` of recipe `recipe_id`, or raise 404 for an unknown recipe,
    an unknown line, or a line that belongs to a different recipe."""
    if not session.get(Recipe, recipe_id):
        raise HTTPException(status_code=404, detail="Recipe not found.")
    line = session.get(RecipeIngredientLink, line_id)
    if not line or line.recipe_id != recipe_id:
        raise HTTPException(status_code=404, detail="Recipe ingredient not found.")
    return line


SELF_SUBSTITUTE_DETAIL = "An ingredient cannot substitute for itself."
DUPLICATE_NESTED_SUBSTITUTE_DETAIL = "Duplicate substitute for one ingredient line."


def _validate_nested_substitutes(recipe: RecipeCreateWithNested) -> None:
    """Reject a nested substitute equal to its line's ingredient, or listed twice on one line,
    with a 422 before any DB write. An unknown substitute ingredient is left to the FK check at
    flush, so it maps to the same 409 as an unknown line ingredient."""
    for link_create in recipe.recipeIngredients:
        substitute_ids = [sub.substitute_id for sub in link_create.substitutes]
        if link_create.ingredient_id in substitute_ids:
            raise HTTPException(status_code=422, detail=SELF_SUBSTITUTE_DETAIL)
        if len(set(substitute_ids)) != len(substitute_ids):
            raise HTTPException(status_code=422, detail=DUPLICATE_NESTED_SUBSTITUTE_DETAIL)


def _line_substitute_exists(session: Session, line_id: int, substitute_id: int) -> bool:
    return session.get(RecipeIngredientSubstitute, (line_id, substitute_id)) is not None


def _substitute_integrity_detail(exc: IntegrityError) -> str:
    # The line was loaded just before the insert, so an FK violation here is the unknown
    # substitute ingredient; a UNIQUE (composite PK) violation is a duplicate the pre-check missed.
    if is_fk_violation(exc):
        return "Substitute ingredient does not exist."
    if "UNIQUE" in str(exc.orig).upper():
        return "Ingredient substitute already exists."
    return "Database integrity constraint violated."


def _refuse_half_characters(body: SQLModel) -> None:
    """Half an emoji (a lone surrogate) can be sent and stored in a step, but never sent out again: every read
    of the recipe would fail. Not a model validator, because its 422 quotes the text and fails as well."""
    if any("\ud800" <= char <= "\udfff" for char in json.dumps(body.model_dump(mode="python"), default=str, ensure_ascii=False)):
        raise HTTPException(status_code=422, detail="A text has half a character in it. Nothing was saved.")


def _lock_for_write(session: Session, recipe_id: int) -> None:
    """Take SQLite's write lock before anything is read, so two writes to one recipe (a double tap,
    two devices) run one after the other and the second sees what the first stored."""
    session.connection().execute(
        update(Recipe).where(Recipe.id == recipe_id).values(title=Recipe.title)
    )


def _substitutes_by_line(
    session: Session, line_ids: list[int]
) -> dict[int, list[RecipeIngredientSubstituteDetail]]:
    details: dict[int, list[RecipeIngredientSubstituteDetail]] = {line_id: [] for line_id in line_ids}
    statement = (
        select(RecipeIngredientSubstitute, Ingredient)
        .join(Ingredient, RecipeIngredientSubstitute.substitute_id == Ingredient.id)
        .where(RecipeIngredientSubstitute.recipe_ingredient_id.in_(line_ids))
        .order_by(Ingredient.id)
    )
    for link, ingredient in session.exec(statement).all():
        details[link.recipe_ingredient_id].append(
            RecipeIngredientSubstituteDetail(
                ingredient=IngredientPublic.model_validate(ingredient), qty=link.qty, unit=link.unit
            )
        )
    return details


def _build_recipe_public_full(session: Session, db_recipe: Recipe) -> RecipePublicFull:
    """Hydrate a `RecipePublicFull` from the DB given an existing `Recipe` row.

    Queries the junction (joined with `Ingredient` for nested name/qualifiers/density), the
    lines' substitutes and the instruction rows separately, then composes the nested response. The same
    helper is used by `create_recipe`, `read_recipe`, and `update_recipe` so the
    response shape stays uniform across all three.
    """
    ingredient_rows = session.exec(
        select(RecipeIngredientLink, Ingredient)
        .join(Ingredient, RecipeIngredientLink.ingredient_id == Ingredient.id)
        .where(RecipeIngredientLink.recipe_id == db_recipe.id)
        .order_by(RecipeIngredientLink.order, RecipeIngredientLink.id)
    ).all()
    substitutes = _substitutes_by_line(session, [link.id for link, _ in ingredient_rows])
    response_recipe_ingredients = [
        RecipeIngredientLinkPublic(
            id=link.id,
            order=link.order,
            qty=link.qty,
            unit=link.unit,
            modifiers=link.modifiers,
            ingredient_id=link.ingredient_id,
            ingredient=IngredientPublic.model_validate(ingredient),
            substitutes=substitutes[link.id],
        )
        for link, ingredient in ingredient_rows
    ]
    instruction_rows = session.exec(
        select(RecipeInstruction)
        .where(RecipeInstruction.recipe_id == db_recipe.id)
        .order_by(RecipeInstruction.order, RecipeInstruction.id)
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
def draft_recipe(*, session: Session = Depends(get_session), request: RecipeDraftRequest) -> RecipeDraftResponse:
    """Parse a free-form recipe text into an F23 recipe draft.

    Goes through the extractor seam (`services.ingest`), whose text adapter is
    the deterministic parser. The `Ingredient` catalog is read once (id, name,
    qualifiers) and each line is identified against it, filling `ingredientId`
    on an exact unique match (rule 12, DD-2). The draft format is specified in `docs/recipe-format.md`.
    Read-only DB access, no writes.
    """
    return extract_draft("text", request.rawText, load_catalog(session))


def _refuse_other_websites(
    content_type: Annotated[str, Header()] = "", sec_fetch_site: Annotated[str, Header()] = ""
) -> None:
    """A page on another website can make a browser at home send a POST. It cannot name the body
    JSON without asking first (CORS), and FastAPI would read a body without a type as JSON."""
    if content_type.partition(";")[0].strip().lower() != "application/json":
        raise HTTPException(status_code=415, detail="Send the address as application/json.")
    if sec_fetch_site.lower() == "cross-site":
        raise HTTPException(status_code=403, detail="Addresses are only read for this app.")


@router.post(
    "/recipe/draft/url", response_model=RecipeDraftResponse, dependencies=[Depends(_refuse_other_websites)]
)
def draft_recipe_from_url(
    *, session: Session = Depends(get_session), request: RecipeUrlDraftRequest
) -> RecipeDraftResponse:
    """Read the recipe on a web page into a draft; nothing is saved.

    The `url` adapter fetches the page under the limits of `services/ingest/page_fetch.py` and
    reads its schema.org data. A page that gives no recipe is a 422 whose detail is a message for
    the user.
    """
    catalog = load_catalog(session)
    # A slow site must not hold a database connection while it answers.
    session.close()
    try:
        return extract_draft("url", request.url, catalog)
    except UnreadableSource as error:
        raise HTTPException(status_code=422, detail=str(error)) from None


@router.post("/recipe", response_model=RecipePublicFull)
def create_recipe(*, session: Session = Depends(get_session), recipe: RecipeCreateWithNested):
    _refuse_half_characters(recipe)
    _validate_nested_substitutes(recipe)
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
            link = RecipeIngredientLink(
                recipe_id=db_recipe.id, **link_create.model_dump(exclude={"substitutes"})
            )
            session.add(link)
            inserted_links.append(link)
        session.flush()  # populate RecipeIngredientLink.id values
        ri_id_by_index = {idx: link.id for idx, link in enumerate(inserted_links)}

        # Substitutes travel with their line (DD-11): same transaction, so an unknown
        # substitute ingredient (FK violation) rolls the whole recipe back.
        for link, link_create in zip(inserted_links, recipe.recipeIngredients):
            for sub in link_create.substitutes:
                session.add(
                    RecipeIngredientSubstitute(
                        recipe_ingredient_id=link.id,
                        substitute_id=sub.substitute_id,
                        qty=sub.qty,
                        unit=sub.unit,
                    )
                )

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
        .order_by(RecipeIngredientLink.order, RecipeIngredientLink.id)
    ).all()
    instruction_rows = session.exec(
        select(RecipeInstruction)
        .where(RecipeInstruction.recipe_id == recipe_id)
        .order_by(RecipeInstruction.order, RecipeInstruction.id)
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
    _refuse_half_characters(recipe_data)
    wanted, base = recipe_data.recipeIngredients, recipe_data.recipeIngredientsBase
    _lock_for_write(session, recipe_id)
    # Before any check below: also when this save is refused, the client has given up the others.
    spend(recipe_data.withdraws)
    if recipe_data.saveId is not None:
        if is_spent(recipe_data.saveId):
            # Not a 4xx: that would say nothing was saved, but the first copy may have been.
            raise HTTPException(status_code=503, detail="This save was already received or given up.")
        spend([recipe_data.saveId])
    recipe = session.get(Recipe, recipe_id)
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    try:
        if recipe_data.asRead is not None:
            check_as_read(session, recipe, recipe_data.asRead)
        apply_update(
            recipe,
            recipe_data,
            exclude=frozenset(
                {
                    "recipeIngredients",
                    "recipeIngredientsBase",
                    "instructions",
                    "instructionsBase",
                    "asRead",
                    "saveId",
                    "withdraws",
                }
            ),
        )
        session.add(recipe)
        if wanted is not None and base is not None:
            saved = save_lines(session, recipe_id, wanted, base)
            # Between the two: the new lines have their ids, and a step can let go of a removed line.
            if recipe_data.instructions is not None and recipe_data.instructionsBase is not None:
                save_steps(
                    session, recipe_id, recipe_data.instructions, recipe_data.instructionsBase, wanted, saved.ids
                )
            remove_lines(session, recipe_id, saved.removed)
        session.commit()
        session.refresh(recipe)
        return _build_recipe_public_full(session, recipe)
    except LineSaveError as exc:
        session.rollback()
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except IntegrityError as exc:
        session.rollback()
        fk_detail = (
            "Referenced recipe kind does not exist."
            if wanted is None
            else "Referenced recipe kind or ingredient does not exist."
        )
        raise HTTPException(status_code=409, detail=_integrity_detail(exc, fk_detail))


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


@router.get(
    "/recipe/{recipe_id}/ingredient-line/{line_id}/substitutes/",
    response_model=list[RecipeIngredientSubstituteDetail],
)
def read_line_substitutes(
    *, session: Session = Depends(get_session), recipe_id: int, line_id: RecipeLineId
):
    _get_recipe_line(session, recipe_id, line_id)
    return _substitutes_by_line(session, [line_id])[line_id]


@router.post(
    "/recipe/{recipe_id}/ingredient-line/{line_id}/substitute/{substitute_id}",
    response_model=RecipeIngredientSubstitutePublic,
)
def create_line_substitute(
    *,
    session: Session = Depends(get_session),
    recipe_id: int,
    line_id: RecipeLineId,
    substitute_id: int,
    amount: RecipeIngredientSubstituteCreate | None = None,
):
    # Before the line is read: a save may be giving it this very ingredient.
    _lock_for_write(session, recipe_id)
    line = _get_recipe_line(session, recipe_id, line_id)
    # No DB CHECK can see the line's ingredient, so "not itself" is enforced here only.
    if substitute_id == line.ingredient_id:
        raise HTTPException(status_code=422, detail=SELF_SUBSTITUTE_DETAIL)
    if _line_substitute_exists(session, line_id, substitute_id):
        raise HTTPException(status_code=409, detail="Ingredient substitute already exists.")
    link = RecipeIngredientSubstitute(
        recipe_ingredient_id=line_id,
        substitute_id=substitute_id,
        qty=amount.qty if amount is not None else None,
        unit=amount.unit if amount is not None else None,
    )
    try:
        session.add(link)
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=_substitute_integrity_detail(exc)) from exc
    return RecipeIngredientSubstitutePublic.model_validate(link)


@router.delete(
    "/recipe/{recipe_id}/ingredient-line/{line_id}/substitute/{substitute_id}",
    response_model=RecipeIngredientSubstitutePublic,
)
def delete_line_substitute(
    *,
    session: Session = Depends(get_session),
    recipe_id: int,
    line_id: RecipeLineId,
    substitute_id: int,
):
    _get_recipe_line(session, recipe_id, line_id)
    link = session.get(RecipeIngredientSubstitute, (line_id, substitute_id))
    if not link:
        raise HTTPException(status_code=404, detail="Ingredient substitute not found.")
    removed_link = RecipeIngredientSubstitutePublic.model_validate(link)
    session.delete(link)
    session.commit()
    return removed_link
