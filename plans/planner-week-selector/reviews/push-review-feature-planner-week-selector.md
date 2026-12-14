# Push Review: feature/planner-week-selector

## Review 1
Generated: 2026-12-13 19:58
Comparison: origin/main d7ed1b46bc620e63f1cd0605fad442ed0d84a1ab..d4e735f7c09ff4d6673770f6079bca4c0e572ab8
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Frontend-only. No secrets, injection or XSS sinks, new network surface, storage use or destructive operations.

#### 2. Correctness — PASS
No defects found in the fetch-sequence guard, the silent reload's loading handling, the week-change panel reset, the focus handoff, the idle and midnight hooks, the UTC date fix in `getMealPlan` or the week helpers.

#### 3. Simplicity & Conciseness — PASS
- (minor) `_MealPlanner.tsx`: the "This week" `onClick` focuses the Next arrow explicitly, and the ref callback with `useLayoutEffect` hands focus over too when the focused button unmounts. The two paths overlap for a click.
- (minor) `usePlannerWeek.ts`: `PlannerWeek.offset` is read only by tests.
- (minor) `_MealPlanner.tsx` now coordinates several refs (`weekRef`, `fetchSeqRef`, `isLatest`, `isWeekCurrent`). Moving the loader and the focus handoff into small hooks would shrink it (optional).

#### 4. Test Coverage — PASS
- (minor) No planner-level test covers `confirmLeftovers` when the week changed while the lunches were saving.
- (minor) No grid test covers the date labels across 1 January or a DST week (optional).

#### 5. Completeness & Cleanup — PASS
- (minor) The comment on the "This week" button partly repeats the ref-callback comment. This is the same overlap as Simplicity's first finding.

#### 6. Consistency & Style — PASS
- (minor) `_MealPlanGrid.tsx` formats `M/D` inline with dayjs, while `lib/weeks.ts` holds the other date formatting.

#### 7. Integration Risk — PASS
`MealPlanner`'s new required `week` prop is passed at both render sites in M4I, and every caller of the changed signatures was updated.

#### 8. Error Handling & Silent Failures — PASS
- (minor) `handleMealSelect`: after a week change, the leftover-failure notice for a pick from the old week still appears on the new week. This is deliberate: DD-26 says a real failure always shows. The notice doesn't name its week.
- (minor) `useIdleReset`: `onIdle` is called without try/catch. Today it is a plain state setter, so no change is needed.

#### 9. Type Design — PASS
- (minor) `PlannerWeek` carries derived fields (`isCurrent`, `label`), but only `usePlannerWeek` builds it. No change needed.
- (minor) `loadMealPlans` must keep a stable identity, and only a comment says so, as with `panelSetters`. No change needed.

### To-Do: Required Changes

- [ ] **Remove the duplicate focus path on "This week"** — `frontend/components/MealPlanner/_MealPlanner.tsx` — Drop the explicit `nextWeekButtonRef.current?.focus()` from the "This week" `onClick`, and its comment, so the ref callback and layout effect are the only handoff. If a browser where a click doesn't focus the button (Safari) needs it, keep it with a one-line note instead. Keep the existing "This week … focus" tests green.
- [ ] **Add a planner test for leftover confirm across a week change** — `frontend/components/MealPlanner/__tests__/MealPlanner.test.tsx` — Open a leftover offer, change week, confirm, and assert the reload fetches the selected week.
- [ ] **Add a grid day-label case across 1 January** — `frontend/components/MealPlanner/MealPlanGrid/__tests__/MealPlanGrid.test.tsx` — Render a week starting 27 Dec 2026 (local) and assert the labels 12/27 … 1/2.
- [ ] **Move the short-date format into `lib/weeks.ts`** — `frontend/lib/weeks.ts`, `frontend/components/MealPlanner/MealPlanGrid/_MealPlanGrid.tsx` — Add `formatShortDate(date)` (`M/D`) with a unit test and use it in the grid instead of the inline dayjs call.
- [ ] **Decide whether `PlannerWeek.offset` stays public** — `frontend/hooks/usePlannerWeek.ts` and its tests — Either drop `offset` from the type and assert on `start`/`isCurrent` in the tests, or keep it as a test-observable value (the M4I test stub renders it).
- [ ] **Optionally extract the loader and focus handoff into hooks** — `frontend/components/MealPlanner/_MealPlanner.tsx` — Move the sequence-guarded loader (`fetchSeqRef`, `loadMealPlans`, `weekRef`, `reloadMealPlans`) and the This-week focus handoff into small hooks to shrink the component.
- [ ] **Consider naming the week in the leftover-failure notice** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` — When `!isWeekCurrent()`, the notice for the old week's leftover lunches still shows (by design). Optionally include that week's date range in the message.
