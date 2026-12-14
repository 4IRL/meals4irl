# Push Review: feature/pantry-row-product-edit

## Review 1
Generated: 2026-12-13 18:53
Comparison: origin/main d7ed1b46bc620e63f1cd0605fad442ed0d84a1ab..6d87cc6ad032f77689e9d3252a1b8f7dfe9ab9f6
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Frontend-only; no injection sinks, secrets or destructive operations. No findings.

#### 2. Correctness — PASS
Save chain, partial-failure notes, unchanged-product skip, storeOrder reset and mounted guards are correct.
- minor: `EditPantryItemModal.tsx` window Escape listener may close the modal while the Ingredient Autocomplete popup is open (note: the Step 6 test "Escape with the listbox open" passes against jsdom; confirm in a browser).
- minor: backdrop `onClick` closes on a drag that starts inside the dialog and releases on the backdrop (accepted in plan as Review pass 2 DD-2, dd-261213-044) — fixed after review (dd-044 overturned)
- minor: a Product whose `ingredient_id` is missing from `ingredients` falls back to "+ New ingredient" with an empty name, so `buildPayload` errors and blocks even a stock-only save (accepted in plan as pass 2 fallback DD with a prose note).

#### 3. Simplicity & Conciseness — PASS
- minor: `_ScanModal.tsx` `resolveIngredient` is now a one-line wrapper around `resolveIngredientLink`.
- minor: three small effects in `EditPantryItemModal.tsx` (mounted, focus return, Escape) could merge; no change required.

#### 4. Test Coverage — PASS
- minor: no test changes the store/ingredient AND has the pantry PUT reject (would catch saveProductLinks running after a failed stock PUT).
- minor: no test clicks Save while the stores load is in the error state (stock-only save, no product PUT).

#### 5. Completeness & Cleanup — PASS
- minor: opaque "(U6/U9)" plan-ID suffix in the Escape-handler comment in `EditPantryItemModal.tsx`.
- minor: stale full-algorithm comment above the `resolveIngredient` wrapper in `_ScanModal.tsx`.

#### 6. Consistency & Style — PASS
- minor: uneven hard-wrap in the `EditPantryItemModal.tsx` header comment.
- minor (optional): `ProductEditFields.tsx` is now shared but lives in `Pantry/ScanModal/` (defensible: IngredientLinkFields lives there too).

#### 7. Integration Risk — PASS
Frontend-only; ProductEditPayload move updated every importer. No findings.

#### 8. Error Handling & Silent Failures — PASS
Every save step names the failed operation and what already persisted; catches are narrow. No findings.

#### 9. Type Design — PASS
- minor (optional): `SaveProgress.failedStep` holds the full message; consider `failedMessage` or a factory.
- minor (no change): `storeId` string vs `store_id: number | null` confined to `buildPayload`; `{payload}|{error}` matches buildLink; modal props fine.

### To-Do: Required Changes

- [ ] **Verify Escape with the Ingredient popup open** — `frontend/components/Pantry/EditPantryItemModal.tsx` — in a browser, open the Ingredient list and press Escape; if the modal closes, skip the window handler when `event.defaultPrevented` or the target is an expanded combobox.
- [ ] **Add pantry-PUT-failure-with-product-change test** — `frontend/components/Pantry/__tests__/Pantry.test.tsx` — change the store, make `updatePantry` reject, assert "Could not update pantry item: …", `updateProduct` not called, no "saved" note.
- [ ] **Add Save-while-stores-failed test** — `frontend/components/Pantry/__tests__/Pantry.test.tsx` — with `getStores` rejecting, edit qty, Save; assert `updatePantry` called and `updateProduct` not.
- [ ] **Tidy comments** — `EditPantryItemModal.tsx` (drop "(U6/U9)", re-wrap header comment), `_ScanModal.tsx` (shorten the comment above `resolveIngredient` to a pointer to `resolveIngredientLink`).
- [ ] **Inline the `resolveIngredient` wrapper (optional)** — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — call `resolveIngredientLink(link, progress, ingredientDeps)` directly and delete the wrapper.
- [ ] **Consider moving `ProductEditFields.tsx` (optional)** — out of `Pantry/ScanModal/` to `components/Pantry/` now that two modals share it.
- [ ] **Consider renaming `SaveProgress.failedStep` → `failedMessage` (optional)** — `frontend/lib/productSave.ts` and its callers.
