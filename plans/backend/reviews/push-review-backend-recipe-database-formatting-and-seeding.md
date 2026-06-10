# Push Review: backend/recipe-database-formatting-and-seeding

## Review 1
Generated: 2026-06-08 17:09
Comparison: origin/main...HEAD
Verdict: **BLOCKED**

### Results by Reviewer

#### 1. Safety & Security — PASS
No critical or major vulnerabilities. Two minor information-disclosure notes: raw `ValueError` text (incl. internal DB ids) leaked into the canonical-render HTTP 500 body, and unbounded user input reflected verbatim in `/recipe/draft` parse-warning strings.

#### 2. Correctness — PASS
No critical/major bugs. One minor rendering oddity: `_format_ingredient_line` emits a leading space before the name when `qty` is present but `unit` is `None` (no current test exercises this).

#### 3. Simplicity & Conciseness — PASS
Three minors: redundant `float()` cast in `_format_qty`, an avoidable two-pass loop with an intermediate `ingredient_ids_by_index` list in the sourdough seeder, and an exported `RecipeInstructionCreate` with no current consumer.

#### 4. Test Coverage — PASS
Solid coverage of the renderer, seeder, draft parser, and nested POST/GET. Four minor gaps: GET `/recipe/{id}` with *populated* nested data, frontend ref-segment rendering paths (resolved-ref + missing-ref fallback), draft-parser edge cases (empty string / no known headers), and the seeder `RuntimeError` branch.

#### 5. Completeness & Cleanup — PASS
No leftover debug artifacts beyond one new `console.warn` in the missing-ref fallback path, plus a stale/unused `"recipe_kind_id": 3` field in `SOURDOUGH_DATA` whose accompanying comment claims it is consumed when it is not.

#### 6. Consistency & Style — **FAIL**
Two single-letter variable violations (project rule prohibits single-letter names):
- **major** — `n = len(self.recipeIngredients)` in `_validate_ref_segment_indices` (`backend/models/recipe.py:117`).
- **minor** — `lambda i: i.order` in `backend/services/canonical_recipe.py:80`.
All other conventions clean (recipeIngredients naming preserved, snake_case/camelCase correct, no window globals, imports ordered).

#### 7. Integration Risk — PASS
No critical/major risk. Three minors: `Ingredient.qualifiers` TEXT→JSON change needs a full DB delete+recreate for old-format rows (not just `create_all`); `POST /recipe/draft` route ordering is latently fragile against a future `POST /recipe/{id}`; and the `recipeInstructions`→`instructions` rename could break any out-of-tree consumer holding the old key.

### To-Do: Required Changes

- [x] **Rename single-letter variable `n`** — `backend/models/recipe.py:117,121,124` — In `_validate_ref_segment_indices`, rename `n = len(self.recipeIngredients)` to `num_ingredients` and update both the range check (`0 <= seg.ingredient_index < num_ingredients`) and the error-message f-string (`len={num_ingredients}`). (BLOCKING)
- [x] **Rename single-letter lambda param `i`** — `backend/services/canonical_recipe.py:80` — Change `key=lambda i: i.order` to `key=lambda instr: instr.order`. (BLOCKING)
- [x] **Stop leaking internal error text in canonical-render 500** — `backend/routers/recipes.py` (~line 812 of diff) — Replace `detail=f'Failed to render canonical recipe: {e}'` with a generic `detail='Failed to render canonical recipe'` and log the full exception server-side via `logger.exception(...)`.
- [x] **Cap reflected user input in draft parse warnings** — `backend/services/recipe_draft.py` (~lines 1060-1101 of diff) — Truncate `line` to ~200 chars before embedding it in `warnings.append(f'Could not parse ingredient line: {line!r}')` and the unknown-header warning.
- [x] **Fix ingredient-line spacing when unit is absent** — `backend/services/canonical_recipe.py:~128` — In `_format_ingredient_line`, guard the separator so a missing unit does not produce a leading space before the name: `separator = ' ' if unit_str else ''`, then `f"{qty_str}{unit_str}{separator}{name}{suffix}"`. Add a test covering qty-present/unit-None.
  - ⚠️ **Reviewer premise was incorrect.** The current code already renders the qty-present/unit-None case as `2 eggs` (single space, no spurious leading space) — verified by running `_format_ingredient_line(2, None, 'eggs', None)` → `'2 eggs'`. The suggested `separator = ' ' if unit_str else ''` fix would have *removed* the needed space, producing `2eggs` (a regression). Per user decision, **no production code change** was made; instead a regression test `test_ingredient_line_with_qty_but_no_unit_keeps_single_space` was added to `backend/tests/test_canonical_recipe.py` asserting `2 eggs` (and rejecting `2eggs` / `2  eggs`).
- [x] **Drop redundant `float()` cast** — `backend/services/canonical_recipe.py:~987` — `qty` is already typed `float`; replace `float(qty).is_integer()` with `qty.is_integer()`.
- [x] **Merge the seeder's two ingredient loops** — `backend/app.py:~145` — In `instantiate_db_sourdough_boule_links`, collect `(spec, ingredient_id)` and create `RecipeIngredientLink` rows in a single `for idx, spec in enumerate(...)` pass, eliminating the intermediate `ingredient_ids_by_index` list.
- [x] **Resolve the unused `RecipeInstructionCreate`** — `backend/models/recipe_instruction.py:~584`, `backend/models/__init__.py` — Either remove `RecipeInstructionCreate` until a consumer exists, or drop its re-export from `models/__init__.py` so it isn't part of the public surface.
  - Resolution (per user): **kept the class** in anticipation of a future consumer; dropped its re-export from `models/__init__.py` so it stays off the public package surface (a future consumer imports it directly from `models.recipe_instruction`). Updated the class comment to document this.
- [x] **Reconcile `SOURDOUGH_DATA["recipe_kind_id"]` with the seeder** — `backend/services/sourdough_fixture.py:~6`, `backend/app.py:~62` — The seeder hardcodes `recipe_kind=recipe_kinds["Pareve"]` and ignores `recipe_kind_id`, but the comment claims the id is "pulled from SOURDOUGH_DATA". Either remove the unused field or have the seeder look up the kind by that id so the fixture is the single source of truth; fix the misleading comment.
  - Resolution (per user): `instantiate_db_recipes` now `session.flush()`es the RecipeKind rows, builds `recipe_kinds_by_id`, and resolves the boule's kind via `SOURDOUGH_DATA["recipe_kind_id"]` (passing the resolved object through the `recipe_kind=` relationship attr to preserve UnitOfWork flush ordering). Misleading comment corrected; the fixture's `recipe_kind_id` field is now genuinely consumed.
  - 📌 Open note (deferred, not blocking): `recipe_kind_id: 3` is meaningful only via RecipeKind insertion order (Dairy=1, Meat=2, Pareve=3, Other=4). This is the same insertion-order coupling that `instantiate_db_sourdough_boule_links` deliberately avoids by looking up the Recipe by title. A future hardening could key the fixture by `recipe_kind_name: "Pareve"`. Kept as id-lookup per explicit user instruction; reliable on the fresh-DB-only seed path.
- [x] **Gate or remove the new `console.warn`** — `frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx:~18` — The missing-ref fallback ships `console.warn` to production. Gate it behind `import.meta.env.DEV` or route it through a telemetry hook.
  - Resolution: gated the `console.warn` behind `if (import.meta.env.DEV)` (statically replaced with `false` and tree-shaken in production builds); the `[missing ref N]` fallback span still renders unconditionally so the failure signal isn't swallowed. Also renamed the single-letter `find(i => ...)` param to `ingredient` per the no-single-letter-names rule. Tests 4/4 green; the file typechecks (the `npm run build` failure is a pre-existing missing-root-`tsconfig.json` infra issue, unrelated).
- [x] **Add the missing test cases** — `backend/tests/test_recipes_router.py`, `backend/tests/test_recipe_draft.py`, `frontend/.../__tests__/InstructionsList.test.tsx` — (1) POST a recipe with nested ingredients/instructions then GET it by id and assert nested `recipeIngredients`/`instructions` are populated; (2) draft-parser with `raw_text=''` and with only-unrecognized-content-before-any-header, asserting empty collections; (3) frontend ref-segment rendering for both a resolved ref (renders `IngredientUnitConverter`) and an unresolved ref (renders the `[missing ref N]` fallback span).
  - Resolution: (1) added `test_get_recipe_by_id_hydrates_populated_nested_data` — POSTs nested data, GETs by id, asserts `_build_recipe_public_full` re-hydrates `recipeIngredients` (qty/unit/ingredient/qualifiers) and `instructions` (text spans + the position-based ref persisted as a resolved `ri_id`). Distinct from the existing POST-response-only test. (2) added `test_empty_raw_text_returns_empty_collections` and `test_content_before_any_header_is_dropped` (the latter hits the silent-drop `current_section is None` branch, asserting no warnings). (3) added resolved-ref (`ingredient-unit-11` → `2 cup` + surrounding text spans) and unresolved-ref (`[missing ref 99]` fallback, converter absent) tests. Backend 29/29 green, frontend 6/6 green. All 3 review subagents PASS.
- [x] **Reorder `POST /recipe/draft` before `POST /recipe`** — `backend/routers/recipes.py` — Defensive: register the fixed-segment route before any future `POST /recipe/{recipe_id}` so `draft` can't be matched as a path param.
  - Resolution: moved the `draft_recipe` handler (body byte-identical) from the bottom of the router to directly above `create_recipe`, with a comment documenting FastAPI's registration-order matching and the defensive rationale. Final POST order: `/recipe/draft` then `/recipe`. Backend 29/29 green; `import app` clean (no duplicate/registration error). Both review subagents PASS.
- [x] **Document the qualifiers TEXT→JSON DB-recreate requirement** — PR description / CLAUDE.md — Call out that `Ingredient.qualifiers` switched from plain TEXT to JSON-encoded TEXT; existing DBs with old plain-string rows must be deleted and recreated (not just `create_all`-recreated).
  - Resolution: added a paragraph to `README.md` under "Backend (SQLite)" (no project CLAUDE.md exists; the README already documents the delete-`M4I.db`-on-schema-change workflow and names specific branches/PRs, so it's the natural home). The note states `Ingredient.qualifiers` moved from a plain-TEXT scalar to a JSON-encoded `list[str]` column (DD-18), the junction moved from a composite `(ingredient_id, recipe_id)` PK to a surrogate `id` PK unique on `(recipe_id, ingredient_id, order)`, and that a pre-existing `M4I.db` must be **deleted and recreated** (a plain `create_all` is not enough — it never ALTERs existing columns, and old plain-string `qualifiers` aren't valid JSON). All claims verified against `origin/main` vs HEAD. Both review subagents PASS.

### Known Pre-existing Issues (deferred — not from this branch)

- 📌 **`npm run build` (`tsc -b`) is broken project-wide, predates this branch.** The root `tsconfig.json` was deleted in commit `20db1f3` ("CSS fixed! Claude demo functional", on `main`); `tsc -b` from the repo root now fails immediately with `TS5083` (no `./tsconfig.json`). The project-reference configs it pointed at were moved into `shared/` but their `include` paths (`["frontend"]`, `["vite.config.ts"]`) resolve relative to `shared/` and no longer match any source. Restoring the wiring additionally surfaces **13 pre-existing `strict`-mode type errors** across 6 unrelated files (`Pantry/CreatePantryItemModal/_CreatePantryItemModal.tsx` ×6, `Pantry/PantrySearchBar.tsx` ×2, `MealSelectionPanel/MealSearchBar.tsx` ×2, `hooks/ingredients.ts` ×1, `MealSelectionPanel/MealTag.tsx` ×1, `assets/database.ts` ×1 — mostly implicit-`any` props/params). None are in recipe-branch code. `npm run test` (vitest) and `npm run dev` (vite) are unaffected and pass. Per user decision (2026-06-10), **deferred** to a separate task; flag in the PR description so reviewers aren't surprised the build is red.
