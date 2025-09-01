from contextlib import asynccontextmanager
from datetime import date
import os

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import IntegrityError
from sqlmodel import Column, Date, DateTime, Relationship, Field, SQLModel, Session, create_engine, select

# from routers import ingredients, pantry

class Recipe_Ingredient(SQLModel, table=True):
    order: int
    qty: float | None
    unit: str | None
    modifiers: str | None

    ingredient_id: int | None = Field(default=None, foreign_key="ingredient.id", primary_key=True)
    recipe_id: int | None = Field(default=None, foreign_key="recipe.id", primary_key=True)

class IngredientBase(SQLModel):
    name: str
    qualifiers: str | None = None
    density: float | None 
    massUnit: str | None 
    volumeUnit: str | None

class Ingredient(IngredientBase, table=True):
    id: int | None = Field(default=None, primary_key=True)
    used_in_recipes: list["Recipe"] = Relationship(
        back_populates="ingredients",
        link_model=Recipe_Ingredient,
    )

class IngredientCreate(IngredientBase):
    pass

class IngredientPublic(IngredientBase):
    id: int

class PantryItemBase(SQLModel):
    qty: int
    containerSize: int
    containerUnit: str
    lastStocked: date = Field(sa_column=Column(Date)) 
    brand: str | None = None
    store: str | None = None
    expiryDate: date | None = None

    ingredient_id: int = Field(foreign_key="ingredient.id")

class PantryItem(PantryItemBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

class PantryItemCreate(PantryItemBase):
    pass

class PantryItemPublic(PantryItemBase):
    id: int

class RecipeKindBase(SQLModel):
    kind: str
    color: str

class RecipeKind(RecipeKindBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

class RecipeKindCreate(RecipeKindBase):
    pass

class RecipeKindPublic(RecipeKindBase):
    id: int

class RecipeBase(SQLModel):
    title: str
    recipeInstructions: str | None = None
    lastAssigned: date | None = None
    notes: str | None = None

    recipe_kind_id: int | None = Field(default=None, foreign_key="recipekind.id")

class Recipe(RecipeBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    ingredients: list["Ingredient"] = Relationship(
        back_populates="used_in_recipes",
        link_model=Recipe_Ingredient
    )
    # tags: list["Recipe_Tag"] | None = Relationship(back_populates="recipe")

class RecipeCreate(RecipeBase):
    pass

class RecipePublic(RecipeBase):
    id: int

sqlite_file_name = "M4I.db"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
database_url = f"sqlite:///{os.path.join(BASE_DIR, sqlite_file_name)}"
engine = create_engine(database_url, echo=True)

def create_db_and_tables():
    SQLModel.metadata.create_all(engine)

def get_session():
    with Session(engine) as session:
        yield session

def instantiate_db_ingredients():
    with Session(engine) as session:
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

def instantiate_db_pantry():
    with Session(engine) as session:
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

def instantiate_db_recipes():
    with Session(engine) as session:
        recipe_1 = Recipe(
            title="Pancakes",
            kind="dairy",
            # recipeInstructions='{order: 1, instruction: "Mis en place cold, wet ingredients. Allow 30 min to come to room temperature."}, { order: 2, instruction: "Mix dry ingredients and wet ingredients separately til homogeneous. Fold together."}, {order: 3, instruction: "Pan fry in butter. Griddle temp (375F), approx 3 min first side, 2 min other side "}'
        )

        session.add(recipe_1)
        session.commit()

@asynccontextmanager
async def lifespan(app: FastAPI):
    print("Application startup...")
    
    # Check if the database file already exists
    # Make sure to set your DATABASE_URL environment variable correctly
    db_path = os.environ.get("DATABASE_URL", "sqlite:///./M4I.db").replace("sqlite:///", "")
    first_time = not os.path.exists(db_path)
    create_db_and_tables()
    
    if first_time:
        get_session()
        print("Database not found. Creating initial data...")
        instantiate_db_ingredients()
        instantiate_db_pantry()
        instantiate_db_recipes()
    
    yield
    
    print("Application shutdown...")

app = FastAPI(lifespan=lifespan)

origins = [
    "http://localhost:5173",
    "http://localhost:8000"
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

# app.include_router(ingredients.router)
# app.include_router(pantry.router)

@app.get("/")
def read_root():
    return {"Hello": "World"}

@app.post("/ingredient", response_model=IngredientCreate)
def create_ingredient(ingredient: Ingredient):
    with Session(engine) as session:
        try:
            session.add(ingredient)
            session.commit()
            session.refresh(ingredient)
            return ingredient
        except IntegrityError:
            session.rollback()
            raise HTTPException(
                status_code=409,
                detail=f"'{ingredient.name}' '{ingredient.qualifiers}' already exists in DB."
            )
        finally:
            session.close()

@app.get("/ingredients/", response_model=list[Ingredient])
def read_ingredients():
    with Session(engine) as session:
        ingredients = session.exec(select(Ingredient)).all()
        return ingredients
    
@app.get("/ingredient/{ingredient_id}", response_model=IngredientPublic)
def read_ingredient(ingredient_id: int):
    with Session(engine) as session:
        ingredient = session.get(Ingredient, ingredient_id)
        return ingredient

@app.post("/pantry_item", response_model=PantryItemCreate)
def create_pantry_item(pantry_item: PantryItem):
    with Session(engine) as session:
        try:
            pantry_item = PantryItem.model_validate(pantry_item)
            session.add(pantry_item)
            session.commit()
            session.refresh(pantry_item)
            return pantry_item
        except IntegrityError:
            session.rollback()
            raise HTTPException(
                status_code=409,
                detail="Something went wrong with a POST pantry_item."
            )
        finally:
            session.close()
    
@app.get("/pantry/", response_model=list[PantryItem])
def read_pantry():
    with Session(engine) as session:
        items = session.exec(select(PantryItem)).all()
        return items
    
@app.get("/pantry_item/{pantry_id}", response_model=PantryItemPublic)
def read_pantry_item(pantry_id: int):
    with Session(engine) as session:
        ingredient = session.get(PantryItem, pantry_id)
        return ingredient

@app.post("/recipe", response_model=RecipeCreate)
def create_recipe(recipe: Recipe):
    with Session(engine) as session:
        try:
            recipe = Recipe.model_validate(recipe)
            session.add(recipe)
            session.commit()
            session.refresh(recipe)
            return recipe
        except IntegrityError:
            session.rollback()
            raise HTTPException(
                status_code=409,
                detail="Something went wrong with a POST recipe."
            )
        finally:
            session.close()
    
@app.get("/recipes/", response_model=list[Recipe])
def read_recipes():
    with Session(engine) as session:
        recipes = session.exec(select(Recipe)).all()
        return recipes
    
@app.get("/recipe/{recipe_id}", response_model=RecipePublic)
def read_recipe(recipe_id: int):
    with Session(engine) as session:
        ingredient = session.get(PantryItem, recipe_id)
        return ingredient