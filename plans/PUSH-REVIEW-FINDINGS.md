# Push-review findings

The canonical list of deferred push-review findings, harvested by /compact-plans on 2026-10-18 from frozen plans in `completed/`.

**Legend.** Each item carries a theme tag (`tests`, `types`, `cleanup`, `correctness`, `error-handling`, `security`, `docs`, `planning-docs`, `deps`, `ux`, `consistency`) and a severity tag (`major`, `minor`, `nit`; the review's own wording where it gives one, "(Optional)" → `nit`). Every item was verified against `main` on 2026-10-18. A ticked `- [x]` item is *resolved* (main already does it) or *obsolete* (the code or text it targets was removed or superseded), with the evidence inline; it is kept as a record, not as work. An unticked item is still open: *partly done* says what remains, *now decidable* means it waited on a feature that has since merged, and *repeat of above* marks a finding repeated across review rounds. Open at verification: 78 open + 8 partly done; 37 ticked (27 resolved, 10 obsolete).

## Canonical recipe format + seeding — [#6](https://github.com/4IRL/meals4irl/pull/6) `95650f3`

Source: [push-review-backend-recipe-database-formatting-and-seeding.md](completed/backend/reviews/push-review-backend-recipe-database-formatting-and-seeding.md)

- [x] `tests` `minor` **Add a mid-transaction nested-POST rollback test** — `backend/tests/test_recipes_router.py` — POST a nested payload with a valid `title`/`recipe_kind_id` but an orphan `ingredient_id` in `recipeIngredients[1]` (with `[0]` valid), assert 409, and assert `GET /recipes/` is empty. — *resolved on fix/push-review-findings (2026-10-18): `test_post_recipe_nested_orphan_ingredient_id_rolls_back_flushed_recipe` at backend/tests/test_recipes_router.py:334-373 asserts 409, empty `GET /recipes/`, and no leftover RecipeIngredientLink/RecipeInstruction rows*
- [ ] `tests` `minor` **Assert the DEV-gating in the handleCellClick reject test** — `frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/handleCellClick.test.tsx` — add an assertion on the `console.error` spy (called under DEV, or stub `import.meta.env.DEV` false and assert NOT called).
- [x] `consistency` `nit` **Drop explicit import extensions in the new test file** — `frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/handleCellClick.test.tsx` — remove the `.tsx`/`.ts` suffixes from local imports and the `vi.mock` path. — *resolved on main (verified 2026-10-18): handleCellClick.test.tsx:3-5 and the vi.mock path at :8 are extensionless @/ imports*
- [ ] `docs` `nit` **Note the BaseAPI logging dependency at the gated catch** — `frontend/components/MealPlanner/_MealPlannerFunctions/UIFunctions.tsx` — add a one-line comment that `BaseAPI.request` already logs the failure, so the DEV gate only suppresses a duplicate log.
- [x] `error-handling` `minor` **Distinguish FK vs UNIQUE IntegrityError messages** — `backend/routers/recipes.py` — emit distinct 409 details for orphan-FK vs duplicate-title (both say "Recipe already exists."), or document the ambiguity. (Pre-existing.) — *resolved on fix/push-review-findings (2026-10-18): `_integrity_detail` at backend/routers/recipes.py:30-39 uses `is_fk_violation` to return "Referenced recipe kind or ingredient does not exist." (POST, :144) / "Referenced recipe kind does not exist." (PUT, :206), keeps "Recipe already exists." only for `recipe.title` UNIQUE, and a generic detail otherwise; tests at backend/tests/test_recipes_router.py:162-173, :422*
- [ ] `cleanup` `nit` **Trim the unique-title comment** — `backend/models/recipe.py` — optionally shorten the 4-line rationale on `title: str = Field(unique=True)` to 1-2 lines.
- [ ] `tests` `nit` **Share 409-test setup via a fixture** — `backend/tests/test_recipes_router.py` — optionally extract the repeated `_seed_recipe_kind` + ingredient-POST setup into a shared fixture.

## F18 Catalog schema: product table rebuild — [#30](https://github.com/4IRL/meals4irl/pull/30) `0744eb7`

Source: [push-review-feature-catalog-product.md](completed/catalog/reviews/push-review-feature-catalog-product.md)

- [x] `docs` `minor` **Reword the frozen-schema docstring sentence** — `backend/scripts/rebuild_product_table.py` — Replace the "Once Step 6 has migrated M4I.db … re-run of Step 6" sentence with a durable rule (once run against a live DB, the product/store DDL and columns are frozen; changing them needs a new rebuild script). Drop the Step/PR/Rollback references. — *resolved on fix/push-review-findings (2026-10-18): backend/scripts/rebuild_product_table.py:32-34 now states the durable rule (once run against a live database, the product/store DDL and Product/Store columns are frozen; changing them needs a new rebuild script), with no Step/PR/Rollback wording*
- [x] `cleanup` `minor` **Remove the duplicated "already rebuilt" check** — `backend/scripts/rebuild_product_table.py` — Print the no-op message in one place. — *resolved on fix/push-review-findings (2026-10-18): `main()` at backend/scripts/rebuild_product_table.py:167-170 only gates the backup on a non-rebuilt state and always delegates to `rebuild_product_table`, whose :90-92 branch is the sole no-op print; tests at backend/tests/test_rebuild_product_table.py:294, :312 assert the message appears exactly once*
- [x] `error-handling` `minor` **Exit cleanly when there is no product table yet** — `backend/scripts/rebuild_product_table.py` `main()` — Print "no product table yet; create_all will build the F18 shape" and exit 0 instead of raising, and add a test. — *resolved on fix/push-review-findings (2026-10-18): `main()` at backend/scripts/rebuild_product_table.py:174-177 checks the read-only `_product_column_names` helper (:69-77) and prints the message and returns (exit 0) before the state read and backup gate; `product_rebuild_state` still raises for direct callers; test `test_main_exits_cleanly_when_product_table_missing` at backend/tests/test_rebuild_product_table.py:298 asserts the exact stdout, unchanged schema and no backup*
- [x] `correctness` `minor` **Check an existing store table's shape** — `backend/scripts/rebuild_product_table.py` — When `store` already exists, compare `PRAGMA table_info(store)` to the expected columns and roll back on mismatch. Add a test. — *resolved on fix/push-review-findings (2026-10-18): `rebuild_product_table` at backend/scripts/rebuild_product_table.py:144-175 compares an existing store's `PRAGMA table_info` (name, type, notnull, pk) to `STORE_COLUMNS` (:72) and its indexes/triggers to `STORE_INDEXES` (:77), raising inside the transaction so it rolls back; parametrized test `test_rebuild_refuses_mismatched_existing_store_table` at backend/tests/test_rebuild_product_table.py:193-275 (9 cases) asserts the error and an unchanged snapshot*
- [x] `tests` `minor` **Pin the 422 body shape** — `backend/tests/test_products_router.py` — In the non-finite `storeOrder` tests, assert `response.json()["detail"]` is a non-empty list; add one test that an ordinary 422 still returns a `detail` list with `loc`/`msg`. — *resolved on fix/push-review-findings (2026-10-18): non-finite `storeOrder` POST/PUT tests at backend/tests/test_products_router.py:250-252, :264-266 assert `detail` is a non-empty list with loc `["body", "storeOrder"]`; the ordinary-422 check lives in `test_post_product_negative_containerSize_returns_422` (:276-285), asserting a `detail` list with loc `["body", "containerSize"]` and a non-empty `msg`*
- [ ] `docs` `nit` **Note that the validation handler is app-wide and fix the import order** — `backend/app.py` — Say in the handler comment that it applies to every route. Order the imports as fastapi.encoders, fastapi.exceptions, fastapi.middleware.cors, fastapi.responses.
- [ ] `planning-docs` `nit` **Drop the backlog ID from the Store comment** — `backend/models/store.py` — Reword "arrive with F19" without the F-ID.
- [ ] `tests` `nit` **Optional: test the post-rebuild nullable behavior** — `backend/tests/test_rebuild_product_table.py` — After a rebuild, insert a product with a NULL `ingredient_id` and a valid `store_id`.
- [x] `tests` `nit` **Optional: test the ingredient-less product card** — `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx` — Assert the product card renders for `ingredient_id: null`. — *resolved on main (verified 2026-10-18): ScanModal.test.tsx:787-791 mocks the product with ingredient_id: null and awaits findByText(ragu.name)*
- [x] `correctness` `minor` **Defer to F19/F20 (record at fold-back)** — Store `name` min-length/strip and `color` lower-casing; the `storeOrder`-without-`store_id` invariant; specific per-FK 409 messages via pre-checks; the backup gate inside `rebuild_product_table()`. — *resolved on main (verified 2026-10-18): Recorded in plans/META-PLAN.md Deferred follow-ups: :408-411 (Store/storeOrder invariants, per-FK 409s) and :383-384 (backup gate inside rebuild_product_table()). The code changes themselves are still pending there*
- [x] `planning-docs` `minor` **Defer to F16/F17 (record at fold-back)** — The deploy script must run `python -m scripts.rebuild_product_table` (after the backup) before starting uvicorn. Optionally, a lifespan check could log "migration pending" when `product` lacks `store_id`. — *resolved on main (verified 2026-10-18): plans/META-PLAN.md:95 (F17 deploy script runs migrations) and :369 ('F17 (its deploy script runs the rebuild scripts)'); the optional lifespan 'migration pending' log is recorded at :384-385*

## F7 Catalog reshape II: Product-only pantry — [#32](https://github.com/4IRL/meals4irl/pull/32) `4dafc85`

Source: [push-review-feature-catalog-pantry.md](completed/catalog/reviews/push-review-feature-catalog-pantry.md)

- [ ] `docs` `minor` **Reword the frozen-DDL sentence as a standing rule and re-wrap it** — `backend/scripts/rebuild_pantryitem_table.py` module docstring — Replace the "Once Step 6 has migrated M4I.db … for this PR" paragraph with a wrapped standing rule.
- [ ] `correctness` `minor` **Enforce the backup gate inside the rebuild function** — `backend/scripts/rebuild_pantryitem_table.py` — Call `assert_recent_backup` (paths derived from `db_path`) after the "rebuilt" early return in `rebuild_pantryitem_table`, or document that only `main()` owns the gate; same for `rebuild_product_table.py`.
- [ ] `error-handling` `minor` **Distinguish a missing table from a missing column** — `backend/scripts/migrate_unit_strings.py` `_column_exists`/`run_migration` — When `PRAGMA table_info` returns no rows, print "skipped (no <table> table)".
- [ ] `cleanup` `minor` **Stop parsing behaviour out of labels** — `backend/scripts/migrate_unit_strings.py` — Give `MIGRATION_STATEMENTS` explicit `(table, column, label, sql)` entries, or drop the now permanently skipped pantryitem statement. — *now decidable*
- [ ] `correctness` `minor` **Eager-load the embedded product on the list endpoint** — `backend/routers/pantry.py` `read_pantry_items` — Add `.options(selectinload(PantryItem.product))` to avoid N+1 queries.
- [x] `cleanup` `minor` **Drop the dead `expiryDate` form field** — `frontend/components/Pantry/CreatePantryItemModal/_CreatePantryItemModal.tsx` — Remove `expiryDate` from `PantryFormData` and send `expiryDate: null` directly. — *obsolete on main (verified 2026-10-18): _CreatePantryItemModal.tsx and its test were deleted in 66428a0 (#34); frontend/components/Pantry/ no longer has CreatePantryItemModal*
- [x] `cleanup` `nit` **Simplify the created-product state** — `frontend/components/Pantry/CreatePantryItemModal/_CreatePantryItemModal.tsx` — Consider folding `createdProducts` into `products`. — *obsolete on main (verified 2026-10-18): _CreatePantryItemModal.tsx was deleted in 66428a0 (#34); there is no createdProducts in ScanModal*
- [ ] `cleanup` `nit` **Flatten the Edit-modal read-only line** — `frontend/components/Pantry/EditPantryItemModal.tsx` — Compute the label in a const and render one `<p>` with the margin class.
- [ ] `cleanup` `nit` **Remove the duplicated already-rebuilt print** — `backend/scripts/rebuild_pantryitem_table.py` `main()` — Return after one state check without printing twice.
- [ ] `tests` `minor` **Assert seed row → Product links** — `backend/tests/test_deferred_features.py` `test_pantry_seed_rows_reference_products` — Map each row to its Product name and check the Ragu row's room is Pantry.
- [ ] `tests` `minor` **Assert the exact Edit-modal PUT payload in every save test** — `frontend/components/Pantry/__tests__/Pantry.test.tsx` — Use exact `toHaveBeenCalledWith(id, {qty, room_id, lastStocked, expiryDate})` everywhere the Edit modal saves. — *partly done (verified 2026-10-18): Both successful save tests assert the exact {qty, room_id, lastStocked, expiryDate} payload (Pantry.test.tsx:254-259, :463-468); the PUT-fails save test (:487-496) asserts no payload*
- [ ] `docs` `nit` **Document that changing `product_id` reinterprets `qty`** — `backend/models/pantry.py` / `frontend/types/MealPlanTypes.ts` `PantryItemUpdate` comments.
- [x] `planning-docs` `minor` **Fold the new PantryItem shape into META-PLAN's Baseline** — `plans/META-PLAN.md` — At F7's fold-back. — *resolved on main (verified 2026-10-18): plans/META-PLAN.md:190-193 Baseline describes the Product-only PantryItem, and :302-304 adds invariant 11*

## Unified pantry add modal + ingredient handling — [#34](https://github.com/4IRL/meals4irl/pull/34) `19cebca`

Source: [push-review-fix-create-modal-qualifiers.md](completed/create-modal-qualifiers/reviews/push-review-fix-create-modal-qualifiers.md)

- [x] `tests` `minor` **Assert unit pass-through and density 0** — `frontend/components/Pantry/CreatePantryItemModal/__tests__/CreatePantryItemModal.test.tsx` — Pick a mass and volume unit in the qualifiers test and expect them in the payload; add a case where density `0` stays `0`. — *obsolete on main (verified 2026-10-18): CreatePantryItemModal and its test were deleted in 66428a0; unit pass-through is now asserted in ScanModal.test.tsx:350-385, and density 0 is now rejected (ScanModal.test.tsx:691)*
- [x] `correctness` `minor` **Guard density against NaN** — `frontend/components/Pantry/CreatePantryItemModal/_CreatePantryItemModal.tsx` `toIngredientCreate` — Return `undefined` when `Number(form.density)` is not finite. — *obsolete on main (verified 2026-10-18): The targeted modal was removed in 66428a0; its replacement path validates with isValidDensity (frontend/lib/ingredients.ts:51-52, Number.isFinite), called at ProductCreateForm.tsx:261,277*
- [ ] `types` `minor` **Tighten the density-unit types** — `IngredientFormData` / `IngredientBase` — Type `massUnit`/`volumeUnit` with the unit vocabularies from `frontend/assets/constants.ts` (pre-existing looseness).
- [x] `cleanup` `minor` **Convert and validate the new ingredient only when creating** — `frontend/components/Pantry/ScanModal/ProductCreateForm.tsx` `handleSubmit` — Move `toIngredientCreate` and the density check inside the `creatingIngredient` branch. — *resolved on main (verified 2026-10-18): toIngredientCreate and the density check now run only in the new-ingredient else branch (ProductCreateForm.tsx:271-281)*
- [x] `consistency` `minor` **Share density validation** — `frontend/lib/ingredients.ts` — Add a density-validity helper (finite and > 0) used by both the scan form and the Add New Ingredient modal. — *resolved on main (verified 2026-10-18): isValidDensity in frontend/lib/ingredients.ts:51 is used for both new and existing ingredients (ProductCreateForm.tsx:261,277); the Add New Ingredient modal is gone (66428a0)*
- [x] `ux` `minor` **Warn when a "new" ingredient matches an existing one** — `ProductCreateForm.tsx` — Show a note when the typed name + qualifiers match an existing option. — *resolved on main (verified 2026-10-18): matchingIngredient (ProductCreateForm.tsx:220-226) renders an alert with an 'Edit existing ingredient' button (:477-494)*
- [ ] `ux` `minor` **Flag unparseable density input** — `ProductCreateForm.tsx` — Use `event.target.validity.badInput` to show an error instead of silently dropping the value.
- [ ] `cleanup` `nit` **Reduce handler duplication** — `ProductCreateForm.tsx` — Add an `updateNewIngredient(field, value)` helper and map the two unit selects. — *partly done (verified 2026-10-18): The unit selects are now shared in IngredientValueFields (ProductCreateForm.tsx:79-139), but the name/qualifiers handlers still call setNewIngredient inline (:456-473) with no updateNewIngredient helper*
- [ ] `cleanup` `nit` **Drop redundant undefined units** — `frontend/lib/ingredients.ts` `emptyIngredientForm`.
- [ ] `tests` `minor` **Add negative-density and session-created-ingredient tests** — `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx` — `it.each([0, -1])` for density; assert the select offers a just-created ingredient after "Scan another".
- [ ] `ux` `minor` **Keep the save error visible** — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — Scroll `apiError` into view, or render it near Save.
- [x] `cleanup` `nit` **Trim the speculative default comment** — `ProductCreateForm.tsx` `ingredientChoice` state. — *resolved on main (verified 2026-10-18): No comment sits above the ingredientChoice useState (ProductCreateForm.tsx:182). Line 72 asks to restore one*
- [ ] `error-handling` `minor` **Say when ingredient changes were already saved** — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` `createProductAndInstance` — Track a flag after a successful `updateIngredient` and append "Ingredient changes were saved." to a later step's error; prefix update failures with "Could not update ingredient:".
- [ ] `consistency` `minor` **Share one density parser** — `frontend/lib/ingredients.ts`, `ProductCreateForm.tsx` — Export `parseDensity` from lib and use it in `toIngredientCreate` and the form.
- [ ] `cleanup` `nit` **Deduplicate the selected-ingredient lookup and edit seed** — `ProductCreateForm.tsx` — Reuse one `findIngredientById(choice)` helper; seed `existingEdits` with a values-only empty constant.
- [ ] `docs` `nit` **Restore the default-choice rationale comment** — `ProductCreateForm.tsx` `ingredientChoice` state.
- [ ] `tests` `minor` **Add carry-over, unit-clear, list-refresh and M4I lookup tests** — `ScanModal.test.tsx`, `frontend/lib/__tests__/ingredients.test.ts`, `frontend/components/__tests__/M4I.test.tsx` — Typed units carried into the edit fields and PUT; `massUnit` cleared → `{ massUnit: null }`; re-picking after a PUT shows updated values; `getIngredientID` returns the id or 0. — *partly done (verified 2026-10-18): Density carry-over (ScanModal.test.tsx:522) and a density clear to null (ingredients.test.ts:98, ScanModal.test.tsx:557) are covered. Still missing: typed-unit carry-over, massUnit clear to null, re-pick after a PUT, and getIngredientID tests (M4I.test.tsx has none)*
- [ ] `types` `nit` **Narrow `IngredientUpdate` unit types (optional)** — `frontend/types/MealPlanTypes.ts` — Use the unit unions if `Ingredient` is narrowed too.
- [ ] `error-handling` `minor` **Say when duplicate detection is unavailable** — `_ScanModal.tsx`, `ProductPicker.tsx` — Track a products-load failure; show "Couldn't load products" instead of "No products yet." and note that the same-name check is off. — *partly done (verified 2026-10-18): A products-load failure now shows 'Failed to load products — pickers may be empty' (_ScanModal.tsx refDataWarning; test ScanModal.test.tsx:1074), but ProductPicker.tsx:46 still says 'No products yet.' and nothing says the same-name check is off*
- [ ] `error-handling` `minor` **Guard and log the manual pick** — `_ScanModal.tsx` `pickProduct` — Add a request-id/cancel guard, name the product in the fallback error and `console.error` it.
- [ ] `tests` `minor` **Add manual-mode partial-failure, Cancel and spinner tests** — `ScanModal.test.tsx` — Pantry POST fails after a barcode-less create (no second `createProduct` on retry, product listed on Choose another); Cancel returns to the picker; Save re-enables after a failure; clearing "Stocked on" falls back to today; two same-named products show two Use buttons.
- [ ] `cleanup` `nit` **Tidy comments and naming** — `_ScanModal.tsx`, `ProductCreateForm.tsx` — Re-flow the reference-data comment, wrap the component signature, update the form's header comment, use one archive-confirm message; consider renaming `ScanModal` to `PantryItemModal` later.
- [ ] `cleanup` `nit` **Group the same-name props** — `ProductCreateForm.tsx` — Replace `existingProducts`/`onUseExisting` with one optional `sameNameMatch?: { products; onUse }`.
- [ ] `error-handling` `minor` **Name the failing step in save errors** — `_ScanModal.tsx` `createProductAndInstance` — Prefix errors per step and log the original 409 before recovery.
- [ ] `correctness` `minor` **Key options by id** — `ProductCreateForm.tsx` — Add `getOptionKey={choice => choice}` to the Autocomplete.
- [ ] `correctness` `minor` **Handle a vanished selected ingredient** — `ProductCreateForm.tsx` — Reset `ingredientChoice` to `NEW_INGREDIENT` when its id is no longer in `ingredients`.
- [ ] `cleanup` `nit` **Tidy the combobox code** — `ProductCreateForm.tsx` — Fix the "select values" comment, memoize the options, pass the filter directly, and name the Tailwind token beside each hex value.
- [ ] `tests` `minor` **Widen the combobox tests** — `ScanModal.test.tsx` — Reopen after a pick, search by qualifier with surrounding spaces, a mixed-case sort fixture, and a keyboard pick.
- [ ] `ux` `minor` **Check the listbox on a phone** — via `npm run dev:lan`; set `slotProps.listbox` `maxHeight` if cramped.

## Dependabot alerts (24 alerts) — [#9](https://github.com/4IRL/meals4irl/pull/9) `5012e32`

Source: [push-review-fix-dependabot-alerts.md](completed/dependabot-alerts/reviews/push-review-fix-dependabot-alerts.md)

- [ ] `cleanup` `nit` **Add trailing newline to requirements file** — `requirements/requirements.txt` — Append a final newline after `httpx>=0.25.2`.
- [x] `cleanup` `minor` **Decide tracking status of backend/.mcp.json** — `.gitignore`, `backend/.mcp.json` — Commit it intentionally or ignore it so it stops appearing in `git status`. — *resolved on main (verified 2026-10-18): backend/.mcp.json no longer exists and .gitignore:43 ignores `/.mcp.json`*
- [ ] `cleanup` `minor` **Fix stale docker/Dockerfile to match real backend layout** — `docker/Dockerfile` — It references run.py, src/, migrations/, FLASK_APP and a mismatched user; update to the actual backend/ structure or remove the file.
- [ ] `docs` `minor` **Document dependency reinstall step** — `README.md` — After pulling commits touching `package-lock.json` or `requirements/requirements.txt`, run `npm install` and `backend/.venv/bin/pip install -r requirements/requirements.txt`.

## Dependabot alerts (vitest 4.1.11 etc.) — [#15](https://github.com/4IRL/meals4irl/pull/15) `3b270be`

Source: [push-review-chore-dependabot-alerts.md](completed/dependabot-alerts/reviews/push-review-chore-dependabot-alerts.md)

- [ ] `consistency` `nit` **Merge vitest imports (optional)** — `frontend/hooks/__tests__/useScanLoop.test.ts` — Replace the two `'vitest'` import lines with `import { vi, type Mock } from 'vitest';`, or skip to keep the local convention.
- [ ] `deps` `minor` **Record Node floor and peer-deps install requirement** — `package.json` (and/or `.nvmrc` / `.npmrc`) — Add `"engines": { "node": ">=20" }` (or an `.nvmrc`), and either add `.npmrc` with `legacy-peer-deps=true` or upgrade `react-loader-spinner` so plain `npm install` works under React 19. — *partly done (verified 2026-10-18): react-loader-spinner is gone from package.json (peer-deps issue moot), but there is still no `engines` field or .nvmrc*

## Adopt ROADMAP + META-PLAN — [#16](https://github.com/4IRL/meals4irl/pull/16) `d5d3f92`

Source: [push-review-docs-adopt-roadmap-meta-plan.md](completed/docs/reviews/push-review-docs-adopt-roadmap-meta-plan.md)

- [ ] `planning-docs` `minor` **Trim ROADMAP toward its ~150-line budget** — `plans/ROADMAP.md` — Shorten the Phase 3–4 scope bullets and exit criteria; move the Phase 4 feature-count estimate and the cook-mode clamping detail into META-PLAN.
- [ ] `planning-docs` `nit` **Drop the history aside from Sequencing rationale** — `plans/ROADMAP.md` — Replace "1 before 2 was a preference (retire the sibling repo first)" with the dependency shape alone.
- [ ] `planning-docs` `nit` **Normalize Phase 6's status marker** — `plans/ROADMAP.md` — Use `· planned` in the heading and move "(as needed)" into the body.
- [ ] `docs` `nit` **Uppercase ROADMAP phase mentions in README** — `README.md` (the `docker/` row and the Running-locally note) — Write "ROADMAP Phase 4" and "ROADMAP Phase 2.5".
- [x] `planning-docs` `minor` **Add the expected Vitest count to F1's Test-suite deltas** — `plans/META-PLAN.md` (F1 section) — Cite the plan's expected count (222 → 240). — *obsolete on main (verified 2026-10-18): F1 merged (#19) and folded back (#20); META-PLAN.md no longer has an F1 section (no '222'/'240' present)*
- [x] `planning-docs` `nit` **Collapse the stale sub-bullets of the mobile plan's Step 6** — `plans/mobile/mobile-reachability.md` Step 6 — Reduce them to the superseded banner and a pointer to F1's fold-back. — *resolved on main (verified 2026-10-18): plans/completed/mobile/mobile-reachability.md:360-363 is the superseded banner plus one N/A box*
- [x] `planning-docs` `minor` **Require per-device result lines at F1's fold-back** — `plans/META-PLAN.md` (F1 Expected end state) — State that the fold-back quotes both device result lines. — *resolved on main (verified 2026-10-18): F1 folded back; META-PLAN.md:259 records dev:lan scanning verified on iOS Safari and Android Chrome*

## Post-Phase-2 docs — [#14](https://github.com/4IRL/meals4irl/pull/14) `9ac6637`

Source: [push-review-docs-post-phase-2-state-and-phase-2.5-setup.md](completed/docs/reviews/push-review-docs-post-phase-2-state-and-phase-2.5-setup.md)

- [x] `planning-docs` `minor` **Replace the stale Phase 2 commit range** — `plans/ROADMAP.md` (Phase 2 section) — `a32fe0a`…`e05a552` no longer resolve; cite the PR #11 merge commit `5adea4b` or drop the range. — *resolved on main (verified 2026-10-18): plans/ROADMAP.md no longer contains a32fe0a/e05a552; Phase 2 is a one-line done heading (:112)*
- [x] `planning-docs` `minor` **Align the Phase 2.5 dev-HTTPS wording with the plan** — `plans/ROADMAP.md:55` and DoD item (5) — Say plugin-basic-ssl self-signed with an interstitial bypass (no trust profile); drop "small"/"about five steps". — *resolved on main (verified 2026-10-18): ROADMAP.md:114 Phase 2.5 is a one-line done summary; no 'trust profile'/'about five steps'/'small' wording remains*
- [x] `planning-docs` `minor` **Rewrite Step 0's Branch to-do as current state** — `plans/mobile/mobile-reachability.md` Step 0 — State that the commits exist on the docs branch and the remaining actions are push, merge, then branch `feature/mobile`; drop obsolete staging commands. — *obsolete on main (verified 2026-10-18): Mobile plan merged (#19) and frozen at plans/completed/mobile/mobile-reachability.md:1 ('historical record, do not edit'); summary :7 records branching after #14*
- [x] `planning-docs` `nit` **Trim Research Findings to facts that drive a step** — `plans/mobile/mobile-reachability.md` Research Findings — Point to Steps 1-4 instead of restating Hyper-V fallback order, proxy error text and npm cache mechanics. — *obsolete on main (verified 2026-10-18): Plan is frozen historical record (plans/completed/mobile/mobile-reachability.md:1); Research Findings untrimmed but no longer drives work*
- [x] `planning-docs` `minor` **Add a backup precondition before the phone write matrix** — `plans/mobile/mobile-reachability.md` Step 5 — Take the README "Backups" online backup to `backend/M4I.db.bak` before row 7 writes into the live DB. — *obsolete on main (verified 2026-10-18): Step 5 phone verification already ran (META-PLAN.md:259) and the plan is frozen (completed/mobile/mobile-reachability.md:1); no backup step was added*
- [x] `planning-docs` `nit` **Name the iOS cert fallback** — `plans/mobile/mobile-reachability.md:371` Step 5 — Name the Phase 4 mkcert path as the fallback if iOS Safari refuses the camera over the self-signed cert. — *resolved on main (verified 2026-10-18): plans/completed/mobile/mobile-reachability.md:420,441 name the mkcert/trusted-CA Phase 4 fallback*
- [x] `planning-docs` `nit` **Mark superseded review verdicts** — `plans/mobile/reviews/mobile-reachability-review.md` — Add a one-line note that the Pass 1/2 verdicts are superseded by Pass 3. — *resolved on main (verified 2026-10-18): plans/completed/mobile/reviews/mobile-reachability-review.md:256,489,567 carry the 'Superseded by later passes' note; plan box :373 checked*

## /healthz endpoint — [#5](https://github.com/4IRL/meals4irl/pull/5) `9288bbe`

Source: [push-review-feature-healthz-endpoint.md](completed/healthz-endpoint/reviews/push-review-feature-healthz-endpoint.md)

- [x] `consistency` `major` **Rename `e` → `exc` in `check_database`** — `backend/routers/health.py:83` — Change `except Exception as e` to `except Exception as exc`. **This is the MAJOR finding blocking the push.** — *resolved on main (verified 2026-10-18): backend/routers/health.py:22 uses `except Exception as exc`*
- [x] `consistency` `minor` **Add `tags=["health"]` to APIRouter()** — `backend/routers/health.py:9` — Match the other routers. — *resolved on main (verified 2026-10-18): backend/routers/health.py:11 `router = APIRouter(tags=["health"])`*
- [ ] `security` `minor` **Sanitize DB error message in /healthz response** — `backend/routers/health.py:check_database` — Return a generic `"error: database check failed"` and log the exception server-side.
- [ ] `correctness` `minor` **Return HTTP 503 when any dependency is unhealthy** — `backend/routers/health.py:healthz` — Use `JSONResponse(status_code=503, ...)` when `dependencies["database"] != "ok"`; update the integration test.
- [ ] `tests` `nit` **Remove dead assertion branch in unit test** — `backend/tests/test_healthz_unit.py::test_check_database_reports_error_for_broken_session` — Replace the `"error" … or "fail" …` assert with `assert result.startswith("error:")`.
- [ ] `tests` `nit` **Move root-route regression test out of healthz scope** — `backend/tests/test_healthz_integration.py::test_healthz_does_not_break_root_route` — Move to `tests/test_smoke.py`.
- [ ] `tests` `nit` **Add unit test for `max(0.0, ...)` clamp** — `backend/tests/test_healthz_unit.py` — `test_compute_uptime_clamps_negative_to_zero`.
- [ ] `cleanup` `nit` **Consider sourcing VERSION from a canonical location** — `backend/routers/health.py:9` — Replace the hardcoded `VERSION = "0.1.0"` with `importlib.metadata.version(...)` or a shared constant.
- [ ] `consistency` `nit` **Drop or rename `_session` underscore param** — `backend/tests/test_healthz_e2e.py::test_dependencies_reflects_failure_when_db_unreachable` — Use `def broken_check(session): ...`.

## F1 fold-back — [#20](https://github.com/4IRL/meals4irl/pull/20) `24962bb`

Source: [push-review-chore-meta-plan-update-f1.md](completed/meta-plan-update-f1/reviews/push-review-chore-meta-plan-update-f1.md)

- [x] `planning-docs` `minor` **(Deferred) Flip ROADMAP Phase 3 to `active`** — `plans/ROADMAP.md` — Do it when F2 starts, or by owner decision. — *resolved on main (verified 2026-10-18): plans/ROADMAP.md:116 '### Phase 3: Grocery list engine · active'*

## F18 fold-back — [#31](https://github.com/4IRL/meals4irl/pull/31) `813dcee`

Source: [push-review-chore-meta-plan-update-f18.md](completed/meta-plan-update-f18/reviews/push-review-chore-meta-plan-update-f18.md)

- [ ] `planning-docs` `nit` **Re-wrap the overlong lines** — `plans/META-PLAN.md` "Where the work stands" Phase 3 paragraph, the "Shortest path" F19/F20 sentence, and the F15/F16 open-risk lines touched by the F18 fold-back — Re-wrap to the file's ~90-column width (whitespace only). — *partly done (verified 2026-10-18): Shortest-path and F15 lines now wrap at ~90 cols, but META-PLAN.md:52 (Where the work stands, 110 cols) and :869 (F16 risk d, 109 cols) are still overlong*

## F7 fold-back — [#33](https://github.com/4IRL/meals4irl/pull/33) `1b855d0`

Source: [push-review-chore-meta-plan-update-f7.md](completed/meta-plan-update-f7/reviews/push-review-chore-meta-plan-update-f7.md)

- [ ] `planning-docs` `nit` **Add F7 to F16's "already ran" note** — `plans/META-PLAN.md` F16 open-risk (d) — Reword "(F18's ran 2026-10-18)" to "(F18's and F7's ran 2026-10-18)".
- [ ] `planning-docs` `nit` **Collapse F20 open-risk (a) to its resolution** — `plans/META-PLAN.md` F20 section — Drop the moot nullable/derive alternatives and the `_Pantry.tsx:63` reference; keep the "Resolved by F7 (#32)" note.
- [ ] `planning-docs` `nit` **Remove F20's hedges on the resolved decision** — `plans/META-PLAN.md` F20 Expected end state and Test-suite deltas — Drop "(or the plan records why it doesn't)" and the "whichever ingredient-less pantry path decision (a) picks" clause.
- [ ] `planning-docs` `minor` **Verify or drop the F10/F20 scan-surface coupling** — `plans/META-PLAN.md` Dependencies & couplings — Keep the pairing only if F10's attach flow edits `ScanModal/`.

## F1 Mobile reachability — [#19](https://github.com/4IRL/meals4irl/pull/19) `391d93c`

Source: [push-review-feature-mobile.md](completed/mobile/reviews/push-review-feature-mobile.md)

- [ ] `cleanup` `nit` **Trim the `resolveApiBase` comment** — `frontend/api/baseAPI.ts` — Cut to 2–3 lines and point to the README's "Mobile dev (LAN + HTTPS)" section for the dev:lan caveat.
- [ ] `cleanup` `nit` **Trim the `apiProxy` comment** — `vite.config.ts` — Keep the 127.0.0.1-target and no-`changeOrigin` rationale in one or two sentences; drop the 307/Host/https reasoning.
- [ ] `tests` `minor` **Add a `VITE_API_BASE_URL=/` env-stub test** — `frontend/api/__tests__/baseAPI.test.ts` — Stub `VITE_API_BASE_URL` to `/` and assert `fetch` is called with `/rooms/`.
- [ ] `error-handling` `minor` **Warn on a blank `VITE_API_BASE_URL` in dev** — `frontend/api/baseAPI.ts` — In `resolveApiBase`, when the raw value is defined but trims to `''`, emit a one-time DEV `console.warn`. Cover it with a test.
- [ ] `security` `nit` **(Optional) Warn when lan mode starts** — `vite.config.ts` — When `command === 'serve' && mode === 'lan'`, log that the unauthenticated API is reachable from every LAN device.

## Lift state from module scope — [#2](https://github.com/4IRL/meals4irl/pull/2) `9a3fc6b`

Source: [push-review-refactor-lift-state-from-modules.md](completed/refactor/reviews/push-review-refactor-lift-state-from-modules.md)

- [ ] `cleanup` `nit` **(Optional, lower priority) Memoize or inline `boundXxx` wrappers** — `frontend/components/MealPlanner/_MealPlanner.tsx` — `useCallback` the wrappers passed to children (`boundHandleCellClick`, `boundGetRecipeKindColor`); inline the single-use ones.
- [x] `tests` `nit` **(Optional, deferred) Add first-pass frontend tests** — `frontend/` — The pure helpers and `handleMealSelect` are good first Vitest candidates. — *resolved on main (verified 2026-10-18): Vitest suite exists, e.g. frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/APIFunctions.test.tsx and useApplyHooks.test.tsx*
- [ ] `security` `nit` **(Optional, deferred) `console.error` exposure in production** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — Consider gating raw error logging behind a dev-mode flag.
- [x] `correctness` `minor` **(Minor) Add `dateWeekStartsWith` dep to fetch-meal-plans `useEffect`** — `useEffectFunctions.tsx`. Latent. — *resolved on main (verified 2026-10-18): useEffectFunctions.tsx:81 deps include dateWeekStartsWith*
- [ ] `types` `minor` **(Minor) Extract shared `BaseSetters` type** — Create `frontend/types/SetterTypes.ts`, import in both APIFunctions.tsx files.
- [ ] `cleanup` `minor` **(Minor) Reduce `panelSetters` destroy-and-rebuild** — `HandleMealSelectArgs` and `ApplyHooksProps`.
- [x] `consistency` `minor` **(Minor) Add `.ts` extensions to cross-package imports** — `MealPlannerFunctions/{UIFunctions,DataFunctions,useEffectFunctions}.tsx`, `_M4IFunctions/APIFunctions.tsx`. — *obsolete on main (verified 2026-10-18): Superseded by #13's extensionless @/ convention (e.g. useEffectFunctions.tsx:2, DataFunctions.tsx:1)*
- [ ] `consistency` `nit` **(Pre-existing, defer) `recipe == null` loose equality** — `DataFunctions.tsx:21`.
- [ ] `consistency` `nit` **(Pre-existing, defer) Missing semicolons** — `M4I.tsx:106,115`. — *partly done (verified 2026-10-18): Lines shifted; M4I.tsx:105 still ends the getIngredientID arrow assignment with `}` (no semicolon), the other cited spot no longer exists*
- [ ] `cleanup` `minor` **(Deferred) DOM-ID-based outside-click detection** — Larger refactor.
- [ ] `ux` `minor` **(Deferred) Empty users array silent close** — Add guard once empty-state UI exists.
- [ ] `correctness` `minor` **Add `setLoading?.(true)` at the start of each fetch helper** — `_MealPlannerFunctions/APIFunctions.tsx`, `_M4IFunctions/APIFunctions.tsx` — Add the matching `setLoading?.(true)` before the try block. — *partly done (verified 2026-10-18): Done in _MealPlannerFunctions/APIFunctions.tsx:30,48; _M4IFunctions/APIFunctions.tsx:14-38 fetchRecipeKinds/fetchUsers still lack setLoading?.(true)*
- [x] `consistency` `minor` **Rename `applyHooks` to `useMealPlannerEffects`** — `useEffectFunctions.tsx`, `_MealPlanner.tsx` — Conform to Rules-of-Hooks `use*` naming. — *resolved on main (verified 2026-10-18): Renamed to useApplyHooks (useEffectFunctions.tsx:25), satisfying the use Rules-of-Hooks intent though not the exact suggested name*
- [x] `cleanup` `minor` **Drop unused `setLoading?`/`setError?` from `ApplyHooksProps`** — `useEffectFunctions.tsx` — Remove until a caller needs them. — *resolved on main (verified 2026-10-18): ApplyHooksProps (useEffectFunctions.tsx:7-23) has no optional setLoading/setError*
- [ ] `cleanup` `minor` **Reduce `panelSetters` destroy-and-rebuild in `handleMealSelect`** — `_MealPlannerFunctions/APIFunctions.tsx` — Destructure once and either pass the grouped object or inline the `closeAllPanels` call. — *repeat of above*
- [ ] `cleanup` `nit` **Remove redundant `async`/`await` inside `users.map(...)`** — `_MealPlannerFunctions/APIFunctions.tsx` — `Promise.all` already awaits each returned promise.
- [x] `correctness` `minor` **Stable-closure exhaustive-deps cleanup** — `useEffectFunctions.tsx`, `frontend/components/M4I.tsx` — Inline the fetch calls, list the bound helpers in deps, or add an explicit eslint-disable with rationale. — *resolved on main (verified 2026-10-18): useEffectFunctions.tsx:50-85 list setters in deps and M4I.tsx:68-74 uses useCallback-bound helpers in deps; lint at zero (28145af)*
- [x] `consistency` `nit` **Import-style cleanup in `DataFunctions.tsx` and `useEffectFunctions.tsx`** — Add `.ts`/`.tsx` extensions to bare-path imports; harmonize blank-line grouping. — *obsolete on main (verified 2026-10-18): Extension-adding is superseded by #13's extensionless @/ imports; DataFunctions.tsx:1-2 and useEffectFunctions.tsx:1-5 already use @/ grouping*
- [x] `cleanup` `nit` **(Pre-existing, defer) Dead `loading`/`error` state in MealPlanGrid** — `frontend/components/MealPlanner/MealPlanGrid/_MealPlanGrid.tsx:38`. — *resolved on main (verified 2026-10-18): _MealPlanGrid.tsx now only has hiddenColumns state (line 24) and uses mealPlansLoading/mealPlansError props (lines 16-17, 56-66)*
- [x] `correctness` `minor` **(Pre-existing, defer) Drive `API_BASE_URL` from env** — `frontend/apiServiceClasses/baseAPI.ts` — Plumb via `import.meta.env.VITE_API_BASE_URL`. — *resolved on main (verified 2026-10-18): frontend/api/baseAPI.ts:16 `resolveApiBase(import.meta.env.VITE_API_BASE_URL)` (b7a7c26); old apiServiceClasses/ is gone*

## @/ path alias + zero typecheck/lint — [#13](https://github.com/4IRL/meals4irl/pull/13) `d347686`

Source: [push-review-chore-ts-import-alias-reconciliation.md](completed/ts-import-alias-reconciliation/reviews/push-review-chore-ts-import-alias-reconciliation.md)

- [ ] `tests` `nit` **Add a dual-failure test for the planner** *(optional follow-up)* — `frontend/components/MealPlanner/__tests__/MealPlanner.test.tsx` — Reject both `getMealPlansDateBounded` and `getRecipes` on initial load, assert both `role="alert"` messages with their distinct Retry buttons, and that each clears only its own error.

## Vitest 4 mock types — [#18](https://github.com/4IRL/meals4irl/pull/18) `a1df71a`

Source: [push-review-fix-vitest4-mock-types.md](completed/vitest4-mock-types/reviews/push-review-fix-vitest4-mock-types.md)

- [ ] `types` `nit` **Optionally migrate the remaining untyped mocks** — `frontend/api/__tests__/*.test.ts` (`fetchMock`), `frontend/hooks/__tests__/useCamera.test.ts`, `frontend/hooks/__tests__/useScanLoop.test.ts` (`detect`) — Replace `ReturnType<typeof vi.fn>` with `Mock<signature>`.
- [x] `types` `nit` **Leave setter mock types as-is (no action)** — modal tests vs `useApplyHooks.test.tsx` — Each `Mock<…>` mirrors its prop signature; unify only if those prop types are unified. — *resolved on main (verified 2026-10-18): No-action item: setter Mock<...> types in modal tests and useApplyHooks.test.tsx are intentionally left as-is; nothing to do*
