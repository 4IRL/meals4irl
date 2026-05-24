# meals4irl backend

FastAPI + SQLModel service backing the meals4irl frontend.

## Tests

All tests live under `backend/tests/`. Run from the `backend/` directory:

```bash
.venv/bin/pytest                                  # all tests
.venv/bin/pytest tests/test_users_router.py -v    # one file
.venv/bin/pytest -k "missing_id"                  # by keyword
```

Tests use an in-memory SQLite engine per test via `conftest.py`. They do not touch `M4I.db`.

Skipped/xfailed tests anchor contracts for deferred features — see `tests/test_deferred_features.py` for the inventory.
