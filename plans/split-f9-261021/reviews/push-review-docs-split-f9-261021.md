# Push Review: docs/split-f9-261021

## Review 1
Generated: 2026-10-21 16:26
Comparison: origin/main 799ad0aeed27ffec3b2d773cc98a78b968f02e96..deeed7740eb4d51f13f0218c710847875c2efbaf
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
F9 fully replaced by F29/F30 (only intentional history refs remain); Backlog, ledger, Feature list, sections and diagram agree; effort tally 42 and Next F-ID F31 verified; repo facts check out.
- (minor) `plans/META-PLAN.md` F29 Expected end state cites "invariant 12's reasoning" for FKs-off, but invariant 12 is worded for `product`/`ingredient` rebuilds only.

#### 5. Completeness & Cleanup — PASS
All template labels present; no live F9 references; tally, order table and couplings correct.
- (minor) `plans/META-PLAN.md` F29 Open risks cites the gitignored `plans/meal-leftovers/tmp/...` research (hedged "if present on this machine").

### To-Do: Required Changes

- [ ] **Widen invariant 12 at F29's fold-back** — `plans/META-PLAN.md` Standing invariants #12 — extend "Rebuilds of `product` or `ingredient` turn foreign keys off before `BEGIN`" to cover `recipe` (and any table with inbound FKs), so F29's citation matches the invariant's wording.
- [ ] **Optionally drop the gitignored research pointer** — `plans/META-PLAN.md` F29 *Open risks / decisions* — remove or keep the "Research verified against `799ad0a` is in the gitignored …" sentence; it is not a required input.
