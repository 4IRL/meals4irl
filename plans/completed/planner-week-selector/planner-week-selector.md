> **STATUS: Merged** `93e3b11` (#69). Frozen — historical record, do not edit.
> **Outcome:** Shipped F33: M4I owns the planner's week (`usePlannerWeek`), with arrows, "This week", a midnight clock, a 5-minute idle reset and a stale-fetch guard; Generate uses the selected week. Frontend only.

# Planner week selector (F33)

## Summary
The meal planner can show any Sunday-start week, not only the current one. Previous and next
arrows and a "This week" button sit in the planner header. The selected week is an offset in
weeks from the current week, owned by a `usePlannerWeek` hook that `M4I.tsx` calls, so it
survives tab switches (Generate's jump to Groceries included) but not a reload. "Today" comes
from a midnight clock, and 5 idle minutes return the planner to the current week. The grid, its
day labels, the meal-plan fetch and Generate all follow the selected week, and a late response
for a week the user has left never overwrites the newer one; a meal pick that finishes after a
week change opens no leftover offer and closes no panel on the new week. Frontend only: no
backend change.

## Research Findings
- **The planner unmounts on every tab switch.** `M4I.tsx`'s `renderActiveTab` renders one tab through a
  `switch`, and `<MealPlanner>` appears twice (case `'meals'` and `default`).
  The week is computed once in `_MealPlannerStates.tsx`'s `dateWeekStartsWith` state (`findDateWeekStartsWith` keeps
  the time of day; `setDateWeekStartsWith` is unused, with a `TODO`). M4I already lifts
  `generateResult` for the same reason.
- **No stale guard anywhere.** `fetchMealPlans`
  (`frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx`; not the
  `_M4IFunctions/APIFunctions.tsx` of the same name)
  sets mealPlans, error and loading unconditionally. Four paths call it: the week effect
  (`useEffectFunctions.tsx`'s meal-plan effect), Retry (`_MealPlanner.tsx`'s `boundRetryFetchMealPlans`), `handleMealSelect`'s
  refetch and `addLeftoverLunches`' refetch (both in that planner `APIFunctions.tsx`).
  The last two capture the week at click time. `getMealPlan` (`DataFunctions.tsx`) matches
  by weekday name only, so a stale week's rows would render silently under the new dates.
  `findLeftoverOffer`'s lookup (same file) is a separate dinner-date+2 window and
  must not use the selected week.
- **Reference hooks** (read-only): chores-reaper's `frontend/src/hooks/useMidnightClock.ts` (a
  `setTimeout` to the next local midnight, re-armed via the `[now]` dependency; date-fns) and
  chores4irl's `frontend/src/hooks/useIdleReset.ts` plus `src/utils/openDialog.ts` (wall-clock
  deadline; `pointerdown`, `keydown`, `wheel`, `touchstart` and `input` on `window` with
  `{capture: true, passive: true}`; re-arm before calling `onIdle`; skip while a modal is open;
  `check()` on `visibilitychange` to visible and on `pageshow`; clock-went-backwards restart).
  meals4irl has **dayjs only** (no date-fns), `frontend/hooks/` (arrow-function `useX.ts`, tests
  in `hooks/__tests__/`) and `frontend/lib/` (pure helpers, tests in `lib/__tests__/`), and no
  date module.
- **No MUI dialogs.** `shared/ConfirmDialog.tsx`'s panel is `role="alertdialog" aria-modal="true"`;
  `CreateRecipeModal/_CreateRecipeModal.tsx`'s `fixed inset-0` overlay has no role or `aria-modal`. Buttons are native
  `<button type="button">` with Tailwind; icon buttons follow `_Groceries.tsx`'s
  `TAP_TARGET = 'min-h-12 min-w-12'` with lucide icons at `size={20}`.
- **Tests:** `MealPlanner.test.tsx` mocks `@/api/mealPlanAPI` (`getMealPlansDateBounded`,
  `createMealPlan`), `@/api/recipesAPI` and `@/api/groceryAPI`. Its leftover suite (`describe('MealPlanner leftover offer dialog')`) uses the
  real current week and exact `getMealPlansDateBounded` call counts, and its Generate test
  (`describe('MealPlanner "Generate grocery list"')`) fakes only `Date` (`vi.useFakeTimers({ toFake: ['Date'] })`). Component tests never
  pair full fake timers with `userEvent` or `waitFor`. Full fakes appear only in `renderHook`
  tests (`hooks/__tests__/useScanLoop.test.ts`'s setup above `describe('useScanLoop')`, an act-wrapped
  `advanceTimersByTimeAsync`). `Pantry.test.tsx`'s `describe('fetchPantry race guard')` is the model for a stale late response
  (two `createDeferred`s resolved out of order). `M4I.test.tsx`'s `vi.mock('@/components/MealPlanner/_MealPlanner', …)` stub
  captures only `onGroceryListGenerated`. Baseline: vitest 44 files, 623 tests passing
  (2026-12-13, this worktree after `npm ci`).

## Design decisions

- **DD-1 Modal probe (risk a).** **Chosen:** probe `document.querySelector('[aria-modal="true"]')`
  (covers `dialog` and `alertdialog`), and give CreateRecipeModal `role="dialog"
  aria-modal="true" aria-labelledby` so the probe sees it (asked, dd-261213-015).
- **DD-2 Panels on a week change (risk b).** **Chosen:** any week change (arrows, This week, idle
  reset, Sunday rollover) closes the meal-selection and recipe panels, because they hold the old
  week's cell. The create-recipe modal is left alone: it blocks the idle reset and covers the
  arrows, and closing it at a midnight rollover would discard typed input (asked, dd-261213-016).
- **DD-3 Bounds (risk c).** **Chosen:** unbounded arrows (asked, dd-261213-017).
- **DD-4 Stale guard.** **Chosen:** the planner owns a sequence-guarded loader. Every meal-plan
  fetch takes a ticket, and only the latest ticket may write mealPlans, error or loading. The
  refetches after a meal pick and after the leftover confirm call `reloadMealPlans()`, which
  always reads the latest selected week. `handleMealSelect` and `addLeftoverLunches` take
  `reloadMealPlans` in place of fetch setters plus a date (asked, dd-261213-018).
- **DD-5 Generate names its week.** **Chosen:** the header's week label only. The button text
  stays "Generate grocery list"; the label sits in the same header row, and the button points
  at it with `aria-describedby` (U13: supplementary details go in `aria-describedby`) (asked,
  user's choice over the recommended in-button text, dd-261213-019).
- **DD-6 Range label.** **Chosen:** "Dec 13–19" in one month, "Nov 29–Dec 5" across months, with
  ", <year>" appended only when the week's last day falls in a year other than today's ("Dec
  27–Jan 2, 2027") (asked, dd-261213-020).
- **DD-7 Day labels.** **Chosen:** keep the weekday name and add the `M/D` date beneath it in
  smaller grey text (asked, dd-261213-021).
- **DD-8 Focus after "This week".** **Chosen:** when "This week" is tapped it hides, and focus
  moves to the "Next week" arrow (assumed: dd-policy, dd-261213-022).
- **DD-9 Accessible names.** Applies U13: the arrows carry `aria-label` "Previous week" / "Next
  week" with decorative icons `aria-hidden`; "This week" is named by its
  visible text, which meets the spec's "labelled (aria-label)" requirement, so give it no
  redundant `aria-label`; the week label is an always-mounted
  `aria-live="polite"` element, so a week change is announced; applies U14: every control is at
  least 48 × 48 px (assumed: dd-policy, rule U13, dd-261213-023).
- **DD-10 `setLoading`'s type.** **Chosen:** `PlannerStatusSetters.setLoading` becomes
  `(loading: boolean) => void` (step 5), because every caller passes a boolean and
  `loadMealPlans` hands `fetchMealPlans` a plain function, which is not assignable to
  `Dispatch<SetStateAction<boolean>>`. `useState` setters and the tests'
  `Mock<Dispatch<SetStateAction<boolean>>>` still assign to it. `LoadingSetter` in
  `SetterTypes.ts` stays as is (`BaseSetters` uses it) (asked, dd-261213-049).
- **DD-11 Extra idle-reset cases.** **Chosen:** port three more of chores4irl's cases (step 3):
  a visibilitychange that stays visible does not re-arm, a rerender does not re-arm, and the
  restart after a held deadline counts from the deadline, not from the dialog closing
  (assumed: dd-policy, dd-261213-050).
- **DD-12 Generated ids.** **Chosen:** `useId()`, as `ConfirmDialog.tsx` does
  (`const titleId = useId();`), for CreateRecipeModal's title and the planner's week label, in
  place of literal ids (asked, dd-261213-051).
- **DD-13 One day-arithmetic helper.** **Chosen:** `addDays` in `frontend/lib/weeks.ts`;
  `addWeeks` and the grid's day labels both go through it. `MealPlanCell` is unchanged (asked,
  dd-261213-052).
- **DD-14 Create-recipe modal survives a week change.** **Chosen:** a step 6 test pins DD-2's
  "the create-recipe modal is left alone" (assumed: dd-policy, dd-261213-053).
- **DD-15 DST cases and the time zone.** **Chosen:** a comment in `weeks.test.ts` that the DST
  cases assume a US DST zone (the dev machine runs America/New_York); no TZ pinning (assumed:
  dd-policy, dd-261213-054).
- **DD-16 Backend venv in this worktree.** **Chosen:** step 8 symlinks the main checkout's
  `backend/.venv` when this worktree has none (assumed: dd-policy, dd-261213-055).
- **DD-17 The clock catches up after a sleep.** **Chosen:** `useMidnightClock` re-reads the date
  on `visibilitychange` to visible and on `pageshow` (step 2), because a timer does not fire on
  time while the device sleeps; it keeps the same `Date` object on the same day, so a same-day
  return changes nothing downstream (asked, dd-261213-056).
- **DD-18 Manual checks run against a throwaway database.** **Chosen:** see `## Manual checks`
  (asked, dd-261213-057).
- **DD-19 A week change clears the Generate error.** **Chosen:** the step 6 week-change effect
  also calls `setGenerateError(null)`: the error named the old week (asked, dd-261213-058).
- **DD-20 Generate in flight across a week change.** **Chosen:** no guard; see Risk (d) (asked,
  dd-261213-059).
- **DD-21 `getMealPlan` reads the stored calendar date.** **Chosen:** step 7 also fixes
  `getMealPlan`'s mixed UTC/local getters, which put a 1 January row on Saturday in a US zone
  (pre-existing; DD-7's day labels expose it), with a new `DataFunctions.test.tsx` (asked,
  dd-261213-087).
- **DD-22 Manual checks reach the user from the plan.** **Chosen:** step 8 no longer asks the
  executor to copy `## Manual checks` into a report that nothing relays; the section says it is
  read at `/run-feature`'s merge gate (assumed: dd-policy, dd-261213-088).
- **DD-23 A non-Sunday midnight keeps `start`.** **Chosen:** a step 4 case pins `start`'s
  identity across a midnight that is not a Sunday (assumed: dd-policy, dd-261213-089).
- **DD-24 "Previous week" is clicked in a test.** **Chosen:** a step 6 case clicks it, and the
  Next button's markup names `onClick={week.next}` (assumed: dd-policy, dd-261213-090).
- **DD-25 The silent reload clears a superseded placeholder.** **Chosen:** a step 6 race test
  (assumed: dd-policy, dd-261213-091).
- **DD-26 A meal pick in flight across a week change.** **Chosen:** guard `handleMealSelect`'s
  tail by week: `HandleMealSelectArgs` gains `isWeekCurrent: () => boolean` (step 5), which
  the planner builds from the week key at tap time and `weekRef`. After the reload, a pick whose
  week is no longer selected skips the leftover offer and `closeAllPanels`; the reload and a
  real leftover failure notice still run (asked, user's choice over the recommended prose note,
  dd-261213-092).
- **Risk (d), couplings.** F15's notes fetch is not built yet; when it lands it reads
  `week.start`. The leftover confirm's refetch reloads the selected week via `reloadMealPlans`
  (DD-4), and `leftoverError` clears on every week change (the deferred #58 To-Do). A leftover
  failure notice from a save that finishes after a week change still shows: the failure is real.
  A Generate already in flight when the week changes finishes for the week it was tapped on, and
  its list is correct for that week, so nothing guards it (DD-20). A meal pick still saving
  when the week changes reloads the newly selected week, and a real leftover failure still
  shows, but it opens no leftover offer and closes no panel or create-recipe modal opened since
  (DD-26).
  F21's outside-click must not treat the arrows as outside a panel; META-PLAN's *Couplings to honor (planner)* already
  records this, so add nothing at fold-back. The Groceries tab's "Nothing to buy for this week." copy stays: Groceries does not
  know the planner's week (out of scope).

## Steps

### 1. Week date helpers (`frontend/lib/weeks.ts`)
Pure, tested helpers for Sunday-start weeks and their labels, so the hooks and components share
one date rule.

**To-do:**
- [x] Red: create `frontend/lib/__tests__/weeks.test.ts` covering each export below, including:
  `startOfWeek(new Date(2026, 11, 16, 15, 30))` → local `2026-12-13 00:00`; a Sunday maps to
  itself at midnight; `addDays(new Date(2026, 11, 13), 6)` → local `2026-12-19 00:00`;
  `addDays(new Date(2026, 2, 8), 1)` → `2026-03-09 00:00` and `addDays(new Date(2026, 10, 1), 7)`
  → `2026-11-08 00:00` (local midnight, `getHours()` 0, across the US DST changes; each span
  contains the 02:00 change, so naive millisecond arithmetic would land at 01:00 or 23:00);
  `addWeeks(start, -1)` / `addWeeks(start, 2)` keep local midnight across the
  US DST changes (`new Date(2026, 2, 8)` + 1 week → `2026-03-15 00:00`; `new Date(2026, 10, 1)`
  + 1 → `2026-11-08 00:00`). Above the DST cases, a one-line comment: they assume a US DST zone
  (the dev machine runs America/New_York); the TZ is not pinned (DD-15). `toDateKey(new Date(2026, 11, 13, 23, 59))` → `'2026-12-13'`;
  `fromDateKey('2026-12-13')` → local midnight Dec 13; `formatWeekRange` cases "Dec 13–19"
  (today in 2026), "Nov 29–Dec 5", "Dec 27–Jan 2, 2027" (today in 2026), "Jan 3–9" (week and
  today both in 2027), "Dec 28–Jan 3" (`start = new Date(2025, 11, 28)`, last day in 2026,
  today in 2026), and "Dec 21–27, 2025" (`start = new Date(2025, 11, 21)`, today in 2026). Run
  `npx vitest run frontend/lib/__tests__/weeks.test.ts` and confirm it fails (module missing).
- [x] Green: create `frontend/lib/weeks.ts` with camel-case `export const` functions:
  - `startOfWeek(date: Date): Date` → `new Date(y, m, d - date.getDay())` (local midnight).
  - `addDays(date: Date, days: number): Date` →
    `new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)` (local midnight; DD-13).
  - `addWeeks(weekStart: Date, weeks: number): Date` → `addDays(weekStart, 7 * weeks)`.
  - `toDateKey(date: Date): string` → `dayjs(date).format('YYYY-MM-DD')`.
  - `fromDateKey(key: string): Date` → split on `-`, `new Date(y, m - 1, d)`.
  - `formatWeekRange(weekStart: Date, today: Date): string`: `end = new Date(y, m, d + 6)`;
    `startText = dayjs(weekStart).format('MMM D')`; `endText` is `dayjs(end).format('D')` when
    start and end share month and year, else `dayjs(end).format('MMM D')`; append
    `, ${end.getFullYear()}` when `end.getFullYear() !== today.getFullYear()`; join with an en
    dash `–` (U+2013) and no spaces. Rerun the test file; confirm it passes.
- [x] Refactor if needed; `npm run typecheck && npm run lint` stay clean. - COMPLETE (2026-12-13)

### 2. Midnight clock hook (`frontend/hooks/useMidnightClock.ts`)
"Today" that re-renders at each local midnight, ported from chores-reaper without date-fns.

**To-do:**
- [x] Red: create `frontend/hooks/__tests__/useMidnightClock.test.ts` (pattern:
  `useScanLoop.test.ts`'s setup, full `vi.useFakeTimers()` in `beforeEach`, `vi.useRealTimers()` in
  `afterEach`, `renderHook`). Cases: the initial value is the faked now
  (`vi.setSystemTime(new Date(2026, 11, 12, 14, 30))`); in its own test, call
  `vi.setSystemTime(new Date(2026, 11, 12, 23, 59))` BEFORE `renderHook` (the midnight timer is
  armed at mount, and a later `setSystemTime` does not move it), then advancing by
  `60_000 - 1` ms leaves the date unchanged, and 1 ms more moves `result.current` to Dec 13; a
  second midnight re-arms (Dec 13 → Dec 14); unmount leaves `vi.getTimerCount()` at 0. Catch-up
  cases (DD-17; jsdom's `document.visibilityState` is already `'visible'`): with the clock set to
  Sat Dec 12 23:59 BEFORE `renderHook`, `vi.setSystemTime(new Date(2026, 11, 13, 8))` without
  advancing timers, then `act(() => { document.dispatchEvent(new Event('visibilitychange')); })`
  → `toDateKey(result.current)` is `'2026-12-13'`; a later same-day `visibilitychange` (system
  time Dec 13 09:00) keeps the identical `Date` (`expect(result.current).toBe(previous)`); a
  `pageshow` on `window` after moving the system time to the next day catches up too; unmount
  removes the listeners (spy on `document.removeEventListener` and see it called with
  `'visibilitychange'`; a `pageshow` after unmount changes nothing). Confirm it fails.
- [x] Green: `export const useMidnightClock = (): Date => { const [now, setNow] = useState(() => new Date()); useEffect(() => { const nowMs = Date.now(); const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime(); const timer = setTimeout(() => setNow(new Date()), Math.max(next - nowMs, 0)); return () => clearTimeout(timer); }, [now]); return now; };`
  plus a second effect (DD-17), before the `return now;`:
  ```ts
  // A timer does not fire on time while the device sleeps, so re-read the date when the
  // page is shown again; the same day keeps the same Date (no re-render, no refetch).
  useEffect(() => {
      const catchUp = () => setNow((prev) => (toDateKey(prev) === toDateKey(new Date()) ? prev : new Date()));
      const onVisible = () => { if (document.visibilityState === 'visible') catchUp(); };
      document.addEventListener('visibilitychange', onVisible);
      window.addEventListener('pageshow', catchUp);
      return () => {
          document.removeEventListener('visibilitychange', onVisible);
          window.removeEventListener('pageshow', catchUp);
      };
  }, []);
  ```
  importing `toDateKey` from `@/lib/weeks` (step 1). Note in a comment that it is ported from
  chores-reaper's hook, plus the catch-up. Confirm the test passes. `npm run typecheck && npm run lint` stay clean.
  Review triage: early timer fire under clock drift accepted (self-corrects; usePlannerWeek keys on the date string) (assumed: dd-policy, dd-261213-094)

### 3. Modal probe, idle-reset hook and CreateRecipeModal ARIA
The 5-minute idle reset, ported from chores4irl, plus the DOM probe it skips on (DD-1).

**To-do:**
- [x] Red: create `frontend/lib/__tests__/openDialog.test.ts`: `isModalDialogOpen()` is false on
  an empty body, true with a `role="dialog" aria-modal="true"` node, true with a
  `role="alertdialog" aria-modal="true"` node, false with `role="dialog"` and no `aria-modal`;
  `afterEach` runs `document.body.replaceChildren()`. Confirm it fails.
- [x] Green: create `frontend/lib/openDialog.ts`:
  `export const isModalDialogOpen = (): boolean => document.querySelector('[aria-modal="true"]') !== null;`
  with a comment that a modal pauses the planner's idle reset only if it carries
  `aria-modal="true"` (ConfirmDialog, AttachBarcodeModal and CreateRecipeModal do; the Utils and
  Pantry form modals don't, which only lets the planner's week reset behind them). Confirm it
  passes.
- [x] Red: create `frontend/hooks/__tests__/useIdleReset.test.ts`, porting chores4irl's cases
  (helpers `advance(ms)` = `act(() => vi.advanceTimersByTime(ms))`, `dispatchOnWindow(type)`,
  `setVisibility(state)` defining `document.visibilityState`/`hidden` via
  `Object.defineProperty(document, …, { configurable: true, value })` then dispatching
  `visibilitychange`, `appendModalDialog()`; `afterEach` resets visibility to visible,
  `vi.useRealTimers()`, `document.body.replaceChildren()`), using `timeoutMs: 1000`:
  fires once at 1000 and not at 999; default timeout is `IDLE_RESET_MS` (5 × 60_000);
  `it.each(['pointerdown','keydown','wheel','touchstart','input'])` at 600 pushes the fire to
  1600; `it.each(['focus','scroll','pointermove'])` does not; a visibilitychange that stays
  visible does not re-arm (`setVisibility('visible')` at 600, still fires at 1000); a rerender
  with the same callback at 600 does not re-arm (fires at 1000); the restart counts from the held
  deadline, not from the dialog closing (`appendModalDialog()`, advance 1000 then 1, remove the
  dialog at 1001, no call at 1999, the call at 2000) (DD-11); re-arms after each fire (fires
  again at 2000); stays armed after `onIdle` throws; a backwards clock jump
  (`vi.setSystemTime(Date.now() - 10_000)`) starts a fresh timeout; while
  `appendModalDialog()` is present the deadline skips the call and retries a full timeout later;
  an `alertdialog` with `aria-modal="true"` also skips; hidden → `setSystemTime(+5000)` → visible
  fires at once; `pageshow` after the deadline fires at once; visible again before the deadline
  keeps the original deadline; a rerender with a new callback at 600 calls the new one at 1000
  and never the old one (rerender at 600, not at 0, so an `[onIdle]` effect dependency, which
  would re-arm to 1600, fails it); unmount leaves `vi.getTimerCount() === 0` and later events do nothing. Confirm it
  fails.
- [x] Green: create `frontend/hooks/useIdleReset.ts` as a port of chores4irl's
  `useIdleReset.ts` (read-only reference:
  /home/rmila/Code/chores4irl/frontend/src/hooks/useIdleReset.ts): `export const IDLE_RESET_MS = 5 * 60_000;`,
  `ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'input'] as const`,
  `LISTENER_OPTIONS: AddEventListenerOptions = { capture: true, passive: true }`,
  `export const useIdleReset = ({ onIdle, timeoutMs = IDLE_RESET_MS }: { onIdle: () => void; timeoutMs?: number }): void`
  with the `onIdleRef` pattern, `schedule`/`check`/`onActivity`/`onVisible`, the `pageshow`
  listener, re-arm before `onIdle`, `if (!isModalDialogOpen()) onIdleRef.current();` importing
  `isModalDialogOpen` from `@/lib/openDialog`, and the same cleanup. Keep its header comment
  (which events count and why), with a first line "Ported from chores4irl's
  frontend/src/hooks/useIdleReset.ts.", minus the clause that window focus is live refresh's
  trigger (meals4irl has no live refresh; keep "focus is not user input"). Use the repo's
  4-space indentation (the reference uses 2). Confirm the test passes.
- [x] Red: in `frontend/components/MealPlanner/CreateRecipeModal/__tests__/CreateRecipeModal.test.tsx`
  add a test that the rendered modal has `getByRole('dialog', { name: 'Add New Recipe' })` with
  `aria-modal="true"`, and one with name 'Edit Recipe' via `renderModal({ recipeToEdit: RECIPE })`
  inside `describe('CreateRecipeModal edit mode')` (its `RECIPE` fixture is scoped to that
  describe). Confirm they fail.
- [x] Green: in `_CreateRecipeModal.tsx`, add `useId` to the React import and
  `const titleId = useId();` in the component body (as `shared/ConfirmDialog.tsx` does; DD-12);
  add `role="dialog" aria-modal="true" aria-labelledby={titleId}` to the `<form>` (the dialog
  box inside the `fixed inset-0` overlay) and `id={titleId}` to the header `<h3>`. Run
  `npx vitest run frontend/components/MealPlanner` and confirm the whole
  planner folder stays green (no existing query relied on the modal having no role).
  `npm run typecheck && npm run lint` stay clean. - COMPLETE (2026-12-13)

### 4. `usePlannerWeek` hook (`frontend/hooks/usePlannerWeek.ts`)
One hook owning the week offset, today and the idle reset; M4I will call it in step 6.

**To-do:**
- [x] Red: create `frontend/hooks/__tests__/usePlannerWeek.test.ts` (`renderHook`, full fake
  timers, `vi.setSystemTime(new Date(2026, 11, 16, 12))`, a Wednesday). Cases: initial
  `offset` 0, `isCurrent` true, `toDateKey(start)` `'2026-12-13'`, `label` "Dec 13–19";
  `next()` → offset 1, start `'2026-12-20'`, `isCurrent` false; `previous()` twice from 0 →
  offset -2, start `'2026-11-29'`, label "Nov 29–Dec 5"; `reset()` → offset 0; `start` keeps
  its identity across a rerender with no change (`toBe`); after `next()`, advancing 5 minutes
  with no input resets to offset 0. Rollover cases: call
  `vi.setSystemTime(new Date(2026, 11, 19, 23, 59))` (Sat Dec 19) BEFORE `renderHook` (the
  midnight timer is armed at mount, and a later `setSystemTime` does not move it); with offset 0,
  advancing `60_000` ms rolls `start` to `'2026-12-20'` without a remount; for offset 1, call
  `act(() => result.current.next())` after rendering, then advance exactly `60_000` ms (the full
  span would fire the 5-minute idle reset first): the rollover keeps offset 1 (start
  `'2026-12-27'`). Sleep cases (DD-17), each rendered at Sat Dec 19 23:59 and moved with
  `vi.setSystemTime` without advancing timers, then
  `act(() => { document.dispatchEvent(new Event('visibilitychange')); })`: a short sleep to
  Sun Dec 20 00:01 at offset 0 makes `start` `'2026-12-20'` (offset stays 0); after
  `act(() => result.current.next())`, a long sleep to Sun Dec 20 08:00 gives offset 0 and start
  `'2026-12-20'` (the clock's catch-up and the idle reset's catch-up run in the same event and
  their updates render together, so the reset lands on the new week whatever the listener
  order). A midnight that is not a Sunday keeps the same `start` object (DD-23):
  `vi.setSystemTime(new Date(2026, 11, 16, 23, 59))` BEFORE `renderHook`, capture
  `const previous = result.current.start`, advance exactly `60_000` ms inside `act`, then
  `expect(result.current.start).toBe(previous)` and `toDateKey(result.current.start)` is still
  `'2026-12-13'` (a `useMemo` keyed on `[today, offset]` fails this). Confirm it fails.
- [x] Green: create the hook:
  ```ts
  export type PlannerWeek = {
      start: Date;          // local midnight of the selected Sunday; identity-stable per week
      offset: number;       // weeks from the current Sunday-start week
      isCurrent: boolean;   // offset === 0
      label: string;        // formatWeekRange(start, today)
      previous: () => void;
      next: () => void;
      reset: () => void;
  };
  export const usePlannerWeek = (): PlannerWeek
  ```
  Body: `const today = useMidnightClock(); const [offset, setOffset] = useState(0);`
  `const startKey = toDateKey(addWeeks(startOfWeek(today), offset));`
  `const start = useMemo(() => fromDateKey(startKey), [startKey]);` (keyed on the string, so a
  midnight that is not a Sunday keeps the same `Date` and refetches nothing);
  `const previous = useCallback(() => setOffset((o) => o - 1), []);` likewise `next`;
  `const reset = useCallback(() => setOffset(0), []);` `useIdleReset({ onIdle: reset });`
  `const label = formatWeekRange(start, today);` return `useMemo(() => ({ start, offset, isCurrent: offset === 0, label, previous, next, reset }), [start, offset, label, previous, next, reset])`.
  Comment: the offset lives in M4I's render tree so it survives tab switches; nothing persists
  it, so a reload starts at the current week. Confirm the test passes. `npm run typecheck && npm run lint` stay clean. - COMPLETE (2026-12-13)

### 5. Sequence-guarded meal-plan loading (DD-4)
Make every meal-plan fetch safe against late responses before the week can change, still using
the planner's internal week (the prop arrives in step 6).

**To-do:**
- [x] Red (`frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/APIFunctions.test.tsx`):
  add `fetchMealPlans` cases
  with a new optional `isLatest` arg: when `isLatest` returns false at resolve time, neither
  `setMealPlans` nor `setLoading(false)` is called; when it returns false at reject time,
  `setError` is not called with the message; with `isLatest` omitted, behavior is unchanged
  (existing tests). Rewrite the args of every `handleMealSelect` and `addLeftoverLunches` call
  in the file: the `describe('handleMealSelect')` tests, the
  `describe('handleMealSelect leftover offer')` `selectMeal` helper, the
  `describe('addLeftoverLunches')` `confirm` helper, and the
  `describe('handleMealSelect failure logging')` test at the end of the file (it asserts only
  the log, so there it is just the arg swap): drop `setMealPlans`, `setLoading`, `setError`,
  `dateWeekStartsWith`, add `reloadMealPlans: vi.fn().mockResolvedValue(undefined)` (and, on
  every `handleMealSelect` call, `isWeekCurrent: () => true`; the `selectMeal` helper passes
  `isWeekCurrent: () => weekCurrent` from a describe-scoped `let weekCurrent = true;` that its
  `beforeEach` resets to `true`), and turn
  every assertion on the post-save refetch (a `getMealPlansDateBounded` call for the grid week,
  or `setMealPlans`) into `expect(reloadMealPlans).toHaveBeenCalledTimes(1)`, keeping the
  ordering assertions (e.g. `setLeftoverError` after the reload in
  `it('still refetches and closes, then shows the notice and no offer, when the target-day lookup fails')`, via
  `mock.invocationCallOrder`). A count that included the refetch shrinks by one: a Dinner
  test's `getMealPlansDateBounded` `toHaveBeenCalledTimes(2)` (lookup + refetch) becomes
  `toHaveBeenCalledTimes(1)` plus the reload assertion, a non-Dinner or `addLeftoverLunches`
  count of 1 becomes the reload assertion (with `getMealPlansDateBounded` not called), and an
  order read from the refetch (`getMealPlansDateBounded.mock.invocationCallOrder[1]`, or `[0]`
  in `addLeftoverLunches`) reads `reloadMealPlans.mock.invocationCallOrder[0]`. Delete the two
  `expect(setError).not.toHaveBeenCalledWith(LEFTOVER_LUNCH_FAILURE_MESSAGE)` assertions (in that test and in
  `it('waits for every POST, logs each failure, then shows the notice after the refetch')`) and the "never on the load-error setError" clause of the comment above the first: the
  functions no longer receive `setError`. The leftover-lookup assertions on
  `getMealPlansDateBounded.mock.calls[0][0]` (dinner date + 2) stay. Add two
  cases to `describe('handleMealSelect leftover offer')` for a pick that finishes after the
  week changed (DD-26), each setting `weekCurrent = false` before `await selectMeal()`: with
  `getMealPlansDateBounded.mockResolvedValue([])`, `reloadMealPlans` is still called once, no
  non-null offer reaches `setLeftoverOffer` (`offered()` is `undefined`), and none of
  `panelSetters`' three setters is called; with the lookup rejecting
  (`mockRejectedValueOnce(new Error('lookup down'))`), `setLeftoverError` is still called with
  `LEFTOVER_LUNCH_FAILURE_MESSAGE` and `setShowMealSelectionPanel` is not called. Confirm
  the new cases fail and the rewritten ones fail on the type/arg change.
- [x] Green (`frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx`): in
  `PlannerStatusSetters` change `setLoading?: LoadingSetter;` to
  `setLoading?: (loading: boolean) => void;` with a comment that callers pass only booleans, and
  `useState` setters and `Mock<Dispatch<SetStateAction<boolean>>>` still assign (DD-10; the
  `loadMealPlans` wrapper below is a plain function). `LoadingSetter` then has no other use in
  this file, so drop it from the `@/types/SetterTypes` import (keep `ErrorSetter`; dead import,
  `noUnusedLocals`). Add
  `isLatest?: () => boolean` to `FetchMealPlansSetters`; in
  `fetchMealPlans`, `const latest = isLatest ?? (() => true);` then guard
  `setMealPlans(mealPlans)` with `if (latest())`, the catch's `setError(...)` with
  `if (latest())` (still log in DEV), and the finally's `setLoading?.(false)` with
  `if (latest())`. Define `type ReloadMealPlans = () => Promise<unknown>;` Change
  `HandleMealSelectArgs` to `{ panelSetters; setLeftoverError; setLeftoverOffer; selectedCell; users; reloadMealPlans: ReloadMealPlans; isWeekCurrent: () => boolean }`
  (no longer `FetchMealPlansSetters &`; keep the `setLeftoverError` comment but drop its
  comparison with setError, which the args no longer carry; comment on `isWeekCurrent`: false once the planner
  has moved to another week since the tap) and `AddLeftoverLunchesArgs` to
  `{ offer; userIds; setLeftoverOffer; setLeftoverError; reloadMealPlans: ReloadMealPlans }`.
  Replace `await fetchMealPlans({ setMealPlans, setLoading, setError, dateWeekStartsWith });` in
  `addLeftoverLunches` and `handleMealSelect` with `await reloadMealPlans();` and update both destructurings. In
  `handleMealSelect`, between `if (leftoverFailed) setLeftoverError(...)` and
  `if (offer) setLeftoverOffer(offer);`, add (DD-26):
  ```ts
  // The user moved to another week while this pick saved: the reload above already
  // showed that week, and a real failure still shows, but the offer and the panel close
  // belong to the week that was tapped, so they would land on panels opened since.
  if (!isWeekCurrent()) return;
  ``` Update the
  file's header comment about `setLoading` staying optional to say the post-save refetches go
  through the planner's `reloadMealPlans`.
- [x] Red (`frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/useApplyHooks.test.tsx`):
  declare a module-level
  `let loadMealPlans: Mock<(args: { weekStart: Date; showLoading: boolean }) => Promise<unknown>>;`
  beside the other setter mocks, assign `loadMealPlans = vi.fn().mockResolvedValue(undefined);`
  in the existing `beforeEach`, and have `makeProps` pass that same `loadMealPlans` (stable
  identity, like the setters) instead of `setMealPlans`, `setMealPlansLoading`,
  `setMealPlansError`. Delete those three setters' `let` declarations and `beforeEach`
  assignments, the `MealPlan` type import (only `setMealPlans` used it; keep `Recipe`), and
  `fetchMealPlans` from the `APIFunctions` value import once no test reads it (the `vi.mock`
  factory entry may go too). Rewrite the three meal-plan tests ('fetches meal plans for the
  initial week on mount', 'refetches meal plans when the displayed week changes', 'does not
  refetch meal plans when a rerender leaves the week unchanged') to assert on `loadMealPlans`:
  on mount it was called with `{ weekStart: WEEK_ONE, showLoading: true }`, after
  `rerender(makeProps(WEEK_TWO))` with `{ weekStart: WEEK_TWO, showLoading: true }` (twice in
  total), and a rerender with the same `Date` object does not call it again. Replace the
  'gives fetchMealPlans the setters it needs to report loading and failure' test with the
  `{ weekStart, showLoading: true }` assertion (`showLoading: true` is what lets the week
  fetch report loading and failure now). Keep the `fetchRecipes` tests. Confirm it fails.
- [x] Green (`useEffectFunctions.tsx`): in `ApplyHooksProps` replace `setMealPlans`,
  `setMealPlansLoading`, `setMealPlansError` with
  `loadMealPlans: (args: { weekStart: Date; showLoading: boolean }) => Promise<unknown>;`
  (comment: the caller memoises it); the meal-plan effect becomes
  `useEffect(() => { loadMealPlans({ weekStart: dateWeekStartsWith, showLoading: true }); }, [loadMealPlans, dateWeekStartsWith]);`
  Remove `fetchMealPlans` from the import (dead import) and `MealPlan` from the types import if
  nothing else uses it (grep the file).
- [x] Green (`_MealPlanner.tsx`): add `useLayoutEffect`, `useRef` to the React import
  (`useEffect` arrives in step 6, with its first use). After the `MealPlannerStates()` destructuring add:
  ```ts
  // Every meal-plan fetch reports failure; only the `showLoading: true` calls
  // (initial load, week change, Retry) drive the loading placeholder.
  const fetchSeqRef = useRef(0);
  const loadMealPlans = useCallback(({ weekStart, showLoading }: { weekStart: Date; showLoading: boolean }) => {
      const seq = ++fetchSeqRef.current;
      return fetchMealPlans({
          setMealPlans,
          setError: setMealPlansError,
          // A silent refetch never shows the placeholder, but as the latest
          // request it still clears one left by a superseded week fetch.
          setLoading: (loading: boolean) => { if (showLoading || !loading) setMealPlansLoading(loading); },
          dateWeekStartsWith: weekStart,
          isLatest: () => seq === fetchSeqRef.current,
      });
  }, [setMealPlans, setMealPlansError, setMealPlansLoading]);
  const weekRef = useRef(dateWeekStartsWith);
  useLayoutEffect(() => { weekRef.current = dateWeekStartsWith; }, [dateWeekStartsWith]);
  const reloadMealPlans = useCallback(() => loadMealPlans({ weekStart: weekRef.current, showLoading: false }), [loadMealPlans]);
  ```
  Pass `loadMealPlans` to `useApplyHooks` in place of the three setters. Delete
  `mealPlanFetchSetters` and `mealPlanFetchWithLoading` with their two-line comment (it moves, reworded,
  above `loadMealPlans`); Retry becomes
  `const boundRetryFetchMealPlans = () => loadMealPlans({ weekStart: dateWeekStartsWith, showLoading: true });`
  `boundSelectMeal` becomes a block body that captures the week at tap time and passes the
  check (DD-26; import `toDateKey` from `@/lib/weeks`, step 1):
  ```ts
  const boundSelectMeal = (recipe_id: number, user_id?: number) => {
      const weekKeyAtTap = toDateKey(weekRef.current);
      return handleMealSelect(
          { selectedCell, users, reloadMealPlans, isWeekCurrent: () => toDateKey(weekRef.current) === weekKeyAtTap, setLeftoverError, setLeftoverOffer, panelSetters },
          recipe_id,
          user_id
      );
  };
  ```
  It reads `weekRef`, so step 6's switch of `weekRef` to `week.start` covers it with no
  further change;
  `confirmLeftovers` passes `{ offer: leftoverOffer, userIds, setLeftoverOffer, setLeftoverError, reloadMealPlans }`.
  Rewrite the two comments above them (`// No setLoading on this path…` and `// No setLoading here either…`) to say the reload is silent
  (no placeholder). `fetchMealPlans` stays imported (used by `loadMealPlans`).
- [x] Run `npx vitest run frontend/components/MealPlanner` — all green, including the
  `MealPlanner.test.tsx` leftover suite's exact `getMealPlansDateBounded` call counts (the
  reload still issues one fetch per save). `npm run typecheck && npm run lint` clean. - COMPLETE (2026-12-13)
  Review triage: DD-26's week-key check lets an A→B→A round trip during a saving pick through; kept as specified (asked, user's choice, dd-261213-095).

### 6. Lift the week into M4I and add the header controls
The planner takes the week from `usePlannerWeek` via M4I and shows the arrows, label and "This
week"; Generate, the fetch and the grid follow it.

**To-do:**
- [x] Red (`MealPlanner/__tests__/MealPlanner.test.tsx`): add a harness at the top
  `const PlannerHarness = (props: Omit<ComponentProps<typeof MealPlanner>, 'week'>) => { const week = usePlannerWeek(); return <MealPlanner {...props} week={week} />; };`
  and make `renderPlanner` and `pickSundayDinner`'s direct `render(<MealPlanner …/>)` render `<PlannerHarness …/>`.
  Add the imports the harness and the new tests use: `act` to the existing
  `'@testing-library/react'` import, `import type { ComponentProps } from 'react';` after the
  `dayjs` import (the third-party group), and, after the `APIFunctions` import (the `@/` group),
  `import { usePlannerWeek } from '@/hooks/usePlannerWeek';` and
  `import { addWeeks, formatWeekRange, startOfWeek } from '@/lib/weeks';` (the assertions
  derive this Sunday as `startOfWeek(new Date())`, next and last Sunday with `addWeeks(…, ±1)`,
  and the labels with `formatWeekRange(sunday, new Date())`). Copy `createDeferred` from
  `Groceries.test.tsx` once, at module level beside the harness (the stale-response, race and
  in-flight-pick tests below all use it).
  To avoid leaking implementations, add
  `getMealPlansDateBounded.mockReset(); getMealPlansDateBounded.mockResolvedValue([]);`
  unconditionally to `beforeEach` (the reset drops queues leaked from an earlier test; the
  default covers the extra fetch each "Next week" click makes and any fetch a test does not
  queue; per-test `...Once` queues still take precedence). New tests in a `describe('week selector')`:
  - the header shows `getByRole('button', { name: 'Previous week' })` and `'Next week'`, no
    `'This week'` button at offset 0, and the week label (this week's `formatWeekRange`) inside
    an element with `aria-live="polite"`;
  - clicking "Next week" calls `getMealPlansDateBounded` with next Sunday
    (`toLocaleDateString('en-CA')`), updates the label, and shows "This week"; clicking "This
    week" returns to the current Sunday, hides it, and `document.activeElement` is the "Next
    week" button (DD-8);
  - each arrow and "This week" has class `min-h-12` and `min-w-12` (U14);
  - clicking "Previous week" calls `getMealPlansDateBounded` with last Sunday
    (`addWeeks(startOfWeek(new Date()), -1)`, compared via `toLocaleDateString('en-CA')` on
    the last call), the label shows that week's `formatWeekRange`, and "This week" appears
    (DD-24; a Previous button wired to `week.next` fails this);
  - stale response: queue two deferreds (`createDeferred` copied from `Groceries.test.tsx`)
    via `mockImplementationOnce` for the current week and the next week; click "Next week"
    before resolving; resolve the next week with `[]`, then the current week with a fixture
    Breakfast row on that Sunday whose recipe (`getRecipes` returns it) has a distinctive title;
    resolve each deferred inside `await act(async () => { deferred.resolve(rows); await deferred.promise; })`
    (as Pantry.test.tsx's `fetchPantry race guard` test does), so the stale write has run before
    the assertions; assert that title never appears and the grid shows 21 "Add Meal" cells;
  - a meal pick on another week reloads that week: click "Next week", let its fetch resolve,
    click a cell's "Add Meal", then "Pick recipe", and assert the last
    `getMealPlansDateBounded` call is for next Sunday;
  - a silent reload that is the latest request clears a placeholder left by the week fetch it
    superseded (DD-25): after the initial load, queue a `createDeferred` for `createMealPlan`
    (`mockImplementationOnce`), click Sunday Breakfast's "Add Meal" (`cells[0]`), then "Pick
    recipe"; queue a second deferred for the next week's `getMealPlansDateBounded` and click
    "Next week" ("Loading meal plans..." shows). Resolve the create inside
    `await act(async () => { create.resolve(CREATED_MEAL_PLAN); await create.promise; })`; the
    pick's reload still runs for the new week and takes the `[]` default (DD-26 skips only the
    offer and the panel close, never the reload). While the week deferred is still pending,
    `await waitFor(...)` that "Loading meal plans..." is gone, and the grid shows 21 "Add Meal"
    cells; then resolve the week deferred with `[]` inside `act` and the 21 cells stay (a
    `setLoading: showLoading ? setMealPlansLoading : undefined` wrapper fails this);
  - a meal pick still saving when the week changes offers nothing and leaves panels opened
    since alone (DD-26): after the initial load, queue a `createDeferred` for `createMealPlan`,
    click Sunday Dinner's "Add Meal" (`cells[2]`), then "Pick recipe"; click "Next week", then
    a new-week cell's "Add Meal" (`(await screen.findAllByText('Add Meal'))[0]`) so the stub's
    "Pick recipe" is showing; resolve the create inside `act` as above, `await waitFor` until
    `getMealPlansDateBounded` has its four calls (initial load, next week, the leftover lookup,
    the reload), flush with `await act(async () => {})`, then
    `queryByRole('alertdialog')` is null and the stub's "Pick recipe" is still present (an
    unguarded tail fails both);
  - a week change closes an open meal-selection panel (open a cell, then click "Next week";
    the stub's "Pick recipe" button is gone) (DD-2);
  - a week change leaves the create-recipe modal open (DD-14, pinning DD-2): click a cell's
    "Add Meal", then the stub's "New recipe" (as the `openCreateModalFromEmptyCell` helper in
    `describe('MealPlanner recipe edit wiring')` does; that helper is scoped to its describe, so
    inline the two clicks), click "Next week", and assert
    `getByRole('heading', { name: 'Add New Recipe' })` is still present (after step 3,
    `getByRole('dialog', { name: 'Add New Recipe' })` also works) while the stub's "Pick recipe"
    is gone. `userEvent.click` reaches the header behind the modal's overlay in jsdom (no CSS is
    loaded, so nothing sets `pointer-events: none`);
  - a week change clears the leftover notice: produce `leftoverError` as
    `it('shows a leftover-lunch failure as a notice above a still-visible grid')` does, click "Next week", and the alert text is gone;
  - a week change clears the Generate error (DD-19): `generateGroceryList.mockRejectedValueOnce(new Error('Backend down'))`,
    click Generate, await the `"Couldn't generate the grocery list: Backend down"` alert, click
    "Next week", and that alert text is gone;
  - Generate after "Next week" calls `generateGroceryList` with next Sunday (fake only `Date`
    as the existing Generate test does), the Generate button's `aria-describedby` equals the `id` of the
    `aria-live="polite"` week-label element (compare the two attributes; the id comes from
    `useId`, DD-12), and the label shows that week (DD-5).
  Confirm the new tests fail.
- [x] Green (`_MealPlanner.tsx`): add `week: PlannerWeek` to `MealPlannerProps` (import the type
  from `@/hooks/usePlannerWeek`) and destructure it; replace every `dateWeekStartsWith` read
  (`useApplyHooks` arg, `weekRef`, Retry, `generateGroceryList(...)`, `<MealPlanGrid
  dateWeekStartsWith={...}>`) with `week.start`. Import `ChevronLeft`, `ChevronRight`
  from `lucide-react`. Add `useEffect` and `useId` to the React import (the week-change effect
  below is `useEffect`'s first use). Add `const nextWeekButtonRef = useRef<HTMLButtonElement>(null);`,
  `const weekLabelId = useId();` (DD-12) and a week-change effect keyed on the week's key,
  placed after the `generateError` `useState` (its deps list `setGenerateError`; above that
  declaration it is a use-before-declaration error):
  ```ts
  const weekKey = toDateKey(week.start);
  // A week change (arrows, This week, idle reset, Sunday rollover) closes the side
  // panels, which hold the old week's cell, and clears the leftover notice and the
  // Generate error, which named the old week (DD-2, DD-19).
  // The create-recipe modal stays: it blocks the idle reset and covers the arrows.
  useEffect(() => {
      setShowMealSelectionPanel(false);
      setShowRecipePanel(false);
      setLeftoverError(null);
      setGenerateError(null);
  }, [weekKey, setShowMealSelectionPanel, setShowRecipePanel, setLeftoverError, setGenerateError]);
  ```
  In the header row (`<div className="flex flex-wrap items-center gap-4 mb-4">`), before
  the Generate button, render: a `<div className="flex items-center gap-2">` holding a
  "Previous week" `<button type="button" aria-label="Previous week" onClick={week.previous}
  className="min-h-12 min-w-12 flex items-center justify-center rounded-lg hover:bg-gray-700">`
  with `<ChevronLeft size={20} aria-hidden="true" />`; `<p id={weekLabelId}
  aria-live="polite" className="min-w-32 text-center font-medium">{week.label}</p>`; the "Next
  week" button (same classes, `aria-label="Next week"`, `onClick={week.next}`,
  `ref={nextWeekButtonRef}`, `ChevronRight`); and, only when
  `!week.isCurrent`, `<button type="button" onClick={() => { week.reset(); nextWeekButtonRef.current?.focus(); }}
  className="min-h-12 min-w-12 px-4 rounded-lg border border-gray-600 hover:bg-gray-700">This week</button>`.
  Add `aria-describedby={weekLabelId}` to the Generate button. Update the
  `// Generates the visible week's grocery list.` comment to say it is the selected week.
  (`toDateKey` is already imported from `@/lib/weeks` since step 5.)
- [x] Green (`_MealPlannerStates.tsx`): delete `findDateWeekStartsWith`, the `TODO` line and
  the `dateWeekStartsWith` state and their entries in the hook's return object; the `useState` import
  stays (other state uses it). Remove `dateWeekStartsWith` from `_MealPlanner.tsx`'s
  destructuring.
- [x] Red (`frontend/components/__tests__/M4I.test.tsx`): extend the MealPlanner stub:
  type its props as
  `{ onGroceryListGenerated?: (result: GroceryGenerateResult) => void; week: PlannerWeek }`
  (import `type PlannerWeek` from `@/hooks/usePlannerWeek`), widen `plannerProps` to also hold
  `week?: PlannerWeek`, and have the stub capture `props.week` into `plannerProps.week` and render
  `<button onClick={props.week.next}>stub next</button><span>{`offset ${props.week.offset}`}</span>`.
  New test: click "stub next" twice → "offset 2"; switch to Pantry (`/Pantry/i`) and back to
  Meal (`/Meal/i`) → still "offset 2"; call `plannerProps.onGroceryListGenerated(fixture)` in
  `act` (lands on Groceries), switch back to Meal → still "offset 2". Reset the captured
  `week` in `beforeEach`. Confirm it fails.
- [x] Green (`M4I.tsx`): `import { usePlannerWeek } from '@/hooks/usePlannerWeek';` then
  `const plannerWeek = usePlannerWeek();` beside the other state, with a comment that it is
  held here so the selected week survives tab switches (the planner unmounts on each) and
  resets on reload and after 5 idle minutes; pass `week={plannerWeek}` to **both**
  `<MealPlanner>` render sites (case `'meals'` and `default`).
- [x] Run `npx vitest run frontend/components` plus `npm run typecheck && npm run lint`; all
  green. - COMPLETE (2026-12-13)
  Review triage: focus moves to Next week when "This week" unmounts while focused (assumed: dd-policy, dd-261213-096); in-flight Generate error after a week change left per DD-20.

### 7. Day labels follow the selected week (DD-7)
The grid's Days column shows each day's date under its weekday, and `getMealPlan` puts each
row on its own weekday (DD-21).

**To-do:**
- [x] Red (`MealPlanGrid/__tests__/MealPlanGrid.test.tsx`): rendering with
  `renderGrid({ dateWeekStartsWith: new Date(2026, 8, 6) })` (local midnight Sun Sep 6 2026; the
  file's `WEEK_START` is UTC midnight, which is Sat Sep 5 in a US time zone) the Days column
  shows "Sunday" with "9/6" and "Saturday" with "9/12"; rerendering with
  `dateWeekStartsWith: new Date(2026, 8, 13)` shows "9/13" … "9/19". Confirm it fails.
- [x] Green (`MealPlanGrid/_MealPlanGrid.tsx`): under `<p className="font-medium">{dayOfWeek}</p>`
  add `<p className="text-sm text-gray-400">{dayjs(addDays(dateWeekStartsWith, dayIndex)).format('M/D')}</p>`,
  and make the day cell's flex container `flex-col` so the two lines stack (`flex flex-col
  items-center justify-center`). Import `dayjs` from `'dayjs'` (the file has no dayjs import
  yet) and `addDays` from `@/lib/weeks` (DD-13;
  `MealPlanCell` keeps its own date math, unchanged). Confirm the grid test passes and the planner
  suite is still green (`npx vitest run frontend/components/MealPlanner`).
- [x] Red (DD-21): create
  `frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/DataFunctions.test.tsx`
  (the file does not exist yet) for `getMealPlan`. Build wire rows as `APIFunctions.test.tsx`'s
  `wireRow` does: the API sends `date` as a `'YYYY-MM-DD'` string while `MealPlan.date` is typed
  `Date`, so `{ id: 1, date: '2027-01-01', mealOfDay: 'Dinner', recipe_id: 1, user_id: 1, leftover: false } as unknown as MealPlan`.
  Cases: a `'2027-01-01'` Dinner row is returned for `getMealPlan([row], 'Friday', 'Dinner')`
  and not for `'Saturday'` (`toBeNull()`); a `'2026-12-13'` row matches `'Sunday'`; the
  UTC-midnight `Date` fixture `new Date('2026-09-06T00:00:00Z')` (as `CREATED_MEAL_PLAN` in
  `MealPlanner.test.tsx` uses) still matches `'Sunday'`. Run
  `npx vitest run frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/DataFunctions.test.tsx`
  and confirm the 1 January case fails (the current code puts it on Saturday in a US zone).
- [x] Green (`_MealPlannerFunctions/DataFunctions.tsx`, `getMealPlan`): replace the four lines
  that mix UTC and local getters
  (`const year = cellDate.getUTCFullYear();`, `const month = cellDate.getMonth();`,
  `const cellDay = cellDate.getDate();`, `const mealPlanDay = new Date(year, month, cellDay + 1);`)
  with
  `const mealPlanDay = new Date(cellDate.getUTCFullYear(), cellDate.getUTCMonth(), cellDate.getUTCDate());`
  plus a comment: the API's `'YYYY-MM-DD'` parses as UTC midnight, so the UTC fields are the
  stored calendar date in any zone. Rerun the DataFunctions test and
  `npx vitest run frontend/components/MealPlanner`; all green. `npm run typecheck && npm run lint` stay clean. - COMPLETE (2026-12-13)
  Review: one minor finding (grid test's rerender duplicated renderGrid's props) fixed with a shared `grid()` helper.

### 8. Verify All Tests Pass

Run the full test suites to confirm nothing is broken:

**To-do:**
- [x] If `backend/.venv` does not exist in this worktree, run from the repo root
  `ln -s /home/rmila/Code/meals4irl/backend/.venv backend/.venv` (DD-16; the main checkout's venv
  has `bin/pytest`). The link is ignored: `.git/info/exclude`, shared by every worktree, lists
  `backend/.venv` (`git check-ignore -v backend/.venv` prints that rule). Revert with
  `rm backend/.venv`. Tick as N/A when the venv already exists. - DONE (2026-12-13): link created; `git check-ignore -v` shows `.git/info/exclude:7`.
- [x] Run `cd backend && .venv/bin/pytest` and confirm all backend tests pass (five expected
  skips; no backend file changed: `git diff --name-only main -- backend` prints nothing). - 773 passed, 5 skipped; backend diff empty.
- [x] Run `npm run test` and confirm all vitest tests pass (more than the 623 baseline). - 50 files, 717 tests passed.
- [x] Run `npm run typecheck && npm run lint` and confirm zero errors. - both clean.
- [x] Check the Expected end state greps: `grep -rn "TODO: setDateWeekStartsWith" frontend`
  prints nothing; `grep -rln "useIdleReset\|useMidnightClock" frontend` lists the two hooks,
  their tests and `usePlannerWeek.ts`; `grep -n "usePlannerWeek" frontend/components/M4I.tsx`
  hits; `grep -n 'aria-label="Previous week"\|aria-label="Next week"' frontend/components/MealPlanner/_MealPlanner.tsx`
  hits twice. - all four as expected (lines 206, 216).
- [x] Investigate and fix any failures before marking the plan finished. - none to fix. COMPLETE (2026-12-13)

## Manual checks (for the user, not the executor)
Read these at `/run-feature`'s merge gate, beside its verification brief (DD-22). They are not
executor boxes. The brief's "Still needs you" block for a UI change starts the app and follows
each Expected-end-state behavior; no skill copies this section into it, so it reaches the user
from this plan, which the PR diff lists.
Run these in this worktree with `npm run dev:all:lan` (or `npm run dev:all` on the desktop); its
backend runs `backend/.venv/bin/uvicorn`, so step 8's venv link must exist. This worktree has no
`backend/M4I.db`, so the backend creates and seeds its own throwaway copy here (`.gitignore`'s
`*.db*` ignores it); the real household database in the main checkout is never touched. The
checks write only to that throwaway copy: Generate inserts, raises or resets that week's
grocery-list lines; a Dinner pick adds one MealPlan row per user; confirming leftovers adds
leftover Lunch rows; re-running Generate re-applies the same shortfall. Afterwards, stop the
servers and delete `backend/M4I.db` from THIS worktree only (never the main checkout's).
- On a phone (`npm run dev:all:lan`), the header row fits and wraps cleanly with the arrows,
  label, "This week" and Generate; each control is comfortably tappable.
- Leave the planner on another week for 5 minutes untouched: it returns to the current week. With
  the create-recipe modal or the leftover dialog open, it does not.
- Next week → Generate → the Groceries tab shows next week's lines; back on Meals the planner is
  still on next week.

## Status
finished: true
