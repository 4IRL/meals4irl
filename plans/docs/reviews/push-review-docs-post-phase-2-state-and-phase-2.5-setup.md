# Push Review: docs/post-phase-2-state-and-phase-2.5-setup

## Review 1
Generated: 2026-09-05 15:57
Comparison: origin/main...HEAD
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
Docs-only diff; no secrets, injection vectors, or unsafeguarded destructive commands. The one real risk the plan introduces (`npm run dev:lan` exposing the unauthenticated backend to the LAN via the Vite proxy) is already explicitly scoped, warned about, and paired with revert instructions in the new plan — flagged as minor/observational only.

#### 2. Correctness — FAIL
One major, factually wrong claim introduced by this diff, directly contradicted by a sibling file added in the same diff; one minor stale status marker.

#### 3. Simplicity & Conciseness — FAIL
A ~20-line WSL2/Hyper-V troubleshooting block is duplicated near-verbatim within `plans/mobile/mobile-reachability.md` itself, and the plan's Research Findings section stacks implementation trivia well past what the roadmap's own "small plan" framing calls for. The paired review document also re-derives Finding context inside its Design Decisions.

#### 4. Test Coverage — PASS
No application code in this diff; every falsifiable test-count claim in the docs (backend 311/5, frontend 29 files/222 tests) was independently re-run and matched, and the new plan already stages TDD steps and a dedicated verification pass.

#### 5. Completeness & Cleanup — FAIL
`plans/roadmap.md`'s Phase 2.5 status/staging text says the mobile-reachability plan hasn't been written yet, but this same diff commits the fully-written, already-reviewed plan and its review record — a direct self-contradiction in the merged docs.

#### 6. Consistency & Style — PASS
Clean, well-structured update that follows the repo's existing conventions (heading levels, terminology, plan-file skeleton). A few minor structural nits (missing "Out of scope" section, "Step 0" numbering, cosmetic phase-name drift) noted but non-blocking.

#### 7. Integration Risk — PASS
No conflicts with other in-flight plans on sequencing, phase numbering, or architecture. Every checkable factual claim in the README/backend-README/roadmap changes was verified against the actual repo and matched, aside from the stale test-count figure already covered under Correctness/Completeness.

#### 8. Error Handling & Silent Failures — PASS
Docs are unusually well instrumented for failure modes (the new plan checklists proxy 500s, wrong-slash 404/307s, LAN-firewall failures, and iOS cert-trust dead ends with expected output and remediation). One minor gap: the backend README's migration-script section doesn't spell out the recovery path if a script fails partway.

### To-Do: Required Changes

- [x] **Fix the "ten URL expectations across two test files" claim** — `plans/roadmap.md:67` — Replace "The same literal is asserted in ten URL expectations across `frontend/api/__tests__/pantryAPI.test.ts` and `productsAPI.test.ts`, which must move with it." with the verified count: 19 occurrences across four files (`pantryAPI.test.ts`: 3, `productsAPI.test.ts`: 8, `roomsAPI.test.ts`: 6, `ingredientsAPI.test.ts`: 2). This is already correctly stated in `plans/mobile/mobile-reachability.md`'s Research Findings (first bullet), added in this same diff — the two docs currently contradict each other.
- [x] **Reconcile Phase 2's stale heading marker with its Status entry** — `plans/roadmap.md:47` — The "### Phase 2 — Unit conversion service ✅ COMPLETE (2026-08-28)" heading uses a marker ("COMPLETE") not defined in the roadmap's own Status-markers legend (line 128, which defines only ✅ SHIPPED and ⟵ NEXT). Update the heading to "✅ SHIPPED (merged 2026-09-03, PR #11)" to match the Status list entry for the same phase.
- [x] **Deduplicate the WSL2/Hyper-V LAN troubleshooting block** — `plans/mobile/mobile-reachability.md` (Step 3, "Operator check — LAN reachability from Windows/WSL", ~lines 297-317; duplicated at Step 4's README "Phone cannot connect?" callout, ~lines 340-362) — Keep one canonical copy (the README callout, since that's what future operators will actually read) and have Step 3's operator-check bullet reference it instead of restating the PowerShell commands (`New-NetFirewallHyperVRule`, `Get-NetConnectionProfile`/`Set-NetConnectionProfile`, `New-NetFirewallRule`, `Test-NetConnection`, and the revert block).
- [x] **Trim the Research Findings section to what drives the plan's steps** — `plans/mobile/mobile-reachability.md` (Research Findings, ~lines 5-13) — Move exhaustive implementation trivia (byte-level percent-encoding behavior, zxing-wasm CDN internals, self-signed cert SAN/TTL mechanics, npm sandbox cache failure modes) into code comments or the review record; keep only the facts that actually drive a step's design (where the hardcoded base lives, that routes need the `/api` prefix stripped, that the sandbox can't bind the dev ports). The plan is 494 lines for work the roadmap itself stages as "a small, standalone pass ... not a numbered-phase-sized one" (`plans/roadmap.md`, Phase 2.5 staging section).
- [x] **Have Design Decisions reference their Finding instead of re-deriving it** — `plans/mobile/reviews/mobile-reachability-review.md` (~line 751 onward; e.g. DD-1/Finding #4, DD-2/Finding #5, DD-4/Finding #9) — Each Design Decision's "Context" paragraph currently re-explains the mechanism its cited Finding already covers. Have it reference the Finding number and state only what's new (the options/trade-offs considered).
- [x] **Update the Phase 2.5 status text to reflect that the plan now exists** — `plans/roadmap.md:65` and `plans/roadmap.md:131` — Both lines currently say the mobile-reachability plan hasn't been written yet ("write via `/plan-creator` as ...", "no plan file yet"), but this same diff commits the fully-written and reviewed `plans/mobile/mobile-reachability.md` (verdict: "Proceed after minor fixes"). Update both lines to state the plan is written and reviewed, and ready to execute (e.g. on `feature/mobile`).
- [x] **Add an "Out of scope (future plans)" section for consistency** — `plans/mobile/mobile-reachability.md` (before `## Status`) — Every other multi-step plan in `plans/` (`plans/units/unit-conversion-service.md`, `plans/pantry/barcode-scanner-integration.md`, `plans/backend/recipe-canonical-format-and-seeding.md`, `plans/complete/tdd-bootstrap-and-coverage.md`) carries this section as a peer of `## Steps`. Add one listing what's explicitly deferred (mkcert/trusted-CA cert, PWA manifest/service worker, reverse proxy/compose, VPN, kiosk mode) — this diff's scope boundary is currently folded into the Summary and into `plans/roadmap.md`'s "Out of scope (stays in Phase 4)" bullet instead.
- [x] **Add a migration-script failure recovery note** — `backend/README.md:19` — The "Data migrations" paragraph documents that each script refuses to run without a fresh `M4I.db.bak`, is idempotent, and prints rows affected, but doesn't say what to do if the script fails partway. Add a sentence noting the recovery path, e.g. "If the script errors partway, the backup at `M4I.db.bak` is the rollback copy; since the migration is idempotent, fix the underlying data issue and re-run rather than restoring unless the DB looks corrupted."

## Review 2
Generated: 2026-09-05 18:38
Comparison: origin/main...HEAD
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
Docs-only diff; no secrets, injection vectors, or unsafeguarded destructive operations. The two observations (the opt-in `npm run dev:lan` LAN exposure and the gitignored-path `rm -rf plans/mobile/tmp/` cleanup step) are both already scoped/warned/reverted or safely path-limited — no action required.

#### 2. Correctness — PASS
Every checkable factual claim across all six changed files was independently re-verified against the actual codebase (line numbers, test counts, the 19-occurrence URL-literal breakdown, PR/commit references) and matched exactly; the docs are internally consistent and the Review 1 to-do fixes were all correctly applied.

#### 3. Simplicity & Conciseness — FAIL
The Review 1 fix that deduplicated the WSL2/Hyper-V troubleshooting block missed a second instance of the same problem: `plans/mobile/mobile-reachability.md`'s Research Findings "Branch" bullet still restates Step 0's git-staging/commit-collapse procedure near-verbatim. A second, minor duplication (a line-number index of doc edits that just previews Steps 2/4/6) also remains.

#### 4. Test Coverage — PASS
No application code in this diff; every falsifiable test-count and occurrence-count claim was independently re-run and matched, and the plan stages concrete TDD cycles and operator checklists rather than vague verification language.

#### 5. Completeness & Cleanup — PASS
The Review 1 required fixes are all verifiably applied. Two minor leftovers found: a Research Findings bullet still phrases an already-fixed roadmap discrepancy in the present tense, and two Design Decisions section headings in the review file still say "awaiting user input" despite every decision under them already being resolved.

#### 6. Consistency & Style — PASS
Plan skeleton, status-marker usage, and formatting all follow repo convention. Only cosmetic, non-blocking deviations noted (Step 0 numbering, Status-section tables in place of the usual bullet-checkbox format, phase number embedded in the plan title) — no action required, consistent with how Review 1 treated similar cosmetic nits.

#### 7. Integration Risk — PASS
No conflicts with other in-flight plans; roadmap.md's status text matches the actual `## Status` blocks in both `unit-conversion-service.md` and `mobile-reachability.md`, and all PR/commit references verify against git history.

#### 8. Error Handling & Silent Failures — PASS
Documented procedures remain unusually well instrumented for failure modes and recovery (the Review 1 migration-recovery note, proxy-error symptoms, WSL2/Hyper-V fallback with revert commands); no fallback masks a real problem.

### To-Do: Required Changes

- [x] **Trim the duplicated git-branching procedure in Research Findings** — `plans/mobile/mobile-reachability.md` (Research Findings "Branch" bullet, ~line 13, vs. Step 0's "Branch" to-do, ~lines 22-29) — Both currently explain in full: that each `git add` names only its own path (not `git add .`), that `/git-commit`'s default staging could still collapse the two commits, that `git log --oneline -2` is the check, that a collapse is an accepted outcome, and the git-push skill's `plans/<segment-after-slash>/reviews/` filing rule plus the docs-branch-then-`feature/mobile` sequencing. Trim the Research Findings bullet down to facts Step 0 doesn't already state (e.g. just the current branch's uncommitted/untracked state at research time) and have it reference Step 0 for the staging procedure instead of re-deriving it — the same fix already applied to the WSL2/Hyper-V block in Review 1.
- [x] **Drop or shorten the "Docs to touch" line-number inventory** — `plans/mobile/mobile-reachability.md` (Research Findings "Docs to touch" bullet, ~line 20) — This bullet lists the exact line numbers of every README/roadmap edit, duplicating the line-anchored to-do items already given in full in Steps 2, 4, and 6. Either drop the bullet or shorten it to a one-line pointer ("see Steps 2/4/6 for exact locations") since the Steps already carry the authoritative references.
- [x] **Reword the stale-framing Research Findings bullet to past tense** — `plans/mobile/mobile-reachability.md` (Research Findings bullet 1, ~line 7) — The bullet says "The roadmap's 'ten URL expectations across two test files' undercounts..." as if the roadmap still has the wrong count, but this same diff already corrected `plans/roadmap.md:67` to the verified count (commit 4b61170). Reword to past tense, e.g. "The roadmap previously undercounted this as 'ten URL expectations across two test files'; it was corrected during push-review to the verified count: 19 times across four files (...)".
- [x] **Fix the stale "awaiting user input" Design Decisions headings** — `plans/mobile/reviews/mobile-reachability-review.md` (Pass 2 heading ~line 348, Pass 3 heading ~line 547) — Both headings still read "### Design Decisions (awaiting user input)" even though every decision listed under each (DD-17 through DD-30) already carries a "**Chosen:**" resolution line. Update both to match the Pass 1 heading convention (~line 87, "### Design Decisions (resolved 2026-09-04 — all 16 applied to the plan)"), e.g. "### Design Decisions (resolved 2026-09-05 — all applied to the plan)".

## Review 3
Generated: 2026-10-07 22:10
Comparison: origin/main 61aa432..7ca4f4f
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
No secrets, private IPs or personal data. M4I.db "never delete" stated; Cloudflare tunnel gated on auth (Phase 6). Minor: `dev:lan` exposes the unauthenticated API on the LAN (already documented with a callout); the `rm -rf plans/mobile/tmp/` cleanup is scoped to a gitignored dir. No action needed.

#### 2. Correctness — PASS
All cited paths, npm scripts, SQL_ECHO parsing, proxy/CORS config and test baselines verified (backend 311 passed/5 skipped; frontend 29 files/222 tests).
- minor: `plans/roadmap.md` Phase 2 cites commits `a32fe0a`…`e05a552`, which no longer resolve (rewritten before merge).

#### 3. Simplicity & Conciseness — PASS
- minor: `plans/mobile/mobile-reachability.md` Step 0 "Branch" to-do mixes the original staging procedure with later caveats.
- minor: Research Findings repeat mechanics Steps 1-4 restate.
- minor: review records restate PASS summaries at length (acceptable as audit record).

#### 4. Test Coverage — PASS
Docs only; the mobile plan specifies Red/Green tests and operator checks for each behavior.

#### 5. Completeness & Cleanup — PASS
- minor: `plans/mobile/reviews/mobile-reachability-review.md` Pass 1/2 verdicts read "Requires changes" though Pass 3 supersedes them.

#### 6. Consistency & Style — PASS
- minor: `plans/roadmap.md:55` Phase 2.5 says mkcert/cert-trust, while the plan uses plugin-basic-ssl self-signed.
- minor: `plans/mobile/mobile-reachability.md:81` never explicitly creates `feature/mobile`.
- minor: roadmap calls the plan "small" (~five steps) though it has Steps 0-7.

#### 7. Integration Risk — PASS
- minor: `plans/mobile/mobile-reachability.md` Step 5 row 7 writes to the live `backend/M4I.db` from a phone without a backup precondition.

#### 8. Error Handling & Silent Failures — PASS
- minor: `plans/mobile/mobile-reachability.md:371` iOS self-signed-cert camera refusal has no named fallback.

### To-Do: Required Changes

- [ ] **Replace the stale Phase 2 commit range** — `plans/roadmap.md` (Phase 2 section) — `a32fe0a`…`e05a552` no longer resolve; cite the PR #11 merge commit `5adea4b` instead or drop the range.
- [ ] **Align the Phase 2.5 dev-HTTPS wording with the plan** — `plans/roadmap.md:55` and definition-of-done item (5) — Say plugin-basic-ssl self-signed with an interstitial bypass (no trust profile), matching `plans/mobile/mobile-reachability.md`; also drop "small"/"about five steps" for the plan's size.
- [ ] **Rewrite Step 0's Branch to-do as current state** — `plans/mobile/mobile-reachability.md` Step 0 — State that the commits exist on the docs branch and that the remaining actions are push, merge, then `git checkout -b feature/mobile` from the merged main (explicit to-do); drop the obsolete two-commit staging commands and collapse caveats.
- [ ] **Trim Research Findings to facts that drive a step** — `plans/mobile/mobile-reachability.md` Research Findings — Point to Steps 1-4 for Hyper-V fallback order, proxy error text and npm cache mechanics instead of restating them.
- [ ] **Add a backup precondition before the phone write matrix** — `plans/mobile/mobile-reachability.md` Step 5 — Take the README "Backups" online backup to `backend/M4I.db.bak` before row 7 writes a Product/PantryItem into the live DB.
- [ ] **Name the iOS cert fallback** — `plans/mobile/mobile-reachability.md:371` Step 5 — Name the Phase 4 mkcert path as the fallback if iOS Safari refuses the camera over the self-signed cert.
- [ ] **Mark superseded review verdicts** — `plans/mobile/reviews/mobile-reachability-review.md` — Add a one-line note that the Pass 1/2 verdicts are superseded by Pass 3.
