# Recipe Canonical Format & Seeding

## Summary

Define a canonical three-section recipe format (Notes / Ingredients / Instructions) where Instructions carry **structured segments** — a mix of plain text and references to specific `Recipe_Ingredient` rows — instead of free-form text. The user-visible markdown view is *rendered* from this structure on read; nothing is stored as a template. This unlocks tap-to-convert on quantities, exact AI-normalization round-tripping, and queryable instructions, while keeping authoring concise (chef shorthand stays in text segments).

Concretely, this plan: tightens the `RecipeInstruction` / `Recipe_Ingredient` schema, adds a JSON `content` column to `RecipeInstruction` holding the segment list, builds a server-side canonical-markdown renderer, backfills ingredient density data, seeds three real recipes (sourdough boule from the user's example + structured rebuilds of the existing Pancakes and Steak seeds), wires the frontend to render segments and tap-to-convert, and lays a stub `POST /recipe/draft` endpoint for the future AI-normalization feature.

## Research Findings

- **App.py is the source of truth on this branch.** `backend/models/recipe.py` still shows pre-refactor schema (`category: str`, `recipeInstructions: str`); the in-repo `plan.md` claims those are migrated, but on this branch they are not. All schema edits must target `backend/app.py` lines 13-175. See `plans/backend/tmp/research-backend-state.md` §1.1 & §1.2.
- **`RecipeInstruction` is already a per-step row table** (app.py:144-162) with a `Recipe_Instruction` junction (app.py:22-26) carrying an `order` field. The junction is redundant — `RecipeInstruction.recipe_id` already pins each row to one recipe. Drop the junction, lift `order` onto `RecipeInstruction`.
- **`Recipe_Ingredient` has no stable id** (composite PK `(ingredient_id, recipe_id)` at app.py:13-20). Inline ingredient-quantity references need a stable PK to point at, so a surrogate `id` PK must be added with the existing pair kept as a unique constraint.
- **Frontend already converts mass↔volume via density** (`IngredientUnitConverter` at `frontend/components/MealPlanner/RecipePanel/IngredientUnitConverter.tsx`) — formula `standardDensity = density / m * v` at lines 21-26. Known bug at line 15: clicking one instance changes all instances because `selectedUnit` / `selectedQty` state is hoisted incorrectly.
- **`InstructionsList.tsx` is commented out** in `_RecipePanel.tsx` (line 33) with a TODO that says "Need a way to identify ingredients in recipe instructions to interject `<IngredientUnitConverter/>` components. Something to do with how it is stored in the DB." This plan answers that TODO directly.
- **No test framework is configured** (no `conftest.py`, no `pytest.ini`, no test files), even though `pytest==7.4.3` and `httpx>=0.25.2` are pinned in `requirements/requirements.txt`. A minimal pytest scaffold is bootstrapped in Step 7 so the renderer can be tested.
- **`inStock=True` in `instantiate_db_pantry()` (app.py:220-250) breaks first-run seeding** — the field doesn't exist on `PantryItem` (app.py:85-103). It's adjacent to this work and must be fixed before the DB will rebuild cleanly during verification.

## Steps

### 1. Pre-work — Schema Cleanup in app.py

Tighten the existing model definitions so inline ingredient references have a stable target and the redundant junction is gone. Fix the seeding bug that blocks DB rebuild.

**To-do:**
- [ ] In `backend/app.py:13-20` rewrite `Recipe_Ingredient` to use a surrogate PK and a uniqueness constraint instead of a composite PK. Final shape:
  - Add `id: int | None = Field(default=None, primary_key=True)` as the first field.
  - Change `ingredient_id` and `recipe_id` from composite PK columns to regular FKs (drop `primary_key=True`; keep `foreign_key="ingredient.id"` and `foreign_key="recipe.id"`).
  - Add `__table_args__ = (UniqueConstraint("recipe_id", "ingredient_id", "order", name="uq_recipe_ingredient_order"),)`.
  - Import `UniqueConstraint` from `sqlalchemy` at the top of `app.py` if not already imported.
- [ ] In `backend/app.py:22-26` **delete the `Recipe_Instruction` junction class entirely**. Remove all `link_model=Recipe_Instruction` references in this file (in `Recipe.instructions` at app.py:165-168 and in `RecipeInstruction.used_in_recipes` at app.py:193-196).
- [ ] In `backend/app.py:144-162` rewrite `RecipeInstruction`:
  - Replace `instruction: str | None` with `text: str | None = None` (keep the column for migration; **content segments replace it functionally in Step 2**).
  - Add `order: int` to `RecipeInstructionBase` (lifted from the dropped junction).
  - Keep `recipe_id: int = Field(foreign_key="recipe.id")` exactly as it is.
  - Delete the `used_in_recipes` relationship on the table class — replace with `recipe: "Recipe" = Relationship(back_populates="instructions")`.
- [ ] In `backend/app.py:118-142` rewrite `Recipe.instructions` relationship:
  - From `instructions: list["RecipeInstruction"] = Relationship(back_populates="used_in_recipes", link_model=Recipe_Instruction)` to `instructions: list["RecipeInstruction"] = Relationship(back_populates="recipe", sa_relationship_kwargs={"order_by": "RecipeInstruction.order"})`.
- [ ] In `backend/app.py:220-250` (`instantiate_db_pantry`) delete both `inStock=True` keyword arguments. They reference a column that doesn't exist on `PantryItem` (see app.py:85-103) and currently crash on a fresh DB.
- [ ] Delete `backend/M4I.db` so the lifespan rebuilds on next launch. (The file is gitignored — `.gitignore` already excludes `*.db`; verify before deleting.)

### 2. Define the Structured Instruction Segment Schema

Add the structured `content` column to `RecipeInstruction` plus the Pydantic models that validate segment shape on the API boundary.

**To-do:**
- [ ] Create `backend/models/recipe_instruction_segments.py` (a non-table module — pure Pydantic types). Define:
  - `TextSegment(BaseModel)` with `t: Literal["text"] = "text"` and `v: str`.
  - `RefSegment(BaseModel)` with `t: Literal["ref"] = "ref"`, `ri_id: int`, `qty: float | None = None`, `unit: str | None = None`. (`qty`/`unit` are overrides for partial-usage cases like "reserve 2 tbsp of the oil"; when `None`, render the full row qty/unit.)
  - `InstructionSegment = Annotated[TextSegment | RefSegment, Field(discriminator="t")]`. (Use `from typing import Annotated, Literal`.)
- [ ] In `backend/app.py` `RecipeInstructionBase` add a JSON column:
  ```python
  content: list[dict] = Field(default_factory=list, sa_column=Column(JSON))
  ```
  Import `JSON` from `sqlalchemy` (`from sqlalchemy import JSON, Column, Date, UniqueConstraint`). The column stores the discriminated-union segments as `[{"t":"text","v":"..."}, {"t":"ref","ri_id":42,"qty":250,"unit":"g"}, ...]`.
- [ ] In `RecipeInstructionCreate` (app.py:198-200) add a `field_validator("content", mode="before")` that validates each element against `TypeAdapter(list[InstructionSegment]).validate_python(v)` and returns the dumped list. Import `TypeAdapter` from `pydantic`.
- [ ] In `RecipeInstructionPublic` (app.py:201-203) override the type annotation so `content: list[InstructionSegment]` is the public contract.
- [ ] Keep `text: str | None` on the base for the transition; consumers should treat `content` as canonical and `text` as a no-op legacy field. Add a one-line docstring on `RecipeInstructionBase` noting this.

### 3. Server-Side Canonical Markdown Renderer

Pure-Python function that walks a `Recipe` ORM object and produces the canonical three-section markdown text matching the user's example format. Used by the new GET endpoint in Step 4 and by tests in Step 7.

**To-do:**
- [ ] Create `backend/services/canonical_recipe.py` (`mkdir -p backend/services && touch backend/services/__init__.py` if missing).
- [ ] Define `def render_canonical(recipe: Recipe) -> str:` that returns a string with **exactly** three top-level headers in this order: `Notes`, `Ingredients`, `Instructions` (no leading `#` markdown header per the user's example — bare lines followed by a blank line).
- [ ] **Notes section:** emit literal `Notes` then a blank line, then `recipe.notes or ""` verbatim (preserve embedded newlines).
- [ ] **Ingredients section:** emit literal `Ingredients` then a blank line, then one line per `Recipe_Ingredient` row sorted by `order`, formatted as `f"{qty}{unit_no_space if unit=='x' else ' '+unit} {ingredient.name}{', '+ingredient.qualifiers if ingredient.qualifiers else ''}"`. Drop the qty entirely if it's `None`. Match the user's "750g flour, whole wheat" example for spacing.
- [ ] **Instructions section:** emit literal `Instructions` then a blank line, then for each `RecipeInstruction` sorted by `order`, walk `instruction.content` and render each segment:
  - `TextSegment` → emit `v` verbatim.
  - `RefSegment` → look up the `Recipe_Ingredient` row with `id == ri_id` from `recipe.ingredients` (build a `{ri.id: ri}` dict once per render). Use `seg.qty or ri.qty` and `seg.unit or ri.unit`. Format as `f"{qty}{unit_no_space if unit=='x' else ' '+unit} {ingredient.name}{', '+ingredient.qualifiers if ingredient.qualifiers else ''}"`. **If `ri_id` does not resolve, raise `ValueError(f"Instruction segment references missing Recipe_Ingredient id={ri_id}")`** so seed/AI errors surface loudly instead of producing silent text.
  - Join all step segments end-to-end into one line per step. No leading numerals — the user's example uses no list markers.
- [ ] Add a helper `def _format_qty_unit_name(qty: float | None, unit: str | None, name: str, qualifiers: str | None) -> str:` so the Ingredients section and inline refs use identical formatting. Place it in the same module.

### 4. API: Expose Canonical View; Update POST /recipe to Accept Segments

A new read endpoint emits the canonical markdown; the write side accepts the structured segment array.

**To-do:**
- [ ] In `backend/app.py` add a new route `@app.get("/recipe/{recipe_id}/canonical", response_class=PlainTextResponse)`:
  - Import `PlainTextResponse` from `fastapi.responses` at the top.
  - Implementation: `session.get(Recipe, recipe_id)`; `raise HTTPException(404)` if None; eager-load `ingredients` (each carrying its `Ingredient`) and `instructions` (each carrying `content`) — use `session.exec(select(Recipe).where(Recipe.id == recipe_id).options(selectinload(Recipe.ingredients), selectinload(Recipe.instructions)))` (import `selectinload` from `sqlalchemy.orm`). Return `render_canonical(recipe)`.
- [ ] Adjust the existing `POST /recipe` handler (app.py:481-… ; the inline route — locate the existing handler and edit it in place). Accept a request body shape `RecipeCreate` *plus* `recipe_ingredients: list[RecipeIngredientCreate]` and `recipe_instructions: list[RecipeInstructionCreate]` — either by extending `RecipeCreate` with two optional list fields, or by creating a new `RecipeFullCreate(BaseModel)` request body. Use the latter — it keeps `RecipeCreate` aligned with the bare-recipe public type.
  - In the handler: create the `Recipe`, flush to get `recipe.id`, then create each `Recipe_Ingredient` (commit + refresh to get each `ri.id`), then create each `RecipeInstruction` with its `content` segments (segments already reference `ri_id` from earlier rows so the order matters; the handler must materialize ingredients before instructions). Wrap the whole thing in a single transaction; rollback on any exception.
- [ ] Add a `RecipePublicFull` response model that includes `ingredients: list[RecipeIngredientPublic]` and `instructions: list[RecipeInstructionPublic]`, and return it from `GET /recipe/{recipe_id}` (the existing read-one route). Make sure `RecipeIngredientPublic` includes the new `id` field added in Step 1.

### 5. Backfill Density Data on Ingredients

Tap-to-convert needs `density`, `massUnit`, `volumeUnit` on every ingredient that could ever appear in mass/volume form. Today only strawberries and butter have those (research §9). Add the data for every ingredient referenced by any seed in Step 6 plus the existing pancake/steak seeds.

**To-do:**
- [ ] In `backend/app.py:189-218` (`instantiate_db_ingredients`) expand the ingredient list to cover everything needed by Step 6's three recipes. Add at minimum:
  - `flour, whole wheat` — density `0.48`, massUnit `"g"`, volumeUnit `"cup"` (~120 g/cup).
  - `flour, all-purpose` — density `0.49`, massUnit `"g"`, volumeUnit `"cup"` (~125 g/cup).
  - `water` — density `1.0`, massUnit `"g"`, volumeUnit `"mL"`.
  - `salt, kosher` — density `1.20`, massUnit `"g"`, volumeUnit `"tsp"`.
  - `yeast, active dry` — density `3.5`, massUnit `"g"`, volumeUnit `"tsp"` (~3.5 g/tsp).
  - `milk, whole` — density `1.03`, massUnit `"g"`, volumeUnit `"mL"`.
  - `egg, large` — density `None` (counted in `ea`; conversion gated off, per spec).
  - `baking powder` — density `4.6`, massUnit `"g"`, volumeUnit `"tsp"`.
  - `sugar, white granulated` — density `0.85`, massUnit `"g"`, volumeUnit `"cup"`.
  - `steak, ribeye` — density `None` (mass-only, no volume).
  - `potato, yukon gold` — density `None` (each-counted).
  - `oil, olive` — density `0.92`, massUnit `"g"`, volumeUnit `"mL"`.
  - `garlic` — density `None` (each-counted).
- [ ] For every existing ingredient in `instantiate_db_ingredients()` that still has `density=None`, decide: either populate it with a researched value (use USDA-style references; do not invent), or annotate inline that it's intentionally `None` because the ingredient is purely each-counted or mass-only. This guards the spec rule "If [density] is not available, conversion should be limited to the unit of measure used in the original recipe."

### 6. Seed Real Recipes Using Structured Segments

Replace the two empty-recipe seeds with structured rebuilds, and add the sourdough boule from the user's example as the canonical full-coverage seed.

**To-do:**
- [ ] In `backend/app.py:277-295` (`instantiate_db_recipes`) rewrite to produce three recipes. Each recipe creation must:
  1. `session.add(recipe); session.flush()` to materialize `recipe.id`.
  2. Create each `Recipe_Ingredient` row with explicit `recipe_id`, `ingredient_id`, `qty`, `unit`, `modifiers`, `order`; `session.add(ri); session.flush()` to materialize `ri.id`.
  3. Create each `RecipeInstruction` row with `recipe_id`, `order`, and `content=[...]` referencing the `ri.id` values from step (2). `text=None` (legacy column kept null).
  4. `session.commit()` at the end of each recipe.
- [ ] **Recipe A — Sourdough Boule** (verbatim transcription of the user's example, structured):
  - `Recipe(title="Sourdough Boule", recipe_kind_id=3, notes="Yields 2x loaves\nFull process 7 hrs. 2 hr active time\n50 min bake each + 20 min rest")`.
  - `Recipe_Ingredient` rows in this order: `flour, whole wheat 750g`, `flour, all-purpose 250g`, `water 800g 90F` (use `modifiers="90F"`), `salt, kosher 30g`, `yeast, active dry 7g`. Match the user's transcription exactly — `qty` numeric, `unit` as a string from `enums.massUnitsEnum.value`.
  - 6 `RecipeInstruction` rows whose `content` segments match the user's example verbatim (text + refs). Example for instruction 1 ("Autolyse 750g flour, whole wheat, 250g flour, AP, and 800g water, 90F. Rest 20-30 min."):
    ```python
    content=[
        {"t":"text","v":"Autolyse "},
        {"t":"ref","ri_id":<ri_flour_ww.id>},
        {"t":"text","v":", "},
        {"t":"ref","ri_id":<ri_flour_ap.id>},
        {"t":"text","v":", and "},
        {"t":"ref","ri_id":<ri_water.id>},
        {"t":"text","v":". Rest 20-30 min."},
    ]
    ```
    Repeat for instructions 2-6 — the user's example text is the source of truth.
- [ ] **Recipe B — Pancakes** (rebuild from `frontend/assets/database.ts:423-482`): use the existing mock ingredient list and three instructions, but author each instruction's `content` as segments with ref segments where amounts appear.
- [ ] **Recipe C — Steak and Potatoes**: author at least 4 instructions covering sear, baste, rest, plate; reference the steak and potato `Recipe_Ingredient` rows.
- [ ] Update `instantiate_db_meal_plan()` (app.py:310-348) if any `meal_plan` row points at a `recipe_id` whose seed order changed. Re-verify the FK targets match the new seed ordering before the file is saved.

### 7. Test Bootstrap + Unit Tests for the Renderer

The renderer is pure logic and ideal for testing. Bootstrap minimal pytest infra so this and future work has a verification harness. **TDD: write failing tests first, then implement (or refine) `render_canonical` to pass.**

**To-do:**
- [ ] Create `backend/conftest.py` with a single in-memory SQLite session fixture:
  ```python
  import pytest
  from sqlmodel import SQLModel, Session, create_engine

  @pytest.fixture
  def session():
      engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
      SQLModel.metadata.create_all(engine)
      with Session(engine) as s:
          yield s
  ```
  This must be loaded before the test runs imports any models — `conftest.py` at the `backend/` root ensures pytest discovers it.
- [ ] Create `backend/pytest.ini`:
  ```ini
  [pytest]
  testpaths = tests
  python_files = test_*.py
  ```
- [ ] Create `backend/tests/__init__.py` (empty) and `backend/tests/test_canonical_recipe.py`.
- [ ] **Red:** in `test_canonical_recipe.py` write `test_renders_three_headers_in_order(session)` that builds a `Recipe` with no ingredients and no instructions, calls `render_canonical(recipe)`, and asserts the output contains `Notes`, `Ingredients`, `Instructions` in that order (use `output.index("Notes") < output.index("Ingredients") < output.index("Instructions")`). Run `cd backend && pytest tests/ -v` — confirm it fails because section literals aren't emitted in empty cases yet, then adjust `render_canonical` to always emit headers.
- [ ] **Red → Green:** write `test_ingredients_section_uses_order_field(session)` — build a recipe with three `Recipe_Ingredient` rows whose `order` is reversed from insertion order; assert the rendered Ingredients section is sorted by `order`. Implement/refine renderer to pass.
- [ ] **Red → Green:** write `test_instruction_text_segment_passes_through(session)` — a single instruction with `content=[{"t":"text","v":"Knead 10 min."}]`. Assert exact string match.
- [ ] **Red → Green:** write `test_instruction_ref_segment_resolves_to_ingredient_line(session)` — instruction with `content=[{"t":"text","v":"Add "}, {"t":"ref","ri_id":<id>}, {"t":"text","v":" to bowl."}]`; assert the rendered output contains `750g flour, whole wheat` exactly.
- [ ] **Red → Green:** write `test_ref_qty_unit_override(session)` — same as above but with `{"t":"ref","ri_id":<id>,"qty":250,"unit":"g"}`; assert the rendered text uses the override (`250g`), not the row's qty (`750g`).
- [ ] **Red → Green:** write `test_unresolved_ri_id_raises(session)` — instruction references `ri_id=99999`; assert `render_canonical` raises `ValueError` with a message containing `99999`.
- [ ] Run `cd backend && pytest tests/ -v` and confirm all six tests pass.

### 8. Frontend: Render Segments + Fix Converter Bug

Update the TypeScript contract and the React components so the canonical view renders end-to-end with tap-to-convert.

**To-do:**
- [ ] In `frontend/types/MealPlanTypes.ts` add segment types after line 5:
  ```ts
  export interface InstructionTextSegment { t: 'text'; v: string; }
  export interface InstructionRefSegment { t: 'ref'; ri_id: number; qty?: number; unit?: string; }
  export type InstructionSegment = InstructionTextSegment | InstructionRefSegment;
  ```
  Extend `RecipeInstruction` (lines 49-54) to add `content?: InstructionSegment[];`. Keep `instruction?: string;` (legacy).
- [ ] Add `id: number` to the `RecipeIngredient` interface (lines 43-48) — needed for ref-segment lookup.
- [ ] Uncomment `<InstructionsList recipe={recipe} />` in `frontend/components/MealPlanner/RecipePanel/_RecipePanel.tsx` (currently commented at line 33). Delete the inline `<div>...recipeInstructions.map...</div>` block immediately below (lines around 36-43) — `InstructionsList` will own that rendering. Keep the `<p className="text-gray-300 mb-6">{recipe.notes}</p>` for the Notes section.
- [ ] Rewrite `frontend/components/MealPlanner/RecipePanel/InstructionsList.tsx`:
  - Fix the bug at line 11: map over `recipe.recipeInstructions`, not `recipe.recipeIngredients`.
  - Pass `recipe.recipeIngredients` down so `InstructionsListItem` can look up refs by `ri_id`.
  - Sort by `order` before mapping (`[...recipe.recipeInstructions].sort((a,b)=>a.order-b.order)`).
  - Use `<ol>` (ordered list) per the existing `_RecipePanel` markup; styling remains `list-decimal pl-5 space-y-2`.
- [ ] Rewrite `frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx`:
  - New props: `{ instruction: RecipeInstruction; recipeIngredients: RecipeIngredient[]; index: number }`.
  - Build `const refMap = useMemo(() => Object.fromEntries(recipeIngredients.map(ri => [ri.id, ri])), [recipeIngredients]);` once per item.
  - Render: for each segment in `instruction.content || []`, emit either a text span (`<span>{seg.v}</span>`) or `<IngredientUnitConverter recipeIngredient={refMap[seg.ri_id]} qtyOverride={seg.qty} unitOverride={seg.unit} />`. If `refMap[seg.ri_id]` is undefined, render the raw fallback text `"[unresolved ingredient]"` and `console.warn` once.
  - If `content` is missing/empty, fall back to rendering `instruction.instruction` (legacy plain text) to avoid breaking older fixtures.
- [ ] In `frontend/components/MealPlanner/RecipePanel/IngredientUnitConverter.tsx`:
  - **Fix the state-sharing bug noted at line 15.** The current implementation reads/writes shared module-level state — verify by reading the file; if `useState` is correctly scoped per-instance, the bug must be elsewhere (e.g., a key collision in the parent map). The fix path: ensure every `<IngredientUnitConverter>` instance has stable, instance-scoped `selectedQty`/`selectedUnit` state with `useState` *inside* the component, and that the parent passes a stable `key` (use `instruction.id` + segment index, not array index alone).
  - Add `qtyOverride?: number` and `unitOverride?: string` props. Initialize `selectedQty` from `qtyOverride ?? recipeIngredient.qty` and `selectedUnit` from `unitOverride ?? recipeIngredient.unit`.
  - Enforce the spec rule: if `density` is null **and** the original unit family differs from the requested unit, hide that option from the dropdown. Practically: when `density === undefined`, filter dropdown to only the same-family units (use `massUnits.includes(originalUnit)` to pick the family).
- [ ] After the FE work compiles cleanly (`npm run build` succeeds), start the dev server (`npm run dev`) and the backend (`cd backend && uvicorn app:app --reload --port 3000`); open `http://localhost:5173`, navigate to the meal planner, select the sourdough recipe, and verify:
  - The Notes section shows the multi-line yields/timing block.
  - The Ingredients section lists all 5 ingredients in the user's order.
  - The Instructions section renders all 6 steps with inline ingredient quantities as clickable spans.
  - Clicking `750g` on the flour reference opens the unit dropdown showing only mass units (`g`, `kg`, `ozm`, `lbm`); selecting `kg` converts to `0.75kg` *for that span only* (other instances unchanged).

### 9. Stub for Future AI Recipe Normalization

Add the endpoint contract so a future LLM-backed implementation can swap in without changing the frontend or the test surface. **No anthropic/openai SDK is added in this plan.**

**To-do:**
- [ ] In `backend/app.py` add `POST /recipe/draft`:
  - Request body: `{ "raw_text": str }` (define a `RecipeDraftRequest(BaseModel)` in `app.py`).
  - Response: `{ "title": str | None, "notes": str | None, "recipe_kind_id": int | None, "recipe_ingredients": list[RecipeIngredientCreate], "recipe_instructions": list[RecipeInstructionCreate], "warnings": list[str] }` (define `RecipeDraftResponse(BaseModel)`).
  - Implementation: deterministic best-effort parser in `backend/services/recipe_draft.py`. Split the input on the three literal headers `Notes`, `Ingredients`, `Instructions`; emit `warnings=["unrecognized section: <name>"]` for any other header found; emit `warnings=["ingredient text could not be parsed: '<line>'"]` for ingredient lines that don't match `^([\d./]+)\s*([a-zA-Z]+)?\s+(.+)$`. Instructions are emitted as a single text-segment per step (no ref-resolution yet — that's an LLM job). Do not raise; return what was parsed plus warnings.
- [ ] Add a test `backend/tests/test_recipe_draft.py` with `test_parses_user_example_into_three_sections()` — feed the user's sourdough example string in; assert `len(recipe_ingredients) == 5`, `len(recipe_instructions) == 6`, `warnings == []`.
- [ ] Document in a one-line code comment at the top of `recipe_draft.py`: this endpoint's response shape is the contract that a future LLM implementation must produce; the deterministic parser is a stopgap.

### 10. Verify All Tests Pass + End-to-End Smoke

No automated UI test suite exists yet, so frontend verification is manual via the dev server.

**To-do:**
- [ ] Run `cd backend && pytest tests/ -v` and confirm every test added in Steps 7 and 9 passes.
- [ ] Delete `backend/M4I.db`. Start the backend: `cd backend && uvicorn app:app --reload --port 3000`. Verify the lifespan seeds successfully (no `inStock` error, no FK errors, no JSON serialization errors on the new `content` column).
- [ ] Open `http://localhost:3000/docs`. Confirm `GET /recipe/{recipe_id}/canonical` is listed; invoke it for `recipe_id=1` (sourdough), `2` (pancakes), `3` (steak); confirm each response is plain-text markdown with three headers in the correct order and inline quantities resolved.
- [ ] `npm run build` — confirm `tsc -b` passes with the new `InstructionSegment` types and updated `RecipeIngredient.id`.
- [ ] `npm run dev` — open `http://localhost:5173`, open the meal planner, select each of the three seeded recipes, and exercise tap-to-convert on at least one quantity per recipe (e.g., `750g` flour in sourdough, `2 cup` flour in pancakes, `2 tbsp` butter in pancakes). Confirm only the tapped span updates, not all instances.
- [ ] Investigate and fix any failure before marking the plan finished.

## Status
finished: false
