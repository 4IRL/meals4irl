> **STATUS: Merged `0744eb7` (#30).** Frozen — historical record, do not edit.
> **Outcome:** F18: rebuilt the `product` table to the grocery-v3 catalog shape via the idempotent, backup-gated `scripts/rebuild_product_table.py`, run against the live M4I.db 2026-10-18. That script is the standing template for any existing-table schema change (no Alembic).

# Catalog schema: product table rebuild (F18)

## Summary
F18 is the data child of the F6 split. It relaxes the additive-only schema rule so that existing
tables can change through idempotent, backup-gated table-rebuild scripts. It adds a `store` table
(`name` unique, `color` required `#rrggbb`) and rebuilds `product` with a nullable `ingredient_id`,
a nullable `store_id` (FK `store.id`) and a nullable float `storeOrder`. The Product API models,
the product router's FK 409 message and the frontend `Product` type follow. No store router or UI
is added (F19), and the product form is unchanged (F20). Contract: `plans/META-PLAN.md` § F18.

**Do not start the backend (uvicorn) on this branch until Step 6 has migrated `M4I.db`.** From
Step 3 on, the Product model reads columns the live `product` table lacks, so product reads would
500, and `create_all` would create `store` outside the rebuild. Verification in Steps 2–5 uses
pytest/vitest only (no server start); the tests never touch `M4I.db`.

**Once Step 6 has migrated M4I.db, the product/store DDL and the Product/Store model columns are
frozen for this PR; changing them needs the Rollback plus a re-run of Step 6.** (DD-7; Step 7
re-runs Step 6's live post-check to catch a later drift.)

**Sizing.** 8/14 (surfaces 2, unknowns 1 — first table rebuild in the repo, data 2 — rebuilds a table holding real data, test-infra 1 — hand-written old-DDL fixture, coupling 2 — rewrites invariant 2) → **L**; split check: trigger "L with a 2 in Data" overridden by owner 2026-10-18 (F18 is already the minimal data unit of the F6 split).

## Research Findings
- **Live DB (read-only, 2026-10-18):** `product` has 3 rows, ids `[2, 3, 4]` (gapped, so the copy
  must keep explicit ids). Live `ingredient_id INTEGER` is already nullable, while the model emits
  `NOT NULL`; no live row is NULL. Live `containerUnit` is `VARCHAR NOT NULL` and the model emits
  `VARCHAR(6)` (SQLite ignores the length). `ix_product_barcode` is a separate `CREATE UNIQUE
  INDEX`. The only inbound FK is `pantryitem.product_id` (4 of 7 pantry rows set it, and it has no
  ORM relationship). SQLite is 3.45.1 with `legacy_alter_table=0`, `foreign_key_check` is clean,
  and there is no `store` table.
- **FK errors are anonymous:** SQLite raises `FOREIGN KEY constraint failed` without naming the
  column, so `_integrity_detail` cannot tell `ingredient_id` from `store_id`. The generalized message
  is therefore one combined string, following `routers/pantry.py`'s "Referenced ingredient,
  product, or room does not exist." The ScanModal shows that detail in red when a create 409 is not
  a duplicate barcode, so the wording is user-visible.
- **Patterns:** `Room`/`RecipeKind` give the `XBase → X → XCreate/XPublic/XUpdate` shape (RecipeKind
  has `name: str = Field(unique=True)`, which emits an inline `UNIQUE (name)`). No hex or regex
  validator exists yet, so Store follows `product.py`'s module-level `_normalize_barcode`, attached
  to both Base and Update. Models are registered in `backend/models/__init__.py`.
- **Script/test template:** `scripts/migrate_unit_strings.py` exposes `assert_recent_backup(db_path,
  backup_path)` with injectable paths and has a `__main__` guard. `tests/test_migrate_unit_strings.py`
  imports the script functions (pytest `pythonpath = .`), works under `tmp_path`, and checks
  idempotence by comparing snapshots. F18's test is the first to hand-write an old DDL.
- **Type ripple:** `_ScanModal.tsx`'s `addInstance` copies `product.ingredient_id` into
  `PantryItemCreate.ingredient_id: number`. A nullable Product ingredient breaks `tsc -b` there, and
  `pantryitem.ingredient_id` stays NOT NULL, so `addInstance` needs a guard. `tsc -b` type-checks
  test files, so the new TS fields are optional to keep fixtures valid.

**Open risks / decisions resolved:**
- (a) Idempotence keys on `store_id` and `storeOrder` both present in `PRAGMA table_info(product)`.
  A partial state (only one of them present) aborts with an error, never a guess.
- (b) Never rename the old table. The order is create `product_new` → copy → `DROP TABLE product` →
  `ALTER TABLE product_new RENAME TO product`, with `foreign_keys=OFF` set before `BEGIN`.
- (c) No `storeOrder` index (household scale).
- (d) F18 adds no UI that creates an ingredient-less Product, but the type change forces a choice
  in `addInstance`. It refuses with a message and calls nothing, and the real ingredient-less pantry
  path stays F20's decision (or moot after F7). The scan-create path (`createProductAndInstance`)
  still always resolves an ingredient.
- The script also creates `store` (`CREATE TABLE IF NOT EXISTS`, same DDL as `create_all`), so the
  new `store_id` FK has a parent table even when the script runs before the backend first starts.
- The rebuild DDL is hand-written and frozen in the script (a migration must not follow later
  model edits). Its match with a fresh `create_all` is checked in Step 6 (on a rehearsal copy
  first, then on the live file) and re-checked in Step 7, not by a permanent test, because F7
  changes `product` again.
- The F18 contract's Expected end state says "(template `migrate_unit_strings.py`)". The docs
  honor it by naming both templates: `migrate_unit_strings.py` stays the template for
  value-normalizing scripts and the source of the shared `assert_recent_backup` gate, and
  `rebuild_product_table.py` is the template for table rebuilds.
- The script runs as a module, `cd backend && .venv/bin/python -m scripts.rebuild_product_table`
  (DD-1), because it imports `scripts.migrate_unit_strings`; the file form
  (`python scripts/rebuild_product_table.py`) fails with `ModuleNotFoundError: No module named
  'scripts'`. `main()` checks the rebuild state before the backup gate, so the no-op re-run needs
  no fresh backup (DD-2).

## Steps

**Never start the backend before Step 6 completes.** In Steps 2–5, validate with pytest and
vitest only: do not run uvicorn, `npm run dev`, or any smoke test that starts the backend (the
lifespan's `create_all` would write live `M4I.db`). Orchestrator: give every validation or
smoke-test subagent you spawn before Step 6 completes this same rule. Step executor: put the same
rule in every validation, review and fix subagent prompt you spawn in Steps 2–5.

### 1. Relax the schema rule in the docs
Rewrite every live statement of the additive-only rule so it allows backup-gated table rebuilds,
and correct the false claim that `create_all` adds nullable columns to existing tables.

**To-do:**
- [x] `CLAUDE.md` "The live database" bullet 2 (line 38): replace with: there is no Alembic, and the
  lifespan's `SQLModel.metadata.create_all` only creates missing tables, never altering an existing
  one (it does not add columns). Schema changes are therefore either **additive** (new tables) or
  change an existing table only through an idempotent, reviewed **table-rebuild script** in
  `backend/scripts/` that refuses to change the database without a fresh `M4I.db.bak` and runs before the backend
  starts. Name both templates: the rebuild template is `rebuild_product_table.py` (run as
  `cd backend && .venv/bin/python -m scripts.rebuild_product_table`), and `migrate_unit_strings.py`
  stays the template for value-normalizing scripts and supplies the shared backup gate. Bullet 3
  (value-normalizing scripts, `migrate_unit_strings.py` template) stays.
- [x] `README.md` line 99: keep as is (it is accurate). Retitle the heading at line 123 to
  `### Schema changes: additive, or reviewed table rebuilds (delete-and-reseed is retired)`. Replace
  the bullet at line 127 with: **additive**, meaning new tables, which `create_all` creates on the
  next start (it never adds columns to an existing table). Add a bullet: **table-rebuild scripts**
  for any change to an existing table (new or loosened columns, new FKs). Each is idempotent and
  backup-gated, and it runs as a module, `cd backend && .venv/bin/python -m scripts.<script>`, after
  the Backups procedure and before the backend starts. `scripts/rebuild_product_table.py` (F18) is
  the first and the template for later rebuilds; `scripts/migrate_unit_strings.py` stays the
  template for value-normalizing migrations. Keep the value-normalizing bullet (line 128). Leave the
  historical section (lines 134–140) untouched.
- [x] `backend/README.md` line 3: change "additive-only schema conventions" to "schema-change
  conventions". In "## Data migrations" (line 19): replace "Schema changes are additive-only." with
  "Schema changes are additive (new tables) or go through a table-rebuild script." Add one sentence
  naming `scripts/rebuild_product_table.py` as the first rebuild script (run it as
  `.venv/bin/python -m scripts.rebuild_product_table`): it rebuilds inside a single transaction that
  rolls back on any failure, so a failed run leaves the database unchanged. Keep the rest.
- [x] `plans/ROADMAP.md` lines 87–90: rewrite the principle as "**The live database is
  irreplaceable; schema changes are additive or backup-gated rebuilds.** Never delete or reseed it.
  Add tables freely, and change an existing table only through an idempotent, reviewed
  table-rebuild script (after a backup), plus idempotent value-normalizing migrations where
  validation tightens. *Why:* …" (keep the existing *Why* sentence). Leave the Phase 3 bullet at
  lines 120–122 unchanged.
- [x] `plans/META-PLAN.md` Standing invariant 2 (lines 250–252): rewrite as "**Schema changes are
  additive** (new tables, which `create_all` creates; it never alters an existing table) **or go
  through an idempotent, reviewed table-rebuild script** in `backend/scripts/` that refuses to change the database
  without a fresh `M4I.db.bak` and runs before the backend starts (rebuild template
  `rebuild_product_table.py`), plus idempotent value-normalizing data migrations wherever
  validation tightens (template `migrate_unit_strings.py`) (pre-F-ID, #11; relaxed by F18)." In
  the F18 section, replace the `**Sizing.** unscored …` line with this plan's Sizing line,
  verbatim, and make Effort follow its band: in F18's section title change `Effort M` to
  `Effort L`; in the Backlog summary, F18's row Effort cell `M` becomes `L`; and the
  `**Effort tally (remaining).** 30 pts` becomes `31 pts` (M=2 → L=3; re-sum the Backlog table's
  Effort column to confirm). Leave F18's Expected end state text as is: naming both templates
  honors its "(template `migrate_unit_strings.py`)".
- [x] Verify, from the repo root (each gate's pass is stated; any other result means an edit was
  missed, so fix it and re-run):
  - `grep -n -i "additive-only" CLAUDE.md README.md backend/README.md plans/ROADMAP.md | grep -v
    "additive-only principle to allow backup-gated table rebuilds"` prints nothing (exit 1 is the
    pass). The one allowed hit is the kept ROADMAP Phase 3 bullet's line.
  - `grep -n "nullable columns" CLAUDE.md README.md backend/README.md plans/ROADMAP.md` prints
    nothing (exit 1 is the pass).
  - `grep -n "nullable columns that" plans/META-PLAN.md` prints nothing (exit 1 is the pass): the
    old invariant 2 text is gone.
  - The new text is present (whitespace-insensitive, so hard wraps don't matter); this prints
    `Step 1 doc text: all present` and exits 0. Run it with the 4-space list indent removed (the
    closing `EOF` must start at column 0; run indented, the heredoc never closes and Python raises
    `IndentationError`):
    ```sh
    python3 - <<'EOF'
    import re, sys
    need = {
        "CLAUDE.md": ["**table-rebuild script**", "rebuild_product_table.py", "python -m scripts.rebuild_product_table"],
        "README.md": ["### Schema changes: additive, or reviewed table rebuilds", "**table-rebuild scripts**", "scripts/rebuild_product_table.py"],
        "backend/README.md": ["schema-change conventions", "scripts/rebuild_product_table.py"],
        "plans/ROADMAP.md": ["schema changes are additive or backup-gated rebuilds", "table-rebuild script"],
        "plans/META-PLAN.md": ["or go through an idempotent, reviewed table-rebuild script", "rebuild_product_table.py", "**Sizing.** 8/14", "→ **L**; split check: trigger", "Effort L · ★FOCUS", "**[FOCUS]** | L |", "**Effort tally (remaining).** 31 pts"],
    }
    missing = [f"{path}: {text}" for path, texts in need.items() for text in texts
               if text not in re.sub(r"\s+", " ", open(path).read())]
    print("\n".join(missing) or "Step 1 doc text: all present")
    sys.exit(1 if missing else 0)
    EOF
    ```

### 2. Store model (TDD)
Add the `store` table in the house model pattern, with hex-color validation and no router.
Validate with tests only: do not run uvicorn, `npm run dev` or any smoke test that starts the
backend (see the note above Step 1). Put this rule in every validation, review and fix subagent
prompt you spawn for this step.

**To-do:**
- [x] **Red:** create `backend/tests/test_store_model.py`, following `test_meal_plan_date_parser.py`
  (`model_validate` inside `pytest.raises(ValidationError)`, then assert on `errors()` `loc`/`msg`):
  - `StoreCreate.model_validate({"name": "Costco", "color": "#2e7d32"})` succeeds, and uppercase
    `"#2E7D32"` is accepted.
  - Each of `"2e7d32"`, `"#2e7d3"`, `"#2e7d32ff"`, `"#ggg000"`, `"red"` and `""` raises with
    `loc == ("color",)`. A missing `color` raises, and a missing `name` raises.
  - `StoreUpdate.model_validate({})` succeeds with nothing set. `{"color": "#abc"}` raises. Explicit
    `{"name": None}` and `{"color": None}` raise with `"name cannot be null"` and
    `"color cannot be null"`.
  - DB level, using the `session` fixture: add `Store(name="Costco", color="#2e7d32")`, commit, and
    check that `session.get(Store, store.id)` round-trips. Then adding a second
    `Store(name="Costco", color="#000000")` raises `IntegrityError` on commit (inline
    `UNIQUE (name)`). Call `session.rollback()` right after the `pytest.raises` block, before any
    further session read (otherwise the next read raises `PendingRollbackError`).
  - Run `cd backend && .venv/bin/pytest tests/test_store_model.py` and confirm it fails on import.
- [x] **Green:** create `backend/models/store.py`:
  ```python
  import re

  from pydantic import ValidationInfo, field_validator
  from sqlmodel import Field, SQLModel

  HEX_COLOR_PATTERN = re.compile(r"^#[0-9a-fA-F]{6}$")

  def _validate_hex_color(raw_value: object) -> object:
      # None passes through so StoreUpdate's reject-null validator owns that message.
      if raw_value is None or (isinstance(raw_value, str) and HEX_COLOR_PATTERN.fullmatch(raw_value)):
          return raw_value
      raise ValueError("color must be a #rrggbb hex code")

  class StoreBase(SQLModel):
      """A shop the household buys from; Products point at it via `product.store_id`."""
      name: str = Field(unique=True)
      color: str  # "#rrggbb", e.g. "#2e7d32"
      validate_color = field_validator("color", mode="after")(_validate_hex_color)

  class Store(StoreBase, table=True):
      id: int | None = Field(default=None, primary_key=True)

  class StoreCreate(StoreBase):
      pass

  class StorePublic(StoreBase):
      id: int

  class StoreUpdate(SQLModel):
      name: str | None = None
      color: str | None = None
      validate_color = field_validator("color", mode="after")(_validate_hex_color)

      @field_validator("name", "color", mode="before")
      @classmethod
      def reject_null_for_required_field(cls, raw_value: object, info: ValidationInfo) -> object:
          ...  # same body as ProductUpdate's
  ```
  (`mode="after"` runs the hex check after `str` coercion. On `StoreUpdate` the `before` reject-null
  check fires first for an explicit null.) Lay the file out like `room.py`: two blank lines between
  top-level definitions (the snippet compresses them to one), each class body on its own line, and
  the reject-null validator typed exactly as ProductUpdate's. Add a one-line comment above
  `class Store` explaining why there is no router yet: "F19".
- [x] In `backend/models/__init__.py`, add `from . import store  # noqa: F401` before
  `from . import product` (parent before child, like `room`), and add `from .store import Store`
  to the re-export block directly after `from .room import Room` (the block is not alphabetical).
- [x] Run `cd backend && .venv/bin/pytest tests/test_store_model.py` (green), then the full
  `.venv/bin/pytest` (all pass, 5 skipped).
  - ✅ 2026-10-18: Red failed on import (`No module named 'models.store'`); green 15 passed; full
    suite 326 passed, 5 skipped. Review: one minor finding (typed the `session` fixture) fixed.

### 3. Product model, router message and router tests (TDD)
Make `ingredient_id` nullable, add `store_id`/`storeOrder`, and generalize the FK 409.
Validate with tests only: do not run uvicorn, `npm run dev` or any smoke test that starts the
backend (see the note above Step 1). Put this rule in every validation, review and fix subagent
prompt you spawn for this step.

**To-do:**
- [x] **Red**, in `backend/tests/test_products_router.py` (data via HTTP only; a store is seeded
  through the `session` fixture, because no store router exists yet. Add a `_seed_store(session)`
  helper that adds and commits `Store(name="Costco", color="#2e7d32")` and returns its id. The
  `client` fixture shares that session. Add `from models.store import Store` at the top of the file
  (it has no imports today), and give each test that calls `_seed_store` both fixtures,
  `def test_…(client, session):`):
  - Rename `test_put_product_explicit_null_ingredient_id_returns_422` to
    `test_put_product_explicit_null_ingredient_id_clears_it`. It now expects 200 and
    `response.json()["ingredient_id"] is None`.
  - `test_post_product_without_ingredient_id_creates`: POST `{"name": "Paper towels"}` returns 200
    with `ingredient_id`, `store_id` and `storeOrder` all `None`.
  - `test_get_product_by_id_returns_full_shape` (line 97): add `"store_id": None, "storeOrder": None`
    to the expected dict.
  - `test_post_product_with_store_round_trips`: `sid = _seed_store(session)`, then POST
    `{"name": "Paper towels", "store_id": sid, "storeOrder": 2.5}` (no ingredient, so no
    `_seed_ingredient` is needed), then GET `/product/{id}` (the id from the POST response) returns
    `store_id == sid` and `storeOrder == 2.5`.
  - `test_put_product_sets_and_clears_store`: `sid = _seed_store(session)`, create the product with
    POST `{"name": "Paper towels"}` and take its id, then PUT `{"store_id": sid, "storeOrder": 1.0}`
    returns them, and PUT `{"store_id": None, "storeOrder": None}` returns 200 with both `None`.
  - `test_post_product_orphan_store_id_returns_409` (POST `{"name": "Paper towels", "store_id": 999}`,
    with no `ingredient_id`, so only the store FK can fail) and
    `test_put_product_orphan_store_id_returns_409` (create the product with POST
    `{"name": "Paper towels"}`, then PUT `{"store_id": 999}` to its id) both expect
    `{"detail": "Referenced ingredient or store does not exist."}`. Do not build these from
    `_full_product_payload()`: its `ingredient_id: 1` is an orphan too, so the test would pass on
    the ingredient FK alone.
  - Update `test_post_product_orphan_ingredient_id_returns_409` (line 70) and
    `test_put_product_orphan_ingredient_id_returns_409` (line 170) to the same new detail string.
  - Run `cd backend && .venv/bin/pytest tests/test_products_router.py` and confirm the new and
    changed tests fail.
- [x] **Green**, in `backend/models/product.py`:
  - In `ProductBase`, `ingredient_id: int | None = Field(default=None, foreign_key="ingredient.id")`,
    then, declared after it so the DDL column order is `…, ingredient_id, store_id, storeOrder, id`
    (the order the rebuild script freezes):
    `store_id: int | None = Field(default=None, foreign_key="store.id")` and
    `storeOrder: float | None = None` with the comment "# Position within its store's aisle order;
    null sorts to the top. Meaningful only within `store_id`."
  - Rewrite the docstring paragraph "`ingredient_id` is required …" to say: `ingredient_id` is
    optional (non-food items such as paper towels have none), and `store_id`/`storeOrder` place
    the product in a store's shopping order.
  - In `Product`, `ingredient: Optional["Ingredient"] = Relationship()` (keep the flush-order comment)
    and `store: Optional["Store"] = Relationship()` with the same flush-order comment. Add
    `from .store import Store` under `TYPE_CHECKING`, and extend the existing typing import to
    `from typing import TYPE_CHECKING, Optional, get_args`. Use `Optional[...]`: the
    `"Ingredient | None"` string form fails SQLAlchemy's name resolution.
  - In `ProductUpdate`, add `store_id: int | None = None` and `storeOrder: float | None = None`.
    Remove `"ingredient_id"` from the `reject_null_for_required_field` field list, leaving `"name",
    "containerSize", "containerUnit"`.
- [x] In `backend/routers/products.py` `_integrity_detail`, return
  `"Referenced ingredient or store does not exist."`. Update its comment: an orphan `ingredient_id`
  or `store_id` (FK; SQLite's message does not say which) or a duplicate barcode (UNIQUE).
- [x] Check that `backend/app.py`'s seeders (`instantiate_db_products` uses `ingredient=matches[0]`)
  need no change. `tests/test_deferred_features.py` exercises the real seed chain.
- [x] Run `cd backend && .venv/bin/pytest` (all pass, 5 skipped).
  - ✅ 2026-10-18: Red: 9 new/changed tests failed; green: full suite 331 passed, 5 skipped.
    Seeders needed no change. Review: one major finding (a non-finite `storeOrder` would commit
    and then 500 every `GET /products/`) fixed with a `_reject_non_finite` validator on
    `ProductBase`/`ProductUpdate` (sqlmodel 0.0.14's `Field` has no `allow_inf_nan`) plus
    parametrized POST/PUT 422 tests. To make that 422 serializable, `app.py` gained a
    `RequestValidationError` handler that stringifies non-finite `input` echoes (app-wide; it
    previously made any NaN/Infinity body a 500). Final: 337 passed, 5 skipped. Pre-existing,
    not fixed: `containerSize` (`gt=0`) still accepts `+inf`.

### 4. Frontend Product type and the `addInstance` guard (TDD)
Mirror the backend contract in TS and keep `tsc -b` green where `addInstance` relied on a required
ingredient. Validate with tests only: do not run uvicorn, `npm run dev` or any smoke test that
starts the backend (see the note above Step 1). Put this rule in every validation, review and fix
subagent prompt you spawn for this step.

**To-do:**
- [x] **Red**, in `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx`: add a case
  next to the existing add-instance tests (around line 452). The scanned product resolves to
  `{ ...ragu, ingredient_id: null }`. Submitting "add another" must not call
  `mockedPantry.createPantryItem` (use the file's existing pantry mock name), and must show the
  text "This product has no ingredient linked, so it can't be added to the pantry yet." Run
  `npx vitest run frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx` and confirm it
  fails. It may also fail typecheck until the type changes, which is expected.
- [x] **Green**, in `frontend/types/MealPlanTypes.ts`:
  - `ProductBase`: `ingredient_id?: number | null;` with the comment "// null for non-food products
    (no ingredient link)", plus `store_id?: number | null; // FK store.id` and
    `storeOrder?: number | null; // position within its store; null sorts to the top`.
  - Rewrite the comment at lines 142–143 to say that `ingredient_id` is optional on the wire. The
    ProductCreateForm still requires one today, and that changes in F20.
  - `ProductUpdate`: `ingredient_id?: number | null;`, `store_id?: number | null;`,
    `storeOrder?: number | null;`. Rewrite the comment at lines 163–165 so that only
    `name/containerSize/containerUnit` "may be omitted but never null", and extend the list of
    fields an explicit null clears to barcode/format/brand/description/ingredient_id/store_id/storeOrder.
- [x] In `frontend/components/Pantry/ScanModal/_ScanModal.tsx` `addInstance` (line 218), after
  `if (!product) return false;`, add:
  ```ts
  // PantryItem.ingredient_id is NOT NULL; an ingredient-less Product can't stock the pantry
  // until F20/F7 decide that path.
  if (product.ingredient_id == null) {
      setApiError("This product has no ingredient linked, so it can't be added to the pantry yet.");
      return false;
  }
  ```
  so the later `ingredient_id: product.ingredient_id` narrows to `number`.
- [x] Run `npm run typecheck`, `npm run lint`, then `npm run test` (all green).
  - ✅ 2026-10-18: Red: the new ingredient-less add-another test failed (26 passed, 1 failed);
    green: typecheck and lint clean, vitest 243 passed (30 files), pytest 337 passed, 5 skipped.
    Review: 3/3 PASS, no fixes. Nothing else in `frontend/` reads `Product.ingredient_id`.

### 5. Product table-rebuild script (TDD)
Write the first table-rebuild script, tested against a hand-built copy of the old DDL.
Validate with tests only: do not run uvicorn, `npm run dev` or any smoke test that starts the
backend (see the note above Step 1). Put this rule in every validation, review and fix subagent
prompt you spawn for this step.

**To-do:**
- [x] **Red:** create `backend/tests/test_rebuild_product_table.py`. Module constants hold the
  **old** DDL verbatim, matching the live DB:
  ```python
  OLD_SCHEMA = [
      "CREATE TABLE ingredient (name VARCHAR NOT NULL, qualifiers JSON, density FLOAT, \"massUnit\" VARCHAR, \"volumeUnit\" VARCHAR, id INTEGER NOT NULL, PRIMARY KEY (id))",
      "CREATE TABLE room (name VARCHAR NOT NULL, parent_id INTEGER, id INTEGER NOT NULL, PRIMARY KEY (id), FOREIGN KEY(parent_id) REFERENCES room (id))",
      "CREATE TABLE product (\n\tbarcode VARCHAR, \n\tformat VARCHAR, \n\tname VARCHAR NOT NULL, \n\tbrand VARCHAR, \n\tdescription VARCHAR, \n\t\"containerSize\" FLOAT NOT NULL, \n\t\"containerUnit\" VARCHAR NOT NULL, \n\tingredient_id INTEGER, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(ingredient_id) REFERENCES ingredient (id)\n)",
      "CREATE UNIQUE INDEX ix_product_barcode ON product (barcode)",
      "CREATE TABLE pantryitem (\n\tqty FLOAT NOT NULL, \n\t\"containerSize\" FLOAT NOT NULL, \n\t\"containerUnit\" VARCHAR NOT NULL, \n\tbrand VARCHAR, \n\tstore VARCHAR, \n\t\"expiryDate\" DATE, \n\tlisted BOOLEAN NOT NULL, \n\tingredient_id INTEGER NOT NULL, \n\tproduct_id INTEGER, \n\troom_id INTEGER, \n\tid INTEGER NOT NULL, \n\t\"lastStocked\" DATE NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(ingredient_id) REFERENCES ingredient (id), \n\tFOREIGN KEY(product_id) REFERENCES product (id), \n\tFOREIGN KEY(room_id) REFERENCES room (id)\n)",
  ]
  # product and pantryitem are the live DDL verbatim (read 2026-10-18); ingredient and room only
  # need to be FK-compatible parents, since the rebuild never touches them.
  ```
  A `legacy_db(tmp_path)` fixture uses `closing(sqlite3.connect(path))` to execute `OLD_SCHEMA`.
  It inserts ingredients 1–2, room 1, products with ids **2, 4, 7** (gapped; one with barcode
  `"036200002506"`, one with a NULL barcode), and pantryitems with `product_id` 4 and NULL. It
  commits and returns the path string. Tests:
  - `test_rebuild_adds_store_columns_and_nullable_ingredient`: `rebuild_product_table(path)`
    returns `True`. `PRAGMA table_info(product)` names, in order, `barcode, format, name, brand,
    description, containerSize, containerUnit, ingredient_id, store_id, storeOrder, id`, with
    `ingredient_id`, `store_id` and `storeOrder` nullable and `storeOrder` typed `FLOAT`.
    `PRAGMA foreign_key_list(product)` has `ingredient_id → ingredient.id` and
    `store_id → store.id`.
  - `test_rebuild_preserves_rows_and_ids`: `SELECT * … ORDER BY id` returns ids `[2, 4, 7]` with
    every old column value equal to the pre-rebuild snapshot, and new columns NULL.
  - `test_rebuild_recreates_barcode_unique_index`: `PRAGMA index_list(product)` contains
    `ix_product_barcode` with `unique == 1`, and inserting a duplicate barcode raises
    `sqlite3.IntegrityError`.
  - `test_rebuild_keeps_pantryitem_fk_pointing_at_product`: `PRAGMA foreign_key_list(pantryitem)`
    still lists `table == "product"` for `product_id`. `sqlite_master` has no `product_new`.
    `PRAGMA foreign_key_check` is empty.
  - `test_rebuild_creates_store_table`: `sqlite_master` has `store`, and its columns are
    `name, color, id`. Inserting a second `store` row named `"Costco"` raises
    `sqlite3.IntegrityError` (the inline `UNIQUE (name)`).
  - `test_rebuild_frozen_indexes`: after the rebuild,
    `sorted((r[1], r[2], r[3]) for r in conn.execute(f"pragma index_list({t})"))` is
    `[("ix_product_barcode", 1, "c")]` for `product` and `[("sqlite_autoindex_store_1", 1, "u")]`
    for `store`, and `select sql from sqlite_master where type = 'index' and tbl_name = 'product'
    and sql is not null` returns only `"CREATE UNIQUE INDEX ix_product_barcode ON product (barcode)"`.
    These are the frozen values, equal today to `create_all`'s; the live comparison with
    `create_all` stays in Step 6's Post-check script, not in a permanent test (see Research
    Findings: F7 changes `product` again).
  - `test_rebuild_tolerates_existing_store_table`: on `legacy_db`, first execute
    `CREATE TABLE store (name VARCHAR NOT NULL, color VARCHAR NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (id), UNIQUE (name))`
    (what `create_all` makes if the backend started early) and insert
    `(name, color, id) = ("Costco", "#2e7d32", 1)`. `rebuild_product_table(path)` returns `True`,
    the store row survives, and `PRAGMA foreign_key_check` is empty.
  - `test_rebuild_second_run_is_noop`: the second call returns `False`, and a snapshot of
    `sqlite_master` SQL plus all product rows is unchanged.
  - `test_rebuild_aborts_and_rolls_back_on_fk_violation`: insert a pantryitem with `product_id 99`
    (orphan) with FKs off. `rebuild_product_table` raises `RuntimeError` matching
    `"foreign_key_check"`, and afterwards `PRAGMA table_info(product)` has no `store_id`, the old
    product DDL is intact, and `product_new` is absent.
  - `test_rebuild_refuses_partial_state`: add only `store_id` via `ALTER TABLE product ADD COLUMN
    store_id INTEGER`. The call raises `RuntimeError` matching `"partial"`.
  - `test_rebuild_raises_when_product_table_missing`: on a DB holding only `CREATE TABLE t (x)`,
    `rebuild_product_table(path)` raises `RuntimeError` matching `"no product table"`, and
    `product_rebuild_state(path)` raises the same.
  - `test_product_rebuild_state`: returns `"legacy"` on the fixture, `"rebuilt"` after a rebuild,
    and `"partial"` after only `ALTER TABLE product ADD COLUMN store_id INTEGER`.
  - `main()` tests, each with `monkeypatch.chdir(d)` on a directory `d` under `tmp_path` holding a
    copy of the legacy DB as `d/"M4I.db"`:
    - `test_main_exits_without_backup`: no `M4I.db.bak`; `main()` raises `SystemExit` matching
      `r"M4I\.db\.bak not found"` (the text of `assert_recent_backup`'s missing-backup exit), and
      the DB is still `"legacy"`. The gate itself is already covered by
      `test_migrate_unit_strings.py`.
    - `test_main_exits_without_db`: an empty directory; `main()` raises `SystemExit` matching
      `r"M4I\.db not found"`, and no `M4I.db` file is created.
    - `test_main_noop_when_already_rebuilt_needs_no_backup`: call `rebuild_product_table` on
      `d/"M4I.db"` first, with no `M4I.db.bak` present; `main()` returns normally (no
      `SystemExit`), `capsys` output contains `"already rebuilt"`, and `M4I.db.bak` still does not
      exist (DD-2).
  - `test_script_runs_as_module_cli` (DD-1): in `d`, create a fresh `M4I.db.bak` from `d/"M4I.db"`
    with the `sqlite3` backup API (after the copy, so it is newer). Run
    `subprocess.run([sys.executable, "-m", "scripts.rebuild_product_table"], cwd=d,
    env={**os.environ, "PYTHONPATH": str(BACKEND_DIR)}, capture_output=True, text=True)` with
    `BACKEND_DIR = Path(__file__).resolve().parents[1]`. Assert `returncode == 0`,
    `"product: rebuilt (3 rows copied)"` in stdout and `"ModuleNotFoundError"` not in stderr; a
    second identical run exits 0 with `"already rebuilt"` in stdout. (`cwd` must be `d` because
    `main()` uses the cwd-relative `"M4I.db"`; `PYTHONPATH` is what lets `-m` find the `scripts`
    package from there. Without it, `-m` fails with `No module named 'scripts'`.)
  - Run `cd backend && .venv/bin/pytest tests/test_rebuild_product_table.py` and confirm it fails on
    import.
- [x] **Green:** create `backend/scripts/rebuild_product_table.py`, modeled on
  `migrate_unit_strings.py`:
  - Module docstring with the operator checklist: (1) back up per README "Backups" (enforced);
    (2) run from `backend/` as a module, `.venv/bin/python -m scripts.rebuild_product_table`,
    **before** starting the backend (the file form `python scripts/rebuild_product_table.py` fails
    on the `scripts.` import); (3) it is idempotent: a re-run on a rebuilt DB prints "already
    rebuilt" and needs no fresh backup. Explain why the old table is never renamed first (with
    `legacy_alter_table=0`, renaming `product` would rewrite `pantryitem`'s FK to the renamed
    table). Include, verbatim (DD-7): "Once Step 6 has migrated M4I.db, the product/store DDL and
    the Product/Store model columns are frozen for this PR; changing them needs the Rollback plus a
    re-run of Step 6."
  - `from scripts.migrate_unit_strings import assert_recent_backup` (reuse, don't copy).
  - Frozen DDL constants: `STORE_DDL = 'CREATE TABLE IF NOT EXISTS store (\n\tname VARCHAR NOT NULL,
    \n\tcolor VARCHAR NOT NULL, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tUNIQUE (name)\n)'`
    (match the exact text `create_all` emits; take it from
    `CreateTable(Store.__table__).compile(dialect=sqlite.dialect())` once while writing, then
    freeze it). `PRODUCT_NEW_DDL` uses the column order above:
    `"containerUnit" VARCHAR(6) NOT NULL`, `ingredient_id INTEGER`, `store_id INTEGER`,
    `"storeOrder" FLOAT`, `id INTEGER NOT NULL`, `PRIMARY KEY (id)`,
    `FOREIGN KEY(ingredient_id) REFERENCES ingredient (id)`,
    `FOREIGN KEY(store_id) REFERENCES store (id)`. Also
    `BARCODE_INDEX_DDL = "CREATE UNIQUE INDEX ix_product_barcode ON product (barcode)"` and
    `COPIED_COLUMNS = ("barcode", "format", "name", "brand", "description", "containerSize",
    "containerUnit", "ingredient_id", "id")`.
  - `product_rebuild_state(db_path: str) -> Literal["legacy", "rebuilt", "partial"]` (import
    `Literal` from `typing`): open the file read-only
    (`closing(sqlite3.connect(f"file:{quote(os.path.abspath(db_path))}?mode=ro", uri=True))`, the
    same form `assert_recent_backup` uses, so it never creates a file) and read the column names
    from `PRAGMA table_info(product)`. No columns → raise
    `RuntimeError(f"{db_path} has no product table; nothing to rebuild")`. Both `store_id` and
    `storeOrder` present → `"rebuilt"`; exactly one → `"partial"`; neither → `"legacy"`.
  - `rebuild_product_table(db_path: str) -> bool`:
    1. `state = product_rebuild_state(db_path)`. If `"rebuilt"`, print
       `"product: already rebuilt, nothing to do"` and return `False`. If `"partial"`, raise
       `RuntimeError("product is in a partial state (only one of store_id/storeOrder); restore M4I.db.bak")`.
    2. `conn = sqlite3.connect(db_path, isolation_level=None)` (autocommit, so the PRAGMA lands
       outside a transaction).
    3. `PRAGMA foreign_keys = OFF`, then assert it reads back `0`.
    4. `BEGIN IMMEDIATE`, then first `old_count = conn.execute("SELECT count(*) FROM
       product").fetchone()[0]`, then in order: `STORE_DDL`, `PRODUCT_NEW_DDL`,
       `INSERT INTO product_new (<COPIED_COLUMNS quoted>) SELECT <same> FROM product`,
       `DROP TABLE product`, `ALTER TABLE product_new RENAME TO product`, `BARCODE_INDEX_DDL`.
    5. `violations = conn.execute("PRAGMA foreign_key_check").fetchall()`. If any, raise
       `RuntimeError(f"foreign_key_check failed after rebuild: {violations}; rolled back")` (the
       `finally` rolls back). Then if `SELECT count(*) FROM product` differs from `old_count`, raise
       `RuntimeError(f"product row count changed {old_count} -> {new_count}; rolled back")`.
    6. `COMMIT`, print `f"product: rebuilt ({new_count} rows copied)"`, return `True`.
    7. `finally`: `ROLLBACK` if `conn.in_transaction`, then `conn.close()`. (`foreign_keys` is
       per-connection, so closing it is the re-enable; the backend's own connections always set it
       ON in `database.enable_sqlite_foreign_keys`.)
  - `main()`, in this order (DD-2), every check before the first write:
    1. If `not os.path.exists("M4I.db")`, `sys.exit` with "M4I.db not found in the current
       directory. Run from backend/ as .venv/bin/python -m scripts.rebuild_product_table." (it must
       start with `M4I.db not found`, which the test matches). This own check runs
       first because the state read below needs the file, and it names this script, whereas
       `assert_recent_backup`'s missing-DB message names `migrate_unit_strings.py`. Its
       missing-backup, stale-backup and unreadable-backup messages name no script, so the reused
       gate needs no change.
    2. `if product_rebuild_state("M4I.db") == "rebuilt":` print
       `"product: already rebuilt, nothing to do"` and return, without the backup gate (a no-op
       writes nothing, so it needs no backup).
    3. `assert_recent_backup()`.
    4. `rebuild_product_table("M4I.db")` (it re-reads the state and raises on `"partial"`).
    Guard with `if __name__ == "__main__": main()`.
- [x] Run `cd backend && .venv/bin/pytest tests/test_rebuild_product_table.py`, then the full suite.
  Then refactor (shared snapshot helper in the test file, no duplication) and re-run.
  - ✅ 2026-10-18: Red failed on import (`No module named 'scripts.rebuild_product_table'`);
    green 16 passed, full suite 353 passed, 5 skipped. A one-off scratch check (synthetic
    OLD_SCHEMA DB, no household data) matched the rebuilt product/store/pantryitem schema to a
    fresh `create_all`. Review: correctness PASS; quality and security raised minor findings, all
    fixed: test-helper dedup (`ADD_ONLY_STORE_ID`, no `_connect` wrapper), a pre-copy guard that
    rolls back if `product` has columns other than `COPIED_COLUMNS` or any index/trigger other
    than `ix_product_barcode` (2 new tests), and a `finally` whose failing ROLLBACK can't mask the
    original error. Final: 18 passed; full suite 355 passed, 5 skipped. Note for Step 6:
    `foreign_key_check` is database-wide, so any pre-existing orphan in any table aborts the rebuild.

### 6. Back up and migrate the live database
Rehearse the rebuild on a copy, then run it on the real `backend/M4I.db` before the backend ever
starts on this branch (invariant 3), and record the result here.

Every command in this step runs from `backend/` (start each Bash call with `cd backend && ` from
the repo root). Fenced blocks inside the boxes are indented for the list: run them with that
2-space indent removed (the multi-line `-c` comparison raises `IndentationError` otherwise).
Reads open the file read-only (`mode=ro`) and print ids and counts only, never row
contents. Never delete `M4I.db`, and never write it except through the live-rebuild box (and the
`## Rollback` section, only on the owner's instruction). Every stop below uses the UNRESOLVED form
of the gate box: leave the box unticked, write the `UNRESOLVED — requires user decision/action: …`
line (with the evidence) directly under it, end your final report with that same line, and stop.
On a later run where the box passes, delete its marker line before ticking it.

**State read** (the resume key; each box below that writes anything runs it first):
```sh
.venv/bin/python -c 'import sqlite3; c=sqlite3.connect("file:M4I.db?mode=ro", uri=True); cols={r[1] for r in c.execute("pragma table_info(product)")}; print("rebuilt" if {"store_id","storeOrder"}<=cols else "partial" if cols&{"store_id","storeOrder"} else "legacy" if cols else "no product table")'
```
It prints `legacy` (not yet migrated), `rebuilt`, `partial` or `no product table`. **Resume
guard**, in the boxes marked with it: run the State read; on `rebuilt`, tick the box as
`N/A — live product already rebuilt (<YYYY-MM-DD>)` and go to the next box, because the live
rebuild already ran and re-running the box would overwrite the pre-migration backup; on `partial`,
`no product table` or an error, stop with the UNRESOLVED form, quoting the output; on `legacy`, do
the box.

**Post-check run** (every box that runs the **Post-check script**, in Step 6 and Step 7, does it
this way; `<target>` is the DB being checked). Never run an earlier copy of the script: write it
fresh from this plan's text each time, in a private directory. First run
`mktemp -d "${TMPDIR:?}/f18-postcheck.XXXXXX"` and note the path it prints (`<P>` below). Write the
**Post-check script** verbatim to `<P>/f18_postcheck.py`, run
`PYTHONPATH=. .venv/bin/python <P>/f18_postcheck.py <target> M4I.db.pre-f18-migration` from
`backend/`, then `rm -rf -- <P>`. It must print `post-checks: all pass` and exit 0.

**To-do:**
- [x] **Gate: the backend is stopped (owner confirmation).** The Bash sandbox cannot see host
  processes, so this gate is the owner's word, not a probe. If the line
  `Owner confirmed backend stopped: <date>` is not directly under this box, leave the box unticked,
  write directly under it
  `UNRESOLVED — requires user decision/action: confirm the backend (uvicorn) is stopped and won't be started until Step 6 completes`,
  end your final report with that same line, and stop. This always happens on the first run.
  Orchestrator: when the owner confirms, replace that marker line under this box with
  `Owner confirmed backend stopped: <YYYY-MM-DD>`, then resume the plan. On a run where the
  confirmation line is present: delete the marker line if it is still there, keep the
  confirmation line, run `ls M4I.db-journal M4I.db-wal 2>/dev/null || true` (it must print
  nothing; a listed file means a writer was active, so stop with the UNRESOLVED form naming it),
  and tick the box. Never start or kill a process.
  Owner confirmed backend stopped: 2026-10-18
  - ✅ 2026-10-18: journal/WAL check printed nothing.
- [x] **State check.** Run the State read. `legacy`: tick and continue. `rebuilt`: tick, and tick
  the preserve, backup, snapshot, rehearsal and live-rebuild boxes as
  `N/A — live product already rebuilt (<YYYY-MM-DD>)`, then continue at the live post-check box.
  Anything else: stop with the UNRESOLVED form, quoting the output.
  - ✅ 2026-10-18: State read printed `legacy`.
- [x] **Preserve any existing backup** (Resume guard). Run:
  ```sh
  .venv/bin/python -c "import os; src, dst = 'M4I.db.bak', 'M4I.db.bak.pre-f18-2026-10-18'; print(dst + ' already exists; left as is' if os.path.exists(dst) else (os.rename(src, dst) or 'preserved ' + src + ' as ' + dst) if os.path.exists(src) else 'no prior ' + src + '; nothing to preserve')"
  ```
  It never overwrites `M4I.db.bak.pre-f18-2026-10-18`: if that file exists it changes nothing
  (also on a resume after the fresh backup below). Record which line it printed.
  - ✅ 2026-10-18: State read `legacy`; printed `preserved M4I.db.bak as M4I.db.bak.pre-f18-2026-10-18`.
- [x] **Fresh online backup, then verify it against the live file** (Resume guard). Run
  `.venv/bin/python -c "import sqlite3; s=sqlite3.connect('M4I.db'); d=sqlite3.connect('M4I.db.bak'); s.backup(d); d.close(); s.close()"`,
  then the read-only **comparison one-liner** (its argument is the copy to compare with live):
  ```sh
  .venv/bin/python -c "
  import sqlite3, sys
  def facts(path):
      c = sqlite3.connect('file:' + path + '?mode=ro', uri=True)
      q = lambda sql: c.execute(sql).fetchall()
      return {'tables': sorted(r[0] for r in q(\"select name from sqlite_master where type='table'\")),
              'product ids': [r[0] for r in q('select id from product order by id')],
              'pantryitem rows': q('select count(*) from pantryitem')[0][0],
              'pantryitem rows with product_id': q('select count(*) from pantryitem where product_id is not null')[0][0],
              'foreign_key_check': q('pragma foreign_key_check')}
  live, copy = facts('M4I.db'), facts(sys.argv[1])
  print('live  ', live)
  print('copy  ', copy)
  sys.exit(0 if live == copy else sys.argv[1] + ' does not match live')
  " M4I.db.bak
  ```
  It must exit 0 with the two lines equal and `foreign_key_check` empty; otherwise stop with the
  UNRESOLVED form, quoting the output. These are the pre-migration facts, and N below is the number
  of product ids in the `live` line. Record the `live` line under `## Status` now, replacing the
  `Pre-migration live facts:` line there with `Pre-migration live facts (<YYYY-MM-DD>): <the live
  line>` (a stale-backup re-entry re-runs this box while live is still `legacy`, so the newer line
  is still pre-migration). The Rollback reads its `product ids` from that line.
  - ✅ 2026-10-18: State read `legacy`; backup written; comparison exited 0, lines equal,
    `foreign_key_check` empty; N = 3.
- [x] **Pre-migration snapshot** (Resume guard; DD-6). Write the rollback source
  `M4I.db.pre-f18-migration`, which nothing but this box ever writes. Run the block below as is,
  or with the argument `refresh` appended after its closing `"` when the line
  `Refresh: stale-backup re-entry <date>` is directly under this box (the live-rebuild box's DD-8
  re-entry writes it):
  ```sh
  .venv/bin/python -c "
  import os, sqlite3, sys
  dst = 'M4I.db.pre-f18-migration'
  refresh = sys.argv[1:] == ['refresh']
  live = sqlite3.connect('file:M4I.db?mode=ro', uri=True)
  cols = {r[1] for r in live.execute('pragma table_info(product)')}
  if not cols or cols & {'store_id', 'storeOrder'}:
      sys.exit('live product is not legacy; ' + dst + ' left as is')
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
  Its guard: it writes the snapshot only from the live `M4I.db` (opened read-only), and only while
  live's product table is `legacy`; on any other state it exits 1 and writes nothing. Without
  `refresh` it leaves an existing file as is. With `refresh` it replaces it, but only with live
  data that is still pre-migration, so a refresh can never lose the pre-migration state. Then run
  the comparison one-liner with the argument `M4I.db.pre-f18-migration` in place of `M4I.db.bak`.
  If the block printed `already exists; left as is` and the comparison exits 1, re-run the block
  once with `refresh` (live is still `legacy`, so that is safe) and compare again. It must exit
  0; otherwise stop with the UNRESOLVED form, quoting the output. Delete the `Refresh: …` line if present, and replace the
  `Rollback snapshot:` line under `## Status` with `Rollback snapshot: backend/M4I.db.pre-f18-migration
  (<the line the block printed>, <YYYY-MM-DD>)`.
  - ✅ 2026-10-18: State read `legacy`; block printed
    `wrote M4I.db.pre-f18-migration from live M4I.db (legacy)`; comparison exited 0, lines equal.
- [x] **Rehearse on a copy** (Resume guard). Copy the snapshot `M4I.db.pre-f18-migration` into a
  scratch directory (with a fresh `.bak` of its own, so the script's gate passes there) and run
  the exact live command against it:
  ```sh
  B="$PWD"; R="${TMPDIR:?}/f18-rehearsal"; rm -rf "$R" && mkdir -p "$R" && .venv/bin/python -c "import sqlite3,sys; r=sys.argv[1]; s=sqlite3.connect('file:M4I.db.pre-f18-migration?mode=ro', uri=True); d=sqlite3.connect(r+'/M4I.db'); s.backup(d); b=sqlite3.connect(r+'/M4I.db.bak'); d.backup(b); b.close(); d.close(); s.close()" "$R" && (cd "$R" && PYTHONPATH="$B" "$B/.venv/bin/python" -m scripts.rebuild_product_table)
  ```
  Expect `product: rebuilt (N rows copied)`. Then do the **Post-check run** with `<target>` =
  `"${TMPDIR:?}/f18-rehearsal/M4I.db"`: it must print `post-checks: all pass` and exit 0. Then the
  copy's re-run,
  `B="$PWD"; R="${TMPDIR:?}/f18-rehearsal"; (cd "$R" && PYTHONPATH="$B" "$B/.venv/bin/python" -m scripts.rebuild_product_table)`,
  must print `product: already rebuilt, nothing to do`. Record the outputs, then remove the
  rehearsal copy, which holds household data: `rm -rf "${TMPDIR:?}/f18-rehearsal"`. On any
  failure, quote the output, run `rm -rf "${TMPDIR:?}/f18-rehearsal"` (and `rm -rf -- <P>` if a
  Post-check run left one), then stop with the UNRESOLVED form: the live `M4I.db` is untouched, and a mismatch is a defect
  in Step 5's frozen DDL. On resume, the Step 6 executor makes the script fix and its test (in
  `backend/scripts/rebuild_product_table.py` and `backend/tests/test_rebuild_product_table.py`),
  runs `cd backend && .venv/bin/pytest tests/test_rebuild_product_table.py` and then the full
  `.venv/bin/pytest`, and re-runs this box; Step 6's commit carries the fix.
  - ✅ 2026-10-18: State read `legacy`; rehearsal printed `product: rebuilt (3 rows copied)`;
    post-check `post-checks: all pass` (exit 0); copy re-run `product: already rebuilt, nothing to
    do`. Post-check dir and `f18-rehearsal` removed.
- [x] **Live rebuild** (Resume guard). Run `.venv/bin/python -m scripts.rebuild_product_table`.
  Expect `product: rebuilt (N rows copied)`.
  **Stale-backup re-entry (DD-8):** if it exits with a message starting `M4I.db.bak is older than M4I.db.` and the
  State read still prints `legacy`, nothing was written (the backup gate runs before the first
  write; `M4I.db` changed after the fresh backup, e.g. the backend ran during an earlier halt).
  Leave this box unticked, untick the **Fresh online backup**, **Pre-migration snapshot** and
  **Rehearse on a copy** boxes (the **Preserve** box stays ticked: it never overwrites), write
  `Refresh: stale-backup re-entry <YYYY-MM-DD>` directly under the snapshot box, and continue from
  the fresh-backup box in this same run. If the same exit comes back in that run, something is
  still writing `M4I.db`: stop with the UNRESOLVED form.
  On any other error, stop with the UNRESOLVED form, including the error text and the State read's
  output: the transaction rolled back, so do not restore anything.
  - ✅ 2026-10-18: State read `legacy`; printed `product: rebuilt (3 rows copied)` (exit 0).
- [x] **Live post-check** (read-only; runs on every pass, including after a `rebuilt` State
  check). Do the **Post-check run** with `<target>` = `M4I.db` (the script is written fresh, never
  reused): it must print `post-checks: all pass` and exit 0. On failure, stop with the UNRESOLVED form,
  quoting the output, and do not restore on your own: the `## Rollback` section is the owner's
  decision.
  - ✅ 2026-10-18: script written fresh to a private `mktemp -d` dir; `post-checks: all pass`
    (exit 0); dir removed.
- [x] **Live idempotent re-run.** Run `.venv/bin/python -m scripts.rebuild_product_table` again:
  it must print `product: already rebuilt, nothing to do` and exit 0, with no fresh backup
  (DD-2). Otherwise stop with the UNRESOLVED form.
  - ✅ 2026-10-18: printed `product: already rebuilt, nothing to do` (exit 0); `M4I.db.bak`
    mtime unchanged (no fresh backup).
- [x] Write the results (the preserve line, the rehearsal, live and re-run outputs, the post-check
  output) under `## Status` → `Live DB migration:`, with the date. The pre-migration facts and the
  snapshot already have their own Status lines.

**Post-check script** (read-only; `argv[1]` is the rebuilt DB, `argv[2]` the pre-migration
snapshot `M4I.db.pre-f18-migration`). It compares with the snapshot the product ids, every copied
product column value (by id; only differing ids are printed, never values) and the pantryitem
counts. It checks `foreign_key_check`, `integrity_check`, the unique `ix_product_barcode` and the
absence of `product_new`. And it compares `product`, `store` and `pantryitem` (column name, type
ignoring `(n)` lengths, notnull, pk, FKs, indexes as `(name, unique, origin)` including UNIQUE
autoindexes, and the `CREATE INDEX` SQL) with a fresh in-memory `create_all` of the branch's
models:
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

for sql in (
    "select id from product order by id",
    "select count(*) from pantryitem",
    "select count(*) from pantryitem where product_id is not null",
):
    if rows(target, sql) != rows(reference, sql):
        failures.append(f"{sql}: reference {rows(reference, sql)} != target {rows(target, sql)}")

COPIED = ("barcode", "format", "name", "brand", "description", "containerSize", "containerUnit", "ingredient_id", "id")
copied_sql = "select " + ", ".join(f'"{c}"' for c in COPIED) + " from product"
target_rows = {r[-1]: r for r in rows(target, copied_sql)}
reference_rows = {r[-1]: r for r in rows(reference, copied_sql)}
changed = sorted(i for i in target_rows.keys() | reference_rows.keys() if target_rows.get(i) != reference_rows.get(i))
if changed:
    failures.append(f"product row values differ from the reference for ids {changed}")

if rows(target, "pragma foreign_key_check"):
    failures.append(f"foreign_key_check: {rows(target, 'pragma foreign_key_check')}")
if rows(target, "pragma integrity_check") != [("ok",)]:
    failures.append(f"integrity_check: {rows(target, 'pragma integrity_check')}")
if ("ix_product_barcode", 1) not in [(r[1], r[2]) for r in rows(target, "pragma index_list(product)")]:
    failures.append("ix_product_barcode is missing or not unique")
if rows(target, "select name from sqlite_master where name = 'product_new'"):
    failures.append("product_new was left behind")

def columns(conn, table):
    return [(n, re.sub(r"\(\d+\)", "", t), nn, pk) for _, n, t, nn, _, pk in conn.execute(f"pragma table_info({table})")]

def foreign_keys(conn, table):
    return sorted((r[2], r[3], r[4]) for r in conn.execute(f"pragma foreign_key_list({table})"))

def indexes(conn, table):
    return sorted((r[1], r[2], r[3]) for r in conn.execute(f"pragma index_list({table})"))

def index_sql(conn, table):
    return sorted(r[0] for r in conn.execute(f"select sql from sqlite_master where type = 'index' and tbl_name = '{table}' and sql is not null"))

for table in ("product", "store", "pantryitem"):
    for label, read in (("columns", columns), ("FKs", foreign_keys), ("indexes", indexes), ("index SQL", index_sql)):
        if read(target, table) != read(fresh, table):
            failures.append(f"{table} {label}: target {read(target, table)} != create_all {read(fresh, table)}")
print("\n".join(failures) or "post-checks: all pass")
sys.exit(1 if failures else 0)
```

### 7. Verify All Tests Pass
Run the full test suites to confirm nothing is broken, check the Expected end state, and re-check
that the live schema still matches the branch's models (DD-7).

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all integration tests pass (5 expected
  DailyNote skips).
  - ✅ 2026-10-18: 355 passed, 5 skipped.
- [x] Run `npm run test` and confirm all UI/functional tests pass. Also run `npm run typecheck`
  and `npm run lint` (zero errors).
  - ✅ 2026-10-18: vitest 30 files, 243 passed; typecheck and lint exit 0 with no errors.
- [x] Check META-PLAN F18's Expected end state facts:
  `grep -rln "class Store" backend/models` hits `store.py`; `ls backend/scripts` lists
  `rebuild_product_table.py`; `grep -n "Referenced ingredient or store does not exist" backend/routers/products.py`
  hits; `grep -n '"ingredient_id"' backend/models/product.py` prints nothing (exit 1 is the pass)
  and `grep -n 'field_validator("name", "containerSize", "containerUnit", mode="before")' backend/models/product.py`
  hits (the reject-null list without `ingredient_id`); and the Step 1 Verify gates pass.
  - ✅ 2026-10-18: all five end-state greps pass; Step 1 gates pass (`Step 1 doc text: all present`).
- [x] **Live schema re-check** (read-only; DD-7). The schema is frozen once Step 6 has migrated
  `M4I.db`, so this re-runs Step 6's live post-check after the edits made since Step 6. Do Step 6's
  **Post-check run** with `<target>` = `M4I.db`, from `backend/` (start each Bash call with
  `cd backend && `), writing the script fresh from Step 6's **Post-check script** into a new
  `mktemp -d` directory (never reuse an earlier copy): it must print `post-checks: all pass` and
  exit 0. On failure, leave the box unticked, write
  `UNRESOLVED — requires user decision/action: live M4I.db no longer matches the branch's models (<the post-check output>); revert the schema change, or run the Rollback and re-run Step 6`
  directly under it, end your final report with that same line, and stop. On a later run where it
  passes, delete that marker line before ticking the box.
  - ✅ 2026-10-18: script written fresh to a private `mktemp -d` dir; `post-checks: all pass`
    (exit 0); dir removed.
- [x] Investigate and fix any failures before marking the plan finished.
  - ✅ 2026-10-18: no failures.

## Rollback
Only on the owner's instruction, only with the backend stopped, and **only before F18 merges**.
After the merge, `main` carries these models too (and F7 later rebuilds `product` again), so a
defect found then is fixed forward with a new rebuild script, never with this Rollback. If a live
post-check (Step 6 or Step 7) fails, or a defect shows up before the merge, restore the
pre-migration snapshot `M4I.db.pre-f18-migration` from `backend/`. **A rollback after household use loses every write
since the migration (it is kept in the post-f18 copy).** `M4I.db.bak` is not a rollback source:
README "Backups" and later migrations (F7) overwrite it. `M4I.db.bak.pre-f18-2026-10-18` is the
older backup Step 6 preserved, not a source either.

Write the **Rollback script** below fresh from this plan's text (never reuse an earlier copy) into
a private directory: run `mktemp -d "${TMPDIR:?}/f18-rollback.XXXXXX"`, note the path it prints
(`<P>` below), and write the script to `<P>/f18_rollback.py`. Run it from `backend/`, passing the
`product ids` list from the `Pre-migration live facts` line under `## Status`, quoted:
`.venv/bin/python <P>/f18_rollback.py '<product ids list>'` (for example `'[2, 3, 4]'`), then
`rm -rf -- <P>`. Every guard runs before the first write to `M4I.db`: (a) the source is opened
read-only (`file:M4I.db.pre-f18-migration?mode=ro`, `uri=True`), so a missing source exits
without creating anything; (b) the source's state (Step 6's State read logic) must be `legacy`,
and its product ids must equal the recorded list; (c) the current `M4I.db` is backed up to
`M4I.db.post-f18-<YYYY-MM-DD>`, and the script refuses if that name already exists; (d) only then
does it restore; (e) it verifies that the restored `M4I.db` reads `legacy` with the source's
facts. It must print `rolled back: …` and exit 0. Any exit before `saved current M4I.db as …`
wrote nothing. The `*.db*` rule in `.gitignore` keeps both new names out of git.
```python
import datetime
import json
import os
import sqlite3
import sys

SOURCE, LIVE = "M4I.db.pre-f18-migration", "M4I.db"
ASIDE = f"M4I.db.post-f18-{datetime.date.today().isoformat()}"


def read_only(path):
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def state(conn):
    cols = {r[1] for r in conn.execute("pragma table_info(product)")}
    if {"store_id", "storeOrder"} <= cols:
        return "rebuilt"
    if cols & {"store_id", "storeOrder"}:
        return "partial"
    return "legacy" if cols else "no product table"


def facts(conn):
    q = lambda sql: conn.execute(sql).fetchall()
    return {"tables": sorted(r[0] for r in q("select name from sqlite_master where type='table'")),
            "product ids": [r[0] for r in q("select id from product order by id")],
            "pantryitem rows": q("select count(*) from pantryitem")[0][0],
            "pantryitem rows with product_id": q("select count(*) from pantryitem where product_id is not null")[0][0],
            "foreign_key_check": q("pragma foreign_key_check")}


if len(sys.argv) != 2:
    sys.exit("usage: f18_rollback.py '<product ids list from Status>'; nothing written")
expected_ids = json.loads(sys.argv[1])
for path in (SOURCE, LIVE):
    if not os.path.exists(path):
        sys.exit(f"{path} not found; nothing written")
source = read_only(SOURCE)  # (a)
if state(source) != "legacy":  # (b)
    sys.exit(f"{SOURCE} is {state(source)!r}, not 'legacy'; nothing written")
source_facts = facts(source)
if source_facts["product ids"] != expected_ids:
    sys.exit(f"{SOURCE} product ids {source_facts['product ids']} != recorded {expected_ids}; nothing written")
if source.execute("pragma integrity_check").fetchall() != [("ok",)]:
    sys.exit(f"{SOURCE} fails integrity_check; nothing written")
if os.path.exists(ASIDE):  # (c)
    sys.exit(f"{ASIDE} already exists; move it elsewhere first; nothing written")
live = read_only(LIVE)
aside = sqlite3.connect(ASIDE)
live.backup(aside)
aside.close()
live.close()
print(f"saved current {LIVE} as {ASIDE}")
target = sqlite3.connect(LIVE)  # (d) the first write to M4I.db
source.backup(target)
target.close()
restored = read_only(LIVE)  # (e)
if state(restored) != "legacy" or facts(restored) != source_facts:
    sys.exit(f"restore verification failed; {LIVE} was written; its pre-restore copy is {ASIDE}")
print(f"rolled back: {LIVE} restored from {SOURCE} (product ids {expected_ids})")
```
After a rollback the branch's models no longer match `M4I.db`, so the backend stays stopped until
a fixed rebuild runs (or the checkout is on a `main` commit from before F18's merge; after the
merge `main` carries these models too). To re-run Step 6 after the fix, untick every Step 6 box
and Step 7's **Live schema re-check** box, set `finished: false` under `## Status` (a rollback
after Step 7 finds it `true`, and `/run-plan` stops on a finished plan), and put the owner gate's UNRESOLVED
marker back in place of its confirmation line so the owner re-confirms. The snapshot box then
leaves the snapshot as is (live equals it again), and the backup box records the facts anew.

## Status
finished: true
Live DB migration: done (2026-10-18). Preserve: `preserved M4I.db.bak as M4I.db.bak.pre-f18-2026-10-18`. Rehearsal (copy of the snapshot): `product: rebuilt (3 rows copied)`, post-check `post-checks: all pass`, re-run `product: already rebuilt, nothing to do`. Live: `product: rebuilt (3 rows copied)`. Live post-check: `post-checks: all pass`. Live re-run: `product: already rebuilt, nothing to do` (no fresh backup).
Pre-migration live facts (2026-10-18): live   {'tables': ['dailynote', 'ingredient', 'mealplan', 'pantryitem', 'product', 'recipe', 'recipeingredientlink', 'recipeinstruction', 'recipekind', 'room', 'user'], 'product ids': [2, 3, 4], 'pantryitem rows': 7, 'pantryitem rows with product_id': 4, 'foreign_key_check': []}
Rollback snapshot: backend/M4I.db.pre-f18-migration (wrote M4I.db.pre-f18-migration from live M4I.db (legacy), 2026-10-18)
Global-CLAUDE.md hand-off: done: stronghold commit 9ec7730 (2026-10-18, owner-directed); not a task for this plan.
