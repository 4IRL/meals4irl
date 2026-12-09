> **STATUS: Merged** `fd94c30` (#56). Frozen — historical record, do not edit.
> **Outcome:** F13: the Groceries tab (store-ordered list, check-off with 15 s Undo, up/down reorder instead of drag-and-drop per DD-1, manual add, generate notices) and Pantry's "Add to Grocery List". F14 hooks its restock into this check-off; F34 adds delete + qty edit.

# Groceries Tab (F13)

## Summary
Replace the static `sampleGrocery` mock with the real standing grocery list (F11 API, F12
generation). The Groceries tab lists one line per Product or Ingredient, sorted by store order,
with store pills and store filter chips. It supports one-tap check-off with Undo, up/down reorder
that writes `product.storeOrder`, and manual add over Products and Ingredients. The planner gets a
"Generate grocery list" action for the visible week, which jumps to the tab and shows the F12
notices. The pantry's "Add to Grocery List" button goes live. Frontend only: the backend contract
is complete (F11 #39, F12 #49, F18 #30, F19 #52, F20 #54).

**Sizing.** 5/14 (surfaces 1: API client + UI; unknowns 0: owner chose buttons over a DnD
library, DD-1; data 0; gates 2: real-phone and kiosk human check; test-infra 0; coupling 1:
reads the F11/F12 contracts; capabilities 1) → **M**; split check pass (10 steps, no L/XL
trigger, one gate).

**Owner-approved delta from META-PLAN's Expected end state.** "Drag-and-drop reorders lines"
ships as **up/down move buttons** (DD-1). Reconsidering DnD after the household has used the list
is a deferred follow-up for the fold-back to record (see *Deferred*).

## Research Findings
- **Backend is complete; no backend change.** Endpoints (trailing-slash literals exactly as
  written, invariant 10): `GET /grocery_items/` (`include_checked` bool, default false; ordered
  by id), `POST /grocery_item` (upsert: sets qty/unit, never sums, unchecks, `source=manual`;
  **200**), `PUT /grocery_item/{id}` (`{qty?, unit?, checked?}`; `checked` alone keeps `source`),
  `DELETE /grocery_item/{id}`, `POST /grocery_items/generate?start_date=YYYY-MM-DD` (no body;
  `lines` holds only the lines this run wrote, so the client must refetch the list),
  `PUT /product/{id}` (a partial `{storeOrder}` works; null allowed), `GET /products/`,
  `GET /ingredients/`, `GET /stores/` (sorted by name; no search params anywhere, so filter
  client-side).
- **Wire shapes** (backend/models/grocery_list_item.py): `GroceryListItemPublic {id, product_id|null,
  ingredient_id|null, qty, unit|null, checked, source: 'generated'|'manual', product: ProductPublic|null,
  ingredient: IngredientPublic|null}`; `GroceryGenerateResult {lines, manualConflicts:
  [{grocery_item_id, product_id|null, ingredient_id|null, qty, neededQty, unit|null}], unresolved:
  [{ingredient_id, recipe_id|null, qty|null, unit|null, reason}], sufficient, reset: number[]}`.
  The embedded product carries `store_id`/`storeOrder`, not the Store, so store name/color come
  from `storesAPI.getStores()`. Frontend `Product` already has `store_id`/`storeOrder` and
  `ProductUpdate` has `storeOrder` (the `Product` / `ProductUpdate` interfaces in frontend/types/MealPlanTypes.ts);
  `productsAPI.updateProduct(id, ProductUpdate)` exists.
- **Patterns:** API classes are `class XAPI extends BaseAPI` exported as a singleton
  (`export const storesAPI = new StoresAPI()`); date query strings use
  `date.toLocaleDateString('en-CA')` (mealPlanAPI.getMealPlansDateBounded). Components use plain
  `useState`/`useEffect`; `_Pantry.tsx` is the model for loading / initial-error / stale-notice /
  `actionBusy` / `actionError`. Tailwind dark theme; `lucide-react` icons; no chip, toast or
  Undo component exists anywhere yet. `react-refresh/only-export-components` warns, so helpers go
  in `frontend/lib/`, not component files.
- **Impact:** `sampleGrocery` (the `export const sampleGrocery` in frontend/assets/database.ts) is
  used only by M4I.tsx (its import and `renderGroceriesTab`); the placeholder `GroceryItem`
  interface in MealPlanTypes.ts is used only by database.ts (its top import and `sampleGrocery`'s
  type).
  M4I renders only the active tab (`renderActiveTab` switch), so tabs remount on every switch
  and the Groceries tab refetches on each visit. The planner week is `dateWeekStartsWith` from
  `MealPlannerStates()` (the `dateWeekStartsWith` `useState` in _MealPlannerStates.tsx: the
  current week's Sunday, clock time kept; no week selector), destructured at the top of
  `MealPlanner` in _MealPlanner.tsx. The pantry placeholder button is the
  `{/* Placeholder: the grocery engine is a future plan */}` block (the `aria-disabled` button)
  in `_Pantry.tsx`'s row actions inside `filteredPantryItems.map`, and Pantry.test.tsx's test
  `keeps "Add to Grocery List" as a tooltipped placeholder` asserts its placeholder title (must be
  rewritten). NavBar.tsx's 4th button checks `view === 'groceries'`
  (confirmed bug).
- **Tests:** Vitest + jsdom + RTL 16 + user-event 14 + jest-dom. API tests stub global fetch with
  a local `fetchResponse(status, body)` helper (frontend/api/__tests__/storesAPI.test.ts);
  component tests `vi.mock('@/api/xAPI', () => ({ xAPI: { fn: vi.fn() } }))` + `vi.mocked`.
  Date pinning: `vi.useFakeTimers({ toFake: ['Date'] })` + `vi.setSystemTime(...)` in
  try/finally (ScanModal.test.tsx, test `falls back to today when "Stocked on" is cleared`). Fixtures are inline per file. Any component that newly
  imports `groceryAPI` needs a `vi.mock('@/api/groceryAPI', …)` in that component's existing test
  file (Pantry.test.tsx, MealPlanner.test.tsx, M4I.test.tsx).

## Design decisions

- **DD-1 Reorder mechanism.** **Chosen:** up/down move buttons, no new dependency; reconsider DnD
  after real use (asked, dd-261205-033).
- **DD-2 Reorder under "All".** **Chosen:** no grouping or headers under "All". A move is
  store-aware: "up" moves a line above its previous **same-store** line and "down" below its next
  same-store line, skipping other stores' lines. storeOrder changes only relative to the same
  store. A button with no same-store neighbour in that direction is disabled (asked,
  dd-261205-034). The renumber covers the store's full product sequence from the catalog, not
  only its listed lines (DD-32).
- **DD-3 Generate notices.** **Chosen:** M4I holds the last generate result and switches to the
  Groceries tab, which shows the notices until dismissed or replaced (asked, dd-261205-035).
- **DD-4 storeOrder writes.** **Chosen:** after a move, renumber that store's full product
  sequence (every catalog product with that `store_id`, listed or not, DD-32) 1..n in its new
  order, send `PUT /product/{id}` `{storeOrder}` only for products whose value changed, then
  refetch (asked, dd-261205-036).
- **DD-5 NavBar.** **Chosen:** fix the Utilities active-state bug and make the bar fit a 360 px
  phone (asked, dd-261205-037).
- **DD-6 Pantry add when already listed.** **Chosen:** the row's "Add to Grocery List" button is
  **hidden** while that Product has an unchecked grocery line; otherwise it POSTs qty 1 (one
  container) (asked, dd-261205-038).
- **DD-7 Store-less product lines.** **Chosen:** product lines whose Product has no `store_id`
  sit with the ingredient-only lines at the top, under every store filter, with no move buttons
  (asked, dd-261205-039).
- **DD-8 (U2) Check-off.** **Chosen:** check-off runs at once and offers Undo for 15 s; no
  confirmation (assumed: dd-policy, dd-261205-040, rule U2; U3 lifetime: Undo disabled while
  in flight, replaced by a newer check-off, a failed Undo shows the error and reloads).
- **DD-9 (U6) Pending locks.** **Chosen:** tab-wide: while any check-off, Undo or move is in
  flight, every check-off and move button on the tab (and the Undo button) is disabled, so two
  moves never renumber from a stale order (assumed: dd-policy, dd-261205-041, rule U6; scope
  widened from per-line by DD-17).
- **DD-10 (U7) Errors.** **Chosen:** a failed reload keeps the list on screen with the error
  above it; a failed row action leaves the row as it was and shows the error (assumed:
  dd-policy, dd-261205-042, rule U7).
- **DD-11 (U8) Empty/loading.** **Chosen:** "No grocery items yet." empty state; filter chips
  and add controls appear once data has loaded; no empty-state flash during a refetch (assumed:
  dd-policy, dd-261205-043, rule U8).
- **DD-12 (U13) Filter chips.** **Chosen:** store filter = a labelled group (`role="group"`,
  `aria-label="Filter by store"`) of buttons with `aria-pressed`; per-line controls carry
  distinguishing labels ("Check off Milk", "Move Milk up") (assumed: dd-policy, dd-261205-044,
  rule U13).
- **DD-13 (U14) Targets.** **Chosen:** every tap target on the tab is at least 48 × 48 px
  (`min-h-12 min-w-12`) (assumed: dd-policy, dd-261205-045, rule U14).
- **DD-14 (U17) Filter persistence.** **Chosen:** the selected store filter survives check-off,
  Undo, moves, manual add and refetch within the visit (assumed: dd-policy, dd-261205-046,
  rule U17).
- **DD-15 Cross-store order under "All".** **Chosen:** interleave: store-assigned product lines
  sort by `storeOrder` across all stores (null first), ties broken by store name, then product
  name, then line id (asked, dd-261206-001).
- **DD-16 Props timing.** **Chosen:** step 3 renders `<Groceries />` with no props and adds no M4I
  state; step 6 adds the `generateResult`/`onDismissGenerateResult` props, M4I's
  `useState<GroceryGenerateResult | null>` and its import (assumed: dd-policy, dd-261206-002).
- **DD-17 Row-write lock scope.** **Chosen:** one tab-wide `rowWritePending: boolean` replaces a
  per-line lock; while any check-off, Undo or move is in flight every check-off and move button is
  disabled (assumed: dd-policy, dd-261206-003).
- **DD-18 Written-lines notice.** **Chosen:** when `generateResult.lines.length > 0` the notices
  region also says "Grocery list updated: N lines added or updated." (asked, dd-261206-004).
- **DD-19 Manual add of a listed item.** **Chosen:** the add form hides Products/Ingredients that
  already have an unchecked line in the loaded list; checked lines don't count (asked,
  dd-261206-005).
- **DD-20 Catalog load failure.** **Chosen:** products and ingredients load in their own
  `loadCatalog` (latest-wins), separate from `loadList`; on failure the add form is replaced by
  "Couldn't load products and ingredients." with a Retry button, and the list and check-off keep
  working; move buttons stay disabled until the catalog loads, since a move renumbers from it
  (DD-32) (asked, dd-261206-006).
- **DD-21 Human-verification hand-off.** **Chosen:** no executor box copies the checks into a
  final report; the `## Status` line records the gate and the `/run-feature` orchestrator includes
  the *Human verification* checks in its Phase B verification brief (assumed: dd-policy,
  dd-261206-007).
- **DD-22 Pantry button name.** **Chosen:** `aria-label="Add to Grocery List: <product name>"`,
  containing the visible label (assumed: dd-policy, dd-261206-008).
- **DD-23 Line unit vocabulary.** **Chosen:**
  `export const ingredientLineUnitOptions = containerUnitOptions;` with the mirror comment (asked,
  dd-261206-009).
- **DD-24 `ingredientOptionLabel` home.** **Chosen:** move it to `frontend/lib/ingredients.ts`; the
  hook imports and re-exports it so existing importers keep working (asked, dd-261206-010).
- **DD-25 `formStyles` home.** **Chosen:** move `frontend/components/Pantry/formStyles.ts` to
  `frontend/components/shared/formStyles.ts` and update its importers (asked, dd-261206-011,
  owner chose option 2).
- **DD-26 Failure/lock-path tests (step 4).** **Chosen:** Red tests for a failed Undo, Undo
  disabled while pending, a failed move, and all row buttons locked during a move (assumed:
  dd-policy, dd-261206-012).
- **DD-27 M4I persistence tests (step 6).** **Chosen:** the result survives a switch to Pantry and
  back, a second result replaces it, dismiss clears it (assumed: dd-policy, dd-261206-013).
- **DD-28 Add-form behaviour tests (step 5).** **Chosen:** Red tests for the 8-result cap, Enter
  submits, focus leaves the form after a successful add, and the pending lock (assumed:
  dd-policy, dd-261206-014).
- **DD-29 (U8) Filtered-empty state.** **Chosen:** "Nothing for <store name> on the list." when a
  store filter leaves no visible line in a non-empty list; "No grocery items yet." only for an
  empty list (rule U8, dd-261206-015).
- **DD-30 (U14) Pantry button target.** **Chosen:** the pantry "Add to Grocery List" button gets
  `min-h-12` (rule U14, dd-261206-016).
- **DD-31 Move batch settling.** **Chosen:** `handleMove` sends its PUTs with
  `Promise.allSettled`; after every PUT settles it reloads the list and the catalog once
  (`loadList()` and `loadCatalog()` together, DD-37) and only then releases
  `rowWritePending`; if any result is rejected, the row error takes the first rejection's message
  (assumed: dd-policy, dd-261206-017).
- **DD-32 Renumber scope.** **Chosen:** `planMove` takes the loaded catalog products and
  renumbers the store's **full** product sequence (catalog products with that `store_id`, sorted
  by `storeOrder ?? -Infinity`, then `productLabel`, then id); the moved product is reinserted just
  before (up) / after (down) its nearest **listed** same-store neighbour; only changed entries are
  PUT. Move buttons are disabled while the catalog is loading or failed (DD-20's catalog error
  shows) (asked, dd-261206-018).
- **DD-33 Failed check-off.** **Chosen:** a failed check-off also calls `loadList()`, like a failed
  Undo or move; the row error is kept and shows if the line is still listed (assumed: dd-policy,
  dd-261206-019).
- **DD-34 (U8) Notices timing.** **Chosen:** the notices region renders only after the first
  `loadList` and `loadCatalog` attempts have both settled (success or failure), so names never
  flash from a fallback (`Item #<id>`) to the real name (rule U8, dd-261206-020).
- **DD-35 (U7) Row error lifetime.** **Chosen:** `rowError` clears when the user starts another row
  action (check-off, Undo or move) or changes the store filter (rule U7, dd-261206-021).
- **DD-36 Generate week.** **Chosen:** no code change; Generate uses `dateWeekStartsWith`, fixed
  when the planner mounts; the planner week selector is intaken via `/new-feature` at F13's
  fold-back (asked, dd-261206-022; see *Deferred*).
- **DD-37 Catalog refresh after a move.** **Chosen:** after a move's PUTs settle, `handleMove`
  runs `await Promise.allSettled([loadList(), loadCatalog()])` before releasing
  `rowWritePending`, so the next move renumbers from post-move `storeOrder` values (a stale
  catalog makes a second move in the same store PUT the wrong set or nothing). If that catalog
  reload fails, `catalogError` is set and every move button stays disabled (DD-20/DD-32 gating)
  until a Retry succeeds; the list and check-off keep working. Check-off, Undo and manual add
  never change `storeOrder`, so they reload only the list (assumed: dd-policy, dd-261206-023).
- **DD-38 Failed-refetch test placement.** **Chosen:** the "failed refetch keeps the lines and
  shows the error above them" test (DD-10, U7) lives in step 4, triggered by a check-off whose
  follow-up `getGroceryItems` rejects; step 3 has no second-load trigger (its Retry exists only
  for an initial-load failure), while step 3's Green still keeps `lines` on a later failure
  (assumed: dd-policy, dd-261206-024).
- **DD-39 Generate resolving while Groceries is mounted.** **Chosen:** Reload the list when a new
  generate result arrives while mounted (overturned at review; was assumed dd-261206-025).
- **DD-40 Late generate result after leaving Meals.** **Chosen:** no code change; when a generate
  succeeds after the user has left Meals for Pantry or Utils, M4I still always switches to
  Groceries (DD-3 kept; owner chose "Always jump") (asked, dd-261206-026).

**Sort spec (DD-2, DD-7, DD-15), one function used by every view.** Section 1, *unordered*:
ingredient-only lines and store-less product lines, sorted by display name (case-insensitive),
then id. Section 2, *store lines*: key `(storeOrder ?? -Infinity, storeName, productName, id)`,
productName = `productLabel(product)`, keys compared with `<` / `>` (never subtraction). A move
renumbers the store's full catalog product sequence, not only the listed lines (DD-4, DD-32).
Under a store filter: section 1 plus only that store's lines (so the key reduces to storeOrder).
A store id missing from `GET /stores/` (deleted race) is treated as store-less.

## Steps

### 1. Grocery types, unit vocabulary and `groceryAPI`
Add the wire mirrors and the API client, test-first.

**To-do:**
- [x] In `frontend/assets/constants.ts`, below `containerUnitOptions` (it is already
  `[...massUnitsWithoutX, ...volumeUnits, ...countUnits] as const`), add
  `export const ingredientLineUnitOptions = containerUnitOptions;` with a comment that it mirrors
  backend `IngredientLineUnit` (mass | volume | `ea`, invariant 6) and is the same vocabulary as a
  product's container unit, so the two cannot drift (DD-23).
- [x] In `frontend/types/MealPlanTypes.ts`, **delete** the placeholder `GroceryItem` interface and
  its comment and add, as wire mirrors (comment: mirrors
  backend/models/grocery_list_item.py):
  `export type IngredientLineUnit = typeof ingredientLineUnitOptions[number];`
  `export type GrocerySource = 'generated' | 'manual';`
  `export interface GroceryListItem { id: number; product_id: number | null; ingredient_id: number | null; qty: number; unit: IngredientLineUnit | null; checked: boolean; source: GrocerySource; product: Product | null; ingredient: Ingredient | null; }`
  `export interface GroceryListItemCreate { product_id?: number; ingredient_id?: number; qty: number; unit?: IngredientLineUnit; }` (exactly one target; product lines send no unit, ingredient lines must)
  `export interface GroceryListItemUpdate { qty?: number; unit?: IngredientLineUnit; checked?: boolean; }` (never null)
  `export interface GroceryManualConflict { grocery_item_id: number; product_id: number | null; ingredient_id: number | null; qty: number; neededQty: number; unit: string | null; }`
  `export interface GroceryUnresolved { ingredient_id: number; recipe_id: number | null; qty: number | null; unit: string | null; reason: string; }`
  `export interface GroceryGenerateResult { lines: GroceryListItem[]; manualConflicts: GroceryManualConflict[]; unresolved: GroceryUnresolved[]; sufficient: boolean; reset: number[]; }`.
  Add `ingredientLineUnitOptions` to the existing named import from `@/assets/constants` at the
  top of the file. Refresh any top-of-file note that mentions the old placeholder.
- [x] In `frontend/assets/database.ts`, delete the `sampleGrocery` export and
  drop `GroceryItem` from the file's top import (remove the import entirely if nothing else is left
  in it).
- [x] In `frontend/components/M4I.tsx`, so the tree still compiles after the deletions: remove the
  `sampleGrocery` import, `getUrgencyColor`, `renderGroceriesTab` and the now-unused
  `Plus` import from `lucide-react`; make `case 'groceries':` temporarily return
  `<p className="text-gray-400">Groceries</p>` (step 3 replaces it). Keep `JSX` (still used by
  `renderActiveTab`).
- [x] **Red:** create `frontend/api/__tests__/groceryAPI.test.ts` copying storesAPI.test.ts's
  `fetchResponse` / `vi.stubGlobal('fetch', …)` idiom. Assert URL + method + body for:
  `getGroceryItems()` → `/api/grocery_items/` (no method, no query); `getGroceryItems(true)` →
  `/api/grocery_items/?include_checked=true`; `createGroceryItem({product_id: 3, qty: 1})` →
  POST `/api/grocery_item` with that JSON body; `updateGroceryItem(5, {checked: true})` → PUT
  `/api/grocery_item/5`; `deleteGroceryItem(5)` → DELETE `/api/grocery_item/5`;
  `generateGroceryList(new Date(2026, 11, 6, 15, 30))` → POST
  `/api/grocery_items/generate?start_date=2026-12-06` (local date, clock time ignored); and that a
  409 rejects with an `APIError` whose `status` is 409 and message is the backend `detail`. Run
  `npx vitest run frontend/api/__tests__/groceryAPI.test.ts`; confirm it fails (module missing).
- [x] **Green:** create `frontend/api/groceryAPI.ts`: `class GroceryAPI extends BaseAPI` with
  `getGroceryItems(includeChecked = false): Promise<GroceryListItem[]>`,
  `createGroceryItem(item: GroceryListItemCreate): Promise<GroceryListItem>`,
  `updateGroceryItem(id: number, update: GroceryListItemUpdate): Promise<GroceryListItem>`,
  `deleteGroceryItem(id: number): Promise<GroceryListItem>`,
  `generateGroceryList(startDate: Date): Promise<GroceryGenerateResult>` (query
  `start_date=${startDate.toLocaleDateString('en-CA')}`, method POST, no body); export
  `export const groceryAPI = new GroceryAPI();`. Comment the upsert semantics on create.
- [x] Verify: `npx vitest run frontend/api/__tests__/groceryAPI.test.ts frontend/components/__tests__/M4I.test.tsx && npm run typecheck && npm run lint`. COMPLETE (2026-12-06): 2 files / 12 tests; full vitest 36 files / 423 tests; typecheck and lint clean.

### 2. Pure ordering helpers (`frontend/lib/groceries.ts`)
Encode the sort spec and the store-aware move in pure, unit-tested functions.

**To-do:**
- [x] Move `ingredientOptionLabel` into `frontend/lib/` so `lib/groceries.ts` never imports from
  `hooks/` (DD-24): cut its definition from `frontend/hooks/useIngredientLink.ts` and add it,
  exported and unchanged, to `frontend/lib/ingredients.ts` (`Ingredient` is already imported
  there). In `useIngredientLink.ts`, add `ingredientOptionLabel` to its existing
  `from '@/lib/ingredients'` import (the hook still calls it when building its options) and
  re-export it with `export { ingredientOptionLabel };`, so the current importers keep working
  unchanged: `frontend/components/Pantry/ScanModal/_ScanModal.tsx` and
  `frontend/components/Pantry/ScanModal/IngredientLinkFields.tsx` (the only two, per
  `grep -rn ingredientOptionLabel frontend --include=*.ts --include=*.tsx`). Verify:
  `npx vitest run frontend/components/Pantry frontend/lib && npm run typecheck && npm run lint`
  (no behaviour change; existing tests pass).
- [x] **Red:** create `frontend/lib/__tests__/groceries.test.ts` with inline fixtures (two stores
  "Aldi" id 1 and "Costco" id 2; product lines with mixed `storeOrder` incl. null; one
  ingredient-only line; one store-less product line). Cover:
  `groceryLineName(line)` (product: `productLabel(product)` from `@/lib/products`; ingredient:
  `ingredientOptionLabel(ingredient)` from `@/lib/ingredients`; fallback
  `Item #<id>`); `lineStoreId(line, storeIds: Set<number>)` (null for ingredient lines, store-less
  products and unknown store ids); `sortGroceryLines(lines, stores)` (section 1 first by name; then
  interleaved by `storeOrder ?? -Infinity`, store name, product name (`productLabel`), id: e.g.
  Aldi#1, Costco#1, Aldi#2; two null-`storeOrder` lines of one store sort by product name then id,
  e.g. products "Ant" id 3, "Zed" id 5, "Zed" id 4 (same container) sort Ant#3, Zed#4, Zed#5; a
  product line whose `store_id` is not in `stores` (e.g. 99) sorts into section 1);
  `filterGroceryLines(sorted, storeId: number | null, stores)` (null = All; a store keeps
  section 1 + that store's lines; `stores` is needed so an unknown-store line stays in section 1);
  `planMove(sorted, lineId, 'up' | 'down', stores, products: Product[])` (`products` = the loaded
  catalog) returning `null` when the line is unordered, has no same-store neighbour line in
  `sorted` in that direction, or its product or that neighbour's product is missing from
  `products`; else `{ productId: number; storeOrder: number }[]` built from the store's **full
  product sequence** (DD-4, DD-32): every catalog product with that `store_id`, sorted by
  `storeOrder ?? -Infinity`, then `productLabel`, then id; the moved product is taken out and
  reinserted just before (up) / just after (down) the product of its nearest **listed** same-store
  neighbour (the previous / next same-store line in `sorted`), the whole sequence is renumbered
  1..n, and only entries whose value differs from the product's current `storeOrder` (null counts
  as differing) are returned. Cases (store Aldi; listed = has a line in `sorted`):
  catalog A(1) B(2) C(3) D(4), A and D listed: D up → `[D=1, A=2, B=3, C=4]` (all four change:
  unlisted B and C keep their relative order); A down → `[B=1, C=2, D=3, A=4]`; A up → null (top
  listed line); D down → null (bottom listed line). Catalog A(1) B(2) C(3) D(4), B and C listed:
  C up → `[C=2, B=3]` only (A and D unchanged, not returned). Moving Aldi#2 up past an
  interleaved Costco line targets Aldi#1, not the Costco line (DD-2). Null-ordered: catalog
  Nut(null) Apple(1) Bread(2), Nut and Bread listed: Bread up → `[Bread=1, Nut=2, Apple=3]`.
  Duplicate/fractional: catalog Apple(1) Bread(1) Cheese(1.5), Apple and Cheese listed: Cheese up
  → `[Cheese=1, Apple=2, Bread=3]`. The unknown-store (99) line → null in both directions. A line
  whose product is not in `products` → null. Sort keys are compared with `<` / `>`, never by
  subtraction (`-Infinity - -Infinity` is `NaN`, which breaks the comparator), in both
  `sortGroceryLines` and the sequence sort.
  `canMove(sorted, lineId, dir, stores, products): boolean` mirrors `planMove !== null`.
  Run `npx vitest run frontend/lib/__tests__/groceries.test.ts`; confirm failure.
- [x] **Green:** implement those exports in `frontend/lib/groceries.ts` (imports: `GroceryListItem`,
  `Product`, `Store` types; `productLabel` from `@/lib/products`; `ingredientOptionLabel` from
  `@/lib/ingredients`). Pure: no React, no API calls.
- [x] Verify: `npx vitest run frontend/lib/__tests__/groceries.test.ts && npm run typecheck && npm run lint`. COMPLETE (2026-12-06): groceries.test.ts 23 tests; full vitest 37 files / 446 tests; typecheck and lint clean. Review fixes: `planMove` also returns null when the catalog puts the moved or target product in another store, or when a stale list order makes the move a no-op (empty update list); non-finite `storeOrder` sorts as -Infinity.

### 3. Groceries tab: list, store pills, filter chips, states
Render the real list and wire it into M4I.

**To-do:**
- [x] **Red:** create `frontend/components/Groceries/__tests__/Groceries.test.tsx` mocking
  `@/api/groceryAPI` (`getGroceryItems`, `createGroceryItem`, `updateGroceryItem`,
  `generateGroceryList`), `@/api/storesAPI` (`getStores`), `@/api/productsAPI` (`getProducts`,
  `updateProduct`), `@/api/ingredientsAPI` (`getIngredients`). Render through a local
  `renderGroceries()` helper that renders `<Groceries />` with **no props** (step 6 adds the
  props and extends this one helper, DD-16); every test in this file, steps 4 and 5 included,
  renders through it, never `<Groceries />` directly, so the props step 6 makes required never
  break a test's typecheck. Start the file's top-level `beforeEach` with `vi.resetAllMocks()`
  (Vitest 4's `vi.clearAllMocks()` and `vi.restoreAllMocks()` keep a `vi.fn()`'s persistent and
  `*Once` implementations, so a deferred or rejecting mock set by one test would leak into the
  next), then set every default: `getProducts` and `getIngredients` `mockResolvedValue([])`,
  `getStores` the two-store fixture, `getGroceryItems` the fixture list, and
  `updateGroceryItem`, `updateProduct` and `createGroceryItem` `mockResolvedValue(...)` with a
  minimal object of the right type (`generateGroceryList` is never called by the tab), so a
  test that does not care about them never gets `undefined`, a leaked deferred or a leaked
  rejection. Step 4's `loadCatalog` therefore needs no edits to the step 3 tests; step 4's
  `describe` adds its own `beforeEach` (it runs after this one) that sets `getProducts` to the
  catalog fixture, so move buttons are enabled wherever a step-4 test expects them. Tests: shows
  "Loading..." then lines in the step-2 sort order; product line qty shows `formatQty(qty)` + `x`
  (containers, e.g. `2x`), ingredient line shows `formatQtyUnit(formatQty(qty), unit)` (`ea` displays as `x`,
  never the text `ea`); a store line shows a pill with the store name which
  satisfies `toHaveStyle({ backgroundColor: '<store hex>' })` (jest-dom normalises hex vs
  jsdom's `rgb()`); the chip group `getByRole('group', {name: 'Filter by store'})`
  holds "All" + one chip per store with `aria-pressed`; pressing "Costco" hides Aldi lines but keeps
  ingredient and store-less lines; empty list shows "No grocery items yet."; with a list whose
  only lines are Aldi lines (no ingredient or store-less lines), pressing "Costco" shows "Nothing
  for Costco on the list." and **not** "No grocery items yet." (DD-29, rule U8); an initial-load
  failure shows the error with a Retry button (the failed-refetch case needs a second load, which
  step 4's check-off adds, so its test lives in step 4, DD-38). Run; confirm failure.
- [x] **Green:** create `frontend/components/Groceries/_Groceries.tsx` (default export
  `Groceries`; **no props yet**: step 6 adds `generateResult`/`onDismissGenerateResult`, since
  props unused before then fail `@typescript-eslint/no-unused-vars`, DD-16).
  State: `lines`, `stores`, `loading` (true initially), `error`, `storeFilter: number | null`.
  `loadList = useCallback(async () => …)` loads `groceryAPI.getGroceryItems()` and
  `storesAPI.getStores()` with a latest-wins sequence ref as `_Pantry.tsx`'s `fetchSeqRef`; on a
  failure after the first load keep `lines` and set `error`. Effect runs it on mount. Layout,
  mobile-first: the root `div` is `h-full flex flex-col overflow-hidden` (as `_Pantry.tsx` and the
  old mock; M4I's `<main>` is `overflow-hidden`); the header, the notices region (step 6), the
  `role="status"` Undo region (step 4), the catalog error (step 4) / add form (step 5), and the
  chip row sit above a list
  wrapper `flex-grow min-h-0 overflow-y-auto`, so only the rows scroll. Header row "Grocery List"; chip row (`flex flex-wrap gap-2`, chips
  `min-h-12 px-4 rounded-full`, pressed = `bg-indigo-600`); list of rows (`flex items-center gap-2`
  cards, name wraps with `[overflow-wrap:anywhere]` per U15, pill
  `<span data-store-pill className="px-2 py-0.5 rounded-full text-xs" style={{ backgroundColor: store.color }}>{store.name}</span>`).
  Uses `sortGroceryLines` / `filterGroceryLines` / `groceryLineName` from step 2 and
  `formatQty` / `formatQtyUnit` from `@/lib/format`. Every button on the tab (store chips,
  check-off, move, Undo, Dismiss, Retry, Add, each add-search result row) gets
  `min-h-12 min-w-12` (DD-13). Empty states (DD-29, rule U8): when `lines` is empty, "No grocery
  items yet."; when `lines` is non-empty but the store filter leaves no visible line, "Nothing for
  <store name> on the list.".
- [x] In `frontend/components/M4I.tsx`: import `Groceries from './Groceries/_Groceries'`;
  `case 'groceries':` returns `<Groceries />` (no props and no new M4I state in this step; step 6
  adds the `generateResult` state, its `GroceryGenerateResult` import and the props, DD-16).
- [x] In `frontend/components/__tests__/M4I.test.tsx`, mock `@/components/Groceries/_Groceries`
  with a stub that records it rendered (as the Pantry stub records its props: a module-level
  object the stub writes to, e.g. `groceriesProps`, assigned the whole props object, and cleared
  in the file's existing top-level `beforeEach` next to `pantryProps`, so no test reads the
  previous test's props; the file adds no API mock, so no other reset is needed) and add a
  test: clicking the Groceries tab renders the stub (it receives no `generateResult` prop in this
  step).
- [x] Verify: `npx vitest run frontend/components/Groceries frontend/components/__tests__/M4I.test.tsx && npm run typecheck && npm run lint`. COMPLETE (2026-12-06): Groceries.test.tsx 8 tests + M4I.test.tsx 6 tests; full vitest 38 files / 455 tests; typecheck and lint clean. Implementation notes: `_Groceries.tsx` adds a `loaded` flag (true after the first successful load) so only a never-loaded tab shows the error + Retry view; the list is a `<ul aria-label="Grocery items">` of `<li>` rows (tests query rows through it); a store filter whose store vanishes on reload resets to All. Review fixes: reset of a vanished store filter, `console.error` on a failed load, egg-row lookup by name in the test.

### 4. Check-off with Undo, and up/down reorder
One-tap check-off hides the line (U2 Undo); move buttons write storeOrder (DD-2, DD-4) from the
catalog, which this step starts loading (`loadCatalog`, DD-20, DD-32); step 5 adds the add form
that also uses it.

**To-do:**
- [x] **Red** (in Groceries.test.tsx): tapping `Check off <name>` calls
  `updateGroceryItem(id, {checked: true})`, refetches, and the line disappears; a status region
  (`role="status"`, always mounted per U8) shows "Checked off <name>" with an `Undo` button;
  `Undo` calls `updateGroceryItem(id, {checked: false})` and refetches; the Undo is gone after
  15 s. For the expiry test: render and wait for the list with real timers (`await findBy*`);
  then, **before** tapping Check off (the 15 s timer is created at check-off success, and a timer
  created under real timers is not controlled by fakes installed later), call
  `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })` inside try/finally
  (`vi.useRealTimers()` in finally); tap with `fireEvent.click` (user-event schedules its own
  timeouts), flush the mocked promises with `await act(async () => {})` (repeat until
  `getByRole('button', {name: 'Undo'})` holds), then `act(() => { vi.advanceTimersByTime(15_000); })`
  and assert synchronously with `queryByRole`. No `findBy*`/`waitFor` while timers are faked: RTL's
  `waitFor` then uses the faked `setTimeout` and hangs. Same rules for "a second check-off replaces
  the first Undo" if it uses timers. A second check-off replaces the first Undo; while a check-off
  is in flight (deferred promise) that line's buttons **and a second line's** check-off and move
  buttons are disabled (tab-wide lock, DD-17); a failed check-off keeps the line, shows the
  error beside it and calls `getGroceryItems` again (DD-33; the refetch returns the unchanged
  fixture, so the line and its error stay). Failed refetch (DD-38, DD-10, rule U7): with
  `getGroceryItems.mockRejectedValueOnce(new Error(...))` queued after the initial load's
  result, tap `Check off <name>` (resolving); the other lines stay on screen and the load error
  shows above the list (the list is not replaced by the initial-load error view). Row error lifetime (DD-35, rule U7): after a failed
  check-off's error shows, tapping another line's `Check off` (resolving) removes the error text;
  after a second failed check-off, pressing the failed line's own store chip (so the line stays
  visible and the absence is not vacuous) removes it. Undo paths (DD-26): a failed Undo (`updateGroceryItem` rejects on the
  `{checked: false}` call) shows "Couldn't undo: <message>" in the status region, the `Undo`
  button is gone and `getGroceryItems` is called again; while the Undo's `updateGroceryItem` is
  pending (deferred promise) the `Undo` button is disabled, and so is every check-off button.
  Step-4 tests run in a `describe` whose `beforeEach` sets
  `getProducts.mockResolvedValue(<catalog fixture>)`: the products of the list fixture plus one
  **unlisted** Aldi product (`storeOrder` 1.5, no line), so move buttons start enabled (with the
  step-3 default `[]` catalog every move button is disabled, DD-32). Moves: the fixture's Aldi
  store lines are exactly Aldi#1 (product `storeOrder` 1) and Aldi#2 (product `storeOrder` 2),
  with a Costco line (`storeOrder` 1) sorted between them; the Aldi catalog sequence is Aldi#1
  (1), unlisted (1.5), Aldi#2 (2); `Move <Aldi#2 name> up` calls `productsAPI.updateProduct` with
  `(<Aldi#2 product id>, {storeOrder: 1})`, `(<Aldi#1 product id>, {storeOrder: 2})` and
  `(<unlisted product id>, {storeOrder: 3})`, asserts `toHaveBeenCalledTimes(3)` (a listed-only
  renumber would make 2 calls), and then reloads the list and the catalog (`getGroceryItems` and
  `getProducts` each called a second time, DD-37); the top same-store line's `Move up` is
  disabled; unordered (ingredient / store-less) lines have no move buttons; the store filter stays
  pressed after a move and after a check-off (U17). Catalog gating (DD-32, DD-20): while
  `getProducts` is pending (deferred promise) every move button is disabled and check-off works;
  when `getProducts` (or `getIngredients`) rejects, "Couldn't load products and ingredients." with
  a `Retry` button shows, check-off still works and every move button stays disabled; `Retry`
  calls `getProducts` and `getIngredients` again and, when they resolve, `Move <Aldi#2 name> up` is
  enabled (queue the failure with `getProducts.mockRejectedValueOnce(new Error(...))` followed by
  `.mockResolvedValueOnce(<catalog fixture>)` for the retried call, so Retry resolves to the
  catalog, never to an empty `[]` default that would leave the move disabled). Move failure and lock (DD-26): when `updateProduct` rejects during a move, the row
  error shows beside that line, the line keeps its position (the refetch returns the unchanged
  fixture) and `getGroceryItems` is still called again; while a move's `updateProduct` calls are
  pending (`mockReturnValue(deferred.promise)`), every check-off and move button on the tab is
  disabled. Batch settling (DD-31): `updateProduct` mocked `.mockRejectedValueOnce(new Error('boom'))`
  then `.mockReturnValueOnce(deferred.promise)` then `.mockResolvedValueOnce(<product>)`; after
  `Move <Aldi#2 name> up`, once the rejection has settled every check-off and move button is still
  disabled and neither `getGroceryItems` nor `getProducts` has been called again; after resolving
  the deferred, each is called exactly once more, the buttons are enabled again and the row error
  shows `boom`. Catalog refresh (DD-37): two consecutive moves in one visit. Queue
  `getProducts.mockResolvedValueOnce(<catalog fixture>).mockResolvedValueOnce(<renumbered catalog>)`
  (renumbered = Aldi#2 `storeOrder` 1, Aldi#1 2, unlisted 3) and
  `getGroceryItems.mockResolvedValueOnce(<fixture list>).mockResolvedValueOnce(<fixture list with
  Aldi#2's embedded product at storeOrder 1 and Aldi#1's at 2>)`; tap `Move <Aldi#2 name> up` and
  wait until the buttons are enabled again (Aldi#2 now sorts above the Costco line and Aldi#1);
  `updateProduct.mockClear()`; tap `Move <Aldi#2 name> down`: `updateProduct` is called exactly
  twice, with `(<Aldi#1 product id>, {storeOrder: 1})` and `(<Aldi#2 product id>, {storeOrder: 2})`
  (the unlisted product stays 3; a stale catalog would instead send only
  `(<unlisted product id>, {storeOrder: 3})` and the line would not move). Failed catalog reload
  (DD-37): queue `getProducts.mockResolvedValueOnce(<catalog fixture>).mockRejectedValueOnce(new
  Error(...))`; after `Move <Aldi#2 name> up` settles, "Couldn't load products and ingredients."
  with `Retry` shows, every move button is disabled, the lines stay on screen and a `Check off`
  button is enabled. Run; confirm failure.
- [x] **Green:** in `_Groceries.tsx` load the catalog in its **own**
  `loadCatalog = useCallback(...)` (own latest-wins sequence ref, separate from `loadList`, run on
  mount next to it; DD-20): `Promise.all([productsAPI.getProducts(), ingredientsAPI.getIngredients()])`
  into `catalog: { products: Product[]; ingredients: Ingredient[] } | null` (null until the first
  success; a later reload keeps the previous value until it succeeds) and
  `catalogError: string | null` (set on any failed load, cleared only when a load succeeds, so a
  Retry in flight after a failure never re-enables moves on a stale catalog). On `catalogError`,
  render "Couldn't load products and ingredients." with a `Retry` button (`min-h-12 min-w-12`)
  calling `loadCatalog`, in the spot above the chip row where step 5's add form goes. Add
  `rowWritePending: boolean` (tab-wide, DD-17),
  `rowError: {lineId, message} | null`, `undoError: string | null`,
  and `undo: {lineId: number; name: string} | null` with a 15 s timer held in a ref and cleared on
  replace/unmount. `rowWritePending` is true from the start of a check-off, Undo or move until its
  request and the follow-up reload settle (`loadList()`, plus `loadCatalog()` after a move); while it is true every check-off and move button
  and the Undo button are disabled. Row buttons: a check-off button (`aria-label={`Check off ${name}`}`, lucide
  `Circle`/`CheckCircle2` icon, `min-h-12 min-w-12`); for store lines `ChevronUp`/`ChevronDown`
  buttons (`aria-label={`Move ${name} up`}` / `down`) disabled when `catalog === null` (loading
  or failed, DD-32), `catalogError !== null` (a failed reload after a move, DD-37), `!canMove(sorted, line.id, dir, stores, catalog.products)` or
  `rowWritePending`.
  `handleMove` returns early when `catalog` is null or `catalogError` is set (the button is disabled then anyway; the
  guard narrows the type), else `planMove(sorted, line.id, dir, stores, catalog.products)` →
  `const results = await Promise.allSettled(updates.map(u => productsAPI.updateProduct(u.productId, { storeOrder: u.storeOrder })))`
  → `await Promise.allSettled([loadList(), loadCatalog()])` once (DD-37: the next move must
  renumber from post-move `storeOrder` values) → only then `rowWritePending` false; if any result
  is `rejected`, `rowError` takes the first rejection's message (DD-31; a partial renumber is
  reconciled by both reloads, and the next move renumbers from the reloaded catalog). Check-off
  and Undo reload only the list: they never change `storeOrder`. A failed check-off sets `rowError` and also calls
  `loadList()` (DD-33). `rowError` is cleared when another check-off, Undo or move starts and when
  the store filter changes (DD-35, rule U7). Undo: disabled while
  `rowWritePending`; a failed Undo ends the offer (`undo` → null), sets `undoError` (rendered as
  "Couldn't undo: <message>" in the `role="status"` region, cleared by the next check-off) and
  reloads (U3).
- [x] Verify: `npx vitest run frontend/components/Groceries && npm run typecheck && npm run lint`. COMPLETE (2026-12-06): Groceries.test.tsx 30 tests (22 new); full vitest 38 files / 477 tests; typecheck and lint clean. Fixture mapping for the plan's names (step 3's fixtures, extended): Aldi#1 = Milk (product 11, storeOrder 1, line 1), Aldi#2 = Bread (product 12, storeOrder 2, line 2), the Costco line sorted between them = Eggs (product 21, storeOrder 1, line 3), the unlisted Aldi product = Butter (product 13, storeOrder 1.5); the catalog fixture is Milk, Butter, Bread, Eggs, Candle. Expected PUTs, recomputed with `planMove`: `Move Bread up` → Bread 1, Milk 2, Butter 3 (3 calls); after the renumbered reload, `Move Bread down` → Milk 1, Bread 2 (2 calls). Implementation notes: the check-off icon is `Circle`, or `CheckCircle2` while that line's check-off is in flight (`checkingLineId`); a row error renders under the row's controls inside its `<li>` as "Error: <message>"; the catalog error + Retry sits between the `role="status"` Undo region and the chip row (step 5's add form goes there); `handleMove` takes the render's sorted list. Review fixes: the three row handlers release `rowWritePending` in `finally`; a check-off resolving after unmount never arms an Undo timer (`mountedRef`, with a test); `loadList` uses the shared `errorMessage` helper.

### 5. Manual add over Products and Ingredients
Search the catalog and add a manual line.

**To-do:**
- [x] Move the shared form classes out of the Pantry folder (DD-25):
  `git mv frontend/components/Pantry/formStyles.ts frontend/components/shared/formStyles.ts`
  (`frontend/components/shared/` already holds `ColorPicker.tsx` and `SubmitButton.tsx`), update
  its comment to "Shared Tailwind classes for form fields", and change the import in every
  importer to `'@/components/shared/formStyles'`. The importers, per
  `grep -rn formStyles frontend --include=*.ts --include=*.tsx`, are exactly:
  `frontend/components/Pantry/EditPantryItemModal.tsx` (currently `'./formStyles'`),
  `frontend/components/Pantry/ScanModal/ProductPicker.tsx`,
  `frontend/components/Pantry/ScanModal/ProductEditForm.tsx`,
  `frontend/components/Pantry/ScanModal/ProductCreateForm.tsx` and
  `frontend/components/Pantry/ScanModal/IngredientLinkFields.tsx` (the last four currently
  `'@/components/Pantry/formStyles'`). Verify:
  `grep -rn "Pantry/formStyles\|'\./formStyles'" frontend --include=*.ts --include=*.tsx || true`
  prints nothing, then
  `npx vitest run frontend/components/Pantry && npm run typecheck && npm run lint`.
- [x] **Red** (Groceries.test.tsx): an "Add an item" search input (label "Add an item") lists
  matches from `productsAPI.getProducts()` and `ingredientsAPI.getIngredients()` (case-insensitive
  substring on `productLabel` / `ingredientOptionLabel`), each result labelled "Product" or
  "Ingredient"; a Product or Ingredient that already has a line in the loaded (unchecked) list is
  **not** among the results, and after that line is checked off and the list reloads it appears
  again (DD-19); with a fixture where a Product and an Ingredient share the same id and only the
  Product has a line, the Ingredient with that id still appears in the results (and vice versa
  in a second case), so the exclusion is keyed on the id per kind, never on one merged id set;
  picking a Product shows a qty input (default 1, label "Containers") and Add posts
  `createGroceryItem({product_id, qty})` with **no** unit; picking an Ingredient shows qty (default
  1) and a unit select whose options are `ingredientLineUnitOptions` displayed via `unitLabel`
  (`ea` → `x`, value stays `ea`), defaulting to the ingredient's `massUnit` else `'g'`, and Add
  posts `{ingredient_id, qty, unit}` with `qty` a JSON number, not a string; a qty ≤ 0, blank,
  non-numeric or non-finite (`1e999`, which `Number` reads as `Infinity`) shows "Enter a quantity
  above 0." and posts nothing (U16, `noValidate`); success clears the search, refetches and keeps the
  store filter; a failure shows the backend message beside the form and keeps its values.
  Behaviour (DD-28): with 10 matching products (override `getProducts` in that test), exactly 8
  results are shown (`within(getByRole('list', {name: 'Matches'})).getAllByRole('button')` has
  length 8); pressing Enter in the qty input posts the same body as tapping Add; on that Enter
  path, hold references to the "Add an item" input and the qty input, assert the qty input
  `toHaveFocus()` before Enter (so the after-check is not vacuous), and after the add succeeds
  (`await waitFor(() => expect(createGroceryItem).toHaveBeenCalledTimes(1))` and the search input
  is cleared) assert `expect(searchInput).not.toHaveFocus()` and
  `expect(qtyInput).not.toHaveFocus()` (the qty check catches a missing blur only while the qty
  input stays mounted; if the form unmounts it on success, focus leaves it anyway); while `createGroceryItem` is pending (deferred promise)
  the Add button is disabled and a second tap leaves `createGroceryItem` called once.
  Catalog failure (DD-20; step 4 already covers the error, Retry and move gating): when
  `getProducts` (or `getIngredients`) rejects, no "Add an item" input is rendered while the
  catalog error shows; after `Retry` resolves, the "Add an item" input appears. Run; confirm
  failure.
- [x] **Green:** create `frontend/components/Groceries/GroceryAddForm.tsx` (default export; props
  `{ products: Product[]; ingredients: Ingredient[]; lines: GroceryListItem[]; onAdded: () => void }`) using
  `inputClasses`/`labelClasses` from `@/components/shared/formStyles`, a plain text input + result
  list (as `ProductPicker.tsx`, inside `<ul aria-label="Matches">`), at most 8 results shown;
  results exclude every Product/Ingredient whose id is a `product_id`/`ingredient_id` of `lines`
  (two separate id sets, one per kind; the loaded list is `getGroceryItems()`'s default, unchecked lines only, so a checked line does
  not hide its target; DD-19); it calls `groceryAPI.createGroceryItem`
  itself, with its own pending lock (U6) and error (U7); the qty input's string is parsed with
  `const n = Number(value)` and accepted only when `Number.isFinite(n) && n > 0` (blank `''` is
  `0` and `1e999` is `Infinity`, both rejected), and `n` (a number) is what it posts. Enter
  submits: the fields sit in a `<form noValidate>` whose Add button is `type="submit"` (with two
  or more fields, implicit submission needs a submit button); after a successful add it blurs the active element
  (`(document.activeElement as HTMLElement | null)?.blur()`) (U11). `_Groceries.tsx` reuses
  step 4's `catalog` / `catalogError` / `loadCatalog` (DD-20) and renders
  `<GroceryAddForm products={catalog.products} ingredients={catalog.ingredients} lines={lines} onAdded={loadList} />`
  in the spot above the chip row only once both the list and the catalog have loaded
  (`!loading && catalog !== null && catalogError === null`, U8); on a catalog failure (initial,
  or a failed reload after a move, DD-37) step 4's "Couldn't load products and
  ingredients." + `Retry` stays there instead. Put any matching/exclusion helper in `frontend/lib/groceries.ts` (with a test
  there), not in the component file.
- [x] Verify: `npx vitest run frontend/components/Groceries frontend/lib && npm run typecheck && npm run lint`. COMPLETE (2026-12-06): Groceries.test.tsx 52 tests (22 new), groceries.test.ts 27 (4 new); Pantry 139 after the formStyles move; full vitest 38 files / 503 tests; typecheck and lint clean. Implementation notes: the matcher is `groceryAddMatches(search, products, ingredients, lines, limit = 8)` in `lib/groceries.ts` (`GroceryAddMatch` = `{kind, item, label}`), sorted by lowercased label across both kinds; a blank search lists nothing (and "No matches." shows only for a non-blank search), so the result list is hidden until the user types; each match button reads "<label> Product|Ingredient"; picking puts the label in the search box and shows a `<form noValidate>` with the qty input (label "Containers" for a product, "Quantity" for an ingredient, `type="text" inputMode="decimal"`), the "Unit" select for ingredients, and a submit button "Add"; validation and backend errors render under the form as plain text (no "Error:" prefix, no role); `errorMessage` stayed in `_Groceries.tsx` (the form inlines the same ternary). Review fixes: a pick is derived on render and dropped when a reload lists its item or the catalog no longer has it (Add never upserts over a listed line, DD-19; test); qty must also match a plain-decimal pattern (`0x10` rejected; test); the search, qty and unit inputs are disabled while the add is pending (test).


### 6. Planner "Generate grocery list" → Groceries notices
The visible week's generate action, with the F12 result shown on the tab (DD-3).

**To-do:**
- [x] **Red (planner):** in `frontend/components/MealPlanner/__tests__/MealPlanner.test.tsx` add
  `vi.mock('@/api/groceryAPI', () => ({ groceryAPI: { generateGroceryList: vi.fn() } }))` and tests:
  with the system date pinned (`vi.useFakeTimers({ toFake: ['Date'] })`,
  `vi.setSystemTime(new Date(2026, 11, 9, 12))`, a Wednesday) a "Generate grocery list" button
  calls `generateGroceryList` with a Date whose `toLocaleDateString('en-CA')` is `2026-12-06` and,
  on success, calls the new `onGroceryListGenerated` prop with the result; the button is disabled
  and reads "Generating…" while pending; a failure shows `role="alert"` "Couldn't generate the
  grocery list: <message>" beside the button and does not call the prop. Render through the
  existing `renderPlanner()` helper extended with the optional prop. The file's `beforeEach` sets
  no `getMealPlansDateBounded` default (`vi.clearAllMocks()` only, then `getRecipes`), so each new
  test sets `getMealPlansDateBounded.mockResolvedValue([])` and awaits the grid
  (`await screen.findAllByText('Add Meal')`, as the existing tests do) before pressing Generate.
  Wrap the pinned test body in try/finally and call `vi.useRealTimers()` in the finally block
  (faking only `Date` leaves `findBy*` timers real). Mock leakage: in the file's existing
  top-level `beforeEach`, after `vi.clearAllMocks()`, add
  `vi.mocked(groceryAPI.generateGroceryList).mockReset()` and then a default
  `mockResolvedValue(<minimal GroceryGenerateResult>)` (Vitest 4's `clearAllMocks` keeps
  implementations); queue the pending and failure cases with `mockReturnValueOnce(deferred.promise)`
  / `mockRejectedValueOnce(...)`. Do not switch this file to `vi.resetAllMocks()`: its existing
  tests set persistent implementations (e.g. `getMealPlansDateBounded.mockResolvedValue([])` in
  the recipe-fetch `describe`) whose cross-test behaviour this feature must not change.
- [x] **Green (planner):** in `frontend/components/MealPlanner/_MealPlanner.tsx` add optional prop
  `onGroceryListGenerated?: (result: GroceryGenerateResult) => void`; above `<MealPlanGrid>` (after
  the `recipesError` block) render a toolbar `div` with the button (`min-h-12`, primary indigo
  style, lucide `ShoppingCart` icon), local `generating`/`generateError` state, calling
  `groceryAPI.generateGroceryList(dateWeekStartsWith)`.
- [x] **Red (tab):** in Groceries.test.tsx, extend `renderGroceries()` to take optional
  `generateResult` (default `null`) and `onDismissGenerateResult` (default `vi.fn()`) and always
  pass both, so the step 3-5 tests keep compiling unchanged once the props are required (DD-16).
  Render with a `generateResult` fixture holding one
  `manualConflicts` entry (its line in the list as a manual line), one `unresolved` entry, one
  `reset` id and `sufficient: false`. Expect a notices region (`role="region"`,
  `aria-label="Grocery list generated"`) listing: "<name>: you set 2x, the plan needs 3x" (built
  with `formatQtyUnit(formatQty(qty), unit)` / `formatQtyUnit(formatQty(neededQty), unit)` for
  ingredient conflicts and `formatQty(qty)` + `x` / `formatQty(neededQty)` + `x` for product
  conflicts; name looked up by `grocery_item_id` in the loaded lines, then by
  product_id/ingredient_id in the catalog; when neither lookup resolves it, the name is
  `Item #<grocery_item_id>`); "<ingredient name>: <reason>" for unresolved (name from
  the loaded ingredients, fallback `Ingredient #<id>`); "Back on the list: <names>" for `reset`
  (each name once, resolved by id from `generateResult.lines` (every reset id is in it; entries
  embed product/ingredient), fallback `Item #<id>`); a Dismiss button calls
  `onDismissGenerateResult`. With `sufficient: true` the region says "Nothing to buy for this
  week." The tab refetches on mount, so the generated lines are in the list. Add a test where the
  reset line is absent from the mocked `getGroceryItems` result but present in
  `generateResult.lines`: "Back on the list" still names it. Name-lookup fallbacks, one test each:
  a conflict whose `grocery_item_id` is absent from the loaded lines but whose `product_id` is in
  the mocked `getProducts` catalog is named from the catalog; a conflict whose `grocery_item_id`,
  `product_id` and `ingredient_id` all resolve nowhere reads `Item #<grocery_item_id>`; an
  `unresolved` entry whose `ingredient_id` is missing from the mocked `getIngredients` reads
  `Ingredient #<ingredient_id>`. Written lines (DD-18): with a
  fixture of two `lines`, empty `manualConflicts`/`unresolved`/`reset` and `sufficient: false`,
  the region says "Grocery list updated: 2 lines added or updated." (N =
  `generateResult.lines.length`; the sentence also appears alongside the other notices whenever
  `lines.length > 0`). Notices timing (DD-34, rule U8): with `getGroceryItems` and `getProducts`
  each returning a deferred promise and a `generateResult` whose conflict and unresolved names
  need the loaded data, `queryByRole('region', {name: 'Grocery list generated'})` is null and
  `queryByText(/Item #|Ingredient #/)` is null before the deferreds resolve; after resolving both,
  the region shows the real names and no `Item #` / `Ingredient #` text.
- [x] **Green (tab):** add the props `{ generateResult: GroceryGenerateResult | null; onDismissGenerateResult: () => void }`
  to `Groceries` (import `GroceryGenerateResult` from `@/types/MealPlanTypes`) and render that
  notices region at the top of `_Groceries.tsx` when `generateResult` is non-null **and** the first
  `loadList` and the first `loadCatalog` attempt have both settled, success or failure (DD-34, rule
  U8: e.g. `listSettled` / `catalogSettled` booleans set true when each first attempt resolves or
  rejects and never reset, so a later refetch or Retry does not hide the region), including the
  "Grocery list updated: N lines added or updated." sentence when `lines.length > 0` (DD-18),
  singular for one ("Grocery list updated: 1 line added or updated."; add that case to the Red
  test).
- [x] **Wire M4I:** in `frontend/components/M4I.tsx` add `GroceryGenerateResult` to the existing
  `@/types/MealPlanTypes` import and
  `const [generateResult, setGenerateResult] = useState<GroceryGenerateResult | null>(null);`;
  `case 'groceries':` now returns
  `<Groceries generateResult={generateResult} onDismissGenerateResult={() => setGenerateResult(null)} />`
  (DD-16); pass
  `onGroceryListGenerated={result => { setGenerateResult(result); setActiveTab('groceries'); }}`
  to both `<MealPlanner>` renders in `renderActiveTab` (the `'meals'` case and the default). In
  M4I.test.tsx make the MealPlanner stub capture its props and the Groceries stub capture
  `generateResult` and `onDismissGenerateResult`; call the captured
  `onGroceryListGenerated(fixture)` inside `act` and assert the Groceries stub now renders with
  that `generateResult`. Persistence (DD-27): after the callback, click the Pantry tab and then the
  Groceries tab, and the stub still receives the same `generateResult`; a second
  `onGroceryListGenerated(fixture2)` replaces it with `fixture2`; calling the captured
  `onDismissGenerateResult()` inside `act` makes the stub receive `null`.
- [x] Verify: `npx vitest run frontend/components/MealPlanner frontend/components/Groceries frontend/components/__tests__/M4I.test.tsx && npm run typecheck && npm run lint`. COMPLETE (2026-12-06): pending DDs settled with no code change (DD-39 accepted; DD-40 always jump to Groceries). Implemented and validated (2026-12-06): MealPlanner.test.tsx 9 tests (4 new), Groceries.test.tsx 66 tests (14 new), M4I.test.tsx 7 tests (1 new); full vitest 38 files / 522 tests; typecheck and lint clean. Left unticked pending two review-triage DDs (see below). Implementation notes: the notices region is a `<section aria-label="Grocery list generated">` rendered by `renderGenerateNotices()` right after the header, and also above the initial-load error view and the Loading text (so a failed first list load still shows it, DD-34 "success or failure"); `listSettled`/`catalogSettled` are set in each loader's `finally` only when that attempt is still the latest (`fetchSeq` guard); the Dismiss button's name is "Dismiss" (X icon aria-hidden); the planner's error alert is `role="alert"` in a toolbar `div` above `<MealPlanGrid>`; M4I's callback is `handleGroceryListGenerated`. Extra tests: retry clears the planner alert; ingredient-conflict catalog fallback; notices on a failed first catalog load and on the initial-load error view. Review fixes: `@/lib` import order; ingredient-conflict fallback test. Pending DDs: (1) auto-candidate (triage/error-handling): a generate that resolves while Groceries is already mounted (user switched tabs mid-request) doesn't reload the list; Recommended accept (C3) vs reload on a new `generateResult`; (2) ask (triage/ux): a late result switches to Groceries even if the user moved to Pantry/Utils; Recommended keep (DD-3) vs switch only while on Meals.
- Note (2026-12-07, DD-39 overturned at the merge gate): `_Groceries.tsx` now reloads the list (not the catalog) when a new non-null `generateResult` arrives while mounted, tracked by a previous-result ref so a result present at mount and a dismiss never fetch again; three new Groceries.test.tsx tests cover it.

### 7. Pantry "Add to Grocery List" goes live
Enable the row button and hide it while the Product is already listed (DD-6).

**To-do:**
- [x] **Red:** in `frontend/components/Pantry/__tests__/Pantry.test.tsx` add
  `vi.mock('@/api/groceryAPI', () => ({ groceryAPI: { getGroceryItems: vi.fn(), createGroceryItem: vi.fn() } }))`
  (in the file's existing top-level `beforeEach`, call `mockReset()` on `getGroceryItems` and
  `createGroceryItem`, then default `getGroceryItems.mockResolvedValue([])` and
  `createGroceryItem.mockResolvedValue(<line fixture>)`: the file's `afterEach` only runs
  `vi.clearAllMocks()` + `vi.restoreAllMocks()`, which in Vitest 4 keep a `vi.fn()`'s persistent
  and `*Once` implementations; do not use `vi.resetAllMocks()` here, it would also wipe the
  `productsAPI` factory's `getProducts: vi.fn().mockResolvedValue([])` default the existing tests
  rely on). Queue failures and pending states with the `*Once` variants. The grocery load is
  independent of the pantry load that `renderPantry()` waits for (it awaits only the
  "Ragu Sauce" row), so in every test below: presence is asserted with
  `await screen.findAllByRole(...)` / `await screen.findByRole(...)`, and every absence
  assertion first awaits `waitFor(() => expect(groceryAPI.getGroceryItems).toHaveBeenCalledTimes(n))`
  (n = the calls expected so far) **plus** a `findBy` of something that must be present: a sibling
  row's button in the listed-product case, the "Couldn't check the grocery list." notice in the
  failure cases, so no absence passes before the grocery load settles. **Replace** the test
  `keeps "Add to Grocery List" as a tooltipped placeholder` with: the button is
  enabled, without `aria-disabled` or the placeholder title, and its accessible name is
  `Add to Grocery List: <row product name>` (DD-22; `getAllByRole('button', {name: /Add to Grocery List/i})`
  still matches every row's button, and a single row's is
  `getByRole('button', {name: 'Add to Grocery List: <name>'})`); clicking it calls
  `createGroceryItem({ product_id: <row product id>, qty: 1 })` and then hides that row's button
  (`getGroceryItems.mockResolvedValueOnce([])` for the initial load and
  `mockResolvedValueOnce([<line with that product_id>])` for the refetch; assert `getGroceryItems`
  was called twice before asserting the button is gone);
  a row whose Product already has an unchecked line (`getGroceryItems` returns one with that
  `product_id`) has no button, while other rows keep theirs (await the other row's button with
  `findByRole` first, then assert the listed row's is absent); a failed POST shows the error in the
  existing `actionError` spot and keeps the button; when `getGroceryItems` fails, no row shows the
  button and a notice "Couldn't check the grocery list." with a Retry button appears (Retry
  reloads it); a failed refetch after a successful add hides every row's button and shows that
  notice. Run; confirm failure.
- [x] **Green:** in `frontend/components/Pantry/_Pantry.tsx`: add
  `listedProductIds: Set<number> | null` (null = unknown) loaded in its **own** effect/callback
  `loadGroceryList` via `groceryAPI.getGroceryItems()` (not inside `fetchPantry`, so a grocery
  failure never blocks the pantry), plus `groceryListError`. On any `getGroceryItems` failure
  `loadGroceryList` sets `listedProductIds` to null and sets `groceryListError`; on success it
  clears the error. Replace the placeholder block
  (the `aria-disabled` button under the `{/* Placeholder: the grocery engine is a future plan */}`
  comment in the row actions, comment included) with a button rendered only when
  `listedProductIds !== null && !listedProductIds.has(item.product_id)`:
  `onClick={() => addToGroceryList(item)}`, `disabled={actionBusy}`,
  `aria-label={`Add to Grocery List: ${item.product.name}`}` (U13; `item.product.name` is the
  name the row already displays; the accessible name starts with the visible label, WCAG 2.5.3
  label-in-name, DD-22), keeping the visible text "Add to Grocery List" and
  the existing indigo classes (minus `cursor-not-allowed opacity-60`) plus `min-h-12` (DD-30,
  rule U14). `addToGroceryList` follows
  `archiveItem`'s `actionBusy`/`actionError` pattern, calls
  `groceryAPI.createGroceryItem({ product_id: item.product_id, qty: 1 })`, then `loadGroceryList()`.
  Remove any import left unused.
- [x] Verify: `npx vitest run frontend/components/Pantry && npm run typecheck && npm run lint`. COMPLETE (2026-12-06): Pantry folder 144 tests (Pantry.test.tsx 37: the placeholder test replaced, 5 new); full vitest 38 files / 527 tests; typecheck and lint clean. Implementation notes: `groceryListError` is a boolean (the notice text is fixed); `loadGroceryList` has its own latest-wins `grocerySeqRef` and logs failures with `console.error`; the notice is a `role="status"` paragraph under `actionError`, styled like the stale-list notice, with a "Retry" button; the button also gets `disabled:opacity-50` (as Restore); `addToGroceryList` releases `actionBusy` only after the refetch settles, and a failed POST skips the refetch. Review fixes (3 minor, applied inline): `productLine` fixture lost its unused `lineId` param; the add-then-hide test awaits the Black Beans button before the absence check; the no-op try/finally around `loadGroceryList()` became a plain call with a comment.

### 8. NavBar: active-state fix and phone fit
Fix the Utilities highlight and fit four tabs at 360 px (DD-5).

**To-do:**
- [x] **Red:** create `frontend/components/__tests__/NavBar.test.tsx`: for each view id
  (`meals`, `pantry`, `groceries`, `utils`) exactly one button has `aria-current="page"`: the
  matching one (Utilities when `view='utils'`, and **not** Utilities when `view='groceries'`);
  each button keeps its accessible name ("Meals", "Pantry", "Groceries", "Utilities"); clicking
  calls `onClick` with its id. Run; confirm failure.
- [x] **Green:** in `frontend/components/NavBar.tsx` drive the four buttons from one
  `const tabs = [{ id: 'meals', label: 'Meals', Icon: Utensils }, …] as const` array (removes the
  copy-paste that caused the bug); active test `view === tab.id`; add `aria-current={active ? 'page' : undefined}`;
  classes `flex-1 sm:flex-none min-h-12 min-w-12 px-3 sm:px-6 py-3 flex flex-col sm:flex-row items-center justify-center gap-1 text-xs sm:text-base font-medium`
  so icon-above-label fits 360 px; the container drops `space-x-1` for `flex`.
- [x] In `frontend/components/M4I.tsx` change `<main>`'s `p-6` to `p-3 sm:p-6` so the mobile tab
  has room (MealPlanner keeps its own padding).
- [x] Verify: `npx vitest run frontend/components/__tests__ && npm run typecheck && npm run lint`. COMPLETE (2026-12-06): `__tests__` folder 18 tests (NavBar.test.tsx 11: per-view single aria-current, Groceries-not-Utilities regression, unmatched view marks none, tab order/labels, onClick id); full vitest 39 files / 538 tests; typecheck, lint, build clean; `grep "view === 'groceries'" NavBar.tsx` prints nothing. Implementation notes: icons are `aria-hidden`; buttons get `type="button"`. Review fixes (minor, applied inline): every tab gets `border-b-2` with `border-transparent` when inactive (no 2 px jump on switch); the wrapper is `<nav id="NavBar" aria-label="Main">` (landmark for `aria-current`); added `focus-visible:outline-2 focus-visible:outline-indigo-500`.

### 9. Record deferred work and the human gate in this plan
Carry the deltas to the fold-back, refresh CLAUDE.md's Groceries sentence and keep the checks
only a human can do accurate.

**To-do:**
- [x] Confirm the *Deferred* and *Human verification* sections below are still accurate after
  steps 1-8 (update names or wording that changed during implementation). COMPLETE (2026-12-06): names re-checked against the code (`groceryAPI.ts`, `components/shared/formStyles.ts` with five Pantry importers plus `GroceryAddForm.tsx`, the notice texts, the `Item #<id>` fallback, M4I remounting the planner per tab); added a *Deferred* entry for the accepted DD-39/DD-40 generate timing gaps; the week-selector hold (DD-36) was already recorded; the kiosk check now also covers the switch to Groceries and the notices' Dismiss.
- [x] Re-read `CLAUDE.md`, then in "Frontend architecture" > **Structure** replace the sentence
  "The Groceries tab is still a static mock (`sampleGrocery`)." with one saying the Groceries tab
  (`Groceries/_Groceries.tsx`) renders the standing grocery list through `groceryAPI`; add
  `_Groceries.tsx` to the `_`-prefixed entry-file examples if that list is still accurate. COMPLETE (2026-12-06): sentence replaced (also names `frontend/lib/groceries.ts`); `_Groceries.tsx` added to the entry-file examples; `grep -n sampleGrocery CLAUDE.md` prints nothing.

### 10. Verify All Tests Pass
Run the full test suites to confirm nothing is broken.

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all backend tests pass (5 expected
  DailyNote skips; no backend file changed). COMPLETE (2026-12-06): 717 passed, 5 skipped (all 5 in `tests/test_deferred_features.py`), exit 0.
- [x] Run `npm run test` and confirm all Vitest suites pass. COMPLETE (2026-12-06): 39 files / 538 tests passed, exit 0.
- [x] Run `npm run typecheck` and `npm run lint` at zero errors. COMPLETE (2026-12-06): both exit 0, no output beyond the script banners; `npm run build` also exit 0 with only the >500 kB chunk-size warning.
- [x] Check the repo-checkable Expected end state (each "prints nothing" grep exits 1 on success):
  `grep -rn sampleGrocery frontend --include='*.ts' --include='*.tsx' --exclude-dir=node_modules`,
  `grep -n sampleGrocery CLAUDE.md` and
  `grep -n 'interface GroceryItem ' frontend/types/MealPlanTypes.ts` print nothing;
  `grep -n 'extends BaseAPI' frontend/api/groceryAPI.ts` hits;
  `frontend/components/Groceries/_Groceries.tsx` and `frontend/components/Groceries/__tests__/`
  exist; `grep -n 'aria-disabled' frontend/components/Pantry/_Pantry.tsx` prints nothing;
  `grep -n "view === 'groceries'" frontend/components/NavBar.tsx` prints nothing. COMPLETE (2026-12-06): the five "prints nothing" greps exit 1; `extends BaseAPI` hits `groceryAPI.ts:9`; `_Groceries.tsx` and `Groceries/__tests__/` (`Groceries.test.tsx`) exist.
- [x] Investigate and fix any failures before marking the plan finished. COMPLETE (2026-12-06): no failures.

## Deferred (for the fold-back to record in META-PLAN)
- **Drag-and-drop reorder** (DD-1): reconsider whether DnD (e.g. `@dnd-kit` with touch sensors) is
  needed once the household has used the up/down buttons for a while. Owner decision 2026-12-05.
- **Planner week selector** (DD-36): the fold-back session runs `/new-feature` for the planner
  week selector (owner, 2026-12-06). Until then Generate uses `dateWeekStartsWith`, fixed when the
  planner mounts (a page left open across a Sunday generates the previous week; switching tabs
  remounts the planner and refreshes it).
- **Generate timing gap, accepted** (step 6): a generate that succeeds after the user left Meals
  for Pantry or Utils still switches to Groceries (DD-40, owner chose "Always jump"). Revisit
  only if the household hits it.
- **Stale "next phase" intros:** `CLAUDE.md` (overview paragraph) and `README.md` (line 3) still
  call the grocery-list engine "the next major phase"; the fold-back that closes the grocery
  ROADMAP phase rewords both.
- No line delete or qty edit on the tab (not in F13's contract; check-off hides a line, and a
  manual re-add sets its qty).
- **API file name:** the client is `frontend/api/groceryAPI.ts` (lowercase, like the other API
  files); META-PLAN's Expected end state wrote `GroceryAPI.ts`.
- **Coupling for F32 / F10:** F13 moves `Pantry/formStyles.ts` to `components/shared/formStyles.ts`
  (Step 5, five importers incl. `EditPantryItemModal.tsx`) and rewrites the row-action block in
  `_Pantry.tsx` (Step 7); whichever of F13, F32 or F10 merges second rebases onto it. The
  fold-back records this in META-PLAN's *Dependencies & couplings (remaining work)* section,
  under *Couplings to honor (catalog)*.

## Human verification (merge gate; not executor boxes)
These steps write to the live `backend/M4I.db`: take a backup first (README "Backups":
`sqlite3.Connection.backup()` via `backend/.venv/bin/python`). Generate upserts generated lines
for the week and unchecks/resets bought lines with a shortfall; a manual add sets a line's
qty/unit, `source=manual`, and unchecks it; check-off sets `checked=true`. A move writes
`PUT /product/{id}` `{storeOrder}` for every product of that store whose position changed (the
store's whole product sequence is renumbered 1..n, listed or not) and has no Undo: these are
permanent Product edits. The pantry "Add to Grocery List" button and the tab's manual add, used
on a Product or Ingredient that has a **checked** line, overwrite that line's qty, uncheck it and
set `source=manual` (the button and the add form only hide targets with an unchecked line).
A second generate with
nothing changed adds nothing. There is no delete in the UI: clear a stray test line by checking
it off.
The `## Status` line records this gate. No executor step relays these checks: the orchestrator
running `/run-feature` (the same session that wrote this plan) includes them in its Phase B
merge-gate verification brief, which that skill builds "from the change itself" with a
"**Still needs you.**" block per kind of change (run-feature SKILL.md, *Verification brief*)
(DD-21).
- On a real phone via `npm run dev:lan`: one-handed check-off passes (tap targets reachable,
  Undo visible above the fold), scrolling a long list keeps Undo visible, the store filter chips
  wrap, and all four NavBar tabs fit.
- On the kiosk viewport: the planner's "Generate grocery list" action is legible, and a
  successful generate switches to Groceries with the "Grocery list generated" notices (Dismiss
  clears them).
- F12 click-through (deferred from #49): generate for the current week; generating again adds
  nothing; a manual line below the plan's need shows the "you set N, the plan needs M" notice
  and keeps its qty; a checked (bought) line with a shortfall comes back and is named under
  "Back on the list".

## Status
finished: true
human gate: pending (see Human verification: one-handed phone check-off, kiosk legibility and generate switch/notices, F12 click-through)
