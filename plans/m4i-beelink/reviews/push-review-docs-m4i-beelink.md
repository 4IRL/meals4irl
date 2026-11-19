# Push Review: docs/m4i-beelink

## Review 1
Generated: 2026-11-18 21:20
Comparison: origin/main c9b83550577f8199d673c02fc1d1fefef21a4ec0..1f9f669f8ff503c4f4b48b41cbfa00ca0574977c
Verdict: **BLOCKED**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — FAIL
The hostname and fallback rewrites are consistent, and the 50 harvested findings match their review sources. META-PLAN's Deferred follow-ups still cite five plan paths that this branch moved into `plans/completed/`.
- **major** `plans/META-PLAN.md:529-554`: the Deferred follow-ups cite `plans/push-review-findings/reviews/…` and `plans/dev-all-script/reviews/…` (529-530), `plans/grocery-list-model/reviews/…` (542), `plans/recipe-mealplan-schema/reviews/…` (548) and `plans/convertible-units/reviews/…` (554). None of them resolves after the move.
- **minor** `plans/META-PLAN.md:919`: the F16 intake-decisions prose still says `http://m4i.local/` serves meals, just before the 2026-11-18 note that drops that fallback.
- **minor** `plans/META-PLAN.md:1500`: the diagram says "homelab step 1 live" while the Depends-on cell cites homelab#P2. This predates the branch and is already logged in PUSH-REVIEW-FINDINGS.md (#45), so no action is needed here.

#### 5. Completeness & Cleanup — FAIL
The moves, the 12 outcome headers and the 50 harvested findings (all with Source lines) check out, but the same five pre-move paths are broken.
- **major** `plans/META-PLAN.md:529-554`: five stale plan paths (the same finding as above).
- **minor** `plans/PUSH-REVIEW-FINDINGS.md:289-290`: the harvested #45 items quote "m4i rename" and an "on m4i" Depends-on cell string that this branch has since changed to milarachi-factory.
- **minor** `plans/META-PLAN.md:919`: the m4i.local clause (the same finding as above).

### To-Do: Required Changes

- [x] **Repoint the five moved plan paths** — `plans/META-PLAN.md` (Deferred follow-ups, ~lines 529, 530, 542, 548, 554) — Change `plans/<unit>/reviews/<file>.md` to `plans/completed/<unit>/reviews/<file>.md` for push-review-findings, dev-all-script, grocery-list-model, recipe-mealplan-schema and convertible-units (or point each one at its matching PUSH-REVIEW-FINDINGS.md section).
- [x] **Mark the F16 m4i.local clause as superseded** — `plans/META-PLAN.md` (~line 919, F16 intake decisions) — Add "(dropped 2026-11-18, below)" after the `http://m4i.local/` clause so the paragraph does not read as contradicting the note that follows it. Leave the line-102 intake line unchanged.
- [x] **Flag the stale host text in the harvested #45 items** — `plans/PUSH-REVIEW-FINDINGS.md` (~lines 289-290) — Note that these items predate the milarachi-factory rename, or update the quoted "on m4i" cell text and the "m4i rename" wording to milarachi-factory. (assumed: dd-policy, dd-261118-001)

## Review 2
Generated: 2026-11-19 10:47
Comparison: origin/main c9b83550577f8199d673c02fc1d1fefef21a4ec0..814bcbccb951280d3847f2e59ee1741ab5fe5f90
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
The hostname renames, the dropped `.local` fallback, the moved-path repoints and all three Review 1 fixes check out, and every `plans/*.md` citation in META-PLAN resolves. Two harvested findings are listed as open but are already resolved.
- **minor** `plans/PUSH-REVIEW-FINDINGS.md:244`: the harvested item "Repoint META-PLAN's moved-path citations" (plans/catalog, plans/backend, plans/mobile) is open, but META-PLAN no longer cites those paths.
- **minor** `plans/PUSH-REVIEW-FINDINGS.md:252`: the harvested item "Drop the stale Dockerfile sentence from the Baseline" is open, but META-PLAN no longer contains "non-working copy from a Flask sibling".

#### 5. Completeness & Cleanup — PASS
All three Review 1 fixes landed. No stale app-server `m4i` references, TODOs or stray files remain.

### To-Do: Required Changes

- [ ] **Tick the two already-resolved harvested items** — `plans/PUSH-REVIEW-FINDINGS.md` (~lines 244 and 252) — Mark "Repoint META-PLAN's moved-path citations" and "Drop the stale Dockerfile sentence from the Baseline" as done, each with a one-line note giving the evidence (META-PLAN no longer has the cited paths or sentence).

### Missed Findings

| Finding | Severity | Unit | Ledger id |
|---|---|---|---|
| Harvested "Repoint moved-path citations" item still open though resolved (PUSH-REVIEW-FINDINGS.md:244) | minor | subagent-2:correctness | not logged |
| Harvested "Drop stale Dockerfile sentence" item still open though resolved (PUSH-REVIEW-FINDINGS.md:252) | minor | subagent-2:correctness | not logged |
