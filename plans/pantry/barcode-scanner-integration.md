# Barcode Scanner Integration — Pantry Inventory Bootstrap

## Summary

Bootstrap the meals4irl pantry inventory panel by absorbing the proven parts of the sibling `barcode-scanner` repo (branch `feature/barcode-persistence`, the "HomeLog" app). The integration is a **hybrid port, not a migration**: barcode-scanner's schema design (product/instance split, dual quantity semantics, hierarchical rooms, soft-delete/restore) and its frontend scanning layer (`useCamera`, `useScanLoop`, ScanModal flow) are adopted; its entire data layer (Supabase + `useCatalogue`/`useRooms` CRUD) is discarded and re-expressed natively as FastAPI + SQLModel routers following meals4irl conventions. meals4irl's theme (Tailwind dark), schema idioms (int PKs, camelCase fields, `*Base/*Create/*Public/*Update`), and architecture (API service singletons, thin CRUD routers, `apply_update`) take precedence throughout; barcode-scanner adapts to them, not vice versa.

Net-new concepts added to meals4irl: a `Product` entity (a specific purchasable item identified by barcode, carrying package size, and **linked to an `Ingredient`** — the ingredient-to-product link that grocery-list generation will later rely on), a hierarchical `Room` entity (kitchen storage locations), and PantryItem extensions (`product_id`, `room_id`, soft-delete `listed`, fractional `qty`). The scan UX: point the camera at a barcode → known product shows existing pantry instances (adjust quantity / archive / restore / add another) → unknown product opens a create form that also links or creates the backing Ingredient.

Source repo for reference during implementation: `/home/rmila/Code/260706_M4I_Reconciliation_Fable/barcode-scanner` on branch `feature/barcode-persistence`. Do not read any `.env*` files there.

## Research Findings

- **barcode-scanner's data layer must be rewritten regardless of approach.** It uses `@supabase/supabase-js` with PostgREST-specific idioms (nested embed `select("*, barcode_definitions(*)")`, `upsert(..., { onConflict: "barcode" })`) in `src/hooks/useCatalogue.js` and `src/hooks/useRooms.js`, initialized in `src/lib/supabase.js`. None of that survives contact with FastAPI + SQLite. What survives: schema design, scanning hooks, modal UX, and edge-case handling already hardened by its push-review (NaN-quantity guard, zero-qty archive confirm, missing-room visibility, archived-instance restore).
- **barcode-scanner schema** (from `supabase/migrations/*.sql`): `barcode_definitions` (uuid PK, `barcode` UNIQUE NOT NULL, `format`, `name`, `brand`, `description`, `quantity_contained numeric` default 1, `container_size_unit text` default `'fl oz'`) + `catalogue_items` (uuid PK, `product_id` FK, denormalised `barcode` copy, `listed boolean` soft-delete, `quantity numeric` default 1, `room_id`, `scanned_at`, timestamps) + `rooms` (uuid PK, `name`, self-referential `parent_id`). Soft-delete only for items (`listed=false`, never DELETE); rooms are hard-deleted.
- **Dual quantity semantics** (the core of barcode-scanner's design, and exactly what the grocery-diff algorithm needs): product-level `quantity_contained` + `container_size_unit` = package size ("24 fl oz"); instance-level `quantity` = stock count, fractional allowed (`step="0.01"`, `parseFloat`; qty ≤ 0 or NaN treated as archive). Units enum `CONTAINER_SIZE_UNITS = ['g','kg','oz','lb','mL','L','fl oz','cup','pt','qt','gal','each']` (`useCatalogue.js:4`).
- **Scanning is browser-native.** `window.BarcodeDetector` (formats incl. `ean_13`, `upc_a`, `upc_e`, `code_128`), 300ms poll loop, rear camera via `getUserMedia({video:{facingMode:"environment"}})`. Chromium-only natively — Firefox/Safari need the `barcode-detector` npm ponyfill (zxing-wasm based). Camera access requires a secure context (localhost is fine in dev; production needs HTTPS — deployment concern, out of scope here).
- **Portable frontend modules** (prop-driven, zero Supabase coupling): `src/hooks/useCamera.js`, `src/hooks/useScanLoop.js`, `src/components/scanner/*` (`ScannerView`, `CameraView`, `DetectionPanel`, `BarcodeResult`, `ScanModal` with its list-mode vs add-form-mode and `ArchivedInstanceRow`), pure helpers `getRoomPath`/`buildRoomOptions` (`useRooms.js:4-39`, cycle-guarded), `RoomManager`. Its catalogue-view components are NOT ported — meals4irl already has a pantry table (`frontend/components/Pantry/_Pantry.tsx`).
- **No product lookup API exists in either app.** All product metadata is manually entered in barcode-scanner. OpenFoodFacts/UPC autofill is a net-new enhancement deferred to a future plan.
- **meals4irl current pantry state**: `PantryItemBase` (`backend/models/pantry.py:11`): `qty: int`, `containerSize: int (gt=0)`, `containerUnit: str`, `lastStocked: date`, `brand/store/expiryDate` optional, required `ingredient_id` FK. No room, no product/barcode. Pantry router is uniform CRUD (`backend/routers/pantry.py`). Frontend panel (`_Pantry.tsx`) is read+create only — Edit / "Add to Grocery List" / delete row buttons are dead placeholders; `CreatePantryItemModal` handles ingredient find-or-create by `(name, qualifiers)` via `getIngredientID` (`M4I.tsx:101`) and has a known create-race TODO.
- **meals4irl conventions to follow**: models under `backend/models/` re-exported in `models/__init__.py`; routers registered in `backend/app.py:274-279`; PUT = partial update via `apply_update` (`routers/_utils.py`); no Alembic — schema changes require deleting `backend/M4I.db` (lifespan reseeds via `needs_seed` canary); pytest fixtures `session`/`client` in `backend/tests/conftest.py`; deferred features tracked in `test_deferred_features.py`; frontend API calls via class singletons in `frontend/apiServiceClasses/` over `baseAPI.ts`; types mirrored in `frontend/types/MealPlanTypes.ts`; Vitest + RTL bootstrapped (`npm run test`).
- **Fractional stock is a hard requirement.** The target grocery algorithm (see `frontend/types/MealPlanTypes.ts:7-23`) computes need as `required − qty × containerSize` with qty values like 0.5 — so `PantryItem.qty` must become `float` (it is `int` today) and `containerSize` should become `float` for metric sizes.
- **Design decisions taken in this plan** (revisit during review): (a) `Product` carries package size AND `PantryItem` keeps its own `containerSize`/`containerUnit`, copied from the product at scan-time — preserves non-barcode manual entries unchanged and keeps grocery math uniform over PantryItem alone; (b) `PantryItem.ingredient_id` stays required and is copied from `Product.ingredient_id` at creation — the scan flow forces linking/creating an Ingredient for new products so grocery math never dead-ends; (c) deleting a Room nulls `room_id` on its items and reparents child rooms to the deleted room's parent (friendlier than 409, matches barcode-scanner's hard-delete spirit without orphaning); (d) scanner lives inside the Pantry tab as a full-screen modal, not a new nav tab; (e) barcode-scanner's `barcode` denormalised copy on instances is dropped — SQLite joins are cheap and the REST API returns the joined product.

## Steps

### 1. Backend: Product and Room models + PantryItem extensions — COMPLETE (2026-07-20)

Single atomic schema step (no Alembic — one `M4I.db` deletion covers all changes). Follow the `*Base` / table / `*Create` / `*Public` / `*Update` pattern exactly as in `backend/models/pantry.py`.

**To-do:**
- [x] Create `backend/models/product.py`. `ProductBase`: `barcode: str | None = Field(default=None, unique=True, index=True)` (nullable — allows future non-barcoded products; SQLite permits multiple NULLs under UNIQUE), `format: str | None = None` (detector format, e.g. `ean_13`), `name: str`, `brand: str | None = None`, `description: str | None = None`, `containerSize: float = Field(gt=0, default=1)`, `containerUnit: str = "each"`, `ingredient_id: int | None = Field(default=None, foreign_key="ingredient.id")`. `Product(table=True)` adds `id: int | None = Field(default=None, primary_key=True)` and `ingredient: Ingredient | None = Relationship()`. Add `ProductCreate`, `ProductPublic` (Base + id), `ProductUpdate` (all-optional).
- [x] Create `backend/models/room.py`. `RoomBase`: `name: str`, `parent_id: int | None = Field(default=None, foreign_key="room.id")`. `Room(table=True)` adds `id`. Add `RoomCreate`, `RoomPublic`, `RoomUpdate`. Do NOT add an ORM self-relationship — the hierarchy is resolved client-side from the flat list (mirrors barcode-scanner's `buildRoomOptions`).
- [x] Edit `backend/models/pantry.py` `PantryItemBase`: change `qty: int` → `qty: float`, `containerSize: int = Field(gt=0)` → `containerSize: float = Field(gt=0)`; add `product_id: int | None = Field(default=None, foreign_key="product.id")`, `room_id: int | None = Field(default=None, foreign_key="room.id")`, `listed: bool = True`. Keep `ingredient_id` required. Update `PantryItemUpdate` with the new optional fields.
- [x] Export the new models from `backend/models/__init__.py` (import order: room and product before pantry, since PantryItem now declares FKs to both).
- [x] Extend the lifespan seed in `backend/app.py`: two rooms ("Pantry" top-level, "Freezer" top-level), one product (e.g. barcode `036200002506`, name "Old World Style Traditional Spaghetti Sauce", brand "Ragu", containerSize 24, containerUnit "fl oz", linked to a seeded ingredient), and link one existing seed pantry row to it (qty 0.5, room "Pantry") — this makes the worked example from the project brief demo-able. Keep it inside the existing single seed transaction. *(Done: Product links to the existing seeded `sauce [pasta, tomato, red, marinara]` ingredient; the former prunes pantry row became the Ragu demo row — 0.5 × 24 fl oz, brand Ragu, room "Pantry", ingredient matching the product per design decision (b).)*
- [x] Delete `backend/M4I.db` (dev machine only) so the next startup rebuilds and reseeds. *(No `M4I.db` existed — nothing to delete.)*
- [x] Add a `CONTAINER_SIZE_UNITS`-style member check to `backend/enums.py` only if trivially compatible with the existing `massUnitsEnum`/`volumeUnitsEnum`/`eachUnitsEnum`; otherwise leave unit validation to the existing xfail convention in `test_deferred_features.py` (do not wire enum validation here — it is a tracked deferred feature). *(Not trivially compatible — barcode-scanner uses `oz`/`lb`/`each` vs existing `ozm`/`lbm`/`ea`; left to the deferred-features convention.)*
- [x] Run `cd backend && .venv/bin/pytest` — all existing tests must pass (pantry router tests may need `qty`/`containerSize` literal adjustments if they assert int types). *(141 passed, 0 failed, 5 skipped, 2 xfailed. Pre-existing env issue fixed: httpx 0.28.1 was incompatible with starlette 0.27 TestClient — downgraded venv to httpx 0.27.2. Full-shape pantry test updated for new `product_id`/`room_id`/`listed` fields.)*

### 2. Backend: products and rooms routers + pantry query filters — COMPLETE (2026-07-20)

Thin CRUD following `backend/routers/pantry.py` and `_utils.apply_update`; register in `backend/app.py` alongside the existing routers.

**To-do:**
- [x] Create `backend/routers/products.py`: `POST /product` (409 on duplicate barcode via IntegrityError, message naming the barcode), `GET /products/`, `GET /product/{id}`, `PUT /product/{id}` (apply_update), `DELETE /product/{id}` (409 if referenced by pantry items, mirroring the ingredient-delete precedent), plus `GET /product/by_barcode/{barcode}` → `ProductPublic` or 404 (the scan flow's first call; register before `/product/{id}` so the literal segment isn't shadowed — same ordering concern as `/recipe/draft`).
- [x] Create `backend/routers/rooms.py`: full CRUD `/room(s)`. `PUT /room/{id}`: reject a `parent_id` that creates a cycle or self-parenting (walk the parent chain server-side; 422 on cycle). `DELETE /room/{id}`: in one transaction, set `room_id = NULL` on that room's pantry items and reparent child rooms to the deleted room's `parent_id`, then delete. *(POST/PUT with an orphan `parent_id` return 409 via IntegrityError, matching the FK-conflict convention.)*
- [x] Extend `GET /pantry_items/` in `backend/routers/pantry.py` with optional query params: `product_id: int | None`, `barcode: str | None` (join through Product), `include_unlisted: bool = False` (default excludes `listed == False`; the scan modal passes `true` so archived instances remain matchable/restorable, mirroring barcode-scanner's fetch-all behavior).
- [x] Tests: `backend/tests/test_products_router.py` (CRUD, duplicate-barcode 409, by_barcode hit + 404, delete-referenced 409), `backend/tests/test_rooms_router.py` (CRUD, cycle rejection, delete nulls item `room_id` and reparents children), extend `backend/tests/test_pantry_router.py` (new filters, fractional qty round-trip, `listed` toggling via PUT, create with `product_id`/`room_id`). Use the existing `client`/`session` fixtures.
- [x] Run `cd backend && .venv/bin/pytest` — green. *(191 passed, 5 skipped, 2 xfailed — 50 new tests over Step 1's 141.)*

### 3. Frontend: scanning hooks + BarcodeDetector ponyfill — COMPLETE (2026-07-20)

Port the two Supabase-free hooks from barcode-scanner into TypeScript. Source: `barcode-scanner/src/hooks/useCamera.js`, `useScanLoop.js`.

**To-do:**
- [x] `npm install --save-exact barcode-detector@<latest validated>` (zxing-wasm–based ponyfill). Create `frontend/lib/barcodeDetector.ts` that imports the ponyfill's side-effect registration only when `!("BarcodeDetector" in window)`, so Chromium keeps the native detector. *(Pinned `barcode-detector@3.2.1`. Registration is a conditional dynamic import via an exported `barcodeDetectorReady` promise — the ponyfill chunk is code-split and never downloaded on Chromium; failures warn behind the DEV gate and flip `supported` false in `useCamera`.)*
- [x] Port `useCamera` → `frontend/hooks/useCamera.ts`: keep `getUserMedia({video:{facingMode:"environment", width:{ideal:1280}, height:{ideal:720}}})`, stream lifecycle via refs, support check, and detector construction. Trim formats to the grocery-relevant set `["ean_13","ean_8","upc_a","upc_e","code_128"]`. Surface camera-denied and unsupported states as returned state (the Pantry panel renders the message; do not port barcode-scanner's Toast). *(Review hardening beyond the source: unmount cleanup stops the stream, a start-token invalidates getUserMedia races, double-start is a no-op, and `cameraError` distinguishes denied / no camera / camera-busy / insecure-context.)*
- [x] Port `useScanLoop` → `frontend/hooks/useScanLoop.ts`: 300ms recursive `setTimeout` poll, `readyState >= 2` gate, first-barcode pick, `lastDetectedRef` dedupe, auto-stop camera on hit, `clearDetected()`. Do not swallow detect errors silently — `console.warn` behind the existing dev gate convention. *(Also hardened per review: a `cancelled` flag prevents an in-flight `detect()` from setting state or rescheduling after cleanup, and the 400ms flash timer is cleared on unmount.)*
- [x] Vitest tests for `useScanLoop` (mock detector: fires callback once per code, dedupes repeats, clears) modeled on barcode-scanner's existing hook tests. `npm run test` green. *(10 new tests in `frontend/hooks/__tests__/useScanLoop.test.ts`: detection+flash+auto-stop, loop halt after hit, first-of-many pick, dedupe across camera restart, clearDetected re-trigger, different-code re-hit, readyState gate + release, inactive-camera no-op, detect-error resilience, unmount cleanup. Full suite 22/22 green; strict `tsc --noEmit` clean on all new files.)*

### 4. Frontend: API services + type mirrors

**To-do:**
- [ ] Add `frontend/apiServiceClasses/productsAPI.ts` and `roomsAPI.ts` following the existing singleton pattern over `baseAPI.ts`, including `getProductByBarcode(barcode)` returning `Product | null` (map 404 → null).
- [ ] Extend `frontend/types/MealPlanTypes.ts`: `Product`, `Room` interfaces; update `PantryItemBase` with `product_id?`, `room_id?`, `listed`, and `qty: number` semantics note (fractional). Keep camelCase parity with the backend wire shapes.
- [ ] Fix the qty display in `_Pantry.tsx` rows to format fractional values (`0.5x`, not `0.5000000x`) — e.g. trim trailing zeros.

### 5. Frontend: scan flow in the Pantry tab

Port ScanModal's flow (source: `barcode-scanner/src/components/scanner/ScanModal.jsx` + `CameraView`/`DetectionPanel`/`BarcodeResult`) restyled to meals4irl's Tailwind dark theme (`bg-gray-900`/`bg-gray-800` panels, `indigo-600` accents, `lucide-react` icons). Do not import any barcode-scanner CSS.

**To-do:**
- [ ] Add a "Scan Item" button to the Pantry panel header (`frontend/components/Pantry/_Pantry.tsx`) opening a full-screen scanner modal: camera view with scanline/bracket overlay (recreate with Tailwind, referencing barcode-scanner's `CameraView` structure), Start/Stop controls, unsupported-browser and camera-denied fallbacks.
- [ ] On detection: call `getProductByBarcode`. **Known product** → list mode: fetch `pantry_items/?product_id=&include_unlisted=true`; show listed instances with quantity steppers (fractional, min 0.01; setting 0 prompts "archive this item?" and PUTs `listed:false`), an archived-instances section with Restore (PUT `listed:true`), and "Add another" (POST new PantryItem prefilled from product: `containerSize`/`containerUnit`/`brand` copied, `ingredient_id` from product, room picker, qty default 1, `lastStocked` today).
- [ ] **Unknown product** → create form: product fields (name, brand, description, containerSize, containerUnit from the units list) + **required ingredient link**: search-and-pick an existing Ingredient (reuse the `(name, qualifiers)` matching used by `CreatePantryItemModal`/`getIngredientID`) or inline-create one; then instance fields (qty, room, lastStocked). Submit = POST /product then POST /pantry_item — await the product response's `id` before the item POST (avoid replicating the CreatePantryItemModal race TODO at `_CreatePantryItemModal.tsx:87`).
- [ ] Re-scanning the same code after `clearDetected()` ("Scan another") must re-trigger; closing the modal stops the camera (port the tab-switch teardown semantics).
- [ ] Vitest tests for the modal's mode switch (known → list mode, unknown → form mode) and the archive-at-zero confirm, mocking the API services — model on barcode-scanner's `ScanModal.test.jsx`.

### 6. Frontend: rooms + completing the pantry table actions

**To-do:**
- [ ] Port `getRoomPath`/`buildRoomOptions` (pure, cycle-guarded — `barcode-scanner/src/hooks/useRooms.js:4-39`) to `frontend/lib/rooms.ts` with unit tests.
- [ ] Add a Room column to the pantry table and a room filter dropdown next to the existing search bar (hierarchical labels via `getRoomPath`, e.g. "Kitchen › Freezer"). Items with `room_id: null` show "—" and are included under an "(unassigned)" filter option.
- [ ] Port RoomManager (create/rename/delete with hierarchy picker) restyled to Tailwind, housed in the Utilities tab alongside CreateUserModal/CreateRecipeKindModal.
- [ ] Wire the pantry row's dead buttons: Edit (pencil) opens an edit modal (qty, containerSize/Unit, room, brand, store, lastStocked, expiryDate → PUT), X archives (`listed:false`) with confirm; add a "Show archived" toggle alongside "Show Out of Stock" that fetches with `include_unlisted=true` and offers Restore. Leave "Add to Grocery List" as a no-op placeholder (grocery engine is a future plan) but add a tooltip saying so.

### 7. Optional: one-off data import from the HomeLog Supabase instance

Only if the household's existing scanned data is worth keeping. The agent must NOT access Supabase credentials — the user exports data themselves (Supabase dashboard → table CSV/JSON export for `barcode_definitions`, `catalogue_items`, `rooms`).

**To-do:**
- [ ] Create `backend/scripts/import_homelog.py`: reads the three export files, maps `rooms` → Room (preserve hierarchy via two passes: insert then set parents), `barcode_definitions` → Product (`quantity_contained`→`containerSize`, `container_size_unit`→`containerUnit`; `ingredient_id` left NULL), `catalogue_items` → PantryItem (`quantity`→`qty`, `listed`, `scanned_at`→`lastStocked` date part; skip rows whose product is missing). Products without a linked Ingredient are imported but flagged in the script's summary output for manual linking via the UI (PantryItem rows for them get a placeholder Ingredient find-or-create by product name).
- [ ] Idempotency: match on barcode for products and `(product, room, lastStocked)` for items; re-running must not duplicate.
- [ ] Document the export-then-run procedure at the top of the script.

### 8. Verify

**To-do:**
- [ ] `cd backend && .venv/bin/pytest` — full suite green.
- [ ] `npm run test` — full suite green.
- [ ] Manual smoke: delete `backend/M4I.db`, start backend + `npm run dev`, open Pantry tab → seeded Ragu row shows 0.5x / 24 fl oz / room "Pantry". Scan flow: use a phone/laptop camera on any EAN-13 grocery item → unknown-product form appears; create it linked to an ingredient; re-scan → list mode with the instance. Verify archive-at-zero and restore round-trip.
- [ ] Investigate and fix any failures before marking the plan finished.

## Out of scope (future plans)

- **Grocery-list generation** (meal plan − pantry, round-up to container multiples): the centerpiece feature this plan's `Product.ingredient_id` link and fractional `qty` exist to serve. Separate plan; see `plans/roadmap.md`.
- **Unit conversion service** (mass↔volume via `Ingredient.density`): prerequisite for grocery math across units; tracked by the existing xfail convention.
- **OpenFoodFacts / UPC product autofill**: net-new in both apps; a backend proxy endpoint (`httpx`, caching, offline-tolerant) prefilling the unknown-product form.
- **Product images**, auth/multi-tenancy, HTTPS/deployment for the household touchscreen (camera requires a secure context in production).
- **Retiring the barcode-scanner repo**: once this plan ships and any data import is done, archive it.

## Status
finished: false
