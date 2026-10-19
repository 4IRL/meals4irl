# Push Review: docs/kiosk-research

## Review 1
Generated: 2026-10-13 23:23
Comparison: origin/main 2ec2118a4f5a6b050565bde20822abcd62ce0cc7..887b3ac5ed0519258b5e0682021d38cbfa72c5fc
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
Prices and totals add up, the shortlist matches the recommendation, and the decision-path cross-references resolve; only Pi 4/Pi 5 wording ambiguities.
- (minor) `plans/kiosk/research-kiosk-hardware.md:9` — "the Pi 5's Tailscale 100.x address" means the app-server Pi 5, while the kiosk proposes a second, separate Pi 5; the two are easy to conflate.
- (minor) `plans/kiosk/research-kiosk-hardware.md:38` — "exactly like the chores4irl wall Pi", but per the household-hosting rollout decision that wall Pi is a Pi 4 (4 GB) running Pi-hole, not a Pi 5.
- (minor) `plans/kiosk/research-kiosk-hardware.md:11` — the LAN-only fallback relies on a Pi-hole override, but Pi-hole is rollout step 4 and not deployed yet.

#### 5. Completeness & Cleanup — PASS
Tables are well-formed, there are no placeholders or TODOs, and `plans/kiosk/` fits the `plans/<topic>/` convention; minor polish only.
- (minor) `plans/kiosk/research-kiosk-hardware.md:73` — "Open checks before buying" has no owner or next step and doesn't say which Phase 4 feature consumes it.
- (minor) `plans/kiosk/research-kiosk-hardware.md:29` — the Power column is "n/a" for options 3–5 while options 1–2 give wattage.
- (minor) `plans/kiosk/research-kiosk-hardware.md:1` — nothing in META-PLAN's Phase 4 decomposition inputs or ROADMAP Phase 4 points at this file.

### To-Do: Required Changes

- [x] **Disambiguate the two Pi 5s** — `plans/kiosk/research-kiosk-hardware.md` (Requirements, line ~9; shortlist note) — Say "the app-server Pi 5" for the Tailscale 100.x target and "a second Pi 5 (kiosk)" for the kiosk driver.
- [x] **Correct the chores4irl wall Pi model** — `plans/kiosk/research-kiosk-hardware.md` (line ~38) — Reword to "the same software stack as the chores4irl wall Pi (a Pi 4)".
- [x] **Note that Pi-hole isn't deployed yet** — `plans/kiosk/research-kiosk-hardware.md` (Requirements, line ~11) — Append "(Pi-hole is household-hosting rollout step 4, not yet deployed)" to the LAN-only fallback.
- [x] **Give the open checks a next step** — `plans/kiosk/research-kiosk-hardware.md` ("Open checks before buying", line ~73) — Add a line saying they are resolved when the Phase 4 kiosk feature is planned.
- [x] **Even out the Power column** — `plans/kiosk/research-kiosk-hardware.md` (Shortlist table, options 3–5) — Fill in the wattage or replace "n/a" with "not researched".
- [x] **Point META-PLAN's Phase 4 inputs at this research** — `plans/META-PLAN.md` (Deferred follow-ups, "Phase 4 decomposition inputs") — Add a pointer to `plans/kiosk/research-kiosk-hardware.md`, here or at the next fold-back.
