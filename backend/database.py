from datetime import date
import os
# from typing import TYPE_CHECKING

from sqlmodel import create_engine, SQLModel, Session

from app import Ingredient
from app import PantryItem
from app import Recipe

# if TYPE_CHECKING:
#     from models.ingredient import Ingredient
#     from models.pantry import PantryItem
#     from models.recipe import Recipe

sqlite_file_name = "M4I.db"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
database_url = f"sqlite:///{os.path.join(BASE_DIR, sqlite_file_name)}"
engine = create_engine(database_url, echo=True)

def create_db_and_tables():
    SQLModel.metadata.create_all(engine)

def get_session():
    with Session(engine) as session:
        yield session

def instantiate_db_ingredients(session: Session):
    ingredient_1 = Ingredient(
        name = "strawberries", 
        qualifiers = "dried",
        density = 0.6,
        massUnit = "g",
        volumeUnit = "mL"
    )
    ingredient_2 = Ingredient(
        name = "prunes"
    )
    ingredient_3 = Ingredient(
        name = "nut",
        qualifiers = "walnut"
    )
    ingredient_4 = Ingredient(
        name = "butter", 
        qualifiers = "unsalted",
        density = 113 / 8,
        massUnit = "g",
        volumeUnit = "tbsp"
    )

    session.add(ingredient_1)
    session.add(ingredient_2)
    session.add(ingredient_3)
    session.add(ingredient_4)

    session.commit()

def instantiate_db_pantry(session: Session):
    ingredient_1 = PantryItem(
        containerSize = 8,
        containerUnit = "oz",
        qty = 2,
        inStock = True,
        lastStocked = date(2024, 6, 1),
        expiryDate = date(2024, 6, 14),
        ingredient_id = 1
    )
    ingredient_2 = PantryItem(
        containerSize = 24,
        containerUnit = "oz",
        qty = 0,
        ingredient_id = 2
    )
    ingredient_4 = PantryItem(
        containerSize = 8,
        containerUnit = "tbsp",
        brand = "Kerrygold",
        qty = 4,
        inStock = True,
        ingredient_id = 4
    )

    session.add(ingredient_1)
    session.add(ingredient_2)
    session.add(ingredient_4)

    session.commit()

def instantiate_db_recipes(session: Session):
    recipe_1 = Recipe(
        title="Pancakes",
        category="dairy",
        recipeInstructions='{order: 1, instruction: "Mis en place cold, wet ingredients. Allow 30 min to come to room temperature."}, { order: 2, instruction: "Mix dry ingredients and wet ingredients separately til homogeneous. Fold together."}, {order: 3, instruction: "Pan fry in butter. Griddle temp (375F), approx 3 min first side, 2 min other side "}'
    )

    session.add(recipe_1)
    session.commit()