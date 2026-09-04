# Push Review: chore/ts-import-alias-reconciliation

## Review 1
Generated: 2026-09-03 21:17
Comparison: origin/main...HEAD (8 commits)
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
Mechanical TS import-alias reconciliation (relative imports → `@/` alias) plus minor React hook/type fixes and frontend dependency cleanup. No backend changes, no DOM injection sinks, no secrets, no destructive operations, no new untrusted-input handling.

#### 2. Correctness — PASS
All reviewed `useEffect` dependency arrays, refs, and closures are correct — no stale closures, missing deps, or edit-reverting races. The spinner `finally` blocks, the week-change meal-plan refetch, and the `InstanceRow` mount-skip re-sync are each individually sound.

#### 3. Simplicity & Conciseness — PASS (2 minor)
- The submit-spinner markup (`disabled={loading}`, the `disabled:opacity-60 disabled:cursor-not-allowed` className, the `{loading && <CircularProgress size={16} color="inherit" />}` line) plus the identical `finally { setLoading(false) }` fix **and its verbatim copy-pasted comment** is duplicated across four modals: `_CreateRecipeModal.tsx`, `Pantry/CreatePantryItemModal/_CreatePantryItemModal.tsx`, `Utils/CreateRecipeKindModal.tsx`, `Utils/CreateUserModal.tsx`.
- `panelSetters` in `useEffectFunctions.tsx:34` is wrapped in `useMemo` solely to stabilise a dependency, but React already guarantees `useState` setter identity — the `useMemo` and its import are unnecessary indirection.

#### 4. Test Coverage — FAIL
The "Wire up the submit spinners" commit changes real behaviour in all four create modals, untested:
1. `setLoading(false)` moved into a `finally` — previously a failed create left the submit button permanently spinning and disabled, unrecoverable short of a page reload.
2. Cancel/X buttons gained `type="button"` (8 additions across the diff) — previously, being unlabelled inside a `<form>`, they defaulted to `type="submit"`, so clicking Cancel could submit the form and create a spurious record instead of closing the modal.

Three of the four components have no test file at all. The fourth, `CreatePantryItemModal.test.tsx`, only asserts unit-vocabulary dropdown rendering — it never submits, never triggers an API rejection, never clicks Cancel.

Minor: `updateLastStocked` in `_CreatePantryItemModal.tsx:155` gained a `if (!e) return` null guard against the MUI DatePicker firing `onChange(null)` on field clear; nothing exercises clearing the date.

The two behavioural changes flagged as highest-risk going in (week-change refetch, `InstanceRow` re-sync) *are* both well covered by new/existing tests.

#### 5. Completeness & Cleanup — PASS (1 minor)
Deleted `frontend/tsconfig.json` and `shared/tsconfig.json` have no remaining live references in build config, `package.json`, eslint, or CI. No new debug code, TODOs, or stubs; new comments are accurate against their code.
- `frontend/components/shared/ColorPicker.tsx:71` — the diff deletes the `myCustomColors` const but leaves the commented-out prop `// colors={myCustomColors}` referencing a name that no longer exists in the file.

#### 6. Consistency & Style — PASS
Alias adoption is complete and consistent: zero remaining relative `../` imports under `frontend/` (verified by repo-wide grep on the post-diff tree), the `apiServiceClasses` → `api` rename is applied everywhere including `vi.mock()` specifiers, explicit `.ts`/`.tsx` import extensions fully removed, and the `@/` alias in `shared/tsconfig.app.json` (`baseUrl: '..'`, `@/*` → `frontend/*`) matches `vite.config.ts`'s `resolve.alias` (`@` → `/frontend`), each cross-referencing the other in a comment.

#### 7. Integration Risk — PASS
Pure frontend refactor; no backend or DB changes, so no `create_all` / migration concern. `tsc -b`, the Vite build, and Vitest all resolve `@/*` → `frontend/*` through the same two files (Vitest inherits `vite.config.ts` — there is no separate `vitest.config.ts`). No stale references to the deleted configs, `apiServiceClasses/`, or the dead `@shared/*` alias anywhere. `package.json` and `package-lock.json` agree exactly on react/react-dom `^19.2.8`, `@types/react` `^19.2.18`, `@types/react-dom` `^19.2.7`, peer deps satisfied, with now-unused transitive deps cleanly pruned after `react-loader-spinner`'s removal.

#### 8. Error Handling & Silent Failures — FAIL
`useEffectFunctions.tsx:71` — the new week-change refetch calls `fetchMealPlans({ setMealPlans, dateWeekStartsWith })`, omitting the `setError`/`setLoading` that `fetchMealPlans` (`APIFunctions.tsx:35`) accepts. That function surfaces failures only via `setError?.(...)` — a no-op when undefined — plus `console.error`. `_MealPlanner.tsx` and `_MealPlanGrid.tsx` carry no error/loading state at all (this diff removes the last vestige of it from `_MealPlanGrid.tsx` as dead code).

Before this diff a failed *mount* fetch left the grid empty. After it, paging to a new week and hitting a failed fetch silently leaves the **previous week's** meal plans on screen while the header says a different week is selected — stale data that looks valid for the wrong week, which is worse than an empty state.

Everything else in the diff is well handled: the new `finally { setLoading(false) }` blocks correctly fix the stuck-spinner bug without disturbing existing catch handling, and the `InstanceRow` re-sync fix is a genuine correctness improvement.

#### 9. Type Design — PASS
All type changes are mechanical: import-alias rewrites, empty-interface → type alias, one legitimately-missing `GroceryItem` export added, and typed props replacing implicit `any`. No new invariant gaps, and critically — no `any`, `as unknown as`, or `@ts-ignore` used to paper over the 78 cleared implicit-any errors, and no new non-null assertions.

### To-Do: Required Changes

- [x] **Surface meal-plan fetch failures instead of showing stale week data** — `frontend/components/MealPlanner/_MealPlannerStates.tsx`, `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx`, `frontend/components/MealPlanner/_MealPlanGrid.tsx` — Add an `error`/`setError` pair (and ideally `loading`/`setLoading`) to `MealPlannerStates()`, thread it through `useApplyHooks` into the `fetchMealPlans({ setMealPlans, dateWeekStartsWith })` call at `useEffectFunctions.tsx:71`, and render an error indicator in the grid mirroring the existing pattern in `_Pantry.tsx` (`if (error) return <p>Error: {error}</p>`) or `CanonicalView.tsx` (`<p role="alert">{error}</p>`). Without this, a failed refetch after paging the week leaves the prior week's plans displayed as if current.
- [x] **Add regression tests for the submit-spinner `finally` fix** — `frontend/components/MealPlanner/CreateRecipeModal/__tests__/`, `frontend/components/Utils/__tests__/`, `frontend/components/Pantry/CreatePantryItemModal/__tests__/CreatePantryItemModal.test.tsx` — For each of the four create modals, mock the create API to reject, submit the form, and assert the submit button re-enables and the `CircularProgress` clears, rather than staying stuck spinning. Three of the four modals have no test file yet and need one created.
- [x] **Add regression tests for the Cancel/X `type="button"` fix** — same four test locations — Click the Cancel and X buttons and assert the create API was never called, guarding against the buttons reverting to their implicit `type="submit"` inside the `<form>` and creating spurious records.
- [x] **Remove the stale `myCustomColors` comment** — `frontend/components/shared/ColorPicker.tsx:71` — Delete the commented-out `// colors={myCustomColors}` prop on `CirclePicker`; the const it names was removed in this diff. (Or restore both together if wiring up custom colours was the actual intent.)
- [x] **Extract the duplicated submit-button spinner into a shared component** — `frontend/components/MealPlanner/CreateRecipeModal/_CreateRecipeModal.tsx`, `frontend/components/Pantry/CreatePantryItemModal/_CreatePantryItemModal.tsx`, `frontend/components/Utils/CreateRecipeKindModal.tsx`, `frontend/components/Utils/CreateUserModal.tsx` — Create a `SubmitButton`/`LoadingButton` in `frontend/components/shared/` (or a `useSubmitLoading` hook wrapping the try/finally) so the spinner markup, the `finally { setLoading(false) }` fix, and its explanatory comment live in one place instead of four verbatim copies.
- [x] **Drop the unnecessary `panelSetters` `useMemo`** — `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx:34` — React guarantees `useState` setter identity is stable, so list `setShowMealSelectionPanel`, `setShowRecipePanel`, `setShowCreateRecipeModal` directly in each effect's dependency array and build the object literal inline, removing the `useMemo` and its import.
- [x] **Add a test for clearing the "Last Stocked" date** — `frontend/components/Pantry/CreatePantryItemModal/__tests__/CreatePantryItemModal.test.tsx` — Clear the date field so the MUI DatePicker fires `onChange(null)`, and assert the form does not crash, covering the new `if (!e) return` guard in `updateLastStocked` (`_CreatePantryItemModal.tsx:155`).

### Deferred (raised during implementation, not currently reachable)

- **No request-sequencing guard on `fetchMealPlans`** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — Unlike `_Pantry.tsx`'s `fetchSeqRef`, nothing discards an out-of-order response, so a slow earlier fetch could resolve last and apply the wrong week's plans. Not reachable today: `dateWeekStartsWith` has no UI to change it yet (`// TODO: setDateWeekStartsWith from toggle left-right week selector` in `_MealPlannerStates.tsx`), and the initial-load path now renders "Loading meal plans..." rather than clickable cells, closing the mount-fetch-vs-`handleMealSelect` interleaving. **Add the guard when the week selector lands** — rapid week paging makes it reachable.

## Review 2
Generated: 2026-09-04 01:05
Comparison: origin/main...HEAD (9 commits)
Verdict: **BLOCKED**

All seven Review 1 items were confirmed closed by their respective reviewers. One new major surfaced from the Review 1 fix itself.

### Results by Reviewer

#### 1. Safety & Security — PASS
The new `err.message` rendering in `_MealPlanGrid.tsx` is plain JSX text interpolation (React-escaped) of an already-user-facing `APIError` message, matching `CanonicalView.tsx`. No XSS, no internals leaked beyond what the backend already returns as `detail`.

#### 2. Correctness — FAIL
- **[major]** `_MealPlanner.tsx:69` — `boundSelectMeal` now spreads `mealPlanFetchSetters` (including `setLoading: setMealPlansLoading`) into `handleMealSelect`, whose post-create `fetchMealPlans` call unconditionally sets loading. `_MealPlanGrid.tsx` swaps all 21 cells for the loading placeholder whenever `mealPlansLoading` is true, and `MealSelectionPanel` covers only the right quarter of the screen (`fixed inset-y-0 right-0 w-1/4`), so **every meal assignment now visibly blanks the grid** until the refetch settles. Before this diff the select path passed only `{ setMealPlans, dateWeekStartsWith }` and the grid stayed put. Untested: no test exercises `handleMealSelect`'s effect on the grid state.
- [minor] `APIFunctions.tsx:39` — `fetchMealPlans` clears the error only on success, never at the start of an attempt. Clicking Retry sets loading but leaves the stale error message on screen (the error branch wins the ternary), with Retry still clickable — no visual cue a retry is in flight, and nothing stops a double-fire.

#### 3. Simplicity & Conciseness — PASS
`SubmitButton.tsx` (24 lines, no speculative props) removes real duplication; `panelSetters` memo fully removed; `mealPlanFetchSetters` and `getCloseButton` each dedupe a group used at 2+ sites.

#### 4. Test Coverage — PASS (1 minor)
Every Review 1 gap is closed with tests that would genuinely fail if the fixes were reverted (spinner `finally`, Cancel/X `type="button"`, date-clear guard, meal-plan error/loading path).
- [minor] `_MealPlanner.tsx:33` — the loading/error plumbing is verified piecewise but nothing renders `_MealPlanner.tsx` end to end. A wrong key in the spread would be a type error, not a silent pass, so the residual risk is small.

#### 5. Completeness & Cleanup — PASS
No debug code, commented-out code, or new TODOs. All stale comments from Review 1 cleaned up. The committed `push-review-*.md` matches how other `plans/**/reviews/` files are tracked. Deleted tsconfigs leave no dangling references.

#### 6. Consistency & Style — PASS (2 minor)
Alias reconciliation complete; `shared/tsconfig.app.json` paths and `vite.config.ts` alias agree exactly.
- [minor] `_MealPlanGrid.tsx:69` — the `daysOfWeek.map(...)` block was wrapped in the ternary but not re-indented one level.
- [minor] `_CreatePantryItemModal.tsx:12` — `SubmitButton` import placed last; the other three modals place it right after `@/types/MealPlanTypes`.

#### 7. Integration Risk — PASS
No backend/DB changes. `MealPlanGrid`'s and `useApplyHooks`'s new required props have exactly one caller each, both updated. `@/*` verified identical across `tsc -b`, `vite build`, and Vitest (reviewer ran both directly: 0 errors, build succeeded). `frontend/test-utils/` is inside tsconfig `include`. `package.json`/lock agree on all React bumps.

#### 8. Error Handling & Silent Failures — PASS (1 minor)
The Review 1 silent failure is genuinely closed: loading on every call, error cleared on success, `role="alert"` message names what failed plus the reason, Retry works.
- [minor] `_MealPlanGrid.tsx:56` — same retry-in-flight cosmetic gap as Correctness's minor: error outranks loading in the ternary, so a retry shows the old error until it settles.

#### 9. Type Design — PASS (2 minor)
No `any`, unsafe casts, or `@ts-ignore` introduced.
- [minor] `_MealPlanGrid.tsx:56` — `mealPlansLoading: boolean` + `mealPlansError: string | null` can coexist (loading with a stale error); the grid resolves it deterministically but the combination is untested.
- [minor] `APIFunctions.tsx:13` — `FetchMealPlansSetters` inherits optional `setLoading?`/`setError?` from `BaseSetters`, so the compiler doesn't enforce that meal-plan callers supply them. (Note: the fix for the Correctness major deliberately omits `setLoading` on the select path, so this should stay optional; declined.)

### To-Do: Required Changes

- [x] **Stop meal selection from blanking the grid** — `frontend/components/MealPlanner/_MealPlanner.tsx` — In `boundSelectMeal`, pass `setError: setMealPlansError` but **not** `setLoading` to `handleMealSelect`, so the post-create refetch keeps the cells visible while still surfacing a failed refetch through the error+Retry view. Keep `mealPlanFetchSetters` (with `setLoading`) for the week-change effect and Retry, where replacing the cells is the point. Add a test asserting that after a meal is selected, `setMealPlansLoading` is never called with `true`.
- [x] **Show the loading state during a retry** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — In `fetchMealPlans`, call `setError?.(null)` alongside the existing `setLoading?.(true)` at the top, so a retry-in-flight renders "Loading meal plans..." instead of the stale error and Retry can't be double-fired. Extend `APIFunctions.test.tsx` to assert `setError` is called with `null` before the request resolves.
- [x] **Re-indent the wrapped row-rendering block** — `frontend/components/MealPlanner/MealPlanGrid/_MealPlanGrid.tsx:69` — Indent the `daysOfWeek.map((dayOfWeek, dayIndex) => ( ... ))` block one level deeper to match its new nesting inside the ternary's third branch.
- [x] **Move the `SubmitButton` import** — `frontend/components/Pantry/CreatePantryItemModal/_CreatePantryItemModal.tsx:12` — Place it immediately after the `@/types/MealPlanTypes` import, matching the other three modals.
- [x] **Add a `_MealPlanner` integration test for the error path** *(optional)* — `frontend/components/MealPlanner/__tests__/MealPlanner.test.tsx` — Render `_MealPlanner.tsx` with `fetchMealPlans` mocked to reject and assert the `role="alert"` + Retry UI appears, confirming the `mealPlanFetchSetters` wiring end to end.
