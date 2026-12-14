# Push Review: chore/meta-plan-update-f40

## Review 1
Generated: 2026-12-13 21:46
Comparison: origin/main 05e91d97d5fd658a54c2a8865a0693644983049e..7490e0d
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
Backlog renumbering 1–22 is consecutive with ★ on F14; the tally of 44 recomputes from the table; the Baseline fact and invariant 15 match `delete_ingredient` at origin/main; the cited review file exists; no stale F40 mentions remain.
- minor: the reflowed Phase 3 status paragraph left a short orphan line, and the Baseline fact line ran long.

#### 5. Completeness & Cleanup — PASS
No F40 leftovers in the ledger, backlog, feature list, section, diagram or soft preferences; Baseline, invariant 15 and the #66 Deferred follow-up are in place.
- minor: wrapping damage in the Phase 3 status paragraph (`plans/META-PLAN.md` ~line 58).
- minor: over-long line ending the rewritten `DELETE /ingredient/{id}` Baseline sentence (~line 305).

### To-Do: Required Changes

- [x] **Re-wrap the Phase 3 status paragraph and the `DELETE /ingredient/{id}` Baseline sentence** — `plans/META-PLAN.md` — Re-flow both to the surrounding width (done before push in ae05ba1).

## Review 2
Generated: 2026-12-13 22:00
Comparison: origin/chore/meta-plan-update-f40 4f204b7c54bf5bd660ef6e4c757637c7f8dbc080..3e4feaef53f2a5b1a0d530d29e73bd410df429fa
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

Scope: the F32 (#67), F33 (#69) and F14 (#68) fold-backs stacked onto this PR, the ★FOCUS move to F23 and the CLAUDE.md/README intro rewording.

### Results by Reviewer

#### 2. Correctness — PASS
Facts, cross-references, the tally (39), the shortest-path arithmetic (7) and invariant 12 check out against HEAD.
- minor: the "Idle reset ignores non-`aria-modal` forms" item named "Utils and Pantry form modals"; only `CreateRecipeKindModal`, `CreateUserModal` and `ScanModal` lack `aria-modal`.

#### 5. Completeness & Cleanup — PASS
No stale rows or sections; remaining F32/F33/F14 mentions describe shipped work; open review items carried into Deferred follow-ups; F23 consistently ★FOCUS; diagram aligned.

### To-Do: Required Changes

- [x] **Name the modals that lack `aria-modal`** — `plans/META-PLAN.md` Deferred follow-ups — Done before push.

6b: 0 misses

## Review 3
Generated: 2026-12-13 22:24
Comparison: origin/chore/meta-plan-update-f40 1ae8f5b..5ecd943
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
All ten freeze-header SHA/PR pairs match the merge commits on `main`. The harvested counts match each source review's open items (59 total; one F10 item is ticked as resolved in F32). Source links and every cited plan path resolve. F43's Backlog row, tally (40), ledger row, section and diagram agree, and Next F-ID is F44. The ticked leftover-notice item holds in `_MealPlanner.tsx`.
- minor: the F10 section shows 12 open of the source's 13 because one item was resolved in F32; the inline note explains it.

#### 5. Completeness & Cleanup — PASS
No live reference to the ten old plan paths remains. Every moved unit has its freeze header and no `tmp/`. F43 appears everywhere a feature normally does.
- minor: PUSH-REVIEW-FINDINGS.md's header counts ("Open at verification: …") cover only the 2026-10-18 verification; the same paragraph already says later harvests were not re-verified.

### To-Do: Required Changes

- [x] **Leave the F10 section's open count as is** — `plans/PUSH-REVIEW-FINDINGS.md` — the resolved-in-F32 note on the ticked item explains the difference. *(no change needed)*
- [x] **Leave the header's verification counts as is** — `plans/PUSH-REVIEW-FINDINGS.md` — they are dated to the 2026-10-18 verification by the same paragraph. *(no change needed)*

6b: 0 misses (Review 2's range 4f204b7..1ae8f5b is not touched by these findings)

## Review 4
Generated: 2026-12-13 22:36
Comparison: origin/chore/meta-plan-update-f40 b2ec7de..b92905a
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
F44–F47 agree across the Feature list, Backlog summary (ranks 1–24, no gaps), Status ledger and their sections. The tally (47) matches the Backlog rows, Next F-ID is F48, every Depends-on cell passes `next.py check`, F23 stays ★FOCUS, and the Assumed-state facts and Phase 4 citations hold.
- minor: the harness coupling says "once F16 removes dev:lan", which F16's section does not state.
- minor: *Where the work stands* describes F23 → F24 → F25 without F44 between F23 and F24.

#### 5. Completeness & Cleanup — PASS
Each new feature appears everywhere a feature normally does; no placeholders or branch-name collisions.
- minor: F23's own section and its rank text still name only F23 → F24 → F25 as what follows.

### To-Do: Required Changes

- [ ] **Soften the dev:lan clause in the F44 coupling** — `plans/META-PLAN.md` — say "if F16 ends `dev:lan`" (or drop the clause), since F16's section does not commit to removing it.
- [ ] **Name F44 in the MVP chain prose** — `plans/META-PLAN.md` *Where the work stands* and F23's section/rank text — add that F44 follows F23 by owner order (2026-12-13), before F24, matching the Backlog and *Shortest path*.

6b: 0 misses (the findings touch only lines Review 3's range did not contain)
