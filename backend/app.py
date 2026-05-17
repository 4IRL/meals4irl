from contextlib import asynccontextmanager
from datetime import date
import logging
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session

import models  # noqa: F401 — ensures all table models are registered in SQLModel metadata
from database import create_db_and_tables, engine, sqlite_file_path
from models import (
    Ingredient, PantryItem, RecipeKind, Recipe, User, MealPlan,
)
from routers import ingredients, pantry, recipes, recipe_kinds, meal_plans, users

logger = logging.getLogger("uvicorn")


def instantiate_db_ingredients():
    with Session(engine) as session:
        session.add(Ingredient(name="strawberries", qualifiers="dried", density=0.6, massUnit="g", volumeUnit="mL"))
        session.add(Ingredient(name="prunes"))
        session.add(Ingredient(name="nut", qualifiers="walnut"))
        session.add(Ingredient(name="butter", qualifiers="unsalted", density=113 / 8, massUnit="g", volumeUnit="tbsp"))
        session.commit()


def instantiate_db_pantry():
    with Session(engine) as session:
        session.add(PantryItem(containerSize=8, containerUnit="oz", qty=2, lastStocked=date(2024, 6, 1), expiryDate=date(2024, 6, 14), ingredient_id=1))
        session.add(PantryItem(containerSize=24, containerUnit="oz", qty=0, lastStocked=date(2024, 6, 1), ingredient_id=2))
        session.add(PantryItem(containerSize=8, containerUnit="tbsp", brand="Kerrygold", qty=4, lastStocked=date(2024, 6, 1), ingredient_id=4))
        session.commit()


def instantiate_db_recipe_kinds():
    with Session(engine) as session:
        session.add(RecipeKind(name="Dairy", color="#3b82f6"))
        session.add(RecipeKind(name="Meat", color="#ef4444"))
        session.add(RecipeKind(name="Pareve", color="#009688"))
        session.add(RecipeKind(name="Other", color="#9c27b0"))
        session.commit()


def instantiate_db_recipes():
    with Session(engine) as session:
        session.add(Recipe(title="Pancakes", lastAssigned=date(2025, 4, 25), recipe_kind_id=1))
        session.add(Recipe(title="Steak and Potatoes", lastAssigned=date(2025, 1, 30), recipe_kind_id=2))
        session.commit()


def instantiate_db_users():
    with Session(engine) as session:
        session.add(User(name="Emily"))
        session.add(User(name="Rehan"))
        session.commit()


def instantiate_db_meal_plan():
    with Session(engine) as session:
        session.add(MealPlan(date=date(2025, 10, 12), mealOfDay="Breakfast", user_id=1, recipe_id=2))
        session.add(MealPlan(date=date(2025, 10, 12), mealOfDay="Breakfast", user_id=2, recipe_id=2))
        session.add(MealPlan(date=date(2025, 10, 6), mealOfDay="Lunch", user_id=2, recipe_id=2))
        session.add(MealPlan(date=date(2025, 10, 7), mealOfDay="Dinner", user_id=2, recipe_id=1))
        session.add(MealPlan(date=date(2025, 10, 8), mealOfDay="Lunch", user_id=1, recipe_id=1))
        session.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Application startup...")
    first_time = not os.path.exists(sqlite_file_path)
    create_db_and_tables()
    if first_time:
        logger.info("Database not found. Creating initial data...")
        instantiate_db_ingredients()
        instantiate_db_pantry()
        instantiate_db_recipe_kinds()
        instantiate_db_recipes()
        instantiate_db_users()
        instantiate_db_meal_plan()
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
    allow_credentials=True,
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
