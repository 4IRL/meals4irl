# Push Review: feature/visual-harness

## Review 1
Generated: 2026-12-15 06:58
Comparison: origin/main bda81f808fd8eaf6df7ef8eec614d5d1de9bc089..72e666acddb65c91f772a74bcab5fd48d2fca38b
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
No secrets, injection or unsafe destructive operations; the start script refuses the live database and deletes only the throwaway e2e file.

#### 2. Correctness — PASS
No logic errors: path resolution, start-script guard, config wiring, known-defect handling and layout geometry are consistent.

#### 3. Simplicity & Conciseness — PASS
- (minor) `e2e/support/known-defects.ts`: the `kind: 'load'` variant and its `test.fixme` branch have no entry yet (kept on purpose: owner decision dd-261215-018).
- (minor) `backend/database.py`: `resolve_sqlite_path(env)` takes a Mapping only for tests; no change needed.

#### 4. Test Coverage — PASS
- (minor) `e2e/support/start-backend.sh`: the live-database refusal and missing-venv exits are untested (deliberate per plan Hand-off notes).
- (minor) `knownDefect` lookup and the `load` branch are not exercised by a test.

#### 5. Completeness & Cleanup — PASS
No debug code, TODOs, stubs or artifacts; `e2e-results/` is gitignored.

#### 6. Consistency & Style — PASS
- (minor) `e2e/support/known-defects.ts`: informational only (fixme wording); no change needed.

#### 7. Integration Risk — PASS
- (minor) `package.json`: `@types/node` is visible to app and vite.config.ts type-checks (accepted in plan DD-1 / pass1-DD-5).
- (minor) `backend/database.py`: migration scripts ignore `M4I_DB_PATH` (documented); optionally warn when it is set.

#### 8. Error Handling & Silent Failures — PASS
No silent failures; the harness fails loudly with actionable messages.

#### 9. Type Design — PASS
- (minor) `KnownDefect.projects` is `string[]`: a project-name typo never matches.
- (minor) An empty `projects` array is representable; the load-time validator does not reject it.

### To-Do: Required Changes

- [ ] **Type `KnownDefect.projects` as the project-name union** — `playwright.config.ts`, `e2e/support/known-defects.ts` — Export a `PROJECT_NAMES` const tuple from the config and type `projects` as `(typeof PROJECT_NAMES)[number][]`, so a misspelled project fails typecheck.
- [ ] **Reject empty `projects` in the load-time validator** — `e2e/support/known-defects.ts` — Throw when an entry's `projects` is empty.
- [ ] **Add a unit check for `knownDefect`** — `e2e/support/known-defects.ts` — Cover a match, a no-match and the `load` branch (for example a synthetic entry checked in a small spec).
- [ ] **Drill the start-script guard** — `e2e/support/start-backend.sh` — Optionally add a test that points the script at `backend/M4I.db` and asserts it refuses (plan Hand-off notes left this untested on purpose).
- [ ] **Warn in migration scripts when `M4I_DB_PATH` is set** — `backend/scripts/` — Optional: print a warning that the scripts act on `M4I.db`, not the override.
- [ ] **Scope `@types/node` to the e2e project** — `shared/tsconfig.app.json` — Optional: add a `types` restriction so app code does not see Node globals (accepted as-is in DD-1).
