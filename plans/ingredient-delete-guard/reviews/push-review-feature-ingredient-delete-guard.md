# Push Review: feature/ingredient-delete-guard

## Review 1
Generated: 2026-12-13 14:22
Comparison: origin/main d7ed1b4..f932a19
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Parameterized select; recipe titles only in a JSON detail; the change makes DELETE safer.

#### 2. Correctness — PASS
Guard query (join, distinct, order_by) and 409 detail correct; runs before any write; substitute-only and Product paths unchanged; check-then-delete race documented as accepted.

#### 3. Simplicity & Conciseness — PASS
- (minor) The 409 detail string is repeated verbatim in three tests; acceptable, literals keep each test self-describing.

#### 4. Test Coverage — PASS
Multi-recipe sorted names, dedup within a recipe, recipe+Product precedence, nothing-changed assertions, updated substitute-cascade tests.

#### 5. Completeness & Cleanup — PASS
No debug code, TODOs or stray fixtures; comments and docstring match the new behavior.

#### 6. Consistency & Style — PASS
- (minor) `_create_recipe_kind` / `_post_recipe` sit mid-file in `backend/tests/test_ingredients_router.py`; other test files keep helpers near the top.

#### 7. Integration Risk — PASS
- (minor) Contract change (200 + silent line removal → 409) is intentional; the only client, `ingredientsAPI.deleteIngredient`, has no component caller.

#### 8. Error Handling & Silent Failures — PASS
- (minor) The detail says "Replace it on those recipes", which no route can do until F38 (accepted risk b).
- (minor) Check-then-delete race accepted and documented (C12).

### To-Do: Required Changes

- [ ] **Move test helpers to the top** — `backend/tests/test_ingredients_router.py` — Move `_create_recipe_kind` and `_post_recipe` above the first test, next to the imports.
- [ ] **Optionally share the expected 409 detail** — `backend/tests/test_ingredients_router.py` — A small helper building the expected detail from titles; keep literals if preferred.
- [ ] **Revisit the 409 wording when F38 ships** — `backend/routers/ingredients.py` `delete_ingredient` — "Replace it on those recipes" becomes actionable only with F38; consider "Remove it from those recipes" until then.
