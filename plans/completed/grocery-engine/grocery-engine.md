> **STATUS: Merged** `6456279` (#49). Frozen — historical record, do not edit.
> **Outcome:** F12: `POST /grocery_items/generate?start_date=` diffs the week's recipe needs against pantry + unchecked lines, writes only `generated` lines, reports `manualConflicts`/unresolved needs. Its shortfall contract (kept in META-PLAN) is what F14, F34 and F35 build on.

# F12 — Grocery generation engine (visible week)

## Summary
`POST /grocery_items/generate?start_date=YYYY-MM-DD` collates the week's meal plans (7-day
half-open window), sums each ingredient's recipe needs, subtracts pantry stock and the unchecked
grocery list, and writes only the shortfall to the standing list: rounded-up whole containers of
the chosen Product, or an ingredient line when no Product fits. Generation is a diff, so running
it again adds nothing. It never modifies an unchecked `manual` line. A checked line with a new
shortfall is reset as `generated`. The math lives in a pure, reusable service. The router does
the I/O. The PR also clears every open push-review minor from #39 and #46 (owner, DD-6).
Contract: `plans/META-PLAN.md` § F12 (Expected end state, Open risks (a)–(e), aggregation unit,
`reset` field, the accepted pre-F14 gap).

## Research Findings
- `services/` modules are pure (no Session), e.g. `canonical_recipe.py`, `recipe_draft.py`. They
  use builtin `ValueError` only, Pydantic `BaseModel` result types, `_`-prefixed helpers and
  defensive sorting. `convert_quantity(qty, from_unit, to_unit, *, density=None,
  density_mass_unit=None, density_volume_unit=None)` (`services/unit_conversion.py`) raises
  `ValueError` on every failure. `normalize_unit` (same module) maps `x` → `ea` and has no production
  caller yet: F12 is the first.
- Live link units (read-only query, 2026-11-26): `cup` 12, `tbsp` 11, `x` 12, `g` 5, `tsp` 4,
  `ea` 1, and `NULL` 3. All 3 `NULL`-unit links also have a `NULL` qty ("to taste"). The live
  `grocerylistitem` table is empty. `mealOfDay` values are `Breakfast`/`Lunch`/`Dinner`, a free
  string with no backend enum.
- Unit read-back: `Ingredient.massUnit` and `GroceryListItem.source` come back as enum members.
  `Ingredient.volumeUnit`, `Product.containerUnit` and `GroceryListItem.unit` come back as plain
  strings. `lastStocked` exists only on `PantryItem` (NOT NULL date). `PantryItem.qty` counts the
  Product's containers. `GroceryListItem` has CHECKs (exactly one target; `unit` iff ingredient
  line), UNIQUE `product_id` and UNIQUE `ingredient_id`, and `qty > 0` finite. Nothing writes
  `source = generated` yet.
- `read_meal_plans` (`routers/meal_plans.py`): `start_date: date | None = Query(default=None)`, window
  `[start_date, start_date + timedelta(days=7))`. The planner's week starts on Sunday
  (`findDateWeekStartsWith` in `_MealPlannerStates.tsx`); the backend does not enforce it. `MealPlanBase.user_id` is a
  required int on the backend (`models/meal_plan.py`; the "broadcast" is a frontend fan-out of
  one row per user), so "a shared dinner counted once" means de-duplicating
  `(date, mealOfDay, recipe_id)`.
- Tests: `tests/conftest.py` has `session` (in-memory, FKs on) and a `client` that shares that
  session. Helpers are module-local `_seed_*` functions. There is no shared factory and no week
  builder. N+1 guard pattern: `test_get_grocery_items_loads_relations_without_n_plus_one` in
  `test_grocery_items_router.py`. Backend: 571 tests
  collected, 5 DailyNote skips. No frontend code calls any grocery endpoint.

## Design decisions

- **DD-1 — Engine split.** **Chosen:** pure service + router I/O. `services/grocery_generation.py`
  computes over plain input models. `routers/grocery_items.py` loads rows, applies writes and
  commits once (asked, dd-261126-029).
- **DD-2 — Default Product.** **Chosen:** rank a Product by the newest `lastStocked` across all
  its pantry rows (listed or archived), `id` desc to break ties. Never-stocked Products follow,
  `id` desc (owner decision d). Take the first one whose `containerUnit` at least one need
  converts to. If none converts, write an ingredient line (asked, dd-261126-030).
- **DD-3 — Ingredient-line unit and rounding.** **Chosen:** sum in the unit of the ingredient's
  existing *unchecked* line; otherwise in the base unit (`g` / `mL` / `ea`) of the family of the
  first need that resolves. Round the amount added up: `ea` to a whole number, mass and volume
  to 2 decimals (asked, dd-261126-031).
- **DD-4 — `sufficient`.** **Chosen:** true only when generation wrote no lines and found no
  `manualConflicts` and no `unresolved` entries (asked, dd-261126-032).
- **DD-5 — Report shapes.** **Chosen:** flat ids and amounts.
  `manualConflicts: [{grocery_item_id, product_id, ingredient_id, qty, neededQty, unit}]` and
  `unresolved: [{ingredient_id, recipe_id, qty, unit, reason}]` (asked, dd-261126-033).
- **DD-6 — Fold-ins.** **Chosen:** every open push-review minor from #39 and #46, frontend and
  scripts included (asked, dd-261126-034; the owner picked this over "only the files F12 edits").
- **DD-7 — Stock that cannot be converted.** **Chosen:** a pantry row or unchecked list line
  whose amount cannot convert to the aggregation unit is not counted. It is listed in
  `unresolved` (`recipe_id` null) with its reason (asked, dd-261126-035).
- **DD-8 — Created-line ids and the IntegrityError boundary.** **Chosen:** `_apply_plan(session,
  plan, lines_by_id)` builds or mutates the rows, calls `session.flush()` once after all writes
  and collects the ids (no extra SELECTs). The handler wraps `_apply_plan` *and*
  `session.commit()` in one `try/except IntegrityError`, so a UNIQUE race at the flush maps to
  409 (asked, dd-261126-039).
- **DD-9 — Reaching the loaded rows.** **Chosen:** `_load_generation_inputs` also returns
  `lines_by_id: dict[int, GroceryListItem]` of the ORM rows it loaded; `_apply_plan` uses it for
  `raise`/`reset` (no `session.get`) (asked, dd-261126-040).
- **DD-10 — Float tolerance.** **Chosen:** no absolute epsilon. Round the shortfall (in the target
  unit) to 4 decimal places before comparing it to 0, and round the `shortfall / containerSize`
  ratio to 4 decimals before the ceiling. Ingredient deltas: `ea` → `ceil(round(x, 4))`; mass and
  volume → `ceil(round(round(x, 4) × 100, 4)) / 100` (the scaled value is rounded again, since
  `1.1 × 100` is `110.00000000000001`). A delta `<= 0` writes nothing (asked, dd-261126-041).
  A product target whose rounded shortfall is positive buys at least 1 container (dd-261127-009).
- **DD-11 — Count-path message prefix.** **Chosen:** the prefix names units in display form
  through a private `_display_unit(unit)` in `unit_conversion.py`:
  `normalize_unit(unit_value(unit))` (DD-18), then `ea` shown as `x`, e.g.
  `"Cannot convert x to cup: Count units (x) do not convert to volume units"` (asked,
  dd-261126-042).
- **DD-12 — One shape for conflicts and unresolved entries.** **Chosen:** the service imports
  `GroceryManualConflict` and `GroceryUnresolved` from `models.grocery_list_item` (Step 4) and
  builds them directly; there are no service-local mirrors. Models never import services, so
  there is no cycle (asked, dd-261126-043).
- **DD-13 — CLAUDE.md pointer.** **Chosen:** Step 2 adds one clause to CLAUDE.md's "Unit
  columns" bullet pointing to `enums.unit_value` (asked, dd-261126-044).
- **DD-14 — Unit-family lookup.** **Chosen:** a public `unit_family(unit: str) ->
  Literal["mass", "volume", "count"]` in `unit_conversion.py`, a wrapper over `_resolve` (so `x`
  → `count`) that raises `ValueError` for an unknown unit. `_target_for` uses it for DD-3's base
  unit (asked, dd-261126-045).
- **DD-15 — Lost update between load and commit.** **Chosen:** accepted. A user edit that lands
  between generate's load and its commit can be overwritten; the user can re-edit. The handler
  carries a comment naming the race (asked, dd-261126-046).
- **DD-16 — Extra tests.** **Chosen:** add an archived-pantry-row router scenario, Algorithm 3's
  no-resolve and partial branches, the DD-10 rounding boundaries, the equal-`lastStocked` id
  tie-break, a same-day Lunch/Dinner collation case and exact-message tests for all three
  prefixed count-path messages (assumed: dd-policy, dd-261126-047).
- **DD-17 — Raise and conflict sums.** **Chosen:** round the sum to 4 decimals:
  `qty = round(line.qty + delta, 4)` for `raise` and `neededQty = round(line.qty + delta, 4)`
  for a manual conflict (Algorithm 8), so `0.1 + 0.2` stores `0.3` (asked, dd-261127-001).
- **DD-18 — `_display_unit` reuses `enums.unit_value`.** **Chosen:** Step 2 adds `unit_value`
  before `_display_unit`, which is `normalize_unit(unit_value(unit))` shown as `x` when it is
  `ea`; `unit_conversion.py` already imports from `enums`, and `enums` imports nothing from
  `services/` (asked, dd-261127-002).
- **DD-19 — Retire the #39/#46 Deferred follow-ups bullets.** **Chosen:** this PR, in Step 9: it
  deletes META-PLAN's "Open push-review minors from #39" and "Open push-review minors from #46"
  bullets, whose items DD-6 resolves; it is Step 9's one allowed edit outside F12 (asked,
  dd-261127-003).
- **DD-20 — Mixed-unit summation test.** **Chosen:** add a Step 7 case: needs of `1 cup` and
  `8 tbsp` against a 24-`fl oz` Product, no stock → one container (assumed: dd-policy,
  dd-261127-004).
- **DD-21 — Report field values.** **Chosen:** Step 7 and Step 8 assert every field of a
  `GroceryUnresolved` entry for an unconvertible need and for an unconvertible pantry row, and of
  a `GroceryManualConflict` (assumed: dd-policy, dd-261127-005).
- **DD-22 — Cardinality of `unresolved`.** **Chosen:** collapse duplicates. `unresolved` holds
  one entry per distinct `(ingredient_id, recipe_id, qty, unit, reason)`, keeping the first in
  Algorithm order, so an unconvertible link in a recipe planned on two days is reported once
  (Algorithm 4; asked, dd-261127-006).
- **DD-23 — Router density scenario.** **Chosen:** Step 8 adds a scenario that converts through
  an ingredient's density (egg at 50 g per `ea`, a `100 g` need against a 12-`ea` Product → one
  container), so the loader's `IngredientInfo` wiring is tested through the endpoint (assumed:
  dd-policy, dd-261127-007).
- Carried from META-PLAN, already assumed per DD policy and reviewed at the merge gate: the
  endpoint is `POST /grocery_items/generate?start_date=YYYY-MM-DD` (required, 7-day half-open
  window, Sunday not enforced). A link unit that cannot convert goes to `unresolved` and is never
  dropped. A link with a `qty` but no `unit` is `unresolved` with reason `"No unit"` (none exist
  live).

**Sizing (re-scored at planning, 2026-11-26).** 5/14 (surfaces 1, unknowns 1, data 0, gates 0,
test-infra 1, coupling 2, capabilities 0) → **M**. Split check passes: no XL, no L with a 2 in
Unknowns or Data, one phase, one gate, 10 steps.

## Algorithm (normative for Steps 5–8)

Per call (float tolerance per DD-10: values are rounded to 4 decimal places, never compared
against an epsilon):
1. **Collate.** Keep the `MealSlot`s with `leftover == False`. De-duplicate on
   `(date, mealOfDay, recipe_id)`. For each surviving slot, take every link of its recipe and
   skip `qty is None`. Order the needs by `(date, mealOfDay, recipe_id, order)`.
2. **Group** the needs by `ingredient_id`. Process ingredients in ascending id order.
3. **Resolve the target** (DD-2). Candidates are the Products with this `ingredient_id`, ranked.
   The first candidate that `_convertible(need, containerUnit)` accepts for at least one need
   becomes the target: a product target, unit `containerUnit`. Otherwise the target is an
   ingredient line, with its unit chosen per DD-3 (the base unit comes from
   `unit_family(need.unit)`, DD-14). With an existing unchecked ingredient line the target unit
   is that line's unit, and a need resolves only when `_convertible(need, line.unit)` accepts it;
   with no such line a need resolves when `unit_family` recognizes its unit (a mass, volume or
   count unit, after `normalize_unit`). When no need resolves at all, every need goes to
   `unresolved` and the ingredient is skipped, with reason `"No unit"` when the need's unit is
   None, otherwise `str(exc)` of the failing `unit_family` call (no existing line) or
   `convert_quantity` trial (existing line).
4. **Needs total.** Convert each need to the target unit with the ingredient's density. A need
   that raises `ValueError` goes to `unresolved` (`reason = str(exc)`). Sum the rest.
   `unresolved` (the entries of Algorithms 3, 4 and 5) holds one entry per distinct
   `(ingredient_id, recipe_id, qty, unit, reason)`: a duplicate, such as the same unconvertible
   link in a recipe planned on two days, is dropped, keeping the first in Algorithm order
   (DD-22).
5. **Available.** Use `availability_from(...)`. It counts the listed pantry rows of *every*
   Product of this ingredient (`qty × containerSize` in `containerUnit`), plus every *unchecked*
   list line for this ingredient: product lines of any of its Products (`qty × containerSize`
   in `containerUnit`) and its ingredient line (`qty` in `unit`). Each amount is converted to
   the target unit; DD-7 applies to failures. Checked lines count nowhere (the pre-F14 gap).
   Walk the inputs in a fixed order: Products by `id`, stock rows by `(product_id, qty)`, list
   lines by `id`, so the summed amount and the DD-7 `unresolved` entries do not depend on input
   order.
6. **Shortfall** = `round(needs − available, 4)`, clamped at 0. When it is `<= 0`, nothing is
   written.
7. **Delta** (DD-10). For a product target, `containers = ceil(round(shortfall / containerSize,
   4))`. For an ingredient target, `ceil(round(shortfall, 4))` when the unit is `ea`; otherwise
   `ceil(round(round(shortfall, 4) × 100, 4)) / 100`. A delta `<= 0` writes nothing.
8. **Write decision** on the target's own line (product line by `product_id`, ingredient line by
   `ingredient_id`):
   - no line → `create`, `qty = delta`;
   - unchecked `generated` → `raise`, `qty = round(line.qty + delta, 4)` (DD-17);
   - unchecked `manual` → no write. Add a `GroceryManualConflict` with `qty = line.qty`,
     `neededQty = round(line.qty + delta, 4)` and `unit = line.unit` (null for a product line, whose `qty`
     and `neededQty` count containers; the line's unit for an ingredient line);
   - checked (`manual` or `generated`) → `reset`, with `checked = False`, `qty = delta`,
     `source = generated`, and for an ingredient line `unit =` the target unit.

   A product line's `unit` stays null, and every ingredient-line unit goes through
   `normalize_unit`. Nothing ever lowers or deletes a line.
9. **Result:** writes, manual conflicts, unresolved entries, and
   `sufficient = not writes and not conflicts and not unresolved`.

## Steps

### 1. Fold in #39's grocery-router minors
Clear the open #39 push-review items in `routers/grocery_items.py` and its tests before the
router grows.

**To-do:**
- [x] Red: in `backend/tests/test_grocery_items_router.py` add
  `test_post_grocery_item_upsert_onto_generated_product_line_makes_it_manual`. Seed a product
  through `_seed_product(client)`, insert `_seed_generated_line(session, product_id=1, qty=1)`,
  POST `{"product_id": 1, "qty": 3}`, and assert the same id comes back with `qty == 3` and
  `source == "manual"`. Run it: it should pass already (it pins existing behavior), so keep it
  as a regression test.
- [x] Add `test_put_grocery_item_empty_body_leaves_generated_line_unchanged` (PUT `{}` → 200,
  unchanged, `source == "generated"`) and
  `test_put_grocery_item_qty_and_unit_together_makes_generated_ingredient_line_manual`
  (`{"qty": 2, "unit": "cup"}` sets both and makes it `manual`).
- [x] Red: add `test_post_grocery_item_unique_race_returns_retry_hint_409`. Seed the ingredient through
  `_seed_ingredient(client)` and its line through
  `_seed_generated_line(session, ingredient_id=1, qty=1, unit="g")`. Monkeypatch so the upsert's existing-line lookup finds no row: wrap `session.exec`
  so the first call's `.first()` returns `None`, delegating the rest. POST
  `{"ingredient_id": 1, "qty": 2, "unit": "g"}` and assert 409 with detail
  `"A grocery line for this product or ingredient already exists; retry to update it."`. Run
  it and confirm it fails on the generic detail.
- [x] Green: in `_integrity_detail` (`grocery_items.py`), keep the FK branch. Then return
  the retry-hint string above when `"UNIQUE" in str(exc.orig).upper()`; otherwise return the
  existing generic `"Database integrity constraint violated."`. Update the function's comment to match.
- [x] Change both `except IntegrityError as exc:` handlers (`:64`, `:93`) to
  `raise HTTPException(status_code=409, detail=_integrity_detail(exc)) from exc`.
- [x] Rename `update_grocery_item`'s body parameter `grocery_item` → `grocery_item_data` (`:73`
  and its uses at `:78`, `:81`). Remove the `"Decision (a): "` prefix from the comment at `:49`,
  keeping the explanation.
- [x] The optional "simplify `_integrity_detail` / handler order" item is moot: its own text says
  to skip it once the UNIQUE specialization lands, which this step does. Record that in Step 9's
  findings ticks.
- [x] Re-wrap the `values_stored_enum` docstring paragraph in `backend/models/_column_types.py`
  (around `:14-22`, "sqlalchemy.Enum cannot wrap the union directly") to the file's line width.
  Wording stays the same.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_grocery_items_router.py tests/test_grocery_list_item_model.py -q`.
- ✅ COMPLETE (2026-11-27): race test red before the fix, green after; Verify 74 passed; full backend suite 570 passed, 5 skipped.

### 2. Fold in #46's backend minors
Tidy `unit_conversion.py` (F12 calls it), add the shared unit read-back helper the engine's
loader uses, and close #46's backend test, script and README items.

**To-do:**
- [x] Red: in `backend/tests/test_units.py` add
  `test_convert_mass_to_count_with_per_volume_density_raises`:
  `convert_quantity(100, "g", "ea", density=1, density_mass_unit="g", density_volume_unit="mL")`
  raises `ValueError` matching `"requires a per-x ingredient density"`. Run it (it pins current
  behavior, so it should pass).
- [x] Red: in `backend/tests/test_units.py` add exact-message tests (`str(exc) == …`) for all
  three prefixed count-path messages (DD-11, DD-16):
  - `convert_quantity(1, "ea", "cup")` →
    `"Cannot convert x to cup: Count units (x) do not convert to volume units"`;
  - `convert_quantity(100, "g", "cup", density=50, density_mass_unit="g", density_volume_unit="ea")` →
    `"Cannot convert g to cup: This ingredient's density is per x, so it cannot convert between mass and volume"`;
  - `convert_quantity(100, "g", "ea", density=1, density_mass_unit="g", density_volume_unit="mL")` →
    `"Cannot convert g to x: Converting between mass and count (x) requires a per-x ingredient density"`.

  Update the exact detail in `backend/tests/test_ingredients_router.py`'s
  `test_get_ingredient_convert_each_to_volume_returns_400` to
  `"Cannot convert x to cup: Count units (x) do not convert to volume units"`. Run both files
  and confirm the new and updated tests fail.
- [x] Add `unit_value(unit: str | Enum | None) -> str | None` to `backend/enums.py`. It returns
  `None` for `None`, `unit.value` for an `Enum` member (checked before `str`, since the unit enums
  subclass `str`) and the string otherwise, with a docstring explaining the multi-enum
  plain-string vs single-enum member read-back. Create `backend/tests/test_enums.py` with the
  three cases; the enum case asserts `unit_value(massUnitsEnum.GRAMS) == "g"` and
  `type(unit_value(massUnitsEnum.GRAMS)) is str`. It comes before `_display_unit`, which
  calls it (DD-18); `enums.py` imports nothing from `services/`, so there is no cycle.
- [x] Green: in `services/unit_conversion.py` extend the existing `from enums import …` line
  with `unit_value`, add `from enum import Enum` and `from typing import Literal` beside
  `import math`, and add a private `_display_unit(unit: str | Enum) -> str` that computes
  `normalize_unit(unit_value(unit))` and shows `ea` as `x` (DD-11, DD-18), and
  prefix the three count-path messages (`:163`, `:202`, `:212`) with
  `f"Cannot convert {_display_unit(from_unit)} to {_display_unit(to_unit)}: "`. Leave the other
  messages as they are. The existing `match=` substrings in `test_units.py`'s count-path tests
  still match.
- [x] Add a public `unit_family(unit: str) -> Literal["mass", "volume", "count"]` to
  `services/unit_conversion.py` (DD-14): it returns `_resolve(unit)[0]`, so `x` → `"count"`, and
  raises `ValueError` for an unknown unit. Add tests in `test_units.py`: `"g"` → `"mass"`,
  `"cup"` → `"volume"`, `"ea"` and `"x"` → `"count"`, `"box"` raises `ValueError`.
- [x] Delete the unreachable same-family `if from_family == "count": return qty` branch and its
  comment (`:152-156`). In `_resolve`'s count branch (`:105-109`), move the final raise into the
  `except ValueError:` as `raise ValueError(f"'{unit}' is not a recognized mass, volume or count unit") from None`.
- [x] `CLAUDE.md` "Unit columns" bullet (DD-13): after "only single-enum columns such as
  `massUnit` read back members.", add "Read any unit column through `enums.unit_value`, which
  returns the plain value string either way."
- [x] `backend/tests/test_canonical_recipe.py`: add a `render_canonical` case whose instruction
  has a ref segment with `unit` `ea`, asserting `2x egg` appears in the Instructions section
  (follow the file's `_seed_flour_with_link` style).
- [x] `backend/tests/test_sample_recipes_seed.py`: after seeding, assert that the egg ingredient
  has `volumeUnit == "ea"`, `density == 50` and `massUnit` value `"g"`.
- [x] `backend/scripts/migrate_unit_strings.py`: remove the blank line after the comment at
  `:76`, and add one module-docstring sentence saying `'ea'` volume units are no longer
  normalized (F31).
- [x] The root `README.md` (not `backend/README.md`) "Backups" section (`:104`): add one short paragraph telling operators to run
  `SELECT DISTINCT containerUnit FROM product` (through `backend/.venv/bin/python`'s `sqlite3`,
  read-only) on an older DB copy and look for packaging units before running post-F31 code on it.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_units.py tests/test_ingredients_router.py tests/test_canonical_recipe.py tests/test_sample_recipes_seed.py tests/test_enums.py -q`, then, as a separate command from the repo root, the full
  `cd backend && .venv/bin/pytest -q`.
- ✅ COMPLETE (2026-11-27): three exact-message tests and the router detail red before the fix, green after; Verify 112 passed; full backend suite 584 passed, 5 skipped. Step-review minors fixed: `_display_unit` asserts a non-None value, a comment on the same-family branch says a second count unit needs its own factor table, and the `unit_family` parametrized test is type-hinted.

### 3. Fold in #46's frontend minors
The converter cleanup, its missing `x` test and the stale `constants.ts` comment.

**To-do:**
- [x] In `frontend/components/MealPlanner/RecipePanel/__tests__/IngredientUnitConverter.test.tsx`
  add a case that renders with `unitOverride='x'` and a per-`ea` density (e.g. `density 50`,
  `massUnit 'g'`, `volumeUnit 'ea'`) on a recipe ingredient whose own `unit` is `'g'`
  (`makeRecipeIngredient({ unit: 'g', ... })`; the helper's default is `'cup'`), so the test
  fails if the override is ignored. Assert that `x` and the mass units are offered (labels go
  through `unitLabel`) and that the convert request sends `'ea'`. Follow the file's existing API
  mock. Run it with `npx vitest run frontend/components/MealPlanner/RecipePanel/__tests__/IngredientUnitConverter.test.tsx`:
  it pins current behavior, so it should pass, and it guards the refactor below.
- [x] In `IngredientUnitConverter.tsx`, replace the `allConvertibleUnits[0]` fallback (`:41`)
  with `massUnitsWithoutX[0]`. Remove `allConvertibleUnits` (`:28`) and its comment
  (`:26-27`): the fallback was its only use, and `noUnusedLocals` would otherwise fail typecheck.
  Choose the bridged families from `volumeUnit === countUnits[0]` (`:56-57`, replacing the
  `'ea'` literal), and replace the array-identity `bridgedFamilies.includes(...)`/`find(...)`
  logic (`:59-61`) with a direct family check. Delete or reword the
  `// Families compare by identity…` comment above it to match. Rendered options and requests must not change.
- [x] Move the component-local `normalizeUnit` (`:19`) to `frontend/lib/format.ts` next to
  `unitLabel`, export it, import it through `@/lib/format`, and add a unit test (`'x'` → `'ea'`,
  any other unit unchanged) in `frontend/lib/__tests__/format.test.ts`.
- [x] `frontend/assets/constants.ts`: reword the `'x' is a display-only pseudo-unit…` comment above
  `massUnits` to say that `x` is the display and
  alias form of `ea`. The conversion endpoint accepts it, it is never stored, and it is excluded
  from `massUnitsWithoutX`.
- [x] Verify: `npm run test && npm run typecheck && npm run lint`.

### 4. Generate response models
The wire shape of `POST /grocery_items/generate` (DD-5), defined before anything returns it.

**To-do:**
- [x] In `backend/models/grocery_list_item.py`, after `GroceryListItemPublic`, add non-table
  `SQLModel` classes, following the `IngredientConversionResult` precedent (camelCase compound
  fields, snake_case FK ids):
  - `GroceryManualConflict`: `grocery_item_id: int`, `product_id: int | None`,
    `ingredient_id: int | None`, `qty: float`, `neededQty: float`, `unit: str | None`.
  - `GroceryUnresolved`: `ingredient_id: int`, `recipe_id: int | None`, `qty: float | None`,
    `unit: str | None`, `reason: str`.
  - `GroceryGenerateResult`: `lines: list[GroceryListItemPublic]`,
    `manualConflicts: list[GroceryManualConflict]`, `unresolved: list[GroceryUnresolved]`,
    `sufficient: bool`, `reset: list[int]`.

  Docstring on `GroceryGenerateResult`: `reset` holds the ids of checked lines that were
  unchecked and reset, and each of them also appears in `lines`.
- [x] Add a round-trip test in `backend/tests/test_grocery_list_item_model.py`:
  `GroceryGenerateResult.model_validate({...})` with one entry of each list keeps every field
  name.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_grocery_list_item_model.py -q`.

### 5. Service: inputs and need collation
Create the pure service module with its input models and the collation rules (Algorithm 1–2).

**To-do:**
- [x] Create `backend/services/grocery_generation.py` with a module docstring. It is pure (no
  Session, no queries; the router loads and writes), it implements the META-PLAN F12 contract,
  and its shortfall function is reusable with any availability source (pantry + list now,
  pantry-only for the later recipe explorer).
- [x] Define the Pydantic `BaseModel` inputs (all units are plain `str`; the loader passes them
  through `enums.unit_value`):
  - `MealSlot(date: date, mealOfDay: str, recipe_id: int, leftover: bool)`;
  - `NeedLine(recipe_id: int, ingredient_id: int, order: int, qty: float | None, unit: str | None)`;
  - `IngredientInfo(id: int, density: float | None, massUnit: str | None, volumeUnit: str | None)`;
  - `ProductInfo(id: int, ingredient_id: int, containerSize: float, containerUnit: str, lastStocked: date | None)`;
  - `StockRow(product_id: int, qty: float)` (listed pantry rows only);
  - `ListLine(id: int, product_id: int | None, ingredient_id: int | None, qty: float, unit: str | None, checked: bool, source: grocerySourceEnum)`;
  - `Amount(qty: float, unit: str | None, recipe_id: int | None = None)`.
- [x] Red: create `backend/tests/test_grocery_generation.py` (pure tests, no fixtures, like
  `test_units.py`) for `collate_needs(meals: list[MealSlot], links: list[NeedLine]) -> list[NeedLine]`:
  - three slots with the same `(date, "Dinner", recipe_id)` (a three-person shared dinner)
    yield the recipe's links once;
  - the same recipe on two different days counts twice;
  - the same recipe at `Lunch` and at `Dinner` on the same day counts twice (the dedup key
    includes `mealOfDay`; DD-16);
  - a `leftover=True` slot adds nothing;
  - a link with `qty=None` is skipped;
  - the output is ordered by `(date, mealOfDay, recipe_id, order)`;
  - a recipe that appears in `meals` but has no links yields nothing.
  Run them and confirm they fail (ImportError / missing function).
- [x] Green: implement `collate_needs`. Then refactor and confirm green.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_grocery_generation.py -q`.

### 6. Service: the shared shortfall function and availability
"Need − available" as one reusable pure function (Algorithm 4–6, DD-7, DD-10).

**To-do:**
- [x] Red: tests in `test_grocery_generation.py` for
  `shortfall(needs: list[Amount], available: list[Amount], target_unit: str, ingredient: IngredientInfo) -> ShortfallResult`,
  where `ShortfallResult(BaseModel)` has `amount: float` (≥ 0, in `target_unit`) and
  `unresolved: list[UnresolvedAmount]`, and `UnresolvedAmount(BaseModel)` has `amount: Amount`
  and `reason: str` (both defined in `grocery_generation.py` in this step).
  - capability example: need `50 fl oz`, available `[12 fl oz]` → `38`;
  - mass vs `x` with a per-`ea` density (egg 50 g/ea): need `100 g` in target `ea` → `2`;
  - a need in `x` converts as `ea` (through `convert_quantity`'s alias);
  - mass vs `x` with **no** density: the need is unresolved (reason from `ValueError`), not an
    error, and the amount is 0;
  - a need with `unit=None` is unresolved with reason `"No unit"`;
  - available above the need → `0`, never negative;
  - conversion drift is rounded away (DD-10): need `4 qt`, available `[1 gal]`, target `gal` →
    `0`, not `5.28e-7`;
  - an unconvertible available amount is left out and listed as unresolved (DD-7).
- [x] Red: tests for `availability_from(products: list[ProductInfo], stock: list[StockRow], lines: list[ListLine], ingredient_id: int) -> list[Amount]`:
  - a pantry row of `0.5` × a 12-`ea` carton → `Amount(6, "ea")`;
  - unchecked product lines of any of the ingredient's Products count as `qty × containerSize`;
  - the unchecked ingredient line counts as `qty` in `unit`;
  - checked lines and other ingredients' rows are excluded;
  - shuffled `products`/`stock`/`lines` give the same list, in the Algorithm 5 walk order.
  Run and confirm failure.
- [x] Green: implement `shortfall` and `availability_from`. Pass `density=ingredient.density,
  density_mass_unit=ingredient.massUnit, density_volume_unit=ingredient.volumeUnit` into
  `convert_quantity`. Catch only `ValueError` per amount. Sort the inputs as in Algorithm 5 before
  converting. Compute `max(0.0, round(total_needs − total_available, 4))` (DD-10).
  Review triage: finiteness of summed totals accepted, not guarded (assumed: dd-policy, dd-261127-008).
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_grocery_generation.py tests/test_units.py -q`.

### 7. Service: product resolution and the write plan
Turn the shortfalls into concrete line writes and reports (Algorithm 3, 7–9; DD-2, DD-3, DD-4,
DD-10, DD-12, DD-14, DD-17, DD-20, DD-21, DD-22).

**To-do:**
- [x] Define the outputs:
  `LineWrite(BaseModel)` (`kind: Literal["create", "raise", "reset"]`, `line_id: int | None`,
  `product_id: int | None`, `ingredient_id: int | None`, `qty: float`, `unit: str | None`).
  Exactly one of `product_id`/`ingredient_id` is set: a product-target write has
  `ingredient_id = None` and `unit = None`; an ingredient-target write has `product_id = None`
  and a non-null `unit` (the CHECKs on `GroceryListItem`). And
  `GenerationPlan(writes: list[LineWrite], manual_conflicts: list[GroceryManualConflict],
  unresolved: list[GroceryUnresolved], sufficient: bool)`. Import `GroceryManualConflict` and
  `GroceryUnresolved` from `models.grocery_list_item` (Step 4) and build them directly (DD-12);
  `models/` never imports `services/`, so there is no cycle. `plan_generation` maps each
  Step 6 `UnresolvedAmount` `u` of an ingredient to
  `GroceryUnresolved(ingredient_id=<the ingredient's id>, recipe_id=u.amount.recipe_id, qty=u.amount.qty, unit=u.amount.unit, reason=u.reason)`,
  and builds the Algorithm 3 no-resolve entries the same way from each need, then drops
  duplicate entries per Algorithm 4 (DD-22).
- [x] Red: tests for `rank_products(products: list[ProductInfo]) -> list[ProductInfo]`. Stocked
  Products come first by `lastStocked` desc and then `id` desc; never-stocked ones follow by `id`
  desc. Add a two-product default case: the most recently stocked Product wins even when another
  has a higher id. Add a tie-break case (DD-16): two Products with equal `lastStocked` rank by
  `id` desc.
- [x] Red: tests for `plan_generation(meals, links, ingredients: dict[int, IngredientInfo], products, stock, lines) -> GenerationPlan`:
  - the capability example: need 50 fl oz, pantry 0.5 × 24 fl oz → `create` with product line
    `qty 2`;
  - eggs: 3 `x` + 9 `x` across two recipes, with a 12-`ea` carton Product → one `create` of
    `qty 1`; with pantry `0.5` carton, a need of 9 → `qty 1`, and a need of 6 → nothing;
  - 3 `x` red bell peppers with a size-1 `ea` Product → `qty 3`;
  - no Product → an ingredient `create` in the base unit (`g` for a gram need, `ea` for `x`
    needs, rounded up to whole; mass and volume rounded up to 2 decimals);
  - a Product whose `containerUnit` no need converts to is passed over for the next one, or for
    an ingredient line (DD-2);
  - an existing unchecked `generated` product line, plus a new shortfall → `raise` with
    `qty = round(old + delta, 4)`;
  - no Product, no stock, a `0.3 cup` need and an existing unchecked `generated` ingredient line
    of `0.1 cup` (counted as available, so the shortfall and delta are `0.2`) → `raise` with
    `qty == 0.3` exactly, not `0.30000000000000004` (DD-17);
  - an unchecked `manual` line below the need → no write, and a conflict with
    `qty = line.qty` and `neededQty = round(line.qty + delta, 4)`;
  - a `manual` line above the need → no write, no conflict;
  - a checked line (`manual` and `generated`, parametrized) with a positive shortfall →
    `reset` with `qty = delta`; for an ingredient line the unit is the target unit;
  - a checked line with no shortfall → nothing;
  - a lowered generated line the user edited (now `manual`) is not raised back;
  - an existing unchecked ingredient line in `cup` → the aggregation is in `cup` (DD-3);
  - `sufficient` is true only for the empty result, and false when there is only an
    unresolved entry or only a conflict (DD-4);
  - every product-target write has `ingredient_id is None` and `unit is None`, and every
    ingredient-target write has `product_id is None` and a non-null `unit`;
  - Algorithm 3's no-resolve branch (DD-16): every need's unit is unrecognized (e.g. `box`) and
    no unchecked ingredient line exists → nothing written, every need in `unresolved` with
    reason `"'box' is not a recognized mass, volume or count unit"` (`str(exc)` of the
    `unit_family` error), no exception; a unit-less need (`qty` set, `unit=None`) in the same
    branch gets reason `"No unit"`;
  - Algorithm 3's partial branch (DD-16): two needs, one converts to the Product's
    `containerUnit` and one does not → the Product is the target, the convertible need is
    written, the other is in `unresolved`;
  - rounding boundaries (DD-10): a `4 qt` need against a 1-`gal` Product with one pantry
    container → nothing written; a `16 tbsp` need against a 1-`cup` Product with one pantry
    container → nothing written; a `6 cup` need against a 48-`fl oz` Product with no stock →
    exactly `qty 1`; a no-Product `1.1 g` need with no stock and no existing line → an
    ingredient `create` in `g` of exactly `1.1` (not `1.11`; a `cup` need would land in the
    `mL` base unit, DD-3, as `260.25`);
  - mixed-unit summation (DD-20): needs of `1 cup` and `8 tbsp` for one ingredient against a
    24-`fl oz` Product with no stock → one `create` of `qty 1` (each need is converted before
    summing: `8 + 4.0000135… = 12.0000135` fl oz; summing raw qtys as `9 cup` = `72 fl oz`
    would give `3`);
  - report field values (DD-21): assert every field of the `GroceryUnresolved` entry for an
    unconvertible need (`ingredient_id`, `recipe_id` = that need's recipe, `qty`, `unit` = the
    need's own, `reason`) and for an unconvertible listed pantry row (e.g. a `g` target and a
    pantry row of a second, `cup` Product of a density-less ingredient: `recipe_id is None`,
    `qty = row.qty × containerSize`, `unit = containerUnit`, `reason`), and every field of a
    `GroceryManualConflict` for a product line (`grocery_item_id`, `product_id`,
    `ingredient_id is None`, `qty`, `neededQty`, `unit is None`) and for an ingredient line
    (`product_id is None`, `ingredient_id`, `unit` = the line's unit);
  - `unresolved` cardinality (DD-22): one recipe planned on two days, with links of `1 cup` and
    `100 g` of one density-less ingredient against a `fl oz` Product → the Product is the
    target, and `unresolved` holds exactly one entry for the `100 g` need, not one per day;
  - determinism: shuffled inputs give the same plan.
  Run and confirm failure.
- [x] Green: implement `rank_products`, `_convertible(need: Amount, unit: str, ingredient) -> bool`
  (a `convert_quantity` trial in `try/except ValueError`), `_target_for(...)` (the DD-3 base unit
  from `unit_conversion.unit_family`, DD-14), `_round_delta(...)` (DD-10) and `plan_generation`,
  exactly as in the Algorithm section. Write ingredient-line units through
  `normalize_unit`. Refactor and confirm green.
  Review triage: min-1-container (dd-261127-009), non-finite ratio accepted (dd-261127-010), ingredients precondition kept (dd-261127-011); all assumed: dd-policy.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_grocery_generation.py -q`.

### 8. Router: `POST /grocery_items/generate`
Load the week, run the plan, apply it in one commit and return `GroceryGenerateResult`.

**To-do:**
- [x] Red: create `backend/tests/test_grocery_generate_router.py` using the `client`/`session`
  fixtures and module-local direct-session builders: `_seed_kind(session)`,
  `_seed_user(session, name)`, `_seed_ingredient(session, name, density=None, massUnit=None, volumeUnit=None)`,
  `_seed_recipe(session, title, links: list[tuple[int, float | None, str | None]])` (a
  RecipeKind is required), `_seed_meal(session, day, mealOfDay, recipe_id, user_id, leftover=False)`,
  `_seed_product(session, name, ingredient_id, containerSize, containerUnit)`,
  `_seed_pantry(session, product_id, qty, lastStocked, listed=True)` and
  `_seed_line(session, **fields)`. Use a fixed Sunday, `WEEK = date(2026, 11, 22)`. Pin every
  scenario in the Expected end state through the endpoint:
  - the capability example (50 fl oz vs 0.5 × 24 fl oz → a `qty 2` product line,
    `source "generated"`, unit null);
  - the three egg/pepper `ea` examples;
  - a conversion through density (DD-23): egg seeded with `density=50, massUnit="g",
    volumeUnit="ea"`, a recipe link of `100 g` egg, a 12-`ea` Product and no stock → one product
    line of `qty 1` (100 g = 2 `ea` → 1 container), so the loader's density, `massUnit` and
    `volumeUnit` reach `convert_quantity`;
  - a three-person shared dinner counted once;
  - a leftover lunch adding nothing;
  - a "to taste" skip;
  - a zero-product ingredient line;
  - the two-product default;
  - **regenerating twice adds nothing** (the second call returns `lines == []`,
    `sufficient == true` and an unchanged list);
  - swapping one recipe (PUT the meal plan's `recipe_id`) and regenerating adds only that
    recipe's shortfall and leaves the old lines;
  - **a manual line below the need is left unchanged byte-for-byte and reported** in
    `manualConflicts`;
  - **a generated line the user lowered through `PUT /grocery_item/{id}` (now `manual`) is not
    raised back**;
  - a manual line above the need is not lowered;
  - **a checked `manual` and a checked `generated` line with a positive shortfall are unchecked,
    reset as `generated` and listed in `reset`, and appear in `lines`**;
  - a checked line with no shortfall stays checked, unchanged and not in `reset`;
  - meals outside `[WEEK, WEEK + 7 days)` are ignored (the day before and day 7);
  - an unconvertible need appears in `unresolved` with `sufficient false`, and every field of
    its entry is asserted (`ingredient_id`, `recipe_id` = the need's recipe, `qty`, `unit`,
    `reason`); an unconvertible listed pantry row's entry has `recipe_id` null,
    `qty = qty × containerSize` and `unit = containerUnit` (DD-21);
  - the manual-conflict scenario above asserts every field of its `manualConflicts` entry
    (`grocery_item_id`, `product_id`/`ingredient_id`, `qty`, `neededQty`, `unit`) (DD-21);
  - an archived pantry row (`listed=False`) is not counted as stock, but it does make its Product
    the most recently stocked default over a higher-id Product with an older listed row
    (DD-2, DD-16);
  - an empty week → `{lines: [], manualConflicts: [], unresolved: [], sufficient: true, reset: []}`;
  - a missing or malformed `start_date` → 422;
  - response loading has no N+1: with the `before_cursor_execute` listener of
    `test_get_grocery_items_loads_relations_without_n_plus_one` (`test_grocery_items_router.py`),
    after `session.expunge_all()`, count the SELECTs of a generate that writes 1 line and, on a
    fresh setup (a separate test or a parametrized case), of one that writes 3 lines including
    one `raise` and one `reset` of existing lines. In both setups every written line is a
    product line (`selectinload` skips the ingredient SELECT when no row has an
    `ingredient_id`, so mixing kinds changes the count by one), and both seed at least one
    meal, link, Product, pantry row and existing list line, so every loader query runs in each;
    then assert the two counts are equal.

  Run and confirm failure (404/405).
- [x] Green: in `routers/grocery_items.py`, keeping the three alphabetized import groups, add
  `from datetime import date, timedelta` (a new stdlib group above fastapi), `Query` on the
  existing `fastapi` line, `from sqlalchemy import func` (before `sqlalchemy.exc`), `MealPlan`
  (`models.meal_plan`), `RecipeIngredientLink` (`models.recipe_ingredient`), `Ingredient`
  (`models.ingredient`), `Product` (`models.product`) and `PantryItem` (`models.pantry`), the
  new result models (`models.grocery_list_item`), the service (`services.grocery_generation`)
  and `unit_value` on the existing `enums` line. Directly after `read_grocery_items`, add
  `@router.post("/grocery_items/generate", response_model=GroceryGenerateResult)` with
  `def generate_grocery_items(*, session: Session = Depends(get_session), start_date: date = Query()):`,
  plus a comment that it is a fixed collection-level path (no trailing slash, and the literal
  must match exactly for the `/api` proxy).
- [x] Private loader `_load_generation_inputs(session, start_date)`. It selects the `MealPlan`s
  with `MealPlan.date >= start_date` and `< start_date + timedelta(days=7)` (the
  `read_meal_plans` idiom in `meal_plans.py`) → `MealSlot`s; the `RecipeIngredientLink`s for those recipe ids →
  `NeedLine`s; the `Ingredient`s for the needed ingredient ids → `IngredientInfo` (units through
  `unit_value`); the `Product`s with those `ingredient_id`s, with
  `lastStocked = max(PantryItem.lastStocked)` over all their pantry rows, listed or archived (one
  grouped query with a LEFT OUTER JOIN from `Product` to `PantryItem`, so a never-stocked Product
  keeps `lastStocked = None`) → `ProductInfo`; listed `PantryItem`s of those Products →
  `StockRow`; and every `GroceryListItem` → `ListLine`. It returns those inputs plus
  `lines_by_id: dict[int, GroceryListItem]` of the loaded ORM rows (DD-9). Keep the query count
  fixed (no per-row queries).
  Review triage: `start_date` near `date.max` overflowing `+ 7 days` (a 500) accepted, no guard (assumed: dd-policy, dd-261127-012).
- [x] Private `_apply_plan(session, plan, lines_by_id) -> list[int]` (DD-8, DD-9). `create`
  builds and adds
  `GroceryListItem(product_id=…, ingredient_id=…, qty=…, unit=…, checked=False, source=grocerySourceEnum.GENERATED)`.
  `raise` sets `line.qty`. `reset` sets `checked=False`, `qty`, `unit` (ingredient lines only)
  and `source=GENERATED`. Take each existing line from `lines_by_id[write.line_id]` (no
  `session.get`, no query). After all writes call `session.flush()` once, so created lines get
  ids, then return the written ids in plan order.
- [x] In the handler, run `plan_generation(...)`, then call `_apply_plan` *and* `session.commit()`
  inside one
  `try/except IntegrityError as exc: session.rollback(); raise HTTPException(status_code=409, detail=_integrity_detail(exc)) from exc`
  (its flush can raise the UNIQUE race, DD-8). Add a comment in the handler naming the accepted
  lost-update race: a user edit that lands between the load and the commit can be overwritten
  (DD-15). Re-select the written lines with `selectinload(GroceryListItem.product)` and
  `selectinload(GroceryListItem.ingredient)` (`WHERE id IN ids`, then re-ordered in Python to
  the written-id order). Return
  `GroceryGenerateResult(lines=…, manualConflicts=…, unresolved=…, sufficient=plan.sufficient, reset=[ids of reset writes])`.
  Review triage: concurrent line delete (StaleDataError/KeyError, a 500) accepted and documented in the DD-15 comment, no extra code (asked: owner, dd-261127-013).
- [x] `CLAUDE.md` § Backend architecture, "Layout" bullet: change "recipe-draft parsing, seed
  fixtures" to "recipe-draft parsing, grocery generation (`grocery_generation.py`, the reusable
  shortfall math), seed fixtures".
- [x] Refactor and confirm green. Verify:
  `cd backend && .venv/bin/pytest tests/test_grocery_generate_router.py tests/test_grocery_items_router.py tests/test_grocery_generation.py -q`.

### 9. Docs: spec comment, Sizing line, review ticks
Close the Expected end state's spec-comment fix and record the re-score and the fold-ins.

**To-do:**
- [x] `frontend/types/MealPlanTypes.ts`, in the GroceryIngredients comment block: the flour example says the bag "is not added" when
  the pantry holds `< 240 g`. Change it to "is added". Fix the `PantryIngrdients` typo on
  `:34-35` (→ `PantryItems`) and the trailing space on `:33`.
- [x] `plans/META-PLAN.md`, F12 only: replace F12's whole
  `**Sizing.** unscored (intake estimate L); split check pending.` line with
  `**Sizing.** 5/14 (surfaces 1, unknowns 1, data 0, gates 0, test-infra 1, coupling 2, capabilities 0) → **M**; split check pass (re-scored 2026-11-26).`
  Set its section title's and Backlog row's Effort to `M`, and lower the Effort tally by 1
  (40 → 39 pts). In § Shortest path to the focus feature, replace "F12 is the largest remaining
  Phase 3 feature (intake estimate L, unscored): re-score it at planning, where a §4.2 split
  may fire." with "F12 was re-scored M at planning (2026-11-26); the split check passed."
  Edit no other feature's rows. The one allowed edit outside F12 (DD-19): in § Deferred
  follow-ups, delete the two whole bullets "**Open push-review minors from #39**" and
  "**Open push-review minors from #46**" (each runs to its closing "S."), since this PR resolves
  all of their items (DD-6); then in F12's own section change "#39's open push-review minors
  (Deferred follow-ups)" to "#39's open push-review minors (`plans/PUSH-REVIEW-FINDINGS.md`)".
- [x] `plans/PUSH-REVIEW-FINDINGS.md`: in the F11 (#39, `:248`) and F31 (#46, `:300`) sections,
  tick every item this PR resolved, with inline evidence (`resolved in F12: <file>`), following
  the file's legend. Tick the optional handler-order item as obsolete ("skipped by its own
  condition: the UNIQUE specialization landed").
- [x] Verify: `npm run typecheck && npm run lint`, and
  `grep -n "is not added to GroceryIngredients" frontend/types/MealPlanTypes.ts` shows only the
  butter line. From the repo root, `grep -n "re-scored 2026-11-26" plans/META-PLAN.md` prints
  the new F12 Sizing line, and
  `test -f plans/META-PLAN.md && ! grep -q "F12 is the largest remaining" plans/META-PLAN.md && ! grep -q "Open push-review minors from #39" plans/META-PLAN.md && ! grep -q "Open push-review minors from #46" plans/META-PLAN.md`
  exits 0 (before the edit it exits 1). Also from the repo root,
  `grep -q "^## F12 .*· Effort M ·" plans/META-PLAN.md && grep -q "^| ★ 1 | \*\*F12\*\* .* | M |" plans/META-PLAN.md && grep -q "^\*\*Effort tally (remaining).\*\* 39 pts" plans/META-PLAN.md && ! awk '/^## F12 /{f=1;next} /^## /{f=0} f' plans/META-PLAN.md | grep -q "unscored (intake estimate L)"`
  exits 0 (before the edit it exits 1). It checks F12's heading and Backlog-row Effort, the
  39-pt tally, and that F12's own section no longer holds the old Sizing line (other features
  keep that text, so the check is scoped to F12's section).
- ✅ COMPLETE (2026-11-27): spec comment fixed; META-PLAN F12 re-scored M (title, Backlog row, tally 39, Sizing line, Shortest path) and the #39/#46 Deferred follow-ups bullets deleted (DD-19); all 8 #39 and 12 #46 PUSH-REVIEW-FINDINGS items ticked with commit evidence (95340dd, 64bc69b, bc7de58; handler-order item obsolete). Verify: typecheck and lint pass, all grep gates exit 0. Step-review minor fixed: two META-PLAN lines re-wrapped.

### 10. Verify All Tests Pass

Run the full test suites to confirm nothing is broken:

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all backend tests pass (5 expected
  DailyNote skips)
- [x] Run `npm run test` and confirm all frontend tests pass
- [x] Run the META-PLAN Verification command from the repo root:
  `cd backend && .venv/bin/pytest && cd .. && npm run test && npm run typecheck && npm run lint`
  and confirm exit 0
- [x] Check every F12 Expected-end-state fact against the tree: the service file exists in
  `backend/services/`; `grep -n '"/grocery_items/generate"' backend/routers/grocery_items.py`
  prints the route; each Step 8 scenario bullet maps to a test in
  `backend/tests/test_grocery_generate_router.py` (read the file and match each bullet to a test
  function by name and body; a bullet with no test is a failure); the spec comment is fixed
- [x] Investigate and fix any failures before marking the plan finished
- ✅ COMPLETE (2026-11-27): pytest 683 passed, 5 skipped (DailyNote); vitest 33 files / 371 tests passed; typecheck and lint clean; the META-PLAN Verification chain exits 0. End state: `backend/services/grocery_generation.py` exists, the route is at `routers/grocery_items.py:192`, every Step 8 scenario bullet maps to a test in `test_grocery_generate_router.py`, and the spec comment is fixed. No failures to fix.

## Status
finished: true
