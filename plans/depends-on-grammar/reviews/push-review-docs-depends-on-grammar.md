# Push Review: docs/depends-on-grammar

## Review 1
Generated: 2026-11-01 21:26
Comparison: origin/main 8a933c3875749ada7d2253758eeb08a11a1f6134..c57c530929a8f0d698bc106cb440c7242c283bb9
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
homelab Phase 2 is the right target. It covers Docker, Caddy with Cloudflare DNS-01, the deploy poller and restic backups, and it builds on Phase 1's `m4i` rename and Tailscale. The annotation is accurate. The findings are minor wording residue only.
- (minor) `plans/META-PLAN.md:136`: F16 also needs Phase 1 deliverables (OS, Tailscale, the `m4i` rename), which the cell covers only because Phase 2 depends on Phase 1. The annotation also leaves out Docker. Optional: annotate as "rollout step 1: Docker, Caddy, poller, backups on m4i".
- (minor) `plans/META-PLAN.md:57, 885, 892, 1544`: the prose and the dependency diagram still say "homelab step 1 live". That isn't wrong, since P2 is the rest of rollout step 1, but it now reads differently from the cell.

#### 5. Completeness & Cleanup — PASS
homelab#P2 resolves. A one-cell edit needs no change to the Status ledger or Next F-ID.
- (minor) `plans/META-PLAN.md:57` (also ~885, ~892, ~1544): the prose says "the external `homelab` step 1"; align it on a later pass.

### To-Do: Required Changes

- [ ] **Align the "homelab step 1" prose with the Depends-on cell** — `plans/META-PLAN.md` lines ~57, ~885, ~892 and the deployment line of the dependency diagram (~1544) — Reword "`homelab` step 1 live" / "ext. gate: homelab step 1 live" to cite homelab Phase 2 (`homelab#P2`, the rest of rollout step 1), keeping the Phase 1 prerequisites (OS, Tailscale, `m4i` rename) named in F16's Dependencies prose
- [ ] **Optionally name Docker in F16's Depends-on annotation** — `plans/META-PLAN.md:136` — Consider "homelab#P2 (rollout step 1: Docker, Caddy, poller, backups on m4i)"; re-run `next.py check --repo meals4irl` on the new cell
