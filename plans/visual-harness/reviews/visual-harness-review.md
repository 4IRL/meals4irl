# Review: Playwright visual harness (F44)

## Review — 2026-12-14
Plan snapshot: /home/rmila/Code/meals4irl plans/visual-harness/visual-harness.md blob ad762f1b2d64a136a384f8dd4c0d568263814fc5

### Summary
The chain (start script → uvicorn on a throwaway `M4I_DB_PATH` file → seed → `/healthz` → Vite `/api` proxy → generate → Sunday-start week) traces end to end. The gaps are in the layout checker's filters (fully covered or fully off-screen controls go unreported), where expected-fail markers are placed, tab readiness, a red intermediate typecheck, a mis-ordered Red-test call, and missing bookkeeping (no verification-log section). Needs changes before proceeding.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 3 major, 2 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 2 major, 1 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 1 major, 5 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 2 major, 5 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 6 major, 4 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 4 major, 9 minor |

### Findings

#### Major (should fix)
- **[Step 4] Hit-test filter hides a fully covered control** _(#1, #5)_: a control whose centre another control covers is dropped before rule (1), so the worst overlap goes unreported; no fixture covers it. → pass1-DD-1.
- **[Step 4] Off-screen rule (4) can never fire for a fully off-screen control** _(#1, #6)_: the clipping/hit-test filter removes it first. → pass1-DD-2.
- **[Step 5] `test.fail` before the tab loads masks load failures** _(#5, #6)_. → pass1-DD-3.
- **[Step 5] Ready signals miss a second mount fetch; Utilities' `networkidle` can resolve early; error states count as ready** _(#2, #6)_. → pass1-DD-4.
- **[Step 2] `@types/node` reaches vite.config.ts and frontend/ through vite's `/// <reference types="node" />`** _(#4; minor in #1, #3, #6)_: DD-1's rationale and two vite.config.ts comments become false. → pass1-DD-5.
- **[Step 2] Step 2 commits a red typecheck (TS18003)** _(#3, #5)_. → pass1-DD-6.
- **[Step 7] M4I.db stat gate spans hours and the owner's own use** _(#5)_. → pass1-DD-7.
- **[Step 2] Red test calls `resolve('build', 'test')`; the helper is `resolve(mode, command)`** _(#1, #3, #4, #5, #6)_: TS2345 and wrong semantics. Mechanical.
- **[Step 3] No Verification log section, though Steps 3, 5 and 7 write to it** _(#3, #5, #6)_. Mechanical.
- **[Step 4] Overlap fixtures give no sizes; the clipping fixture passes trivially unless the sibling below the list is interactive** _(#5, #6)_. Mechanical.

#### Minor (nice to fix)
- **[Step 3] No positive check that the throwaway database was used** _(#5)_. → pass1-DD-8.
- **[Step 5] `Tab` type used by known-defects.ts is never defined** _(#1, #3)_.
- **[Step 5] `fixedBy: 'F45' | 'F47'` type blocks later features' entries** _(#6)_.
- **[Step 1] Exact suite total in the Verify gate** _(#3, #4, #5, #6)_.
- **[Step 1] `BACKEND_DIR` undefined; stdlib import placement unspecified** _(#4)_.
- **[Step 1] env.example wording "developer/test use only" conflicts with F16's planned production use; Baseline/F16/F25 "only SQL_ECHO" lines need fold-back** _(#4)_.
- **[Step 1] Docs don't say the migration scripts ignore `M4I_DB_PATH`** _(#6)_.
- **[Step 6] README *Stack and layout* table goes stale** _(#4)_.
- **[Step 6] Goal's "video or traces on demand" and the one-viewport screenshot limit are not documented** _(#2, #6)_.
- **[Step 3] META-PLAN open risk (e) (F42 Cloudflare Access) is not addressed** _(#6)_.
- **[Step 6] Project facts `Port caveats: none` goes stale; no fold-back hand-off** _(#6)_.
- **[Step 7] Multi-file `grep -n M4I_DB_PATH` passes when only one file matches** _(#5)_.

#### Descriptive (deferred to final cleanup)
- Anchor-lint: 17 `path:NNN` line citations.

### Verification Gaps
- **Step 3**: positive evidence that `M4I_DB_PATH` reached uvicorn (pass1-DD-8).
- **Step 4**: full-cover and fully-off-screen fixtures (pass1-DD-1, DD-2).

### To-Do: Mechanical Fixes (auto-applied)
- [x] M1 Step 2 Red uses `resolve('test')` (helper is `resolve(mode, command='serve')`) _(applied by fixing subagent)_
- [x] M2 `type Tab = (typeof TABS)[number]` exported from app.ts _(applied by fixing subagent)_
- [x] M3 `## Verification log` section added; all mentions point at it _(applied by fixing subagent)_
- [x] M4 Exact suite totals replaced by "full suite passes, only the 5 DailyNote skips" _(applied by fixing subagent)_
- [x] M5 `BACKEND_DIR` defined as in test_rebuild_product_table.py; `Mapping` import placed after `import os` _(applied by fixing subagent)_
- [x] M6 Neutral env.example wording; scripts ignore `M4I_DB_PATH` documented; META-PLAN SQL_ECHO lines handed off _(applied by fixing subagent)_
- [x] M7 Explicit px geometry for every fixture; interactive element below the clipping list _(applied by fixing subagent)_
- [x] M8 `fixedBy` is a string F-ID /^F\d+$/ _(applied by fixing subagent)_
- [x] M9 README stack table rows; `--trace on` (1.61.1 has no `--video` flag: config `video: 'on'` instead); screenshot limit noted _(applied by fixing subagent)_
- [x] M10 Hand-off: F42 risk (e) and Port caveats _(applied by fixing subagent)_
- [x] M11 Step 7 per-file `M4I_DB_PATH` loop _(applied by fixing subagent)_
- [x] Fixtures carry `<meta name="viewport" content="width=device-width, initial-scale=1">` _(applied by whole-document re-run)_
- [x] Clipping list uses `overflow-x:hidden;overflow-y:auto` _(applied by whole-document re-run)_
- [x] Step 3 live-DB stop has a converging resume procedure _(applied by whole-document re-run)_

### Design Decisions (awaiting user input)

#### DD-1: [Step 4] Fully covered control dropped by the hit-test
**Context:** DD-6's hit-test keeps an element only if `elementFromPoint` at its centre returns it or a descendant, so a control fully covered by another control is never compared.

| # | Option | Trade-off |
|---|---|---|
| 1 | Hit-test also passes when it returns another interactive candidate (or its descendant); add a full-cover fixture → one `overlap` | One extra lookup; still drops elements behind non-interactive overlays |
| 2 | Drop the hit-test | Controls behind open modals would be compared |
| 3 | Accept the gap | Misses the worst overlap |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Hit-test also passes on another interactive candidate; full-cover fixture (assumed: dd-policy, dd-261215-001) Hit-test also passes when it returns another interactive candidate (or its descendant); add a full-cover fixture → one `overlap` (assumed: dd-policy, dd-261215-001)

#### DD-2: [Step 4] Off-screen rule unreachable
**Context:** rule (4) runs on elements that already passed the clip/hit-test filter, which removes fully off-screen controls.

| # | Option | Trade-off |
|---|---|---|
| 1 | Rule (4) uses elements passing only size (unclipped), visibility, pointer-events and aria-hidden filters; add a fixture with a button wholly past the edge (none straddling) → one `offscreen` | Separate candidate set per rule |
| 2 | Clamp the hit point into the viewport | Still drops fully clipped controls |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Rule (4) over base candidates (no clip, no hit-test); fully-off-screen fixture (assumed: dd-policy, dd-261215-002) Rule (4) uses elements passing only size (unclipped), visibility, pointer-events and aria-hidden filters; add a fixture with a button wholly past the edge (none straddling) → one `offscreen` (assumed: dd-policy, dd-261215-002)

#### DD-3: [Step 5] Where expected-fail applies
| # | Option | Trade-off |
|---|---|---|
| 1 | Move the `knownDefect` lookup, `test.fail` and annotation to just before `expectCleanLayout` | Load failures stay real failures |
| 2 | Assert issues > 0 instead of `test.fail` | Different reporting |
| 3 | Keep at top | Masks crashes |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Expected-fail marked just before `expectCleanLayout` (assumed: dd-policy, dd-261215-003) Move the `knownDefect` lookup, `test.fail` and annotation to just before `expectCleanLayout` (assumed: dd-policy, dd-261215-003)

#### DD-4: [Step 5] Tab readiness
| # | Option | Trade-off |
|---|---|---|
| 1 | One shared wait: count in-flight `/api/` requests (listeners attached in `openApp`), poll to 0 after the tab's visible signal, then two animation frames; and `expect(page.getByRole('alert')).toHaveCount(0)` | Uniform, no per-tab fetch knowledge |
| 2 | Per-tab content signals | Must be revisited per new fetch |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Shared in-flight `/api/` counter, two rAF, no `role=alert` (assumed: dd-policy, dd-261215-004) One shared wait: count in-flight `/api/` requests (listeners attached in `openApp`), poll to 0 after the tab's visible signal, then two animation frames; and `expect(page.getByRole('alert')).toHaveCount(0)` (assumed: dd-policy, dd-261215-004)

#### DD-5: [Step 2] `@types/node` leak
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept; correct DD-1 rationale and reword the two vite.config.ts comments | Honest docs |
| 2 | As 1 plus an ESLint no-restricted-globals guard | Extra rule |
| 3 | Plan text only | Stale comments |

**Labels:** kind=dd category=docs-wording reversible=yes rework=low · Recommended: 1

**Chosen:** Accept, fix DD-1 rationale and the two vite.config.ts comments (asked, dd-261215-005) Accept; correct DD-1 rationale and reword the two vite.config.ts comments (asked, dd-261215-005)

#### DD-6: [Step 2] Red intermediate typecheck
| # | Option | Trade-off |
|---|---|---|
| 1 | Move the tsconfig.e2e.json box (file + root reference) into Step 3 after playwright.config.ts | Every step ends clean |
| 2 | Keep red commit | Relies on a note |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1

**Chosen:** Move tsconfig.e2e.json box to Step 3 (asked, dd-261215-006) Move the tsconfig.e2e.json box (file + root reference) into Step 3 after playwright.config.ts (asked, dd-261215-006)

#### DD-7: [Steps 3, 7] Proving M4I.db is untouched
| # | Option | Trade-off |
|---|---|---|
| 1 | Bracket each e2e run (stat before/after in the same call) in Steps 3 and 7; drop the cross-step comparison | Immune to the owner's own use |
| 2 | Keep the cross-step check, ask on mismatch | Can stall /run-plan |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Bracket each e2e run with stat (asked, dd-261215-007) Bracket each e2e run (stat before/after in the same call) in Steps 3 and 7; drop the cross-step comparison (asked, dd-261215-007)

#### DD-8: [Steps 3, 7] Positive throwaway-DB check
| # | Option | Trade-off |
|---|---|---|
| 1 | `test -s tmp/e2e/m4i-e2e.db` after the smoke run and Step 7's run | One line |
| 2 | Stat check only | Negative evidence only |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Add `test -s tmp/e2e/m4i-e2e.db` (asked, dd-261215-008) `test -s tmp/e2e/m4i-e2e.db` after the smoke run and Step 7's run (asked, dd-261215-008)

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| M1 resolve('test') | 1/7 | viteConfig.test.ts helper | pass |
| DD-5 comment gate | 1 | live vite.config.ts; scratch with replacements | fails live, passes scratch |
| DD-7/DD-8 bracket | 1 | e2e swapped for true/false; DB absent/modified/empty | rc propagated, mismatch and missing detected |
| M11 per-file loop | 1 | live tree; scratch all-present; one missing | prints 4 / nothing / 1 |
| M2, M8, DD-4 | 7 | whole plan | no stale names; producers before consumers |
| M3, M9, DD-1 | 7 | stale-string sweep | only intended quotes remain |
| DD-6 box move | 6 | Step 3 box order | inputs exist before typecheck |
| Step 4 fixtures | 2 | each fixture through rules 1-4 | expected counts follow (after viewport-meta and overflow-x fixes) |
| UNRESOLVED stops | 4 | remedy then resume | converge (Step 3 live-DB stop fixed) |
| New boxes | 8 | sibling conventions | pass |

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3 read eslint/tsconfig; `Tab`, `BACKEND_DIR` gaps found |
| Type annotations | [x] | #1 checked resolve helper signature, Mapping import |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced generate route, error states on tabs |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 read conftest, viteConfig.test, rebuild subprocess tests |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6 read META-PLAN F44/F45/F47; no schema change |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4 verified @types/node leak with repo tsc |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 read CLAUDE.md, README, backend/README |

## Review — 2026-12-15 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/visual-harness/visual-harness.md blob 00e1ff9d2401b4748831f5134897b10379e918f1

### Summary
Pass 1's resolutions were re-verified against source by all six reviewers and hold. Four new majors: a typecheck/lint gate is missing after Step 5's new TypeScript, rule (4) misses controls clipped by an inner pane edge inside the viewport, Step 5's triage has no stop for a real app load failure, and nothing proves the fixed clock reached the planner. Needs changes.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 2 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 2 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 1 major, 1 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 3 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 1 major, 2 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 2 major, 5 minor |

### Findings

#### Major (should fix)
- **[Step 5] No typecheck/lint gate after Step 5's new e2e TypeScript** _(#3)_. Mechanical.
- **[Step 4] Rule (4) misses a control clipped by an ancestor edge inside the viewport** _(#6)_: the kiosk's centred `container` `<main>` and inner `overflow-hidden` panes. → pass2-DD-1.
- **[Step 5] No stop for a real app failure that is neither layout nor harness bug** _(#6)_. → pass2-DD-2.
- **[Step 5] Nothing fails if the fixed clock never takes effect** _(#5)_. → pass2-DD-3.

#### Minor (nice to fix)
- **[Step 5] Harness-bug fixes can narrow DD-6 unrecorded** _(#6)_. → pass2-DD-4.
- **[Step 3] `VITE_API_BASE_URL` (shell or `.env*.local`) bypasses the `/api` proxy** _(#2, #6)_. → pass2-DD-5.
- **[Step 3] META-PLAN's conditional guard test neither written nor declined** _(#6)_. → pass2-DD-6.
- **[Step 5] `role=alert` check misses most mount-fetch failures** _(#2)_. → pass2-DD-7.
- **[Step 2] ESLint rules-of-hooks override for fixtures the plan never writes** _(#4)_. → pass2-DD-8.
- **[Step 4] Icon fixture passes without the pointer-events filter** _(#5)_. → pass2-DD-9.
- **[Steps 4, 5, 7] Port/browser stop exists only in Step 3** _(#3)_.
- **[Step 4] Fixtures render in quirks mode; hit-test point vs counted box use different clip ancestors** _(#1)_.
- **[Step 5] F45 reconciliation covers only one case; `knownDefect` body/return unstated** _(#6)_.
- **[Steps 1, 7] env.example header NOTE stale; env.example missing from Step 7's loop** _(#4, #5)_.

### To-Do: Mechanical Fixes (auto-applied)
- [x] P2-M1 Step 5 typecheck+lint gate after the new e2e TypeScript _(applied by fixing subagent)_
- [x] P2-M2 Port/browser stop referenced in Steps 4, 5, 7 _(applied by fixing subagent)_
- [x] P2-M3 `<!DOCTYPE html>` on every fixture _(applied by fixing subagent)_
- [x] P2-M4 Hit-test point uses the counted box's clip ancestor _(applied by fixing subagent)_
- [x] P2-M5 F45 reconciliation covers all cases _(applied by fixing subagent)_
- [x] P2-M6 `KnownDefect` type and `knownDefect` body _(applied by fixing subagent)_
- [x] P2-M7 env.example header NOTE rewritten _(applied by fixing subagent)_
- [x] P2-M8 env.example in Step 7's loop _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

| DD | Step | Decision | Labels | Chosen |
|---|---|---|---|---|
| pass2-DD-1 | 4 | Rule (4) measures against the nearer of the viewport edge and the nearest `overflow-x` ≠ `visible` ancestor's padding box (left/right only); fixture: 200×100 `overflow:hidden` div holding a button at (250,10) → one `offscreen` / or document as undetected | testing yes/low | Measure against nearer clip edge, add fixture (assumed: dd-policy, dd-261215-009) _(applied as the box inside the ancestor's borders, so a vertical scrollbar counts as inside; same intent, fixture results identical)_ |
| pass2-DD-2 | 5 | Triage: app load failure → canonical UNRESOLVED stop / allow expected-fail for load failures | testing yes/low | Canonical UNRESOLVED stop naming tab, project and error (assumed: dd-policy, dd-261215-010) |
| pass2-DD-3 | 5 | Meals signal waits for the seeded week label / rely on screenshot read | testing yes/low | Wait for the seeded week's label (assumed: dd-policy, dd-261215-011) |
| pass2-DD-4 | 5 | Record each helper exclusion in DD-6 and the Verification log / fixture is the record | testing yes/low | Record exclusions (assumed: dd-policy, dd-261215-012) |
| pass2-DD-5 | 3 | Vite webServer `env: { VITE_API_BASE_URL: '/api' }` / `env -u` / README note | testing yes/low | Pin `/api` in webServer env (assumed: dd-policy, dd-261215-013) |
| pass2-DD-6 | 3 | Guard untested + hand-off note / pytest with symlinked tmp/e2e | testing yes/low | Accept untested, hand-off note (assumed: dd-policy, dd-261215-014) |
| pass2-DD-7 | 5 | Record `/api` responses ≥400 and failed requests, assert none per tab, keep alert check / correct prose only | testing yes/low | Uniform API-error gate (assumed: dd-policy, dd-261215-015) |
| pass2-DD-8 | 2 | Drop the rules-of-hooks override (keep globals, ignores) / keep | testing yes/low | Drop the rule override (assumed: dd-policy, dd-261215-016) |
| pass2-DD-9 | 4 | Icon `cursor:pointer` + `visibility:hidden` and `aria-hidden` fixtures / cursor only / leave | testing yes/low | Cursor pointer plus two fixtures (assumed: dd-policy, dd-261215-017) |

pass2-DD-2 reconciled (asked, dd-261215-018): app fix, or F-ID + `kind: 'load'` entry skipped with `test.fixme` before `openApp`.

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| Step 4 fixtures (P2-M3, pass2-DD-1, DD-9) | 1+2 | 14 fixtures from the plan text on iPhone 13/WebKit, Pixel 7/Chromium, 1920×1080 Chromium (Playwright 1.61.1 scratch) | every stated count holds; old rule 4 misses clip-edge; removing each filter trips its fixture |
| pass2-DD-3 week label | 1+2 | `formatWeekRange` with repo dayjs | fixed clock → `Oct 5–11`; real clock → `Dec 13–19` |
| P2-M8 doc loop | 1+2 | today / all patched / env.example unpatched | 5 missing / nothing / 1 missing |
| Steps 3/7 bracket | 1 | npm stubbed exit 3 and 0 | rc propagated; absent/present reported |
| pass2-DD-5 env pin | 1 | Playwright runner env merge, Vite loadEnv, resolveApiBase | merge keeps PATH; process.env wins; `/api` no warning |
| pass2-DD-2 stop | 4 | remedy → resume | converged after reconciliation (dd-261215-018); triage re-run idempotent |
| Gate fixes | (e) | DD-9 wording, Step 4 Refactor stop scope, triage idempotence | applied by whole-document re-run |

## Review — 2026-12-15 (Pass 3)
Plan snapshot: /home/rmila/Code/meals4irl plans/visual-harness/visual-harness.md blob ac4b834b28b068e54bc97f2148c8c954b3387f8b

### Summary
All six reviewers PASS; Pass 1 and Pass 2 resolutions re-verified against source and Playwright 1.61.1. 0 critical, 0 major. Five minors, all applied. Pass 3 clean: plan is ready for implementation.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 1 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 0 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 1 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 1 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 2 minor |

### Findings

#### Minor (nice to fix)
- **[Step 5] Uncaught page errors are named in triage but never recorded** _(#6)_ → pass3-DD-1.
- **[Step 4] Rule (2) cannot fire in the app: `html, body { overflow-x: hidden }` (frontend/index.css) makes `<body>` the clipper** _(#1)_ → pass3-DD-2.
- **[Step 5] Nothing exercises the API-error gate** _(#5)_ → pass3-DD-3.
- **[Step 6] README doesn't say each run clears `e2e-results/`** _(#6)_. Mechanical.
- **[Step 1] `from database import` names not alphabetized** _(#4)_. Mechanical.

### To-Do: Mechanical Fixes (auto-applied)
- [x] P3-M1 README: each run clears `e2e-results/` (verified in Playwright 1.61.1 runner); hand-off note for F47 _(applied by fixing subagent)_
- [x] P3-M2 `from database import BASE_DIR, resolve_sqlite_path` _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

| DD | Step | Decision | Labels | Chosen |
|---|---|---|---|---|
| pass3-DD-1 | 5 | `pageerror` into the per-tab error list / reword triage | testing yes/low | `apiAndPageErrors` with `pageerror` listener (assumed: dd-policy, dd-261215-019) |
| pass3-DD-2 | 4 | Rule (2) also checks `body.scrollWidth`, at most one issue per page, plus a body-clipper fixture / accept with note | testing yes/low | Check body too, one issue per page, fixture (assumed: dd-policy, dd-261215-020) |
| pass3-DD-3 | 5 | `e2e/app-support.spec.ts` routes `**/api/rooms/` to 500 and expects `openTab` to reject / accept with comment | testing yes/low | Add the self-test spec (assumed: dd-policy, dd-261215-021) |

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| pass3-DD-2 fixtures | 1+2 | existing 200vw and new body-clipper fixture on all 3 projects | exactly one issue each; documentElement-only rule misses body-clipper; split pushes double-report (hence one-per-page) |
| pass3-DD-1/DD-3 | 1+2 | stand-in page with the plan's openApp/openTab, Playwright 1.61.1 | 500 on rooms rejects openTab; sync/rejection/MessageChannel throws caught; miswired `isApi` fails the self-test; setTimeout throws under fixed clock escape `pageerror` (documented) |
| P3-M1 | 1 | Playwright 1.61.1 runner `createRemoveOutputDirsTask` | outputDir cleared per run |
| Rename sweep | 7 | whole plan | no stale `apiErrors` / "API errors" text |

Pass 3 clean (0 critical, 0 major executable/external). Plan is ready for implementation.

### Descriptive cleanup: 16 fixed, 0 dropped

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| Rule (4) misses a control clipped by an inner pane edge | major | step-5f:dd-application | fix_regression | pass1-DD-2's self-check had no clip-edge-inside-viewport fixture | yes | not logged (review due: critical only) |
| No stop for a real app load failure | major | step-5f:dd-application | fix_regression | check 4 not walked on the triage outcomes pass1-DD-3 created | yes | not logged (review due: critical only) |
| No typecheck/lint gate after Step 5's new TypeScript | major | subagent-3:ordering | scoped_too_narrowly | gate check applied to Steps 2-3 only | yes | not logged (review due: critical only) |
| Nothing proves the fixed clock reached the planner | major | subagent-5:verification | verification_stopped_at_text | `setFixedTime` accepted as written | yes | not logged (review due: critical only) |

### Plan-Creator Misses
| Finding | Severity | Unit | Ledger id |
|---|---|---|---|
| `resolve('build','test')` against `resolve(mode, command)` | major | research-4:test-infra | not logged (review due: critical only) |
| `@types/node` "loaded only by e2e" claim | major | research-1:architecture | not logged (review due: critical only) |
