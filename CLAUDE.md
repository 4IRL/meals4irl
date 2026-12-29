# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Meals4IRL is a household food-management app: recipes with ingredient-linked instructions, a weekly meal planner, and a barcode-scanned pantry organized into rooms. A grocery-list engine ties them together: it collates the week's ingredients, subtracts pantry stock, rounds up to store products and restocks the pantry on check-off. The current focus is deploying it to the household server. `plans/ROADMAP.md` holds the intent (end state, capabilities, phases and their order) and `plans/META-PLAN.md` the execution manifest (feature backlog, ★FOCUS, Baseline, Standing invariants). Read both before starting feature work.

## Commands

Frontend commands run from the repo root (`package.json`, `vite.config.ts` and `eslint.config.js` live there, not in `frontend/`):

```sh
npm run dev                # Vite on http://localhost:5173
npm run dev:lan            # LAN bind + self-signed HTTPS on :5173, for phones
npm run dev:all            # backend (uvicorn :8000) + Vite in one terminal via concurrently; dev:all:lan for phones
npm run typecheck          # tsc -b (project refs in shared/)
npm run lint               # eslint .
npm run test               # vitest run (jsdom, globals, setup: frontend/test-setup.ts)
npx vitest run frontend/components/Pantry/__tests__/Pantry.test.tsx   # single file
npx vitest run -t "name substring"                                    # single test by name
npm run build              # only expected noise: the >500 kB chunk-size warning
npm run e2e                # Playwright visual harness (UI changes): own backend on a throwaway DB, ports 8000/5173 must be free
```

Backend commands run from `backend/` with its local venv (Docker is only for the server: `docker/`, README "Deployment", checked by `docker/smoke-test.sh`):

```sh
.venv/bin/uvicorn app:app --reload            # http://localhost:8000
.venv/bin/pytest                              # full suite
.venv/bin/pytest tests/test_rooms_router.py -v
.venv/bin/pytest -k "missing_id"
```

Dependencies: `requirements/requirements.txt` for the backend, `npm install` at the root for the frontend.

**Quality gates:** typecheck, lint, vitest and pytest are all at zero errors and failures on `main`, and they must stay that way. Five pytest skips are expected: they are the deferred DailyNote contracts in `tests/test_deferred_features.py`.

## The live database (`backend/M4I.db`)

- `M4I.db` holds **real household data**. Never delete it, and never reseed it. The delete-and-reseed approach is retired.
- There is no Alembic. The lifespan in `app.py` runs `SQLModel.metadata.create_all`, which only creates missing tables and never alters an existing one (it does not add columns). Schema changes are therefore either **additive** (new tables) or change an existing table only through an idempotent, reviewed **table-rebuild script** in `backend/scripts/` that refuses to change the database without a fresh `M4I.db.bak` and runs before the backend starts. The rebuild template is `rebuild_product_table.py` (run as `cd backend && .venv/bin/python -m scripts.rebuild_product_table`); `rebuild_pantryitem_table.py` (F7) and `rebuild_recipe_mealplan_tables.py` (F29) run the same way. A database that predates F18/F7/F29 runs them in order, `migrate_unit_strings` → `rebuild_product_table` → `rebuild_pantryitem_table` → `rebuild_recipe_mealplan_tables`, all as `-m scripts.<script>`, with a fresh backup before each one that writes (each is a no-op on an already-migrated database). Data policy (owner, 2026-10-21): a table-rebuild script may conform existing data to the new schema (drop stray indexes, triggers or columns; merge or drop conflicting rows) and reports what it changed instead of aborting; the backup gate and a pre-migration snapshot still apply, and `M4I.db` itself is never deleted. `migrate_unit_strings.py` stays the template for value-normalizing scripts and supplies the shared backup gate.
- When validation tightens on existing columns, write an idempotent value-normalizing script in `backend/scripts/`. Use `migrate_unit_strings.py` as the template. Each script refuses to run without a fresh `M4I.db.bak`, and it must run before the backend starts.
- Back up before any migration or schema-changing pull. Use SQLite's online backup, not `cp`. The `sqlite3` CLI is not installed, so use `backend/.venv/bin/python` with `sqlite3.Connection.backup()`. The README's "Backups" section has the full procedure.
- Seeding only runs when `needs_seed()` finds the `Ingredient` table empty. All seeders run in a single transaction that rolls back if any of them fails. Seeders link children to parents through ORM relationship attributes, never raw FK ids, so that SQLAlchemy inserts parents first. `PantryItem` links its Product by relationship; only `room_id` is a raw FK, so the seeder still flushes explicitly before setting it.

## Backend architecture

- **Layout:** `app.py` (lifespan, seeders, CORS, router registration) → `routers/` (one per resource) → `models/` (SQLModel) → `services/` (pure logic: unit conversion, canonical-markdown rendering, recipe-draft parsing (the draft format is specified in `docs/recipe-format.md`), the recipe extractor seam (`ingest/`: `extract_draft` and one adapter per source kind, all returning the draft), grocery generation (`grocery_generation.py`, the reusable shortfall math), pantry restock (`pantry_restock.py`, check-off restock and Undo reversal), seed fixtures). `pytest.ini` sets `pythonpath = .`, so imports are top-level (`from models.room import Room`, `from database import get_session`).
- **Model pattern:** each resource defines `XBase` → `X(table=True)` → `XCreate` / `XPublic` / `XUpdate`. On `Update` models, all fields are optional. Required fields reject explicit `null` through a `field_validator(mode="before")`. Routers apply PUTs with `routers/_utils.apply_update`, which uses `exclude_unset`.
- **Routes:** singular nouns for single items (`POST /room`, `GET|PUT|DELETE /room/{id}`). Lists use a plural with a trailing slash (`GET /rooms/`). A fixed path such as `/recipe/draft` must be registered before any parameterized sibling of it.
- **FK enforcement:** `database.enable_sqlite_foreign_keys` turns on `PRAGMA foreign_keys`. Routers catch `IntegrityError` and call `is_fk_violation()` to map FK violations to 409.
- **Unit columns:** `Ingredient.massUnit`/`volumeUnit`, `Product.containerUnit` and `GroceryListItem.unit` (`IngredientLineUnit`: mass | volume | `ea`, never packaging) are typed with enums from `enums.py`, through `models/_column_types.values_stored_enum`. The columns store enum *values* (`'g'`, `'fl oz'`), not member names. The database enforces nothing: a stored value outside the vocabulary raises `LookupError` (a 500) at read time. `Ingredient.volumeUnit` holds a volume unit or `ea` (F31): it is the density's denominator, so a density is mass per volume or mass per each (egg: 50 g per `ea`). A column built from more than one enum (`Ingredient.volumeUnit`, `Product.containerUnit`, `GroceryListItem.unit`) reads back plain strings, not enum members, so never call `.value` on those ORM attributes; only single-enum columns such as `massUnit` read back members. Read any unit column through `enums.unit_value`, which returns the plain value string either way. The frontend displays `ea` as `x` through `frontend/lib/format.ts`'s `unitLabel` / `formatQtyUnit`; option values and API payloads stay `ea`.
- **Recipe structure:** `Recipe` ↔ `Ingredient` goes through `RecipeIngredientLink`, a junction with a surrogate `id`, `order`, `qty`/`unit`/`modifiers`. The API names this list `recipeIngredients` (keep that name: renaming it to `ingredients` would shadow the SQLAlchemy many-to-many attribute). `RecipeInstruction.content` is a list of segments discriminated by `t`: `text`, or `ref`. A stored `ref` points at a link by `ri_id`. A POST body cannot know `ri_id` values yet, so it uses `ingredient_index` (a position in the request's `recipeIngredients`). The router resolves these after a flush (`models/recipe_instruction_segments.py`). `POST /recipe/draft` returns the F23 draft (camelCase, refs by `ingredientIndex`), which the import review (`frontend/lib/recipeDraft.ts`) maps onto this POST body.
- **Saving a recipe's lines:** `PUT /recipe/{id}` leaves the ingredient lines alone unless it carries both `recipeIngredients` (the lines wanted, by `id`) and `recipeIngredientsBase` (the lines as the client was shown them). `services/recipe_lines.py` saves only the difference, in place: a kept line keeps its `id`, which substitutes and step refs point at. Never delete and re-add a line. See `plans/recipe-line-editor/recipe-line-editor.md`.
- **Ingredient qualifiers:** `Ingredient.qualifiers` is a JSON `list[str]`. Python `None` is stored as the JSON string `"null"`, so `IS NULL` queries miss those rows. Match qualifiers in Python after filtering by `name` in SQL.
- **Restock on check-off:** a false→true `checked` PUT on `/grocery_item/{id}` restocks the pantry in the same commit (`services/pantry_restock.py`), claimed by a conditional `UPDATE … WHERE checked=0` so that of two racing check-offs only the one matching the row (rowcount 1) restocks: the one row with the greatest `(lastStocked, id)` for the Product, listed or archived, gains the stock (a listed row adds the qty, an archived row is restored as listed with the bought qty); with no rows, a new room-less row is created. An ingredient line restocks only when the PUT carries `restock_product_id` + `restockQty`, which go together, need `checked: true` and are rejected on Product lines (422); an unknown Product is a 409. A true→false PUT reverses it from the `pantryrestock` record: a created row is archived (qty 0, `listed` false), never deleted; a previously listed row loses the added qty from its current qty (clamped at 0) and gets its prior `lastStocked` back; a previously archived row gets its prior qty back and stays archived. The record cascades away if its line or pantry row is deleted. A generate reset and a manual re-add uncheck without reversing.
- **Env:** the variables are `SQL_ECHO` and `M4I_REQUIRE_DB`, parsed explicitly as `1/true/yes/on`, and `M4I_DB_PATH` (`database.resolve_sqlite_path`: unset or blank means `backend/M4I.db`; the Playwright suite sets it to a throwaway file). Nothing loads a `.env` file. The scripts in `backend/scripts/` act on `M4I_DB_PATH` when it is set, else on `M4I.db` in the current directory. The container image sets `M4I_REQUIRE_DB`: the lifespan then refuses to start on a missing or empty database (`database.ensure_required_database`) instead of creating and seeding one.

## Backend tests

`tests/conftest.py` provides two fixtures:
- `session`: in-memory SQLite (`StaticPool`) with FKs enabled.
- `client`: a `TestClient` with `get_session` overridden.

An autouse fixture monkeypatches `app.create_db_and_tables` and `app.needs_seed`, so tests never touch `M4I.db`. There are no pytest markers.

## Frontend architecture

- **Code location:** the code is in `frontend/`, but the config is at the root. The `@/` alias maps to `frontend/` and is declared in **both** `vite.config.ts` and `shared/tsconfig.app.json`. Keep the two in sync. Use `@/` imports, without `.ts`/`.tsx` extensions.
- **Structure:** `components/M4I.tsx` is the tab shell for Meals, Pantry, Groceries and Utils. The Groceries tab (`Groceries/_Groceries.tsx`) renders the standing grocery list through `groceryAPI` (check-off with Undo, delete with Undo (the DELETE is sent only when the 15 s Undo window closes, a check-off, another delete or a manual add replaces it, or the tab or page is left), inline qty edit (`Groceries/GroceryQtyForm.tsx`), up/down store reorder, manual add, the planner's generate notices; checking off an ingredient-only line opens the restock dialog, `Groceries/RestockDialog.tsx`, to stock a chosen or new Product or check off only); its pure ordering and matching helpers are in `frontend/lib/groceries.ts`. Each feature folder has an entry file prefixed with `_` (`_MealPlanner.tsx`, `_Pantry.tsx`, `_Groceries.tsx`, `_ScanModal.tsx`), and MealPlanner splits its logic into `_MealPlannerFunctions/` (API, data, UI, effects). Tests live in sibling `__tests__/` folders, except `frontend/__tests__/viteConfig.test.ts`, which tests the root `vite.config.ts` from inside `frontend/` because only `frontend/` is type-checked with tests (`shared/tsconfig.app.json`).
- **API layer:** `frontend/api/*API.ts` classes extend `BaseAPI`, which throws an `APIError` that carries `status`. Expected 404s (for example `getProductByBarcode`) are not logged. The base is same-origin `/api` (`resolveApiBase` in `frontend/api/baseAPI.ts`); `VITE_API_BASE_URL` overrides it at build time, for plain `npm run dev` only. The `apiProxy` in `vite.config.ts` (set on both `server.proxy` and `preview.proxy`) forwards `/api` to `127.0.0.1:8000` with the prefix stripped, so endpoint literals must match the backend's trailing-slash form exactly (a Starlette 307 would escape `/api`). Backend CORS stays localhost-only on purpose: proxied traffic is same-origin. `npm run dev:lan` adds a LAN bind and self-signed HTTPS (`@vitejs/plugin-basic-ssl`) for phone camera scanning; see the root README's "Mobile dev (LAN + HTTPS)".
- **Types and units:** shared types are in `frontend/types/MealPlanTypes.ts`. The recipe-draft wire mirror is `frontend/types/RecipeDraftTypes.ts`; it changes in the same PR as the backend draft models (`docs/recipe-format.md`, *Changing the contract*). Unit vocabularies are in `frontend/assets/constants.ts` and must mirror the backend enums: `countUnits` (`['ea']`) mirrors `countUnitsEnum`, and `ingredientVolumeUnitOptions` (volume units plus `ea`) is the vocabulary of `Ingredient.volumeUnit`.
- **UI:** MUI combined with Tailwind v4, and `lucide-react` for icons.
- **Recipe import:** `MealPlanner/ImportRecipe/_ImportRecipe.tsx` (paste → review → save, a full-screen MUI `Dialog`) keeps its state and every rule in the pure `frontend/lib/recipeDraft.ts`: `openItems` lists what still blocks saving, and lines and steps are found by key, so refs are re-indexed only in `toRecipeCreate`. Nothing is written before Save, new Ingredients included. It opens from "Add New Recipe" in the meal panel and is the only way to create a recipe.
- **Recipe editing:** `MealPlanner/EditRecipeModal/_EditRecipeModal.tsx` edits a saved recipe's title, abbreviation, kind and ingredient lines; the line rules are in the pure `frontend/lib/recipeLineEdit.ts`. `MealPlanner/RecipeLine/` holds the ingredient picker and amount fields it shares with the import review.
- **Recipe panel units:** `RecipePanel/useRecipeUnits.ts` holds the unit each ingredient is shown in, for its lines and every step ref, always converted from the stored amount and never saved.
- **Row actions:** Pantry and Utilities rows put edit and delete in `components/shared/SwipeableRow.tsx`, never in visible buttons: a swipe on a touch device (iPhone or Android style, `hooks/useSwipeStyle.ts`, saved per device), a "⋮" menu with a mouse. A `remove` action must ask before removing, because in the Android style the swipe itself triggers it. Tests pick the mode with `stubPointer` (`frontend/test-utils/pointer.ts`).
- **Visual harness:** `playwright.config.ts` + `e2e/` (specs, `support/` helpers, type-checked by `shared/tsconfig.e2e.json`, excluded from Vitest); `expectCleanLayout` is the layout gate; known defects are listed in `e2e/support/known-defects.ts` with the fixing F-ID (layout defects expected-fail, tabs that fail to load skipped as `fixme`). New UI features add specs here. The root README's "Visual checks (Playwright)" has the run options and where captures land.

## Plans and workflow

- **ROADMAP / META-PLAN:** `plans/ROADMAP.md` never lists F-IDs, files or close-out detail; `plans/META-PLAN.md` rows cite a phase. "What's next?" is META-PLAN's ★FOCUS. New features enter only through `/new-feature`; one feature per session, run with `/run-feature <F-ID>` (or the META-PLAN per-feature session contract by hand), ending at a pushed PR. After a verified merge, a fold-back session updates META-PLAN (and ROADMAP when a phase closes). The procedure is `/home/rmila/Code/_STRONGHOLD/example/ROADMAP-META-PLAN-PROMPT.md`.
- **Plan files:** per-feature plans live under `plans/<topic>/<name>.md`, with push-review records in `plans/<topic>/reviews/`. `.claude/skill-config.md` sets `plans_dir: plans/` for the global plan, commit and push skills.
- **Branching:** never work on `main` directly. Use a feature branch.
- **Off-limits:** `.claude/` contains a GitHub App key (`m4i-app.pem`). Do not read it.
