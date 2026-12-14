# Review: Planner week selector (F33)

## Review — 2026-12-13
Plan snapshot: /home/rmila/Code/meals4irl-wt-planner-week-selector plans/planner-week-selector/planner-week-selector.md blob cad01068dd476a4e458ee01df85005fbb723c331

### Summary
The design is sound and the step order holds: steps 1–4 only add code, step 6 lands the
required `week` prop, the M4I wiring and every planner render site in one commit, and step 7 is
independent. Several prescribed to-dos would not pass their own gates as written: an early
`useEffect` import, a non-stable test mock, a UTC test fixture, clock-set-after-mount rollover
tests, a missed call site and a wrapper that does not typecheck. All are fixable in the plan text.
Needs changes, then ready.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 5 major, 0 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 1 major, 2 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 3 major, 1 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 4 major, 5 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 2 major, 5 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 6 major, 6 minor |

### Findings

#### Major (should fix)
- **[Step 5] `useEffect` imported a step early** _(#1, #3, #4, #6)_: step 5 adds `useEffect` to
  `_MealPlanner.tsx`'s React import, but its first use is step 6's week-change effect;
  `noUnusedLocals` and `@typescript-eslint/no-unused-vars` fail step 5's typecheck and lint gate.
- **[Step 5] `loadMealPlans` mock rebuilt per render** _(#1, #2, #3, #4, #5, #6)_: an inline
  `vi.fn()` in `makeProps` changes identity on each rerender, so the "same Date does not call it
  again" case fails; the swap also leaves dead `let` setters, the `MealPlan` type import and the
  `fetchMealPlans` import, and the "gives fetchMealPlans the setters…" test asserts the old wiring.
- **[Step 5] Missed `handleMealSelect` call site** _(#1, #3)_: the `handleMealSelect failure
  logging` describe passes the old args object; typecheck fails (vitest alone would not).
- **[Step 5] `setLoading` wrapper does not typecheck** _(#2)_: `(loading: boolean) => void` is not
  assignable to `LoadingSetter` (`Dispatch<SetStateAction<boolean>>`); verified with `tsc`. → DD-1.
- **[Step 5] Bare `APIFunctions.tsx` is ambiguous** _(#4)_: two files share the name
  (`_M4IFunctions/`, `_MealPlannerFunctions/`).
- **[Step 7] UTC test fixture** _(#1, #4, #5)_: `MealPlanGrid.test.tsx`'s `WEEK_START` is UTC
  midnight, Sat Sep 5 locally, so "9/6" never renders.
- **[Steps 2, 4] Rollover tests set the clock after mount** _(#1, #5, #6)_: the midnight timer is
  armed at mount, and `vi.setSystemTime` afterwards does not bring it forward (verified in-repo);
  advancing the real span fires the 5-minute idle reset first.
- **[Step 2] Sleep or frozen tab across Sunday midnight** _(#6)_: the clock never re-reads the
  date on wake, so the wall-clock idle reset snaps to last week. → DD-8.
- **[Step 8] No `backend/.venv` in this worktree** _(#6)_: the pytest gate and `dev:all:lan`
  fail. → DD-7.
- **[Manual checks] Unnamed live writes** _(#6)_: Generate and a dinner pick write rows; the
  plan names neither the writes nor the database. → DD-9.

#### Minor (nice to fix)
- **[Step 6] `getMealPlansDateBounded` needs an unconditional default after `mockReset`** _(#2, #5)_.
- **[Step 6] Stale-response test must resolve each deferred inside `act`** _(#5)_, as
  `Pantry.test.tsx`'s race test does, or it passes without a guard.
- **[Step 6] M4I stub's props type lacks `week`** _(#3)_: `props.week.next` is TS2339/TS18048.
- **[Step 3] Ported header comment claims a live-refresh trigger meals4irl lacks; no port
  attribution; 2-space indent** _(#4)_.
- **[Step 3] `openDialog.ts` comment states an app-wide rule four modals break** _(#4, #6)_.
- **[Step 3] Three reference `useIdleReset` cases omitted** _(#4)_. → DD-2.
- **[Steps 3, 6] Literal ARIA ids while the repo's dialogs use `useId()`** _(#4)_. → DD-3.
- **[Step 7] Inline date rule instead of a shared helper** _(#4)_. → DD-4.
- **[Step 6] No test pins DD-2's "modal stays open"** _(#5)_. → DD-5.
- **[Step 1] DST cases are meaningful only in a US DST zone** _(#5)_. → DD-6.
- **[Step 6] Old week's generate error survives a week change** _(#6)_. → DD-10.
- **[Step 6] Generate in flight across a week change** _(#6)_. → DD-11.

#### Descriptive (deferred to final cleanup)
- DD-9 (plan): "This week" is named by its visible text; say so against the spec's "labelled".
- Risk (d): "note it in F21's section at fold-back" duplicates META-PLAN's coupling and has no carrier.
- Anchor lint: `file:NNN` line citations in Research Findings and to-dos.

### Verification Gaps
- **Step 6**: the stale-response test proves nothing unless each deferred resolves inside `act`
  before the negative assertion (mechanical fix 8).

### To-Do: Mechanical Fixes (auto-applied)
Applied by one sequential fixer rather than one fixer per finding: most edits touch the same
to-do lines in steps 5–7, and parallel edits to one file would collide.
- [x] M1 Step 5/6: move the `useEffect` import to step 6 _(applied by fixing subagent)_
- [x] M2 Step 7: local-midnight `dateWeekStartsWith` in the day-label test _(applied by fixing subagent)_
- [x] M3 Steps 2/4: set the clock before `renderHook`; offset-1 via `next()` after render; advance exactly 60_000 ms _(applied by fixing subagent)_
- [x] M4 Step 5: rewrite the `handleMealSelect failure logging` call site too _(applied by fixing subagent)_
- [x] M5 Step 5: stable `loadMealPlans` mock; delete dead setters, imports and the old setters test _(applied by fixing subagent)_
- [x] M6 Step 6: `mockReset()` plus an unconditional `mockResolvedValue([])` default _(applied by fixing subagent)_
- [x] M7 Step 5: qualify `APIFunctions.tsx` / `APIFunctions.test.tsx` paths _(applied by fixing subagent)_
- [x] M8 Step 6: resolve each deferred inside `act` in the stale test _(applied by fixing subagent)_
- [x] M9 Step 6: type the M4I stub's props with `week: PlannerWeek` _(applied by fixing subagent)_
- [x] M10 Step 3: header comment without the live-refresh clause, port attribution, 4-space indent _(applied by fixing subagent)_
- [x] M11 Step 3: reword the `openDialog.ts` comment; point at the reference file, not Research Findings _(applied by fixing subagent)_

#### Whole-document re-run
- [x] Step 3: the "latest onIdle" case rerenders with a new callback at 600 and asserts only the new one fires at 1000 (a `[onIdle]`-dependency mutant survived the old case) _(applied by whole-document re-run)_
- [x] Step 5: APIFunctions test rewrite maps each refetch count and call-order read onto `reloadMealPlans`, and drops the two `setError` assertions the functions no longer receive _(applied by whole-document re-run)_
- [x] Step 7: import `dayjs` from 'dayjs' (lib/weeks does not re-export it) _(applied by whole-document re-run)_
- [x] Step 3: the CreateRecipeModal "Edit Recipe" case is unconditional, inside `describe('CreateRecipeModal edit mode')` _(applied by whole-document re-run)_

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| Phase 0 tools | 1 | npx, npm, git, grep, ln, rm, cd, .venv/bin/pytest | all present; venv handled by Step 8's link to-do |
| Stale refs | 7 | removed ids, `mealPlanFetchSetters`, `findDateWeekStartsWith`, bare `APIFunctions.tsx` | every remaining hit intended |
| Step 8 greps | 3 | current tree and the prototype-implemented tree | reach their stated results |
| Forward refs | 6 | Steps 1-7 implemented in order, `tsc` after each | none (after the Step 7 import fix) |
| M1 | 1, 7 | Step 5 then Step 6 imports | no unused import; lint 0 |
| M2 | 1, 2, 3, 7 | grid test with local and UTC fixtures | local passes (9/6..9/19); UTC shows 9/5 |
| M3 | 1, 2, 3, 7 | hook tests; mutant with clock set after mount | pass; mutant fails |
| M4 | 1, 7 | Step 5 Green then `tsc` | exactly the 4 listed call-site groups error |
| M5 | 1, 2, 3, 6, 7 | useApplyHooks test; fresh-mock and dropped-dep mutants | tsc/lint 0, 9/9 pass; mutants fail |
| M6 | 1, 2, 3 | MealPlanner.test with reset + default | 28/28 pass; defensive (no mutant detects it today) |
| M7 | 1, 7 | both APIFunctions paths | every hit qualified |
| M8 | 1, 2, 3 | stale test; `isLatest: () => true` mutant | pass; mutant fails |
| M9 | 1, 2, 6 | M4I stub typing; un-lifted state mutant | tsc 0, 8/8; mutant fails |
| M10/M11 | 1, 7 | comments vs chores4irl reference | consistent with DD-1 |
| DD-10 | 1, 7 | widened `setLoading`, import dropped | compiles; lint 0 |
| DD-11 | 1, 2, 3 | ported cases; 4 hook mutants | pass; all mutants fail after the re-run fix |
| DD-12 | 1, 8 | useId ids | dialog named; describedby equals label id |
| DD-13 | 1, 6 | addDays incl. DST | pass |
| DD-14 | 1, 2 | modal-stays-open; effect-closes-modal mutant | pass; mutant fails |
| DD-15 | 1 | host zone | America/New_York |
| DD-16 | 1, 4 | `ln -s`, check-ignore, pytest, `rm` | ignored; 773 passed, 5 skipped; N/A tick form present |
| DD-17 | 1, 2 | wake re-check; no-op and always-new mutants | pass; mutants fail |
| DD-18 | 1 | throwaway DB, `*.db*` ignore | consistent |
| DD-19 | 1, 2, 7 | generate error clears; mutant | pass; mutant fails |
| DD-20 | 1 | Risk (d) note | consistent |
| Steps 1-7 | 1 | full prototype: `npm run test`, typecheck, lint | 682 tests pass; 0 errors; prototype deleted |

### Design Decisions (awaiting user input)

#### DD-1: [Step 5] Type of the silent-refetch `setLoading` wrapper
**Context:** the wrapper is not assignable to `LoadingSetter`.

| # | Option | Trade-off |
|---|---|---|
| 1 | Widen `PlannerStatusSetters.setLoading?` to `(loading: boolean) => void` | Callers only pass booleans; setters and mocks still fit; verified with `tsc` |
| 2 | Full `Dispatch` wrapper | Adds an updater branch no caller uses |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (asked, dd-261213-049)

#### DD-2: [Step 3] Port the three omitted reference `useIdleReset` cases
| # | Option | Trade-off |
|---|---|---|
| 1 | Add them (visible `visibilitychange` does not re-arm; rerender does not re-arm; restart counts from the held deadline) | Catches an `[onIdle]` dependency that M4I's frequent renders would turn into a never-firing reset |
| 2 | Keep the list | Fewer tests |

**Labels:** kind=triage category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261213-050)

#### DD-3: [Steps 3, 6] How the new ARIA ids are generated
| # | Option | Trade-off |
|---|---|---|
| 1 | `useId()` in CreateRecipeModal and MealPlanner | Matches ConfirmDialog and AttachBarcodeModal |
| 2 | Literal ids | Single-instance components; matches the planner's existing literal ids |

**Labels:** kind=dd category=naming-structure reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (asked, dd-261213-051)

#### DD-4: [Steps 1, 7] Shared `addDays` helper
| # | Option | Trade-off |
|---|---|---|
| 1 | Export `addDays` from `lib/weeks.ts`, build `addWeeks` on it, use it for day labels | One date rule; MealPlanCell left alone |
| 2 | Inline | A third date rule |

**Labels:** kind=dd category=naming-structure reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (asked, dd-261213-052)

#### DD-5: [Step 6] Test that a week change keeps the create-recipe modal open
| # | Option | Trade-off |
|---|---|---|
| 1 | Add the test | Catches a `closeAllPanels` implementation of the week-change effect |
| 2 | Accept the gap | Comment only |

**Labels:** kind=triage category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261213-053)

#### DD-6: [Step 1] DST cases depend on the host zone
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept; comment that the cases assume a US DST zone | Meaningful on the dev machine (America/New_York) |
| 2 | Pin `TZ` for vitest | Changes every test run's zone |

**Labels:** kind=triage category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261213-054)

#### DD-7: [Step 8] Backend venv in this worktree
| # | Option | Trade-off |
|---|---|---|
| 1 | Symlink `/home/rmila/Code/meals4irl/backend/.venv` to `backend/.venv` when missing (ignored; revert `rm backend/.venv`) | The gate and `dev:all:lan` run unchanged |
| 2 | Call the main checkout's pytest by absolute path | Manual checks still lack a venv |

**Labels:** kind=dd category=ops-infra reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261213-055)

#### DD-8: [Step 2] Date re-check on wake
| # | Option | Trade-off |
|---|---|---|
| 1 | `useMidnightClock` re-reads the date on `visibilitychange` (visible) and `pageshow`, keeping the same `Date` when the day has not changed; with a test | Fixes the stale-week-after-sleep edge F33 exists to fix |
| 2 | Accept with a note | Last week shows until the late timer fires or a reload |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (asked, dd-261213-056)

#### DD-9: [Manual checks] Where the live-writing manual checks run
| # | Option | Trade-off |
|---|---|---|
| 1 | This worktree, against its own seeded, gitignored `backend/M4I.db` (deleted afterwards), with each write listed | Real household data untouched |
| 2 | Real `M4I.db` after an online backup | Test rows to clean up by hand |

**Labels:** kind=dd category=destructive reversible=costly rework=low · Recommended: 1

**Chosen:** 1 (asked, dd-261213-057)

#### DD-10: [Step 6] Clear the generate error on a week change
| # | Option | Trade-off |
|---|---|---|
| 1 | `setGenerateError(null)` in the week-change effect, with a test | Consistent with the leftover notice |
| 2 | Leave it | Reads as a failure for the week now shown |

**Labels:** kind=dd category=ux reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (asked, dd-261213-058)

#### DD-11: [Step 6] Generate in flight across a week change
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept with a prose note: it finishes for the week it was tapped on | Same-user race, recoverable; list correct for the tapped week |
| 2 | Disable the week controls while generating, with a test | Extra UI state |

**Labels:** kind=dd category=ux reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (asked, dd-261213-059)

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3 read `_MealPlanner.tsx`, `useApplyHooks.test.tsx`, `eslint.config.js`, `shared/tsconfig.app.json` |
| Type annotations | [x] | #1, #2 ran `tsc` on the wrapper and stub types |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced `fetchMealPlans`, `handleMealSelect`, `addLeftoverLunches`, Generate |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 read every planner, grid, M4I and hook test file; ran throwaway timer tests |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6: no backend change; every `HandleMealSelectArgs` / `MealPlanner` caller listed |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4: no new package (dayjs only); lint and tsconfig read |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 read CLAUDE.md, memory index, `frontend/hooks/`, `frontend/lib/` |

## Review — 2026-12-13 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl-wt-planner-week-selector plans/planner-week-selector/planner-week-selector.md blob 22555f1d3634d9c402444bc955d8f5cd4e53ad51

### Summary
Every reviewer passed: 0 critical, 0 major. Each Pass 1 fix was re-verified against the code.
The remaining findings are minor: two test cases with a weak DST setup, imports the test to-dos
don't list, steps without a typecheck gate, four missing tests, a pre-existing date bug that F33's
day labels expose, and an in-flight meal pick across a week change. Ready after this pass's fixes.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 2 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 1 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 3 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 1 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 3 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 2 minor |

### Findings

#### Minor (nice to fix)
- **[Step 1] March "DST" cases never cross the spring-forward change** _(#1)_: Mar 7+1 and Mar 1+7
  end at midnight on Mar 8, before 02:00, so naive millisecond arithmetic also passes them.
- **[Step 6] Test imports and the week-change effect's placement are unstated** _(#1, #4)_.
- **[Steps 2, 3, 4, 7] No typecheck/lint gate** _(#3)_: vitest and `vite build` check neither.
- **[Step 7] `getMealPlan` mixes UTC and local getters** _(#2)_: a 1 January row lands in the
  wrong weekday row in a US zone (pre-existing; F33's labels expose it). → DD-1.
- **[Step 8] "Copy Manual checks into the final report" never reaches the user** _(#3, #6)_. → DD-2.
- **[Step 4] No test pins `start` identity across a non-Sunday midnight** _(#5)_. → DD-3.
- **[Step 6] "Previous week" is never clicked in a component test** _(#5)_. → DD-4.
- **[Step 5/6] No test of the silent reload clearing a superseded placeholder** _(#5)_. → DD-5.
- **[Step 6] A meal pick in flight across a week change** _(#6)_: its tail opens a leftover offer
  and runs `closeAllPanels` on the new week. → DD-6.

#### Descriptive (deferred to final cleanup)
- Step 5: the comment above the deleted fetch-setter objects, and `HandleMealSelectArgs`'
  `setLeftoverError` comment comparing it with `setError`, go stale.

### To-Do: Mechanical Fixes (auto-applied)
- [x] N1 Step 1: March DST cases start on Mar 8 (Mar 8+1 → Mar 9; Mar 8 + 1 week → Mar 15) _(applied by fixing subagent)_
- [x] N2 Step 6: list the test file's new imports; place the week-change effect after the `generateError` state _(applied by fixing subagent)_
- [x] N3 Steps 2, 3, 4, 7: end with `npm run typecheck && npm run lint` stay clean _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### DD-1: [Step 7] Fix `getMealPlan`'s date parsing
| # | Option | Trade-off |
|---|---|---|
| 1 | Fix in step 7: `new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())`, plus a DataFunctions test | One line; checked in-repo |
| 2 | Separate intake at fold-back | Labels show the misplaced row meanwhile |

**Labels:** kind=dd category=scope reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (asked, dd-261213-087)

#### DD-2: [Step 8] How the Manual checks reach the user
| # | Option | Trade-off |
|---|---|---|
| 1 | Replace the to-do with a note: `/run-feature`'s merge-gate brief carries these checks | No dead box |
| 2 | Keep the to-do | Nothing relays it |

**Labels:** kind=triage category=process-rule reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261213-088)

#### DD-3: [Step 4] Test that a non-Sunday midnight keeps `start`'s identity
**Labels:** kind=triage category=testing reversible=yes rework=low · Recommended: add it

**Chosen:** add it (assumed: dd-policy, dd-261213-089)

#### DD-4: [Step 6] Click "Previous week" in a component test; `onClick={week.next}` stated
**Labels:** kind=triage category=testing reversible=yes rework=low · Recommended: add it

**Chosen:** add it (assumed: dd-policy, dd-261213-090)

#### DD-5: [Step 6] Race test: a silent reload clears a superseded placeholder
**Labels:** kind=triage category=testing reversible=yes rework=low · Recommended: add it

**Chosen:** add it (assumed: dd-policy, dd-261213-091)

#### DD-6: [Steps 5, 6] Meal pick in flight across a week change
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept with a prose note | Sub-second race, recoverable |
| 2 | Guard the tail by week: skip the leftover offer and `closeAllPanels` when the week changed since the tap, with a deferred-create test | A real guard |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1

**Chosen:** 2 (asked, user's choice over the recommendation, dd-261213-092)

### Verdict
[ ] Ready to proceed as-is
[x] Proceed after minor fixes
[ ] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3, #4 |
| Type annotations | [x] | #1 |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced every fetch path and the generate path |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 ran mutants against throwaway prototypes |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6 |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #3, #4 |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 |

### Descriptive cleanup: 16 fixed, 0 dropped

### Missed-Finding Root Causes
Pass 1 (snapshot blob cad01068…) examined this plan text and let these through. Pass 2 found them.

| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| March DST cases never cross the 02:00 change | minor | subagent-5:verification | verification_stopped_at_text | Asserted values were checked; whether a naive implementation also passes was not | maybe | not logged (review due: critical only) |
| No test pins `start` identity across a non-Sunday midnight | minor | subagent-5:verification | verification_stopped_at_text | Mutant probe covered the identity case only without a clock change | maybe | not logged (review due: critical only) |
| "Previous week" never clicked in a component test | minor | subagent-5:verification | verification_stopped_at_text | Handler bindings not mutated | maybe | not logged (review due: critical only) |
| No test of the silent reload clearing a superseded placeholder | minor | subagent-5:verification | verification_stopped_at_text | Wrapper's motivating case had no test | maybe | not logged (review due: critical only) |
| `getMealPlan` Jan 1 weekday bug exposed by day labels | minor | subagent-2:full-stack-trace | incomplete_reads | Read path's date parsing not traced against the new labels | no | not logged (review due: critical only) |
| Meal pick in flight across a week change | minor | subagent-6:completeness | scoped_too_narrowly | Race reviewed for fetches only, not the pick's tail | no | not logged (review due: critical only) |

### Plan-Creator Misses
| Finding | Severity | Unit | Ledger id |
|---|---|---|---|
| Missed the `handleMealSelect failure logging` test call site | major | research-2:dependency-impact | not logged (review due: critical only) |
| `MealPlanGrid.test.tsx`'s `WEEK_START` is a UTC fixture | major | research-4:test-infra | not logged (review due: critical only) |

Step 7: skipped (nested; caller reviews assumed decisions)
