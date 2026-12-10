# Review: Attach a Barcode to an Existing Product (F10)

## Review — 2026-12-09
Plan snapshot: /home/rmila/Code/meals4irl-wt-attach-barcode plans/attach-barcode/attach-barcode.md blob 09d9f867ef36160378bc0cfbe354bffc75fa8368

### Summary
The plan's contracts check out. Reviewers dry-ran Step 2's backend tests against this worktree's
code and they pass. The modal and the row wiring pass vitest once two small spec defects are fixed
(a dead `useCallback` import and an invalid fixture unit). It needs changes before proceeding:
- Step 5's Red phase re-adds tests that already exist.
- `npm ci` hits the sandbox's read-only npm cache.
- The manual-check hand-off has no carrier.
- Several test specs are ambiguous: the Scan-again call order, the archived-row locator, and the
  shared render for the two fallback cases.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 1 major, 4 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 4 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 2 major, 4 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 3 major, 2 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 4 major, 3 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 2 major, 5 minor |

### Findings

#### Major (should fix)
- **[Step 5] Retry success-path test already exists; the Red gate cannot fail** _(Subagents #1, #2,
  #3, #4, #5, #6)_: `Pantry.test.tsx`'s `hides every button and offers Retry when the grocery list
  fails to load` already covers PUSH-REVIEW-FINDINGS' Retry success path. The add-failure test
  `shows a failed add in the action error spot and keeps the button` already has the setup that new
  test 3 would repeat. → pass1-DD-1.
- **[Step 6] The manual phone check has no carrier, no DB is named, and the example is wrong**
  _(Subagents #3, #4, #6)_: `/run-plan` relays no final-report text other than UNRESOLVED lines.
  Running from the main checkout writes to real `M4I.db` data. The seeded "Ragu" already has a
  barcode. → pass1-DD-2.
- **[Step 1] `npm ci` fails on the read-only `~/.npm` cache** _(Subagents #3, #4)_: the stop line
  also misreports this as a registry problem. Mechanical.
- **[Step 3] Unused `useCallback` import; `titleId` never declared** _(Subagents #1, #3, #4)_: fails
  lint and typecheck. Mechanical.
- **[Step 3] The Scan-again test can't tell its `startCamera` call from the mount auto-start**
  _(Subagents #5, #1, #2, #6)_: Mechanical.
- **[Step 4] The archived-row test passes vacuously in Red and has no positive control**
  _(Subagents #5, #6)_: Mechanical.
- **[Step 4] No automated test covers the Pantry-level success path** _(Subagent #5)_: nothing
  proves `refreshPantry` is wired to `fetchPantry` or that the refreshed row hides the button.
  → pass1-DD-3.

#### Minor (nice to fix)
- **[Step 3] Fixture `containerUnit: 'lb'` is not a `ContainerUnit`** _(Subagents #1, #2, #6)_:
  Mechanical.
- **[Step 3] Console spies are never restored** _(Subagent #2)_: Mechanical.
- **[Step 3] Reading `openerRef.current` in an effect cleanup trips react-hooks lint** _(Subagent
  #6)_: Mechanical.
- **[Step 3] Test 6's two fallback cases share one render** _(Subagent #5)_: Mechanical.
- **[Step 4] DD-12's focus return has no test** _(Subagent #5)_: → pass1-DD-4.
- **[Step 3] The close button's name differs from the scanner modal's (`Close scanner`)**
  _(Subagent #4)_: → pass1-DD-5.
- **[Step 5] Findings are ticked before the step's final gate runs** _(Subagent #3)_: → pass1-DD-6.

#### Descriptive (deferred to final cleanup)
- [Step 3] Stored derived counts: "all eleven tests" and "the four fns" _(Subagents #1, #3, #5, #6)_.
- [Step 6] The "copy into your final report" carrier _(Subagent #3; superseded by pass1-DD-2)_.

### Verification Gaps
- **Step 4**: an attach success test at the Pantry level (pass1-DD-3).
- **Step 4**: a focus-return assertion (pass1-DD-4).

### To-Do: Mechanical Fixes (auto-applied)
- [x] [Step 1] `npm ci --cache "$TMPDIR/npm-cache"`. Probes confirmed that the default `~/.npm`
  fails with EROFS and that the `$TMPDIR` cache exits 0. The stop lines are now generic and tell a
  network denial from other failures. A pip note was added (its read-only cache only warns).
  _(applied by fixing subagent)_
- [x] [Step 3] Dropped the dead `useCallback` import and declared `const titleId = useId();`.
  _(applied by fixing subagent; tsc confirmed TS6133 on the old list)_
- [x] [Step 3] Fixture `containerUnit: 'ozm'`. tsc rejected `'lb'` and accepted `'ozm'`.
  _(applied by fixing subagent)_
- [x] [Step 3] Test 8 runs `mockClear()` on `startCamera`, `clearDetected` and `updateProduct`
  before Scan again, then checks the call order. A scratch vitest run showed it passes and that the
  negative variant fails. _(applied by fixing subagent)_
- [x] [Step 3] Added `afterEach(() => { vi.clearAllMocks(); vi.restoreAllMocks(); })`. A scratch
  vitest run showed the spies are restored and the factory mocks are kept. _(applied by fixing
  subagent)_
- [x] [Step 3] Focus return now captures the opener in the effect body. ESLint reports 0 warnings
  (the old form gave the exhaustive-deps warning). _(applied by fixing subagent)_
- [x] [Step 4] Archived-row test: located with Restore → `.closest('.grid')`, plus a positive
  control. A scratch vitest run fails in Red, passes in Green, and fails on a leaky variant.
  _(applied by fixing subagent)_
- [x] [Step 3] Test 6 is now 6a (lookup rejects) and 6b (lookup returns null), each with its own
  render. _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### pass1-DD-1: [Step 5] Duplicate Retry and add-failure tests
**Context:** the existing tests already cover L375's Retry success path and the add-failure setup,
so new copies pass in Red and the "confirm the new tests fail" gate cannot hold.

| # | Option | Trade-off |
|---|---|---|
| 1 | Extend the existing tests: assert the Black Beans button returns after Retry; assert the `console.error` call in the add-failure test; L375 cites the existing test | No duplicate coverage; a Red that fails for real |
| 2 | Add new tests and relax the Red gate | Duplicate coverage |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261209-033) — applied

---

#### pass1-DD-2: [Step 6] Real-phone check: where it runs and how it is recorded (safety)
**Context:** F10's end state needs the plan's Status to record a real-phone scan check. `/run-plan`
cannot relay manual checks, and running from the main checkout would write to real household data.

| # | Option | Trade-off |
|---|---|---|
| 1 | Groceries-tab DD-21 precedent: `## Status` gets a `real-phone scan check: pending (owner, at the /run-feature merge gate)` line, and no executor box relays it. The check runs from this worktree (a throwaway seeded `M4I.db`), using a seeded barcode-less product | Never touches household data; the owner records the result at the merge gate |
| 2 | Check against the real `M4I.db` from the main checkout, naming the write and its undo | Real products, but it writes household data |

**Labels:** kind=dd category=process-rule reversible=yes rework=low safety=true · Recommended: 1

**Chosen:** 1 (asked; the owner also asked that deferring manual checks to the merge gate become a
global rule, dd-261209-034) — applied

---

#### pass1-DD-3: [Step 4] Pantry-level attach success test
| # | Option | Trade-off |
|---|---|---|
| 1 | Add it: `Pantry.test.tsx` adopts `ScanModal.test`'s `scanState` mock; Attach, then the refreshed list (`getPantryItems` returns the product with a barcode) hides the button | Catches wiring defects |
| 2 | Rely on the modal test plus the manual check | Less test code |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261209-035) — applied

---

#### pass1-DD-4: [Step 4] Focus-return test
| # | Option | Trade-off |
|---|---|---|
| 1 | Add it: focus the row button, open the modal, close it, and the opener has focus | Proves DD-12 |
| 2 | No test | |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261209-036) — applied

---

#### pass1-DD-5: [Step 3] Accessible name of the close button
| # | Option | Trade-off |
|---|---|---|
| 1 | `Close scanner` | Matches ScanModal's scan mode |
| 2 | `Close` | As currently written |

**Labels:** kind=dd category=ux reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (asked, dd-261209-037) — applied

---

#### pass1-DD-6: [Step 5] Tick findings only after the final gate
| # | Option | Trade-off |
|---|---|---|
| 1 | Move the PUSH-REVIEW-FINDINGS tick box after the step's test, typecheck and lint gate | The record reflects verified code |
| 2 | Keep the current order | |

**Labels:** kind=dd category=process-rule reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261209-038) — applied

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3 read `eslint.config.js`, `shared/tsconfig.app.json` and `_Pantry.tsx`; found the dead `useCallback` |
| Type annotations | [x] | #1 read `MealPlanTypes.ts` and `constants.ts`; found the invalid fixture unit |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced `products.py`, `baseAPI.ts` and the 200/404/409 paths |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 read `Pantry.test.tsx`, `ScanModal.test.tsx` and `test-setup.ts` |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6: frontend-only; no schema change |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4 read `package.json`, `requirements.txt`, `.gitignore` and `vite.config.ts` |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 read `CLAUDE.md` and the groceries-tab precedent |

### Whole-document re-run (pass 1)
- [x] Step 3 Green: "all eleven tests" became "every test in it passes" (the 6a/6b split made it
  stale). _(applied by whole-document re-run)_
- [x] Step 3 Red: "the four fns" now names `clearDetected`, `startCamera` and `stopCamera`.
  _(applied by whole-document re-run)_
- [x] Step 1: the venv and baseline stops now spell out the canonical protocol (marker under the
  box, ending the final report, and deletion on resume). _(applied by whole-document re-run)_
- [x] Step 1: `npm ci`'s `npm warn install-scripts` lines are expected; exit 0 is success.
  _(applied by whole-document re-run)_

#### Self-check evidence
The checkers ran in scratch copies, with the main checkout's `node_modules` (vitest
`--configLoader runner`, `tsc --noEmit -p shared/tsconfig.app.json`, eslint) and the main
`backend/.venv`.

| Edit | Check | Input | Result |
|---|---|---|---|
| Step 1 npm/venv/stops | 1, 3, 4, 7 | real `npm ci` with and without `--cache`; venv from `requirements.txt`; `check-ignore`; halt walk against `run-plan` 2b and `next-step-taker` | pass: bare npm gives EROFS, the cached install exits 0; venv OK; both ignored; stops converge on resume |
| Step 3 import/titleId | 1, 2, 3, 7 | Green spec built verbatim; mutants that re-add `useCallback` and drop `titleId` | pass: tsc and eslint 0; mutants give TS6133 and TS2304 |
| Step 3 fixture 'ozm' | 1, 2, 3, 7 | fixture under tsc; `'lb'` mutant | pass; mutant gives TS2322 |
| Step 3 test 8 ordering | 1, 2, 3, 7 | scratch vitest; mutants with the order reversed, `startCamera` missing, and `mockClear` dropped | pass, 12/12; every mutant fails test 8 |
| Step 3 afterEach restore | 1, 2, 3, 7 | probe test; mutant without `restoreAllMocks` | pass; the mutant leaks the spies |
| Step 3 focus-return effect | 1, 2, 3, 7 | eslint and a focus probe; mutants that read the ref in cleanup and drop the focus call | pass; the mutants give a lint warning and a failing probe |
| Step 3 tests 6a/6b | 1, 2, 3, 7 | vitest; mutants with no try/catch, wrong text, and a double lookup | pass; every mutant fails; stale count fixed |
| Close scanner name | 1, 2, 3, 7 | vitest; `aria-label="Close"` mutant | pass; tests 4 and 10 fail on the mutant |
| Step 4 archived-row test | 1, 2, 7 | Red/Green Pantry vitest; leaky-button mutant | pass (Red: 6 failed; Green: 43 passed); the mutant fails only that test |
| Step 4 scanState + success test (pass1-DD-3) | 1, 2, 3, 7 | full suite, tsc and eslint; `refreshPantry={() => {}}` mutant | pass (600/600, tsc 0, eslint 0); the mutant fails the success test |
| Step 4 focus test (pass1-DD-4) | 1, 2, 7 | vitest; focus-return removed | pass; the mutant fails (and an unfocused close is shown to be vacuous) |
| Step 5 Red/Green (pass1-DD-1) | 1, 2, 3, 7 | Red/Green vitest; mutants without `disabled` and without `console.error` | pass (Red: exactly 2 fail; Green: 44 pass); each mutant fails its own test |
| Step 5 tick after gate (pass1-DD-6) | 1, 4, 7, 8 | box order against the `run-plan` 2d/2e and `next-step-taker` cadence | pass |
| Human verification + Status (pass1-DD-2) | 1, 4, 6, 7 | seed via TestClient (Strawberries and Kerrygold barcode-less, Ragu `036200002506`); `next-step-taker` step selection and finished flip; `run-feature` Phase B brief built from the Expected end state | pass |
| Step 2 backend tests | 1, 7 | scratch pytest | pass, 88 passed |

## Review — 2026-12-09 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl-wt-attach-barcode plans/attach-barcode/attach-barcode.md blob 4d35d4b1dfef0bdf48bdd08ffad2f490779eb76b

### Summary
Pass 2 is clean: no critical or major findings. Every pass-1 resolution was re-verified against the
source by this pass's reviewers, who re-ran the backend tests, the Pantry suite and the probes for
the modal spec. Only minor mechanical issues remain; they are applied below. The plan is ready for
implementation.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 0 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 2 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 3 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 1 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 3 minor |

### Findings

#### Minor (nice to fix)
- **[Step 3] `attach()`'s skeleton has no `finally`, but its catch bullets end with
  "finally, `setSaving(false)`"** _(Subagent #6)_: Mechanical.
- **[Step 3] Test 9 puts two detections in one render** _(Subagents #6, #5)_: Mechanical.
- **[Step 2] The stop doesn't use the canonical stop protocol** _(Subagent #3)_: Mechanical.
- **[Steps 1, 2, 6] A bare `cd backend` leaves a main-session executor's cwd in `backend/`**
  _(Subagent #3)_: Mechanical.
- **[Step 4] The new `updateProduct` mock is not reset in `beforeEach`** _(Subagent #4)_: Mechanical.

#### Descriptive (deferred to final cleanup)
- [Human verification] Carry the README's LAN-exposure caveat and its firewall revert _(Subagent #6)_.
- [Research] The note on F8's sibling worktree is stale; its conclusion still holds _(Subagent #4)_.
- [Step 5] The resolution suffix claims the F12 form but uses the branch, not a commit sha
  _(Subagent #4)_.

### Design Decisions (awaiting user input)
None this pass.

### Verdict
[ ] Ready to proceed as-is
[x] Proceed after minor fixes
[ ] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3: no dead imports; the Step 3 import list matches the hooks it uses |
| Type annotations | [x] | #1: the fixture, `APIError` and the API signatures were checked under tsc |
| Error handling (status codes, exceptions, user feedback) | [x] | #2: 200/404/409 and network errors traced through `baseAPI`, `products.py` and the modal |
| Test coverage (happy path, sad path, edge cases) | [x] | #5: sufficiency probe in a scratch copy |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6: none; `M4I.test` stubs Pantry |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4: `package.json`, `.gitignore`, eslint |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4: ScanModal and groceries-tab precedents |

### To-Do: Mechanical Fixes (auto-applied)
- [x] [Step 3] `attach()` has one shape: `try`, a `catch` that returns, and
  `finally { if (mountedRef.current) setSaving(false) }`, then `refreshPantry(); onClose();`. The
  catch's `setError` calls are guarded. _(applied by fixing subagent)_
- [x] [Step 3] Test 9 is now 9a (whitespace-only) and 9b (padded, sent trimmed), each with its own
  render. _(applied by fixing subagent)_
- [x] [Step 2] The Verify box uses the canonical stop. Every backend command now runs as
  `cd <root> && (cd backend && …)` in Steps 1, 2 and 6. _(applied by fixing subagent)_
- [x] [Step 4] `mockedProducts.updateProduct.mockReset()` in the top-level `beforeEach`.
  _(applied by fixing subagent)_

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| Whole document | gates | stale `cd backend` and `cd ..`, `'Close'` literals, stored counts, tool first-tokens | pass, no hits |
| `attach()` shape | 1, 2, 7 | modal and all its tests built in scratch; mutants without `finally` and without the catch's `return` | pass: 13/13; full suite 613 passed, tsc 0, eslint 0; each mutant caught (tests 8 and 5) |
| Tests 9a/9b | 1, 2, 7 | non-trimming mutant | pass; both tests fail on the mutant |
| Step 2 stop + subshell commands | 1, 3, 4, 7 | fresh venv; Step 2 pytest; the Step 6 chain on its happy and failure paths; halt walk | pass: 88 in the file; chain gives 719 passed and 5 skipped, then 613 vitest; a failing pytest stops the chain (rc 1) and cwd stays at the root |
| `updateProduct` mockReset | 1, 2, 7 | Pantry Red/Green; leak probe | pass (Red: 6 fail; Green: 43, then 44 after Step 5); without the reset the probe fails |

Environment note: the main checkout's `backend/.venv` segfaults in the TestClient portal thread,
even on an untouched test. The fresh venv that Step 1 builds passes, which confirms DD-7 and the
"never symlink" instruction.

### Descriptive cleanup: 3 fixed, 2 dropped

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| `attach()`: a `finally` mentioned in prose but missing from the skeleton | minor | subagent-6:completeness | verification_stopped_at_text | Pass 1 read the bullets and never built the skeleton | no | not logged (review_due: critical only) |
| Test 9 shared one render (the same class as test 6, fixed in pass 1) | minor | step-5b:mechanical-fix | scoped_too_narrowly | The test-6 fixer's sibling sweep missed test 9 | maybe | not logged (review_due: critical only) |
| The Step 2 stop was not canonical | minor | subagent-3:ordering | incomplete_reads | Pass 1 checked the Step 1 stops only | no | not logged (review_due: critical only) |
| A bare `cd backend` leaked the cwd | minor | subagent-3:ordering | scoped_too_narrowly | Pass 1 did not simulate the cwd persisting in the main session | no | not logged (review_due: critical only) |
| The `updateProduct` mock was not reset in `beforeEach` | minor | subagent-4:integration | incomplete_reads | Pass 1 did not compare the mock against the file's reset convention | no | not logged (review_due: critical only) |

### Plan-Creator Misses
| Finding | Severity | Unit | Ledger id |
|---|---|---|---|
| The Stop Protocol template's copy-into-final-report box has no `/run-plan` carrier (skill defect; the groceries-tab DD-21 precedent is the fix) | major | step-4:plan-template | not logged (review_due: critical only) |
| The Retry success-path test was taken as missing from an open harvested finding; it already exists | major | research-4:test-infra | not logged (review_due: critical only) |

Step 7: skipped (nested; the caller reviews assumed decisions).

## Review — 2026-12-09 (merge-gate revision, Pass 1)
Plan snapshot: /home/rmila/Code/meals4irl-wt-attach-barcode plans/attach-barcode/attach-barcode.md sha 56f703ca699d06314ad764fca3a51e12bd5c459b

Scope: the revision the owner asked for at the merge gate, after a real-phone test: the DD-1 note, DD-16 to DD-18, Steps 7 to 9, Human verification and Status. Steps 1 to 6 are implemented and merged into PR #61.

### Summary
The backend design and API layer are sound: the flush-then-set move, route placement, and the proxy and trailing-slash rules all check out. Step 8 underspecified the test fallout from the scan-time lookup. Step 7's Red gate could not be met, and its move test did not pin the flush. Steps 7 and 8 had no typecheck or lint gate. All of these were fixed mechanically. Five design decisions were settled: three assumed, two asked.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 2 major, 3 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 1 major, 3 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 2 major, 4 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 1 major, 5 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 3 major, 3 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 3 major, 5 minor |

### Findings

#### Major (should fix)
- **[Step 8] The scan-time lookup breaks about 10 existing tests** _(Subagents #1, #2, #3, #5, #6)_: the button reads `Checking…` right after render, so the synchronous `clickAttach` and `getByRole('Attach barcode')` fail. The lookup call counts change, and the Pantry attach test fails too. The Red and Pantry-check boxes listed only the 409 test and a null default.
- **[Step 7] The 404 test passes in Red** _(Subagents #4, #1, #2, #3, #5)_: a missing route already returns 404 `Not Found`.
- **[Step 7] The move test passes without the flush** _(Subagents #5, #1, #2)_: SQLAlchemy orders UPDATEs by primary key, so the target must be created before the owner.
- **[Steps 7, 8] No typecheck or lint gate before Step 9** _(Subagent #3)_.
- **[Step 7] No productsAPI request test for `moveBarcode`** _(Subagents #5, #6)_: DD-1 below.
- **[Human verification] The script assumes a fresh database** _(Subagent #6)_: DD-4 below.
- **[META-PLAN] F10's Expected end state is stale** _(Subagent #6)_: DD-5 below.

#### Minor (nice to fix)
- [Step 7] The after-validator is unreachable, because `barcode: str` already returns 422.
- [Step 7] The try scope, 409 detail and import lines were unstated.
- [Step 7] The `moveBarcode` parameter types and import were unstated.
- [Step 8] The exhaustive-deps array was unspecified.
- [Step 8] When `checking` clears was unspecified.
- [Step 8] The Move button's `min-h-12` and the stale 409 comment were unspecified.
- [Step 8] The `moveBarcode` mock was not reset.
- [Step 8] The self-owner and stale-lookup guards were untested: DD-2.
- [Step 7] A target that gained a barcode elsewhere: DD-3, rule C12.

#### Descriptive (deferred to final cleanup)
- [DD-17] Does not say what a Move leaves on the previous owner.
- [Summary] Still says report-only and frontend-only.

### To-Do: Mechanical Fixes (auto-applied)
- [x] [Step 8] Red and Pantry-check boxes list every touch point:
  - async `clickAttach` with `findByRole`, and test 2 via `findByRole`;
  - the Attach-time 409 test uses `mockResolvedValueOnce(null)` then the owner;
  - lookup counts in the fallback and non-409 tests;
  - Pantry's `findByRole`, and the `moveBarcode` reset.

  Red expectation from the dry-run: 10 fail, 54 pass. Green: 64/64, and 44/44 for Pantry. _(applied by fixing subagent)_
- [x] [Step 7] The 404 test asserts `detail == "Product not found."`. The move test creates the target first and the owner second, and fails when the flush is removed (`409 == 200`). The after-validator is dropped. Try scope, 409 detail, import line and registration order are spelled out. Red: 5 failed. Green: 93 passed. _(applied by fixing subagent)_
- [x] [Steps 7, 8] Added a typecheck and lint gate to Step 7's Frontend API box, and `npm run test && npm run typecheck && npm run lint` to Step 8's Pantry-check box. Also covers typed `moveBarcode` and its import, deps `[code, product.id]` (verified by eslint), when `checking` clears, Move's `min-h-12`, and the 409 comment and local rename. _(applied by fixing subagent)_

### Design Decisions

#### pass1r-DD-1: [Step 7] productsAPI request test for `moveBarcode`
**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1 (add the test)
**Chosen:** Add the test (assumed: dd-policy, dd-261209-050)

#### pass1r-DD-2: [Step 8] Tests for the self-owner check and the stale-lookup guard
**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1 (add both)
**Chosen:** Add both tests (assumed: dd-policy, dd-261209-051)

#### pass1r-DD-3: [Step 7] Move onto a target that gained a barcode on another device
**Labels:** kind=dd category=approach reversible=yes rework=low · Rule C12
**Chosen:** Accept the race, with no guard: applies C12 (assumed: dd-policy, dd-261209-052)

#### pass1r-DD-4: [Human verification] The throwaway database is already partly barcoded
**Labels:** kind=dd category=docs-wording reversible=yes rework=low · Recommended: 1
**Chosen:** Rewrite the script for the current database; nothing is deleted (asked, dd-261209-053)

#### pass1r-DD-5: [META-PLAN] Record the owner's revision of F10's end state
**Labels:** kind=dd category=docs-wording reversible=yes rework=low · Recommended: 1
**Chosen:** A dated owner-amendment note in F10's META-PLAN section, plus the plan's Summary (asked, dd-261209-054)
- [x] [Step 7] Replaced the stored count in the Red gate ("all five") with "every new test fails". _(applied by whole-document re-run)_
- [x] [Step 8] Both DD-2 tests set `scanState.detected` to `{ value: scannedCode, format: 'upc_a' }`, not a bare string. _(applied by whole-document re-run)_

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| Step 7 backend tests | 1, 2, 7 | Red/Green in scratch; flush mutant | Red: 5 failed as described. Green: 93 passed. The no-flush mutant fails the owner-move test (`409 == 200`). |
| DD-1 productsAPI test | 1 | Red/Green | Red: `moveBarcode is not a function`. Green: 13 passed. |
| Step 8 test sweep + DD-2 | 1, 2, 7 | Red/Green; self-owner and cancelled mutants | Red: 12 fail (the new and updated tests), 10 pass. Green: 22/22, and Pantry 44/44. Each mutant is killed. |
| Gates, typing, deps | 1, 7 | tsc and eslint in scratch | exit 0; no exhaustive-deps warning with `[code, product.id]` |
| Step 9 chain | 1 | full chain in scratch | pytest 724 passed / 5 skipped; vitest 623; typecheck and lint clean |
| META-PLAN amendment | 6 | /run-feature Phase B brief and Phase C fold-back | Both readers see the amendment right after the Expected end state. Older F10 lines (Rank rationale, Open risks (a)) predate it, and it supersedes them; fold-back deletes the section. |
| Human verification | 1 | the current throwaway database, read-only | The expected strings match the spec. Nothing is deleted. |

## Review — 2026-12-09 (merge-gate revision, Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl-wt-attach-barcode plans/attach-barcode/attach-barcode.md sha 28788ff468e9990e40bca7cbde8ce8ac7c40f1da

### Summary
Pass 2 is clean: all six reviewers PASS, with 0 critical and 0 major findings. Every Pass 1 `[x]` was re-verified against the source and in full scratch builds of Steps 7 and 8. The remaining minor findings are applied below. The plan is ready for implementation.

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0/0/1 (descriptive) |
| 2 | Full-Stack Trace | PASS | 0/0/2 |
| 3 | Ordering & Cleanup | PASS | 0/0/1 |
| 4 | Integration & Conventions | PASS | 0/0/2 |
| 5 | Verification & Coverage | PASS | 0/0/2 |
| 6 | Completeness & Risk | PASS | 0/0/3 |

### To-Do: Mechanical Fixes (auto-applied)
- [x] [Step 8] The Attach-time 409 test asserts the old "This product was not changed." suffix is gone. _(applied by fixing subagent)_
- [x] [Step 8] The stale-lookup test defines its own `props` instead of spreading an undefined one. _(applied by fixing subagent)_

### Design Decisions
- **pass2r-DD-1** [Step 8] Move button's label while in flight: **Chosen:** `Moving…`, matching `Attaching…` (assumed: dd-policy, dd-261209-055)
- **pass2r-DD-2** [Step 8] The Move-failure test asserts the controls re-enable: **Chosen:** add the assertions (assumed: dd-policy, dd-261209-056)
- **pass2r-DD-3** [Step 8] Tighten the conflict tests (suffix absent; `role="alert"`): **Chosen:** tighten both (assumed: dd-policy, dd-261209-057)

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| Moving… label | 1, 2 | Green; static-label mutant | 22/22; mutant killed |
| Move-failure re-enable | 1, 2 | Green; mutant whose `finally` doesn't reset `saving` | killed |
| Conflict tests | 2 | duplicated old `setError`; dropped `role="alert"` | both killed |
| Stale-lookup props | 1 | tsc and vitest | clean; test passes |
| META-PLAN amendment and Human verification | 7 | prose | anchor-lint: 0 problems |

### Descriptive cleanup: 2 fixed, 0 dropped
META-PLAN's F10 amendment now names the pytest deltas. Human verification now says how to re-run the Move check without deleting anything.

### Missed-Finding Root Causes
Pass 2 found only minor findings on text that Pass 1 examined. These are the Move pending label, the stale-lookup `props`, and weak assertions in the conflict tests. They were not logged, because the review_due ledger logs critical misses only.

Step 7: skipped (nested; the caller reviews assumed decisions).
