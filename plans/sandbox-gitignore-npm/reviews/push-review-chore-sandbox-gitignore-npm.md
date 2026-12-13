# Push Review: chore/sandbox-gitignore-npm

## Review 1
Generated: 2026-12-10 19:00
Comparison: origin/main 5bbcb568177ff69b6014d338c436346328418e92..bcb90c5406b544e29824c9cc8192fe4926b3eae3
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Secrets under `.claude/` (the App key, `settings.local.json`, `skill-config.md`) and the nested `.claude` dirs stay ignored; only `settings.json` is tracked. The network allowlist has no wildcards.
- minor: `allowWrite` on the repo's `.git` also covers `.git/hooks` and `.git/config`; hooks run outside the sandbox.
- minor: `allowWrite` on `/tmp` is wider than the per-session `$TMPDIR`.

#### 2. Correctness — PASS
Ignore rules, JSON schema and the vitest/@vitest/ui versions verified.
- minor: `allowWrite` hard-codes `/home/rmila/Code/meals4irl/.git` (this machine only).
- minor: the lockfile refresh also moved transitive packages, e.g. `typescript-eslint` 8.71.1 → 8.75.0, which brings `minimatch` 11 (within the existing `^8.26.1` range; lint passes).

#### 3. Simplicity & Conciseness — PASS
#### 4. Test Coverage — PASS
Config only; no application code.

#### 5. Completeness & Cleanup — PASS
- minor: META-PLAN's *Assumptions to revisit* calls the sandbox block "shadowed from agent reads"; now it is tracked.
- minor: the hard-coded path is undocumented.

#### 6. Consistency & Style — PASS
vitest and @vitest/ui stay exact-pinned together.
- minor: the hard-coded path.

#### 7. Integration Risk — PASS
- minor: the hard-coded path.
- minor: a checkout or worktree that already has an untracked or linked `.claude/settings.json` would hit "untracked working tree file would be overwritten" on update. None exist today.

#### 8. Error Handling & Silent Failures — PASS
- minor: on another machine the hard-coded path matches nothing, and worktree commits fail with a generic permission error.

### To-Do: Required Changes

- [x] **Decide whether to deny `.git/hooks` and `.git/config`** — `.claude/settings.json` — add them to `sandbox.filesystem.denyWithinAllow` if worktree commits still work without writing them; otherwise accept. Done: both added to `denyWrite`. The sandbox already kept them read-only (checked 2026-12-10); the explicit entries keep that if the built-in protection changes.
- [ ] **Decide whether `/tmp` is needed in `allowWrite`** — `.claude/settings.json` — drop it if `$TMPDIR` covers worktree commits.
- [ ] **Note the machine-specific `.git` path** — `CLAUDE.md` — one line saying `allowWrite` names this checkout's absolute path and must change if the repo moves (or accept as is: single-owner repo).
- [ ] **Reword the sandbox item in META-PLAN's *Assumptions to revisit*** — `plans/META-PLAN.md` — say the block is now tracked, at the next fold-back.
- [ ] **Remove any pre-existing `.claude/settings.json` in other checkouts before they pull this** — none today; applies to worktrees cut before the merge.
