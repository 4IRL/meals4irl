> **STATUS: Merged `3a8f73a` (#4).** Frozen — historical record, do not edit.
> **Outcome:** Backend consolidation: one router per resource, the `XBase/X/XCreate/XPublic/XUpdate` model pattern and `apply_update`, plus the pytest bootstrap. Was archived by hand in the old `plans/complete/` folder; moved here by /compact-plans.

# Backend Consolidation Plan

## Context

The backend is mid-refactor. Someone started extracting models from the monolithic `app.py` into a `models/` directory and began creating dedicated router files, but neither effort was completed. As a result:

- **Models** are defined in two places (`app.py` and `models/`) with diverging schemas
- **Routers** exist (`routers/ingredients.py`, `routers/pantry.py`) but are commented out, with duplicate inline routes still active in `app.py`
- **`database.py`** imports from `app.py` (circular dependency) and contains duplicate instantiation functions
- Several **route handlers contain bugs** (wrong model references, mismatched path params, duplicate routes)

The goal: make `app.py` a thin application shell (setup, lifespan, middleware, router includes only), with all models in `models/` and all routes in `routers/`.

**Canonical source of truth:** `app.py` is more up-to-date than `models/`. The plan migrates toward `app.py`'s schema (e.g., `recipe_kind_id` FK over `category: str`, `RecipeInstruction` as a table, proper `table=False` on base classes).

---

## Critical Files

| File | Role | Action |
|------|------|--------|
| `backend/app.py` | Main entry point (645 lines, monolithic) | Gut to shell — remove inline models and routes |
| `backend/database.py` | DB setup + circular import | Remove circular import and duplicate functions |
| `backend/models/pantry.py` | Broken (`table=True` on base class) | Rewrite to match `app.py` schema |
| `backend/models/recipe.py` | Stale schema (`category`, `recipeInstructions` string) | Rewrite to match `app.py` schema |
| `backend/models/ingredient.py` | Mostly okay, minor alignment | Minor fix |
| `backend/models/recipe_kind.py` | Exact duplicate of app.py | No change needed |
| `backend/models/recipe_ingredient.py` | Exact duplicate of app.py | No change needed |
| `backend/models/auxiliary.py` | Never used (`Unit`, `Tag`) | Delete |
| `backend/models/recipe_tag.py` | Never used | Delete |
| `backend/routers/ingredients.py` | Incomplete (missing PUT/DELETE) | Add PUT/DELETE |
| `backend/routers/pantry.py` | Wrong prefix, incomplete | Fix prefix and add PUT/DELETE |

**Files to create:**
- `backend/models/recipe_instruction.py`
- `backend/models/meal_plan.py`
- `backend/models/user.py`
- `backend/models/daily_note.py`
- `backend/routers/recipes.py`
- `backend/routers/recipe_kinds.py`
- `backend/routers/meal_plans.py`
- `backend/routers/users.py`

---

## Known Bugs to Fix Simultaneously

### 1. Wrong model in route handlers (app.py)
```python
# BROKEN — update/delete recipe_kind uses Ingredient model
session.get(Ingredient, recipe_kind_id)      # line 549
session.delete(Ingredient, recipe_kind_id)   # line 555

# BROKEN — read/delete meal_plan uses Recipe model
session.get(Recipe, meal_plan_id)            # line 596
session.delete(Recipe, meal_plan_id)         # line 602

# FIX: use the correct model in each router handler
session.get(RecipeKind, recipe_kind_id)
session.get(MealPlan, meal_plan_id)
```

### 2. Mismatched path parameter names (app.py lines 469, 475)
```python
# BROKEN — URL param is {ingredient_id} but function expects pantry_item_id
@app.put("/pantry_item/{ingredient_id}", ...)
def update_pantry_item(pantry_item_id: int): ...

# FIX
@router.put("/{pantry_item_id}", ...)
def update_pantry_item(pantry_item_id: int): ...
```

### 3. Duplicate GET `/meal_plans/` route (app.py lines 576, 587)
FastAPI silently ignores the second definition. The date-bounded query (line 576) is the useful one; the unbounded one (line 587) shadows it. Solution: make `start_date` an optional `Query` parameter with a default of `None`, or give them distinct paths.
```python
# FIX: use Optional query param
@router.get("/", response_model=list[MealPlanPublic])
def read_meal_plans(start_date: date | None = Query(default=None)):
    with Session(engine) as session:
        stmt = select(MealPlan)
        if start_date:
            end_date = start_date + timedelta(days=7)
            stmt = stmt.where(MealPlan.date >= start_date).where(MealPlan.date < end_date)
        return session.exec(stmt).all()
```

### 4. `inStock` field in seed data doesn't exist on schema
Both `app.py` and `database.py` call `PantryItem(inStock=True, ...)` — this field was removed from the schema. Remove from seed calls.

### 5. `PantryItemBase` incorrectly has `table=True` (models/pantry.py line 15)
```python
# BROKEN — base class creating its own table
class PantryItemBase(SQLModel, table=True):  # line 15 of models/pantry.py

# FIX — base classes never have table=True
class PantryItemBase(SQLModel):
    ...

class PantryItem(PantryItemBase, table=True):
    id: int | None = Field(default=None, primary_key=True)
```

### 6. `database.py` circular import
```python
# BROKEN (database.py lines 7-9) — imports from the app entry point
from app import Ingredient
from app import PantryItem
from app import Recipe

# FIX — database.py should have NO model imports at all
# Remove instantiation functions entirely (they belong in app.py lifespan)
```

---

## Target Architecture

```
backend/
├── app.py                    # Shell: lifespan, middleware, router includes only
├── database.py               # Only: engine, create_db_and_tables(), get_session()
├── enums.py                  # Unchanged
├── prestart.py               # Unchanged
├── models/
│   ├── __init__.py           # Export all models
│   ├── recipe_ingredient.py  # Recipe_Ingredient link table (unchanged)
│   ├── recipe_instruction.py # NEW: Recipe_Instruction link + RecipeInstruction model
│   ├── ingredient.py         # Fixed alignment
│   ├── pantry.py             # Fixed (table=True bug, schema aligned to app.py)
│   ├── recipe.py             # Fixed (recipe_kind_id FK, instructions Relationship)
│   ├── recipe_kind.py        # Already correct (exact match with app.py)
│   ├── meal_plan.py          # NEW: MealPlan + MealPlanCreate validator
│   ├── user.py               # NEW: User
│   └── daily_note.py         # NEW: DailyNote
└── routers/
    ├── __init__.py
    ├── ingredients.py        # Add PUT/DELETE
    ├── pantry.py             # Fix prefix, add PUT/DELETE
    ├── recipes.py            # NEW
    ├── recipe_kinds.py       # NEW
    ├── meal_plans.py         # NEW (with merged date-bounded GET)
    ├── users.py              # NEW
    └── daily_notes.py        # NEW (optional, no existing routes)
```

### Target `app.py` (post-refactor, ~50 lines)
```python
from contextlib import asynccontextmanager
import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from database import create_db_and_tables, get_session
from routers import ingredients, pantry, recipes, recipe_kinds, meal_plans, users

# Seed data functions stay here (they use lifespan context)
from models.ingredient import Ingredient
from models.pantry import PantryItem
...

@asynccontextmanager
async def lifespan(app: FastAPI):
    db_path = os.environ.get("DATABASE_URL", "sqlite:///./M4I.db").replace("sqlite:///", "")
    first_time = not os.path.exists(db_path)
    create_db_and_tables()
    if first_time:
        instantiate_db_ingredients()
        ...
    yield

app = FastAPI(lifespan=lifespan)
app.add_middleware(CORSMiddleware, ...)

app.include_router(ingredients.router)
app.include_router(pantry.router)
app.include_router(recipes.router)
app.include_router(recipe_kinds.router)
app.include_router(meal_plans.router)
app.include_router(users.router)

@app.get("/")
def read_root():
    return {"Hello": "World"}
```

### Target `database.py` (post-refactor, ~15 lines)
```python
import os
from sqlmodel import create_engine, SQLModel, Session

sqlite_file_name = "M4I.db"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
database_url = f"sqlite:///{os.path.join(BASE_DIR, sqlite_file_name)}"
engine = create_engine(database_url, echo=True)

def create_db_and_tables():
    SQLModel.metadata.create_all(engine)

def get_session():
    with Session(engine) as session:
        yield session
```

### Example new model file: `models/meal_plan.py`
```python
from datetime import date, datetime
from sqlmodel import Field, SQLModel
from pydantic import field_validator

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
                return datetime.fromisoformat(v.replace("Z", "+00:00")).date()
            except ValueError:
                pass
        return v

class MealPlanPublic(MealPlanBase):
    id: int
```

### Example new router file: `routers/meal_plans.py`
```python
from datetime import date, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.meal_plan import MealPlan, MealPlanCreate, MealPlanPublic

router = APIRouter(prefix="/meal_plans", tags=["meal_plans"])

@router.post("/", response_model=MealPlanPublic)
def create_meal_plan(*, session: Session = Depends(get_session), meal_plan: MealPlanCreate):
    db_meal_plan = MealPlan.model_validate(meal_plan)
    try:
        session.add(db_meal_plan)
        session.commit()
        session.refresh(db_meal_plan)
        return db_meal_plan
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Duplicate meal plan entry.")

@router.get("/", response_model=list[MealPlanPublic])
def read_meal_plans(start_date: date | None = Query(default=None), session: Session = Depends(get_session)):
    stmt = select(MealPlan)
    if start_date:
        end_date = start_date + timedelta(days=7)
        stmt = stmt.where(MealPlan.date >= start_date).where(MealPlan.date < end_date)
    return session.exec(stmt).all()

@router.get("/{meal_plan_id}", response_model=MealPlanPublic)
def read_meal_plan(meal_plan_id: int, session: Session = Depends(get_session)):
    meal_plan = session.get(MealPlan, meal_plan_id)
    if not meal_plan:
        raise HTTPException(status_code=404, detail="Meal plan not found.")
    return meal_plan

@router.delete("/{meal_plan_id}", response_model=MealPlanPublic)
def delete_meal_plan(meal_plan_id: int, session: Session = Depends(get_session)):
    meal_plan = session.get(MealPlan, meal_plan_id)
    if not meal_plan:
        raise HTTPException(status_code=404, detail="Meal plan not found.")
    session.delete(meal_plan)
    session.commit()
    return meal_plan
```

---

## TODO List

### Phase 1 — Fix and Complete `models/`

- [x] **1.1** Fix `models/pantry.py`: remove `table=True` from `PantryItemBase`, remove duplicate `id` field from `PantryItem`, align fields to `app.py` schema (`lastStocked` with `sa_column=Column(Date)`)
- [x] **1.2** Fix `models/recipe.py`: replace `category: str` and `recipeInstructions: str` with `recipe_kind_id` FK; add `instructions: list["RecipeInstruction"]` Relationship; remove commented-out `setup_relationships()` function
- [x] **1.3** Fix `models/ingredient.py`: remove `recipe_id` foreign key from `IngredientBase` (it's a link-table concern, not a base field); keep `used_in_recipes` Relationship on `Ingredient` only
- [x] **1.4** Create `models/recipe_instruction.py`: extract `RecipeInstructionBase`, `RecipeInstruction`, `RecipeInstructionCreate`, `RecipeInstructionPublic` and `Recipe_Instruction` link table from `app.py`
- [x] **1.5** Create `models/meal_plan.py`: extract `MealPlanBase`, `MealPlan`, `MealPlanCreate` (with `field_validator`), `MealPlanPublic` from `app.py`
- [x] **1.6** Create `models/user.py`: extract `UserBase`, `User`, `UserCreate`, `UserPublic` from `app.py`
- [x] **1.7** Create `models/daily_note.py`: extract `DailyNoteBase`, `DailyNote`, `DailyNoteCreate`, `DailyNotePublic` from `app.py`
- [x] **1.8** Update `models/__init__.py` to export all models from all new files
- [x] **1.9** Delete `models/auxiliary.py` (Unit and Tag — never imported or used anywhere)
- [x] **1.10** Delete `models/recipe_tag.py` (Recipe_Tag — never imported or used)

### Phase 2 — Fix `database.py`

- [x] **2.1** Remove lines 7–9 (circular import: `from app import Ingredient/PantryItem/Recipe`)
- [x] **2.2** Remove all `instantiate_db_*` functions — they duplicate `app.py` and are the source of circular dependency
- [x] **2.3** Verify `database.py` only contains: engine setup, `create_db_and_tables()`, `get_session()`

### Phase 3 — Update Existing Routers

- [x] **3.1** Fix `routers/pantry.py`: change prefix from `/pantry` to `/pantry_item` to match app.py's existing URL scheme; rename `pantry_id` param to `pantry_item_id` for consistency; add `PUT /{pantry_item_id}` and `DELETE /{pantry_item_id}` endpoints
- [x] **3.2** Fix `routers/ingredients.py`: add `PUT /{ingredient_id}` and `DELETE /{ingredient_id}` endpoints

### Phase 4 — Create New Routers

- [x] **4.1** Create `routers/recipes.py`: `POST /`, `GET /`, `GET /titles_and_kind_ids`, `GET /{recipe_id}`, `DELETE /{recipe_id}` — fix all `session.delete()` calls (should fetch then delete, not pass model class)
- [x] **4.2** Create `routers/recipe_kinds.py`: `POST /`, `GET /`, `PUT /{recipe_kind_id}` (fix: use `RecipeKind`, not `Ingredient`), `DELETE /{recipe_kind_id}` (fix: use `RecipeKind`, not `Ingredient`)
- [x] **4.3** Create `routers/meal_plans.py`: `POST /`, `GET /` (merged with optional `start_date` Query param — fix duplicate route), `GET /{meal_plan_id}` (fix: use `MealPlan` not `Recipe`), `DELETE /{meal_plan_id}` (fix: use `MealPlan` not `Recipe`)
- [x] **4.4** Create `routers/users.py`: `POST /`, `GET /`, `GET /{user_id}` (fix variable name: `ingredient` → `user`), `PUT /{user_id}`, `DELETE /{user_id}`
- [x] **4.5** Update `routers/__init__.py` to expose all routers

### Phase 5 — Gut `app.py` to a Shell

- [x] **5.1** Replace all inline model class definitions (lines 13–175) with imports from `models/`
- [x] **5.2** Remove duplicate database setup from `app.py` (lines 177–187): `sqlite_file_name`, `BASE_DIR`, `database_url`, `engine`, `create_db_and_tables()`, `get_session()` — import `create_db_and_tables` and `engine` from `database.py` instead
- [x] **5.3** Fix `instantiate_db_pantry()` in `app.py`: remove `inStock=True` from both `PantryItem(...)` calls (field doesn't exist on schema)
- [x] **5.4** Remove all inline route handlers (lines 394–645) — now handled by routers
- [x] **5.5** Uncomment and expand router includes (replace lines 391–392 with all 6+ routers)
- [x] **5.6** Keep only: imports, lifespan function (with seed functions), app instantiation, middleware, and router includes

### Phase 6 — Verification

- [x] **6.1** Start the backend server (`uvicorn app:app --reload`) — confirm no import errors or startup crashes
- [x] **6.2** Check `/docs` (Swagger UI) — confirm all routes appear, organized by tag, with correct prefixes
- [x] **6.3** Test `GET /ingredients/` — confirm 200 with ingredient list
- [x] **6.4** Test `POST /ingredient` — confirm 201 and 409 on duplicate
- [x] **6.5** Test `GET /meal_plans/?start_date=2025-10-06` — confirm date-bounded results (7-day window)
- [x] **6.6** Test `GET /meal_plans/` (no param) — confirm full unbounded list
- [x] **6.7** Test `PUT /recipe_kind/{id}` and `DELETE /recipe_kind/{id}` — confirm they no longer hit `Ingredient` model
- [x] **6.8** Test `GET /meal_plan/{id}` and `DELETE /meal_plan/{id}` — confirm they no longer hit `Recipe` model
- [x] **6.9** Delete `M4I.db` and restart — confirm first-time seed data loads without `inStock` error
- [x] **6.10** Confirm no references to `app.py` models or functions remain in `database.py`

---

## Additional Issues Noted (Not in Scope of This Refactor)

- `session.delete(Model, id)` is not the correct SQLModel pattern — the correct pattern is `session.delete(session.get(Model, id))`. All DELETE handlers currently use the wrong pattern and silently fail. These bugs exist in the current inline routes and should be fixed when the routes are moved to routers (task 4.x).
- Route handlers like `update_ingredient` and `update_pantry_item` don't accept a request body — they fetch the record but make no changes. These are stub implementations that need to be completed with proper `PATCH` semantics (out of scope here, but note it).
- No 404 handling in any GET-by-ID route — `session.get()` returns `None` on miss but nothing raises an HTTP exception. The new router implementations should include `if not result: raise HTTPException(404)`.
