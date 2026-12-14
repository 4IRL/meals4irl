> **STATUS: Merged** `22074b6` (#67). Frozen — historical record, do not edit.
> **Outcome:** Shipped F32: the pantry row's Edit modal also edits the Product's store and ingredient, with one Save (pantry PUT, then `saveProductLinks`), through the shared `useProductEditFields`, `ProductEditFields` and `lib/productSave.ts`.

# Pantry row product edit (F32)

## Summary
The pantry row's pencil opens `EditPantryItemModal`, which today edits only the stock fields (qty,
room, stocked-on, expiry) through `PUT /pantry_item/{id}`. F32 adds the row's Product store and
ingredient to that modal. They save through the same `[ingredient step →] PUT /product/{id}` chain
as F20's "Edit product" in the scan modal (a store change sends `storeOrder: null`). The shared
fields and save chain are extracted from `ProductEditForm` / `_ScanModal.tsx` instead of being
duplicated. Qty/room editing is unchanged, and a product-step failure names the failed step and
keeps the modal open with its values (U7).

## Research Findings
- `EditPantryItemModal.tsx` is a Tailwind overlay `<form noValidate onSubmit={handleSubmit}>`, not an
  MUI Dialog. Props: `{ item: PantryItem; rooms: Room[]; onClose; refreshPantry }`. Its only caller
  is `_Pantry.tsx` (mount at ~L433-440). Only the submit button honours `saving`; the X ("Close edit
  modal") and Cancel stay enabled (a U6 gap), and there is no Escape handler, backdrop dismiss or
  focus return.
- Modal precedents: `AttachBarcodeModal.tsx` has a `mountedRef` (L37, mount effect L47-52), an
  `openerRef` capturing `document.activeElement` at mount with a cleanup that refocuses it if still
  connected (L38-40, L54-60), and a saving-gated `window` keydown Escape effect (L62-69).
  `ConfirmDialog.tsx` closes on a backdrop click through `event.target === event.currentTarget &&
  !loading` on its overlay div (L54-56, `data-testid="confirm-dialog-backdrop"`).
  `AttachBarcodeModal.test.tsx` fires Escape as `fireEvent.keyDown(window, { key: 'Escape' })`.
- `ProductEditForm.tsx` renders its own `<form>` with Save/Cancel, so it cannot nest inside the
  modal's form. It defines `export interface ProductEditPayload` (L14-19, the only user of its
  `IngredientLink` import); `_ScanModal.tsx` imports it at L8. Its store `storeId` state and
  `useIngredientLink(ingredients, product.ingredient_id == null ? NO_INGREDIENT :
  String(product.ingredient_id))` must move into a reusable hook + fields component; `useState`
  stays for `formError`. `useIngredientLink` reads `initialChoice` on mount only. `_Pantry` loads
  ingredients before it renders rows (loading early return), so they are present when the pencil
  opens.
- The save chain lives in `_ScanModal.tsx` as module-private code: `errorReason` (L57-58),
  `asSentence` (L61), `SaveProgress` (L67), `withSavedNote` (L69-70), the `resolveIngredient` closure
  (~L419-451, also used by the unknown-product create path `createProductAndInstance`, which also
  uses `errorReason`, `asSentence`, `withSavedNote` and `SaveProgress`) and `saveProductEdit`
  (~L553-578). `ingredientsAPI` stays imported in `_ScanModal.tsx` after the move: L148 calls
  `ingredientsAPI.getIngredients()`. The step strings are 'Could not update ingredient' / 'Could not
  look up ingredient' / 'Could not create ingredient' / 'Could not update product', and the saved
  notes are 'Ingredient changes were saved.' and 'Ingredient was created.'. `storeChanged =
  payload.store_id !== (product.store_id ?? null)`.
- Each pantry row embeds `product` (`PantryItemPublic.product: ProductPublic`), including
  `store_id`, `ingredient_id` and `storeOrder`, all optional on the TS `Product` type. `_Pantry`
  holds `ingredients` state and the `checkDBForIngredient` prop (passed only to ScanModal today).
  It does not load stores. `storesAPI.getStores()` is `GET /stores/`. `PUT /product/{id}` is an
  `exclude_unset` partial update: 404, 409 'Referenced ingredient or store does not exist.', 422.
  The `Store` type is `{ id: number; name: string; color: string }`.
- Tests: `Pantry.test.tsx` covers the modal through `_Pantry`. Its mocks are `storesAPI.getStores`
  (resolves `[]` in `beforeEach`), `productsAPI.updateProduct`, and `ingredientsAPI {getIngredients,
  createIngredient}` with no `updateIngredient`. `getIngredients` resolves `{ id: 7, name:
  'marinara', qualifiers: ['pasta'] }`, whose option label (`ingredientOptionLabel`) is 'marinara
  (pasta)'. Fixtures: `sauceProduct` (id 1, ingredient_id 7, no store_id, no barcode) and `sauceItem`
  (id 11, qty 0.5, room_id 2, lastStocked '2026-07-01'). `renderPantry()` (L187-191) renders
  `<Pantry checkDBForIngredient={vi.fn().mockResolvedValue(0)} />` inline and returns nothing. Two
  existing tests in the 'Edit modal validation and failure paths' describe (L593) must change:
  ~L669 asserts the modal has no 'Store' label, and ~L695 ('keeps the modal open and shows the
  error when the PUT fails') asserts the bare `findByText('Server exploded')`. The ScanModal tests'
  helpers `typeIngredientSearch` / `chooseIngredient` / `inputDensity` (ScanModal.test.tsx L94-119)
  are file-local (Step 6 moves them to `frontend/test-utils/`, Review pass 2 DD-4). `_Pantry`'s `addToGroceryList` (L184-201) guards the post-add reload with
  `mountedRef`. The worktree has no `node_modules` or `backend/.venv` (Install command is `none`;
  the /worktree skill forbids symlinking the main checkout's package folders), so step 1 installs
  them per worktree.
- Test isolation in `Pantry.test.tsx`: the file-level `beforeEach` (L151-180) resets `getGroceryItems`,
  `createGroceryItem`, `updateProduct` and `getProductByBarcode`, but not `updatePantry` or
  `createIngredient`, and `afterEach` (L182-185) only runs `vi.clearAllMocks()` +
  `vi.restoreAllMocks()`, which keep implementations (the file's own comment says so). Every
  existing test that saves sets its own `updatePantry` implementation (L257-L696); the 'keeps the
  modal open … when the PUT fails' test leaves it rejecting 'Server exploded'. `createDeferred<T>()`
  is local to the 'fetchPantry race guard' describe (L551-555). `frontend/test-utils/` already
  holds a shared test helper (`modalQueries.ts`, imported as `@/test-utils/modalQueries`).
- `AttachBarcodeModal.tsx` puts `role="dialog" aria-modal="true" aria-labelledby={titleId}` on its
  outermost panel element (L158-161), with `const titleId = useId()` (L27) and `id={titleId}` on its
  title (L166). `ConfirmDialog.tsx` puts `role="alertdialog" aria-modal="true"
  aria-labelledby={titleId}` on a panel `<div>` inside its backdrop overlay `<div>` (L51-62).
  `EditPantryItemModal` has none of these: its panel is the `<form>` (L80-86, panel classes `bg-gray-800
  rounded-lg p-6 w-full max-w-md border border-gray-700 max-h-full overflow-y-auto`) inside the
  overlay `<div>` (L79), and its title is the 'Edit …' `<h3>` (L89). Existing Pantry tests scope
  to the modal with `heading.closest('form')` (L674, L689).

## Design decisions

### DD-1: Save model
**Chosen:** One Save (asked). A single "Save Changes" runs the pantry PUT, then the ingredient step +
product PUT only when the store or ingredient changed.

### DD-2: Reuse
**Chosen:** Extract shared parts (asked). A `useProductEditFields` hook plus a presentational
`ProductEditFields` component, which `ProductEditForm` wraps. The save chain (and the
`ProductEditPayload` type, Review DD-6) moves to `frontend/lib/productSave.ts`, which both ScanModal
and the pencil modal use.

### DD-3: Store list source
**Chosen:** The modal loads the stores on open (asked): `storesAPI.getStores()` on mount, sorted by
name. The product fields appear once the list loads. A load failure shows an error with Retry, and
the stock fields stay editable.

### DD-4: Write order
**Chosen:** The pantry PUT runs first (asked). If a later step fails, the message adds "Stock
changes were saved." (followed by any ingredient note).

### DD-5: Fold in the deferred tests offered to F32
**Chosen:** Fold in both (assumed: dd-policy, dd-261213-006). These are the ScanModal clear-store
edit test (#54 minors) and the Pantry unmount-mid-add grocery test (#61 minors).

### Review DD-1: Reaching the `checkDBForIngredient` mock in Pantry tests
**Chosen:** `renderPantry` takes an optional `checkDBForIngredient = vi.fn().mockResolvedValue(0)`
and returns `{ checkDBForIngredient, ...render(...) }`, changed in Step 6 and reused by Step 7 for
`unmount` (assumed: dd-policy, dd-261213-032).

### Review DD-2: The #61 unmount-mid-add test
**Chosen:** Resolve the controlled `createGroceryItem` promise after `unmount()` and assert
`getGroceryItems` was called exactly once; no React-warning console assertion (React 19 never emits
it) (assumed: dd-policy, dd-261213-033).

### Review DD-3: How much of U9 to apply
**Chosen:** All of U9: Escape, backdrop click (both ignored while saving) and focus return to the
row's 'Edit item' button on close, each with a test (assumed: dd-policy, dd-261213-034).

### Review DD-4: Tests for the stores sort and the Retry pending state
**Chosen:** Add both to Step 5: a two-store sort test and a pending-Retry assertion in the error
test (assumed: dd-policy, dd-261213-035).

### Review DD-5: Where the merge-gate manual checks run
**Chosen:** From this worktree against its own freshly seeded `backend/M4I.db`, never the live DB,
with ports 8000/5173 confirmed free first (asked, dd-261213-036).

### Review DD-6: Where `ProductEditPayload` lives
**Chosen:** Defined and exported in `frontend/lib/productSave.ts` from Step 2 on; `_ScanModal.tsx`,
`ProductEditForm.tsx` and `useProductEditFields.ts` import it from there (asked, dd-261213-037).

### Review DD-7: Logging a stores-load failure
**Chosen:** `loadStores` logs `console.error('Failed to load stores:', err)`, like the other
reference-data loads (asked, dd-261213-038).

### Review DD-8: The Step 5 → Step 6 intermediate state
**Chosen:** Accept it, with a note under Step 5 that Save ignores the product fields until Step 6
on this unpushed branch (asked, dd-261213-039).

### Review pass 2 DD-1: Escape while the Ingredient listbox is open
**Chosen:** Add a U9 test in Step 6: with the 'marinara (pasta)' option open, Escape on the
Ingredient input closes only the listbox and the modal stays (assumed: dd-policy, dd-261213-043).

### Review pass 2 DD-2: A drag from inside the form that ends on the backdrop
**Chosen:** Track mousedown; close only when press and release are both on the backdrop (overturned at review; was assumed dd-261213-044).

### Review pass 2 DD-3: A product ingredient missing from `ingredients`
**Chosen:** Accept it, with a prose note under Step 6 (asked, dd-261213-045).

### Review pass 2 DD-4: Sharing the ingredient-combobox test helpers
**Chosen:** Move them to `frontend/test-utils/ingredientLinkQueries.ts` in Step 6; ScanModal.test
and Pantry.test import them from there (asked, dd-261213-046).

### Review pass 2 DD-5: Dialog semantics on the pencil modal
**Chosen:** Mirror AttachBarcodeModal: `useId` title id, and `role="dialog" aria-modal="true"
aria-labelledby` on the modal panel in Step 6 (assumed: rule U13, dd-261213-047). Review pass 3
DD-3 sets the panel: a `<div>` around the `<form>`, not the `<form>` itself.

### Review pass 2 DD-6: How the manual checks reach the user
**Chosen:** Accept it, with a prose note under Manual checks: they are the user's merge-gate list in
this plan file (assumed: dd-policy, dd-261213-048).

### Review pass 3 DD-1: The Ingredient listbox portaled outside the aria-modal dialog
**Chosen:** Accept it, with a prose note under the U13 spec: the listbox is portaled outside the
dialog, as in ScanModal; check it with a screen reader at the merge gate (assumed: dd-policy,
dd-261213-072).

### Review pass 3 DD-2: The stores-load Retry button's look
**Chosen:** The modal's footer-button look, sized for U14: `className="min-h-12 px-4 rounded-lg
bg-gray-600 text-white hover:bg-gray-500 transition-colors disabled:opacity-50"` (asked,
dd-261213-073).

### Review pass 3 DD-3: Where the dialog attributes go
**Chosen:** Mirror ConfirmDialog: the overlay `<div>` (backdrop) holds a panel `<div role="dialog"
aria-modal="true" aria-labelledby={titleId}>` that takes the `<form>`'s current panel classes; the
`<form>` inside keeps `noValidate` / `onSubmit` (assumed: dd-policy, dd-261213-074).

### Review pass 3 DD-4: A test for editing the existing ingredient's density
**Chosen:** Add a Step 6 test **edit ingredient density**: pantry PUT, then `updateIngredient(7, {
density: 2 })`, then the product PUT, in that order (assumed: dd-policy, dd-261213-075).

### Applied rules and spec (reviewed at the merge gate)
- **U6** (assumed: dd-policy, dd-261213-007): while saving, Save, Cancel and the X are disabled,
  Escape and backdrop clicks are ignored, and the modal cannot close.
- **U9** (assumed: dd-policy, dd-261213-008; extended by Review DD-3, dd-261213-034): Escape and a
  backdrop click dismiss the modal (new: it had neither), except while saving, and on close focus
  returns to the row's 'Edit item' button that opened it. Escape while the Ingredient combobox's
  listbox is open closes only the listbox (Review pass 2 DD-1). The backdrop closes the modal
  only when both the mousedown and the click land on the overlay itself (a ref records whether
  the press started there), so a press that starts inside the form and is released over the
  overlay leaves the modal open (Review pass 2 DD-2, overturned at review).
- **U13** (assumed: rule U13, dd-261213-047; Review pass 2 DD-5; placement by Review pass 3 DD-3,
  dd-261213-074): the modal panel is a labelled dialog: `role="dialog" aria-modal="true"
  aria-labelledby={titleId}` with `id={titleId}` on the 'Edit …' heading. The attributes go on a
  panel `<div>` inside the overlay, as in ConfirmDialog (its panel `<div>` carries
  `role="alertdialog"`), because ARIA in HTML does not allow `role="dialog"` on a `<form>`; the
  `<form>` sits inside the panel. The Ingredient combobox's listbox is a MUI portal under `<body>`,
  so it renders outside the aria-modal panel, as in ScanModal; this is accepted, and the user checks
  it with a screen reader at the merge gate (Review pass 3 DD-1, dd-261213-072).
- **U14** (Review pass 3 DD-2, dd-261213-073): the stores-load Retry button is at least 48 px tall
  (`min-h-12`) and uses the modal's footer-button look.
- **U7** (assumed: dd-policy, dd-261213-009): an error shows above the footer. The modal stays open with every entered value. The error
  clears on the next Save.
- **U5/U8** (assumed: dd-policy, dd-261213-010): the product section stays hidden until the stores load. A stores-load failure shows
  "Could not load stores: <reason>." with a Retry button ("Retrying…" and disabled while pending;
  its look is under U14).
- Spec (open risk b): the product section carries the note "Store and ingredient belong to the
  product: changes apply to every pantry row of <productLabel>."

## Steps

### 1. Install per-worktree packages - COMPLETE (2026-12-13)
The quality gates need `node_modules` and `backend/.venv` in this worktree.

**To-do:**
- [x] From the repo root, run `npm ci --cache "$TMPDIR/npm-cache"` (the sandbox makes
  `~/.npm/_cacache` read-only; only `~/.npm/_logs` is writable). It installs exactly from
  `package-lock.json`, so no new dependency is added. Never symlink `../meals4irl/node_modules`.
- [x] From `backend/`, run `python3 -m venv .venv && .venv/bin/pip install --no-cache-dir -r ../requirements/requirements.txt`.
  These two installs reach `registry.npmjs.org`, `pypi.org` and `files.pythonhosted.org`; in auto
  mode, declare them in the Bash call's `allowed_domains`.
- [x] Baseline: run `cd backend && .venv/bin/pytest -q && cd .. && npm run test && npm run typecheck && npm run lint`
  and record the pass counts in the Verification log below. The gates must be green. If either
  install fails (for example the sandbox denies the registry host), or the baseline is not green
  on an untouched tree, leave this box unticked, write directly under it
  `UNRESOLVED — requires user decision/action: <what + evidence>`, end your final report with that
  same line, and stop. On a later run where the gate passes, delete that marker line before ticking
  the box.

### 2. Extract the product save chain into `frontend/lib/productSave.ts` (TDD) - COMPLETE (2026-12-13)
This moves ScanModal's private step-naming helpers and the `ProductEditPayload` type (Review DD-6)
into a shared module, with behaviour unchanged, plus the new helpers the pencil modal needs.

**To-do:**
- [x] Red: create `frontend/lib/__tests__/productSave.test.ts` (vitest, mock `@/api/ingredientsAPI`
  and `@/api/productsAPI`), covering:
  - `errorReason(new Error('  '))` is `'Unknown error'`.
  - `asSentence('x')` is `'x.'`, and `asSentence('x!')` is `'x!'`.
  - `addSavedNote(progress, note)` appends with a space when `savedNote` is already set, and sets it
    when it is null.
  - `withSavedNote({ failedStep: 's', savedNote: null }, 'm')` is `'m'`, and with `savedNote: 'n.'`
    it is `'m n.'`.
  - `resolveIngredientLink`: a null link gives null with no calls; existing without `update` gives
    its id with no calls; existing with `update` calls `updateIngredient`, notes 'Ingredient changes
    were saved.' and calls `onIngredientSaved`; new + a `checkDBForIngredient` hit gives that id with
    no create; new + a miss calls `createIngredient`, notes 'Ingredient was created.' and calls
    `onIngredientCreated`; on a rejection `progress.failedStep` names the step in flight.
  - `saveProductLinks`: the store changes, so the body is `{ingredient_id, store_id, storeOrder: null}`;
    the store is unchanged, so there is no `storeOrder` key; `product.store_id` undefined counts as
    null; it returns the updated Product; and `failedStep` is 'Could not update product' when the PUT
    rejects.
  - `productEditChanged`: false for an unchanged store + the same existing ingredient with no
    `update`, and for a null link on a product with no `ingredient_id`; true for a store change, a
    link change (existing id ≠ `product.ingredient_id`, null vs a set id, set id vs null) or `kind:
    'new'`, and for an existing link with `update`.

  Run `npx vitest run frontend/lib/__tests__/productSave.test.ts` and confirm it fails (the module
  is missing).
- [x] Green: create `frontend/lib/productSave.ts`. Its imports: `ingredientsAPI` from
  `@/api/ingredientsAPI`, `productsAPI` from `@/api/productsAPI`, `type { Ingredient,
  IngredientCreate, Product }` from `@/types/MealPlanTypes`, and `type { IngredientLink }` from
  `@/hooks/useIngredientLink` (type-only). It exports:
  - `export interface ProductEditPayload { ingredient: IngredientLink | null; store_id: number |
    null }`, moved verbatim with its two field comments from `ProductEditForm.tsx` (L14-19).
  - `errorReason(err: unknown): string`, `asSentence(text: string): string`, `type SaveProgress = {
    failedStep: string; savedNote: string | null }` and `withSavedNote(progress, message): string`,
    moved verbatim with their comments from `_ScanModal.tsx`.
  - `addSavedNote(progress: SaveProgress, note: string): void`, which sets
    `progress.savedNote = progress.savedNote ? \`${progress.savedNote} ${note}\` : note`.
  - `type IngredientResolveDeps = { checkDBForIngredient: (ingredient: IngredientCreate) =>
    Promise<number>; onIngredientSaved?: (ingredient: Ingredient) => void; onIngredientCreated?:
    (ingredient: Ingredient) => void }`.
  - `resolveIngredientLink(link: IngredientLink | null, progress: SaveProgress, deps:
    IngredientResolveDeps): Promise<number | null>`. This is the body of `_ScanModal`'s
    `resolveIngredient`, with its comments, with `setIngredients(...)` replaced by the two callbacks
    and `progress.savedNote = …` replaced by `addSavedNote(progress, …)`.
  - `saveProductLinks(product: Product, payload: ProductEditPayload, progress: SaveProgress, deps:
    IngredientResolveDeps): Promise<Product>`. It resolves the link, sets `progress.failedStep =
    'Could not update product'`, then returns `productsAPI.updateProduct(product.id, { ingredient_id,
    store_id: payload.store_id, ...(payload.store_id !== (product.store_id ?? null) && { storeOrder:
    null }) })`, keeping `saveProductEdit`'s storeOrder comment.
  - `productEditChanged(product: Product, payload: ProductEditPayload): boolean`, with the body
    `const link = payload.ingredient; const linkChanged = link === null ? product.ingredient_id !=
    null : link.kind === 'new' || link.update !== undefined || link.id !== (product.ingredient_id ??
    null); return payload.store_id !== (product.store_id ?? null) || linkChanged;`.
- [x] In `ProductEditForm.tsx`, delete the `ProductEditPayload` interface, add `import type {
  ProductEditPayload } from '@/lib/productSave';` (its `onSubmit` prop still uses it), and drop
  `IngredientLink` from the `@/hooks/useIngredientLink` import (the interface was its only use).
- [x] Refactor `_ScanModal.tsx` to use the module. Change L8 to `import ProductEditForm from
  './ProductEditForm';` and import `ProductEditPayload` (as a type) together with the helpers from
  `@/lib/productSave`. Delete the local `errorReason`, `asSentence`, `SaveProgress` and
  `withSavedNote`. Just above `resolveIngredient` (~L419), define one component-level `const
  ingredientDeps: IngredientResolveDeps = { checkDBForIngredient, onIngredientSaved: i =>
  setIngredients(prev => prev.map(x => x.id === i.id ? i : x)), onIngredientCreated: i =>
  setIngredients(prev => [...prev, i]) };` (import the `IngredientResolveDeps` type from
  `@/lib/productSave`), keeping the comment "a later Scan another create form should offer
  ingredients created during this session" on `onIngredientCreated`. `resolveIngredient` becomes a
  thin wrapper that keeps its `link: IngredientLink | null, progress: SaveProgress` signature (so
  the `IngredientLink` import stays) and its doc comment: `resolveIngredientLink(link, progress,
  ingredientDeps)`. `saveProductEdit` calls `saveProductLinks(product, payload, progress,
  ingredientDeps)` and keeps its own `setProduct` /
  `setProducts` / `refreshPantry` / `setEditingProduct(false)` / `setApiError(withSavedNote(...))` /
  `setSaving` handling. Grep `_ScanModal.tsx` for every remaining `errorReason(`, `asSentence(`,
  `withSavedNote(` and `SaveProgress` use (the unknown-product create path
  `createProductAndInstance` and the pantry-load error paths use them) and import each from
  `@/lib/productSave`. `ingredientsAPI` stays imported (L148 still calls `getIngredients()`);
  remove any other import made dead by the move, checking each with grep.
- [x] Run `npx vitest run frontend/lib/__tests__/productSave.test.ts frontend/components/Pantry/ScanModal`,
  `npm run typecheck` and `npm run lint`. All must be green: ScanModal's step-naming tests (~L1669,
  ~L1689, and the 'edit product' describe ~L2088) prove the behaviour is unchanged.

### 3. Split ProductEditForm into a hook + fields component (refactor, behaviour unchanged) - COMPLETE (2026-12-13)
The store select and ingredient link fields become reusable outside a `<form>`.

**To-do:**
- [x] Create `frontend/hooks/useProductEditFields.ts`. Its imports: `{ useState }` from `react`;
  `type { Ingredient, Product }` from `@/types/MealPlanTypes`; `{ NO_INGREDIENT, useIngredientLink,
  type IngredientLinkFieldsProps }` from `@/hooks/useIngredientLink`; and `type {
  ProductEditPayload }` from `@/lib/productSave` (Step 2 put it there; this step does not move the
  type and adds no re-export). Export `useProductEditFields(product: Product, ingredients:
  Ingredient[])` with this explicit return-type annotation: `{ storeId: string; setStoreId: (id:
  string) => void; fieldsProps: IngredientLinkFieldsProps; buildPayload: () => { payload:
  ProductEditPayload } | { error: string } }`. The annotation is the only use of the
  `IngredientLinkFieldsProps` and `ProductEditPayload` type imports; without it, `noUnusedLocals`
  fails typecheck. It holds the `useIngredientLink(ingredients, product.ingredient_id == null ? NO_INGREDIENT :
  String(product.ingredient_id))` call and the `storeId` state (initial `product.store_id == null ?
  '' : String(product.store_id)`), with both of `ProductEditForm`'s explanatory comments. In the
  moved `useIngredientLink` comment, "the parent's refDataWarning reports a failed fetch" becomes
  "the parent reports a failed ingredients fetch" (the hook now has two parents). `buildPayload` is
  `() => { const result = buildLink(); if ('error' in result) return result; return { payload: {
  ingredient: result.link, store_id: storeId === '' ? null : Number(storeId) } }; }`.
- [x] Create `frontend/components/Pantry/ScanModal/ProductEditFields.tsx`. Its imports: `type {
  Product, Store }` from `@/types/MealPlanTypes`; `type { IngredientLinkFieldsProps }` from
  `@/hooks/useIngredientLink`; `{ labelClasses }` from `@/components/shared/formStyles`; `{
  productLabel }` from `@/lib/products`; and `IngredientLinkFields` from `./IngredientLinkFields`.
  It is presentational,
  with props `{ product: Product; stores: Store[] /* sorted by name by the parent */; storeId:
  string; onStoreChange: (id: string) => void; fieldsProps: IngredientLinkFieldsProps; note?:
  string }`. It renders `ProductEditForm`'s current store card (`<h3>` with `productLabel(product)`,
  the 'Store' label, `select#edit-product-store` with the 'No store' option) and, when `note` is
  set, a `<p className="text-sm text-gray-400 mb-2">{note}</p>` under the heading. It then renders
  `<IngredientLinkFields {...fieldsProps} />`. The markup is moved, not copied.
- [x] Rewrite `ProductEditForm.tsx` to use `useProductEditFields` + `<ProductEditFields>` inside its
  existing `<form noValidate>` with the same `formError` and buttons:
  `const { storeId, setStoreId, fieldsProps, buildPayload } = useProductEditFields(product,
  ingredients);`, the store card + `<IngredientLinkFields>` replaced by `<ProductEditFields
  product={product} stores={stores} storeId={storeId} onStoreChange={setStoreId}
  fieldsProps={fieldsProps} />`, and `handleSubmit` becomes `event.preventDefault(); const result =
  buildPayload(); if ('error' in result) { setFormError(result.error); return; }
  setFormError(null); onSubmit(result.payload);`. Its imports become: `{ useState }` from `react`
  (for `formError`); `{ Ingredient, Product, Store }` from `@/types/MealPlanTypes` (the props
  type); `type { ProductEditPayload }` from `@/lib/productSave` (Step 2, stays);
  `{ useProductEditFields }` from `@/hooks/useProductEditFields`; and `ProductEditFields` from
  `./ProductEditFields`. Remove the now-dead imports: `labelClasses`, `NO_INGREDIENT` and
  `useIngredientLink` (the whole `@/hooks/useIngredientLink` import line), `productLabel` and
  `IngredientLinkFields`. Check each with grep.
- [x] Run `npx vitest run frontend/components/Pantry`, `npm run typecheck` and `npm run lint`. All
  must be green with no test edits.

### 4. ScanModal clear-store test (deferred #54 minor, DD-5) - COMPLETE (2026-12-13)
This closes the gap the #54 push review left.

**To-do:**
- [x] In `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx`, inside the 'ScanModal
  edit product' describe (~L2088), add 'clears an existing store and resets storeOrder'.
  `getProductByBarcode` resolves `{ ...raguEdit, store_id: 3 }` with stores `[costco]`. Open Edit
  product, then `chooseStore('')` and save. Expect `updateProduct(1, { ingredient_id: 5, store_id:
  null, storeOrder: null })`. Follow the neighbouring tests' setup exactly. The test should pass
  at once (it covers shipped behaviour).
- [x] Run `npx vitest run frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx`, `npm
  run typecheck` and `npm run lint`. All must be green. (2026-12-13: 104/104 passed; typecheck and lint clean.)

### 5. Pencil modal: load stores and show the product fields (TDD) - COMPLETE (2026-12-13)
Until Step 6, Save ignores the product fields; this is an intermediate, unpushed branch state only
(Review DD-8).

**To-do:**
- [x] Red, in `frontend/components/Pantry/__tests__/Pantry.test.tsx`:
  - Hoist `createDeferred<T>()`, with its comment ("A manually resolvable promise …"), out of the
    'fetchPantry race guard' describe (L548-555) to module scope (next to `productLine`), unchanged;
    the race-guard test keeps calling it. Steps 5, 6 and 7 use it for controlled promises.
  - In the file-level `beforeEach` (L151-180), next to `mockedProducts.updateProduct.mockReset();`,
    add `mockedPantry.updatePantry.mockReset(); mockedPantry.updatePantry.mockResolvedValue(sauceItem);
    mockedIngredients.createIngredient.mockReset();`, and extend the comment above it to say these
    are reset for the same reason (the 'keeps the modal open … when the PUT fails' test leaves
    `updatePantry` rejecting, and `afterEach`'s `clearAllMocks` keeps it). Every existing test that
    saves sets its own `updatePantry` implementation (L257-L696) and none sets `createIngredient`, so
    the default breaks none.
  - Add a `costco: Store` fixture `{ id: 3, name: 'Costco', color: '#2e7d32' }` (ScanModal.test's
    shape; add `Store` to the `@/types/MealPlanTypes` import).
  - Add a new describe 'Edit modal product store and ingredient', after the 'Edit modal validation
    and failure paths' describe. Its `beforeEach` sets `mockedStores.getStores.mockResolvedValue([costco])`
    and `mockedProducts.updateProduct.mockImplementation(async (id, body) => ({ ...sauceProduct,
    ...body, id }))` (it runs after the file-level reset). It has a local `openEditModal` that calls
    `const rendered = await renderPantry()`, clicks the first 'Edit item', awaits 'Edit Ragu Sauce'
    and returns `rendered` (Step 6's inline-create test uses it). Every test in this describe opens
    the modal with `await openEditModal()`. The stores load is async, so every
    test that reads or changes the product section first `await screen.findByLabelText(/^Store$/)`.

  Tests:
  - With the describe's default `getStores` (`[costco]`), `await screen.findByLabelText(/^Store$/)` has value `''`,
    and `screen.getByLabelText(/^Ingredient$/i)` has value 'marinara (pasta)' (ingredient 7's option
    label: name plus qualifiers).
  - The note text /changes apply to every pantry row of/ is shown (after awaiting the Store select).
  - With `getStores` resolving `[{ id: 4, name: 'Walmart', color: '#1565c0' }, costco]`, the Store
    select's options read `['No store', 'Costco', 'Walmart']` (Review DD-4).
  - With `vi.spyOn(console, 'error').mockImplementation(() => {})` and `getStores` rejecting `new
    Error('down')` once: `await screen.findByText('Could not load stores: down.')`, a 'Retry' button
    shows, there is no Store select, Quantity is still editable, and `console.error` was called with
    `('Failed to load stores:', expect.any(Error))`. Then `const retry = createDeferred<Store[]>();
    mockedStores.getStores.mockReturnValueOnce(retry.promise);` and click Retry: the button reads
    'Retrying…' and is disabled. `await act(async () => { retry.resolve([costco]); })` then shows
    the Store select (Review DD-4, DD-7).
  - Update the existing ~L669 test ('shows the product's brand, size and unit read-only…'). Drop its
    `queryByLabelText('Store')` absence assertion and keep the brand/size/unit summary assertions.

  Run the file and confirm the new tests fail.
- [x] Green, in `EditPantryItemModal.tsx`:
  - Add props `ingredients: Ingredient[]` and `checkDBForIngredient: (ingredient: IngredientCreate)
    => Promise<number>` to `EditPantryItemModalProps`, but destructure only `ingredients` in this
    step (an unused destructured binding fails `noUnusedParameters` / lint; Step 6 destructures
    `checkDBForIngredient`).
  - Add `stores: Store[]` / `storesState: 'loading' | 'loaded' | 'error'` (initial `'loading'`) /
    `storesError: string | null` state.
  - Add a `mountedRef` copied from `AttachBarcodeModal.tsx` (L37 `useRef(true)`, set true in a mount
    effect and false in its cleanup, L47-52), so neither the mount load nor a Retry sets state after
    close.
  - Add `const loadStores = useCallback(async () => {…}, [])` (its body touches only state setters,
    `storesAPI` and `mountedRef`, so `[]` is honest): set `storesState` to `'loading'` (keep
    `storesError` as is), then `storesAPI.getStores()`. On success, if still mounted, set `stores`
    to `[...list].sort((a, b) => a.name.localeCompare(b.name))`, `storesState` `'loaded'` and
    `storesError` null. On failure, `console.error('Failed to load stores:', err)` and, if still
    mounted, set `storesError` to `Could not load stores: ${asSentence(errorReason(err))}` and
    `storesState` `'error'`. Run it from `useEffect(() => { void loadStores(); }, [loadStores])`.
  - Imports this step adds: `react`'s import becomes `{ useCallback, useEffect, useRef, useState }`;
    `{ Ingredient, IngredientCreate, PantryItem, Room, Store }` from `@/types/MealPlanTypes`;
    `{ storesAPI }` from `@/api/storesAPI`; `{ asSentence, errorReason }` from `@/lib/productSave`;
    `{ productLabel }` from `@/lib/products`; `{ useProductEditFields }` from
    `@/hooks/useProductEditFields`; and `ProductEditFields` from
    `@/components/Pantry/ScanModal/ProductEditFields`.
  - Call `const { storeId, setStoreId, fieldsProps } = useProductEditFields(item.product,
    ingredients)` unconditionally at the top level (Step 6 adds `buildPayload` to this
    destructuring).
  - Render `<ProductEditFields product={item.product} stores={stores} storeId={storeId}
    onStoreChange={setStoreId} fieldsProps={fieldsProps} note={…} />` between the stock fields and
    the error line, only when `storesState === 'loaded'`.
  - When `storesError !== null && storesState !== 'loaded'`, render this block in the same slot as
    `<ProductEditFields>` (between the stock fields and the form-error line): `<div
    className="mb-4"><p className="text-red-500 text-sm mb-2">{storesError}</p><button …>…</button></div>`.
    The button sits after the `<p>`, not inside it (unlike `_Pantry`'s grocery-list Retry), so the
    Step 5 test's `findByText('Could not load stores: down.')` matches the `<p>`'s whole text. The
    button: `type="button"`, `onClick={() => void loadStores()}`, `className="min-h-12 px-4
    rounded-lg bg-gray-600 text-white hover:bg-gray-500 transition-colors disabled:opacity-50"`
    (U14, Review pass 3 DD-2), labelled 'Retrying…' and `disabled` while `storesState ===
    'loading'`, else 'Retry'.
  - Note text: `Store and ingredient belong to the product: changes apply to every pantry row of
    ${productLabel(item.product)}.`
  - Rewrite the header comment (L10-12) to describe the stock fields + the product store/ingredient
    section.
- [x] In `_Pantry.tsx`, pass `ingredients={ingredients}` and `checkDBForIngredient={checkDBForIngredient}`
  to `<EditPantryItemModal>`.
- [x] Run `npx vitest run frontend/components/Pantry`, `npm run typecheck` and `npm run lint`. All
  must be green.

### 6. One Save: pantry PUT, then the product step; U6/U7/U9/U13 (TDD) - COMPLETE (2026-12-13)
**To-do:**
- [x] Red, in `Pantry.test.tsx`:
  - Change `renderPantry` (L187-191) to `async function renderPantry(checkDBForIngredient =
    vi.fn().mockResolvedValue(0)) { const result = render(<Pantry
    checkDBForIngredient={checkDBForIngredient} />); await screen.findByText('Ragu Sauce'); return {
    checkDBForIngredient, ...result }; }` (Review DD-1). Existing `await renderPantry();` callers
    need no change.
  - Add `updateIngredient: vi.fn()` to the `@/api/ingredientsAPI` mock factory, and add
    `mockedIngredients.updateIngredient.mockReset();` to the file-level `beforeEach` next to Step
    5's `createIngredient` reset (`clearAllMocks` keeps implementations).
  - Create `frontend/test-utils/ingredientLinkQueries.ts` (Review pass 2 DD-4) with `import { act,
    fireEvent, screen } from '@testing-library/react';` and export `typeIngredientSearch`,
    `chooseIngredient` and `inputDensity`, moved verbatim with their comments from
    `ScanModal.test.tsx` (L94-119). In `ScanModal.test.tsx`, delete the local copies and add
    `import { chooseIngredient, inputDensity, typeIngredientSearch } from
    '@/test-utils/ingredientLinkQueries';`. Its `act` import stays (L162 still calls `act`); check
    every other name in its `@testing-library/react` import with grep and drop any made dead. In
    `Pantry.test.tsx`, import the three helpers from `@/test-utils/ingredientLinkQueries`.

  The new describe's `beforeEach` (Step 5) already makes `updateProduct` resolve `{ ...sauceProduct,
  ...body, id }` and `getStores` resolve `[costco]`; each test awaits
  `screen.findByLabelText(/^Store$/)` before touching the product section. Tests:
  - **set store:** choose Costco (`fireEvent.change(storeSelect, { target: { value: '3' } })`), then
    Save Changes. Expect `updatePantry(11, { qty: 0.5, room_id: 2, lastStocked: '2026-07-01',
    expiryDate: null })`, then `updateProduct(1, { ingredient_id: 7, store_id: 3, storeOrder: null })`,
    with `updatePantry`'s `invocationCallOrder` lower. The modal closes and `getPantryItems` is
    called again.
  - **clear store:** `getPantryItems` returns sauceItem with `product: { ...sauceProduct, store_id:
    3 }`. Choose 'No store' and save. Expect `updateProduct(1, { ingredient_id: 7, store_id: null,
    storeOrder: null })`.
  - **clear ingredient:** `await chooseIngredient('no ing', 'No ingredient')` and save. Expect
    `updateProduct(1, { ingredient_id: null, store_id: null })` with no `storeOrder` key
    (`expect(mockedProducts.updateProduct.mock.calls[0][1]).not.toHaveProperty('storeOrder')`).
  - **new ingredient inline:** `const { checkDBForIngredient } = await openEditModal()`. Choose '+
    New ingredient', fill Ingredient Name 'tomato sauce', and make `createIngredient` resolve `{ id:
    20, name: 'tomato sauce', … }`. Expect `checkDBForIngredient` to have been called with
    `expect.objectContaining({ name: 'tomato sauce' })`, with its `invocationCallOrder` lower than
    `createIngredient`'s, then `updateProduct(1, { ingredient_id: 20, store_id: null })`.
  - **qty-only edit:** change Quantity to 3 and save. Expect `updatePantry` with qty 3, and
    `updateProduct` and `updateIngredient` not called. The existing L319 test must still pass
    unchanged.
  - **product failure (U7):** `updateProduct` rejects `new APIError('Referenced ingredient or store
    does not exist.', 409)` (import `APIError` from `@/api/baseAPI`; its constructor is `(message,
    status)`). After choosing Costco and saving, the text 'Could not update product: Referenced
    ingredient or store does not exist. Stock changes were saved.' shows, the heading 'Edit Ragu
    Sauce' stays, the Store select still reads '3', and `getPantryItems` was refetched (the pantry
    write landed).
  - **pantry failure:** update the existing 'keeps the modal open and shows the error when the PUT
    fails' test (~L695, in the 'Edit modal validation and failure paths' describe) instead of adding
    a new one: its `findByText('Server exploded')` becomes `findByText('Could not update pantry
    item: Server exploded.')`, and add `expect(mockedProducts.updateProduct).not.toHaveBeenCalled()`.
  - **failure after an inline create:** the **new ingredient inline** setup (choose '+ New
    ingredient', Ingredient Name 'tomato sauce', `createIngredient` resolving `{ id: 20, name:
    'tomato sauce', … }`; the file-level reset leaves `createIngredient` returning undefined
    otherwise), with `updateProduct` rejecting (`mockRejectedValueOnce(new Error('boom'))`). The
    message ends 'Stock changes were saved. Ingredient was created.'
  - **edit ingredient density** (Review pass 3 DD-4): `mockedIngredients.updateIngredient.mockResolvedValueOnce({
    id: 7, name: 'marinara', qualifiers: ['pasta'], density: 2 })`. After awaiting the Store select,
    `inputDensity('2')` (the Density field's label is 'Density', which the helper's
    `getByLabelText(/^Density$/i)` matches; ingredient 7 is preselected, so its density/unit fields
    show) and save. Expect `updatePantry`, then `updateIngredient(7, { density: 2 })` (exactly:
    `ingredientValuesUpdate` sends only the changed fields, and the fixture has no density or
    units), then `updateProduct(1, { ingredient_id: 7, store_id: null })` with no `storeOrder`
    key, in that order by `invocationCallOrder`. _(unverified: no node_modules in worktree)_
  - **invalid density:** after `await chooseIngredient('mari', 'marinara (pasta)')`,
    `inputDensity('', { badInput: true })` blocks both writes with 'Ingredient density must be a
    number.'
  - **U6:** with `mockedPantry.updatePantry.mockReturnValueOnce(createDeferred<PantryItem>().promise)`
    (never resolved; the file-level `beforeEach` resets `updatePantry` for the next test), after
    Save Changes, 'Saving…', Cancel and 'Close edit modal' are disabled, `fireEvent.keyDown(window, { key: 'Escape' })` keeps the modal open, and a click on
    `screen.getByTestId('edit-pantry-item-backdrop')` keeps it open.
  - **U9 Escape:** `fireEvent.keyDown(window, { key: 'Escape' })` when idle closes the modal.
  - **U9 Escape with the listbox open** (Review pass 2 DD-1): `typeIngredientSearch('mari')`, await
    the 'marinara (pasta)' option (`findByRole('option', { name: 'marinara (pasta)' })`), then
    `fireEvent.keyDown(screen.getByLabelText(/^Ingredient$/i), { key: 'Escape' })`: the listbox
    closes (`queryByRole('listbox')` is null) and 'Edit Ragu Sauce' stays. _(unverified: no
    node_modules in worktree; MUI Autocomplete calls `stopPropagation` on an Escape that closes its
    popup, which keeps it from reaching the `window` listener)_ If the test fails because the
    Escape still reaches `window`, guard the Escape handler with `if (event.defaultPrevented)
    return;` (MUI also calls `preventDefault` there).
  - **U9 backdrop:** a click on `screen.getByTestId('edit-pantry-item-backdrop')` when idle closes
    the modal; a click inside the form (for example on the Quantity input) does not. _(unverified:
    no node_modules in worktree; MUI Autocomplete options render in a portal, whose clicks bubble
    through React to the overlay with a target that is not the overlay, so they should not close it)_
  - **U9 focus return:** focus the first 'Edit item' button (`opener.focus()`; jsdom's
    `fireEvent.click` moves no focus, as the 'Pantry attach barcode' focus test notes), click it,
    then focus Cancel (`cancel.focus()`, so the assertion proves the modal returns focus) and click
    it: `expect(opener).toHaveFocus()`.
  - **U13 dialog semantics** (Review pass 2 DD-5, Review pass 3 DD-3): after opening, `const
    dialog = screen.getByRole('dialog', { name: 'Edit Ragu Sauce' })` is a `<div>`
    (`expect(dialog.tagName).toBe('DIV')`) and contains the modal's `<form>`
    (`expect(dialog).toContainElement(heading.closest('form'))`). The existing
    `heading.closest('form')` queries (~L674, ~L689) are unaffected, since the `<form>` still wraps
    the heading inside the panel; the 'Pantry attach barcode' tests query `dialog` only while the
    edit modal is closed.

  Run the file and confirm the new tests fail, except **qty-only edit** and **U9 Escape with the
  listbox open**, which already pass against Step 5 (it never calls `updateProduct` and has no
  Escape handler); they guard the Green code against regressions. _(unverified: no node_modules in
  worktree)_

  Note (Review pass 2 DD-3, accepted): `useIngredientLink` falls back to '+ New ingredient' when the
  product's `ingredient_id` is missing from `ingredients`, so the modal would ask for a new
  ingredient and block even a qty-only save. This is unreachable in practice: the FK blocks deleting
  a linked ingredient, and `_Pantry` loads ingredients in the same fetch as the rows. If it ever
  happens, the user can pick the ingredient or 'No ingredient'.
- [x] Green, in `EditPantryItemModal.tsx`:
  - Destructure `checkDBForIngredient` from the props, and add `buildPayload` to the
    `useProductEditFields` destructuring.
  - Extend the `@/lib/productSave` import to `{ addSavedNote, asSentence, errorReason,
    productEditChanged, saveProductLinks, withSavedNote, type SaveProgress }`, and add `useId` to
    the `react` import.
  - In `handleSubmit`, keep the existing qty/date validation first. Then:
    `const built = storesState === 'loaded' ? buildPayload() : null; if (built && 'error' in built)
    { setFormError(built.error); return; } const productPayload = built &&
    productEditChanged(item.product, built.payload) ? built.payload : null;`.
  - `setFormError(null); setSaving(true);` and `const progress: SaveProgress = { failedStep: 'Could
    not update pantry item', savedNote: null };`.
  - `try`: run `await pantryAPI.updatePantry(item.id, {…unchanged body…})`, then `addSavedNote(progress,
    'Stock changes were saved.')`. Then `if (productPayload) await saveProductLinks(item.product,
    productPayload, progress, { checkDBForIngredient });`. Then `refreshPantry(); onClose();`.
  - `catch`: `setFormError(withSavedNote(progress, \`${progress.failedStep}:
    ${asSentence(errorReason(err))}\`))`. If `progress.savedNote` is set, `refreshPantry()` (U18:
    reload after a write that landed). `setSaving(false)`.
  - The `Could not update pantry item` message for a pantry failure replaces today's bare
    `err.message`.
- [x] U6/U9 in `EditPantryItemModal.tsx` (read `AttachBarcodeModal.tsx` L37-69 and
  `ConfirmDialog.tsx` L51-62 first):
  - Set `disabled={saving}` on the X and Cancel buttons, and add `disabled:opacity-50` to both
    classNames (the Save button already has it).
  - Dialog semantics (U13, Review pass 2 DD-5, Review pass 3 DD-3), with `useId` as in
    `AttachBarcodeModal.tsx` (L27, L166) and the structure of `ConfirmDialog.tsx` (L51-62): `const
    titleId = useId();` and `id={titleId}` on the 'Edit {item.product.name}' `<h3>`. Between the
    overlay `<div>` and the `<form>`, add a panel `<div role="dialog" aria-modal="true"
    aria-labelledby={titleId}>` that takes the `<form>`'s current className (`bg-gray-800
    rounded-lg p-6 w-full max-w-md border border-gray-700 max-h-full overflow-y-auto`). The
    `<form>` keeps `noValidate`, its comment and `onSubmit={handleSubmit}`, and drops its
    className. ARIA in HTML does not allow `role="dialog"` on a `<form>`.
  - Add `AttachBarcodeModal`'s Escape effect verbatim: `useEffect(() => { if (saving) return; const
    handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKeyDown); return () =>
    window.removeEventListener('keydown', handleKeyDown); }, [saving, onClose]);` (no ref needed:
    the effect re-subscribes when `saving` changes).
  - Backdrop: give the overlay `<div>` `data-testid="edit-pantry-item-backdrop"` and
    `onClick={event => { if (event.target === event.currentTarget && !saving) onClose(); }}`
    (ConfirmDialog's check).
  - Focus return: copy `AttachBarcodeModal`'s `openerRef` (`useRef<HTMLElement | null>(
    document.activeElement instanceof HTMLElement ? document.activeElement : null)`) and its
    cleanup effect that calls `opener.focus()` when `opener?.isConnected`, with its comment.
- [x] Run `npx vitest run frontend/components/Pantry` (it includes
  `ScanModal/__tests__/ScanModal.test.tsx`, which now imports the moved helpers), `npm run
  typecheck` and `npm run lint`. All must be green.

### 7. Row actions stay working, and the Pantry unmount-mid-add test (DD-5) - COMPLETE (2026-12-13)
**To-do:**
- [x] In `Pantry.test.tsx`, inside the 'Edit modal product store and ingredient' describe (so its
  `beforeEach` supplies `getStores` `[costco]` and the `updateProduct` implementation), add 'row
  actions still work after a product edit'. Open the pencil, await the Store select, choose Costco
  and save. Expect `updateProduct(1, { ingredient_id: 7, store_id: 3, storeOrder: null })` and wait
  for the modal to close (`queryByText('Edit Ragu Sauce')` is gone). Then click `await
  screen.findByRole('button', { name: 'Add to Grocery List: Ragu Sauce' })` and expect
  `createGroceryItem({ product_id: 1, qty: 1 })`. Then confirm `screen.getByRole('button', { name:
  'Attach barcode: Ragu Sauce' })` is still shown (`sauceProduct` has no barcode). The existing
  'Pantry row actions' and 'Pantry attach barcode' describes must stay green unchanged.
- [x] Add the #61 unmount-mid-add test (Review DD-2), reusing Step 6's `renderPantry` return value:
  `const { unmount } = await renderPantry();`. `const deferred = createDeferred<GroceryListItem>();
  mockedGrocery.createGroceryItem.mockReturnValueOnce(deferred.promise);` (the module-scope helper
  Step 5 hoisted). Click `await screen.findByRole('button', { name: 'Add to Grocery List: Ragu
  Sauce' })` (it renders only after the grocery-list load settles, as in the row-actions test
  above), call `unmount()`, then resolve the promise and flush it (`await
  act(async () => { deferred.resolve(productLine(sauceProduct)); })`). Assert `getGroceryItems` was
  called exactly once (the initial load): without `_Pantry`'s `mountedRef` guard (L197) the reload
  would make it twice. No console assertion (React 19 does not warn on a state update after
  unmount).
- [x] Run `npx vitest run frontend/components/Pantry/__tests__/Pantry.test.tsx`, `npm run typecheck`
  and `npm run lint`. All must be green.

### 8. Verify All Tests Pass - COMPLETE (2026-12-13)
Run the full test suites to confirm nothing is broken.

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all integration tests pass (5 expected skips).
- [x] Run `npm run test` and confirm all UI/functional tests pass.
- [x] Run `npm run typecheck` and `npm run lint` and confirm zero errors.
- [x] Run `npm run build` (only the >500 kB chunk warning is expected).
- [x] Grep checks:
  - `grep -n "saveProductLinks\|useProductEditFields\|ProductEditFields" frontend/components/Pantry/EditPantryItemModal.tsx`
    hits.
  - `grep -nE '^const (errorReason|asSentence|withSavedNote)\b|^type SaveProgress\b|ingredientsAPI\.(createIngredient|updateIngredient)' frontend/components/Pantry/ScanModal/_ScanModal.tsx || true`
    prints nothing, and
    `grep -n "resolveIngredientLink(" frontend/components/Pantry/ScanModal/_ScanModal.tsx` hits
    (the thin `resolveIngredient` wrapper).
- [x] Investigate and fix any failures before marking the plan finished. Record the commands and
  their results in the Verification log.
- [x] Copy the manual checks below verbatim into your final report.

**Manual checks (for the user at the merge gate):**
These are the user's merge-gate list, kept in this plan file; the final-report copy is a
convenience, and safety does not depend on it reaching the user, since the checks write only to the
worktree's own database (Review pass 2 DD-6).
- Run them from this worktree against its own freshly seeded `backend/M4I.db` (the worktree has
  none, so the first backend start seeds one); never copy the live `M4I.db` in. First confirm
  nothing else listens on :8000 or :5173 (stop the main checkout's dev servers). The checks write
  only to this throwaway database.
- Set-up: `npm run dev:all` from this worktree, then create a store in Utils → Stores and add the
  seeded Ragu row (Old World Style Traditional Spaghetti Sauce, or any seeded row) to the grocery
  list.
- Pantry tab, pencil on the row whose product you added to the grocery list in set-up: the Store select and Ingredient fields show the product's current
  values, and the "applies to every pantry row" note is visible.
- Set a store and save, then open Groceries: the grocery line of that product sorts under the new
  store.
- Change only the quantity: the save works as before.
- Press Escape or click outside the modal: it closes, and focus returns to the row's pencil.
- With a screen reader, open the pencil and the Ingredient list: the options are still announced
  although the list renders outside the dialog (U13, Review pass 3 DD-1).

## Verification log
- Step 1 (2026-12-13): `npm ci --cache "$TMPDIR/npm-cache"` added 384 packages, 0 vulnerabilities
  (esbuild postinstall skipped by npm allowScripts; vitest/typecheck unaffected). `backend/.venv`
  created with Python 3.12.11; requirements installed. Baseline on the untouched tree: pytest 773
  passed, 5 skipped (expected DailyNote), 0 failed; vitest 44/44 files, 623/623 tests; typecheck
  0 errors; lint 0 errors, 0 warnings.
- Step 2 (2026-12-13): Red confirmed (`productSave.test.ts` failed to import the missing module).
  Green: `npx vitest run frontend/lib/__tests__/productSave.test.ts frontend/components/Pantry/ScanModal`
  3 files, 135/135 tests (productSave 28/28); typecheck 0 errors; lint 0 errors. One wording
  change from verbatim: `resolveIngredientLink`'s update comment now says "before the product
  write; if this fails, the product is untouched" (true for both the create and edit callers).
- Step 3 (2026-12-13): `npx vitest run frontend/components/Pantry` 4 files, 173/173 tests, no test
  edits; typecheck 0 errors; lint 0 errors, 0 warnings. Dead-import grep on `ProductEditForm.tsx`
  (`labelClasses|NO_INGREDIENT|useIngredientLink|productLabel|IngredientLinkFields`) prints nothing.
- Step 5 (2026-12-13): Red confirmed (4 new tests failed against the stock-only modal; 44 passed).
  Green: `npx vitest run frontend/components/Pantry` 4 files, 178/178 tests; typecheck 0 errors;
  lint 0 errors, 0 warnings.
- Step 6 (2026-12-13): Red confirmed: 14 new/updated tests failed against Step 5; **qty-only edit**
  and **U9 Escape with the listbox open** passed as predicted (the listbox Escape needed no
  `defaultPrevented` guard). Green: `npx vitest run frontend/components/Pantry` 4 files, 193/193
  tests (ScanModal.test uses the moved `@/test-utils/ingredientLinkQueries` helpers); typecheck 0
  errors; lint 0 errors, 0 warnings. The earlier "_(unverified: no node_modules in worktree)_"
  notes in Step 6 are now verified.
- Step 7 (2026-12-13): added 'row actions still work after a product edit' (edit-modal describe)
  and 'skips the grocery reload when the add settles after unmount' (Pantry row actions describe).
  `npx vitest run frontend/components/Pantry/__tests__/Pantry.test.tsx` 65/65; typecheck 0 errors;
  lint 0 errors, 0 warnings. Mutation check: deleting `_Pantry.tsx`'s post-add `mountedRef` guard
  makes the unmount test fail (`getGroceryItems` called 2 times); file restored.
  Review fixes: the unmount test asserts the add started before `unmount()`; the post-edit test
  waits for the post-add grocery refetch, then asserts the Attach barcode button is enabled. Re-run
  65/65, typecheck and lint clean.
- Step 8 (2026-12-13): `cd backend && .venv/bin/pytest` 773 passed, 5 skipped (expected
  DailyNote), 0 failed (1 third-party starlette/anyio DeprecationWarning). `npm run test` 45/45
  files, 673/673 tests. `npm run typecheck` 0 errors; `npm run lint` 0 errors, 0 warnings.
  `npm run build` succeeded; the only warning is the >500 kB chunk-size one. Grep gates:
  `EditPantryItemModal.tsx` hits `saveProductLinks` (L13, L165), `useProductEditFields` (L19,
  L63) and `ProductEditFields` (L21, L289); the `_ScanModal.tsx` leftover-helper grep prints
  nothing; `resolveIngredientLink(` hits `_ScanModal.tsx` L427. No failures to fix.

## Status
finished: true
