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
- [ ] **Name the model-type widening in F31** — `plans/META-PLAN.md` (F31 Expected end state) — add that `backend/models/ingredient.py`'s `volumeUnit` column (`values_stored_enum(volumeUnitsEnum)`) and Pydantic field types must widen to accept `ea` (e.g. `values_stored_enum(volumeUnitsEnum, countUnitsEnum)`), with no table rebuild.
- [ ] **Add a soft F31 note to F20's Dependencies** — `plans/META-PLAN.md` (F20 section) — F31 narrows the Product create form's unit options; whichever lands second rebases onto the first.
- [ ] **Reword "Where the work stands"** — `plans/META-PLAN.md` — "F31 (convertible units), then F12–F14, remain".
- [ ] **Fix the catalog cross-reference** — `plans/META-PLAN.md` (Shortest path) — use "*Couplings to honor (catalog)*".
