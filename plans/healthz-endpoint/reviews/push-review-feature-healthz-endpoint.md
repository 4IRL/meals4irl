# Push Review: feature/healthz-endpoint

## Review 1
Generated: 2026-05-27 06:50
Comparison: origin/main...HEAD
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
No critical or major security issues; one minor information-disclosure risk from verbatim DB exception messages in the /healthz response body.

- minor `backend/routers/health.py:83` — DB exception strings echoed in response body could leak internal details (table/column/driver info). Suggest generic "error: database check failed" + server-side log.

#### 2. Correctness — PASS
No logic or functional bugs found; one minor design gap where database errors are not reflected in the HTTP status code.

- minor `backend/routers/health.py:86` — /healthz always returns 200. K8s liveness/readiness probes use status codes; suggest 503 when any dep is non-"ok".

#### 3. Simplicity & Conciseness — PASS
No critical or major issues; two minor verbosity concerns.

- minor `backend/routers/health.py:74` — `compute_uptime_seconds` is a one-line wrapper; consider inlining.
- minor `backend/tests/test_healthz_integration.py` — four shape-only tests overlap with `test_healthz_database_ok_when_reachable`; could consolidate.

#### 4. Test Coverage — PASS
Coverage is solid across unit/integration/e2e; three minor gaps.

- minor `backend/tests/test_healthz_unit.py` — dead-branch assertion `'fail' in result.lower()` never matches since impl always prefixes "error: ".
- minor `backend/tests/test_healthz_integration.py` — root-route regression test belongs in a shared smoke test file, not health-specific.
- minor `backend/tests/test_healthz_unit.py` — `max(0.0, ...)` clamp not unit-tested with a future started_at.

#### 5. Completeness & Cleanup — PASS
No debug code, commented-out blocks, TODOs, stubs, or temporary artifacts found; all helpers have real implementations.

#### 6. Consistency & Style — **FAIL**
- **major** `backend/routers/health.py:83` — `except Exception as e` uses single-letter variable name (violates project rule). Rename to `exc`.
- minor `backend/routers/health.py:9` — `APIRouter()` constructed without `tags=[...]`, breaks convention used in other routers. Suggest `APIRouter(tags=["health"])`.
- minor `backend/app.py:41` — explanatory comment style consistent with existing app.py comments; no change required.
- minor `backend/tests/test_healthz_e2e.py` — `_session` underscore-prefixed param not a project convention.

#### 7. Integration Risk — PASS
No breaking API, schema, route-conflict, env-var, or dependency changes; only minor cosmetic findings.

- minor `backend/routers/health.py:9` — hardcoded `VERSION = "0.1.0"` may drift from a future single source of truth (e.g. `importlib.metadata.version`).
- minor `backend/app.py:101` — `app.state.started_at` set at module load; reload-during-tests would reset it (no production impact).

### To-Do: Required Changes

- [ ] **Rename `e` → `exc` in `check_database`** — `backend/routers/health.py:83` — Change `except Exception as e: return f"error: {e}"` to `except Exception as exc: return f"error: {exc}"`. **This is the MAJOR finding blocking the push.**
- [ ] **Add `tags=["health"]` to APIRouter()** — `backend/routers/health.py:9` — Match the convention used by other routers (e.g. `routers/ingredients.py`).
- [ ] **Sanitize DB error message in /healthz response** — `backend/routers/health.py:check_database` — Return a generic `"error: database check failed"` and log the exception server-side, rather than echoing the raw exception string.
- [ ] **Return HTTP 503 when any dependency is unhealthy** — `backend/routers/health.py:healthz` — Use `JSONResponse(status_code=503, ...)` when `dependencies["database"] != "ok"` so health probes (k8s) detect degradation correctly. Update integration test accordingly.
- [ ] **Remove dead assertion branch in unit test** — `backend/tests/test_healthz_unit.py::test_check_database_reports_error_for_broken_session` — Replace `assert "error" in result.lower() or "fail" in result.lower()` with `assert result.startswith("error:")` since the implementation always uses the "error: " prefix.
- [ ] **Move root-route regression test out of healthz scope** — `backend/tests/test_healthz_integration.py::test_healthz_does_not_break_root_route` — Move to a shared smoke test file (e.g. `tests/test_smoke.py` already exists) so the scope of healthz tests stays clear.
- [ ] **Add unit test for `max(0.0, ...)` clamp** — `backend/tests/test_healthz_unit.py` — Add `def test_compute_uptime_clamps_negative_to_zero(): started = time.monotonic() + 100; assert compute_uptime_seconds(started) == 0.0`.
- [ ] **Consider sourcing VERSION from a canonical location** — `backend/routers/health.py:9` — Replace the hardcoded `VERSION = "0.1.0"` with `importlib.metadata.version("meals4irl")` or a shared constant module, so future /version-like endpoints don't drift.
- [ ] **Drop or rename `_session` underscore param** — `backend/tests/test_healthz_e2e.py::test_dependencies_reflects_failure_when_db_unreachable` — Use `def broken_check(session): ...` to match project naming conventions.
