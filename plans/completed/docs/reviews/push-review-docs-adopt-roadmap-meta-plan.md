# Push Review: docs/adopt-roadmap-meta-plan

## Review 1
Generated: 2026-10-09 22:01
Comparison: origin/main 3b270be..875124f
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Docs-only diff. It contains no secrets, and every destructive-operation mention is protective (never delete or reseed `M4I.db`, additive-only schema).

#### 2. Correctness — PASS
Every checked claim holds against the repo: F1's grep facts, the 19 URL expectations across 4 files, the routes, the CORS origins, the Sizing arithmetic (5 → M), the effort tally and the anchors.
- minor: the Phase 2.5 non-goals list and the handheld-scanner specifics are not in META-PLAN. The F1 plan file and ROADMAP Phase 4 still carry them, so nothing is lost from the repo.
- minor: the stronghold references are absolute paths outside the repo.

#### 3. Simplicity & Conciseness — PASS
The ROADMAP/META-PLAN ownership split is respected, and META-PLAN is 388 lines.
- minor: ROADMAP is 203 lines, over its ~150 budget.
- minor: two principles restate CLAUDE.md.
- minor: the sequencing rationale carries a history aside.

#### 4. Test Coverage — PASS
No code or tests changed.
- minor: F1's Test-suite deltas give no expected Vitest count. The plan file has one.

#### 5. Completeness & Cleanup — PASS
No placeholders, TODOs or stale live references remain. Feature list, Backlog and Status ledger agree.
- minor: the sub-bullets under the mobile plan's superseded Step 6 still cite old roadmap line numbers.
- minor: absolute stronghold paths.

#### 6. Consistency & Style — PASS
The docs match the template's section names, Sizing grammar, Feature-list format, and the one-active-phase rule.
- minor: README still says lowercase "roadmap Phase 2.5/4".
- minor: Phase 6's marker reads `planned (as needed)` instead of `planned`.

#### 7. Integration Risk — PASS
The section names and Project facts match what `/run-feature` and `/new-feature` parse. No live reference to `plans/roadmap.md` remains.
- minor: the reviewer says Step 0 of the mobile plan lacks a superseded note. This is a false positive: the commit already adds one, a "Note 2026-10-09" at the top of Step 0.
- minor: historical records under `plans/roadmap/reviews/` cite the old path.

#### 8. Error Handling & Silent Failures — PASS
Docs-only diff. The verification command chains with `&&`.
- minor: nothing mechanical stops the plan from being marked finished without both device results.

### To-Do: Required Changes

- [ ] **Trim ROADMAP toward its ~150-line budget** — `plans/ROADMAP.md` — Shorten the Phase 3–4 scope bullets and exit criteria. Move the Phase 4 feature-count estimate and the cook-mode clamping detail into META-PLAN's Phase 4 decomposition inputs.
- [ ] **Drop the history aside from Sequencing rationale** — `plans/ROADMAP.md` — Replace "1 before 2 was a preference (retire the sibling repo first)" with the dependency shape alone.
- [ ] **Normalize Phase 6's status marker** — `plans/ROADMAP.md` — Use `· planned` in the heading and move "(as needed)" into the body.
- [ ] **Uppercase ROADMAP phase mentions in README** — `README.md` (the `docker/` row and the Running-locally note) — Write "ROADMAP Phase 4" and "ROADMAP Phase 2.5".
- [ ] **Add the expected Vitest count to F1's Test-suite deltas** — `plans/META-PLAN.md` (F1 section) — Cite the plan's expected count (222 → 240) so a dropped test is detectable.
- [ ] **Collapse the stale sub-bullets of the mobile plan's Step 6** — `plans/mobile/mobile-reachability.md` Step 6 — Reduce them to the superseded banner and a pointer to F1's fold-back.
- [ ] **Require per-device result lines at F1's fold-back** — `plans/META-PLAN.md` (F1 Expected end state) — State that the fold-back quotes both device result lines from the plan's Status.
