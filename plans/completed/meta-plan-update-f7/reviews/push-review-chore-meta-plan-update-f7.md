# Push Review: chore/meta-plan-update-f7

## Review 1
Generated: 2026-10-18 16:30
Comparison: origin/main 4dafc85986f0ae3a03f07560b0fa3af651a591b1..5249667d907add78b60808dc3492793ebd76a241
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
The fold-back follows the ledger protocol: the F7 row, list line, backlog row and section are removed; Next F-ID stays F21; ★FOCUS is F11; the tally is 28 − 3 = 25. Baseline facts were checked against main's code.
- minor: F16 open-risk (d) says "F18's ran 2026-10-18"; F7's rebuild also ran then.

#### 5. Completeness & Cleanup — PASS
Consistent; remaining F7 mentions are historical.
- minor: F20's Test-suite deltas and Expected end state still hedge on open-risk (a), which F7 resolved.
- minor: F20 open-risk (a) keeps the moot alternatives and a stale `_Pantry.tsx:63` reference ahead of its "Resolved by F7" note.
- minor: the couplings pair F10 with F20 on `ScanModal/`; confirm that F10 actually edits it, and drop the pairing if not.

### To-Do: Required Changes

- [ ] **Add F7 to F16's "already ran" note** — `plans/META-PLAN.md` F16 open-risk (d) — Reword "(F18's ran 2026-10-18)" to "(F18's and F7's ran 2026-10-18)".
- [ ] **Collapse F20 open-risk (a) to its resolution** — `plans/META-PLAN.md` F20 section — Drop the moot nullable/derive alternatives and the `_Pantry.tsx:63` reference; keep the one-line "Resolved by F7 (#32)" note.
- [ ] **Remove F20's hedges on the resolved decision** — `plans/META-PLAN.md` F20 Expected end state and Test-suite deltas — Drop "(or the plan records why it doesn't)" and the "backend tests for whichever ingredient-less pantry path decision (a) picks" clause.
- [ ] **Verify or drop the F10/F20 scan-surface coupling** — `plans/META-PLAN.md` Dependencies & couplings — Keep the pairing only if F10's attach flow edits `ScanModal/`; F10's end state says it reuses `ScannerView` from the pantry row.
