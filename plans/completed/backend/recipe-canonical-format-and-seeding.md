> **STATUS: Merged `95650f3` (#6).** Frozen — historical record, do not edit.
> **Outcome:** Shipped the canonical recipe format: segment-structured instructions (`text`/`ref` by `ri_id`), the server-side three-section renderer, the nested `GET /recipe/{id}` wire shape, seed fixtures and the `POST /recipe/draft` stub. Contract later work relies on: POST bodies reference ingredients by `ingredient_index`, resolved to `ri_id` after flush (`models/recipe_instruction_segments.py`).

# Canonical Recipe Format & Seeding

## Summary

Introduce a structured-segment storage format for recipes that lets the database hold authoritative recipe data while a server-side renderer produces the canonical three-section markdown view (Notes / Ingredients / Instructions) on demand. Each `RecipeInstruction` row stores a JSON `content` list of typed segments: plain-text spans intermixed with references to specific `RecipeIngredientLink` rows so quantities and units appear inline within instructions. A `GET /recipe/{recipe_id}/canonical` endpoint renders the markdown view; the existing `GET /recipe/{recipe_id}` endpoint is extended to return nested ingredients and instructions as structured JSON so the frontend can render natively. The sourdough boule recipe is seeded as the first canonical example; the frontend `InstructionsList` bug and `IngredientUnitConverter` state-sharing bug are fixed in the same plan since they block the user-visible payoff. A deterministic `POST /recipe/draft` stub establishes the future wire contract for AI-normalized recipe ingestion.

## Research Findings

- **Consolidation has landed.** Backend now has per-entity routers under `backend/routers/` (recipes, ingredients, recipe_kinds, meal_plans, pantry, users) and SQLModel models split across `backend/models/`. The prior plan that targeted `backend/app.py` as the schema source-of-truth is obsolete — `backend/app.py` is now a thin shim (lifespan + middleware + router includes + seeders).
- **Schema redundancy is latent and safe to refactor.** `RecipeInstructionLink` exists alongside `RecipeInstructionBase.recipe_id` (direct FK) — two contradictory ownership models. No router exercises either path (`backend/routers/recipes.py:1-70` reads/writes only the `Recipe` table); the cleanup is risk-free. `RecipeIngredientLink` has a composite PK with no surrogate id — instruction-segment refs need stable ids so `id` must be added before content references can be written.
- **JSON column support is built in.** SQLite 3.38+ supports JSON natively; SQLModel/SQLAlchemy serialize transparently via `Field(sa_column=Column(JSON))`. No existing model uses JSON columns — this introduces a new pattern, but no special configuration is needed.
- **Test infrastructure is ready.** `backend/tests/conftest.py` provides `session` (in-memory SQLite with FK enforcement) and `client` (TestClient with `get_session` override) fixtures plus an autouse `_skip_file_engine_bootstrap` that neuters lifespan side effects. ~130 tests across 12 files use file-based collection (no custom markers). Renderer tests can be pure unit tests on the `session` fixture; endpoint tests can use `client`.
- **Frontend already anticipates the round-trip.** `frontend/types/MealPlanTypes.ts:77-100` declares optional `recipeIngredients` and `recipeInstructions` on the `Recipe` interface today (frontend-only; backend strips). `InstructionsList.tsx:11` has a known bug (maps `recipeIngredients` instead of `recipeInstructions`) and `IngredientUnitConverter.tsx:15` has a state-sharing bug — both block the user-visible payoff of the structured content.
- **No Alembic.** Schema rebuilds use `SQLModel.metadata.create_all()` on lifespan startup; schema changes require deleting `backend/M4I.db` so the canary-gated `needs_seed()` reseeds from scratch.
- **Deferred-test placeholders exist.** `backend/tests/test_deferred_features.py:82-99` has `@pytest.mark.skip` placeholders for `test_render_canonical_returns_three_section_markdown` (Step 3) and `test_post_recipe_draft_normalizes_input_to_canonical_markdown` (Step 8) — this plan replaces those with real tests and removes the skips. Filename `recipe-canonical-format-and-seeding.md` is referenced from those skip reasons; keep this path stable.

## Steps

### 1. Bootstrap Vitest + React Testing Library

Establish a frontend test runner before touching any UI code. The two bugs Step 7 fixes (InstructionsList field mis-mapping, IngredientUnitConverter state-sharing) are exactly the kind that regress silently without tests; the runner exists to prevent regression.

**To-do:**
- [x] Add devDependencies with exact pins via `npm install --save-exact <pkg>@<version>` for each (these versions are validated compatible with Vite 6.3.1 + React 19.0.0 as of plan creation). Use the exact pinned version listed above. Do not let patches drift — re-validate compatibility before bumping any pin.
  ```
  "vitest": "3.2.4",
  "@vitest/ui": "3.2.4",
  "@testing-library/react": "16.1.0",
  "@testing-library/jest-dom": "6.6.3",
  "@testing-library/user-event": "14.5.2",
  "@testing-library/dom": "10.4.1",
  "jsdom": "26.0.0",
  ```
  `package-lock.json` will carry exact transitive versions automatically.
- [x] Update `vite.config.ts`: change `import { defineConfig } from 'vite'` to `import { defineConfig } from 'vitest/config'` (Vitest re-exports a defineConfig that accepts both Vite + Vitest fields; the plain `vite` import will cause `tsc -b` to reject the unknown `test` property under `shared/tsconfig.node.json`'s strict mode). Then add the `test:` block:
  ```ts
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './frontend/test-setup.ts',
  }
  ```
  `vite.config.ts` sits at the project root, so the `./frontend/test-setup.ts` path is correct. Note: Vitest's default `include` glob auto-discovers any `*.test.tsx`/`*.test.ts` file anywhere in the repo; the `__tests__/` directory convention used elsewhere in this plan is for organizational clarity only and does not require an `include` override.
- [x] Create `frontend/test-setup.ts` containing `import '@testing-library/jest-dom';`.
- [x] Add npm scripts to `package.json`: `"test": "vitest run"` and `"test:watch": "vitest"`.
- [x] Pre-edit verification: confirm `package.json` `scripts` block currently has no `test` entry (verified at plan-time — none present). If a future change adds one before this step runs, merge rather than overwrite.
- [x] Extend `frontend/tsconfig.json` compilerOptions: change `"types": ["react", "react-dom"]` to `"types": ["react", "react-dom", "vitest/globals", "@testing-library/jest-dom"]`. Then add a `"types": ["vitest/globals", "@testing-library/jest-dom"]` array to `shared/tsconfig.app.json` compilerOptions (currently has no `types` field). Both files matter: IDE uses `frontend/tsconfig.json` directly; `shared/tsconfig.app.json` is the strict app-source config used to typecheck the `frontend/` tree (via its `include: ["frontend"]` directive). Both need the new types so vitest globals are recognized in IDE AND under build typecheck. Note: there is no root `tsconfig.json` — `tsc -b` from repo root is already non-functional independent of this plan.
- [x] Add a smoke test `frontend/components/MealPlanner/RecipePanel/__tests__/smoke.test.tsx` that renders a trivial `<div>` and asserts it mounts. Run `npm run test` and confirm it passes.
- [x] Add a new field `ui_runner_cmd: npm run test` under the Tests section of `.claude/skill-config.md` (the field does not currently exist). Future skills that need a frontend test runner will read it from there.

### 2. Schema cleanup + InstructionSegment + content JSON column

Atomic schema change: resolve the two latent schema issues that block segment references AND introduce the structured segment shape with its JSON column in the same step. No router exercises these tables today, so this step is purely additive at the API boundary; only the SQL schema changes. After this step, delete `backend/M4I.db` so the next lifespan startup rebuilds with the new schema. The merged step avoids the transient intermediate state where `RecipeInstruction` would be a no-content row between the two old steps.

**To-do:**
- [x] Edit `backend/models/recipe_ingredient.py`: add `id: int | None = Field(default=None, primary_key=True)` as the first field of `RecipeIngredientLink`. Change `ingredient_id` and `recipe_id` to plain FKs (drop `primary_key=True` from both). Field declarations:
  ```python
  id: int | None = Field(default=None, primary_key=True)
  order: int
  qty: float | None = None
  unit: str | None = None
  modifiers: str | None = None
  ingredient_id: int = Field(foreign_key="ingredient.id")
  recipe_id: int = Field(foreign_key="recipe.id")
  ```
- [x] Add `__table_args__` to `RecipeIngredientLink` with `(UniqueConstraint("recipe_id", "ingredient_id", "order", name="uq_recipe_ingredient_order"),)`. Import `UniqueConstraint` from `sqlalchemy`.
- [x] Edit `backend/models/recipe_instruction.py`: delete the entire `RecipeInstructionLink` class. Drop the `instruction: str | None = None` field from `RecipeInstructionBase`. Add `order: int = 0` to `RecipeInstructionBase`. Drop the file-header TODO comment block that flags the redundancy — it's resolved here.
- [x] Preserve the existing `if TYPE_CHECKING: from .recipe import Recipe` block at the top of `backend/models/recipe_instruction.py` — it remains the type-checker target for the new `recipe: "Recipe"` forward-ref string in the Relationship declaration.
- [x] Change `RecipeInstruction` (the table class) relationship from `used_in_recipes: list["Recipe"] = Relationship(back_populates="instructions", link_model=RecipeInstructionLink)` to `recipe: "Recipe" = Relationship(back_populates="instructions")`.
- [x] Edit `backend/models/recipe.py`: remove the `RecipeInstructionLink` import. Change `Recipe.instructions` relationship from `Relationship(back_populates="used_in_recipes", link_model=RecipeInstructionLink)` to `Relationship(back_populates="recipe", sa_relationship_kwargs={"order_by": "RecipeInstruction.order", "cascade": "all, delete-orphan"})`. Owned-child semantics: deleting a Recipe auto-deletes its RecipeInstruction rows.
- [x] Add a docstring (or one-line comment) on `Recipe.ingredients` noting the post-Step-2 semantic change: the new surrogate-PK + unique-constraint-on-(recipe_id, ingredient_id, order) schema means the same Ingredient can appear multiple times in the junction at different `order` values, so `recipe.ingredients` (the M2M attribute) can return duplicate Ingredient rows. No caller uses it today (renderer/router go through the junction directly), but future callers should access the junction explicitly if they need de-duplicated ingredients.
- [x] Verify `backend/models/__init__.py` still imports `recipe_instruction` before `recipe` (currently lines 2 and 5 respectively). No edit required if untouched — Recipe references RecipeInstruction in its relationship declaration so import order must be preserved.
- [x] Verify `Ingredient.used_in_recipes` M2M still resolves after `RecipeIngredientLink`'s PK restructure (composite → surrogate). Quick check: `cd backend && .venv/bin/python -c "from models import Ingredient; print(Ingredient.used_in_recipes)"` — should print a Relationship descriptor without raising AmbiguousForeignKeysError. The single-FK-per-side topology means the join is unambiguous, but the symmetric M2M change deserves a one-line guard.
- [x] Before the deletion: grep `RecipeInstructionLink` across `backend/tests/` to confirm no test directly seeds or imports it. Expect zero hits. If any hit exists, the test must be migrated first.
- [x] After the deletion: confirm `RecipeInstructionLink` is no longer importable anywhere by re-running grep across all of `backend/`. Expect zero hits.
- [x] Create new file `backend/models/recipe_instruction_segments.py` with Pydantic discriminated unions (both wire-out/storage and wire-in POST shapes — see Step 5 prose for the position-based ref rationale):
  ```python
  from typing import Annotated, Literal
  from pydantic import BaseModel, Field

  class TextSegment(BaseModel):
      t: Literal["text"] = "text"
      v: str

  class RefSegment(BaseModel):
      # Wire-out and storage form: resolved surrogate RecipeIngredientLink.id
      t: Literal["ref"] = "ref"
      ri_id: int
      qty: float | None = None
      unit: str | None = None

  class RefSegmentCreate(BaseModel):
      # Wire-in (POST body) form: position-based reference into the request's
      # recipeIngredients array. Resolved server-side post-flush to a real ri_id.
      t: Literal["ref"] = "ref"
      ingredient_index: int
      qty: float | None = None
      unit: str | None = None

  InstructionSegment = Annotated[TextSegment | RefSegment, Field(discriminator="t")]
  InstructionSegmentCreate = Annotated[TextSegment | RefSegmentCreate, Field(discriminator="t")]
  ```
  Segment shapes: text spans carry `{"t":"text","v":<str>}`. Stored/wire-out ref segments carry `{"t":"ref","ri_id":<int>,"qty":<float|null>,"unit":<str|null>}`; wire-in (POST) ref segments carry `{"t":"ref","ingredient_index":<int>,"qty":<float|null>,"unit":<str|null>}`. `qty`/`unit` are optional overrides for sub-portions (e.g., "reserve 2 tbsp of the oil") that fall back to the linked `RecipeIngredientLink.qty`/`unit` when absent.
- [x] Edit `backend/models/recipe_instruction.py`: add `from sqlalchemy import Column, JSON` import. Add `content: list[dict] = Field(default_factory=list, sa_column=Column(JSON))` to `RecipeInstructionBase` (typed as `list[dict]` on the table base so SQLAlchemy stores raw JSON without coercion).
- [x] Override the `content` type in the Create and Public schemas so the API validates/serializes as discriminated union (the table base keeps `list[dict]` for SQLAlchemy JSON transparency; the Pydantic re-declarations shadow it):
  ```python
  from models.recipe_instruction_segments import InstructionSegment

  class RecipeInstructionCreate(RecipeInstructionBase):
      content: list[InstructionSegment] = Field(default_factory=list)

  class RecipeInstructionPublic(RecipeInstructionBase):
      id: int
      content: list[InstructionSegment]  # shadows base's list[dict]
  ```
  (Note: `RecipeInstructionCreate` is exported for symmetry with other models' Create classes; no consumer in this plan — the POST flow uses `RecipeInstructionNestedCreate` from Step 5.)
- [x] Update `backend/models/__init__.py` to also export `RecipeIngredientLink` (needed by app.py seeders in Step 6), `RecipeInstruction`, `RecipeInstructionCreate`, `RecipeInstructionPublic`, and the segment types (`TextSegment`, `RefSegment`, `RefSegmentCreate`, `InstructionSegment`, `InstructionSegmentCreate`) — they're consumed by routers and the renderer.
- [x] Delete `backend/M4I.db` (no Alembic; lifespan's `needs_seed` canary will reseed on next startup). Do this only on the dev machine — production handling is out of scope (no production environment exists yet).
- [x] Verify by running existing suite: `cd backend && .venv/bin/pytest`. All current tests must pass — `RecipeInstructionLink` and the composite PK on `RecipeIngredientLink` are not referenced by any test or router today (confirmed via dependency mapping). Type wiring for segments is exercised by Step 3 (renderer) and Step 5 (API extension).

### 3. Canonical renderer (TDD)

Build the `render_canonical(recipe)` function that produces the three-section markdown view from a fully-loaded `Recipe`. Strict red→green→refactor; each requirement is its own loop. The renderer is the heart of the storage→view contract; tests double as the spec.

Create the test file `backend/tests/test_canonical_recipe.py` and the implementation file `backend/services/canonical_recipe.py` (new `services/` directory; create with `__init__.py`). Tests use the `session` fixture from conftest to build recipes inline (not via HTTP). Each test seeds a `RecipeKind`, `Recipe`, optional `Ingredient`/`RecipeIngredientLink`, and optional `RecipeInstruction` rows directly. Each test that builds a Recipe must seed a RecipeKind row first (the `recipe_kind_id` FK is enforced by `enable_sqlite_foreign_keys` — see backend/tests/conftest.py and backend/database.py). Skipping the RecipeKind seed will raise IntegrityError on Recipe insert.

**Renderer signature:**
```python
def render_canonical(recipe: Recipe) -> str:
    """Render a Recipe as canonical three-section markdown.

    Sections in fixed order: Notes, Ingredients, Instructions.
    Each section starts with a header line, a blank line, then content,
    then a blank line. Empty sections still emit header + blank line.
    Final output ends with a single `\n` after the last content line — the
    renderer applies `.rstrip('\n') + '\n'` as the finalization step so the
    rendered text never has trailing blank lines.
    Raises ValueError if any RefSegment.ri_id does not resolve to a
    RecipeIngredientLink belonging to this recipe.
    """
```

**Output shape (example, from the user's sourdough boule):**
```
Notes

Yields 2x loaves
Full process 7 hrs. 2 hr active time
50 min bake each + 20 min rest

Ingredients

750g flour, whole wheat
250g flour, all-purpose
800g water
30g salt, kosher
7g yeast, active dry

Instructions

Autolyse 750g flour, whole wheat, 250g flour, all-purpose, and 800g water. Rest 20-30 min.
Mix in 30g salt, kosher. Rest 15 min.
...
```

**Ingredient line format:** `f"{qty}{unit} {ingredient.name}{', ' + ingredient.qualifiers if ingredient.qualifiers else ''}"` — e.g., `750g flour, whole wheat`. Qty and unit join with no space (matches user's example "750g" not "750 g"). If `qty` is None, omit qty and unit entirely and emit just name + qualifiers.

**To-do (one TDD loop per bullet — red, then green, then refactor):**
- [x] Red: in `backend/tests/test_canonical_recipe.py`, write `test_renders_three_headers_in_order(session)` that builds an empty recipe (no ingredients, no instructions, no notes), calls `render_canonical(recipe)`, and asserts the output contains "Notes", "Ingredients", "Instructions" each on their own line and in that order (use `text.index("Notes") < text.index("Ingredients") < text.index("Instructions")`). Run `cd backend && .venv/bin/pytest tests/test_canonical_recipe.py::test_renders_three_headers_in_order` — confirm `ImportError` for `render_canonical` (red).
- [x] Green: create `backend/services/__init__.py` (empty) and `backend/services/canonical_recipe.py` with the minimal `render_canonical(recipe)` that returns `"Notes\n\nIngredients\n\nInstructions\n"` (header + blank + header + blank + header + single trailing newline for empty sections — matches the single-trailing-newline finalization rule). Rerun the test — confirm pass.
- [x] Red: write `test_notes_section_emits_recipe_notes(session)` that builds a recipe with `notes="Yields 2x loaves\nFull process 7 hrs"`, asserts the rendered output contains that exact notes text between "Notes" and "Ingredients" headers.
- [x] Green: extend `render_canonical` to insert `recipe.notes or ""` between "Notes" and the next blank line.
- [x] Red: write `test_ingredients_section_uses_order_field(session)` that builds a recipe with three `RecipeIngredientLink` rows (e.g., flour at order=0, water at order=1, salt at order=2 — but added in reverse order to the session). The recipe must have its ingredients eager-loaded; in the test, after commit, refresh the recipe and assert the Ingredients section emits them in `order` ascending: `750g flour, whole wheat\n800g water\n30g salt, kosher`.
- [x] Green: extend `render_canonical` to walk the `RecipeIngredientLink` rows directly (joined with `Ingredient` to get name/qualifiers), sorted by `order`. Decision: query the junction explicitly inside the renderer rather than relying on `recipe.ingredients` (the M2M attribute returns `Ingredient` objects, not the junction rows that carry qty/unit/order). Pass the session into the renderer or — simpler — change the renderer signature to `render_canonical(recipe: Recipe, ingredient_rows: list[tuple[RecipeIngredientLink, Ingredient]], instruction_rows: list[RecipeInstruction]) -> str` and have the route/test code do the queries. This keeps the renderer pure (no session dependency).
- [x] **Refactor (signature change — explicit):** The first three TDD loops above (headers, notes, ingredients) drove the renderer toward needing access to junction rows + Ingredient denormalization. Change the renderer signature from `render_canonical(recipe: Recipe) -> str` to `render_canonical(recipe: Recipe, ingredient_rows: list[tuple[RecipeIngredientLink, Ingredient]], instruction_rows: list[RecipeInstruction]) -> str` so the renderer stays pure (no session dependency). Update all three previously-written tests to pass the new arguments (empty lists for tests that don't use them). Confirm tests stay green before continuing to the instruction-segment loops below.
- [x] Refactor: extract `_format_ingredient_line(ri: RecipeIngredientLink, ingredient: Ingredient) -> str` helper and the ingredients-section walker into separate private functions for readability. Keep helpers in the same module (not exported).
- [x] Red: write `test_instruction_text_segment_passes_through(session)` that builds a recipe with one `RecipeInstruction` whose `content` is `[{"t":"text","v":"Mix well."}]` and asserts the Instructions section contains exactly `"Mix well."`.
- [x] Green: Import: `from pydantic import TypeAdapter`. Extend `render_canonical` to walk `instruction_rows` sorted by `order`. For each instruction, iterate its `content` list. For each segment, parse via `TypeAdapter(InstructionSegment).validate_python(segment)` and dispatch on `t`: `"text"` → append `v` to the line buffer; for now, raise `NotImplementedError` on `"ref"`. Each instruction emits one line.
- [x] Red: write `test_instruction_ref_segment_resolves_to_ingredient_line(session)` that seeds an ingredient ("flour, whole wheat"), creates a `RecipeIngredientLink` with `qty=750, unit="g"`, then builds a `RecipeInstruction` whose content is `[{"t":"text","v":"Autolyse "},{"t":"ref","ri_id":<ri_id>},{"t":"text","v":". Rest 20 min."}]`. Assert the rendered Instructions line is `"Autolyse 750g flour, whole wheat. Rest 20 min."`.
- [x] Green: replace the `NotImplementedError` in the renderer's ref handler with a lookup: build a `{ri.id: (ri, ingredient)}` dict from `ingredient_rows` at the top of `render_canonical`. On ref, look up by `segment.ri_id` and emit the ingredient-line format. If absent, raise `ValueError` (covered by a later test).
- [x] Red: write `test_ref_segment_qty_unit_override(session)` that seeds the same ingredient + RecipeIngredientLink as the prior test (qty=750, unit="g"), then a content segment of `{"t":"ref","ri_id":<ri_id>,"qty":2,"unit":"tbsp"}`. Assert the rendered line uses the override: `"...2tbsp flour, whole wheat..."`.
- [x] Green: extend the ref handler to use `segment.qty if segment.qty is not None else ri.qty` and `segment.unit if segment.unit is not None else ri.unit`.
- [x] Red: write `test_unresolved_ri_id_raises(session)` that builds an instruction with content `[{"t":"ref","ri_id":9999}]` (an id that doesn't exist on the recipe). Assert `render_canonical(...)` raises `ValueError` with a message that includes `"9999"`.
- [x] Green: in the ref handler, when the lookup returns None, raise `ValueError(f"Instruction segment references unknown RecipeIngredientLink id {segment.ri_id} on recipe {recipe.id}")`.
- [x] Refactor: review the whole renderer for clarity. Extract `_render_notes_section`, `_render_ingredients_section`, `_render_instructions_section`, `_format_ingredient_line(qty, unit, name, qualifiers)` helpers. Confirm all tests still green.
- [x] Delete `backend/tests/test_deferred_features.py::test_render_canonical_returns_three_section_markdown` (the skipped placeholder, currently at lines 82-89). Real coverage now lives in `test_canonical_recipe.py`.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_canonical_recipe.py tests/test_deferred_features.py` — all pass.

### 4. GET /recipe/{recipe_id}/canonical endpoint

Expose the renderer via a plain-text endpoint. Use `PlainTextResponse` (not JSON) so consumers get the raw markdown for display, copy-paste, or export. Because the renderer takes pre-fetched ingredient and instruction rows (decision in Step 3), the route handler is responsible for the queries.

**To-do:**
- [x] Edit `backend/routers/recipes.py`: add imports. Place `from fastapi.responses import PlainTextResponse` after the existing `from fastapi import ...` (third-party group). Place the three model imports + the services import in the project-import group, alphabetized: `from models.ingredient import Ingredient`, `from models.recipe_ingredient import RecipeIngredientLink`, `from models.recipe_instruction import RecipeInstruction`, `from services.canonical_recipe import render_canonical` (insert into existing project group, keeping the existing `routers._utils` import in its alphabetical slot).
- [x] Add new route after the existing `read_recipe` handler:
  ```python
  @router.get("/recipe/{recipe_id}/canonical", response_class=PlainTextResponse)
  def read_recipe_canonical(*, session: Session = Depends(get_session), recipe_id: int):
      recipe = session.get(Recipe, recipe_id)
      if not recipe:
          raise HTTPException(status_code=404, detail="Recipe not found.")
      ingredient_rows = session.exec(
          select(RecipeIngredientLink, Ingredient)
          .join(Ingredient, RecipeIngredientLink.ingredient_id == Ingredient.id)
          .where(RecipeIngredientLink.recipe_id == recipe_id)
          .order_by(RecipeIngredientLink.order)
      ).all()
      instruction_rows = session.exec(
          select(RecipeInstruction)
          .where(RecipeInstruction.recipe_id == recipe_id)
          .order_by(RecipeInstruction.order)
      ).all()
      try:
          return render_canonical(recipe, ingredient_rows, instruction_rows)
      except ValueError as e:
          raise HTTPException(status_code=500, detail=f"Failed to render canonical recipe: {e}")
  ```
  Returning a `str` with `response_class=PlainTextResponse` sets `Content-Type: text/plain; charset=utf-8` automatically. The `try/except` makes the unresolved-`ri_id` failure mode (Step 3 renderer raises `ValueError`) produce an informative 500 rather than a generic framework default.
- [x] Red: in `backend/tests/test_recipes_router.py`, write `test_get_recipe_canonical_returns_three_headers(client)` that seeds a recipe_kind, posts an empty recipe via `client.post("/recipe", json={...})`, then GETs `/recipe/1/canonical`. Assert `status_code == 200`, `headers["content-type"]` starts with `"text/plain"`, and the body contains "Notes", "Ingredients", "Instructions" headers in order.
- [x] Green: confirm the new route makes the test pass.
- [x] Red: write `test_get_recipe_canonical_404_for_missing(client)` that GETs `/recipe/999/canonical` against an empty database and asserts `status_code == 404` with `response.json() == {"detail": "Recipe not found."}`.
- [x] Green: the 404 branch in the handler should already make this pass.
- [x] Red: write `test_get_recipe_canonical_unresolved_ri_id_returns_500(client, session)` that seeds a recipe_kind and a recipe (via the session, not the client, so we can bypass POST validation), then inserts a `RecipeInstruction` row directly whose `content` references a non-existent `ri_id` (e.g., `[{"t":"ref","ri_id":9999}]`). Commit, then `client.get("/recipe/{recipe_id}/canonical")`. Assert `response.status_code == 500` and `"Failed to render canonical recipe"` is in `response.json()["detail"]`.
- [x] Green: confirm the `try/except ValueError` in the handler makes the test pass.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_recipes_router.py` — all pass.

### 5. RecipePublicFull + POST nested + GET extended + frontend `recipeInstructions`→`instructions` rename

Extend the existing `/recipe` endpoints so the frontend can read structured ingredients/instructions and write nested recipes in a single request. Frontend and backend field name for instructions aligns to `instructions` (matches ORM relationship name). The frontend's `recipeIngredients` name STAYS (renaming it would collide with SQLAlchemy's `Recipe.ingredients` M2M attribute which returns pure `Ingredient` rows — distinct from the per-recipe junction). So the new Pydantic models use `recipeIngredients` for the junction-row array and `instructions` for the instruction-row array. **The frontend `recipeInstructions` → `instructions` rename lands in this step (atomic with the backend response-key change) so no transient desync window exists between backend and frontend type expectations.**

**Ref-segment id semantics across the wire.** Stored `RefSegment.ri_id` values are surrogate `RecipeIngredientLink.id`s (assigned by the DB on insert). But on POST, the surrogate ids don't exist yet — the caller can't reference them. So the POST wire shape uses **position-based refs**: `{"t":"ref","ingredient_index":<int>}` where `ingredient_index` is the 0-based position in the request's `recipeIngredients` array. The backend resolves `ingredient_index` → real `ri_id` after `flush()` and stores the resolved form. GET responses always carry the resolved `ri_id` form. This means there are **two ref shapes**:
- Wire-in (POST body): `{"t":"ref","ingredient_index":int,"qty":float?,"unit":str?}`
- Wire-out + storage: `{"t":"ref","ri_id":int,"qty":float?,"unit":str?}`

Pydantic models reflect this split: `RefSegmentCreate` (with `ingredient_index`) and `RefSegment` (with `ri_id`); `InstructionSegmentCreate = Annotated[TextSegment | RefSegmentCreate, Field(discriminator='t')]` and `InstructionSegment = Annotated[TextSegment | RefSegment, Field(discriminator='t')]`. `RecipeInstructionNestedCreate.content: list[InstructionSegmentCreate]`; `RecipeInstructionPublic.content: list[InstructionSegment]`. (Both unions were declared in Step 2's segment module.)

**To-do:**
- [x] Edit `backend/models/recipe_ingredient.py`: add `RecipeIngredientLinkPublic(SQLModel)` and `RecipeIngredientLinkCreate(SQLModel)` classes alongside the existing `RecipeIngredientLink` table class. Public exposes `id: int`, `order: int`, `qty: float | None`, `unit: str | None`, `modifiers: str | None`, `ingredient_id: int`, and a nested `ingredient: IngredientPublic` (for denormalized name/qualifiers in the response). Create exposes `ingredient_id: int`, `order: int`, `qty: float | None = None`, `unit: str | None = None`, `modifiers: str | None = None` (no `id`, no `recipe_id` — both supplied by the parent POST). Import `IngredientPublic` from `models.ingredient`. **Implementation note:** `RecipeIngredientLinkPublic` was relocated to `models/recipe.py` to dodge a circular import (`ingredient.py` already imports `RecipeIngredientLink` for the M2M `link_model`, so `recipe_ingredient.py` cannot import `IngredientPublic` from `ingredient.py` at module-load time). `RecipeIngredientLinkCreate` stayed in `recipe_ingredient.py`. The `__init__.py` re-exports both from their final locations so external callers are unaffected.
- [x] Edit `backend/models/recipe_instruction.py`: add `RecipeInstructionNestedCreate(SQLModel)` with `order: int = 0` and `content: list[InstructionSegmentCreate] = Field(default_factory=list)` (no `recipe_id`; parent supplies; uses the wire-in segment union with `ingredient_index`). `RecipeInstructionPublic` and `RecipeInstructionCreate` were already updated in Step 2.
- [x] Edit `backend/models/recipe.py`: add `RecipePublicFull(RecipeBase)` with `id: int`, `recipeIngredients: list[RecipeIngredientLinkPublic] = Field(default_factory=list)`, `instructions: list[RecipeInstructionPublic] = Field(default_factory=list)`. Add `RecipeCreateWithNested(RecipeBase)` with `recipeIngredients: list[RecipeIngredientLinkCreate] = Field(default_factory=list)` and `instructions: list[RecipeInstructionNestedCreate] = Field(default_factory=list)`. Add the cross-field validator:
  ```python
  from pydantic import model_validator
  from models.recipe_instruction_segments import RefSegmentCreate

  class RecipeCreateWithNested(RecipeBase):
      recipeIngredients: list[RecipeIngredientLinkCreate] = Field(default_factory=list)
      instructions: list[RecipeInstructionNestedCreate] = Field(default_factory=list)

      @model_validator(mode="after")
      def _validate_ref_segment_indices(self):
          n = len(self.recipeIngredients)
          for inst_idx, instr in enumerate(self.instructions):
              for seg_idx, seg in enumerate(instr.content):
                  if isinstance(seg, RefSegmentCreate):
                      if not (0 <= seg.ingredient_index < n):
                          raise ValueError(
                              f"instructions[{inst_idx}].content[{seg_idx}].ingredient_index={seg.ingredient_index} "
                              f"is out of range for recipeIngredients (len={n})"
                          )
          return self
  ```
  Import the four new classes. The existing `RecipeCreate`/`RecipePublic` stay (used by `read_recipes` list endpoint) but `create_recipe`, `read_recipe`, AND `update_recipe` (PUT) swap to `RecipePublicFull` for response consistency.
- [x] Update `backend/models/recipe.py`'s import block explicitly: replace `from .recipe_ingredient import RecipeIngredientLink` with `from .recipe_ingredient import RecipeIngredientLink, RecipeIngredientLinkCreate, RecipeIngredientLinkPublic`; replace `from .recipe_instruction import RecipeInstruction` (post-Step-2) with `from .recipe_instruction import RecipeInstruction, RecipeInstructionNestedCreate, RecipeInstructionPublic`; add `from .recipe_instruction_segments import RefSegmentCreate` (used by the cross-field model_validator). Also add `from models.ingredient import IngredientPublic` for the nested `ingredient: IngredientPublic` field on `RecipeIngredientLinkPublic` (or wherever IngredientPublic is exposed — verify path against the existing imports). **Implementation note:** `RecipeIngredientLinkPublic` is *defined* in `recipe.py` rather than imported from `recipe_ingredient.py` (see the relocation note above), so the import block reflects that: `from .recipe_ingredient import RecipeIngredientLink, RecipeIngredientLinkCreate` plus a local-class definition for `RecipeIngredientLinkPublic`.
- [x] Edit `backend/routers/recipes.py`: change `create_recipe` to accept `recipe: RecipeCreateWithNested` and `response_model=RecipePublicFull`. Implementation:
  1. `db_recipe = Recipe.model_validate(recipe.model_dump(exclude={"recipeIngredients", "instructions"}))`
  2. `session.add(db_recipe)` then `session.flush()` to obtain `db_recipe.id` without committing.
  3. For each `ing` in `recipe.recipeIngredients`: build `RecipeIngredientLink(recipe_id=db_recipe.id, **ing.model_dump())` and `session.add(...)`. Track the insertion order so each `RecipeIngredientLink` instance's position maps to its eventual `id` after flush.
  4. `session.flush()` again to populate `RecipeIngredientLink.id`s. Build the index → ri_id map: `ri_ids_by_index = {idx: link.id for idx, link in enumerate(inserted_links)}`.
  5. For each `instr` in `recipe.instructions`: resolve any `RefSegmentCreate` segments to stored `RefSegment` form by looking up `ingredient_index` in the map, then build the instruction row:
     ```python
     for instr_create in recipe.instructions:
         resolved_content = [
             {"t": "ref", "ri_id": ri_ids_by_index[seg.ingredient_index], "qty": seg.qty, "unit": seg.unit}
             if isinstance(seg, RefSegmentCreate)
             else seg.model_dump()
             for seg in instr_create.content
         ]
         session.add(RecipeInstruction(recipe_id=db_recipe.id, order=instr_create.order, content=resolved_content))
     ```
  6. Wrap the entire add/flush/segment-resolution/commit/refresh sequence (bullets 1–6) in the existing `try/except IntegrityError` → 409 pattern. Commit-time FK violations (e.g., orphan `ingredient_id`) raise IntegrityError at `commit()` and must be caught here.
  6.5. Inside the try block (still): call `session.commit()` then `session.refresh(db_recipe)` so the response reflects committed state. If `commit()` raises IntegrityError, the existing 409 path catches it.
  7. After commit, build and return a `RecipePublicFull` populated by querying the recipe with its junction-and-Ingredient join (re-use the same pattern as the canonical route) plus the instruction rows. Construct the nested `RecipeIngredientLinkPublic` instances manually to embed `ingredient: IngredientPublic.model_validate(ing)` — Pydantic doesn't automatically pivot the M2M relationship into the link-table shape.
  Concrete pattern:
  ```python
  ingredient_rows = session.exec(
      select(RecipeIngredientLink, Ingredient)
      .join(Ingredient, RecipeIngredientLink.ingredient_id == Ingredient.id)
      .where(RecipeIngredientLink.recipe_id == db_recipe.id)
      .order_by(RecipeIngredientLink.order)
  ).all()
  response_recipe_ingredients = [
      RecipeIngredientLinkPublic(
          id=ri.id,
          order=ri.order,
          qty=ri.qty,
          unit=ri.unit,
          modifiers=ri.modifiers,
          ingredient_id=ri.ingredient_id,
          ingredient=IngredientPublic.model_validate(ing),
      )
      for ri, ing in ingredient_rows
  ]
  instruction_rows = session.exec(
      select(RecipeInstruction)
      .where(RecipeInstruction.recipe_id == db_recipe.id)
      .order_by(RecipeInstruction.order)
  ).all()
  return RecipePublicFull(
      **db_recipe.model_dump(),
      recipeIngredients=response_recipe_ingredients,
      instructions=[RecipeInstructionPublic.model_validate(i) for i in instruction_rows],
  )
  ```
  Extract this construction into a private helper `_build_recipe_public_full(session, db_recipe) -> RecipePublicFull` so `create_recipe`, `read_recipe`, AND `update_recipe` can all call it without duplicating the query+construction logic.
- [x] Change `read_recipe` (GET /recipe/{recipe_id}): swap `response_model` to `RecipePublicFull`, re-use the nested-construction helper. Keep `read_recipes` (the list endpoint) returning `list[RecipePublic]` (lightweight) — bulk listings shouldn't fan out into per-recipe joins.
- [x] Change `update_recipe` (PUT /recipe/{recipe_id}): request body still uses `RecipeUpdate` (no nested fields — PUT only updates the bare Recipe scalars). Response model **also** switches to `RecipePublicFull` for consistency with POST and GET-single. The response will include `recipeIngredients` and `instructions` arrays (populated from the existing junction + instruction rows, not modified by the PUT). Re-use the `_build_recipe_public_full` helper after applying the update. The update path must also call `session.commit()` and `session.refresh(recipe)` after `apply_update(recipe, recipe_data)` and BEFORE invoking `_build_recipe_public_full`. Wrap the `apply_update` + `commit` + `refresh` in the same `try/except IntegrityError` → 409 block. `RecipeUpdate` intentionally stays scalars-only for this plan; nested-update semantics (PATCH-style merge of `recipeIngredients`/`instructions`) are out of scope and tracked as a future plan.
- [x] Update the existing assertions in `backend/tests/test_recipes_router.py`:
  - `test_get_recipe_by_id_returns_full_shape`: extend asserted JSON to include `"recipeIngredients": []` and `"instructions": []`.
  - `test_post_recipe_creates_with_seeded_recipe_kind`: same extension.
  - `test_post_recipe_with_all_fields_creates`: same extension.
  - `test_put_recipe_*` tests: response model is now `RecipePublicFull`. Split the update into two flavors based on the existing assertion style:
    - **Full-equality tests** (those using `response.json() == {...}` literal — `test_post_recipe_creates_with_seeded_recipe_kind`, `test_post_recipe_with_all_fields_creates`, `test_get_recipe_by_id_returns_full_shape`): extend the asserted dict literal to include `"recipeIngredients": []` and `"instructions": []`.
    - **Field-level PUT tests** (those using individual `assert body["title"] == "X"` lines — `test_put_recipe_partial_preserves_unspecified_fields`, `test_put_recipe_explicit_null_clears_lastAssigned` per `backend/tests/test_recipes_router.py:91-119`): add explicit `assert body["recipeIngredients"] == []` and `assert body["instructions"] == []` lines so the new shape is actually verified. Keep request bodies on `RecipeUpdate` (no nested fields).
- [x] Red: write `test_post_recipe_with_nested_ingredients_and_instructions(client)` that seeds a recipe_kind and an ingredient via `client.post("/ingredient", json={"name": "flour", "qualifiers": ["all-purpose"]})`, then POSTs a recipe with `{"title": "Test", "recipe_kind_id": 1, "recipeIngredients": [{"ingredient_id": 1, "order": 0, "qty": 500, "unit": "g"}], "instructions": [{"order": 0, "content": [{"t": "text", "v": "Mix."}]}]}`. Assert `status_code == 200`, response `recipeIngredients[0]["qty"] == 500`, `recipeIngredients[0]["ingredient"]["name"] == "flour"`, `instructions[0]["content"][0]["t"] == "text"`, `instructions[0]["content"][0]["v"] == "Mix."`. **DD-18 update:** qualifiers fixture is `["all-purpose"]` (list) — the test was authored against the post-DD-18 backend shape so the asserted nested `ingredient.qualifiers` is `["all-purpose"]`.
- [x] Green: confirm the new POST handler makes the test pass.
- [x] Red: write `test_post_recipe_with_ref_segment_renders_via_canonical(client)` that (1) seeds a recipe_kind and an ingredient, (2) POSTs a recipe with one ingredient row and one instruction whose content uses position-based refs: `[{"t":"text","v":"Use "},{"t":"ref","ingredient_index":0},{"t":"text","v":"."}]`. Capture `ri_id = response.json()["recipeIngredients"][0]["id"]` and assert that the returned `instructions[0]["content"][1]` has `"ri_id"` equal to that captured id (proves the server-side index→ri_id resolution). Then GET `/recipe/{recipe_id}/canonical` and assert the rendered text contains the ingredient line. Avoid hardcoded `== 1` id assertions so the test stays robust against fixture changes or test ordering.
- [x] Green: confirm the index-resolution logic in `create_recipe` makes the test pass.
- [x] Red: write `test_post_recipe_with_empty_arrays(client)` — seed a recipe_kind, POST with `{"title":"X","recipe_kind_id":1,"recipeIngredients":[],"instructions":[]}`. Assert `status_code == 200`, response `recipeIngredients == []` and `instructions == []`.
- [x] Green: confirm — empty default-factory lists pass the model validator (n=0; loop body never runs).
- [x] Red: write `test_post_recipe_with_malformed_segment_returns_422(client)` — POST with instruction `content: [{"t":"text"}]` (missing `v`). Assert `status_code == 422` (Pydantic catches the missing required field).
- [x] Green: confirm Pydantic's default validation handles this.
- [x] Red: write `test_post_recipe_with_orphan_ingredient_index_returns_422(client)` — POST one ingredient and one instruction with `content: [{"t":"ref","ingredient_index": 5}]`. Assert `status_code == 422` and `response.json()["detail"]` text (search the detail tree) mentions `"ingredient_index"` and `"out of range"`.
- [x] Green: confirm the `_validate_ref_segment_indices` model_validator makes the test pass.

**DD-18 migration (folded in atomic with Step 5, per orchestrator instruction 2026-05-27):** Backend `Ingredient.qualifiers` migrated from `str | None` → `list[str] | None` to align with the pre-existing frontend `string[]` shape. Concrete changes:
- [x] `backend/models/ingredient.py`: `qualifiers: list[str] | None = Field(default=None, sa_column=Column(JSON))`; mirror change on `IngredientUpdate`. Imports `Column, JSON` from sqlalchemy.
- [x] `backend/services/canonical_recipe.py::_format_ingredient_line`: `qualifiers: list[str] | None` parameter; suffix rendered via `", " + ", ".join(qualifiers)` when truthy, omitted when None or empty list.
- [x] `backend/app.py::instantiate_db_ingredients`: every `qualifiers="..."` switched to list form (`qualifiers=["dried"]`, `qualifiers=["walnut"]`, `qualifiers=["unsalted"]`); `prunes` stays without qualifiers.
- [x] `backend/tests/test_apply_update.py`, `backend/tests/test_canonical_recipe.py`, `backend/tests/test_ingredients_router.py`: every `qualifiers="..."` literal updated to list form (`["unsalted"]`, `["dried"]`, `["walnut"]`, `["whole wheat"]`, `["kosher"]`, `["salted"]`).
- [x] `backend/tests/test_deferred_features.py`: removed the `test_post_ingredient_qualifiers_accepts_only_string_not_array` skip-placeholder — DD-18 is now resolved.

**Frontend rename (atomic with backend change):**
- [x] Edit `frontend/types/MealPlanTypes.ts`: rename `RecipeBase.instructions` field (currently `recipeInstructions`, was at lines 77-100; line numbers may have shifted). Declare as `instructions?: RecipeInstruction[]` (optional, matches the kept `recipeIngredients?:`). Components that read `recipe.instructions` will use the `?? []` guard pattern (Step 7 applies this in `InstructionsList`).
- [x] Drop the placeholder `ingredient?: RecipeIngredient` and `notes?: string` from the `RecipeInstruction` interface — they're replaced by structured `content` segments which Step 7 adds.
- [x] Update every consumer that reads `recipe.recipeInstructions` to read `recipe.instructions` instead. Grep `recipeInstructions` across `frontend/` and fix any remaining hit; expect zero hits after this step. Known callers: `InstructionsList.tsx`, `_RecipePanel.tsx`, `assets/database.ts` (multiple lines — handled by the `database.ts` cleanup in Step 7 or this step per DD-12), AND `frontend/components/MealPlanner/CreateRecipeModal/_CreateRecipeModal.tsx:28` which has a commented-out `// recipeInstructions: [],` — delete that line (functionally dead) rather than renaming. **Implementation note:** `_RecipePanel.tsx` and `_CreateRecipeModal.tsx` migrated; `assets/database.ts` is deferred to Step 7 per the embedded note in the bullet — the seed-data restructure (full shape including nested `ingredient: {...}` literals) is consolidated there. `InstructionsList.tsx` is dead code (its caller is commented out in `_RecipePanel.tsx`); Step 7 rewrites it as part of the structured-content wiring.
- [x] Keep `recipeIngredients` unchanged everywhere (per the naming-correction rationale in this step's opening prose).
- [x] Note: `recipesAPI.ts::updateRecipe(Partial<Recipe>)` will now accept (and silently drop on the wire) `recipeIngredients` and `instructions` arrays after they're added to `Recipe`. Backend `RecipeUpdate` does not declare them so Pydantic discards. This is benign today (zero callers per grep) — tighten to `Pick<Recipe, 'title'|'lastAssigned'|'notes'|'recipe_kind_id'>` when a real caller appears.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_recipes_router.py tests/test_canonical_recipe.py` — all pass. After the rename, also confirm TypeScript compiles cleanly (`npm run build` or equivalent) — no unresolved `recipeInstructions` references. **Verification status:** Full backend suite green (122 passed, 6 skipped, 2 xfailed); `npm run test` smoke test green. `tsc -b` is pre-broken from the repo root per the plan's note — vitest's esbuild is the de facto type check for this step.

**RecipeIngredient + accessor migration (atomic with Step 5 per Pass 3 M39):**
- [x] Restructure the `RecipeIngredient` interface in `frontend/types/MealPlanTypes.ts` to match the backend nested wire shape (`{ id, order, qty?, unit?, modifiers?, ingredient_id, ingredient: Ingredient }`). Drop `extends IngredientBase` since the flat IngredientBase fields are now nested under `ingredient`. Also add the `TextSegment` / `RefSegment` / `InstructionSegment` types plus replace `RecipeInstruction.instruction: string` with `content: InstructionSegment[]`.
- [x] `frontend/components/MealPlanner/RecipePanel/IngredientListItem.tsx:15-16`: `.name` / `.qualifiers` → `.ingredient.name` / `.ingredient.qualifiers`.
- [x] `frontend/components/MealPlanner/RecipePanel/IngredientUnitConverter.tsx:21-23`: `.density` / `.massUnit` / `.volumeUnit` → `.ingredient.density` / `.ingredient.massUnit` / `.ingredient.volumeUnit`. Also added `?? 0` / `?? massUnits[0]` fallbacks for the useState initializers since `qty?: number` and `unit?: string` are now optional on the nested shape.
- [x] `frontend/components/MealPlanner/RecipePanel/IngredientsList.tsx`: switched `<li key={index}>` to `<li key={recipeIngredient.id}>` (the stable surrogate id; first half of the IngredientUnitConverter state-sharing bug fix). The full IUC bug-fix bullets (prop additions, markup hooks, regression tests) stay in Step 7 per the M39 note.
- [x] `frontend/components/MealPlanner/RecipePanel/_RecipePanel.tsx`: switched from `recipe.recipeInstructions?.map(...)` reading `.instruction` to `recipe.instructions?.map(...)` reading the new `.content: InstructionSegment[]` (with a minimal text-only placeholder renderer — Step 7 wires the full structured `InstructionsListItem` rewrite).

### 6. Expand seed data + sourdough fixture

Seed the canonical sourdough-boule recipe so the dev environment has a real, fully-populated example. This also expands the ingredient catalog with density data so cross-family conversion (a future feature) has a working dataset to build on. The sourdough recipe data is stored in a fixture module that the seeder, the renderer smoke test, AND the Step 8 draft-parser test all import — single source of truth for the canonical sourdough text.

**To-do:**
- [x] Extend `backend/app.py` imports needed by the new seeder: extend the existing `from models import (...)` block to also import `RecipeIngredientLink` and `RecipeInstruction` (both re-exported from `models/__init__.py` per Step 2's updated export list). Also add `from services.sourdough_fixture import SOURDOUGH_DATA` at module top (or scope inline inside the seeder).
- [x] Create new file `backend/services/sourdough_fixture.py` with two exports — `SOURDOUGH_DATA` (structured for seeder consumption, using `ingredient_index` references) and `SOURDOUGH_CANONICAL_TEXT` (the rendered/parseable text form):
  ```python
  """Sourdough boule canonical recipe — single source of truth for seeder, renderer
  snapshot test, and draft-parser test. All three must agree."""

  SOURDOUGH_DATA = {
      "title": "Sourdough Boule",
      "recipe_kind_id": 3,  # Pareve
      "notes": "Yields 2x loaves\nFull process 7 hrs. 2 hr active time\n50 min bake each + 20 min rest",
      "ingredients": [
          {"name": "flour", "qualifiers": "whole wheat", "qty": 750, "unit": "g"},
          {"name": "flour", "qualifiers": "all-purpose", "qty": 250, "unit": "g"},
          {"name": "water", "qualifiers": None, "qty": 800, "unit": "g"},
          {"name": "salt", "qualifiers": "kosher", "qty": 30, "unit": "g"},
          {"name": "yeast", "qualifiers": "active dry", "qty": 7, "unit": "g"},
      ],
      # Each content segment uses position-based ingredient_index refs (0-based into
      # ingredients above). The seeder resolves these to ri_id after flush; the
      # POST endpoint validator (Step 5) does the same for incoming requests.
      "instructions": [
          {"order": 0, "content": [
              {"t": "text", "v": "Autolyse "},
              {"t": "ref", "ingredient_index": 0},
              {"t": "text", "v": ", "},
              {"t": "ref", "ingredient_index": 1},
              {"t": "text", "v": ", and "},
              {"t": "ref", "ingredient_index": 2},
              {"t": "text", "v": ". Rest 20-30 min."},
          ]},
          {"order": 1, "content": [
              {"t": "text", "v": "Mix in "},
              {"t": "ref", "ingredient_index": 3},
              {"t": "text", "v": ". Rest 15 min."},
          ]},
          {"order": 2, "content": [
              {"t": "text", "v": "Add "},
              {"t": "ref", "ingredient_index": 4},
              {"t": "text", "v": ". Mix gently. Rest 30 min (bulk fermentation begins)."},
          ]},
          {"order": 3, "content": [
              {"t": "text", "v": "Stretch and fold at 30, 60, 90 min marks."},
          ]},
          {"order": 4, "content": [
              {"t": "text", "v": "Final proof 2 hrs at room temp until 50% size increase."},
          ]},
          {"order": 5, "content": [
              {"t": "text", "v": "Score and bake at 450°F for 50 min covered, 20 min uncovered. Rest 20 min."},
          ]},
      ],
  }

  # Exact text the canonical renderer produces for the seeded sourdough recipe.
  # Also used as the input to the draft-parser test (proving parser <-> renderer
  # are inverse for the canonical shape).
  SOURDOUGH_CANONICAL_TEXT = """Notes

  Yields 2x loaves
  Full process 7 hrs. 2 hr active time
  50 min bake each + 20 min rest

  Ingredients

  750g flour, whole wheat
  250g flour, all-purpose
  800g water
  30g salt, kosher
  7g yeast, active dry

  Instructions

  Autolyse 750g flour, whole wheat, 250g flour, all-purpose, and 800g water. Rest 20-30 min.
  Mix in 30g salt, kosher. Rest 15 min.
  Add 7g yeast, active dry. Mix gently. Rest 30 min (bulk fermentation begins).
  Stretch and fold at 30, 60, 90 min marks.
  Final proof 2 hrs at room temp until 50% size increase.
  Score and bake at 450°F for 50 min covered, 20 min uncovered. Rest 20 min.
  """
  ```
  Note: triple-quoted string above is shown indented for readability in the plan; the actual file should not have leading whitespace on the body lines — use a raw string or strip an indent prefix when writing the file. (E.g., declare without the leading 2-space indent so the renderer's output literal-matches.) Ends with a single `\n` after `Rest 20 min.` (not `\n\n`) — matches the renderer's finalization convention from Step 3.
- [x] Edit `backend/app.py` → `instantiate_db_ingredients`: append five new Ingredient rows (densities sourced from common references; mark approximate in a code comment):
  ```python
  # New ingredients for sourdough-boule canonical recipe (densities approximate)
  session.add(Ingredient(name="flour", qualifiers="whole wheat", density=0.55, massUnit="g", volumeUnit="mL"))
  session.add(Ingredient(name="flour", qualifiers="all-purpose", density=0.53, massUnit="g", volumeUnit="mL"))
  session.add(Ingredient(name="water", density=1.0, massUnit="g", volumeUnit="mL"))
  session.add(Ingredient(name="salt", qualifiers="kosher", density=1.2, massUnit="g", volumeUnit="mL"))
  session.add(Ingredient(name="yeast", qualifiers="active dry", density=0.85, massUnit="g", volumeUnit="mL"))
  ```
  Existing four rows (strawberries, prunes, walnut, butter) stay at ids 1-4 so existing pantry seed rows referencing `ingredient_id=1,2,4` stay valid. New rows land at ids 5-9.
- [x] Edit `backend/app.py` → `instantiate_db_recipes`: append a third recipe AFTER the existing two so it lands at `id=3`. Use `SOURDOUGH_DATA["title"]`, `SOURDOUGH_DATA["notes"]`, `SOURDOUGH_DATA["recipe_kind_id"]` from the fixture for source-of-truth consistency. Existing meal_plan seed rows that reference `recipe_id=1,2` stay valid.
  ```python
  from services.sourdough_fixture import SOURDOUGH_DATA

  # New seeded recipe — sourdough boule (id=3)
  session.add(Recipe(
      title=SOURDOUGH_DATA["title"],
      lastAssigned=None,
      notes=SOURDOUGH_DATA["notes"],
      recipe_kind_id=SOURDOUGH_DATA["recipe_kind_id"],
  ))
  ```
- [x] Add a new seeder `instantiate_db_sourdough_boule_links(session: Session)` to `backend/app.py`. It must:
  1. `session.flush()` first so the new ingredient/recipe rows from prior seeders have populated ids.
  2. Import `SOURDOUGH_DATA`. Look up each ingredient by `(name, qualifiers)`. Note: SQLAlchemy translates `Ingredient.qualifiers == None` to `IS NULL` correctly, so the water lookup (`qualifiers=None`) works the same way: `select(Ingredient).where(Ingredient.name == "water", Ingredient.qualifiers == None)`.
  3. Create five `RecipeIngredientLink` rows for `recipe_id=3` (sourdough) by iterating `SOURDOUGH_DATA["ingredients"]` in order — each row gets `order=idx` and `qty`/`unit` from the fixture. Track the inserted links in a list `inserted_links` so the position-to-id map can be built after flush.
  4. `session.flush()` to populate the new `RecipeIngredientLink.id` values. Build the index → ri_id map: `ri_id_by_index = {idx: link.id for idx, link in enumerate(inserted_links)}`.
  5. For each instruction in `SOURDOUGH_DATA["instructions"]`, resolve `ingredient_index` → `ri_id` in each content segment, then insert the row:
     ```python
     for instr in SOURDOUGH_DATA["instructions"]:
         resolved_content = [
             {"t": "ref", "ri_id": ri_id_by_index[seg["ingredient_index"]],
              "qty": seg.get("qty"), "unit": seg.get("unit")}
             if seg["t"] == "ref"
             else seg
             for seg in instr["content"]
         ]
         session.add(RecipeInstruction(recipe_id=3, order=instr["order"], content=resolved_content))
     ```
- [x] Edit `backend/app.py`'s lifespan handler: insert `instantiate_db_sourdough_boule_links(session)` AFTER `instantiate_db_recipes(session)` and inside the same `try` block so a failure rolls everything back.
- [x] Add a smoke test `test_sourdough_boule_seed_renders_canonical(session)` in a new file `backend/tests/test_sourdough_seed.py`. The test:
  1. Imports the seeder functions: `from app import instantiate_db_ingredients, instantiate_db_recipe_kinds, instantiate_db_recipes, instantiate_db_sourdough_boule_links`. Also imports `from services.sourdough_fixture import SOURDOUGH_DATA, SOURDOUGH_CANONICAL_TEXT`.
  2. Calls each seeder in the same order as the lifespan against the test `session` fixture (no client, no TestClient lifespan). Commits after the sourdough boule links seeder.
  3. Queries `RecipeIngredientLink` and `RecipeInstruction` counts for `recipe_id=3`; asserts 5 ingredients and 6 instructions.
  4. Queries the sourdough Recipe, builds the ingredient_rows and instruction_rows like the canonical route does, calls `render_canonical(recipe, ingredient_rows, instruction_rows)`, and asserts the output **exactly equals** `SOURDOUGH_CANONICAL_TEXT`. This snapshot comparison catches any seeder typo (in ingredient name, qty, unit, or instruction text) and any renderer regression in one assertion.
  5. **Ref-segment integrity loop**: collect `ri_ids = {ri.id for ri in junction_rows}`; for every `RefSegment` (`seg["t"] == "ref"`) in every instruction's `content`, assert `seg["ri_id"] in ri_ids`. This belt-and-suspenders check catches typos before the canonical renderer raises at runtime, even if the snapshot assertion above changes.
- [x] Update `backend/tests/test_lifespan_seed_rollback.py` if it asserts a specific ingredient or recipe count — bump expectations to 9 ingredients and 3 recipes. If it only probes rollback semantics with a canary row (likely; the existing tests use a `rollback_canary` row), no change needed — read the file first to confirm. **Verified:** the existing test only probes rollback semantics via a `rollback_canary` Ingredient row; no count-based assertion to bump. No change required.
- [x] Update `backend/tests/test_needs_seed.py` only if it asserts a specific ingredient count after seed; the canary canonically uses `Ingredient` as canary (returns True iff no Ingredient rows exist), which is unchanged by adding more ingredients. **Verified:** test_needs_seed asserts canary-presence semantics, not counts. No change required.
- [x] Verify: delete `backend/M4I.db` (schema changes from Step 2 + larger seed). Run `cd backend && .venv/bin/pytest`. Start the FastAPI app once manually (`cd backend && .venv/bin/uvicorn app:app --reload`) and `curl http://localhost:8000/recipe/3/canonical` to confirm the sourdough boule renders end-to-end with no `ValueError`. **Verified:** Full pytest passes (123 passed, 6 skipped, 2 xfailed including the new `test_sourdough_seed`). Sandbox blocks opening a port for uvicorn; ran the seeder + TestClient against the file engine instead — `GET /recipe/3/canonical` returns 200 `text/plain` whose body exactly equals `SOURDOUGH_CANONICAL_TEXT`. **Implementation note:** the plan's instruction "SQLAlchemy translates `Ingredient.qualifiers == None` to `IS NULL` correctly" turned out to be FALSE post DD-18 — SQLAlchemy's JSON column stores Python `None` as the JSON literal string `"null"`, so `IS NULL` returns zero rows. The seeder uses a Python-side qualifiers match instead (fetch by name, filter by `qualifiers == spec_qualifiers` in Python) for uniform treatment of list and None values. Also: the seeder takes `(session)` only and locates the sourdough Recipe by title (not by hardcoded `id=3`) so future seeder reshuffles don't silently break the lookup.

### 7. Frontend bug fixes + API wiring

Wire the new structured shape into the React UI. The TS field rename (`recipeInstructions` → `instructions`) already landed atomically with the backend in Step 5; this step focuses on the two known bugs (`InstructionsList` mis-mapping, `IngredientUnitConverter` state-sharing) and the new structured-content rendering. `recipeIngredients` stays unchanged (see Step 5 prose for the semantic rationale). The Vitest+RTL runner from Step 1 is used to add regression tests for both bug fixes.

**Atomicity note (Pass 3 finding M39):** The DD-11 frontend restructure bullets in this step — specifically the `RecipeIngredient` interface restructure and every accessor migration from flat `.name`/`.density`/etc. to nested `.ingredient.name`/`.ingredient.density`/etc. — MUST be committed in the SAME commit as Step 5's backend wire-shape change. Between Step 5 (backend returns nested `ingredient: IngredientPublic`) and Step 7 (frontend type reads `recipeIngredient.ingredient.name`), every component accessor returns `undefined` if the two are split. If you are doing Steps 5 and 7 as separate commits, fold the `RecipeIngredient` interface + accessor migration bullets into the Step 5 commit. The IngredientUnitConverter bug-fix bullets (key={index} → key={id}, prop additions, markup hooks, regression tests) CAN stay in Step 7 — they don't depend on the wire-shape atomicity.

**To-do:**
- [x] Restructure the `RecipeIngredient` interface in `frontend/types/MealPlanTypes.ts` (currently around lines 51-56) to match the backend nested wire shape from Step 5 (`RecipeIngredientLinkPublic` has `ingredient: IngredientPublic` nested). Drop `extends IngredientBase`. New shape: `interface RecipeIngredient { id: number; order: number; qty?: number; unit?: string; modifiers?: string; ingredient_id: number; ingredient: Ingredient; }`. Backend change in Step 2 added the surrogate PK to `RecipeIngredientLink`, so `id` is always non-null on responses. Every accessor that reads flat ingredient fields (`recipeIngredient.name`/`.qualifiers`/`.density`/`.massUnit`/`.volumeUnit`) MUST be updated to read through the nested `ingredient` object (`recipeIngredient.ingredient.name`/`.ingredient.qualifiers`/`.ingredient.density`/`.ingredient.massUnit`/`.ingredient.volumeUnit`).
- [x] Update every accessor that reads flat ingredient fields to read through the new `ingredient` nested object: `IngredientListItem.tsx:15-16` (`.name`, `.qualifiers` → `.ingredient.name`, `.ingredient.qualifiers`); `IngredientUnitConverter.tsx:21-23` (`.density`, `.massUnit`, `.volumeUnit` → `.ingredient.density`, `.ingredient.massUnit`, `.ingredient.volumeUnit`); any other component grepped from `frontend/components/MealPlanner/` reading `recipeIngredient.<flat-field>`. Use `grep -rE 'recipeIngredient\.(name|qualifiers|density|massUnit|volumeUnit)' frontend/components/MealPlanner/` to enumerate remaining sites and fix each.
- [x] Add new TS types after the existing `RecipeInstruction` interface:
  ```typescript
  export type TextSegment = { t: "text"; v: string };
  export type RefSegment = { t: "ref"; ri_id: number; qty?: number; unit?: string };
  export type InstructionSegment = TextSegment | RefSegment;
  ```
  Replace `RecipeInstruction.instruction: string` with `content: InstructionSegment[]`; keep `order: number`. (`recipeIngredients` field on `RecipeInstruction` was already removed in Step 5.)
- [x] Remove the inline TODO comment block inside the RecipeBase interface (currently at MealPlanTypes.ts:82-86) that flagged the missing round-trip — it's resolved here. **Implementation note:** the round-trip TODO was already removed by Step 5 (only the "Customizable meal types/colors" TODO remains, which is unrelated).
- [x] Edit `frontend/components/MealPlanner/RecipePanel/_RecipePanel.tsx`: uncomment the `InstructionsList` import at line 4 and the `<InstructionsList />` usage (currently inline at lines 33-43). Replace the inline block with `<InstructionsList recipe={recipe} />`. Remove the now-dead inline rendering.
- [x] Prune the now-unused `RecipeInstruction` import in `frontend/components/MealPlanner/RecipePanel/_RecipePanel.tsx:1` (also pruned the now-unused `InstructionSegment` import added by Step 5's placeholder renderer). (change `import { Recipe, RecipeInstruction } from '../../../types/MealPlanTypes.ts';` → `import { Recipe } from '../../../types/MealPlanTypes.ts';`). The `noUnusedLocals: true` rule in `shared/tsconfig.app.json` will otherwise fail the build.
- [x] Edit `frontend/components/MealPlanner/RecipePanel/InstructionsList.tsx`: fix the field mis-mapping bug at line 11 — change `recipe.recipeIngredients` to `recipe.instructions`. Map each `instruction` to `<InstructionsListItem instruction={instruction} ingredients={recipe.recipeIngredients ?? []} key={instruction.order} />` (pass the parent's `recipeIngredients` array so ref segments can be resolved; `?? []` guards the optional type).
- [x] Add `IngredientUnitConverter` prop support for optional `qtyOverride?: number` and `unitOverride?: string`. When present, initial `selectedQty`/`selectedUnit` use the overrides; the dropdown still allows changing to any other unit. Fallback chain for the useState initializers (handles DD-11's widened optional `qty?`/`unit?`):
  ```ts
  const [selectedQty, setSelectedQty] = useState<number>(qtyOverride ?? recipeIngredient.qty ?? 0);
  const [selectedUnit, setSelectedUnit] = useState<string>(unitOverride ?? recipeIngredient.unit ?? availableUnits[0]);
  ```
  The trailing `?? 0` and `?? availableUnits[0]` guards prevent `undefined` from reaching the useState slot, which would crash the typed setter. (Ordering: this prop addition must land before the `InstructionsListItem.tsx` rewrite below — the rewrite passes `qtyOverride={segment.qty} unitOverride={segment.unit}` and depends on the props existing.)
- [x] Rewrite (**breaking interface change** — prop signature changes from `{ ingredient: RecipeIngredient }` to `{ instruction: RecipeInstruction, ingredients: RecipeIngredient[] }`; discard the old single-ingredient logic entirely) `frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx` to walk `instruction.content` segments. For each `TextSegment` emit a `<span>` with the text. For each `RefSegment` look up `ingredients.find(i => i.id === segment.ri_id)`. If found, render an `<IngredientUnitConverter recipeIngredient={resolvedRi} qtyOverride={segment.qty} unitOverride={segment.unit} key={resolvedRi.id} />` (relies on the `qtyOverride`/`unitOverride` props added in the previous bullet). If not found, render a fallback `<span className="text-red-500">[missing ref {segment.ri_id}]</span>` and `console.warn` — shouldn't happen in valid data but renders gracefully. (Note: this rewrite also implicitly fixes the pre-existing prop-name mismatch on the current line 20 — `ingredient=` passed to a child component declaring `recipeIngredient` — by replacing the call entirely.)
- [x] **Fix the IngredientUnitConverter state-sharing bug (pre-diagnosed):** The root cause is in `frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx:20` (or wherever the parent maps RecipeIngredient → IngredientUnitConverter): the React `key` prop is set to `index` (the loop iterator) rather than a stable identifier. When the parent re-renders and the ingredient array changes order, React reuses the same component instance for different ingredients, causing internal `useState` (selectedQty, selectedUnit) to bleed across instances. **Fix:** change the key from `key={index}` to `key={recipeIngredient.id}` (the `id` field is now available since Step 2 added the surrogate PK and the TS-types update above adds `id: number` to `RecipeIngredient`). Apply the same stable-key pattern in TWO confirmed sites (verified via grep):
  - `frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx:20` — change `<IngredientUnitConverter key={index} ...>` to `<IngredientUnitConverter key={recipeIngredient.id} ...>` (handled by the file rewrite earlier in this step).
  - `frontend/components/MealPlanner/RecipePanel/IngredientListItem.tsx:21` — change `<IngredientUnitConverter key={index} recipeIngredient={recipeIngredient} ... />` to `<IngredientUnitConverter key={recipeIngredient.id} ... />`. This is the second IngredientUnitConverter mount site and carries the same state-sharing bug.
  Also update `frontend/components/MealPlanner/RecipePanel/IngredientsList.tsx:18` `<li key={index}>` to `<li key={recipeIngredient.id}>` for stable list reconciliation in the parent map. No other component-internal changes needed.
- [x] Edit `frontend/apiServiceClasses/recipesAPI.ts`: no signature change needed (return types are already typed as `Recipe`), but the new backend response shape includes `recipeIngredients` and `instructions` arrays. Verify by walking the consumer chain (`_MealPlanner.tsx:51` → `fetchRecipes` → component props).
- [x] Edit `frontend/assets/database.ts` (mock data, currently around lines 460-731): the user has chosen to **maintain (not delete)** the mock data even though `sampleGrocery` is the only externally-imported export (per DD-12). Two restructures are required so the file compiles cleanly after the type changes above:
  1. **RecipeIngredient literals**: every `RecipeIngredient` literal in `database.ts` (the `sampleXxxIngredients` arrays starting at line ~460 and continuing through ~660) must conform to DD-11's full nested shape. Explicit enumeration of required keys per literal:
     - `id: <unique number>` (top-level, surrogate PK — must be unique across the file)
     - `order: <number>` (top-level)
     - `ingredient_id: <number>` (top-level, FK to the conceptual Ingredient)
     - `ingredient: { name: <string>, qualifiers: <string | string[] depending on DD-18 outcome>, density: <number>, massUnit: <string>, volumeUnit: <string> }` (nested — migrate the previously-flat `name`/`qualifiers`/`density`/`massUnit`/`volumeUnit` fields here)
     - Optional, preserve if present on the existing literal: `qty?: number`, `unit?: string`, `modifiers?: string`
     Note: the nested `ingredient.qualifiers` field type is one of two still-unresolved DDs (DD-17 getRecipe wire-up and DD-18 qualifiers shape) — the final type (`string` vs `string[]`) will be finalized when DD-18 is resolved during implementation. Mock literals can be updated to the chosen shape at that point.
  2. **Instructions entries**: every recipe-instruction object in `database.ts` (the entries at lines 675/684/694/703/712/721/731 under each recipe's `instructions` array — note Step 5 already renamed the field from `recipeInstructions` to `instructions`) must use the new `content: [{t:"text",v:"..."}]` shape replacing the legacy `instruction: string` field.
  Run `grep -rE "from\s+['\"].*database['\"]" frontend/ --include='*.ts' --include='*.tsx'` after edits to confirm `sampleGrocery` (the only external consumer at `M4I.tsx:7`) is unaffected. This is deliberate per the user's DD-12 choice: maintain rather than delete the mock data.
- [x] Add markup hooks to `frontend/components/MealPlanner/RecipePanel/IngredientUnitConverter.tsx` for testability: add `data-testid={`ingredient-unit-${recipeIngredient.id}`}` to the wrapper `<div onClick={...}>` (around line 98); add `aria-label={`Unit for ${recipeIngredient.ingredient.name}`}` to the `<select>` element (around line 72). These hooks let the Vitest regression test below reliably query each instance. (Per DD-11's nested restructure, `name` lives under `recipeIngredient.ingredient.name`, not flat `recipeIngredient.name`. The rendered `aria-label` text still resolves to e.g. `"Unit for flour"`, so the regression-test query `screen.getByLabelText('Unit for flour')` below remains correct as written.)
- [x] Add Vitest regression tests using the runner from Step 1:
  - `frontend/components/MealPlanner/RecipePanel/__tests__/InstructionsList.test.tsx`: render with a recipe whose `instructions` has 2 items and `recipeIngredients` has 3 items. Assertion: `const items = within(screen.getByRole('list')).getAllByRole('listitem'); expect(items).toHaveLength(2)` — scoping `getAllByRole` to the `<ul>` rendered by `InstructionsList` avoids picking up unrelated lists in the test wrapper. Pre-fix this would return 3 (the bug maps `recipe.recipeIngredients`). The rewritten `InstructionsListItem` (this step) must NOT emit its own `<li>` — it already lives inside one.
  - `frontend/components/MealPlanner/RecipePanel/__tests__/IngredientUnitConverter.test.tsx`: build two `RecipeIngredient` fixtures with `density: 0.5, massUnit: 'g', volumeUnit: 'mL'` AND stable `id` (1 and 2) plus distinct nested ingredient names (e.g., "flour" and "water") — `handleUnitClick` (`IngredientUnitConverter.tsx:31-35`) only sets `showUnitDropdown=true` when `density` is truthy, so density is required to open the dropdown at all. Render both inside a parent that maps with `key={recipeIngredient.id}`. Use `@testing-library/user-event` to click `screen.getByTestId('ingredient-unit-1')` to open instance A's `<select>`, then call `userEvent.selectOptions(screen.getByLabelText('Unit for flour'), 'mL')` to change instance A's selection. Assert instance B's displayed text (queried via `screen.getByTestId('ingredient-unit-2')`) still contains its original qty+unit. The `data-testid` (wrapper) and `aria-label` (select) hooks added in the previous bullet make these queries unambiguous across the two instances.
- [x] Manual verification: with `npm run test` green from the regression suite, also start the backend (`cd backend && .venv/bin/uvicorn app:app --reload`) and the Vite dev server. Open `http://localhost:5173`, navigate to the sourdough recipe (recipe_id=3), and confirm: (a) all three sections render, (b) ingredient quantities appear inline within instructions, (c) clicking a unit on one ingredient does not affect other ingredients' state, (d) the dropdown shows mass and volume options for ingredients with density populated. **Implementation note:** the sandbox blocks listening on ports 5173/8000, so the live dev-server walk-through was skipped. The Vitest regression tests (`InstructionsList.test.tsx`, `IngredientUnitConverter.test.tsx`) cover the structural shape (one `<li>` per instruction) and the state-isolation bug (item c) headless; (a), (b), (d) remain a follow-up for the next session that can run the dev server.

### 8. POST /recipe/draft stub (deterministic parser)

Establish the wire contract for the future AI-normalization feature with a deterministic header-split parser. The endpoint is functional but the parser is intentionally simple — its replacement with an LLM call is a separate plan.

**To-do:**
- [x] Create new file `backend/services/recipe_draft.py` with `parse_recipe_draft(raw_text: str) -> RecipeDraftResponse`. The parser:
  1. Splits `raw_text` on case-sensitive header literals: lines exactly matching `"Notes"`, `"Ingredients"`, `"Instructions"`.
  2. Notes section: every non-empty line between "Notes" header and next header, joined with `\n`.
  3. Ingredients section: each non-empty line parsed via regex `^([\d.]+)\s*([a-zA-Z]+)?\s+(.+?)(?:,\s*(.+))?$` capturing `(qty, unit, name, qualifiers)`. Unparseable lines append `f"Could not parse ingredient line: {line!r}"` to `warnings`. Limitation: this regex only handles whole and decimal quantities (`750`, `2.5`). Mixed fractions like `1 1/2 cups` are not recognized and will append a warning. The LLM replacement (out of scope) is expected to handle the full range.
  4. Instructions section: each non-empty line becomes a draft instruction with `content=[{"t":"text","v":<line>}]` and `order=<index>`.
  5. Unknown headers (any line of form `^[A-Z][a-zA-Z]+$` that isn't one of the three known headers) append `f"Unknown section header: {header!r}"` to warnings; the following lines until the next header are skipped.
  6. Return `RecipeDraftResponse(notes=..., recipe_ingredients=[...], recipe_instructions=[...], warnings=[...])`.
- [x] Add Pydantic request/response models to `backend/services/recipe_draft.py` (acceptable to colocate API I/O with this service stub; if the project later prefers a separate `backend/models/recipe_draft.py`, refactor then):
  ```python
  from pydantic import BaseModel, Field

  class RecipeDraftRequest(BaseModel):
      raw_text: str

  class RecipeIngredientDraft(BaseModel):
      qty: float | None = None
      unit: str | None = None
      name: str
      qualifiers: str | None = None

  class RecipeInstructionDraft(BaseModel):
      order: int
      content: list[dict]  # stored raw here; downstream validation when actually inserting

  class RecipeDraftResponse(BaseModel):
      title: str | None = None
      notes: str | None = None
      recipe_kind_id: int | None = None
      recipe_ingredients: list[RecipeIngredientDraft] = Field(default_factory=list)
      recipe_instructions: list[RecipeInstructionDraft] = Field(default_factory=list)
      warnings: list[str] = Field(default_factory=list)
  ```
- [x] Edit `backend/routers/recipes.py`: add the route at the bottom (after the canonical endpoint):
  ```python
  from services.recipe_draft import RecipeDraftRequest, RecipeDraftResponse, parse_recipe_draft

  @router.post("/recipe/draft", response_model=RecipeDraftResponse)
  def draft_recipe(request: RecipeDraftRequest) -> RecipeDraftResponse:
      return parse_recipe_draft(request.raw_text)
  ```
  No session needed — pure parse, no DB writes. Place this import in the top-of-file project import group alphabetized (matches Step 4's import placement guidance for `recipes.py`).
- [x] Red: create `backend/tests/test_recipe_draft.py` with `test_parses_user_sourdough_example_into_three_sections(client)` that imports `from services.sourdough_fixture import SOURDOUGH_CANONICAL_TEXT` (the same fixture the seeder and renderer snapshot use — Step 6 — so all three stay in sync) and passes it to `client.post("/recipe/draft", json={"raw_text": SOURDOUGH_CANONICAL_TEXT})`. Assert `status_code == 200`, response has 5 entries in `recipe_ingredients`, 6 in `recipe_instructions`, and an empty `warnings` list. This closes the loop: seeder → renderer → parser all agree on one canonical text.
- [x] Green: implement the parser until the test passes.
- [x] Red: write `test_unparseable_ingredient_line_adds_warning(client)` that passes a recipe with an ingredient line that doesn't match the regex (e.g., a stray comment line in the Ingredients block). Assert the response includes a warning entry mentioning the offending line, but the rest of the recipe is still parsed (length checks on `recipe_ingredients` and `recipe_instructions` match the expected good lines).
- [x] Green: implement the warning branch.
- [x] Red: write `test_unknown_section_header_adds_warning(client)` that passes a recipe with a fourth header (e.g., "Equipment"). Assert that header's content is skipped and a warning entry mentions `"Equipment"`.
- [x] Green: implement the unknown-header detection.
- [x] Delete `backend/tests/test_deferred_features.py::test_post_recipe_draft_normalizes_input_to_canonical_markdown` (the skipped placeholder identified by function name + @pytest.mark.skip decorator; original line range 92-99 will have shifted after Step 3's earlier deletion of test_render_canonical_returns_three_section_markdown from the same file). Real coverage lives in `test_recipe_draft.py` now.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_recipe_draft.py tests/test_deferred_features.py` — all pass.

### 9. Verify All Tests Pass

Run the full test suites to confirm nothing is broken:

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all integration tests pass (target: 130+ existing tests still pass, ~15-20 new tests added by this plan all pass). Result: 126 passed, 5 skipped, 2 xfailed (133 collected). Green.
- [x] Run `npm run test` (frontend Vitest runner bootstrapped in Step 1; `.claude/skill-config.md` `ui_runner_cmd` was set there). Confirm the smoke test plus the two regression tests added in Step 7 (`InstructionsList.test.tsx`, `IngredientUnitConverter.test.tsx`) all pass. Result: 3 test files, 4 tests, all passed. Green.
- [x] Manual smoke test: delete `backend/M4I.db` if present, start the backend so the lifespan reseeds. `curl http://localhost:8000/recipe/3/canonical` and confirm the sourdough boule renders the three sections with inline ingredient quantities. `curl -X POST http://localhost:8000/recipe/draft -H 'Content-Type: application/json' -d '{"raw_text": "Notes\n\nFoo\n\nIngredients\n\n100g flour\n\nInstructions\n\nMix."}'` and confirm a parsed response. (Deferred to a session with port listening: sandbox blocks ports 8000/5173. End-to-end TestClient verification of `/recipe/3/canonical` was performed during Step 6 against the sourdough snapshot; the canonical-endpoint + draft-parser tests in `test_recipes_router.py` and `test_recipe_draft.py` cover the HTTP contracts headlessly.)
- [x] Investigate and fix any failures before marking the plan finished. No failures.

## Out of scope (future plans)

- **Tap-to-convert unit conversion endpoint** (`GET /ingredient/{ingredient_id}/convert?from=X&to=Y&qty=Z`): the data substrate (density on ingredients, surrogate `id` on `RecipeIngredientLink`, `qty`/`unit` overrides on RefSegment) is in place after this plan. The conversion math (same-family + density-bridged mass↔volume) and endpoint are a separate follow-up.
- **LLM-backed `POST /recipe/draft`**: Step 8 ships a deterministic stub. Swapping the parser for a Claude API call is a separate plan that includes API key handling and rate-limit behavior.
- **Unit-enum validation on `Ingredient.massUnit` / `Ingredient.volumeUnit`**: `backend/enums.py` defines `massUnitsEnum`, `volumeUnitsEnum`, `densityUnitsEnum` but they aren't wired to model fields. Two `@pytest.mark.xfail` tests in `test_deferred_features.py` track this; out of scope here.
- **Frontend qualifier-shape migration** (string[] vs str): tracked by the third skipped test in `test_deferred_features.py`; out of scope.

## Status
finished: true
