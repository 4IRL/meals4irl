# Review: F11 — Standing grocery list: model + API

## Review — 2026-10-21
Plan snapshot: /home/rmila/Code/meals4irl plans/grocery-list-model/grocery-list-model.md blob 8e1745048c2687c346959c90c69ae93717f08470

### Summary
The design holds up. In-repo probes by four reviewers confirmed that the `sa_column` override emits UNIQUE + `ON DELETE CASCADE`, that both named CHECKs fire, that enum round-trips, upsert, cascade-through-delete and 409/422 paths behave as planned, and that the list endpoint uses 3 SELECTs. One major executable defect was raised by four reviewers: Step 2's own docstring broke its zero-match grep gate. There is also one safety decision about the table's reach into the live DB. The rest are minor. Needs changes (mechanicals applied; decisions pending).

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 2 major, 1 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 1 major, 1 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 1 major, 5 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 1 major, 4 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 1 major, 4 minor |

### Findings

#### Major (should fix)
- **[Step 2] The `eachUnitsEnum` absence gate could never pass** _(Subagents #1, #3, #4, #5)_: the prescribed `packagingUnitsEnum` docstring said "split from eachUnitsEnum", which the step's own `grep -rn "eachUnitsEnum" backend frontend …` gate matches. The gate also exits 1 on its expected empty result.
- **[Step 3] The new table's reach into the live DB has no revert path or freeze warning** _(Subagent #6, safety)_: the first backend start against `M4I.db` creates `grocerylistitem`, and `create_all` never alters it afterwards. → DD-1.

#### Minor (nice to fix)
- **[Step 2/6] Exact test totals used as gates** _(#1, #3, #4, #5, #6)_: `397 passed`, `394` baseline and `32 files / 346 tests` are stored derived counts. (#1 observed 404 because another reviewer's throwaway probe file existed at the time; the real baseline is 394.)
- **[Step 1] The META-PLAN Sizing old string is not unique** _(#4)_: it occurs 12 times; anchor it on `Baseline.` plus a blank line (verified unique). The Backlog `| M |` cell also needs the F11 row anchor.
- **[Step 2] A wrapped comment sentence can't be matched as one line** _(#4)_ in `test_ingredient_each_unit_conversion_is_deferred`.
- **[Step 1] F11's Test-suite deltas line goes stale** _(#4)_.
- **[Step 1] The `IngredientLineUnit` frontend mirror isn't handed to F13** _(#4, #6)_ → DD-2.
- **[Step 4] PUT has no router-level 422 tests for qty bounds or a packaging unit** _(#5)_ → DD-3.
- **[Step 4] A concurrent duplicate POST reaches the UNIQUE fallback 409** _(#6)_ → DD-4.
- **[Step 1] CASCADE turns a future rebuild that forgets `foreign_keys=OFF` into silent grocery-line loss** _(#6)_.
- **[Step 3] The `sa_column` fallback sentence is unnecessary** _(#5)_: the probe shows the override works. It is kept as a harmless safety net.

### To-Do: Mechanical Fixes (auto-applied)
All six reviewers edit the same plan file, so the orchestrator applied these inline, one after another. Each anchor was dry-run against `plans/META-PLAN.md` first (every one occurs exactly once).
- [x] Step 2: docstring now says "split out of the former each-units enum"; the gate notes that empty output is the pass case.
- [x] Steps 2 and 6 and Research Findings: removed the stored test totals; Step 2 now names the new and removed tests.
- [x] Step 1: Sizing Edit anchored on `Baseline.` + blank line; Effort title and Backlog row anchors named.
- [x] Step 1: added a box that rewrites F11's Test-suite deltas line.
- [x] Step 1: the F11 Decisions text now warns that rebuilds must keep `foreign_keys=OFF`.
- [x] Step 2: the wrapped comment block is edited as one block.

### Design Decisions (resolved 2026-10-21; applied inline by the orchestrator)

#### DD-1: [Step 3] The live-DB reach of the new table (safety)
**Context:** The first backend start on this branch creates `grocerylistitem` in `M4I.db`, and `create_all` never updates it. If the schema changes after that, a rebuild script is needed (invariant 2). There is no stated revert.

| # | Option | Trade-off |
|---|---|---|
| 1 | Freeze warning + revert procedure | Don't start against M4I.db until Steps 3–5 are green. Revert: back up, then `DROP TABLE grocerylistitem` only if it's empty or the owner accepts losing it. Fullest. |
| 2 | Freeze warning only; a reverted F11 leaves an inert table | Simpler; the leftover table is harmless (FKs only cascade). |

**Chosen:** Option 2 — freeze warning only; a reverted F11 leaves an inert table (Summary 'Live DB' bullet + F11 Decisions (d) in Step 1).

#### DD-2: [Step 1] Where the `IngredientLineUnit` frontend mirror is owed
| # | Option | Trade-off |
|---|---|---|
| 1 | Record it for F13 (F11 stays backend-only) | Update F11's Expected-end-state unit bullet and add an F13 risk saying the unit picker needs a constants.ts tuple (mass + volume + `ea`, never packaging). |
| 2 | Mirror it now in constants.ts + Vitest | Satisfies invariant 6 immediately, but contradicts F11's "no frontend change". |

**Chosen:** Option 1 — hand off to F13 (Step 1 updates F11's Expected-end-state unit bullet and adds F13 risk (d)).

#### DD-3: [Step 4] PUT-side 422 tests
| # | Option | Trade-off |
|---|---|---|
| 1 | Add a parametrized PUT 422 test (qty 0/-1, unit 'jar', raw Infinity/-Infinity/NaN) and widen the POST raw literals | Full router coverage; a few more tests. |
| 2 | Keep as is | Model-level tests already cover the validators. |

**Chosen:** Option 1 — PUT 422 tests added, POST raw literals widened to Infinity/-Infinity/NaN (Step 4 Red).

#### DD-4: [Step 4] Concurrent duplicate POST → UNIQUE 409
| # | Option | Trade-off |
|---|---|---|
| 1 | Document only (comment in `_integrity_detail`: a retry upserts) | Minimal; the client sees a generic 409 on a double tap. |
| 2 | Retry the lookup once on a non-FK IntegrityError, plus a test | Robust, but heavier, and a household app rarely races. |

**Chosen:** Option 1 — document only (comment in Step 4's `_integrity_detail` bullet).

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3: no deletions leave dead imports; runtime imports of ProductPublic/IngredientPublic are cycle-free |
| Type annotations | [x] | #1 probes: Create/Update/Public types validate as planned |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced 200/404/409/422 for all four routes and the parent deletes |
| Test coverage (happy path, sad path, edge cases) | [x] | #5; PUT 422 gap → DD-3 |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6; live-DB reach → DD-1 |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4: no new packages; no Python linter configured |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4: enum/alias naming and route forms match house style |

## Review — 2026-10-21 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/grocery-list-model/grocery-list-model.md blob 154e7111b9ca304c4599ef6d67383772cd8fdb98

### Summary
All Pass-1 fixes and DD-1 to DD-4 were re-verified against source. Probes again confirmed the DDL, the validators, cascade and the routes. Ordering applied all of Step 1's META-PLAN replacements in sequence to a copy; each matched once, and the gates passed. There is one major safety decision: nothing *told* the executor not to start the backend, and `/next-step-taker` suggests a server-start check for server-side changes. Everything else is minor.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 1 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 1 major, 1 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 4 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 0 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 3 minor |

### Findings

#### Major (should fix)
- **[Steps 3–6] No instruction not to start the backend** _(#3, safety)_ → DD-5.

#### Minor (nice to fix)
- **[Step 1] The Decisions replacement drops the `**Open risks / decisions.**` label that `/run-feature` and `/new-feature` read** _(#3)_.
- **[Step 1] Unescaped inner backticks in the replacement code span** _(#4, #6)_.
- **[Step 2] Comment edits in product.py and constants.ts name only part of a wrapped block** _(#1)_.
- **[Step 3] CLAUDE.md's Unit columns bullet doesn't learn about `GroceryListItem.unit`** _(#4)_.
- **[Step 5] Unnecessary `_full_pantry_payload` hedge** _(#6)_: the given payload is complete.
- **[Step 4] No single-item GET, unlike other routers** _(#4)_ → DD-6.
- **[Step 3] A private helper is imported across modules** _(#4)_ → DD-7.
- **[Step 1] A checked line keeps the UNIQUE slot, which blocks F12** _(#6)_ → DD-8.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 1: the replacement keeps the `**Open risks / decisions.**` label ("Resolved at planning (2026-10-21): …"); inner backticks escaped.
- [x] Step 2: product.py's `containerUnit` comment block and constants.ts's wrapped parenthetical are each edited as one block.
- [x] Step 3: added a CLAUDE.md Unit-columns box.
- [x] Step 5: dropped the pantry-payload hedge.

### Design Decisions (resolved 2026-10-21; applied inline by the orchestrator)

#### DD-5: [Steps 3–6] Explicit no-backend-start instruction (safety)
| # | Option | Trade-off |
|---|---|---|
| 1 | Add a "validate with tests only" box to Steps 3–6 | Closes the gap; every check already uses the in-memory DB. |
| 2 | Keep the Summary note only | Relies on the DDL being final. |

**Chosen:** Option 1 — a box at the top of Steps 3, 4, 5 and 6.

#### DD-6: [Step 4] Single-item GET
| # | Option | Trade-off |
|---|---|---|
| 1 | Add `GET /grocery_item/{id}` + tests | Matches the house pattern. |
| 2 | Omit it, with a stated reason | YAGNI; F12/F13 read the list. |

**Chosen:** Option 2 — intentionally omitted, with a comment above the PUT route.

#### DD-7: [Step 3] Where the finite-number validator lives
| # | Option | Trade-off |
|---|---|---|
| 1 | Keep the cross-module private import | No churn. |
| 2 | Move it to `models/_validators.py` as the public `reject_non_finite` | Clean ownership; touches product.py. |

**Chosen:** Option 2 — new Step 3 box moves it, updates product.py's two call sites, drops its dead `import math`, and gates on a grep plus the product tests.

#### DD-8: [Step 1] F12 hand-off for a checked line's UNIQUE slot
| # | Option | Trade-off |
|---|---|---|
| 1 | Record F12 risk (e) now | Persists the constraint for F12. |
| 2 | Leave it to F12 planning | No edit. |

**Chosen:** Option 1 — Step 1's F12 box appends (e); the verify gate checks `grep -c "unique slot"` = 1.

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding (one major safety DD this pass; resolved, so Pass 3 re-checks)

## Review — 2026-10-21 (Pass 3)
Plan snapshot: /home/rmila/Code/meals4irl plans/grocery-list-model/grocery-list-model.md blob bc0e4c78c63726435fa9e63c863aba9e57ca94ff

### Summary
Clean pass: 0 critical, 0 major. All six PASS. Reviewers simulated the whole plan on a scratch backend: the enum split, the DD-7 validator move, the model and the router (399 passed / 5 skipped). They also applied all of Step 1's META-PLAN edits to a copy, and each old string matched exactly once at its turn. Only minors remain. Plan is ready for implementation.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 1 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 3 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 1 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 1 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 1 minor |

### Findings

#### Minor (nice to fix)
- **[Step 3] The DD-7 `_reject_non_finite` absence gate exits 1 on its pass case without saying so** _(#1, #3, #4, #5)_.
- **[Steps 3–6] The DD-5 boxes omit `npm run dev:api`** _(#3, descriptive)_.
- **[Step 1] F12 (e)'s example collides with F12's never-modify-manual rule** _(#3, descriptive)_.
- **[Step 1] F14 isn't told that a manual re-add unchecks a checked line** _(#6)_ → DD-9.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 3: DD-7 gate notes that empty output is the pass case.
- [x] Steps 3–6: DD-5 boxes name `npm run dev:api`.
- [x] Step 1: F12 (e) says that, for a checked manual line, the option would amend the never-modify rule.

### Design Decisions (resolved 2026-10-21)

#### DD-9: [Step 1] F14 hand-off for the re-add uncheck path
| # | Option | Trade-off |
|---|---|---|
| 1 | Record it in F14 risk (b) now | Protects real purchases from a shared uncheck path. |
| 2 | Leave it to F14 planning | No edit. |

**Chosen:** Option 1 — Step 1 appends the sentence to F14's (b); its verify gate checks `grep -c "buy again"` = 1. The wrapped anchor was dry-run: it occurs once.

### Verdict
[x] Ready to proceed as-is
[ ] Proceed after minor fixes
[ ] Requires changes before proceeding

Pass 3 is clean (0 critical, 0 major executable/external), and the plan is ready for implementation. Note on process: in all three passes the orchestrator applied the mechanical fixes and DD choices inline, one after another, instead of through parallel per-finding fixer subagents. Every edit targets the same plan file, so parallel edits would collide. Each anchor was dry-run for uniqueness first.

### Descriptive cleanup: 26 fixed, 3 dropped

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| DD-1's applied text asserted "no step starts the backend" with no executor instruction (found Pass 2, DD-5) | major | step-5f:dd-application | fix_regression | DD application wrote a descriptive safety claim without simulating `/next-step-taker`'s server-start check | yes (rule 4 applied to DD text) | not logged (review_due logs critical only) |
| Step 1's replacement dropped the `**Open risks / decisions.**` label that `/run-feature` reads (found Pass 2) | minor | subagent-3:ordering | scoped_too_narrowly | Pass 1 checked the anchors but not the label's consumers | no | not logged (review_due) |
| No single-item GET, unlike every other router (found Pass 2) | minor | subagent-4:integration | scoped_too_narrowly | Pass 1 compared against pantry.py but not the full route set | no | not logged (review_due) |
| Cross-module import of a private helper (found Pass 2) | minor | subagent-4:integration | scoped_too_narrowly | Same as above | no | not logged (review_due) |
| A checked line keeps the UNIQUE slot, which blocks F12 (found Pass 2) | minor | subagent-6:completeness | scoped_too_narrowly | Downstream consumers F12–F14 weren't traced against the new UNIQUE + checked semantics | no | not logged (review_due) |
| F14 isn't told about the re-add uncheck path (found Pass 3) | minor | subagent-6:completeness | scoped_too_narrowly | Same as above | no | not logged (review_due) |
| DD-7 gate added without the exit-1 note its Step 2 sibling has (found Pass 3) | minor | step-5f:dd-application | fix_regression | No sibling-convention check on DD-added gates | no | not logged (review_due) |

### Plan-Creator Misses
6b: 0 misses (no Pass 1 critical/major Correctness or Integration finding asserted a wrong fact about existing code; the Pass 1 major was a defect inside the plan itself).
