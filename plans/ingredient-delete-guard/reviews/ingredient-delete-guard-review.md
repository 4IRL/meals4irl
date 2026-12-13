# Review: Ingredient delete guard (F40)

## Review — 2026-12-13
Plan snapshot: /home/rmila/Code/meals4irl-wt-ingredient-delete-guard plans/ingredient-delete-guard/ingredient-delete-guard.md blob 85539def49d3c26ad1e9ac0b686ac3cde734152b

### Summary
The guard design is sound: reviewers ran the prescribed query and payloads in-repo (with the main
checkout's venv) and got `['Bread', 'Cake']`, distinct and sorted, and the exact 409 detail; every
plausible guard defect is caught by a prescribed test. Needs changes before proceeding: the worktree
has no `backend/.venv` or `node_modules`, so every gate fails as written, and a standalone red step
stalls `/run-plan`'s per-step green gate.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 1 major, 3 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 1 major, 1 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 3 major, 2 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 1 major, 4 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 1 major, 2 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 1 major, 1 minor |

### Findings

#### Major (should fix)
- **[Step 1] No `backend/.venv` and no `node_modules` in this worktree** _(Subagents #1–#6)_: every
  `cd backend && .venv/bin/pytest` and `npm run …` gate, and skill-config's own runner commands, fail
  with "No such file or directory" (exit 127). `Install command` is `none` in Project facts. → DD-1.
- **[Step 1] A standalone red step stops `/run-plan`** _(Subagent #3)_: next-step-taker validates by
  running tests and its fix subagent would either report `VALIDATION: FAIL` or implement the guard
  early; `/run-plan` 2b continues only on green tests. → DD-3.
- **[Step 3] The diff gate leaves out the committed review record** _(Subagents #3, #4, #6)_:
  `plans/ingredient-delete-guard/reviews/` is not gitignored and is committed, so "lists only … this
  plan" fails on a legitimate file; two-dot `main` also breaks if parallel worktrees merge first.

#### Minor (nice to fix)
- **[Step 2] Stale `RecipeIngredientSubstitute` docstring** _(Subagents #1, #2, #4)_: says deleting an
  ingredient removes its lines through the M2M secondary; the no-model-file gate forbids fixing it. → DD-2.
- **[Step 1] Red-run wording** _(Subagents #1, #3, #5)_: the recipe+Product test gets 409 with the old
  Product detail today, not 200.
- **[Step 3] Expected-empty grep exits 1** _(Subagents #1, #3, #5)_.
- **[Step 2] Import position unstated** _(Subagent #4)_: place the new imports alphabetically in the
  project group, after `models.ingredient` and before `routers._utils`.

#### Descriptive (deferred to final cleanup)
- Research Findings `path:NNN` line citations (anchor lint, 9 hits).
- Name `delete_store` (`backend/routers/stores.py`) as the pre-delete 409 precedent, and note that the
  `IntegrityError` backstop covers Products only (a racing new recipe line is accepted, C12) _(Subagent #4)_.

### Verification Gaps
- **All steps**: no toolchain in the worktree (DD-1).

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 3 diff gate: three-dot `main...HEAD`; allow `plans/ingredient-delete-guard/` (plan and reviews) and `plans/META-PLAN.md` _(applied by fixing subagent)_
- [x] Step 1 red-run wording for the recipe+Product case _(applied by fixing subagent)_
- [x] Step 3 expected-empty grep: `|| true` and say exit 1 on no match is the pass _(applied by fixing subagent)_
- [x] Step 2 import position _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### DD-1: [Step 1] How the worktree gets its test toolchain
**Context:** No `backend/.venv` or `node_modules`; nothing provisions them.

| # | Option | Trade-off |
|---|---|---|
| 1 | Symlink the main checkout's `backend/.venv` and `node_modules` | No network; verified working; ignored by info/exclude and .gitignore. F40 changes no deps |
| 2 | Fresh venv + `pip install`, `npm ci` | Isolated; needs registry network, slower |

**Labels:** kind=dd category=ops-infra reversible=yes rework=low · Recommended: 1

**Chosen:** 1 — symlink (asked, dd-261213-024)

**Reconciled:** venv symlink + per-worktree `npm ci` (asked, dd-261213-040): a symlinked node_modules hits EROFS for vitest and tsc in the sandbox.

#### DD-2: [Step 2] Stale substitute-model docstring
**Context:** Same false claim as the router comment, in `backend/models/recipe_ingredient_substitute.py`.

| # | Option | Trade-off |
|---|---|---|
| 1 | Fix it (docstring-only), relax the Step 3 gate for that one docstring | Comments stay truthful |
| 2 | Leave it stale | Strict gate |

**Labels:** kind=triage category=docs-wording reversible=yes rework=low · Recommended: 1

**Chosen:** 1 — fix the docstring (asked, dd-261213-025)

#### DD-3: [Step 1] TDD red phase under `/run-plan`
**Context:** A step that ends red stops `/run-plan` or invites an early guard.

| # | Option | Trade-off |
|---|---|---|
| 1 | Merge Steps 1 and 2 into one red-then-green step | Ends green; one commit with tests and guard |
| 2 | Keep separate; accept the stop | Manual resume every run |
| 3 | Drop the "confirm fail" box | Still commits failing tests; still stops |

**Labels:** kind=dd category=process-rule reversible=yes rework=low · Recommended: 1

**Chosen:** 1 — merge red then green (assumed: dd-policy, dd-261213-026)

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | `import app` with the new imports ran ok (#1, #4) |
| Type annotations | [x] | No new signatures |
| Error handling (status codes, exceptions, user feedback) | [x] | 409 before any write; status set unchanged (#2) |
| Test coverage (happy path, sad path, edge cases) | [x] | Defects probed against prescribed tests (#5) |
| Breaking changes (API contracts, shared state, DB schema) | [x] | No frontend caller of deleteIngredient; no schema change (#2, #6) |
| Config consistency (env vars, requirements pins, lint rules) | [x] | Toolchain gap (DD-1) |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | Matches `delete_store` precedent (#4) |

## Review — 2026-12-13 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl-wt-ingredient-delete-guard plans/ingredient-delete-guard/ingredient-delete-guard.md blob 8014bb39fa89ea62f36ac71de79a0d23c481ef93

### Summary
Clean pass: 0 critical, 0 major. Pass 1 fixes were re-verified in the repo. Correctness applied the
Step 1 edits whole (imports, guard, three new tests, the rewritten blocked test, the substitute-only
assertion) to a scratch copy of `backend/` and ran the suite: 777 passed, 5 skipped. The exact 409
details match, and the Step 2 gates dry-run clean. What remains is minor: payload specificity, the
red-run wording, and two triage questions.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 1 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 3 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 0 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 0 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 2 minor |

### Findings

#### Minor (nice to fix)
- **[Step 1] Recipe+Product test leaves the recipe and the exact 409 detail unstated** _(Subagent #6)_:
  asserting only the status would not tell the new guard's 409 apart from the old Product 409.
- **[Step 1] Used-twice test payload not written out** _(Subagent #6)_.
- **[Step 1] Red-run wording** _(Subagent #1)_: today the used-twice case raises `StaleDataError` (the
  M2M secondary's DELETE matches 2 rows), not 200. That is a 500 in production, and the guard fixes it too.
- **[Step 1] Red-run box has no tick-as-N/A form for a resumed run** _(Subagent #3)_.
- **[Step 1] skill-config's marker runner exits 4 here** _(Subagent #3)_: the project has no markers. → DD-4.
- **[Step 1] `/run-plan` Phase 0 runs before the provisioning box** _(Subagent #3)_: the worktree is
  already provisioned. → DD-5.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Recipe+Product test: full payload and exact `json() ==` recipes detail, plus `GET /ingredient/1` is 200 _(applied)_
- [x] Used-twice test: full payload and exact `json() ==` detail _(applied)_
- [x] Red-run box: two-recipe and rewritten blocked tests get 200, used-twice raises `StaleDataError`, recipe+Product gets the old detail. Re-verified by running the three new tests against the unchanged router: 3 failed as described _(applied)_
- [x] Red-run box: tick as N/A when the guard is already present (resumed run) _(applied)_

### Design Decisions

#### DD-4: [Step 1] Fix subagents and skill-config's marker runner
**Context:** `cd backend && .venv/bin/pytest -m "{MARKER}"` gives a usage error (exit 4). The project has no markers.

| # | Option | Trade-off |
|---|---|---|
| 1 | Accept, and report the skill-config issue separately | No plan change; a fix subagent may hit the error |
| 2 | Add a sentence to Step 1: re-validate with the step's explicit pytest commands | One sentence; the fix subagent always has a working command |

**Labels:** kind=triage category=ops-infra reversible=yes rework=low · Recommended: 1

**Chosen:** 2, add the note (asked, dd-261213-041)

#### DD-5: [Step 1] `/run-plan` Phase 0 before provisioning
**Context:** Phase 0 checks the toolchain before Step 1's provisioning box runs. This worktree is already provisioned.

| # | Option | Trade-off |
|---|---|---|
| 1 | Accept: no change | The worktree is provisioned; Step 3's note gives the recovery |
| 2 | Add a prose note to run the provisioning line by hand before `/run-plan` | Covers a fresh worktree |

**Labels:** kind=triage category=ops-infra reversible=yes rework=low · Recommended: 1

**Chosen:** 1, accept with no change (asked, dd-261213-042)

---

### Verdict
[x] Ready to proceed as-is (after the fixes above)
[ ] Proceed after minor fixes
[ ] Requires changes before proceeding

### Descriptive cleanup: 9 fixed, 0 dropped
- Converted the Research Findings `path:NNN` line citations, plus the "lines 19-26" module-comment
  reference, into citations by symbol, function or test name. Anchor lint: 0 problems.
- Added the `delete_store` precedent bullet, including the note that the backstop covers Products only and the race is accepted (C12).

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| Red-run wording said recipe-only cases get 200; used-twice raises StaleDataError | minor | step-5b:mechanical-fix | fix_regression | Fix dry-ran only the recipe+Product case | maybe | not logged |
| Merged red/green step left the red-run box without a tick-as-N/A form | minor | step-5f:dd-application | fix_regression | Self-check 4 (resume walk) not run on the merged step | maybe | not logged |

6b: 0 misses
