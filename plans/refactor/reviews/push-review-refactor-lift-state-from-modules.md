# Push Review: refactor/lift-state-from-modules

## Review 1
Generated: 2026-05-08 19:24
Comparison: origin/main...HEAD (3 commits, 11 files)
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
No security vulnerabilities; pure structural reorganization with no new attack surface.

#### 2. Correctness — FAIL
- **Major** `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx:80` — `handleMealSelect` calls `fetchMealPlans` and `closeAll` inside each `Promise.all` map iteration. With N users, N concurrent refetches fire, each racing on `setMealPlans`, then N close-all cycles. Only one refetch is needed after all creates complete.
- **Major** `frontend/components/MealPlanner/_MealPlanner.tsx:45` — `applyHooks` receives `setUsers: () => {}` and `setRecipeKinds: () => {}` as no-ops. The on-load `useEffect` in `useEffectFunctions.tsx` fetches users/recipeKinds into those no-ops, so the data is silently discarded. `Meals4IRL` owns users/recipeKinds state but has no `useEffect` to populate them. Consequence: on a fresh meals-tab load, `users` is `[]`, and `handleMealSelect` will silently create zero meal plans (the `users.map(...)` iterates an empty array). Users only get populated if you visit the Utils tab first.
- **Minor** `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx:43` — `panelSetters` is built each render but the `useEffect` deps are `[]`. Works because `useState` setter identity is stable, but ESLint exhaustive-deps will complain.
- **Minor** `frontend/components/MealPlanner/_MealPlanner.tsx:76` — `selectedCell?.date.getDay()` assumes `date` is a `Date`. If the API returns it as a string, `.getDay()` is `undefined`. `getMealPlan` defensively wraps with `new Date(...)`; this call site does not.

#### 3. Simplicity & Conciseness — FAIL
- **Major** `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx:15` — `applyHooks` owns the initial-load `useEffect` for state it doesn't own (users, recipeKinds), forcing callers to supply setters they don't manage. The no-op stub workaround is a code smell pointing at this architectural mismatch. The init effect for users/recipeKinds belongs in `M4I.tsx`.
- **Minor** `frontend/components/MealPlanner/_MealPlanner.tsx:53` — Seven `boundXxx` closures defined inline; could be inlined into JSX or wrapped with `useCallback` where stability matters. Lower priority.
- **Minor** `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx:18` — `HandleMealSelectArgs` re-lists the three panel setters instead of composing with `PanelSetters` from `UIFunctions.tsx`. Duplicate type that must be kept in sync.
- **Minor** `frontend/components/MealPlanner/_MealPlannerFunctions/UIFunctions.tsx:1` — `react` imported on two separate lines; merge into one.

#### 4. Test Coverage — PASS
- **Minor** No frontend test infrastructure exists (no Vitest/Jest setup, no `*.test.*` / `*.spec.*` files). New `handleMealSelect` and the now-pure `DataFunctions` helpers are good first-test candidates but not blocking.

#### 5. Completeness & Cleanup — FAIL
- **Major** `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx:79` — Stray debug log: `console.log("Assigning recipe: ", recipe_id, " to ", selectedCell.mealOfDay, " for ", selectedCell.date);` fires on every meal selection.
- **Major** `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx:84` — `user_id` branch missing. The function guards `if (!user_id)` and does nothing when `user_id` is provided. The old TODO comment was removed but the path was not implemented — silent no-op.
- **Minor** `frontend/components/MealPlanner/_MealPlanner.tsx:45` — Undocumented `setUsers: () => {}` / `setRecipeKinds: () => {}` no-ops. Reader can't tell whether it's a deliberate shim or an incomplete stitch.

#### 6. Consistency & Style — PASS
- **Minor** `frontend/components/MealPlanner/_MealPlanner.tsx:79` — `selectMeal` closure breaks the `bound*` naming used for all other partial-application wrappers in the file. Rename to `boundSelectMeal`.
- **Minor** Same `UIFunctions.tsx:1` split-imports finding as Simplicity.
- **Minor** Same `APIFunctions.tsx:18` duplicate-`PanelSetters` finding as Simplicity.
- **Minor** `frontend/components/_M4IFunctions/APIFunctions.tsx:5` — Mixes a `Setters` + `Pick<...>` pattern, where the sibling `MealPlannerFunctions/APIFunctions.tsx` uses dedicated per-function types. Pick one style across both files.

#### 7. Integration Risk — PASS
All importers of changed modules and `M4IStates.tsx` (deleted) are updated; no stale call sites.
- **Minor** `frontend/components/MealPlanner/_MealPlanner.tsx:14` — `MealPlannerProps` declares `fetchUsers`/`fetchRecipeKinds` but the component never invokes them. Either call them in a `useEffect` or remove from the prop type.
- **Minor** `package-lock.json` rollup bump 4.40.1 → 4.60.1 with `dev: true` removed on optional native packages — npm lockfile normalization. No action.

### To-Do: Required Changes

- [x] **Fix `handleMealSelect`: drop redundant fetches, remove debug log, address `user_id` branch** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — (a) Move `fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith })` and `closeAll()` *outside* the `Promise.all(users.map(...))` so they fire once after all creates resolve. (b) Remove the `console.log("Assigning recipe: ...")` line. (c) Implement the `user_id` branch (single `mealPlanAPI.createMealPlan` with that user, then the same refetch + close), or replace with an explicit `// TODO` so the gap is visible instead of a silent no-op.

- [x] **Move initial users/recipeKinds fetch from `applyHooks` to `Meals4IRL`** — `frontend/components/M4I.tsx`, `frontend/components/MealPlanner/_MealPlanner.tsx`, `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx` — Currently `applyHooks` calls `fetchUsers` and `fetchRecipeKinds` with no-op setters, so users stays `[]` on the meals tab until Utils is visited. (a) In `M4I.tsx`, add a `useEffect(() => { boundFetchUsers(); boundFetchRecipeKinds(); }, [])` on mount. (b) In `useEffectFunctions.tsx`, remove the `fetchUsers` and `fetchRecipeKinds` calls from the init `useEffect` and remove `setUsers`/`setRecipeKinds` from `ApplyHooksProps`. (c) In `_MealPlanner.tsx`, remove the `setUsers: () => {}` and `setRecipeKinds: () => {}` no-ops from the `applyHooks` call. (d) Either remove the `fetchUsers`/`fetchRecipeKinds` props from `MealPlannerProps` (they're now unused) or wire them up inside `MealPlanner`.

- [x] **Defensively coerce `selectedCell.date` to a Date for `getDay()`** — `frontend/components/MealPlanner/_MealPlanner.tsx` — Replace `selectedCell?.date.getDay() ?? 0` (in the `MealSelectionPanel` block) with `selectedCell ? new Date(selectedCell.date).getDay() : 0`, matching the defensive wrap already used in `DataFunctions.tsx:getMealPlan`.

- [ ] **Rename `selectMeal` to `boundSelectMeal` for naming consistency** — `frontend/components/MealPlanner/_MealPlanner.tsx` — All other partial-application closures in this component use the `bound*` prefix; rename the inline `selectMeal` declaration and its usage in the `MealSelectionPanel` JSX prop.

- [ ] **Export and reuse `PanelSetters` type** — `frontend/components/MealPlanner/_MealPlannerFunctions/UIFunctions.tsx`, `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — Export `PanelSetters` from `UIFunctions.tsx` and import it in `APIFunctions.tsx`. Define `HandleMealSelectArgs` as `FetchMealPlansSetters & PanelSetters & { selectedCell: ...; users: User[] }` so the panel-setter shape isn't duplicated.

- [ ] **Merge split React imports** — `frontend/components/MealPlanner/_MealPlannerFunctions/UIFunctions.tsx` — Combine the two `react` import lines into a single `import { Dispatch, SetStateAction, useEffect, useRef } from 'react';`.

- [ ] **Unify setter-type pattern between the two `APIFunctions.tsx` files** — `frontend/components/_M4IFunctions/APIFunctions.tsx`, `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — `_M4IFunctions/APIFunctions.tsx` uses a single `Setters` type with `Pick<...>` selections; `MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` uses dedicated per-function setter types. Pick one approach and apply it to both files.

- [ ] **(Optional, lower priority) Memoize or inline `boundXxx` wrappers** — `frontend/components/MealPlanner/_MealPlanner.tsx` — Seven inline `bound*` closures re-create on every render. For the wrappers passed to child components (`boundHandleCellClick`, `boundGetRecipeKindColor`), wrap with `useCallback` to avoid unnecessary child re-renders. Inline the single-use ones (`boundHandleChangeMeal`, `boundFetchMealPlans`, `boundFetchRecipes`) directly at their JSX call sites.

- [ ] **(Optional, deferred) Add first-pass frontend tests** — `frontend/` — No test infrastructure currently exists. The newly pure helpers (`getRecipeFromId`, `getMealPlan`, `getRecipeKindColorFromRecipe`) and the now-implemented `handleMealSelect` are good first candidates for Vitest. Not blocking, but worth scheduling.
