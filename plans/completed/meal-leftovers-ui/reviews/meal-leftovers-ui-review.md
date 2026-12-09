# Review: Abbreviation + leftover UI (F30)

## Review — 2026-12-07
Plan snapshot: /home/rmila/Code/meals4irl plans/meal-leftovers-ui/meal-leftovers-ui.md blob 5206daca297d6304e9212fef3932c60fafe82c02

### Summary
The plan is sound in structure: ordering, types, wire shapes, date math and query names all checked out in-repo. Two prescribed tests could not go green as written: Step 3's create-path tests left `getRecipes` unstubbed, and Step 5's Save case rendered with `recipeKinds=[]`, so the controlled required select blocked submit (verified in jsdom). Five reviewers independently flagged them, and both are fixed mechanically. Seven design decisions came out of the pass (create-mode duplicate, empty title, canonical refresh, mixed slot, two test gaps, live-data manual checks). The verdict is: needs changes, and those changes are applied in this pass.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 2 major, 1 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 3 major, 2 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 2 major, 1 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 2 major, 2 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 4 major, 5 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 2 major, 4 minor |

### Findings

#### Major (should fix)
- **[Step 3] New create-path tests never reach `createRecipe`** _(Subagents #1, #2, #3, #4, #5, #6)_: create mode awaits the `getRecipeID` pre-check (`recipesAPI.getRecipes()` then `.find`) before `createRecipe`. The file's `beforeEach` only runs `vi.clearAllMocks()`, which keeps earlier rejections, and a bare `vi.fn()` returns undefined, so tests (a)-(c) fail in Green.
- **[Step 5] Planner Save case cannot submit** _(Subagents #1, #3, #4, #5, #6)_: `renderPlanner` hard-codes `recipeKinds={[]}`. The edit-mode select is controlled and `required`, and with no option for kind 1 jsdom blocks the submit (throwaway probes ran in-repo and were deleted).
- **[Step 3] Duplicate create closes silently** _(Subagents #2, #6)_: the pre-check finds the title and closes the modal with no error, so DD-6's "Recipe already exists." is unreachable in create mode. → pass1-DD-1.
- **[Step 4] Edit mode can PUT an empty title** _(Subagents #2, #6)_: the title input is not required, and backend `RecipeUpdate` rejects only null, so a blanked title is stored. → pass1-DD-6 (rule U16).
- **[Step 5] Reset tested only via Escape** _(Subagent #5)_: if CreateRecipeModal kept receiving the raw setter, X/Cancel/Save would leave edit mode set, and no test would fail. → pass1-DD-4.
- **[Step 2] Grid→cell `leftover` threading untested** _(Subagent #5)_: MealPlanGrid.test's cell mock ignores props. → pass1-DD-5.
- **[Manual checks] Live-data writes not named** _(Subagent #6, safety)_: the owner checks write to `backend/M4I.db`. → pass1-DD-7.

#### Minor (nice to fix)
- **[Step 5] Queries** _(#1, #4, #5)_: the modal has no dialog role, so use `getByRole('heading', …)`, and assert the panel's h2 for `Cod Bake`.
- **[Step 5] MealSelectionPanel mock extension is required, not "if needed"** _(#6)_.
- **[Step 1] `RecipeUpdate` should be an `interface` with the sibling wire-mirror comment** _(#4)_.
- **[Step 6] `confirm` spy belongs in a describe-level `beforeEach`** (cases (d)/(g) assert not called) _(#5)_; **the `handleMealSelect` call shape (recipe 4) must be stated** _(#5)_.
- **[Step 4] Case (b) should resolve a distinct `saved` object and assert it** _(#5)_.
- **[Step 5] Canonical view stale after a save** _(#2)_. → pass1-DD-2.
- **[Step 2] A mixed lunch slot shows the first row** _(#2)_. → pass1-DD-3.

#### Descriptive (deferred to final cleanup)
- [Step 5] The PanelSetters note wrongly says `handleChangeMeal` calls the setter _(#3)_: fixed in 5b with the mechanicals.
- [Step 5] The Verify note implies the useApplyHooks test proves wrapper stability _(#5)_: fixed in 5b with the mechanicals.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 3: each new create-path test stubs `getRecipes.mockResolvedValue([])`; (c) uses a never-settling `createRecipe` and `waitFor` _(applied by fixing subagent)_
- [x] Step 5: `renderPlanner(onGroceryListGenerated?, recipeKinds = [])`; the edit tests pass kind 1 and mock `getRecipes`/`getMealPlansDateBounded`/`getRecipe` so a filled cell opens the panel _(applied by fixing subagent)_
- [x] Step 5: heading-role queries; panel h2 for `Cod Bake` _(applied by fixing subagent)_
- [x] Step 5: MealSelectionPanel mock gains a `New recipe` button _(applied by fixing subagent)_
- [x] Step 1: `export interface RecipeUpdate` with the sibling comment _(applied by fixing subagent)_
- [x] Step 6: describe-level `confirmSpy` in `beforeEach`; explicit `handleMealSelect(…, 4)` / `(…, 4, 9)` call shape with a local-time week start _(applied by fixing subagent)_
- [x] Step 4: case (b) resolves and asserts `saved` _(applied by fixing subagent)_
- [x] Step 5: PanelSetters caller note and the useApplyHooks Verify note corrected _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### pass1-DD-1: [Step 3] Create-mode duplicate title
**Context:** the pre-check silently closes the modal on a duplicate title, which contradicts DD-6/U7.

| # | Option | Trade-off |
|---|---|---|
| 1 | Drop the pre-check; rely on the POST 409 | One path; rewrite two spinner tests |
| 2 | Keep the pre-check; on a match show "Recipe already exists." and keep the modal open | No test rewrites; add a test |
| 3 | Leave as is | Silent close persists |

**Labels:** kind=dd category=error-handling reversible=yes rework=low · Recommended: 1

**Chosen:** 2. Keep the pre-check and show the error (asked, dd-261207-012) → plan DD-8

#### pass1-DD-2: [Step 5] Canonical view stale after save
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept + prose note | Toggling refreshes |
| 2 | Key `CanonicalView` on id+title+abbreviation | A save remounts and refetches it |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1

**Chosen:** 2. Remount on save (asked, dd-261207-013) → plan DD-9

#### pass1-DD-3: [Step 2] Mixed lunch slot shows its first row
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept + prose note | Per-user cells out of scope |
| 2 | Prefer a non-leftover row | Extra grid logic |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1

**Chosen:** 1. Accept + note. The owner adds: at the fold-back, capture a new feature (via `/new-feature`) for a per-user meal split (asked, dd-261207-014) → plan DD-10

#### pass1-DD-4: [Step 5] Test the Cancel close path
| # | Option | Trade-off |
|---|---|---|
| 1 | Add a Cancel-path integration case | Catches the raw-setter wiring |
| 2 | Escape-only + note | Gap stays |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261207-015) → plan DD-11: the case closes the panel with its own X, not Escape, since Escape resets through the wrapper and would hide the defect

#### pass1-DD-5: [Step 2] Grid→cell threading test
| # | Option | Trade-off |
|---|---|---|
| 1 | The MealPlanGrid.test cell mock exposes `data-leftover`; new test | Direct |
| 2 | End-to-end in MealPlanner.test | Heavier fixtures |
| 3 | Grep only | Misses wrong expressions |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261207-016) → plan DD-12, with a non-leftover Dinner row so `leftover={!!mealPlan}` also fails

#### pass1-DD-6: [Steps 3–4] Empty title
**Context:** settled by rule U16 (ux-conventions.md): `noValidate`, trim input, a whitespace-only value counts as empty, the app's own messages.

**Labels:** kind=dd category=ux-convention reversible=yes rework=low · rule U16

**Chosen:** the form gets `noValidate`; submit trims the title; an empty title shows "Enter a recipe title." and an unset kind shows "Choose a recipe kind.", both through DD-6's in-modal error, with no request sent (assumed: dd-policy, dd-261207-017, rule U16) → plan DD-13

#### pass1-DD-7: [Manual checks] Live-data writes (safety)
| # | Option | Trade-off |
|---|---|---|
| 1 | Real data, name the writes, run once | Data kept as real plans |
| 2 | Test data + revert via DELETE | Cleanup work |

**Labels:** kind=dd category=destructive reversible=costly rework=low · safety, no Recommended

**Chosen:** 1. Real data, name the writes (asked, dd-261207-018) → plan DD-14

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3 read eslint.config.js, shared/tsconfig; no dead imports |
| Type annotations | [x] | #1 verified the MealPlanTypes and PanelSetters widening |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced 404/409/422 → APIError.message |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 read every touched test file, plus throwaway probes |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6: frontend-only; no schema change |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4: no new packages or env vars |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4: `_` entry files, `@/` imports, sibling `__tests__` |

#### Whole-document re-run (Pass 1)
- [x] Step 6 (b) also asserts `confirmSpy` called once; (d) asserts `getMealPlansDateBounded` called twice; Run line now says every new case except (g) must fail ((g) is a regression guard) _(applied by whole-document re-run)_
- [x] Step 4 (b) asserts identity `expect(onRecipeSaved.mock.calls[0][0]).toBe(saved)` so a deep-equal merged copy cannot pass _(applied by whole-document re-run)_
- Manual-checks carrier (DD-14): no skill relays the plan's Manual checks; `/run-feature` (this run's orchestrator) carries them into its Phase B verification brief.

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| M1 Step 3 getRecipes stub / (c) pending | 1, 2 | Red tests typed from the plan vs current modal and a throwaway Green copy; mutant without stub after a poisoned getRecipes | Red fails, Green passes; stub is load-bearing (clearAllMocks keeps impls) |
| M2 Step 5 renderPlanner(…, recipeKinds) | 1, 2, 7 | Planner Escape/Cancel/Save cases vs real planner and Green copy; existing 9 planner tests with new signature | 3/3 Red fail, 3/3 Green pass; existing 9 pass |
| M3 Step 5 heading queries | 1, 2 | Green copy; mutant `getByText('Baked Cod')` | All resolve; mutant fails on multiple matches |
| M4 Step 5 New-recipe mock | 1, 2 | Mutants: raw setter to modal / to panelSetters | Each fails exactly its own case (Cancel / Escape) |
| M5 Step 1 RecipeUpdate interface | 1, 2 | `npx tsc --noEmit … check.ts` with Step 4 payload; non-exported mutant | TSC_OK; mutant TS2459 |
| M6–M7 Step 6 confirmSpy / call shape | 1, 2, 8 | Throwaway Green `offerLeftoverLunch` + cases (a)–(i) vs Green and real code | 9/9 Green; after fixes 8 fail on current code, (g) guard |
| M8 Step 4 (b) saved | 2 | Deep-equal merged-copy mutant | Failed check → fixed to identity assertion |
| M9–M10 Step 5 notes | 1, 7 | grep of UIFunctions / useApplyHooks.test | Claims true; no stale text |
| DD-8 pre-check error | 1, 2, 6, 8 | Modal tests (a)–(g) vs current and Green copy; old-behaviour mutant; existing 4 tests vs Green | 10/10 Red fail, 10/10 Green pass; mutant fails only (d); existing 4 pass |
| DD-9 CanonicalView key | 1, 2, 7 | RecipePanel.test vs current and keyed copy | Fails unkeyed, passes keyed |
| DD-10 mixed slot note | 6, 7 | DataFunctions.getMealPlan; Manual checks | `find` returns first row; manual check uses all-users fill |
| DD-11 Cancel path | 1, 2, 6, 8 | Planner cases vs real and Green; raw-setter mutants | Real 3/3 fail, Green pass; each mutant fails its own case |
| DD-12 grid threading | 1, 2, 8 | Grid test vs current and Green; `leftover={!!mealPlan}` mutant | Red fails, Green passes, mutant fails; existing 5 pass |
| DD-13 U16 validation | 1, 2, 8 | (e)(f)(g) + Step 4 (f) vs Green; mutants drop noValidate/trim/kind check | All Green pass; each mutant fails its case |
| DD-14 Manual checks | 6, 7 | mealPlanAPI paths vs Step 4/6 payloads | Endpoints and bodies match |
| Gates (a)(b)(c) | 1, 3, 7 | Toolchain; Step 7 greps on current tree; cross-step sweep | Tools present; greps miss now, each names a string Green writes; no stale refs |

## Review — 2026-12-07 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/meal-leftovers-ui/meal-leftovers-ui.md blob 729fa20656ae009b4dd097d6c9da93432d504fc9

### Summary
Pass 1's fixes hold against the code, and five of six reviewers PASS. There is one major: no skill line carries the plan's Manual checks (with DD-14's live-data caveats) to the owner. The rest are minor executable gaps: missing test aliases and imports, the placement of the edit-mode PUT relative to the `try`, narrow per-step Verify scopes, a regression-guard Red case, and Manual-checks wording. All are fixed this pass.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 2 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 1 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 3 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 1 major, 1 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 2 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 2 minor |

### Findings

#### Major (should fix)
- **[Step 7 / Manual checks] No carrier to the merge gate** _(#4)_: `/run-plan`'s summary is a fixed template, and `/run-feature`'s brief is built from the diff. → pass2-DD-1.

#### Minor (nice to fix)
- **[Step 6] `createMealPlan` alias and `dayjs` import missing from the test file** _(#1, #2)_.
- **[Step 5] `Recipe` import, an `updateRecipe` alias, and the row's `date` placeholder** _(#1, #3)_.
- **[Step 4] Edit-mode PUT must sit inside the `try` after `setLoading(true)`** _(#3, #6)_.
- **[Steps 2–4] Verify must run the whole MealPlanner directory** (MealPlanner.test renders the grid and modal) _(#3)_.
- **[Step 4] Red gate: (e) is a regression guard** _(#5)_.
- **[Step 4] No test for the edit-mode initial swatch colour** _(#5)_. → pass2-DD-2.
- **[Manual checks] Button name, Cancel, Thursday-only leftover check; the DD-10 follow-up bullet** _(#4, #6)_.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 6: `import dayjs`, a `createMealPlan` alias, and the default in the describe's `beforeEach` _(applied by fixing subagent)_
- [x] Step 5: `Recipe`/`RecipeKind` imports, an `updateRecipe` alias, `date: new Date()`, and the cell found via `findByText('Baked Cod')` _(applied by fixing subagent)_
- [x] Step 4: the edit branch moves inside the `try`, as the first branch, then returns _(applied by fixing subagent)_
- [x] Steps 2–4: Verify runs `npx vitest run frontend/components/MealPlanner` _(applied by fixing subagent)_
- [x] Step 4: the Red gate excepts (e) _(applied by fixing subagent)_
- [x] Manual checks: "Add New Recipe" plus Cancel; the Thursday dinner and the Saturday lunch on screen _(applied by fixing subagent)_
- [x] Manual checks: the DD-10 fold-back follow-up bullet _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### pass2-DD-1: [Step 7] How the Manual checks reach the owner
| # | Option | Trade-off |
|---|---|---|
| 1 | An orchestrator instruction line at the top of Manual checks, plus the Step 7 copy | An explicit carrier, which works when Phase B runs in the same invocation |
| 2 | A prose note | Relies on the owner reading the plan |
| 3 | Option 1, plus a run-feature skill miss | Adds a ledger write |

**Labels:** kind=dd category=process-rule reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261207-019). Remaining gap: a fresh-session resume at Phase B has no SKILL.md line that reads the plan, which is a `/run-feature` gap reported to the owner.

#### pass2-DD-2: [Step 4] Edit-mode initial swatch colour test
| # | Option | Trade-off |
|---|---|---|
| 1 | No test; checked in the Manual checks' Edit check | Cosmetic |
| 2 | A style-query unit test | Brittle DOM query |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261207-020)

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| Step 6 aliases + beforeEach default | 1, 2, 7 | A throwaway copy of APIFunctions.test with the leftover describe; the Green pasted temporarily, then restored byte-for-byte; mutants (offset 2→1, no default) | Red: (a) fails, (g) passes, the 16 existing pass; Green 18/18; each mutant fails |
| Step 5 imports/alias/date/findByText | 1, 2 | A throwaway MealPlanner.test copy with the prescribed fixtures | 10/10; one `<p>` match before the panel opens, one Dinner cell filled, the h2 and the Edit button render |
| Step 4 PUT placement | 1, 7 | `handleSubmit` structure vs Steps 3–4 text | `title` is in scope; `finally` clears loading; the catch feeds saveError |
| Steps 2–4 Verify | 7 | grep of the Verify lines | All six steps use the directory filter |
| Step 4 Red gate | 7 | Cases (a)–(f) vs the current modal | Only (e) passes today |
| Manual checks wording | 8 | AddMealButton label; Sunday week start | Accurate |
| DD-10 bullet | 7 | DD-10, Step 2 note | Consistent |
| pass2-DD-1 orchestrator line + Step 7 box | 1, 4, 6, 7 | run-feature Phase B brief text; next-step-taker tick and finish | The box can be ticked and is idempotent; the line is the explicit carrier for the same-invocation Phase B |
| pass2-DD-2 swatch | 1, 7, 8 | The ColorPicker beside the select; the Manual checks Edit check | Observable; read-only; no stale text |

## Review — 2026-12-07 (Pass 3)

**Snapshot:** plan blob `dd3a18a785e0d3cc10cc92e6c611b6af1a7d768a` · **Verdicts:** Correctness PASS · Full-Stack Trace PASS · Ordering PASS · Integration PASS · Verification PASS · Completeness PASS · 0 critical, 0 major.

| # | Severity | Kind | Reviewer | Finding | Resolution |
|---|---|---|---|---|---|
| 1 | minor | dd | Completeness | A failed leftover lookup or create is only logged; no DD recorded the choice | pass3-DD-1 |
| 2 | minor | descriptive | Integration | Research Findings cite a bare `APIFunctions.tsx`, which matches two files | Fixed: qualified as `_MealPlannerFunctions/APIFunctions.tsx` (and `useEffectFunctions.tsx`) |

#### pass3-DD-1: [Step 6] Leftover-lunch failure visibility
| # | Option | Trade-off |
|---|---|---|
| 1 | Log only, plus a plan note | The dinner is saved; the missing LO lunch shows in the grid after the refetch |
| 2 | Show an error line in the panel | More UI and a test, for a rare failure |

**Labels:** kind=dd category=error-handling reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261207-021). The question to the owner was interrupted by a context reset, so it was taken as the recommendation and goes to the Phase B assumed-decision review.

**Overturned at merge gate (2026-12-08):** owner chose option 2 (show an error line); applied as a fix on PR #58 (dd-261207-021, actual rework low).

**Exit:** Pass 3 is the last pass; no critical or major findings remain.
