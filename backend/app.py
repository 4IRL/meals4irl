from contextlib import asynccontextmanager
from datetime import date
import logging
import math
import time

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError
from sqlmodel import Session, select
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

import models  # noqa: F401 — ensures all table models are registered in SQLModel metadata
from database import create_db_and_tables, engine, ensure_required_database
from models import (
    Ingredient, PantryItem, Product, RecipeIngredientLink, RecipeInstruction, RecipeKind, Recipe, Room, User, MealPlan,
)
from routers import daily_notes, grocery_items, health, ingredients, pantry, products, recipes, recipe_kinds, meal_plans, rooms, stores, users
from services.sample_recipes_fixture import SAMPLE_RECIPES, SAMPLE_RECIPE_INGREDIENTS
from services.sourdough_fixture import SOURDOUGH_DATA

logger = logging.getLogger("uvicorn")


def instantiate_db_ingredients(session: Session) -> dict[str, Ingredient]:
    ingredients = {
        "strawberries": Ingredient(name="strawberries", qualifiers=["dried"], density=0.6, massUnit="g", volumeUnit="mL"),
        "prunes": Ingredient(name="prunes"),
        "nut": Ingredient(name="nut", qualifiers=["walnut"]),
        "butter": Ingredient(name="butter", qualifiers=["unsalted"], density=113 / 8, massUnit="g", volumeUnit="tbsp"),
        # New ingredients for sourdough-boule canonical recipe (densities approximate).
        # The product seed references strawberries and butter from this dict via
        # relationship attrs (not raw ids); the Ragu Product instead uses the
        # marinara sample-recipe ingredient resolved in `instantiate_db_products`.
        "flour_whole_wheat": Ingredient(name="flour", qualifiers=["whole wheat"], density=0.55, massUnit="g", volumeUnit="mL"),
        "flour_all_purpose": Ingredient(name="flour", qualifiers=["all-purpose"], density=0.53, massUnit="g", volumeUnit="mL"),
        "water": Ingredient(name="water", density=1.0, massUnit="g", volumeUnit="mL"),
        "salt_kosher": Ingredient(name="salt", qualifiers=["kosher"], density=1.2, massUnit="g", volumeUnit="mL"),
        "yeast_active_dry": Ingredient(name="yeast", qualifiers=["active dry"], density=0.85, massUnit="g", volumeUnit="mL"),
    }
    session.add_all(ingredients.values())
    return ingredients


def instantiate_db_sample_recipe_ingredients(session: Session) -> None:
    """Add the extra Ingredient rows the ported sample recipes reference.

    Kept separate from `instantiate_db_ingredients` (whose return value feeds the
    product seed) because these rows are consumed only by the recipe seeder via
    name+qualifiers lookup, not by name-keyed callers. The four ingredients the
    sample recipes share with the base seed — flour [all-purpose], salt [kosher],
    butter [unsalted], water — are deliberately NOT in `SAMPLE_RECIPE_INGREDIENTS`
    so each (name, qualifiers) pair stays unique and the seeder's exactly-one-match
    invariant holds.
    """
    session.add_all(Ingredient(**row) for row in SAMPLE_RECIPE_INGREDIENTS)


def instantiate_db_rooms(session: Session) -> dict[str, Room]:
    rooms = {
        "Pantry": Room(name="Pantry"),
        "Freezer": Room(name="Freezer"),
    }
    session.add_all(rooms.values())
    return rooms


def instantiate_db_products(session: Session, ingredients: dict[str, Ingredient]) -> dict[str, Product]:
    """Seed the Products the pantry seed stocks.

    `ragu_spaghetti` is the project brief's worked example (Ragu 24 fl oz), linked
    to the marinara sauce Ingredient added by
    `instantiate_db_sample_recipe_ingredients` — looked up by name in SQL then
    qualifiers in Python (same JSON-null caveat as `seed_recipe_from_fixture`;
    autoflush surfaces the pending row to the SELECT). `strawberries` and
    `kerrygold_butter` are barcode-less Products linked to the base-seed
    ingredients, mirroring the pantryitem rebuild's data fixes 2 and 4.
    """
    candidates = session.exec(select(Ingredient).where(Ingredient.name == "sauce")).all()
    marinara_qualifiers = ["pasta", "tomato", "red", "marinara"]
    matches = [candidate for candidate in candidates if candidate.qualifiers == marinara_qualifiers]
    if len(matches) != 1:
        raise RuntimeError(
            f"Product seed expected exactly one Ingredient row matching "
            f"name='sauce', qualifiers={marinara_qualifiers!r}; found {len(matches)}."
        )
    products = {
        "ragu_spaghetti": Product(
            barcode="036200002506",
            format="upc_a",
            name="Old World Style Traditional Spaghetti Sauce",
            brand="Ragu",
            containerSize=24,
            containerUnit="fl oz",
            ingredient=matches[0],
        ),
        "strawberries": Product(
            name="Strawberries",
            containerSize=8,
            containerUnit="ozm",
            ingredient=ingredients["strawberries"],
        ),
        "kerrygold_butter": Product(
            name="Kerrygold butter",
            brand="Kerrygold",
            containerSize=8,
            containerUnit="tbsp",
            ingredient=ingredients["butter"],
        ),
    }
    session.add_all(products.values())
    return products


def instantiate_db_pantry(session: Session, products: dict[str, Product], rooms: dict[str, Room]) -> None:
    # PantryItem links its Product by relationship attr, but room_id is a raw FK
    # (no ORM relationship), so the UnitOfWork cannot order that insert — flush
    # first to populate the new Room PKs before referencing them.
    session.flush()
    ragu = products["ragu_spaghetti"]
    session.add(PantryItem(qty=2, lastStocked=date(2024, 6, 1), expiryDate=date(2024, 6, 14), product=products["strawberries"]))
    # The worked-example demo row: half a jar of Ragu in the Pantry room.
    session.add(PantryItem(qty=0.5, lastStocked=date(2024, 6, 1), product=ragu, room_id=rooms["Pantry"].id))
    session.add(PantryItem(qty=4, lastStocked=date(2024, 6, 1), product=products["kerrygold_butter"]))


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
    # Build every Recipe row from a canonical fixture (sourdough + the seven sample
    # recipes ported from the frontend mock). Title / notes / lastAssigned / kind
    # all come from the fixtures so they stay the single source of truth, and the
    # `instantiate_db_recipe_links` seeder re-locates each recipe by title to attach
    # its ingredient + instruction rows. The meal_plan seed references the
    # "Pancakes" and "Steak and Potatoes" titles, both present in SAMPLE_RECIPES.
    #
    # Each fixture names its kind by `recipe_kind_name` (e.g. "Pareve"), resolved
    # against the name-keyed `recipe_kinds` dict from instantiate_db_recipe_kinds.
    # Keying by name (not a surrogate id) drops the RecipeKind insertion-order
    # coupling and needs no pre-flush — the resolved RecipeKind *object* is passed
    # via the `recipe_kind=` relationship attr (not a raw FK id), so SQLAlchemy's
    # UnitOfWork still fires the parent RecipeKind INSERT before the child Recipe.
    recipes: dict[str, Recipe] = {}
    for data in (SOURDOUGH_DATA, *SAMPLE_RECIPES):
        recipes[data["title"]] = Recipe(
            title=data["title"],
            notes=data.get("notes"),
            lastAssigned=data.get("lastAssigned"),
            recipe_kind=recipe_kinds[data["recipe_kind_name"]],
        )
    session.add_all(recipes.values())
    return recipes


def instantiate_db_users(session: Session) -> dict[str, User]:
    users = {
        "Emily": User(name="Emily"),
        "Rehan": User(name="Rehan"),
    }
    session.add_all(users.values())
    return users


def seed_recipe_from_fixture(session: Session, data: dict) -> None:
    """Seed RecipeIngredientLink + RecipeInstruction rows for one canonical-shaped
    recipe fixture (`SOURDOUGH_DATA` or any entry of `SAMPLE_RECIPES`).

    The caller must `session.flush()` first (see `instantiate_db_recipe_links`) so
    the parent Recipe + Ingredient rows have populated PKs before this runs.

    Lookup strategy for ingredients: filter by `name` in SQL, then match `qualifiers`
    in Python. SQLAlchemy serializes Python `None` to the JSON literal string
    `"null"` on the JSON column rather than SQL NULL, so `Ingredient.qualifiers IS
    NULL` returns zero rows even when `qualifiers=None`. JSON-list equality
    (`Ingredient.qualifiers == ["whole wheat"]`) does work in SQLite, but to keep
    every lookup uniform we use the Python-side filter throughout.

    Position-based `ingredient_index` refs in an instruction's `content` are resolved
    to real surrogate `ri_id` values after the link flush, mirroring the POST /recipe
    flow's resolution step. The ported sample recipes use only text segments, so this
    branch is exercised by the sourdough fixture alone.
    """
    # Locate the Recipe by title (not by hardcoded id — id assignment depends on
    # insertion ordering which is brittle to seeder reshuffles).
    recipe = session.exec(
        select(Recipe).where(Recipe.title == data["title"])
    ).one()

    # Resolve each fixture ingredient to its DB row (name + qualifiers) and create
    # its RecipeIngredientLink with positional `order` in one pass.
    inserted_links: list[RecipeIngredientLink] = []
    for idx, spec in enumerate(data["ingredients"]):
        candidates = session.exec(
            select(Ingredient).where(Ingredient.name == spec["name"])
        ).all()
        # Python-side qualifiers match (see docstring re: JSON-null handling).
        matches = [
            candidate
            for candidate in candidates
            if candidate.qualifiers == spec.get("qualifiers")
        ]
        if len(matches) != 1:
            raise RuntimeError(
                f"Recipe {data['title']!r} seed expected exactly one Ingredient row "
                f"matching name={spec['name']!r}, qualifiers={spec.get('qualifiers')!r}; "
                f"found {len(matches)}."
            )
        link = RecipeIngredientLink(
            recipe_id=recipe.id,
            ingredient_id=matches[0].id,
            order=idx,
            qty=spec.get("qty"),
            unit=spec.get("unit"),
            modifiers=spec.get("modifiers"),
        )
        session.add(link)
        inserted_links.append(link)

    # Flush to populate RecipeIngredientLink.id surrogate PKs before refs resolve.
    session.flush()
    ri_id_by_index = {idx: link.id for idx, link in enumerate(inserted_links)}

    # Insert the RecipeInstruction rows, resolving any `ingredient_index` ref segment
    # to the freshly-assigned ri_id; text segments pass through unchanged.
    for instr in data["instructions"]:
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
            recipe_id=recipe.id,
            order=instr["order"],
            content=resolved_content,
        ))


def instantiate_db_recipe_links(session: Session) -> None:
    """Seed the junction + instruction rows for every fixture recipe.

    Runs AFTER `instantiate_db_ingredients` / `instantiate_db_sample_recipe_ingredients`
    and `instantiate_db_recipes`. The single up-front flush populates all parent
    Recipe + Ingredient PKs; `seed_recipe_from_fixture` then attaches each recipe's
    children (it flushes again per-recipe to surface link ids for ref resolution).
    """
    session.flush()
    for data in (SOURDOUGH_DATA, *SAMPLE_RECIPES):
        seed_recipe_from_fixture(session, data)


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
    ensure_required_database()
    create_db_and_tables()
    with Session(engine) as session:
        if needs_seed(session):
            logger.info("No seed data present; creating initial data...")
            # Single transaction across all seeders so a mid-seed failure rolls back fully
            # instead of leaving the DB half-populated. Children reference parents via the
            # ORM relationship attrs (ingredient=, product=, recipe_kind=, user=, recipe=) rather than
            # raw FK ids — SQLAlchemy's UnitOfWork sorts flush order from relationship()
            # declarations, not from raw ForeignKey columns, so passing the parent object
            # is what guarantees the parent INSERT fires first.
            try:
                ingredients = instantiate_db_ingredients(session)
                instantiate_db_sample_recipe_ingredients(session)
                rooms = instantiate_db_rooms(session)
                products = instantiate_db_products(session, ingredients)
                instantiate_db_pantry(session, products, rooms)
                recipe_kinds = instantiate_db_recipe_kinds(session)
                recipes = instantiate_db_recipes(session, recipe_kinds)
                instantiate_db_recipe_links(session)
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
# Set at module load so /healthz reports process uptime even when callers
# (e.g. TestClient without `with`) skip the lifespan context.
app.state.started_at = time.monotonic()


def _json_safe(value: object) -> object:
    """Replace non-finite floats with their string form, recursively."""
    if isinstance(value, float) and not math.isfinite(value):
        return str(value)
    if isinstance(value, dict):
        return {key: _json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(item) for item in value]
    return value


@app.exception_handler(OperationalError)
async def busy_database_handler(request: Request, exc: OperationalError) -> JSONResponse:
    # Another request held SQLite's lock past the wait (5 s). Nothing was saved, so trying again is safe.
    if "database is locked" not in str(exc.orig):
        raise exc
    return JSONResponse(
        status_code=503, content={"detail": "The app is busy saving another change. Please try again."}
    )


@app.exception_handler(RequestValidationError)
async def request_validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    # App-wide: replaces FastAPI's default 422 handler for every route.
    # FastAPI's default handler echoes each error's `input`; a body carrying
    # NaN/Infinity (which json.loads accepts) would make that 422 response
    # itself fail to serialize and surface as a 500.
    return JSONResponse(
        status_code=422,
        content={"detail": _json_safe(jsonable_encoder(exc.errors()))},
    )

# Origins besides the app's own that may use the API: a frontend built with VITE_API_BASE_URL.
ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "https://localhost:5173",
    "http://localhost:8000",
    "https://localhost:8000",
]


class SameOriginWrites:
    """Accepts a write from a browser only when it comes from the app itself or `ALLOWED_ORIGINS`.

    `Sec-Fetch-Site` settles it where the browser sends it. Older Safari, and any browser on plain
    http, sends only `Origin`, which must name the host the request came for; the proxies (Vite,
    Caddy) pass `Host` on unchanged. A request with neither header does not come from a web page.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] not in ("GET", "HEAD", "OPTIONS"):
            if not self._is_allowed(Headers(scope=scope)):
                response = JSONResponse(status_code=403, content={"detail": "Changes are only accepted from the app itself."})
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)

    @staticmethod
    def _is_allowed(headers: Headers) -> bool:
        origin = headers.get("origin")
        if origin in ALLOWED_ORIGINS:
            return True
        site = headers.get("sec-fetch-site")
        if site in ("same-origin", "none"):
            return True
        if site == "cross-site":
            return False
        # `same-site` too: another port or a neighbouring subdomain is not the app.
        return origin is None or origin.partition("://")[2].lower() == headers.get("host", "").lower()


app.add_middleware(SameOriginWrites)
# Added last, so it runs first and answers preflight requests.
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type"],
)

app.include_router(health.router)
app.include_router(ingredients.router)
app.include_router(pantry.router)
app.include_router(products.router)
app.include_router(rooms.router)
app.include_router(stores.router)
app.include_router(recipes.router)
app.include_router(recipe_kinds.router)
app.include_router(meal_plans.router)
app.include_router(daily_notes.router)
app.include_router(users.router)
app.include_router(grocery_items.router)


@app.get("/")
def read_root():
    return {"Hello": "World"}
