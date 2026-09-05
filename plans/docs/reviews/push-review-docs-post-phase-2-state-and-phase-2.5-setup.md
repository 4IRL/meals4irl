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
