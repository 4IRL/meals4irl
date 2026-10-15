# Push Review: docs/reconcile-meta-plan-261014

## Review 1
Generated: 2026-10-14 22:22
Comparison: origin/main 1c02041de7d614cc9db0ee2df44a91a5f2bf6294..eec28ffd701fd1447fd29b7b0ebc77bc94bfe2fb
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
Facts, tally (27 pts), F-IDs, ranks, ledger, graph, invariants 1/3/10, repo claims and decision-file references all check out; two minor wording issues.
- (minor) `plans/META-PLAN.md` F16 Dependencies lists Pi-hole split DNS as part of `homelab` step 1, but the rollout record puts Pi-hole at step 4.
- (minor) `plans/META-PLAN.md` F16 Feature-list entry body says "uvicorn runs under systemd", contradicted by its own intake-decisions parenthetical (Docker).

#### 5. Completeness & Cleanup — PASS
F16 and F17 appear in every required place and both sections carry the full heading set; anchors resolve. Only minor wording issues.
- (minor) F16 Feature-list entry: same systemd-vs-Docker contradiction as above.
- (minor) F16 Expected end state leaves `deploy/Caddyfile.meals (name fixed by the plan)` and "`deploy/` (or `docker/`)" for the planning step.
- (minor) F13 still says "Mobile verification through `npm run dev:lan`" without noting that F16 retires it.

6b: skipped (Review 1)

### To-Do: Required Changes

- [x] **Reword F16's Feature-list body to Docker** — `plans/META-PLAN.md` (F16 entry in "Feature list") — Replace "uvicorn runs under systemd" with "uvicorn runs in a Docker container", keeping the intake-decisions parenthetical as the record of the change.
- [x] **Separate the DNS-rebinding fix from homelab step 1** — `plans/META-PLAN.md` (F16 section, Dependencies) — Say "`homelab` step 1 live, plus a working answer to the FiOS router's DNS-rebinding protection (Pi-hole stage A is rollout step 4 and may not exist yet)".
- [ ] **Fix F16's deploy paths or keep the deferral explicit** — `plans/META-PLAN.md` (F16 Expected end state) — Either commit to `deploy/` for both the compose file and `Caddyfile.meals`, or leave both choices to the planning step as stated.
- [ ] **Mark dev:lan as temporary in F13** — `plans/META-PLAN.md` (F13 section, mobile verification line) — Append "(until F16 retires it)" after `npm run dev:lan`.
