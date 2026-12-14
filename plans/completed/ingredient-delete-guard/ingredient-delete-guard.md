> **STATUS: Merged** `169fb58` (#66). Frozen — historical record, do not edit.
> **Outcome:** Shipped F40: `DELETE /ingredient/{id}` is a 409 naming the recipes while any line uses the ingredient as its main ingredient; a substitute-only ingredient still deletes (META-PLAN invariant 15).

# Ingredient delete guard (F40)

## Summary
`DELETE /ingredient/{id}` today silently deletes every recipe line that uses the ingredient (through
the `Ingredient.used_in_recipes` M2M secondary), cascading their substitutes and leaving instruction
`ref` segments dangling. This feature makes the route refuse with a 409 that names the recipes while
any recipe line's main ingredient is the one being deleted, and changes nothing in that case. An
ingredient used only as a line's substitute still deletes, and its substitute rows still cascade.
Backend only: no schema, migration or frontend change.

## Research Findings
Research was done inline (single backend router plus its tests; no schema, no frontend).
- `delete_ingredient` in `backend/routers/ingredients.py`: 404 if missing, then
  `session.delete(ingredient)` + `commit()`; an `IntegrityError` (a Product FK, which has no
  `ON DELETE`) maps to 409 `"Ingredient is referenced by another resource."`. The module comment above
  `create_ingredient` says "Product blocks the delete" and that `RecipeIngredientLink` rows go through
  the ORM M2M secondary, a SQL DELETE whose `ON DELETE CASCADE` removes their substitutes. Imports
  today: `from sqlmodel import Session, select` is already present.
- `RecipeIngredientLink` (`backend/models/recipe_ingredient.py`): `ingredient_id`, `recipe_id` FKs with
  no `ondelete`. `RecipeIngredientSubstitute` (`backend/models/recipe_ingredient_substitute.py`)
  has two `ON DELETE CASCADE` FKs (`recipeingredientlink.id`, `ingredient.id`); both stay untouched.
  `GroceryListItem.ingredient_id` is `ON DELETE CASCADE` (`backend/models/grocery_list_item.py`).
- `Recipe.title` is `Field(unique=True)` (`backend/models/recipe.py`), so titles identify recipes.
- Existing tests that delete ingredients: in `tests/test_ingredients_router.py`,
  `test_delete_ingredient_removes` (unused → 200), `test_delete_ingredient_missing_id_returns_404` and
  `test_delete_ingredient_with_referenced_product_returns_409` (Product → 409 with the exact detail);
  `test_delete_ingredient_removes_its_grocery_line` in `tests/test_grocery_items_router.py`
  (grocery line cascades; ingredient has no recipe line); and in
  `tests/test_recipe_ingredient_substitutes_router.py`,
  `test_deleting_substitute_ingredient_removes_its_rows` (substitute-only → 200, stays valid) and
  **`test_deleting_line_ingredient_removes_its_rows`**, which asserts the old behaviour (deleting a
  line's main ingredient → 200) and must be rewritten to the new 409 contract.
- No frontend component calls `ingredientsAPI.deleteIngredient` (`grep -rn deleteIngredient
  frontend/components` prints nothing); only `frontend/api/ingredientsAPI.ts` defines it.
- `delete_store` (`backend/routers/stores.py`) is the precedent: a pre-delete dependents query with a
  409, then the unchanged `IntegrityError` backstop. Here the backstop covers Products only; a recipe
  line added between the check and the commit would still be removed through the M2M secondary
  (accepted: single-household app, rare cross-device race, C12).

## Design decisions

### DD-1 — What the 409 detail says
Options: name the recipes, or only count them.
**Chosen:** name the recipes (asked; dd-261213-001). Detail is exactly
`f"Ingredient is used by recipes: {', '.join(titles)}. Replace it on those recipes before deleting it."`,
where `titles` are the distinct titles of the recipes with a line whose `ingredient_id` is the
ingredient, sorted ascending (SQL `ORDER BY recipe.title`).

### Accepted risk (META-PLAN open risk b)
Until F38 ships, no route changes a line's ingredient, so an in-use ingredient can only be deleted by
deleting its recipes. Accepted: no UI deletes ingredients.

## Steps

### 1. Red then green: delete-guard tests and the guard - COMPLETE (2026-12-13)
Write the failing tests first, confirm they fail, then add the guard so the step ends with every test
green (one commit holds the tests and the guard).

**To-do:**
- [x] Provision the worktree's toolchain (DD-1 in the review: symlink the main checkout's venv, install
  `node_modules` per worktree). From the worktree root run
  `[ -e backend/.venv ] || ln -s /home/rmila/Code/meals4irl/backend/.venv backend/.venv; [ -d node_modules ] || npm ci --no-audit --no-fund --cache "$TMPDIR/npm-cache"`,
  then confirm `backend/.venv/bin/pytest --version` prints a pytest version and
  `git status --porcelain` lists neither `backend/.venv` nor `node_modules` (the shared
  `.git/info/exclude` ignores `backend/.venv`; `.gitignore` ignores `node_modules`). Never stage either
  path; F40 changes no dependency. `npm ci` needs `registry.npmjs.org`. A symlinked `node_modules` is not
  used because vitest and tsc write into it, which fails with EROFS in the sandbox.
- [x] In `backend/tests/test_ingredients_router.py`, add
  `test_delete_ingredient_used_by_recipe_line_returns_409_and_changes_nothing(client)`:
  POST `/recipe_kind` `{"name": "Baking", "color": "#3b82f6"}`; POST ingredients `oil` (id 1),
  `butter` (id 2), `flour` (id 3); POST `/recipe` `{"title": "Cake", "recipe_kind_id": <kind id>,
  "recipeIngredients": [{"ingredient_id": 1, "order": 0, "qty": 100, "unit": "g"}, {"ingredient_id": 3,
  "order": 1}], "instructions": [{"order": 0, "content": [{"t": "text", "v": "Mix "}, {"t": "ref",
  "ingredient_index": 0}]}]}` and a second recipe `"Bread"` with oil as its line 0; POST a substitute
  `butter` on Cake's oil line (`/recipe/{cake_id}/ingredient-line/{line_id}/substitute/2`).
  Snapshot `GET /recipe/{cake_id}`, `GET /recipe/{bread_id}` and
  `GET /recipe/{cake_id}/ingredient-line/{line_id}/substitutes/`. Then `DELETE /ingredient/1` →
  assert `status_code == 409` and `json() == {"detail": "Ingredient is used by recipes: Bread, Cake.
  Replace it on those recipes before deleting it."}`; assert `GET /ingredient/1` is 200 and the three
  snapshots are unchanged (lines, instructions with their `ref` segment, substitutes all intact).
- [x] In the same file add `test_delete_ingredient_used_twice_in_one_recipe_names_it_once(client)`:
  one recipe `"Cake"` (POST `/recipe_kind` as in the first test, POST ingredient `oil` (id 1), POST
  `/recipe` `{"title": "Cake", "recipe_kind_id": <kind id>, "recipeIngredients": [{"ingredient_id": 1,
  "order": 0}, {"ingredient_id": 1, "order": 1}]}`) with oil on lines order 0 and order 1;
  `DELETE /ingredient/1` → assert `status_code == 409` and `json() == {"detail": "Ingredient is used by
  recipes: Cake. Replace it on those recipes before deleting it."}` (distinct).
- [x] In the same file add `test_delete_ingredient_used_by_recipe_and_product_returns_recipe_409(client)`:
  POST `/recipe_kind` `{"name": "Baking", "color": "#3b82f6"}`, POST ingredient `strawberries` (id 1),
  POST `/recipe` `{"title": "Cake", "recipe_kind_id": <kind id>, "recipeIngredients": [{"ingredient_id":
  1, "order": 0}]}`, POST `/product` `{"name": "Strawberries", "containerSize": 8, "containerUnit":
  "ozm", "ingredient_id": 1}` (the Product payload of
  `test_delete_ingredient_with_referenced_product_returns_409`); `DELETE /ingredient/1` → assert
  `status_code == 409` and `json() == {"detail": "Ingredient is used by recipes: Cake. Replace it on
  those recipes before deleting it."}`, and `GET /ingredient/1` is 200 (the recipe check runs before
  the commit, so it wins over the Product `IntegrityError`).
- [x] In `backend/tests/test_recipe_ingredient_substitutes_router.py`, rewrite
  `test_deleting_line_ingredient_removes_its_rows` as
  `test_deleting_line_ingredient_is_blocked_and_keeps_its_rows`: same setup, then
  `client.delete(f"/ingredient/{oil_id}")` → `status_code == 409`, and
  `_stored_pairs(session) == sorted([(oil_line_id, butter_id), (flour_line_id, almond_flour_id)])`.
- [x] In `test_deleting_substitute_ingredient_removes_its_rows` (same file), add an assertion that the
  line survives: `GET /recipe/{recipe_id}` still lists one `recipeIngredients` entry with
  `ingredient.id == oil_id` (substitute-only delete keeps the line). Keep its existing 200 and
  `_stored_pairs` assertions.
- [x] Run `cd backend && .venv/bin/pytest tests/test_ingredients_router.py
  tests/test_recipe_ingredient_substitutes_router.py -v` and confirm the new 409 tests and the
  rewritten blocked test fail (today the two-recipe case and the rewritten blocked test get 200, the
  used-twice case raises `StaleDataError` (the M2M secondary's DELETE matches 2 rows; a 500 in
  production, which the guard also fixes), and the recipe+Product case gets 409 with the old detail
  "Ingredient is referenced by another resource."), and nothing else fails. Do not commit at this
  point: the step commits once the guard below makes the suite green. If the guard is already in
  `delete_ingredient` (a resumed run), tick this box as N/A: the red phase can no longer be observed.
- [x] In `backend/routers/ingredients.py`, add `from models.recipe import Recipe` and
  `from models.recipe_ingredient import RecipeIngredientLink` after the `from models.ingredient import (...)`
  block and before `from routers._utils import apply_update`. Check for a circular import with
  `cd backend && .venv/bin/python -c "import app"` (exit 0; `models.recipe` already imports
  `models.ingredient`, and routers import models one-way, so none is expected).
- [x] In `delete_ingredient`, after the 404 check and before `session.delete(ingredient)`:
  ```python
  recipe_titles = session.exec(
      select(Recipe.title)
      .join(RecipeIngredientLink, RecipeIngredientLink.recipe_id == Recipe.id)
      .where(RecipeIngredientLink.ingredient_id == ingredient_id)
      .distinct()
      .order_by(Recipe.title)
  ).all()
  if recipe_titles:
      raise HTTPException(
          status_code=409,
          detail=f"Ingredient is used by recipes: {', '.join(recipe_titles)}. "
          "Replace it on those recipes before deleting it.",
      )
  ```
  Leave the rest (delete, commit, `IntegrityError` → Product 409) unchanged. Substitute rows are not
  queried: `RecipeIngredientSubstitute.substitute_id` never blocks.
- [x] Rewrite the module comment above `create_ingredient` in `backend/routers/ingredients.py` (the one
  starting "Ingredient has no UNIQUE column") so it is correct: create/update cannot raise
  `IntegrityError` (unchanged); on delete, a recipe line whose main ingredient this is blocks it with a
  409 naming the recipes (checked before any write, F40); a Product blocks it through the FK
  (`IntegrityError` → 409); `GroceryListItem` rows and `RecipeIngredientSubstitute` rows naming this
  ingredient as the substitute are removed by `ON DELETE CASCADE` (FK enforcement is on project-wide;
  see `database.enable_sqlite_foreign_keys`). Drop the sentence about recipe lines going through the
  M2M secondary, which no longer happens.
- [x] In the `RecipeIngredientSubstitute` class docstring in
  `backend/models/recipe_ingredient_substitute.py` (DD-2 in the review), replace the sentence
  "Deleting a recipe or an ingredient removes its RecipeIngredientLink rows through the ORM M2M
  secondary's SQL DELETE, which then cascades here." (wrapped across lines in the file) with: deleting
  a recipe removes its lines through the M2M secondary's SQL DELETE, which then cascades here; deleting
  an ingredient that a line uses is refused with a 409 (F40). Docstring only: no code line in that
  file changes.
- [x] Run `cd backend && .venv/bin/pytest tests/test_ingredients_router.py
  tests/test_recipe_ingredient_substitutes_router.py tests/test_grocery_items_router.py -v`: all pass,
  including the unchanged `test_delete_ingredient_removes`, `..._missing_id_returns_404`,
  `..._with_referenced_product_returns_409` and `test_delete_ingredient_removes_its_grocery_line`.
  Any fix subagent that re-validates this step uses the step's explicit `cd backend && .venv/bin/pytest …`
  commands, not skill-config's marker runner (`pytest -m "{MARKER}"` errors here: the project has no
  markers).

### 2. Refactor and confirm no other contract moved - COMPLETE (2026-12-13)
**To-do:**
- [x] `git diff --stat main...HEAD` lists no file outside `backend/routers/ingredients.py`,
  `backend/models/recipe_ingredient_substitute.py` (docstring only),
  `backend/tests/test_ingredients_router.py`, `backend/tests/test_recipe_ingredient_substitutes_router.py`,
  `plans/ingredient-delete-guard/` (plan and reviews) and `plans/META-PLAN.md`: no script, migration or
  `frontend/` file. Check it with
  `git diff --name-only main...HEAD | grep -vE '^(backend/routers/ingredients\.py|backend/models/recipe_ingredient_substitute\.py|backend/tests/test_ingredients_router\.py|backend/tests/test_recipe_ingredient_substitutes_router\.py|plans/ingredient-delete-guard/|plans/META-PLAN\.md$)' || true`,
  which prints nothing (grep exits 1 when every file is allowed; that is the pass), and confirm
  `git diff main...HEAD -- backend/models/recipe_ingredient_substitute.py` touches only docstring lines.
- [x] `grep -n "ondelete=\"CASCADE\"" backend/models/recipe_ingredient_substitute.py` still prints both
  FKs (`recipeingredientlink.id` and `ingredient.id`).
- [x] `grep -rn "deleteIngredient" frontend/components || true` prints nothing (grep exits 1 when
  nothing matches; that is the pass).

### 3. Verify All Tests Pass - COMPLETE (2026-12-13)

Run the full test suites to confirm nothing is broken. Step 1's provisioning provides `backend/.venv`
(symlink) and `node_modules` (`npm ci`); if either is missing, rerun the Step 1 provisioning line first.

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all integration tests pass (the five deferred
  DailyNote skips are expected): 776 passed, 5 skipped (all `tests/test_deferred_features.py`)
- [x] Run `npm run test` and confirm all UI/functional tests pass: 44 files, 623 tests passed
- [x] Run `npm run typecheck && npm run lint` and confirm zero errors: both exit 0
- [x] Investigate and fix any failures before marking the plan finished: none

## Status
finished: true
