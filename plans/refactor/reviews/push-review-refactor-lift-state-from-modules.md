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

- [x] **Rename `selectMeal` to `boundSelectMeal` for naming consistency** — `frontend/components/MealPlanner/_MealPlanner.tsx` — All other partial-application closures in this component use the `bound*` prefix; rename the inline `selectMeal` declaration and its usage in the `MealSelectionPanel` JSX prop.

- [x] **Export and reuse `PanelSetters` type** — `frontend/components/MealPlanner/_MealPlannerFunctions/UIFunctions.tsx`, `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — Export `PanelSetters` from `UIFunctions.tsx` and import it in `APIFunctions.tsx`. Define `HandleMealSelectArgs` as `FetchMealPlansSetters & PanelSetters & { selectedCell: ...; users: User[] }` so the panel-setter shape isn't duplicated.

- [x] **Merge split React imports** — `frontend/components/MealPlanner/_MealPlannerFunctions/UIFunctions.tsx` — Combine the two `react` import lines into a single `import { Dispatch, SetStateAction, useEffect, useRef } from 'react';`.

- [x] **Unify setter-type pattern between the two `APIFunctions.tsx` files** — `frontend/components/_M4IFunctions/APIFunctions.tsx`, `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — `_M4IFunctions/APIFunctions.tsx` uses a single `Setters` type with `Pick<...>` selections; `MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` uses dedicated per-function setter types. Pick one approach and apply it to both files.

- [ ] **(Optional, lower priority) Memoize or inline `boundXxx` wrappers** — `frontend/components/MealPlanner/_MealPlanner.tsx` — Seven inline `bound*` closures re-create on every render. For the wrappers passed to child components (`boundHandleCellClick`, `boundGetRecipeKindColor`), wrap with `useCallback` to avoid unnecessary child re-renders. Inline the single-use ones (`boundHandleChangeMeal`, `boundFetchMealPlans`, `boundFetchRecipes`) directly at their JSX call sites.

- [ ] **(Optional, deferred) Add first-pass frontend tests** — `frontend/` — No test infrastructure currently exists. The newly pure helpers (`getRecipeFromId`, `getMealPlan`, `getRecipeKindColorFromRecipe`) and the now-implemented `handleMealSelect` are good first candidates for Vitest. Not blocking, but worth scheduling.

## Review 2
Generated: 2026-05-08 19:48
Comparison: origin/main...HEAD (10 commits, 12 files; 7 fix commits applied since Review 1)
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
- **Minor** `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — `console.error('Error handling meal plan item:', error)` leaks raw error details to the browser console in production. Consider gating behind a dev-mode flag.
- **Minor** `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx` — Click-outside handler uses `document.getElementById` for `mealSelectionPanelHeader` / `recipePanel`. React refs would be more robust. (Pre-existing pattern, not introduced by refactor.)

#### 2. Correctness — PASS
All 5 prior major findings verified fixed. 3 minor issues remain:
- **Minor** `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — `if (user_id)` is a truthy check; `user_id === 0` would fall through to the "all users" branch instead of being treated as an explicit user. Use `if (user_id !== undefined)`.
- **Minor** `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx` — `panelSetters` captured by `useEffect` with empty deps; runtime-safe because setter identity is stable, but exhaustive-deps will warn.
- **Minor** `frontend/components/M4I.tsx` — `boundFetchUsers` / `boundFetchRecipeKinds` referenced inside the mount useEffect with empty deps; same stable-closure caveat.

#### 3. Simplicity & Conciseness — FAIL
- **Major** `frontend/components/MealPlanner/_MealPlanner.tsx` — `boundFetchMealPlans` declared but never used. Dead code.
- **Major** `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — `fetchUsers` export and `FetchUsersSetters` type are dead. Users are fetched at M4I level via `_M4IFunctions/APIFunctions.tsx`; MealPlanner receives `users` as a prop.
- **Minor** `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — Local `closeAll` closure duplicates `closeAllPanels` from `UIFunctions.tsx`.
- **Minor** `frontend/components/MealPlanner/_MealPlanner.tsx` — IIFE pattern `showMealSelectionPanel && (() => { ... })()` adds noise without benefit; could be inlined or extracted to a sub-component.

#### 4. Test Coverage — PASS
- **Minor** No test infrastructure (deferred per user). `handleMealSelect`, `getRecipeFromId`, `getMealPlan`, `getRecipeKindColorFromRecipe` are good first candidates when added.

#### 5. Completeness & Cleanup — PASS
No findings. Console.log gone, no-op setters gone, no commented-out blocks.

#### 6. Consistency & Style — PASS
- **Minor** `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — `import { PanelSetters } from "./UIFunctions"` omits the `.tsx` extension while sibling files in the consuming code use explicit `.tsx`.
- **Minor** `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx` — Sibling `./APIFunctions` / `./UIFunctions` imports also omit `.tsx` (pre-existing).

#### 7. Integration Risk — PASS
M4IStates.tsx deletion is fully clean. Utils still gets fetchUsers/fetchRecipeKinds. No stale callers.
- **Minor** `frontend/components/MealPlanner/_MealPlanner.tsx` — `closeAllPanels` imported but never called after the refactor.
- **Minor** Same `boundFetchMealPlans` dead variable as Simplicity flagged.

### To-Do: Required Changes

- [x] **Remove dead `boundFetchMealPlans` declaration** — `frontend/components/MealPlanner/_MealPlanner.tsx` — `const boundFetchMealPlans = () => fetchMealPlans({ setMealPlans, dateWeekStartsWith, ...baseSetters });` (near line 55) is never used. `fetchMealPlans` is now called inside `applyHooks` (via `useEffectFunctions.tsx`) and inside `handleMealSelect` (via `APIFunctions.tsx`), both with their own arg construction. Delete the line.

- [x] **Remove dead `fetchUsers` export and `FetchUsersSetters` type from MealPlanner's APIFunctions** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — Users are fetched at the M4I level (via `_M4IFunctions/APIFunctions.tsx:fetchUsers`) and passed down as a prop. The MealPlanner-scoped `fetchUsers` and its `FetchUsersSetters` type are not called anywhere. Delete both the function and the type alias. Also remove any now-unused `User` and `usersAPI` imports.

- [x] **Remove dead `closeAllPanels` import** — `frontend/components/MealPlanner/_MealPlanner.tsx` — The `closeAllPanels` import on line 10 (from `./_MealPlannerFunctions/UIFunctions.tsx`) is unused after the refactor. All panel-closing is now handled inside `handleMealSelect` (via its local `closeAll`) and `applyHooks` (which imports `closeAllPanels` itself). Remove `closeAllPanels` from the destructured import.

- [x] **Replace local `closeAll` in `handleMealSelect` with `closeAllPanels`** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — The local `closeAll` closure in `handleMealSelect` duplicates the existing `closeAllPanels({ ...panelSetters })` helper from `./UIFunctions.tsx`. Import `closeAllPanels` and call it with the destructured panel setters; delete the local closure.

- [x] **Fix `user_id` truthy check edge case** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — Change `if (user_id)` (and corresponding `else`) in `handleMealSelect` to `if (user_id !== undefined)`. As written, `user_id === 0` would silently fall through to the "all users" branch. Unlikely under typical auto-increment PKs but a correctness gap.

- [x] **Inline IIFE for `showMealSelectionPanel` block** — `frontend/components/MealPlanner/_MealPlanner.tsx` — The `showMealSelectionPanel && (() => { ... })()` pattern around `MealSelectionPanel` exists only to declare two const locals (`numDayOfWeek` and `mealOfDay`). Either compute these inline at the JSX prop, hoist them above the return, or extract a small sub-component. Pick the cleanest of those that maintains readability — inline at JSX is probably simplest.

- [x] **(Optional, minor) Use `.tsx` extension consistently in sibling imports** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx`, `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx` — Some sibling imports omit `.tsx` while consuming files use it. Pick one style. The codebase trends toward explicit `.tsx`; add it where missing.

- [ ] **(Optional, deferred) `console.error` exposure in production** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — Consider gating raw error logging behind a dev-mode flag. Pre-existing pattern across the file; address later when adding a logging utility.

## Review 3
Generated: 2026-05-08 21:05
Comparison: origin/main...HEAD (17 commits, 12 files; Review 2's 7 fixes applied)
Verdict: **BLOCKED** (1 FAIL — see Simplicity)

### Results by Reviewer

#### 1. Safety & Security — PASS
- **Minor** `useEffectFunctions.tsx` click-outside handler uses `document.getElementById` — DOM-ID collision risk if XSS lands elsewhere.
- **Minor** `handleMealSelect` does unbounded `Promise.all` over users — low risk for a personal app.

#### 2. Correctness — PASS
All 7 Review 2 fixes verified correct. 3 minor:
- `handleMealSelect` catch calls `console.error` but never `setError`. No UI feedback on failure.
- Init `useEffect` captures `dateWeekStartsWith` with empty deps. Latent for future week navigation.
- `Promise.all([])` resolves silently when `users.length === 0` — closes panels without creating anything.

#### 3. Simplicity & Conciseness — FAIL
- **Major** `M4I.tsx` — `loading` and `error` state declared but never read. Only the setters flow into fetch helpers. (Equivalent state existed on `main` in module-scope `M4IStates.tsx`; the move into the component made it visible.)
- **Major** `_MealPlanner.tsx` — Same dead `loading`/`error` destructuring from `MealPlannerStates()`. **Pre-existing on `main`** — not introduced by this refactor.
- **Minor** Duplicate `BaseSetters` type in both APIFunctions.tsx files.
- **Minor** `handleMealSelect` destructures three panel setters then re-bundles to pass to `closeAllPanels`.
- **Minor** `applyHooks` same destroy-and-rebuild.

#### 4. Test Coverage — PASS
- **Minor x3** No test infrastructure (deferred).

#### 5. Completeness & Cleanup — PASS
- **Minor** `console.error` deferred per Review 2.

#### 6. Consistency & Style — PASS
- **Minor x4** Cross-package imports omit `.ts` extension; sibling imports use `.tsx`. Inconsistent within same files.
- **Minor** `recipe == null` loose equality in `DataFunctions.tsx:21` (pre-existing).
- **Minor** Missing semicolons in `M4I.tsx:106,115` (pre-existing).

#### 7. Integration Risk — PASS
No findings.

### To-Do: Required Changes

- [x] **Resolve dead `loading`/`error` state in `M4I.tsx` and `_MealPlanner.tsx`** — Pick one approach: (a) Drop the value names from the destructure (`const [, setLoading] = useState(true)`) — minimal; (b) Wire up loading/error UI; (c) Remove the state entirely, making `setLoading`/`setError` optional in `BaseSetters`. Note: `_MealPlanner.tsx` instance is pre-existing on `main`. **Applied option (c)**: removed dead state from `M4I.tsx`, `_MealPlanner.tsx`, and `_MealPlannerStates.tsx`; made `setLoading`/`setError` optional in both `BaseSetters` types and in `ApplyHooksProps`; fetch helpers now use optional-call (`setLoading?.(false)`).

- [x] **(N/A after dead-state cleanup) Call `setError` in `handleMealSelect` catch block** — Resolved by Review 3 item 1's choice (c): `error` state was removed entirely, so this is moot. Re-add if loading/error UI is ever wired up.

- [ ] **(Minor) Add `dateWeekStartsWith` dep to fetch-meal-plans `useEffect`** — `useEffectFunctions.tsx`. Latent.

- [ ] **(Minor) Extract shared `BaseSetters` type** — Create `frontend/types/SetterTypes.ts`, import in both APIFunctions.tsx files.

- [ ] **(Minor) Reduce `panelSetters` destroy-and-rebuild** — `HandleMealSelectArgs` and `ApplyHooksProps`.

- [ ] **(Minor) Add `.ts` extensions to cross-package imports** — `MealPlannerFunctions/{UIFunctions,DataFunctions,useEffectFunctions}.tsx`, `_M4IFunctions/APIFunctions.tsx`.

- [ ] **(Pre-existing, defer) `recipe == null` loose equality** — `DataFunctions.tsx:21`.

- [ ] **(Pre-existing, defer) Missing semicolons** — `M4I.tsx:106,115`.

- [ ] **(Deferred) DOM-ID-based outside-click detection** — Larger refactor.

- [ ] **(Deferred) Empty users array silent close** — Add guard once empty-state UI exists.

## Review 4
Generated: 2026-05-08 21:18
Comparison: origin/main...HEAD (19 commits, 13 files; Review 3's FAIL fixed in `e7d3fe2`)
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
- **Minor** Pre-existing: `frontend/apiServiceClasses/baseAPI.ts` hardcodes `http://localhost:8000`. Drive from env var for production.

#### 2. Correctness — PASS
- **Minor** Fetch helpers call `setLoading?.(false)` in `finally` but never `setLoading?.(true)` at the start. If a future caller passes `setLoading`, the loading indicator will only turn off, never on.
- **Minor** `applyHooks` is a plain function (not `use*` prefix) calling `useEffect` — works but violates React's Rules-of-Hooks naming convention. Pre-existing pattern, expanded by this refactor.
- **Minor** Stale-closure exhaustive-deps lint patterns in `useEffectFunctions.tsx` and `M4I.tsx` — functionally safe (stable setter identity) but will warn.

#### 3. Simplicity — PASS
- **Minor** `ApplyHooksProps` has dead optional `setLoading?`/`setError?` fields that no caller passes. Forward-compat illusion.
- **Minor** `handleMealSelect` destructures the three panel setters then re-packs them into `panelSetters` to pass to `closeAllPanels`. Round-trip noise.
- **Minor** Unnecessary `async`/`await` inside the `users.map(...)` callback passed to `Promise.all` — the inner await creates a redundant microtask per user.

#### 4. Test Coverage — PASS
- **Minor x2** Deferred test infrastructure.

#### 5. Completeness — PASS
No findings.

#### 6. Consistency — PASS
- **Minor x3** Import-style inconsistencies in `useEffectFunctions.tsx` and `DataFunctions.tsx` (blank-line grouping, omitted `.tsx`/`.ts`).

#### 7. Integration Risk — PASS
- **Minor** Pre-existing: `frontend/components/MealPlanner/MealPlanGrid/_MealPlanGrid.tsx:38` has unused local `loading`/`error` state — same dead-state pattern, but pre-existing outside this branch's scope.

### To-Do: Required Changes

- [ ] **Add `setLoading?.(true)` at the start of each fetch helper** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx`, `frontend/components/_M4IFunctions/APIFunctions.tsx` — Helpers only flip the loading state off in `finally`. Add the matching `setLoading?.(true)` before the try block so the optional setter is actually useful when callers eventually pass one.

- [ ] **Rename `applyHooks` to `useMealPlannerEffects`** — `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx`, `frontend/components/MealPlanner/_MealPlanner.tsx` — Conform to React Rules-of-Hooks `use*` naming so lint doesn't error. Update the call site.

- [ ] **Drop unused `setLoading?`/`setError?` from `ApplyHooksProps`** — `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx` — Optional fields nothing passes; remove until a caller actually needs them.

- [ ] **Reduce `panelSetters` destroy-and-rebuild in `handleMealSelect`** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — Destructure once and either pass the grouped object or inline the `closeAllPanels` call with the destructured names.

- [ ] **Remove redundant `async`/`await` inside `users.map(...)`** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — `Promise.all` already awaits each returned promise; the inner `await` adds a microtask per user with no benefit.

- [ ] **Stable-closure exhaustive-deps cleanup** — `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx`, `frontend/components/M4I.tsx` — Either inline the fetch calls inside each `useEffect`, list the bound helpers in deps, or add an explicit eslint-disable comment with rationale.

- [ ] **Import-style cleanup in `DataFunctions.tsx` and `useEffectFunctions.tsx`** — Add `.ts`/`.tsx` extensions to remaining bare-path imports; harmonize blank-line grouping with sibling files.

- [ ] **(Pre-existing, defer) Dead `loading`/`error` state in MealPlanGrid** — `frontend/components/MealPlanner/MealPlanGrid/_MealPlanGrid.tsx:38` — Same dead-state pattern as fixed in this branch, but pre-existing outside scope.

- [ ] **(Pre-existing, defer) Drive `API_BASE_URL` from env** — `frontend/apiServiceClasses/baseAPI.ts` — Hardcoded `http://localhost:8000`. Plumb via `import.meta.env.VITE_API_BASE_URL` for production.
