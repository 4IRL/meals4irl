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

## Review 3
Generated: 2026-09-04 01:28
Comparison: origin/main...HEAD (10 commits)
Verdict: **BLOCKED**

All five Review 2 items confirmed closed. Correctness, which failed Review 2, now passes and verified `MealPlanner.test.tsx` would genuinely fail if `setLoading` were reintroduced on the select path. One major from Test Coverage, against a test from an earlier commit on this branch (`e4b03de`).

### Results by Reviewer

#### 1. Safety & Security — PASS
Error rendering in `_MealPlanGrid.tsx` is safe JSX text interpolation of an already-user-facing backend `detail` message.

#### 2. Correctness — PASS
Select-path `setLoading` fix verified correct and complete against `handleMealSelect`, `fetchMealPlans`, the grid render, and the new integration test. Week-change refetch, InstanceRow ref-guard, and all four modals' `finally` blocks are sound.

#### 3. Simplicity & Conciseness — PASS (2 minor)
- [minor] `_MealPlanner.tsx:49` — `mealPlanFetchSetters` and `boundSelectMeal`'s inline object repeat three of four fields by hand; derive one from the other so they can't drift.
- [minor] `CreateRecipeKindModal.tsx:75` — the `finally { setLoading(false) }` + one-line comment is still in four modals. Reviewer marked it optional given the try-bodies differ. Declined: already decided against a hook in Review 1.

#### 4. Test Coverage — FAIL
- **[major]** `ScanModal.test.tsx:231` — the test "re-syncs the stepper when the server stores a different quantity than was typed" is commented as guarding InstanceRow's mount-skip fix, but it only exercises `item.qty` genuinely changing (0.5 → 3), which the pre-fix code handled identically. The race the guard fixes — the mount effect landing after the user has typed — is not covered, and the reviewer concedes it can't be reproduced deterministically under `act()`. Resolution taken: reword the comment to say exactly what the test verifies and why the race itself isn't directly tested. The commit that added the test (`e4b03de`) already made this distinction in its message; the comment just didn't.
- [minor] `CreateRecipeModal.test.tsx:49` (and the recipe-kind / pantry suites) — only `CreateUserModal.test.tsx` asserts the button is disabled and the spinner visible *during* the request; the others only assert recovery, which would pass even if `loading` never went true.
- [minor] `MealPlanGrid.test.tsx:38` — no test locks that the error view wins over the loading placeholder when both flags are set.

#### 5. Completeness & Cleanup — PASS
No debug code, stale comments, or misplaced files.

#### 6. Consistency & Style — PASS (1 minor)
Both Review 2 style items confirmed fixed. `MealPlanner.test.tsx` matches sibling conventions.
- [minor] `MealPlanner.test.tsx:30` — `USERS` fixture lacks a type annotation, unlike `CREATED_MEAL_PLAN: MealPlan` beside it.

#### 7. Integration Risk — PASS
Reviewer ran `tsc -b` and `vite build` directly: 0 errors, build succeeded. All callers of the reshaped props updated; alias resolves identically across tsc, Vite, Vitest.

#### 8. Error Handling & Silent Failures — PASS (1 minor)
Post-create refetch failure reaches `setMealPlansError` regardless of `handleMealSelect`'s outer catch; retry now shows loading and a fresh failure still lands in `setError`.
- [minor] `_CreateRecipeModal.tsx:106` — each modal's `catch` reports only to `console.error`; a rejected create is invisible in the modal. Pre-existing behaviour, not introduced by this branch; deferred (see below).

#### 9. Type Design — PASS (2 minor)
The optional-`setLoading` trade-off is sound and tested.
- [minor] `APIFunctions.tsx:7` — `FetchMealPlansSetters` still permits omitting `setError` entirely; require it (keep `setLoading` optional) so the compiler enforces the invariant Review 1 hit.
- [minor] `CreatePantryItemModal.test.tsx:48` — `document.querySelector(...) as HTMLInputElement` casts a possibly-null element with no assertion, unlike `getUnitSelect` in the same file.

### To-Do: Required Changes

- [x] **Reword the InstanceRow re-sync test comment** — `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx:229` — State that it covers the *other side* of the mount-skip guard (a genuine server change still propagates), and that the race itself can't be reproduced under `act()`; its detector was the suite's own flake rate.
- [x] **Require `setError` on `FetchMealPlansSetters`** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx:13` — `Omit<BaseSetters, 'setError'> & { setError: Dispatch<...>; ... }`; drop the now-unneeded `?.` on the two `setError` calls in `fetchMealPlans`. Leave `FetchRecipesSetters` alone.
- [x] **Derive the loading variant from a shared setter base** — `frontend/components/MealPlanner/_MealPlanner.tsx:49` — `mealPlanFetchSetters = { setMealPlans, setError, dateWeekStartsWith }` and `mealPlanFetchWithLoading = { ...mealPlanFetchSetters, setLoading }`; Retry uses the latter, `boundSelectMeal` spreads the former.
- [x] **Add in-flight spinner assertions to the other three modal suites** — `CreateRecipeModal.test.tsx`, `CreateRecipeKindModal.test.tsx`, `CreatePantryItemModal.test.tsx` — hold the first API call open, assert disabled + `progressbar`, reject, assert recovery — same shape as `CreateUserModal.test.tsx`.
- [x] **Lock error-over-loading precedence** — `frontend/components/MealPlanner/MealPlanGrid/__tests__/MealPlanGrid.test.tsx` — render with both set; assert the alert renders and the loading text does not.
- [x] **Type the `USERS` fixture** — `frontend/components/MealPlanner/__tests__/MealPlanner.test.tsx:30` — `const USERS: User[]`.
- [x] **Assert before casting the pantry name input** — `frontend/components/Pantry/CreatePantryItemModal/__tests__/CreatePantryItemModal.test.tsx:48` — `querySelector<HTMLInputElement>` + `expect(...).not.toBeNull()` before use.

### Deferred

- **Surface create failures inside the modals** — all four create modals' `catch` blocks only `console.error`. Pre-existing behaviour on `main`, not introduced here; a form-level error state per modal is a UX change worth its own branch.
- **`useAsyncSubmit` hook for the four `finally` blocks** — declined in Review 1 (submit bodies differ too much); reviewer agreed it's optional.

## Review 4
Generated: 2026-09-04 01:37
Comparison: origin/main...HEAD (11 commits)
Verdict: **PUSHED WITH MINOR FINDINGS**

All seven Review 3 items confirmed closed. All nine reviewers PASS; five minors recorded below, none blocking.

### Results by Reviewer

#### 1. Safety & Security — PASS
#### 2. Correctness — PASS
Every caller of `fetchMealPlans` / `handleMealSelect` supplies the now-required `setError`.
#### 3. Simplicity & Conciseness — PASS
#### 4. Test Coverage — PASS (3 minor)
- [minor] `APIFunctions.tsx:26` — `fetchRecipes` gained the same start-of-attempt `setLoading?.(true)` / `setError?.(null)` reset as `fetchMealPlans` but has no direct unit test. Inert today: no production caller passes it either setter.
- [minor] `M4I.tsx:70`, `Utils/_Utils.tsx:65` — the exhaustive-deps cleanup made these mount effects depend on `useCallback`-memoised fetchers; neither file has a test guarding the memoisation.
- [minor] `test-utils/modalQueries.ts:7` — `getCloseButton()` finds the header X by `textContent === ''`, coupled to each modal having exactly one icon-only button.
#### 5. Completeness & Cleanup — PASS
#### 6. Consistency & Style — PASS
#### 7. Integration Risk — PASS
#### 8. Error Handling & Silent Failures — PASS
#### 9. Type Design — PASS (2 minor)
- [minor] `APIFunctions.tsx:13` — `Omit<BaseSetters, 'setError'> & {...}` is an indirect way to express a type that now shares only one field with `BaseSetters`.
- [minor] `_MealPlanGrid.tsx:16` — two-flag status is fine now that precedence is test-locked; revisit as a discriminated union only if more states appear. No action required.

### To-Do: Required Changes

- [x] **Unit-test `fetchRecipes` status reporting** — `frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/APIFunctions.test.tsx` — Mirror the `fetchMealPlans` block: `setLoading` called `[true], [false]` around success and failure, `setError` reset to `null` at the start of each attempt.
- [x] **Guard the memoised fetchers in `M4I` and `Utils`** — `frontend/components/__tests__/M4I.test.tsx`, `frontend/components/Utils/__tests__/Utils.test.tsx` — Assert `fetchUsers` / `fetchRecipeKinds` each fire exactly once across a couple of rerenders, same shape as `useApplyHooks.test.tsx`'s unchanged-rerender case.
- [x] **Give the modal close buttons an accessible name** — the four create modals' header `<X>` buttons, `frontend/test-utils/modalQueries.ts` — Add `aria-label="Close"` and switch `getCloseButton()` to `screen.getByRole('button', { name: 'Close' })`.
- [x] **Flatten `FetchMealPlansSetters` to a standalone type** *(optional)* — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx:13` — Drop the `Omit<BaseSetters, ...>` derivation and declare the four fields directly; leave `FetchRecipesSetters` on `BaseSetters`.

## Review 5
Generated: 2026-09-04 07:57
Comparison: origin/chore/ts-import-alias-reconciliation...HEAD (1 commit)
Verdict: **PUSHED WITH MINOR FINDINGS**

All four Review 4 items confirmed closed. All eight reviewers PASS (Type Design not launched: the only type change is a shape-identical flattening); one pre-existing minor recorded below, not blocking.

### Results by Reviewer

#### 1. Safety & Security — PASS
#### 2. Correctness — PASS
Logic, types, and mocks in the new tests all match the real implementations.
#### 3. Simplicity & Conciseness — PASS
The role-based `getCloseButton()` is simpler than the prior `textContent === ''` scan.
#### 4. Test Coverage — PASS
Every production change in the diff (aria-labels, type flatten, `fetchRecipes` status parity) has a test that fails if reverted.
#### 5. Completeness & Cleanup — PASS
#### 6. Consistency & Style — PASS
`EditPantryItemModal` / `ScanModal` close-label differences are documented in `modalQueries.ts` rather than left implicit.
#### 7. Integration Risk — PASS
`FetchMealPlansSetters` flattening is structurally identical; every `getCloseButton()` consumer resolves to exactly one "Close" button.
#### 8. Error Handling & Silent Failures — PASS (1 minor)
- [minor] `APIFunctions.test.tsx:143` — the new "tolerates callers that pass no status setters" test pins down that `fetchRecipes` degrades to console-only failure reporting when `setError` is omitted. Both live callers (`_MealPlanner.tsx:60` post-create refetch, `useEffectFunctions.tsx:66` on-mount load) omit it, so a failed recipe load leaves the list empty/stale with no UI signal. Pre-existing and accepted in an earlier round; this diff only formalises it.

### To-Do: Required Changes

- [x] **Surface recipe-fetch failures to the user** *(optional follow-up)* — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx`, `frontend/components/MealPlanner/_MealPlanner.tsx:60`, `frontend/components/MealPlanner/_MealPlannerFunctions/useEffectFunctions.tsx:66` — Make `setError` required on `FetchRecipesSetters` (mirroring `FetchMealPlansSetters`), thread a recipes error setter through both live call sites, and render it the way meal-plan fetch failures are rendered. Update the "tolerates callers that pass no status setters" test accordingly.

## Review 6
Generated: 2026-09-04 08:47
Comparison: origin/chore/ts-import-alias-reconciliation...HEAD (1 commit)
Verdict: **PUSHED WITH MINOR FINDINGS**

The Review 5 follow-up (surface recipe-fetch failures) is confirmed closed. All nine reviewers PASS (Type Design launched because `BaseSetters` was reshaped); one new minor recorded below, not blocking.

### Results by Reviewer

#### 1. Safety & Security — PASS
Error text is rendered via JSX interpolation (React-escaped); no secrets or destructive operations.
#### 2. Correctness — PASS
`setError` is now required on `FetchRecipesSetters`; both live callers (on-mount load in `useEffectFunctions.tsx`, `boundFetchRecipes` in `_MealPlanner.tsx` used by Retry and the post-create refetch) supply `setRecipesError`.
#### 3. Simplicity & Conciseness — PASS
Mirrors the existing meal-plan error pattern; no new abstractions or dead code.
#### 4. Test Coverage — PASS (1 minor)
- [minor] `_MealPlanner.tsx:81` — no test covers both `mealPlansError` and `recipesError` being set at once (backend fully down). A regression where two simultaneous alert/Retry blocks break layout, or where a shared `role="alert"` query starts matching more than one element, would go uncaught.
#### 5. Completeness & Cleanup — PASS
Comments are accurate and explain why, not what; no debug code, stubs, or TODOs.
#### 6. Consistency & Style — PASS
Naming, indentation, import order, and the error-banner/retry-button pattern match the surrounding code.
#### 7. Integration Risk — PASS
The reshaped types are module-private; every production and test call site of `fetchRecipes`, `fetchMealPlans`, and `handleMealSelect` already passes `setError`.
#### 8. Error Handling & Silent Failures — PASS
Closes the Review 5 minor: recipe load failures now render an actionable "Couldn't load recipes: <message>" alert with a working Retry; `console.error` retained for developer context.
#### 9. Type Design — PASS
`setError` requirement is compiler-enforced at every construction site (`tsc -b` clean); no illegal-state or encapsulation issues.

### To-Do: Required Changes

- [ ] **Add a dual-failure test for the planner** *(optional follow-up)* — `frontend/components/MealPlanner/__tests__/MealPlanner.test.tsx` — Add a case that rejects both `getMealPlansDateBounded` and `getRecipes` on initial load, assert both `role="alert"` messages render with their distinctly-named Retry buttons ("Retry" and "Retry loading recipes"), and that clicking each clears only its own error.
