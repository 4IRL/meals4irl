> **STATUS: Merged** `05e91d9` (#68). Frozen — historical record, do not edit.
> **Outcome:** Shipped F14: check-off restocks the pantry and its Undo reverses it exactly through `pantryrestock`; ingredient lines ask through `RestockDialog`; a conditional UPDATE guards the two-device race (overturned at the merge gate). The contract later features rely on is META-PLAN's F14 entry.

# Restock on check-off (F14)

## Summary
Checking off a grocery line restocks the pantry in the same transaction as the check-off,
closing the purchase half of Phase 3's accuracy loop (META-PLAN F14). A product line adds its
`qty` containers to the Product's most recently stocked pantry row (restoring it if archived) or
to a new room-less row. An ingredient-only line opens a picker that stocks a chosen or new Product,
or checks off without restocking. Undo (`PUT {checked: false}`) reverses the restock exactly,
using a new additive `pantryrestock` record. The pantry's room filter becomes "No room (N)", so
purchases are easy to find and file on getting home.

## Research Findings
- `PUT /grocery_item/{id}` (`backend/routers/grocery_items.py`, `update_grocery_item`) applies
  the update with `apply_update` and commits once. It never reads the old `checked`, so a
  transition must be captured before `apply_update`. Only the Groceries tab's
  `handleCheckOff` (`{checked: true}`) and `handleUndo` (`{checked: false}`) call it.
  `create_grocery_item` (a re-add unchecks) and `_apply_plan` (a generate reset unchecks) write
  `checked=False` directly, so they never pass through the PUT and never reverse a restock.
- `routers/_utils.apply_update(db_obj, update_data)` dumps `update_data` with
  `exclude_unset=True` and `setattr`s every key onto the row. A `setattr` of a field the table
  model lacks raises `ValueError` (a 500), so the PUT's restock fields must be kept off the
  `GroceryListItem` row.
- `PantryItem` has no unique constraint: one Product may have many rows, listed or archived.
  `room_id` is nullable. A product line's `qty` and `PantryItem.qty` both count containers, so a
  restock adds directly, with no conversion. Generation (`_load_generation_inputs` →
  `availability_from`) counts only **listed** rows as stock, and ranks Products by
  `max(lastStocked)` over all rows. So a restock must leave a listed row, and it bumps the ranking.
- Services are pure (`services/grocery_generation.py`: "opens no Session and runs no queries";
  the router loads, applies and commits). The restock follows the same split.
- The backend never calls `date.today()` today, and there is no freezegun. A module-level
  `_today()` in the router, monkeypatched in tests, matches the repo's `monkeypatch.setattr` style.
- The pantry already has a room filter with an `(unassigned)` option (`_Pantry.tsx`:
  `UNASSIGNED`, `roomFilter`), tested in `Pantry.test.tsx` ("Pantry room column and filter").
  Room reassignment goes through `EditPantryItemModal`, whose Room select already says
  "No room". The Groceries tab already loads `catalog` (products, ingredients) and `stores`, and
  the scan modal's `ProductPicker` / `ProductCreateForm` are reusable.
- `backend/database.py` opens `M4I.db` next to itself, so a backend started from this worktree
  uses `backend/M4I.db` in the worktree, not the live database in the main checkout
  (`/home/rmila/Code/meals4irl/backend/M4I.db`). The root `.gitignore` ignores `*.db*`.

## Design decisions

### DD-1: Ingredient-only line check-off
Ingredient lines have no Product to stock (META-PLAN F14 risk (a)).
**Chosen:** Ask for a Product at check-off: a picker to pick or create one, then restock it
(owner, 2026-12-13; dd-261213-011). This closes the F12 contract's pre-F14 gap for every line
the user stocks.

### DD-2: Undo reverses the restock exactly
F14 risk (b). **Chosen:** A `true→false` PUT reverses the restock it recorded, using a new
additive `pantryrestock` table. A row the check-off created is archived (`listed=False`,
`qty=0`) per invariant 5, never deleted. A generate reset and a manual re-add never reverse
(dd-261213-012).

### DD-3: A restored archived row takes the bought qty
F14 risk (c). **Chosen:** Overwrite: `qty = bought qty`, `listed=True`. An archived row's old qty
counts nowhere (dd-261213-013).

### DD-4: The most recently stocked row gains the stock
F14 risk (d). **Chosen:** The single row with the greatest `(lastStocked, id)` for the Product,
listed or archived, gains the qty in place and gets `lastStocked = today`. A new row is created
only when the Product has none (dd-261213-014).

### DD-5: Picker contents
**Chosen:** Products linked to the line's ingredient first, then the rest by name. The search
finds any Product. "New product" opens a create form with the ingredient fixed to the line's
(dd-261213-027).

### DD-6: Container count in the picker
**Chosen:** A "Containers bought" number field, default 1 and editable, with no conversion
(dd-261213-028).

### DD-7: "Check off only" in the picker
**Chosen:** A secondary button checks the line off with no pantry change. Cancel, Escape or
the backdrop leaves the line unchecked (dd-261213-029). The F12 pre-F14 gap therefore remains
for ingredient lines checked off this way, or stocked with a Product that is not linked to the
line's ingredient or whose container unit does not convert to the line's unit.

### DD-8: Status text after a restock
**Chosen:** `Checked off <name> · added to pantry` when stock was added; plain
`Checked off <name>` for "Check off only" (dd-261213-030).

### DD-9: Pantry "No room (N)"
**Chosen:** Rename the filter option `(unassigned)` to `No room (N)`, where N counts the
**listed** rows with `room_id == null` among the loaded items. Reassignment stays in
`EditPantryItemModal` (dd-261213-031).

### Review decisions (2026-12-13)
From `reviews/grocery-restock-review.md`, pass 1:
- **pass1-DD-1 (dd-261213-060):** the unknown-`restock_product_id` 409 is raised before any
  field is applied, next to the existing pre-apply 422 checks.
- **pass1-DD-2 (dd-261213-061):** the router tests that need generation live in
  `backend/tests/test_grocery_generate_router.py`, using its existing helpers.
- **pass1-DD-3 (dd-261213-062):** every false→true check-off first drops any earlier
  `pantryrestock` record for the line, then flushes; `_restock` only adds.
- **pass1-DD-4 (dd-261213-063):** `apply_update` gains an `exclude` keyword, which keeps the
  restock fields off the ORM row.
- **pass1-DD-5 (dd-261213-064):** that exclusion lands in Step 3, with the model fields, so no
  commit 500s on a restock body.
- **pass1-DD-6 (dd-261213-065):** `plan_reversal` takes a plain `RestockRecord` BaseModel; the
  service imports no models.
- **pass1-DD-7 (dd-261213-066):** `handleCheckOff` returns the error message and its callers
  route it (row or dialog).
- **pass1-DD-8 (dd-261213-067):** while the catalog loads or after it fails, the dialog shows
  `Loading products…` or `Couldn't load products.` with Retry; "Check off only" and Cancel stay.
- **pass1-DD-9 (dd-261213-068):** `min-h-12` on the reused `ProductPicker` and
  `ProductCreateForm` buttons.
- **pass1-DD-10 (dd-261213-069):** a `ConfirmDialog`-style backdrop, tested with a backdrop
  click and an inside-panel click.
- **pass1-DD-11 (dd-261213-070):** the merge-gate checks run on a throwaway online-backup copy
  of the live database in this worktree, schema-diffed and deleted afterwards.
- **pass1-DD-12 (dd-261213-071):** restock and reversal leave `expiryDate` untouched.

From the same review file, pass 2:
- **P2-DD-1 (dd-261213-076):** every dialog action that stocks validates the trimmed "Containers
  bought" first and passes the parsed number; an invalid count sends nothing, on the create
  form's Save too.
- **P2-DD-2 (dd-261213-077):** "Containers bought" is a bare labelled input with no `<form>`;
  `ProductCreateForm` stays the only form in the dialog.
- **P2-DD-3 (dd-261213-078):** `ProductPicker` gains a `disabled` prop, and
  `ProductCreateForm`'s Cancel and same-name "Use" buttons honour `saving`, so every button in the
  dialog locks while its PUT is pending.
- **P2-DD-4 (dd-261213-079):** the Undo and stale-record tests assert the post-check-off state
  before the Undo.
- **P2-DD-5 (dd-261213-080):** a test covers restock fields on an already-checked line (ignored,
  no 409).
- **P2-DD-6 (dd-261213-081):** tests cover the create form's Cancel and the same-name "Use".
- **P2-DD-7 (dd-261213-082):** `min-h-12` tap targets get class assertions.
- **P2-DD-8 (user, dd-261213-083):** every *Human checks* command that names the worktree's
  database uses its absolute path.
- **P2-DD-9 (user, overturned at review; was assumed dd-261213-084):** the two-device check-off
  race is guarded: the false→true transition is a conditional `UPDATE … WHERE checked=0`, and
  only the request whose UPDATE matches the row (rowcount 1) restocks.
- **P2-DD-10 (user, dd-261213-085):** `/run-feature`'s orchestrator quotes *Human checks* in the
  merge-gate verification brief.

From the same review file, pass 3:
- **P3-DD-1 (dd-261213-086):** the Step 4 atomicity test stays as is, a rollback-path guard
  only; the Green text places the restock inside the existing `try` before the single
  `session.commit()`.

### Spec rules settled without a question (implementation detail)
- **Wire names** follow the repo convention (camelCase, FK ids snake_case):
  `GroceryListItemUpdate.restock_product_id: int | None` and `restockQty: float | None`. Table
  `pantryrestock` columns: `id`, `grocery_item_id` (UNIQUE, FK `grocerylistitem.id`
  `ON DELETE CASCADE`), `pantry_item_id` (FK `pantryitem.id` `ON DELETE CASCADE`), `qtyAdded`
  (float), `created` (bool), `priorQty` (float NULL), `priorListed` (bool NULL),
  `priorLastStocked` (date NULL). The three prior fields are NULL exactly when `created` is true.
- **Transitions only.** Restock runs only on an actual `checked` false→true; reversal only on
  true→false when a record exists. A repeated PUT is a no-op for the pantry. The product line's
  qty is the line's **post-update** `qty` (a PUT may set `qty` and `checked` together).
- **Restock body rules (422 unless noted).** `restock_product_id` and `restockQty` come
  together or not at all. They are allowed only with `checked: true` in the same body, only on an
  ingredient line ("Product lines restock their own Product."), and, on an ingredient line, are
  ignored when the PUT is not a false→true transition (the product-line 422 applies on any PUT).
  On a false→true check-off carrying them, an unknown
  `restock_product_id` is a 409 with the router's existing FK text,
  `Referenced product or ingredient does not exist.`, raised before any field is applied.
  `restockQty` is `gt=0` and finite, like `qty`.
- **Reversal formula.** `created` → `qty=0`, `listed=False` (`lastStocked` stays).
  `priorListed` true → `qty = max(0, current qty − qtyAdded)`, `listed=True`,
  `lastStocked = priorLastStocked`. `priorListed` false → `qty = priorQty`, `listed=False`,
  `lastStocked = priorLastStocked`. The record is deleted after reversing.
- **One record per check-off.** Every false→true check-off first drops any earlier record for
  the line (a generate reset or a manual re-add unchecks without reversing, so it may leave one).
  A true→false PUT therefore only ever reverses the current check-off's restock.
- **`expiryDate`.** Restock and reversal never touch `expiryDate`; the user edits it from the
  pantry row.
- **Ranking after Undo.** Undoing a created row leaves the archived row's `lastStocked` = today,
  so generation still ranks that Product as most recently stocked (accepted: the row is kept per
  invariant 5).
- **Undo after "New product".** Undo reverses only the pantry restock; a Product created in the
  dialog stays in the catalog.
- **"today"** is `routers.grocery_items._today()` (returns `date.today()`), the server's local
  date. Tests monkeypatch it.
- A pantry edit made between check-off and Undo is kept where the formula allows (the subtraction
  applies to the current qty). This is a same-user edge inside the 15 s window and is accepted
  as a prose note: no guard.
- Two devices checking off the same line within the same instant restock once. The PUT claims
  the false→true transition with a conditional `UPDATE grocerylistitem SET checked=1 WHERE id=:id
  AND checked=0` inside its single commit, and restocks (dropping any stale record first) only
  when that UPDATE matches the row (rowcount 1). A request whose UPDATE matches 0 rows lost the
  race: it is no transition, so it neither restocks nor replaces the first request's Undo
  record, still applies the PUT's other fields and returns 200.

## Steps

### 1. Backend: `pantryrestock` table
Add the additive table that records each restock so Undo can reverse it.

**To-do:**
- [x] Red: in a new `backend/tests/test_pantry_restock_model.py`, test that (a) the
  `session` fixture's `create_all` creates table `pantryrestock` with the columns listed in
  *Spec rules* (inspect via `sqlalchemy.inspect(session.get_bind()).get_columns("pantryrestock")`);
  (b) inserting two rows with the same `grocery_item_id` raises `IntegrityError`; (c) deleting
  the `GroceryListItem` (with FKs on) cascades the record away; (d) deleting the `PantryItem`
  cascades it too. Seed rows with the ORM, as in `test_grocery_generate_router.py`'s helpers.
  Run `cd backend && .venv/bin/pytest tests/test_pantry_restock_model.py` and confirm it fails.
- [x] Green (COMPLETE 2026-12-13): create `backend/models/pantry_restock.py` with `class PantryRestock(SQLModel,
  table=True)`. Declare `id: int | None = Field(default=None, primary_key=True)`. Use
  `sa_column=Column(Integer, ForeignKey("grocerylistitem.id", ondelete="CASCADE"), unique=True,
  nullable=False)` for `grocery_item_id` (mirroring `GroceryListItem.product_id`'s column style)
  and `Column(Integer, ForeignKey("pantryitem.id", ondelete="CASCADE"), nullable=False)` for
  `pantry_item_id`. Add `qtyAdded: float`, `created: bool`, `priorQty: float | None = None`,
  `priorListed: bool | None = None`, and `priorLastStocked: date | None = Field(default=None,
  sa_column=Column(Date, nullable=True))`. Add a short docstring: the record of one check-off
  restock, read by Undo (F14). Register it in `backend/models/__init__.py` with
  `from . import pantry_restock  # noqa: F401` after `grocery_list_item`, and export
  `PantryRestock`. It is a new table, so `create_all` creates it on the live `M4I.db` at
  startup: no migration script (invariant 2), and nothing else changes in the schema.
- [x] Run the test file again and confirm it passes, then run the whole backend suite
  (`cd backend && .venv/bin/pytest`) and confirm everything passes with only the 5 expected
  skips.

### 2. Backend: pure restock service
Decide restock and reversal writes without touching a Session.

**To-do:**
- [x] Red: create `backend/tests/test_pantry_restock.py` with unit tests for
  `plan_restock(rows, qty, today)` and `plan_reversal(record, current)`, building
  `StockRowState` and `RestockRecord` values directly:
  - no rows → `RestockPlan(kind="create", pantry_item_id=None, qty=qty, listed=True,
    lastStocked=today, room_id=None, created=True, priorQty=None, priorListed=None,
    priorLastStocked=None)`;
  - one listed row (qty 2) → `kind="update"` on that id with qty 2+n, `lastStocked=today`,
    `listed=True` and prior fields (2, True, old date);
  - most recent row archived (qty 0.5) → overwritten to qty n and `listed=True`, prior
    (0.5, False, old date) (DD-3);
  - several rows: the max `(lastStocked, id)` wins, including an archived row newer than a listed
    one, and an id tiebreak on equal dates (DD-4);
  - reversal: a created record → (qty 0, listed False, lastStocked unchanged); a priorListed
    record with current qty 5 and qtyAdded 2 → qty 3, listed True and the prior date; current
    qty 1 and qtyAdded 2 → qty 0 (clamped), listed True; priorListed False → qty priorQty,
    listed False, the prior date.
  Run `cd backend && .venv/bin/pytest tests/test_pantry_restock.py` and confirm the import fails.
- [x] Green (COMPLETE 2026-12-13): create `backend/services/pantry_restock.py`, a pure module (no Session, and it
  imports no models) with a docstring like `grocery_generation.py`'s. It defines:
  `class StockRowState(BaseModel): id: int; qty: float; listed: bool; lastStocked: date;
  room_id: int | None`;
  `class RestockRecord(BaseModel): qtyAdded: float; created: bool; priorQty: float | None;
  priorListed: bool | None; priorLastStocked: date | None`;
  `class RestockPlan(BaseModel): kind: Literal["create", "update"]; pantry_item_id: int | None;
  qty: float; listed: bool; lastStocked: date; room_id: int | None; created: bool;
  priorQty: float | None; priorListed: bool | None; priorLastStocked: date | None`;
  `class ReversalPlan(BaseModel): qty: float; listed: bool; lastStocked: date`;
  `def plan_restock(rows: list[StockRowState], qty: float, today: date) -> RestockPlan`
  (target = `max(rows, key=lambda r: (r.lastStocked, r.id))`; for an update, `room_id` is the
  target's own); and `def plan_reversal(record: RestockRecord, current: StockRowState) ->
  ReversalPlan` (the *Reversal formula*).
- [x] Run the test file and confirm it passes.

### 3. Backend: restock fields on `GroceryListItemUpdate`
Accept the ingredient-line picker's choice on the check-off PUT, and keep the new fields off the
ORM row.

**To-do:**
- [x] Red:
  - in `backend/tests/test_grocery_list_item_model.py`, add tests:
    `GroceryListItemUpdate(checked=True, restock_product_id=3, restockQty=2)` validates;
    `restock_product_id` without `restockQty`, or the reverse, raises `ValidationError`;
    restock fields without `checked=True` (absent or False) raise; `restockQty` 0 or negative
    (the `gt=0` bound) and, separately, `inf` or `nan` (the finite check) each raise with an
    otherwise valid body (`checked=True, restock_product_id=3`), and the `ValidationError` has an
    error whose `loc` is `("restockQty",)`, as in `test_update_rejects_non_finite_qty`; explicit
    `null` for either restock field raises (the same as unset rather than a third state, so it is
    rejected like the other fields);
  - in `backend/tests/test_apply_update.py`, add
    `test_apply_update_skips_excluded_fields`: `apply_update(ingredient,
    IngredientUpdate(name="margarine", qualifiers=["salted"]), exclude=frozenset({"qualifiers"}))`
    sets `name` and leaves `qualifiers` unchanged;
  - in `backend/tests/test_grocery_items_router.py`, add
    `test_put_grocery_item_restock_fields_on_ingredient_line_return_200`: seed an ingredient with
    `_seed_ingredient(client, "flour")` and a Product with `_seed_product(client)`, POST the
    ingredient line (`{"ingredient_id": 1, "qty": 2, "unit": "ea"}`), then PUT
    `{"checked": True, "restock_product_id": 1, "restockQty": 1}` on it: the response is 200 and
    the line is checked.
  Run `cd backend && .venv/bin/pytest tests/test_grocery_list_item_model.py
  tests/test_apply_update.py tests/test_grocery_items_router.py` and confirm the rejection tests
  and the `apply_update` test fail. The valid-body model test and the router 200 test already
  pass (unknown fields are ignored today); they guard the Green step, which would otherwise 500.
- [x] Green (lax coercion kept to match repo convention: assumed, dd-policy, dd-261213-093): in `backend/models/grocery_list_item.py`, add to `GroceryListItemUpdate`:
  `restock_product_id: int | None = None`, `restockQty: float | None = Field(default=None,
  gt=0)`, and `reject_non_finite_restock_qty = field_validator("restockQty")(reject_non_finite)`.
  Extend the existing `mode="before"` validator `reject_null_for_required_field`'s field list
  with both names. Add a `model_validator(mode="after")` named `check_restock_fields`: both or
  neither, else `ValueError("restock_product_id and restockQty go together.")`; when present,
  `checked` must be `True`, else `ValueError("Restock fields need checked: true.")`.
- [x] Green (COMPLETE 2026-12-13): in `backend/routers/_utils.py`, give `apply_update` an optional keyword
  `exclude: frozenset[str] = frozenset()` (after a `*`) and pass it to
  `update_data.model_dump(exclude_unset=True, exclude=exclude)`; extend the docstring with one
  sentence on it. In `backend/routers/grocery_items.py`, add module-level
  `RESTOCK_FIELDS = frozenset({"restock_product_id", "restockQty"})` with a comment (request-only
  fields, read by the check-off restock, never set on the row) and change
  `update_grocery_item`'s call to `apply_update(db_item, grocery_item_data, exclude=RESTOCK_FIELDS)`.
- [x] Run the three test files again and confirm they pass, then run the whole backend suite
  (`cd backend && .venv/bin/pytest`) and confirm everything passes with only the 5 expected
  skips.

### 4. Backend: restock and reversal in `PUT /grocery_item/{id}`
Wire the service into the check/uncheck PUT, in its single commit.

**To-do:**
- [x] Red: in `backend/tests/test_grocery_items_router.py`, add the session-based seed helpers
  `_seed_pantry(session, product_id, qty, lastStocked, listed=True, room_id=None) -> int` and
  `_pantry_rows(session, product_id) -> list[PantryItem]` (`session.expire_all()` first). Add
  an autouse-free fixture `today(monkeypatch)` that sets
  `monkeypatch.setattr("routers.grocery_items._today", lambda: date(2026, 12, 13))` and returns
  that date. Import `date`, `select`, `PantryItem`, `PantryRestock` and `Room`
  (`from models.room import Room`) as needed. Add these tests (names
  `test_put_grocery_item_check_off_*` and `test_put_grocery_item_uncheck_*`):
  - a never-stocked Product: check-off creates one listed row with qty = the line qty,
    `room_id` None and `lastStocked` = today;
  - a stocked Product (listed row in room R, qty 1): qty 1+n, room R kept, `lastStocked` today,
    no new row. Room R is seeded through the session as `_seed_store` seeds its `Store`:
    `Room(name="Pantry")`, added, committed and refreshed for its id (FKs are on, so a made-up
    `room_id` would fail);
  - the most recent row archived: it is restored (listed, qty n), with no duplicate;
  - several rows: only the max `(lastStocked, id)` row changes;
  - a PUT with `{qty: 3, checked: true}` restocks 3 (post-update qty);
  - a repeated `{checked: true}` on a checked line leaves the pantry unchanged;
  - an ingredient line with `{checked: true}` alone: checked, no pantry write;
  - an ingredient line with `{checked: true, restock_product_id: P, restockQty: 2}` stocks P by 2;
  - `{checked: true, restock_product_id: P, restockQty: 1}` on a product line → 422
    `Product lines restock their own Product.` (the body carries `checked: true` and both fields,
    so the model accepts it and the router's message fires), and the line stays unchecked;
  - `test_put_grocery_item_check_off_restock_fields_on_checked_line_are_ignored`: check off an
    ingredient line with `{checked: true, restock_product_id: P, restockQty: 2}` and assert P's
    pantry gained 2; PUT the same body again → 200 and P's rows are unchanged; then PUT
    `{checked: true, restock_product_id: 999, restockQty: 2}` on the still-checked line → 200,
    not 409;
  - unknown `restock_product_id` on an ingredient line's check-off → 409
    `Referenced product or ingredient does not exist.`; `client.get("/grocery_items/")` still
    lists the line (unchecked), and no pantry row or `pantryrestock` record exists;
  - Undo after each kind (created, listed, archived): each test first asserts the state right
    after the check-off (created: the new listed row with qty n; listed: qty 1+n; archived: listed
    with qty n) and that one `pantryrestock` record exists, then PUTs `{checked: false}` and
    asserts the prior state (created → archived with qty 0) and that the record is gone;
  - an uncheck with no record (a line seeded checked by the ORM) leaves the pantry alone;
  - a manual re-add (`POST /grocery_item` for the checked line's product) does not change the
    pantry; a subsequent `PUT {checked: false}` on the now-unchecked line also does not;
  - a stale record is dropped: an ingredient line checked off with
    `{checked: true, restock_product_id: P, restockQty: 2}` (assert P's row now has qty 2), then
    re-added manually (`POST /grocery_item` with its `ingredient_id`, `qty` and `unit`, which
    unchecks it), then checked off with `{checked: true}` alone ("Check off only"), then
    `{checked: false}`: P's row still has qty 2 and no `pantryrestock` record exists;
  - atomicity: monkeypatch `session.commit` to raise
    `IntegrityError("stmt", {}, Exception("UNIQUE constraint failed"))` once. The PUT returns 409,
    and after `session.rollback()` the line is still unchecked and no pantry row or record exists.
    This test guards the rollback path only (P3-DD-1); the single commit rests on the Green text,
    which places the restock inside the existing `try` before the one `session.commit()`.
- [x] Red: in `backend/tests/test_grocery_generate_router.py`, using its existing `_seed_sauce`
  (a 50 fl oz need against a 24 fl oz Product), `_seed_line`, `_generate`, `_list` and `WEEK`,
  add two tests that also monkeypatch `routers.grocery_items._today` to return
  `date(2026, 12, 13)` (import `PantryRestock` from `models.pantry_restock`):
  - `test_checked_off_product_line_is_not_reset_after_restock`: `_generate(client)` writes the
    Product's line (qty 3); `PUT /grocery_item/{id}` with `{"checked": True}`; a second
    `_generate(client)` returns `reset == []`, and `_list(client)` shows the line still checked
    (3 listed containers cover the need);
  - `test_recheck_after_reset_reverses_only_the_second_restock`: a manual product line
    (`_seed_line(session, product_id=..., qty=1, source=grocerySourceEnum.MANUAL)`); check it off
    (pantry qty 1, 24 fl oz, so a shortfall remains); `_generate(client)` resets it
    (`reset == [line_id]`, qty 2); check it off again (pantry qty 3); `PUT {"checked": False}`:
    the pantry row is back to qty 1, and `session.exec(select(PantryRestock))` returned exactly
    one record for the line just before the Undo and none after.
- [x] Run `cd backend && .venv/bin/pytest tests/test_grocery_items_router.py
  tests/test_grocery_generate_router.py` and confirm the restock, reversal (Undo),
  ignored-fields, 422/409, stale-record and generate tests fail: each asserts a pantry write
  right after a check-off, which nothing makes yet (tests that take the `today` fixture or patch
  `_today` error until `_today` exists). The no-pantry-write guards (repeated check-off,
  ingredient line alone, uncheck with no record, manual re-add, atomicity) already pass and are
  regression guards.
- [x] Green (COMPLETE 2026-12-13): in `backend/routers/grocery_items.py`:
  - add `def _today() -> date: return date.today()` near the top (comment: monkeypatched in tests);
  - import `PantryRestock` from `models.pantry_restock` and `RestockRecord`, `StockRowState`,
    `plan_restock`, `plan_reversal` from `services.pantry_restock`;
  - add `_stock_rows(session, product_id) -> list[StockRowState]`, which selects every
    `PantryItem` with that `product_id`, listed or not;
  - add `_drop_restock_record(session, line_id) -> None`. It deletes any `PantryRestock` whose
    `grocery_item_id` is `line_id` and then calls `session.flush()`. The flush is required: within
    one flush SQLAlchemy emits INSERTs before DELETEs, so without it a new record for the same
    line trips the UNIQUE `grocery_item_id`;
  - add `_restock(session, line, product_id, qty) -> None`. It plans from `_stock_rows` with
    `_today()`; for `kind="create"` it adds `PantryItem(product_id=…, qty, lastStocked,
    listed=True, room_id=None)` and flushes to get its id; for `"update"` it gets the row with
    `session.get(PantryItem, plan.pantry_item_id)` (already in the identity map from
    `_stock_rows`'s select) and sets the plan's qty, listed and lastStocked on it. It then adds a
    new `PantryRestock(grocery_item_id=line.id,
    pantry_item_id=<the created row's flushed id, or plan.pantry_item_id for an update>,
    qtyAdded=qty, created=plan.created, priorQty=plan.priorQty, priorListed=plan.priorListed,
    priorLastStocked=plan.priorLastStocked)`. `qtyAdded` is the `qty` argument (the bought
    count), never `plan.qty`, which is the row's new total. It only adds (it never deletes a
    record), all in the session, with no commit;
  - add `_reverse_restock(session, line) -> None`. It loads the record by `grocery_item_id`
    (a missing record means return), loads its `PantryItem`, calls
    `plan_reversal(RestockRecord.model_validate(record, from_attributes=True), StockRowState(...))`
    with the row's id, qty, listed, lastStocked and room_id, sets the plan's qty, listed and
    lastStocked on the row, and deletes the record;
  - in `update_grocery_item`, capture `was_checked = db_item.checked` before `apply_update`.
    Next to the existing pre-apply 422 check: if `changes` holds `restock_product_id` and
    `db_item.product_id is not None`, raise 422 `Product lines restock their own Product.`; if
    the request is a false→true check-off (`not was_checked and changes.get("checked") is True`)
    carrying `restock_product_id` and `session.get(Product, changes["restock_product_id"])` is
    None, raise 409 `Referenced product or ingredient does not exist.`. Both raise before any
    field is applied. Then, inside the existing `try` before `session.commit()`:
    on `not was_checked and db_item.checked`: call `_drop_restock_record(session, db_item.id)`;
    then, for a product line, `_restock(session, db_item, db_item.product_id, db_item.qty)`; for
    an ingredient line whose `changes` hold the restock fields,
    `_restock(session, db_item, changes["restock_product_id"], changes["restockQty"])`;
    on `was_checked and not db_item.checked`: `_reverse_restock(session, db_item)`.
  - Leave `create_grocery_item` and `_apply_plan` unchanged: they never reverse (DD-2). Add a
    one-line comment at each `checked = False` saying so.
- [x] Run the two test files, then the whole backend suite (`cd backend && .venv/bin/pytest`).
  Confirm everything passes with only the 5 expected skips.

### 5. Frontend: types and API
Mirror the new PUT fields.

**To-do:**
- [x] (COMPLETE 2026-12-13) In `frontend/types/MealPlanTypes.ts`, extend `GroceryListItemUpdate` with
  `restock_product_id?: number; restockQty?: number;` and a comment: "both together, only with
  `checked: true`, ingredient lines only (F14)".
- [x] In `frontend/api/groceryAPI.ts`, update the comment on `updateGroceryItem`: a
  false→true `checked` restocks the pantry, and true→false reverses that restock.
- [x] In `frontend/api/__tests__/groceryAPI.test.ts`, add a test that
  `updateGroceryItem(5, {checked: true, restock_product_id: 3, restockQty: 2})` calls
  `fetchMock` with url `/api/grocery_item/5`, method `PUT` and a body whose `JSON.parse` equals
  the payload, reading `const [url, options] = fetchMock.mock.calls[0]` like the file's
  `generateGroceryList` test.
- [x] Run `npx vitest run frontend/api/__tests__/groceryAPI.test.ts && npm run typecheck && npm run lint`.

### 6. Frontend: reusable picker and create-form props
Let the scan modal's picker and create form serve the check-off dialog.

**To-do:**
- [x] Red: add two new test files in `frontend/components/Pantry/ScanModal/__tests__/`:
  (a) `ProductPicker.test.tsx`: `ProductPicker` with `isPreferred={p => p.ingredient_id === 41}`
  lists the preferred Products first, each group by name, while search still filters both
  groups. The fixture's name order differs from its preferred order: a preferred 'Zeta Flour'
  (`ingredient_id: 41`) and a non-preferred 'Alpha Bread', so name order alone would put Alpha
  Bread first. Further tests: a product-row button and the "New product" button each
  `toHaveClass('min-h-12')` (the precedent is `Pantry.test.tsx`'s 'gives the action a 48px touch
  target'); with `disabled` the product-row buttons and "New product" are disabled and a click
  calls neither `onPick` nor `onNew`; without it they are enabled;
  (b) `ProductCreateForm.test.tsx`: `ProductCreateForm` with `rooms={[]}`, `ingredients={[]}`,
  `fixedIngredient={flour}` (a local `const flour: Ingredient = { id: 41, name: 'flour' }`) and
  `includePantryEntry={false}` renders neither the ingredient-link fields nor the "Pantry Entry"
  section, and on submit calls `onSubmit` with `ingredient: {kind: 'existing', id: flour.id}`
  and no quantity validation. With `fixedIngredient` set, `rooms` and `ingredients` may be empty
  arrays, because neither list is rendered. Further tests: Save and Cancel each
  `toHaveClass('min-h-12')`; with `saving` true and a `sameNameMatch` whose product's name is
  typed into the name field, Cancel and the same-name `Use …` button are disabled (today only
  Save is).
  (c) The defaults are unchanged: the existing `ScanModal.test.tsx` stays green.
  Run `npx vitest run frontend/components/Pantry/ScanModal` and confirm (a) and (b) fail.
- [x] Green (COMPLETE 2026-12-13): in `ProductPicker.tsx`, add an optional `isPreferred?: (product: Product) =>
  boolean` prop. Sort preferred first, then by name. With it absent, the order is unchanged.
  Add an optional `disabled?: boolean` prop (default `false`) and set it on the product-row
  buttons and the "New product" button; the scan modal passes none, so it behaves as today.
  Add `min-h-12` to the product-row buttons and the "New product" button.
- [x] Green: in `ProductCreateForm.tsx`, add optional `fixedIngredient?: Ingredient` and
  `includePantryEntry?: boolean` (default `true`) props. With `fixedIngredient`, skip rendering
  `<IngredientLinkFields>` and use `{kind: 'existing', id: fixedIngredient.id}` as the link
  instead of `buildLink()`. With `includePantryEntry={false}`, skip the "Pantry Entry" section
  and its qty validation, and submit `qty: 1, room_id: null, lastStocked: today`, which the
  caller ignores; document that in the payload comment. Add `min-h-12` to the Save and Cancel
  buttons. Set `disabled={saving}` on the Cancel button and on the same-name `Use …` buttons
  as well as Save. In the scan modal this also locks the create form's Cancel and "Use" while a
  save is in flight.
- [x] Run `npx vitest run frontend/components/Pantry && npm run typecheck && npm run lint`.

### 7. Frontend: check-off restock dialog and status text
Open a picker for ingredient lines, and say when stock was added.

**To-do:**
- [x] Red: in `frontend/components/Groceries/__tests__/Groceries.test.tsx`:
  - update every existing product-line status assertion, positive and negative, to
    `Checked off ${name} · added to pantry` (DD-8): in 'checks a line off, refetches, hides it
    and offers Undo' (`Checked off ${milkName}`), and in 'a second check-off replaces the first
    Undo offer' both the `getByText(`Checked off ${breadName}`)` and the negative
    `queryByText(`Checked off ${milkName}`)`, so the negative check still means the first offer
    is gone;
  - add `createProduct: vi.fn()` to the `@/api/productsAPI` mock factory, and set its default
    in the top-level `beforeEach` (the file calls `vi.resetAllMocks()`);
  - add a `describe('Groceries tab: ingredient-line restock dialog')` whose `beforeEach`
    resolves `getProducts` with `catalogFixture` plus two flour Products:
    `{ id: 51, name: 'Zeta Flour', containerSize: 5, containerUnit: 'lbm', ingredient_id: 41,
    store_id: null, storeOrder: null }` and `{ id: 52, name: 'Alpha Flour', containerSize: 2,
    containerUnit: 'lbm', ingredient_id: 41, store_id: null, storeOrder: null }`, so the
    linked-first order is observable ('Zeta Flour' comes before 'Bread' although it sorts after
    it by name). Its tests:
    tapping the flour line's check-off opens a dialog named `Stock flour` and sends no PUT; the
    Products linked to flour are listed first; tapping a Product with "Containers bought" 2 (set
    through `getByLabelText('Containers bought')`) PUTs
    `{checked: true, restock_product_id, restockQty: 2}`, closes the dialog, refetches and shows
    `Checked off <flour name> · added to pantry`; "Check off only" PUTs `{checked: true}` and
    shows plain `Checked off <flour name>`; Cancel, Escape and a click on
    `getByTestId('restock-dialog-backdrop')` close it with no PUT, and focus returns to the row's
    check-off button (U9); a click inside the panel (on the dialog's heading) does not close it;
    an invalid count (blank, 0) shows `Containers bought must be greater than 0.` and sends
    nothing (U16), on a product tap and on the create form: with the count blank, "New product",
    fill the create form and Save → the error shows and neither `createProduct` nor
    `updateGroceryItem` is called; while the PUT is in flight every button inside the dialog
    (`within(dialog).getAllByRole('button')`, the picker's rows and "New product" included) is
    disabled and Escape is ignored (U6); a failed PUT keeps the dialog open with the error inside
    it (U7); while `getProducts` is still pending, the dialog shows `Loading products…` and
    "Check off only" still PUTs `{checked: true}`; when `getProducts` rejects, the dialog shows
    `Couldn't load products.` and its Retry (queried within the dialog) calls `getProducts`
    again and then lists the Products; "Check off only", the dialog's Cancel and Retry each
    `toHaveClass('min-h-12')` (U14); "New product" shows the create form without the
    ingredient or pantry sections, and Save POSTs the product with `ingredient_id` = flour's id
    and then PUTs the check-off with the new id, reloading the catalog; in the create view, the
    form's own Cancel (queried within the form element, since the dialog has its own Cancel)
    returns to the picker with no PUT and the dialog stays open; typing 'Alpha Flour' into the
    create form's name field shows the same-name button `Use Alpha Flour (2 lbm)`, and clicking
    it PUTs `{checked: true, restock_product_id: 52, restockQty: 1}` (the default count) with no
    `createProduct` call; a failed product POST shows `Could not create product: …` in the dialog
    and stays on the form; a failed PUT after a created product shows
    `Product was created; check-off failed: …` and returns to the picker with the new Product
    listed (in that test, `createProduct` resolves a new flour Product, and `getProducts`
    resolves the describe's list once for the mount, then that list plus the created Product for
    the post-create reload, so the reloaded picker lists it).
  Run `npx vitest run frontend/components/Groceries` and confirm the new and updated tests fail.
- [x] Green (COMPLETE 2026-12-13): create `frontend/components/Groceries/RestockDialog.tsx`. Build it like
  `frontend/components/shared/ConfirmDialog.tsx`: an outer `fixed inset-0 z-30` backdrop with
  `data-testid="restock-dialog-backdrop"`, whose click calls `onCancel` only when
  `event.target === event.currentTarget` and not `pending`, around a `role="dialog"`
  `aria-modal="true"` panel labelled through `aria-labelledby` with a `useId` title
  `Stock {groceryLineName(line)}` (which falls back to `Item #<id>` when `line.ingredient` is
  null). Take the Escape handler (ignored while `pending`) and the opener-focus return on unmount
  from `frontend/components/Pantry/AttachBarcodeModal.tsx`. Props: `line: GroceryListItem` (an
  ingredient line), `products: Product[]`, `stores: Store[]`, `catalogLoading: boolean`,
  `catalogFailed: boolean`, `onRetryCatalog: () => void`, `pending: boolean`,
  `error: string | null`, `onStock: (productId: number, qty: number) => Promise<void>`,
  `onCreateAndStock: (payload: ProductCreatePayload, qty: number) => Promise<'ok' |
  'create-failed' | 'created-failed'>`, `onCheckOffOnly: () => Promise<void>`,
  `onCancel: () => void`. The body starts with `<label htmlFor="restock-qty">Containers
  bought</label>` and a bare `<input id="restock-qty" type="number" min="0.01" step="any">`
  (string state, default `'1'`). There is no `<form>` around it: `ProductCreateForm` stays the
  only form in the dialog. A local `parseCount()` trims the string and returns the parsed
  number when it is finite and greater than 0; otherwise it shows
  `Containers bought must be greater than 0.` and returns null. Every action that stocks calls
  it first, returns on null, and passes the parsed number, never the string state. The picker
  area follows:
  - while `catalogLoading`, the text `Loading products…`;
  - when `catalogFailed`, the text `Couldn't load products.` and a Retry button calling
    `onRetryCatalog`;
  - otherwise `<ProductPicker products={products} isPreferred={p => p.ingredient_id ===
    line.ingredient_id} disabled={pending} …>` whose `onPick` runs `parseCount()` and calls
    `void onStock(product.id, count)`, and whose `onNew` switches to the create form (when
    `line.ingredient` is null, `onNew` instead shows
    `This line has no ingredient to link a new product to.` and stays on the picker).
  The create form renders only when `line.ingredient` is not null (so TypeScript narrows it) as
  `<ProductCreateForm rooms={[]} ingredients={[]}
  fixedIngredient={line.ingredient} includePantryEntry={false} stores={stores}
  sameNameMatch={{ products, onUse: product => (parseCount(), then void onStock(product.id,
  count)) }} saving={pending} onSubmit={payload => void submitCreate(payload)}
  onCancel={() => back to the picker} />`. `submitCreate(payload)` runs `parseCount()` (an
  invalid count sends nothing), then awaits `onCreateAndStock(payload, count)`: on
  `'created-failed'` the dialog switches back to the picker, and on `'create-failed'` it stays
  on the form. The `void` wrappers follow `_ScanModal.tsx`, whose handlers on these void props
  are written `payload => void createProductAndInstance(payload)` and
  `picked => void pickProduct(picked)`. The `error` prop renders inside the panel in both
  views. A secondary "Check off only" button and a Cancel button finish it, and
  both stay available while the catalog loads or has failed. The dialog's own buttons use a
  local `const TAP_TARGET = 'min-h-12 min-w-12';`, as `_Groceries.tsx` and `GroceryAddForm.tsx`
  do (with Step 6, every button in the dialog is at least 48 px: U14), and all are
  disabled while `pending`. With Step 6's `ProductPicker` `disabled` prop and
  `ProductCreateForm`'s `saving` lock, every button inside the dialog is then disabled while
  the PUT is pending.
- [x] Green: in `_Groceries.tsx`:
  - change the undo state to `{ lineId: number; name: string; restocked: boolean }` and render
    `Checked off {undo.name}{undo.restocked ? ' · added to pantry' : ''}`;
  - generalise `handleCheckOff(line, restock?: { productId: number; qty: number })` to PUT
    `{checked: true, ...(restock && {restock_product_id: restock.productId, restockQty:
    restock.qty})}` and set `restocked: line.product_id !== null || restock !== undefined`.
    `handleCheckOff` keeps clearing errors at its start (`setRowError(null)`,
    `setUndoError(null)`) as today; it only stops *setting* `rowError` on failure (the existing
    test 'clears the row error when another row action starts or the store filter changes'
    depends on that clear). It returns `Promise<string | null>` (the error message, or null on
    success), still reloads the list either way and still manages `rowWritePending` and
    `checkingLineId`;
  - add `restockLine` state (`GroceryListItem | null`) and `dialogError` (`string | null`),
    cleared whenever `restockLine` is set and at the start of each dialog action. The row's
    check-off button handler, for a product line, does
    `const message = await handleCheckOff(line); if (message) setRowError({ lineId: line.id,
    message })`; for an ingredient line it calls `setRestockLine(line)`, which opens the dialog
    whatever the catalog state;
  - `onStock(productId, qty)` and `onCheckOffOnly()` call `handleCheckOff(line, …)`; a non-null
    message goes to `dialogError` and the dialog stays open, and null closes it
    (`setRestockLine(null)`);
  - `onCreateAndStock(payload, qty)` sets `rowWritePending` true before
    `productsAPI.createProduct({name, brand || undefined, description || undefined,
    containerSize, containerUnit, ingredient_id: line.ingredient_id, ...(store_id !== null &&
    {store_id})})` and resets it in a `finally`. A failed create sets `dialogError` to
    `Could not create product: <message>` and returns `'create-failed'`. After a successful
    create it awaits `loadCatalog()`, then `handleCheckOff(line, {productId: created.id, qty})`:
    a message sets `dialogError` to `Product was created; check-off failed: <message>` and
    returns `'created-failed'`; null closes the dialog and returns `'ok'`;
  - render `<RestockDialog>` while `restockLine` is set, with `pending={rowWritePending}`,
    `products={catalog?.products ?? []}`, `catalogLoading={catalog === null && catalogError ===
    null}`, `catalogFailed={catalogError !== null}`, `onRetryCatalog={loadCatalog}`,
    `error={dialogError}` and `onCancel={() => setRestockLine(null)}`;
  - a newer check-off still replaces the Undo offer (U3), and the dialog hides nothing of the
    status region.
- [x] Run `npx vitest run frontend/components/Groceries && npm run typecheck && npm run lint`.

### 8. Frontend: Pantry "No room (N)"
Make room-less purchases easy to find.

**To-do:**
- [x] Red: in `frontend/components/Pantry/__tests__/Pantry.test.tsx` ("Pantry room column and
  filter"), change the `(unassigned)` test to assert an option named `No room (1)` and select it
  (the default mock lists `sauceItem` in room 2 and `beansItem` with `room_id: null`). Add a test
  that overrides `getPantryItems` so `include_unlisted` also returns
  `{ ...archivedItem, id: 16, room_id: null }`, turns "Show archived" on, and asserts the option
  is still `No room (1)`. Add a test that the count updates after a refetch removes a room-less
  row: archive `beansItem` through its row's `Archive item` button and the dialog's Archive
  button (as 'asks in an in-app dialog, then archives the row on Archive' does), with
  `updatePantry` resolving `{ ...beansItem, listed: false }` and the next `getPantryItems`
  resolving `[sauceItem]`, then assert the option reads `No room (0)`. Run
  `npx vitest run frontend/components/Pantry/__tests__/Pantry.test.tsx` and confirm they fail.
- [x] Green (COMPLETE 2026-12-13): in `_Pantry.tsx`, compute `const noRoomCount = pantry.filter(item =>
  item.listed && item.room_id == null).length` and render the option as
  `<option value={UNASSIGNED}>No room ({noRoomCount})</option>`. Update the comment above
  `UNASSIGNED`. The value stays `'unassigned'` and the filter logic is unchanged.
- [x] Run `npx vitest run frontend/components/Pantry && npm run typecheck && npm run lint`.

### 9. Docs
Keep the repo's own guidance current.

**To-do:**
- [x] (COMPLETE 2026-12-13) In `CLAUDE.md` § Backend architecture, add one bullet: **Restock on check-off:** a
  false→true `checked` PUT restocks the pantry in the same commit (`services/pantry_restock.py`,
  the most recently stocked row, an archived row restored with the bought qty, else a new
  room-less row). An ingredient line restocks only with `restock_product_id` + `restockQty`. The
  `pantryrestock` record lets a true→false PUT reverse it exactly. A generate reset and a manual
  re-add uncheck without reversing.
- [x] In `CLAUDE.md` § Backend architecture's **Layout** bullet, add `pantry restock
  (`pantry_restock.py`, check-off restock and Undo reversal)` to the `services/` list, after
  grocery generation.
- [x] In `CLAUDE.md` § Frontend architecture, extend the Groceries tab sentence with the
  ingredient-line restock dialog (`Groceries/RestockDialog.tsx`).

### 10. Verify All Tests Pass

Run the full suites to confirm nothing is broken:

**To-do:**
- [x] (COMPLETE 2026-12-13: 824 passed, 5 skipped) Run `cd backend && .venv/bin/pytest` and confirm all tests pass (5 expected DailyNote skips)
- [x] (COMPLETE 2026-12-13: 46 files, 658 tests passed) Run `npm run test` and confirm all Vitest tests pass
- [x] (COMPLETE 2026-12-13: 0 errors, 0 warnings; build clean apart from the chunk-size warning) Run `npm run typecheck && npm run lint` and confirm zero errors
- [x] (COMPLETE 2026-12-13: _Groceries.tsx:200; models/pantry_restock.py, models/__init__.py, routers/grocery_items.py) Check these grep facts: `grep -n "checked: true"
  frontend/components/Groceries/_Groceries.tsx` still hits the check-off, and `grep -rn
  "pantryrestock\|PantryRestock" backend/models backend/routers` hits the model and the router
- [x] (COMPLETE 2026-12-13: no failures) Investigate and fix any failures before marking the plan finished

## Human checks (owner, at the merge gate; not executor boxes)
`/run-feature`'s orchestrator quotes this section under 'Still needs you' in the Phase B
verification brief.

- First, on `main` (pre-F14 code) in the main checkout, after a backup (README "Backups") and
  before switching to this branch: run the F13 human-gate items deferred to before F14's gate
  (META-PLAN *Deferred follow-ups*, "F13 human gate not recorded"). After F14 a checked-off
  product line is restocked, so the F12 "Back on the list" item no longer reproduces for it.
  **Done (owner, 2026-12-13).**
- Stop any backend running from the main checkout. Online-backup the live database into the
  worktree (both paths are absolute, so the command is safe from any directory):
  `/home/rmila/Code/meals4irl-wt-grocery-restock/backend/.venv/bin/python -c "import sqlite3; s=sqlite3.connect('/home/rmila/Code/meals4irl/backend/M4I.db'); d=sqlite3.connect('/home/rmila/Code/meals4irl-wt-grocery-restock/backend/M4I.db'); s.backup(d); d.close(); s.close()"`.
  The copy is gitignored (`*.db*`), and `backend/database.py` opens `M4I.db` next to itself, so
  a backend started from this worktree uses the copy.
- Record the copy's schema before the first startup:
  `/home/rmila/Code/meals4irl-wt-grocery-restock/backend/.venv/bin/python -c "import sqlite3; c=sqlite3.connect('/home/rmila/Code/meals4irl-wt-grocery-restock/backend/M4I.db'); [print(r) for r in c.execute('SELECT type, name, sql FROM sqlite_master ORDER BY name')]; c.close()" > /tmp/m4i-schema-before.txt`.
  Start the backend from the worktree once
  (`cd /home/rmila/Code/meals4irl-wt-grocery-restock/backend && .venv/bin/uvicorn app:app`), stop
  it, record the same query to `/tmp/m4i-schema-after.txt`, and run
  `diff /tmp/m4i-schema-before.txt /tmp/m4i-schema-after.txt`. The only difference is the
  `pantryrestock` table and its `sqlite_autoindex_pantryrestock_1` UNIQUE index.
- On a phone, against that copy (`npm run dev:all:lan` from the worktree root): check off a
  product line, confirm the status says "· added to pantry" and that the Pantry tab shows the
  stock (in its last room, or under "No room (N)"). Undo, and confirm the pantry row returns to
  its prior value.
- Check off an ingredient-only line: the dialog lists linked Products first. Stock 2 of one,
  then try "New product" and "Check off only".
- Afterwards, delete the worktree copy:
  `rm /home/rmila/Code/meals4irl-wt-grocery-restock/backend/M4I.db*` (the worktree only). The
  live `M4I.db` is touched only after merge.
- After merge, before the first backend start on `main` against the live database, take an
  online backup to `/home/rmila/Code/meals4irl/backend/M4I.db.bak` (README "Backups",
  invariant 3); that start creates `pantryrestock`. Revert: the table is additive and pre-F14
  code never reads it, so reverting F14 leaves it in place harmlessly; no script drops it.

## Notes for fold-back
- Invariant 12 extends to `pantryrestock`: its FKs cascade from `grocerylistitem` and
  `pantryitem`, so any rebuild of those tables turns FKs off first, or it silently drops
  restock records (that only loses Undo, not stock), and uses the template's create-new → copy →
  DROP old → RENAME new order (renaming the old table first would rewrite `pantryrestock`'s FKs).
- The F12 contract's pre-F14 gap now remains only for ingredient lines checked off with
  "Check off only", or stocked with a Product that is not linked to the line's ingredient or whose
  container unit does not convert to the line's unit.

## Status
finished: true
