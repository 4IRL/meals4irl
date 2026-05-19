from contextlib import asynccontextmanager
from datetime import date
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import Engine, inspect
from sqlmodel import Session, select

import models  # noqa: F401 — ensures all table models are registered in SQLModel metadata
from database import create_db_and_tables, engine, sqlite_file_path
from models import (
    Ingredient, PantryItem, RecipeKind, Recipe, User, MealPlan,
)
from routers import ingredients, pantry, recipes, recipe_kinds, meal_plans, users

logger = logging.getLogger("uvicorn")


def instantiate_db_ingredients(session: Session):
    session.add(Ingredient(name="strawberries", qualifiers="dried", density=0.6, massUnit="g", volumeUnit="mL"))
    session.add(Ingredient(name="prunes"))
    session.add(Ingredient(name="nut", qualifiers="walnut"))
    session.add(Ingredient(name="butter", qualifiers="unsalted", density=113 / 8, massUnit="g", volumeUnit="tbsp"))


def instantiate_db_pantry(session: Session):
    session.add(PantryItem(containerSize=8, containerUnit="oz", qty=2, lastStocked=date(2024, 6, 1), expiryDate=date(2024, 6, 14), ingredient_id=1))
    session.add(PantryItem(containerSize=24, containerUnit="oz", qty=0, lastStocked=date(2024, 6, 1), ingredient_id=2))
    session.add(PantryItem(containerSize=8, containerUnit="tbsp", brand="Kerrygold", qty=4, lastStocked=date(2024, 6, 1), ingredient_id=4))


def instantiate_db_recipe_kinds(session: Session):
    session.add(RecipeKind(name="Dairy", color="#3b82f6"))
    session.add(RecipeKind(name="Meat", color="#ef4444"))
    session.add(RecipeKind(name="Pareve", color="#009688"))
    session.add(RecipeKind(name="Other", color="#9c27b0"))


def instantiate_db_recipes(session: Session):
    session.add(Recipe(title="Pancakes", lastAssigned=date(2025, 4, 25), recipe_kind_id=1))
    session.add(Recipe(title="Steak and Potatoes", lastAssigned=date(2025, 1, 30), recipe_kind_id=2))


def instantiate_db_users(session: Session):
    session.add(User(name="Emily"))
    session.add(User(name="Rehan"))


def instantiate_db_meal_plan(session: Session):
    session.add(MealPlan(date=date(2025, 10, 12), mealOfDay="Breakfast", user_id=1, recipe_id=2))
    session.add(MealPlan(date=date(2025, 10, 12), mealOfDay="Breakfast", user_id=2, recipe_id=2))
    session.add(MealPlan(date=date(2025, 10, 6), mealOfDay="Lunch", user_id=2, recipe_id=2))
    session.add(MealPlan(date=date(2025, 10, 7), mealOfDay="Dinner", user_id=2, recipe_id=1))
    session.add(MealPlan(date=date(2025, 10, 8), mealOfDay="Lunch", user_id=1, recipe_id=1))


LEGACY_TABLE_NAMES = frozenset({"recipe_ingredient", "recipe_instruction"})


def check_for_legacy_tables(db_engine: Engine) -> None:
    """Log an error if a stale M4I.db retains pre-rename link tables.

    Review 1 items 5/6 renamed the link tables from `recipe_ingredient`/`recipe_instruction` to
    `recipeingredient`/`recipeinstructionlink`. A stale DB keeps both names side-by-side, and ORM
    relationships silently resolve to the new empty ones. This probe runs on every startup so the
    failure is loud instead of silent.
    """
    present = set(inspect(db_engine).get_table_names())
    found = LEGACY_TABLE_NAMES & present
    if found:
        logger.error(
            "Legacy table(s) detected in %s: %s. The schema was renamed in a prior PR; delete the DB "
            "file and restart to recreate it cleanly (the lifespan will re-seed automatically).",
            sqlite_file_path,
            ", ".join(sorted(found)),
        )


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
    check_for_legacy_tables(engine)
    with Session(engine) as session:
        if needs_seed(session):
            logger.info("No seed data present; creating initial data...")
            # Single transaction across all seeders so a mid-seed failure rolls back fully
            # instead of leaving the DB half-populated. Hardcoded FK ids (ingredient_id=1, etc.)
            # rely on session.add() order matching SQLite autoincrement assignment at commit time,
            # so the call order below must keep parents before children.
            try:
                instantiate_db_ingredients(session)
                instantiate_db_pantry(session)
                instantiate_db_recipe_kinds(session)
                instantiate_db_recipes(session)
                instantiate_db_users(session)
                instantiate_db_meal_plan(session)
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
