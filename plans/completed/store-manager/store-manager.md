> **STATUS: Merged** `75e6a6b` (#52). Frozen — historical record, do not edit.
> **Outcome:** F19: Store CRUD router (`/store`, `/stores/`) and the Utils StoreManager card; UNIQUE(name), 409 on a referenced delete. F20 assigns products to these stores.

# Store Manager (F19)

## Summary
Give the household a way to list, add, rename, recolor and delete stores from the Utils tab, so
Products have real stores to point at (F20's store picker and F13's store pills depend on it). The
`Store` model and table already exist (F18); this feature adds the CRUD router, a `storesAPI`
client, a `Store` type and a `StoreManager` component rendered after `RoomManager`.

## Research Findings
- Research ran as two read-only subagents (backend, frontend); they returned findings inline.
- `backend/routers/recipe_kinds.py` is the closest backend analogue (unique `name` + `color`): POST/PUT
  map any `IntegrityError` to 409 `"Recipe kind already exists."`, DELETE maps it to 409 `"… is
  referenced by another resource."`, 404 detail `"<X> not found."`, every route returns 200 and DELETE
  returns the deleted `XPublic`. No router yet does an explicit "is it referenced?" pre-check; the
  nearest query shape is `rooms.py`'s `session.exec(select(PantryItem).where(PantryItem.room_id == room_id)).all()`.
  `is_fk_violation` lives in `routers/_utils.py` (not `database.py`); Store has no outbound FKs, so
  every IntegrityError on POST/PUT is the UNIQUE name.
- `backend/models/store.py` already validates: `StoreCreate`/`StoreUpdate` reject a bad color with
  `"color must be a #rrggbb hex code"` and `StoreUpdate` rejects explicit null with `"<field> cannot be
  null"`; FastAPI turns these into 422 through `app.py`'s `RequestValidationError` handler. The model
  carries a stale comment `# No store router yet: …`; `tests/test_products_router.py` and
  `tests/test_grocery_items_router.py` each have a `_seed_store` helper with a stale comment "No store
  router exists yet (F19) …".
- Frontend: `frontend/api/roomsAPI.ts` (class not exported, singleton `export const roomsAPI = new
  RoomsAPI()`, `this.request<T>(endpoint, { method, body: JSON.stringify(x) })`) and
  `frontend/api/__tests__/roomsAPI.test.ts` (stubbed `fetch`, URLs asserted as `'/api/room'`) are the
  templates. `APIError` (`frontend/api/baseAPI.ts`) carries `status` and the backend `detail` as
  `message`; non-404 errors are `console.error`-logged then rethrown.
- `frontend/components/Utils/RoomManager.tsx` is the UI template (Tailwind dark cards, lucide `Check`,
  `Edit`, `Plus`, `X`; inline rename with Enter/Escape; inline two-step delete confirm; errors shown as
  `<p className="text-red-500 text-sm mt-2">{error}</p>` from `err.message`). Its test uses `fireEvent`
  and `vi.mock('@/api/roomsAPI', …)`. `Utils.test.tsx` mocks it with
  `vi.mock('@/components/Utils/RoomManager', () => ({ default: () => null }))`. Types live in
  `frontend/types/MealPlanTypes.ts` next to `Room`. No `type="color"` input exists yet.
  `frontend/components/shared/ColorPicker.tsx` (react-color `CirclePicker`) already exists and
  `_Utils.tsx` uses it for Meal Kinds colors; DD-1 picks the native input instead.

## Design decisions

### DD-1: Color input
**Chosen:** a native `<input type="color">` beside the name field (asked, dd-261204-003). It always
yields a lowercase `#rrggbb`, which matches the backend regex, and needs no palette constant.

### DD-2: Deleting a store that Products reference
**Chosen:** 409 only, through an explicit pre-check that counts referencing Products; no data is changed
(asked, dd-261204-004). The commit-time `IntegrityError` stays as a race backstop.

### DD-3: Store names are stripped and non-blank
**Chosen:** a strip + non-blank validator on `StoreCreate`/`StoreUpdate` (through `StoreBase`), so the
API itself rejects `""`/`"   "` with 422 `name cannot be blank` and stores `"  Costco  "` as `"Costco"`
(asked, dd-261204-008). Validation only: no column changes, so no table rebuild. `StorePublic` inherits
`StoreBase`, so FastAPI's response validation also runs the validator on reads; the live `store` table has
0 rows (read-only check, 2026-12-04), so no stored row can fail it and no value-normalizing script is
needed.

### Sizing
3/14 (surfaces 1, coupling 1, capabilities 1) → **S**; split check pass. META-PLAN's F19 section,
Backlog row and Effort tally are updated on this branch to match.

## Steps

### 1. Backend: `stores` router (TDD)
Add the CRUD router, register it, and clean the stale "no router yet" comments.

**To-do:**
- [x] **Red:** create `backend/tests/test_stores_router.py` (uses the `client` fixture from
  `tests/conftest.py`). Tests:
  - `test_post_store_creates`: `client.post("/store", json={"name": "Costco", "color": "#2e7d32"})` →
    200, body `{"id": 1, "name": "Costco", "color": "#2e7d32"}`.
  - `test_post_store_strips_name` (DD-3): POST `{"name": "  Costco  ", "color": "#2e7d32"}` → 200 and
    `json()["name"] == "Costco"`.
  - `test_post_store_blank_name_returns_422` (DD-3; parametrize `""`, `"   "`) → 422 and `"name cannot
    be blank"` in `response.text`.
  - `test_get_stores_lists_all`: POST `Whole Foods` then `Aldi`, `client.get("/stores/")` → 200 and
    `[s["name"] for s in body] == ["Aldi", "Whole Foods"]` (sorted by name, not insertion order).
  - `test_get_store_by_id` and `test_get_store_missing_id_returns_404` (`/store/999` → 404,
    `{"detail": "Store not found."}`).
  - `test_post_store_duplicate_name_returns_409` → 409 `{"detail": "Store already exists."}`.
  - `test_post_store_bad_color_returns_422` (parametrize `"red"`, `"#abc"`, `"2e7d32"`) → 422 and
    `"color must be a #rrggbb hex code"` in `response.text`; `test_post_store_missing_color_returns_422`.
  - `test_put_store_partial_update_name` (only `name` sent; `color` unchanged) and
    `test_put_store_updates_color`.
  - `test_put_store_to_existing_name_returns_409` → 409 `{"detail": "Store already exists."}`.
  - `test_put_store_bad_color_returns_422`; `test_put_store_explicit_null_name_returns_422` (`"name
    cannot be null"` in text); `test_put_store_blank_name_returns_422` (DD-3: PUT `{"name": "   "}` →
    422, `"name cannot be blank"` in text); `test_put_store_missing_id_returns_404` (PUT `/store/999`
    with a valid body → 404 and `response.json() == {"detail": "Store not found."}`; pinning the detail
    matters, since Starlette's own unmatched-route 404 is `{"detail": "Not Found"}`).
  - `test_delete_store_removes`: DELETE `/store/1` → 200, `json()["id"] == 1`, then GET → 404;
    `test_delete_store_missing_id_returns_404` (DELETE `/store/999` → 404 and `response.json() ==
    {"detail": "Store not found."}`).
  - `test_delete_store_referenced_by_product_returns_409`: POST a store, then
    `client.post("/product", json={"name": "Milk", "containerSize": 1, "containerUnit": "gal",
    "store_id": 1})`, then DELETE `/store/1` → 409 `{"detail": "Store is used by 1 product."}`; a second
    product gives `"Store is used by 2 products."`; the store still GETs 200 afterwards.
  Also add to `backend/tests/test_store_model.py` (DD-3):
  `test_store_create_strips_name` (`StoreCreate.model_validate({"name": "  Costco  ", "color":
  "#2e7d32"}).name == "Costco"`), `test_store_update_strips_name` (same for `StoreUpdate` with only
  `name`), and `test_store_create_blank_name_raises` / `test_store_update_blank_name_raises`
  (parametrize `""`, `"   "`; a `ValidationError` with `loc == ("name",)` and `"name cannot be blank"`
  in `msg`).
  Run `cd backend && .venv/bin/pytest tests/test_stores_router.py tests/test_store_model.py` and confirm
  the new tests fail (the router tests 404 on every route, the missing-id tests on the pinned detail;
  the model tests because nothing strips or rejects blank names yet).
- [x] **Green (model, DD-3):** in `backend/models/store.py`, beside `_validate_hex_color`, add
  `_strip_non_blank_name(raw_value: object) -> object`: `None` passes through (comment: as in
  `_validate_hex_color`, StoreUpdate's reject-null validator owns that message); otherwise strip it,
  `raise ValueError("name cannot be blank")` if the result is empty, and return the stripped string.
  Attach it as `validate_name = field_validator("name", mode="after")(_strip_non_blank_name)` on both
  `StoreBase` and `StoreUpdate`. StoreUpdate's `mode="before"` `reject_null_for_required_field` stays
  and runs first, so an explicit `null` still gets `"name cannot be null"`. No table rebuild: no column
  changes. `StorePublic` inherits `StoreBase`, so FastAPI's response validation also runs the validator
  on reads; the live `store` table has 0 rows (read-only check, 2026-12-04), so no stored row can fail it
  and no value-normalizing script is needed.
- [x] **Green (router):** create `backend/routers/stores.py` following `routers/recipe_kinds.py`:
  imports `from fastapi import APIRouter, Depends, HTTPException`, `from sqlalchemy import func`,
  `from sqlalchemy.exc import IntegrityError` (this order, as in `routers/grocery_items.py`),
  `from sqlmodel import Session, select`, `from database import get_session`,
  `from models.product import Product`, `from models.store import Store, StoreCreate, StorePublic,
  StoreUpdate`, `from routers._utils import apply_update`; `router = APIRouter(tags=["stores"])`.
  Routes (all 200, no `status_code`):
  - `POST /store` (`response_model=StorePublic`, body `store: StoreCreate`): `Store.model_validate(store)`,
    add/commit/refresh; `except IntegrityError`: rollback, 409 `"Store already exists."`.
  - `GET /stores/` (`response_model=list[StorePublic]`): `session.exec(select(Store).order_by(Store.name)).all()`.
  - `GET /store/{store_id}` (`response_model=StorePublic`): `session.get`, 404 `"Store not found."`.
  - `PUT /store/{store_id}` (`response_model=StorePublic`, body `store_data: StoreUpdate`): 404 check, `apply_update(store, store_data)`,
    commit; `except IntegrityError` → rollback, 409 `"Store already exists."`.
  - `DELETE /store/{store_id}` (`response_model=StorePublic`): 404 check; `product_count = session.exec(select(func.count()).select_from(Product).where(Product.store_id == store_id)).one()`;
    if `product_count`: 409 with detail `f"Store is used by {product_count} product{'' if product_count == 1 else 's'}."`;
    else `session.delete(store)`, commit; `except IntegrityError` → rollback, 409 `"Store is referenced
    by another resource."` (race backstop); return the deleted store.
- [x] Register it in `backend/app.py`: add `stores` to the `from routers import …` line and
  `app.include_router(stores.router)` after `app.include_router(rooms.router)`.
- [x] Remove the stale `# No store router yet: the CRUD endpoints and UI arrive with the
  store-manager feature.` comment in `backend/models/store.py`, and reword the `_seed_store` comment in
  `backend/tests/test_products_router.py` and `backend/tests/test_grocery_items_router.py` to say the
  store is seeded through the shared session for brevity (drop the "No store router exists yet (F19)"
  wording; the helper itself stays).
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_stores_router.py tests/test_store_model.py
  tests/test_products_router.py tests/test_grocery_items_router.py` passes, then the full
  `cd backend && .venv/bin/pytest` (expect only the 5 deferred-feature skips).
  - ✅ COMPLETE (2026-12-04): red confirmed (22 router + 6 model tests failed); targeted run 171 passed;
    full suite 712 passed, 5 skipped. Review added a whitespace-duplicate 409 test (POST and PUT).

### 2. Frontend: `Store` type and `storesAPI` (TDD)
Add the wire types and the API client whose literals match the backend routes exactly.

**To-do:**
- [x] In `frontend/types/MealPlanTypes.ts`, after the Room block, add (comment: wire mirror of backend
  `StorePublic`, `backend/models/store.py`):
  a multi-line `StoreBase` written like `RoomBase` (one field per line, so the trailing comment
  cannot swallow the closing brace):
  ```ts
  interface StoreBase {
    name: string;
    color: string; // "#rrggbb"
  }
  ```
  then `export interface Store extends StoreBase { id: number; }`, `export type StoreCreate = StoreBase;`,
  `export interface StoreUpdate { name?: string; color?: string; }`.
- [x] **Red:** create `frontend/api/__tests__/storesAPI.test.ts` on the `roomsAPI.test.ts` pattern
  (`fetchResponse` stub, `vi.stubGlobal('fetch', fetchMock)`): `createStore` → `'/api/store'` POST with
  `JSON.stringify({ name: 'Costco', color: '#2e7d32' })`; `getStores` → `'/api/stores/'`, no method/body;
  `getStore(3)` → `'/api/store/3'`; `updateStore(3, { color: '#123456' })` → `'/api/store/3'` PUT with
  that body only; `deleteStore(3)` → `'/api/store/3'` DELETE, no body; a 409 response
  (`fetchResponse(409, { detail: 'Store is used by 1 product.' })`) rejects with
  `toMatchObject({ status: 409, message: 'Store is used by 1 product.' })` (spy `console.error` with a
  no-op `mockImplementation`). Run `npx vitest run frontend/api/__tests__/storesAPI.test.ts`; confirm it
  fails (module missing).
- [x] **Green:** create `frontend/api/storesAPI.ts` mirroring `roomsAPI.ts`: unexported `class StoresAPI
  extends BaseAPI` with `createStore(store: StoreCreate)`, `getStores()`, `getStore(storeId: number)`,
  `updateStore(storeId: number, store: StoreUpdate)`, `deleteStore(storeId: number)` (comment: the
  backend refuses with 409 while a Product references the store), and `export const storesAPI = new
  StoresAPI();`. Imports `@/types/MealPlanTypes` and `./baseAPI`.
- [x] Verify: `npx vitest run frontend/api/__tests__/storesAPI.test.ts` passes; `npm run typecheck` and
  `npm run lint`.

### 3. Frontend: `StoreManager` component (TDD)
Build the Utils card that lists, adds, edits and deletes stores, styled like `RoomManager`.

**To-do:**
- [x] **Red:** create `frontend/components/Utils/__tests__/StoreManager.test.tsx` on the
  `RoomManager.test.tsx` pattern (`vi.mock('@/api/storesAPI', () => ({ storesAPI: { getStores: vi.fn(),
  createStore: vi.fn(), updateStore: vi.fn(), deleteStore: vi.fn() } }))`, `fireEvent`, default
  `getStores` resolving `[{ id: 1, name: 'Costco', color: '#2e7d32' }, { id: 2, name: 'Aldi', color:
  '#1e40af' }]`). Tests:
  - lists stores sorted by name with a swatch each (`screen.getByTestId` is not used; assert the swatch
    via the row's `span[data-swatch]` style `background-color`, e.g. `rgb(46, 125, 50)` for Costco) and the
    count text `2 stores`; the rendered order is asserted (review DD-5): `screen.getAllByText(/^(Aldi|Costco)$/)
    .map((el) => el.textContent)` equals `['Aldi', 'Costco']` although `getStores` returned Costco first;
  - empty list shows `No stores yet. Add one above.`; a `getStores` rejection shows `Failed to load stores`;
  - add (order-sensitive, Pass-2 DD-1): `createStore` resolves `{ id: 3, name: 'Albertsons', color:
    '#aa0000' }`; change `New store name` to `Albertsons` and `New store color` to `#aa0000`, click
    `Add Store` → `createStore` called with `{ name: 'Albertsons', color: '#aa0000' }`, the rendered order
    `screen.getAllByText(/^(Albertsons|Aldi|Costco)$/).map((el) => el.textContent)` equals
    `['Albertsons', 'Aldi', 'Costco']` (the new row is sorted in, not appended), name input cleared, and
    `New store color` still has value `#aa0000` (review DD-5: the color is kept); `Add Store` disabled
    while the name is blank;
  - add failure (review DD-5): type `Albertsons` in `New store name`; `createStore` rejects with
    `new APIError('Store already exists.', 409)` → the message `Store already exists.` is shown and no
    `Albertsons` row appears;
  - edit: `updateStore` resolves `{ id: 1, name: 'Costco Wholesale', color: '#00ff00' }`; click
    `Edit Costco`, change the `Store name` input to `Costco Wholesale` and the `Store color` input to
    `#00ff00`, click `Save store` → `updateStore(1, { name: 'Costco Wholesale', color: '#00ff00' })` and
    the row updates; Escape in the name input and the `Cancel edit` button both leave edit mode without
    calling `updateStore`;
  - rename-only edit (review DD-3): `updateStore` resolves `{ id: 1, name: 'Costco Wholesale', color:
    '#2e7d32' }`; click `Edit Costco`, change only `Store name` to `Costco Wholesale`, click `Save store`
    → `updateStore(1, { name: 'Costco Wholesale', color: '#2e7d32' })` (the color seeded from Costco is
    sent unchanged);
  - rename and reorder (Pass-2 DD-1): `updateStore` resolves `{ id: 1, name: 'Acme', color: '#2e7d32' }`;
    click `Edit Costco`, change `Store name` to `Acme`, click `Save store` →
    `screen.getAllByText(/^(Acme|Aldi)$/).map((el) => el.textContent)` equals `['Acme', 'Aldi']` (the
    edited row is re-sorted);
  - edit seeding: click `Edit Costco`, then `Cancel edit`, then `Edit Aldi` → the `Store name` input has
    value `Aldi` and the `Store color` input has value `#1e40af`;
  - an `updateStore` rejection with `new APIError('Store already exists.', 409)` shows that message;
  - delete: `deleteStore` resolves the deleted store `{ id: 1, name: 'Costco', color: '#2e7d32' }`; click
    `Delete Costco`, confirm text `Delete "Costco"?`, click `Yes` → `deleteStore(1)` and the row
    disappears;
  - delete 409: `deleteStore` rejects with `new APIError('Store is used by 2 products.', 409)` → the
    message is shown and the Costco row remains after `Cancel delete`.
  Run it and confirm it fails (module missing).
- [x] **Green:** create `frontend/components/Utils/StoreManager.tsx` (default export, no props), copying
  `RoomManager.tsx`'s classes, structure and handlers minus the room hierarchy and pantry fetch:
  - imports `useEffect, useState` from `react`, `Check, Edit, Plus, X` from `lucide-react`,
    `Store` from `@/types/MealPlanTypes`, `storesAPI` from `@/api/storesAPI`;
  - `const DEFAULT_STORE_COLOR = '#2e7d32';` and `byName` sort;
  - state: `stores`, `newStoreName`, `newStoreColor` (`DEFAULT_STORE_COLOR`), `editingId: number | null`,
    `editName`, `editColor`, `confirmDeleteId: number | null`, `saving`, `error: string | null`;
  - load in `useEffect` with try/catch: success `setStores([...result].sort(byName))`, failure
    `console.error` + `setError('Failed to load stores')`;
  - header copied from RoomManager: `<div className="flex justify-between items-center mb-6">` holding
    `<h2 className="text-xl font-bold">Stores</h2>` and `<span className="text-gray-400 text-sm">` with
    `{stores.length} {stores.length === 1 ? 'store' : 'stores'}`; an empty list renders
    `<p className="text-gray-400 mt-3">No stores yet. Add one above.</p>` in place of the rows;
  - create row: name input (`aria-label="New store name"`, placeholder `New store name…`, Enter
    submits), `<input type="color" aria-label="New store color" value={newStoreColor}
    className="h-10 w-12 p-1 border rounded-lg bg-gray-700 border-gray-600 cursor-pointer">`, and the
    `Add Store` button (`Plus` icon, disabled on blank name or `saving`); create sends
    `{ name: newStoreName.trim(), color: newStoreColor }` (as RoomManager trims); on success append +
    sort, clear the name (keep the color);
  - rows: a swatch `<span data-swatch aria-hidden="true" className="w-4 h-4 rounded-full border
    border-gray-600 shrink-0" style={{ backgroundColor: store.color }} />` then the name; buttons
    `Edit <name>` (`Edit` icon, `title="Edit"`) and `Delete <name>` (`X` icon);
  - edit mode: the edit-start handler (the `Edit <name>` button) sets `editingId`, seeds `editName`
    and `editColor` from the store being edited (never from the previous edit or the default color), and
    clears `confirmDeleteId`; the delete-request handler (the `Delete <name>` button) sets
    `confirmDeleteId` and clears `editingId`, as RoomManager's `handleRenameStart`/`handleDeleteRequest`
    do, so edit and delete-confirm never show at once;
    name input `aria-label="Store name"` (autoFocus, Enter saves, Escape cancels), color input
    `aria-label="Store color"`, `Save store` (`Check`) and `Cancel edit` (`X`) buttons; save sends
    `{ name: editName.trim(), color: editColor }` and replaces the row (re-sorted); blank name disables
    Save. The UI already trims names on create and edit; the backend strip + non-blank validator (DD-3)
    is the API-level guard;
  - delete mode: inline `Delete "<name>"?` with `Yes` and `Cancel delete` like RoomManager; on success
    remove the row locally; on error keep the confirm row open;
  - every failure path sets `error` to `err instanceof Error ? err.message : '<fallback>'` (fallbacks
    `Failed to create store`, `Failed to update store`, `Failed to delete store`), so a 409's backend
    detail reaches the user; error shown as `<p className="text-red-500 text-sm mt-2">`.
- [x] Verify: `npx vitest run frontend/components/Utils/__tests__/StoreManager.test.tsx` passes;
  `npm run typecheck` and `npm run lint`.
  - ✅ COMPLETE (2026-12-04): red confirmed (module missing); StoreManager suite 15/15 passed;
    typecheck and lint clean. Review: 3/3 PASS, no fixes.

### 4. Wire `StoreManager` into the Utils tab
Render it after `RoomManager` and keep `Utils.test.tsx` isolated from its fetch.

**To-do:**
- [x] In `frontend/components/Utils/_Utils.tsx`, add `import StoreManager from "./StoreManager";` after
  `import RoomManager from "./RoomManager";`, and render `{/* Stores (shops products are bought from) */}`
  `<StoreManager />` directly after `<RoomManager />`.
- [x] In the same file, change the inner wrapper `<div className="h-full flex flex-col overflow-hidden">`
  (the one directly inside `#utilsContainer`) to `<div className="h-full flex flex-col overflow-y-auto">`
  so the Utils tab scrolls and a StoreManager past the viewport stays reachable (review DD-1). The
  inner Users and Meal Kinds lists keep their own `flex-grow overflow-y-auto`.
- [x] In `frontend/components/Utils/__tests__/Utils.test.tsx`, add beside the RoomManager mock:
  `// StoreManager fetches on mount and is covered by its own suite.` and
  `vi.mock('@/components/Utils/StoreManager', () => ({ default: () => null }));`.
- [x] Verify: `npx vitest run frontend/components/Utils` passes; `npm run typecheck` and `npm run lint`.
  - ✅ COMPLETE (2026-12-04): Utils vitest 5 files / 39 tests passed; typecheck and lint clean.
    Review: 3/3 PASS, no fixes.

### 5. Verify All Tests Pass
Run the full suites and check every Expected-end-state fact.

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all pass (5 expected deferred-feature skips).
  - ✅ 712 passed, 5 skipped (2026-12-04).
- [x] Run `npm run test` and confirm all pass.
  - ✅ 35 files / 392 tests passed (2026-12-04).
- [x] Run `npm run typecheck` and `npm run lint` with zero errors.
  - ✅ both exit 0 (2026-12-04).
- [x] Check the Expected end state: `grep -n "stores" backend/app.py` shows the import and
  `include_router`; `grep -nE "'/stores/'|'/store'|/store/\\$\\{" frontend/api/storesAPI.ts` shows the
  exact literals; `grep -n "StoreManager" frontend/components/Utils/_Utils.tsx
  frontend/components/Utils/__tests__/Utils.test.tsx` hits both; `grep -rn --exclude-dir=.venv
  "No store router" backend` prints nothing (covers `models/store.py` and both `_seed_store` comments;
  `.venv` is excluded because its unreadable `cacert.pem` files make grep print warnings);
  `grep -n "overflow-hidden" frontend/components/Utils/_Utils.tsx` prints nothing;
  `grep -rn "@mui" frontend/components/Utils/StoreManager.tsx` prints nothing. For every "prints
  nothing" gate, grep's exit status 1 (no match) is the pass; exit 0 means a hit to fix.
  - ✅ (2026-12-04) app.py import (l.19) + `include_router(stores.router)` (l.365); storesAPI literals
    `'/store'`, `'/stores/'`, `` `/store/${storeId}` `` x3; StoreManager hits `_Utils.tsx` (l.10, 148) and
    `Utils.test.tsx` (l.12-13); "No store router", "overflow-hidden" and "@mui" gates all exit 1.
- [x] Investigate and fix any failures before marking the plan finished.
  - ✅ No failures (2026-12-04).

## Manual checks (reference for the merge-gate verification; not executor boxes)
These are not read by `/run-feature`, whose Phase B brief is built from the diff; use them in place of
any brief step that would create Products on `M4I.db` (review DD-2).
- Start the app with `npm run dev:all` (root `package.json`), open the Utils tab, add a store named
  "Test Store" with a picked color, edit its name and color, then delete it. Nothing touches real
  Products, and the delete leaves no residue in `M4I.db`. The delete-409 path ("Store is used by N
  product(s).") is proven by the pytest and vitest suites, not live (review DD-2). If a `Test Store` row
  is already listed from an interrupted earlier check, delete it first; the card ends the check with no
  `Test Store` row.
- On a phone-sized window, scroll to the bottom of the Utils tab: the Stores card's Add Store row is
  visible and usable (review DD-1).

## Status
finished: true
