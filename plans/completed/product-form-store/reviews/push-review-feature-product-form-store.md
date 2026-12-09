# Push Review: feature/product-form-store

## Review 1
Generated: 2026-12-05 14:59
Comparison: origin/main 8ec6987410..d2df692bd9
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Frontend/test/plan changes only; no injection sinks, secrets, destructive operations or unsanitized boundary input.

#### 2. Correctness — PASS
Edit-product flow, create-form store/optional ingredient and StoreManager error handling are sound; null clears and the storeOrder reset match the backend.

#### 3. Simplicity & Conciseness — PASS
Net simplification (shared hook + component reused by create and edit forms).
- minor: `frontend/hooks/useIngredientLink.ts` exports constants used only inside the module.

#### 4. Test Coverage — PASS
- minor: no edit test clears an existing store (stored store → "No store" → PUT `store_id: null, storeOrder: null`).
- minor: `useIngredientLink` / `IngredientLinkFields` have no direct tests (covered through ScanModal flows).

#### 5. Completeness & Cleanup — PASS
- minor: `_ScanModal.tsx` ~L199 comment repeats an explanation.

#### 6. Consistency & Style — PASS
No findings.

#### 7. Integration Risk — PASS
Backend changes are tests only; no schema, dependency or config changes.

#### 8. Error Handling & Silent Failures — PASS
- minor: the reference-data effect repeats the Error-or-String reason extraction four times; `errorReason()` exists.

#### 9. Type Design — PASS
- minor (optional): `IngredientLinkFieldsProps` exposes raw React setters.
- minor (no change needed): `SaveProgress` relies on each step setting `failedStep` before its await.

### To-Do: Required Changes

- [ ] **Add an edit test that clears an existing store** — `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx` — open a product whose `store_id` is set, pick "No store", Save, assert the PUT body has `store_id: null` and `storeOrder: null`.
- [ ] **Use `errorReason()` in the reference-data effect** — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` — replace the four inline Error-or-String extractions in the `console.error` calls with `errorReason(result.reason)`.
- [ ] **Drop the duplicated comment sentence** — `frontend/components/Pantry/ScanModal/_ScanModal.tsx` (~L199) — keep only the note about the product list and the duplicate check.
- [ ] **Unexport module-private constants** — `frontend/hooks/useIngredientLink.ts` — drop `export` on `DENSITY_ERROR`, `DENSITY_UNPARSEABLE_ERROR`, `NEW_INGREDIENT_LABEL`, `NO_INGREDIENT_LABEL` where no other module (tests included) imports them.
- [ ] **(Optional) Add renderHook tests for `useIngredientLink`** — `frontend/hooks/__tests__/` — the missing-id fallback and `buildLink` error paths.
- [ ] **(Optional) Narrow `IngredientLinkFieldsProps` setters** — `frontend/hooks/useIngredientLink.ts` — expose intent callbacks instead of raw `Dispatch` setters.
