# Push Review: backend/recipe-database-formatting-and-seeding

## Review 1
Generated: 2026-06-13 23:44
Comparison: origin/main...HEAD
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
No critical or major security vulnerabilities. Input is correctly sanitized (50k body cap, warning truncation, index-bounds validation, discriminated-union validation), all ORM queries are parameterized, no secrets, no dangerous syscalls.
- Minor: `backend/services/recipe_draft.py` — instruction-line content stored verbatim with no per-line length cap (only the 50k body cap applies); the `_MAX_WARNING_LINE_LEN` guard covers warning strings only.
- Minor: `backend/routers/recipes.py` — canonical 500 handler logs full traceback + recipe_id via `logger.exception`; fine for single-user local app, revisit if auth is added.

#### 2. Correctness — PASS
No critical/major logic errors.
- Minor: `backend/services/canonical_recipe.py` — `_render_ingredients_section` and `_render_instructions_section` re-sort rows already ordered by the SQL `ORDER BY` (harmless redundancy).
- Minor: `backend/services/recipe_draft.py` — `_HEADER_RE = ^[A-Z][a-zA-Z]+$` requires >=2 chars, so a single-letter header (`A`, `I`) falls through as content. Unlikely in real input; document or use `*`.

#### 3. Simplicity & Conciseness — PASS
- Minor: redundant `sorted()` calls in the canonical renderer (same as Correctness).
- Minor: `backend/app.py` — `instantiate_db_sourdough_boule_links` is a one-line shim introduced this branch (not legacy back-compat); test could call `seed_recipe_from_fixture(session, SOURDOUGH_DATA)` directly.
- Minor: `frontend/apiServiceClasses/baseAPI.ts` — new `requestText` duplicates `request`'s structure and double-spreads `headers`; `const config = { ...options }` suffices.

#### 4. Test Coverage — PASS
Coverage is strong across new endpoints, models, seeders, renderer, draft parser, and frontend components.
- Minor: no explicit 409 duplicate-title test for the new nested `RecipeCreateWithNested` POST shape.
- Minor: no PUT test confirming a recipe with no nested data returns `recipeIngredients=[]` / `instructions=[]` (same helper path as GET/POST).
- Minor: `parse_recipe_draft` unknown-section line-drop not pinned with an explicit assertion.
- Minor: `frontend/.../UIFunctions.tsx` `handleCellClick` hydration orchestration (and its swallowed `getRecipe` error path) has no unit test.

#### 5. Completeness & Cleanup — PASS
- Minor: `frontend/components/MealPlanner/RecipePanel/RecipePanelHeader.tsx` — empty `{/* TODO:  */}` comment with no body.
- Minor: `frontend/components/MealPlanner/_MealPlannerFunctions/UIFunctions.tsx` — unconditional `console.error` in the `.catch()` (project gates dev logs behind `import.meta.env.DEV`).
- Minor (no action): `database.ts` `samplePantryItems` legacy-shape note; pre-existing `RecipeBase` TODO not introduced by this diff.

#### 6. Consistency & Style — PASS
Python naming/imports/type-hints and frontend camelCase / no-single-letter rules all clean.
- Minor: `frontend/assets/database.ts` — `sampleOatRecipeIngredients`, `sampleSteakIngredients`, `sampleSmoothieIngredients`, `samplePizzaIngredients` still point at placeholder ingredient indices while the backend fixture now seeds real ingredients; mock is stale vs backend.

#### 7. Integration Risk — PASS
All schema changes (qualifiers -> JSON column, `RecipeIngredientLink` surrogate PK, `RecipeInstruction.content` refactor) are documented for the `M4I.db` delete-recreate step; POST /recipe response shape change is additive; frontend type updates are co-deployed.
- Minor: confirm CI deletes any persistent `M4I.db` before running this branch.
- Minor: grep codebase for stale `.recipeInstructions` / `RecipeInstruction.instruction` references outside the diff.
- Minor: note the `qualifiers` string->array wire-format change and additive POST response in any external API changelog.

### To-Do: Required Changes

- [x] **Remove the empty TODO comment** — `frontend/components/MealPlanner/RecipePanel/RecipePanelHeader.tsx` — deleted the blank `{/* TODO:  */}` block.
- [x] **Gate the recipe-hydration `console.error`** — `frontend/components/MealPlanner/_MealPlannerFunctions/UIFunctions.tsx` `handleCellClick` `.catch()` — wrapped the `console.error` in `if (import.meta.env.DEV)`.
- [x] **Drop the redundant sorts in the canonical renderer** — `backend/services/canonical_recipe.py` — kept the `sorted()` calls and documented them as intentional defensive behavior (the renderer is pure and declares no ordering precondition on its inputs, even though the route caller already `ORDER BY`s).
- [x] **Refresh stale frontend mock ingredients** — `frontend/assets/database.ts` — added an explicit "stale, pending cleanup" note on `sampleMeals` (mirroring the `samplePantryItems` comment). Chose the note over re-indexing because nothing consumes `sampleMeals` at runtime (the app fetches recipes from `recipesAPI.getRecipes`), so realigning indices would be churn with regression risk and no runtime effect.
- [x] **Add a unit test for `handleCellClick` hydration** — `frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/handleCellClick.test.tsx` — mocks `recipesAPI.getRecipe`; asserts (a) lightweight-then-hydrated `setSelectedRecipe` ordering and (b) a rejected `getRecipe` leaves the lightweight recipe in place without crashing.
- [x] **Add a 409 test for nested POST** — `backend/tests/test_recipes_router.py`. Originally the review's specified mechanism (duplicate title → 409) was **not** valid because `Recipe.title` had no unique constraint. That has since been **fixed at the user's direction**: `RecipeBase.title` now carries `Field(unique=True)`, so recipes have distinct titles enforced at the DB. Three tests now cover the 409 surface: `test_post_recipe_nested_orphan_recipe_kind_id_returns_409_and_rolls_back` (nested payload + orphan FK, asserts full rollback), `test_post_recipe_duplicate_title_returns_409` (the review's intended mechanism), and `test_put_recipe_rename_to_existing_title_returns_409` (rename collision). Seed titles were verified all-unique so the constraint doesn't break the lifespan seed; `M4I.db` must be deleted so the new schema recreates (no Alembic).
- [x] **Cap or document instruction-line length** — `backend/services/recipe_draft.py` — documented in the module docstring that the 50k body cap (`_MAX_RAW_TEXT_LEN`) is the only intentional bound; a per-line cap is deferred to the LLM-replacement plan.
- [x] **Handle single-letter headers in the draft parser** — `backend/services/recipe_draft.py` — kept `_HEADER_RE` as `^[A-Z][a-zA-Z]+$` and documented the two-character minimum as intentional (a stray single capital falls through as content rather than being misread as an unknown header).
- [x] **Simplify `requestText` config construction** — `frontend/apiServiceClasses/baseAPI.ts` — replaced the double-spread with `const config: RequestInit = { ...options }` plus a comment on why `requestText` sends no default `Content-Type`. (Left the `_fetch` helper extraction out — sharing error handling across `request`/`requestText` is a larger refactor beyond this minor item.)
- [x] **Remove the sourdough seeder shim** — `backend/app.py` / `backend/tests/test_sourdough_seed.py` — dropped `instantiate_db_sourdough_boule_links`; the three test call sites now `session.flush()` then call `seed_recipe_from_fixture(session, SOURDOUGH_DATA)` directly.

## Review 2
Generated: 2026-07-19 10:58
Comparison: 132e915..HEAD (authored delta: push-review item fixes + unique-title constraint, on top of the origin/main merge)
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
No findings. New unique-title constraint routes through the existing generic 409 handler (rollback + static message, no schema-info leak); DEV-gated console.error reduces prod error-detail exposure.

#### 2. Correctness — PASS
No findings. Flush ordering in the inlined `seed_recipe_from_fixture` calls, IntegrityError rollback paths, and the async test flush all check out.

#### 3. Simplicity & Conciseness — PASS
- Minor: `backend/models/recipe.py` — 4-line comment is long relative to the one-line `Field(unique=True)` change; could trim to 1-2 lines.
- Minor: `backend/tests/test_recipes_router.py` — the three 409 tests repeat `_seed_recipe_kind` + ingredient-POST setup inline; a shared fixture could dedupe (matches existing per-test style).

#### 4. Test Coverage — PASS
- Minor: both nested-POST 409 tests trip on the router's *first* flush (before any link/instruction row is staged). Neither pins rollback of rows flushed *after* the first checkpoint. Add a test POSTing a valid title + orphan `ingredient_id` in `recipeIngredients[1]` (with `[0]` valid) → 409 → GET /recipes/ empty.
- Minor: `handleCellClick.test.tsx` reject-path test stubs `console.error` only to silence it and never asserts on it, so the new DEV-gating is unverified (would pass whether the guard exists, is inverted, or removed). Assert on the spy (or stub `import.meta.env.DEV`).

#### 5. Completeness & Cleanup — PASS
No findings. Cleanly removes the shim, the empty TODO, and the ungated console.error; added comments are accurate and why-focused.

#### 6. Consistency & Style — PASS
- Minor: `handleCellClick.test.tsx` imports local modules with explicit `.tsx`/`.ts` extensions while sibling `__tests__` files import extensionless. Drop the suffixes (including the `vi.mock` path).

#### 7. Integration Risk — PASS
No findings. Unique-title constraint is schema-compatible with the 8 distinct seed titles; M4I.db-delete requirement is in the commit message; removed shim has no remaining references.

#### 8. Error Handling & Silent Failures — PASS
- Minor: `UIFunctions.tsx` — the DEV-gated `console.error` is NOT a true silent failure because `BaseAPI.request` already logs the failure unconditionally (by endpoint) in all build modes. Add a one-line comment noting that dependency so a future reader doesn't misread the gate as suppressing all visibility.
- Minor (pre-existing, out of scope): `routers/recipes.py`'s `except IntegrityError` emits the same "Recipe already exists." for both FK-violation and title-collision. Follow-up: inspect `IntegrityError.orig`/constraint name to distinguish the two causes.

#### 9. Type Design — PASS
No findings. `Field(unique=True)` on `RecipeBase.title` materializes as a column-level UNIQUE constraint only on the `table=True` `Recipe` class, is inert on the non-table subclasses, and is uniformly enforced at the DB/IntegrityError boundary in both POST and PUT.

### To-Do: Required Changes

- [ ] **Add a mid-transaction nested-POST rollback test** — `backend/tests/test_recipes_router.py` — POST a nested payload with a valid `title`/`recipe_kind_id` but an orphan `ingredient_id` in `recipeIngredients[1]` (with `[0]` valid), assert 409, and assert `GET /recipes/` is empty — pins that rows flushed after the first checkpoint also roll back.
- [ ] **Assert the DEV-gating in the handleCellClick reject test** — `frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/handleCellClick.test.tsx` — add an assertion on the `console.error` spy (assert called under DEV, or stub `import.meta.env.DEV` false and assert NOT called) so the gate introduced in `UIFunctions.tsx` is actually verified.
- [ ] **Drop explicit import extensions in the new test file** — `frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/handleCellClick.test.tsx` — remove the `.tsx`/`.ts` suffixes from local imports and the `vi.mock` path to match sibling `__tests__` files.
- [ ] **Note the BaseAPI logging dependency at the gated catch** — `frontend/components/MealPlanner/_MealPlannerFunctions/UIFunctions.tsx` — add a one-line comment that `BaseAPI.request` already logs the failure unconditionally, so the DEV gate only suppresses a redundant duplicate log, not error visibility.
- [ ] **Distinguish FK vs UNIQUE IntegrityError messages** — `backend/routers/recipes.py` — inspect `IntegrityError.orig`/constraint name to emit distinct 409 details for orphan-FK vs duplicate-title (currently both say "Recipe already exists."), or document the ambiguity. (Pre-existing; not introduced by this diff.)
- [ ] **Trim the unique-title comment** — `backend/models/recipe.py` — optionally shorten the 4-line rationale comment on `title: str = Field(unique=True)` to 1-2 lines.
- [ ] **Share 409-test setup via a fixture** — `backend/tests/test_recipes_router.py` — optionally extract the repeated `_seed_recipe_kind` + ingredient-POST setup used by the 409 tests into a shared fixture.
