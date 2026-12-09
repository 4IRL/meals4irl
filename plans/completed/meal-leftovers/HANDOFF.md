> **STATUS: Superseded by F29 (#42) + F30 (#58)**. Frozen — historical record, do not edit. See [meal-leftovers.md](meal-leftovers.md).

# F9 split handoff (2026-10-21, /run-feature F9 session)

F9 scored 7/14 → L (surfaces 2, data 2, test-infra 1, coupling 1, capabilities 1) and tripped
§4.2 "L with Data 2". The owner chose to split it into a schema child and a UI child (dd-261021-005).
No plan was written. The research JSON files in this folder (dependencies, request-chain, schemas,
tests) were verified against `main` 799ad0a and can seed both children's /plan-creator runs.

## Owner decisions already made (dd-ledger, asked)
- dd-261021-001 **Migration: full rebuild of both tables** (`recipe`, `mealplan`), following
  `rebuild_product_table.py`: frozen DDL copied from `CreateTable(...)` of the new models, FKs off
  before `BEGIN IMMEDIATE` (invariant 12 reasoning applies: `recipe` has 3 inbound FKs from
  `mealplan`, `recipeingredientlink`, `recipeinstruction`), create `_new` → copy with explicit ids →
  drop → rename. This also restores the live `UNIQUE(title)` that create_all never added (live recipe
  has 8 rows, titles distinct today; abort unchanged if duplicates appear). Not ALTER ADD COLUMN.
- dd-261021-002 **`abbreviation` is NOT unique**; normalize strip → blank becomes null (pattern:
  `_normalize_barcode` in `backend/models/product.py`), on RecipeBase and RecipeUpdate.
- dd-261021-003 **Filled target lunch: skip filled users.** Before offering, fetch
  `GET /meal_plans/?start_date=<dinner date + 2>` (also covers Fri/Sat dinners whose lunch is next
  week); offer only if ≥1 of the dinner's users has an empty Lunch that day; create only for those;
  name skipped users in the prompt. Never create duplicate rows.
- dd-261021-004 **Edit UI = edit mode of CreateRecipeModal**, opened by the unwired Edit button in
  `RecipePanel/RecipePanelHeader.tsx` (L19-25); prefilled title/kind/abbreviation; PUT /recipe/{id};
  refresh `recipes` and `selectedRecipe`. Ingredient/instruction editing out of scope.

## Key architecture facts (from the architecture research, returned inline)
- Backend: put `abbreviation: str | None = None` on `RecipeBase` (flows to RecipePublic,
  RecipePublicFull, RecipeCreateWithNested) and add it by hand to `RecipeUpdate`. Put
  `leftover: bool = False` on `MealPlanBase`; add `leftover: bool | None = None` plus a
  reject-null `mode="before"` validator to `MealPlanUpdate`. Five exact-dict tests break:
  `test_recipes_router.py` L39/L72/L96, `test_meal_plans_router.py` L26/L95.
- Migration template: `<x>_rebuild_state(db_path) -> 'legacy'|'rebuilt'|'partial'` read-only probe;
  `assert_recent_backup` (from `scripts.migrate_unit_strings`) inside the worker; `main()`; run as
  `cd backend && .venv/bin/python -m scripts.<name>`. Tests clone `test_rebuild_pantryitem_table.py`
  helpers incl. `_take_fresh_backup` (6cdf566 mtime pin). Live-DB step: mirror
  `plans/completed/catalog/catalog-pantry-product-only.md` Step 6 (owner confirms backend stopped,
  preserve .bak, fresh online backup, snapshot `M4I.db.pre-f9-migration`, rehearse on a copy,
  live rebuild, post-check vs fresh create_all, idempotent re-run) and its `## Rollback`.
  The live `M4I.db.bak` is stale (Oct 18).
- Docs to update with the new script in the run order: CLAUDE.md "The live database", README.md
  (~L131), backend/README.md "Data migrations".
- Frontend: the grid label is `recipe?.title` in `MealPlanGrid/MealPlanCell.tsx` L17/L26; the cell
  gets no MealPlan, so thread `leftover` from `_MealPlanGrid.tsx` (L90-100). `MealPlanGrid.test.tsx`
  mocks the cell, so test the label in a new `MealPlanCell.test.tsx`.
- Leftover offer hook: `handleMealSelect` in `_MealPlannerFunctions/APIFunctions.tsx`, after the
  dinner POST(s), before the refetch; users = `[user_id]` or every `users` entry (invariant 8);
  `mealsOfDay = ['Breakfast','Lunch','Dinner']` (`assets/constants.ts` L2); confirm via native
  `window.confirm` (repo precedent: `_Pantry.tsx`, `_ScanModal.tsx`; tests spy on it); +2 days with
  dayjs; a leftover failure must not skip the refetch/close. Existing APIFunctions tests use
  lowercase 'dinner'.
- CreateRecipeModal: `updateFormData` drops keys missing from `recipeFormDataClean`, so add
  `abbreviation: ''`; the title input lacks `id="title"` for its label; `CreateRecipeModal.test.tsx`'s
  `fillRequiredFields` uses singular `getByRole('textbox')` and breaks with a second input.
  The modal mode should reset on every close path (Escape goes through `closeAllPanels`), e.g. an
  effect in `useApplyHooks` clearing `recipeToEdit` when `showCreateRecipeModal` turns false.
- `MealPlanner.test.tsx`'s typed `CREATED_MEAL_PLAN` needs `leftover` once `MealPlan.leftover` is
  required on the TS interface.
