> **STATUS: Merged `3a8f73a` (#4).** Frozen — historical record, do not edit.
> **Outcome:** Bootstrapped the pytest suite (in-memory StaticPool `session`, `client` fixtures) and covered the consolidated routers. Its skipped placeholders became `tests/test_deferred_features.py` (the DailyNote contracts, still deferred as F15).

# Backend TDD Bootstrap & Coverage

## Summary

Bootstrap a working pytest test suite for the meals4irl backend and use it to drive a red-green-refactor pass over every consolidated router, the `_parse_iso_z_date` validator, and the `GET /meal_plans/?start_date=` 7-day window. Placeholders (skipped or xfailed with explicit reasons) anchor the contracts for as-yet-unimplemented features (DailyNote router, unit/density enum wiring, canonical markdown renderer, `/recipe/draft` AI stub) so they surface in test output without making CI red. This unblocks Review 3 of `plans/backend/reviews/push-review-backend-consolidation.md`, which is currently BLOCKED on test coverage.

## Recommendations (answered up front)

- **Branch:** stay on `backend/consolidation`. Review 3 of the push-review is BLOCKED specifically on test coverage; landing pytest here closes that gap on the same PR that ships the routers being tested. Branching off main would test a pre-consolidation schema where most of the 24 endpoints don't even exist. *(User confirmed 2026-05-14.)*
- **Failures vs placeholders:** use `@pytest.mark.skip(reason=...)` for deferred features whose route/contract isn't decided yet, and `@pytest.mark.xfail(strict=False, reason=...)` for features whose contract IS firm but whose runtime isn't wired. Never persistent reds — they desensitize the team and break CI gating. *(User confirmed 2026-05-14.)*
- **Test isolation:** in-memory SQLite per test via `dependency_overrides[get_session]`. Fast, isolated, no `M4I.db` touched. *(User confirmed 2026-05-14.)*
- **Frontend testing:** out of scope for this session per the user's request. Pick up in a follow-up plan.

## Research Findings

Research was performed inline (codebase is single-layer backend, ~920 LOC, 15 source files — well under the threshold that warrants parallel subagents). Findings drawn from direct reads of `backend/app.py`, `backend/database.py`, `backend/enums.py`, all six routers, and all nine models.

- **No test framework is configured.** No `backend/tests/`, no `conftest.py`, no `pytest.ini`. `pytest==7.4.3` and `httpx>=0.25.2` are already pinned in `requirements/requirements.txt` and installed in `backend/.venv` (verified `backend/.venv/bin/pytest` exists). No new package pinning needed.
- **Routers run with `backend/` on `sys.path`.** Every router uses flat imports (`from database import get_session`, `from models.recipe import Recipe`). Pytest must therefore run with `backend/` on `pythonpath`; this is configured in `pytest.ini` (`pythonpath = ["."]`) or `pyproject.toml`.
- **All routes are unauthenticated, no CSRF, no middleware beyond CORS.** Test client setup is the standard FastAPI in-memory pattern — `TestClient(app)` with `app.dependency_overrides[get_session]` swapped to a per-test in-memory engine.
- **24 endpoints across 6 routers, every one untested.** Enumerated below. `routers/recipe_kinds.py` is the asymmetric one — it has no `GET /recipe_kind/{id}` route.
- **`_parse_iso_z_date` (`backend/models/meal_plan.py:7-13`) silently returns the input unchanged for non-string types and for malformed strings.** This is by design (the field validator runs in `mode="before"` and Pydantic's downstream coercion handles the rest), but it means the validator's branches need direct unit tests; integration tests alone won't exercise the fall-through.
- **`GET /meal_plans/?start_date=X` window is `[X, X+7)`** — `start_date <= MealPlan.date < start_date + 7 days` (`backend/routers/meal_plans.py:34-35`). Boundary test must verify inclusive lower / exclusive upper.
- **PUT handlers use `model_dump(exclude_unset=True)` + `setattr` loop** — partial updates preserve unspecified fields. Worth locking in via test (Review 3 minor item).
- **The recipe-canonical-format plan (`plans/backend/recipe-canonical-format-and-seeding.md` Step 7) also proposes a minimal pytest scaffold.** This plan supersedes that step — Step 7 there should reduce to "build on the existing `backend/tests/` scaffold from `plans/backend/tdd-bootstrap-and-coverage.md`".
- **Deferred-feature anchors verified from project memory + code:**
  - `DailyNote` model exists (`backend/models/daily_note.py`); router intentionally deferred per `dailynote-feature-intent` memory.
  - `enums.py` defines `massUnitsEnum`, `volumeUnitsEnum`, `densityUnitsEnum`, `eachUnitsEnum` but they're not referenced from any model — wiring deferred until conversion layer lands.
  - Canonical markdown renderer and `/recipe/draft` stub are both scoped to the `recipe-canonical-format-and-seeding` plan; their tests live as skipped placeholders here, then get filled in when that plan runs.
- **Frontend qualifier-shape alignment** is explicitly deferred per Review 2 item 17 — no backend test required, just a placeholder note.

### Endpoint Inventory (the test surface)

| Router | POST | GET list | GET by id | PUT | DELETE | Notes |
|---|---|---|---|---|---|---|
| `ingredients` | `/ingredient` | `/ingredients/` | `/ingredient/{id}` | `/ingredient/{id}` | `/ingredient/{id}` | 409 on integrity error |
| `pantry` | `/pantry_item` | `/pantry_items/` | `/pantry_item/{id}` | `/pantry_item/{id}` | `/pantry_item/{id}` | URL is `/pantry_items/` (not `/pantry/`) |
| `recipes` | `/recipe` | `/recipes/` | `/recipe/{id}` | `/recipe/{id}` | `/recipe/{id}` | FK to `recipekind.id` required on POST |
| `recipe_kinds` | `/recipe_kind` | `/recipe_kinds/` | — | `/recipe_kind/{id}` | `/recipe_kind/{id}` | No GET-by-id route |
| `meal_plans` | `/meal_plan` | `/meal_plans/?start_date=` | `/meal_plan/{id}` | `/meal_plan/{id}` | `/meal_plan/{id}` | `start_date` is optional `Query`; 7-day window |
| `users` | `/user` | `/users/` | `/user/{id}` | `/user/{id}` | `/user/{id}` | — |

## Steps

### 1. Pytest Scaffold + Smoke Test (Red → Green sanity loop)

Stand up the minimal infrastructure: a `tests/` directory inside `backend/`, a `conftest.py` with per-test in-memory SQLite + TestClient fixtures, and a single smoke test that proves the harness is wired correctly. This step must end with one passing test before any router tests are written.

**To-do:**
- [x] Create the directory tree (`mkdir -p backend/tests`); add `backend/tests/__init__.py` as an empty file so pytest recognizes the package.
- [x] Create `backend/pytest.ini` with:
  ```ini
  [pytest]
  pythonpath = .
  testpaths = tests
  filterwarnings =
      ignore::DeprecationWarning:pydantic.*
      ignore::DeprecationWarning:sqlmodel.*
  ```
  Run pytest from `backend/` so flat imports (`from database import ...`, `from models.recipe import ...`) resolve. `pythonpath = .` puts `backend/` on `sys.path`.
- [x] Create `backend/tests/conftest.py` with these fixtures:
  ```python
  import pytest
  from fastapi.testclient import TestClient
  from sqlmodel import Session, SQLModel, create_engine
  from sqlmodel.pool import StaticPool

  from app import app
  from database import get_session


  @pytest.fixture(name="session")
  def session_fixture():
      engine = create_engine(
          "sqlite://",
          connect_args={"check_same_thread": False},
          poolclass=StaticPool,
      )
      SQLModel.metadata.create_all(engine)
      with Session(engine) as session:
          yield session


  @pytest.fixture(name="client")
  def client_fixture(session: Session):
      def get_session_override():
          yield session

      app.dependency_overrides[get_session] = get_session_override
      with TestClient(app) as client:
          yield client
      app.dependency_overrides.clear()
  ```
  `StaticPool` + `sqlite://` ensures the same in-memory DB is shared across the same connection within a test; `check_same_thread=False` is required because TestClient may use a worker thread. Importing `app` triggers `models` registration via `app.py`'s `import models` line, which is what creates the metadata `create_all` writes against.

  **Implementation note (2026-05-15):** the as-written conftest spec was adjusted during execution to fix issues caught in subagent review:
  - Dropped `with TestClient(app) as client:` context-manager form → bare `client = TestClient(app); yield client`. Reason: the context-manager form fires FastAPI's lifespan, which calls `create_db_and_tables()` against the real production engine and would touch `backend/M4I.db` — violating the plan's "no `M4I.db` touched" guarantee. Confirmed in the red-phase output (`Application startup...` / `Application shutdown...` print statements appeared); after the fix, those lifespan prints are absent.
  - Replaced `app.dependency_overrides.clear()` with `app.dependency_overrides.pop(get_session, None)` — clears only this fixture's override, not all overrides globally.
  - Wrapped the `Session(engine)` block in `try/finally` with `engine.dispose()` — deterministically releases the StaticPool connection so per-test in-memory engines don't leak under large suites.
- [x] Create `backend/tests/test_smoke.py` with one assertion:
  ```python
  def test_root_returns_hello(client):
      response = client.get("/")
      assert response.status_code == 200
      assert response.json() == {"Hello": "World"}
  ```
- [x] **Red phase:** before running, comment out the body of `read_root` in `backend/app.py:107-109` and replace with `return {"Hello": "Wrong"}`. Run `cd backend && .venv/bin/pytest tests/test_smoke.py -v` and confirm the test fails with the expected `assert` mismatch. **Revert the change.**
- [x] **Green phase:** rerun `cd backend && .venv/bin/pytest tests/test_smoke.py -v` and confirm it passes. This is the harness contract: if smoke passes, the conftest + import + override chain works.
- [x] Verify: `cd backend && .venv/bin/pytest tests/ -v` exits 0 with `1 passed`.

### 2. Validator Unit Tests — `_parse_iso_z_date` (TDD: drive missing edge-case branches)

Add focused unit tests for the date parser in `backend/models/meal_plan.py:7-13`. Each case below corresponds to a documented branch of the function. This step uses true red-green where the parser already handles the case (write → pass), and exposes the silent-fallthrough behavior for malformed input (write → assert downstream 422 via Pydantic).

**To-do:**
- [x] Create `backend/tests/test_meal_plan_date_parser.py`. Import the parser directly: `from models.meal_plan import _parse_iso_z_date, MealPlanCreate`.
- [x] Write five direct unit tests against `_parse_iso_z_date(raw_value)` (one per case below). For each: write the test, run it, confirm it passes (or fails meaningfully), then move on. Do not bulk-write.
  - [x] **Case 1 — Z-suffix ISO datetime string:** input `"2026-05-14T00:00:00Z"`. Expect return value is `date(2026, 5, 14)` (a `datetime.date` instance, not a `datetime`).
  - [x] **Case 2 — Bare date string:** input `"2026-05-14"`. Expect return value is `date(2026, 5, 14)` — Python 3.11+'s `datetime.fromisoformat` accepts bare date strings, so the parser successfully extracts a date rather than falling through. Behavior is documented in the parser's own docstring at `backend/models/meal_plan.py:7-10`; plan's original "raw string" expectation was stale and corrected per the plan's own "if surprised, document and update" escape hatch.
  - [x] **Case 3 — `date` object pass-through:** input `date(2026, 5, 14)`. Expect identity return (`result is input_value`).
  - [x] **Case 4 — `datetime` object pass-through:** input `datetime(2026, 5, 14, 0, 0, 0)`. Expect identity return (parser only special-cases `str`).
  - [x] **Case 5 — Non-Z timezone offset:** input `"2026-05-14T00:00:00+05:00"`. Expect the parser still extracts the date — the `.replace("Z","+00:00")` is a no-op for non-Z input, but `datetime.fromisoformat` accepts the offset and the `.date()` call extracts the local date `date(2026, 5, 14)`.
- [x] Write two integration tests via `MealPlanCreate.model_validate(...)`:
  - [x] **Case 6 — Malformed string falls through to Pydantic:** input `{"date": "not-a-date", "mealOfDay": "Breakfast", "user_id": 1, "recipe_id": 1}`. Expect `pydantic.ValidationError` raised with the failure attributed to the `date` field, status semantically "invalid date format". Use `pytest.raises(ValidationError)`.
  - [x] **Case 7 — API-layer 422:** add this test to `backend/tests/test_meal_plans_router.py` (created in Step 7) as a forward-reference; flag it here as "to be added in Step 7" so we don't double-write. *(Implemented at `backend/tests/test_meal_plans_router.py:50` as `test_post_meal_plan_malformed_date_returns_422`.)*
- [x] **Refactor opportunity (Review 3 minor):** rename `v` → `raw_value` in `_parse_iso_z_date` (`backend/models/meal_plan.py:7,8,9,13`) and in the inner `parse_date` classmethod parameters (`backend/models/meal_plan.py:30,46`). Rerun the test file: confirm 5 unit tests + 1 integration test still pass. *(Rename already applied during consolidation — verified in `backend/models/meal_plan.py:11-17,34,50`.)*
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_meal_plan_date_parser.py -v` shows 6 passes (Case 7 lives elsewhere). *(Actually 9 passes: 6 plan-specified + 3 bonus — `MealPlanUpdate` malformed-date lock-down (Review 2 deferred item), `None` pass-through (production path for `PUT {"date": null}`), and non-string non-date pass-through (parser permissive / Pydantic strict contract).)*

### 3. Router CRUD — `users` (Pattern Anchor)

Build the canonical per-router test pattern on the simplest router (`backend/routers/users.py` — single `name` field, no FKs). Every subsequent router suite mirrors this structure, so the bar set here propagates.

**To-do:**
- [x] Create `backend/tests/test_users_router.py`.
- [x] **TDD loop A — happy-path GET list (empty DB):**
  - [x] Write: `def test_get_users_empty_returns_empty_list(client): r = client.get("/users/"); assert r.status_code == 200; assert r.json() == []`
  - [x] Run → green (no users seeded in the per-test in-memory engine).
- [x] **TDD loop B — POST creates user:**
  - [x] Write: POST `/user` with `{"name": "Alice"}`; assert 200 (the route returns `response_model=UserPublic`, not 201); assert response JSON has `{"id": 1, "name": "Alice"}`.
  - [x] Run → green.
- [x] **TDD loop C — GET by id round-trips:**
  - [x] Write: POST a user, then GET `/user/1`; assert response matches.
  - [x] Run → green.
- [x] **TDD loop D — GET by missing id returns 404:**
  - [x] Write: GET `/user/999` on empty DB; assert status_code 404 and `response.json() == {"detail": "User not found."}`.
  - [x] Run → green.
- [x] **TDD loop E — PUT updates and preserves unspecified fields:**
  - [x] Write: POST user `{"name": "Alice"}`, PUT `/user/1` with `{}` (empty body); assert 200; assert name is still `"Alice"`. This locks in `exclude_unset=True` behavior (Review 3 minor #4).
  - [x] Run → green.
- [x] **TDD loop F — PUT on missing id returns 404:**
  - [x] Write: PUT `/user/999` with `{"name": "Bob"}`; assert 404.
  - [x] Run → green.
- [x] **TDD loop G — DELETE removes user and returns it:**
  - [x] Write: POST, DELETE `/user/1`, assert 200 and response body matches the deleted user, then GET `/user/1` and assert 404.
  - [x] Run → green.
- [x] **TDD loop H — DELETE on missing id returns 404:**
  - [x] Write: DELETE `/user/999`; assert 404.
  - [x] Run → green.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_users_router.py -v` shows 8 passes.

### 4. Router CRUD — `recipe_kinds`

Mirror the Step 3 pattern with the recipe_kinds-specific shape: 2 required fields (`name`, `color`), no GET-by-id route, 409 on integrity error.

**To-do:**
- [x] Create `backend/tests/test_recipe_kinds_router.py`.
- [x] Tests, one Red → Green loop each:
  - [x] `test_get_recipe_kinds_empty_returns_empty_list` — GET `/recipe_kinds/` on empty DB → `[]`.
  - [x] `test_post_recipe_kind_creates` — POST `/recipe_kind` with `{"name": "Dairy", "color": "#3b82f6"}` → 200, id=1.
  - [x] `test_post_recipe_kind_missing_color_returns_422` — POST `{"name": "Dairy"}` → 422 (Pydantic catches; verifies FK-style required-field validation works).
  - [x] `test_put_recipe_kind_partial_preserves_color` — POST then PUT `/recipe_kind/1` with `{"name": "Dairy Renamed"}` only → 200, color unchanged from `"#3b82f6"`.
  - [x] `test_put_recipe_kind_missing_id_returns_404` — PUT `/recipe_kind/999` → 404.
  - [x] `test_delete_recipe_kind_removes` — POST, DELETE, then GET list → empty.
  - [x] `test_delete_recipe_kind_missing_id_returns_404` — DELETE `/recipe_kind/999` → 404.
  - [x] **No GET-by-id test** — the router doesn't define one. Add a one-line comment in the test file noting this absence.
- [x] Verify: 7 passes.

### 5. Router CRUD — `ingredients`

Same pattern. `Ingredient` has 5 optional fields (`qualifiers`, `density`, `massUnit`, `volumeUnit`) and 1 required (`name`).

**To-do:**
- [x] Create `backend/tests/test_ingredients_router.py`.
- [x] Tests:
  - [x] `test_get_ingredients_empty_returns_empty_list`
  - [x] `test_post_ingredient_with_only_name_creates` — POST `{"name": "strawberries"}` → 200; assert response has `id=1, name="strawberries", qualifiers=None, density=None, massUnit=None, volumeUnit=None`.
  - [x] `test_post_ingredient_with_all_fields_creates` — POST `{"name": "butter", "qualifiers": "unsalted", "density": 14.125, "massUnit": "g", "volumeUnit": "tbsp"}` → 200; assert all fields round-trip.
  - [x] `test_get_ingredient_by_id_returns_full_shape` — POST then GET `/ingredient/1`.
  - [x] `test_get_ingredient_missing_id_returns_404` — GET `/ingredient/999` → 404 with `"Ingredient not found."`.
  - [x] `test_put_ingredient_partial_preserves_other_fields` — POST full ingredient, PUT `{"density": 20.0}` only → 200; assert `name`, `qualifiers`, `massUnit`, `volumeUnit` unchanged.
  - [x] `test_put_ingredient_missing_id_returns_404`.
  - [x] `test_delete_ingredient_removes`.
  - [x] `test_delete_ingredient_missing_id_returns_404`.
- [x] Verify: 9 passes.

### 6. Router CRUD — `recipes` (FK validation: `recipe_kind_id`)

Recipes require an FK to `RecipeKind`. Tests must seed a `RecipeKind` first or assert the FK violation behavior. Note: SQLite does NOT enforce FK constraints by default unless `PRAGMA foreign_keys=ON` is set — so a `recipe_kind_id` pointing at a non-existent kind will commit silently. Test for what Pydantic catches (missing FK field), not what SQLite would catch.

**To-do:**
- [x] Create `backend/tests/test_recipes_router.py`.
- [x] Tests:
  - [x] `test_get_recipes_empty_returns_empty_list`.
  - [x] `test_post_recipe_creates_with_seeded_recipe_kind` — POST `/recipe_kind {"name":"Dairy","color":"#3b82f6"}`, then POST `/recipe {"title":"Pancakes", "recipe_kind_id": 1}` → 200, id=1.
  - [x] `test_post_recipe_missing_recipe_kind_id_returns_422` — POST `/recipe {"title":"Pancakes"}` (no FK) → 422 (Pydantic validation of `RecipeCreate` requires `recipe_kind_id: int`).
  - [x] `test_post_recipe_with_all_fields_creates` — include `lastAssigned: "2026-05-14"` and `notes: "Tasty"`; round-trip.
  - [x] `test_get_recipe_by_id_returns_full_shape`.
  - [x] `test_get_recipe_missing_id_returns_404`.
  - [x] `test_put_recipe_partial_preserves_unspecified_fields` — POST recipe with `notes="A"`, PUT `{"title": "Renamed"}` only → 200; assert `notes` still `"A"`.
  - [x] `test_put_recipe_explicit_null_clears_lastAssigned` (Review 3 minor #4) — POST recipe with `lastAssigned="2026-05-14"`, PUT `{"lastAssigned": null}` → 200; assert `lastAssigned` is None. Note: `exclude_unset=True` distinguishes "field not in JSON" from "field set to null"; the test confirms explicit-null reaches the setattr loop.
  - [x] `test_put_recipe_missing_id_returns_404`.
  - [x] `test_delete_recipe_removes`.
  - [x] `test_delete_recipe_missing_id_returns_404`.
- [x] Verify: 11 passes. *(Actually 12 passes — added `test_post_recipe_missing_title_returns_422` during review as a clean parallel to the missing-FK 422 test.)*

### 7. Router CRUD — `meal_plans` (FK + Query Param + Window Boundary)

This is the highest-leverage router test — Review 3 listed three of its concerns as Major. Tests must seed `User` and `Recipe` (with its `RecipeKind`) first, then exercise both the CRUD shape and the date-window query.

**To-do:**
- [x] Create `backend/tests/test_meal_plans_router.py`.
- [x] Add a module-scoped helper `def _seed_basics(client)` that:
  1. POSTs `RecipeKind {"name": "Dairy", "color": "#3b82f6"}` (yields id=1).
  2. POSTs `Recipe {"title": "Pancakes", "recipe_kind_id": 1}` (yields id=1).
  3. POSTs `User {"name": "Alice"}` (yields id=1).
  4. POSTs `User {"name": "Bob"}` (yields id=2).
  Return nothing — callers reference `user_id=1/2` and `recipe_id=1` directly.
- [x] Tests (each its own Red → Green loop):
  - [x] `test_get_meal_plans_empty_returns_empty_list` — GET `/meal_plans/` → `[]`.
  - [x] `test_post_meal_plan_creates` — seed basics; POST `/meal_plan {"date":"2026-05-14","mealOfDay":"Breakfast","user_id":1,"recipe_id":1}` → 200.
  - [x] `test_post_meal_plan_z_suffix_date_parses` (cross-references Step 2 Case 7) — POST `{"date": "2026-05-14T00:00:00Z", ...}` → 200; assert response `date == "2026-05-14"`.
  - [x] `test_post_meal_plan_malformed_date_returns_422` (Step 2 Case 7 lives here) — POST `{"date":"not-a-date", ...}` → 422.
  - [x] `test_post_meal_plan_missing_user_id_returns_422` (Review 2 deferred item) — POST without `user_id` → 422 (backend now requires it per consolidation).
  - [x] `test_post_meal_plan_missing_recipe_id_returns_422` — POST without `recipe_id` → 422.
  - [x] `test_get_meal_plan_by_id_returns_full_shape`.
  - [x] `test_get_meal_plan_missing_id_returns_404`.
  - [x] `test_put_meal_plan_partial_preserves_unspecified_fields` — POST then PUT `{"mealOfDay": "Lunch"}` only → 200; assert `date`, `user_id`, `recipe_id` unchanged (Review 3 minor #4).
  - [x] `test_put_meal_plan_z_suffix_date_parses` — PUT `{"date": "2026-05-14T00:00:00Z"}` → 200; assert response `date == "2026-05-14"` (verifies `parse_date` validator is wired on both `Create` and `Update`, per Review 2 deferred item).
  - [x] `test_put_meal_plan_missing_id_returns_404`.
  - [x] `test_delete_meal_plan_removes`.
  - [x] `test_delete_meal_plan_missing_id_returns_404`.
  - [x] **`test_get_meal_plans_start_date_window_is_inclusive_lower_exclusive_upper` (THE boundary test, Review 3 major):**
    - Seed basics. Then POST 4 meal plans with dates: `2026-05-13` (one day before start), `2026-05-14` (start), `2026-05-20` (start+6, last inclusive day), `2026-05-21` (start+7, first excluded day).
    - GET `/meal_plans/?start_date=2026-05-14`.
    - Assert response is a list of length **2**, containing the rows with `date == "2026-05-14"` and `date == "2026-05-20"`.
  - [x] `test_get_meal_plans_no_start_date_returns_all` — confirms the `if start_date:` branch is the only one that applies the window (Review 3 minor — start_date=None path).
- [x] Verify: 15 passes.

### 8. Router CRUD — `pantry`

Last of the "exists today" routers. Note the URL is `/pantry_items/` (plural list) and `/pantry_item/{id}` (singular item) — Review 3 flagged this as a contract worth locking down. FK to `Ingredient`.

**To-do:**
- [x] Create `backend/tests/test_pantry_router.py`.
- [x] Tests:
  - [x] `test_get_pantry_items_url_is_plural` — GET `/pantry_items/` → 200 (locks in the consolidation rename from `/pantry/`).
  - [x] `test_get_pantry_legacy_url_404` — GET `/pantry/` → 404 (verifies no alias was added).
  - [x] `test_get_pantry_items_empty_returns_empty_list`.
  - [x] `test_post_pantry_item_creates` — seed `Ingredient {"name":"strawberries"}` first; POST `/pantry_item {"qty":2,"containerSize":8,"containerUnit":"oz","lastStocked":"2026-05-01","ingredient_id":1}` → 200, id=1.
  - [x] `test_post_pantry_item_missing_ingredient_id_returns_422` — POST without `ingredient_id` → 422.
  - [x] `test_post_pantry_item_with_optional_fields_round_trips` — include `brand`, `store`, `expiryDate`.
  - [x] `test_get_pantry_item_by_id_returns_full_shape`.
  - [x] `test_get_pantry_item_missing_id_returns_404`.
  - [x] `test_put_pantry_item_partial_preserves_unspecified_fields` — POST full pantry item, PUT `{"qty": 1}` only → 200; assert all other fields unchanged (Review 1 explicit deferred item).
  - [x] `test_put_pantry_item_missing_id_returns_404`.
  - [x] `test_delete_pantry_item_removes`.
  - [x] `test_delete_pantry_item_missing_id_returns_404`.
- [x] Verify: 12 passes.

### 9. Placeholder Tests for Anticipated Features

Anchor the contracts for as-yet-unimplemented work via skipped/xfailed tests. Pytest still discovers them, the count surfaces in the summary line, but they don't break the build. Each placeholder cites the plan or memory that drives its existence.

**To-do:**
- [x] Create `backend/tests/test_deferred_features.py`.
- [x] **DailyNote CRUD placeholders** — full skip (`@pytest.mark.skip`) because the route path and method aren't decided. Use one class to group them:
  ```python
  @pytest.mark.skip(reason="DailyNote router intentionally deferred — see "
                           "plans/backend/reviews/push-review-backend-consolidation.md "
                           "Review 1 item 11 and memory dailynote-feature-intent. "
                           "Schema is stable; CRUD/UI is future work.")
  class TestDailyNoteRouterDeferred:
      def test_post_daily_note_creates(self, client): ...
      def test_get_daily_notes_returns_list(self, client): ...
      def test_get_daily_note_by_day(self, client): ...
      def test_put_daily_note_updates_notes_field(self, client): ...
      def test_delete_daily_note_removes(self, client): ...
  ```
  Each method body is `pytest.fail("Awaiting routers/daily_notes.py — implement and remove skip when ready.")` so if the skip ever lifts without the test body being written, the failure message is descriptive.
- [x] **Unit/density enum value tests** — these are firm contracts whose values can be verified TODAY (no runtime wiring required). Use plain passing tests, NOT xfail:
  ```python
  from enums import massUnitsEnum, volumeUnitsEnum, eachUnitsEnum, densityUnitsEnum

  def test_mass_units_enum_values():
      assert massUnitsEnum.GRAMS.value == "g"
      assert massUnitsEnum.KILOGRAMS.value == "kg"
      assert massUnitsEnum.POUNDS.value == "lbm"
      assert massUnitsEnum.OUNCES.value == "ozm"

  def test_volume_units_enum_values():
      assert volumeUnitsEnum.MILLILITERS.value == "mL"
      assert volumeUnitsEnum.TABLESPOON.value == "tbsp"
      assert volumeUnitsEnum.TEASPOON.value == "tsp"
      # ... cover all 10

  def test_each_units_enum_values():
      assert eachUnitsEnum.EACH.value == "ea"

  def test_density_units_enum_is_cartesian_product():
      members = list(densityUnitsEnum)
      assert len(members) == len(massUnitsEnum) * len(volumeUnitsEnum)
      assert any(m.value == "g/mL" for m in members)
  ```
- [x] **Unit/density wiring xfails** — these are firm contracts (enum values), but the *enforcement* (Pydantic validation on `Ingredient.massUnit` etc.) is not wired yet. Use `xfail(strict=False)` so when wiring lands, the test "unexpectedly passes" surfaces as a yellow `XPASS` — a self-removing TODO.
  ```python
  @pytest.mark.xfail(strict=False, reason="Ingredient.massUnit is still str | None; "
                                          "enum validation deferred per enums.py docstring.")
  def test_post_ingredient_invalid_mass_unit_returns_422(client):
      r = client.post("/ingredient", json={"name": "x", "massUnit": "INVALID"})
      assert r.status_code == 422
  ```
- [x] **Canonical markdown renderer placeholder** — full skip:
  ```python
  @pytest.mark.skip(reason="Canonical recipe renderer not yet implemented — "
                           "see plans/backend/recipe-canonical-format-and-seeding.md Step 3.")
  def test_render_canonical_returns_three_section_markdown(): ...
  ```
- [x] **`POST /recipe/draft` AI normalization placeholder** — full skip with the same plan reference (Step 8 of `recipe-canonical-format-and-seeding.md`).
- [x] **Frontend qualifier-shape contract test placeholder** — skipped, since the cross-stack migration is deferred per Review 2 minor item resolution (`qualifiers: str` is backend canonical; frontend still ships `string[]`). Note in the skip reason that this test should fail-on-purpose when the frontend tightens, so the alignment moment is observable.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_deferred_features.py -v` exits 0 with mostly `s` (skipped) and `x` (xfailed) markers and 4+ green tests (enum value tests). *(Result: 4 passed, 8 skipped, 2 xfailed.)*

### 10. Documentation & Runner Hook-Up

Make the test suite discoverable and runnable by future contributors without folklore. Add a `Makefile` target or a single README line — small surface, big payoff.

**To-do:**
- [x] Update `backend/README.md` if it exists (or create a 10-line one) with a "Running tests" section:
  ```markdown
  ## Tests

  All tests live under `backend/tests/`. Run from the `backend/` directory:

  ```bash
  .venv/bin/pytest                # all tests
  .venv/bin/pytest tests/test_users_router.py -v   # one file
  .venv/bin/pytest -k "missing_id"                 # by keyword
  ```

  Tests use an in-memory SQLite engine per test via `conftest.py`. They do not touch `M4I.db`.

  Skipped/xfailed tests anchor contracts for deferred features — see `tests/test_deferred_features.py` for the inventory.
  ```
  Check whether `backend/README.md` already exists before creating: `ls backend/README.md 2>/dev/null`. If so, prepend the section under any existing top-level header. *(README did not exist — created a minimal one.)*
- [x] Add to project-root `.claude/skill-config.md`:
  ```
  - test_run_cmd: cd backend && .venv/bin/pytest -m "{MARKER}"
  - integration_runner_cmd: cd backend && .venv/bin/pytest
  ```
  This wires up the `git-push` / `next-step-taker` skills' verification commands. Do **not** add `ui_runner_cmd` — UI/frontend testing is explicitly out of scope for this session per the user.
- [x] Add `M4I.db` to `.gitignore` if not already there (check `git ls-files .gitignore` and grep for the pattern). The new tests don't write to it, but a noisy repo-root db file masks test infra problems. *(Already covered by existing `*.db*` pattern in `.gitignore` — no change needed.)*

### 11. Verify All Tests Pass

Run the full backend test suite and confirm the final state matches expectations.

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest -v` and confirm:
  - 0 failures
  - 0 errors
  - ~70+ passing tests (1 smoke + 6 date parser + 8 users + 7 recipe_kinds + 9 ingredients + 11 recipes + 15 meal_plans + 12 pantry + 4 enum value tests = ~73 green) *(Actual: 77 — bonus tests in date parser + recipes brought total higher.)*
  - 5+ skipped (DailyNote class, canonical renderer, /recipe/draft, qualifier-shape, etc.) *(Actual: 8.)*
  - 1+ xfailed (unit enum wiring) *(Actual: 2 — mass + volume.)*
- [x] Investigate any unexpected failure or any unexpected `XPASS` (xfail that passed): an `XPASS` indicates a deferred feature accidentally landed; resolve by either implementing the rest and removing xfail, or restoring xfail with `strict=True` if it was a flake. *(0 XPASS.)*
- [x] Run a second time to confirm determinism — the in-memory fixture should make ordering irrelevant. *(Identical counts both runs, no flakes.)*
- [x] Update the Test Coverage section of `plans/backend/reviews/push-review-backend-consolidation.md` Review 3 To-Do to mark all bootstrap + router + parser items checked, citing this plan.
- [x] (Frontend testing intentionally deferred to a separate session per user direction — note this in the review update so it doesn't look like an oversight.)

## Progress Tracking

- [x] **Step 1: Pytest Scaffold + Smoke Test** — COMPLETE (2026-05-15)
  - ✅ `backend/tests/__init__.py` created (empty package marker)
  - ✅ `backend/pytest.ini` created (pythonpath, testpaths, filterwarnings)
  - ✅ `backend/tests/conftest.py` created (session + client fixtures, with subagent-review-driven adjustments noted in Step 1)
  - ✅ `backend/tests/test_smoke.py` created (single assertion)
  - ✅ Red phase: confirmed test fails on `{"Hello":"Wrong"}` with expected assert mismatch
  - ✅ Green phase: `pytest tests/ -v` → `1 passed`
- [x] **Step 2: Validator Unit Tests — `_parse_iso_z_date`** — COMPLETE (2026-05-15)
  - ✅ `backend/tests/test_meal_plan_date_parser.py` created with 9 tests (6 plan-specified Cases 1-6 + 3 bonus: `MealPlanUpdate` malformed-date, `None` pass-through, non-string non-date pass-through)
  - ✅ Plan's stale Case 2 expectation (raw string) corrected to actual Py3.11+ behavior (`date(2026,5,14)`), matching the in-file docstring
  - ✅ `raw_value` rename already applied — no further refactor needed
  - ✅ Case 7 (API-layer 422) deferred to Step 7's `test_meal_plans_router.py` per plan
  - ✅ `pytest tests/test_meal_plan_date_parser.py -v` → `9 passed`
- [x] **Step 3: Router CRUD — `users` (Pattern Anchor)** — COMPLETE (2026-05-15)
  - ✅ `backend/tests/test_users_router.py` created with 8 tests (loops A-H)
  - ✅ All happy + sad paths covered: GET list empty, POST creates, GET by id, GET 404, PUT empty-body preserves (locks `exclude_unset=True`), PUT 404, DELETE returns + removes, DELETE 404
  - ✅ Pattern anchor confirmed clean by review subagents — ready for copy-propagation to Steps 4-8
  - ✅ `pytest tests/test_users_router.py -v` → `8 passed` in 0.10s
- [x] **Step 4: Router CRUD — `recipe_kinds`** — COMPLETE (2026-05-15)
  - ✅ `backend/tests/test_recipe_kinds_router.py` created with 7 tests
  - ✅ Header comment notes the intentional absence of GET-by-id route
  - ✅ Added 422-on-missing-required-field test (extends the users pattern)
  - ✅ `pytest tests/test_recipe_kinds_router.py -v` → `7 passed` in 0.07s
- [x] **Step 5: Router CRUD — `ingredients`** — COMPLETE (2026-05-15)
  - ✅ `backend/tests/test_ingredients_router.py` created with 9 tests
  - ✅ Optional-field defaults locked down (POST name-only returns `None` for 4 optionals)
  - ✅ Partial update preserves all 4 unspecified fields after `PUT {"density": 20.0}`
  - ✅ `pytest tests/test_ingredients_router.py -v` → `9 passed` in 0.10s
- [x] **Step 6: Router CRUD — `recipes` (FK validation)** — COMPLETE (2026-05-16)
  - ✅ `backend/tests/test_recipes_router.py` created with 12 tests (11 plan-specified + 1 bonus `test_post_recipe_missing_title_returns_422` from review)
  - ✅ FK behavior: `_seed_recipe_kind` helper used 6×; missing-FK and missing-title both return 422
  - ✅ `test_put_recipe_explicit_null_clears_lastAssigned` locks down Review 3 minor #4 (explicit-null reaches setattr loop)
  - ✅ Header comment documents SQLite's lack of FK enforcement (matches plan's "test what Pydantic catches" guidance)
  - ✅ `pytest tests/test_recipes_router.py -v` → `12 passed` in 0.15s
- [x] **Step 7: Router CRUD — `meal_plans` (FK + Query Param + Window Boundary)** — COMPLETE (2026-05-16)
  - ✅ `backend/tests/test_meal_plans_router.py` created with all 15 plan-specified tests
  - ✅ `_seed_basics` helper seeds RecipeKind → Recipe → 2 Users (Alice id=1, Bob id=2) in FK order; used 12×
  - ✅ Z-suffix date parsing locked on BOTH `MealPlanCreate` (POST) and `MealPlanUpdate` (PUT) — closes Review 2 deferred item
  - ✅ Boundary window test: `[2026-05-14, 2026-05-21)` correctly yields `["2026-05-14", "2026-05-20"]` from seeded `["2026-05-13", "2026-05-14", "2026-05-20", "2026-05-21"]` — closes Review 3 major item
  - ✅ Missing `user_id` 422 test confirms backend tightening (model `user_id: int` required); does not conflict with [[mealplancreate-broadcast-intent]] which only governs the frontend wire type
  - ✅ `pytest tests/test_meal_plans_router.py -v` → `15 passed` in 0.33s
- [x] **Step 8: Router CRUD — `pantry`** — COMPLETE (2026-05-16)
  - ✅ `backend/tests/test_pantry_router.py` created with all 12 plan-specified tests
  - ✅ URL contract locked: `/pantry_items/` plural list works; legacy `/pantry/` 404
  - ✅ `_seed_ingredient` + `_full_pantry_payload()` helpers — appropriate for 5-required-field shape
  - ✅ Partial-update preservation: PUT `{"qty": 1}` preserves all 7 other fields (Review 1 explicit deferred item closed)
  - ✅ `pytest tests/test_pantry_router.py -v` → `12 passed` in 0.16s
- [x] **Step 9: Placeholder Tests for Anticipated Features** — COMPLETE (2026-05-16)
  - ✅ `backend/tests/test_deferred_features.py` created with deferred-feature anchors
  - ✅ DailyNote class-skipped, 5 CRUD method placeholders with `pytest.fail(...)` bodies
  - ✅ 4 passing enum value tests (mass: 4 values, volume: 10 values, each: 1 value, density: 40-member cartesian product)
  - ✅ 2 `xfail(strict=False)` tests for unit-wiring (mass + volume) — flip to XPASS when validation lands
  - ✅ 3 skip placeholders citing specific plan refs: canonical renderer, `/recipe/draft` AI stub, qualifier-shape alignment
  - ✅ `pytest tests/test_deferred_features.py -v` → `4 passed, 8 skipped, 2 xfailed` in 0.09s
- [x] **Step 10: Documentation & Runner Hook-Up** — COMPLETE (2026-05-16)
  - ✅ `backend/README.md` created (did not exist) with "Running tests" section, in-memory SQLite note, and deferred-features inventory reference
  - ✅ `.claude/skill-config.md` updated with `test_run_cmd` and `integration_runner_cmd` under new `## Tests` section; no `ui_runner_cmd` per plan scope
  - ✅ `M4I.db` already covered by existing `*.db*` pattern in `.gitignore` — no edit needed
  - ✅ Full backend suite re-run: `77 passed, 8 skipped, 2 xfailed` in 0.79s
- [x] **Step 11: Verify All Tests Pass** — COMPLETE (2026-05-16)
  - ✅ Full suite: `77 passed, 8 skipped, 2 xfailed` in 0.79s (matches plan-projected counts)
  - ✅ Deterministic: 2 consecutive runs returned identical pass/skip/xfail markers, no flakes
  - ✅ 0 XPASS — deferred features remain deferred as expected
  - ✅ Push-review Review 3 Test Coverage section updated to RESOLVED; all 8 bootstrap/router/parser To-Do items + parameter-rename item marked checked
  - ✅ Frontend testing deferral explicitly noted in push-review

## Status
finished: true
