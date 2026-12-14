> **STATUS: Merged** `06fd9f0` (#61). Frozen — historical record, do not edit.
> **Outcome:** Shipped F10: an unarchived pantry row whose Product has no barcode gets "Attach barcode" (scan, then `PUT /product/{id}`); a code another Product owns offers "Move barcode to …" (`productsAPI.moveBarcode`). The revised flow's real-phone check is unrecorded (META-PLAN Deferred follow-ups).

# Attach a Barcode to an Existing Product (F10)

## Summary
A pantry row whose Product has no barcode gets an "Attach barcode" action. It opens a full-screen
scanner (reusing `useCamera`, `useScanLoop`, `ScannerView` and `BarcodeResult`), shows the scanned
code for review, and on **Attach** saves it through the existing `PUT /product/{id}`
(`productsAPI.updateProduct`). Steps 1 to 6 built that, plus two backend tests that pin down the
PUT contract, and folded in three open #56 Pantry minors from the same file. At the merge gate the
owner revised the conflict path after a real-phone test (DD-16 to DD-18, Steps 7 to 9): a barcode
that already belongs to another Product is shown at scan time, naming that Product, and is never
overwritten silently. Tapping **Move barcode to <this product>** acknowledges it and moves the
barcode through a new atomic backend endpoint, `POST /product/{product_id}/barcode`, which leaves
the previous owner barcode-less. F10 is therefore no longer frontend-only. META-PLAN feature F10;
branch `feature/attach-barcode`.

## Research Findings
- **Hooks are reusable as-is.** `useCamera()` (no args) returns `{ cameraActive, supported,
  cameraError, videoRef, detectorRef, startCamera, stopCamera }`. `useScanLoop({ cameraActive,
  detectorRef, videoRef, stopCamera })` returns `{ detected: ScannedBarcode | null, clearDetected }`.
  A hit arrives as **state** (there is no callback), the loop calls `stopCamera` and halts, and the
  same code is deduped until `clearDetected()`. All state is per instance, and the camera is released
  by `useCamera`'s unmount cleanup, so the new modal must be **conditionally mounted**, like
  `ScanModal` (`_Pantry.tsx` L417-425). `ScannerView` (`{ supported, cameraActive, cameraError,
  videoRef, onStart, onStop }`) and `BarcodeResult` (`{ detected }`) are presentational default
  exports in `frontend/components/Pantry/ScanModal/`.
- **The PUT contract.** `productsAPI.updateProduct(productId: number, product: ProductUpdate):
  Promise<Product>` sends PUT `/product/${productId}`. `ProductUpdate` has `barcode?: string | null`
  and `format?: string | null`. The backend (`backend/routers/products.py`) trims the barcode and
  stores a blank one as **null**, so a whitespace PUT would *clear* a barcode and the frontend must
  never send one. A UNIQUE clash rolls back and returns 409 with detail
  `"Product with barcode '<code>' already exists."`. `APIError` (`frontend/api/baseAPI.ts`) carries
  `.status` and the server's detail as `.message`. `productsAPI.getProductByBarcode(code):
  Promise<Product | null>` (404 → null) names the owner for DD-1. The backend never refuses to
  overwrite a non-null barcode (DD-5 accepts that).
- **Row conventions** (`frontend/components/Pantry/_Pantry.tsx`). The six-column grid's Actions cell
  (L354-388) holds "Add to Grocery List" (aria-label `` `Add to Grocery List: ${item.product.name}` ``,
  `min-h-12`) and the Archive X (`aria-label="Archive item"`). Archived rows show only Restore.
  `ScanLine` is already imported (L2). Modals are custom Tailwind overlays, never MUI Dialogs:
  `ScanModal` is full-screen `fixed inset-0 z-30 bg-gray-900`. `fetchPantry` never toggles `loading`,
  so it is safe to pass as `refreshPantry`, and one Product can back several rows, all of which a
  refresh updates.
- **Tests.** Vitest with jsdom, run with `npm run test` or `npx vitest run <file>` from the root,
  using `fireEvent` in the Pantry suites. `Pantry.test.tsx` mocks `useScanLoop` with a static
  `detected: null`, and its `productsAPI` mock has no `updateProduct`. `ScanModal.test.tsx` drives
  detections with a module-level mutable `scanState.detected` that the mocked hook reads. None of
  `Pantry.test.tsx`'s product fixtures sets `barcode`, so the new button appears on every active row.
  Its label `Attach barcode: <name>` collides with no existing query (`/Scan Item/i`, `/Add Item/i`,
  `'Edit item'`, `'Archive item'`, `/Add to Grocery List/i`, …). The backend already has
  `test_put_product_duplicate_barcode_returns_409` (on a product that *has* a barcode), but no test
  attaches a barcode to a barcode-less product.
- **Worktree.** This worktree has no `node_modules` and no `backend/.venv` (both gitignored: root
  `.gitignore` has `node_modules` and `backend/.venv/`), so nothing runs until Step 1 provisions them
  (DD-7). No other in-flight branch touches this feature's code files.

## Design decisions

### DD-1 — 409 conflict path
**Chosen:** report only, never overwrite or merge, and name the Product that owns the barcode. On a
409 the modal calls `productsAPI.getProductByBarcode(code)`. If that returns a Product, the message
is `` `Barcode ${code} already belongs to ${owner.name}${owner.brand ? ` (${owner.brand})` : ''}. This product was not changed.` ``.
If it returns null or throws, the message falls back to `` `${err.message} This product was not changed.` ``
(the server's detail). (asked; owner added the product name, dd-261209-013)
**Revised at the merge gate (2026-12-09):** the owner tested on a phone and asked for the conflict to
show at scan time and for an option to acknowledge it and move the barcode to the selected Product.
DD-16 to DD-18 replace "report only". A 409 at Attach time still never overwrites silently: it now
leads to the same conflict view as a scan-time hit (DD-18).

### DD-2 — Component shape
**Chosen:** a dedicated `frontend/components/Pantry/AttachBarcodeModal.tsx` that composes the hooks
and views; `_ScanModal.tsx` is not modified. (asked, dd-261209-014)

### DD-3 — Row placement
**Chosen:** a ScanLine icon button in the row's Actions cell, before Archive, shown only when
`!archived && !item.product.barcode`. (asked, dd-261209-015)

### DD-4 — Save timing
**Chosen:** review, then Attach. After a detection the camera stops and the modal shows
`BarcodeResult` with **Attach barcode** and **Scan again**. Only Attach sends the PUT.
(asked, dd-261209-016)

### DD-5 — Stale-list overwrite race
**Chosen:** accept the race, with no pre-check GET. It is rare (two devices) and recoverable.
(asked, dd-261209-017; owner asked for a standing household-app preference, see the run report)

### DD-6 — Backend coverage
**Chosen:** add two backend tests: attaching to a barcode-less product (200), and a duplicate
attach (409) that leaves the target's barcode null. (assumed: dd-policy, dd-261209-018)

### DD-7 — Worktree provisioning
**Chosen:** run `npm ci --cache "$TMPDIR/npm-cache"` at the worktree root and create `backend/.venv` from
`requirements/requirements.txt`. (asked, dd-261209-019)

### DD-8 — #56 Pantry minors
**Chosen:** fold in the three open `PUSH-REVIEW-FINDINGS.md` items for `_Pantry.tsx`: Retry disabled
while loading, `console.error` in `addToGroceryList`, and a Retry success-path test. Also add the
Correctness minor's unmount guard. (asked, dd-261209-020)

### DD-9 to DD-15 — UI conventions (rule-backed, assumed)
- **DD-9, U1:** on success the modal closes and the refreshed list drops the row's action. No toast.
  (dd-261209-021)
- **DD-10, U6:** while the PUT is in flight, Attach, Scan again, the close button and Escape are all
  disabled, and the modal cannot close. (dd-261209-022)
- **DD-11, U7:** errors show in the modal, under the scanned code. The Product and row stay unchanged.
  A Scan again clears the error. (dd-261209-023)
- **DD-12, U9:** Escape and the close button dismiss the modal, which is full-screen and has no
  backdrop. Focus returns to the opener when it still exists. (dd-261209-024) The close button's
  accessible name is `Close scanner`, matching `_ScanModal.tsx`'s scan mode (asked, dd-261209-037).
- **DD-13, U13:** the row button's accessible name is `` `Attach barcode: ${item.product.name}` ``.
  The modal is `role="dialog"` with `aria-modal="true"`, labelled by its heading. (dd-261209-025)
- **DD-14, U14:** the row button is at least 48 × 48 px (`min-h-12 min-w-12`). (dd-261209-026)
- **DD-15, U16:** the detected value is trimmed. A whitespace-only value is never sent; it shows
  "Couldn't read that barcode. Scan again." with Attach disabled. (dd-261209-027)

### DD-16 — Scope of the merge-gate revision
**Chosen:** amend PR #61 (same area, open PR; DD policy C5) with Steps 7 to 9 below, then return to
the merge gate. (asked, dd-261209-042)

### DD-17 — Override moves the barcode atomically
**Chosen:** a new backend endpoint `POST /product/{product_id}/barcode` moves a barcode onto the
Product in one transaction. If another Product owns the barcode, its `barcode` and `format` are
cleared (it becomes barcode-less, so it can get a new barcode later), the clear is flushed, and then
the target gets `barcode` and `format`; one `commit()`. No half-done state if anything fails.
(asked, dd-261209-043) A Move changes only those two columns on the previous owner (`barcode` and
`format` become null). Its name, brand and other fields, its pantry items and its grocery-list
items stay as they were: `PantryItem.product_id` and `GroceryListItem.product_id` reference
`product.id`, and nothing else is keyed on `Product.barcode`. Applies C12: a target that gained a
barcode on another device meanwhile is overwritten by Move; rare cross-device race accepted, no
guard. (assumed: dd-policy, dd-261209-052)

### DD-18 — Scan-time conflict view (frontend)
**Chosen:** as soon as a non-blank code is detected, the modal looks it up with
`productsAPI.getProductByBarcode(code)`. While the lookup runs, Attach is disabled and reads
`Checking…`. If another Product owns the code, the modal shows the conflict instead of Attach:
`` `Barcode ${code} already belongs to ${owner.name}${owner.brand ? ` (${owner.brand})` : ''}.` ``
(`role="alert"`) with two buttons, **`Move barcode to ${product.name}`** (the explicit override; its
label names the target, the message names the owner, so tapping it is the acknowledgement) and
**Scan again**. If the lookup returns null, Attach works as before. If the lookup throws, it is
logged (`console.error('Barcode owner lookup error:', err)`) and Attach stays available: the
server's UNIQUE check still guards the save. A 409 at Attach time (a race, or a failed lookup) runs
the owner lookup as today and, when it finds the owner, shows the same conflict view with the Move
button; when it cannot, it shows the existing fallback text (DD-1). Move calls
`productsAPI.moveBarcode(product.id, { barcode: code, format })`, then `refreshPantry(); onClose();`
on success; on failure it shows `Could not move barcode: <message>` in the modal and keeps it open.
While Move is in flight the existing DD-10 lock applies (`saving`), and the Move button reads
`Moving…` (as Attach reads `Attaching…`). (assumed: dd-policy, dd-261209-055) Scan again clears the conflict
and any error. Rule-backed parts: U6 (lock while pending), U7 (errors in the modal), U13 (the Move
button names its target).

## Steps

### 1. Provision the worktree and confirm a green baseline
Install dependencies in this worktree (DD-7) and prove all four gates pass before any change.

**To-do:**
- [x] (2026-12-09) From the worktree root `/home/rmila/Code/meals4irl-wt-attach-barcode`, run `npm ci --cache "$TMPDIR/npm-cache"` (this needs
  `registry.npmjs.org`; the default cache `~/.npm/_cacache` is read-only in the sandbox, and a bare
  `npm ci` fails there with `npm error code EROFS` even when the registry is reachable). npm's
  `npm warn install-scripts` lines (esbuild's postinstall is skipped) are expected; an exit status of 0
  is success. If it fails,
  leave this box unticked, write directly under it
  `UNRESOLVED — requires user decision/action: npm ci failed in the sandbox (<network denial | other>): <first npm error lines>`,
  naming a network denial only when the output shows one (a `<sandbox_violations>` entry for the
  registry, `ENOTFOUND`, `ECONNREFUSED` or `ETIMEDOUT`), end your final report with that same line, and stop. On a later run where the install succeeds,
  delete that marker line before ticking the box.
- [x] (2026-12-09) Create the backend venv: `cd /home/rmila/Code/meals4irl-wt-attach-barcode && (cd backend && python3 -m venv .venv && .venv/bin/pip install -r ../requirements/requirements.txt)`
  (the subshell keeps your working directory at the worktree root, so later root-relative commands
  such as `npm run …` still work; this applies to every `(cd backend && …)` command in this plan)
  (this needs `pypi.org` and `files.pythonhosted.org`). pip's warning that `~/.cache/pip` is not
  writable is expected in the sandbox: pip disables its cache and the install still succeeds. If the
  command fails, stop the same way as the box above (box unticked, marker directly under this box,
  the same line ending your final report, the marker deleted before ticking on a later run that succeeds) with
  `UNRESOLVED — requires user decision/action: venv install failed in the sandbox (<network denial | other>): <first pip error lines>`,
  applying the same network-denial rule as the box above.
  Never symlink the main checkout's `.venv`.
- [x] (2026-12-09) `git status --porcelain` lists neither `node_modules` nor `backend/.venv` (both are gitignored).
- [x] (2026-12-09) Baseline: run `cd /home/rmila/Code/meals4irl-wt-attach-barcode && (cd backend && .venv/bin/pytest) && npm run test && npm run typecheck && npm run lint`.
  Expect all green, with pytest's five expected skips (`tests/test_deferred_features.py`). Record the
  pytest and vitest pass counts in this step's notes. If anything fails on the untouched baseline,
  stop the same way as the first box (box unticked, marker directly under this box, the same line
  ending your final report, the marker deleted before ticking on a later run that passes) with
  `UNRESOLVED — requires user decision/action: baseline gate fails before any F10 change: <failing test/output>`.

**Step 1 notes (2026-12-09):** `npm ci --cache "$TMPDIR/npm-cache"` exit 0 (only the expected esbuild
`install-scripts` warning). venv created and requirements installed, exit 0. `git status --porcelain`
lists neither `node_modules` nor `backend/.venv`. Baseline green: pytest **717 passed, 5 skipped**
(all five in `tests/test_deferred_features.py`); vitest **43 files, 593 tests passed**; typecheck clean;
lint 0 errors, 0 warnings.

### 2. Backend contract tests for attaching a barcode (DD-6)
Pin down the PUT behaviour F10 relies on. These are characterization tests: the router already
behaves this way, so they should pass at once. A failure means the assumed contract is wrong: stop
as the Verify box says, and never change the router.

**To-do:**
- [x] (2026-12-09) In `backend/tests/test_products_router.py`, after `test_put_product_duplicate_barcode_returns_409`,
  add `test_put_product_attaches_barcode_to_barcode_less_product`. Call `_seed_ingredient(client)`;
  `product_id = client.post("/product", json={"name": "Strawberries", "ingredient_id": 1}).json()["id"]`;
  `response = client.put(f"/product/{product_id}", json={"barcode": "033383000016", "format": "upc_a"})`.
  Assert `status_code == 200`, `response.json()["barcode"] == "033383000016"`,
  `response.json()["format"] == "upc_a"` and `response.json()["name"] == "Strawberries"` (the other
  fields are kept).
- [x] (2026-12-09) Add `test_put_duplicate_barcode_onto_barcode_less_product_leaves_it_null`. Call
  `_seed_ingredient(client)`; `client.post("/product", json=_full_product_payload())` (owns
  `036200002506`); `product_id = client.post("/product", json={"name": "Strawberries", "ingredient_id": 1}).json()["id"]`;
  PUT `{"barcode": "036200002506", "format": "ean_13"}` to it. Assert 409, assert `"036200002506"` is
  in `detail`, then `client.get(f"/product/{product_id}").json()` has `barcode is None` and
  `format is None`.
- [x] (2026-12-09) Verify: `cd /home/rmila/Code/meals4irl-wt-attach-barcode && (cd backend && .venv/bin/pytest tests/test_products_router.py -v)`.
  Both new tests pass, and so does the rest of the file. If either new test fails, the assumed
  contract is wrong: never change the router. Leave this box unticked, write directly under it
  `UNRESOLVED — requires user decision/action: F10 PUT contract test fails against the unchanged router: <test name + assertion output>`,
  end your final report with that same line, and stop. On a later run where both tests pass, delete
  that marker line before ticking the box.

**Step 2 notes (2026-12-09):** both characterization tests pass against the unchanged router;
`tests/test_products_router.py` 88 passed.

### 3. AttachBarcodeModal: scan, review, attach, conflict (TDD)
Build the modal test-first, one behaviour at a time (Red → Green → Refactor).

**To-do:**
- [x] (2026-12-09) **Red.** Create `frontend/components/Pantry/__tests__/AttachBarcodeModal.test.tsx`. Mock the
  hooks with `ScanModal.test.tsx`'s pattern. Module level:
  `const scanState: { detected: { value: string; format: string } | null } = { detected: null };`,
  `const clearDetected = vi.fn(); const startCamera = vi.fn(); const stopCamera = vi.fn();`.
  `vi.mock('@/hooks/useCamera', () => ({ useCamera: () => ({ cameraActive: false, supported: true, cameraError: null, videoRef: { current: null }, detectorRef: { current: null }, startCamera, stopCamera }) }))`;
  `vi.mock('@/hooks/useScanLoop', () => ({ useScanLoop: () => ({ detected: scanState.detected, clearDetected }) }))`;
  `vi.mock('@/api/productsAPI', () => ({ productsAPI: { updateProduct: vi.fn(), getProductByBarcode: vi.fn() } }))`
  plus `const mockedProducts = vi.mocked(productsAPI)`. Fixture:
  `const strawberries: Product = { id: 5, name: 'Strawberries', brand: null, barcode: null, format: null, containerSize: 1, containerUnit: 'ozm', ingredient_id: null, store_id: null, storeOrder: null }`
  (`containerUnit` must be a `ContainerUnit` from `containerUnitOptions` in `frontend/assets/constants.ts`:
  `'ozm'`/`'lbm'`, never `'oz'`/`'lb'`).
  Helper `renderModal()` renders `<AttachBarcodeModal product={strawberries} onClose={onClose} refreshPantry={refreshPantry} />`
  with `vi.fn()` props and returns them. `beforeEach`: `scanState.detected = null`, then
  `mockReset()` `clearDetected`, `startCamera`, `stopCamera` and both API mocks. `afterEach`: `vi.clearAllMocks(); vi.restoreAllMocks();`
  (the `Pantry.test.tsx` / `ScanModal.test.tsx` convention), so the `console.error`/`console.warn`
  spies below are restored between tests. Under Vitest 4, `restoreAllMocks` only restores
  `vi.spyOn` spies: the module-level `vi.fn()`s and the `vi.mock` factory fns stay mocks, and
  `clearAllMocks` keeps their implementations, which is why `beforeEach` resets them explicitly
  (never `vi.resetAllMocks`). Write these tests (`fireEvent`, `findBy*`):
  1. Opening auto-starts the camera (`startCamera` called once), shows the heading
     `Attach barcode to Strawberries` and the `ScannerView` ("Start Camera" is shown, because the
     mock's `cameraActive` is false).
  2. With `scanState.detected = { value: '033383000016', format: 'upc_a' }` before render: the
     scanned value shows (`BarcodeResult`), the **Attach barcode** and **Scan again** buttons show,
     and `updateProduct` is **not** called yet (DD-4).
  3. Clicking **Attach barcode** calls `updateProduct(5, { barcode: '033383000016', format: 'upc_a' })`.
     On resolve, `refreshPantry` and then `onClose` are called once each (DD-9).
  4. Pending lock (DD-10): `updateProduct` returns a never-yet-resolved promise (the `resolvePut`
     pattern from `ScanModal.test.tsx`). The button reads `Attaching…` and is disabled, Scan again
     and `Close scanner` are disabled, and `fireEvent.keyDown(window, { key: 'Escape' })` does not call
     `onClose`. Then resolve inside `act`.
  5. Conflict with an owner found (DD-1): `updateProduct.mockRejectedValue(new APIError("Product with barcode '033383000016' already exists.", 409))`
     and `getProductByBarcode.mockResolvedValue({ ...strawberries, id: 9, name: 'Frozen Strawberries', brand: 'Dole', barcode: '033383000016' })`.
     After Attach, the text `Barcode 033383000016 already belongs to Frozen Strawberries (Dole). This product was not changed.`
     shows. `getProductByBarcode` was called with `'033383000016'`, and `refreshPantry` and `onClose`
     were not called.
  6. Conflict with the owner lookup failing, written as two separate tests, each with its own
     fresh `renderModal()`, the same detected scan and the same 409 `updateProduct` rejection as test 5:
     - 6a. `getProductByBarcode.mockRejectedValue(new Error('boom'))`.
     - 6b. `getProductByBarcode.mockResolvedValue(null)`.

     In each, after Attach the message falls back to `Product with barcode '033383000016' already exists. This product was not changed.`,
     and `getProductByBarcode` was called once with `'033383000016'`.
  7. Non-409 failure: `new APIError('Product not found.', 404)` shows
     `Could not attach barcode: Product not found.`, and no owner lookup is made.
  8. Scan again after an error (DD-11): once the error shows, and before clicking Scan again, run
     `startCamera.mockClear(); clearDetected.mockClear(); mockedProducts.updateProduct.mockClear();`
     (this drops the mount auto-start call and the failed Attach call). Clicking Scan again clears
     the error text, and then `expect(clearDetected).toHaveBeenCalledTimes(1)`,
     `expect(startCamera).toHaveBeenCalledTimes(1)`,
     `expect(clearDetected.mock.invocationCallOrder[0]).toBeLessThan(startCamera.mock.invocationCallOrder[0])`
     and `expect(mockedProducts.updateProduct).not.toHaveBeenCalled()`.
  9. Whitespace detection (DD-15), written as two separate tests, each setting `scanState.detected`
     before its own fresh `renderModal()`:
     - 9a. `scanState.detected = { value: '   ', format: 'upc_a' }`: the text
       `Couldn't read that barcode. Scan again.` shows, the **Attach barcode** button is disabled,
       and `updateProduct` is never called.
     - 9b. `scanState.detected = { value: ' 033383000016 ', format: 'upc_a' }`: clicking
       **Attach barcode** calls `updateProduct(5, { barcode: '033383000016', format: 'upc_a' })`.
  10. Dismiss (DD-12): the `Close scanner` button and Escape each call `onClose` when not saving.
  11. Accessibility (DD-13): `getByRole('dialog', { name: 'Attach barcode to Strawberries' })`
      exists with `aria-modal="true"`.
  Spy on and silence `console.error`/`console.warn` in the conflict and failure tests
  (`vi.spyOn(console, 'error').mockImplementation(() => {})`), and assert the 409 path logs through
  `console.warn` (test 5). Run `npx vitest run frontend/components/Pantry/__tests__/AttachBarcodeModal.test.tsx`
  and confirm it fails because the module does not exist.
- [x] (2026-12-09) **Green.** Create `frontend/components/Pantry/AttachBarcodeModal.tsx`:
  - Props: `type AttachBarcodeModalProps = { product: Product; onClose: () => void; refreshPantry: () => void; }`.
    Write it as a `const AttachBarcodeModal = ({ product, onClose, refreshPantry }: AttachBarcodeModalProps) => {…}`
    arrow component, with `export default AttachBarcodeModal`.
  - Imports: `useEffect, useId, useRef, useState` from `react` (no `useCallback`: nothing in this
    spec uses it, and `noUnusedLocals` would fail `npm run typecheck`); `{ ScanLine, X }` from
    `lucide-react`; `ScannerView` from `./ScanModal/ScannerView`; `BarcodeResult` from
    `./ScanModal/BarcodeResult`; `{ useCamera }` from `@/hooks/useCamera`; `{ useScanLoop }` from
    `@/hooks/useScanLoop`; `{ productsAPI }` from `@/api/productsAPI`; `{ APIError }` from
    `@/api/baseAPI`; `{ Product }` from `@/types/MealPlanTypes`.
  - Hooks: `const { cameraActive, supported, cameraError, videoRef, detectorRef, startCamera, stopCamera } = useCamera();`
    `const { detected, clearDetected } = useScanLoop({ cameraActive, detectorRef, videoRef, stopCamera });`
    `const titleId = useId();` (the dialog's `aria-labelledby` and the heading's `id` below).
    Auto-start: `useEffect(() => { void startCamera(); }, [startCamera]);` (the opening click is the
    user gesture).
  - State: `saving: boolean` and `error: string | null`. Derived: `const code = detected?.value.trim() ?? ''`.
  - Unmount guard: `const mountedRef = useRef(true)`, set back to `true` in a mount effect and to
    `false` in its cleanup. Every `setState` after an `await` is skipped when
    `!mountedRef.current`.
  - Focus return (DD-12): `const openerRef = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null)`.
    Return focus with `useEffect(() => { const opener = openerRef.current; return () => { if (opener?.isConnected) opener.focus(); }; }, []);`.
    Capture the element in the effect body so the cleanup reads no ref. Reading `openerRef.current` inside the
    cleanup draws react-hooks/exhaustive-deps's "ref value will likely have changed" warning.
  - Escape (DD-12, DD-10): copy `ConfirmDialog.tsx` L39-46. `useEffect`: `if (saving) return;`. Add
    a `keydown` listener on `window` that calls `onClose()` on `Escape`, removed in cleanup; deps
    `[saving, onClose]`.
  - `attach = async () => { if (saving || !detected || !code) return; setError(null); setSaving(true); try { await productsAPI.updateProduct(product.id, { barcode: code, format: detected.format }); } catch (err) { … ; return; } finally { if (mountedRef.current) setSaving(false); } refreshPantry(); onClose(); }`.
    The `finally` runs on both paths (also after the catch's `return`), so `saving` is always
    released while the modal is mounted; the success lines after the `try` statement run only when
    `updateProduct` resolved, because the catch returns. `refreshPantry()` and `onClose()` call
    the parent, not this component's state, so they need no mounted check.
    In the catch:
    - for `err instanceof APIError && err.status === 409`: call
      `console.warn('Attach barcode conflict:', err)`, then try
      `const owner = await productsAPI.getProductByBarcode(code)` (wrapped in its own try/catch that
      `console.error`s the lookup failure and leaves `owner = null`). After that `await`, return if
      `!mountedRef.current`. Set the DD-1 message: with an
      owner, `` `Barcode ${code} already belongs to ${owner.name}${owner.brand ? ` (${owner.brand})` : ''}. This product was not changed.` ``;
      without one, `` `${err.message} This product was not changed.` ``.
    - otherwise: `console.error('Attach barcode error:', err)` and
      `` setError(`Could not attach barcode: ${err instanceof Error ? err.message : String(err)}`) ``
      when still mounted.
  - `scanAgain = () => { setError(null); clearDetected(); void startCamera(); }`.
  - Markup, following `_ScanModal.tsx` L610-670:
    - Outer `<div role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-30 bg-gray-900 text-white flex flex-col">`.
    - Header `<h2 id={titleId} className="text-xl font-bold flex items-center"><ScanLine size={22} className="mr-2 text-indigo-400" />Attach barcode to {product.name}</h2>`
      with the title wrapping (U15: `[overflow-wrap:anywhere]`), and a close button
      `aria-label="Close scanner"`, `disabled={saving}`, `onClick={onClose}`, `<X size={20} />`.
    - Body `flex-grow overflow-y-auto p-4 w-full max-w-2xl mx-auto`. When `detected === null`,
      render `<ScannerView supported={supported} cameraActive={cameraActive} cameraError={cameraError} videoRef={videoRef} onStart={() => void startCamera()} onStop={stopCamera} />`.
      Otherwise render `<BarcodeResult detected={detected} />`, then when `!code` the
      `<p className="text-yellow-500 mb-4">Couldn't read that barcode. Scan again.</p>`, then
      `{error && <p className="text-red-500 mb-4" role="alert">{error}</p>}`, then a button row:
      the primary indigo `Attach barcode` (`saving ? 'Attaching…' : 'Attach barcode'`,
      `disabled={saving || !code}`, `min-h-12`) and the secondary gray `Scan again`
      (`disabled={saving}`, `min-h-12`). Use the class strings research recorded: primary
      `bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center disabled:opacity-50`;
      secondary `bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors disabled:opacity-50`.
  Run the test file until every test in it passes.
- [x] (2026-12-09) **Refactor.** Remove any duplication, keep the comments short and explanatory (the conflict
  branch says why it never overwrites), then re-run the file plus `npm run typecheck` and
  `npm run lint` for zero errors.

**Step 3 notes (2026-12-09):** Red confirmed (the test file failed to import the missing module). Green: `AttachBarcodeModal.test.tsx` 14 passed (tests 1-11, with 6a/6b, 9a/9b and the two dismiss paths of 10 as separate cases). Refactor: nothing to remove. Gates: vitest **44 files, 607 tests passed**; typecheck clean; lint 0 errors, 0 warnings. Three-agent review: all PASS, no fixes.

### 4. Pantry row action that opens the modal (TDD)
Wire the row button and the conditional mount in `_Pantry.tsx`.

**To-do:**
- [x] (2026-12-09) **Red.** In `frontend/components/Pantry/__tests__/Pantry.test.tsx`, add `updateProduct: vi.fn()`
  to the existing `vi.mock('@/api/productsAPI', …)` factory (keep `getProducts` and
  `getProductByBarcode` as they are), import `productsAPI` from `@/api/productsAPI` and add
  `const mockedProducts = vi.mocked(productsAPI);` beside the other `mocked*` consts. Switch the
  static `useScanLoop` mock to `ScanModal.test.tsx`'s `scanState` pattern (pass1-DD-3): above it,
  `const scanState: { detected: { value: string; format: string } | null } = { detected: null };`,
  and the factory becomes
  `useScanLoop: () => ({ detected: scanState.detected, clearDetected: vi.fn() })`. Make
  `scanState.detected = null;` the first line of the top-level `beforeEach`, so every existing
  test still sees no detection, and add `mockedProducts.updateProduct.mockReset();` beside the
  grocery `mockReset()` calls there (the file's own convention: `afterEach`'s `vi.clearAllMocks`
  keeps implementations in Vitest 4, so a `mockResolvedValue` from one test would leak into the
  next). Add a `describe('Pantry attach barcode', …)` block with:
  1. Every active barcode-less row shows `getByRole('button', { name: 'Attach barcode: Ragu Sauce' })`
     (and likewise for Black Beans). A row whose product has a barcode shows none: override
     `getPantryItems` for this test to return
     `[{ ...sauceItem, product: { ...sauceProduct, barcode: '036200002506', format: 'ean_13' } }, beansItem]`,
     then assert `queryByRole('button', { name: 'Attach barcode: Ragu Sauce' })` is null and the
     beans button exists.
  2. Archived rows don't show it: `await renderPantry()`, click "Show archived" the way the
     existing archived tests do, then locate the archived row through its Restore button (two rows
     read "Black Beans", because `archivedItem` reuses `beansProduct`, so a text query is ambiguous):
     `const restoreButton = await screen.findByRole('button', { name: /Restore/i })` and
     `const archivedRow = restoreButton.closest('.grid') as HTMLElement` (the row `div` with
     `grid grid-cols-6`). Assert `within(archivedRow).getByText('Black Beans')` exists,
     `within(archivedRow).queryByRole('button', { name: /Attach barcode/ })` is null, and, as the
     positive control, `screen.getAllByRole('button', { name: 'Attach barcode: Black Beans' })` has
     length 1 (only the active Black Beans row has the action). The positive control is what makes
     this test fail in Red; the null check fails if the button leaks onto archived rows.
  3. Open, close and focus return (DD-12, pass1-DD-4):
     `const opener = screen.getByRole('button', { name: 'Attach barcode: Ragu Sauce' }); opener.focus(); fireEvent.click(opener);`
     opens `getByRole('dialog', { name: 'Attach barcode to Ragu Sauce' })`. Then
     `const closeButton = screen.getByRole('button', { name: 'Close scanner' }); closeButton.focus(); fireEvent.click(closeButton);`
     removes the dialog, and `expect(opener).toHaveFocus()`. Focusing the close button first is
     what makes the focus assertion real: `fireEvent.click` moves no focus in jsdom, so without it
     the opener keeps focus even when the modal never returns it.
  4. The button carries the `min-h-12` and `min-w-12` classes (DD-14).
  5. Attach success at the Pantry level (DD-9, pass1-DD-3): set
     `scanState.detected = { value: '036200002506', format: 'upc_a' }` and
     `mockedProducts.updateProduct.mockResolvedValue({ ...sauceProduct, barcode: '036200002506', format: 'upc_a' })`,
     then `await renderPantry()`. After the render, make the next pantry load return the sauce with
     its barcode:
     `mockedPantry.getPantryItems.mockResolvedValue([{ ...sauceItem, product: { ...sauceProduct, barcode: '036200002506', format: 'upc_a' } }, beansItem])`.
     Click `Attach barcode: Ragu Sauce`, then the dialog's `Attach barcode` button. Assert
     `await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())`,
     `updateProduct` was called with `(1, { barcode: '036200002506', format: 'upc_a' })`,
     `await waitFor(() => expect(screen.queryByRole('button', { name: 'Attach barcode: Ragu Sauce' })).not.toBeInTheDocument())`,
     and `getByRole('button', { name: 'Attach barcode: Black Beans' })` still exists.
  Check that the existing tests still pass, given the new button on every row (research found no
  query collisions; fix any test that breaks by scoping, never by renaming the label). Run
  `npx vitest run frontend/components/Pantry/__tests__/Pantry.test.tsx` and confirm the new tests
  fail.
- [x] (2026-12-09) **Green.** In `frontend/components/Pantry/_Pantry.tsx`:
  - Import `AttachBarcodeModal` from `./AttachBarcodeModal`.
  - Add the state `// The row whose "Attach barcode" was clicked; null = closed.` with
    `const [barcodeItem, setBarcodeItem] = useState<PantryItem | null>(null);`.
  - In the non-archived Actions fragment, **before** the Archive button, add
    `{!item.product.barcode && (<button aria-label={`Attach barcode: ${item.product.name}`} title="Scan a barcode for this product" className="p-2 min-h-12 min-w-12 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors flex items-center justify-center disabled:opacity-50" disabled={actionBusy} onClick={() => setBarcodeItem(item)}><ScanLine size={16} /></button>)}`.
  - After the ScanModal block, add
    `{/* Attach-barcode scanner — unmounting releases the camera */}{barcodeItem && (<AttachBarcodeModal product={barcodeItem.product} onClose={() => setBarcodeItem(null)} refreshPantry={fetchPantry} />)}`.
  Run the Pantry file until it is green.
- [x] (2026-12-09) **Refactor and full frontend check.** Run `npm run test && npm run typecheck && npm run lint`,
  all green.

**Step 4 notes (2026-12-09):** Red confirmed: the 6 new tests failed (test 1 is split into two `it` blocks: barcode-less rows show the action, and a barcoded row hides it), and the 37 existing tests passed with no query collisions. Green: `Pantry.test.tsx` 43 passed. Refactor: nothing to remove. Gates: vitest **44 files, 613 tests passed**; typecheck clean; lint 0 errors, 0 warnings. Three-agent review: all PASS, no fixes.

### 5. Fold in the #56 Pantry minors (DD-8)
Close the three open `PUSH-REVIEW-FINDINGS.md` items for `_Pantry.tsx`, plus the unmount guard.

**To-do:**
- [x] (2026-12-09) **Red.** In `Pantry.test.tsx` (pass1-DD-1: extend the existing tests rather than duplicate them):
  1. Retry success path (finding **Test the Pantry grocery-list Retry success path**): extend the
     existing test `hides every button and offers Retry when the grocery list fails to load`. After
     its final assertion, add
     `expect(screen.getByRole('button', { name: 'Add to Grocery List: Black Beans' })).toBeInTheDocument();`
     (the test already checks the Ragu Sauce button returns and the notice clears). This is
     coverage, not Red: it passes on the unchanged code.
  2. Retry disabled while loading (finding **Disable the Pantry grocery-list Retry while a load is
     in flight**): a new test, `disables Retry while the grocery list reloads`, in the same
     `describe`. Silence `console.error`, reject the first
     `getGroceryItems` and `await renderPantry()`, wait for "Couldn't check the grocery list.",
     then make the next `getGroceryItems` a pending promise
     (`mockImplementationOnce(() => new Promise(resolve => { resolveLoad = resolve; }))`) and click
     `Retry`. `await screen.findByRole('button', { name: 'Retrying…' })` is disabled; clicking it
     again leaves `getGroceryItems` at two calls. Resolve with `[]` inside `act`.
  3. `addToGroceryList` logging (finding **Add `console.error` to `addToGroceryList`'s catch**):
     extend the existing test `shows a failed add in the action error spot and keeps the button`
     (it already spies on `console.error` and rejects `createGroceryItem` with `Add failed`). After
     `Add failed` shows, add
     `expect(console.error).toHaveBeenCalledWith('Add to grocery list error:', expect.any(Error));`.
  Run the Pantry file and confirm that 2 and 3 fail and that 1 passes (it is not a Red test).
- [x] (2026-12-09) **Green.** In `_Pantry.tsx`:
  - Add `const [groceryLoading, setGroceryLoading] = useState<boolean>(false);`. In
    `loadGroceryList`, call `setGroceryLoading(true)` before the request, and in a `finally` call
    `if (grocerySeq === grocerySeqRef.current) setGroceryLoading(false)`.
  - The notice's Retry button gets `disabled={groceryLoading}` and
    `{groceryLoading ? 'Retrying…' : 'Retry'}` (U5). Keep `className="underline"` and add
    `disabled:opacity-50`.
  - In `addToGroceryList`'s catch, add `console.error('Add to grocery list error:', err);` before
    `setActionError`.
  - Unmount guard: `const mountedRef = useRef(true);` with
    `useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);`
    (the `_Groceries.tsx` L94/L171-174 pattern). In `addToGroceryList`, return after each `await`
    when `!mountedRef.current`, before any `setActionError` or `setActionBusy`.
  Run the Pantry file until it is green.
- [x] (2026-12-09) Run `npm run test && npm run typecheck && npm run lint`, all green.
- [x] (2026-12-09) Only after that gate passes, tick the three `_Pantry.tsx` findings in
  `plans/PUSH-REVIEW-FINDINGS.md`, found by their bold titles: **Disable the Pantry grocery-list
  Retry while a load is in flight**, **Add `console.error` to `addToGroceryList`'s catch** and
  **Test the Pantry grocery-list Retry success path**. Change each `- [ ]` to `- [x]` and append
  ` — *resolved in F10 (feature/attach-barcode, Step 5): <file> <what changed or the test name>*`,
  the resolved-entry form F12 used, with the branch name where those entries carry a commit sha
  (the tick lands before the step's commit, so no sha exists yet). Cite the tests by name:
  `disables Retry while the grocery list reloads` (new); `shows a failed add in the action error spot and keeps the button` (extended) for the
  logging; `hides every button and offers Retry when the grocery list fails to load` (extended)
  for the Retry success path.

**Step 5 notes (2026-12-09):** Red confirmed: the extended failed-add test (console.error assertion) and the new `disables Retry while the grocery list reloads` failed; the extended Retry success-path test passed on the unchanged code, as expected. Green: `Pantry.test.tsx` 44 passed. Gates: vitest **44 files, 614 tests passed**; typecheck clean; lint 0 errors, 0 warnings. The three `_Pantry.tsx` findings are ticked in `plans/PUSH-REVIEW-FINDINGS.md`. Three-agent review: all PASS, no fixes.

### 6. Verify all tests pass
Run the full suites and META-PLAN's Verification fact.

**To-do:**
- [x] (2026-12-09) Run `cd /home/rmila/Code/meals4irl-wt-attach-barcode && (cd backend && .venv/bin/pytest)` and confirm every test passes (five expected skips).
- [x] (2026-12-09) Run `cd /home/rmila/Code/meals4irl-wt-attach-barcode && npm run test` and confirm every test passes.
- [x] (2026-12-09) Run `cd /home/rmila/Code/meals4irl-wt-attach-barcode && (cd backend && .venv/bin/pytest) && npm run test && npm run typecheck && npm run lint`
  (META-PLAN's Verification fact, in a cwd-safe form: the subshell keeps the working directory at the
  worktree root, and a pytest failure still stops the chain with a non-zero status) and record each
  gate's result in this step.
- [x] (2026-12-09) Investigate and fix any failures before marking the plan finished.

**Step 6 notes (2026-12-09):** all gates green, no failures to fix. pytest **719 passed, 0 failed, 5 skipped** (all five in `tests/test_deferred_features.py`); vitest **44 files, 614 tests passed, 0 failed**; typecheck (`tsc -b`) 0 errors; lint 0 errors, 0 warnings. The chained Verification command exited 0 with the same counts.

### 7. Backend: atomic barcode move endpoint (TDD, DD-17)
Add `POST /product/{product_id}/barcode`, which moves a barcode onto a Product, clearing it from any
other owner in the same transaction.

**To-do:**
- [x] (2026-12-09) **Red.** In `backend/tests/test_products_router.py`, reusing the file's helpers
  (`_seed_ingredient`, `_full_product_payload`) and the `client` fixture, add:
  - `test_move_barcode_takes_it_from_the_owner`: create the barcode-less target B first
    (`{**_full_product_payload(), "barcode": None, "format": None}`), then owner A with
    `036200002506`, and assert `A.id > B.id`, with a one-line comment on why: SQLAlchemy orders
    UPDATEs by primary key, so only the router's explicit `flush()` clears A before B takes the
    barcode (with B created second the test passes even without the flush).
    `POST /product/{B}/barcode` with `{"barcode": "036200002506", "format": "upc_a"}` returns 200
    with B's `barcode`/`format` set; a GET of A shows `barcode` and `format` are None.
  - `test_move_barcode_to_product_when_unowned`: no owner; the POST returns 200 and sets it on B.
  - `test_move_barcode_onto_its_current_owner_is_a_no_op`: POST to A with A's own barcode returns 200
    and A keeps it.
  - `test_move_barcode_unknown_product_returns_404`: `POST /product/999/barcode` returns 404 with
    `detail == "Product not found."` (the detail matters: before the route exists, Starlette already
    answers 404 with `{"detail": "Not Found"}`).
  - `test_move_barcode_blank_returns_422`: `{"barcode": "   "}` returns 422 and the owner keeps its
    barcode.
  Run `cd /home/rmila/Code/meals4irl-wt-attach-barcode && (cd backend && .venv/bin/pytest tests/test_products_router.py -v)`
  and confirm every new test fails and the existing ones pass. With no route, every POST gets
  Starlette's 404 `{"detail": "Not Found"}`: the three move tests fail on `404 == 200`, the 404 test
  on its `detail` (`'Not Found' == 'Product not found.'`), the blank test on `404 == 422`.
- [x] (2026-12-09) **Green.** In `backend/models/product.py`, add `class ProductBarcodeMove(SQLModel)` with
  `barcode: str` and `format: str | None = None`, applying the module's `_normalize_barcode` as a
  `field_validator("barcode", mode="before")`. No after-validator: `_normalize_barcode` turns a blank
  value into None and the `str` type then rejects it (`string_type`), so a blank barcode is a 422,
  never a stored null. In `backend/routers/products.py`, add `ProductBarcodeMove` to the
  `from models.product import ...` line, and add `move_barcode` on
  `@router.post("/product/{product_id}/barcode", response_model=ProductPublic)`, registered before the
  `delete_product` route: 404 `"Product not found."` when the target is missing; look up the
  owner with `select(Product).where(Product.barcode == data.barcode)`; then, inside one `try`: when an
  owner exists and is not the target, set its `barcode = None` and `format = None`,
  `session.add(owner)`, `session.flush()`; then set the target's `barcode`/`format`, `session.add`,
  `commit()`, `refresh()` and return it. The `try` covers the flush and the commit, using the router's
  existing `except IntegrityError as exc:` → `session.rollback()` → `HTTPException(409,
  detail=_integrity_detail(exc, data.barcode))` pattern. Re-run the file's tests: all pass. (Removing
  the `flush()` makes `test_move_barcode_takes_it_from_the_owner` fail with `409 == 200`.)
- [x] (2026-12-09) **Frontend API.** Red first (pass1r-DD-1): in `frontend/api/__tests__/productsAPI.test.ts`'s
  `describe('productsAPI CRUD requests', …)`, after `updateProduct PUTs a partial update to /product/{id}`
  and following its shape, add
  `it('moveBarcode POSTs the barcode to /product/{id}/barcode', …)`: `await productsAPI.moveBarcode(5, { barcode: '036200002506', format: 'upc_a' });`
  then `expect(fetchMock).toHaveBeenCalledWith('/api/product/5/barcode', expect.objectContaining({ method: 'POST', body: JSON.stringify({ barcode: '036200002506', format: 'upc_a' }) }))`.
  Run `npx vitest run frontend/api/__tests__/productsAPI.test.ts` and confirm only this test fails,
  with `TypeError: productsAPI.moveBarcode is not a function`. Then add `ProductBarcodeMove` (`{ barcode: string; format?: string | null }`) to
  `frontend/types/MealPlanTypes.ts` after `ProductUpdate`, as the wire mirror of the backend
  `ProductBarcodeMove`, and `moveBarcode(productId: number, body: ProductBarcodeMove): Promise<Product>`
  to `frontend/api/productsAPI.ts` (`POST`, `` `/product/${productId}/barcode` ``,
  `JSON.stringify(body)`), with a one-line comment that it clears the barcode from any other owner.
  Update the file's import line to
  `import { Product, ProductBarcodeMove, ProductCreate, ProductUpdate } from "@/types/MealPlanTypes";`.
  Re-run `npx vitest run frontend/api/__tests__/productsAPI.test.ts`: all pass. Then run
  `cd /home/rmila/Code/meals4irl-wt-attach-barcode && npm run typecheck && npm run lint`: both
  clean.

**Step 7 notes (2026-12-09):** Red: the five new tests failed exactly as predicted (three on `404 == 200`, the 404 test on `'Not Found' == 'Product not found.'`, the blank test on `404 == 422`); the existing 88 passed. Green: `tests/test_products_router.py` 93 passed; removing the `flush()` makes `test_move_barcode_takes_it_from_the_owner` fail with `409 == 200`, as stated. The tests add a small `_create_product` helper and a `MOVE_BARCODE` constant next to the existing helpers. Frontend API: the new test failed alone with `TypeError: productsAPI.moveBarcode is not a function`, then 13/13 passed; typecheck and lint clean. Full pytest 724 passed, 5 skipped.

### 8. Frontend: scan-time conflict and Move (TDD, DD-18)
Look up the scanned code as soon as it is detected, show the owner, and offer the Move override.

**To-do:**
- [x] (2026-12-09) **Red.** In `frontend/components/Pantry/__tests__/AttachBarcodeModal.test.tsx`, add
  `moveBarcode: vi.fn()` to the `productsAPI` mock and make `getProductByBarcode` resolve `null` by
  default in `beforeEach`, after its `mockReset()` (the modal now calls it on every non-blank
  detection), and reset `moveBarcode` there too. The scan-time lookup holds Attach at `Checking…`
  right after render, so update every existing test that reaches the Attach button:
  - make `clickAttach()` async: `fireEvent.click(await screen.findByRole('button', { name: 'Attach barcode' }))`,
    and `await clickAttach()` at every call site;
  - "shows the scanned code with Attach and Scan again" becomes `async` and finds `Attach barcode`
    with `await screen.findByRole(...)` instead of `getByRole`;
  - the owner-found 409 test ("names the owning product on a 409") becomes the Attach-time race:
    `getProductByBarcode.mockResolvedValueOnce(null).mockResolvedValueOnce(<owner>)` (a plain
    `mockResolvedValue(owner)` would show the conflict at detection and hide Attach). It now expects
    the conflict view (owner message without "This product was not changed.", plus a
    `Move barcode to Strawberries` button), `screen.queryByText(/This product was not changed/)`
    null (pass2r-DD-3: kills keeping the old `setError` next to the new `setOwner`), and
    `getProductByBarcode` called twice;
  - both fallback tests (owner lookup throwing, owner lookup null) keep expecting
    `${err.message} This product was not changed.` but expect `getProductByBarcode` called twice
    (scan time plus after the 409), not once;
  - "reports a non-409 failure without an owner lookup" expects `getProductByBarcode` called once
    (the scan-time lookup only), not `not.toHaveBeenCalled()`.
  The whitespace-only test needs no change (a blank code is never looked up). Add, each with its own
  render:
  - the conflict shows on detection, before any Attach: with
    `getProductByBarcode.mockResolvedValue({ ...strawberries, id: 9, name: 'Frozen Strawberries', brand: 'Dole', barcode: scannedCode })`,
    `expect(await screen.findByRole('alert')).toHaveTextContent('Barcode 033383000016 already belongs to Frozen Strawberries (Dole).')`
    (pass2r-DD-3: kills a dropped `role="alert"`), no `Attach barcode` button, `updateProduct`
    never called;
  - while the lookup is pending, Attach is disabled and reads `Checking…`;
  - a lookup that throws logs `console.error('Barcode owner lookup error:', …)` and leaves Attach
    enabled;
  - Move calls `moveBarcode(5, { barcode: '033383000016', format: 'upc_a' })`, then `refreshPantry`
    then `onClose`;
  - a Move failure shows `Could not move barcode: …` and keeps the modal open; while it is in
    flight, the Move button reads `Moving…` (`findByRole('button', { name: 'Moving…' })`) and it
    and Scan again are disabled (pass2r-DD-1); once the rejection settles and the failure shows,
    `Move barcode to Strawberries`, `Scan again` and `Close scanner` are enabled again (pass2r-DD-2:
    kills a `move()` whose `finally` does not reset `saving`);
  - Scan again from the conflict view clears it and restarts the camera;
  - the lookup returns the modal's own product (pass1r-DD-2): `scanState.detected` set to
    `{ value: scannedCode, format: 'upc_a' }`, `getProductByBarcode.mockResolvedValue({ ...strawberries, barcode: scannedCode })`,
    `renderModal()`; `await waitFor(() => expect(getProductByBarcode).toHaveBeenCalledWith(scannedCode))`,
    then `await screen.findByRole('button', { name: 'Attach barcode' })` is enabled and neither
    `queryByText(/already belongs to/)` nor `queryByRole('button', { name: /Move barcode/ })`
    finds anything (kills the mutant `if (result) setOwner(result)`);
  - a stale lookup is ignored (pass1r-DD-2): `let resolveFirst!: (p: Product | null) => void;`,
    `getProductByBarcode.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; })).mockResolvedValueOnce(null)`;
    set `scanState.detected` to `{ value: scannedCode, format: 'upc_a' }` and render directly
    (`const props = { onClose: vi.fn(), refreshPantry: vi.fn() };`, the same props `renderModal()`
    builds, then `const { rerender } = render(<AttachBarcodeModal product={strawberries} {...props} />)`), then
    set `scanState.detected = { value: '036200002506', format: 'ean_13' }` and `rerender(...)` the
    same element. Once `await screen.findByRole('button', { name: 'Attach barcode' })` is enabled,
    resolve the first lookup inside `await act(async () => { resolveFirst({ ...strawberries, id: 9, name: 'Frozen Strawberries', brand: 'Dole', barcode: scannedCode }); })`.
    Assert `queryByText(/already belongs to/)` is null, Attach is still enabled, and
    `getProductByBarcode` was called the second time with `'036200002506'` (kills removing the
    `cancelled` check);
  (The Attach-time 409 case is the updated owner-found test above.)
  Run `npx vitest run frontend/components/Pantry/__tests__/AttachBarcodeModal.test.tsx` and confirm
  the new tests, the updated 409 test, both fallback tests and the non-409 test fail, and the rest
  pass. The async `clickAttach()` and `findByRole` edits already pass against the current component
  (they only wait longer), so those tests stay green in Red.
- [x] (2026-12-09) **Green.** In `frontend/components/Pantry/AttachBarcodeModal.tsx`: add `owner` (`Product | null`)
  and `checking` state; an effect with deps exactly `[code, product.id]` (it reads nothing else;
  `[code]` alone draws a `react-hooks/exhaustive-deps` warning for `product.id`) that, for a non-blank
  code, sets `checking`, calls `getProductByBarcode(code)`, and sets `owner` when the result exists
  and `result.id !== product.id`, ignoring a result that arrives after unmount or after the code
  changed (a `cancelled` flag set in the effect cleanup). `checking` is cleared in three places: it
  is never set for a blank code (the effect returns early), the cleanup sets it `false` (cancel), and
  the lookup's `finally` sets it `false` when not cancelled (settle). A thrown lookup is logged with
  `console.error('Barcode owner lookup error:', err)` and leaves `owner` null. Render the DD-18
  conflict view when `owner` is set (the owner message with `role="alert"`, and the Move button in
  place of Attach); Attach is disabled while `checking` and reads `Checking…`. The Move button carries
  the same `min-h-12` (and `disabled:opacity-50`) classes as its Attach and Scan again siblings (U14)
  and is disabled while `saving`, when it reads `Moving…`
  (`` saving ? 'Moving…' : `Move barcode to ${product.name}` ``, DD-18). Make the 409 branch of `attach()` set `owner` when the lookup finds
  an owner other than `product` (rename its local `owner` variable, e.g. to `found`, so it does not
  shadow the state), keeping the fallback text otherwise, and replace that branch's comment
  "report it, never overwrite or merge" with one matching DD-18 (show the conflict; only Move
  overrides it). Add `move()` mirroring `attach()`'s try/catch/finally shape with
  `productsAPI.moveBarcode(product.id, { barcode: code, format: detected.format })`; make
  `scanAgain()` also clear `owner`. Keep DD-10's lock (`saving`) for Move. Re-run the test file: all
  pass.
- [x] (2026-12-09) **Pantry check.** In `frontend/components/Pantry/__tests__/Pantry.test.tsx`, make the mocked
  `getProductByBarcode` reset and resolve `null` in the top-level `beforeEach` (alongside the existing
  resets) so the attach success-path test stays deterministic. In that test ("attaches the scanned
  barcode, closes the dialog and drops the row's action"), click Attach through
  `await within(dialog).findByRole('button', { name: 'Attach barcode' })` instead of `getByRole`: the
  null default alone does not fix it, since Attach reads `Checking…` until the lookup settles. Run
  `npx vitest run frontend/components/Pantry/__tests__/Pantry.test.tsx`: all pass. Then run
  `cd /home/rmila/Code/meals4irl-wt-attach-barcode && npm run test && npm run typecheck && npm run lint`:
  all green.

**Step 8 notes (2026-12-09):** Red: 12 of 22 failed as predicted (the 8 new tests, the updated Attach-time 409 race test, both fallback tests and the non-409 test); the 10 others, including the async `clickAttach()`/`findByRole` edits, passed. Green: 22/22. Pantry check: `Pantry.test.tsx` 44/44. Full frontend gate: vitest 44 files, 623 tests passed; typecheck and lint clean. Review minors fixed: the effect cleanup also clears `owner` (an owner never carries over to a new code), the 409 comment names both causes (race or failed scan-time lookup), and Attach/Move share one `primaryButtonClass`; the gate was re-run green after the fixes.

### 9. Verify all tests pass (revision)
**To-do:**
- [x] (2026-12-09) Run `cd /home/rmila/Code/meals4irl-wt-attach-barcode && (cd backend && .venv/bin/pytest) && npm run test && npm run typecheck && npm run lint`
  (META-PLAN's Verification fact, cwd-safe) and record each gate's counts here. Fix any failure
  before marking the plan finished.

**Step 9 notes (2026-12-09):** pytest 724 passed, 5 skipped (the deferred DailyNote contracts), 1 third-party DeprecationWarning (starlette/anyio); vitest 44 files, 623 tests passed; typecheck (`tsc -b`) and lint (`eslint .`) clean; `npm run build` succeeded with only the expected >500 kB chunk-size warning. No failures, nothing to fix.

## Human verification (owner, at the /run-feature merge gate)
Not executor steps: no executor box relays these checks, and the `## Status` line
`real-phone scan check: pending` records the gate until the owner runs them (pass1-DD-2, following
the groceries-tab plan's DD-21).
- Run the check from this worktree, `/home/rmila/Code/meals4irl-wt-attach-barcode` (branch
  `feature/attach-barcode`), never from the main checkout. The worktree's `backend/M4I.db` is the
  throwaway seeded database from the owner's first phone test (gitignored by `*.db*`); keep it, and
  nothing is deleted. Read-only on 2026-12-09 its products were: "Old World Style Traditional
  Spaghetti Sauce" (Ragu) with `036200002506`, "Strawberries" with `650174042506` (attached in that
  first test) and "Kerrygold butter" with no barcode, each with one pantry row. The main checkout's
  `M4I.db` holds household data and is never touched. Stop any other dev server on ports 8000 and
  5173 first.
- Start `npm run dev:all:lan` at the worktree root (README "Mobile dev (LAN + HTTPS)"), and open
  `https://<LAN-IP>:5173` on the phone. Per that README section, `dev:lan` exposes the dev server
  and the whole unauthenticated API to every device on the network, so run it only on the household
  Wi-Fi; if you opened firewall rules or changed the network profile to reach the phone, undo them
  afterwards with the section's **Revert** commands.
- Conflict at scan time: open Pantry, where only "Kerrygold butter" shows **Attach barcode**. Tap
  it and scan the Strawberries package (`650174042506`). Right after the scan, before tapping
  anything, the modal says "Barcode 650174042506 already belongs to Strawberries." and offers
  **Move barcode to Kerrygold butter** and **Scan again**, with no **Attach barcode** button (DD-18).
- Move: tap **Move barcode to Kerrygold butter**. The modal closes; the Kerrygold butter row loses
  its **Attach barcode** action and the Strawberries row gains it, because Strawberries is now
  barcode-less (DD-17). The Move writes the worktree's throwaway `backend/M4I.db` (never the main
  checkout's). To re-run the check, Move the barcode back first: tap **Attach barcode** on
  Strawberries, scan the package and tap **Move barcode to Strawberries**; nothing is deleted.
- Optional, if a Ragu jar is at hand: tap **Attach barcode** on Strawberries and scan
  `036200002506`. The modal names the owner: "Barcode 036200002506 already belongs to Old World
  Style Traditional Spaghetti Sauce (Ragu)." Tap **Scan again**, then **Close scanner**: nothing
  changes (Strawberries keeps its action, Ragu keeps its barcode).
- The owner records the result at the merge gate by replacing the pending line in `## Status` with
  `real-phone scan check: passed on <date>, <device>`, as F10's Expected end state requires.

## Status
finished: true
real-phone scan check: pending (owner, at the /run-feature merge gate)
