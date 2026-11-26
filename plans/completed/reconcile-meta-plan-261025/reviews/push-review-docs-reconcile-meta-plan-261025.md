# Push Review: docs/reconcile-meta-plan-261025

## Review 1
Generated: 2026-10-25 20:04
Comparison: origin/main 027fff7d261715aa3afc483784eebe341747874e..2b9bb366790eecfeec6701d92c62d1fefa4aa482
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
Bookkeeping checks out (Next F-ID F32, order 1–20, effort tally 42, ledger/backlog/★FOCUS/chains consistent, code claims verified); only minor stale wording and a code-typing nuance.
- minor — `plans/META-PLAN.md` F13 risk (d): the `packagingUnits` tuple note goes stale once F31 lands.
- minor — F12 test pin "2 × 24 fl oz jars" reads as the dropped packaging unit.
- minor — F12's `source` bullet still says manual lines are never modified, while amended risk (e) resets checked lines to `generated`.
- minor — F31: `Ingredient.volumeUnit` is typed `values_stored_enum(volumeUnitsEnum)` / `volumeUnitsEnum`, so the model column and field types must widen to accept `ea` (the DB needs no change).

#### 5. Completeness & Cleanup — PASS
F31 intake is complete and consistent; only minor stale wording remains.
- minor — F12 "jars" wording (same as above).
- minor — F13 risk (d) packaging note (same as above).
- minor — F20's Dependencies don't mention F31's narrowing of the Product create form's unit options.
- minor — "Where the work stands": "F31 (convertible units) → F12–F14 remain" reads awkwardly.
- minor — cross-reference "*Couplings (catalog)*" should be "*Couplings to honor (catalog)*".

### To-Do: Required Changes

- [x] **Reword the F12 capability-3 test pin** — `plans/META-PLAN.md` (F12 Expected end state) — change "2 × 24 fl oz jars" to "2 × 24 fl oz containers".
- [x] **Update F13 open risk (d)** — `plans/META-PLAN.md` (F13 section) — say F31 removes packaging units and the manual-add picker offers `IngredientLineUnit` only, instead of warning about the jar/box tuple.
- [x] **Amend F12's `source` bullet** — `plans/META-PLAN.md` (F12 Expected end state) — state that never-modify covers only unchecked `manual` lines and that a checked line with a new shortfall is unchecked and reset to the shortfall as `generated` (owner, 2026-10-23).
- [x] **Name the model-type widening in F31** — `plans/META-PLAN.md` (F31 Expected end state) — add that `backend/models/ingredient.py`'s `volumeUnit` column (`values_stored_enum(volumeUnitsEnum)`) and Pydantic field types must widen to accept `ea` (e.g. `values_stored_enum(volumeUnitsEnum, countUnitsEnum)`), with no table rebuild.
- [x] **Add a soft F31 note to F20's Dependencies** — `plans/META-PLAN.md` (F20 section) — F31 narrows the Product create form's unit options; whichever lands second rebases onto the first.
- [x] **Reword "Where the work stands"** — `plans/META-PLAN.md` — "F31 (convertible units), then F12–F14, remain".
- [x] **Fix the catalog cross-reference** — `plans/META-PLAN.md` (Shortest path) — use "*Couplings to honor (catalog)*".

## Review 2
Generated: 2026-10-26 06:58
Comparison: origin/docs/reconcile-meta-plan-261025 44093633e808c8786e43c08cfdb3dd6309bb4f24..cdcc3e9e34fe47775518491c24633acc0df5cbcb
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
All cross-references (*Couplings to honor* labels, F12 risks (d)/(e), F14 risks (a)/(b), push-review items) resolve, and the code names cited match the backend.
- minor — `plans/META-PLAN.md` ~796: F14 risk (b) says twice that restock/reversal hooks only into the check/uncheck PUT and fires only on an actual `checked` change.

#### 5. Completeness & Cleanup — PASS
All seven Review 1 items are checked and applied in META-PLAN; no placeholders or dangling refs.
- minor — `plans/META-PLAN.md` (F12 `source` bullet ~655, Baseline ~477, *Couplings to honor (grocery)* ~1594): edited paragraphs leave lines past the file's ~92-column wrap.

### To-Do: Required Changes

- [x] **Merge the duplicated F14 risk (b) sentences** — `plans/META-PLAN.md` (F14 Open risks / decisions, risk (b)) — fold the two "Restock, and any reversal…" statements (hook only into the check/uncheck PUT; fire only when `checked` actually changes, so a repeated PUT is idempotent) into one sentence.
- [x] **Re-wrap over-long lines** — `plans/META-PLAN.md` (F12 `source` bullet, Baseline, *Couplings to honor (grocery)*) — re-wrap the edited paragraphs to the file's ~92-column width.

6b: 0 misses (both findings sit on text added or reflowed in this push, outside Review 1's diff)

## Review 3
Generated: 2026-10-26 09:33
Comparison: origin/docs/reconcile-meta-plan-261025 cdcc3e9e34fe47775518491c24633acc0df5cbcb..74583ffe65d54db472928f525ff0f3ceec4fa128
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
Re-wraps are word-identical, the merged F14 risk (b) sentence loses nothing (the preceding sentence still excludes generation's reset), edited lines stay within 92 columns, and the Review 2 record matches its diff.

#### 5. Completeness & Cleanup — PASS
Both Review 2 items are applied and checked off, and the Review 2 record is well-formed.
- minor — `plans/META-PLAN.md` ~1598: a pre-existing 98-column line in *Couplings to honor (deployment)*, outside this diff's edits.

### To-Do: Required Changes

- [ ] **Re-wrap the over-long deployment-coupling line** — `plans/META-PLAN.md` (*Couplings to honor (deployment)*, ~line 1598) — re-wrap the bullet to the file's ~92-column width, wrap-only.

6b: 0 misses (the finding's line is context, not changed, in Review 2's diff)
