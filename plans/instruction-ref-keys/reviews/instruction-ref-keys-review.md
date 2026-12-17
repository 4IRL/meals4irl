# Review: Instruction ref keys (F50)

## Review — 2026-12-16
Plan snapshot: /home/rmila/Code/meals4irl plans/instruction-ref-keys/instruction-ref-keys.md blob 71e15ff56a0e9ee247d88b7d4525fd1f5041abfa

### Summary
The fix and test are correct (a dry run confirmed the planned case fails only on the duplicate-key
assertion against current source), but the standalone Red step could not survive `/run-plan`'s
per-step smoke test and commit. Requires changes: merge Red and Green into one step (DD-1).

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 0 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 1 major, 1 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 4 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 2 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 2 minor |

### Findings

#### Major (should fix)
- **[Step 1] A standalone red step cannot survive /run-plan's per-step cadence** _(Subagent #3)_:
  `/run-plan` 2c smoke-tests `npm run test` before each step's commit; the deliberately red case
  would enter the Test Fix Loop (which could apply the fix early or weaken the test) or stop the run,
  and a commit would put a failing test on the branch. → DD-1.

#### Minor (nice to fix)
- **[Step 2] Grep gate: expected-empty grep exits 1; second grep uses an ellipsis path** _(Subagents #3, #4, #5, #6)_.
- **[Step 1] Duplicate-key assertion ignores the repo's own precedent** (`ScanModal.test.tsx`, "keys options by id, so two same-label ingredients render without a duplicate-key warning") _(Subagent #4)_ → DD-2.
- **[Step 1] Spy cleanup left as an either/or** _(Subagents #4, #6)_ → DD-3.
- **[Step 1] New `vi` import placement unspecified** _(Subagent #4)_.

#### Descriptive (deferred to final cleanup)
- **[Step 1] Only the warning assertion is red before the fix** _(Subagent #5)_: note the expected failure.
- Anchor lint: 2 `line-citation`s (`StoreManager.test.tsx:60`, `:2`).

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step gate greps: `|| true` on the expected-empty grep; full path in the `key=` grep _(applied with the DD subagent: all findings edit the same two steps being merged)_
- [x] `vi` import placed directly after the `@testing-library/react` import (as `useCamera.test.ts`)
- [x] Expected-failure note added to the red run box
- [x] Line citations replaced by file + test-name citations

### Design Decisions (awaiting user input)

#### DD-1: [Step 1] How the red-then-green evidence survives /run-plan's per-step cadence
**Context:** Ordering finding above.

| # | Option | Trade-off |
|---|---|---|
| 1 | Merge Steps 1 and 2 into one step that records the red failure, fixes, and ends green | Smoke test and commit see a passing suite; red evidence is the recorded message |
| 2 | Two steps, red case committed as `it.fails`, flipped in Step 2 | Green at each commit; extra edit, relies on `it.fails` |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1

**Chosen:** 1 — Merge Red+Green (asked; dd-261217-006)

#### DD-2: [Step 1] Form of the no-duplicate-key assertion
| # | Option | Trade-off |
|---|---|---|
| 1 | Filter `console.error` calls for `same key`, `expect(keyWarnings).toEqual([])` (ScanModal precedent) | Matches repo; failure shows the warning text |
| 2 | `some(...)` + `toBe(false)` | Failure message is just `expected true to be false` |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261217-007)

#### DD-3: [Step 1] Spy cleanup form
| # | Option | Trade-off |
|---|---|---|
| 1 | `try { … } finally { consoleError.mockRestore(); }` | Local, no leak on failure |
| 2 | File-level `afterEach(() => vi.restoreAllMocks())` | Broader; file has no other spies |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261217-008)

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding (applied; see Pass 2)

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | Ordering read the test and component; no dead imports from the key change |
| Type annotations | [x] | Correctness: no signature changes |
| Error handling (status codes, exceptions, user feedback) | [x] | Full-stack: no endpoint touched; missing-ref branch unchanged |
| Test coverage (happy path, sad path, edge cases) | [x] | Verification dry-ran the case against current source |
| Breaking changes (API contracts, shared state, DB schema) | [x] | Completeness: props unchanged, sole caller `InstructionsList.tsx` |
| Config consistency (env vars, requirements pins, lint rules) | [x] | Integration read `vite.config.ts`, `eslint.config.js` |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | Integration read CLAUDE.md and test precedents |

## Review — 2026-12-17 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/instruction-ref-keys/instruction-ref-keys.md blob 7b7070def4cb3b2673c4f87a566465ebd4d3a2ee

### Summary
Pass 1's resolutions hold: the merged red→green step ends green under `/run-plan`'s smoke test and
commit, and the ScanModal-form assertion and `try/finally` cleanup dry-ran as specified. Pass clean
(0 critical, 0 major). Ready to proceed after the minor fixes below (applied).

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 0 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 0 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 2 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 1 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 0 minor |

### Findings

#### Minor (nice to fix)
- **[Step 1] `Recipe` literal omits required `id`, `title`, `recipe_kind_id`** _(Subagent #5)_: copied literally it would fail typecheck.
- **[Step 2] Plan silent on the Playwright harness META-PLAN says UI features run** _(Subagent #4)_ → DD-1.

#### Descriptive (deferred to final cleanup)
- **[Step 1] `vi`-import rationale claims typecheck independence from globals** _(Subagent #4)_: inaccurate reason; removed.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Full typed `const recipe: Recipe = { id: 6, title: 'Double Ref Recipe', recipe_kind_id: 1, lastAssigned: '2025-01-01', … }`
- [x] `vi`-import rationale trimmed

### Design Decisions (awaiting user input)

#### DD-1: [Step 2] Run `npm run e2e` for a key-only UI fix?
| # | Option | Trade-off |
|---|---|---|
| 1 | Step 2 runs `npm run e2e`, stopping (UNRESOLVED) if ports 8000/5173 are busy or it fails beyond `known-defects.ts` | Follows META-PLAN's "UI features run it"; needs free ports |
| 2 | Skip and record why (key-only, no layout change) | Faster; departs from the stated convention |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** 1 (assumed: dd-policy, dd-261217-009)

---

### Verdict
[ ] Ready to proceed as-is
[x] Proceed after minor fixes (applied)
[ ] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | `vi` import placement verified against `useCamera.test.ts` |
| Type annotations | [x] | `Recipe` literal now complete |
| Error handling (status codes, exceptions, user feedback) | [x] | No endpoint touched |
| Test coverage (happy path, sad path, edge cases) | [x] | Verification dry-ran the revised case: fails only on `same key` before the fix |
| Breaking changes (API contracts, shared state, DB schema) | [x] | Props unchanged |
| Config consistency (env vars, requirements pins, lint rules) | [x] | e2e script and `known-defects.ts` confirmed |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | ScanModal precedent followed |

Pass 2 clean (0 critical, 0 major executable/external). Plan is ready for implementation.

### Descriptive cleanup: 3 fixed, 0 dropped

### Missed-Finding Root Causes
Step 6: 0 misses (Pass 2's findings are minor with no open unit/cause pair; the `vi` rationale was introduced by Pass 1's fix but is descriptive).

6b: 0 misses (no Pass 1 critical/major Correctness or Integration finding asserted a wrong fact about existing code).

Step 7: skipped (nested; caller reviews assumed decisions)
