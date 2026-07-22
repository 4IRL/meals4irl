# Push Review: roadmap/init

## Review 1
Generated: 2026-07-21 20:57
Comparison: origin/main...HEAD
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
No XSS, injection, secret-leak, or destructive-operation issues found; backend uses parameterized SQLModel queries throughout, frontend properly encodes URI segments (including a deliberate dot-only-barcode guard against path normalization tricks) and never uses dangerouslySetInnerHTML/eval/innerHTML.

#### 2. Correctness — PASS
Backend FK/cycle/soft-delete logic and frontend hooks/lib/components are internally consistent; no correctness defects besides one cosmetic inconsistency:
- minor — `backend/routers/products.py:419` — `update_product`'s IntegrityError handler calls `_integrity_detail(exc, product_data.barcode)` (the raw exclude_unset payload) instead of the post-`apply_update` `product.barcode` that `create_product` uses. Currently only affects 409 message text, but it is a latent trap if the payload shape changes.

#### 3. Simplicity & Conciseness — PASS
Well-scoped diff, no over-engineering. Minor duplication only:
- minor — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — the "refetch pantry items by product_id + include_unlisted, swallow failure" block is duplicated verbatim three times (addInstance, 409-duplicate branch, pantry-POST-failure branch).
- minor — `ProductCreateForm.tsx` / `EditPantryItemModal.tsx` — identical `inputClasses`/`labelClasses` Tailwind constants defined in both files.
- minor — `_Pantry.tsx` restoreItem / `_ScanModal.tsx` restoreInstance — duplicated "reset qty to 1 if <= 0" restore logic.

#### 4. Test Coverage — FAIL
Backend router/model coverage for Product/Room endpoints and pantry changes is thorough, but:
- **major** — `frontend/hooks/useCamera.ts` — the new 123-line hook has zero test execution; every consumer test `vi.mock`s it away. Untested: the DOMException.name → user-message switch, the `startTokenRef` race guard (a regression there lets a camera stream keep running after the user closes the scan modal), and stream-track cleanup in `stopCamera`. Sibling hook `useScanLoop` has a dedicated 209-line test file; the same treatment is missing here.
- minor — `ProductCreateForm.tsx:65` — client-side validation branches (blank name, containerSize <= 0, missing ingredient, qty <= 0) never triggered by any test.
- minor — `EditPantryItemModal.tsx:483` — "Stocked-on date is required." branch and the "(unknown room)" fallback option are untested.
- minor — `frontend/apiServiceClasses/roomsAPI.ts` — no dedicated unit test; RoomManager tests mock the whole module, so the real URL/verb/body building (incl. `parent_id: null` reparent contract) never runs.
- minor — `frontend/apiServiceClasses/productsAPI.ts` — only `getProductByBarcode` is directly tested; other CRUD methods are always mocked away.
- minor — `backend/tests/test_pantry_router.py` — no test that PUT with explicit `null` clears a previously-set optional field (brand/store/expiryDate) via `apply_update`'s exclude_unset semantics, which EditPantryItemModal depends on.

#### 5. Completeness & Cleanup — PASS
Clean: no debug code, no new TODO/FIXME/HACK, no stubs; the one intentional placeholder ("Add to Grocery List") is explicitly disabled/tooltipped and covered by a test. The diff also removes two pre-existing commented-out code blocks.

#### 6. Consistency & Style — FAIL
Largely consistent with project conventions, but:
- **major** — `frontend/components/Utils/RoomManager.tsx` — `const byName = (a: Room, b: Room) => a.name.localeCompare(b.name);` violates the project's explicit "no single-letter variable names" rule (only instance in the diff).
- minor — `backend/models/product.py:231` — `Optional["Ingredient"]` is the only `Optional[...]` in the backend (all other models use `X | None`); unavoidable for a forward-ref string without future annotations, but deserves a one-line comment saying so.
- minor — `EditPantryItemModal.tsx` — imports use explicit `.ts`/`.tsx` extensions while every other new sibling file in this PR omits them.

#### 7. Integration Risk — PASS
Additive, well-integrated change; the PantryItem qty/containerSize int→float widening is documented in the plans per the no-Alembic delete-and-reseed convention; route ordering, FK enforcement, and API contracts consistent across backend/frontend.
- minor — `package.json` — `barcode-detector` pinned exactly to "3.2.1" while every other dependency uses caret ranges.

#### 8. Error Handling & Silent Failures — FAIL
Backend routers and most of the new scan/room UI handle errors thoroughly (typed APIError, status-aware 409/404 handling, documented non-fatal Promise.allSettled fallbacks, tested continuous-retry scan loop), but:
- **major** — `frontend/hooks/useCamera.ts:55` — a rejected `video.play()` promise is caught and only `console.warn`ed in DEV; in production nothing is logged and no error state is set while `cameraActive` is already true. The UI shows "Scanning — detection is automatic" with the overlay while the video never renders frames and the scan loop's `readyState >= 2` gate never passes — a scanner that looks active but silently never detects anything. Hides NotAllowedError (autoplay policy), NotSupportedError, AbortError.
- minor — `frontend/components/Pantry/_Pantry.tsx:129` — `fetchPantry`'s catch only sets page-level `error` on initial load; background refreshes (after archive/restore, and ScanModal's `refreshPantry`) just `console.error` and return null, so callers can't detect a stale list after a successful mutation whose refetch failed.

#### 9. Type Design — PASS
New Product/Room SQLModel types and frontend mirrors are well-designed (barcode normalization centralized in a shared validator, numeric invariants via Field constraints at the construction boundary, room cycle-prevention isolated and documented).
- minor — `productsAPI.ts:38` / `roomsAPI.ts:21` — `updateProduct`/`updateRoom` accept `Partial<Product>`/`Partial<Room>` instead of dedicated `ProductUpdate`/`RoomUpdate` wire types, unlike the `PantryItemUpdate` pattern this same diff established (null-vs-omit semantics; `Partial<T>` also spuriously allows `id`).
- minor — `backend/models/product.py:30` — `Product.format` is free-form `str | None` despite the canonical closed `SCAN_FORMATS` set; optional/low priority since it is display-only today.

### To-Do: Required Changes

- [x] **Surface `video.play()` failures in useCamera** — `frontend/hooks/useCamera.ts` (~line 55), `frontend/components/Pantry/ScanModal/ScannerView.tsx` — In the effect that assigns `srcObject` and calls `.play()`, replace the DEV-only `console.warn` catch with setting `cameraError` (or a distinct playback-error state) surfaced in ScannerView regardless of build mode, and/or stop the camera and fall back to the "Camera is off / Start Camera" view so the UI never claims to be scanning when playback failed (autoplay policy NotAllowedError, NotSupportedError, AbortError).
- [x] **Add unit tests for useCamera** — new `frontend/hooks/__tests__/useCamera.test.ts` — Drive the hook directly via renderHook with a mocked `navigator.mediaDevices.getUserMedia`: assert the user-facing `cameraError` text for each DOMException name (NotAllowedError/NotFoundError/NotReadableError/default), assert `stopCamera` stops all tracks and clears `videoRef.srcObject`, assert the `startTokenRef` race guard stops (not activates) a stream that resolves after `stopCamera`/unmount, and cover the new playback-error path from the previous item. Mirror the structure of `frontend/hooks/__tests__/useScanLoop.test.ts`.
- [x] **Rename single-letter comparator params in RoomManager** — `frontend/components/Utils/RoomManager.tsx` — Change `const byName = (a: Room, b: Room): number => a.name.localeCompare(b.name);` to descriptive names, e.g. `(roomA, roomB)`, per the project's no-single-letter-variable-names rule.
- [x] **Use applied barcode in update_product's 409 detail** — `backend/routers/products.py` (~line 419) — In the IntegrityError handler, call `_integrity_detail(exc, product.barcode)` (post-`apply_update` value) instead of `product_data.barcode`, matching `create_product`.
- [x] **Extract a `refetchInstances` helper in ScanModal** — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — Replace the three verbatim copies of the "refetch pantry items by product_id + include_unlisted, swallow failure" block (addInstance, 409-duplicate branch, pantry-POST-failure branch) with one helper, e.g. `const refetchInstances = async (productId: number) => { try { setInstances(await pantryAPI.getPantryItems({ product_id: productId, include_unlisted: true })); } catch { /* best-effort */ } }`.
- [x] **Share form style constants** — `frontend/components/Pantry/ScanModal/ProductCreateForm.tsx`, `frontend/components/Pantry/EditPantryItemModal.tsx` — Move the identical `inputClasses`/`labelClasses` Tailwind constants to a shared module (e.g. `frontend/components/Pantry/formStyles.ts`) and import from both.
- [x] **Factor shared restore-qty logic** — `frontend/components/Pantry/_Pantry.tsx` (restoreItem), `frontend/components/Pantry/ScanModal/_ScanModal.tsx` (restoreInstance) — Extract a shared `restorePantryItem(item)` helper (e.g. in `frontend/lib/pantry.ts`) for the duplicated `qty: item.qty > 0 ? item.qty : 1` + `pantryAPI.updatePantry` restore call.
- [x] **Test ProductCreateForm validation branches** — `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx` (or a standalone ProductCreateForm test) — Assert each formError message appears and the API is not called for blank product name, containerSize <= 0, missing ingredient link, and qty <= 0, mirroring the "Edit modal validation and failure paths" block in Pantry.test.tsx.
- [x] **Test EditPantryItemModal date validation and unknown-room fallback** — `frontend/components/Pantry/__tests__/Pantry.test.tsx` — Add a test clearing the "Stocked on" date input asserting "Stocked-on date is required." appears and `updatePantry` is not called; add a test seeding a pantry item whose `room_id` matches no room and asserting the "(unknown room)" option renders and stays selected.
- [x] **Add roomsAPI unit tests** — new `frontend/apiServiceClasses/__tests__/roomsAPI.test.ts` — Stub global fetch and assert URL/method/body for createRoom, getRooms, getRoom, updateRoom (including the `parent_id: null` reparent-to-top-level contract), and deleteRoom, following the pantryAPI.test.ts pattern.
- [x] **Extend productsAPI unit tests to all CRUD methods** — `frontend/apiServiceClasses/__tests__/productsAPI.test.ts` — Add cases for createProduct, getProducts, getProduct, updateProduct, and deleteProduct verifying URL/method/body (currently only getProductByBarcode is directly tested).
- [x] **Add backend test for null-clears-field PUT semantics** — `backend/tests/test_pantry_router.py` — Create a pantry item with brand/store set, PUT `{"brand": null, "store": null}`, and assert the response and a follow-up GET show both fields as null (the exclude_unset behavior EditPantryItemModal depends on).
- [x] **Comment the Optional[] forward-ref exception** — `backend/models/product.py` (~line 231) — Add a one-line comment on `ingredient: Optional["Ingredient"] = Relationship()` explaining that a forward-ref string can't be combined with `| None` without `from __future__ import annotations`, so it doesn't read as a style slip.
- [x] **Drop import extensions in EditPantryItemModal** — `frontend/components/Pantry/EditPantryItemModal.tsx` — Remove the explicit `.ts`/`.tsx` suffixes from relative imports to match the other new files added in this PR.
- [x] **Use caret range for barcode-detector** — `package.json` — Change `"barcode-detector": "3.2.1"` to `"^3.2.1"` (or add a comment if the exact pin is intentional); run npm install to refresh package-lock.json.
- [x] **Let fetchPantry callers detect background-refresh failures** — `frontend/components/Pantry/_Pantry.tsx` — Have `fetchPantry` return a success/failure boolean (or rethrow) so archiveItem/restoreItem and ScanModal's `refreshPantry` can surface a lightweight "list may be out of date, refresh to update" notice instead of only `console.error` on background refreshes.
- [x] **Add ProductUpdate/RoomUpdate wire types** — `frontend/types/MealPlanTypes.ts`, `frontend/apiServiceClasses/productsAPI.ts`, `frontend/apiServiceClasses/roomsAPI.ts` — Define ProductUpdate and RoomUpdate interfaces mirroring the backend classes (all fields optional, nullable fields `T | null`) and use them in updateProduct/updateRoom instead of `Partial<Product>`/`Partial<Room>`, matching the PantryItemUpdate pattern established in this diff.
- [x] **(Optional) Constrain Product.format to known scanner formats** — `backend/models/product.py`, `frontend/types/MealPlanTypes.ts` — If `format` is ever branched on downstream, constrain it to the `SCAN_FORMATS` set (Literal/enum + backend validation); low priority since it is display-only today and the detector layer types raw output as `string`. — *evaluated 2026-07-22: swept backend (excluding .venv) and frontend (excluding node_modules) for any branch/filter/comparison on `format` — none found; it is only assigned (seed in `backend/app.py`, detector pass-through in `useScanLoop.ts`/`_ScanModal.tsx`) and displayed (`BarcodeResult.tsx`); constraint deferred per this item's own condition*
