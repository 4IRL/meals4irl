# Push Review: feature/groceries-tab

## Review 1
Generated: 2026-12-06 11:55
Comparison: origin/main 6072dcd5fe4577c217ef1985e7b48649ee248469..ddcbce480ee4ae14d987c2b5fc5e4ebb2df51073
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
No XSS sinks, secrets, injection or destructive operations; API paths use numeric ids and a locale-formatted date.

#### 2. Correctness — PASS
Endpoints, types, sort/move logic, stale-response guards and tab wiring match the backend.
- minor: `_Pantry.tsx` `addToGroceryList` has no unmount guard, and the grocery-list Retry isn't disabled while a load is in flight (harmless in React 18+).

#### 3. Simplicity & Conciseness — PASS
Lean and well factored.
- minor: `useIngredientLink.ts` re-exports `ingredientOptionLabel` only to keep old import paths (two paths for one function).
- minor: `canMove` is a one-line wrapper over `planMove(...) !== null`; each button computes the plan on every render.
- minor: `ingredientLineUnitOptions` aliases `containerUnitOptions` (owner-chosen alias, pass1-DD; kept).
- minor: `_Groceries.tsx` `loading` and `listSettled` overlap.

#### 4. Test Coverage — PASS
Behavior-level tests for every new surface, including failure and stale paths.
- minor: Pantry's grocery-list Retry success path (notice clears, row buttons return) isn't asserted.
- minor: `canMove` has no direct unit test (covered through the tab).

#### 5. Completeness & Cleanup — PASS
No debug leftovers or stubs; `console.error` calls are deliberate.

#### 6. Consistency & Style — PASS
Follows BaseAPI, `_`-entry, `@/` import, lucide and naming conventions.

#### 7. Integration Risk — PASS
Frontend-only; wire types match backend routes and models.

#### 8. Error Handling & Silent Failures — PASS
- minor: `_Pantry.tsx` `addToGroceryList` catch shows the error but doesn't `console.error` it (existing archive/restore handlers behave the same).

#### 9. Type Design — PASS
- minor: `GroceryListItemCreate` allows both/neither id and a unit on a product line (backend enforces; a union type would prevent invalid payloads).
- minor: `GroceryManualConflict.unit` / `GroceryUnresolved.unit` are `string | null` while `GroceryListItem.unit` is `IngredientLineUnit`; undocumented.

### To-Do: Required Changes

- [ ] **Disable the Pantry grocery-list Retry while a load is in flight** — `frontend/components/Pantry/_Pantry.tsx` — gate the notice's Retry button on a loading flag so repeated taps don't stack requests
- [ ] **Add `console.error` to `addToGroceryList`'s catch** — `frontend/components/Pantry/_Pantry.tsx` — log `'Add to grocery list error:'` with the error, as the Groceries and MealPlanner handlers do
- [ ] **Test the Pantry grocery-list Retry success path** — `frontend/components/Pantry/__tests__/Pantry.test.tsx` — reject the first `getGroceryItems`, resolve the retry, assert the notice clears and the per-row "Add to Grocery List" buttons return
- [ ] **Drop the `ingredientOptionLabel` re-export** — `frontend/hooks/useIngredientLink.ts`, `frontend/components/Pantry/ScanModal/_ScanModal.tsx`, `frontend/components/Pantry/ScanModal/IngredientLinkFields.tsx` — import it from `@/lib/ingredients` directly and remove the re-export
- [ ] **Merge `loading` and `listSettled`** — `frontend/components/Groceries/_Groceries.tsx` — derive one from the other (or a single status value) so the two flags can't disagree
- [ ] **Compute move availability once per row** — `frontend/lib/groceries.ts`, `frontend/components/Groceries/_Groceries.tsx` — inline `planMove(...) !== null` (drop `canMove`) or memoize per render; if `canMove` stays, add a direct unit test asserting it mirrors `planMove`
- [ ] **Make `GroceryListItemCreate` a discriminated union** — `frontend/types/MealPlanTypes.ts` — `{product_id: number; ingredient_id?: never; unit?: never} | {ingredient_id: number; product_id?: never; unit: IngredientLineUnit}`, updating callers in `GroceryAddForm.tsx` and `_Pantry.tsx`
- [ ] **Document the looser `unit` type on generate-result shapes** — `frontend/types/MealPlanTypes.ts` — comment why `GroceryManualConflict.unit` / `GroceryUnresolved.unit` are `string | null` (or narrow them if the backend guarantees `IngredientLineUnit`)
- [ ] **Keep `ingredientLineUnitOptions` as an alias** — `frontend/assets/constants.ts` — no change (owner chose the alias at plan review); close this item

## Review 2
Generated: 2026-12-07 13:10
Comparison: origin/feature/groceries-tab 03ec3be8f3e2f5924d53139c8214007c7c0006a9..df60e4770116856d2ae15117203dfa9159e5c888
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
#### 2. Correctness — PASS
Ref skips the mount value and dismiss; `loadList`'s seq guard covers races with the mount load.
#### 3. Simplicity & Conciseness — PASS
#### 4. Test Coverage — PASS
- minor: only null → result is tested; result A → result B (a second generate while mounted) isn't.
#### 5. Completeness & Cleanup — PASS
- minor: plan Step 6 Verify line and Step 9 line still describe DD-39 as accepted.
#### 6. Consistency & Style — PASS
#### 7. Integration Risk — PASS
- minor: a late result reloads the list under a user mid-action (seq-guarded; UX edge only).
#### 8. Error Handling & Silent Failures — PASS

### To-Do: Required Changes

- [ ] **Test a second generate result while mounted** — `frontend/components/Groceries/__tests__/Groceries.test.tsx` — rerender from result A to a different result B and assert one more `getGroceryItems` call
- [ ] **Fix stale DD-39 wording in the plan** — `plans/groceries-tab/groceries-tab.md` — Step 6 Verify line and Step 9 line should say DD-39 was overturned (list reloads on a new result)

6b: 0 misses (Review 2 covers only the new overturn commit).
