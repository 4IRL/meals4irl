> **STATUS: Merged `de9f28a` (#42).** Frozen — historical record, do not edit.
> **Outcome:** F29: `Recipe.abbreviation` (non-unique) and `MealPlan.leftover` via the conform-and-report `rebuild_recipe_mealplan_tables.py`; recipe/mealplan DDL is frozen once run against a live DB. F30 builds the UI on it.

# Recipe/meal-plan schema: abbreviation + leftover (F29)

## Summary
META-PLAN F29 is the schema half of the split F9. It adds `Recipe.abbreviation` (a nullable string,
**not unique**, stripped, with blank stored as null) and `MealPlan.leftover` (a NOT NULL bool,
default false) to the models and the API. One idempotent, backup-gated table-rebuild script,
`backend/scripts/rebuild_recipe_mealplan_tables.py`, gives the live `recipe` and `mealplan`
tables their new shape in a single transaction. It also restores `recipe`'s `UNIQUE(title)`,
which the live table never got. The live `M4I.db` is then migrated the way F7's Step 6 did it.
This child alone unblocks F12, which skips leftover meals. The UI (abbreviation entry, recipe
edit mode, the "LO" label and the lunch offer) is F30.

**Do not start the backend (uvicorn) on this branch until Step 4 has migrated `M4I.db`.** From
Step 1 on, the models select `recipe.abbreviation` and `mealplan.leftover`, which the legacy live
tables lack, so the recipe and meal-plan endpoints would fail until the rebuild runs. **Between the
live migration (Step 4) and this PR's merge, start the backend against `backend/M4I.db` only from
this branch.** `main`'s `MealPlan` model omits `leftover`, so its `POST /meal_plan` would fail the
new NOT NULL column (no DEFAULT) and return a 409. **Once Step 4 has migrated `M4I.db`, the
`recipe`/`mealplan` DDL in the script and the Recipe/MealPlan model columns are frozen for this
PR.** Changing them needs `## Rollback` plus a re-run of Step 4 and Step 5's live re-check.

**Data policy (owner, 2026-10-21; DD-5, DD-6):** existing data is not sacred. The rebuild makes
whatever is in the database fit the new schema, and it reports what it changed instead of
aborting. Stray indexes, triggers and extra columns on `recipe`/`mealplan` are dropped.
Duplicate recipe titles are merged into the lowest id: the duplicates' meal plans are repointed
to it, and the duplicate recipes are dropped together with their own ingredient links and
instructions. The backup gate and the pre-migration snapshot still apply. The script still aborts
unchanged on what it cannot conform: a partial state, a missing table or legacy column, or a
failed `foreign_key_check` or row-count check.

Backend validation in every validation, review and fix subagent prompt is
`cd backend && .venv/bin/pytest` (the full suite, or a file path), never skill-config's
`test_run_cmd` with `-m`. This repo has no markers, so `-m "<marker>"` deselects every test (exit 5). The
tests never touch `M4I.db`.

## Research Findings
- Code on `main` (`0555171`) is unchanged since `799ad0a` (only `plans/META-PLAN.md` differs), so
  the F9 research in the gitignored `plans/meal-leftovers/tmp/plan-creator-20261021-160648-ZTI3/`
  still holds. It was re-checked inline here: models, routers and test anchors were re-read, and
  the live DB was re-probed read-only.
- **Live DB (read-only, 2026-10-21):** `recipe` has 8 rows (ids 1–8, 0 duplicate titles), no
  indexes or triggers, and DDL **without** `UNIQUE (title)`. `mealplan` has 44 rows (ids 1–44), no
  indexes or triggers, and DDL identical to `create_all`'s. `recipe` has inbound FKs from
  `recipeingredientlink`, `recipeinstruction` and `mealplan`. `foreign_key_check` is empty.
  `M4I.db.bak` (Oct 18 16:10) is older than `M4I.db` (Oct 18 20:30), so it is stale.
  Live DDL (verbatim, the text Step 2's `LEGACY_SCHEMA` uses):
  `CREATE TABLE recipe (\n\ttitle VARCHAR NOT NULL, \n\t"lastAssigned" DATE, \n\tnotes VARCHAR, \n\trecipe_kind_id INTEGER NOT NULL, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(recipe_kind_id) REFERENCES recipekind (id)\n)`
  and
  `CREATE TABLE mealplan (\n\tdate DATE NOT NULL, \n\t"mealOfDay" VARCHAR NOT NULL, \n\tuser_id INTEGER NOT NULL, \n\trecipe_id INTEGER NOT NULL, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(user_id) REFERENCES user (id), \n\tFOREIGN KEY(recipe_id) REFERENCES recipe (id)\n)`.
  A pre-F29 database built by `create_all` on `main` (any fresh install, or the gitignored
  `backend/M4I_backup.db`) has the same recipe DDL plus `, \n\tUNIQUE (title)` before the FK
  clause, and so a `sqlite_autoindex_recipe_1` with NULL `sql`. Only `mealplan`,
  `recipeingredientlink` and `recipeinstruction` reference `recipe` (verified in the models and
  by `PRAGMA foreign_key_list` on the live DB). Nothing references the child tables.
- **`create_all` DDL for the new models** (sqlite dialect, sqlmodel 0.0.14, sqlite 3.45.1), with
  `abbreviation` declared last on `RecipeBase` and `leftover` last on `MealPlanBase`:
  `CREATE TABLE recipe (\n\ttitle VARCHAR NOT NULL, \n\t"lastAssigned" DATE, \n\tnotes VARCHAR, \n\trecipe_kind_id INTEGER NOT NULL, \n\tabbreviation VARCHAR, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tUNIQUE (title), \n\tFOREIGN KEY(recipe_kind_id) REFERENCES recipekind (id)\n)`
  and
  `CREATE TABLE mealplan (\n\tdate DATE NOT NULL, \n\t"mealOfDay" VARCHAR NOT NULL, \n\tuser_id INTEGER NOT NULL, \n\trecipe_id INTEGER NOT NULL, \n\tleftover BOOLEAN NOT NULL, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(user_id) REFERENCES user (id), \n\tFOREIGN KEY(recipe_id) REFERENCES recipe (id)\n)`.
  `leftover` has **no DEFAULT clause**, so the copy must supply `0` explicitly.
- **SQLite checks (in-memory, 2026-10-21):** after `CREATE TABLE recipe_new (… UNIQUE (title))` →
  copy → `DROP TABLE recipe` → `ALTER TABLE recipe_new RENAME TO recipe` with `foreign_keys` OFF,
  the autoindex is named `sqlite_autoindex_recipe_1` (the same name `create_all` gives it). The
  child FKs to `recipe (id)` still enforce once FKs are back on, and `sqlite_master` stores the
  table as `CREATE TABLE "recipe" (…)`, quoted, the same as the existing rebuilds.
- **Template:** `backend/scripts/rebuild_pantryitem_table.py` provides the state probe
  (`<x>_rebuild_state`, read-only `mode=ro` URI), the backup gate called inside the worker
  (`assert_recent_backup` from `scripts.migrate_unit_strings`), FKs off before `BEGIN IMMEDIATE`
  with a check that the pragma reads 0, refusal of unexpected columns, indexes and triggers,
  `foreign_key_check` and row counts before `COMMIT`, a `finally` rollback, and `main()`.
  `backend/tests/test_rebuild_pantryitem_table.py` provides the test helpers (`_take_fresh_backup`
  with the 6cdf566 mtime pin, `_snapshot`, `run_dir`, and the `-m` CLI test). Five exact-dict
  asserts break on the new keys: `test_recipes_router.py` (`test_post_recipe_creates_with_seeded_recipe_kind`,
  `test_post_recipe_with_all_fields_creates`, `test_get_recipe_by_id_returns_full_shape`) and
  `test_meal_plans_router.py` (`test_post_meal_plan_creates`, `test_get_meal_plan_by_id_returns_full_shape`).

**Decisions made while planning** (DD ledger ids in parentheses):
- **DD-1** (asked, dd-261021-016): one script and one transaction rebuild both tables, with a
  three-way state (`legacy` = neither new column, `rebuilt` = both, `partial` = one). There is no
  precondition on the earlier rebuild scripts, since the tables are independent. The docs list the
  script last in the run order.
- **DD-2** (asked, dd-261021-017): no frontend change. F30 owns `frontend/types/MealPlanTypes.ts`
  along with the UI. The extra response keys are ignored by today's TS types.
- **DD-3** (asked, dd-261021-018; the owner chose "Fix in F29" over deferring): `RecipeUpdate` gains
  a `reject_null_for_required_field` validator on `title` and `recipe_kind_id`, so an explicit null
  returns 422 instead of today's 409. `abbreviation` stays nullable (null clears it).
- **DD-4** (assumed: dd-policy, dd-261021-019): the normalizer is a new module-level
  `_normalize_abbreviation` in `backend/models/recipe.py` that follows `_normalize_barcode`'s
  shape. `_normalize_barcode` itself is not reused, because its docstring is about the barcode
  UNIQUE slot.
- **DD-5** (asked in review, dd-261021-020): stray indexes, triggers and extra columns on the legacy
  tables are dropped and reported, not refused (see *Data policy* in the Summary).
- **DD-6** (asked in review, dd-261021-021): duplicate titles are merged into the lowest id, with
  meal plans repointed and the duplicates' links and instructions dropped. They are not refused.
- P2-DD-1 superseded at Step 2 review by dd-261021-031: strays are dropped before the merge.

## Steps

### 1. Models and API: `abbreviation` and `leftover` (TDD)
Add both fields to the models so they flow through POST/GET/PUT. Router tests go first.

**To-do:**
- [x] **Red (recipes)** (2026-10-21) in `backend/tests/test_recipes_router.py`: add `"abbreviation": None` to the
  three exact-dict asserts named in Research Findings. Add these tests, each using
  `_seed_recipe_kind(client)` and following the file's flat `test_<verb>_<resource>_<behavior>(client)` style:
  - `test_post_recipe_with_abbreviation_returns_it`: POST `{"title": "Beef Chili", "recipe_kind_id": 1, "abbreviation": "BC"}` → 200, body `abbreviation == "BC"`, and `GET /recipes/` lists it with `"abbreviation": "BC"`.
  - `test_post_recipe_abbreviation_is_stripped`: `"  BC  "` → `"BC"`.
  - `test_post_recipe_blank_abbreviation_becomes_null`: `"   "` → `None`.
  - `test_post_recipe_abbreviation_not_unique`: two recipes with different titles, both `"BC"` → both 200, and both response bodies have `abbreviation == "BC"`.
  - `test_put_recipe_sets_abbreviation`: PUT `/recipe/1` `{"abbreviation": "PC"}` → 200 `"PC"`, title unchanged.
  - `test_put_recipe_explicit_null_clears_abbreviation`: set `"PC"`, then PUT `{"abbreviation": null}` → 200 `None` (model: `test_put_recipe_explicit_null_clears_lastAssigned`).
  - `test_put_recipe_blank_abbreviation_becomes_null`: PUT `{"abbreviation": "  "}` → `None`.
  - `test_put_recipe_explicit_null_title_returns_422` and `test_put_recipe_explicit_null_recipe_kind_id_returns_422` (DD-3): PUT `{"title": null}` / `{"recipe_kind_id": null}` → 422, and GET `/recipe/1` is unchanged. Before adding them, `grep -n "null" backend/tests/test_recipes_router.py`: if an existing test asserts 409 for either explicit null, change it to expect 422 in this same box.
  Run `cd backend && .venv/bin/pytest tests/test_recipes_router.py -v` and confirm the new and
  updated tests fail (missing key, or `abbreviation` ignored).
- [x] **Green (recipes)** (2026-10-21) in `backend/models/recipe.py`: replace `from pydantic import model_validator`
  with `from pydantic import ValidationInfo, field_validator, model_validator`. Add a module-level function above `RecipeBase`:
  ```python
  def _normalize_abbreviation(raw_value: object) -> object:
      """Strip whitespace and store a blank abbreviation as None (not unique: many recipes may share one)."""
      if isinstance(raw_value, str):
          stripped = raw_value.strip()
          return stripped or None
      return raw_value
  ```
  On `RecipeBase`, add `abbreviation: str | None = None` as the **last** field, after
  `recipe_kind_id`, so the column order matches the frozen DDL. Add
  `normalize_abbreviation = field_validator("abbreviation", mode="before")(_normalize_abbreviation)`.
  On `RecipeUpdate`, add `abbreviation: str | None = None` and the same
  `normalize_abbreviation = …` line, with a one-line comment that `RecipeUpdate` subclasses
  `SQLModel` directly, so it needs the validator explicitly (the same note `ProductUpdate` carries).
  Also on `RecipeUpdate` (DD-3), add the repo's standard null-rejector, copied from
  `ProductUpdate`: `@field_validator("title", "recipe_kind_id", mode="before")` /
  `@classmethod` / `def reject_null_for_required_field(cls, raw_value: object, info: ValidationInfo) -> object:`
  raising `ValueError(f"{info.field_name} cannot be null")` on `None`. No router
  change: `create_recipe` uses `recipe.model_dump(...)`, `_build_recipe_public_full` uses
  `db_recipe.model_dump()`, and PUT uses `apply_update`. Re-run the file: all green.
- [x] **Red (meal plans)** (2026-10-21) in `backend/tests/test_meal_plans_router.py`: add `"leftover": False` to
  the two exact-dict asserts. Add these tests, using `_seed_basics(client)`:
  - `test_post_meal_plan_defaults_leftover_false`: POST without `leftover` → `False`.
  - `test_post_meal_plan_with_leftover_true`: POST `{..., "leftover": true}` → `True`, and `GET /meal_plans/?start_date=2026-05-14` returns it with `"leftover": True`.
  - `test_post_meal_plan_explicit_null_leftover_returns_422`: POST `{..., "leftover": null}` → 422.
  - `test_put_meal_plan_sets_leftover`: PUT `{"leftover": true}` → 200 `True`, other fields unchanged.
  - `test_put_meal_plan_explicit_null_leftover_returns_422`: PUT `{"leftover": null}` → 422, and GET still shows `False` (model: `test_put_meal_plan_explicit_null_date_returns_422`).
  Run `cd backend && .venv/bin/pytest tests/test_meal_plans_router.py -v` and confirm they fail.
- [x] **Green (meal plans)** (2026-10-21) in `backend/models/meal_plan.py`: add `leftover: bool = False` as the
  **last** field of `MealPlanBase`, after `recipe_id`. On `MealPlanUpdate`, add
  `leftover: bool | None = None` and a separate validator. Keep `parse_date` as is:
  ```python
  @field_validator("leftover", mode="before")
  @classmethod
  def reject_null_leftover(cls, raw_value: object) -> object:
      if raw_value is None:
          raise ValueError("leftover cannot be null")
      return raw_value
  ```
  Re-run the file: all green. No seeder change: `instantiate_db_meal_plans` and
  `instantiate_db_recipes` in `app.py` rely on the defaults.
- [x] (2026-10-21: 481 passed, 5 skipped; both DDL strings match) Run the full backend suite, `cd backend && .venv/bin/pytest`. It must pass with exactly 5
  skips. Then run `.venv/bin/python -c 'from sqlalchemy.schema import CreateTable; from sqlalchemy.dialects import sqlite; import models; from models.recipe import Recipe; from models.meal_plan import MealPlan; [print(repr(str(CreateTable(m.__table__).compile(dialect=sqlite.dialect())).strip())) for m in (Recipe, MealPlan)]'`
  from `backend/` and confirm the two strings equal the `create_all` DDL in Research Findings.
  If they differ, fix the field order, not the expected text.

### 2. Table-rebuild script `rebuild_recipe_mealplan_tables.py` (TDD)
A frozen-DDL, backup-gated, idempotent rebuild of both tables in one transaction. It restores `UNIQUE(title)` and makes the legacy data fit the new schema, reporting every change (Summary, *Data policy*).

**To-do:**
- [x] **Red** (2026-10-21; failed on the import as expected): create `backend/tests/test_rebuild_recipe_mealplan_tables.py`. Its docstring follows
  `test_rebuild_pantryitem_table.py`'s: it never touches the real M4I.db and builds from the live
  DDL (read 2026-10-21). It imports `main`, `recipe_mealplan_rebuild_state` and
  `rebuild_recipe_mealplan_tables` from `scripts.rebuild_recipe_mealplan_tables`, and sets
  `BACKEND_DIR = Path(__file__).resolve().parents[1]`. `LEGACY_SCHEMA` holds FK-compatible parents
  (`recipekind (name VARCHAR NOT NULL, color VARCHAR, id INTEGER NOT NULL, PRIMARY KEY (id))`,
  `user (name VARCHAR NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (id))`,
  `ingredient (name VARCHAR NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (id))`) and minimal child
  tables `recipeingredientlink (recipe_id INTEGER NOT NULL, ingredient_id INTEGER NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (id), FOREIGN KEY(recipe_id) REFERENCES recipe (id), FOREIGN KEY(ingredient_id) REFERENCES ingredient (id))`
  and `recipeinstruction (recipe_id INTEGER NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (id), FOREIGN KEY(recipe_id) REFERENCES recipe (id))`.
  It also holds the **live** `recipe` and `mealplan` DDL verbatim, copied from Research Findings'
  *Live DDL*. A second constant, `MAIN_ERA_RECIPE_DDL`, is the same recipe text with
  `, \n\tUNIQUE (title)` inserted before `, \n\tFOREIGN KEY`. `_build_db(path, schema)` inserts 2
  kinds, 2 users and 1 ingredient; recipes ids 1, 2 and 5 (a gap, to prove ids are kept) with
  distinct titles and some `lastAssigned`/`notes`; mealplans ids 1–4 across both users and
  recipes; one recipeingredientlink row and one recipeinstruction row for recipe 1. Copy these
  helpers from `test_rebuild_pantryitem_table.py`, adapted: the `live_like_db` fixture, `_query`,
  `_execute_with_foreign_keys_off`, `_online_copy`, `_take_fresh_backup` (keeping the `os.utime`
  mtime pin), `_backed_up_rebuild`, `_snapshot`, `_assert_aborts_unchanged` and `run_dir`.
  `_snapshot` returns `SELECT type, name, sql FROM sqlite_master ORDER BY name` plus
  `SELECT * FROM <t> ORDER BY id` for each of `recipe`, `mealplan`, `recipeingredientlink` and
  `recipeinstruction`. The tests:
  - `test_rebuild_adds_columns_and_unique_title`: after the rebuild, `PRAGMA table_info` of `recipe` lists `abbreviation` (nullable VARCHAR) and of `mealplan` lists `leftover` (BOOLEAN, notnull 1). `PRAGMA index_list(recipe)` has one unique `sqlite_autoindex_recipe_1` on `title`. The function returns `True`.
  - `test_rebuild_preserves_rows_ids_and_values`: every legacy column of both tables equals its pre-rebuild value by id; `abbreviation` is all NULL and `leftover` all 0.
  - `test_rebuild_frozen_shape`: the exact column lists `(name, type, notnull, pk)` for both tables, the FK lists (`recipe` → `recipekind`; `mealplan` → `user`, `recipe`), and inserting a duplicate title raises `sqlite3.IntegrityError`.
  - `test_rebuild_keeps_child_fks_working`: child rows are unchanged, `PRAGMA foreign_key_check` is empty, and with `PRAGMA foreign_keys = ON` an insert of `recipeinstruction` with `recipe_id = 99` raises `IntegrityError`.
  - `test_rebuild_second_run_is_noop_and_needs_no_backup`: after a rebuild, remove `.bak` and call again → `False`, with `_snapshot` unchanged.
  - `test_rebuild_merges_duplicate_titles` (DD-6): insert (FKs off) recipe id 7 with recipe 1's title, mealplan id 5 pointing at recipe 7, and one recipeingredientlink row and one recipeinstruction row for recipe 7. After the rebuild, recipe 7 is gone and recipe 1 is unchanged. Mealplan 5 still exists with `recipe_id = 1`. Recipe 7's link and instruction rows are gone, and recipe 1's are unchanged. `foreign_key_check` is empty. Stdout (capsys) contains `merged duplicate titles` and names recipe 1's title with `kept 1, dropped [7]`. The rebuilt line reads `rebuilt (3 recipes, 5 meal plans copied)`.
  - `test_rebuild_aborts_and_rolls_back_on_fk_violation`: insert (FKs off) a mealplan with `recipe_id = 99` → `RuntimeError` matching `foreign_key_check`, DB unchanged.
  - `test_rebuild_refuses_partial_state`: `ALTER TABLE recipe ADD COLUMN abbreviation VARCHAR` alone → `RuntimeError` matching `partial`, unchanged. Repeat with only `ALTER TABLE mealplan ADD COLUMN leftover BOOLEAN NOT NULL DEFAULT 0`.
  - `test_rebuild_drops_extra_column` (DD-5): (FKs off) `ALTER TABLE recipe ADD COLUMN servings INTEGER` and `ALTER TABLE mealplan ADD COLUMN note VARCHAR`. The rebuild succeeds, neither column remains, and stdout names `recipe.servings` and `mealplan.note` as dropped.
  - `test_rebuild_drops_stray_index_and_trigger` (DD-5): `CREATE INDEX ix_mealplan_date ON mealplan (date)`, `CREATE INDEX ix_recipe_notes ON recipe (notes)` and `CREATE TRIGGER trg_recipe_touch AFTER UPDATE ON recipe BEGIN SELECT 1; END`. The rebuild succeeds, `sqlite_master` holds none of the three names, and stdout names all three as dropped.
  - `test_rebuild_drops_stray_trigger_before_merge` (dd-261021-031): (FKs off) `CREATE TABLE audit_log (x)`, a stray `AFTER UPDATE ON mealplan` trigger that inserts into `audit_log` (its name holds a `"`, to exercise the quoting), recipe id 7 with recipe 1's title and mealplan id 5 pointing at it. The rebuild succeeds, `audit_log` is empty (the trigger never fired), mealplan 5 points at recipe 1, no trigger remains, and stdout reports it under `dropped indexes/triggers`.
  - `test_rebuild_drops_stray_unique_index_before_repoint` (dd-261021-031): (FKs off) delete mealplan 4 so each recipe has at most one meal plan, add recipe id 7 with recipe 1's title and mealplan id 5 pointing at it, then `CREATE UNIQUE INDEX ux_mealplan_recipe ON mealplan (recipe_id)`, so the repoint would collide. The rebuild succeeds, the index is gone and reported, mealplans 1 and 5 both point at recipe 1, and stdout reads `rebuilt (3 recipes, 4 meal plans copied)`.
  - `test_rebuild_accepts_main_era_recipe_with_unique_title` (DD-5): build with `MAIN_ERA_RECIPE_DDL` in place of the live recipe DDL. The rebuild returns `True`, `index_list(recipe)` shows exactly one unique `sqlite_autoindex_recipe_1`, and stdout reports no dropped index for it, because the frozen DDL recreates it.
  - `test_rebuild_aborts_when_legacy_column_missing`: on the `live_like_db` fixture, `_execute_with_foreign_keys_off(db, 'ALTER TABLE mealplan DROP COLUMN "mealOfDay"')` → `RuntimeError` matching `missing`, DB unchanged.
  - `test_rebuild_raises_when_table_missing`: the fixture after `_execute_with_foreign_keys_off(db, 'DROP TABLE mealplan')` → `RuntimeError` matching `no mealplan table`; the same after `'DROP TABLE recipe'` matches `no recipe table`.
  - `test_rebuild_exits_without_backup_and_leaves_db_unchanged` (`SystemExit` matching `r"legacy\.db\.bak not found"`, or the fixture's file name) and `test_rebuild_exits_with_stale_backup_and_leaves_db_unchanged` (`os.utime` the DB to bak mtime + 10, `SystemExit` matching `is older than`).
  - `test_recipe_mealplan_rebuild_state`: returns `legacy` on the fixture, `rebuilt` after a rebuild, and `partial` for each one-column ALTER. It also returns `rebuilt` on a DB built by `SQLModel.metadata.create_all` on `create_engine(f"sqlite:///{tmp_path/'fresh.db'}")` after `import models`, which proves a fresh install needs no run.
  - `main()` tests via `run_dir`: `test_main_exits_without_backup` (`r"M4I\.db\.bak not found"`), `test_main_exits_without_db` (empty dir, `r"M4I\.db not found"`), `test_main_noop_when_already_rebuilt_needs_no_backup` (capsys, `already rebuilt` printed exactly once), and `test_script_runs_as_module_cli`. The CLI test runs `subprocess.run([sys.executable, "-m", "scripts.rebuild_recipe_mealplan_tables"], cwd=run_dir, env={**os.environ, "PYTHONPATH": str(BACKEND_DIR)}, capture_output=True, text=True)` after `_take_fresh_backup`. It expects returncode 0, stdout containing `rebuilt (3 recipes, 4 meal plans copied)` and no `ModuleNotFoundError` in stderr. A second run then prints `already rebuilt`.
  Run `cd backend && .venv/bin/pytest tests/test_rebuild_recipe_mealplan_tables.py` and confirm it
  fails on the import (`ModuleNotFoundError`).
- [x] **Green:** (2026-10-21: implemented; 21 tests green incl. an added multi-group merge test, full suite passing.) (2026-10-21: done; review DDs dd-261021-031/032 applied) create `backend/scripts/rebuild_recipe_mealplan_tables.py`, structured like
  `rebuild_pantryitem_table.py`. Its docstring has the same sections. *What it does:* adds
  `recipe.abbreviation` and `mealplan.leftover` and restores `UNIQUE(title)`, keeping every
  surviving id. *Data policy:* the Summary's paragraph, in short; the existing data is conformed
  to the schema and every change is printed. *Operator checklist:* back up per README "Backups";
  the gate is inside the function; run from `backend/` as
  `.venv/bin/python -m scripts.rebuild_recipe_mealplan_tables` before starting the backend (the
  file form fails with `ModuleNotFoundError: No module named 'scripts'`); idempotent. Then the
  note that FKs go off before `BEGIN`, and the frozen-DDL rule. Keep the template's docstrings on
  the state probe, the rebuild function and `main()`, and its comments above the backup gate and
  the autocommit connect, adapted. Contents:
  - Constants: `RECIPE_NEW_DDL` and `MEALPLAN_NEW_DDL`, each **exactly** the Research Findings `create_all` text with the table renamed `recipe_new`/`mealplan_new`, under a comment `# Exactly the text create_all emits for <Model> (sqlite dialect, 2026-10-21), with the table named <x>_new for the copy-then-rename.`; `RECIPE_LEGACY_COLUMNS = ("title", "lastAssigned", "notes", "recipe_kind_id", "id")`; `MEALPLAN_LEGACY_COLUMNS = ("date", "mealOfDay", "user_id", "recipe_id", "id")`; `CHILD_TABLES = ("recipeingredientlink", "recipeinstruction")`.
  - `recipe_mealplan_rebuild_state(db_path) -> Literal["legacy", "rebuilt", "partial"]`: opens read-only (`f"file:{quote(os.path.abspath(db_path))}?mode=ro"`, `uri=True`, inside `closing`) and reads `PRAGMA table_info` of both tables. An empty column set raises `RuntimeError(f"{db_path} has no {table} table; nothing to rebuild")`, checking `recipe` first. It returns `rebuilt` if `abbreviation` is in recipe's columns **and** `leftover` is in mealplan's, `legacy` if neither is, and `partial` otherwise.
  - `rebuild_recipe_mealplan_tables(db_path) -> bool`: on `rebuilt`, print `recipe, mealplan: already rebuilt, nothing to do` and return `False`. On `partial`, raise `RuntimeError("recipe/mealplan are in a partial state (one new column present); restore M4I.db.bak")`. Then call `assert_recent_backup(db_path, f"{db_path}.bak")`. Then `sqlite3.connect(db_path, isolation_level=None)`; `PRAGMA foreign_keys = OFF`, verifying it reads 0; `BEGIN IMMEDIATE` (a comment above it records that the state was read on a separate read-only connection before `BEGIN` and is not re-checked inside the transaction; this is accepted because the backend is confirmed stopped during the migration, so a new column appearing in the gap would be dropped as extra rather than refused as partial; owner, dd-261021-032); record the old counts of `recipe`, `mealplan` and both child tables. In this order:
    1. **Columns.** For each table, a legacy column missing from `PRAGMA table_info` raises `RuntimeError(f"{table} is missing legacy columns {sorted(missing)}; rolled back")`. Extra columns are collected as `dropped_columns` (`"<table>.<column>"`), and the copy leaves them behind.
    2. **Stray objects.** `SELECT type, name FROM sqlite_master WHERE type IN ('index', 'trigger') AND tbl_name IN ('recipe', 'mealplan') AND sql IS NOT NULL ORDER BY name` gives `dropped_objects`. `sql IS NOT NULL` skips the `sqlite_autoindex_*` of a main-era `UNIQUE(title)`, the same filter `rebuild_product_table.py` uses, because the frozen DDL recreates that index. Each collected object is dropped explicitly here, before item 3, as `DROP TRIGGER "<name>"` / `DROP INDEX "<name>"` with any `"` in the name doubled. So a stray trigger on `recipe` or `mealplan` never fires during item 3's merge DML, and a stray unique index cannot make item 3's repoint UPDATE fail (owner, dd-261021-031; supersedes P2-DD-1). The report line in item 7 is unchanged.
    3. **Duplicate titles.** `SELECT title, min(id), group_concat(id) FROM recipe GROUP BY title HAVING count(*) > 1 ORDER BY title`. For each group, `keeper = min(id)` and `dupes` = the other ids. Run `UPDATE mealplan SET recipe_id = ? WHERE recipe_id = ?` (keeper, dupe), then `DELETE FROM recipeingredientlink WHERE recipe_id = ?` and `DELETE FROM recipeinstruction WHERE recipe_id = ?` for each dupe, and collect `merged[title] = (keeper, dupes)`. The dupes' recipe rows are left out of the copy: `WHERE id NOT IN (<all dupes>)`, or no WHERE clause when there are none.
    4. **Rebuild `recipe`:** `RECIPE_NEW_DDL`, then `INSERT INTO recipe_new ("title", "lastAssigned", "notes", "recipe_kind_id", "id") SELECT <same> FROM recipe [WHERE id NOT IN (...)]`, `DROP TABLE recipe`, `ALTER TABLE recipe_new RENAME TO recipe`.
    5. **Rebuild `mealplan`:** `MEALPLAN_NEW_DDL`, then `INSERT INTO mealplan_new ("date", "mealOfDay", "user_id", "recipe_id", "id", "leftover") SELECT "date", "mealOfDay", "user_id", "recipe_id", "id", 0 FROM mealplan`, `DROP TABLE mealplan`, `ALTER TABLE mealplan_new RENAME TO mealplan`.
    6. **Checks.** `PRAGMA foreign_key_check` must be empty, else `RuntimeError(f"foreign_key_check failed after rebuild: {violations}; rolled back")`. The counts must match the expected values, else `RuntimeError(f"{table} row count changed {old} -> {new}, expected {expected}; rolled back")`. The expected values are: `recipe` = old − number of dupes; `mealplan` = old; each child table = old − rows deleted in item 3, from `cursor.rowcount`.
    7. `COMMIT`. Print one line per non-empty report, each before the summary line: `recipe, mealplan: dropped columns [...]`, `recipe, mealplan: dropped indexes/triggers [...]` (names) and `recipe: merged duplicate titles {title!r}: kept <keeper>, dropped [<dupes>]` (one line per title). Then print `recipe, mealplan: rebuilt ({recipes} recipes, {meal_plans} meal plans copied)` and return `True`.
    Use the same `finally` block as the template (roll back if `in_transaction`, swallowing `sqlite3.Error`, then `close()`), with its comments.
  - `main()`: `sys.exit("M4I.db not found in the current directory. Run from backend/ as .venv/bin/python -m scripts.rebuild_recipe_mealplan_tables.")` when `M4I.db` is missing, else `rebuild_recipe_mealplan_tables("M4I.db")`; `if __name__ == "__main__": main()`.
  Re-run the new test file (all green), then `cd backend && .venv/bin/pytest` (5 skips).

### 3. Docs, run order and META-PLAN couplings
Name the new script in the run order everywhere the earlier rebuilds are listed, and record the migration-to-merge window.

**To-do:**
- [x] (2026-10-21) `CLAUDE.md` "The live database" (the paragraph naming `rebuild_pantryitem_table.py` (F7)):
  add `rebuild_recipe_mealplan_tables.py` (F29), which runs the same way. Extend the pre-migration
  run order to `migrate_unit_strings` → `rebuild_product_table` → `rebuild_pantryitem_table` →
  `rebuild_recipe_mealplan_tables`, and say "a database that predates F18/F7/F29". Add one
  sentence for the owner's data policy (DD-5, DD-6): a table-rebuild script may conform existing
  data to the new schema (drop stray indexes, triggers or columns; merge or drop conflicting rows)
  and reports what it changed instead of aborting; the backup gate and a pre-migration snapshot
  still apply, and `M4I.db` itself is never deleted.
- [x] (2026-10-21) Root `README.md`, the table-rebuild bullet under "### Schema changes: additive, or reviewed table rebuilds" (the section after "Backups"): add `scripts/rebuild_recipe_mealplan_tables.py`
  (F29) after `rebuild_pantryitem_table.py` (F7), and append `→ -m scripts.rebuild_recipe_mealplan_tables`
  to the run order, keeping the sentence's existing form ("predates F18/F7" becomes "predates F18/F7/F29").
  Add one clause to that bullet: a rebuild script may conform existing data to the new schema (drop
  stray indexes, triggers or columns; merge or drop conflicting rows) and prints what it changed
  instead of aborting (owner, 2026-10-21).
- [x] (2026-10-21) `backend/README.md` "Data migrations" (line ~23): add that `scripts/rebuild_recipe_mealplan_tables.py`
  (F29) runs the same way (`.venv/bin/python -m scripts.rebuild_recipe_mealplan_tables`, same gate,
  before the backend starts), and extend the run order the same way. Add that it conforms the
  data to the new schema and prints what it dropped or merged (stray indexes, triggers and columns;
  duplicate titles merged into the lowest id, meal plans repointed).
- [x] (2026-10-21) `plans/META-PLAN.md`, F29's own section, **Sizing line only**: replace
  `**Sizing.** unscored (intake estimate M); split check pending.` (the same line appears in other
  features' sections; anchor the edit on the text between `## F29 —` and `**Assumed starting state**`) with
  `**Sizing.** 5/14 (surfaces 1, unknowns 0, data 2, gates 1, test-infra 0, coupling 1, capabilities 0) → **M**; split check pass.`
  In *Dependencies & couplings (remaining work)*, add one bullet,
  `**Couplings to honor (F29 migration window):**`, saying: from F29's live migration until F29
  merges, `backend/M4I.db` has the F29 shape, so a branch without F29 (F10, F19, F8 or any other
  worktree) must not start the backend against it, because `mealplan.leftover` is NOT NULL with no
  DEFAULT and `main`'s meal-plan POST would fail. Such a branch rebases on F29's merge before
  running the app. End the bullet with `(F29's fold-back deletes this bullet.)`.
- [x] (2026-10-21) `plans/META-PLAN.md`: bring F29's contract and invariant 2 in line with the owner's data
  policy (DD-5, DD-6, P2-DD-4). Decisions made in a feature are written back in its own PR.
  (a) In F29's *Expected end state*, replace `It restores `recipe`'s `UNIQUE(title)` and aborts unchanged if titles`
  plus the next line `  are duplicated.` with `It restores `recipe`'s `UNIQUE(title)`, merging
  duplicate titles into the lowest id (meal plans repointed; the duplicates' ingredient links and
  instructions dropped) and dropping stray indexes, triggers and extra columns, printing every
  change (owner, 2026-10-21); it aborts unchanged on a partial state, a missing table or legacy column,
  or a failed `foreign_key_check` or row-count check.` and re-wrap the paragraph. (b) In F29's *Test-suite deltas*,
  replace `duplicate titles abort` with `duplicate titles merged, strays dropped`. (c) In the
  *Feature list* line for **F29**, replace `aborting unchanged on duplicates.` with
  `merging duplicate titles into the lowest id.`. (d) In *Standing invariants*, invariant 2, replace
  ` (pre-F-ID, #11;` (with its leading space) + newline + `   relaxed by F18).` with `; a rebuild may conform existing data to
  the new schema (drop stray indexes, triggers or columns; merge or drop conflicting rows) and
  prints what it changed instead of aborting (pre-F-ID, #11; relaxed by F18; data policy by F29).`
  and re-wrap, keeping `data policy by F29` on one line (the verify grep matches it). Touch nothing else in META-PLAN: the Status ledger, Baseline and the rest of F29's
  section belong to the fold-back.
- [x] (2026-10-21: 1/1/1, 1, 1, 0, 1 as expected) Verify: `grep -c "rebuild_recipe_mealplan_tables" CLAUDE.md README.md backend/README.md` prints
  a non-zero count for all three; `sed -n '/^## F29/,/^## F30/p' plans/META-PLAN.md | grep -c "split check pass"`
  prints 1; and `sed -n '/^## Dependencies & couplings (remaining work)/,$p' plans/META-PLAN.md | grep -c 'Couplings to honor (F29 migration window)'`
  prints 1 (each prints 0 before the edits); `grep -c 'aborts unchanged if titles\|duplicate titles abort\|aborting unchanged on duplicates' plans/META-PLAN.md || true`
  prints 0; and `sed -n '/^### Standing invariants/,/^3\. /p' plans/META-PLAN.md | grep -c 'data policy by F29'`
  prints 1.

### 4. Back up and migrate the live database
Rehearse the rebuild on a copy, then run it on the real `backend/M4I.db` before the backend starts
on this branch (invariant 3), and record the result.

Every command runs from `backend/` (start each Bash call with `cd backend && ` from the repo root).
Fenced blocks inside boxes are indented for the list: run them with the 2-space indent removed.
Reads open the file read-only (`mode=ro`) and print ids and counts only, never row contents. Never
delete `M4I.db`, and never write it except in the live-rebuild box (and in `## Rollback`, only on
the owner's instruction). Every stop uses the UNRESOLVED form: leave the box unticked, write
`UNRESOLVED — requires user decision/action: <what + evidence>` directly under it, end your final
report with that same line, and stop. On a later run where the box passes, delete its marker line
before ticking it. **Gate re-arm (P2-DD-2):** on any stop before the live-rebuild box is ticked, also
untick the backend-stopped **Gate** box and delete its `Owner confirmed backend stopped: <date>` line,
as `## Rollback` does, so the resume asks the owner again and repeats the journal/WAL check.

**State read** (the resume key):
```sh
.venv/bin/python -c 'import sqlite3; c=sqlite3.connect("file:M4I.db?mode=ro", uri=True); r={x[1] for x in c.execute("pragma table_info(recipe)")}; m={x[1] for x in c.execute("pragma table_info(mealplan)")}; print("missing table" if not r or not m else "rebuilt" if "abbreviation" in r and "leftover" in m else "legacy" if "abbreviation" not in r and "leftover" not in m else "partial")'
```
**Resume guard**, in boxes marked with it: run the State read. On `rebuilt`, tick the box as
`N/A — live recipe/mealplan already rebuilt (<YYYY-MM-DD>)` and go on. On `partial`,
`missing table` or an error, stop with the UNRESOLVED form, quoting the output. On `legacy`, do the box.

**Post-check run** (every box that runs the **Post-check script**): `mktemp -d
"${TMPDIR:?}/f29-postcheck.XXXXXX"` (note the path `<P>`), write the **Post-check script** below
verbatim to `<P>/f29_postcheck.py`, run `PYTHONPATH=. .venv/bin/python <P>/f29_postcheck.py
<target> M4I.db.pre-f29-migration`, then `rm -rf -- <P>`. It must print `post-checks: all pass`
and exit 0.

**To-do:**
- [x] **Gate: the backend is stopped (owner confirmation).** - COMPLETE (2026-10-21; journal/WAL check printed nothing) If the line `Owner confirmed backend
  stopped: <date>` is not directly under this box, leave it unticked, write directly under it
  `UNRESOLVED — requires user decision/action: confirm the backend (uvicorn) is stopped and won't be started until Step 5's live re-check has passed`,
  end your final report with that same line, and stop. Orchestrator: when the owner confirms,
  replace the marker with `Owner confirmed backend stopped: <YYYY-MM-DD>` and resume. With the
  line present, run `ls M4I.db-journal M4I.db-wal 2>/dev/null || true`. It must print nothing;
  otherwise stop and name the file. Then tick. Never start or kill a process.
  Owner confirmed backend stopped: 2026-10-21
- [x] **State check.** - COMPLETE (2026-10-21; State read printed `legacy`) Run the State read. On `legacy`, tick and continue. On `rebuilt`, tick, mark
  the preserve, backup, snapshot, rehearsal and live-rebuild boxes `N/A — live recipe/mealplan already
  rebuilt (<YYYY-MM-DD>)`, and continue at the live post-check. Anything else: stop (UNRESOLVED).
- [x] **Preserve any existing backup** (Resume guard): - COMPLETE (2026-10-21; printed `preserved M4I.db.bak as M4I.db.bak.pre-f29-2026-10-21`)
  ```sh
  .venv/bin/python -c "import os, datetime; src = 'M4I.db.bak'; dst = 'M4I.db.bak.pre-f29-' + datetime.date.today().isoformat(); print(dst + ' already exists; left as is' if os.path.exists(dst) else (os.rename(src, dst) or 'preserved ' + src + ' as ' + dst) if os.path.exists(src) else 'no prior ' + src + '; nothing to preserve')"
  ```
  Record the printed line.
- [x] **Fresh online backup, then compare with live** (Resume guard). - COMPLETE (2026-10-21; comparison exit 0, lines equal, `foreign_key_check` empty, `duplicate titles` 0) Run
  `.venv/bin/python -c "import sqlite3; s=sqlite3.connect('M4I.db'); d=sqlite3.connect('M4I.db.bak'); s.backup(d); d.close(); s.close()"`,
  then the read-only **comparison one-liner**, with the copy to compare as its argument:
  ```sh
  .venv/bin/python -c "
  import sqlite3, sys
  def facts(path):
      c = sqlite3.connect('file:' + path + '?mode=ro', uri=True)
      q = lambda sql: c.execute(sql).fetchall()
      return {'tables': sorted(r[0] for r in q(\"select name from sqlite_master where type='table'\")),
              'recipe ids': [r[0] for r in q('select id from recipe order by id')],
              'mealplan ids': [r[0] for r in q('select id from mealplan order by id')],
              'mealplan recipe_ids': [r[0] for r in q('select recipe_id from mealplan order by id')],
              'recipeingredientlink count': q('select count(*) from recipeingredientlink')[0][0],
              'recipeinstruction count': q('select count(*) from recipeinstruction')[0][0],
              'duplicate titles': q('select count(*) from (select title from recipe group by title having count(*) > 1)')[0][0],
              'foreign_key_check': q('pragma foreign_key_check')}
  live, copy = facts('M4I.db'), facts(sys.argv[1])
  print('live  ', live)
  print('copy  ', copy)
  sys.exit(0 if live == copy else sys.argv[1] + ' does not match live')
  " M4I.db.bak
  ```
  It must exit 0 with equal lines and an empty `foreign_key_check`;
  otherwise stop (UNRESOLVED, quoting the output). As of 2026-10-21 the live line has recipe ids
  `[1..8]` and mealplan ids `[1..44]`. Household use since then may have added rows, which is fine:
  the line recorded here becomes the reference. A non-zero `duplicate titles` is no longer a stop:
  the rebuild merges them (DD-6) and prints what it merged; record the count. Record the `live`
  line under `## Status` as `Pre-migration live facts (<YYYY-MM-DD>): …`, replacing any earlier such line.
- [x] **Pre-migration snapshot** (Resume guard). - COMPLETE (2026-10-21; printed `wrote M4I.db.pre-f29-migration from live M4I.db (legacy)`, comparison exit 0) Write the rollback source
  `M4I.db.pre-f29-migration`, which only this box writes. When the line
  `Refresh: stale-backup re-entry <date>` is directly under this box, append the argument `refresh`
  after the closing `"`:
  ```sh
  .venv/bin/python -c "
  import os, sqlite3, sys
  dst = 'M4I.db.pre-f29-migration'
  refresh = sys.argv[1:] == ['refresh']
  live = sqlite3.connect('file:M4I.db?mode=ro', uri=True)
  r = {x[1] for x in live.execute('pragma table_info(recipe)')}
  m = {x[1] for x in live.execute('pragma table_info(mealplan)')}
  if 'abbreviation' in r or 'leftover' in m:
      sys.exit('live recipe/mealplan is not legacy; ' + dst + ' left as is')
  if os.path.exists(dst) and not refresh:
      print(dst + ' already exists; left as is')
  else:
      d = sqlite3.connect(dst)
      live.backup(d)
      d.close()
      print(('refreshed ' if refresh else 'wrote ') + dst + ' from live M4I.db (legacy)')
  live.close()
  "
  ```
  Then run the comparison one-liner with `M4I.db.pre-f29-migration`. If the block printed
  `already exists; left as is` and the comparison exits 1, re-run the block once with `refresh`
  and compare again. It must exit 0, else stop (UNRESOLVED). Delete any `Refresh: …` line, and set
  the `## Status` line `Rollback snapshot: backend/M4I.db.pre-f29-migration (<printed line>,
  <YYYY-MM-DD>)`.
- [x] **Rehearse on a copy** (Resume guard): - COMPLETE (2026-10-21; `recipe, mealplan: rebuilt (8 recipes, 44 meal plans copied)`, no merged/dropped lines; post-check `post-checks: all pass`; re-run `recipe, mealplan: already rebuilt, nothing to do`; rehearsal dir and `<P>` removed)
  ```sh
  B="$PWD"; R="${TMPDIR:?}/f29-rehearsal"; rm -rf "$R" && mkdir -p "$R" && .venv/bin/python -c "import sqlite3,sys; r=sys.argv[1]; s=sqlite3.connect('file:M4I.db.pre-f29-migration?mode=ro', uri=True); d=sqlite3.connect(r+'/M4I.db'); s.backup(d); b=sqlite3.connect(r+'/M4I.db.bak'); d.backup(b); b.close(); d.close(); s.close()" "$R" && (cd "$R" && PYTHONPATH="$B" "$B/.venv/bin/python" -m scripts.rebuild_recipe_mealplan_tables)
  ```
  Expect `recipe, mealplan: rebuilt (<R> recipes, <M> meal plans copied)`, where `<M>` is the length
  of the recorded pre-migration `mealplan ids` and `<R>` the length of `recipe ids` minus the
  duplicate ids the script reports dropping. The number of `merged …` lines must equal the recorded
  `duplicate titles`. A `dropped …` line is expected under DD-5, not a stop: record it and copy it
  into the final report. On today's live DDL, with `duplicate titles` 0, neither appears. The
  Post-check run is the data gate. Record every printed line. Do the **Post-check run**
  with `<target>` = `"${TMPDIR:?}/f29-rehearsal/M4I.db"`. Then re-run the module there with the
  self-contained command `B="$PWD"; R="${TMPDIR:?}/f29-rehearsal"; test -f "$R/M4I.db" && (cd "$R"
  && PYTHONPATH="$B" "$B/.venv/bin/python" -m scripts.rebuild_recipe_mealplan_tables)`, run from
  `backend/` and never relying on variables from an earlier call. It must print `recipe, mealplan:
  already rebuilt, nothing to do`. Record the outputs, then `rm -rf "${TMPDIR:?}/f29-rehearsal"`
  (it holds household data). On any failure, quote the output, remove the rehearsal dir (and
  `<P>`), and stop (UNRESOLVED). Live is untouched, and the defect is in Step 2's script or Step 1's
  models. On resume, fix the script or model and its tests, run `.venv/bin/pytest`, and re-run this
  box; this step's commit carries the fix.
- [x] **Live rebuild** (Resume guard). - COMPLETE (2026-10-21; State read `legacy`, then `recipe, mealplan: rebuilt (8 recipes, 44 meal plans copied)`, exit 0) Run `.venv/bin/python -m scripts.rebuild_recipe_mealplan_tables`,
  expecting the same line as the rehearsal. **Stale-backup re-entry:** if it exits with a message
  starting `M4I.db.bak is older than M4I.db.` and the State read still prints `legacy`, nothing was
  written. In that case leave this box unticked, untick the fresh-backup, snapshot and rehearsal
  boxes, write `Refresh: stale-backup re-entry <YYYY-MM-DD>` under the snapshot box, and continue
  from the fresh-backup box in this run. If it recurs in the same run, stop (UNRESOLVED: something
  is writing `M4I.db`). On any other error, stop (UNRESOLVED, with the error and the State read):
  the transaction rolled back, so restore nothing.
- [x] **Live post-check** (read-only; every pass). - COMPLETE (2026-10-21; `post-checks: all pass`, exit 0, `<P>` removed) Do the **Post-check run** with `<target>` =
  `M4I.db`. On failure, stop (UNRESOLVED) and do not restore: `## Rollback` is the owner's call.
- [x] **Live idempotent re-run.** - COMPLETE (2026-10-21; `recipe, mealplan: already rebuilt, nothing to do`, exit 0; mtime pairs equal before and after: `1792631383.4148922 1792631412.0065897`) Run `.venv/bin/python -c "import os; print(os.path.getmtime('M4I.db.bak'), os.path.getmtime('M4I.db'))"`
  immediately before and after `.venv/bin/python -m scripts.rebuild_recipe_mealplan_tables`. The
  module must print `recipe, mealplan: already rebuilt, nothing to do` and exit 0, and the two
  printed pairs must be equal (nothing was written).
- [x] - COMPLETE (2026-10-21; results under `## Status` → `Live DB migration:`) Write the results (the preserve line, the rehearsal, live and re-run outputs, and the
  post-check output) under `## Status` → `Live DB migration:`, dated.

**Post-check script** (read-only; `argv[1]` is the rebuilt DB, `argv[2]` the snapshot). It derives
the duplicate-title merge map from the snapshot (keeper = lowest id per title; empty on today's
live DB) and checks that every legacy column of `recipe` (minus merged duplicates) and `mealplan`
(with `recipe_id` mapped to the keeper) matches the snapshot by id, that
`abbreviation` is all NULL and `leftover` all 0, and that the child tables `recipeingredientlink`
and `recipeinstruction` equal the snapshot minus the merged duplicates' rows. It also checks `foreign_key_check`,
`integrity_check`, that no `recipe_new`/`mealplan_new` table is left, and that `recipe` and
`mealplan` match a fresh `create_all` of the branch's models (columns ignoring `(n)` lengths,
notnull, pk, FKs, indexes, and index and trigger SQL; P2-DD-3):
```python
import re
import sqlite3
import sys

from sqlmodel import SQLModel, create_engine

import models  # noqa: F401  (registers every table on SQLModel.metadata)

target_path, reference_path = sys.argv[1], sys.argv[2]
target = sqlite3.connect(f"file:{target_path}?mode=ro", uri=True)
reference = sqlite3.connect(f"file:{reference_path}?mode=ro", uri=True)
engine = create_engine("sqlite://")
SQLModel.metadata.create_all(engine)
fresh = engine.raw_connection()
failures = []

def rows(conn, sql):
    return conn.execute(sql).fetchall()

merged = {}  # duplicate recipe id -> keeper (lowest id with that title)
for title, keeper in rows(reference, "select title, min(id) from recipe group by title having count(*) > 1"):
    for (dupe,) in reference.execute("select id from recipe where title = ? and id != ?", (title, keeper)):
        merged[dupe] = keeper

RECIPE_SQL = 'select "id", "title", "lastAssigned", "notes", "recipe_kind_id" from recipe order by id'
if rows(target, RECIPE_SQL) != [r for r in rows(reference, RECIPE_SQL) if r[0] not in merged]:
    failures.append("recipe legacy values or ids differ from the reference")
MEALPLAN_SQL = 'select "id", "date", "mealOfDay", "user_id", "recipe_id" from mealplan order by id'
expected_mealplan = [r[:4] + (merged.get(r[4], r[4]),) for r in rows(reference, MEALPLAN_SQL)]
if rows(target, MEALPLAN_SQL) != expected_mealplan:
    failures.append("mealplan legacy values, ids or repointed recipe_ids differ from the reference")
if rows(target, "select count(*) from recipe where abbreviation is not null") != [(0,)]:
    failures.append("recipe.abbreviation is not all NULL")
if rows(target, "select count(*) from mealplan where leftover != 0") != [(0,)]:
    failures.append("mealplan.leftover is not all 0")
for table in ("recipeingredientlink", "recipeinstruction"):
    sql = f"select * from {table} order by id"
    recipe_col = [r[1] for r in reference.execute(f"pragma table_info({table})")].index("recipe_id")
    if rows(target, sql) != [r for r in rows(reference, sql) if r[recipe_col] not in merged]:
        failures.append(f"{table} differs from the reference minus merged duplicates")

if rows(target, "pragma foreign_key_check"):
    failures.append(f"foreign_key_check: {rows(target, 'pragma foreign_key_check')}")
if rows(target, "pragma integrity_check") != [("ok",)]:
    failures.append(f"integrity_check: {rows(target, 'pragma integrity_check')}")
if rows(target, "select name from sqlite_master where name in ('recipe_new', 'mealplan_new')"):
    failures.append("a *_new table was left behind")

def columns(conn, table):
    return [(n, re.sub(r"\(\d+\)", "", t), nn, pk) for _, n, t, nn, _, pk in conn.execute(f"pragma table_info({table})")]

def foreign_keys(conn, table):
    return sorted((r[2], r[3], r[4]) for r in conn.execute(f"pragma foreign_key_list({table})"))

def indexes(conn, table):
    return sorted((r[1], r[2], r[3]) for r in conn.execute(f"pragma index_list({table})"))

def index_sql(conn, table):
    return sorted(r[0] for r in conn.execute(f"select sql from sqlite_master where type in ('index', 'trigger') and tbl_name = '{table}' and sql is not null"))

for table in ("recipe", "mealplan"):
    for label, read in (("columns", columns), ("FKs", foreign_keys), ("indexes", indexes), ("index SQL", index_sql)):
        if read(target, table) != read(fresh, table):
            failures.append(f"{table} {label}: target {read(target, table)} != create_all {read(fresh, table)}")
print("\n".join(failures) or "post-checks: all pass")
sys.exit(1 if failures else 0)
```

### 5. Verify All Tests Pass
Run the full suites, check the Expected end state, and re-check the live schema against the branch's models.

**To-do:**
- [x] - COMPLETE (2026-10-21; `504 passed, 5 skipped`, the 5 skips are `tests/test_deferred_features.py`) Run `cd backend && .venv/bin/pytest` and confirm all integration tests pass (5 expected
  DailyNote skips).
- [x] - COMPLETE (2026-10-21; vitest 32 files / 346 tests passed; typecheck and lint exit 0, zero errors) Run `npm run test` and confirm all UI/functional tests pass. Also run `npm run typecheck` and
  `npm run lint` (zero errors). No frontend file changed, so these confirm nothing regressed.
- [x] - COMPLETE (2026-10-21; abbreviation grep 2 hits (lines 36, 75), `leftover: bool = False` 1 hit, `leftover: bool | None = None` 1 hit, script listed, Step 3 greps 1/1/1, 1, 1, 0, 1, frontend diff empty) Check META-PLAN F29's Expected end state:
  - `grep -n "abbreviation: str | None = None" backend/models/recipe.py` hits twice (RecipeBase, RecipeUpdate).
  - `grep -n "leftover: bool = False" backend/models/meal_plan.py` hits once, and `grep -n "leftover: bool | None = None" backend/models/meal_plan.py` hits once.
  - `ls backend/scripts` lists `rebuild_recipe_mealplan_tables.py`.
  - Step 3's verify greps pass.
  - `git diff --name-only main -- frontend/` prints nothing.
- [x] **Live re-check** - COMPLETE (2026-10-21; journal/WAL check printed nothing before and after; Post-check run on `M4I.db` printed `post-checks: all pass`, exit 0; `<P>` removed; backend not started since Step 4) (read-only; the backend has stayed stopped since Step 4's gate). First run
  `cd backend && ls M4I.db-journal M4I.db-wal 2>/dev/null || true`, which must print nothing. Then
  do Step 4's **Post-check run** with `<target>` = `M4I.db`, from `backend/`, writing the script
  fresh. On failure, stop (UNRESOLVED, quoting it, and noting whether the backend ran since Step 4).
  Once this box passes, the owner may start the backend from this branch.
- [x] - COMPLETE (2026-10-21; copied into the final report) Copy the **Manual checks** list below verbatim into your final report, under the heading
  "Manual checks for the owner".
- [x] - COMPLETE (2026-10-21; no failures) Investigate and fix any failures before marking the plan finished.

**Manual checks** (owner, after Step 5's live re-check; not checkboxes). Until this PR merges,
start the backend only from this branch. These run against the live household DB, so only read
endpoints are used:
- Start the backend from this branch (`cd backend && .venv/bin/uvicorn app:app --reload`) and open
  `http://localhost:8000/recipes/`. Every recipe shows `"abbreviation": null`, and the count
  matches the pre-migration facts.
- Open `http://localhost:8000/meal_plans/?start_date=<this week's Sunday, YYYY-MM-DD>`. Each row
  shows `"leftover": false`.
- With `npm run dev`, the planner still shows this week's meals as before (no UI change in F29).

## Deferred to later
- Frontend types (`abbreviation?`, `leftover`) and all UI: F30.

## Rollback
Only on the owner's explicit instruction. The restore replaces `M4I.db` with the pre-F29
snapshot, which loses every change made after the migration (meal plans, recipes, pantry, normal
household use). Before restoring, the owner notes anything to re-enter afterwards. With the
backend stopped, from `backend/`, restore with
`.venv/bin/python -c "import sqlite3; s=sqlite3.connect('file:M4I.db.pre-f29-migration?mode=ro', uri=True); d=sqlite3.connect('M4I.db'); s.backup(d); d.close(); s.close()"`.
Then run Step 4's comparison one-liner with `M4I.db.pre-f29-migration` (it must exit 0) and the
State read (it must print `legacy`). The branch's code then needs Step 4 re-run before the backend
starts. Untick every Step 4 box, including the backend-stopped **Gate**: delete its `Owner confirmed
backend stopped: <date>` line, so the re-run asks the owner again and repeats the journal/WAL check.
Untick every Step 5 box too. Clear the `Pre-migration live facts:`, `Rollback snapshot:` and
`Live DB migration:` Status lines, set `finished: false`, and run Step 4 again. To return to
`main`'s code instead, restoring the snapshot is enough: `main` runs on the legacy shape.

## Status
finished: true

Pre-migration live facts (2026-10-21): live   {'tables': ['dailynote', 'ingredient', 'mealplan', 'pantryitem', 'product', 'recipe', 'recipeingredientlink', 'recipeinstruction', 'recipekind', 'room', 'store', 'user'], 'recipe ids': [1, 2, 3, 4, 5, 6, 7, 8], 'mealplan ids': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44], 'mealplan recipe_ids': [1, 1, 7, 7, 8, 8, 5, 5, 6, 6, 2, 2, 4, 4, 4, 4, 1, 1, 2, 2, 1, 1, 1, 1, 7, 7, 7, 7, 6, 6, 6, 6, 6, 6, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3], 'recipeingredientlink count': 48, 'recipeinstruction count': 45, 'duplicate titles': 0, 'foreign_key_check': []}

Rollback snapshot: backend/M4I.db.pre-f29-migration (wrote M4I.db.pre-f29-migration from live M4I.db (legacy), 2026-10-21)

Live DB migration: (2026-10-21)
- Gate: journal/WAL check printed nothing. State read: `legacy`.
- Preserve: `preserved M4I.db.bak as M4I.db.bak.pre-f29-2026-10-21`.
- Fresh backup comparison (M4I.db.bak) and snapshot comparison (M4I.db.pre-f29-migration): both exit 0, lines equal to the pre-migration live facts above.
- Rehearsal: `recipe, mealplan: rebuilt (8 recipes, 44 meal plans copied)` (no `merged …` or `dropped …` lines); post-check `post-checks: all pass`; re-run `recipe, mealplan: already rebuilt, nothing to do`. Rehearsal dir removed.
- Live rebuild: State read `legacy`, then `recipe, mealplan: rebuilt (8 recipes, 44 meal plans copied)`.
- Live post-check: `post-checks: all pass`.
- Live idempotent re-run: `recipe, mealplan: already rebuilt, nothing to do`; mtimes (M4I.db.bak, M4I.db) `1792631383.4148922 1792631412.0065897` before and after (nothing written).
