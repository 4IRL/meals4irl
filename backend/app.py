from contextlib import asynccontextmanager
from datetime import date
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, select

import models  # noqa: F401 — ensures all table models are registered in SQLModel metadata
from database import create_db_and_tables, engine
from models import (
    Ingredient, PantryItem, RecipeIngredientLink, RecipeInstruction, RecipeKind, Recipe, User, MealPlan,
)
from routers import ingredients, pantry, recipes, recipe_kinds, meal_plans, users
from services.sourdough_fixture import SOURDOUGH_DATA

logger = logging.getLogger("uvicorn")


def instantiate_db_ingredients(session: Session) -> dict[str, Ingredient]:
    ingredients = {
        "strawberries": Ingredient(name="strawberries", qualifiers=["dried"], density=0.6, massUnit="g", volumeUnit="mL"),
        "prunes": Ingredient(name="prunes"),
        "nut": Ingredient(name="nut", qualifiers=["walnut"]),
        "butter": Ingredient(name="butter", qualifiers=["unsalted"], density=113 / 8, massUnit="g", volumeUnit="tbsp"),
        # New ingredients for sourdough-boule canonical recipe (densities approximate).
        # Existing four rows above stay at ids 1-4 so existing pantry seed rows
        # referencing ingredient_id=1,2,4 remain valid. New rows land at ids 5-9.
        "flour_whole_wheat": Ingredient(name="flour", qualifiers=["whole wheat"], density=0.55, massUnit="g", volumeUnit="mL"),
        "flour_all_purpose": Ingredient(name="flour", qualifiers=["all-purpose"], density=0.53, massUnit="g", volumeUnit="mL"),
        "water": Ingredient(name="water", density=1.0, massUnit="g", volumeUnit="mL"),
        "salt_kosher": Ingredient(name="salt", qualifiers=["kosher"], density=1.2, massUnit="g", volumeUnit="mL"),
        "yeast_active_dry": Ingredient(name="yeast", qualifiers=["active dry"], density=0.85, massUnit="g", volumeUnit="mL"),
    }
    session.add_all(ingredients.values())
    return ingredients


def instantiate_db_pantry(session: Session, ingredients: dict[str, Ingredient]) -> None:
    session.add(PantryItem(containerSize=8, containerUnit="oz", qty=2, lastStocked=date(2024, 6, 1), expiryDate=date(2024, 6, 14), ingredient=ingredients["strawberries"]))
    session.add(PantryItem(containerSize=24, containerUnit="oz", qty=0, lastStocked=date(2024, 6, 1), ingredient=ingredients["prunes"]))
    session.add(PantryItem(containerSize=8, containerUnit="tbsp", brand="Kerrygold", qty=4, lastStocked=date(2024, 6, 1), ingredient=ingredients["butter"]))


def instantiate_db_recipe_kinds(session: Session) -> dict[str, RecipeKind]:
    kinds = {
        "Dairy": RecipeKind(name="Dairy", color="#3b82f6"),
        "Meat": RecipeKind(name="Meat", color="#ef4444"),
        "Pareve": RecipeKind(name="Pareve", color="#009688"),
        "Other": RecipeKind(name="Other", color="#9c27b0"),
    }
    session.add_all(kinds.values())
    return kinds


def instantiate_db_recipes(session: Session, recipe_kinds: dict[str, RecipeKind]) -> dict[str, Recipe]:
    # Flush so the RecipeKind rows added by instantiate_db_recipe_kinds have
    # populated surrogate PKs, letting us resolve the sourdough boule's kind by
    # the fixture's `recipe_kind_id` instead of hardcoding it here. We still pass
    # the resolved RecipeKind *object* via the `recipe_kind=` relationship attr
    # (not a raw FK id) so SQLAlchemy's UnitOfWork keeps the parent-before-child
    # flush ordering documented in the lifespan seeder.
    session.flush()
    recipe_kinds_by_id = {kind.id: kind for kind in recipe_kinds.values()}
    sourdough_kind = recipe_kinds_by_id[SOURDOUGH_DATA["recipe_kind_id"]]
    recipes = {
        "Pancakes": Recipe(title="Pancakes", lastAssigned=date(2025, 4, 25), recipe_kind=recipe_kinds["Dairy"]),
        "Steak and Potatoes": Recipe(title="Steak and Potatoes", lastAssigned=date(2025, 1, 30), recipe_kind=recipe_kinds["Meat"]),
        # New seeded recipe — sourdough boule (lands at id=3). Existing meal_plan
        # seed rows reference recipe_id=1,2 (Pancakes / Steak and Potatoes) so they
        # remain valid. Title / notes / recipe_kind all sourced from SOURDOUGH_DATA
        # so the fixture stays the single source of truth.
        "Sourdough Boule": Recipe(
            title=SOURDOUGH_DATA["title"],
            lastAssigned=None,
            notes=SOURDOUGH_DATA["notes"],
            recipe_kind=sourdough_kind,
        ),
    }
    session.add_all(recipes.values())
    return recipes


def instantiate_db_users(session: Session) -> dict[str, User]:
    users = {
        "Emily": User(name="Emily"),
        "Rehan": User(name="Rehan"),
    }
    session.add_all(users.values())
    return users


def instantiate_db_sourdough_boule_links(session: Session) -> None:
    """Seed RecipeIngredientLink + RecipeInstruction rows for the sourdough boule.

    Must run AFTER `instantiate_db_ingredients` and `instantiate_db_recipes` so the
    ingredient rows + recipe row exist (flushed below to populate their PKs).

    Lookup strategy for ingredients: filter by `name` in SQL, then match `qualifiers`
    in Python. SQLAlchemy serializes Python `None` to the JSON literal string
    `"null"` on the JSON column rather than SQL NULL, so `Ingredient.qualifiers IS
    NULL` returns zero rows even when `qualifiers=None`. JSON-list equality
    (`Ingredient.qualifiers == ["whole wheat"]`) does work in SQLite, but to keep
    all five lookups uniform we use the Python-side filter everywhere.

    Position-based `ingredient_index` refs in `SOURDOUGH_DATA["instructions"]` are
    resolved to real surrogate `ri_id` values after the link flush, mirroring the
    POST /recipe flow's resolution step (Step 5).
    """
    # Step 1: flush so the parent ingredient + recipe rows have populated PKs.
    session.flush()

    # Step 2: locate the sourdough Recipe by title (not by hardcoded id=3 — id
    # assignment depends on insertion ordering which is brittle to seeder reshuffles).
    sourdough_recipe = session.exec(
        select(Recipe).where(Recipe.title == SOURDOUGH_DATA["title"])
    ).one()

    # Step 3+4: resolve each fixture ingredient to its DB row (name + qualifiers)
    # and create its RecipeIngredientLink with positional `order` in one pass.
    inserted_links: list[RecipeIngredientLink] = []
    for idx, spec in enumerate(SOURDOUGH_DATA["ingredients"]):
        candidates = session.exec(
            select(Ingredient).where(Ingredient.name == spec["name"])
        ).all()
        # Python-side qualifiers match (see docstring re: JSON-null handling).
        matches = [ing for ing in candidates if ing.qualifiers == spec["qualifiers"]]
        if len(matches) != 1:
            raise RuntimeError(
                f"Sourdough seed expected exactly one Ingredient row matching "
                f"name={spec['name']!r}, qualifiers={spec['qualifiers']!r}; "
                f"found {len(matches)}."
            )
        link = RecipeIngredientLink(
            recipe_id=sourdough_recipe.id,
            ingredient_id=matches[0].id,
            order=idx,
            qty=spec["qty"],
            unit=spec["unit"],
        )
        session.add(link)
        inserted_links.append(link)

    # Step 5: flush to populate RecipeIngredientLink.id surrogate PKs.
    session.flush()
    ri_id_by_index = {idx: link.id for idx, link in enumerate(inserted_links)}

    # Step 6: insert the six RecipeInstruction rows with resolved ref segments.
    for instr in SOURDOUGH_DATA["instructions"]:
        resolved_content: list[dict] = [
            {
                "t": "ref",
                "ri_id": ri_id_by_index[seg["ingredient_index"]],
                "qty": seg.get("qty"),
                "unit": seg.get("unit"),
            }
            if seg["t"] == "ref"
            else seg
            for seg in instr["content"]
        ]
        session.add(RecipeInstruction(
            recipe_id=sourdough_recipe.id,
            order=instr["order"],
            content=resolved_content,
        ))


def instantiate_db_meal_plans(session: Session, users: dict[str, User], recipes: dict[str, Recipe]) -> None:
    session.add(MealPlan(date=date(2025, 10, 12), mealOfDay="Breakfast", user=users["Emily"], recipe=recipes["Steak and Potatoes"]))
    session.add(MealPlan(date=date(2025, 10, 12), mealOfDay="Breakfast", user=users["Rehan"], recipe=recipes["Steak and Potatoes"]))
    session.add(MealPlan(date=date(2025, 10, 6), mealOfDay="Lunch", user=users["Rehan"], recipe=recipes["Steak and Potatoes"]))
    session.add(MealPlan(date=date(2025, 10, 7), mealOfDay="Dinner", user=users["Rehan"], recipe=recipes["Pancakes"]))
    session.add(MealPlan(date=date(2025, 10, 8), mealOfDay="Lunch", user=users["Emily"], recipe=recipes["Pancakes"]))


def needs_seed(session: Session) -> bool:
    """Whether the DB lacks seed data and should be (re-)seeded by the lifespan.

    Uses Ingredient as a canary because it is the first table populated by the seed sequence
    and has no inbound FKs — a non-empty Ingredient table is a reliable signal that the seed
    completed at least once. Decoupling seed-state from file-state (vs. the prior
    `os.path.exists(sqlite_file_path)` check) lets a failed mid-seed retry cleanly on the next
    startup instead of leaving the app booting with empty tables forever.
    """
    return session.exec(select(Ingredient).limit(1)).first() is None


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Application startup...")
    create_db_and_tables()
    with Session(engine) as session:
        if needs_seed(session):
            logger.info("No seed data present; creating initial data...")
            # Single transaction across all seeders so a mid-seed failure rolls back fully
            # instead of leaving the DB half-populated. Children reference parents via the
            # ORM relationship attrs (ingredient=, recipe_kind=, user=, recipe=) rather than
            # raw FK ids — SQLAlchemy's UnitOfWork sorts flush order from relationship()
            # declarations, not from raw ForeignKey columns, so passing the parent object
            # is what guarantees the parent INSERT fires first.
            try:
                ingredients = instantiate_db_ingredients(session)
                instantiate_db_pantry(session, ingredients)
                recipe_kinds = instantiate_db_recipe_kinds(session)
                recipes = instantiate_db_recipes(session, recipe_kinds)
                instantiate_db_sourdough_boule_links(session)
                users = instantiate_db_users(session)
                instantiate_db_meal_plans(session, users, recipes)
                session.commit()
            except Exception:
                session.rollback()
                logger.exception("Initial data seed failed; rolling back.")
                raise
    yield
    logger.info("Application shutdown...")


app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "https://localhost:5173",
        "http://localhost:8000",
        "https://localhost:8000",
    ],
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type"],
)

app.include_router(ingredients.router)
app.include_router(pantry.router)
app.include_router(recipes.router)
app.include_router(recipe_kinds.router)
app.include_router(meal_plans.router)
app.include_router(users.router)


@app.get("/")
def read_root():
    return {"Hello": "World"}
