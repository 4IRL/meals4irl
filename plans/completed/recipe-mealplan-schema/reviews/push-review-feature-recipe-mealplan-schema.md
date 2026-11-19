# Push Review: feature/recipe-mealplan-schema

## Review 1
Generated: 2026-10-21 21:16
Comparison: origin/main 05551714ba316823d76189fe59aff72f70a24738..c30cf467c76d4c73ef1fe6dc337dc9ceebe6f333
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
No secrets, injection or unsafe destructive ops. The rebuild's f-string SQL uses only module constants and quoted sqlite_master names, in one rolled-back-on-failure transaction behind the backup gate.

#### 2. Correctness — PASS
Models, validators and the transactional rebuild (merge, repoint, count checks, rollback) are sound.
- (minor) `backend/scripts/rebuild_recipe_mealplan_tables.py`: stray views over recipe/mealplan are not dropped. DROP TABLE + RENAME would fail with "error in view …" and roll back cleanly.

#### 3. Simplicity & Conciseness — PASS
Lean, and follows the rebuild_pantryitem_table template.
- (minor) `backend/scripts/rebuild_recipe_mealplan_tables.py`: the duplicate-group `group_concat` → `split`/`int` round-trip could be a plain id query; `sorted()` is redundant.
- (minor) `backend/models/meal_plan.py`: `reject_null_leftover` duplicates the date validator's guard shape.

#### 4. Test Coverage — PASS
New fields, validators and the rebuild (merge, strays, idempotency, gate, rollback, CLI) are covered.
- (minor) `backend/tests/test_meal_plans_router.py`: no PUT test flips `leftover` True → False.
- (minor) `backend/tests/test_rebuild_recipe_mealplan_tables.py`: no recipe-side missing-column case, and no row-count-mismatch abort case.

#### 5. Completeness & Cleanup — PASS
No debug code, TODOs, stubs or stray files. The docs, docstrings and META-PLAN F29 edits agree with the merge-not-abort behaviour.

#### 6. Consistency & Style — PASS
Follows sibling conventions.
- (minor) `backend/models/meal_plan.py`: `MealPlanUpdate` uses a single-field `reject_null_leftover` with a hard-coded message, while siblings (and `RecipeUpdate` in this diff) use a shared `reject_null_for_required_field` with `ValidationInfo`.

#### 7. Integration Risk — PASS
Additive fields with defaults. Seeders and the frontend are unaffected, and the frozen DDL matches create_all.
- (minor) The migration-to-merge window: main's `POST /meal_plan` would fail on the migrated DB (`leftover` NOT NULL, no DEFAULT). It is already documented in META-PLAN; no change.
- (minor) `RecipeUpdate` now returns 422 for explicit null title/recipe_kind_id. No frontend caller sends null; no change.

#### 8. Error Handling & Silent Failures — PASS
One transaction with checks before COMMIT, and actionable messages.
- (minor) `backend/scripts/rebuild_recipe_mealplan_tables.py`: child rows deleted with merged duplicates (`deleted_child_rows`) are counted but never printed, contrary to "every change is printed".

#### 9. Type Design — PASS
The new fields follow the XBase/X/Create/Update pattern.
- (minor) `backend/models/meal_plan.py`: same validator-pattern note as #6; optional.

### To-Do: Required Changes

- [ ] **Generalize MealPlanUpdate's null rejection** — `backend/models/meal_plan.py` — Replace `reject_null_leftover` with the shared `reject_null_for_required_field(cls, raw_value, info: ValidationInfo)` pattern from `models/product.py` (message via `info.field_name`), keeping the date parser's own null check
- [ ] **Report child rows dropped with merged duplicates** — `backend/scripts/rebuild_recipe_mealplan_tables.py` — After COMMIT, print `recipe: dropped N recipeingredientlink and M recipeinstruction rows of merged duplicates` when either count is non-zero; extend `test_rebuild_merges_duplicate_titles` to assert it
- [ ] **Handle stray views on recipe/mealplan** — `backend/scripts/rebuild_recipe_mealplan_tables.py` — Add views whose sql references recipe/mealplan to the dropped-and-reported stray objects (drop them before the merge), or document the clean abort
- [ ] **Simplify duplicate-group discovery** — `backend/scripts/rebuild_recipe_mealplan_tables.py` — Replace `group_concat` + `split`/`int` with a per-group `SELECT id FROM recipe WHERE title = ? AND id != ? ORDER BY id`; drop the redundant `sorted()`
- [ ] **Test leftover True → False** — `backend/tests/test_meal_plans_router.py` — After setting `leftover` True, PUT `{"leftover": false}` and assert it reads back False
- [ ] **Add recipe-side missing-column and row-count abort tests** — `backend/tests/test_rebuild_recipe_mealplan_tables.py` — Drop a legacy recipe column (e.g. `notes`) and assert the `missing` abort; optionally force a count mismatch

Note: the live M4I.db is already migrated, so these fixes must not change the recipe/mealplan DDL or the model columns (plan Summary: frozen for this PR). None of them does.
