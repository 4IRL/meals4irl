# Push Review: chore/dev-all-script

## Review 1
Generated: 2026-10-19 10:40
Comparison: origin/main b9d17e6..1c514d2
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Scripts are static strings with no user input; the backend bind is unchanged (uvicorn's default 127.0.0.1); lock entries all resolve to registry.npmjs.org with integrity hashes. No findings.

#### 2. Correctness — PASS
The concurrently flags (`-k`, `-n`, `-c`, the `npm:` shorthand) are used correctly and the README matches the behaviour. No findings.

#### 3. Simplicity & Conciseness — PASS
- minor — `package.json:10`: `dev:all` and `dev:all:lan` repeat the same flags; accepting the duplication is fine (two short lines).
- minor — `README.md:39`: the new paragraph could be trimmed.

#### 4. Test Coverage — PASS
- minor — `package.json:10`: no automated assertion of the script wiring; `frontend/__tests__/viteConfig.test.ts` could host one. Process lifecycle was smoke-tested manually.

#### 5. Completeness & Cleanup — PASS
- minor — `CLAUDE.md:13`: the Commands block doesn't list `dev:all`.

#### 6. Consistency & Style — PASS
- minor — `package.json:10`: duplicated flags (same as 3).

#### 7. Integration Risk — PASS
- minor — `package.json:45`: concurrently 10 declares `engines.node >=22`, while the sibling branch `fix/push-review-findings` adds `engines` allowing `^20.19.0`. Merged together, the repo would claim Node 20 support that `dev:all` lacks.
- minor — `package.json:10`: `dev:api` needs `backend/.venv` (already a README setup step).

#### 8. Error Handling & Silent Failures — PASS
- minor — `package.json:10`: under `--reload`, a backend startup failure leaves the reloader alive, so `-k` never fires and Vite keeps running; the traceback appears under `[api]`. Same as the two-terminal workflow.
- minor — `vite.config.ts:46`: no `strictPort`, so a busy 5173 silently moves Vite to 5174 (pre-existing).

### To-Do: Required Changes

- [x] **Pin concurrently to a Node 20-compatible major** — `package.json`, `package-lock.json` — Switched to `concurrently@^9.2.5` (`engines.node >=18`); start and Ctrl+C teardown re-verified. Done in 823b2ca.
- [x] **List `dev:all` in CLAUDE.md's Commands block** — `CLAUDE.md` — Added one line after `dev:lan`. Done in 823b2ca.
- [ ] **Optionally note the `--reload` startup-failure behaviour** — `README.md` — Add one sentence after the `dev:all` paragraph: if `[api]` prints a startup traceback, the web process keeps running; check the `[api]` lines first.
- [ ] **Optionally assert the dev script wiring** — `frontend/__tests__/viteConfig.test.ts` — Assert `dev:all` references `npm:dev:api` and `npm:dev`, `dev:all:lan` references `npm:dev:lan`, and `dev:api` runs `uvicorn app:app`.
- [ ] **Optionally set `strictPort: true`** — `vite.config.ts` — So a busy 5173 fails loudly instead of moving to 5174 (pre-existing; affects phone URLs).
