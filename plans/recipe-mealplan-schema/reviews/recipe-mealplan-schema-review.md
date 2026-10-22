# Review: Recipe/meal-plan schema: abbreviation + leftover (F29)

## Review — 2026-10-21
Plan snapshot: /home/rmila/Code/meals4irl plans/recipe-mealplan-schema/recipe-mealplan-schema.md blob f357d17c3c89efb5ca68ca4a06dedae0e1d4f37a

### Summary
The plan is sound and was simulated in `$TMPDIR` copies of `backend/`. Step 1's model edits break exactly the 5 named exact-dict tests (462 pass, 5 skip), the compiled DDL matches Research Findings, and the Step 2 script built to spec, plus the post-check, passes on a copy of the live DB. It needs changes: the legacy DDL the tests must copy is never written out, the F7-style "don't start the backend / freeze" rules are missing, and the index refusal would reject any `create_all`-origin pre-F29 DB. The owner then reset the data policy: migrations conform the data and report what they change, instead of aborting.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 1 major, 0 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 1 major (descriptive), 2 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 4 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 3 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 2 major, 4 minor |

### Findings

#### Major (should fix)
- **[Step 2] Legacy recipe/mealplan DDL cited "as printed in Research Findings" but never written out** _(Subagents #6, #4)_: the test fixture must copy the live DDL verbatim, and the executor had no text to copy.
- **[Summary/Step 4] No "don't start the backend before Step 4" warning and no post-migration freeze rule** _(Subagents #6, #3)_: F7 carried both. From Step 1 on, a backend on this branch hits `no such column`. After Step 4, a model or DDL change would drift from the live DB.
- **[Step 2] Index/trigger refusal rejects every `create_all`-origin legacy DB** _(Subagent #1)_: main-era `UNIQUE (title)` gives a `sqlite_autoindex_recipe_1` with NULL `sql`. `backend/M4I_backup.db` aborted in the reviewer's dry-run. The live DB is unaffected.

#### Minor (nice to fix)
- **[Step 1] `test_post_recipe_abbreviation_not_unique` passes at Red** _(Subagents #3, #5)_: assert both bodies carry `"BC"`.
- **[Step 2] `_snapshot` "adapted" without saying what it captures** _(Subagents #6, #5)_.
- **[Step 2] Template docstrings, comments and module-form note not carried; CLI test doesn't assert stderr** _(Subagent #4)_.
- **[Summary] Validation must use the full `pytest`, never `test_run_cmd -m`** _(Subagent #6)_: the repo has no markers, so `-m` exits 5.
- **[Step 3] Coupling bullet has no removal point; verify box doesn't check it** _(Subagents #6, #5)_.

#### Descriptive (deferred to final cleanup)
- [Step 3] The bare Sizing grep matches 12 sections; anchor on F29's heading _(#3, #6)_.
- [Step 3] Sizing line lacks the bold `**M**` from the grammar _(#4)_.
- [Step 1] Pydantic import prescribed twice in two forms _(#4)_.
- Anchor lint: "F7's Step 6" (Summary) refers to another plan; intended.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Research Findings: verbatim live DDL, the main-era variant, and the FK-referrer list _(applied inline by orchestrator)_
- [x] Summary: don't-start-backend warning, freeze rule, data policy, full-`pytest` validation rule _(applied inline)_
- [x] Step 1: not-unique test asserts both bodies; single pydantic import instruction _(applied inline)_
- [x] Step 2: `_snapshot` contents, template docstrings/comments/module-form note, CLI stderr assert _(applied inline, in the Step 2 rewrite)_
- [x] Step 3: anchored Sizing edit with bold `**M**`, fold-back removal note, coupling verify gate, bare grep dropped _(applied inline)_

Mechanical fixes were applied inline rather than through per-finding fixer subagents: each was a plan-text edit whose content the reviewers had already verified. The rewritten post-check was dry-run on a `$TMPDIR` copy of the live DB with an injected duplicate title. The merge, repoint and child checks passed; the only diffs were the expected `create_all` column diffs, because Step 1's models were not applied. The unmodified reference failed non-zero. The copy was removed.

### Design Decisions (awaiting user input)

#### DD-1: [Step 2] Stray indexes/triggers/columns on the legacy tables
**Context:** the refusal copied from the pantryitem rebuild rejects main-era `create_all` DBs (the `UNIQUE(title)` autoindex), and also any stray object or column.

| # | Option | Trade-off |
|---|---|---|
| 1 | Ignore autoindexes (`sql IS NOT NULL`) | Matches rebuild_product_table.py; still refuses other strays |
| 2 | Keep refusing all | Supports only the live DDL |
| 3 | Drop and report every stray | Owner's data policy: conform the data to the schema |

**Labels:** kind=dd category=data-schema reversible=yes rework=low · Recommended: 1

**Chosen:** Drop and report (asked, dd-261021-020). Owner: "the existing data is not gospel and can be dropped in the migration as needed to ensure the new schema is respected." Recorded as plan DD-5.

#### DD-2: [Step 2] Duplicate titles blocking `UNIQUE(title)` (raised by DD-1's answer)
| # | Option | Trade-off |
|---|---|---|
| 1 | Merge into lowest id | Meal plans repointed; duplicates' links/instructions dropped |
| 2 | Drop duplicates and their rows | Loses those meal plans |
| 3 | Rename duplicates | No loss |

**Labels:** kind=dd category=data-schema reversible=costly rework=low · Recommended: 1

**Chosen:** Merge into lowest id (asked, dd-261021-021). Recorded as plan DD-6.

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | models/recipe.py, models/meal_plan.py, scripts imports |
| Type annotations | [x] | new fields and validators, script signatures |
| Error handling (status codes, exceptions, user feedback) | [x] | 422 vs 409 paths traced in routers; script RuntimeError/SystemExit paths |
| Test coverage (happy path, sad path, edge cases) | [x] | router and rebuild tests dry-run in a TMPDIR copy |
| Breaking changes (API contracts, shared state, DB schema) | [x] | migration window, frontend unaffected, FK referrers |
| Config consistency (env vars, requirements pins, lint rules) | [x] | no new packages, markers or env |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | test and script naming match precedents |

## Review — 2026-10-21 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/recipe-mealplan-schema/recipe-mealplan-schema.md blob 4e5b83e1d0114f66ce2d1f0c1b592fa4d9b68c83

### Summary
All Pass 1 fixes were re-verified against the code. Step 1 was built in a `$TMPDIR` copy (exact DDL; only the 5 named asserts break). The Step 2 script and tests were built to spec: Red fails at import, Green passes 20, and 10 of 12 mutations are caught. The merge-aware post-check passes on a live copy and on a copy with injected duplicates, and fails on every data/shape mutation. One major remained: META-PLAN's F29 contract still said "aborts on duplicates". The rest were minor.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 2 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 4 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 1 major, 1 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 3 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 1 major, 2 minor |

### Findings

#### Major (should fix)
- **[Step 3] F29's META-PLAN contract (Expected end state, Test-suite deltas, Feature-list line) still says the rebuild aborts on duplicate titles, and Step 3 forbade touching it** _(Subagents #4, #6)_. Phase A step 8 would then fail the end-state check.

#### Minor (nice to fix)
- **[Step 2] Missing-column/missing-table tests can't use `_build_db` with a variant schema** _(#1, #5)_: alter the built fixture instead.
- **[Step 3] Data policy missing from root README's rebuild bullet** _(#6)_.
- **[Step 4] Rehearsal "dropped/merged lines must agree with recorded facts" is uncheckable for dropped lines** _(#3, #6)_.
- **[Step 4] Stale-backup re-entry re-records pre-migration facts without replacing the old line** _(#3)_.
- Design decisions below: stray triggers during the merge (#1, #3), gate re-arm (#3), invariant 2 (#4), multi-duplicate test (#5), and post-check triggers (#5).

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 3: amend F29's Expected end state, Test-suite deltas and Feature-list line, plus invariant 2 (with P2-DD-4); verify greps added (pre-edit dry-run: 3 stale matches, invariant 0) _(applied inline)_
- [x] Step 3: data-policy clause in root README's bullet _(applied inline)_
- [x] Step 2: build the missing-column/missing-table tests by altering the fixture (`ALTER TABLE … DROP COLUMN` verified on sqlite 3.45.1 by #5) _(applied inline)_
- [x] Step 4: rehearsal acceptance reworded (merged count = recorded duplicate titles; dropped lines recorded, not a stop); facts line replaced on re-entry _(applied inline)_

### Design Decisions

#### P2-DD-1: [Step 2] Stray triggers fire during the duplicate merge
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept + prose note | Needs a stray side-effecting trigger and a duplicate; the harm is a rollback |
| 2 | DROP TRIGGER before the merge | Fully honors drop-and-report; more code and a test |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1
**Chosen:** Accept + prose note (asked, dd-261021-022) _(superseded at Step 2 implementation review by dd-261021-031: strays are dropped explicitly before the merge, because a trigger writing to an uncounted table would not be caught by the count checks)_

#### P2-DD-2: [Step 4] Re-arm the backend-stopped gate on a stop before the live rebuild
| # | Option | Trade-off |
|---|---|---|
| 1 | Re-arm (as Rollback does) | The resume re-confirms the backend is down |
| 2 | Reminder only | The gate stays ticked |

**Labels:** kind=dd category=ops-infra reversible=yes rework=low · Recommended: 1
**Chosen:** Re-arm the gate (asked, dd-261021-023)

#### P2-DD-3: [Step 4] Post-check compares trigger SQL
| # | Option | Trade-off |
|---|---|---|
| 1 | `type IN ('index','trigger')` | One word; a left-behind trigger fails the check |
| 2 | Accept | DROP TABLE removes triggers anyway |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** Compare triggers too (asked, dd-261021-024)

#### P2-DD-4: [Step 3] Data policy in META-PLAN Standing invariant 2
| # | Option | Trade-off |
|---|---|---|
| 1 | Amend invariant 2 now | CLAUDE.md and the invariant stay in sync in one PR |
| 2 | Leave to fold-back with a carrier | Defers it; risk of loss |

**Labels:** kind=dd category=process-rule reversible=yes rework=low · Recommended: 1
**Chosen:** Amend invariant 2 now (assumed: dd-policy, dd-261021-025)

#### P2-DD-5: [Step 2] Pin the multi-duplicate merge path in the test
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept | A first-dupe-only bug makes the FK check abort and roll back; live has 0 duplicates |
| 2 | Extend the merge test with a second duplicate | One more row and assert |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** Accept (assumed: dd-policy, dd-261021-026)

---

### Verdict
[ ] Ready to proceed as-is
[x] Proceed after minor fixes
[ ] Requires changes before proceeding

## Review — 2026-10-21 (Pass 3)
Plan snapshot: /home/rmila/Code/meals4irl plans/recipe-mealplan-schema/recipe-mealplan-schema.md blob cde9bf2b828832430179650acf80a5226c536e23

### Summary
Clean: 0 critical, 0 major. All six PASS. Every Pass 2 fix was re-verified. The four META-PLAN replacement anchors match exactly once and were simulated on a `$TMPDIR` copy. The gate re-arm was walked through every Step 4 halt with no loop or unsafe re-run. The trigger comparison fails on a left-behind trigger. Pass 3 is the last pass: plan ready for implementation.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 2 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 4 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 3 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 0 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 2 minor |

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 3 (d): anchor includes the leading space (no ` ;`); keep `data policy by F29` on one line when re-wrapping _(#1, #3, #4)_
- [x] Step 3 verify: `|| true` on the expected-zero grep; dropped the stored "prints 3 before" count _(#1, #4)_
- [x] Step 3 (a) and Summary: abort list includes a missing table and the row-count check _(#6)_
- [x] Step 3: root README bullet located by its section, "Schema changes: …" _(#6)_

### Design Decisions
#### P3-DD-1: [Step 4] Merge the re-armed gate ask with the stop
**Chosen:** Accept two round-trips (asked, dd-261021-027)
#### P3-DD-2: [Step 4] Stale backup within one run
**Chosen:** Accept as is: refresh once, stop on recurrence (asked, dd-261021-028)

### Verdict
[x] Ready to proceed as-is
[ ] Proceed after minor fixes
[ ] Requires changes before proceeding

### Descriptive cleanup: 7 fixed, 0 dropped
The descriptive findings from all passes were fixed inline with their passes. The remaining anchor-lint hit ("F7's Step 6" in the Summary) cites another plan on purpose.

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| META-PLAN F29 contract still said "aborts on duplicates" after the Pass 1 data-policy DD | major | step-5f:dd-application | fix_regression | The propagate check grepped the plan only, not the feature contract the plan is verified against | yes | not logged (review_due) |
| Invariant 2 edit: stray ` ;`, unguarded zero-grep, wrap-fragile phrase gate | minor | step-5b:mechanical-fix | fix_regression | The fix's own gate was not mutated or run as landed | yes | not logged (review_due) |

6b: 0 misses
