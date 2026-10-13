# Push Review: feature/mobile

## Review 1
Generated: 2026-10-12 22:00
Comparison: origin/main a1df71acdfba509d200d5ff8ac0b35efbd35b7c5..dfe9cb2c39b7a2c1d8b29adef395656a03e82830
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
No secrets, injection or XSS issues. The opt-in LAN mode knowingly exposes the unauthenticated API to the local network, and the README documents that.
- (minor) `vite.config.ts:47`: under `--mode lan`, `server.host: true` and the shared `/api` proxy give every LAN device full read/write access to household data. This is accepted, documented risk. Optional hardening: log a console warning when lan mode starts.
- (minor) `vite.config.ts:9`: `npm run preview -- --mode lan` shares the same exposure. This is documented. No code change is needed.

#### 2. Correctness — PASS
No defects. `resolveApiBase` handles empty, whitespace, trailing-slash and `/` inputs. The proxy rewrite and the serve+lan gating are sound.

#### 3. Simplicity & Conciseness — PASS
The change is small and well scoped. The only issue is long comments that duplicate each other.
- (minor) `frontend/api/baseAPI.ts:3`: the 10-line comment above `resolveApiBase` repeats reasoning that is already in `vite.config.ts` and the README.
- (minor) `vite.config.ts:6`: the `apiProxy` comment block partly duplicates the dev:lan comment and the README.

#### 4. Test Coverage — PASS
`resolveApiBase`, URL composition, the env override and the vite config gating are all covered by behavior-level tests.
- (minor) `frontend/api/__tests__/baseAPI.test.ts:225`: the env-stub test only covers an absolute URL. The `VITE_API_BASE_URL=/` case is tested only at the pure-function level.

#### 5. Completeness & Cleanup — PASS
No debug code, TODOs, stubs or stray files. The README, CLAUDE.md and code comments match the code.

#### 6. Consistency & Style — PASS
Naming, `@/` imports and code patterns match the surrounding code.

#### 7. Integration Risk — PASS
The dependency change is intended: it adds `@vitejs/plugin-basic-ssl` 2.3.0 and prunes orphaned lockfile entries. `VITE_API_BASE_URL` is typed and documented. There are no backend or schema changes.

#### 8. Error Handling & Silent Failures — PASS
No new empty catches, swallowed errors or masking fallbacks.
- (minor) `frontend/api/baseAPI.ts:10`: a blank or whitespace-only `VITE_API_BASE_URL` silently falls back to `/api`, so it can't be told apart from an unset override.

### To-Do: Required Changes

- [ ] **Trim the `resolveApiBase` comment** — `frontend/api/baseAPI.ts` — Cut the comment above `resolveApiBase` to 2–3 lines: the default is `/api`, `VITE_API_BASE_URL` overrides it at build time, and a trailing slash is stripped. Point to the README's "Mobile dev (LAN + HTTPS)" section for the dev:lan caveat.
- [ ] **Trim the `apiProxy` comment** — `vite.config.ts` — Keep the 127.0.0.1-target and no-`changeOrigin` rationale in one or two sentences, and drop the 307/Host/https reasoning that the dev:lan comment and the README already cover.
- [ ] **Add a `VITE_API_BASE_URL=/` env-stub test** — `frontend/api/__tests__/baseAPI.test.ts` — Next to the existing absolute-URL override test, add a case that stubs `VITE_API_BASE_URL` to `/` and asserts that `fetch` is called with `/rooms/`.
- [ ] **Warn on a blank `VITE_API_BASE_URL` in dev** — `frontend/api/baseAPI.ts` — In `resolveApiBase`, when the raw value is defined but trims to `''`, emit a one-time `console.warn` under `import.meta.env.DEV`, so a blank override can be told apart from an unset one. Cover it with a test.
- [ ] **(Optional) Warn when lan mode starts** — `vite.config.ts` — When `command === 'serve' && mode === 'lan'`, log a one-line warning that the unauthenticated API is reachable from every device on the LAN. Otherwise keep the existing README warning as the control.
