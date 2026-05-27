from contextlib import asynccontextmanager
from datetime import date
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, select

import models  # noqa: F401 — ensures all table models are registered in SQLModel metadata
from database import create_db_and_tables, engine
from models import (
    Ingredient, PantryItem, RecipeKind, Recipe, User, MealPlan,
)
from routers import ingredients, pantry, recipes, recipe_kinds, meal_plans, users

logger = logging.getLogger("uvicorn")


def instantiate_db_ingredients(session: Session) -> dict[str, Ingredient]:
    ingredients = {
        "strawberries": Ingredient(name="strawberries", qualifiers=["dried"], density=0.6, massUnit="g", volumeUnit="mL"),
        "prunes": Ingredient(name="prunes"),
        "nut": Ingredient(name="nut", qualifiers=["walnut"]),
        "butter": Ingredient(name="butter", qualifiers=["unsalted"], density=113 / 8, massUnit="g", volumeUnit="tbsp"),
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
    recipes = {
        "Pancakes": Recipe(title="Pancakes", lastAssigned=date(2025, 4, 25), recipe_kind=recipe_kinds["Dairy"]),
        "Steak and Potatoes": Recipe(title="Steak and Potatoes", lastAssigned=date(2025, 1, 30), recipe_kind=recipe_kinds["Meat"]),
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
