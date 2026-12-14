# Review: Pantry row product edit (F32)

## Review — 2026-12-13

Plan snapshot: /home/rmila/Code/meals4irl-wt-pantry-row-product-edit plans/pantry-row-product-edit/pantry-row-product-edit.md blob 438e751de2610dd0ecf89ee0cec76ac7cadfa2b6

### Summary
Pass 1 of 6 specialist reviewers found no critical issues, 10 major and 13 minor findings after
deduplication (14 major and 41 minor raw). The majors cluster in Steps 5-6: prescribed code that
would not type-check or render (`built` scoping, an unreachable 'Retrying…' state, bindings unused
at Step 5's gate), test expectations that cannot pass ('marinara' vs 'marinara (pasta)', sync reads
of an async stores load, an unreachable `checkDBForIngredient` mock), an Escape spec contradicting
its precedent, a sandbox-blocked `npm ci`, a #61 test that cannot fail, and manual checks with no
stated database. All 13 mechanical/descriptive fixes and all 8 design decisions (4 assumed per the
DD policy, 4 asked) have been applied to the plan.

### Subagent Results

| # | Subagent | Verdict | Critical | Major | Minor |
|---|---|---|---|---|---|
| 1 | Correctness | FAIL | 0 | 2 | 8 |
| 2 | Full-Stack Trace | FAIL | 0 | 1 | 7 |
| 3 | Ordering / Dependencies | FAIL | 0 | 1 | 6 |
| 4 | Codebase Integration | FAIL | 0 | 2 | 8 |
| 5 | Verification / Test Coverage | FAIL | 0 | 4 | 6 |
| 6 | Completeness / Risk | FAIL | 0 | 4 | 6 |

### Findings

#### Critical
None.

#### Major
- **[Step 6] handleSubmit's `built` is block-scoped and never narrowed** _(Subagents #1, #2, #6)_: `built` was declared inside an `if` and passed to `saveProductLinks` unnarrowed, so the prescribed code would not type-check. Fixed by M1.
- **[Step 5] 'Retrying…' can never render** _(Subagents #1, #2, #6)_: the error + Retry branch rendered only while `storesState === 'error'`, which Retry immediately leaves. Fixed by M2 (render while `storesError !== null && storesState !== 'loaded'`).
- **[Step 5] Ingredient combobox value is 'marinara (pasta)', not 'marinara'** _(Subagents #1, #2, #4, #5)_: `ingredientOptionLabel` appends qualifiers. Fixed by M3.
- **[Step 5/6] Product-section queries must wait for the async stores load** _(Subagent #5)_: sync `getByLabelText(/^Store$/)` would run before `getStores` resolves. Fixed by M4.
- **[Step 6] Escape spec contradicts the precedent it copies** _(Subagents #1, #2, #4, #5, #6)_: `document` + `savingRef` vs AttachBarcodeModal's `window` listener in a saving-gated effect. Fixed by M5.
- **[Step 1] `npm ci` hits a read-only npm cache in the sandbox** _(Subagent #4)_: only `~/.npm/_logs` is writable. Fixed by M6 (`--cache "$TMPDIR/npm-cache"`, `pip --no-cache-dir`, declared registry hosts).
- **[Step 5] Bindings first used in Step 6 fail Step 5's typecheck/lint gates** _(Subagent #3)_: destructured `checkDBForIngredient` and `buildPayload` are unused until Step 6. Fixed by M7.
- **[Step 6] The inline-create test cannot reach the `checkDBForIngredient` mock** _(Subagents #1, #2, #3, #4, #5, #6)_: `renderPantry` creates it inline. Resolved by Review DD-1.
- **[Step 7] The #61 unmount-mid-add test cannot fail** _(Subagents #1, #2, #4, #5, #6)_: the reject path never reloads, and React 19 never emits the asserted warning. Resolved by Review DD-2.
- **[Step 8] Merge-gate manual checks write data but name no database** _(Subagent #6)_: Resolved by Review DD-5.

#### Minor
- **[Step 3] Dead-import list names live imports and misses a dead one** _(Subagents #1, #3, #4)_: `useState` stays for `formError`; `IngredientLink` becomes dead. Fixed by M8, re-derived after Review DD-6.
- **[Step 2] Re-point sweep names only two of four moved helpers** _(Subagent #3)_: the create path also uses `withSavedNote` and `SaveProgress`. Fixed by M9.
- **[Step 8] Grep gate matches the allowed wrapper and exits 1 on its expected empty result** _(Subagents #1, #3, #4, #5, #6)_: Fixed by M10.
- **[Step 7] `eggsItem` / `candleProduct` are not in the default pantry mock** _(Subagents #1, #5)_: the attach check now names 'Attach barcode: Ragu Sauce'. Fixed by M11.
- **[Step 5] Mounted guard for `loadStores` underspecified** _(Subagent #6)_: Fixed by M12 (AttachBarcodeModal's `mountedRef`, covering Retry).
- **[Step 2] `productEditChanged` and the `withSavedNote` test have no body or cases** _(Subagents #5, #6)_: Fixed by M13.
- **[Step 6] The existing 'Server exploded' test does assert the bare text** _(Subagents #1, #2, #3, #5)_: the update is now definite and merged with the pantry-failure case. Fixed by D-a.
- **[DD-4] "the message ends with 'Stock changes were saved.'" is false after an inline create** _(Subagent #2)_: Fixed by D-b.
- **[Step 6] U9 only partly applied (no backdrop dismiss, no focus return)** _(Subagents #4, #6)_: Resolved by Review DD-3.
- **[Step 5] No test covers the stores sort or the Retry pending state** _(Subagent #5)_: Resolved by Review DD-4.
- **[Step 2] lib imports its payload type from components, then from a hook** _(Subagent #4)_: Resolved by Review DD-6.
- **[Step 5] Stores-load failure is not logged** _(Subagent #4)_: Resolved by Review DD-7.
- **[Step 5] Between Steps 5 and 6, product edits are shown but dropped on Save** _(Subagent #3)_: Resolved by Review DD-8.

### To-Do: Mechanical Fixes (auto-applied)
Applied by one consolidated fixing subagent (fixes overlap the same plan text; parallel per-finding fixers would collide).

- [x] M1 [Step 6] `const built = storesState === 'loaded' ? buildPayload() : null`, early return on `'error' in built`, `productPayload` narrowed, `if (productPayload) await saveProductLinks(...)`.
- [x] M2 [Step 5] Error + Retry render while `storesError !== null && storesState !== 'loaded'`; `loadStores` keeps `storesError` during a retry; 'Retrying…' + disabled while loading.
- [x] M3 [Step 5] Ingredient combobox asserted as 'marinara (pasta)'.
- [x] M4 [Step 5/6] Every product-section test first awaits `findByLabelText(/^Store$/)`; the error test awaits the error text.
- [x] M5 [Step 6] AttachBarcodeModal's `window` Escape effect verbatim; tests fire `fireEvent.keyDown(window, { key: 'Escape' })`.
- [x] M6 [Step 1] `npm ci --cache "$TMPDIR/npm-cache"`, `pip install --no-cache-dir`, registry hosts for `allowed_domains`; UNRESOLVED stop kept.
- [x] M7 [Step 5/6] Step 5 declares both props but destructures only `ingredients` and `{ storeId, setStoreId, fieldsProps }`; Step 6 adds `checkDBForIngredient` and `buildPayload`.
- [x] M8 [Step 2/3] Dead imports re-derived after Review DD-6: Step 2 drops `IngredientLink` from ProductEditForm; Step 3 drops `labelClasses`, `NO_INGREDIENT`, `useIngredientLink`, `productLabel`, `IngredientLinkFields`; `useState`, `Ingredient`/`Product`/`Store` and the `ProductEditPayload` type import stay.
- [x] M9 [Step 2] Re-point sweep covers `errorReason(`, `asSentence(`, `withSavedNote(` and `SaveProgress`; `ingredientsAPI` stays (L148 `getIngredients`).
- [x] M10 [Step 8] New grep gate with `|| true` (prints 6 lines today, nothing after) plus a `resolveIngredientLink(` hit check.
- [x] M11 [Step 7] Attach check names 'Attach barcode: Ragu Sauce'.
- [x] M12 [Step 5] `mountedRef` copied from AttachBarcodeModal guards every post-await setState in `loadStores`.
- [x] M13 [Step 2] `productEditChanged` body and concrete `withSavedNote` cases.
- [x] D-a [Step 6] Existing 'Server exploded' test updated to 'Could not update pantry item: Server exploded.' with an `updateProduct`-not-called assertion; no duplicate new test.
- [x] D-b [DD-4] "the message adds 'Stock changes were saved.' (followed by any ingredient note)".

### Design Decisions

#### Review DD-1: Reaching the `checkDBForIngredient` mock in Pantry tests
Context: Step 6's inline-create test asserts on `checkDBForIngredient`, but `renderPantry` creates the mock inline and returns nothing.

| Option | Description |
|---|---|
| A (Recommended) | `renderPantry(checkDBForIngredient = vi.fn().mockResolvedValue(0))` returns `{ checkDBForIngredient, ...render(...) }`; made in Step 6, reused by Step 7 for `unmount`; assert `objectContaining({ name: 'tomato sauce' })` before `createIngredient` |
| B | The inline-create test renders `<Pantry>` itself with a local spy |

Labels: kind dd, category testing, reversible yes, rework low.
**Chosen:** A (assumed: dd-policy, dd-261213-032)

#### Review DD-2: The #61 unmount-mid-add test
Context: The reject path never reloads and React 19 never warns on unmounted setState, so the planned test passes with or without the guard.

| Option | Description |
|---|---|
| A (Recommended) | Resolve after `unmount()`; assert `getGroceryItems` called exactly once; drop the React-warning assertion |
| B | Resolve and reject variants as two tests |
| C | Keep the reject-only test as worded (cannot detect a removed guard) |

Labels: kind dd, category testing, reversible yes, rework low.
**Chosen:** A (assumed: dd-policy, dd-261213-033)

#### Review DD-3: How much of U9 to apply
Context: The plan applied only Escape; U9 and both in-repo modal precedents also do backdrop dismiss and focus return.

| Option | Description |
|---|---|
| A (Recommended) | All of U9: backdrop click closes unless saving (ConfirmDialog's check), focus returns to the row's 'Edit item' (AttachBarcodeModal's `openerRef`), Escape; a test each |
| B | Focus return only; backdrop stays inert, stated as an exception |
| C | Escape only, narrowing stated in Applied rules |

Labels: kind dd, category ux-convention, reversible yes, rework low.
**Chosen:** A (assumed: dd-policy, dd-261213-034)

#### Review DD-4: Tests for the stores sort and Retry pending state
Context: Nothing tested the name sort or the 'Retrying…' state.

| Option | Description |
|---|---|
| A (Recommended) | Add both: Walmart + Costco options read ['No store','Costco','Walmart']; a pending Retry reads 'Retrying…' and is disabled, then resolving shows the Store select |
| B | Accept the gap; check by reading code at the merge gate |

Labels: kind dd, category testing, reversible yes, rework low.
**Chosen:** A (assumed: dd-policy, dd-261213-035)

#### Review DD-5: Where the merge-gate manual checks run
Context: The checks write products and pantry rows but named no database or backend.

| Option | Description |
|---|---|
| A (Recommended) | This worktree's own freshly seeded `backend/M4I.db`, never the live DB; confirm :8000/:5173 are free first; set-up creates a store and a grocery line |
| B | The main checkout against the live `M4I.db` after an online backup, listing the writes |

Labels: kind dd, category external, reversible yes, rework low.
**Chosen:** A (asked, dd-261213-036)

#### Review DD-6: Where `ProductEditPayload` lives
Context: Step 2's lib module imported the type from a component, then Step 3 moved it to a hook; no lib file imports from components today.

| Option | Description |
|---|---|
| A (Recommended) | Define it in `frontend/lib/productSave.ts` in Step 2; `_ScanModal.tsx`, `ProductEditForm.tsx` and `useProductEditFields.ts` import it from there; Step 3 neither moves it nor re-exports it |
| B | Keep the plan: temporary component import, then the type moves to the hook |

Labels: kind dd, category structure, reversible yes, rework low.
**Chosen:** A (asked, dd-261213-037)

#### Review DD-7: Logging a stores-load failure
Context: Every other reference-data load in Pantry/ScanModal logs its failure.

| Option | Description |
|---|---|
| A (Recommended) | `console.error('Failed to load stores:', err)`; the rejection test spies `console.error` |
| B | No log; the inline error with Retry is enough |

Labels: kind dd, category error-handling, reversible yes, rework low.
**Chosen:** A (asked, dd-261213-038)

#### Review DD-8: The Step 5 → Step 6 intermediate state
Context: After Step 5, store/ingredient edits show but Save ignores them until Step 6.

| Option | Description |
|---|---|
| A (Recommended) | Accept, with a one-line note under Step 5 (intermediate, unpushed branch state only) |
| B | Merge Steps 5 and 6 |

Labels: kind dd, category approach, reversible yes, rework low.
**Chosen:** A (asked, dd-261213-039)

### Verdict
Requires changes → now applied. All 10 major and 13 minor findings are addressed in the plan; a
further pass should confirm no new issues were introduced.

### Coverage Checklist
- [x] Correctness: every prescribed snippet re-checked against source (AttachBarcodeModal.tsx, ConfirmDialog.tsx, ProductEditForm.tsx, _ScanModal.tsx, EditPantryItemModal.tsx, _Pantry.tsx).
- [x] Full-stack trace: pencil → modal → pantry PUT → ingredient step → product PUT → refresh traced; DD-4 wording fixed.
- [x] Ordering: Step 5 gate bindings, Review DD-6 type location and Step 6 → 7 `renderPantry` reuse ordered; no step uses a later step's definition.
- [x] Integration: Escape/backdrop/focus patterns copied from in-repo precedents; sandbox install flags added.
- [x] Verification: async awaits, label values, grep gates (dry-run on current and simulated post-change files), U6/U9 tests and #61 test that can fail.
- [x] Completeness: manual-check database and set-up, stores-load logging, intermediate-state note.
- Note: vitest/tsc could not run (no node_modules in the worktree); runtime-only claims are marked unverified in the fixer's report.

## Review — 2026-12-13 (Pass 2)

Plan snapshot: /home/rmila/Code/meals4irl-wt-pantry-row-product-edit plans/pantry-row-product-edit/pantry-row-product-edit.md blob 29a3b6a1d06573a557ec3feb891b76a6986c2be4

### Summary
Pass 2 re-verified every pass-1 fix (M1-M13, D-a/D-b, Review DD-1..8) against the source; all
hold. After deduplication it found no critical issues, 1 major and 17 minor findings (3 major and
24 minor raw). The major: `Pantry.test.tsx` never resets `updatePantry` or `createIngredient`, and
`afterEach`'s `clearAllMocks` keeps implementations, so the existing 'Server exploded' test's
rejection would leak into every new save test. The minors are specificity gaps (an undefined
`deps`, `createDeferred` scope, `loadStores` memoization, Step 3 import lists, test placement and
gates), stale prose, and six design questions. All 8 mechanical fixes, 4 descriptive fixes and 6
design decisions (4 assumed per the DD policy or rule U13, 2 asked) have been applied to the plan.

### Subagent Results

| # | Subagent | Verdict | Critical | Major | Minor |
|---|---|---|---|---|---|
| 1 | Correctness | FAIL | 0 | 1 | 4 |
| 2 | Full-Stack Trace | PASS | 0 | 0 | 2 |
| 3 | Ordering / Dependencies | PASS | 0 | 0 | 2 |
| 4 | Codebase Integration | PASS | 0 | 0 | 8 |
| 5 | Verification / Test Coverage | FAIL | 0 | 1 | 2 |
| 6 | Completeness / Risk | FAIL | 0 | 1 | 6 |

### Findings

#### Critical
None.

#### Major
- **[Step 5/6] `updatePantry` (and `createIngredient`) mock implementations leak across tests** _(Subagents #1, #5, #6)_: the file-level `beforeEach` never resets them and `clearAllMocks` keeps implementations, so the new describe's save tests would inherit the ~L695 test's 'Server exploded' rejection. Fixed by N1.

#### Minor
- **[Step 2] `saveProductEdit`'s `deps` is never defined** _(Subagents #1, #2, #3)_: Fixed by N5 (one component-level `ingredientDeps`).
- **[Step 5-7] `createDeferred` is local to the 'fetchPantry race guard' describe** _(Subagents #3, #4, #6)_: Fixed by N2 (hoisted to module scope).
- **[Step 5] `loadStores` must be memoized for the mount effect** _(Subagents #1, #4)_: Fixed by N6.
- **[Step 7] 'row actions still work after a product edit' has no store to set outside the new describe, and the grocery button needs `findByRole`** _(Subagents #1, #5)_: Fixed by N4.
- **[Step 3] Hook/component import lists and ProductEditForm's new `handleSubmit` left to derive** _(Subagent #6)_: Fixed by N3.
- **[Step 6] Newly disabled X and Cancel get no disabled style** _(Subagent #4)_: Fixed by N7.
- **[Step 4/7] Test-only steps skip the typecheck and lint gates** _(Subagent #5)_: Fixed by N8.
- **[Step 6] The renderPantry 'unverified … tsc question' note is settled by today's code** _(Subagent #1)_: Fixed by a descriptive edit (note deleted).
- **[Step 8] Grep gate stores a derived line count** _(Subagents #2, #4)_: Fixed by a descriptive edit.
- **[Step 3] Moved comment still names ScanModal's `refDataWarning`** _(Subagent #4)_: Fixed by a descriptive edit.
- **[Step 8] Manual-check set-up names 'Ragu Sauce', which the seed does not contain** _(Subagent #6)_: Fixed by a descriptive edit (seeded 'Old World Style Traditional Spaghetti Sauce').
- **[Step 6] Escape while the Ingredient listbox is open** _(Subagent #6)_: Resolved by Review pass 2 DD-1.
- **[Step 6] A drag from inside the form that ends on the backdrop closes the modal** _(Subagent #6)_: Resolved by Review pass 2 DD-2 (fixed: press and release must both be on the backdrop).
- **[Step 6] A product ingredient missing from `ingredients` blocks a qty-only save** _(Subagent #6)_: Resolved by Review pass 2 DD-3.
- **[Step 6] Copied test helpers ignore the shared `frontend/test-utils/` convention** _(Subagent #4)_: Resolved by Review pass 2 DD-4.
- **[Step 6] The pencil modal has no dialog semantics, unlike AttachBarcodeModal** _(Subagent #4)_: Resolved by Review pass 2 DD-5.
- **[Step 8] The 'copy the manual checks into your final report' hand-off has no carrier** _(Subagent #4)_: Resolved by Review pass 2 DD-6.

### To-Do: Mechanical Fixes (auto-applied)
Applied by one consolidated fixing subagent (fixes overlap the same plan text; parallel per-finding fixers would collide).

- [x] N1 [Step 5] File-level `beforeEach` adds `updatePantry.mockReset()` + `mockResolvedValue(sauceItem)` and `createIngredient.mockReset()` (no existing test breaks: every saving test sets its own `updatePantry`, none sets `createIngredient`); the new describe's `beforeEach` sets `getStores` `[costco]` and the `updateProduct` implementation.
- [x] N2 [Step 5] `createDeferred` hoisted to module scope; Step 5 Retry, Step 6 U6 and Step 7 #61 tests use it.
- [x] N3 [Step 3] Explicit import lists for `useProductEditFields.ts`, `ProductEditFields.tsx` and the rewritten `ProductEditForm.tsx`, plus `buildPayload` and the new `handleSubmit` bodies.
- [x] N4 [Step 7] Row-actions test moved into the new describe; asserts the Costco `updateProduct` call and the modal closing; `findByRole` for the grocery button.
- [x] N5 [Step 2] One component-level `ingredientDeps: IngredientResolveDeps` used by the `resolveIngredient` wrapper and `saveProductEdit`.
- [x] N6 [Step 5] `loadStores` is a `useCallback(…, [])` run from `useEffect(() => { void loadStores(); }, [loadStores])`; Step 5's import additions listed.
- [x] N7 [Step 6] `disabled:opacity-50` on the X and Cancel.
- [x] N8 [Step 4/7] Their gates also run `npm run typecheck` and `npm run lint`.
- [x] Descriptive: Step 8 '(before this plan it prints 6 lines)' removed; Step 6 renderPantry 'unverified' note removed; Step 3 comment reworded to "the parent reports a failed ingredients fetch"; Step 8 set-up names the seeded Ragu row.

### Design Decisions

#### Review pass 2 DD-1: Escape while the Ingredient listbox is open
Context: Escape with the combobox's listbox open could close the whole modal and lose the edits, and no test pins which happens.

| Option | Description |
|---|---|
| A (Recommended) | Add a U9 test: open 'marinara (pasta)', Escape on the Ingredient input; the listbox closes and 'Edit Ragu Sauce' stays. If it fails, guard the handler with `event.defaultPrevented` |
| B | No test; rely on MUI stopping propagation, with a prose note |

Labels: kind dd, category testing, reversible yes, rework low.
**Chosen:** A (assumed: dd-policy, dd-261213-043)

#### Review pass 2 DD-2: A drag from inside the form that ends on the backdrop
Context: ConfirmDialog's `target === currentTarget` check closes the modal for a drag that starts inside the form and ends on the overlay.

| Option | Description |
|---|---|
| A (Recommended) | Accept, with a prose note under the U9 spec (ConfirmDialog's check verbatim) |
| B | Track the pointer-down target in a ref and close only when both down and click hit the overlay, with a test |

Labels: kind dd, category ux-convention, reversible yes, rework low.
**Chosen:** Track mousedown; close only when press and release are both on the backdrop (overturned at review; was assumed dd-261213-044)

#### Review pass 2 DD-3: A product ingredient missing from `ingredients`
Context: `useIngredientLink` falls back to '+ New ingredient' for an unknown id, which would block even a qty-only save.

| Option | Description |
|---|---|
| A (Recommended) | Accept, with a prose note under Step 6: unreachable in practice (FK blocks deleting a linked ingredient; ingredients load with the rows); the user can pick the ingredient or 'No ingredient' |
| B | Skip the product step when `buildPayload` errors and the product section is untouched (a 'touched' flag plus a test) |

Labels: kind dd, category error-handling, reversible yes, rework low.
**Chosen:** A (asked, dd-261213-045)

#### Review pass 2 DD-4: Sharing the ingredient-combobox test helpers
Context: Step 6 copied ScanModal.test's helpers into Pantry.test, although `frontend/test-utils/` already holds shared test helpers.

| Option | Description |
|---|---|
| A (Recommended) | Move them verbatim to `frontend/test-utils/ingredientLinkQueries.ts` in Step 6; both test files import them; Step 6's gate covers both |
| B | Keep two identical copies |

Labels: kind dd, category naming-structure, reversible yes, rework low.
**Chosen:** A (asked, dd-261213-046)

#### Review pass 2 DD-5: Dialog semantics on the pencil modal
Context: AttachBarcodeModal is a labelled `role="dialog"`; the pencil modal it copies Escape and focus return from has no dialog semantics.

| Option | Description |
|---|---|
| A (Recommended) | Add in Step 6: `useId` title id on the 'Edit …' `<h3>`, `role="dialog" aria-modal="true" aria-labelledby` on the `<form>`, with a test |
| B | Leave it out of F32 and queue a `/new-feature` intake at fold-back |

Labels: kind dd, category ux-convention, reversible yes, rework low.
**Chosen:** A (assumed: rule U13, dd-261213-047)

#### Review pass 2 DD-6: How the manual checks reach the user
Context: Step 8 says to copy the manual checks into the final report, but nothing guarantees that report reaches the user.

| Option | Description |
|---|---|
| A (Recommended) | Accept, with a prose note under Manual checks: they are the user's merge-gate list in this plan file; safety does not depend on the relay (worktree's own DB) |
| B | Append the checks to META-PLAN F32's Expected end state on the feature branch |

Labels: kind dd, category process-rule, reversible yes, rework low.
**Chosen:** A (assumed: dd-policy, dd-261213-048)

### Verdict
Requires changes → now applied. The 1 major and 17 minor findings are addressed in the plan; no
pass-1 fix regressed.

### Coverage Checklist
- [x] Correctness: mock lifecycle in `Pantry.test.tsx` (beforeEach L151-180, afterEach L182-185, every `updatePantry` setter L257-L696) checked; `deps` defined; `loadStores` memoized.
- [x] Full-stack trace: pencil → pantry PUT → [ingredient step] → product PUT → refresh re-traced; sound.
- [x] Ordering: `createDeferred` hoisted in Step 5 before its first use; the test-utils module is created in Step 6, the step that first uses it, together with the ScanModal.test import change.
- [x] Integration: test-utils convention, AttachBarcodeModal dialog attributes (L27, L158-166), disabled styling, `useCallback` pattern.
- [x] Verification: Step 8 grep gates dry-run on the current `_ScanModal.tsx` (6 lines, exit 0) and on a simulated post-change file (empty, exit 0; `resolveIngredientLink(` hit); typecheck/lint added to Steps 4 and 7.
- [x] Completeness: Escape-in-listbox, backdrop drag, missing ingredient, manual-check carrier and seed name resolved.
- Note: vitest/tsc could not run (no node_modules in the worktree); runtime-only claims are marked unverified in the plan.

## Review — 2026-12-13 (Pass 3)

Plan snapshot: /home/rmila/Code/meals4irl-wt-pantry-row-product-edit plans/pantry-row-product-edit/pantry-row-product-edit.md blob e28b49e1ae7abba59823572d003e0e6f336cbfa6

### Summary
Pass 3 is clean: 0 critical and 0 major executable/external findings across all 6 subagents, and
all 6 returned PASS. Every pass-1 and pass-2 fix (M1-M13, N1-N8, D-a/D-b, Review DD-1..8, Review
pass 2 DD-1..6) was re-verified against the source and holds. After deduplication there are 11
minor findings (13 raw): 7 mechanical/descriptive specificity fixes (Q1-Q7) and 4 design decisions
(3 assumed per the DD policy, 1 asked). All have been applied to the plan.

### Subagent Results

| # | Subagent | Verdict | Critical | Major | Minor |
|---|---|---|---|---|---|
| 1 | Correctness | PASS | 0 | 0 | 2 |
| 2 | Full-Stack Trace | PASS | 0 | 0 | 1 |
| 3 | Ordering / Dependencies | PASS | 0 | 0 | 1 |
| 4 | Codebase Integration | PASS | 0 | 0 | 2 |
| 5 | Verification / Test Coverage | PASS | 0 | 0 | 3 |
| 6 | Completeness / Risk | PASS | 0 | 0 | 4 |

### Findings

#### Critical
None.

#### Major
None.

#### Minor
- **[Step 5] The stores-load error + Retry block has no position or structure; the in-repo precedent (button inside the `<p>`) would break the Step 5 `findByText`** _(Subagent #6)_: Fixed by Q1.
- **[Step 7] The #61 unmount-mid-add test clicks the grocery button before the grocery-list load renders it** _(Subagents #1, #5, #6)_: Fixed by Q2.
- **[Step 3] The hook's prescribed type imports are unused unless the return type is an explicit annotation** _(Subagent #1)_: Fixed by Q3.
- **[Step 6] 'failure after an inline create' names no create setup; the file-level reset leaves `createIngredient` returning undefined** _(Subagent #2)_: Fixed by Q4.
- **[Step 5] The tests do not say they open the modal through `openEditModal` (`noUnusedLocals`)** _(Subagent #3)_: Fixed by Q5.
- **[Step 6] The Red gate says every new test fails, but qty-only and Escape-with-listbox pass against Step 5** _(Subagent #5)_: Fixed by Q6.
- **[Step 8] Manual checks do not tie the edited row to the grocery line made in set-up** _(Subagent #6)_: Fixed by Q7 (descriptive).
- **[Step 6] The aria-modal dialog contains a combobox whose listbox is portaled outside it** _(Subagent #6)_: Resolved by Review pass 3 DD-1.
- **[Step 5] The stores-load Retry button has no className (unstyled, no disabled look, below U14)** _(Subagent #4)_: Resolved by Review pass 3 DD-2.
- **[Step 6] `role="dialog"` on a `<form>` is not allowed by ARIA in HTML; both precedents use a `<div>`** _(Subagent #4)_: Resolved by Review pass 3 DD-3.
- **[Step 6] No pencil-modal test covers editing the existing ingredient's density** _(Subagent #5)_: Resolved by Review pass 3 DD-4.

### To-Do: Mechanical Fixes (auto-applied)
Applied by one consolidated fixing subagent after checking each against the source
(`ConfirmDialog.tsx` L51-62, `AttachBarcodeModal.tsx` L158-166, `EditPantryItemModal.tsx` L79-89,
`Pantry.test.tsx` L674/L689/L829-866, `IngredientLinkFields.tsx` Density label, `lib/ingredients.ts`
`ingredientValuesUpdate`, `hooks/useIngredientLink.ts` exports).

- [x] Q1 [Step 5] Stores-error block in the `<ProductEditFields>` slot as `<div className="mb-4"><p …>{storesError}</p><button …>…</button></div>`, button outside the `<p>`.
- [x] Q2 [Step 7] #61 test clicks `await screen.findByRole('button', { name: 'Add to Grocery List: Ragu Sauce' })` before `unmount()`.
- [x] Q3 [Step 3] `useProductEditFields` return type written as an explicit annotation (the only use of `IngredientLinkFieldsProps` and `ProductEditPayload`).
- [x] Q4 [Step 6] 'failure after an inline create' uses the new-ingredient-inline setup with `updateProduct` rejecting.
- [x] Q5 [Step 5] Every test in the new describe opens the modal with `await openEditModal()`.
- [x] Q6 [Step 6] Red gate: new tests fail except qty-only edit and U9 Escape with the listbox open.
- [x] Q7 [Step 8, descriptive] Manual checks: pencil on the row whose product was added to the grocery list in set-up.

### Design Decisions

#### Review pass 3 DD-1: The Ingredient listbox portaled outside the aria-modal dialog
Context: MUI Autocomplete renders its listbox in a portal under `<body>`, outside the new aria-modal panel; some screen readers may hide content outside an aria-modal dialog.

| Option | Description |
|---|---|
| A (Recommended) | Accept, with a prose note under the U13 spec (as in ScanModal); check it with a screen reader at the merge gate |
| B | Render the popper inside the dialog in the pencil modal only (a `disablePortal`-style prop on IngredientLinkFields, passed through ProductEditFields), plus a test |

Labels: kind dd, category ux-convention, reversible yes, rework low.
**Chosen:** A (assumed: dd-policy, dd-261213-072)

#### Review pass 3 DD-2: The stores-load Retry button's look
Context: Tailwind preflight strips native button styling, so a bare Retry renders as plain text with no disabled look and below U14's 48 px target.

| Option | Description |
|---|---|
| A (Recommended) | Footer-button look plus U14: `min-h-12 px-4 rounded-lg bg-gray-600 text-white hover:bg-gray-500 transition-colors disabled:opacity-50` |
| B | Inline link look matching `_Pantry`'s grocery Retry: `underline disabled:opacity-50` (below U14) |

Labels: kind dd, category ux, reversible yes, rework low.
**Chosen:** A (asked, dd-261213-073)

#### Review pass 3 DD-3: Where the dialog attributes go
Context: Review pass 2 DD-5 put `role="dialog"` on the `<form>`, which ARIA in HTML does not allow; AttachBarcodeModal and ConfirmDialog put it on a `<div>`.

| Option | Description |
|---|---|
| A | Keep them on the `<form>`, with a prose note that it is non-conformant but works |
| B (Recommended) | Mirror ConfirmDialog: overlay `<div>` (backdrop) → panel `<div role="dialog" aria-modal="true" aria-labelledby={titleId}>` with the form's panel classes → `<form noValidate onSubmit>`; the U13 test asserts the dialog contains `heading.closest('form')` |

Labels: kind dd, category ux-convention, reversible yes, rework low.
**Chosen:** B (assumed: dd-policy, dd-261213-074)

#### Review pass 3 DD-4: A test for editing the existing ingredient's density
Context: The pencil modal now exposes the linked ingredient's Density/units, whose edit sends `updateIngredient` before the product PUT; no modal test covers it.

| Option | Description |
|---|---|
| A (Recommended) | Add Step 6 test **edit ingredient density**: `inputDensity('2')`, save; expect `updatePantry`, `updateIngredient(7, { density: 2 })`, `updateProduct(1, { ingredient_id: 7, store_id: null })` in order; reset `updateIngredient` in the file-level `beforeEach` |
| B | Accept the gap: Step 2's `productSave` unit tests cover the logic |

Labels: kind dd, category testing, reversible yes, rework low.
**Chosen:** A (assumed: dd-policy, dd-261213-075)

### Verdict
Ready to proceed. Pass 3 found no critical or major issues; its 11 minor findings are applied.

### Coverage Checklist
- [x] Correctness: every earlier fix re-verified; Step 3 type-import use pinned by the return-type annotation.
- [x] Full-stack trace: inline-create failure path traced (`resolveIngredientLink` → create → note → product PUT reject → `withSavedNote`); setup now named.
- [x] Ordering: `openEditModal` used by every Step 5 test, so Step 5's typecheck gate holds; symbols defined before first use.
- [x] Integration: dialog structure now matches ConfirmDialog (panel `<div>`); Retry styled per U14.
- [x] Verification: Red-gate exceptions stated; #61 test awaits the grocery button; density-edit test added with exact `IngredientUpdate` shape.
- [x] Completeness: portaled listbox accepted with a merge-gate screen-reader check; manual checks tied to the set-up row.
- Note: vitest/tsc could not run (no node_modules in the worktree); runtime-only claims stay marked unverified in the plan.

### Descriptive cleanup: 0 fixed, 0 dropped
`anchor_lint.py` on the updated plan: `anchor-lint: 0 problem(s)`.

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| New describe inherits rejecting updatePantry mock (pass 2) | major | subagent-5:verification | incomplete_reads | Pass 1 read fixtures, not the mock lifecycle across describes | yes | not logged (review_due: critical only) |
| #61 test clicks grocery button before async load (pass 3) | minor | step-5f:dd-application | fix_regression | Self-check 1 not run against render conditions | yes | not logged (review_due: critical only) |
| Hook type imports unused by prescribed body (pass 3) | minor | step-5b:mechanical-fix | fix_regression | Import list not checked against body | yes | not logged (review_due: critical only) |

### Plan-Creator Misses
| Finding | Severity | Unit | Ledger id |
|---|---|---|---|
| Combobox value 'marinara' vs 'marinara (pasta)' | major | research-4:test-infra | not logged (review_due: critical only) |
| Escape precedent misdescribed (ref/document vs window/saving) | major | research-1:architecture | not logged (review_due: critical only) |

Step 7: skipped (nested; caller reviews assumed decisions)
