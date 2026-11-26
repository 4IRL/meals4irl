> **STATUS: Merged `0bbee44` (#46).** Frozen — historical record, do not edit.
> **Outcome:** F31: packaging units dropped from the unit vocabularies; `ea` became a volume-family density denominator (per-ea density, egg = 50 g per `ea`) displayed as `x`; multi-enum unit columns read back plain strings (never `.value`). F12 builds on this contract (invariant 13).

# Convertible Units (F31)

## Summary
Make every quantity F12 has to combine convertible. `Product.containerUnit` loses the packaging
descriptors (jar, box, bag, can, bottle, carton, pkg) and becomes mass | volume | `ea`. An
Ingredient's existing density may now be mass per `ea` (egg: 50 g/`ea`), stored by putting `ea`
in `Ingredient.volumeUnit`, so `convert_quantity` bridges mass ↔ `ea`. A recipe's `x` reads as
`ea` in conversion. In the frontend, `ea` always displays as `x` and the text `ea` never appears.
No stored row is rewritten, and no table is rebuilt.

## Research Findings
- `values_stored_enum` (`backend/models/_column_types.py`) reads back **enum members** for one
  enum class but **plain strings** for several. Widening `Ingredient.volumeUnit` to
  `values_stored_enum(volumeUnitsEnum, countUnitsEnum)` therefore breaks
  `ingredient.volumeUnit.value` in `backend/routers/ingredients.py` (`convert_ingredient_unit`'s `.value` calls) (AttributeError → 500).
  `str(member)` is also wrong for a `(str, Enum)`. Pass the attribute through: str-mixin members
  are `str`, and `convert_quantity` re-parses them through the enum constructors.
- `Product.containerUnit`'s column is built from `get_args(ContainerUnit)`
  (`backend/models/product.py`, the `containerUnit` field). Narrowing the `ContainerUnit` alias in `backend/enums.py` narrows Pydantic
  (422 on POST/PUT) and the column at once, so `products.py` needs no code change. The live
  read-only check (2026-11-01) found `product.containerUnit` = `ea`×2, `fl oz`×2, `lbm`, `ozm`,
  `tbsp`×2, with no packaging values. `recipeingredientlink.unit` has 12 `x` rows and 1 `ea` row.
- `backend/scripts/migrate_unit_strings.py` NULLs `ingredient.volumeUnit = 'ea'` on every run. After
  F31 that would erase real per-`ea` densities, so the statement is removed (DD-4).
- Frontend: no unit-display helper exists (`frontend/lib/format.ts` has only `formatQty`). Raw
  `${containerSize} ${containerUnit}` renders in `frontend/lib/products.ts` (`productLabel`), `_Pantry.tsx` (the pantry row's size cell),
  `InstanceList.tsx` (`InstanceRow`'s subtitle, the archived row's subtitle and the `Add another` heading) and `EditPantryItemModal.tsx` (`productSummary`). `IngredientUnitConverter.tsx` (the `selectedUnit == 'x'` render)
  is the only `x` special case, and its families (`[massUnitsWithoutX, volumeUnits]`) treat `x`/`ea`
  as display-only. `ProductCreateForm.tsx`'s volume select (~L145-163) and container-unit select
  (~L450-468) render `{unit}` as the label.
- Tests that pin the old vocabulary: `test_deferred_features.py` (the `packagingUnitsEnum` import,
  `test_packaging_units_enum_values` through `test_ingredient_line_unit_excludes_packaging`,
  `test_density_units_enum_is_cartesian_product`, `test_ingredient_each_unit_conversion_is_deferred`),
  `test_products_router.py` (`test_post_product_accepts_each_packaging_unit`,
  `test_put_product_accepts_each_packaging_unit`), `test_migrate_unit_strings.py`
  (`test_run_migration_normalizes_known_bad_volume_units`'s `'ea' -> NULL` assertion and
  `test_run_migration_leaves_valid_and_null_rows_untouched`), exact
  "not a recognized mass or volume unit" strings in `test_units.py`
  (`test_convert_quantity_unrecognized_equal_units_raises`, `test_convert_quantity_unrecognized_from_unit_raises`,
  `test_convert_quantity_unrecognized_to_unit_raises`) (plus "not a recognized volume unit" in
  `test_units.py`'s `test_convert_quantity_cross_family_unrecognized_density_volume_unit_raises`) and
  `test_ingredients_router.py` (`test_get_ingredient_convert_unrecognized_from_unit_returns_400`,
  `test_get_ingredient_convert_unrecognized_to_unit_returns_400`,
  `test_get_ingredient_convert_unrecognized_equal_units_returns_400`), `ScanModal.test.tsx`
  (`renders containerUnit options from containerUnitOptions (no display-only x, packaging units present)`),
  `IngredientUnitConverter.test.tsx` (`offers both families as targets when the ingredient has a density`,
  `offers both families as targets from a mass-family starting unit with a density`,
  `keeps the count pseudo-unit 'x' display-only even with a density`), `products.test.ts`
  (`includes the brand when present`).

## Decisions
- **DD-1 (risk a):** keep the field name `volumeUnit`, and document that it holds a volume unit or
  `ea` (asked; dd-261101-021). There is no API alias and no DB rename. The UI labels the select
  "Per Unit".
- **DD-2 (risk c):** a public `normalize_unit(unit: str) -> str` in `services/unit_conversion.py`
  maps `x` → `ea` and leaves every other string unchanged. `_resolve` calls it, and F12 calls it
  before writing an `IngredientLineUnit`, so `x` is never stored there (assumed: dd-policy,
  dd-261101-022).
- **DD-3:** delete the `packagingUnitsEnum` class entirely (asked; dd-261101-023).
- **DD-4:** remove the `'ea' -> NULL` statement from `migrate_unit_strings.py` (asked; dd-261101-024).
- **DD-5:** canonical recipe markdown renders a link unit `ea` as `x` (asked; dd-261101-025).
- **DD-6:** the seed egg ingredient gets `volumeUnit` `ea` (density 50 g/`ea`). Seeding runs only on
  an empty Ingredient table, never on the live DB (assumed: dd-policy, dd-261101-026).
- **DD-7:** `densityUnitsEnum` becomes mass × (volume + `ea`) (asked; dd-261101-027).
- **DD-8:** the unrecognized-unit message becomes `"'<u>' is not a recognized mass, volume or count
  unit"` (asked; dd-261101-028).
- **DD-9:** `x` is accepted as input only by conversion (`convert_quantity` and so
  `GET /ingredient/{id}/convert`). `Ingredient.volumeUnit` and `Product.containerUnit` accept and
  store only `ea`, so `x` is a 422 on them (asked; dd-261101-029).
- **DD-10:** a shared `unitLabel` / `formatQtyUnit` in `frontend/lib/format.ts` renders `ea` and `x`
  as `x` with no space before it (`3x`, `Bananas (12x)`). Every display site and option label uses
  it, and option *values* stay `ea` (asked; dd-261101-030).
- **Review pass 1** (`reviews/convertible-units-review.md`):
  - pass1-DD-1: the converter lists the current unit's family first and opens only with 2 or more
    options (asked; dd-261101-033, owner overrode the fixed-order recommendation).
  - pass1-DD-2: one frontend `DensityUnit` mirror, with the unused copies deleted (asked;
    dd-261101-034).
  - pass1-DD-3: the manual checks take a backup first and name their live writes (asked;
    dd-261101-035).
  - pass1-DD-4: the container-options test rewrite moves into Step 6 (assumed: dd-policy,
    dd-261101-036).
  - pass1-DD-5: accept the transient packaging offer between Steps 1 and 6 (assumed: dd-policy,
    dd-261101-037).
  - pass1-DD-6: pin the edit-modal and instance-list displays (assumed: dd-policy, dd-261101-038).
  - pass1-DD-7: test the existing-ingredient per-`ea` edit path (assumed: dd-policy,
    dd-261101-039).
- **Review pass 2:**
  - pass2-DD-1: no live write before the merge; the egg-carton check runs after it (asked;
    dd-261101-040).
  - pass2-DD-2: the merge-gate brief relays the Manual checks section (assumed: dd-policy,
    dd-261101-041).
  - pass2-DD-3: add a per-`ea` mass-starting converter test (assumed: dd-policy, dd-261101-042).
- **A per-`ea` density is optional (owner, 2026-11-01).** An ingredient with no mass-per-`ea`
  density is valid and stays unconvertible for its `x` lines. Some items never get one: every red
  bell pepper weighs something different, and "Nx red bell pepper" needs no weight. For such an
  ingredient the converter shows no dropdown, and the line keeps displaying as `x` (Step 9:
  `handleUnitClick` opens only at 2 or more options; test (2) and its no-density twin). The backend
  `ea` → mass conversion is a 400 (Step 3), never reached from the UI. Counting needs no density:
  `x` ≡ `ea`, so `x`/`ea` lines add up and match `ea` Products directly. No step backfills live
  densities, and none is required.
- Risk (b), accepted by the owner: an ingredient whose density is per `ea` loses mass ↔ volume
  conversion, which is a clear 400. Risk (d): F20 has not landed, so there is nothing to rebase.
  Risk (e): no new create-form default. The form's existing initial size `1` and unit `ea`
  (shown as `x` after Step 6) stay as they are, and nothing creates size-1 `ea` Products
  automatically.
- Out of scope: `massUnits` keeps its display-only `x` and `massUnitsWithoutX` stays as it is,
  because the Expected end state does not require moving them. Live ingredients are not edited:
  the owner sets the egg's per-`ea` density through the UI.

## Steps

### 1. Backend vocabulary: drop packaging units, extend density units - COMPLETE (2026-11-02)
Narrow `ContainerUnit` to mass | volume | `ea`, delete `packagingUnitsEnum`, and pin the result.
Until Step 6 lands, the branch's create form still offers jar/box/…, which the backend now
rejects with a 422. That is a dev-branch transient only: nothing deploys mid-branch, and every
step ships in one PR (pass1-DD-5). No value-normalizing script is added even though validation
tightens (CLAUDE.md, invariant 2): a packaging descriptor has no mass, volume or `ea` equivalent
to map to, so F31's Expected end state makes the read-only pre-check below the guard, and any
live packaging value is a stop-and-ask.

**To-do:**
- [x] **Live pre-check (read-only).** From the repo root, run
  `cd backend && .venv/bin/python -c "import sqlite3; c = sqlite3.connect('file:M4I.db?mode=ro', uri=True); print(c.execute(\"SELECT containerUnit, COUNT(*) FROM product WHERE containerUnit IN ('jar','box','bag','can','bottle','carton','pkg') GROUP BY 1\").fetchall())"`.
  It must print `[]` (F31's Expected end state: a packaging value would 500 at read time once the
  vocabulary narrows). If it prints any row, leave this box unticked, write directly under it
  `UNRESOLVED — requires user decision/action: live product rows hold packaging containerUnit values: <output>`,
  end your final report with that same line, and stop. On a later run where the check prints `[]`,
  delete that marker line before ticking the box. The URI is read-only, so the check never writes
  `M4I.db`.
- [x] **Red.** In `backend/tests/test_products_router.py`, replace
  `test_post_product_accepts_each_packaging_unit` (L401-411) and
  `test_put_product_accepts_each_packaging_unit` (L414-422) with
  `@pytest.mark.parametrize("packaging_unit", ["jar", "box", "bag", "can", "bottle", "carton", "pkg"])`
  tests `test_post_product_rejects_packaging_unit_returns_422` and
  `test_put_product_rejects_packaging_unit_returns_422`. Each asserts 422 and that every entry in
  `response.json()["detail"]` has `loc[:2] == ["body", "containerUnit"]`. `ContainerUnit` is a
  union, so Pydantic appends the member tag (e.g. `str-enum[massUnitsEnum]`) as a third `loc`
  element, unlike the scalar-field pattern at L252/L284. Add
  `test_post_product_accepts_every_measure_and_each_unit` and
  `test_put_product_accepts_every_measure_and_each_unit`, parametrized over
  `[m.value for m in massUnitsEnum] + [m.value for m in volumeUnitsEnum] + ["ea"]`, each asserting
  200 and that the response echoes `containerUnit`. Use the file's `_seed_ingredient(client)` and
  `_full_product_payload()` helpers, and import the enums from `enums`. Update the L387-391
  comment so it no longer mentions `packagingUnitsEnum`.
- [x] **Red.** In `backend/tests/test_deferred_features.py`, drop `packagingUnitsEnum` from the L13
  import. Delete `test_packaging_units_enum_values` (L68-69). Rename and rewrite
  `test_container_unit_vocabulary_is_unchanged_by_the_split` (L72-79) as
  `test_container_unit_vocabulary_is_measures_and_each`, asserting the ContainerUnit value set equals
  mass values ∪ volume values ∪ `{"ea"}` and `get_args(ContainerUnit) == (massUnitsEnum,
  volumeUnitsEnum, countUnitsEnum)`. In `test_ingredient_line_unit_excludes_packaging` (L82-86),
  keep the `get_args` assertion, replace the packaging disjointness with
  `{"jar","box","bag","can","bottle","carton","pkg"}.isdisjoint(<IngredientLineUnit values>)`, and
  rename it `test_ingredient_line_unit_is_measures_and_each`. Change
  `test_density_units_enum_is_cartesian_product` (L137-141) to expect
  `len(massUnitsEnum) * (len(volumeUnitsEnum) + len(countUnitsEnum))` members, with `"g/ea"` among
  the values. Run `cd backend && .venv/bin/pytest tests/test_products_router.py
  tests/test_deferred_features.py` and confirm the packaging-reject, vocabulary and density-unit
  tests fail. The `accepts_every_measure_and_each_unit` tests and
  `test_ingredient_line_unit_is_measures_and_each` are regression pins and already pass.
- [x] **Green.** In `backend/enums.py`: delete `packagingUnitsEnum` (L58-71). Set
  `ContainerUnit = massUnitsEnum | volumeUnitsEnum | countUnitsEnum` and rewrite its L74-78 comment
  (a Product is sized in a measure or a count; packaging descriptors were removed by F31). Change
  `generate_density_enum` (L37-46) to iterate `[*volumeUnitsEnum, *countUnitsEnum]` as the
  denominators. Move the `countUnitsEnum` class (L49-55) above `generate_density_enum`: the
  module-level `densityUnitsEnum = generate_density_enum()` (L46) runs at import time, so it would
  otherwise raise `NameError`. Rewrite `countUnitsEnum`'s docstring (L50-54): `ea` is a count unit that converts
  to no volume unit, only to mass through an Ingredient's mass-per-`ea` density; recipes store and
  display it as `x`. Rewrite the module docstring (L1-11) so it no longer cites `'jar'` or deferred
  density math.
- [x] Update the stale comments in `backend/models/product.py` (above the `containerUnit` field) (no `'jar'`, union is
  mass | volume | count) and `backend/models/_column_types.py` (~L15-18 docstring example:
  containerUnit is mass | volume | count).
- [x] `grep -rn "packagingUnitsEnum\|packaging" backend --include=*.py | grep -v .venv` prints only
  intended prose (e.g. a test's packaging-literal list), plus the comment inside
  `test_deferred_features.py`'s `test_ingredient_each_unit_conversion_is_deferred`, which Step 5
  replaces. Then run
  `cd backend && .venv/bin/pytest tests/test_products_router.py tests/test_deferred_features.py
  tests/test_migrate_unit_strings.py tests/test_column_types.py` and confirm all pass. Then run
  the full suite, `cd backend && .venv/bin/pytest`, and confirm 0 failures with the 5 DailyNote
  skips: `enums.py` is imported app-wide.

### 2. Stop `migrate_unit_strings.py` erasing `ea` volume units (DD-4) - COMPLETE (2026-11-02)
After F31, `ingredient.volumeUnit = 'ea'` is valid data, so the normalizer must leave it alone.

**To-do:**
- [x] **Red.** In `backend/tests/test_migrate_unit_strings.py`, remove the
  `rows_affected["ingredient.volumeUnit 'ea' -> NULL"] == 1` assertion (L91). Change
  `test_run_migration_leaves_valid_and_null_rows_untouched` (~L119-140) so the egg row seeded with
  `('egg', 'g', 'ea')` (L60) keeps `volumeUnit == 'ea'` after the run: the NULL count drops from 2
  to 1, and the L135 comment is updated. Change the L92-97 check that remaining volumeUnits are
  `volumeUnitsEnum` members to accept `volumeUnitsEnum` or `countUnitsEnum` values, and add
  `countUnitsEnum` to the L18 import (`from enums import ContainerUnit, countUnitsEnum,
  volumeUnitsEnum`). Run the file
  and confirm it fails.
- [x] **Green.** In `backend/scripts/migrate_unit_strings.py`, delete the
  `MigrationStatement("ingredient", "volumeUnit", "ingredient.volumeUnit 'ea' -> NULL", ...)` entry.
  Add a one-line comment where it was: F31 made `ea` a valid volumeUnit (mass-per-`ea` density),
  so it is no longer normalized away. Run `cd backend && .venv/bin/pytest
  tests/test_migrate_unit_strings.py` and confirm it passes.

### 3. `convert_quantity`: count family, `x` alias, mass ↔ `ea` - COMPLETE (2026-11-02)
Teach the conversion service the `ea` family and per-`ea` densities, with explicit errors for
pairs it cannot bridge.

**To-do:**
- [x] **Red.** In `backend/tests/test_units.py`, add fixture-free tests (`EGG = dict(density=50,
  density_mass_unit="g", density_volume_unit="ea")`):
  - `test_convert_quantity_x_to_grams_via_per_each_density`: `convert_quantity(3, "x", "g", **EGG)
    == pytest.approx(150)`.
  - `test_convert_quantity_each_to_grams_via_per_each_density`: `(12, "ea", "g", **EGG)` → 600.
  - `test_convert_quantity_grams_to_each_via_per_each_density`: `(100, "g", "ea", **EGG)` → 2.
  - `test_convert_quantity_each_to_kilograms_scales`: `(12, "ea", "kg", **EGG)` → 0.6. A per-`ea`
    density expressed in kg (`density=0.05, density_mass_unit="kg"`) gives the same 600 g.
  - `test_convert_quantity_x_and_each_are_the_same_unit`: `convert_quantity(4, "x", "ea") == 4`
    and `convert_quantity(4, "ea", "x") == 4`, with no density arguments.
  - `test_convert_quantity_each_to_volume_raises` and `test_convert_quantity_volume_to_each_raises`:
    `("ea","cup")` and `("cup","x")` with `**EGG` raise `ValueError` matching
    `r"Count units \(x\) do not convert to volume units"` (a raw string; Python 3.12 warns on `\(`
    in a plain one).
  - `test_convert_quantity_each_to_mass_without_density_raises`: `(1, "ea", "g")` with no density
    raises `match="Cross-family conversion requires ingredient density"`.
  - `test_convert_quantity_each_to_mass_with_per_volume_density_raises`: `(1, "ea", "g", density=1,
    density_mass_unit="g", density_volume_unit="mL")` raises
    `match=r"requires a per-x ingredient density"`.
  - `test_convert_quantity_mass_to_volume_with_per_each_density_raises`: `(100, "g", "cup", **EGG)`
    raises `match=r"density is per x"`.
  - `test_normalize_unit_maps_x_to_each`: `normalize_unit("x") == "ea"`, and `normalize_unit("cup")
    == "cup"`. Extend the L12 import to `from services.unit_conversion import convert_quantity,
    normalize_unit`.
  - Update the exact unrecognized-unit `match=` strings at L98, L121 and L126 to
    `"is not a recognized mass, volume or count unit"` (DD-8). Also change
    `test_convert_quantity_cross_family_unrecognized_density_volume_unit_raises`'s
    `match="is not a recognized volume unit"` to `match="is not a recognized volume or count unit"`
    (the new density_volume_unit message below). Run `cd backend && .venv/bin/pytest
    tests/test_units.py` and confirm the new tests fail.
- [x] **Green.** In `backend/services/unit_conversion.py`:
  - import `countUnitsEnum` alongside `massUnitsEnum, volumeUnitsEnum`;
  - add `UNIT_ALIASES: dict[str, str] = {"x": countUnitsEnum.EACH.value}` and a public
    `def normalize_unit(unit: str) -> str: return UNIT_ALIASES.get(unit, unit)`. Its docstring
    says recipes store `x` for `ea`, and that F12 calls this before writing a grocery line unit;
  - widen `_resolve` to return `tuple[str, massUnitsEnum | volumeUnitsEnum | countUnitsEnum]`.
    Call `normalize_unit(unit)` first, try mass, then volume, then `countUnitsEnum(unit)` → family
    `"count"`, and raise `ValueError(f"'{unit}' is not a recognized mass, volume or count unit")`
    (with the original `unit` in the message);
  - in `convert_quantity`, resolve both units before the passthrough and replace
    `if from_unit == to_unit` with `if from_member == to_member: return qty`. This keeps the
    "unrecognized-but-equal pair raises" behavior, since `_resolve(from_unit)` runs first. Same
    family: add `if from_family == "count": return qty` (`ea` is the only count unit) ahead of the
    mass/volume branches;
  - cross-family: if `{from_family, to_family} == {"count", "volume"}`, raise
    `ValueError("Count units (x) do not convert to volume units")` **before** the density-argument
    loop (no density can bridge it). Keep the loop and the finite/positive density guards;
  - parse `density_volume_unit`: try `volumeUnitsEnum`, then `countUnitsEnum`, else
    `ValueError(f"'{density_volume_unit}' is not a recognized volume or count unit")`;
  - if the density is per count (`density_volume_member is countUnitsEnum.EACH`): when neither
    family is `"count"`, raise `ValueError("This ingredient's density is per x, so it cannot convert
    between mass and volume")`. Otherwise compute `grams_per_each = density *
    MASS_TO_GRAMS[density_mass_member]`, apply the existing range guard to it (`not
    math.isfinite(...) or <= 0.0` → "out of usable range"), and return
    `_finite_result(qty * grams_per_each / MASS_TO_GRAMS[to_member])` from count, or
    `_finite_result(qty * MASS_TO_GRAMS[from_member] / grams_per_each)` from mass;
  - if the density is per volume and one family is `"count"`, raise `ValueError("Converting between
    mass and count (x) requires a per-x ingredient density")`. Otherwise keep the existing
    mass ↔ volume math unchanged;
  - update the module docstring and the `convert_quantity` docstring: three families, the `x` alias,
    a per-`ea` density bridging mass ↔ count only, and count ↔ volume never converting.
- [x] Run `cd backend && .venv/bin/pytest tests/test_units.py` and confirm it passes. Then update the
  exact 400 detail strings in `backend/tests/test_ingredients_router.py` (the three `test_get_ingredient_convert_unrecognized_*_returns_400` tests) to `"'bogus'
  is not a recognized mass, volume or count unit"`, run `cd backend && .venv/bin/pytest
  tests/test_ingredients_router.py`, and confirm it passes.

### 4. Widen `Ingredient.volumeUnit` to accept `ea`; fix the convert router - COMPLETE (2026-11-02)
Let the API store a per-`ea` density, and make the convert route work on DB-loaded rows.

**To-do:**
- [x] **Red.** In `backend/tests/test_ingredients_router.py`, add:
  - `test_post_ingredient_with_per_each_density`: POST `{"name": "egg", "density": 50, "massUnit":
    "g", "volumeUnit": "ea"}` → 200 echoing `volumeUnit == "ea"`; GET `/ingredient/{id}` echoes it
    too.
  - `test_put_ingredient_volume_unit_to_each`: PUT `{"volumeUnit": "ea"}` on an existing ingredient
    → 200 with `"ea"`.
  - `test_post_ingredient_volume_unit_x_returns_422` and the PUT twin: `volumeUnit: "x"` → 422
    (DD-9).
  - `test_get_ingredient_convert_reads_volume_density_from_db`: POST an ingredient with `density
    14.125, massUnit "g", volumeUnit "tbsp"`, call `session.expire_all()` so the next read goes
    through the column type, then GET `/ingredient/{id}/convert?qty=2&from_unit=tbsp&to_unit=g` →
    200 with `convertedQty == pytest.approx(28.25)`.
  - `test_get_ingredient_convert_reads_per_each_density_from_db`: POST the egg, `expire_all()`,
    then GET `?qty=3&from_unit=x&to_unit=g` → 200, `convertedQty == pytest.approx(150)`, `fromUnit
    == "x"`.
  - `test_get_ingredient_convert_each_to_volume_returns_400`: egg, `?qty=1&from_unit=ea&to_unit=cup`
    → 400 with `{"detail": "Count units (x) do not convert to volume units"}`.
  The tests use the shared `client` and `session` fixtures (`tests/conftest.py`). Run them and
  confirm the per-`ea` POST/PUT/convert tests fail (422 on `ea`). The `x` → 422 tests and
  `test_get_ingredient_convert_reads_volume_density_from_db` already pass: the latter is a
  regression pin that would 500 if Green widened the type without the router fix.
- [x] **Green.** In `backend/models/ingredient.py`:
  - import `countUnitsEnum`;
  - `IngredientBase.volumeUnit` (L32) becomes `volumeUnitsEnum | countUnitsEnum | None =
    Field(default=None, sa_column=Column(values_stored_enum(volumeUnitsEnum, countUnitsEnum)))`;
  - `IngredientUpdate.volumeUnit` (L71) becomes `volumeUnitsEnum | countUnitsEnum | None = None`;
  - add a comment on `IngredientBase.volumeUnit` (DD-1): it holds the density's denominator, a
    volume unit or `ea` (mass per each, e.g. egg 50 g/`ea`). The name stays because renaming the
    column needs a table rebuild. Multi-class `values_stored_enum` reads back plain strings.
- [x] **Green.** In `backend/routers/ingredients.py` (`convert_ingredient_unit`'s `.value` calls), pass `density_mass_unit=ingredient.massUnit`
  and `density_volume_unit=ingredient.volumeUnit` directly, without `.value`. Add a comment: the
  multi-class `volumeUnit` column reads back plain strings while a just-validated instance holds
  members; both are `str`, and `convert_quantity` re-parses them. Never use `str(member)`.
- [x] Run `cd backend && .venv/bin/pytest tests/test_ingredients_router.py tests/test_units.py` and
  confirm they pass. Then run the full suite, `cd backend && .venv/bin/pytest`, and confirm 0
  failures with the 5 DailyNote skips: the Ingredient model is nested by recipe and seed reads.

### 5. Seed egg per-`ea` density; canonical markdown shows `ea` as `x` - COMPLETE (2026-11-02)
Bring the seed fixture and the server-rendered recipe text in line with the unit model.

**To-do:**
- [x] **Red.** In `backend/tests/test_deferred_features.py`, change
  `test_sample_recipe_ingredient_units_are_valid_enum_members` (L89-101) so a `volumeUnit` is checked
  against `{m.value for m in volumeUnitsEnum} | {m.value for m in countUnitsEnum}`, and add an
  assertion that the seed egg has `volumeUnit == "ea"`, `density == 50` and `massUnit == "g"`. Look
  up the egg by name in the fixture's ingredient list: read
  `backend/services/sample_recipes_fixture.py` (`SAMPLE_RECIPE_INGREDIENTS`) for its exact structure first. Replace
  `test_ingredient_each_unit_conversion_is_deferred` (L157-163) with
  `test_ingredient_volume_unit_accepts_each`: `IngredientCreate(name="egg", density=50,
  massUnit="g", volumeUnit="ea").volumeUnit == countUnitsEnum.EACH` and `"eachUnit" not in
  Ingredient.model_fields`. Import `IngredientCreate` alongside `Ingredient` from
  `models.ingredient`.
- [x] **Red.** In `backend/tests/test_canonical_recipe.py` (read it first to follow its pattern),
  add a test that a recipe ingredient line with unit `"ea"` renders as `"<qty>x <name>"` (e.g.
  `2x egg`), and that a line with unit `"x"` is unchanged. Run both files and confirm the seed-egg
  assertion and the canonical `ea` case fail. The `x`-unchanged case and
  `test_ingredient_volume_unit_accepts_each` (Step 4 already widened the type) are pins and already
  pass.
- [x] **Green.** In `backend/services/sample_recipes_fixture.py` (~L40-41), set the egg ingredient's
  `volumeUnit` to `"ea"` and replace the comment about deferred each-math with: 50 g per each
  (F31). In `backend/services/canonical_recipe.py:_format_ingredient_line` (~L121-134), render a
  unit equal to `countUnitsEnum.EACH.value` as `"x"` (DD-5), adding `from enums import
  countUnitsEnum` to the module's imports. `_render_instruction_line`'s
  segment-override unit also goes through `_format_ingredient_line`, so this one mapping covers
  instruction refs too: add no second mapping.
- [x] Run `cd backend && .venv/bin/pytest tests/test_deferred_features.py tests/test_canonical_recipe.py
  tests/test_sample_recipes_seed.py` and confirm they pass. Then run the full backend suite,
  `cd backend && .venv/bin/pytest`, and confirm 0 failures with the 5 DailyNote skips.

### 6. Frontend vocabulary, types and the `ea` → `x` display helper - COMPLETE (2026-11-02)
Mirror the backend vocabulary (invariant 6) and add one display helper for every site to use.

**To-do:**
- [x] **Red.** Create `frontend/assets/__tests__/constants.test.ts`. It asserts that
  `containerUnitOptions` equals `[...massUnitsWithoutX, ...volumeUnits, ...countUnits]`, contains
  `'ea'`, and contains none of `jar, box, bag, can, bottle, carton, pkg`; that `countUnits` equals
  `['ea']`; and that `ingredientVolumeUnitOptions` equals `[...volumeUnits, ...countUnits]`.
- [x] **Red.** In `frontend/lib/__tests__/format.test.ts` (it exists; follow its pattern), add
  `unitLabel` tests (`'ea'` → `'x'`, `'x'` → `'x'`, `'cup'` → `'cup'`) and `formatQtyUnit` tests
  (`(3, 'ea')` → `'3x'`, `(0.5, 'x')` → `'0.5x'`, `(2, 'cup')` → `'2 cup'`, `(1.5, 'fl oz')` →
  `'1.5 fl oz'`). Run `npx vitest run frontend/assets/__tests__/constants.test.ts
  frontend/lib/__tests__/format.test.ts` and confirm they fail.
- [x] **Red** (moved here from Step 8 so this step's commit is green; pass1-DD-4). In
  `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx`, rewrite the test "renders
  containerUnit options from containerUnitOptions (no display-only x, packaging units present)"
  (~L982-992) as "renders containerUnit options as mass, volume and x (no packaging)". Assert that
  the option *values* equal `containerUnitOptions`
  (`within(select).getAllByRole('option').map(o => (o as HTMLOptionElement).value)`), that there is
  no `'jar'` option, that the option with value `'ea'` has accessible name `'x'`, and that no
  option is named `'ea'`. Update its comment (~L986) that mentions `packagingUnits`.
- [x] **Green.** In `frontend/assets/constants.ts`: replace `packagingUnits` (L12-13) with
  `export const countUnits = ['ea'] as const;` and the comment "mirrors backend countUnitsEnum; shown
  as 'x' (see unitLabel)". Set `containerUnitOptions = [...massUnitsWithoutX, ...volumeUnits,
  ...countUnits] as const`. Add `export const ingredientVolumeUnitOptions = [...volumeUnits,
  ...countUnits] as const;` (the density denominator vocabulary). Update the L4-6 header comment so
  it no longer mentions `packagingUnitsEnum`.
- [x] **Green.** In `frontend/types/MealPlanTypes.ts`: add `export type IngredientVolumeUnit = typeof
  ingredientVolumeUnitOptions[number];` (import it). Type `IngredientBase.volumeUnit?` (L39) and
  `IngredientUpdate.volumeUnit?` (L55, `| null`) as `IngredientVolumeUnit`. Update the L9-13
  comments that mention packaging. In `frontend/lib/ingredients.ts`, retype
  `IngredientFormData.volumeUnit` (L27) and the `IngredientValuesForm` / `toIngredientValuesForm` /
  `ingredientValuesUpdate` volumeUnit types (L64-87) from `VolumeUnit` to `IngredientVolumeUnit`,
  and drop the `VolumeUnit` import if it becomes unused.
- [x] **Green.** In `frontend/lib/format.ts`, in the module's `export const` arrow style (like
  `formatQty`), add `export const unitLabel = (unit: string): string =>`, which returns `'x'` for
  `'ea'` or `'x'` and the unit otherwise. Add `export const formatQtyUnit = (qty: number | string,
  unit: string): string =>`, which returns `${qty}x` for a count unit and `${qty} ${unit}`
  otherwise. Each gets a one-line comment: `ea` is never displayed (F31).
- [x] **Green.** In `ProductCreateForm.tsx`'s container-unit select (~L450-468), render
  `{unitLabel(unit)}` as each option's label while the value stays `unit`, and import `unitLabel`
  from `@/lib/format`. This makes the rewritten ScanModal test above pass.
- [x] **Green** (pass1-DD-2: one density-unit mirror). In `frontend/types/MealPlanTypes.ts`, change
  `DensityUnit` to `` `${IngredientMassUnit}/${IngredientVolumeUnit}` `` (this adds `g/ea` etc. and
  drops the bogus `x/…` combinations), mirroring the widened `densityUnitsEnum`. Delete the
  unused local copies: in `IngredientUnitConverter.tsx`, the `export type DensityUnit` line (L11);
  in `IngredientListItem.tsx`, the `MassUnit`/`VolumeUnit`/`DensityUnit` types (L5-7) and the
  `massUnits, volumeUnits` import (L2), which become dead. In `MealPlanTypes.ts`, also delete the
  now-dead `type MassUnit` (L3) and the `massUnits` import (`DensityUnit` was their only user), and
  reword the two comments that name it (~L6 "the display-only 'x' that MassUnit carries" and ~L12
  "Deliberately not composed from MassUnit | VolumeUnit") to cite `massUnits`' display-only `x`
  instead. `IngredientUnitConverter.tsx` keeps its own `MassUnit` type, which `UnitOption` uses.
  Then, from the repo root, `grep -rn "DensityUnit" frontend --include=*.ts --include=*.tsx`
  prints exactly one line (the `MealPlanTypes.ts` definition), and
  `grep -nw "MassUnit\|massUnits" frontend/types/MealPlanTypes.ts | grep -v "^[0-9]*:[[:space:]]*//"`
  prints nothing (code lines only; the reworded comments may name `massUnits`).
- [x] Run `npm run test` (the full vitest suite, since the constants change reaches every consumer),
  then `npm run typecheck && npm run lint`, and confirm all are green.

### 7. Frontend display sites render `ea` as `x` - COMPLETE (2026-11-02)
Route every quantity/unit display through the new helper.

**To-do:**
- [x] **Red.** In `frontend/lib/__tests__/products.test.ts` (`includes the brand when present`), expect `productLabel(bananas)` to be
  `'Bananas (1x)'`. Add a case for a `'fl oz'` product that keeps its space. In
  `frontend/components/Pantry/__tests__/Pantry.test.tsx`, add a test that renders a pantry row
  whose product has `containerSize: 12, containerUnit: 'ea'` (give the item `qty: 1`, not 12,
  since the qty column also renders `<qty>x`; mock `getPantryItems` to return it alongside
  `sauceItem`, so `renderPantry()`'s wait for 'Ragu Sauce' resolves): it shows `12x` and no text
  matching
  `/\bea\b/`. Follow the file's existing fixtures (~L49-67) and assertions (~L481, L514-515). In the
  same file, add an edit-modal case mirroring the `'Ragu · 24 fl oz'` summary assertion (~L481) for
  an `ea` product with a brand, expecting `'<brand> · 12x'` (`productSummary` is brand · size;
  pass1-DD-6). In `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx`, add an
  instance-list case for an existing `ea` product (12 `ea`), mirroring a test that renders the
  instance list (grep `Add another`, ~L165). Assert the size line with `screen.getByText(/^12x/)`:
  that `<p>` renders size, brand and room as one text, so an exact `'12x'` never matches. Then click
  `screen.getByRole('button', { name: /Add another/i })`; the form and its paragraph render only
  after the click (see ~L1138). Assert that the paragraph `Add another 12x <name>` is present and
  that no visible text matches `/\bea\b/`. Run the three files and confirm the new cases fail,
  except the `'fl oz'` productLabel case, which is a pin and already passes.
- [x] **Green.** Use `formatQtyUnit(containerSize, containerUnit)` in place of the raw
  `${containerSize} ${containerUnit}` interpolation in `frontend/lib/products.ts` (`productLabel`),
  `frontend/components/Pantry/_Pantry.tsx` (the pantry row's size cell), `frontend/components/Pantry/EditPantryItemModal.tsx`
  (`productSummary`) and `frontend/components/Pantry/ScanModal/InstanceList.tsx` (`InstanceRow`'s subtitle, the archived row's subtitle and the `Add another` heading). Read each
  site first and keep the surrounding text intact (e.g. `Add another {…} {name}`).
- [x] From the repo root, `grep -rn "containerUnit}" frontend --include=*.tsx --include=*.ts | grep -v __tests__ | grep -v "value={containerUnit}"`
  prints nothing (exit 1 is the pass result). The excluded `value={containerUnit}` is
  `ProductCreateForm.tsx`'s select value binding, not a display. Run `npx vitest run frontend/lib
  frontend/components/Pantry`, then `npm run typecheck && npm run lint`, and confirm all are green.

### 8. Product create form: no packaging, per-`ea` density - COMPLETE (2026-11-02)
The ScanModal create form offers mass | volume | `x` container units, and lets the ingredient
density be per `x`.

**To-do:**
- [x] **Red.** In `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx` (the
  container-unit options test was already rewritten in Step 6):
  - add a test that the new-ingredient "Per Unit" select (the renamed Volume Unit select) offers an
    option named `'x'` with value `'ea'`, and that saving with density 50, mass unit `g` and Per Unit
    `x` calls `ingredientsAPI.createIngredient` with `volumeUnit: 'ea'`. Mirror the
    new-ingredient-with-density test at ~L389-425, which drives the form with inline `fireEvent`
    changes (Product Name, Ingredient Name, Density, Mass Unit, Volume Unit) and clicks Save;
  - add an existing-ingredient case (pass1-DD-7), mirroring "carries typed units over to the
    matching ingredient and sends them in the update" (~L724-748): picking an ingredient stored with
    `density: 50, massUnit: 'g', volumeUnit: 'ea'` shows `x` selected in Per Unit (the select's value
    is `'ea'`); changing an existing per-volume ingredient's Per Unit to `x` sends
    `ingredientsAPI.updateIngredient(id, expect.objectContaining({ volumeUnit: 'ea' }))`;
  - replace every existing `getByLabelText(/Volume Unit/i)` (`grep -n "Volume Unit"` in the file)
    with `getByLabelText(/Per Unit/i)`.
  Run the file and confirm the new tests fail.
- [x] **Green.** In `frontend/components/Pantry/ScanModal/ProductCreateForm.tsx`:
  - in `IngredientValueFields` (~L145-163), relabel the volume select's `<label>` from "Volume Unit"
    to "Per Unit" (DD-1: the density's denominator). Map `ingredientVolumeUnitOptions` instead of
    `volumeUnits`, rendering `<option key={unit} value={unit}>{unitLabel(unit)}</option>`, and keep
    the empty `—` option. Keep its `IngredientValuesForm['volumeUnit']` cast (~L154; Step 6's
    retype already widened it), and update the comment above it to say the select offers
    `ingredientVolumeUnitOptions`;
  - add the `ingredientVolumeUnitOptions` import (`unitLabel` is already imported by Step 6), and
    drop `volumeUnits` if it becomes unused.
- [x] Run `npx vitest run frontend/components/Pantry/ScanModal`, then `npm run typecheck && npm run
  lint`, and confirm all are green.

### 9. `IngredientUnitConverter`: per-`ea` density, `x` ≡ `ea`, display `x` - COMPLETE (2026-11-02)
The recipe-panel converter offers mass ↔ `x` targets when the ingredient's density is per `ea`,
and never shows `ea`.

**To-do:**
- [x] **Red.** In `frontend/components/MealPlanner/RecipePanel/__tests__/IngredientUnitConverter.test.tsx`:
  - invert "keeps the count pseudo-unit 'x' display-only even with a density" (L324-333) into two
    tests. (1) An ingredient with `density: 50, massUnit: 'g', volumeUnit: 'ea'` and recipe unit
    `'x'`: clicking opens the `Unit for <name>` select with option names `['x', ...massUnitsWithoutX]`.
    Choosing `'g'` calls `ingredientsAPI.convertIngredientUnit(id, 3, 'ea', 'g')` and shows the
    converted qty with ` g`. (2) An ingredient with a per-volume density (the default fixture,
    `volumeUnit: 'mL'`) and recipe unit `'x'`: the dropdown does not open, because the only option
    would be `x` itself. Also add the same case with no density at all;
  - add: with a per-`ea` density and recipe unit `'cup'`, the options are only `volumeUnits` (no
    `'x'`, no mass units);
  - add: the collapsed display for recipe unit `'ea'` and qty 3 is `3x`
    (`data-testid ingredient-unit-<id>`), and no rendered text is `ea`;
  - per pass1-DD-1 (the current unit's family first), change the L238 expectation for recipe unit
    `'cup'` with a per-volume density to `[...volumeUnits, ...massUnitsWithoutX]`, and update the
    comment above it (~L234-235), which says options render mass-then-volume from
    `unitFamilies.flat()`. Keep L267-268's "no `x` option" for the per-volume case. Leave the
    fallback test (~L241-252, first unit = `massUnitsWithoutX[0]`) as it is.
  - add (pass2-DD-3): a per-`ea` ingredient with recipe unit `'g'` offers
    `[...massUnitsWithoutX, 'x']` (current family first). Choosing `x` calls
    `ingredientsAPI.convertIngredientUnit(id, <qty>, 'g', 'ea')` and the collapsed text shows
    `<converted>x`;
  - add: a recipe ingredient whose `unit` is `null` (the API sends `null` for a unit-less link)
    falls back to the first mass unit and never renders `null`. Build it as
    `makeRecipeIngredient({ unit: null as unknown as string })`: `RecipeIngredient.unit` is
    `unit?: string`, and test files are type-checked under strict.
  Run the file and confirm the new and changed tests fail. Test (2), its no-density twin and the
  null-unit test are regression pins and already pass (today's `??` chain already falls back).
- [x] **Green.** In `frontend/components/MealPlanner/RecipePanel/IngredientUnitConverter.tsx`:
  - import `countUnits`, `unitLabel` and `formatQtyUnit`, and normalize the initial unit with
    `const normalizeUnit = (unit: string): string => (unit === 'x' ? 'ea' : unit)`:
    `const initialUnit = unitOverride ?? recipeIngredient.unit;` then
    `useState<UnitOption>((initialUnit != null ? normalizeUnit(initialUnit) : allConvertibleUnits[0]) as UnitOption)`.
    The loose `!= null` (not `!== undefined`) keeps the existing fallback for both a missing unit
    and the `null` the API sends for a unit-less link. State holds `'ea'`, so requests send
    `'ea'`;
  - families become `massUnitsWithoutX`, `volumeUnits` and `countUnits`, with `UnitOption`
    widened. `allConvertibleUnits` stays `unitFamilies.flat()`, so the fallback is still the first
    mass unit. Rewrite the L13-15 comment: `x` is how `ea` is shown, and `ea` converts only to mass,
    through a per-`ea` density;
  - `availableUnits` (pass1-DD-1): the current unit's family first, then the bridged family, only
    when `density` is set. When `recipeIngredient.ingredient.volumeUnit === 'ea'`, mass and count
    bridge; otherwise mass and volume bridge. Volume ↔ count is never bridged, so the volume family
    of a per-`ea` ingredient gets no bridge. A unit in no family gets `[]`. Update the comment above
    it;
  - `handleUnitClick` opens the dropdown only when `availableUnits.length >= 2`: a list holding just
    the current unit offers no conversion. This keeps `x` plain text without a per-`ea` density.
  - option labels and the collapsed text use `unitLabel(unit)` and `formatQtyUnit(selectedQty,
    selectedUnit)`, replacing the L130 inline `'x'` special case. Option values stay the raw unit.
- [x] Run `npx vitest run frontend/components/MealPlanner`, then `npm run typecheck && npm run lint`,
  and confirm all are green.

### 10. Docs - COMPLETE (2026-11-02)
Keep the repo's own docs true.

**To-do:**
- [x] In `CLAUDE.md` ("Unit columns" bullet), add that `Ingredient.volumeUnit` accepts a volume unit
  or `ea` (the density's denominator, mass per each, F31) and reads back plain strings, and that the
  frontend displays `ea` as `x` through `frontend/lib/format.ts`'s `unitLabel` / `formatQtyUnit`.
  In the "Types and units" bullet, name `countUnits` / `ingredientVolumeUnitOptions`.
- [x] In `backend/scripts/migrate_unit_strings.py`'s module docstring, if it lists the statements,
  drop the `'ea' -> NULL` mention. From the repo root, `grep -n "ea' -> NULL\|'ea'" README.md
  backend/README.md` prints nothing (exit 1 is the pass result; fix any stale claim it finds).
  (2026-11-02: the docstring never listed the statements, so it needed no change; the README grep
  exits 1.)

### 11. Verify All Tests Pass - COMPLETE (2026-11-02)
Run the full test suites to confirm nothing is broken.

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all tests pass (5 expected DailyNote skips).
- [x] Run `npm run test` and confirm all UI/functional tests pass.
- [x] Run `npm run typecheck && npm run lint` and confirm zero errors.
- [x] From the repo root, check the Expected end state greps. Each "prints nothing" grep exits 1
  on success: `grep -n "packagingUnitsEnum" backend/enums.py` prints nothing;
  `grep -n "packagingUnits" frontend/assets/constants.ts` prints nothing; and Step 7's gate
  `grep -rn "containerUnit}" frontend --include=*.tsx --include=*.ts | grep -v __tests__ | grep -v "value={containerUnit}"`
  prints nothing (no raw unit display remains).
  (2026-11-02: pytest 566 passed, 5 DailyNote skips; vitest 33 files / 368 tests passed;
  typecheck and lint exit 0; all three greps exit 1.)
- [x] Investigate and fix any failures before marking the plan finished.

### Manual checks (for the user; only the last box is the executor's)
Orchestrator (`/run-feature` Phase B): put this section, verbatim, under the verification brief's
*Still needs you* block. No skill relays it on its own (pass2-DD-2). The checks run against the
live `backend/M4I.db`.

**Before merge (read-only, on `feature/convertible-units`).** Nothing here writes data. Writing
`volumeUnit = 'ea'` before the merge would make every egg read 500 on `main`'s code (pass2-DD-1).
- Run the app (`npm run dev:all`). In Pantry, an existing `ea` product (the live DB has two) shows
  its size as `<n>x`, never `ea`. Open Pantry → Scan → create a product without saving: the
  Container Unit list has no jar/box/… and shows `x`, not `ea`, and the Per Unit select offers
  `x`. Cancel the form. The per-`x` conversion itself is proven by Steps 3, 4 and 9's tests.

**After merge (live write, intended data; on `main` with F31 merged).**
- Take the README "Backups" online backup to `backend/M4I.db.bak`. Then scan a real egg carton:
  create the Product as size 12, unit `x`, pick the existing `egg` ingredient, set Per Unit to `x`
  (it already holds 50 `g`), and save. This writes an Ingredient update (only `volumeUnit = 'ea'`
  is sent, since density and massUnit already match), one Product (size 12, unit `ea`, linked to
  `egg`, plus the name, brand and barcode you enter) and one PantryItem (the qty and room you enter;
  `lastStocked` defaults to today). The pantry
  row shows the carton as `12x`. Rescanning the carton later finds this Product and writes nothing
  new unless you press Add another, which adds one more PantryItem.
- In the recipe panel, open a recipe with an egg line in `x` or `ea`. The line shows `<n>x`;
  clicking it offers `x` then `kg`/`g`/…, and choosing `g` shows `<n × 50> g`. An `x` line on an
  ingredient without a per-`x` density stays plain text.
- [x] Copy this section from its first sentence to the bullet above, verbatim, into the final
  report.

## Status
finished: true
