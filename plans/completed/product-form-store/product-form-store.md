> **STATUS: Merged** `ec7809c` (#54). Frozen — historical record, do not edit.
> **Outcome:** F20: the product form gets an optional ingredient link (`useIngredientLink`), a store picker that resets `storeOrder` on a store change, and an Edit product path. F32 builds its pantry-row edit on it.

# Product form: no ingredient + store picker (F20)

## Summary
A scanned or manually added Product can be saved with no ingredient (non-food items such
as paper towels) and with a store, so F13's store sort and filter have something to show.
The create form gains an explicit "No ingredient" choice and an optional Store select; the
scan modal's product view gains a minimal "Edit product" control that sets an existing
Product's store and ingredient (including creating a new ingredient inline), since no
Product edit surface exists today. The backend already accepts all of this; the work is
frontend plus backend regression tests. F20 also folds in the #52 Store manager
push-review minors (StoreManager's stale-error and failed-load fixes, a trimmed header
comment, and the missing StoreManager, Utils and store-router tests),
except the optional `is_fk_violation()` discrimination in `routers/stores.py` (DD-26).

## Research Findings
- **Backend is ready.** `ProductCreate`/`ProductBase` has `ingredient_id: int | None = None`
  and `store_id: int | None = None` (`backend/models/product.py` L57-58); `ProductUpdate`
  clears either with an explicit null. An orphan `store_id` is a 409
  `Referenced ingredient or store does not exist.` (`routers/products.py` L20-39, tested at
  `tests/test_products_router.py` L113-117). `GET /stores/` returns stores sorted by name.
  `POST /pantry_item`, `GET /pantry_items/` and `GET /product/by_barcode/{barcode}` never
  read the product's ingredient; grocery generation excludes NULL `ingredient_id` through
  `Product.ingredient_id.in_(...)` (`routers/grocery_items.py` L125). No backend gap, but no
  pantry/by-barcode test covers an ingredient-less product.
- **Frontend types/API are ready.** `ProductCreate = ProductBase` already types
  `ingredient_id?: number | null` and `store_id?: number | null`
  (`frontend/types/MealPlanTypes.ts`, whose comment says "The ProductCreateForm still requires
  one today; that changes in F20."). `productsAPI.updateProduct(productId, ProductUpdate)`
  (PUT `/product/${productId}`) exists with no caller. `storesAPI.getStores()` hits `/stores/`.
- **Create form.** `ProductCreateForm.tsx` is prop-fed (rooms, ingredients). The Ingredient
  Autocomplete is `disableClearable` with `NEW_INGREDIENT = 'new'` pinned first and default
  (L213, L236-247); `IngredientLink` (L43-45) has no "none" variant;
  `ProductCreatePayload.ingredient: IngredientLink` (L175) and the required-check is L336-339
  (`'An ingredient link is required (pick or create one).'`). Room select (L593-608) is the
  native-select template: `<option value="">No room</option>`, mapped `'' → null` (L361).
  The ingredient section (L474-572, copy "Every product must map to an ingredient.") plus its
  state (L213-218), option building (L236-268) and helpers (L272-304) are the part both the
  create and the edit form need.
- **Scan modal.** `_ScanModal.tsx` loads reference data in one `Promise.allSettled` effect
  (L111-168) that pushes failed names into `Failed to load ${failed.join(', ')} — pickers may
  be empty`. `createProductAndInstance` (L351-481) resolves the ingredient (L364-400: existing
  + optional `updateIngredient`, or `checkDBForIngredient` → `createIngredient`) with
  `failedStep`/`savedNote` locals, then `productsAPI.createProduct` (L406-415). The
  "In Pantry" view renders `<InstanceList …/>` plus the start-over button (L580-592).
- **Tests.** `ScanModal.test.tsx` vi.mocks productsAPI `{getProductByBarcode, createProduct,
  getProducts}`, pantryAPI, roomsAPI, ingredientsAPI (L37-48) but not storesAPI; beforeEach
  L136-145 seeds rooms/ingredients; afterEach `vi.clearAllMocks(); vi.restoreAllMocks();`.
  The test 'rejects a missing ingredient link without calling the API' (L1091-1106) pins the
  error F20 changes. The rooms-fetch notice test (L1347-1362) matches
  `/Failed to load rooms — pickers may be empty/i`. Direct-render `formProps` (L622) has no
  `stores`. `Pantry.test.tsx` opens ScanModal and also lacks a storesAPI mock; it already
  covers ingredient-less pantry rows ('keeps rows whose product has no ingredient', L591).
  StoreManager.test.tsx L8-17 is the storesAPI mock template. The describe
  'ProductCreateForm ingredient search' asserts exact `optionNames()` lists that start
  `'+ New ingredient'`, and its keyboard test walks the list with ArrowDown, so pinning a
  second sentinel changes them (Step 3). `vi.clearAllMocks()` keeps mock implementations, so
  a test that sets no resolved values of its own inherits whatever an earlier test left.
  Each backend test gets a fresh in-memory database (`tests/conftest.py`'s `session`).
- **Lint and layout.** `eslint.config.js` sets `react-refresh/only-export-components` to
  `warn` (`allowConstantExport: true`): a `.tsx` that exports a component plus a hook warns.
  `npx eslint . --max-warnings 0` exits 0 on the current tree. Hooks live in
  `frontend/hooks/` (`useCamera.ts`, `useScanLoop.ts`, `ingredients.ts`). `shared/tsconfig.app.json` sets
  `noUnusedLocals`/`noUnusedParameters`.
- **storeOrder.** `Product.storeOrder` is a position within its store (null sorts to the
  top); `Product.store_id` is optional in the frontend type, so an unassigned product may read
  `undefined` rather than `null`. META-PLAN's `## Deferred follow-ups (confirmed, unscheduled,
  no F-ID yet)` holds **Store/storeOrder invariants for F20** (`storeOrder` may be set while
  `store_id` is null, among others); F20's edit PUT resets `storeOrder` on a store change
  (DD-11) and leaves the rest of that item open.
- **Changing a Product's ingredient re-attributes its stock and list lines.** Grocery
  generation counts a Product's pantry rows and its unchecked product-target list lines
  toward whichever ingredient the Product names at generation time
  (`backend/services/grocery_generation.py`, `availability_from`, which keeps only
  `products` whose `ingredient_id` equals the ingredient). So changing a Product's ingredient
  in the edit form moves its pantry stock and any unchecked product-target grocery-list
  lines to the new ingredient at the next generation (to none when cleared). Accepted
  (DD-18); re-editing the Product reverses it.
- **Accepted race (Step 4 review, owner, dd-261205-029):** if a store is deleted after the scan modal loads its
  stores and before Save, `POST /product` returns 409 "Referenced ingredient or store does not exist."; in
  scan mode the barcode-conflict recovery treats any 409 as a duplicate first (a misleading `console.warn`
  and one extra `getProductByBarcode`), then shows the correct message. The deleted store stays in the
  dropdown until the modal reopens. Ingredients already behave this way. Accepted, no code change.

## Design decisions

**DD-1 — Product edit surface.** Add a minimal edit surface in F20, or defer it?
**Chosen:** Add a minimal "Edit product" control in F20 (asked; dd-261205-001). It sets an
existing Product's store and ingredient from the scan modal's "In Pantry" view.

**DD-2 — Expressing "no ingredient" in the create form.** Blank name means none, or an
explicit option? **Chosen:** an explicit "No ingredient" option in the Ingredient picker,
pinned after "+ New ingredient" (asked; dd-261205-002). A blank name under
"+ New ingredient" still blocks the save.

**DD-3 — Blank ingredient name with other new-ingredient fields filled.**
**Chosen:** show an error, never drop typed data (asked; dd-261205-003). With DD-2 this is
uniform: under "+ New ingredient" a blank (or whitespace-only) name always errors with
`Enter an ingredient name, or choose "No ingredient".`

**DD-4 — Store picker.** **Chosen:** a native `<select>` labelled "Store" with a first
option "No store" (value `''` → `null`), in the New Product card, styled like the Room
select, stores sorted by name (asked; dd-261205-004). The edit form uses the same select.

**DD-5 — Backend regression tests.** **Chosen:** add backend tests for a pantry item,
`GET /pantry_items/` and `GET /product/by_barcode/{barcode}` on an ingredient-less Product
with a store (assumed: dd-policy, dd-261205-005).

**DD-6 — Inline ingredient creation in the edit form.** **Chosen:** the edit form may also
create a new ingredient inline, exactly as the create form does (asked; dd-261205-006). So
the ingredient section is extracted and shared by both forms, and the modal's ingredient
resolution is extracted and shared by both save paths.

**DD-7 — Edit form while saving.** Applies U6: while the PUT (and any ingredient write) is in
flight, the edit form's Save and Cancel and the modal's close button are disabled, and the
form does not close (assumed: dd-policy, dd-261205-007; rule U6).

**DD-8 — Edit form save failure.** Applies U7: the error shows in the modal's existing
`apiError` line above the form, the form stays open with the user's values so they can
retry, and the error clears on the next save attempt (assumed: dd-policy, dd-261205-008;
rule U7).

DD-9 to DD-17 came from the plan review (`reviews/product-form-store-review.md`, its DD-1 to
DD-9 in order).

**DD-9 — Manual checks on the live database** (review DD-1, safety). Live checks with
intended data, or read-only checks? **Chosen:** live, intended data with a backup first and
named writes (asked; dd-261205-009). The owner takes the README "Backups" online backup to
`backend/M4I.db.bak` first, uses a real non-food item and a real store, and the checks name
every row they write (see Manual checks).

**DD-10 — Where the unparseable-density guard lives** (review DD-2). **Chosen:** inside
`buildLink()`, as its first check returning `{ error: DENSITY_UNPARSEABLE_ERROR }`; the create
form's `handleSubmit` drops its own copy (asked; dd-261205-010). The create form's order is
unchanged because `buildLink()` is called where the check sat; the edit form gets the guard
too, so unparseable density text can never PUT `density: null` to a shared ingredient.

**DD-11 — storeOrder on a store change** (review DD-3). Leave it to F13, or reset it now?
**Chosen:** send `storeOrder: null` when the edit changes `store_id` (asked;
dd-261205-011). An unchanged store sends no `storeOrder` key.

**DD-12 — Hook file location** (review DD-4). **Chosen:** `useIngredientLink`, `buildLink`
and the shared non-component symbols live in `frontend/hooks/useIngredientLink.ts`;
`IngredientLinkFields.tsx` exports only the component (asked; dd-261205-012). Lint stays
warning-free.

**DD-13 — Showing a successful edit** (review DD-5, U1). **Chosen:** the In Pantry view shows
a secondary line `<store name or No store> · <ingredient label or No ingredient>`, so closing
the edit form shows the result (asked; dd-261205-013).

**DD-14 — Pantry refresh after an edit** (review DD-6). **Chosen:** `saveProductEdit` calls
`refreshPantry()` after a successful PUT, like the modal's other mutations (assumed:
dd-policy, dd-261205-014).

**DD-15 — Edit form error on a valid submit** (review DD-7). **Chosen:** `ProductEditForm`'s
submit calls `setFormError(null)` before `onSubmit` on a valid submit, like the create form
(assumed: dd-policy, dd-261205-015).

**DD-16 — Value-level edit tests** (review DD-8). **Chosen:** add both tests: a stored store
prefills the edit form and survives an ingredient-only save, and reopening Edit product after
a store change shows the saved store (assumed: dd-policy, dd-261205-016).

**DD-17 — Edit offered before reference data loads** (review DD-9). **Chosen:** applies U8:
Edit product stays hidden until the reference-data fetch settles (assumed: dd-policy,
dd-261205-017; rule U8) (corrected at review Pass 2 under U8; was disabled, dd-261205-017
overturned).

DD-18 to DD-23 came from the plan review's Pass 2 (`reviews/product-form-store-review.md`,
"Review — 2026-12-05 (Pass 2)", its DD-1 to DD-6 in order).

**DD-18 — Ingredient change re-attributes stock and list lines** (review Pass 2 DD-1).
**Chosen:** accept, with a Research Findings note (asked; dd-261205-018). Changing a
Product's ingredient moves its pantry stock and unchecked product-target list lines to the
new ingredient at the next generation; re-editing reverses it.

**DD-19 — Store select when the stores fetch failed** (review Pass 2 DD-2). **Chosen:**
accept, with a prose note in Step 5 Green (asked; dd-261205-019). Owner's rule: an unknown or
unspecified store shows blank (`No store`), never a separate "Unknown store" option or
label. So with a failed stores fetch the edit form's Store select shows `No store` while an
unchanged save keeps the stored `store_id`, and the In Pantry line shows `No store` for a
store id that is not in `stores`. The rule covers both halves of that line (DD-25): an
ingredient id that is not in `ingredients` shows `No ingredient`, never a separate
unknown-ingredient label.

**DD-20 — Cancel clears a failed edit's error** (review Pass 2 DD-3). **Chosen:** clear
`apiError` on Cancel: `onCancel={() => { setEditingProduct(false); setApiError(null); }}`
(assumed: dd-policy, dd-261205-020).

**DD-21 — Edit test on an ingredient-less product** (review Pass 2 DD-4). **Chosen:** add
'sets a store on an ingredient-less product' to Step 5 Red (assumed: dd-policy,
dd-261205-021).

**DD-22 — PUT failure after an inline ingredient create** (review Pass 2 DD-5).
**Chosen:** add 'names the PUT as the failed step after an inline ingredient create' to
Step 5 Red (assumed: dd-policy, dd-261205-022).

**DD-23 — Edit product before reference data loads** (review Pass 2 DD-6). **Chosen:**
applies U8: the Edit product button renders only once `refDataSettled` (with
`disabled={saving}`); DD-17 is corrected to match (assumed: dd-policy, dd-261205-023; rule
U8).

DD-24 to DD-28 came from the plan review's Pass 3 (`reviews/product-form-store-review.md`,
"Review — 2026-12-05 (Pass 3)", its DD-1 to DD-5 in order).

**DD-24 — A real store for the manual checks** (review Pass 3 DD-1). The live store table is
empty, so the create form would offer only `No store`. **Chosen:** add the real store(s)
first in the Utilities tab's Stores section (the F19 store manager); each writes one kept
Store row (asked; dd-261205-024). See Manual checks, "Stores".

**DD-25 — Ingredient id missing from the loaded list** (review Pass 3 DD-2). **Chosen:** the
In Pantry line shows `No ingredient` when `product.ingredient_id` is null, absent, or not in
`ingredients`: DD-19's blank-for-unknown rule covers both halves of the line (asked;
dd-261205-025).

**DD-26 — #52 Store manager push-review minors** (review Pass 3 DD-3). **Chosen:** fold them
into F20 as Step 6 (asked; dd-261205-026): StoreManager clears a stale error on edit and
delete start and hides the empty state and count after a failed load, its header comment is
trimmed, and the listed tests are added. The optional `is_fk_violation()` discrimination in
`backend/routers/stores.py` stays deferred; Step 7 records both deferred items' outcome in
META-PLAN.

**DD-27 — Opening the edit form clears an earlier error** (review Pass 3 DD-4). **Chosen:**
the Edit product button's `onClick={() => { setEditingProduct(true); setApiError(null); }}`,
like DD-20's Cancel and the `startOver`/`startNewProduct` view changes (assumed: dd-policy,
dd-261205-027). Pinned by the extended 'surfaces the error when a quantity commit fails'
test in Step 5 Red.

**DD-28 — Manual-mode re-pick test** (review Pass 3 DD-5). **Chosen:** add 'keeps the edit
when the product is picked again in manual mode' to Step 5 Red, so the `setProducts` update
in `saveProductEdit` is tested (assumed: dd-policy, dd-261205-028).

## Steps

### 1. Backend regression tests for ingredient-less Products with a store - COMPLETE (2026-12-05)

Pin the "neither scan path 500s" contract on the backend with characterization tests (the
backend already supports it, so these pass on first run; they guard against regressions).

**To-do:**
- [x] In `backend/tests/test_pantry_router.py`, add `from models.store import Store` as a new
  project import group (a blank line below the `from sqlmodel import Session` import), and a
  helper `_seed_ingredient_less_product(client, session: Session) -> tuple[int, int]` that
  seeds a store the way `_seed_store` in `tests/test_products_router.py` does
  (`Store(name="Costco", color="#2e7d32")`, `session.add`, `session.commit`,
  `session.refresh`), POSTs `/product` with `{"barcode": "0123456789012", "format": "ean_13",
  "name": "Paper towels", "store_id": <store id>}` (no `ingredient_id`), asserts 200 and
  returns `(product id, store id)`. Each test calls it itself: every test gets a fresh
  in-memory database, so nothing carries over from an earlier test.
- [x] Add `test_post_pantry_item_for_ingredient_less_product_creates(client, session)`: seed
  with the helper, POST `/pantry_item` `{"product_id": <id>, "qty": 1, "lastStocked":
  "2026-12-05"}` → 200; the embedded `product` has `ingredient_id is None` and
  `store_id == <store id>`.
- [x] Add `test_get_pantry_items_lists_ingredient_less_product(client, session)`: seed with the
  helper and POST the same pantry item, then `GET /pantry_items/` and
  `GET /pantry_items/?barcode=0123456789012` each → 200 and contain the item's id.
- [x] In `backend/tests/test_products_router.py`, add
  `test_get_product_by_barcode_ingredient_less_with_store(client, session)`: reuse the
  existing `_seed_store(session)` helper, POST the scan payload above with that store id,
  then `GET /product/by_barcode/0123456789012` → 200 with `ingredient_id is None` and the
  store id.
- [x] Run `cd backend && .venv/bin/pytest tests/test_pantry_router.py tests/test_products_router.py -v`;
  all pass.

### 2. Extract the shared ingredient-link section (pure refactor) - COMPLETE (2026-12-05)

Move the create form's ingredient state, picker and fields into a reusable hook + component
so the edit form (Step 5) can reuse them; behavior is unchanged. Per DD-12 the hook and the
shared non-component symbols go in `frontend/hooks/useIngredientLink.ts` (no JSX, so `.ts`)
and the JSX in `frontend/components/Pantry/ScanModal/IngredientLinkFields.tsx`, which exports
only its component, so `react-refresh/only-export-components` stays quiet.

**To-do:**
- [x] Create `frontend/hooks/useIngredientLink.ts`. Move into it from `ProductCreateForm.tsx`
  and export: `NEW_INGREDIENT`, `NEW_INGREDIENT_LABEL`, `type IngredientLink`,
  `DENSITY_ERROR`, `DENSITY_UNPARSEABLE_ERROR`, `DENSITY_UNPARSEABLE_HINT` (with its comment)
  and `ingredientOptionLabel` (the hook's labels and the component's match warning both use
  it). Its imports: `useMemo`/`useState` from `react`; `Ingredient`, `IngredientCreate`,
  `IngredientUpdate` from `@/types/MealPlanTypes`; and from `@/lib/ingredients`
  `emptyIngredientForm`, `emptyIngredientValuesForm`, `findMatchingIngredient`,
  `IngredientFormData`, `ingredientValuesUpdate`, `IngredientValuesForm`, `isValidDensity`,
  `parseDensity`, `toIngredientCreate`, `toIngredientValuesForm`.
- [x] In it, add `export const useIngredientLink = (ingredients: Ingredient[], initialChoice: string = NEW_INGREDIENT)`
  holding the moved state (`ingredientChoice`, `newIngredient`, `existingEdits`,
  `densityUnparseable`), plus `updateNewIngredient`, the `useMemo` that builds
  `labelsById`/`ingredientOptions`, the adjust-state-on-prop-change fallback, `choiceLabel`,
  `filterIngredientOptions`, `findIngredientById`, `selectedIngredient`,
  `matchingIngredient`, `selectIngredient` and `editMatchingIngredient`. Seed
  `existingEdits` from the initial ingredient when `initialChoice` names one in
  `ingredients` (`toIngredientValuesForm(found)` in a lazy `useState` initializer), else
  `emptyIngredientValuesForm`. Return `{ fieldsProps, buildLink }`, where
  `fieldsProps: IngredientLinkFieldsProps = { ingredientChoice, ingredientOptions, choiceLabel,
  filterIngredientOptions, selectIngredient, selectedIngredient, existingEdits,
  setExistingEdits, newIngredient, setNewIngredient, updateNewIngredient, matchingIngredient,
  editMatchingIngredient, densityUnparseable, setDensityUnparseable }` (export the
  `IngredientLinkFieldsProps` type from this module; all data and callbacks, no JSX; type the
  three setters as `React.Dispatch<React.SetStateAction<…>>` through the global `React`
  namespace, as the create form's `React.FormEvent` does, so the import list above stays
  complete) and
  `buildLink(): { link: IngredientLink } | { error: string }` runs, in order: the
  `densityUnparseable` check (`{ error: DENSITY_UNPARSEABLE_ERROR }`, DD-10), then today's
  ingredient validation from `handleSubmit` unchanged (the `let ingredientLink` block: density
  checks, existing branch with `update`, new branch with trimmed name).
- [x] Create `frontend/components/Pantry/ScanModal/IngredientLinkFields.tsx`. Move into it
  `comboboxInputSx`/`comboboxPaperSx` (with their comment), `unitSelectClasses` and the
  `IngredientValueFields` sub-component (with its comment), none of them exported, and
  `export default IngredientLinkFields`, the ingredient card JSX from `ProductCreateForm.tsx`
  (the `{/* Required ingredient link */}` comment and its card: heading, copy, Autocomplete,
  the existing/new field branches and the match warning), taking
  `IngredientLinkFieldsProps & { heading?: string; description?: string }` (defaults: today's
  `Ingredient Link` and copy). Its imports: `Autocomplete`, `TextField`,
  `ingredientVolumeUnitOptions`/`massUnitsWithoutX` from `@/assets/constants`,
  `inputClasses`/`labelClasses` from `@/components/Pantry/formStyles`, `unitLabel` from
  `@/lib/format`, `IngredientValuesForm` from `@/lib/ingredients`, and `NEW_INGREDIENT`,
  `DENSITY_UNPARSEABLE_HINT`, `ingredientOptionLabel`, `IngredientLinkFieldsProps` from
  `@/hooks/useIngredientLink`. Keep every `id`/`htmlFor` (`ingredient-choice`,
  `ingredient-name`, `ingredient-qualifiers`, the density/unit ids) unchanged; tests query by
  label.
- [x] Rewire `ProductCreateForm.tsx`: `const { fieldsProps, buildLink } = useIngredientLink(ingredients);`,
  render `<IngredientLinkFields {...fieldsProps} />` where the card was (`import
  IngredientLinkFields from './IngredientLinkFields';`), and import `IngredientLink` (for
  `ProductCreatePayload`) and `useIngredientLink` from `@/hooks/useIngredientLink`. In `handleSubmit` delete the `if (densityUnparseable)` check
  and replace the `let ingredientLink` block, at the place the density check sat, with
  `const result = buildLink(); if ('error' in result) { setFormError(result.error); return; }`
  and use `result.link`. The validation order is unchanged (name → container size →
  `buildLink()` [unparseable density → ingredient] → qty). Nothing that only the ingredient
  section uses stays in `ProductCreateForm.tsx` (`noUnusedLocals` is on): after the move it
  imports `useState` only from `react`, `containerUnitOptions` only from
  `@/assets/constants`, no longer imports `Autocomplete`, `TextField`, `IngredientCreate`,
  `IngredientUpdate` or anything from `@/lib/ingredients`, and keeps `inputClasses`,
  `labelClasses`, `unitLabel`, `findSameNamedProducts` and `productLabel`.
- [x] Run `npx vitest run frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx`,
  `npm run typecheck`, `npm run lint` and `npx eslint . --max-warnings 0`: all green with no
  test edits (pure refactor), and the last exits 0 (no new lint warnings).

### 3. "No ingredient" option: create form and save path (TDD) - COMPLETE (2026-12-05)

Make the ingredient optional through an explicit picker option, and skip ingredient
resolution on save when it is chosen.

**To-do:**
- [x] **Red.** In `ScanModal.test.tsx` replace 'rejects a missing ingredient link without
  calling the API' (L1091-1106) with 'rejects a blank new-ingredient name without calling the
  API': Ingredient Name `'   '`, Save, `findByText('Enter an ingredient name, or choose "No ingredient".')`,
  `expectNoCreateCalls()` (it stays in describe 'ProductCreateForm validation', whose
  `openCreateForm`/`expectNoCreateCalls` helpers it uses). Add, under 'ScanModal
  unknown-product create flow', 'saves a product with no ingredient without looking up or
  creating one', which sets its own mocks as the existing create-flow tests do
  (`mockedProducts.getProductByBarcode.mockResolvedValue(null)`,
  `mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: null })`,
  `mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 26, product_id: 9 })`):
  `const props = renderModal()`, fill Product Name only,
  `await chooseIngredient('no ing', 'No ingredient')` (the module-level helper), then
  `expect(screen.queryByLabelText(/Ingredient Name/i)).not.toBeInTheDocument()`,
  `expect(screen.queryByLabelText(/^Density$/i)).not.toBeInTheDocument()` and
  `expect(screen.getByText('This product is saved without an ingredient.')).toBeInTheDocument()`;
  Save, `await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled())`, then
  `expect(props.checkDBForIngredient).not.toHaveBeenCalled()`, `createIngredient` and
  `updateIngredient` not called, and `const created = mockedProducts.createProduct.mock.calls[0][0]`
  with `created.ingredient_id` `toBeUndefined()` and `created.barcode === '036200002506'`.
  Add 'keeps "No ingredient" offered while searching' (type `xyz` in the picker; the
  `No ingredient` option is still listed, like "+ New ingredient").
  Update the existing tests in describe 'ProductCreateForm ingredient search' for the new
  pinned order: in every `optionNames()` `toEqual([...])` insert `'No ingredient'` right
  after `'+ New ingredient'`, in 'lists ingredients alphabetically under a pinned "+ New
  ingredient"' (rename it '… under pinned "+ New ingredient" and "No ingredient"'), both
  expectations of 'filters as you type, case-insensitively, keeping "+ New ingredient"' (the
  `zzz` one becomes `['+ New ingredient', 'No ingredient']`), 'reopens on the full list after
  a pick, with the picked ingredient selected', 'matches a qualifier search, ignoring
  surrounding spaces and case', 'sorts mixed-case ingredient names case-insensitively' and
  'picks an ingredient with the keyboard'. In 'picks an ingredient with the keyboard' add a
  third `fireEvent.keyDown(input, { key: 'ArrowDown' })` and change its comment to say the
  popup highlights "+ New ingredient", so three ArrowDowns walk past "No ingredient" and
  "butter (salted)" to "butter (unsalted)" (its `Mui-focused` and Enter assertions stay).
  Run the file: the new tests and the updated option-list tests fail.
- [x] **Green (form).** In `frontend/hooks/useIngredientLink.ts` add
  `export const NO_INGREDIENT = 'none';` and `export const NO_INGREDIENT_LABEL = 'No ingredient';`;
  pin options as `[NEW_INGREDIENT, NO_INGREDIENT, ...sorted ids]`; `choiceLabel` returns
  `NO_INGREDIENT_LABEL` for `NO_INGREDIENT`, and `filterIngredientOptions` keeps both
  sentinels always; `selectedIngredient` is undefined for both sentinels; the adjust-state
  fallback ignores `NO_INGREDIENT`. `buildLink()` now returns
  `{ link: IngredientLink | null } | { error: string }`: after the unparseable-density check,
  `{ link: null }` for `NO_INGREDIENT`; under `NEW_INGREDIENT` a blank trimmed name returns
  `{ error: 'Enter an ingredient name, or choose "No ingredient".' }` (DD-3). In
  `IngredientLinkFields.tsx` (importing `NO_INGREDIENT` from `@/hooks/useIngredientLink`), when
  `NO_INGREDIENT` is chosen render neither the new-ingredient fields nor
  `IngredientValueFields` (one line of copy instead: `This product is saved without an
  ingredient.`); the default copy becomes `Pick an existing ingredient, create a new one, or
  choose "No ingredient" for non-food items.`; change the JSX comment
  `{/* Required ingredient link */}` to `{/* Ingredient link (optional) */}`.
- [x] **Green (payload + save).** In `ProductCreateForm.tsx` change
  `ProductCreatePayload.ingredient` to `IngredientLink | null` and update the header comment
  ("a required ingredient link" → "an optional ingredient link"). In `_ScanModal.tsx` add a
  module-level `type SaveProgress = { failedStep: string; savedNote: string | null }` and a
  module-level ``const withSavedNote = (progress: SaveProgress, message: string): string =>
  progress.savedNote ? `${message} ${progress.savedNote}` : message;`` (replacing the
  closure), and extract the ingredient resolution (the `if (payload.ingredient.kind ===
  'existing') … else …` block) into a component-scope
  `const resolveIngredient = async (link: IngredientLink | null, progress: SaveProgress): Promise<number | null>`:
  `null` link → return `null` without any call; otherwise today's existing/new branches,
  writing `progress.failedStep`/`progress.savedNote` where the locals were written and
  updating `ingredients` state as today. `createProductAndInstance` builds
  `const progress: SaveProgress = { failedStep: 'Could not save product', savedNote: null }`
  and drops the `failedStep`/`savedNote` locals entirely: every write and read becomes
  `progress.failedStep`/`progress.savedNote`, including `progress.failedStep = 'Could not
  create product'` before `createProduct`, the 409 recovery's `'Could not load the existing
  product'` and its reset to `'Could not create product'`, and all three `withSavedNote`
  calls, which become `withSavedNote(progress, …)`: the 409 recovery's `'This barcode was
  just added elsewhere — showing the existing product.'`, the pantry-item failure's
  `` `Could not add to pantry: …` `` and the outer catch, whose message becomes
  `` `${progress.failedStep}: …` ``. It calls
  `const ingredientId = await resolveIngredient(payload.ingredient, progress)` and sends
  `...(ingredientId !== null && { ingredient_id: ingredientId })` in the `createProduct`
  body. Import `IngredientLink` from `@/hooks/useIngredientLink`. Update the header comment
  ("product with its required ingredient link") and the `createProductAndInstance` comment
  to say the ingredient is optional.
- [x] Update the `ProductBase` comment in `frontend/types/MealPlanTypes.ts` to drop
  "The ProductCreateForm still requires one today; that changes in F20." and say the create
  form offers "No ingredient".
- [x] Run `npx vitest run frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx`
  (all green, including every pre-existing create-flow test and the updated option-list
  tests), `npm run typecheck`, `npm run lint`, `npx eslint . --max-warnings 0`.

### 4. Store select in the create form (TDD) - COMPLETE (2026-12-05)

Load stores with the other reference data and send the chosen `store_id`.

**To-do:**
- [x] **Red.** In `ScanModal.test.tsx` add `vi.mock('@/api/storesAPI', () => ({ storesAPI: { getStores: vi.fn() } }));`,
  `import { storesAPI } from '@/api/storesAPI';`, `const mockedStores = vi.mocked(storesAPI);`,
  and in the global `beforeEach` `mockedStores.getStores.mockResolvedValue([])`. Each new
  store test below sets its own create mocks, as the existing create-flow tests do:
  `mockedProducts.getProductByBarcode.mockResolvedValue(null)`,
  `mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'spaghetti sauce' })`,
  `mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9 })` and
  `mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 27, product_id: 9 })`
  (`vi.clearAllMocks()` keeps implementations, so relying on an earlier test's values would
  break the test when run alone). All three store tests fill the form with
  `fillNewProduct('Spaghetti Sauce')`, which also types Ingredient Name `spaghetti sauce`;
  `renderModal()`'s `checkDBForIngredient` resolves `0`, so each save creates that
  ingredient and reads `createIngredient`'s `id`. Add
  'sends the chosen store with the new product': `getStores` resolves
  `[{ id: 4, name: 'Trader Joe’s', color: '#b91c1c' }, { id: 3, name: 'Costco', color: '#2e7d32' }]`;
  unknown barcode; `fillNewProduct('Spaghetti Sauce')`; assert the `Store` select's options
  read `No store`, `Costco`, `Trader Joe’s` in that order;
  `fireEvent.change(screen.getByLabelText(/^Store$/i), { target: { value: '3' } })`; Save;
  `expect(mockedProducts.createProduct).toHaveBeenCalledWith(expect.objectContaining({ store_id: 3 }))`.
  Add 'omits store_id when no store is chosen' (`mock.calls[0][0].store_id` undefined). Add
  'surfaces a non-blocking notice when the stores fetch rejects' mirroring L1347-1362:
  `getStores.mockRejectedValue(new Error('stores down'))`, expect
  `findByText(/Failed to load stores — pickers may be empty/i)` and
  `console.error('Failed to load stores:', 'stores down')` (match the existing spy pattern
  there), and the form still saves with no store.
- [x] In `frontend/components/Pantry/__tests__/Pantry.test.tsx` add
  `vi.mock('@/api/storesAPI', () => ({ storesAPI: { getStores: vi.fn() } }))`, plus
  `import { storesAPI } from '@/api/storesAPI';` beside the other API imports,
  `const mockedStores = vi.mocked(storesAPI);` beside the other `mocked*` constants, and, in
  its top-level `beforeEach`, `mockedStores.getStores.mockResolvedValue([])`, so opening
  ScanModal never hits a real fetch.
- [x] **Green.** In `_ScanModal.tsx` import `storesAPI` from `@/api/storesAPI` and `Store` from
  `@/types/MealPlanTypes`; add `const [stores, setStores] = useState<Store[]>([]);`; add
  `storesAPI.getStores()` as the 4th `Promise.allSettled` entry (L111-168), handled like rooms:
  fulfilled → `setStores([...value].sort((first, second) => first.name.localeCompare(second.name)))`,
  rejected → `console.error('Failed to load stores:', <same reason formatting as rooms>)` and
  `failed.push('stores')`. Pass `stores={stores}` to `<ProductCreateForm>`.
- [x] In `ProductCreateForm.tsx` add the prop `stores?: Store[]` (optional, default `[]`, so the
  direct-render `formProps` at test L622 keep compiling) and add `Store` to its
  `@/types/MealPlanTypes` import, add `store_id: number | null` to
  `ProductCreatePayload`, state `const [storeId, setStoreId] = useState<string>('');`, and in the
  New Product card (after the Container Size/Unit row, L437-471) a
  `<label htmlFor="product-store" className={labelClasses}>Store</label>` +
  `<select id="product-store" className="w-40 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white" value={storeId} onChange={event => setStoreId(event.target.value)}>`
  with `<option value="">No store</option>` then one `<option key={store.id} value={store.id}>{store.name}</option>`
  per store (DD-4). In `onSubmit` add `store_id: storeId === '' ? null : Number(storeId)`.
- [x] In `createProductAndInstance` add `...(payload.store_id !== null && { store_id: payload.store_id })`
  to the `createProduct` body.
- [x] Run `npx vitest run frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx frontend/components/Pantry/__tests__/Pantry.test.tsx`
  (green, including the rooms-notice test at L1347-1362, whose message must still read
  `Failed to load rooms — …` because stores resolve), `npm run typecheck`, `npm run lint`,
  `npx eslint . --max-warnings 0`.

### 5. "Edit product" control for an existing Product (TDD) - COMPLETE (2026-12-05)

From the "In Pantry" view, edit the Product's store and ingredient, saved with one PUT after
any ingredient write (DD-1, DD-6, DD-7, DD-8, DD-10, DD-11, DD-13 to DD-23, DD-25, DD-27,
DD-28).

**To-do:**
- [x] **Red.** In `ScanModal.test.tsx` extend the productsAPI mock factory with
  `updateProduct: vi.fn()` and add `Store` to the `@/types/MealPlanTypes` import. Add
  `describe('ScanModal edit product', …)` with describe-local constants (leave the shared
  `ragu` fixture, whose `ingredient_id` is 7, unchanged):
  `const raguEdit: Product = { ...ragu, ingredient_id: 5, store_id: null }`,
  `const sauce: Ingredient = { id: 5, name: 'sauce' }` and
  `const costco: Store = { id: 3, name: 'Costco', color: '#2e7d32' }`. Its `beforeEach` sets
  `mockedProducts.getProductByBarcode.mockResolvedValue(raguEdit)`,
  `mockedPantry.getPantryItems.mockResolvedValue([{ ...raguInstance, product: raguEdit }])`,
  `mockedIngredients.getIngredients.mockResolvedValue([sauce])`,
  `mockedStores.getStores.mockResolvedValue([costco])` and
  `mockedProducts.updateProduct.mockImplementation(async (id, body) => ({ ...raguEdit, ...body, id }))`,
  so each PUT resolves to the product with the sent fields applied. A describe-local
  `openEditForm()` renders the modal (`const props = renderModal()`), awaits the
  `Edit product` button with `await screen.findByRole('button', { name: 'Edit product' })`
  (it renders only once the reference data has settled, DD-17/DD-23), clicks it, awaits
  `findByRole('heading', { name: 'Edit Product' })` and returns `props`. The Store select is `screen.getByLabelText(/^Store$/i)`.
  - 'opens with the product's current store and ingredient': `openEditForm()`; the `Store`
    select value is `''`; the Ingredient combobox (`getByLabelText(/^Ingredient$/i)`) has
    value `sauce`.
  - 'saves a store change with one PUT': choose store `3`, Save →
    `expect(mockedProducts.updateProduct).toHaveBeenCalledWith(raguEdit.id, { ingredient_id: 5, store_id: 3, storeOrder: null })`
    (DD-11); the edit form closes and the instance list shows again;
    `expect(await screen.findByText('Costco · sauce')).toBeInTheDocument()` (DD-13);
    `expect(props.refreshPantry).toHaveBeenCalled()` (DD-14); then click Edit product again
    and assert the `Store` select value is `'3'` (DD-16 (b): the PUT response reached state).
  - 'opens on the stored store and keeps it on an ingredient-only save' (DD-16 (a)): in the
    test, `mockedProducts.getProductByBarcode.mockResolvedValue({ ...raguEdit, store_id: 3 })`;
    `openEditForm()`; the `Store` select value is `'3'`;
    `await chooseIngredient('no ing', 'No ingredient')`; Save →
    `toHaveBeenCalledWith(raguEdit.id, { ingredient_id: null, store_id: 3 })` (no
    `storeOrder` key: the store did not change, and a sent `storeOrder: null` would fail this
    equality).
  - 'clears the ingredient with "No ingredient"': choose `No ingredient`, Save → PUT
    `(raguEdit.id, { ingredient_id: null, store_id: null })`.
  - 'creates a new ingredient inline, then PUTs its id':
    `mockedIngredients.createIngredient.mockResolvedValue({ id: 12, name: 'marinara' })`;
    `await chooseIngredient('new', '+ New ingredient')`, type Ingredient Name `marinara`,
    Save →
    `expect(props.checkDBForIngredient).toHaveBeenCalledWith(expect.objectContaining({ name: 'marinara' }))`
    and
    `expect(mockedIngredients.createIngredient).toHaveBeenCalledWith(expect.objectContaining({ name: 'marinara' }))`
    (`renderModal()`'s `checkDBForIngredient` resolves `0`, so the ingredient is created), then PUT
    `(raguEdit.id, { ingredient_id: 12, store_id: null })`, with
    `mockedIngredients.createIngredient.mock.invocationCallOrder[0]` less than
    `mockedProducts.updateProduct.mock.invocationCallOrder[0]`.
  - 'rejects an unparseable density without any write' (DD-10): `openEditForm()` (sauce is
    selected, so its Density input shows), `inputDensity('', { badInput: true })`, Save →
    `findByText('Ingredient density must be a number.')`; neither
    `mockedIngredients.updateIngredient` nor `mockedProducts.updateProduct` called.
  - 'keeps the form open with an error when the PUT fails' (U7): choose store `3`;
    `mockedProducts.updateProduct.mockRejectedValue(new APIError('Referenced ingredient or store does not exist.', 409))`;
    Save → `findByText(/Could not update product: Referenced ingredient or store does not exist/i)`,
    the `Edit Product` heading still shown, the `Store` select still `'3'`.
  - 'locks Save, Cancel and close while saving' (U6): capture the resolver
    (`let resolvePut: (product: Product) => void = () => {};`
    `mockedProducts.updateProduct.mockReturnValueOnce(new Promise(resolve => { resolvePut = resolve; }))`);
    choose store `3`, Save; the edit form's Save reads `Saving…` and is disabled, Cancel and
    the modal's `Close scanner` button are disabled; then settle it with
    `await act(async () => { resolvePut({ ...raguEdit, store_id: 3 }); })`, as the
    'shows "Saving…" on a disabled Save while saving, and re-enables Save after a failure'
    test does.
  - 'Cancel returns to the instance list without a PUT' (DD-20): `openEditForm()`, click
    Cancel → the `Edit Product` heading is gone, the `Edit product` button shows again and
    `mockedProducts.updateProduct` was not called. Then a prior failed save:
    `mockedProducts.updateProduct.mockRejectedValueOnce(new APIError('Referenced ingredient or store does not exist.', 409))`,
    click Edit product, choose store `3`, Save →
    `findByText(/Could not update product: Referenced ingredient or store does not exist/i)`;
    click Cancel → `expect(screen.queryByText(/Could not update product/i)).not.toBeInTheDocument()`
    and `mockedProducts.updateProduct` was called once (the failed save only).
  - 'sets a store on an ingredient-less product' (DD-21): in the test,
    `mockedProducts.getProductByBarcode.mockResolvedValue({ ...raguEdit, ingredient_id: null })`
    and
    `mockedPantry.getPantryItems.mockResolvedValue([{ ...raguInstance, product: { ...raguEdit, ingredient_id: null } }])`;
    `renderModal()` (not `openEditForm()`: the edit form replaces the In Pantry line, so
    assert the line first),
    `expect(await screen.findByText('No store · No ingredient')).toBeInTheDocument()`
    (DD-13), then click the awaited `Edit product` button and await the `Edit Product`
    heading; the Ingredient combobox
    (`getByLabelText(/^Ingredient$/i)`) has value `No ingredient` and
    `screen.queryByLabelText(/Ingredient Name/i)` is null; choose store `3`; Save →
    `toHaveBeenCalledWith(raguEdit.id, { ingredient_id: null, store_id: 3, storeOrder: null })`
    (a store change, DD-11); then
    `expect(await screen.findByText('Costco · No ingredient')).toBeInTheDocument()`.
  - 'names the PUT as the failed step after an inline ingredient create' (DD-22):
    `mockedIngredients.createIngredient.mockResolvedValue({ id: 12, name: 'marinara' })`,
    `mockedProducts.updateProduct.mockRejectedValue(new APIError('Referenced ingredient or store does not exist.', 409))`;
    `openEditForm()`, `await chooseIngredient('new', '+ New ingredient')`, type Ingredient
    Name `marinara`, Save →
    `await screen.findByText('Could not update product: Referenced ingredient or store does not exist. Ingredient was created.')`
    (the `withSavedNote` join: message, one space, `resolveIngredient`'s savedNote
    `Ingredient was created.`), the `Edit Product` heading still shown.
  - 'shows Edit product only once the reference data loads' (DD-17/DD-23): in the test,
    capture a resolver (`let resolveIngredients: (list: Ingredient[]) => void = () => {};`)
    for `mockedIngredients.getIngredients.mockReturnValueOnce(new Promise(resolve => { resolveIngredients = resolve; }))`;
    `renderModal()`; `await screen.findByRole('heading', { name: 'In Pantry' })`, then
    `expect(screen.queryByRole('button', { name: 'Edit product' })).toBeNull()`; after
    `await act(async () => { resolveIngredients([sauce]); })`,
    `await screen.findByRole('button', { name: 'Edit product' })` finds it.
  - 'keeps the edit when the product is picked again in manual mode' (DD-28; in manual mode
    `pickProduct` takes the product from the picker's `products` list, so this pins
    `saveProductEdit`'s `setProducts` update): in the test, `scanState.detected = null`
    and `mockedProducts.getProducts.mockResolvedValue([raguEdit])` (the describe's
    `getPantryItems` default serves the pick); `renderModal('manual')`; click
    `await screen.findByRole('button', { name: /Old World Style/ })`; click the awaited
    `Edit product` button; `fireEvent.change(screen.getByLabelText(/^Store$/i), { target: { value: '3' } })`;
    Save; `await screen.findByText('Costco · sauce')`; click
    `screen.getByRole('button', { name: /Choose another/i })`; click
    `await screen.findByRole('button', { name: /Old World Style/ })` again; then
    `expect(await screen.findByText('Costco · sauce')).toBeInTheDocument()` (a stale list
    would show `No store · sauce`).
  - Extend the existing 'surfaces the error when a quantity commit fails' (DD-27): after its
    `expect(await screen.findByText('update failed')).toBeInTheDocument();` add
    `fireEvent.click(await screen.findByRole('button', { name: 'Edit product' }));`,
    `await screen.findByRole('heading', { name: 'Edit Product' });` and
    `expect(screen.queryByText('update failed')).not.toBeInTheDocument();`. No extra mocks:
    the global `beforeEach` resolves stores to `[]` after Step 4, and ragu's ingredient id 7
    (not in `[]`) falls back to + New ingredient in the form.
  Run the file: the new tests fail.
- [x] **Green.** Create `frontend/components/Pantry/ScanModal/ProductEditForm.tsx` (default
  export the component; the payload interface is a type export, which the react-refresh rule
  allows) with props
  `{ product: Product; ingredients: Ingredient[]; stores: Store[]; saving: boolean; onSubmit: (payload: ProductEditPayload) => void; onCancel: () => void }`
  and `export interface ProductEditPayload { ingredient: IngredientLink | null; store_id: number | null }`.
  It imports `useIngredientLink`, `NO_INGREDIENT` and `IngredientLink` from
  `@/hooks/useIngredientLink` and `IngredientLinkFields` from `./IngredientLinkFields`, plus
  `useState` from `react`, `Ingredient`/`Product`/`Store` from `@/types/MealPlanTypes`,
  `labelClasses` from `@/components/Pantry/formStyles` and `productLabel` from
  `@/lib/products`, and calls `useIngredientLink(ingredients, product.ingredient_id == null ? NO_INGREDIENT : String(product.ingredient_id))`.
  If `product.ingredient_id` is set but not in `ingredients`, the hook's fallback applies
  (the choice falls back to `NEW_INGREDIENT`); with DD-17's gate (the button is hidden until the fetch settles) this only happens when the
  ingredient list failed to load, which `refDataWarning` already reports, and the blank-name
  error then asks the user to re-pick. Store state starts at
  `product.store_id == null ? '' : String(product.store_id)`. Likewise, if the stores fetch
  failed, a stored `store_id` has no matching option, so the Store select shows `No store`
  while an unchanged save keeps the stored `store_id` (the PUT sends the state, not the
  select's display); `refDataWarning` reports the failure (DD-19: an unknown store shows
  `No store`, never a separate "Unknown store" option). Render a
  `<form noValidate onSubmit={…}>` with a card titled with the product's `productLabel`,
  the same Store select markup as Step 4 but `id="edit-product-store"` and label `Store`,
  `<IngredientLinkFields {...fieldsProps} />`, a `formError` line like the create form's
  (`text-red-500 text-sm mb-4`), and Save (`type="submit"`, disabled and reading `Saving…`
  while `saving`) and Cancel (`type="button"`, disabled while `saving`) buttons styled like
  the create form's. Submit: `event.preventDefault()`, `const result = buildLink()`; on
  error `setFormError(result.error)`; else `setFormError(null)` (DD-15) and
  `onSubmit({ ingredient: result.link, store_id: storeId === '' ? null : Number(storeId) })`.
- [x] In `_ScanModal.tsx` import `ProductEditForm, { ProductEditPayload }` from
  `./ProductEditForm`, `ingredientOptionLabel` from `@/hooks/useIngredientLink` and add
  `Pencil` to the `lucide-react` import; add `const [editingProduct, setEditingProduct] = useState<boolean>(false);`,
  reset to `false` in `startOver`, `startNewProduct` and `pickProduct` (before
  `setProduct(picked)`); the detection effect and `createProductAndInstance` cannot run while
  editing (the camera is stopped and the create form is hidden). Add
  `const [refDataSettled, setRefDataSettled] = useState<boolean>(false);`, set to `true` in
  the reference-data `Promise.allSettled` `.then` after its `if (cancelled) return;` (DD-17).
  Add `const saveProductEdit = async (payload: ProductEditPayload)`: guard
  `if (!product) return;`, `setSaving(true)`, `setApiError(null)`,
  `const progress: SaveProgress = { failedStep: 'Could not update product', savedNote: null }`;
  in a `try`: `const ingredientId = await resolveIngredient(payload.ingredient, progress)`,
  then `progress.failedStep = 'Could not update product'`,
  `const storeChanged = payload.store_id !== (product.store_id ?? null);` (the frontend type
  allows `store_id` to be absent),
  `const updated = await productsAPI.updateProduct(product.id, { ingredient_id: ingredientId, store_id: payload.store_id, ...(storeChanged && { storeOrder: null }) })`
  (explicit nulls clear; `ProductUpdate` allows them; DD-11), `setProduct(updated)`,
  `setProducts(previous => previous.map(item => item.id === updated.id ? updated : item))`,
  `refreshPantry()` (DD-14), `setEditingProduct(false)`; `catch (err)` →
  ``setApiError(withSavedNote(progress, `${progress.failedStep}: ${asSentence(errorReason(err))}`))``
  (the module-level helper from Step 3, as `createProductAndInstance`'s outer catch uses it);
  `finally` `setSaving(false)`.
- [x] In the render's `lookupState === 'done' && product` branch: when `editingProduct`,
  render `<ProductEditForm product={product} ingredients={ingredients} stores={stores} saving={saving} onSubmit={payload => void saveProductEdit(payload)} onCancel={() => { setEditingProduct(false); setApiError(null); }} />`
  (Cancel also clears a failed save's error, DD-20)
  instead of the instance list and its button row (no start-over or Edit product button
  while editing). Otherwise, once `refDataSettled`, render a secondary line above
  `<InstanceList …/>` (DD-13; U15: secondary text truncates),
  `<p className="text-sm text-gray-400 mb-2 truncate">` reading
  `<store> · <ingredient>`: the store's `name` from `stores`, `No store` when
  `product.store_id` is null or absent or its id is not in `stores` (DD-19), and
  the ingredient's `ingredientOptionLabel` (imported from `@/hooks/useIngredientLink`) from
  `ingredients`, `No ingredient` when `product.ingredient_id` is null or absent or its id is
  not in `ingredients` (DD-25, the DD-19 rule for the ingredient half). Keep
  `<InstanceList …/>` and,
  only once `refDataSettled` (DD-17/DD-23, U8: hidden, not disabled, before then), add an
  `Edit product` button (`lucide-react` `Pencil` icon, gray secondary style like the saved
  view's Done button, `disabled={saving}`,
  `onClick={() => { setEditingProduct(true); setApiError(null); }}` so an earlier message
  never reads as an edit failure, DD-27) beside the start-over button. Extend the `title`
  chain so `editingProduct` shows `Edit Product`. The
  header close button is already `disabled={saving}` (U6).
- [x] Run `npx vitest run frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx`,
  `npm run typecheck`, `npm run lint`, `npx eslint . --max-warnings 0`: all green.

### 6. Fold in the #52 Store manager push-review minors (TDD) - COMPLETE (2026-12-05)

Per DD-26, close the #52 push-review minors that META-PLAN's Deferred follow-ups item "Open
push-review minors from #52" addresses to F20 (source:
`plans/store-manager/reviews/push-review-feature-store-manager.md`), except the optional
`is_fk_violation()` discrimination in `backend/routers/stores.py`, which stays deferred.
None of these tests exist yet (checked at planning, 2026-12-05):
`grep -n "key: 'Enter'\|data-testid\|race\|unchanged_name\|Save store')).toBeDisabled" frontend/components/Utils/__tests__/StoreManager.test.tsx frontend/components/Utils/__tests__/Utils.test.tsx backend/tests/test_stores_router.py`
prints nothing (exit 1), and `Utils.test.tsx` mocks StoreManager to `null`. A planning note,
not a gate: once Red lands, the same grep matches.

**To-do:**
- [x] **Red.** In `frontend/components/Utils/__tests__/StoreManager.test.tsx`, add to
  describe 'StoreManager' (the file's top-level `beforeEach` serves Costco and Aldi; `renderManager()` awaits
  `Costco`):
  - 'clears an earlier error when an edit starts':
    `mockedStores.createStore.mockRejectedValue(new APIError('Store already exists.', 409))`;
    `await renderManager()`; change `New store name` to `Costco`, click the `Add Store`
    button; `expect(await screen.findByText('Store already exists.')).toBeInTheDocument()`;
    `fireEvent.click(screen.getByLabelText('Edit Aldi'))`;
    `expect(screen.queryByText('Store already exists.')).not.toBeInTheDocument()`.
  - 'clears an earlier error when a delete starts': the same failed create, then
    `fireEvent.click(screen.getByLabelText('Delete Aldi'))`;
    `expect(screen.getByText('Delete "Aldi"?')).toBeInTheDocument()` and
    `expect(screen.queryByText('Store already exists.')).not.toBeInTheDocument()`.
  - 'hides the empty state and the count after a failed load':
    `const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})`,
    `mockedStores.getStores.mockRejectedValue(new Error('boom'))`, `render(<StoreManager />)`;
    `expect(await screen.findByText('Failed to load stores')).toBeInTheDocument()`;
    `expect(screen.queryByText('No stores yet. Add one above.')).not.toBeInTheDocument()`;
    `expect(screen.queryByText('0 stores')).not.toBeInTheDocument()`; `consoleError.mockRestore()`.
  - 'adds a store when Enter is pressed in the name field' (characterization; passes today):
    `mockedStores.createStore.mockResolvedValue({ id: 3, name: 'Albertsons', color: '#2e7d32' })`;
    `await renderManager()`; `const nameInput = screen.getByLabelText('New store name')`;
    change it to `Albertsons`; `fireEvent.keyDown(nameInput, { key: 'Enter' })`;
    `await waitFor(() => expect(mockedStores.createStore).toHaveBeenCalledWith({ name: 'Albertsons', color: '#2e7d32' }))`;
    `expect(await screen.findByText('Albertsons')).toBeInTheDocument()`;
    `expect(nameInput).toHaveValue('')`.
  - 'disables Save store while the edit name is blank' (characterization; passes today):
    `await renderManager()`; `fireEvent.click(screen.getByLabelText('Edit Costco'))`; change
    `Store name` to `'   '`; `expect(screen.getByLabelText('Save store')).toBeDisabled()`.
- [x] In `frontend/components/Utils/__tests__/Utils.test.tsx` change the StoreManager mock to
  `default: () => <div data-testid="store-manager" />` (its comment adds that the marker lets
  a test assert the mount), import `screen` beside `render` from `@testing-library/react`,
  and add `describe('Utils sections', …)` with 'mounts the store manager':
  `render(utilsElement({ fetchUsers, fetchRecipeKinds }))`;
  `expect(screen.getByTestId('store-manager')).toBeInTheDocument()`.
- [x] In `backend/tests/test_stores_router.py` add `from sqlalchemy.exc import IntegrityError`
  and `from sqlmodel import Session` below `import pytest` (one import group, as
  `tests/test_grocery_items_router.py` has), and two characterization tests (they pass on
  first run):
  - `test_put_store_unchanged_name_returns_200(client)`: POST `COSTCO`, then
    `PUT /store/1` `{"name": "Costco", "color": "#123456"}` → 200 and
    `response.json() == {"id": 1, "name": "Costco", "color": "#123456"}`.
  - `test_delete_store_commit_race_returns_409(client, session: Session, monkeypatch)`: POST
    `COSTCO`; keep `original_commit = session.commit` and a `commit_calls` counter;
    `monkeypatch.setattr(session, "commit", commit_raising_once)`, where the first call raises
    `IntegrityError("DELETE FROM store", {}, Exception("FOREIGN KEY constraint failed"))` and
    later calls run `original_commit()`; `client.delete("/store/1")` → 409 with
    `{"detail": "Store is referenced by another resource."}`, and
    `assert not session.deleted` (the router's `session.rollback()` discarded the pending
    delete; without it this fails, while the GET below still passes from the identity map),
    and `client.get("/store/1").status_code == 200`.
- [x] Run `npx vitest run frontend/components/Utils`: the three Red tests fail, everything
  else passes.
- [x] **Green.** In `frontend/components/Utils/StoreManager.tsx`: add `setError(null);` to
  `handleEditStart` and to `handleDeleteRequest`; add
  `const [loadFailed, setLoadFailed] = useState<boolean>(false);` and
  `setLoadFailed(true);` in the load's `catch` after `setError('Failed to load stores')`;
  render the count `<span>` only when `!loadFailed` (`{!loadFailed && (<span …>…</span>)}`)
  and change the empty branch to
  `!loadFailed && <p className="text-gray-400 mt-3">No stores yet. Add one above.</p>`.
  Trim the header comment to the why only, cutting the "create (name + color), inline edit,
  and delete-with-confirm" list the code already shows:
  `// Stores section for the Utilities tab, styled like RoomManager. A refused` /
  `// delete (409: Products still use the store) shows the backend's detail as-is.`
- [x] Run `npx vitest run frontend/components/Utils`,
  `cd backend && .venv/bin/pytest tests/test_stores_router.py`, `npm run typecheck`,
  `npm run lint` and `npx eslint . --max-warnings 0`: all green, and the last exits 0.

### 7. Record the sizing and scope change in META-PLAN - COMPLETE (2026-12-05)

The per-feature contract re-scores Sizing at planning, and the owner widened F20 with an
edit surface and the #52 Store manager minors (DD-26); the next sessions read META-PLAN, not
this plan.

**To-do:**
- [x] In `plans/META-PLAN.md` § F20 (`## F20 — Product form: no ingredient + store picker`),
  replace the Sizing line directly below its **Dependencies.** paragraph (anchor the edit on
  that paragraph's last line, `` create form's container-unit and Per Unit selects already
  offer only measures and `x`). ``; the same Sizing text appears in other sections, so an
  unanchored replace hits the wrong one), `**Sizing.** unscored (intake estimate M); split check pending.`,
  with `**Sizing.** 4/14 (surfaces 1 — frontend create form, new edit control and Store manager fixes, backend tests only; coupling 1 — reads the F18/F19 contracts; capabilities 2 — ingredient-less products and store assignment on create and edit) → **M**; split check pass.`
  (Re-scored with the #52 minors: they stay in the same two layers and add no capability, so
  the score is unchanged at 4/14.) Keep the Effort `M` in the section title and Backlog row
  (unchanged).
- [x] In the same section add to *Expected end state*: `- The scan modal's "In Pantry" view shows the product's store and ingredient and offers "Edit product", which sets an existing Product's store and ingredient (existing, new inline or none) with one PUT /product/{id}; a store change also resets storeOrder to null.`
  and `- The Utilities tab's StoreManager clears a stale error when an edit or delete starts, and after a failed load shows neither the empty state nor the store count.`,
  and mark open risk (b) `**Resolved at planning (2026-12-05):** F20 adds a minimal edit control (DD-1 of plans/product-form-store/product-form-store.md).`
- [x] In the same section, after open risk (b) (its last line reads
  `becomes a deferred follow-up is a planning decision.`, then the resolution note above),
  add: `(c) **Deferred follow-ups addressed to F20 (2026-12-05):** the #52 Store manager push-review minors are folded into F20 (DD-26 and Step 6 of plans/product-form-store/product-form-store.md) except the optional is_fk_violation() discrimination in routers/stores.py, which stays in Deferred follow-ups. The Store/storeOrder invariants item stays deferred, except that F20's edit PUT resets storeOrder to null on a store change (DD-11).`
- [x] In the same section, in *Expected end state* replace `skips ingredient resolve/create
  when the ingredient is blank` (the text wraps after `when the`) with `skips ingredient
  resolve/create when "No ingredient" is chosen (a blank name under "+ New ingredient" blocks
  the save)`, and replace the *Test-suite deltas* sentence (`` `ScanModal.test.tsx` cases for
  a blank ingredient and a chosen store. ``, which wraps after `a chosen`) with: `` `ScanModal.test.tsx` cases for "No
  ingredient", a blank new-ingredient name, the store select and the Edit product control;
  `Pantry.test.tsx` mocks `storesAPI`; backend tests for an ingredient-less Product with a
  store in `test_pantry_router.py` and `test_products_router.py`; `StoreManager.test.tsx`
  cases for the stale-error clears, the failed-load empty state, Enter-to-submit and a
  blank-name Save; `Utils.test.tsx` asserts Utils mounts StoreManager; `test_stores_router.py`
  tests the delete race backstop and a PUT resending the unchanged name. ``
- [x] In `## Deferred follow-ups (confirmed, unscheduled, no F-ID yet)`, replace the whole
  bullet that starts `- **Open push-review minors from #52**` and ends
  `which touches the store UI's consumer. S.` (each anchor occurs once in META-PLAN; the
  bullet spans six lines) with:
  `- **Open push-review minor from #52** *(`plans/store-manager/reviews/push-review-feature-store-manager.md`; F20 folded in the rest)*: optionally use the is_fk_violation() discrimination on the IntegrityError catches in routers/stores.py, as routers/products.py does (only UNIQUE(name) is reachable today). Promote through /new-feature. S.`
  Leave the **Store/storeOrder invariants for F20** bullet as it is (F20's section records
  its outcome).
- [x] Check `git diff -- plans/META-PLAN.md` shows only the F20 section edits and the one
  Deferred follow-ups bullet.
  - ✅ Also recorded the owner-accepted store-deleted-before-Save race (dd-261205-029) as F20 open risk (d), one sentence.

### 8. Verify All Tests Pass

Run the full test suites to confirm nothing is broken.

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all tests pass (five expected skips in
  `tests/test_deferred_features.py`).
  - ✅ 717 passed, 5 skipped (all in `tests/test_deferred_features.py`), 0 failed (2026-12-05)
- [x] Run `npm run test` and confirm all vitest tests pass.
  - ✅ 35/35 files, 416/416 tests passed
- [x] Run `npm run typecheck` and `npm run lint` at zero errors, and
  `npx eslint . --max-warnings 0` exits 0.
  - ✅ typecheck 0 errors; lint 0 errors/0 warnings; `--max-warnings 0` exit 0
- [x] Investigate and fix any failures before marking the plan finished.
  - ✅ No failures to fix
- [x] Confirm META-PLAN § F20's Expected end state (updated in Step 7) covers each behavior in
  Manual checks below; /run-feature builds the owner's merge-gate brief from it.
  - ✅ Create, Edit and Stores map to its bullets (ingredient-optional create + store select fed
    by `storesAPI`; pantry list shows ingredient-less rows; In Pantry store/ingredient + Edit
    product PUT with storeOrder reset). Repeats checks unchanged Baseline scan behavior.

## Manual checks (for the owner)
These run against the live household database (`backend/M4I.db`; DD-9), so every row they
write must be genuine, and they start with a backup.
- **Backup first.** Take the README "Backups" online backup (SQLite's online backup, not
  `cp`; the `sqlite3` CLI is not installed, so use the backend venv's Python), from the repo
  root:
  `backend/.venv/bin/python -c "import sqlite3; src = sqlite3.connect('backend/M4I.db'); dst = sqlite3.connect('backend/M4I.db.bak'); src.backup(dst); dst.close(); src.close()"`,
  then confirm the `.bak` lists the expected tables:
  `backend/.venv/bin/python -c "import sqlite3; print(sqlite3.connect('file:backend/M4I.db.bak?mode=ro', uri=True).execute(\"SELECT name FROM sqlite_master WHERE type='table'\").fetchall())"`
  (it should include `ingredient`, `pantryitem`, `product`, `store`).
- **Stores** (DD-24). The live store table is empty, so the Store select would offer only
  `No store`. In `npm run dev:all`, open the **Utilities** tab and, in its **Stores** section,
  type each real store you shop at in "New store name…", pick its colour and press
  **Add Store**. Each one writes one kept Store row (the name and colour you entered); a
  store no product uses can be deleted there again. Create and Edit below then pick one of
  them.
- **Create.** Use a real non-food item you own (e.g. paper towels) and a real store. Scan its
  barcode (`npm run dev:all:lan` on a phone, README "Mobile dev (LAN + HTTPS)"), or use
  `npm run dev:all` → Pantry → Add Item → New product (manual mode saves no barcode). Pick
  "No ingredient" and the store, enter the quantity and room, save. This writes one Product
  (the name/brand/barcode you entered, `ingredient_id` null, `store_id` the picked store) and
  one PantryItem (the quantity and room you entered, `lastStocked` today). The row appears in
  the pantry list, and `http://localhost:8000/product/<id>` shows `ingredient_id: null` and
  the store id.
- **Edit.** Open that product again (scan its barcode, or Add Item and pick it from the list):
  the In Pantry view shows `<store> · No ingredient`; "Edit product" opens with its store.
  Change the store (to a second real store you added, or to "No store": either is a store
  change), and leave the ingredient on "No ingredient" or switch it to an existing,
  correct ingredient (don't create a throwaway one: an ingredient created inline is a real
  Ingredient row that stays), and leave its density and units as shown (changing them
  updates that shared Ingredient row); save. This updates that Product's `store_id` (and
  resets its `storeOrder` to null) and, if you changed it, its `ingredient_id`; the In Pantry
  view shows the new store, and `http://localhost:8000/product/<id>` (a read-only GET) shows
  the new `store_id`, `storeOrder: null` and the intended `ingredient_id`.
- **Repeats.** Scanning or picking the product again finds the existing Product and writes
  nothing new unless you press "Add another" (which adds another PantryItem). In manual mode,
  pick it from the list; "New product" again would create a second Product.

## Status
finished: true
