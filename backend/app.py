from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta
import os

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import field_validator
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

class Recipe_Instruction(SQLModel, table=True):
    order: int

    recipe_id: int | None = Field(default=None, foreign_key="recipe.id", primary_key=True)
    recipe_instruction_id: int | None = Field(default=None, foreign_key="recipeinstruction.id", primary_key=True)

class MealPlanBase(SQLModel):
    date: date
    mealOfDay: str

    user_id: int = Field(default=None, foreign_key="user.id")
    recipe_id: int = Field(default=None, foreign_key="recipe.id")

class MealPlan(MealPlanBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

class MealPlanCreate(MealPlanBase):
    @field_validator("date", mode="before")
    def parse_date(cls, v):
        if isinstance(v, str):
            try:
                # Handles ISO8601 datetime strings
                return datetime.fromisoformat(v.replace("Z", "+00:00")).date()
            except ValueError:
                pass
        return v
    pass

class MealPlanPublic(MealPlanBase):
    id: int

class UserBase(SQLModel):
    name: str

class User(UserBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

class UserCreate(UserBase):
    pass

class UserPublic(UserBase):
    id: int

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
    name: str
    color: str

class RecipeKind(RecipeKindBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

class RecipeKindCreate(RecipeKindBase):
    pass

class RecipeKindPublic(RecipeKindBase):
    id: int

class RecipeBase(SQLModel):
    title: str
    lastAssigned: date | None = None
    notes: str | None = None

    recipe_kind_id: int = Field(default=None, foreign_key="recipekind.id")

class Recipe(RecipeBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    ingredients: list["Ingredient"] = Relationship(
        back_populates="used_in_recipes",
        link_model=Recipe_Ingredient
    )
    instructions: list["RecipeInstruction"] = Relationship(
        back_populates="used_in_recipes",
        link_model=Recipe_Instruction
    )
    # tags: list["Recipe_Tag"] | None = Relationship(back_populates="recipe")

class RecipeCreate(RecipeBase):
    pass

class RecipePublic(RecipeBase):
    id: int

class RecipeInstructionBase(SQLModel):
    instruction: str | None

    recipe_id: int = Field(default=None, foreign_key="recipe.id")

class RecipeInstruction(RecipeInstructionBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    used_in_recipes: list["Recipe"] = Relationship(
        back_populates="instructions",
        link_model=Recipe_Instruction,
    )
    # tags: list["Recipe_Tag"] | None = Relationship(back_populates="recipe")

class RecipeInstructionCreate(RecipeInstructionBase):
    pass

class RecipeInstructionPublic(RecipeInstructionBase):
    id: int

class DailyNoteBase(SQLModel):
    day: date | None = None
    notes: str | None = None

class DailyNote(DailyNoteBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

class DailyNoteCreate(DailyNoteBase):
    pass

class DailyNotePublic(DailyNoteBase):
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

def instantiate_db_recipe_kinds():
    with Session(engine) as session:
        recipe_kind_1 = RecipeKind(
            name="Dairy",
            color="#3b82f6",
        )
        recipe_kind_2 = RecipeKind(
            name="Meat",
            color="#ef4444",
        )
        recipe_kind_3 = RecipeKind(
            name="Pareve",
            color="#009688",
        )
        recipe_kind_4 = RecipeKind(
            name="Other",
            color="#9c27b0",
        )

        session.add(recipe_kind_1)
        session.add(recipe_kind_2)
        session.add(recipe_kind_3)
        session.add(recipe_kind_4)
        session.commit()

def instantiate_db_recipes():
    with Session(engine) as session:
        recipe_1 = Recipe(
            title = "Pancakes",
            lastAssigned = date(2025, 4, 25),
            recipe_kind_id = 1,
            
            # recipeInstructions='{order: 1, instruction: "Mis en place cold, wet ingredients. Allow 30 min to come to room temperature."}, { order: 2, instruction: "Mix dry ingredients and wet ingredients separately til homogeneous. Fold together."}, {order: 3, instruction: "Pan fry in butter. Griddle temp (375F), approx 3 min first side, 2 min other side "}'
        )
        recipe_2 = Recipe(
            title = "Steak and Potatoes",
            lastAssigned = date(2025, 1, 30),
            recipe_kind_id = 2
            # recipeInstructions='{order: 1, instruction: "Mis en place cold, wet ingredients. Allow 30 min to come to room temperature."}, { order: 2, instruction: "Mix dry ingredients and wet ingredients separately til homogeneous. Fold together."}, {order: 3, instruction: "Pan fry in butter. Griddle temp (375F), approx 3 min first side, 2 min other side "}'
        )

        session.add(recipe_1)
        session.add(recipe_2)
        session.commit()

def instantiate_db_users():
    with Session(engine) as session:
        user_1 = User(
            name = "Emily",
        )
        user_2 = User(
            name = "Rehan",
        )

        session.add(user_1)
        session.add(user_2)
        session.commit()

def instantiate_db_meal_plan():
    with Session(engine) as session:
        meal_plan_1 = MealPlan(
            date = date(2025, 10, 12),
            mealOfDay = "Breakfast",
            user_id = 1,
            recipe_id = 2
        )
        meal_plan_5 = MealPlan(
            date = date(2025, 10, 12),
            mealOfDay = "Breakfast",
            user_id = 2,
            recipe_id = 2
        )
        meal_plan_2 = MealPlan(
            date = date(2025, 10, 6),
            mealOfDay="Lunch",
            user_id = 2,
            recipe_id = 2
        )
        meal_plan_3 = MealPlan(
            date = date(2025, 10, 7),
            mealOfDay="Dinner",
            user_id = 2,
            recipe_id = 1
        )
        meal_plan_4 = MealPlan(
            date = date(2025, 10, 8),
            mealOfDay="Lunch",
            user_id = 1,
            recipe_id = 1
        )

        session.add(meal_plan_1)
        session.add(meal_plan_2)
        session.add(meal_plan_3)
        session.add(meal_plan_4)
        session.add(meal_plan_5)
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
        instantiate_db_recipe_kinds()
        instantiate_db_recipes()
        instantiate_db_users()
        instantiate_db_meal_plan()
    yield
    
    print("Application shutdown...")

app = FastAPI(lifespan=lifespan)

origins = [
    "http://localhost:5173",
    "https://localhost:5173",
    "http://localhost:8000",
    "https://localhost:8000"
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    # allow_origins=["*"],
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

@app.get("/ingredients/", response_model=list[IngredientPublic])
def read_ingredients():
    with Session(engine) as session:
        ingredients = session.exec(select(Ingredient)).all()
        return ingredients
    
@app.get("/ingredient/{ingredient_id}", response_model=IngredientPublic)
def read_ingredient(ingredient_id: int):
    with Session(engine) as session:
        ingredient = session.get(Ingredient, ingredient_id)
        return ingredient
    
@app.put("/ingredient/{ingredient_id}", response_model=IngredientPublic)
def update_ingredient(ingredient_id: int):
    with Session(engine) as session:
        ingredient = session.get(Ingredient, ingredient_id)
        return ingredient

@app.delete("/ingredient/{ingredient_id}", response_model=IngredientPublic)
def delete_ingredient(ingredient_id: int):
    with Session(engine) as session:
        ingredient = session.delete(Ingredient, ingredient_id)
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
    
@app.get("/pantry_item/{pantry_item_id}", response_model=PantryItemPublic)
def read_pantry_item(pantry_item_id: int):
    with Session(engine) as session:
        pantry_item = session.get(PantryItem, pantry_item_id)
        return pantry_item

@app.put("/pantry_item/{ingredient_id}", response_model=PantryItemPublic)
def update_pantry_item(pantry_item_id: int):
    with Session(engine) as session:
        pantry_item = session.get(PantryItem, pantry_item_id)
        return pantry_item

@app.delete("/pantry_item/{ingredient_id}", response_model=PantryItemPublic)
def delete_pantry_item(pantry_item_id: int):
    with Session(engine) as session:
        pantry_item = session.delete(PantryItem, pantry_item_id)
        return pantry_item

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
    
@app.get("/recipe_titles_and_kind_ids/", response_model=list[Recipe])
def read_recipe_titles_and_kind_ids():
    with Session(engine) as session:
        recipe_titles_and_kind_ids = session.exec(select(Recipe.title, Recipe.recipe_kind_id)).all()
        return recipe_titles_and_kind_ids
    
@app.get("/recipe/{recipe_id}", response_model=RecipePublic)
def read_recipe(recipe_id: int):
    with Session(engine) as session:
        recipe = session.get(Recipe, recipe_id)
        return recipe
    
@app.delete("/recipe/{recipe_id}", response_model=RecipePublic)
def delete_recipe(recipe_id: int):
    with Session(engine) as session:
        recipe = session.delete(Recipe, recipe_id)
        return recipe

@app.post("/recipe_kind", response_model=RecipeKindPublic)
def create_recipe_kind(recipe_kind: RecipeKind):
    with Session(engine) as session:
        try:
            session.add(recipe_kind)
            session.commit()
            session.refresh(recipe_kind)
            return recipe_kind
        except IntegrityError:
            session.rollback()
            raise HTTPException(
                status_code=409,
                detail=f"'{recipe_kind.name}' already exists in DB."
            )
        finally:
            session.close()

@app.get("/recipe_kinds/", response_model=list[RecipeKind])
def read_recipe_kinds():
    with Session(engine) as session:
        recipe_kinds = session.exec(select(RecipeKind)).all()
        return recipe_kinds

@app.put("/recipe_kind/{recipe_kind_id}", response_model=RecipeKindPublic)
def update_recipe_kind(recipe_kind_id: int):
    with Session(engine) as session:
        recipe_kind = session.get(Ingredient, recipe_kind_id)
        return recipe_kind

@app.delete("/recipe_kind/{recipe_kind_id}", response_model=RecipeKindPublic)
def delete_recipe_kind(recipe_kind_id: int):
    with Session(engine) as session:
        recipe_kind = session.delete(Ingredient, recipe_kind_id)
        return recipe_kind

@app.post("/meal_plan", response_model=MealPlanCreate)
def create_meal_plan(meal_plan: MealPlan):
    with Session(engine) as session:
        try:
            meal_plan = MealPlan.model_validate(meal_plan)
            session.add(meal_plan)
            session.commit()
            session.refresh(meal_plan)
            return meal_plan
        except IntegrityError:
            session.rollback()
            raise HTTPException(
                status_code=409,
                detail="Something went wrong with a POST meal_plan."
            )
        finally:
            session.close()
    
@app.get("/meal_plans/", response_model=list[MealPlan])
def read_meal_plans_date_bounded(start_date: date):
    end_date = start_date + timedelta(days=7)
    with Session(engine) as session:
        meal_plans = session.exec(
            select(MealPlan)
            .where(MealPlan.date >= start_date)
            .where(MealPlan.date < end_date)
        ).all()
        return meal_plans
    
@app.get("/meal_plans/", response_model=list[MealPlan])
def read_meal_plans():
    with Session(engine) as session:
        meal_plans = session.exec(select(MealPlan)).all()
        return meal_plans
       
@app.get("/meal_plan/{meal_plan_id}", response_model=MealPlanPublic)
def read_meal_plan(meal_plan_id: int):
    with Session(engine) as session:
        recipe = session.get(Recipe, meal_plan_id)
        return recipe
    
@app.delete("/meal_plan/{meal_plan_id}", response_model=MealPlanPublic)
def delete_meal_plan(meal_plan_id: int):
    with Session(engine) as session:
        recipe = session.delete(Recipe, meal_plan_id)
        return recipe

@app.post("/user", response_model=UserCreate)
def create_user(user: User):
    with Session(engine) as session:
        try:
            session.add(user)
            session.commit()
            session.refresh(user)
            return user
        except IntegrityError:
            session.rollback()
            raise HTTPException(
                status_code=409,
                detail=f"'{user.name}' '{user.id}' already exists in DB."
            )
        finally:
            session.close()

@app.get("/users/", response_model=list[UserPublic])
def read_users():
    with Session(engine) as session:
        users = session.exec(select(User)).all()
        return users
    
@app.get("/user/{user_id}", response_model=UserPublic)
def read_user(user_id: int):
    with Session(engine) as session:
        ingredient = session.get(User, user_id)
        return ingredient
    
@app.put("/user/{user_id}", response_model=UserPublic)
def update_user(user_id: int):
    with Session(engine) as session:
        user = session.get(User, user_id)
        return user

@app.delete("/user/{user_id}", response_model=UserPublic)
def delete_user(user_id: int):
    with Session(engine) as session:
        user = session.delete(User, user_id)
        return user
