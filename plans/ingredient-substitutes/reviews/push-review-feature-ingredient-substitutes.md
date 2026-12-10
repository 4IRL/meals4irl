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

## Review 3
Generated: 2026-12-09 14:06
Comparison: origin/feature/ingredient-substitutes aeea47fed3737781fbc723e56c1a50d713fa35af..5b6f70de561c2071667ea54d8fc7c9a6e456b6c8
Verdict: **PUSHED WITH MINOR FINDINGS**

Scope: the per-recipe-line rework (owner decision 2026-12-09, DD-6).

### Results by Reviewer

#### 1. Safety & Security — PASS
ORM-parameterized queries, int-typed path params, line/recipe ownership checked (404), no destructive ops.

#### 2. Correctness — PASS
Per-line routes, all three cascades and the 404 → 422 → 409 ordering are correct; plan and META-PLAN F8 text match the code.
- (minor) `plans/META-PLAN.md` Baseline "No substitute exists yet" — update at F8 fold-back.

#### 3. Simplicity & Conciseness — PASS
One model, three routes, two small helpers. (Base class kept for the XBase/X/XPublic pattern.)

#### 4. Test Coverage — PASS
- (minor) No test that a substitute equal to another line's ingredient in the same recipe is allowed (guards against a widened self-check).

#### 5. Completeness & Cleanup — PASS
No leftovers of the global design in code.
- (minor) Plan Research Findings ("Cascade verified", "Live DB", "Router conventions") and Step 4's greps still describe the global design; Step 4 lacks the "superseded by Step 5" note Steps 1–3 have.
- (minor) META-PLAN F8 feature-list/backlog/status titles don't say "per-recipe" (fold-back rewrites these rows).
- (minor) `RecipeIngredientSubstitute` docstring mixes the two cascade mechanisms.

#### 6. Consistency & Style — PASS
- (minor) Same docstring nit as above.
- (minor) The `ingredient-line` path segment is the only hyphenated segment in the API (assumed DD-8, dd-261209-047; reviewed at the merge gate).

#### 7. Integration Risk — PASS
Additive table; delete paths cascade; removed global routes have no importers.
- (minor) `backend/scripts/rebuild_recipe_mealplan_tables.py` merges duplicate recipes by deleting `recipeingredientlink` rows with foreign keys OFF, so if `recipeingredientsubstitute` already exists when it runs, substitute rows of merged-away lines are orphaned. Normal order (scripts before backend start) avoids it.

#### 8. Error Handling & Silent Failures — PASS
- (minor) Generic fallback 409 text is unreachable with the current schema.

#### 9. Type Design — PASS
Composite PK, cascading FKs, house Base/table/Public split; router-enforced self rule documented.

### To-Do: Required Changes

- [x] **Mark the global-design plan text superseded** — `plans/ingredient-substitutes/ingredient-substitutes.md` — Add the "> Superseded: Step 5 replaced this design; kept as history." note under Step 4, and update or mark superseded the Research Findings bullets "Cascade verified", "Live DB" (it must name `recipeingredientsubstitute`) and "Router conventions".
- [x] **Clarify the RecipeIngredientSubstitute docstring** — `backend/models/recipe_ingredient_substitute.py` — Split into: no Relationship, because an ORM collection would NULL the PK columns; substitute rows are removed by ON DELETE CASCADE when their RecipeIngredientLink row or their substitute Ingredient is deleted (deleting a recipe or ingredient removes link rows via the ORM M2M secondary's SQL DELETE).
- [x] **Test that another line's ingredient may be a substitute** — `backend/tests/test_recipe_ingredient_substitutes_router.py` — In a recipe with lines oil and flour, POST flour as a substitute on the oil line → 200.
- [x] **Clean up substitute rows in the rebuild script's duplicate merge** — `backend/scripts/rebuild_recipe_mealplan_tables.py` — Where the duplicate-title merge deletes `recipeingredientlink` rows (FKs off), first delete `recipeingredientsubstitute` rows for those link ids when that table exists, and report the count; add or extend a script test.
- [x] **Leave for fold-back** — `plans/META-PLAN.md` — Baseline "No substitute exists yet" and the F8 feature-list/backlog/status titles are rewritten by the F8 fold-back session; no change on this branch. Tick when confirmed.

6b: 0 misses (every finding sits in text or code that 5b6f70d added or rewrote, or in a file outside Review 2's diff)

## Review 4
Generated: 2026-12-09 14:10
Comparison: origin/feature/ingredient-substitutes 5b6f70de561c2071667ea54d8fc7c9a6e456b6c8..672c86847404d424b307e50d71743ddfd3ad23c3
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
The new substitute-row DELETE is scoped to merged duplicates' links, parameterized, and runs inside the backup-gated transaction with a row-count check and rollback.

#### 2. Correctness — PASS
Substitute rows are deleted before their link rows, only when the table exists; row-count expectation, FK check and reporting are correct; the no-op path is unchanged.

#### 3. Simplicity & Conciseness — PASS
- (minor) `backend/scripts/rebuild_recipe_mealplan_tables.py` — the table-exists check could become a small `table_exists(connection, name)` helper if another script needs it. Optional.

#### 4. Test Coverage — PASS
- (minor) `backend/tests/test_rebuild_recipe_mealplan_tables.py` — no test for a database that has `recipeingredientsubstitute` but no duplicate titles (rows unchanged, no "deleted … substitute rows" line).

#### 5. Completeness & Cleanup — PASS
#### 6. Consistency & Style — PASS
#### 7. Integration Risk — PASS
No schema, API or importer change outside the script; single transaction with rollback.

#### 8. Error Handling & Silent Failures — PASS
Explicit existence check, count folded into the post-rebuild verification, rollback on mismatch.

(Type Design not launched: no type definitions changed.)

### To-Do: Required Changes

- [ ] **Test the no-merge path with the substitute table present** — `backend/tests/test_rebuild_recipe_mealplan_tables.py` — Create `recipeingredientsubstitute` with rows, run the rebuild on a database without duplicate titles, and assert the rows are unchanged and no "deleted … substitute rows" line is printed.
- [ ] **Extract `table_exists` only when a second script needs it** — `backend/scripts/rebuild_recipe_mealplan_tables.py` — No change now; tick when confirmed.

6b: 0 misses (both findings sit in code 672c868 added)

## Review 5
Generated: 2026-12-09 15:03
Comparison: origin/feature/ingredient-substitutes 8ab85857011d3a9d88ca5358a20c0ff8b7366182..d6a20053bb00e43b01600a5822313bfc0b1642ee
Verdict: **PUSHED WITH MINOR FINDINGS**

Scope: optional substitute amount (qty, unit), owner decision 2026-12-09 (DD-10).

### Results by Reviewer

#### 1. Safety & Security — PASS
- (minor) `qty` accepts `inf`/`NaN` and `unit` is unbounded, as on `RecipeIngredientLink`; a stored `inf` would make later responses 500.
#### 2. Correctness — PASS
Body handling (no body, `{}`, null → NULLs; bad qty → 422), GET join/order, response models and check order match the plan.
- (minor) META-PLAN F8 end-state paragraph has one over-long line.
#### 3. Simplicity & Conciseness — PASS
- (minor) `amount = amount or RecipeIngredientSubstituteCreate()` is slightly indirect.
#### 4. Test Coverage — PASS
- (minor) No test for a literal `null` body, partial amounts (`{"qty": 2}`, `{"unit": "cup"}`), a non-string `unit`, or explicit nulls.
#### 5. Completeness & Cleanup — PASS
- (minor) Plan DD-5 and Step 5 still describe the old GET/POST shapes without a pointer to DD-10 / Step 6.
#### 6. Consistency & Style — PASS
- (minor) `read_line_substitutes` passes the ORM `Ingredient` into the Detail model; the sibling recipe code converts with `IngredientPublic.model_validate` first.
#### 7. Integration Risk — PASS
Table not yet in the live DB; no consumers of the old GET shape; the rebuild script is column-agnostic.
- (minor) A non-live DB that already created `recipeingredientsubstitute` from an earlier commit of this branch (e.g. the worktree's scratch `M4I.db`) lacks `qty`/`unit`; drop that scratch table before running the backend there.
#### 8. Error Handling & Silent Failures — PASS
#### 9. Type Design — PASS

### To-Do: Required Changes

- [ ] **Reject non-finite qty and bound unit** — `backend/models/recipe_ingredient_substitute.py`, `backend/models/recipe_ingredient.py` — Add `allow_inf_nan=False` on `qty` and a `max_length` on `unit` for both the substitute and the recipe line together, in a follow-up so the two stay consistent. (follow-up, with recipe lines)
- [x] **Cover partial and null bodies** — `backend/tests/test_recipe_ingredient_substitutes_router.py` — Parametrized POST test for body `null`, `{"qty": 2}`, `{"unit": "cup"}`, `{"qty": null, "unit": null}` → 200 with the stored values; add a non-string `unit` to the 422 test.
- [x] **Point DD-5 and Step 5 at DD-10** — `plans/ingredient-substitutes/ingredient-substitutes.md` — Append the superseded note to DD-5 and a "Shapes changed by Step 6 / DD-10" line under Step 5; rewrap the long META-PLAN F8 line.
- [x] **Convert to IngredientPublic in the GET** — `backend/routers/recipes.py` (`read_line_substitutes`) — Build `ingredient=IngredientPublic.model_validate(ingredient)` and simplify the `amount` fallback.

6b: 0 misses (all findings sit in code or text d6a2005 added, or in pre-existing patterns outside Review 4's diff)

## Review 6
Generated: 2026-12-09 19:25
Comparison: origin/feature/ingredient-substitutes 8567d7eed383cfe0e41d04d782fef6d7fd533b89..b4ba08a316c62b2bc90bf7eba732854aefc45780
Verdict: **PUSHED WITH MINOR FINDINGS**

Scope: substitutes nested in POST /recipe (DD-11), plus Review 5 fixes.

### Results by Reviewer

#### 1. Safety & Security — PASS
#### 2. Correctness — PASS
Links exclude substitutes, rows are added after the link flush and before commit, validation precedes any write, an FK failure rolls back the whole recipe, and response shapes are unchanged.
#### 3. Simplicity & Conciseness — PASS
- (minor) `create_line_substitute` repeats `amount is not None` twice; one `is None` fallback is shorter.
#### 4. Test Coverage — PASS
- (minor) No case combines nested substitutes with an instruction `ref` segment.
- (minor) No wrong-typed nested `qty`/`unit` case.
- (minor) The self/duplicate 422 tests use only the first line.
#### 5. Completeness & Cleanup — PASS
- (minor) The `create_line_substitute` comment says "not itself" is enforced "here only"; POST /recipe now enforces it too.
#### 6. Consistency & Style — PASS
- (minor) The detail constants sit mid-module; move them under `router = ...`.
#### 7. Integration Risk — PASS
The added field is optional, no caller sends it, and no schema change is needed.
#### 8. Error Handling & Silent Failures — PASS
- (minor) The nested 422s don't name the offending line. An unknown nested substitute gets the generic FK 409 (dd-261209-061, pending owner review).
#### 9. Type Design — PASS

### To-Do: Required Changes

- [ ] **Tighten nested-substitute tests** — `backend/tests/test_recipe_nested_substitutes.py` — Add a POST /recipe case with substitutes plus an instruction `ref` to the same line (assert `ri_id` and substitute rows); add a parametrized wrong-typed nested `qty`/`unit` → 422 with nothing written; put the invalid substitute on the second line in one 422 test.
- [ ] **Tidy create_line_substitute and constants** — `backend/routers/recipes.py` — Use `amount = RecipeIngredientSubstituteCreate() if amount is None else amount`; reword the "here only" comment to name both routes; move `SELF_SUBSTITUTE_DETAIL` and `DUPLICATE_NESTED_SUBSTITUTE_DETAIL` under `router = ...`.
- [ ] **Name the offending line in nested 422s (optional)** — `backend/routers/recipes.py` (`_validate_nested_substitutes`) — Append the line's index or `ingredient_id` to the detail; revisit the 409 text if dd-261209-061 is overturned.

6b: 0 misses (all findings sit in code b4ba08a added)

## Review 7
Generated: 2026-12-10 08:37
Comparison: origin/feature/ingredient-substitutes aff5a967e146705b6a20c62a995788ff89dc00e0..dce71220d7e978de79df5d9e7bf54810803e12d8
Verdict: **PUSHED WITH MINOR FINDINGS**

Scope: `line_id` description on the three substitute routes (API docs only), plus the in-place-update requirement in the edit-recipe-lines intake.

### Results by Reviewer

#### 1. Safety & Security — PASS
#### 2. Correctness — PASS
#### 3. Simplicity & Conciseness — PASS
#### 4. Test Coverage — PASS
- (minor) No test asserts that the `line_id` description appears in `/openapi.json`.
#### 5. Completeness & Cleanup — PASS
#### 6. Consistency & Style — PASS
#### 7. Integration Risk — PASS
#### 8. Error Handling & Silent Failures — PASS

### To-Do: Required Changes

- [ ] **Assert the line_id description (optional)** — `backend/tests/test_recipe_ingredient_substitutes_router.py` — Read `/openapi.json` and check that the `line_id` parameter has a description on the three substitute routes.

6b: 0 misses (the finding sits in code dce7122 added)
