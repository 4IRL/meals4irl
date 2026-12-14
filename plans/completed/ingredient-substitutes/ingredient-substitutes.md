> **STATUS: Merged** `dbd30de` (#60). Frozen — historical record, do not edit.
> **Outcome:** Shipped F8's table and API: per-recipe-line substitutes (`recipeingredientsubstitute`, composite PK, both FKs `ON DELETE CASCADE`), the line substitute routes and nested substitutes on `POST /recipe`. No UI yet (F37), and generation ignores substitutes (F41).

# Per-Recipe Ingredient Substitutes Link Table (F8)

## Summary
Add a backend-only `RecipeIngredientSubstitute` link table that records "`substitute_id` can
stand in for this recipe ingredient line's ingredient, in that recipe only" (one direction),
plus three routes under `/recipe/{recipe_id}/ingredient-line/{line_id}/` to list, add and remove
a line's substitutes. Substitutes are per recipe line, not global (owner, 2026-12-09: butter may
stand in for oil in one recipe and not in another). Steps 1–3 first built a global
`IngredientSubstitute` table; Step 5 replaced it before merge. It backs a later swap UI; no UI,
no grocery-generation use, no change to `GET /recipe` responses and no live-DB migration (the
table is additive, so `create_all` creates it on the next start; the global table never reached
the live DB).

## Research Findings
- **Model pattern.** SQLModel 0.0.14's `Field` has no `ondelete` and raises `RuntimeError` when
  `primary_key`/`foreign_key` are combined with `sa_column`, so both composite-PK columns must be
  `Field(sa_column=Column(Integer, ForeignKey("ingredient.id", ondelete="CASCADE"), primary_key=True))`,
  copying `backend/models/grocery_list_item.py`'s `GroceryListItem.ingredient_id`. `GroceryListItem` is also the only
  `__table_args__ = (CheckConstraint(..., name="ck_grocerylistitem_..."),)` precedent (`GroceryListItem.__table_args__`).
  No model has a composite PK yet. No `Relationship` on `Ingredient` (the comment above `GroceryListItem.product`/`.ingredient` in grocery_list_item.py:
  a back-populated collection would make the ORM NULL the FK instead of letting the DB cascade).
- **Cascade verified** (Step 5 design; the Steps 1–3 trial of the superseded global
  `ingredientsubstitute` table is history). `PRAGMA foreign_keys = ON` runs on every connection
  (`database.enable_sqlite_foreign_keys`, applied in `conftest.py`'s `session` fixture). The
  `recipeingredientsubstitute` model tests show a raw `DELETE FROM recipeingredientlink` and
  deleting the substitute `Ingredient` both remove its rows through `ON DELETE CASCADE`, and that
  SQLite reports a duplicate as `UNIQUE constraint failed` and an unknown id as `FOREIGN KEY
  constraint failed`. There is no CHECK: "not itself" is a router 422 (DD-2, revised).
- **Router conventions** (`routers/recipes.py`, `routers/ingredients.py`, `routers/grocery_items.py`, `routers/rooms.py`):
  keyword-only handlers with `session: Session = Depends(get_session)`; 404 is a plain
  `HTTPException(status_code=404, detail="... not found.")`; IntegrityError →
  `session.rollback()` then 409 via a private integrity-detail helper built on
  `routers/_utils.is_fk_violation`; a hand-raised self-reference 422 has precedent
  (`"Room cannot be its own ancestor."`, `rooms.py`'s `update_room`); POST returns 200; DELETE returns the deleted
  resource, serialized before `session.delete` (`grocery_items.py`'s `delete_grocery_item`). Since
  Step 5 the routes live in `routers/recipes.py` under
  `/recipe/{recipe_id}/ingredient-line/{line_id}/substitute(s)/...` (DD-8), with helpers
  `_get_recipe_line`, `_line_substitute_exists` and `_substitute_integrity_detail`, so `app.py`
  is untouched. Each new path has more segments than `/recipe/{recipe_id}` and
  `/recipe/{recipe_id}/canonical`, so there is no ordering clash. (Steps 1–3 put superseded
  global routes in `routers/ingredients.py`; Step 5 removed them.)
- **Registration and blast radius.** New models must be imported in `models/__init__.py`
  (side-effect import + re-export). No test, script or seeder enumerates all tables; rebuild
  scripts never rebuild `ingredient`; `services/grocery_generation.py` and the frontend have no
  substitute references. `IngredientPublic` is unchanged, so no frontend type changes.
- **Tests.** Fixtures `session` (in-memory `StaticPool`, FKs on) and `client` (shares that
  session). Ingredient needs only `name`. Model tests use a local
  `_assert_commit_raises(session, fragment)` helper (test_grocery_list_item_model.py) and
  `PRAGMA foreign_key_list(...)` with `fk_row[6] == "CASCADE"` (`test_ddl_declares_on_delete_cascade` there). Router tests
  assert exact `{"detail": "..."}` dicts.
- **Live DB.** The `recipeingredientsubstitute` table appears in `M4I.db` on the first backend
  start after merge (`create_all`); the superseded global `ingredientsubstitute` table never
  reached it. Its DDL is then frozen: `create_all` never alters an existing table,
  so any later DDL change needs a table-rebuild script. A reverted F8 leaves an inert, empty
  table, by decision (as F11 recorded for `grocerylistitem`). Per Standing invariant 3, take the
  online backup before pulling the merge and restarting the backend.
- **Link-id stability (Step 5).** `RecipeIngredientLink` has a surrogate `id` (unique on
  `(recipe_id, ingredient_id, order)`, so one recipe may list the same ingredient on two lines).
  `PUT /recipe/{id}` only applies scalar recipe fields (`RecipeUpdate`) and never recreates
  lines, so a line id is stable for the line's life and safe to key substitutes on. Deleting a
  recipe (`DELETE /recipe/{id}`) or an ingredient (`DELETE /ingredient/{id}`) removes its
  `RecipeIngredientLink` rows through the ORM M2M secondary (`Recipe.ingredients` /
  `Ingredient.used_in_recipes`, a SQL DELETE), so the `recipe_ingredient_id` FK's `ON DELETE
  CASCADE` removes their substitute rows; both are tested over HTTP. The table-rebuild script
  `rebuild_recipe_mealplan_tables.py` rebuilds `recipeingredientlink` with `foreign_keys` OFF,
  so it does not cascade (invariant 12 must keep it that way).
- **Out of scope, noted.** Deleting an Ingredient used by a recipe silently deletes its
  `RecipeIngredientLink` rows (ORM M2M), contrary to the comment above `create_ingredient` in `routers/ingredients.py`;
  blocking such deletes is an owner-deferred intake recorded in project memory
  (`pending-intake-ingredient-delete-guard`), not yet in META-PLAN; § "Fold-back notes" carries
  it. This plan only updates the comment's FK list and does not change delete behavior. The
  Standing invariant 12 follow-up is also in § "Fold-back notes".

## Design decisions

### DD-1 — Ingredient delete: cascade or block?
**Chosen:** cascade: both FKs are `ON DELETE CASCADE` (asked, dd-261209-006).

### DD-2 — How to reject self-substitution (revised in Step 5)
Originally: both a DB `CheckConstraint("ingredient_id <> substitute_id", name="ck_ingredientsubstitute_not_self")`
and a router 422 checked before any DB access (asked, dd-261209-007).
**Chosen:** router 422 `"An ingredient cannot substitute for itself."` only, checked after
loading the line (substitute_id equal to the line's `ingredient_id`) and before the insert; no
CHECK constraint, since a CHECK cannot see the line's ingredient (assumed: dd-policy, dd-261209-048).

### DD-3 — Grocery generation uses substitutes?
**Chosen:** no. `services/grocery_generation.py` is untouched; at F8's fold-back, queue a
`/new-feature` intake for "grocery generation uses substitutes" (asked, dd-261209-008).

### DD-4 — Status for unknown ids (revised in Step 5)
Originally: a missing path `{ingredient_id}` → 404 `"Ingredient not found."`; a missing
`substitute_id` → the FK violation → 409 `"Substitute ingredient does not exist."` (asked,
dd-261209-011; detail text reworded by push review 1 to name the substitute side).
**Chosen:** the same rule (unknown path parent → 404, unknown substitute → 409) on the new
routes: missing recipe → 404 `"Recipe not found."`; missing line, or a line of another recipe →
404 `"Recipe ingredient not found."`; unknown `substitute_id` → FK violation → 409
`"Substitute ingredient does not exist."`; duplicate → 409 `"Ingredient substitute already exists."`
(pre-check plus the PK violation on a race); other IntegrityError → 409
`"Database integrity constraint violated."`; DELETE of a missing link → 404
`"Ingredient substitute not found."` (asked, dd-261209-011, carried to the new routes per DD-8).

### DD-5 — Response shapes
**Chosen:** `GET /ingredient/{id}/substitutes/` returns `list[IngredientPublic]` (the substitute
ingredients, ordered by id); `POST` and `DELETE` return the link row as
`IngredientSubstitutePublic` `{ingredient_id: int, substitute_id: int}`, which inherits both
fields from `IngredientSubstituteBase` (asked, dd-261209-012; Base per review pass1-DD-2).
Step 5 keeps the same shapes on the new routes: `list[IngredientPublic]` and
`RecipeIngredientSubstitutePublic` `{recipe_ingredient_id: int, substitute_id: int}`.
(Superseded by DD-10: GET returns list[RecipeIngredientSubstituteDetail]; POST/DELETE rows gain
qty/unit.)

### DD-6 — Global or per-recipe substitutes?
**Chosen:** per recipe ingredient line, not global: a substitute holds only for one line of one
recipe (asked, dd-261209-045).

### DD-7 — Table shape for per-line substitutes
**Chosen:** new `RecipeIngredientSubstitute` in `backend/models/recipe_ingredient_substitute.py`
(`XBase` → `X(table=True)` → `XPublic`), composite PK `(recipe_ingredient_id, substitute_id)`,
`recipe_ingredient_id` FK → `recipeingredientlink.id` and `substitute_id` FK → `ingredient.id`,
both `ON DELETE CASCADE`; the global `IngredientSubstitute` model is deleted, with no migration
(assumed: dd-policy, dd-261209-046).

### DD-8 — Where the routes live
**Chosen:** `routers/recipes.py`: `GET /recipe/{recipe_id}/ingredient-line/{line_id}/substitutes/`
and `POST|DELETE /recipe/{recipe_id}/ingredient-line/{line_id}/substitute/{substitute_id}`; the
three `/ingredient/{id}/substitute*` routes are removed (assumed: dd-policy, dd-261209-047).

### DD-9 — Quantity/unit on a substitute, and recipe responses
**Chosen:** no `qty`/`unit` on the substitute row and no change to `GET /recipe` responses; a
later swap-UI feature adds those (assumed: dd-policy, dd-261209-049). **Superseded in part by
DD-10 (owner, 2026-12-09):** only the second half stands, no substitutes in `GET /recipe`
responses yet; the substitute now carries its own `qty`/`unit`.

### DD-10 — Substitute amount
Owner overturn of DD-9's first half (dd-261209-049, owner 2026-12-09): substitutes are rare and
carry their own qty + unit ("¾ cup oil" for "1 cup butter"), so a cook can decide live from
what's in the kitchen.
**Chosen:** `qty: float | None` and `unit: str | None` on `RecipeIngredientSubstituteBase`,
mirroring `RecipeIngredientLink`'s own `qty`/`unit` exactly (same types, both nullable, no
validation beyond the types, since lines have none); `POST .../substitute/{substitute_id}`
takes an optional JSON body `RecipeIngredientSubstituteCreate` `{qty, unit}` (no body = both
null); `GET .../substitutes/` returns `list[RecipeIngredientSubstituteDetail]`
`{ingredient: IngredientPublic, qty, unit}` ordered by ingredient id; `POST`/`DELETE` keep
returning `RecipeIngredientSubstitutePublic`, now with `qty`/`unit`; changing an amount is
DELETE then POST again, no PUT (assumed: dd-policy, dd-261209-058, dd-261209-059). Since DD-11,
creation also has the recipe-payload path: substitutes nested in `POST /recipe`.

### DD-11 — Substitutes travel with the recipe
Substitutes are edited through the parent recipe, like its base ingredient lines (asked,
dd-261209-060, owner 2026-12-09).
**Chosen:** each `recipeIngredients` entry of `POST /recipe` (`RecipeIngredientLinkCreate`)
takes an optional `substitutes: list[RecipeIngredientSubstituteNestedCreate]`
`{substitute_id, qty, unit}` (default empty), saved in the same transaction as the recipe; the
standalone GET/POST/DELETE line routes stay as they are. A substitute's `qty`/`unit` stay
independent of the line's (dd-261209-058 upheld). `GET /recipe/{id}` and the `POST /recipe`
response are unchanged: no `substitutes` key; substitutes are read through the line's GET route.
Error contract (assumed: dd-policy, dd-261209-061): a substitute equal to its line's
`ingredient_id` → 422 `"An ingredient cannot substitute for itself."`; the same `substitute_id`
twice within one line → 422 `"Duplicate substitute for one ingredient line."` (both checked in
the router before any DB write); an unknown `substitute_id` → 409 `"Referenced recipe kind or
ingredient does not exist."`, the FK-violation error `POST /recipe` already returns for an
unknown `ingredient_id`. The whole POST is atomic: any failure writes nothing. The same
substitute on two different lines is allowed.

## Steps

### 1. Model: `IngredientSubstitute` table (TDD) - COMPLETE (2026-12-09)
> Superseded: Step 5 replaced this step's global design with per-recipe-line substitutes; kept as history.

Add the table with its composite PK, cascading FKs and self-check, proven by model-level tests.

**To-do:**
- [x] **Red.** Create `backend/tests/test_ingredient_substitutes_model.py` (imports: `pytest`,
  `from sqlalchemy.exc import IntegrityError`, `from sqlmodel import Session, select`,
  `from models.ingredient import Ingredient`,
  `from models.ingredient_substitute import IngredientSubstitute`). Local helpers:
  `_seed_ingredient(session, name="lemons") -> int` (add `Ingredient(name=name)`, commit, return
  id) and `_assert_commit_raises(session, expected_fragment)` (copy of
  test_grocery_list_item_model.py's `_assert_commit_raises`: `pytest.raises(IntegrityError)` around `session.commit()`,
  then `session.rollback()`, then assert the fragment is in `str(exc_info.value)`). Tests:
  - `test_link_round_trips`: seed A, B; add `IngredientSubstitute(ingredient_id=a, substitute_id=b)`;
    commit; `session.get(IngredientSubstitute, (a, b))` is not None.
  - `test_self_substitution_violates_check`: seed A; add `IngredientSubstitute(ingredient_id=a, substitute_id=a)`;
    `_assert_commit_raises(session, "ck_ingredientsubstitute_not_self")`.
  - `test_duplicate_pair_violates_primary_key`: seed A, B; add and commit the link; then insert the
    same pair through raw SQL so the identity map is bypassed (no SAWarning):
    `session.connection().exec_driver_sql("INSERT INTO ingredientsubstitute (ingredient_id, substitute_id) VALUES (?, ?)", (a, b))`
    inside `pytest.raises(IntegrityError)` with `"UNIQUE"` in the message; then `session.rollback()`.
  - `test_unknown_ingredient_violates_foreign_key`: seed A; add
    `IngredientSubstitute(ingredient_id=a, substitute_id=999)`; `_assert_commit_raises(session, "FOREIGN KEY")`.
  - `test_reverse_direction_is_a_distinct_row`: seed A, B; add (a, b) and (b, a); commit; both
    `session.get` lookups return rows (one-direction semantics, no implied symmetry).
  - `test_deleting_ingredient_cascades_both_sides`: seed A, B, C; add (a, b), (b, a), (c, a), (b, c);
    commit; `session.delete(session.get(Ingredient, a))`; commit; `session.expire_all()`; then
    `[(r.ingredient_id, r.substitute_id) for r in session.exec(select(IngredientSubstitute)).all()] == [(b, c)]`.
  - `test_ddl_declares_on_delete_cascade`: `fk_rows = session.connection().exec_driver_sql("PRAGMA foreign_key_list(ingredientsubstitute)").all()`;
    assert `len(fk_rows) == 2`, `{r[2] for r in fk_rows} == {"ingredient"}`,
    `{r[3] for r in fk_rows} == {"ingredient_id", "substitute_id"}`, `all(r[6] == "CASCADE" for r in fk_rows)`.
  Run `cd backend && .venv/bin/pytest tests/test_ingredient_substitutes_model.py -v` and confirm
  it fails at collection with `ModuleNotFoundError: No module named 'models.ingredient_substitute'`.
- [x] **Green.** Create `backend/models/ingredient_substitute.py`:
  ```python
  from sqlalchemy import CheckConstraint, ForeignKey, Integer
  from sqlmodel import Column, Field, SQLModel


  class IngredientSubstituteBase(SQLModel):
      """Directed link: `substitute_id` can stand in for `ingredient_id` (not symmetric)."""

      ingredient_id: int
      substitute_id: int


  class IngredientSubstitute(IngredientSubstituteBase, table=True):
      """No Relationship on Ingredient on purpose: deleting an Ingredient relies on the DB's
      ON DELETE CASCADE (PRAGMA foreign_keys is on project-wide); an ORM collection would try to
      NULL these primary-key columns instead.
      """

      __table_args__ = (
          CheckConstraint("ingredient_id <> substitute_id", name="ck_ingredientsubstitute_not_self"),
      )

      # SQLModel 0.0.14's Field has no `ondelete` and rejects primary_key/foreign_key alongside
      # sa_column, so the composite PK and the CASCADE FK both live on the Column, which must be
      # declared on the table class (as on GroceryListItem).
      ingredient_id: int = Field(
          sa_column=Column(Integer, ForeignKey("ingredient.id", ondelete="CASCADE"), primary_key=True),
      )
      substitute_id: int = Field(
          sa_column=Column(Integer, ForeignKey("ingredient.id", ondelete="CASCADE"), primary_key=True),
      )


  class IngredientSubstitutePublic(IngredientSubstituteBase):
      """Wire shape of one link row (POST/DELETE responses)."""
  ```
  This follows the house `XBase` → `X(table=True)` → `XPublic` pattern (review pass1-DD-2): the
  table class redeclares both Base fields with their `sa_column`, as `GroceryListItem` does over
  `GroceryListItemBase`. This module must not be imported by `models/ingredient.py` (avoids an
  import cycle).
- [x] Register it in `backend/models/__init__.py`: add `from . import ingredient_substitute  # noqa: F401`
  right after `from . import ingredient  # noqa: F401`, and a re-export
  `from .ingredient_substitute import IngredientSubstitute, IngredientSubstitutePublic` after
  `from .ingredient import Ingredient` (no Base: the package re-exports no `XBase` class, so
  `IngredientSubstituteBase` stays module-local like `GroceryListItemBase`).
- [x] Run `cd backend && .venv/bin/pytest tests/test_ingredient_substitutes_model.py -v`; every
  test in the file passes with no SAWarning in the output.

### 2. Routes: list and add substitutes (TDD) - COMPLETE (2026-12-09)
> Superseded: Step 5 replaced this step's global design with per-recipe-line substitutes; kept as history.

`GET /ingredient/{ingredient_id}/substitutes/` and `POST /ingredient/{ingredient_id}/substitute/{substitute_id}`.

**To-do:**
- [x] **Red.** (Push review 1 later renamed the test ids A/B/C to `lemons_id`/`limes_id`/`oranges_id`
  and added `test_add_substitute_non_integer_path_id_422`; the bullets below keep the original names.)
  Create `backend/tests/test_ingredient_substitutes_router.py` with an HTTP helper
  `_create_ingredient(client, name) -> int` (`client.post("/ingredient", json={"name": name})`,
  assert 200, return `response.json()["id"]`). Throughout Steps 2 and 3, "create A, B, C" means
  `a = _create_ingredient(client, "A-name")`, `b = …"B-name"`, `c = …"C-name"`. Tests:
  - `test_list_substitutes_empty`: create A; `GET /ingredient/{a}/substitutes/` → 200, `[]`.
  - `test_list_substitutes_unknown_ingredient_404`: `GET /ingredient/999/substitutes/` → 404,
    `{"detail": "Ingredient not found."}`.
  - `test_add_substitute_returns_link`: create A, B; `POST /ingredient/{a}/substitute/{b}` → 200,
    `{"ingredient_id": a, "substitute_id": b}`.
  - `test_list_returns_substitute_ingredients_in_id_order`: create A, B, C; POST (a, c) then (a, b);
    GET for a → 200 with `[r["id"] for r in body] == [b, c]` and `body[0]["name"] == "B-name"`
    (full `IngredientPublic` objects: keys `id, name, qualifiers, density, massUnit, volumeUnit`);
    GET for b → `[]` (one direction only). Docstring notes that SQLite's composite-PK index
    already yields `substitute_id` ascending, so this test guards the result set and its shape;
    the `order_by` keeps the order explicit (review pass1-DD-5).
  - `test_add_self_substitute_422`: create A; `POST /ingredient/{a}/substitute/{a}` → 422,
    `{"detail": "An ingredient cannot substitute for itself."}`; GET for a → `[]`.
  - `test_add_substitute_unknown_ingredient_404`: create B; `POST /ingredient/999/substitute/{b}` →
    404, `{"detail": "Ingredient not found."}`.
  - `test_add_unknown_substitute_409`: create A; `POST /ingredient/{a}/substitute/999` → 409,
    `{"detail": "Substitute ingredient does not exist."}`; GET for a → `[]` (rolled back).
  - `test_add_duplicate_substitute_409`: create A, B; POST (a, b) twice → second is 409,
    `{"detail": "Ingredient substitute already exists."}`.
  - `test_add_substitute_integrity_race_maps_unique_to_409` (fixtures `client, session,
    monkeypatch`): simulate a concurrent duplicate that the pre-check misses. First statement:
    `monkeypatch.setattr("routers.ingredients._substitute_exists", lambda *args: False)` (so the
    Red failure is always this AttributeError); then create A, B; POST (a, b) → 200,
    `{"ingredient_id": a, "substitute_id": b}`; `session.expunge_all()` (defensive: guarantees no persistent (a, b) instance is in the
    identity map, so the second INSERT reaches SQLite and trips the PK; the route returns 409
    even without it); POST (a, b) again → 409
    `{"detail": "Ingredient substitute already exists."}` (review pass2-DD-1).
  Run `cd backend && .venv/bin/pytest tests/test_ingredient_substitutes_router.py -v` and confirm
  the new tests fail: the HTTP tests with 404 (no route matches yet) and the race test with
  AttributeError (`routers.ingredients._substitute_exists` does not exist yet).
- [x] **Green.** In `backend/routers/ingredients.py`:
  - Imports: add `from models.ingredient_substitute import IngredientSubstitute, IngredientSubstitutePublic`
    and change `from routers._utils import apply_update` to `from routers._utils import apply_update, is_fk_violation`.
  - Add module-level helpers below `router = APIRouter(...)`:
    ```python
    def _substitute_exists(session: Session, ingredient_id: int, substitute_id: int) -> bool:
        return session.get(IngredientSubstitute, (ingredient_id, substitute_id)) is not None


    def _substitute_integrity_detail(exc: IntegrityError) -> str:
        if is_fk_violation(exc):
            return "Substitute ingredient does not exist."
        if "UNIQUE" in str(exc.orig).upper():
            return "Ingredient substitute already exists."
        return "Database integrity constraint violated."
    ```
  - Append the routes after `delete_ingredient`:
    ```python
    @router.get("/ingredient/{ingredient_id}/substitutes/", response_model=list[IngredientPublic])
    def read_ingredient_substitutes(*, session: Session = Depends(get_session), ingredient_id: int):
        if not session.get(Ingredient, ingredient_id):
            raise HTTPException(status_code=404, detail="Ingredient not found.")
        statement = (
            select(Ingredient)
            .join(IngredientSubstitute, IngredientSubstitute.substitute_id == Ingredient.id)
            .where(IngredientSubstitute.ingredient_id == ingredient_id)
            .order_by(Ingredient.id)
        )
        return session.exec(statement).all()


    @router.post(
        "/ingredient/{ingredient_id}/substitute/{substitute_id}",
        response_model=IngredientSubstitutePublic,
    )
    def create_ingredient_substitute(
        *, session: Session = Depends(get_session), ingredient_id: int, substitute_id: int
    ):
        if ingredient_id == substitute_id:
            raise HTTPException(status_code=422, detail="An ingredient cannot substitute for itself.")
        if not session.get(Ingredient, ingredient_id):
            raise HTTPException(status_code=404, detail="Ingredient not found.")
        if _substitute_exists(session, ingredient_id, substitute_id):
            raise HTTPException(status_code=409, detail="Ingredient substitute already exists.")
        link = IngredientSubstitute(ingredient_id=ingredient_id, substitute_id=substitute_id)
        try:
            session.add(link)
            session.commit()
        except IntegrityError as exc:
            session.rollback()
            raise HTTPException(status_code=409, detail=_substitute_integrity_detail(exc)) from exc
        return IngredientSubstitutePublic.model_validate(link)
    ```
    (The missing `substitute_id` is deliberately not pre-checked: it surfaces as the FK
    violation → 409, per DD-4. The self check comes first so the DB CHECK is a backstop, per DD-2.)
- [x] Run `cd backend && .venv/bin/pytest tests/test_ingredient_substitutes_router.py tests/test_ingredients_router.py -v`;
  all pass with no SAWarning in the output.

### 3. Route: remove a substitute, and ingredient-delete cascade over HTTP (TDD) - COMPLETE (2026-12-09)
> Superseded: Step 5 replaced this step's global design with per-recipe-line substitutes; kept as history.

`DELETE /ingredient/{ingredient_id}/substitute/{substitute_id}`, plus the cascade seen through the
existing `DELETE /ingredient/{id}`.

**To-do:**
- [x] **Red.** Add to `backend/tests/test_ingredient_substitutes_router.py`. Add imports to the
  file: `from sqlmodel import select` and `from models.ingredient_substitute import IngredientSubstitute`
  (for the cascade test). Tests:
  - `test_remove_substitute_returns_link`: create A, B; POST (a, b); `DELETE /ingredient/{a}/substitute/{b}` →
    200, `{"ingredient_id": a, "substitute_id": b}`; GET for a → `[]`.
  - `test_remove_missing_substitute_404`: create A, B; `DELETE /ingredient/{a}/substitute/{b}` → 404,
    `{"detail": "Ingredient substitute not found."}`.
  - `test_remove_only_one_direction`: create A, B; POST (a, b) and (b, a);
    `DELETE /ingredient/{a}/substitute/{b}` → 200, `{"ingredient_id": a, "substitute_id": b}`;
    GET for a → `[]`; GET for b → `[a]` ids.
  - `test_deleting_ingredient_removes_its_substitute_links`: create A, B, C; POST (a, b), (c, a);
    `client.delete(f"/ingredient/{a}")` → 200; GET for c → `[]`; GET for b → `[]`; and
    `session.exec(select(IngredientSubstitute)).all() == []` (take `client, session`).
  Confirm the DELETE-route tests fail (405) and the cascade test passes already (DB cascade from step 1).
- [x] **Green.** Append to `backend/routers/ingredients.py`:
  ```python
  @router.delete(
      "/ingredient/{ingredient_id}/substitute/{substitute_id}",
      response_model=IngredientSubstitutePublic,
  )
  def delete_ingredient_substitute(
      *, session: Session = Depends(get_session), ingredient_id: int, substitute_id: int
  ):
      link = session.get(IngredientSubstitute, (ingredient_id, substitute_id))
      if not link:
          raise HTTPException(status_code=404, detail="Ingredient substitute not found.")
      public = IngredientSubstitutePublic.model_validate(link)
      session.delete(link)
      session.commit()
      return public
  ```
  An unknown path `ingredient_id` also answers 404 `"Ingredient substitute not found."`: the link
  row is the resource (owner decision, review pass1-DD-3); no Ingredient pre-check.
- [x] Replace the comment above `create_ingredient` in `backend/routers/ingredients.py` with
  exactly this block, so its FK list is true. Say nothing new about `RecipeIngredientLink` delete
  behavior beyond listing it (its silent ORM delete is a separate, deferred intake).
  ```python
  # Ingredient has no UNIQUE column and no outbound FKs, so create/update cannot raise IntegrityError from
  # user-supplied data and need no try/except 409 branch (see IngredientBase docstring). Delete is different:
  # RecipeIngredientLink, Product, GroceryListItem and IngredientSubstitute FK INTO Ingredient. Product blocks
  # the delete, so commit() on delete can raise IntegrityError (409 below); GroceryListItem and
  # IngredientSubstitute rows are removed by the DB's ON DELETE CASCADE (FK enforcement is on project-wide;
  # see database.enable_sqlite_foreign_keys). The substitute POST below does catch IntegrityError (FK, PK and
  # CHECK) because its ids are user-supplied.
  ```
- [x] Run `cd backend && .venv/bin/pytest tests/test_ingredient_substitutes_router.py tests/test_ingredients_router.py tests/test_grocery_items_router.py -v`; all pass.

### 4. Verify All Tests Pass - COMPLETE (2026-12-09)
> Superseded: Step 5 replaced this design; kept as history.
Run the full suites and check every Expected-end-state fact.

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all pass with exactly 5 skips (the deferred
  DailyNote contracts).
- [x] Run `npm run test`, `npm run typecheck` and `npm run lint` from the repo root; all at zero
  failures; investigate and fix any failure in this branch (next boxes), pre-existing or not
  (review pass2-DD-2).
- [x] Check the Expected-end-state facts: `grep -n "class IngredientSubstitute" backend/models/ingredient_substitute.py`
  hits; `grep -n "ondelete=\"CASCADE\"" backend/models/ingredient_substitute.py` shows a line for each of `ingredient_id` and `substitute_id`;
  `grep -n "ck_ingredientsubstitute_not_self" backend/models/ingredient_substitute.py` hits;
  `grep -nE '"/ingredient/\{ingredient_id\}/substitutes?/' backend/routers/ingredients.py` shows the
  GET, POST and DELETE routes; `git diff --name-only main...HEAD -- frontend/ backend/services/`
  and `git status --porcelain -- frontend/ backend/services/` both print nothing (three-dot diffs
  from the merge base, so features merged to `main` by parallel worktrees are not counted; the
  status check covers uncommitted edits). Exception: if a frontend gate failure above required a
  fix under `frontend/`, those files are expected here; every path the two commands print must be
  such a fix, and name each in the final report (review pass2-DD-2).
- [x] Investigate and fix any failures before marking the plan finished.
  - ✅ pytest: 737 passed, 5 skipped (deferred DailyNote), 0 failed; no SAWarning (one third-party
    starlette/anyio DeprecationWarning)
  - ✅ vitest: 43 files, 593 tests passed; typecheck and lint exit 0 with no output
  - ✅ End-state greps all hit (3 classes, 2 CASCADE FKs, CHECK name, GET/POST/DELETE routes);
    `git diff --name-only main...HEAD` and `git status --porcelain` under `frontend/` and
    `backend/services/` print nothing (no frontend fix was needed)

### 5. Rework: per-recipe substitutes (owner decision 2026-12-09) - COMPLETE (2026-12-09)
Shapes changed by Step 6 / DD-10.

Replace the global `IngredientSubstitute` design of Steps 1–3 with per-recipe-line substitutes
(DD-6..DD-9, revised DD-2 and DD-4). Nothing had merged, so the old table, routes and tests are
deleted outright (no migration; the table never reached the live DB).

**To-do:**
- [x] **Red.** Delete `backend/tests/test_ingredient_substitutes_model.py` and
  `backend/tests/test_ingredient_substitutes_router.py`; add
  `backend/tests/test_recipe_ingredient_substitutes_model.py` (round trip; duplicate PK →
  `UNIQUE`; unknown `recipe_ingredient_id` and unknown `substitute_id` → `FOREIGN KEY`; a raw
  `DELETE FROM recipeingredientlink` cascades; deleting the substitute `Ingredient` cascades;
  `PRAGMA foreign_key_list(recipeingredientsubstitute)` shows `recipe_ingredient_id` →
  `recipeingredientlink.id` and `substitute_id` → `ingredient.id`, both `CASCADE`) and
  `backend/tests/test_recipe_ingredient_substitutes_router.py` (list empty; unknown recipe,
  unknown line and another recipe's line → 404; add returns the link; list in id order with
  `IngredientPublic` keys; the same ingredient in two recipes, and on two lines of one recipe,
  keeps separate lists; self → 422; duplicate → 409; unknown substitute → 409 with the exact
  text; race via monkeypatched `_line_substitute_exists` → 200 then 409; non-integer path ids →
  422; delete returns the link and empties the list; delete missing → 404; delete through
  another recipe's line → 404; `DELETE /recipe/{id}`, `DELETE /ingredient/{substitute}` and
  `DELETE /ingredient/{line ingredient}` remove the matching rows). Confirmed they failed at
  collection (`ModuleNotFoundError: models.recipe_ingredient_substitute`).
- [x] **Green, model.** Add `backend/models/recipe_ingredient_substitute.py`
  (`RecipeIngredientSubstituteBase`, `RecipeIngredientSubstitute(table=True)` with both
  `sa_column=Column(Integer, ForeignKey(..., ondelete="CASCADE"), primary_key=True)` columns
  and no CHECK, `RecipeIngredientSubstitutePublic`); delete `backend/models/ingredient_substitute.py`;
  in `backend/models/__init__.py` swap the module import and the re-export (table and Public
  classes, no Base).
- [x] **Green, routes.** In `backend/routers/recipes.py` add helpers `_get_recipe_line` (404
  `"Recipe not found."` / `"Recipe ingredient not found."`), `_line_substitute_exists` and
  `_substitute_integrity_detail` (built on `is_fk_violation`), and the GET, POST and DELETE
  routes (POST: 422 self check after loading the line, duplicate pre-check, insert with
  rollback and `raise ... from exc` on IntegrityError, `model_validate(link)`; DELETE:
  serialize before delete). No fixed path conflicts with a parameterized sibling. Remove the
  three substitute routes, their helpers and imports from `backend/routers/ingredients.py` and
  rewrite the FK comment above `create_ingredient` to list the real inbound FKs
  (`RecipeIngredientLink`, `Product`, `GroceryListItem`, `RecipeIngredientSubstitute` via
  `substitute_id`, and the cascade into `recipeingredientsubstitute` via `recipeingredientlink`).
  No delete path needed a fix: the ORM M2M deletes of link rows reach the new FK's cascade.
- [x] **Verify.** `cd backend && .venv/bin/pytest`; `npm run test`, `npm run typecheck`,
  `npm run lint`; a word-boundary grep for `IngredientSubstitute`, `IngredientSubstitutePublic`,
  `ingredient_substitute`, `ingredientsubstitute` and `_substitute_exists` under `backend/`
  (outside `.venv`) prints nothing.
  - ✅ pytest: 745 passed, 5 skipped (deferred DailyNote), 0 failed (28 new substitute tests)
  - ✅ vitest: 43 files, 593 tests passed; typecheck and lint exit 0
  - ✅ old names gone; `services/grocery_generation.py` and `frontend/` untouched

### 6. Substitute amount (owner decision 2026-12-09) - COMPLETE (2026-12-09)
Add the substitute's own amount (DD-10). The table never reached the live DB, so the columns are
added in place with no migration.

**To-do:**
- [x] **Red.** In `backend/tests/test_recipe_ingredient_substitutes_model.py`: the round trip
  also asserts null `qty`/`unit`; new round trip with `qty=0.75`, `unit="cup"`. In
  `backend/tests/test_recipe_ingredient_substitutes_router.py`: POST with a body returns
  `qty`/`unit`; POST with no body and with `{}` returns nulls; POST with a non-numeric `qty` →
  422 and nothing stored; the GET list returns `{ingredient, qty, unit}` entries in ingredient
  id order with `IngredientPublic` keys under `ingredient`; DELETE returns the removed row's
  `qty`/`unit`; changing an amount by DELETE then POST; every link-shape assertion gains
  `qty`/`unit` and `_listed_ids` reads `ingredient.id`. Confirmed 15 failures before the change.
- [x] **Green, model.** `backend/models/recipe_ingredient_substitute.py`: `qty`/`unit` on the
  Base (so table and Public carry them), new `RecipeIngredientSubstituteCreate` and
  `RecipeIngredientSubstituteDetail` (embeds `IngredientPublic`); both re-exported from
  `backend/models/__init__.py`.
- [x] **Green, routes.** `backend/routers/recipes.py`: GET selects the substitute row with its
  `Ingredient` and builds `RecipeIngredientSubstituteDetail` entries; POST takes
  `amount: RecipeIngredientSubstituteCreate | None = None` and stores its fields, with the
  existing error contract and check order unchanged.
- [x] **Verify.** `cd backend && .venv/bin/pytest`; `npm run test`, `npm run typecheck`,
  `npm run lint`.

### 7. Nested substitutes on POST /recipe (owner decision 2026-12-09) - COMPLETE (2026-12-09)
Substitutes travel with the recipe (DD-11), and push review 5's small items land here too.

**To-do:**
- [x] **Red.** New `backend/tests/test_recipe_nested_substitutes.py`: nested substitutes stored
  with `qty`/`unit` and read back through the GET line route; a line without substitutes stores
  none; the same substitute on two lines is allowed; another line's ingredient as a substitute
  is allowed; self → 422, duplicate within a line → 422, unknown substitute → 409 (mirrors the
  unknown-ingredient error), non-integer `substitute_id` → 422, each writing nothing (no
  recipe, line or substitute rows); the POST response and `GET /recipe/{id}` carry no
  `substitutes` key. In `backend/tests/test_recipe_ingredient_substitutes_router.py`: the
  standalone POST with body `null`, `{"qty": 2}`, `{"unit": "cup"}` and
  `{"qty": null, "unit": null}` → 200 with the stored values (parametrized), and the 422 test
  gains a non-string `unit` case. Confirmed 6 failures before the change.
- [x] **Green, model.** `backend/models/recipe_ingredient.py`: new
  `RecipeIngredientSubstituteNestedCreate` `{substitute_id, qty, unit}` (placed here because
  `recipe_ingredient_substitute.py` imports `models.ingredient`, which imports this module) and
  `RecipeIngredientLinkCreate.substitutes` (`Field(default_factory=list)`); re-exported from
  `backend/models/__init__.py`.
- [x] **Green, routes.** `backend/routers/recipes.py`: `create_recipe` validates nested
  substitutes (self, duplicate) before any write, builds each link from
  `model_dump(exclude={"substitutes"})`, and adds the substitute rows after the link flush, before
  the commit; `read_line_substitutes` builds `IngredientPublic.model_validate(ingredient)`;
  `create_line_substitute` reads the optional body with a direct conditional.
- [x] **Verify.** `cd backend && .venv/bin/pytest`; `npm run test`, `npm run typecheck`,
  `npm run lint`.
  - ✅ pytest: 766 passed, 5 skipped (deferred DailyNote), 0 failed
  - ✅ vitest: 43 files, 593 tests passed; typecheck and lint exit 0; existing recipe tests
    unchanged and passing

## Fold-back notes (for META-PLAN)
For the fold-back session after F8 merges:
- **Deferred follow-up / intake:** "Grocery generation uses substitutes" (DD-3, owner
  2026-12-09): run `/new-feature` at fold-back if still applicable.
- **Owner-deferred intake** recorded in project memory `pending-intake-ingredient-delete-guard`
  (not yet in META-PLAN): block `DELETE /ingredient/{id}` while recipes use it (today the ORM
  silently deletes `RecipeIngredientLink` rows, and with them, by cascade, those lines'
  `recipeingredientsubstitute` rows). Phase 3, right after F8, soft: F8; it must leave F8's
  substitute cascade alone (both `ON DELETE CASCADE` FKs of `recipeingredientsubstitute` stay). The owner deferred it to the F8/F10 fold-back: run it in the
  fold-back session once both F8 and F10 have merged (if F10 is still open, leave it for F10's).
- **Standing invariant 12:** extend it to rebuilds of `recipeingredientlink` too
  (`rebuild_recipe_mealplan_tables.py` already turns FKs off) and its rationale: with FKs on,
  the `DROP TABLE` of an `ingredient` rebuild or of a `recipeingredientlink` rebuild would also
  cascade-delete `recipeingredientsubstitute` rows.
- **Intake: substitute swap UI** (run `/new-feature` at fold-back): show, add and remove a
  recipe line's substitutes inside the Recipe create/edit page, per ingredient line (not a
  separate screen; owner, 2026-12-09). The substitute picker is a dropdown that excludes the
  line's own ingredient, so the UI guards "not itself" at assignment time; the router 422 stays
  as the backstop. The cook must see each line's substitutes WITH their `qty`/`unit` (DD-10),
  so a cook who has the recipe open while cooking can swap live based on what is actually in
  the kitchen (owner 2026-12-09). Substitutes stay hidden unless the user chooses to see and
  swap them (owner 2026-12-09). `GET /recipe/{id}` is unchanged in F8 (DD-9, DD-11); the swap-UI
  feature changes it to carry each line's substitutes with their `qty`/`unit`, so they are ready
  to swap the moment the cook opens them (owner 2026-12-09), while the UI keeps them hidden
  until asked.
- **Intake: edit recipe lines after creation** (run `/new-feature` at fold-back; owner
  2026-12-09): recipe ingredient lines, and their substitutes (edited like any other line), must
  be editable when the user edits a recipe; today `PUT /recipe` only edits
  title/kind/abbreviation/notes. Requirement: update existing lines in place, keeping their
  `id`. Substitutes cascade-delete with their line (DD-7), so a "delete all lines, re-add them"
  edit would silently erase every substitute on the recipe. Only a line the user actually
  removes should lose its substitutes.
- Deferred follow-up (review of Step 2, triage dd-261209-041): an integer path id above SQLite's
  int64 range (e.g. `2**63`) makes the driver raise `OverflowError` → 500 on every ingredient
  route, the new substitute routes included; fix across routers (e.g. a shared bounded path-id
  type) in a later feature.

## Status
finished: true
