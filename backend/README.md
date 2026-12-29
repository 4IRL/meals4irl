# meals4irl backend

FastAPI + SQLModel service backing the meals4irl frontend. Data lives in the SQLite file `M4I.db` next to this README (git-ignored; holds real household data — never delete it; see the top-level `README.md` for the backup and schema-change conventions).

## Running

```bash
.venv/bin/uvicorn app:app --reload    # http://localhost:8000
```

The lifespan hook runs `SQLModel.metadata.create_all` and seeds an empty database. `GET /healthz` reports process uptime and database reachability: 200 when every dependency is `"ok"`, 503 with the same body otherwise (a failed database probe reads `"error: database check failed"`; the traceback goes to the server log only).

## Environment

The backend reads two variables, both in `database.py`:

- `SQL_ECHO` — a developer-only switch that echoes every SQL statement. Truthy values are `1`, `true`, `yes`, `on`; anything else is off.
- `M4I_DB_PATH` — the SQLite file the backend opens (`resolve_sqlite_path`). Unset or blank means `backend/M4I.db`; a relative value is made absolute against the current directory. The value is a literal file path: `~` is not expanded and `:memory:` is not special (it becomes a file of that name). The Playwright suite points it at a throwaway file. The migration and rebuild scripts in `scripts/` ignore it and always act on `M4I.db` in the current directory.

Nothing loads a `.env` file today; export them in the shell. `env.example` documents both.

## Data migrations

Schema changes are additive (new tables) or go through a table-rebuild script. When validation tightens on existing columns, a one-off value-normalizing script under `scripts/` brings live rows into line — `scripts/migrate_unit_strings.py` is the first (unit-vocabulary normalization for the enum-typed unit columns). Each script refuses to run without a fresh `M4I.db.bak` produced by the backup procedure in the top-level README, is idempotent, and prints rows affected. Run it after pulling a commit that tightens validation and **before** starting the backend. If a script errors partway, `M4I.db.bak` is the rollback copy — since the migration is idempotent, fix the underlying data issue and re-run rather than restoring from the backup unless the database looks corrupted.

`scripts/rebuild_product_table.py` is the first rebuild script (run it as `.venv/bin/python -m scripts.rebuild_product_table`). It has the same fresh-`M4I.db.bak` gate and runs after pulling the schema-changing commit and **before** starting the backend. It rebuilds inside a single transaction that rolls back on any failure, so a failed run leaves the database unchanged.

`scripts/rebuild_pantryitem_table.py` (F7) runs the same way (`.venv/bin/python -m scripts.rebuild_pantryitem_table`), with the same fresh-`M4I.db.bak` gate, **before** starting the backend. So does `scripts/rebuild_recipe_mealplan_tables.py` (F29, `.venv/bin/python -m scripts.rebuild_recipe_mealplan_tables`); it conforms the existing data to the new schema and prints what it dropped or merged (stray indexes, triggers and columns are dropped; duplicate recipe titles are merged into the lowest id, with their meal plans repointed and the duplicates' own ingredient links and instructions dropped). On a database that predates F18/F7/F29, run them in order, `-m scripts.migrate_unit_strings` → `-m scripts.rebuild_product_table` → `-m scripts.rebuild_pantryitem_table` → `-m scripts.rebuild_recipe_mealplan_tables`, taking a fresh backup before each one that writes: each checks that `M4I.db.bak` is newer than `M4I.db`. Each is a no-op on an already-migrated database.

`scripts/clean_stacked_meal_slots.py` (F36) is a one-time cleanup of planner slots that hold several meals for one person. `-m scripts.clean_stacked_meal_slots` only lists what it would keep (the newest) and delete; `--delete` does it, and refuses without a fresh `M4I.db.bak` that holds every row it deletes. It never deletes from a slot that mixes a leftover with a fresh meal: it lists the slot, to be cleared or picked again in the app. It runs last, after the rebuilds, with the backend stopped.

## Tests

All tests live under `backend/tests/`. Run from the `backend/` directory:

```bash
.venv/bin/pytest                                  # all tests
.venv/bin/pytest tests/test_users_router.py -v    # one file
.venv/bin/pytest -k "missing_id"                  # by keyword
```

Tests use an in-memory SQLite engine per test via `conftest.py`. They do not touch `M4I.db`.

Skipped tests anchor contracts for deferred features — see `tests/test_deferred_features.py` for the inventory (the five DailyNote skips are intentional).
