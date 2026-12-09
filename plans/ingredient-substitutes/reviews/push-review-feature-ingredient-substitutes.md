# Push Review: feature/ingredient-substitutes

## Review 1
Generated: 2026-12-09 12:51
Comparison: origin/main c2e542a1434f28848b1a6f587def4b9570ab775b..f7359edb6f57087e7aef7f01918e1d55024289a5
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
No security issues: ORM-parameterized queries, int-typed path params, no secrets, no unsafe deserialization, delete scoped to a single link row; error details do not leak internals.

#### 2. Correctness — PASS
Model, CHECK/CASCADE FKs, and three routes (404/409/422 ordering, IntegrityError mapping, directional delete) are logically correct; no defects found.

#### 3. Simplicity & Conciseness — PASS
The diff is small and well-justified; only minor nits.
- (minor) `backend/routers/ingredients.py` — `_substitute_exists` is a single-use wrapper around `session.get(IngredientSubstitute, (ingredient_id, substitute_id))`; the DELETE route does the same lookup inline. (The plan keeps it as a named seam: the race test monkeypatches it.)
- (minor) `backend/routers/ingredients.py` — `_substitute_integrity_detail` has one caller; its UNIQUE branch is a race-only path.
- (minor) `backend/routers/ingredients.py` — the POST handler builds `IngredientSubstitutePublic` from the path args although `link` already holds the same values.

#### 4. Test Coverage — PASS
All three routes, the model constraints and error paths are tested.
- (minor) No test for non-integer path ids (e.g. `POST /ingredient/abc/substitute/1` → 422). Framework-handled, low risk.

#### 5. Completeness & Cleanup — PASS
No debug code, TODOs, stubs or stale comments; docstrings and the router comment match the code.

#### 6. Consistency & Style — FAIL
Models, routes, imports and error handling match sibling conventions; one inconsistency.
- (major) `backend/tests/test_ingredient_substitutes_router.py` — ingredient ids are bound to single-letter names `a`, `b`, `c` (22 assignments, from line 15). No other test file in `backend/tests/` uses single-letter variables, and the sibling `test_ingredient_substitutes_model.py` in this diff uses descriptive names (`lemons_id`, `limes_id`).

#### 7. Integration Risk — PASS
Additive new table created by `create_all`; no existing table altered, no `M4I.db` touch, no new deps/env; the 3 new routes don't collide with existing ingredient routes; the FK ON DELETE CASCADE keeps ingredient delete working.

#### 8. Error Handling & Silent Failures — PASS
IntegrityError is narrowly caught around commit with rollback and chained into a 409; 404/409/422 carry distinct messages.
- (minor) `backend/routers/ingredients.py` — the FK-violation 409 detail "Referenced ingredient does not exist." does not say it is the substitute id (the route's 404 pre-check already covers `ingredient_id`).

#### 9. Type Design — PASS
XBase/X(table)/XPublic house pattern; composite PK, CASCADE FKs and the no-self CHECK enforce invariants at the DB.
- (minor) `backend/models/ingredient_substitute.py` — no model-level `ingredient_id != substitute_id` check; enforced by the DB CHECK and the router's 422 only (by plan design, DD-2: DB CHECK + 422).

### To-Do: Required Changes

- [x] **Rename single-letter ingredient-id variables in the router tests** — `backend/tests/test_ingredient_substitutes_router.py` — Replace every `a`, `b`, `c` binding (and their uses) with descriptive names in the style of `test_ingredient_substitutes_model.py`, e.g. `lemons_id`, `limes_id`, `oranges_id`, renaming the ingredient-name literals to match ("A-name" → "lemons" etc.) where that keeps tests readable. Pure rename: no assertion changes; the file's tests must still pass.
- [x] **Return the inserted link from POST** — `backend/routers/ingredients.py` (`create_ingredient_substitute`) — Build the response with `IngredientSubstitutePublic.model_validate(link)` instead of re-assembling it from the path args, so the response mirrors the stored row.
- [x] **Name the missing side in the FK-violation 409** — `backend/routers/ingredients.py` (`_substitute_integrity_detail`) — Change "Referenced ingredient does not exist." to "Substitute ingredient does not exist." (the 404 pre-check already covers `ingredient_id`), and update the matching assertion in `backend/tests/test_ingredient_substitutes_router.py`.
- [x] **Add a non-integer path-id test** — `backend/tests/test_ingredient_substitutes_router.py` — Add a test that `POST /ingredient/abc/substitute/1` returns 422.
- [x] **Keep `_substitute_exists` and `_substitute_integrity_detail` as they are** — `backend/routers/ingredients.py` — No change: `_substitute_exists` is the seam the race test monkeypatches and the UNIQUE branch is the race path it covers; the model-level no-self check stays out by plan DD-2 (DB CHECK + router 422). Tick this item once confirmed.

## Review 2
Generated: 2026-12-09 12:54
Comparison: origin/main c2e542a1434f28848b1a6f587def4b9570ab775b..d927dc34ce963ce252ca5b394c6d24a3febd422e
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
No security issues: ORM-parameterized queries, int-typed path params, additive table only, no secrets or unsafe I/O.

#### 2. Correctness — PASS
Self/404/duplicate/FK/UNIQUE mapping is ordered correctly, DELETE captures the public shape before deleting, and plan code blocks match the source.

#### 3. Simplicity & Conciseness — PASS
Small, direct code with no dead code or needless abstraction.

#### 4. Test Coverage — PASS
All three routes and the model have thorough tests.
- (minor) `backend/routers/ingredients.py` — the fallback branch of `_substitute_integrity_detail` ("Database integrity constraint violated.") has no test; it is defensive and the self-link case is guarded by the 422 pre-check.

#### 5. Completeness & Cleanup — PASS
No debug code, stubs, commented-out code, stray TODOs or temp files.

#### 6. Consistency & Style — PASS
Follows the XBase/X/XPublic pattern, descriptive names, import style and route conventions. One conformance note, no change needed.

#### 7. Integration Risk — PASS
Additive new table, new routes only, no existing API or import changed; ON DELETE CASCADE keeps Ingredient delete working.

#### 8. Error Handling & Silent Failures — PASS
Narrow IntegrityError catch with rollback and chained cause; actionable details.

#### 9. Type Design — PASS
House Base/table/Public pattern; composite PK, CASCADE FKs and CHECK in the DB.

### To-Do: Required Changes

- [ ] **Pin the integrity-detail fallback text** — `backend/tests/test_ingredient_substitutes_router.py` — Add a unit test that calls `routers.ingredients._substitute_integrity_detail` with an `IntegrityError` whose `orig` reads like a CHECK violation (e.g. `sqlite3.IntegrityError("CHECK constraint failed: ck_ingredientsubstitute_not_self")`) and asserts it returns "Database integrity constraint violated." Optional, defensive branch.

6b: 0 misses (the one new finding sits in the `_substitute_integrity_detail` hunk that Review 1's fixes changed)
