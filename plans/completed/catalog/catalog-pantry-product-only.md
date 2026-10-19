> **STATUS: Merged `4dafc85` (#32).** Frozen — historical record, do not edit.
> **Outcome:** F7: PantryItem now links only a Product (by relationship); container size/unit live on Product alone, via `scripts/rebuild_pantryitem_table.py` (runs after `rebuild_product_table`). Resolved F20's open question on ingredient-less pantry paths; #34 then reworked the pantry add flows on top of it.

# Catalog reshape II: Product-only pantry (F7)

## Summary
F7 makes every pantry row stock of a Product. `pantryitem` keeps `qty`, `lastStocked`,
`expiryDate`, `listed`, `room_id` and a now-required `product_id`. It drops `ingredient_id`,
`containerSize`, `containerUnit`, `store` and `brand`, which the Product governs. An idempotent,
backup-gated table-rebuild script applies the four owner-approved data fixes and then rebuilds the
live table. The API embeds the Product in every pantry response. The pantry table, Edit modal,
Create modal and scan flow read size, unit and brand from the Product, and a barcode-less pantry
row picks or creates a Product. Contract: `plans/META-PLAN.md` § F7 (data fix 1 as corrected in
18711aa).

**Do not start the backend (uvicorn) on this branch until Step 6 has migrated `M4I.db`.** From
Step 3 on, the PantryItem model lacks columns the live table has and requires a `product_id` that
three live rows lack, so pantry reads would fail. Steps 1–5 verify with pytest/vitest/tsc/eslint
only; the tests never touch `M4I.db`. Put this rule in every validation, review and fix subagent
prompt you spawn. Backend validation in those prompts is `cd backend && .venv/bin/pytest` (the
full suite, or a file path), never skill-config's `test_run_cmd` with `-m`: this repo has no
markers, and `-m "{MARKER}"` exits 4.

**Once Step 6 has migrated `M4I.db`, the pantryitem DDL and the PantryItem model columns are
frozen for this PR; changing them needs the Rollback plus a re-run of Step 6.**

**The backend stays stopped from Step 6's gate until Step 7's live re-check has passed** (owner
decision 2026-10-18): Step 7 re-runs the full data post-check against the pre-migration
snapshot, which any household write would trip.

**After Step 6, `backend/M4I.db` is in F7 shape: once Step 7 has passed and until this PR
merges, start the backend only from this branch.** `main`'s PantryItem model (and that of any branch cut from `main`) still
expects the dropped columns and fails on pantry reads. To run `main` before the merge, use
`## Rollback` first.

**Sizing.** 8/14 (surfaces 2, data 2 — rebuilds a table of real data with four data fixes,
test-infra 1 — hand-built post-F18 legacy fixture, coupling 2 — retires F18's `addInstance`
refusal contract and rereads invariant 5, capabilities 1) → **L**; split check: trigger "L with a
2 in Data" overridden by owner 2026-10-18 (the rebuild changes the wire shape, so the backend and
the pantry UI must change in one PR).

## Research Findings
- **Live DB (read-only, 2026-10-18):** `pantryitem` has 7 rows (ids 1–7) and no indexes, triggers
  or inbound FKs. Its DDL equals the legacy string pinned in `tests/test_rebuild_product_table.py`.
  `product` is already in F18 shape (stored as `CREATE TABLE "product"` after F18's rename), with
  ids 2, 3, 4. Rows 1–3 have no Product. Row 5 (archived, 1 ea) and row 7 (32 tbsp) are on
  Product #3. Row 6 (32 tbsp) is on duplicate Product #4. Every row's `store` is NULL, and brands
  on rows that have a Product equal that Product's brand, so dropping `store`/`brand` loses
  nothing beyond rows 1–3, whose brands move to their new Products. **`M4I.db.bak` is stale**
  (older than `M4I.db`), so Step 6 takes a fresh online backup.
- **Frozen new DDL** (compiled from a prototype of the slimmed model, SQLModel 0.0.14 /
  SQLAlchemy 2.0.43): `qty, "expiryDate", listed, product_id NOT NULL, room_id, id,
  "lastStocked"`, with FKs to `product` and `room`. `lastStocked` sorts after `id` because its
  `sa_column` override lives on the table class.
- **Template:** `scripts/rebuild_product_table.py` (frozen DDL, raw `sqlite3`, `foreign_keys`
  OFF before `BEGIN IMMEDIATE`, drift guards, create `X_new` → copy → drop → rename,
  `foreign_key_check` + counts, rollback in `finally`, `main()` with a no-op before the backup
  gate). Its test file builds the old DDL by hand and never imports models.
- **Collateral breaks:** `scripts/migrate_unit_strings.py` has an `UPDATE pantryitem SET
  containerUnit …` statement, and `tests/test_migrate_unit_strings.py` raw-inserts the old
  pantry columns into a `create_all` schema. Both break once the model is slim. The pantry seeder
  (`app.py` `instantiate_db_pantry`) makes two Product-less rows.
  `test_ingredients_router.py::test_delete_ingredient_with_referenced_pantry_item_returns_409`
  loses its FK.
- **Embedding pattern:** SQLModel's "public model with relationship" form
  (`PantryItemPublic.product: ProductPublic`, read from a `product` Relationship on the table
  class) nests a public model the same way `RecipeIngredientLinkPublic.ingredient` does in
  `models/recipe.py` (that one is built by hand in the router; here `response_model` reads the
  Relationship).
  `models/__init__.py` imports `product` before `pantry`, and `product.py` never imports
  `pantry.py`, so there is no cycle.

**Open risks / decisions resolved:**
- (a) The data fixes match on recorded values, not ids alone. Each fixed row must still have its
  recorded `product_id`, ingredient name, size, unit and brand. Products #3/#4 must still read
  "Sweet Cream Butter", GIANT, 1 ea. Any mismatch aborts the whole run before the first write is
  committed, and the abort lists every mismatch.
- (b) The Item column shows the Product name. Search matches Product name, Product brand, and
  the linked ingredient's name and qualifiers (through `product.ingredient_id`). Rows whose
  Product has no ingredient stay visible (today they are filtered out). (Owner, 2026-10-18.)
- Archived row #5 keeps Product #3 and is the one known size mismatch (`1 ea` recorded against
  #3's new `32 tbsp`). The script whitelists exactly `(row 5, product 3, 1.0, 'ea')`.
- Edit modal: the Product's name, brand, size and unit are shown read-only. Only qty, room,
  stocked-on and expiry are editable. (Owner, 2026-10-18.)
- Create modal: the pantry section picks an existing Product (from `GET /products/`) or creates
  a barcode-less one inline (name, brand, size, unit), linked to the ingredient the modal just
  matched or created. (Owner, 2026-10-18.)
- The scan flow drops F18's ingredient-less refusal in `addInstance`: ingredient-less Products can
  now stock the pantry.
- `migrate_unit_strings.py` skips any statement whose target column no longer exists (it parses
  `table.column` from the label), so it stays runnable on legacy copies and on post-F7 DBs. On a
  legacy copy the order is `migrate_unit_strings` → `rebuild_product_table` →
  `rebuild_pantryitem_table`.
- The script requires `product` to be in F18 shape (`product_rebuild_state == "rebuilt"`), since
  it inserts Products with the post-F18 columns.

## Steps

### 1. Pantryitem table-rebuild script (TDD)
Write `backend/scripts/rebuild_pantryitem_table.py` with the data fixes, tested against a hand-built
copy of the live post-F18 schema and rows. Validate with tests only (no uvicorn, no `npm run dev`).

**To-do:**
- [x] **Red:** create `backend/tests/test_rebuild_pantryitem_table.py`, modeled on
  `tests/test_rebuild_product_table.py` (same imports, `BACKEND_DIR`, `_query`,
  `_execute_with_foreign_keys_off`, `_online_copy` helpers; copy them, don't import from the other
  test module). Module constant `LEGACY_SCHEMA` holds, verbatim:
  ```python
  LEGACY_SCHEMA = [
      "CREATE TABLE ingredient (name VARCHAR NOT NULL, qualifiers JSON, density FLOAT, \"massUnit\" VARCHAR, \"volumeUnit\" VARCHAR, id INTEGER NOT NULL, PRIMARY KEY (id))",
      "CREATE TABLE room (name VARCHAR NOT NULL, parent_id INTEGER, id INTEGER NOT NULL, PRIMARY KEY (id), FOREIGN KEY(parent_id) REFERENCES room (id))",
      "CREATE TABLE store (\n\tname VARCHAR NOT NULL, \n\tcolor VARCHAR NOT NULL, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tUNIQUE (name)\n)",
      "CREATE TABLE \"product\" (\n\tbarcode VARCHAR, \n\tformat VARCHAR, \n\tname VARCHAR NOT NULL, \n\tbrand VARCHAR, \n\tdescription VARCHAR, \n\t\"containerSize\" FLOAT NOT NULL, \n\t\"containerUnit\" VARCHAR(6) NOT NULL, \n\tingredient_id INTEGER, \n\tstore_id INTEGER, \n\t\"storeOrder\" FLOAT, \n\tid INTEGER NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(ingredient_id) REFERENCES ingredient (id), \n\tFOREIGN KEY(store_id) REFERENCES store (id)\n)",
      "CREATE UNIQUE INDEX ix_product_barcode ON product (barcode)",
      "CREATE TABLE pantryitem (\n\tqty FLOAT NOT NULL, \n\t\"containerSize\" FLOAT NOT NULL, \n\t\"containerUnit\" VARCHAR NOT NULL, \n\tbrand VARCHAR, \n\tstore VARCHAR, \n\t\"expiryDate\" DATE, \n\tlisted BOOLEAN NOT NULL, \n\tingredient_id INTEGER NOT NULL, \n\tproduct_id INTEGER, \n\troom_id INTEGER, \n\tid INTEGER NOT NULL, \n\t\"lastStocked\" DATE NOT NULL, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(ingredient_id) REFERENCES ingredient (id), \n\tFOREIGN KEY(product_id) REFERENCES product (id), \n\tFOREIGN KEY(room_id) REFERENCES room (id)\n)",
  ]
  # product and pantryitem are the live DDL verbatim (read 2026-10-18); ingredient, room and
  # store only need to be FK-compatible parents.
  ```
  A `live_like_db(tmp_path)` fixture (file DB `tmp_path / "legacy.db"`, `closing(sqlite3.connect)`)
  executes `LEGACY_SCHEMA` and inserts, with explicit ids, the live rows:
  - ingredients `(1, 'strawberries')`, `(4, 'butter')`, `(26, 'sauce')`, `(43, 'Candle')`,
    `(44, 'Butter')`; rooms `(4, 'Fridge', NULL)`, `(5, 'Shelf 1', 4)`, `(6, 'Shelf 2', 4)`;
  - products `(id, barcode, format, name, brand, description, containerSize, containerUnit,
    ingredient_id)`: `(2, '0650174040359', 'ean_13', 'Candle', 'Keystone', 'Midsummer Night', 7,
    'fl oz', 43)`, `(3, '688267074714', 'upc_a', 'Sweet Cream Butter', 'GIANT', 'unsalted', 1, 'ea',
    4)`, `(4, '0688267074714', 'ean_13', 'Sweet Cream Butter', 'GIANT', 'unsalted', 1, 'ea', 44)`;
  - pantryitems `(id, qty, containerSize, containerUnit, brand, store, expiryDate, listed,
    ingredient_id, product_id, room_id, lastStocked)`:
    `(1, 2, 8, 'ozm', NULL, NULL, '2024-06-14', 0, 1, NULL, NULL, '2024-06-01')`,
    `(2, 0.5, 24, 'fl oz', 'Ragu', NULL, NULL, 0, 26, NULL, NULL, '2024-06-01')`,
    `(3, 4, 8, 'tbsp', 'Kerrygold', NULL, NULL, 0, 4, NULL, NULL, '2024-06-01')`,
    `(4, 1, 7, 'fl oz', 'Keystone', NULL, NULL, 1, 43, 2, NULL, '2026-07-21')`,
    `(5, 1, 1, 'ea', 'GIANT', NULL, NULL, 0, 4, 3, NULL, '2026-10-12')`,
    `(6, 1, 32, 'tbsp', 'GIANT', NULL, NULL, 1, 44, 4, 5, '2026-10-12')`,
    `(7, 1, 32, 'tbsp', 'GIANT', NULL, NULL, 1, 4, 3, 6, '2026-10-12')`.
  It commits and returns the path string. A `_snapshot(db_path)` helper returns
  `(sqlite_master (type, name, sql) ordered by name, SELECT * FROM pantryitem ORDER BY id,
  SELECT * FROM product ORDER BY id)`. Tests:
  - `test_rebuild_slims_pantryitem`: `rebuild_pantryitem_table(path)` returns `True`. `PRAGMA
    table_info(pantryitem)` names, in order, `qty, expiryDate, listed, product_id, room_id, id,
    lastStocked`, with `product_id` notnull 1. `PRAGMA foreign_key_list(pantryitem)` as a set of
    `(from, table, to)` is `{("product_id", "product", "id"), ("room_id", "room", "id")}`.
  - `test_rebuild_preserves_rows_ids_and_kept_values`: ids `[1..7]`; for each id, `qty`,
    `expiryDate`, `listed`, `room_id`, `lastStocked` equal the pre-rebuild values.
  - `test_rebuild_applies_data_fixes`: after the rebuild, `product_id` by pantry id is
    `{4: 2, 5: 3, 6: 3, 7: 3}` plus three new ids for rows 1–3. The new Products (looked up by
    pantry row, not hard-coded ids) are `(barcode, format, name, brand, description,
    containerSize, containerUnit, ingredient_id, store_id, storeOrder)` =
    `(None, None, 'Strawberries', None, None, 8.0, 'ozm', 1, None, None)`,
    `(None, None, 'Ragu', 'Ragu', None, 24.0, 'fl oz', 26, None, None)`,
    `(None, None, 'Kerrygold butter', 'Kerrygold', None, 8.0, 'tbsp', 4, None, None)`.
    Product #3 is now `32.0`/`'tbsp'` with every other column unchanged. Product #4 is unchanged
    (it keeps its row and ends with no pantry rows). Product #2 is unchanged.
  - `test_rebuild_frozen_shape`: `sqlite_master` has no `pantryitem_new`;
    `pragma index_list(pantryitem)` is empty; `PRAGMA foreign_key_check` is empty; inserting a
    pantryitem with `product_id` NULL raises `sqlite3.IntegrityError`.
  - `test_rebuild_second_run_is_noop`: the second call returns `False`, and `_snapshot` is
    unchanged.
  - `test_rebuild_aborts_on_drifted_fix_row`: set row 1's `containerSize` to 9 first; the call
    raises `RuntimeError` matching `"preconditions"` and naming `pantryitem 1`, and `_snapshot`
    is unchanged.
  - `test_rebuild_abort_lists_every_mismatch`: set row 1's `containerSize` to 9 and Product #3's
    `containerUnit` to `'g'` first; the `RuntimeError` message names both `pantryitem 1` and
    `product 3`; snapshot unchanged.
  - `test_rebuild_aborts_on_drifted_butter_product`: set Product #3's `containerUnit` to `'g'`
    first; raises matching `"preconditions"` and naming `product 3`; snapshot unchanged.
  - `test_rebuild_aborts_on_unknown_size_mismatch`: set row 4's `containerSize` to 8 first; raises
    matching `"disagrees"` and naming `pantryitem 4`; snapshot unchanged.
  - `test_rebuild_aborts_when_known_mismatch_drifted`: set row 5's `containerSize` to 2 first;
    raises matching `"disagrees"` and naming `pantryitem 5`; snapshot unchanged.
  - `test_rebuild_aborts_when_a_row_stays_without_product`: insert pantryitem
    `(8, 1, 1, 'ea', NULL, NULL, NULL, 1, 1, NULL, NULL, '2026-10-18')` (same column order as the
    fixture rows) first; raises matching `"without a product"` naming
    `[8]`; snapshot unchanged.
  - `test_rebuild_aborts_and_rolls_back_on_fk_violation`: with FKs off, set row 4's `room_id` to
    99; raises matching `"foreign_key_check"`; snapshot unchanged, no `pantryitem_new`.
  - `test_rebuild_refuses_partial_state`: `ALTER TABLE pantryitem DROP COLUMN store` first (SQLite
    3.45 supports it); raises matching `"partial"`.
  - `test_rebuild_refuses_unexpected_extra_column`: `ALTER TABLE pantryitem ADD COLUMN note
    VARCHAR`; raises matching `"differ from the expected"`; snapshot unchanged.
  - `test_rebuild_refuses_unexpected_index`: `CREATE INDEX ix_pantry_room ON pantryitem
    (room_id)`; raises matching `"unexpected indexes or triggers"`; snapshot unchanged.
  - `test_rebuild_refuses_pre_f18_product`: on a DB whose product table lacks `store_id` and
    `storeOrder` (build it from `LEGACY_SCHEMA` with the product DDL's two columns and the store
    FK removed), raises matching `"rebuild_product_table"`.
  - `test_rebuild_raises_when_pantryitem_table_missing`: on a DB holding only `CREATE TABLE t
    (x)`, both `rebuild_pantryitem_table` and `pantryitem_rebuild_state` raise `RuntimeError`
    matching `"no pantryitem table"`.
  - `test_pantryitem_rebuild_state`: `"legacy"` on the fixture, `"rebuilt"` after a rebuild,
    `"partial"` after only `ALTER TABLE pantryitem DROP COLUMN store`.
  - `main()` tests in a `run_dir` fixture (copy the fixture DB to `tmp_path/"run"/"M4I.db"`,
    `monkeypatch.chdir`): `test_main_exits_without_backup` (`SystemExit` matching
    `r"M4I\.db\.bak not found"`, state still `"legacy"`); `test_main_exits_without_db` (empty dir,
    `SystemExit` matching `r"M4I\.db not found"`, no file created);
    `test_main_noop_when_already_rebuilt_needs_no_backup` (rebuild first, `main()` returns,
    stdout contains `"already rebuilt"`, no `M4I.db.bak` created).
  - `test_script_runs_as_module_cli`: make a fresh `M4I.db.bak` with `_online_copy`, run
    `subprocess.run([sys.executable, "-m", "scripts.rebuild_pantryitem_table"], cwd=run_dir,
    env={**os.environ, "PYTHONPATH": str(BACKEND_DIR)}, capture_output=True, text=True)`; assert
    returncode 0, `"pantryitem: rebuilt (7 rows copied, 3 products created)"` in stdout, no
    `ModuleNotFoundError` in stderr; a second run exits 0 with `"already rebuilt"`.
  - Run `cd backend && .venv/bin/pytest tests/test_rebuild_pantryitem_table.py` and confirm it
    fails on import.
- [x] **Green:** create `backend/scripts/rebuild_pantryitem_table.py`, modeled on
  `rebuild_product_table.py`:
  - Module docstring: what it does (four data fixes, then the slim rebuild, ids kept); operator
    checklist (back up per README "Backups", enforced; run from `backend/` as
    `.venv/bin/python -m scripts.rebuild_pantryitem_table` **before** starting the backend; on a
    legacy copy run `scripts.migrate_unit_strings` and `scripts.rebuild_product_table` first;
    idempotent, a re-run prints "already rebuilt" and needs no backup). Say that the fixes are
    keyed to the live household DB's recorded rows (2026-10-18) and that any other database
    aborts unchanged. Copy the frozen-DDL rule and this plan's freeze sentence ("Once Step 6 has
    migrated M4I.db, …"). Also carry over the template's note that the file form fails with
    `ModuleNotFoundError: No module named 'scripts'`, and its paragraph on the single
    transaction (`foreign_keys` OFF before `BEGIN`, `foreign_key_check` and count checks before
    `COMMIT`, rollback on any failure).
  - Imports: `os, sqlite3, sys`, `closing`, `Literal`, `quote`; `from scripts.migrate_unit_strings
    import assert_recent_backup`; `from scripts.rebuild_product_table import
    product_rebuild_state`. No model imports.
  - Constants:
    ```python
    PANTRYITEM_NEW_DDL = (
        "CREATE TABLE pantryitem_new (\n\tqty FLOAT NOT NULL, \n\t\"expiryDate\" DATE, "
        "\n\tlisted BOOLEAN NOT NULL, \n\tproduct_id INTEGER NOT NULL, \n\troom_id INTEGER, "
        "\n\tid INTEGER NOT NULL, \n\t\"lastStocked\" DATE NOT NULL, \n\tPRIMARY KEY (id), "
        "\n\tFOREIGN KEY(product_id) REFERENCES product (id), "
        "\n\tFOREIGN KEY(room_id) REFERENCES room (id)\n)"
    )
    LEGACY_COLUMNS = (
        "qty", "containerSize", "containerUnit", "brand", "store", "expiryDate", "listed",
        "ingredient_id", "product_id", "room_id", "id", "lastStocked",
    )
    DROPPED_COLUMNS = {"containerSize", "containerUnit", "brand", "store", "ingredient_id"}
    COPIED_COLUMNS = ("qty", "expiryDate", "listed", "product_id", "room_id", "id", "lastStocked")
    # Recorded live state (read-only, 2026-10-18). pantry id -> (product_id, ingredient name,
    # containerSize, containerUnit, brand).
    FIX_ROWS = {
        1: (None, "strawberries", 8.0, "ozm", None),
        2: (None, "sauce", 24.0, "fl oz", "Ragu"),
        3: (None, "butter", 8.0, "tbsp", "Kerrygold"),
        6: (4, "Butter", 32.0, "tbsp", "GIANT"),
    }
    # product id -> (name, brand, containerSize, containerUnit) before the fixes.
    FIX_PRODUCTS = {
        3: ("Sweet Cream Butter", "GIANT", 1.0, "ea"),
        4: ("Sweet Cream Butter", "GIANT", 1.0, "ea"),
    }
    # pantry id -> (name, brand, containerSize, containerUnit) of the barcode-less Product it gets.
    NEW_PRODUCTS = {
        1: ("Strawberries", None, 8.0, "ozm"),
        2: ("Ragu", "Ragu", 24.0, "fl oz"),
        3: ("Kerrygold butter", "Kerrygold", 8.0, "tbsp"),
    }
    BUTTER_PRODUCT_ID, DUPLICATE_BUTTER_PRODUCT_ID, REPOINTED_ROW_ID = 3, 4, 6
    BUTTER_SIZE = (32.0, "tbsp")
    # The one tolerated row/Product size disagreement: archived row 5 recorded 1 ea on Product 3.
    KNOWN_SIZE_MISMATCHES = {5: (3, 1.0, "ea")}
    ```
  - `pantryitem_rebuild_state(db_path) -> Literal["legacy", "rebuilt", "partial"]`: read-only URI
    open (as `product_rebuild_state`). No columns → `RuntimeError(f"{db_path} has no pantryitem
    table; nothing to rebuild")`. No `DROPPED_COLUMNS` present → `"rebuilt"`; all present →
    `"legacy"`; otherwise `"partial"`.
  - `_fix_precondition_failures(connection) -> list[str]`: reads each `FIX_ROWS` row with
    `SELECT p.product_id, i.name, p."containerSize", p."containerUnit", p.brand FROM pantryitem p
    LEFT JOIN ingredient i ON i.id = p.ingredient_id WHERE p.id = ?` and each `FIX_PRODUCTS` row
    with `SELECT name, brand, "containerSize", "containerUnit" FROM product WHERE id = ?`. Returns
    one string per missing or differing row: `f"pantryitem {id}: expected {expected}, found
    {found}"` / `f"product {id}: …"`.
  - `_apply_data_fixes(connection) -> int` (returns the number of Products created): `UPDATE
    product SET "containerSize" = ?, "containerUnit" = ? WHERE id = ?` (BUTTER_SIZE, 3); `UPDATE
    pantryitem SET product_id = ? WHERE id = ?` (3, 6); for each `NEW_PRODUCTS` row read its
    `ingredient_id`, then `INSERT INTO product (barcode, format, name, brand, description,
    "containerSize", "containerUnit", ingredient_id, store_id, "storeOrder") VALUES (NULL, NULL,
    ?, ?, NULL, ?, ?, ?, NULL, NULL)` and `UPDATE pantryitem SET product_id = ? WHERE id = ?` with
    `cursor.lastrowid`. All values are `?` binds.
  - `_size_mismatches(connection) -> list[str]`: `SELECT p.id, p.product_id, p."containerSize",
    p."containerUnit", pr."containerSize", pr."containerUnit" FROM pantryitem p JOIN product pr ON
    pr.id = p.product_id ORDER BY p.id`; a row whose size/unit differ from its Product's is fine
    only if `KNOWN_SIZE_MISMATCHES.get(id) == (product_id, row size, row unit)`; also flag a
    `KNOWN_SIZE_MISMATCHES` row whose recorded values no longer match. Returns
    `f"pantryitem {id} ({size} {unit}) disagrees with product {pid} ({psize} {punit})"` strings.
  - `rebuild_pantryitem_table(db_path) -> bool`:
    1. `state = pantryitem_rebuild_state(db_path)`; `"rebuilt"` → print `"pantryitem: already
       rebuilt, nothing to do"`, return `False`; `"partial"` → `RuntimeError("pantryitem is in a
       partial state (some dropped columns remain); restore M4I.db.bak")`.
    2. If `product_rebuild_state(db_path) != "rebuilt"`: `RuntimeError("product is not in its F18
       shape; run scripts.rebuild_product_table first")`.
    3. Autocommit connection, `PRAGMA foreign_keys = OFF` and its read-back check, `BEGIN
       IMMEDIATE`, `old_pantry_count`, `old_product_count`.
    4. Drift guards: column set equals `set(LEGACY_COLUMNS)` (else `"… differ from the expected
       …; rolled back"`); the `index`/`trigger` SQL list for `tbl_name = 'pantryitem'` is `[]` (else
       `"pantryitem has unexpected indexes or triggers …; rolled back"`).
    5. `failures = _fix_precondition_failures(...)`; any → `RuntimeError(f"data fix preconditions
       failed: {failures}; rolled back")`.
    6. `created = _apply_data_fixes(...)`.
    7. `SELECT id FROM pantryitem WHERE product_id IS NULL ORDER BY id`; any →
       `RuntimeError(f"pantryitem rows without a product: {ids}; rolled back")`.
    8. `mismatches = _size_mismatches(...)`; any → `RuntimeError(f"size/unit check failed:
       {mismatches}; rolled back")` (every message contains "disagrees").
       *Added in Step 1's review (2026-10-18):* `_dropped_value_losses(...)` aborts with
       `"dropped-column check failed: …; rolled back"` if any row's `store` is non-NULL, its
       `brand` differs from its Product's, or its `ingredient_id` differs from its Product's
       (except the recorded row-6 repoint, `KNOWN_INGREDIENT_CHANGES`), so the drop never
       silently loses data written after the 2026-10-18 read.
    9. `PANTRYITEM_NEW_DDL`, `INSERT INTO pantryitem_new (<quoted COPIED_COLUMNS>) SELECT <same>
       FROM pantryitem`, `DROP TABLE pantryitem`, `ALTER TABLE pantryitem_new RENAME TO
       pantryitem`.
    10. `foreign_key_check` empty, else `RuntimeError("foreign_key_check failed after rebuild:
        …; rolled back")`; pantry count unchanged and product count `== old_product_count +
        created`, else `RuntimeError`.
    11. `COMMIT`; print `f"pantryitem: rebuilt ({new_count} rows copied, {created} products
        created)"`; return `True`. `finally`: the template's rollback-then-close block, verbatim.
  - `main()`: `M4I.db` missing → `sys.exit("M4I.db not found in the current directory. Run from
    backend/ as .venv/bin/python -m scripts.rebuild_pantryitem_table.")`; state `"rebuilt"` → print
    the already-rebuilt line and return (no backup needed); `assert_recent_backup()`;
    `rebuild_pantryitem_table("M4I.db")`. `if __name__ == "__main__": main()`.
- [x] Run `cd backend && .venv/bin/pytest tests/test_rebuild_pantryitem_table.py`, then the full
  `.venv/bin/pytest`. Refactor (no duplication between the helpers and the main flow) and
  re-run. Expect 0 failures and the 5 DailyNote skips.

### 2. Keep `migrate_unit_strings.py` runnable after F7 (TDD)
Make the value-normalizing script skip statements whose column no longer exists, and pin its tests
to the legacy pantryitem DDL so the Step 3 model change cannot break them.

**To-do:**
- [x] **Red:** in `backend/tests/test_migrate_unit_strings.py`, change the `temp_engine` fixture:
  after `SQLModel.metadata.create_all(engine)`, run `DROP TABLE pantryitem` and then the legacy
  pantryitem DDL (the same verbatim string as Step 1's `LEGACY_SCHEMA[5]`, as a module constant
  `LEGACY_PANTRYITEM_DDL` with a comment that it is the pre-F7 live shape). The existing inserts
  then keep working whatever the model says. Add
  `test_run_migration_skips_statements_for_missing_columns`: on a fresh `create_all` engine,
  replace pantryitem with `CREATE TABLE pantryitem (qty FLOAT NOT NULL, id INTEGER NOT NULL,
  PRIMARY KEY (id))`; `run_migration(engine)` does not raise, returns `0` for the
  `"pantryitem.containerUnit 'oz' -> 'ozm'"` label, and `capsys` shows `"skipped (no
  pantryitem.containerUnit column)"`. Run the file; the new test fails with
  `OperationalError: no such column`.
- [x] **Green:** in `backend/scripts/migrate_unit_strings.py`, add `_column_exists(connection,
  table: str, column: str) -> bool` (`PRAGMA table_info(<table>)` through `text()`; `table` comes
  only from the in-file labels). In `run_migration`, parse `table, column =
  label.split(" ", 1)[0].split(".")` and, when the column is missing, record `0`, print
  `f"{label}: skipped (no {table}.{column} column)"` and continue. Add a sentence to the
  `MIGRATION_STATEMENTS` comment that labels must start with `table.column`, and a docstring line
  that after F7 the pantryitem statement is a no-op skip. Do not change the statements.
- [x] Run `cd backend && .venv/bin/pytest tests/test_migrate_unit_strings.py`, then the full suite. (2026-10-18: file 12 passed; full suite 382 passed, 5 skipped.)

### 3. Backend model, router, seeder and backend tests (TDD)
Slim the PantryItem models, embed the Product in responses, and keep the seeder and every
backend test on the new shape. This step's commit changes the wire shape before Step 4 moves the
frontend onto it; the intermediate commit is accepted (owner decision 2026-10-18): nothing runs
the app in between (no uvicorn before Step 6, and the Vitest suites mock the API), and the PR
lands as a whole.

**To-do:**
- [x] **Red (router tests):** rewrite `backend/tests/test_pantry_router.py` around a seeded Product:
  - Helpers: keep `_seed_ingredient(client)` and `_seed_product(client, barcode="036200002506")`
    (move it to the top of the file); `_full_pantry_payload(product_id: int = 1)` returns
    `{"qty": 2, "lastStocked": "2026-05-01", "product_id": product_id}`. Every test that POSTs a
    pantry item seeds an ingredient and a product first.
  - Rewrite `test_post_pantry_item_creates`: the response has `id`, `qty`, `lastStocked`,
    `expiryDate` None, `listed` True, `product_id` 1, `room_id` None and an embedded `product`
    dict whose `name`, `brand`, `containerSize`, `containerUnit`, `ingredient_id` equal the
    seeded Product's; and has none of the keys `containerSize`, `containerUnit`, `brand`,
    `store`, `ingredient_id` at the top level.
  - Replace `test_post_pantry_item_missing_ingredient_id_returns_422` with
    `test_post_pantry_item_missing_product_id_returns_422`.
  - Replace `test_post_pantry_item_with_optional_fields_round_trips` with an `expiryDate` +
    `room_id` round-trip; rewrite `test_get_pantry_item_by_id_returns_full_shape` to the exact
    new dict (including the embedded product).
  - `test_put_pantry_item_partial_preserves_unspecified_fields`: PUT `{"qty": 5}`, assert
    `lastStocked`, `expiryDate`, `product_id`, `room_id` unchanged.
    `test_put_pantry_item_explicit_null_clears_optional_fields`: clear `expiryDate` and `room_id`.
  - Delete the explicit-null `containerSize`/`containerUnit`/`ingredient_id` tests, the orphan
    `ingredient_id` 409 tests, the zero/negative `containerSize` tests and the invalid/packaging
    `containerUnit` tests. Add `test_put_pantry_item_explicit_null_product_id_returns_422`
    (detail mentions `product_id cannot be null`) and
    `test_post_pantry_item_ignores_removed_fields` (POST with extra `containerSize`, `brand`,
    `ingredient_id`: 200, and the response has no such top-level keys).
  - Update every 409 assertion's detail to `"Referenced product or room does not exist."`.
  - Filter tests (`filters_by_product_id`, `filters_by_barcode`, …): seed one more Product
    (barcode `"0000000000017"`; it is id 2, or id 3 in `filters_by_barcode`, which already seeds
    two) and point every formerly product-less row at it; the barcode/product filters must
    still return only the targeted Product's rows.
  - Add `test_delete_pantry_item_returns_embedded_product`: DELETE returns 200 with the embedded
    `product` name.
  - Add `test_get_pantry_items_embeds_product`: seed an ingredient, a Product and a pantry row;
    `GET /pantry_items/` returns each row with an embedded `product` dict whose `name` equals the
    seeded Product's.
  - Add `test_put_pantry_item_changing_product_id_embeds_new_product`: seed an ingredient and two
    Products (the second posted directly to `POST /product` with barcode `"0000000000017"` and
    name `"Black Beans"`, since `_seed_product` always names its Product "Spaghetti Sauce"), POST
    a row on Product 1, PUT `{"product_id": 2}`; the response's `product.id == 2` and
    `product.name == "Black Beans"`.
  - Update `backend/tests/test_rooms_router.py` `_pantry_payload_in_room(room_id)` to
    `{"qty": 1, "lastStocked": …, "product_id": 1, "room_id": room_id}` and seed an ingredient
    and a product (`POST /ingredient`, `POST /product` like the pantry helpers) in the two tests
    that use it.
  - `backend/tests/test_products_router.py::test_delete_product_referenced_by_pantry_item_returns_409`:
    slim its pantry payload to `{qty, lastStocked, product_id}`.
  - `backend/tests/test_ingredients_router.py::test_delete_ingredient_with_referenced_pantry_item_returns_409`:
    rename to `test_delete_ingredient_with_referenced_product_returns_409` and make the reference
    a Product (`POST /product` with `ingredient_id` 1); assert the existing 409 detail.
  - Run `cd backend && .venv/bin/pytest tests/test_pantry_router.py tests/test_rooms_router.py
    tests/test_products_router.py tests/test_ingredients_router.py` and confirm the new-shape
    tests fail.
- [x] **Green (model):** in `backend/models/pantry.py`:
  - `PantryItemBase` fields, in this order (it fixes the DDL column order): `qty: float =
    Field(ge=0)` (keep its comment, reworded: need is required − qty × the Product's package
    size; the comment must not name the dropped columns, which Step 7 greps for),
    `lastStocked: date`, `expiryDate: date | None = None`, `listed: bool = True` (keep the
    soft-delete comment), `product_id: int = Field(foreign_key="product.id")`, `room_id: int |
    None = Field(default=None, foreign_key="room.id")`.
  - `PantryItem(table=True)`: keep `id` and the `lastStocked` `sa_column` override; replace the
    `ingredient` Relationship with `product: "Product" = Relationship()` (comment: lets seeders
    link by attribute so the UnitOfWork inserts the Product first).
  - `PantryItemPublic(PantryItemBase)`: `id: int` and `product: ProductPublic` (import
    `ProductPublic` from `.product` at runtime; add a one-line comment that `product.py` never
    imports `pantry.py`).
  - `PantryItemUpdate`: `qty`, `lastStocked`, `expiryDate`, `listed`, `product_id: int | None =
    None`, `room_id`; the reject-null validator lists `"qty", "product_id", "lastStocked",
    "listed"`.
  - Remove the now-dead imports `get_args`, `ContainerUnit`, `values_stored_enum` and the
    `TYPE_CHECKING` `Ingredient` import; keep `Column, Date` (the `lastStocked` override uses
    them); add a `TYPE_CHECKING` import of `.product.Product` for the Relationship annotation.
- [x] **Green (router):** in `backend/routers/pantry.py`: `_integrity_detail` returns
  `"Referenced product or room does not exist."` and its comment names `product_id`/`room_id`
  only. `delete_pantry_item` builds `public = PantryItemPublic.model_validate(item)` before
  `session.delete(item)`/`commit()` and returns `public` (the embedded product cannot load from a
  deleted, expired instance). The other handlers keep returning ORM objects; `response_model`
  reads `item.product` through the Relationship. In `backend/routers/ingredients.py`, update the
  comment near line 21 that lists PantryItem among the FKs into Ingredient (only
  RecipeIngredientLink and Product remain).
- [x] **Green (seeder):** in `backend/app.py`:
  - `instantiate_db_products(session, ingredients: dict[str, Ingredient])` also returns
    `"strawberries": Product(name="Strawberries", containerSize=8, containerUnit="ozm",
    ingredient=ingredients["strawberries"])` and `"kerrygold_butter": Product(name="Kerrygold
    butter", brand="Kerrygold", containerSize=8, containerUnit="tbsp",
    ingredient=ingredients["butter"])` (barcode-less, mirroring the rebuild's fixes 2 and 4).
    Update its docstring. Update both call sites: the lifespan (`products =
    instantiate_db_products(session, ingredients)`, `app.py` ~line 290) and
    `tests/test_deferred_features.py` (~line 96). Re-grep `grep -rnE --exclude-dir=.venv
    "instantiate_db_(products|pantry)\(" backend` and confirm every call passes `(session,
    ingredients)` / `(session, products, rooms)` (no test exercises the lifespan's calls, and its
    `except` would swallow a TypeError).
  - `instantiate_db_pantry`: rows become `PantryItem(qty=2, lastStocked=date(2024, 6, 1),
    expiryDate=date(2024, 6, 14), product=products["strawberries"])`, `PantryItem(qty=0.5,
    lastStocked=date(2024, 6, 1), product=ragu, room_id=rooms["Pantry"].id)`,
    `PantryItem(qty=4, lastStocked=date(2024, 6, 1), product=products["kerrygold_butter"])`.
    Keep the `session.flush()` (still needed for the raw `room_id`) and reword its comment;
    delete the stale "design decision (a)/(b)" comment. `ingredients` is no longer used in
    `instantiate_db_pantry`: drop the parameter (new signature `instantiate_db_pantry(session,
    products, rooms)`) and update its callers (lifespan and `test_deferred_features.py`) in the
    same edit. Update the `instantiate_db_ingredients` comment (~line 33) that says the pantry
    seed references ingredients, the `instantiate_db_sample_recipe_ingredients` docstring phrase
    "whose return value feeds the pantry seed" (it now feeds the product seed), and add
    `product=` to the lifespan's relationship-attr comment (`ingredient=, recipe_kind=, user=,
    recipe=`).
  - `tests/test_deferred_features.py`: rename `test_pantry_seed_container_units_are_valid_enum_members`
    to `test_pantry_seed_rows_reference_products`: 3 rows, each `item.product` is not None, and
    each `item.product.containerUnit` is a ContainerUnit value. Also reword the comment in
    `test_ingredient_each_unit_conversion_is_deferred` (`being valid
    PantryItem/Product.containerUnit entries`) to `Product.containerUnit`, and reword the
    renamed test's leading comment to describe the Product seed rows.
- [x] One-off DDL check (no permanent test, since later features change pantryitem): run
  `cd backend && .venv/bin/python -c 'from sqlalchemy.schema import CreateTable; from
  sqlalchemy.dialects import sqlite; import models; print(repr(str(CreateTable(models.PantryItem.__table__).compile(dialect=sqlite.dialect())).strip()))'`
  and confirm it equals Step 1's `PANTRYITEM_NEW_DDL` with `pantryitem_new` read as `pantryitem`.
  On a difference, fix the model's field order (never the frozen DDL, which matches the
  approved prototype) and re-run.
- [x] Run `cd backend && .venv/bin/pytest`. Expect 0 failures and the 5 DailyNote skips. (2026-10-18: red run 27 failed / 100 passed across the four router files; DDL check printed the model DDL equal to `PANTRYITEM_NEW_DDL` with `pantryitem_new` read as `pantryitem`; full suite 373 passed, 5 skipped after review fix that folded the duplicate product+room round-trip test into the expiry+room one.)

### 4. Frontend: types, pantry table, Edit modal, scan flow and Create modal (TDD)
Move the frontend onto the slim, Product-embedding shape everywhere, and give the Create modal's
"Add to Pantry" section a Product picker with an inline barcode-less create. One step, so the
commit is green on typecheck (the type change breaks the Create modal until it is rewritten).

**To-do:**
- [x] **Types:** in `frontend/types/MealPlanTypes.ts`: `PantryItemBase` = `{ qty: number;
  expiryDate?: string | null; lastStocked: string; listed?: boolean; product_id: number;
  room_id?: number | null }`; `PantryItem extends PantryItemBase { id: number; listed: boolean;
  product: Product }`; `PantryItemCreate = PantryItemBase`; `PantryItemUpdate` = `{ qty?;
  lastStocked?; expiryDate?: string | null; listed?; product_id?: number; room_id?: number | null
  }` (keep each field's existing type where unchanged). Rewrite the stale comments (header block
  lines ~11–28 "containerized, purchaseable qtys of Ingredients", the `{containerSize}x …`
  format comment, `product_id`'s "set when created via barcode scan", and the `PantryItemUpdate`
  header comment, whose nullable fields are now `expiryDate`/`room_id` only) to say a pantry row is
  stock of a Product, whose size/unit/brand/ingredient it reads. Match each type field to the
  backend wire names exactly.
- [x] **Red (Pantry.test.tsx):** in `frontend/components/Pantry/__tests__/Pantry.test.tsx`, add
  Product fixtures `sauceProduct` `{id 1, name 'Ragu Sauce', brand 'Ragu', containerSize 24,
  containerUnit 'fl oz', ingredient_id 7}`, `beansProduct` `{id 2, name 'Black Beans', brand
  'Goya', containerSize 15, containerUnit 'fl oz', ingredient_id 8}`, `candleProduct` `{id 3,
  name 'Candle', brand 'Keystone', containerSize 7, containerUnit 'fl oz', ingredient_id null}`,
  and rebuild `sauceItem`/`beansItem`/`archivedItem` as `{id, qty, lastStocked, listed, room_id,
  product_id, product}` (no removed fields; sauceItem on sauceProduct, beansItem and
  archivedItem on beansProduct). Change the `beforeEach` ingredients mock entry 7 to `{ id: 7,
  name: 'marinara', qualifiers: ['pasta'] }` so each search query below matches through one
  source only. `renderPantry` awaits `'Ragu Sauce'`. Update every name expectation (`'sauce'` →
  `'Ragu Sauce'`, `'beans'` → `'Black Beans'`, modal title `'Edit Ragu Sauce'`). Edit-modal
  tests: in "opens the edit modal and PUTs the edited fields" drop the `Store`
  `fireEvent.change`; the PUT payload is exactly `{qty, room_id, lastStocked, expiryDate}`; in
  "sends room_id: null when the Room select is changed to 'No room'" the payload becomes exactly
  `{ qty: 0.5, room_id: null, lastStocked: '2026-07-01', expiryDate: null }`; delete "rejects a zero container size", "shows a selected nonstandard containerUnit option"
  and "renders containerUnit options …"; add "shows the product's brand, size and unit
  read-only in the edit modal", scoped to the modal (`const modal =
  within(screen.getByRole('heading', { name: 'Edit Ragu Sauce' }).closest('form') as
  HTMLElement)`, since the table row also shows `24 fl oz`): `modal.getByText('Ragu · 24 fl
  oz')` (the exact text of the single read-only `<p>` pinned in the Edit-modal Green box; an
  unanchored `/Ragu/` would also match the heading `Edit Ragu Sauce` inside the same form), and
  no input labelled `Container Size`/`Brand`/`Store`. New
  search tests, each query matching through one source only: "searches by product name"
  (`'black'` shows only Black Beans), "searches by brand" (`'goya'` shows only Black Beans),
  "searches by ingredient name" (`'marinara'` shows only Ragu Sauce), "searches by ingredient
  qualifier" (`'pasta'` shows only Ragu Sauce), and "keeps rows whose product has no
  ingredient" (a `candleItem` `{id 14, qty 1, lastStocked: '2026-07-21', listed: true, room_id:
  null, product_id: 3, product: candleProduct}`, supplied only in that test via
  `mockedPantry.getPantryItems.mockResolvedValue([sauceItem, beansItem, candleItem])`, renders
  with an empty query and matches `'candle'`). The Container Size column shows `24 fl oz` from the embedded product. Run
  `npx vitest run frontend/components/Pantry/__tests__/Pantry.test.tsx` and confirm failures.
- [x] **Green (_Pantry.tsx):** in `frontend/components/Pantry/_Pantry.tsx`: the Item cell renders
  `item.product.name`; the Container Size cell renders `` `${item.product.containerSize}
  ${item.product.containerUnit}` ``; the search filter (lines ~52–71) builds `[item.product.name,
  item.product.brand, ingredient?.name, ...(ingredient?.qualifiers ?? [])]` with `ingredient =
  ingredients.find(ing => ing.id === item.product.ingredient_id)`, drops nullish entries, and
  matches a case-insensitive substring; an empty query matches every row (delete the `if
  (!ingredient) return false` guard). Pass `item={editItem}` to `EditPantryItemModal` without
  the `itemName` prop. Reword the row-key comment above `filteredPantryItems.map` to say rows are
  keyed by id because one Product can have several pantry rows (per room, or added again by the
  scan flow).
- [x] **Green (EditPantryItemModal.tsx):** remove the `containerSize`, `containerUnit`, `brand`,
  `store` state, validation, inputs and payload keys, and the `itemName` prop (header reads
  `Edit {item.product.name}`). Add one read-only `<p>` under the header whose whole text is
  `` {`${item.product.brand ? `${item.product.brand} · ` : ''}${item.product.containerSize} ${item.product.containerUnit}`} ``
  (one template literal, so it renders as a single text node, e.g. `Ragu · 24 fl oz`), styled
  with `labelClasses` from `formStyles.ts`. The PUT body is `{qty, room_id (''→null),
  lastStocked, expiryDate: expiryDate || null}`. Update the header comment (lines ~10–12). Remove
  the `containerUnitOptions` import (its only uses are in the deleted unit select) and drop
  `PantryItemUpdate` from the `@/types/MealPlanTypes` import (its only use is the deleted
  `containerUnit` cast); keep `PantryItem`, `Room`, `inputClasses` and `labelClasses`.
- [x] **Red (ScanModal.test.tsx):** in
  `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx`, rebuild `raguInstance` as
  `{id 11, product_id 1, room_id 1, qty 0.5, lastStocked, listed true, product: ragu}`. The
  create-flow assertion becomes `createPantryItem` called with exactly `{ product_id: 9, qty: 1,
  room_id: null, lastStocked: expect.any(String) }`, and its `createPantryItem.mockResolvedValue`
  literal drops `ingredient_id: 42`; the add-another assertion becomes exactly `{ product_id:
  1, qty: 1, room_id: null, lastStocked: expect.any(String) }` (the forms' defaults). Replace
  "refuses to add an instance of a product with no ingredient link" with "adds an instance of an
  ingredient-less product" (product `ingredient_id: null`; `createPantryItem` called with
  exactly `{ product_id: 1, qty: 1, room_id: null, lastStocked: expect.any(String) }` and no
  error text). Run the file and confirm failures.
- [x] **Green (_ScanModal.tsx):** in `addInstance` delete the `product.ingredient_id == null`
  guard and its comment; both `createPantryItem` payloads (in `addInstance` and
  `createProductAndInstance`) become `{ product_id, qty, room_id, lastStocked }`. Update the
  stale comments (header "(product + required ingredient link + first instance)" keeps "required
  ingredient link" only for the product create, which F20 changes; the "container size/unit +
  brand copied, ingredient link inherited" comment goes). `InstanceList.tsx`,
  `BarcodeResult.tsx` and `ProductCreateForm.tsx` need no change beyond what typecheck demands.
- [x] **Other fixtures and mocks:** `frontend/components/Utils/__tests__/RoomManager.test.tsx`
  pantry literal → `{id 11, product_id 1, room_id 1, qty 0.5, lastStocked, listed true, product:
  {id 1, name 'Ragu Sauce', containerSize 24, containerUnit 'fl oz'}}`. In
  `frontend/assets/database.ts` delete the unused `samplePantryItems` and `samplePantry` arrays
  (only `sampleGrocery` is imported, by `M4I.tsx`) together with the NOTE comment block above
  each; remove `PantryItem` from the line-1 type import and delete the `import { addDays } from
  'date-fns'` line (both are used only by the deleted arrays); and drop the trailing
  "(mirrors the `samplePantryItems` note)" from the `sampleMeals` NOTE comment (end that
  sentence at "touched."), so no `samplePantry` text remains. That `addDays` import was the
  codebase's only `date-fns` use (owner decision 2026-10-18: remove the dependency): confirm
  `grep -rn --include=*.ts --include=*.tsx "date-fns" frontend` prints nothing, then run `npm
  uninstall date-fns` from the repo root (it updates `package.json` and `package-lock.json`;
  `@mui/x-date-pickers` lists it only as an optional peer, and the app uses `AdapterDayjs`). If
  the sandbox blocks the registry, run it with `registry.npmjs.org` allowed.
- [x] **Red (CreatePantryItemModal.test.tsx):** in
  `frontend/components/Pantry/CreatePantryItemModal/__tests__/CreatePantryItemModal.test.tsx`, add
  `vi.mock('@/api/productsAPI', () => ({ productsAPI: { getProducts: vi.fn(), createProduct:
  vi.fn() } }))` with `getProducts` resolving two Products (`Ragu Sauce` id 1, `Black Beans` id
  2); set that resolved value in the file's `beforeEach` (`vi.mocked(productsAPI.getProducts)
  .mockResolvedValue([...])`), not in the factory or a single test, because the `afterEach`'s
  `clearAllMocks`/`restoreAllMocks` do not reset `vi.fn()` implementations in Vitest 4. Every
  test that submits calls `fillRequiredFields()` first (the ingredient name is `required`, so
  jsdom blocks the submit otherwise), and does so before choosing `+ New product`, so the name
  prefill has a value. Tests:
  - "lists existing products in the pantry section": checking "Add to Pantry" loads products once;
    the `select[name=product]` has an empty "Choose a product" option, both products labelled
    `` `${name}${brand ? ` · ${brand}` : ''} (${containerSize} ${containerUnit})` `` sorted by
    name, and a `+ New product` option.
  - "stocks an existing product": with `checkDBForIngredient` resolving an existing id (e.g.
    5), fill the ingredient, pick `Ragu Sauce`, qty 2, submit → `createProduct` not called;
    `createPantryItem` called with exactly `{product_id: 1, qty: 2, lastStocked:
    expect.any(String), expiryDate: null}` (qty a number; the modal has no expiry input).
  - "creates a barcode-less product then stocks it": with `checkDBForIngredient` resolving an
    existing id (e.g. 5), choose `+ New product`; the name input (`input[name=productName]`)
    defaults to the ingredient name; set brand `Goya`, size `15`, unit `fl oz`; submit →
    `createProduct` called with `{name, brand: 'Goya', containerSize: 15, containerUnit: 'fl
    oz', ingredient_id: 5}`, then `createPantryItem` with the created id.
  - "requires a product when adding to pantry": submit with "Choose a product" → neither
    `createProduct` nor `createPantryItem` is called and an error message shows.
  - "rejects a new product with a blank name or non-positive size": choose `+ New product`; with
    the name cleared to blank, submit → no API call (`checkDBForIngredient`, `createProduct`,
    `createPantryItem` all uncalled) and the `formError` message shows; then with a name but
    size `0` (and again `-1`), submit → still no API call and the `formError` message shows.
  - "shows an inline error when products fail to load and still offers + New product":
    `getProducts` rejects; check "Add to Pantry" → an inline error message shows, and
    `select[name=product]` still offers `+ New product` (no product options).
  - "keeps the created product when the pantry POST fails, so a retry only stocks it": with
    `checkDBForIngredient` resolving an existing id (e.g. 5), `createProduct` resolves `{id: 9, …}`; `createPantryItem` rejects once, then resolves. Choose
    `+ New product`, fill it, submit → the `formError` message `Product saved, but the pantry
    entry failed — submit again to retry.` shows and the submit button is re-enabled (loading
    reset). Submit again → `createProduct` was called exactly once in total, and the second
    `createPantryItem` call has `product_id: 9`.
  - Keep "renders containerUnit options from containerUnitOptions …" but, after checking Add to
    Pantry, choose `+ New product` (`fireEvent.change` on `select[name=product]` with value
    `'new'`) and target the new-product unit select (`select[name=productContainerUnit]`), and keep the date-picker, spinner and
    dismiss tests (updated for the new fields).
  - Run the file and confirm failures.
- [x] **Green:** in `frontend/components/Pantry/CreatePantryItemModal/_CreatePantryItemModal.tsx`:
  - Imports: add `productsAPI` from `@/api/productsAPI` and the `Product`/`ProductCreate`
    types from `@/types/MealPlanTypes`; keep `PantryItemCreate` by typing the createPantryItem
    payload with it; keep `containerUnitOptions` (it moves to the new-product unit select) and
    `massUnits`/`volumeUnits` while the ingredient section uses them.
  - Replace `pantryFormDataClean`'s `ingredient_id`, `containerSize`, `containerUnit`, `brand`,
    `store` with `productChoice: string` (`''`, a product id, or `NEW_PRODUCT = 'new'`), and add
    `newProduct: { name: string; brand: string; containerSize: string; containerUnit:
    ProductCreate['containerUnit'] }` (defaults `''`, `''`, `'1'`, `'ea'`; `ContainerUnit` is
    not exported from MealPlanTypes, so use `ProductCreate['containerUnit']` as
    `ProductCreateForm.tsx` does). Keep `qty`, `lastStocked`, `expiryDate` (always `null`: the
    modal has no expiry input). Type the form state with a local form type, not
    `PantryItemCreate` (which now requires `product_id`).
  - Names and handlers: the select is `name="product"` with its own `onChange` setting
    `productChoice` (when it becomes `NEW_PRODUCT` and `newProduct.name` is blank, set
    `newProduct.name` to the current ingredient name). The new-product inputs are
    `name="productName"`, `name="productBrand"`, `name="productContainerSize"` and
    `name="productContainerUnit"`, each with its own `onChange` setting the matching
    `newProduct` field. `updateFormData` routes only names that are keys of the form state, so
    none of these go through it; each of these handlers therefore also calls `setFormError(null)`
    itself (today only `updateFormData` and the start of `handleSubmit` clear it). The Product
    select and the four new-product inputs carry no `required`, `min` or `step` attributes:
    their validation lives only in `handleSubmit` (jsdom honours constraint validation on
    submit, see the `fillRequiredFields` comment in the test file), so the `formError` paths
    stay reachable.
  - Errors: reuse the existing `formError` state (`const [formError, setFormError] =
    useState<string | null>(null)`) for every pantry-section error; add no new error state. Its
    render line, `{formError && <p className="text-red-500 text-sm mt-1">{formError}</p>}`, sits
    today inside the container-size block being removed: move it into the pantry section, under
    the Product select / new-product inputs. Delete the old `containerSize <= 0` check in
    `handleSubmit` (replaced by the new-product size check below).
  - Load products in a `useEffect` keyed on `showPantryForm`: whenever the pantry section is
    shown and the list is not loaded yet, call `productsAPI.getProducts()` (store in state,
    sorted by name; a load failure sets `formError` to an inline message, leaves the list
    unloaded and offers only `+ New product`). This covers both toggle paths (the checkbox's
    `handleCheckboxChange` and the label's own `onClick`), and closing and re-opening the
    section after a failure retries. Add a Red test "loads products when the section is opened
    from the label" (click the `Add to Pantry` label text; `getProducts` called once) and extend
    the load-failure test: `getProducts` rejects once then resolves; toggling the section closed
    and open loads the products.
  - Render the Product select and, for `+ New product`, inputs for name (value is
    `newProduct.name` only; it is prefilled once by the select's `onChange` per "Names and
    handlers", never by a render-time fallback), brand, container size and the unit select built from
    `containerUnitOptions` (the existing unit select markup moves here). Remove the old
    container size/unit, brand and store inputs. Keep the "Number of Containers" qty input and
    the existing Stocked-on DatePicker (no expiry picker is added).
  - `handleSubmit`: when the pantry section is shown, validate first (a product choice is
    required; for a new product, a non-blank name and a size > 0) and show an inline error
    through `setFormError` without any API call. Then resolve the ingredient id as today
    (stocking an existing Product still resolves or creates the typed ingredient, by design: the
    modal is "Add New Ingredient"); `productId = Number(productChoice)` or, for a new product,
    `(await productsAPI.createProduct({ name: name.trim(), brand: brand.trim() || undefined,
    containerSize: Number(containerSize), containerUnit, ingredient_id: ingredientId })).id`.
    After `createProduct` succeeds and before calling `createPantryItem`, add the created Product
    to the loaded products list (keeping the name sort) and set `productChoice` to its id, so a
    later resubmit takes the existing-Product path (when the load failed and no list is loaded,
    keep the list unloaded, so a reopen still retries the load, and render the created Product
    as the select's only product option until a load succeeds). Then `pantryAPI.createPantryItem({
    product_id: productId, qty: Number(qty), lastStocked, expiryDate: expiryDate || null })`.
    Keep the existing success path (refresh + close) and error path (`console.error`; the
    `finally` resets loading). In the catch, if a Product was created in this submit, set
    `formError` to `Product saved, but the pantry entry failed — submit again to retry.`;
    otherwise set it to the error message.
  - Keep MUI only for the existing Stocked-on DatePicker; new inputs use the modal's existing
    class strings.
- [x] Run `npm run test`, `npm run typecheck` and `npm run lint` from the repo root: all zero
  errors and failures. (2026-10-18: Red runs confirmed failures per box (Pantry 28/28, ScanModal 3, Create modal 10); `npm uninstall date-fns` run with registry.npmjs.org allowed; final gate vitest 30 files / 255 tests passed, typecheck 0 errors, lint 0 errors/0 warnings, backend pytest 373 passed / 5 skipped. Review fixes: Pantry.test ingredient 8 renamed `legumes` so `black` matches only the product name; created Products merged into the picker options regardless of load timing; load-failure message cleared on a successful retry; typed `updateNewProduct`; `event` param names; Edit-modal read-only line wrapped for margin; extra no-error assertion in ScanModal test.)

### 5. Docs and META-PLAN couplings
Bring the written rules in line with the new shape.

**To-do:**
- [x] `CLAUDE.md`: in "The live database", name `rebuild_pantryitem_table.py` beside the
  template and the legacy-copy order (`migrate_unit_strings` → `rebuild_product_table` →
  `rebuild_pantryitem_table`); rewrite the seeding sentence (`PantryItem` links its Product by
  relationship; only `room_id` is a raw FK, so the seeder still flushes before setting it); in
  "Unit columns", say `Product.containerUnit` only.
- [x] Root `README.md` (~line 128, the table-rebuild paragraph): add
  `scripts/rebuild_pantryitem_table.py` (F7) and the legacy-copy run order.
- [x] `backend/README.md` "Data migrations": after the `rebuild_product_table.py` paragraph, add
  that `scripts/rebuild_pantryitem_table.py` (F7) runs the same way (`.venv/bin/python -m
  scripts.rebuild_pantryitem_table`, same fresh-`M4I.db.bak` gate, before the backend starts),
  and give the legacy-copy run order (`migrate_unit_strings` → `rebuild_product_table` →
  `rebuild_pantryitem_table`).
- [x] `backend/enums.py` docstrings/comments at lines ~3–4, ~57, ~79: `Product.containerUnit`
  only (line ~79 says `PantryItem/Product`), and drop `models/pantry.py` from the "wired in"
  list.
- [x] `plans/META-PLAN.md`: in F20's section and in *Dependencies & couplings*, record that F7
  made `pantryitem` Product-only, so F20's ingredient-less path needs no pantry change and
  `addInstance` already accepts ingredient-less Products (keep F20's scope otherwise). In
  *Dependencies & couplings*, also record that from F7's live migration until F7 merges,
  `backend/M4I.db` is in F7 shape, so a branch without F7 (F19 included) must not start the
  backend; F19 rebases on F7's merge before running the app. Do not
  touch the Status ledger, Baseline or F7's own section (the fold-back does).
- [x] Verify: ``grep -nE 'PantryItem`?/`?Product|PantryItem\.product_id|models/pantry\.py'
  CLAUDE.md backend/enums.py backend/tests/test_deferred_features.py`` prints nothing (exit 1 is
  the pass; before the edits it prints every stale line in those files);
  `grep -c "rebuild_pantryitem_table" CLAUDE.md README.md backend/README.md` prints a non-zero
  count for all three files. (2026-10-18: stale grep printed nothing, exit 1; counts CLAUDE.md 1, README.md 1, backend/README.md 1; backend pytest 373 passed / 5 skipped. `test_deferred_features.py` already matched no stale pattern. Review fixes: run-order sentences now say a pre-F18/F7 database, the module form for all three scripts and a fresh backup before each writing script (each is a no-op once migrated); enums.py first docstring line says product; META-PLAN F20 paragraph re-wrapped.)

### 6. Back up and migrate the live database
Rehearse the rebuild on a copy, then run it on the real `backend/M4I.db` before the backend ever
starts on this branch (invariant 3), and record the result here.

Every command runs from `backend/` (start each Bash call with `cd backend && ` from the repo root).
Fenced blocks inside boxes are indented for the list: run them with the 2-space indent removed.
Reads open the file read-only (`mode=ro`) and print ids and counts only, never row contents. Never
delete `M4I.db`, and never write it except through the live-rebuild box (and `## Rollback`, only on
the owner's instruction). Every stop uses the UNRESOLVED form: leave the box unticked, write
`UNRESOLVED — requires user decision/action: <what + evidence>` directly under it, end your final
report with that same line, and stop. On a later run where the box passes, delete its marker line
before ticking it.

**State read** (the resume key):
```sh
.venv/bin/python -c 'import sqlite3; c=sqlite3.connect("file:M4I.db?mode=ro", uri=True); cols={r[1] for r in c.execute("pragma table_info(pantryitem)")}; d={"containerSize","containerUnit","brand","store","ingredient_id"}; print("no pantryitem table" if not cols else "rebuilt" if not cols&d else "legacy" if d<=cols else "partial")'
```
**Resume guard**, in boxes marked with it: run the State read; on `rebuilt`, tick the box as
`N/A — live pantryitem already rebuilt (<YYYY-MM-DD>)` and go on; on `partial`, `no pantryitem
table` or an error, stop with the UNRESOLVED form quoting the output; on `legacy`, do the box.

**Post-check run** (every box that runs the **Post-check script**): `mktemp -d
"${TMPDIR:?}/f7-postcheck.XXXXXX"` (note the path `<P>`), write the **Post-check script** below
verbatim to `<P>/f7_postcheck.py`, run `PYTHONPATH=. .venv/bin/python <P>/f7_postcheck.py
<target> M4I.db.pre-f7-migration`, then `rm -rf -- <P>`. It must print `post-checks: all pass`
and exit 0.

**To-do:**
- [x] **Gate: the backend is stopped (owner confirmation).** If the line `Owner confirmed backend
  stopped: <date>` is not directly under this box, leave it unticked, write directly under it
  `UNRESOLVED — requires user decision/action: confirm the backend (uvicorn) is stopped and won't be started until Step 7's live re-check has passed`,
  end your final report with that same line, and stop. Orchestrator: when the owner confirms,
  replace the marker with `Owner confirmed backend stopped: <YYYY-MM-DD>` and resume. With the
  line present: run `ls M4I.db-journal M4I.db-wal 2>/dev/null || true` (must print nothing, else
  stop naming the file) and tick. Never start or kill a process.
  Owner confirmed backend stopped: 2026-10-18
  (2026-10-18: journal/WAL check printed nothing.)
- [x] **State check.** Run the State read. `legacy`: tick and continue. `rebuilt`: tick, tick the
  preserve, backup, snapshot, rehearsal and live-rebuild boxes as `N/A — live pantryitem already
  rebuilt (<YYYY-MM-DD>)`, and continue at the live post-check. Anything else: stop (UNRESOLVED).
  (2026-10-18: printed `legacy`.)
- [x] **Preserve any existing backup** (Resume guard):
  ```sh
  .venv/bin/python -c "import os; src, dst = 'M4I.db.bak', 'M4I.db.bak.pre-f7-2026-10-18'; print(dst + ' already exists; left as is' if os.path.exists(dst) else (os.rename(src, dst) or 'preserved ' + src + ' as ' + dst) if os.path.exists(src) else 'no prior ' + src + '; nothing to preserve')"
  ```
  Record the printed line. (2026-10-18: `preserved M4I.db.bak as M4I.db.bak.pre-f7-2026-10-18`.)
- [x] **Fresh online backup, then compare with live** (Resume guard). Run
  `.venv/bin/python -c "import sqlite3; s=sqlite3.connect('M4I.db'); d=sqlite3.connect('M4I.db.bak'); s.backup(d); d.close(); s.close()"`,
  then the read-only **comparison one-liner** (argument: the copy to compare):
  ```sh
  .venv/bin/python -c "
  import sqlite3, sys
  def facts(path):
      c = sqlite3.connect('file:' + path + '?mode=ro', uri=True)
      q = lambda sql: c.execute(sql).fetchall()
      return {'tables': sorted(r[0] for r in q(\"select name from sqlite_master where type='table'\")),
              'pantryitem ids': [r[0] for r in q('select id from pantryitem order by id')],
              'pantryitem product_ids': [r[0] for r in q('select product_id from pantryitem order by id')],
              'product ids': [r[0] for r in q('select id from product order by id')],
              'foreign_key_check': q('pragma foreign_key_check')}
  live, copy = facts('M4I.db'), facts(sys.argv[1])
  print('live  ', live)
  print('copy  ', copy)
  sys.exit(0 if live == copy else sys.argv[1] + ' does not match live')
  " M4I.db.bak
  ```
  It must exit 0 with equal lines and an empty `foreign_key_check`; the expected live line has
  pantryitem ids `[1..7]`, product_ids `[None, None, None, 2, 3, 4, 3]` and product ids
  `[2, 3, 4]`. Otherwise stop (UNRESOLVED, quoting the output). Record the `live` line under
  `## Status` as `Pre-migration live facts (<YYYY-MM-DD>): …`. (2026-10-18: exit 0, live == copy, matches the expected line.)
- [x] **Pre-migration snapshot** (Resume guard). Write the rollback source
  `M4I.db.pre-f7-migration`, which nothing but this box writes (append the argument `refresh`
  after the closing `"` when the line `Refresh: stale-backup re-entry <date>` is directly under
  this box):
  ```sh
  .venv/bin/python -c "
  import os, sqlite3, sys
  dst = 'M4I.db.pre-f7-migration'
  refresh = sys.argv[1:] == ['refresh']
  live = sqlite3.connect('file:M4I.db?mode=ro', uri=True)
  cols = {r[1] for r in live.execute('pragma table_info(pantryitem)')}
  if not {'containerSize', 'containerUnit', 'brand', 'store', 'ingredient_id'} <= cols:
      sys.exit('live pantryitem is not legacy; ' + dst + ' left as is')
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
  Then run the comparison one-liner with `M4I.db.pre-f7-migration`. If the block printed
  `already exists; left as is` and the comparison exits 1, re-run the block once with `refresh`
  and compare again. It must exit 0, else stop (UNRESOLVED). Delete any `Refresh: …` line, and set
  the `## Status` line `Rollback snapshot: backend/M4I.db.pre-f7-migration (<printed line>,
  <YYYY-MM-DD>)`. (2026-10-18: `wrote M4I.db.pre-f7-migration from live M4I.db (legacy)`; comparison exit 0.)
- [x] **Rehearse on a copy** (Resume guard):
  ```sh
  B="$PWD"; R="${TMPDIR:?}/f7-rehearsal"; rm -rf "$R" && mkdir -p "$R" && .venv/bin/python -c "import sqlite3,sys; r=sys.argv[1]; s=sqlite3.connect('file:M4I.db.pre-f7-migration?mode=ro', uri=True); d=sqlite3.connect(r+'/M4I.db'); s.backup(d); b=sqlite3.connect(r+'/M4I.db.bak'); d.backup(b); b.close(); d.close(); s.close()" "$R" && (cd "$R" && PYTHONPATH="$B" "$B/.venv/bin/python" -m scripts.rebuild_pantryitem_table)
  ```
  Expect `pantryitem: rebuilt (7 rows copied, 3 products created)`. Do the **Post-check run**
  with `<target>` = `"${TMPDIR:?}/f7-rehearsal/M4I.db"`. Then re-run the module there with the
  self-contained command `B="$PWD"; R="${TMPDIR:?}/f7-rehearsal"; test -f "$R/M4I.db" && (cd "$R"
  && PYTHONPATH="$B" "$B/.venv/bin/python" -m scripts.rebuild_pantryitem_table)` (from
  `backend/`; never rely on variables from an earlier call): it must print `pantryitem: already
  rebuilt, nothing to do`. Record the outputs, then `rm -rf
  "${TMPDIR:?}/f7-rehearsal"` (it holds household data). On any failure, quote the output, remove
  the rehearsal dir (and `<P>`), and stop (UNRESOLVED): live is untouched, and the defect is in
  Step 1's script or Step 3's model. On resume, fix the script/model and its tests, run
  `.venv/bin/pytest`, and re-run this box; this step's commit carries the fix.
  (2026-10-18: rebuild printed `pantryitem: rebuilt (7 rows copied, 3 products created)`; post-check `post-checks: all pass`, exit 0; re-run `pantryitem: already rebuilt, nothing to do`; rehearsal dir removed.)
- [x] **Live rebuild** (Resume guard). Run `.venv/bin/python -m scripts.rebuild_pantryitem_table`.
  Expect `pantryitem: rebuilt (7 rows copied, 3 products created)`. **Stale-backup re-entry:** if
  it exits with a message starting `M4I.db.bak is older than M4I.db.` and the State read still
  prints `legacy`, nothing was written: leave this box unticked, untick the fresh-backup, snapshot
  and rehearsal boxes, write `Refresh: stale-backup re-entry <YYYY-MM-DD>` under the snapshot box,
  and continue from the fresh-backup box in this run; if it recurs in the same run, stop
  (UNRESOLVED: something is writing `M4I.db`). On any other error, stop (UNRESOLVED, with the
  error and the State read): the transaction rolled back, so restore nothing.
  (2026-10-18: guard `legacy`; printed `pantryitem: rebuilt (7 rows copied, 3 products created)`, exit 0.)
- [x] **Live post-check** (read-only; every pass). Do the **Post-check run** with `<target>` =
  `M4I.db`. On failure stop (UNRESOLVED) and do not restore: `## Rollback` is the owner's call.
  (2026-10-18: `post-checks: all pass`, exit 0.)
- [x] **Live idempotent re-run.** Run `.venv/bin/python -c "import os; print(os.path.getmtime('M4I.db.bak'), os.path.getmtime('M4I.db'))"`
  immediately before and after `.venv/bin/python -m scripts.rebuild_pantryitem_table`. The module
  must print `pantryitem: already rebuilt, nothing to do` and exit 0, and the two printed pairs
  must be equal (nothing was written). (2026-10-18: `pantryitem: already rebuilt, nothing to do`, exit 0; mtime pair `1792354202.0264668 1792354244.519081` before and after.)
- [x] Write the results (preserve line, rehearsal/live/re-run outputs, post-check output) under
  `## Status` → `Live DB migration:`, dated.

**Post-check script** (read-only; `argv[1]` the rebuilt DB, `argv[2]` the snapshot). It checks
the pantry ids and kept values against the snapshot, the expected `product_id` mapping, the three
new Products and the butter fix, Products #2/#4 unchanged, `foreign_key_check`,
`integrity_check`, no `pantryitem_new`, and that `pantryitem` and `product` match a fresh
`create_all` of the branch's models (columns ignoring `(n)` lengths, notnull, pk, FKs, indexes,
index SQL):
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

KEPT = ("id", "qty", "expiryDate", "listed", "room_id", "lastStocked")
kept_sql = "select " + ", ".join(f'"{c}"' for c in KEPT) + " from pantryitem order by id"
if rows(target, kept_sql) != rows(reference, kept_sql):
    failures.append("pantryitem kept values or ids differ from the reference")

mapping = dict(rows(target, "select id, product_id from pantryitem"))
if {i: mapping.get(i) for i in (4, 5, 6, 7)} != {4: 2, 5: 3, 6: 3, 7: 3}:
    failures.append(f"product_id mapping for rows 4-7 is {[mapping.get(i) for i in (4, 5, 6, 7)]}")
expected_new = {
    1: (None, None, "Strawberries", None, None, 8.0, "ozm", 1, None, None),
    2: (None, None, "Ragu", "Ragu", None, 24.0, "fl oz", 26, None, None),
    3: (None, None, "Kerrygold butter", "Kerrygold", None, 8.0, "tbsp", 4, None, None),
}
PRODUCT_COLS = '"barcode", "format", "name", "brand", "description", "containerSize", "containerUnit", "ingredient_id", "store_id", "storeOrder"'
old_product_ids = {r[0] for r in rows(reference, "select id from product")}
for pantry_id, expected in expected_new.items():
    pid = mapping.get(pantry_id)
    found = rows(target, f"select {PRODUCT_COLS} from product where id = {int(pid)}") if pid else []
    if pid in old_product_ids or found != [expected]:
        failures.append(f"pantryitem {pantry_id}: new product {pid} does not match its recorded fix")
if len(rows(target, "select id from product")) != len(old_product_ids) + 3:
    failures.append("product count is not reference + 3")
for pid in (2, 4):
    sql = f"select {PRODUCT_COLS} from product where id = {pid}"
    if rows(target, sql) != rows(reference, sql):
        failures.append(f"product {pid} changed")
butter_sql = 'select "barcode", "format", "name", "brand", "description", "ingredient_id", "store_id", "storeOrder" from product where id = 3'
if rows(target, butter_sql) != rows(reference, butter_sql) or rows(target, 'select "containerSize", "containerUnit" from product where id = 3') != [(32.0, "tbsp")]:
    failures.append("product 3 is not the reference row at 32 tbsp")

if rows(target, "pragma foreign_key_check"):
    failures.append(f"foreign_key_check: {rows(target, 'pragma foreign_key_check')}")
if rows(target, "pragma integrity_check") != [("ok",)]:
    failures.append(f"integrity_check: {rows(target, 'pragma integrity_check')}")
if rows(target, "select name from sqlite_master where name = 'pantryitem_new'"):
    failures.append("pantryitem_new was left behind")

def columns(conn, table):
    return [(n, re.sub(r"\(\d+\)", "", t), nn, pk) for _, n, t, nn, _, pk in conn.execute(f"pragma table_info({table})")]

def foreign_keys(conn, table):
    return sorted((r[2], r[3], r[4]) for r in conn.execute(f"pragma foreign_key_list({table})"))

def indexes(conn, table):
    return sorted((r[1], r[2], r[3]) for r in conn.execute(f"pragma index_list({table})"))

def index_sql(conn, table):
    return sorted(r[0] for r in conn.execute(f"select sql from sqlite_master where type = 'index' and tbl_name = '{table}' and sql is not null"))

for table in ("pantryitem", "product"):
    for label, read in (("columns", columns), ("FKs", foreign_keys), ("indexes", indexes), ("index SQL", index_sql)):
        if read(target, table) != read(fresh, table):
            failures.append(f"{table} {label}: target {read(target, table)} != create_all {read(fresh, table)}")
print("\n".join(failures) or "post-checks: all pass")
sys.exit(1 if failures else 0)
```

### 7. Verify All Tests Pass
Run the full suites, check the Expected end state, and re-check the live schema against the
branch's models.

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all integration tests pass (5 expected
  DailyNote skips). (2026-10-18: 373 passed, 5 skipped, 0 failed.)
- [x] Run `npm run test` and confirm all UI/functional tests pass. Also run `npm run typecheck` and
  `npm run lint` (zero errors). (2026-10-18: vitest 30 files / 255 tests passed; typecheck 0 errors; lint 0 errors, 0 warnings.)
- [x] Check META-PLAN F7's Expected end state: `ls backend/scripts` lists
  `rebuild_pantryitem_table.py`;
  `grep -nE '^\s+(containerSize|containerUnit|brand|store|ingredient_id)\s*:|"(containerSize|containerUnit|brand|store|ingredient_id)"' backend/models/pantry.py`
  prints nothing (exit 1 is the pass; it matches field declarations and validator names, not
  comments); `grep -n "product_id: int = Field" backend/models/pantry.py` hits;
  `grep -nE 'ingredient_id|containerUnitOptions|item\.(containerSize|containerUnit|brand|store)\b|set(ContainerSize|ContainerUnit|Brand|Store)\b|itemName' frontend/components/Pantry/EditPantryItemModal.tsx`
  prints nothing (exit 1 is the pass; the read-only `item.product.*` line is expected); `grep -n "samplePantry"
  frontend/assets/database.ts` prints nothing; the Step 5 verify greps pass; invariant 5 holds
  (the archive/restore tests in `Pantry.test.tsx` and `ScanModal.test.tsx` pass). (2026-10-18: `ls`
  lists the script; pantry.py field grep exit 1; `product_id: int = Field` hit at line 24; Edit-modal
  grep exit 1; `samplePantry` grep exit 1; Step 5 stale grep exit 1, counts 1/1/1; archive/restore
  tests pass: 8 in Pantry.test.tsx, 4 in ScanModal.test.tsx.)
- [x] **Live re-check** (read-only; the backend has stayed stopped since Step 6's gate). First
  run `ls M4I.db-journal M4I.db-wal 2>/dev/null || true` (must print nothing). Then do Step 6's
  **Post-check run** with `<target>` = `M4I.db`, from `backend/`, writing the script fresh. On
  failure stop (UNRESOLVED, quoting it, and noting whether the backend ran since Step 6). Once
  this box passes, the owner may start the backend from this branch.
  (2026-10-18: journal/WAL check printed nothing; post-check `post-checks: all pass`, exit 0; temp
  dir removed. The backend has not run since Step 6.)
- [x] Copy the **Manual checks** list below verbatim into your final report, under the heading
  "Manual checks for the owner".
- [x] Investigate and fix any failures before marking the plan finished. (2026-10-18: no failures.)

**Manual checks** (owner, in a browser, after Step 7's live re-check; not checkboxes). Until this PR merges,
start the backend only from this branch: `main` fails on the migrated DB (see the Summary).
These checks run against the live household DB, so every check that writes creates real
records: use only genuine items the household actually has, and skip a check when there is
nothing real to record.
- Start the backend and `npm run dev`; the Pantry tab lists all listed rows with Product names
  and sizes (Candle 7 fl oz, Sweet Cream Butter 32 tbsp ×2 in Fridge shelves).
- "Show archived" shows Strawberries, Ragu, Kerrygold butter and the 1-container Sweet Cream
  Butter row, each rendering its Product name and size with a Restore button. Do not click
  Restore or re-archive anything (archived rows have no Edit button, so this check is view-only).
- Edit a row: only qty, room, stocked-on and expiry are editable; brand/size/unit show read-only.
  Save only a genuine change (e.g. the real current qty), or cancel.
- Add New Ingredient → Add to Pantry, with items you actually just bought: stock one under an
  existing Product, and, for a real item that has no Product yet, create a new barcode-less
  Product through the Create modal; both rows appear.
- Scan a real item's known barcode and "Add another" only for a container you actually have;
  scan a real item with an unknown barcode through the create flow.

## Rollback
Only on the owner's explicit instruction. The restore replaces `M4I.db` with the pre-F7
snapshot, so every pantry, product and ingredient change made after the migration (the manual
checks and normal household use) is lost: before restoring, the owner notes anything to re-enter
afterwards. With the backend stopped, from `backend/`: restore with
`.venv/bin/python -c "import sqlite3; s=sqlite3.connect('file:M4I.db.pre-f7-migration?mode=ro', uri=True); d=sqlite3.connect('M4I.db'); s.backup(d); d.close(); s.close()"`,
then run Step 6's comparison one-liner with `M4I.db.pre-f7-migration` (it must exit 0) and the
State read (it must print `legacy`). The branch's code then needs Step 6 re-run before the backend
starts: untick every Step 6 box, including the backend-stopped **Gate** (delete its `Owner
confirmed backend stopped: <date>` line, so the re-run asks the owner again and repeats the
journal/WAL check), and every Step 7 box; clear the `Pre-migration live facts:`, `Rollback
snapshot:` and `Live DB migration:` Status lines, set `finished: false`, and run Step 6 again.

## Status
finished: true
Pre-migration live facts (2026-10-18): live   {'tables': ['dailynote', 'ingredient', 'mealplan', 'pantryitem', 'product', 'recipe', 'recipeingredientlink', 'recipeinstruction', 'recipekind', 'room', 'store', 'user'], 'pantryitem ids': [1, 2, 3, 4, 5, 6, 7], 'pantryitem product_ids': [None, None, None, 2, 3, 4, 3], 'product ids': [2, 3, 4], 'foreign_key_check': []}
Rollback snapshot: backend/M4I.db.pre-f7-migration (wrote M4I.db.pre-f7-migration from live M4I.db (legacy), 2026-10-18)
Live DB migration: 2026-10-18 — preserve: `preserved M4I.db.bak as M4I.db.bak.pre-f7-2026-10-18`; rehearsal: `pantryitem: rebuilt (7 rows copied, 3 products created)`, post-check `post-checks: all pass`, re-run `pantryitem: already rebuilt, nothing to do`; live: `pantryitem: rebuilt (7 rows copied, 3 products created)`; live post-check: `post-checks: all pass` (exit 0); live re-run: `pantryitem: already rebuilt, nothing to do`, M4I.db.bak/M4I.db mtimes unchanged (`1792354202.0264668 1792354244.519081`).
