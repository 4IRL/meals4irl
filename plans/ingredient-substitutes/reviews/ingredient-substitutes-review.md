# Review: Ingredient Substitutes Link Table (F8)

## Review — 2026-12-09
Plan snapshot: /home/rmila/Code/meals4irl-wt-ingredient-substitutes plans/ingredient-substitutes/ingredient-substitutes.md sha 234797f277728ae8e1bcfb77dd58de0ecd0501fa

### Summary
Sound plan; reviewers reproduced the routes, constraint messages and cascades in-repo. Needs changes: Step 4's no-UI gate diffs against a moving `main`, the live-DB effect (table created on first start, DDL then frozen) is unstated, and one Step 3 Red test passes before its route exists. The rest is specificity (imports, names, comment text) and derived counts.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 3 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 3 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 2 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 4 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 1 major, 5 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 2 major, 6 minor |

### Findings

#### Major (should fix)
- **[Step 4] No-UI/no-services gate diffs against the moving local `main` tip** _(Subagents #6, #4)_: `git diff --name-only main -- …` lists files that parallel worktrees (F10, F32) merge into `main`, so the gate can fail although F8 touched nothing there. Use the merge base (`main...HEAD`) plus `git status --porcelain` for uncommitted edits.
- **[Summary] Live-DB effect unstated** _(Subagent #6)_: `create_all` creates `ingredientsubstitute` in M4I.db on the first start after merge; its DDL is then frozen, and a revert leaves the table. F11's plan recorded the same. → pass1-DD-1.
- **[Step 3] `test_remove_only_one_direction` passes at Red** _(Subagents #5, #1)_: it never asserts the DELETE's status, so with the route missing (405) it still passes and never checks (a, b) was removed. → pass1-DD-4.

#### Minor (nice to fix)
- **[Step 3] Router test file never gets the imports the cascade test needs** _(Subagents #1, #2, #3, #5)_: `select` and `IngredientSubstitute`.
- **[Step 2] Red expectation "404/405" is wrong** _(Subagents #2, #3)_: before Green every new path returns 404; the race test fails with AttributeError from `monkeypatch` (`_substitute_exists` absent).
- **[Step 1] CHECK-message fallback is moot** _(Subagents #5, #6)_: SQLite 3.45.1 reports `CHECK constraint failed: ck_ingredientsubstitute_not_self`.
- **[Step 2] Ingredient names unstated though a test asserts `"B-name"`** _(Subagent #6)_.
- **[Step 1] Model skips the house XBase pattern** _(Subagent #4)_ → pass1-DD-2.
- **[Step 3] DELETE with unknown path id answers "Ingredient substitute not found."** _(Subagent #6)_ → pass1-DD-3.
- **[Step 2] Id-order test can't fail without `order_by`** _(Subagent #5)_: the PK index yields the same order → pass1-DD-5.
- **[Research Findings] Fold-back hand-offs have no carrier** _(Subagents #6, #4)_: DD-3's intake, invariant 12, and the recipe-link silent delete (whose "owner-deferred intake" lives in project memory, not META-PLAN).

#### Descriptive (deferred to final cleanup)
- **[Step 2] Race-test rationale for `expunge_all` is inaccurate** _(Subagents #1, #2, #5)_: without it the route still returns 409 (no FlushError); keep the call as defensive.
- **[Steps 1, 4] Stored derived counts** _(Subagents #4, #5, #6)_: "all 7 tests", "717 + the new tests", "shows 2 lines".
- **[Step 3] Comment rewrite described, not written out** _(Subagent #6)_.
- Anchor lint: 10 `path:NNN` line citations.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 4 scope gate → `git diff --name-only main...HEAD -- frontend/ backend/services/` and `git status --porcelain -- frontend/ backend/services/` both empty _(applied by fixing subagent)_
- [x] Step 3: add `from sqlmodel import select` and `from models.ingredient_substitute import IngredientSubstitute` to the router test file _(applied by fixing subagent)_
- [x] Step 2 Red expectation: 404 for HTTP tests; AttributeError for the race test _(applied by fixing subagent)_
- [x] Step 1: delete the CHECK-message fallback sentence _(applied by fixing subagent)_
- [x] Step 2: name the ingredients `"A-name"`, `"B-name"`, `"C-name"` bound to `a`, `b`, `c` _(applied by fixing subagent)_
- [x] Add `## Fold-back notes (for META-PLAN)` carrying DD-3's intake, the recipe-link silent-delete intake (owner-deferred, recorded in project memory) and the invariant-12 note _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### pass1-DD-1: [Summary] Live-DB note
**Context:** the table is created in M4I.db on first start; DDL then frozen; revert leaves it.

| # | Option | Trade-off |
|---|---|---|
| 1 | Prose note mirroring F11 (d): appears on first start, DDL frozen, revert leaves an inert empty table, take the online backup before pulling | No code; documents the one live effect |
| 2 | Same note plus a `DROP TABLE` revert recipe | More to maintain; drop is rarely needed |

**Labels:** kind=dd category=data-schema reversible=yes rework=low · Recommended: 1

**Chosen:** Prose note mirroring F11 (asked, dd-261209-028)

#### pass1-DD-2: [Step 1] House XBase pattern
**Context:** CLAUDE.md prescribes XBase → X(table=True) → XPublic; the plan has two independent classes.

| # | Option | Trade-off |
|---|---|---|
| 1 | `IngredientSubstituteBase` with both ids; table class redeclares them with `sa_column`; `IngredientSubstitutePublic(IngredientSubstituteBase)` | Matches house pattern and GroceryListItem |
| 2 | Keep two classes plus a docstring saying why | Smaller, diverges from convention |

**Labels:** kind=dd category=naming-structure reversible=yes rework=low · Recommended: 1

**Chosen:** Add a Base (asked, dd-261209-029)

#### pass1-DD-3: [Step 3] DELETE with an unknown path ingredient id
**Context:** GET/POST answer "Ingredient not found."; DELETE answers "Ingredient substitute not found.".

| # | Option | Trade-off |
|---|---|---|
| 1 | Keep: the link is the resource; one sentence in the plan; no new test | Simplest; fewer special cases |
| 2 | Add an Ingredient pre-check 404 plus a test | Symmetric with GET/POST; one more query |

**Labels:** kind=dd category=error-handling reversible=yes rework=low · Recommended: 1

**Chosen:** Keep link-not-found (asked, dd-261209-030)

#### pass1-DD-4: [Step 3] One-direction DELETE test passes at Red
**Context:** see Major finding.

| # | Option | Trade-off |
|---|---|---|
| 1 | Strengthen: DELETE (a, b) → 200 with the link body; GET for a → `[]`; GET for b → `[a]` | Fails at Red; checks the removed row |
| 2 | Reword the Red gate to exclude it | Weaker test |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Strengthen (assumed: dd-policy, dd-261209-031)

#### pass1-DD-5: [Step 2] Id-order test cannot catch a dropped `order_by`
**Context:** SQLite's composite-PK index already yields `substitute_id` ascending.

| # | Option | Trade-off |
|---|---|---|
| 1 | Accept; note in the test's docstring that it guards the result set, the order coinciding with the PK index | Honest; no fake coverage |
| 2 | Drop "in_id_order" from the test name | Loses the stated contract |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Accept with docstring note (assumed: dd-policy, dd-261209-032)

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3 read the plan, models/__init__.py, routers/ingredients.py; found the missing test imports |
| Type annotations | [x] | #1 checked the model and handler signatures in-repo |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 ran the routes in a scratch test; every status and body matched |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 ran Red/Green experiments in backend/tests (scratch, deleted) |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6 read META-PLAN invariants, F11 precedent; no frontend consumer |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4: no new packages; backend has no Python lint config |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 read CLAUDE.md, memory index and F8 memories |

#### Whole-document re-run
- [x] Fold-back note on the delete-guard intake now says to run it once F8 and F10 have both merged, matching the memory record _(applied by whole-document re-run)_

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| M1 | 1, 2, 3, 7 | Steps 1-3 implemented in scratch; uncommitted and committed frontend edits; synthetic advanced `main` | Both gates empty on the real tree; status flags uncommitted edits, three-dot flags branch commits and ignores `main`'s own; no two-dot form remains |
| M2 | 1, 7 | Step 3 test file with the prescribed imports | 20 passed; imports named once |
| M3 | 1, 2, 3, 7 | Step 2 Red state (model only) vs full Step 2 router | 9 fail (8 on 404, race on AttributeError) and all pass after Green; no "404/405" remains |
| M4 | 1, 7 | Step 1 model tests | 7 passed; SQLite names `ck_ingredientsubstitute_not_self`; Red is ModuleNotFoundError |
| M5 | 1, 7 | Router tests with "A-name"/"B-name"/"C-name" | Pass; names consistent |
| M6 | 1, 6, 7 | Fold-back notes; run-feature fold-back reader; memory note | Each note has a reader; timing fixed to F8/F10 |
| DD-1 | 1, 7 | Invariant 3; F11 "inert, unused table" precedent | Consistent with Summary |
| DD-2 | 1, 7 | Base/table/Public model verbatim; full suite; OpenAPI | 737 passed, 5 skipped; no SAWarning; no stale `Public(SQLModel)` |
| DD-3 | 1, 7 | `DELETE /ingredient/999/substitute/998` | 404 "Ingredient substitute not found." |
| DD-4 | 1, 2, 3, 7 | Mutations: no DELETE route, reverse row deleted, reversed body, no self-422 | Each mutation fails a named test; full suite green |
| DD-5 | 1, 7 | Order test | Passes; prose agrees with `order_by` |

## Review — 2026-12-09 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl-wt-ingredient-substitutes plans/ingredient-substitutes/ingredient-substitutes.md blob 676149489f1c61b1a0afa51609f36ea5fec26a68

### Summary
Clean: 0 critical, 0 major. Every pass-1 resolution was re-verified against source (correctness, full-stack trace and verification ran the plan's code in scratch). Three minors remain, applied below.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 0 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 1 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 1 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 0 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 1 minor |

### Findings

#### Minor (nice to fix)
- **[Step 1] Re-exporting `IngredientSubstituteBase` departs from the package convention** _(Subagent #4)_: no Base is re-exported from `models/__init__.py` (GroceryListItemBase stays module-local).
- **[Step 2] Race test's Red failure depends on whether its first POST is status-asserted** _(Subagent #3)_ → pass2-DD-1.
- **[Step 4] Frontend-failure clause contradicts "fix any failures" and has no stop carrier** _(Subagent #6)_ → pass2-DD-2.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 1: re-export only `IngredientSubstitute, IngredientSubstitutePublic` from `models/__init__.py` _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### pass2-DD-1: [Step 2] Race test Red failure mode
| # | Option | Trade-off |
|---|---|---|
| 1 | Make the monkeypatch the first statement; both POSTs then assert (200, then 409) | Red is always AttributeError |
| 2 | Say the first POST is unasserted | Odd among sibling tests |
| 3 | Loosen the Red sentence | Vaguer gate |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Monkeypatch first (assumed: dd-policy, dd-261209-039)

#### pass2-DD-2: [Step 4] Pre-existing frontend gate failure
| # | Option | Trade-off |
|---|---|---|
| 1 | Scope "fix" to the plan's files; stop with the canonical UNRESOLVED line on a pre-existing frontend failure | Keeps F8 scoped |
| 2 | Drop the "report it, don't fix it here" clause; fix any failure in this branch | Branch leaves every gate green |

**Labels:** kind=dd category=error-handling reversible=yes rework=low · Recommended: 1

**Chosen:** Fix it in this branch (asked, dd-261209-040; owner overrode the recommendation)

### Verdict
[ ] Ready to proceed as-is
[x] Proceed after minor fixes
[ ] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3, #4 re-checked models/__init__.py and test imports |
| Type annotations | [x] | #1 re-ran the model in scratch |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 re-traced every route in scratch |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 ran the prescribed tests and mutations |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6 re-read invariants and the Live DB note |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4: no packages, no lint config change |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 |

### Descriptive cleanup: 4 fixed, 0 dropped

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| Base re-exported from `models/__init__.py` | minor | step-5f:dd-application | fix_regression | DD-2 applier propagated the Base into the re-export without comparing to the package's re-export convention (no check-8 row) | yes | not logged (review_due logs critical misses only) |
| Race test Red claim depends on an unasserted first POST | minor | step-5b:mechanical-fix | fix_regression | M3 verified the Red claim on one unasserted rendering, not the sibling-test assert convention | yes | not logged (review_due logs critical misses only) |

6b: 0 misses

Step 7: skipped (nested; caller reviews assumed decisions)
