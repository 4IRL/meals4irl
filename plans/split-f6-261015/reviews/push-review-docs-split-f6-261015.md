# Push Review: docs/split-f6-261015

## Review 1
Generated: 2026-10-15 08:11
Comparison: origin/main a1bb1ad..eef6298
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
All remaining F6 mentions are intentional retirement notes. Next F-ID F21, ranks 1–14, the effort tally of 30, dependencies, branches and phases are consistent, and F18/F19/F20 together cover F6's old scope with nothing dropped or duplicated. One minor wording conflict:
- (minor) `plans/META-PLAN.md:72`: the Shortest-path prose and the Soft preferences bullet say F19 and F20 "can run beside F7", but the Couplings bullet says F7 and F20 both edit the scan flow and must run one at a time.

#### 5. Completeness & Cleanup — PASS
No stale F6 references, placeholders or broken cross-references remain. F18/F19/F20 each have a full contract section, a ledger row and dependency edges. Three minor prose and wrap nits:
- (minor) `plans/META-PLAN.md:86`: the "Superseded, never built" note repeats F6's sizing detail ("scored 8/14 with split triggers…"), which is git's job under the History policy.
- (minor) `plans/META-PLAN.md:52`, ~1062–1063, ~1094–1095, ~1103: edited paragraphs have uneven line wraps, and one line runs past 100 characters.
- (minor) `plans/META-PLAN.md:~1101`: the catalog coupling bullet runs the F7/F20 scan-flow coupling and the post-F7 "Product governs size/unit/brand/ingredient" rule together.

### To-Do: Required Changes

- [x] **Reconcile the F7/F20 concurrency wording** — `plans/META-PLAN.md` (Shortest path ~line 72, Soft preferences bullet) — Say F19 can run beside F7, while F20 runs before or after F7 but never at the same time (both touch the scan flow), matching the Couplings bullet.
- [x] **Trim F6's sizing detail from the superseded note** — `plans/META-PLAN.md` ~line 86 — Reduce it to "F6 (catalog reshape I, added 2026-10-13) was split on 2026-10-15 into F18, F19 and F20."
- [x] **Split the catalog coupling bullet** — `plans/META-PLAN.md` ~line 1101 — Give the F18 template coupling, the F7/F20 scan-flow coupling and the post-F7 Product-governs rule a sentence or bullet each.
- [x] **Reflow the edited paragraphs** — `plans/META-PLAN.md` ~lines 52, 1062–1063, 1094–1095, 1103 — Rewrap them to the surrounding ~90-column width.
