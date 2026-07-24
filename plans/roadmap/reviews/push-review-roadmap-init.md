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

## Review 2
Generated: 2026-07-22 04:35
Comparison: origin/main...HEAD
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
Clean: parameterized SQLModel/SQLAlchemy throughout (no raw SQL), Pydantic validators enforce non-negative quantities and barcode normalization, frontend URL construction uses encodeURIComponent with the deliberate dot-only-barcode guard.

#### 2. Correctness — PASS
No correctness issues found: models, routers (FK/UNIQUE integrity handling, room cycle detection, pantry filter query building), app.py seed ordering/flush semantics, and the frontend scan-flow/rooms/camera hooks all behave correctly for their stated edge cases.

#### 3. Simplicity & Conciseness — FAIL
- **major** — `frontend/hooks/useScanLoop.ts` — the hook maintains a full "flash" subsystem (`flash` state, `FLASH_MS` constant, `flashTimeoutRef`, the `setFlash(true)`/timeout call on detection, and a dedicated unmount-only cleanup effect) and returns `flash` — but no consumer ever reads it; `_ScanModal.tsx` destructures only `{ detected, clearDetected }`. Dead-weight complexity.
- minor — `frontend/hooks/useCamera.ts` — `setCameraActive` and `streamRef` are in the hook's public return surface but only `useCamera.test.ts` reads them; no production component consumes either.
- minor — `frontend/components/Utils/RoomManager.tsx` — `buildRoomOptions(rooms)` is computed into `hierarchyOptions` and then called a second time inline for the parent-room `<select>`, redoing the tree flattening on every render.

#### 4. Test Coverage — PASS
Coverage described as "unusually thorough"; remaining edge-case gaps only:
- minor — `backend/models/product.py` `_normalize_barcode` validator (blank→None, strip) untested on POST and PUT.
- minor — `frontend/lib/pantry.ts` `restorePantryItem` qty>0 branch never asserted (all restore tests use qty 0).
- minor — `frontend/apiServiceClasses/baseAPI.ts` `errorMessage()` JSON.stringify branch for structured (non-string) FastAPI 422 detail untested.
- minor — `RoomManager.tsx` orphan-parent fallback (rooms excluded by `buildRoomOptions` re-appended as depth-0) untested at component level.

#### 5. Completeness & Cleanup — PASS
Clean: no debug code, no new TODO/FIXME/HACK, no stubs beyond the intentional disabled+tooltipped+tested "Add to Grocery List" placeholder; comments explain rationale and are accurate.

#### 6. Consistency & Style — PASS
Consistent throughout: naming, no single-letter identifiers, no quoted type hints outside the documented product.py exception, no window-global module communication, per-directory import/extension styles respected, router/model structure mirrors existing patterns.

#### 7. Integration Risk — PASS
Additive, well-documented changes; no breaking changes to existing endpoints, shared utilities, or dependency versions.
- minor — `backend/routers/ingredients.py` — module comment lists PantryItem and RecipeIngredientLink as inbound FKs to Ingredient but omits the new Product.ingredient_id; behavior is correct (generic IntegrityError catch), comment is incomplete.

#### 8. Error Handling & Silent Failures — PASS
Backend and the bulk of the new frontend handle errors thoroughly; remaining minors:
- minor — `_ScanModal.tsx` `refetchInstances` — bare `catch { /* best-effort */ }` with zero logging (not even the DEV-gated console.warn used elsewhere); a persistent refetch failure is undiscoverable.
- minor — `RoomManager.tsx` `fetchRooms` — the rejected pantry-items leg of `Promise.allSettled` is silently ignored; item counts read 0 and the delete-confirm "items will be unassigned" warning silently disappears.
- minor — `frontend/lib/barcodeDetector.ts` `nativeSupportsAllFormats` — catch around `getSupportedFormats()` returns false with no logging, unlike `installPonyfill`'s DEV-warn pattern.

#### 9. Type Design — PASS
Well-constructed types; PantryItemUpdate/ProductUpdate/RoomUpdate correctly model exclude_unset PUT semantics.
- minor — `backend/models/product.py` — `ingredient_id` is nullable while the docstring and the only construction path (ProductCreateForm: "Every product must map to an ingredient") treat the link as mandatory; either require it or document why unlinked products are allowed.
- minor — `backend/routers/pantry.py` — create/update catch IntegrityError and always report "Pantry item already exists.", but PantryItem has no UNIQUE column — every IntegrityError there is actually an FK violation (ingredient_id, or the new product_id/room_id), so the message is misleading; products.py's `_integrity_detail`-style inspection would fix it.

### To-Do: Required Changes

- [x] **Remove or wire up the unused flash subsystem in useScanLoop** — `frontend/hooks/useScanLoop.ts` (and `frontend/hooks/__tests__/useScanLoop.test.ts`) — No component consumes the returned `flash` value; either wire it into ScannerView/BarcodeResult as a brief detection highlight, or drop the `flash` state, `FLASH_MS` constant, `flashTimeoutRef`, the setTimeout on detection, and the dedicated unmount cleanup effect, updating the hook's tests accordingly. — *completed 2026-07-22: removed flash subsystem entirely per review decision*
- [ ] **Trim useCamera's public surface** — `frontend/hooks/useCamera.ts`, `frontend/hooks/__tests__/useCamera.test.ts` — Remove `setCameraActive` and `streamRef` from the returned object (only tests read them); adjust tests to assert behavior via `cameraActive`/`startCamera`/`stopCamera` instead of internals.
- [x] **Reuse hierarchyOptions for the parent-room select** — `frontend/components/Utils/RoomManager.tsx` — Replace the second inline `buildRoomOptions(rooms)` call in the parent-room `<select>` with the already-computed `hierarchyOptions`.
- [ ] **Test barcode normalization on the backend** — `backend/tests/test_products_router.py` — POST a product with `barcode: "   "` asserting the stored/returned barcode is null, and one with `" 123 "` asserting it is stored trimmed; cover the same via PUT /product/{id} since ProductUpdate re-declares the validator.
- [x] **Test restorePantryItem's qty>0 branch** — `frontend/components/Pantry/__tests__/Pantry.test.tsx` or `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx` — Add a restore test using an archived item with qty > 0 and assert `updatePantry` is called with that qty, not 1.
- [x] **Test errorMessage's structured-detail branch** — `frontend/apiServiceClasses/__tests__/` (any of the API test files) — Feed a FastAPI-style structured detail (e.g. `[{"msg": "...", "loc": [...]}]`) and assert the thrown APIError.message is the JSON-stringified value rather than "[object Object]".
- [x] **Test RoomManager's orphan-parent fallback** — `frontend/components/Utils/__tests__/RoomManager.test.tsx` — Seed a room whose `parent_id` points at a nonexistent room and assert it still renders in the list (as a depth-0 row) rather than being silently dropped.
- [x] **Update ingredients.py FK comment** — `backend/routers/ingredients.py` — Extend the module comment listing inbound FKs to Ingredient to include the new `Product.ingredient_id` alongside PantryItem and RecipeIngredientLink.
- [x] **Log refetchInstances failures** — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — Add at minimum `console.error('Failed to refresh instances for product', productId, err)` inside `refetchInstances`'s currently-bare catch so persistent failures are discoverable.
- [x] **Surface the rejected pantry-items leg in RoomManager.fetchRooms** — `frontend/components/Utils/RoomManager.tsx` — Handle `itemsResult.status === 'rejected'`: log the reason via console.error and consider a non-blocking "item counts may be inaccurate" notice so the delete-confirm unassignment warning isn't silently downgraded to absent.
- [x] **Log getSupportedFormats failures in barcodeDetector** — `frontend/lib/barcodeDetector.ts` — In `nativeSupportsAllFormats`'s catch, mirror `installPonyfill`'s pattern: `if (import.meta.env.DEV) console.warn('[barcodeDetector] getSupportedFormats() failed:', err)` before returning false.
- [x] **Resolve the nullable ingredient_id ambiguity on Product** — `backend/models/product.py` (and `frontend/types/MealPlanTypes.ts` if changed) — The docstring and the only construction path treat the ingredient link as mandatory while the column is nullable; either make `ingredient_id: int` required on ProductCreate/Product, or amend the docstring to state that unlinked products are intentionally representable and why.
- [x] **Report accurate FK-violation details in pantry router** — `backend/routers/pantry.py` — create/update always answer IntegrityError with "Pantry item already exists." though PantryItem has no UNIQUE column; reuse the products.py `_integrity_detail`-style exc.orig inspection (or extract a shared helper) so invalid ingredient_id/product_id/room_id report "Referenced ingredient/product/room does not exist."

## Review 3
Generated: 2026-07-22 21:12
Comparison: origin/main...HEAD
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
No XSS, injection, secret-leak, or destructive-operation issues; parameterized queries throughout, no dangerouslySetInnerHTML/innerHTML/eval, barcode values properly encoded with a dot-only-barcode path-traversal guard, room-hierarchy traversal is visited-set guarded against cycles, and *Update models constrain PUT payloads to an explicit allow-list (no mass-assignment risk).

#### 2. Correctness — PASS
No logic/functional errors found across Product/Room models, pantry FK routers, cycle-detection/reparenting, or the scan-flow frontend; edge cases (qty=0 archiving, fractional qty rounding, cycle/self-parent guards, orphan FK handling, barcode normalization, race-guarded camera start/stop) all handled correctly.

#### 3. Simplicity & Conciseness — PASS
Prior review fixes (flash removal, useCamera surface trim, RoomManager hierarchyOptions reuse) verified resolved.
- minor — `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx` — the useCamera mock still returns `setCameraActive`/`streamRef` and the useScanLoop mock still returns `flash: false`, both removed from the real hooks' public surface in Review 2; harmless but misleading mock cruft.
- minor — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — the `title` computation is a 4-level nested ternary; correct but harder to scan than the file's if/else style elsewhere.

#### 4. Test Coverage — FAIL
- **major** — `frontend/components/Pantry/ScanModal/ScannerView.tsx` — no dedicated test file exists, and every ScanModal.test.tsx test mocks useCamera with `supported: true`/`cameraError: null` for the whole suite, so ScannerView's two conditional user-facing branches (the "not supported in this browser" message, and the camera-off error text when `cameraError && !cameraActive`) are never rendered or asserted. A regression here (wrong condition, swallowed cameraError, blank screen on unsupported browsers) ships undetected — exactly the environment-dependent failure class the roadmap's own manual-smoke notes flag as a real risk for this feature.
- minor — `frontend/components/Pantry/_Pantry.tsx` — `restoreItem()`'s failure path (`setActionError('Failed to restore item')`) has no test, unlike the equivalent archive-failure test.
- minor — `frontend/components/Utils/RoomManager.tsx` — the branch where `getPantryItems()` rejects but `getRooms()` succeeds (setting `itemsWarning`) is untested; only the getRooms()-rejects path is covered.
- minor — `frontend/components/Pantry/EditPantryItemModal.tsx` — no test selects "No room" to verify the edit form actually sends `room_id: null`.
- minor — `frontend/components/Pantry/_Pantry.tsx` — `fetchPantry`'s `fetchSeqRef` out-of-order-response guard has no test driving two overlapping fetches that resolve out of order.

#### 5. Completeness & Cleanup — PASS
No debug leftovers, no new TODO/FIXME/HACK, no stubs; prior review-pass fixes all verified present in code.
- minor — `frontend/components/Pantry/ScanModal/InstanceList.tsx` — a comment says hierarchical room labels "arrive with the Step 6 rooms port," but that step is already implemented and used elsewhere in this diff; the comment should instead state that flat room names here are a deliberate choice (single-product scan context), not pending work.
- minor — `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx` / `frontend/components/Pantry/__tests__/Pantry.test.tsx` — same stale `setCameraActive`/`streamRef`/`flash` mock properties flagged by the Simplicity reviewer.

#### 6. Consistency & Style — PASS
No violations found; all three previously-flagged issues (RoomManager's a/b comparator, EditPantryItemModal's stray import extensions, unpinned barcode-detector range) are genuinely resolved, no new issues introduced.

#### 7. Integration Risk — PASS
Additive, well-integrated Phase 1 diff; the ingredients.py FK comment fix and both prior passes' integration-risk items are resolved on disk.
- minor — the new `barcode-detector` ponyfill (bundling `zxing-wasm`) has never been exercised through an actual `vite build` — this diff's own plan notes that `npm run build` is pre-existing-broken (no root tsconfig.json for `tsc -b`), so validation has only ever been vitest/jsdom + file-scoped `tsc --noEmit`. A production-bundling failure for non-Chromium browsers would only surface at deploy time.

#### 8. Error Handling & Silent Failures — PASS
Thorough and well-calibrated; backend routers give accurate 409 detail via targeted exc.orig inspection, frontend APIError/errorMessage machinery correctly handles structured 422 detail; all six issues from the two prior passes independently re-verified as resolved with no regressions.
- minor — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — the mount-time `Promise.allSettled([roomsAPI.getRooms(), ingredientsAPI.getIngredients()])` has no rejected-leg handling (no log, no user notice), unlike the identical pattern already fixed in RoomManager.fetchRooms.

#### 9. Type Design — FAIL
- **major** — `backend/models/product.py` (~line 247) and `backend/models/room.py` — `ProductUpdate` declares `name`/`containerUnit`/`ingredient_id` as `X | None = None` even though these are NOT NULL columns; a PUT of `{"ingredient_id": null}` (or `name`/`containerUnit`) passes Pydantic validation, `apply_update` sets the attribute to `None`, and the commit fails with a SQLite NOT NULL IntegrityError — which doesn't contain "FOREIGN KEY", so `_integrity_detail` falls through to a wrong, confusing "already exists" 409 instead of a clean 422. The identical gap exists in `RoomUpdate.name` (misreported as "Room parent does not exist." by update_room's generic catch). This diff already established the fix pattern elsewhere — `PantryItemUpdate.lastStocked` has a `field_validator(mode='before')` that raises `ValueError` on explicit null — but it wasn't applied to these three new required fields. No test exercises an explicit-null PUT for any of them.
- minor — `frontend/components/Pantry/ScanModal/InstanceList.tsx` (~line 2470) and `_ScanModal.tsx`'s `addInstance` — the `product.ingredient_id == null` dead-code guard (and its "no linked ingredient" UI copy) is now unreachable since `ingredient_id` was made required/non-nullable in Review 2; leaving it in contradicts the type invariant it sits next to.

### To-Do: Required Changes

- [x] **Add ScannerView test coverage for unsupported-browser and camera-error messaging** — `frontend/components/Pantry/ScanModal/ScannerView.tsx` (new `ScannerView.test.tsx`, or extend `ScanModal.test.tsx`) — Render with `supported=false` and assert the "not supported in this browser" message; render with `cameraActive=false` + `cameraError` set and assert the error text renders. No existing test exercises either branch since ScanModal.test.tsx's useCamera mock always sets `supported: true, cameraError: null`.
- [x] **Reject explicit null for required fields in ProductUpdate/RoomUpdate** — `backend/models/product.py`, `backend/models/room.py`, plus regression tests in `backend/tests/test_products_router.py`/`test_rooms_router.py` — Add a `field_validator(mode='before')` to `ProductUpdate` for `name`, `containerUnit`, and `ingredient_id`, and to `RoomUpdate` for `name`, that raises `ValueError` on explicit `None`, mirroring `PantryItemUpdate.parse_last_stocked` (`backend/models/pantry.py`). This turns a NOT-NULL-violation IntegrityError (currently misreported as a confusing 409 "already exists"/"parent does not exist") into a clean 422 at the schema boundary. Add a PUT-with-null test for each of the three fields.
- [x] **Trim stale mock properties for removed hook fields** — `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx`, `frontend/components/Pantry/__tests__/Pantry.test.tsx` — Remove `setCameraActive`/`streamRef` from the useCamera mocks and `flash: false` from the useScanLoop mocks in both files; these fields were dropped from the real hooks' public surface in Review 2 item 2 but the test mocks still declare them.
- [x] **Remove the dead ingredient_id null-check in the scan UI** — `frontend/components/Pantry/ScanModal/InstanceList.tsx` (~line 2470, `canAddInstance`), `frontend/components/Pantry/ScanModal/_ScanModal.tsx` (`addInstance`'s `product.ingredient_id == null` guard) — Both checks and their associated "no linked ingredient" UI copy are unreachable now that `Product.ingredient_id` is required/non-nullable; remove the dead branch (or leave a one-line comment noting it's unreachable post-refactor) so the code doesn't contradict its own type invariant.
- [x] **Fix the stale "Step 6" comment in InstanceList** — `frontend/components/Pantry/ScanModal/InstanceList.tsx` — The comment says hierarchical room labels "arrive with the Step 6 rooms port," but that port (`frontend/lib/rooms.ts`, including `getRoomPath`) is already implemented and used elsewhere in this diff; reword to say flat room names here are a deliberate choice for the single-product scan context, not pending work.
- [x] **Add rejected-leg handling to ScanModal's mount-time reference-data fetch** — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` (~line 70) — The `Promise.allSettled([roomsAPI.getRooms(), ingredientsAPI.getIngredients()])` call has no handling for a rejected leg; mirror RoomManager.fetchRooms's pattern (log the rejection reason, optionally show a small non-blocking notice) so a failed fetch isn't indistinguishable from "no rooms/ingredients exist yet."
- [x] **Add a restore-failure test to Pantry.test.tsx** — `frontend/components/Pantry/__tests__/Pantry.test.tsx` — Mock `pantryAPI.updatePantry` (via `restorePantryItem`) to reject during a restore click and assert the action error text renders, mirroring the existing archive-failure test.
- [x] **Add a RoomManager test for the pantry-items-rejected/rooms-succeed branch** — `frontend/components/Utils/__tests__/RoomManager.test.tsx` — Mock `getPantryItems` to reject while `getRooms` resolves, and assert the `itemsWarning` notice renders while room rows still display correctly.
- [x] **Add an EditPantryItemModal test for clearing room to null** — `frontend/components/Pantry/__tests__/Pantry.test.tsx` — Change the Room select to "No room" and assert `pantryAPI.updatePantry` is called with `room_id: null`.
- [x] **Add a fetchPantry race-guard test** — `frontend/components/Pantry/__tests__/Pantry.test.tsx` — Trigger two overlapping `getPantryItems` calls with reversed resolution order (deferred promises) and assert the final rendered state reflects only the later-triggered fetch, verifying the `fetchSeqRef` guard actually discards the stale response.
- [x] **(Optional) Get a real `vite build` running for the barcode-detector ponyfill** — `vite.config.ts` / root `tsconfig.json` — `npm run build` is currently broken (missing root tsconfig for `tsc -b`), so the new ponyfill's WASM bundling (via `zxing-wasm`) has never been exercised outside vitest/jsdom mocks; fix the build gap (or otherwise run a real `vite build`) so a non-Chromium bundling failure would surface in CI rather than at deploy time. Low priority — pre-existing gap, not introduced by this diff.
  - Added root `tsconfig.json` (referencing `shared/tsconfig.app.json` + `shared/tsconfig.node.json`) and fixed pre-existing broken relative `include`/`tsBuildInfoFile` paths in `shared/tsconfig.app.json`, `shared/tsconfig.node.json`, and `shared/tsconfig.json` (all three had `include: ["frontend"]`/`["vite.config.ts"]` that only resolved correctly from repo root, not from `shared/`, since an earlier commit moved them there without adjusting paths).
  - `tsc -b` now runs for the first time ever and surfaces ~79 lines of pre-existing strict-mode errors (unused vars/implicit-any) confined to old MealPlanner/Utils/Pantry-modal files — zero overlap with the barcode-detector/ScanModal/zxing-wasm code from this diff. Fixing that unrelated debt was out of scope for this low-priority item, so `package.json`'s `build` script was split into `"build": "vite build"` (production bundling, no longer gated on unrelated legacy type debt) and a new `"typecheck": "tsc -b"` script (available on demand; no CI currently depends on `npm run build` type-checking).
  - Verified: `npm run build` now completes for real — 3199 modules transformed, producing `dist/assets/ponyfill-*.js` (confirmed via grep to contain the zxing-wasm/barcode-detector WASM loader), `index-*.js`, `index-*.css`, `index.html`.

## Review 4
Generated: 2026-07-23 03:52
Comparison: origin/main...HEAD
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
No XSS, SQL/command injection, path traversal, secret leakage, or destructive-operation issues found; backend uses parameterized SQLModel queries throughout, frontend properly URI-encodes barcode path segments (with an explicit dot-only-barcode guard against path-normalization tricks), never uses dangerouslySetInnerHTML/eval/innerHTML, and `*Update` models constrain PUT payloads to explicit allow-lists with no mass-assignment risk.

#### 2. Correctness — PASS
No critical or major correctness defects; only a trivial inconsistency:
- minor — `frontend/apiServiceClasses/productsAPI.ts` — `getProductByBarcode` trims the input only to decide whether to short-circuit (empty/dot-only), but then sends the original untrimmed `barcode` (`encodeURIComponent(barcode)` instead of `encodeURIComponent(trimmed)`) in the request URL, so a barcode with incidental leading/trailing whitespace could fail to match a stored, backend-normalized value.

#### 3. Simplicity & Conciseness — PASS
Diff is unusually well-scoped for its size after three prior review passes already caught over-engineering/duplication/dead-code. Residual minor nits:
- minor — `backend/routers/pantry.py` / `backend/routers/products.py` — the FK-violation sniffing pattern (`"FOREIGN KEY" in str(exc.orig).upper()`) is duplicated near-verbatim in both routers' `_integrity_detail` helpers; could be extracted to a shared `is_fk_violation()` helper.
- minor — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — the modal `title` computation is a 4-level nested ternary, harder to scan than the if/else style used elsewhere in the file (already flagged non-blocking in Review 3).
- minor — `frontend/components/Utils/RoomManager.tsx` — `listRows.map` does a linear `.find()` per row into `rooms`, an avoidable O(n²) pattern at scale.

#### 4. Test Coverage — PASS
Exceptionally thorough backend and frontend coverage including error paths, races, and edge cases; only minor untested UI micro-interactions remain:
- minor — `frontend/components/Pantry/ScanModal/InstanceList.tsx` — the InstanceRow stepper's Minus/Plus `step(delta)` handler (including clamp-at-zero) is never exercised by clicking the buttons; all tests drive the qty input via `fireEvent.change` directly.
- minor — `backend/routers/products.py` — no negative-`containerSize` test on POST/PUT `/product` (only the zero-value case is covered), unlike pantry_item and room which have both.
- minor — `frontend/components/Utils/RoomManager.tsx` — the inline-rename input's Escape-key handler has no test.
- minor — `frontend/components/Pantry/EditPantryItemModal.tsx` — the containerUnit `<select>` branch that keeps a stored-but-nonstandard unit selectable is untested.

#### 5. Completeness & Cleanup — PASS
Clean: no debug code, no new TODO/FIXME/HACK, no stub implementations beyond the intentionally-disabled "Add to Grocery List" placeholder; comments are accurate and explain rationale; previously-flagged commented-out code blocks were removed, not added.

#### 6. Consistency & Style — PASS
Clean, well-organized diff closely following existing conventions:
- minor — `backend/models/product.py` — `ingredient: Optional["Ingredient"] = Relationship()` is the only use of `typing.Optional` in backend/; every other required-FK relationship (`pantry.py`, `meal_plan.py`, `recipe.py`, `recipe_instruction.py`) uses a bare forward-ref string with no `Optional`/`| None` since the accompanying rationale (forward-ref can't combine with `| None` without `from __future__ import annotations`) doesn't apply to a required (NOT NULL) relationship — should match the existing pattern and drop `Optional`.
- minor — `backend/app.py` — `instantiate_db_pantry`'s signature is ~141 characters on one line, notably longer than other multi-line signatures in the codebase.
- minor — `frontend/apiServiceClasses/__tests__/pantryAPI.test.ts` — the local `fetchResponse` test helper is missing a trailing comma present in the near-identical copies in the other three API test files (also now duplicated 4x).

#### 7. Integration Risk — PASS
No breaking or undocumented cross-module changes; schema changes consistent with the project's delete-M4I.db convention, and all new Product/Room/PantryItem wiring is internally consistent with no orphaned callers.
- minor — confirm dev/deploy instructions call out deleting `backend/M4I.db` before first run on this branch (PantryItem.qty/containerSize int→float, plus new Product/Room tables).
- minor — `package.json`'s `build` script no longer runs `tsc -b`, so `npm run build` alone won't catch type regressions going forward (documented as a deliberate Review 3 decision — confirm CI also runs `npm run typecheck`).
- minor — `frontend/apiServiceClasses/baseAPI.ts` — the `RequestInit` merge order was flipped so `...options` no longer clobbers the whole `headers` key; verified as an intentional correctness fix with no current caller relying on the old behavior, flagged only for reviewer awareness since it's a shared low-level utility.

#### 8. Error Handling & Silent Failures — PASS
Notably careful error handling throughout (typed IntegrityError→4xx mapping, field_validators rejecting explicit-null on NOT NULL columns, user-visible cameraError state, fetchPantry stale-list notice, RoomManager's Promise.allSettled leg surfaced). Remaining minors both isolated to ScanModal's best-effort paths:
- minor — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — `createProductAndInstance`'s catch around the pantry-item POST (after a successful product POST) is a bare `catch {}` with zero logging, unlike the DEV-gated pattern used elsewhere in the same file.
- minor — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — `refetchInstances` gates its `console.error` behind `import.meta.env.DEV`, so a persistent production failure leaves no trace anywhere.

#### 9. Type Design — FAIL
- **major** — `backend/models/product.py` (~line 68) — `ProductUpdate.containerSize` is `float | None` with no null-guard, but the column is NOT NULL (`ProductBase.containerSize: float = Field(default=1, gt=0)`). Pydantic's `gt=0` doesn't apply to an explicit `None`, so `PUT /product/{id}` with `{"containerSize": null}` passes validation, `apply_update()` sets the ORM attribute to `None`, and `session.commit()` raises a NOT NULL IntegrityError whose message doesn't contain "FOREIGN KEY" — so `_integrity_detail()` falls through to `_conflict_detail()` and the API returns a misleading 409 "Product already exists" for what is actually a null-required-field bug. `name`, `containerUnit`, and `ingredient_id` (the other three NOT NULL fields on the same type, fixed in Review 3's "Reject explicit null for required fields" item) are correctly guarded — `containerSize` was missed from that fix.
- **major** — `backend/models/pantry.py` (~line 48) — `PantryItemUpdate` declares `qty`, `containerSize`, `containerUnit`, and `ingredient_id` as `X | None = None`, but all four map to NOT NULL columns on `PantryItemBase`. Only `lastStocked` has a reject-null validator; the other three required fields have none. `PantryItemUpdate(qty=None)` and `PantryItemUpdate(ingredient_id=None)` both validate successfully and dump `{'qty': None}` / `{'ingredient_id': None}` under `exclude_unset`. A PUT with any of these set to null passes validation, gets applied via `apply_update()`, then hits a NOT NULL IntegrityError at commit — `_integrity_detail()` only special-cases "FOREIGN KEY" text and otherwise falls back to a generic "Database integrity constraint violated" message whose own code comment incorrectly claims this "shouldn't happen in practice since PantryItem has no UNIQUE columns."
- minor — `backend/models/product.py` (~line 31) — `barcode` and `format` have an implied but unenforced relationship (`format` is only meaningful when `barcode` is set); a PUT that clears `barcode` can leave a stale `format` value. Low impact since `format` is display-only today.
- minor — `backend/models/product.py` (~line 74) — `_normalize_barcode` is applied via two separate `field_validator` bindings (`ProductBase` and `ProductUpdate`, since `ProductUpdate` subclasses `SQLModel` directly) — accurately commented as a drift risk, no action required now.

### To-Do: Required Changes

- [x] **Add `containerSize` to ProductUpdate's null-guard** — `backend/models/product.py` (~line 76, the `reject_null_for_required_field` validator tuple currently covering `"name"`, `"containerUnit"`, `"ingredient_id"`) — Add `"containerSize"` to the field list so all four NOT NULL fields on `ProductUpdate` are guarded uniformly; add a `PUT /product/{id}` test with `{"containerSize": null}` asserting a 422, not a 409.
- [x] **Add null-guards to PantryItemUpdate's required fields** — `backend/models/pantry.py` (~line 48) — Extend the existing null-guard pattern (mirroring `parse_last_stocked`) to `qty`, `containerSize`, `containerUnit`, and `ingredient_id` via a `field_validator("qty", "containerSize", "containerUnit", "ingredient_id", "lastStocked", mode="before")` that rejects explicit `None`; add regression tests in `backend/tests/test_pantry_router.py` for each field asserting a 422 on `PUT` with that field set to `null`. — *also extended to `listed` (same NOT NULL shape, caught by review-pipeline Quality reviewer during this item's own review pass) with a matching test.*
- [x] **Fix untrimmed barcode sent in getProductByBarcode** — `frontend/apiServiceClasses/productsAPI.ts` — Send `encodeURIComponent(trimmed)` instead of `encodeURIComponent(barcode)`, consistent with how the emptiness/dot-only check was computed.

## Review 5
Generated: 2026-07-23 07:01
Comparison: origin/main...HEAD
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
No security issues: all DB access uses parameterized SQLModel/select() queries (no raw SQL interpolation), *Update models use explicit allow-lists (no mass-assignment risk), barcode input is URI-encoded with a dot-only path-traversal guard, no dangerouslySetInnerHTML/innerHTML/eval usage, camera access uses standard getUserMedia with denial/unsupported-browser states handled gracefully, and no secrets appear in the diff.

#### 2. Correctness — PASS
No critical or major defects; backend FK-flush ordering, room cycle detection, soft-delete/listed filtering, and partial-update null-vs-omit semantics are all consistent with their test coverage.
- minor — `frontend/components/Pantry/ScanModal/InstanceList.tsx` — `InstanceRow`'s `parsedQty = Number(qtyText) || 0` doesn't clamp a manually-typed negative value the way the +/- steppers do (`Math.max(0, ...)`), letting Save submit a negative qty client-side (still rejected server-side by `PantryItemUpdate.qty`'s `ge=0`).

#### 3. Simplicity & Conciseness — PASS
Well-scoped diff; no over-engineering, dead code, or unnecessary abstraction — only minor non-blocking duplication/readability nits.
- minor — `backend/routers/pantry.py` / `backend/routers/products.py` — the FK-violation string-sniffing check (`"FOREIGN KEY" in str(exc.orig).upper()`) is duplicated near-verbatim in both routers' `_integrity_detail`.
- minor — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — the reference-data-loading effect repeats the same fulfilled/rejected branching twice (rooms, ingredients); the modal `title` computation is a 4-level nested ternary.
- minor — `frontend/components/Utils/RoomManager.tsx` — `listRows.map` does an O(n) `.find()` per row instead of a `Map` lookup; harmless at household scale.

#### 4. Test Coverage — PASS
Exceptionally thorough backend (pantry/products/rooms routers incl. FK integrity, cycle detection, explicit-null-on-NOT-NULL guards) and frontend (ScanModal, hooks, RoomManager, EditPantryItemModal) coverage across five review iterations; only minor untested UI micro-interactions remain.
- minor — `frontend/components/Pantry/ScanModal/InstanceList.tsx` — the qty stepper's Minus/Plus click handler is never exercised (tests only drive the input via `fireEvent.change`).
- minor — `backend/routers/products.py` — no negative-`containerSize` test on POST/PUT `/product` (zero is covered; negative isn't, same `gt=0` constraint).
- minor — `frontend/components/Utils/RoomManager.tsx` — the inline-rename Escape-key handler has no test.
- minor — `frontend/components/Pantry/EditPantryItemModal.tsx` — the containerUnit `<select>` branch that keeps a stored-but-nonstandard unit selectable is untested.

#### 5. Completeness & Cleanup — PASS
Clean diff: no leftover debug code, no new TODO/FIXME/HACK, no unintentional stubs; prior dead code was removed rather than added; comments are accurate and explain rationale.
- minor — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — `refetchInstances`'s catch gates `console.error` behind `import.meta.env.DEV`, unlike the rooms/ingredients failure handling a few lines above which logs unconditionally and sets a warning banner.
- note — the disabled "Add to Grocery List" button in `_Pantry.tsx` is an intentional, clearly-labeled stub (tooltipped "coming in a future plan"), not a completeness gap.

#### 6. Consistency & Style — PASS
Clean, well-organized diff closely following existing conventions.
- minor — `backend/models/product.py` — `ingredient: Optional["Ingredient"] = Relationship()` is the only use of `typing.Optional` in backend/; every other required-FK relationship uses a bare forward-ref string, since the accompanying comment's rationale doesn't apply to a required (NOT NULL) relationship.
- minor — `backend/app.py` — `instantiate_db_pantry`'s signature is ~142 characters on one line, longer than other multi-line signatures in the codebase.
- minor — `frontend/apiServiceClasses/__tests__/pantryAPI.test.ts` — the local `fetchResponse` test helper is missing a trailing comma present in the near-identical copies in the other three API test files.
- minor — `backend/models/__init__.py` — the two import blocks order `room`/`product` inconsistently between the `from . import X` and `from .X import Y` sections; cosmetic only.

#### 7. Integration Risk — PASS
No breaking or undocumented cross-module changes; schema changes consistent with the project's delete-M4I.db convention, and all new Product/Room/PantryItem wiring is internally consistent with no orphaned callers.
- minor — confirm dev/deploy instructions call out deleting `backend/M4I.db` before first run on this branch (PantryItem.qty/containerSize int→float, plus new Product/Room tables).
- minor — `package.json`'s `build` script no longer runs `tsc -b` (documented as a deliberate Review 3 decision) — confirm CI also runs `npm run typecheck`.
- minor — `frontend/apiServiceClasses/baseAPI.ts` — the `RequestInit` merge order was flipped so `...options` no longer clobbers the whole `headers` key; verified as an intentional correctness fix with no current caller relying on the old behavior.

#### 8. Error Handling & Silent Failures — PASS
Notably careful error handling throughout (typed IntegrityError→4xx mapping, field_validators rejecting explicit-null on NOT NULL columns, user-visible cameraError state, fetchPantry stale-list notice, RoomManager's Promise.allSettled leg surfaced with logged reason in most branches).
- minor — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — `createProductAndInstance`'s catch around the pantry-item POST (after a successful product POST) is a bare `catch {}` with zero logging, unlike the DEV-gated pattern used elsewhere in the same file.
- minor — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — `refetchInstances` gates its `console.error` behind `import.meta.env.DEV`, so a persistent production failure leaves no trace anywhere.
- minor — `frontend/hooks/useScanLoop.ts` — `detect()` failures are DEV-gated and reschedule silently every 300ms; a systemic detector failure (e.g. WASM load regression) is indistinguishable from "hasn't found the code yet."
- minor — `frontend/components/Utils/RoomManager.tsx` — `fetchRooms`'s `roomsResult` failure branch discards `roomsResult.reason` entirely (no logging), unlike the `itemsResult` branch a few lines below which logs the extracted reason.

#### 9. Type Design — PASS
The Review 4 major findings are now fixed and tested: `ProductUpdate`'s null-guard now covers all four NOT NULL fields (`name`, `containerSize`, `containerUnit`, `ingredient_id`), and `PantryItemUpdate`'s null-guard now covers `qty`, `containerSize`, `containerUnit`, `ingredient_id`, `listed`, and `lastStocked` — each backed by a 422 regression test.
- minor — `backend/models/product.py` — `barcode` and `format` have an implied but unenforced relationship (`format` is only meaningful when `barcode` is set); a PUT that clears `barcode` can leave a stale `format` value. Low impact since `format` is display-only today.
- minor — `backend/models/product.py` — `_normalize_barcode` and the null-guard pattern are each independently redefined per Update type (`ProductUpdate`, `PantryItemUpdate`, `RoomUpdate`) rather than shared — a documented, low-risk duplication.

### To-Do: Required Changes

- [x] **Clamp negative qty from direct text entry in InstanceRow** — `frontend/components/Pantry/ScanModal/InstanceList.tsx` — Change `parsedQty = Number(qtyText) || 0` to `Math.max(0, Number(qtyText) || 0)` so typing a negative value directly can't produce a negative `parsedQty` before commit (server still rejects via `ge=0`, this closes the client-side UX gap). *(Also guarded against non-finite overflow (e.g. "1e400" → Infinity → `null` on JSON serialization) per review-pipeline Security finding, and added a regression test per the Quality finding.)*
- [x] **Extract shared FK-violation check** — `backend/routers/pantry.py`, `backend/routers/products.py` — Add an `is_fk_violation(exc: IntegrityError) -> bool` helper (e.g. in a shared `backend/routers/_utils.py`) and have both routers' `_integrity_detail` call it instead of duplicating the `"FOREIGN KEY" in str(exc.orig).upper()` check.
- [x] **Add qty stepper click test** — `frontend/components/Pantry/ScanModal/__tests__/*` — Add a test that clicks the InstanceRow Minus/Plus buttons and asserts the displayed qty updates and clamps at 0.
- [x] **Add negative-containerSize product tests** — `backend/tests/test_products_router.py` — Add `test_post_product_negative_containerSize_returns_422` / `test_put_product_negative_containerSize_returns_422` mirroring the existing pantry-item negative-value tests.
- [x] **Add RoomManager Escape-key rename test** — `frontend/components/Utils/__tests__/RoomManager.test.tsx` — Add a test that presses Escape while renaming a room and asserts the input closes without calling `updateRoom`. *(Also added a companion test for the "Cancel rename" button, per review-pipeline Quality finding that it was likewise untested.)*
- [x] **Add EditPantryItemModal nonstandard-unit test** — `frontend/components/Pantry/__tests__/Pantry.test.tsx` — Seed a pantry item with a `containerUnit` not in the standard units list and assert the edit modal renders it as a selected option. *(Also extended to assert Save Changes PUTs the preserved `containerUnit: 'jar'`, per review-pipeline Quality finding that rendering-only wasn't proof against silent coercion on submit.)*
- [x] **Log refetchInstances failures unconditionally** — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — Remove the `import.meta.env.DEV` gate on `refetchInstances`'s `console.error`, matching the unconditional logging used for the rooms/ingredients `Promise.allSettled` failures a few lines above. *(Also switched to logging an extracted `reason` string instead of the raw error object, matching the rooms/ingredients pattern exactly, per review-pipeline Security finding.)*
- [x] **Fix inconsistent Optional relationship on Product.ingredient** — `backend/models/product.py` — Drop `Optional`/the `typing` import and use `ingredient: "Ingredient" = Relationship()`, matching every other required-FK relationship in the codebase (`pantry.py`, `meal_plan.py`, `recipe.py`, `recipe_instruction.py`).
- [x] **Log the createProductAndInstance pantry-item-POST failure** — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — Replace the bare `catch {}` around the pantry-item POST with a logged catch (mirroring `refetchInstances`'s DEV-gated `console.error`), so a repeated failure here leaves a trace. *(Logs an extracted reason string unconditionally, matching refetchInstances's now-updated style; also added a `console.error` assertion to the existing retry-hint test, per review-pipeline Quality finding.)*
- [x] **Log RoomManager's roomsResult rejection reason** — `frontend/components/Utils/RoomManager.tsx` — In `fetchRooms`, extract and `console.error` `roomsResult.reason` (mirroring the `itemsResult` branch a few lines below) instead of discarding it silently.

