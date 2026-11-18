> **STATUS: Merged `c3ee890` (#39).** Frozen — historical record, do not edit.
> **Outcome:** F11: standing grocery list (`GroceryListItem`, product or ingredient lines, `source` generated/manual, upsert on POST) and its API. F12 generates into it; F13/F14 read and check it off.

# F11 — Standing grocery list: model + API

## Summary
Add the persistent standing grocery list: a new `GroceryListItem` table (one line per Product
or per Ingredient, never both) and a CRUD router (`GET /grocery_items/`, `POST /grocery_item`,
`PUT|DELETE /grocery_item/{grocery_item_id}`). A manual add upserts onto an existing line and
makes it user-owned (`source = manual`). Before the model, `eachUnitsEnum` is split into a
counted-units enum and a packaging enum, so ingredient grocery lines can be typed against
mass | volume | count without making packaging names valid ingredient units (invariant 6).
Backend only; the table is additive (`create_all` creates it, invariant 2).

**Decisions (resolved at planning, owner, 2026-10-21):**
- (a) Re-adding a line that already exists (checked or not) **unchecks it and sets `qty` (and
  `unit`) to the posted values**. A POST never sums onto the old qty. The line becomes `manual`.
- (b) Ingredient-line `unit` is **enum-typed and required**: `massUnitsEnum | volumeUnitsEnum |
  countUnitsEnum`. This needs `eachUnitsEnum` split first into `countUnitsEnum` (`EACH = "ea"`) +
  `packagingUnitsEnum` (`JAR … PKG`), as `enums.py`'s own docstring prescribes. The stored strings
  don't change, so `M4I.db` needs no migration. Product lines have `unit = NULL`.
- (c) ON DELETE CASCADE works in tests and production because `enable_sqlite_foreign_keys` is
  applied in both (the `enable_sqlite_foreign_keys(engine)` call in `database.py` and in the `session` fixture in `tests/conftest.py`); it is pinned by tests below.
- **Live DB (review DD-1, freeze warning only):** no step starts the backend against
  `backend/M4I.db` (tests use the in-memory DB). The first start against it, after Steps 3–5 are
  green, creates `grocerylistitem` with this DDL, and `create_all` never alters it afterwards, so
  any later schema change needs a rebuild script (invariant 2). A reverted or abandoned F11 leaves
  an inert, unused table (its FKs only cascade). That is accepted, and no drop procedure is kept.
- Not embedding `StorePublic`: `ProductPublic` already carries `store_id`/`storeOrder`, and F13
  depends on F19, whose `GET /stores/` supplies names and colors.

**Sizing.** 3/14 (data 1: additive table; unknowns 1: first CHECK/`ondelete` in the repo, needed
via `sa_column` because SQLModel 0.0.14's `Field` has no `ondelete`; coupling 1: restructures the
enums behind invariant 6 while keeping its vocabulary) → **S**; split check pass (5 end-state
facts, 6 plan steps, one phase, no gates).

## Research Findings
- **SQLModel is 0.0.14** (the `sqlmodel==0.0.14` pin in `requirements/requirements.txt`): `Field()` has no `ondelete`, so the
  FK columns must be `sa_column=Column(Integer, ForeignKey("product.id", ondelete="CASCADE"),
  unique=True, nullable=True)`. Nothing in the repo uses `CheckConstraint`/`ondelete` yet. The only
  `__table_args__` precedent is the named `UniqueConstraint` (`uq_recipe_ingredient_order`) on `RecipeIngredientLink` in `models/recipe_ingredient.py`.
  A probe (in-memory, StaticPool, FKs on) confirmed: deleting an unreferenced Product/Ingredient
  silently drops its grocery line; deleting a pantry-referenced Product still raises
  `FOREIGN KEY constraint failed` (→ the existing 409 in `delete_product` in `routers/products.py`), and after
  rollback the grocery line is still there. SQLite messages: `CHECK constraint failed: <name>`,
  `UNIQUE constraint failed: …`, `FOREIGN KEY constraint failed`.
- **Keep relationships one-way** (like `PantryItem.product = Relationship()` in `models/pantry.py`).
  A `back_populates` collection on Product/Ingredient without `passive_deletes=True` would make the
  ORM NULL the FK on delete, tripping the one-target CHECK.
- **Template:** `routers/pantry.py` + `models/pantry.py`. `PantryItemPublic` embeds `product:
  ProductPublic` via a runtime import (the `from .product import ProductPublic` import in `models/pantry.py`); the list route uses
  `selectinload` and a default-hidden bool filter (`include_unlisted: bool = False` in `read_pantry_items`);
  DELETE serializes the Public model before deleting (`delete_pantry_item`); `_integrity_detail(exc)` maps
  `is_fk_violation` (in `routers/_utils.py`) to a resource-specific 409. No route sets
  `status_code` (POST/DELETE return 200 with a body). `update_room` in `routers/rooms.py` inspects
  `model_dump(exclude_unset=True)` before `apply_update`: the precedent for deciding `source`.
  404 details read `"<Resource> not found."`.
- **Enum split ripple** (all `eachUnitsEnum` references): the `eachUnitsEnum` class and `ContainerUnit` alias in `enums.py`; the `from enums import ContainerUnit, eachUnitsEnum` import and the `containerUnit` default and its comment in `models/product.py`;
  the `from enums import …` import, `test_each_units_enum_values` and the `test_ingredient_each_unit_conversion_is_deferred` comment in `tests/test_deferred_features.py`; comments in `test_post_product_invalid_container_unit_returns_422`, `test_post_product_accepts_each_packaging_unit` and `test_put_product_accepts_each_packaging_unit` in `tests/test_products_router.py`;
  the unit-vocabulary and `packagingUnits` comments in `frontend/assets/constants.ts` (the frontend `packagingUnits` tuple already
  holds `'ea'` + packaging, so the union it mirrors is unchanged: comment-only edit).
  `values_stored_enum` with several classes raises on overlapping values
  (its overlap check in `models/_column_types.py`), so `'ea'` must live in exactly one class.
- **Tests:** `cd backend && .venv/bin/pytest` (no markers; `pytest.ini` `pythonpath = .`). Plain `test_<verb>_<resource>_<scenario>[_returns_<code>]` functions,
  per-file `_seed_*` helpers posting prerequisites through `client` (ids start at 1), exact
  `{"detail": …}` assertions. DB-constraint template: `tests/test_store_model.py` (`pytest.raises(
  IntegrityError)` around `session.commit()`, then `session.rollback()`). N+1 template:
  `test_pantry_router.py::test_get_pantry_items_loads_products_in_one_query`. No test enumerates
  tables or routes.

## Steps

### 1. Record the planning decisions in META-PLAN - COMPLETE (2026-10-21)
Persist the sizing and the decisions, and update F12's section, since the unit choice changes F12's
assumed contract (cross-session persistence rule).

**To-do:**
- [x] In `plans/META-PLAN.md` § "F11 — Standing grocery list", replace the line
  `**Sizing.** unscored (intake estimate M); split check pending.` (the same line recurs in other
  sections: anchor the Edit on the preceding `Baseline.` line plus the blank line, which is unique) with
  `**Sizing.** 3/14 (unknowns 1 — first CHECK/ondelete, via sa_column on SQLModel 0.0.14; data 1 — additive table; coupling 1 — splits eachUnitsEnum behind invariant 6, vocabulary unchanged) → **S**; split check pass.`
  Change the section title's `Effort M · ★FOCUS` to `Effort S · ★FOCUS`, the Backlog-summary row
  `**F11** — Standing grocery list: model + API **[FOCUS]** | M |` to `… **[FOCUS]** | S |`, and the
  effort tally from `42 pts` to `41 pts`.
- [x] In the same F11 section, replace the **Test-suite deltas** text
  `New \`backend/tests/test_grocery_*\` files; no frontend change.` with
  `New \`backend/tests/test_grocery_*\` files; \`test_deferred_features.py\` swaps the eachUnitsEnum test for the split-enum tests; comment-only edits in \`test_products_router.py\` and \`frontend/assets/constants.ts\`.`
- [x] In the same F11 section, replace the **Open risks / decisions** paragraph with:
  `**Open risks / decisions.** Resolved at planning (2026-10-21): (a) A manual add for a Product/Ingredient that already has a line unchecks it and sets its qty/unit to the posted values (never sums). (b) Ingredient-line unit is required and enum-typed as massUnitsEnum | volumeUnitsEnum | countUnitsEnum (\`IngredientLineUnit\` in enums.py), after splitting eachUnitsEnum into countUnitsEnum (EACH) + packagingUnitsEnum; product lines have unit NULL. (c) CASCADE is pinned by tests with FKs on. Any later rebuild of product or ingredient must keep the rebuild template's foreign_keys=OFF before BEGIN: with FKs on, DROP TABLE cascades into grocerylistitem and silently deletes its lines. (d) Once the backend has started against M4I.db, grocerylistitem's DDL is frozen (create_all never alters it); a reverted F11 leaves an inert, unused table, by decision.`
- [x] In the same F11 section's **Expected end state**, replace the text `` `unit` (ingredient lines
  only, null on product lines)`` (it wraps across two lines; anchor on both lines) with
  `` `unit` typed `IngredientLineUnit` (mass | volume | `ea`, never packaging; required on ingredient
  lines, null on product lines)``. In § "F13 — Groceries tab", in its **Open risks / decisions**
  paragraph, replace `and may be worth fixing in passing.` with
  `and may be worth fixing in passing. (d) Manual add of an ingredient line must offer only IngredientLineUnit (mass | volume | \`ea\`, F11), mirrored in frontend/assets/constants.ts per invariant 6; the existing \`packagingUnits\` tuple includes jar/box/… and must not be reused for it.`
- [x] In § "F12 — Grocery generation engine", in its **Open risks / decisions** paragraph, replace
  `(b) \`RecipeIngredientLink.unit\` is free text, so an unparseable or cross-family
unit with no density needs a defined fallback (an ingredient line in the recipe's unit,
never silently dropped).` with
  `(b) \`RecipeIngredientLink.unit\` is free text, but a grocery ingredient line's \`unit\` is enum-typed (\`IngredientLineUnit\`: mass | volume | count, F11), so generation must map recipe units into it (the display-only \`'x'\` → \`'ea'\`) and needs a defined fallback for an unparseable or cross-family unit with no density (never silently dropped, never stored as free text).`
  (Use the Edit tool against the file's exact current line breaks; re-read the paragraph first.)
  In the same F12 paragraph (review DD-8), replace `(d) Products never stocked: eligible as the default or not.` with
  `(d) Products never stocked: eligible as the default or not. (e) A checked line keeps its Product/Ingredient's unique slot (F11), so generation must decide what a shortfall does to a checked line, manual or generated: e.g. uncheck it and reset it to the shortfall as \`generated\` (mirroring F11's manual re-add, decision a), which for a checked manual line would amend the never-modify rule above, or leave it and report it. Otherwise a checked manual line blocks that item forever.`
- [x] In § "F14 — Restock on check-off", in its **Open risks / decisions** paragraph (review DD-9), replace the wrapped text `reverse the restock or leave the pantry
  alone.` (anchor on both lines; the pair occurs once) with
  `reverse the restock or leave the pantry alone. A manual re-add (POST /grocery_item, F11 decision a) also unchecks a checked line and means buy again, so it must never reverse a restock.`
- [x] Verify: `grep -n "Sizing.\*\* 3/14" plans/META-PLAN.md` prints one line, and
  `grep -n "IngredientLineUnit" plans/META-PLAN.md` prints lines in the F11, F12 and F13 sections, `grep -c "unique slot" plans/META-PLAN.md` prints `1`, and `grep -c "buy again" plans/META-PLAN.md` prints `1`.

### 2. Split `eachUnitsEnum` into `countUnitsEnum` + `packagingUnitsEnum` (TDD) - COMPLETE (2026-10-21)
Narrow the counted unit into its own enum so it can type ingredient-side fields; stored strings and
the container vocabulary stay identical.

**To-do:**
- [x] **Red.** In `backend/tests/test_deferred_features.py`, change the `from enums import ContainerUnit, densityUnitsEnum, eachUnitsEnum, massUnitsEnum, volumeUnitsEnum` import to
  `from enums import ContainerUnit, IngredientLineUnit, countUnitsEnum, densityUnitsEnum, massUnitsEnum, packagingUnitsEnum, volumeUnitsEnum`
  and replace `test_each_units_enum_values` with:
  - `test_count_units_enum_values`: `assert [m.value for m in countUnitsEnum] == ["ea"]`.
  - `test_packaging_units_enum_values`: `assert [m.value for m in packagingUnitsEnum] == ["jar", "box", "bag", "can", "bottle", "carton", "pkg"]`.
  - `test_container_unit_vocabulary_is_unchanged_by_the_split`: the set of member values over
    `get_args(ContainerUnit)` equals `{m.value for m in massUnitsEnum} | {m.value for m in volumeUnitsEnum} | {"ea", "jar", "box", "bag", "can", "bottle", "carton", "pkg"}`.
  - `test_ingredient_line_unit_excludes_packaging`: `get_args(IngredientLineUnit) == (massUnitsEnum, volumeUnitsEnum, countUnitsEnum)`, and no value of `packagingUnitsEnum` appears among its members' values.
  Run `cd backend && .venv/bin/pytest tests/test_deferred_features.py` and confirm it fails at import.
- [x] **Green.** In `backend/enums.py`, replace `class eachUnitsEnum` with two classes, keeping the
  existing docstring's content split between them:
  - `class countUnitsEnum(str, Enum)`: docstring "Units for individually counted things (eggs, lemons, garlic). Safe on ingredient-side fields; each-to-mass/volume conversion stays deferred (test_deferred_features.py)." Member `EACH = "ea"`.
  - `class packagingUnitsEnum(str, Enum)`: docstring "Non-measurement packaging descriptors for `Product.containerUnit` (the container a product comes in when no mass/volume measure describes it). Never wire onto an Ingredient-side field: 'jar' or 'box' are not ingredient units (split out of the former each-units enum, F11)." Members `JAR = "jar"`, `BOX = "box"`, `BAG = "bag"`, `CAN = "can"`, `BOTTLE = "bottle"`, `CARTON = "carton"`, `PKG = "pkg"`.
  - Change the alias to `ContainerUnit = massUnitsEnum | volumeUnitsEnum | countUnitsEnum | packagingUnitsEnum` (update its comment's "packaging/count descriptor" wording if needed).
  - Add, after it, `IngredientLineUnit = massUnitsEnum | volumeUnitsEnum | countUnitsEnum` with a comment: "Units a grocery ingredient line may carry (F11): measures plus a count, never packaging. PascalCase type alias, like ContainerUnit."
- [x] In `backend/models/product.py`: the `from enums import ContainerUnit, eachUnitsEnum` import → `from enums import ContainerUnit, countUnitsEnum`;
  `default=eachUnitsEnum.EACH` → `default=countUnitsEnum.EACH`; rewrite the whole `containerUnit`
  comment block (it opens with "Union-typed (mass | volume | each)") so it says "mass | volume | count | packaging" and "countUnitsEnum.EACH (\"ea\")".
- [x] Update the remaining `eachUnitsEnum` mentions (no behavior change):
  in `tests/test_products_router.py`, the comment in `test_post_product_invalid_container_unit_returns_422` → "massUnitsEnum, volumeUnitsEnum, countUnitsEnum or packagingUnitsEnum";
  the comments in `test_post_product_accepts_each_packaging_unit` and `test_put_product_accepts_each_packaging_unit` → "Every packagingUnitsEnum member";
  in `tests/test_deferred_features.py`, rewrite the whole comment block of
  `test_ingredient_each_unit_conversion_is_deferred` as one block (its sentences wrap across lines)
  so it names `countUnitsEnum`-based conversion and `packagingUnitsEnum` values and ends
  "No Ingredient field is typed against countUnitsEnum yet." (the assertion stays);
  in `frontend/assets/constants.ts`, the "Unit vocabularies mirror backend/enums.py (massUnitsEnum / volumeUnitsEnum / eachUnitsEnum)" comment → "(massUnitsEnum / volumeUnitsEnum / countUnitsEnum + packagingUnitsEnum)" (the parenthetical wraps across two comment lines; edit both as one block) and the "Non-measurement packaging descriptors — mirrors backend eachUnitsEnum." comment above `packagingUnits` →
  "Counted unit + non-measurement packaging descriptors — mirrors backend countUnitsEnum + packagingUnitsEnum." (comments only; the tuple is unchanged).
- [x] Verify, from the repo root, `grep -rn "eachUnitsEnum" backend frontend --include=*.py --include=*.ts --include=*.tsx | grep -v node_modules | grep -v .venv` prints nothing (empty output is the pass case; the pipeline exits 1 when nothing matches).
- [x] Run `cd backend && .venv/bin/pytest` (all pass; the only skips are the 5 deferred DailyNote
  tests; the four new enum tests pass and `test_each_units_enum_values` is gone) and
  `npm run typecheck && npm run lint` from the repo root; all green.
  - ✅ Red confirmed (ImportError on `IngredientLineUnit`); Green: pytest 397 passed / 5 skipped (DailyNote), typecheck, lint, vitest 346/346 all clean.
  - ✅ Review fix: stale "mass|volume|each" in the `values_stored_enum` docstring (`backend/models/_column_types.py`) → "mass|volume|count|packaging".

### 3. `GroceryListItem` model + DB constraints (TDD) - COMPLETE (2026-10-21)
Add the table, its CHECK/UNIQUE/CASCADE constraints and the Create/Update/Public models.

**To-do:**
- [x] Validate with tests only (review DD-5): do not start the backend (`uvicorn`, `npm run dev:api`/`dev:all`/`dev:all:lan`) in this step, even where an executing skill suggests checking that the server starts. Its lifespan `create_all` would create `grocerylistitem` in the live `backend/M4I.db`, possibly with non-final DDL (Summary, Live DB). pytest's in-memory DB, Vitest, typecheck and lint are the checks.
- [x] **Red.** Create `backend/tests/test_grocery_list_item_model.py` (use the `session` fixture,
  `pytest.raises(IntegrityError)` + `session.rollback()` as in `tests/test_store_model.py`;
  `pytest.raises(ValidationError)` from pydantic for model validation). Helpers:
  `_seed_ingredient(session) -> int` (adds `Ingredient(name="lemons")`) and
  `_seed_product(session) -> int` (adds `Product(name="Ragu", containerSize=24, containerUnit="ozm")`).
  Tests:
  - `test_product_line_round_trips_with_defaults`: insert `GroceryListItem(product_id=pid, qty=2)`; after `session.expire_all()` and `session.get`, `checked is False`, `source == grocerySourceEnum.MANUAL`, `unit is None`, `ingredient_id is None`.
  - `test_ingredient_line_round_trips_with_unit`: `GroceryListItem(ingredient_id=iid, qty=3, unit=countUnitsEnum.EACH)`; read back `unit == "ea"` (multi-class enum column returns value strings).
  - `test_line_with_neither_target_violates_check` and `test_line_with_both_targets_violates_check` → `IntegrityError` mentioning `ck_grocerylistitem_one_target`.
  - `test_product_line_with_unit_violates_check` and `test_ingredient_line_without_unit_violates_check` → `IntegrityError` mentioning `ck_grocerylistitem_unit_iff_ingredient`.
  - `test_second_line_for_same_product_violates_unique` and the same for an ingredient → `IntegrityError`.
  - `test_orphan_product_id_violates_fk` (`product_id=999`) → `IntegrityError` containing `FOREIGN KEY`.
  - `test_deleting_product_cascades_to_its_line` / `test_deleting_ingredient_cascades_to_its_line`: delete the parent with `session.delete(...)` + `session.commit()`; `session.exec(select(GroceryListItem)).all() == []`.
  - `test_ddl_declares_on_delete_cascade`: `session.connection().exec_driver_sql("PRAGMA foreign_key_list(grocerylistitem)").all()`; every row's `on_delete` column (index 6) is `"CASCADE"` and the referenced tables (index 2) are `{"product", "ingredient"}`.
  - Create-model validation (`GroceryListItemCreate.model_validate({...})`): neither target → `ValidationError` "exactly one of product_id or ingredient_id"; both → same; product line with `unit` → "product lines have no unit"; ingredient line without `unit` → "ingredient lines need a unit"; `unit="jar"` on an ingredient line → `ValidationError`; `qty` of `0`, `-1`, `float("nan")`, `float("inf")` → `ValidationError` (parametrize); and `source`/`checked` in the payload are ignored (not fields of the Create model: `"source" not in GroceryListItemCreate.model_fields`, same for `"checked"`).
  - Update-model validation: `GroceryListItemUpdate.model_validate({"qty": None})` and `{"checked": None}` and `{"unit": None}` → `ValidationError` containing "cannot be null"; `{"qty": float("inf")}` → `ValidationError`; `"source"`, `"product_id"`, `"ingredient_id"` not in `GroceryListItemUpdate.model_fields`.
  Run it and confirm it fails at import.
- [x] **Green.** In `backend/enums.py`, add after `IngredientLineUnit`:
  `class grocerySourceEnum(str, Enum)` with docstring "Who owns a grocery line's quantity (F11): `generated` lines may be rewritten by generation (F12); `manual` lines (user-created or user-adjusted) never are." Members `GENERATED = "generated"`, `MANUAL = "manual"`.
- [x] Move the finite-number validator to a shared module (review DD-7): create `backend/models/_validators.py` with module docstring "Shared Pydantic field validators for SQLModel models." and a public `reject_non_finite(value: float | None) -> float | None`, moved verbatim (body and docstring) from `_reject_non_finite` in `backend/models/product.py`, with `import math` at its top. In `backend/models/product.py`, delete `_reject_non_finite` and its now-dead `import math` (no other `math` use there), add `from ._validators import reject_non_finite` beside the `._column_types` import, and change both `field_validator("storeOrder")(_reject_non_finite)` call sites (ProductBase and ProductUpdate) to `field_validator("storeOrder")(reject_non_finite)`. Verify `grep -rn "_reject_non_finite" backend --include=*.py | grep -v .venv` prints nothing (empty output is the pass case; the pipeline exits 1 when nothing matches) and `cd backend && .venv/bin/pytest tests/test_products_router.py` passes (the existing non-finite storeOrder tests pin the behavior).
- [x] Create `backend/models/grocery_list_item.py`:
  - Imports: `from typing import TYPE_CHECKING, Optional, get_args`; `from pydantic import ValidationInfo, field_validator, model_validator`; `from sqlalchemy import CheckConstraint, ForeignKey, Integer`; `from sqlmodel import Column, Field, Relationship, SQLModel`; `from enums import IngredientLineUnit, grocerySourceEnum`; `from ._column_types import values_stored_enum`; `from ._validators import reject_non_finite`; runtime `from .ingredient import IngredientPublic` and `from .product import ProductPublic` (comment: neither module imports this one, so no cycle); `TYPE_CHECKING` imports of `Product`, `Ingredient`.
  - `GroceryListItemBase(SQLModel)`: class docstring (one standing list, no weeks/history; exactly one of product_id/ingredient_id; product line qty = number of containers with unit NULL; ingredient line qty = amount in `unit`). Fields `product_id: int | None = None`, `ingredient_id: int | None = None`, `qty: float = Field(gt=0)`, `unit: IngredientLineUnit | None = None`; `reject_non_finite_qty = field_validator("qty")(reject_non_finite)`.
  - `GroceryListItem(GroceryListItemBase, table=True)`:
    `__table_args__ = (CheckConstraint("(product_id IS NULL) <> (ingredient_id IS NULL)", name="ck_grocerylistitem_one_target"), CheckConstraint("(unit IS NULL) = (ingredient_id IS NULL)", name="ck_grocerylistitem_unit_iff_ingredient"))`;
    `id: int | None = Field(default=None, primary_key=True)`;
    override `product_id: int | None = Field(default=None, sa_column=Column(Integer, ForeignKey("product.id", ondelete="CASCADE"), unique=True, nullable=True))` and the same for `ingredient_id` → `ingredient.id` (comment: SQLModel 0.0.14's Field has no `ondelete`; sa_column lives on the table class, as the comment on the `PantryItem.lastStocked` override in `models/pantry.py` notes);
    `unit: IngredientLineUnit | None = Field(default=None, sa_column=Column(values_stored_enum(*get_args(IngredientLineUnit)), nullable=True))`;
    `checked: bool = False`;
    `source: grocerySourceEnum = Field(default=grocerySourceEnum.MANUAL, sa_column=Column(values_stored_enum(grocerySourceEnum), nullable=False))`;
    `product: Optional["Product"] = Relationship()` and `ingredient: Optional["Ingredient"] = Relationship()` with a comment: one-way on purpose; a back-populated collection on Product/Ingredient would need `passive_deletes=True` or the ORM would NULL the FK and trip the CHECK instead of letting the DB cascade.
  - `GroceryListItemCreate(GroceryListItemBase)`: `@model_validator(mode="after") def check_target_and_unit(self)`: raise `ValueError("exactly one of product_id or ingredient_id is required")` unless exactly one is set; if `product_id` is set and `unit is not None` → `ValueError("product lines have no unit")`; if `ingredient_id` is set and `unit is None` → `ValueError("ingredient lines need a unit")`; return self.
  - `GroceryListItemPublic(GroceryListItemBase)`: `id: int`, `checked: bool`, `source: grocerySourceEnum`, `product: ProductPublic | None = None`, `ingredient: IngredientPublic | None = None` (docstring: `product` carries `store_id`/`storeOrder` for F13's store sort and filter).
  - `GroceryListItemUpdate(SQLModel)`: `qty: float | None = Field(default=None, gt=0)`, `unit: IngredientLineUnit | None = None`, `checked: bool | None = None`; `reject_non_finite_qty = field_validator("qty")(reject_non_finite)`; the `reject_null_for_required_field` validator (copy of `PantryItemUpdate.reject_null_for_required_field` in `models/pantry.py`) on `"qty", "unit", "checked"`.
- [x] In `CLAUDE.md`'s **Unit columns** bullet, replace `` `Ingredient.massUnit`/`volumeUnit` and `Product.containerUnit` are typed`` with `` `Ingredient.massUnit`/`volumeUnit`, `Product.containerUnit` and `GroceryListItem.unit` (`IngredientLineUnit`: mass | volume | `ea`, never packaging) are typed``.
- [x] Register it: in `backend/models/__init__.py` add `from . import grocery_list_item  # noqa: F401` with the other module imports and re-export `GroceryListItem, GroceryListItemCreate, GroceryListItemPublic, GroceryListItemUpdate` following the file's existing re-export block.
- [x] Run `cd backend && .venv/bin/pytest tests/test_grocery_list_item_model.py -v`, then the full
  backend suite; all green. If the `sa_column` override on the table class does not produce the FK
  (the `PRAGMA foreign_key_list` test fails), switch to declaring `product_id`/`ingredient_id` only
  on the table class (dropping them from the Base and redeclaring them as plain `int | None = None`
  on `GroceryListItemCreate`/`GroceryListItemPublic`) and re-run.
  - ✅ Red confirmed (ImportError on `grocerySourceEnum`); Green: new model tests 31 passed first time (the `sa_column` FK override worked, no fallback needed); full pytest 428 passed / 5 skipped (DailyNote); typecheck, lint, vitest 346/346 clean. Backend never started.
  - ✅ Deviation: `check_target_and_unit` is annotated `-> Self` (typing, Python 3.12) instead of unannotated, to avoid a quoted annotation.
  - ✅ Review (3 subagents): correctness PASS, quality PASS, security 1 minor: `qty > 0` is Pydantic-only (table models skip validation; no DB CHECK on `qty`). Not applied: the plan fixes this DDL and the codebase has no DB range checks (`PantryItem.qty`, `Product.containerSize`). Hand-off for F12: build/update lines through `GroceryListItemCreate`/`GroceryListItemUpdate` (or validate qty) rather than writing raw `GroceryListItem` rows; the owner may instead add `CHECK (qty > 0)` before the backend first starts against M4I.db (DDL freezes then).

### 4. Grocery router: list, add (upsert), update, delete (TDD) - COMPLETE (2026-10-21)
Expose the list through four routes following `routers/pantry.py`.

**To-do:**
- [x] Validate with tests only (review DD-5): do not start the backend (`uvicorn`, `npm run dev:api`/`dev:all`/`dev:all:lan`) in this step, even where an executing skill suggests checking that the server starts. Its lifespan `create_all` would create `grocerylistitem` in the live `backend/M4I.db`, possibly with non-final DDL (Summary, Live DB). pytest's in-memory DB, Vitest, typecheck and lint are the checks.
- [x] **Red.** Create `backend/tests/test_grocery_items_router.py` (fixtures `client`, `session`).
  Helpers: `_seed_ingredient(client, name="lemons")` → `client.post("/ingredient", json={"name": name})`;
  `_seed_product(client, name="Ragu", store_id=None, storeOrder=None)` → `client.post("/product", json={"name": name, "containerSize": 24, "containerUnit": "ozm", "store_id": store_id, "storeOrder": storeOrder})`;
  `_seed_store(session)` as in `tests/test_products_router.py` (`session.add(Store(name="Costco", color="#2e7d32"))`, commit, return id). Tests:
  - `test_get_grocery_items_url_is_plural`: `GET /grocery_items/` → 200, `[]`.
  - `test_post_grocery_item_product_line_returns_line_with_embedded_product`: store seeded, product with `store_id=1, storeOrder=2.5`; POST `{"product_id": 1, "qty": 2}` → 200; body `id == 1`, `qty == 2`, `unit is None`, `checked is False`, `source == "manual"`, `ingredient is None`, `product["store_id"] == 1`, `product["storeOrder"] == 2.5`.
  - `test_post_grocery_item_ingredient_line_returns_embedded_ingredient`: POST `{"ingredient_id": 1, "qty": 3, "unit": "ea"}` → 200, `unit == "ea"`, `ingredient["name"] == "lemons"`, `product is None`.
  - `test_post_grocery_item_existing_line_updates_it_instead_of_duplicating`: a generated line seeded directly through `session` (`GroceryListItem(ingredient_id=1, qty=500, unit="g", source=grocerySourceEnum.GENERATED)`), then POST `{"ingredient_id": 1, "qty": 2, "unit": "cup"}` → 200 with the **same id**, `qty == 2`, `unit == "cup"`, `source == "manual"`; `GET /grocery_items/` has length 1.
  - `test_post_grocery_item_re_adding_checked_line_unchecks_and_sets_qty` (decision a): product line POSTed with qty 2, PUT `{"checked": true}`, POST `{"product_id": 1, "qty": 1}` → same id, `checked is False`, `qty == 1` (not 3), `source == "manual"`.
  - `test_post_grocery_item_orphan_product_returns_409` and `..._orphan_ingredient_returns_409`: → 409, `{"detail": "Referenced product or ingredient does not exist."}`.
  - `test_post_grocery_item_invalid_body_returns_422` (parametrize): `{}`-target (`{"qty": 1}`), both targets, product line with `"unit": "g"`, ingredient line without unit, ingredient line with `"unit": "jar"`, `"qty": 0`, `"qty": -1` → 422. Plus `test_post_grocery_item_non_finite_qty_returns_422`, parametrized over `"Infinity"`, `"-Infinity"` and `"NaN"`, which posts the raw JSON text `{"product_id": 1, "qty": <literal>}` via `content=` + `headers={"Content-Type": "application/json"}` exactly as `test_products_router.py::test_post_product_non_finite_storeOrder_returns_422` does → 422.
  - `test_put_grocery_item_invalid_body_returns_422` (review DD-3; parametrize over `{"qty": 0}`, `{"qty": -1}`, and `{"unit": "jar"}` on an ingredient line) and `test_put_grocery_item_non_finite_qty_returns_422` (raw `{"qty": <literal>}` for `Infinity`/`-Infinity`/`NaN`, in the form of `test_put_product_non_finite_storeOrder_returns_422`) → 422, and the line is unchanged afterwards.
  - `test_post_grocery_item_ignores_client_source_and_checked`: POST `{"product_id": 1, "qty": 1, "source": "generated", "checked": true}` → 200 with `source == "manual"`, `checked is False`.
  - `test_get_grocery_items_hides_checked_by_default` and `test_get_grocery_items_include_checked_returns_all` (`?include_checked=true`), ordered by `id`.
  - `test_get_grocery_items_loads_relations_without_n_plus_one`: three product lines and two ingredient lines, then count `SELECT` statements during `GET /grocery_items/` with the `before_cursor_execute` listener exactly as `test_pantry_router.py::test_get_pantry_items_loads_products_in_one_query` does; assert the count is ≤ 3 (the list query plus one `selectinload` per relation).
  - `test_put_grocery_item_qty_makes_generated_line_manual` (seed a generated line via `session`; PUT `{"qty": 4}` → `source == "manual"`) and `test_put_grocery_item_unit_makes_generated_line_manual` (ingredient line, PUT `{"unit": "tbsp"}`).
  - `test_put_grocery_item_checked_only_keeps_source`: generated line, PUT `{"checked": true}` → `checked is True`, `source == "generated"`; then PUT `{"checked": false}` → still `generated`.
  - `test_put_grocery_item_unit_on_product_line_returns_422`: → 422, `{"detail": "Product lines have no unit."}`; the line is unchanged.
  - `test_put_grocery_item_explicit_null_qty_returns_422` (`"qty cannot be null"` in `response.text`), and `..._null_unit_...` likewise.
  - `test_put_grocery_item_missing_id_returns_404` and `test_delete_grocery_item_missing_id_returns_404`: `{"detail": "Grocery item not found."}`.
  - `test_delete_grocery_item_returns_deleted_line_with_product`: → 200, body `id == 1` with `product["name"] == "Ragu"`; then `GET /grocery_items/?include_checked=true` is `[]`.
  Run it and confirm failures (404 on the unknown routes).
- [x] **Green.** Create `backend/routers/grocery_items.py`:
  - `router = APIRouter(tags=["grocery_items"])`; imports mirroring the import block of `routers/pantry.py`
    (`APIRouter, Depends, HTTPException`, `IntegrityError`, `selectinload`, `Session, select`,
    `get_session`, `apply_update, is_fk_violation`) plus the four models and `grocerySourceEnum`.
  - `_integrity_detail(exc: IntegrityError) -> str`: `"Referenced product or ingredient does not exist."` when `is_fk_violation(exc)`, else `"Database integrity constraint violated."` (same shape as `_integrity_detail` in `routers/pantry.py`). Add the comment (review DD-4): the fallback is reachable, because two concurrent POSTs for the same product/ingredient can both miss the lookup and the second trips UNIQUE; a client retry then upserts.
  - `GET /grocery_items/` → `list[GroceryListItemPublic]`, `def read_grocery_items(*, session = Depends(get_session), include_checked: bool = False)`: `select(GroceryListItem).options(selectinload(GroceryListItem.product), selectinload(GroceryListItem.ingredient)).order_by(GroceryListItem.id)`, filtered by `GroceryListItem.checked == False  # noqa: E712` unless `include_checked`.
  - `POST /grocery_item` → `GroceryListItemPublic`, `def create_grocery_item(*, session, grocery_item: GroceryListItemCreate)`: look up the existing line by `GroceryListItem.product_id == grocery_item.product_id` when `product_id` is set, else by `ingredient_id`. If found: set `qty` and `unit` from the body, `checked = False`, `source = grocerySourceEnum.MANUAL` (comment citing decision a: a manual add sets, never sums, and re-shows a bought line). Otherwise `GroceryListItem.model_validate(grocery_item)` (defaults give `checked=False`, `source=manual`). `session.add`; commit/refresh in `try`; `except IntegrityError as exc: session.rollback(); raise HTTPException(status_code=409, detail=_integrity_detail(exc))`.
  - `PUT /grocery_item/{grocery_item_id}` → `GroceryListItemPublic`: `session.get` → 404 `"Grocery item not found."`; `changes = grocery_item.model_dump(exclude_unset=True)` (precedent: `update_fields = room_data.model_dump(exclude_unset=True)` in `update_room`, `routers/rooms.py`); if `"unit" in changes and db_item.product_id is not None` → `HTTPException(422, "Product lines have no unit.")`; `apply_update(db_item, grocery_item)`; if `changes.keys() & {"qty", "unit"}`: `db_item.source = grocerySourceEnum.MANUAL` (comment: a quantity the user touched is user-owned, so F12 never rewrites it; `checked` alone leaves `source` alone); commit/refresh in the same `try`/`except IntegrityError` → 409 form.
  - `DELETE /grocery_item/{grocery_item_id}` → `GroceryListItemPublic`: 404 as above; `public = GroceryListItemPublic.model_validate(db_item)` **before** `session.delete` (comment as in `delete_pantry_item` in `routers/pantry.py`: embedded relations can't lazy-load from a deleted, expired instance); commit; return `public`.
- [x] No single-item `GET /grocery_item/{grocery_item_id}` (review DD-6): unlike the other routers, it is intentionally omitted because F12 and F13 read the list. Add a one-line comment above the PUT route saying so.
- [x] Register the router in `backend/app.py`: add `grocery_items` to the `from routers import …` line and `app.include_router(grocery_items.router)` in the `app.include_router(...)` block.
- [x] Run `cd backend && .venv/bin/pytest tests/test_grocery_items_router.py -v`, then the full suite; all green.
  - ✅ Red confirmed (36 failing, 404 on unknown routes); Green: `backend/routers/grocery_items.py` + `app.py` registration, 36/36 pass. Full pytest 464 passed / 5 skipped (DailyNote); vitest 346/346; typecheck and lint clean. Backend never started.
  - ✅ Review (3 subagents): correctness PASS, security PASS, quality 1 minor (return-type annotations on the `_seed_ingredient`/`_seed_product` test helpers) — fixed inline (`-> Response`), file re-run green.

### 5. Parent deletes cascade through the existing routes (TDD) - COMPLETE (2026-10-21)
Pin that the existing product/ingredient DELETE routes drop grocery lines and still 409 where they did.

**To-do:**
- [x] Validate with tests only (review DD-5): do not start the backend (`uvicorn`, `npm run dev:api`/`dev:all`/`dev:all:lan`) in this step, even where an executing skill suggests checking that the server starts. Its lifespan `create_all` would create `grocerylistitem` in the live `backend/M4I.db`, possibly with non-final DDL (Summary, Live DB). pytest's in-memory DB, Vitest, typecheck and lint are the checks.
- [x] Add to `backend/tests/test_grocery_items_router.py`:
  - `test_delete_product_removes_its_grocery_line`: product + its line; `DELETE /product/1` → 200; `GET /grocery_items/?include_checked=true` → `[]`.
  - `test_delete_ingredient_removes_its_grocery_line`: ingredient (no product references it) + its line; `DELETE /ingredient/1` → 200; list → `[]`.
  - `test_delete_pantry_referenced_product_still_409s_and_keeps_line`: product + pantry row (`client.post("/pantry_item", json={"product_id": 1, "qty": 1, "lastStocked": "2026-10-21"})`) + grocery line; `DELETE /product/1` → 409 `{"detail": "Product is referenced by another resource."}`; the grocery line is still listed.
- [x] Run them. They should pass without production changes (step 3's CASCADE plus the existing
  routes). If one fails, fix the cause in the model (never by changing the delete routes' 409
  contract) and re-run the full backend suite.
  - ✅ All three tests added and passing with no production changes (file 39/39). Full pytest 467 passed / 5 skipped (DailyNote). Backend never started.
  - ✅ Review (3 subagents): correctness PASS, security PASS (confirmed tests fail without CASCADE; 409 path rolls back cleanly), quality PASS. No fixes needed.

### 6. Verify All Tests Pass

Run the full test suites to confirm nothing is broken:

**To-do:**
- [x] Validate with tests only (review DD-5): do not start the backend (`uvicorn`, `npm run dev:api`/`dev:all`/`dev:all:lan`) in this step, even where an executing skill suggests checking that the server starts. Its lifespan `create_all` would create `grocerylistitem` in the live `backend/M4I.db`, possibly with non-final DDL (Summary, Live DB). pytest's in-memory DB, Vitest, typecheck and lint are the checks.
- [x] Run `cd backend && .venv/bin/pytest` and confirm all backend tests pass (5 expected DailyNote skips only).
- [x] Run `npm run test` from the repo root and confirm all Vitest tests pass (frontend code is unchanged apart from comments).
- [x] Run `npm run typecheck && npm run lint` from the repo root; both at zero.
- [x] Check the Expected end state: `grep -rln "class GroceryListItem" backend/models` prints `backend/models/grocery_list_item.py`; `grep -n "grocery_items" backend/app.py` shows the import and the `include_router` line; `git diff main --stat -- frontend` shows only `frontend/assets/constants.ts` (comments).
- [x] Investigate and fix any failures before marking the plan finished.
  - ✅ COMPLETE (2026-10-21). Backend never started; M4I.db untouched.
  - ✅ pytest: 467 passed, 5 skipped (all DailyNote, `tests/test_deferred_features.py`) on the full rerun. The first full run had one failure in pre-existing F7 code, `tests/test_rebuild_pantryitem_table.py::test_rebuild_aborts_on_unknown_size_mismatch`: `assert_recent_backup` exited with "bak is older than db" (its `getmtime(bak) < getmtime(db)` check, made right after `_online_copy`). The test passed alone and on the full rerun, so this is an mtime-timing flake on WSL2, not an F11 regression. Fixed in this PR at the owner's request (2026-10-21): both rebuild test files now take the gate's backup through `_take_fresh_backup`, which pins the `.bak` mtime to at least the DB's (used by `_backed_up_rebuild` and the module-CLI tests; the deliberate stale-backup tests are unchanged). 10 consecutive runs of both files: 59 passed each.
  - ✅ Vitest 346/346 (32 files); typecheck 0 errors; lint 0 errors / 0 warnings.
  - ✅ Expected end state: `backend/models/grocery_list_item.py` holds `class GroceryListItem`; `app.py` line 19 imports `grocery_items` and line 369 calls `include_router(grocery_items.router)`; `git diff main --stat -- frontend` shows only `frontend/assets/constants.ts` (2+/2-).

## Status
finished: true
