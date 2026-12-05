# Push Review: chore/meta-plan-f12-hold

## Review 1
Generated: 2026-12-04 19:56
Comparison: origin/main a49e735602ba92398a066f93b95228f5556628b6..019c5781eda44d09c93a668d81e3710be13d972f
Verdict: **BLOCKED**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
The hold note is consistent with Merge strategy `merge`, with F13's dependencies (F12; F20 via F19) and with run-feature's existing-branch checkout. Two minor wording gaps.

#### 5. Completeness & Cleanup — FAIL
F12's section, the focus lead, Shortest path and Backlog summary still describe F12 as unstarted. F12's section even says to delete or reset `feature/grocery-engine`, which the exception tells F13 to branch from.

### To-Do: Required Changes

- [ ] **Rewrite F12's stale branch note** — `plans/META-PLAN.md` (F12 Assumed starting state) — Replace "the local, unpushed branch … restart from main (delete or reset it)" with: the branch is pushed, carries PR #49 (in-review, held for F13) and must not be deleted or reset.
- [ ] **Align the focus lead, Shortest path and Backlog summary** — `plans/META-PLAN.md` — State that F12 is built and held open (#49) until F13 ships, and make ★FOCUS agree in the lead, the summary row and the section headers.
- [ ] **Gate the F13 branch recipe on F19/F20 and use the remote ref** — `plans/META-PLAN.md` (F13 Branch exception) — Run it only once F19 and F20 have merged, and branch from `origin/feature/grocery-engine` (after a fetch), not a possibly stale local ref.
- [ ] **Add the ship-together coupling** — `plans/META-PLAN.md` (Dependencies & couplings) — One bullet: F12 and F13 merge as one PR to `main` (owner, 2026-12-04); fold back F12, then F13.
- [ ] **(Optional) Point F13's Status row at the exception** — `plans/META-PLAN.md` (Status ledger) — Note that its branch is cut from `feature/grocery-engine`.

## Review 2
Generated: 2026-12-04 20:02
Comparison: origin/main a49e735602ba92398a066f93b95228f5556628b6..306e70558080b0921bee082520caaf89e33c98ca (+uncommitted)
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
All five Review 1 to-dos are resolved, and ★FOCUS is consistent everywhere. Minor: the recipe merged a possibly stale local `main`, and `git branch` from a remote ref sets upstream tracking. Both were fixed before the push. Minor: two over-long lines.

#### 5. Completeness & Cleanup — PASS
All four required Review 1 to-dos are resolved. Minor: F30's "beside F19/F20/F12" note (fixed before the push). Minor: F12's Sizing line still says unscored on main; the F12 branch carries the re-score, which arrives with the merge. Optional: a pointer in F13's Status row.

### To-Do: Required Changes

- [x] **Merge `origin/main` and create the branch with `--no-track`** — `plans/META-PLAN.md` (F13 Branch exception) — fixed before the push.
- [x] **Drop F12 from "beside F19/F20/F12"** — `plans/META-PLAN.md` — fixed before the push.
- [ ] **Re-wrap the two over-long lines** — `plans/META-PLAN.md` (Shortest path; F13 Branch exception) — to the file's width.
- [ ] **(Optional) Point F13's Status row at the Branch exception** — `plans/META-PLAN.md` — Left out on purpose: tools parse that cell as a bare branch name.

6b: skipped (Review 1 has no replayable code range; docs-only)
