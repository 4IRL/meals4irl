# Push Review: feature/meal-leftovers-ui

## Review 1
Generated: 2026-12-07 20:28
Comparison: origin/main a94a54d3b4466560a49ac43498561cea743d6bca..4dd8a04c8db9b3f7d06564e5b4730e711fd5243c
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Frontend-only changes; no XSS sinks, secrets or injection surfaces. Backend validation remains the trust boundary. No findings.

#### 2. Correctness — PASS
Frontend calls match the backend contracts (7-day `start_date` window, `leftover`, partial `RecipeUpdate` PUT, abbreviation normalization). No findings.

#### 3. Simplicity & Conciseness — PASS
- minor: `_CreateRecipeModal.tsx` `handleSubmit` has near-duplicate success tails (close + `fetchRecipes`) in the edit and create branches.
- minor: `APIFunctions.tsx` `offerLeftoverLunch` computes the target-date key twice; the `allSettled` filter/forEach pair is slightly verbose.

#### 4. Test Coverage — PASS
- minor: no test for a rejected `getMealPlansDateBounded` lookup inside the leftover offer (only a rejected `createMealPlan` is covered); a regression removing the inner catch would skip the refetch and close.

#### 5. Completeness & Cleanup — PASS
- minor: source comments cite plan-internal IDs (`(U16)`, `(DD-1)`, `(DD-3)`, `(DD-9)`) that mean nothing without the plan file.

#### 6. Consistency & Style — PASS
- minor: `_MealPlannerStates.tsx` keeps the file's existing odd 5-space indent (matches neighbours; no action).

#### 7. Integration Risk — PASS
All callers of the widened `PanelSetters`, new `onEdit` props and retyped `updateRecipe` are updated. No schema, migration, dependency or env changes.

#### 8. Error Handling & Silent Failures — PASS
- minor: the per-POST leftover rejection log names neither the user id nor the target date (log-only by Pass 3 DD-1; only context is missing).

#### 9. Type Design — PASS
- minor: `MealPlanCell`'s `leftover` prop is optional with a default although the grid always passes it (acceptable).
- minor: `RecipeUpdate` comment-documented invariants are type- or backend-enforced (no change needed).

### To-Do: Required Changes

- [x] **Add a lookup-failure test for the leftover offer** — `frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/APIFunctions.test.tsx` — Add a Dinner-pick case where the first `getMealPlansDateBounded` call (the target-day lookup) rejects; assert the dinner `createMealPlan` ran, `console.error` was called with `'Error adding leftover lunch:'`, and the refetch and `closeAllPanels` still ran.
- [x] **Add user and date context to the leftover POST failure log** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` (`offerLeftoverLunch`, ~L109) — Map each rejected `allSettled` result back to its `toFill[index]` user and log the user id and target date with the reason.
- [ ] **Compute the leftover target date once** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` (`offerLeftoverLunch`) — Build `const target = dayjs(dinnerDate).add(LEFTOVER_LUNCH_DAYS_AFTER_DINNER, 'day')` once and reuse it for the key, the lookup and the prompt text.
- [ ] **Share the close-and-refetch tail in handleSubmit** — `frontend/components/MealPlanner/CreateRecipeModal/_CreateRecipeModal.tsx` — Branch only on the API call (update vs create) and run `setShowCreateRecipeModal(false)` + `await fetchRecipes()` once, keeping `onRecipeSaved` on the edit path and the pre-check on the create path.
- [ ] **Drop plan-internal IDs from source comments** — `_CreateRecipeModal.tsx`, `_MealPlanner.tsx`, `_MealPlannerStates.tsx`, `_RecipePanel.tsx` — Remove parenthetical `(U16)` / `(DD-n)` tags, keeping the explanatory text.
- [ ] **(Optional) Make MealPlanCell's `leftover` prop required** — `frontend/components/MealPlanner/MealPlanGrid/MealPlanCell.tsx` — Drop the `?`/default since the grid always passes it; update `MealPlanCell.test.tsx` calls that omit it.
