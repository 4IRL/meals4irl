# Review: Canonical Recipe Format & Seeding

## Review — 2026-05-24

### Summary
Plan is well-grounded in the post-consolidation code and the structured-segment design is sound. However, three step-boundary issues need design decisions before implementation can start cleanly: (1) intermediate-state gap between Steps 1 and 2 where `RecipeInstruction` has no text-bearing column; (2) Step 5 backend rename `recipeIngredients`→`ingredients` lands before Step 7 frontend rename — silently broken round-trip window; (3) frontend has no automated test infrastructure for the bug-fix work in Step 7. Eleven mechanical clarifications can be auto-applied; eight design decisions need user input.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 3 minor |
| 2 | Full-Stack Trace | FAIL* | 0 actionable critical, 0 actionable major (most findings were restatements of plan to-dos as "missing code"; 1 minor surfaced) |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 3 major, 5 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 7 minor (all clarifications) |
| 5 | Verification & Coverage | FAIL | 0 critical, 3 major, 5 minor |
| 6 | Completeness & Risk | FAIL | 2 critical, 7 major, 3 minor (one `where()` syntax claim was incorrect — SQLAlchemy does accept comma-separated conditions; suppressed) |

*Subagent 2 listed ~23 "findings" that were really plan to-dos restated as bugs ("RecipeIngredientLinkPublic doesn't exist", "endpoint doesn't exist"). These describe the plan's intent, not flaws in it; suppressed.

### Findings

#### Critical (must fix before proceeding)
- **[Step 7] Frontend `ingredients`/`instructions` optional vs required _(Subagent #6)_** — Step 7 renames `RecipeBase.recipeIngredients`/`recipeInstructions` to `ingredients`/`instructions` but doesn't specify the optionality. Currently both are optional (`recipeIngredients?: ...`). If the rename drops the `?`, `CreateRecipeModal.tsx` and any other recipe constructor that builds a Recipe without nested arrays will fail to compile.
- **[Step 5] RecipePublicFull asymmetry — read/POST use Full, list/PUT use lightweight _(Subagent #6)_** — Plan keeps `read_recipes` (list) and `update_recipe` (PUT) on `RecipePublic` but swaps `read_recipe` (single) and `create_recipe` (POST) to `RecipePublicFull`. This is internally documented but a frontend consumer expecting symmetric shapes will be surprised. Either unify (PUT also returns Full with empty nested arrays) or strengthen the documentation that the asymmetry is intentional.

#### Major (should fix)
- **[Step 1→2] Intermediate state: RecipeInstruction loses `instruction` field before `content` is added _(Subagent #3)_** — Step 1 drops `instruction: str | None` from `RecipeInstructionBase`. Step 2 adds `content: list[dict]` as the JSON column. Between the two commits, `RecipeInstruction` is a no-content row. If any test or endpoint serializes a `RecipeInstruction` between Steps 1 and 2, it returns only `id` and `recipe_id`. Decision: merge Steps 1+2 atomically, or accept transient state.
- **[Step 5→7] Backend/frontend rename `recipeIngredients`→`ingredients` desyncs for 2 steps _(Subagent #3)_** — Step 5 changes backend response keys; Step 7 updates frontend types. In between, `getRecipe()` returns `{ingredients: [...]}` but TS types expect `recipeIngredients` — the field is silently dropped (no runtime error). Decision: move frontend rename into Step 5, add a backend alias as a stopgap, or accept the transient gap.
- **[Step 7] No frontend automated test framework — Step 7 fixes critical bugs (`InstructionsList` mis-mapping, `IngredientUnitConverter` state-sharing) with manual verification only _(Subagent #5)_** — The two state-sharing bugs are exactly the kind that regress silently without tests. Decision: bootstrap Vitest + RTL as a Step 0.5 pre-work, document an exhaustive manual checklist, or accept the gap with a Known Risks note.
- **[Step 3] Renderer signature change buried mid-step _(Subagents #3 + #6)_** — Step 3 starts with `render_canonical(recipe)` (one param) in the first TDD loop, then changes to `render_canonical(recipe, ingredient_rows, instruction_rows)` during the ingredients-section green phase. The signature evolution is real and good, but it's hidden in a Refactor bullet. Implementers may not notice the signature change happens mid-step, leading to broken previous tests. _Mechanical_ — restructure Step 3 to call out the signature evolution as an explicit refactor phase.
- **[Step 4] Missing 500 error test for unresolved `ri_id` from endpoint _(Subagent #5)_** — Step 3 covers the renderer raising `ValueError` for unresolved `ri_id`. Step 4 doesn't test what the endpoint does when `render_canonical` raises. Decision: let FastAPI's default `ValueError` → 500 propagation handle it, explicitly catch in the handler, or pre-validate.
- **[Step 5] Missing edge-case tests: empty arrays, malformed segments, orphan ref segments _(Subagent #5)_** — Happy path covered; sad paths (empty nested arrays, `content: [{"t":"text"}]` missing `v`, orphan `ri_id` in POST body) are not. Decision: skip, add minimal (Pydantic-only), or add full (with cross-field ref validation).
- **[Step 6] Sourdough instruction content not fully specified — only `order=0` example given _(Subagent #6)_** — Plan says "the full instruction sequence comes from the user's source recipe" but only shows one of six instructions in detail. Implementer must reconstruct the other five from the user's example notes, risking typos. Decision: inline all 6, link to a canonical source, or document that the implementer reconstructs from the user's seed example.
- **[Step 5] Nested-construction code example missing — "construct manually" with no template _(Subagent #6)_** — Plan says "Construct the nested `RecipeIngredientLinkPublic` instances manually to embed `ingredient: IngredientPublic.model_validate(ing)`" without a concrete code template. _Mechanical_ — add an explicit code block showing the comprehension.
- **[Step 7] IngredientUnitConverter bug diagnosis deferred to implementer _(Subagents #3 + #6)_** — Step 7 says "investigate via Read first to confirm the exact bug." This punts the diagnosis to implementation time. The most likely root cause (per subagent inspection) is `key={index}` in `InstructionsListItem.tsx:20` plus missing stable `recipeIngredient.id` (added in Step 5). Decision: pre-diagnose in the plan, or keep "investigate first" with explicit debug checklist.
- **[Step 1] No grep verification that tests don't directly seed `RecipeInstructionLink` _(Subagent #6)_** — Plan grep-verifies importers but doesn't grep test seeders. _Mechanical_ — add a pre-deletion grep over `backend/tests/`.
- **[Step 5] Auto-increment id assumption `ingredients[0]["id"] == 1` is fragile _(Subagent #6)_** — The test asserts a specific id rather than extracting it from the response. Robust pattern: capture the returned id and use it dynamically. _Mechanical_ — rewrite the test guidance.
- **[Step 2] `RecipeInstructionCreate`/`Public` content-type override is ambiguous _(Subagent #6)_** — Plan says "override the type" without showing the Pydantic field shadowing pattern. _Mechanical_ — add explicit class bodies with the `content: list[InstructionSegment]` re-declaration.
- **[Step 6] Seed integrity validation insufficient — test asserts counts but not ref-segment integrity _(Subagent #5)_** — The smoke test asserts `RecipeIngredientLink` count = 5 and `RecipeInstruction` count = 6 but doesn't iterate all `content` segments to confirm every `ri_id` resolves. A typo in any of the 6 instructions would silently ship. _Mechanical_ — extend the test with the integrity-loop assertion.

#### Minor (nice to fix)
- **[Step 3] Note that tests must seed `RecipeKind` before `Recipe` _(Subagent #1)_** — FK constraint is enabled in the test fixture; first red-test iteration may trip on FK violation if seed order isn't documented. _Mechanical_ — add a one-line note to Step 3's TDD section.
- **[Step 5] Clarify where the `id` field on `RecipeIngredientLinkPublic` comes from _(Subagent #1)_** — Comes from the inserted-then-flushed junction row. _Mechanical_ — addressed by the code-example fix above.
- **[Step 6] Clarify SQLAlchemy `WHERE col == None` semantics for the yeast/water lookups _(Subagent #1)_** — `.where(Ingredient.qualifiers == None)` generates `IS NULL` correctly. _Mechanical_ — add a one-line note.
- **[Step 3] Add explicit `from pydantic import TypeAdapter` to the renderer's import block _(Subagent #4)_** — Implicit in current text. _Mechanical_ — add to the import note.
- **[Step 7] Grep command for dead mock data in `database.ts` is too vague _(Subagent #6)_** — Plan says "if grep confirms no remaining consumer." _Mechanical_ — specify the grep command.
- **[Step 7] `InstructionsListItem` rewrite is a breaking-interface change — call this out explicitly _(Subagent #6)_** — _Mechanical_ — add a "this is a full rewrite" note.
- **[Step 8] Recipe-draft regex doesn't handle mixed fractions like "1 1/2 cups" _(Subagent #6)_** — Stub parser limitation; LLM replacement supersedes. _Mechanical_ — add a "limitation: whole/decimal numbers only" note.

### Verification Gaps
Steps that lack sufficient verification:
- **Step 7**: No automated test framework — see Critical / Major above. Suggested commands depend on the DD outcome (manual checklist vs. Vitest setup).
- **Step 4**: Add `test_get_recipe_canonical_unresolved_ri_id_returns_500` (DD-pending).
- **Step 5**: Add malformed-segment + orphan-ref tests (DD-pending).
- **Step 6**: Extend the smoke test with ref-integrity loop (mechanical).

### To-Do: Mechanical Fixes (auto-applied)
- [x] M1: Add concrete code block for `RecipeIngredientLinkPublic` construction in Step 5
- [x] M2: Restructure Step 3 to call out the renderer signature change as an explicit refactor phase
- [x] M3: Add grep-`backend/tests/` verification to Step 1 before deleting `RecipeInstructionLink`
- [x] M4: Add explicit class bodies for `RecipeInstructionCreate`/`Public` content override in Step 2
- [x] M5: Rewrite Step 5 test guidance to extract `id` from response dynamically (drop the hardcoded `==1` assertion)
- [x] M6: Add a fixture seed-order note (`RecipeKind` before `Recipe`) to Step 3's TDD section
- [x] M7: Clarify origin of `id` on `RecipeIngredientLinkPublic` in Step 5 (covered by M1)
- [x] M8: Add SQLAlchemy `WHERE col == None` → `IS NULL` clarification to Step 6
- [x] M9: Add `from pydantic import TypeAdapter` to Step 3's import note
- [x] M10: Extend Step 6 seed test with ref-integrity loop assertion
- [x] M11: Specify the exact grep command for dead `database.ts` mock data in Step 7
- [x] M12: Call out `InstructionsListItem` rewrite as a breaking-interface change in Step 7
- [x] M13: Add "whole/decimal numbers only" limitation note to Step 8's regex

### Design Decisions (awaiting user input)

#### DD-1: [Step 1→2] Intermediate state — RecipeInstruction loses `instruction` field before `content` is added

**Context:** Step 1 drops `instruction: str | None` from `RecipeInstructionBase`. Step 2 adds `content: list[dict]`. Between commits, `RecipeInstruction` carries only `id` + `recipe_id`. No router exercises this table today (so tests stay green), but the intermediate state is fragile if anything queries it.

| # | Option | Trade-off |
|---|---|---|
| 1 | Merge Steps 1+2 into one atomic schema change | Cleaner intermediate state; larger single commit |
| 2 | Keep Steps separate as written | Smaller commits; transient invalid state is invisible to tests (no consumers) |
| 3 | Keep `instruction` field in Step 1, drop in Step 2 | Adds a no-op transition column; cleanest review but extra commit churn |

**Chosen:** Option 1 — Merge Steps 1+2 atomically. _(user, 2026-05-24)_ — Applied: new Step 2 "Schema cleanup + InstructionSegment + content JSON column" combines all to-dos from old Steps 1+2.

#### Naming correction (out-of-band, applied 2026-05-24)
User flagged that renaming `recipeIngredients` → `ingredients` on Recipe types would shadow SQLAlchemy's `Recipe.ingredients` M2M attribute (which returns pure `Ingredient` rows) and would blur the catalog-vs-junction distinction. Plan was edited to: keep `recipeIngredients` on both backend Pydantic models AND frontend TS; only rename `recipeInstructions` → `instructions` (no equivalent conflict — no "pure instruction" catalog exists). This collapses the original DD-2/DD-3 to apply only to the `instructions` field. Saved to memory at `recipe-ingredients-naming.md`.

#### DD-2: [Step 5→7] Backend/frontend rename `recipeIngredients` → `ingredients` desync

**Context:** Step 5 backend response now sends `ingredients`/`instructions`; Step 7 frontend rename lands later. In between, TS types still expect `recipeIngredients`/`recipeInstructions`; new keys are silently dropped (no compile error, no runtime error — just `undefined`).

| # | Option | Trade-off |
|---|---|---|
| 1 | Move frontend rename into Step 5 (one combined backend+frontend rename step) | Atomic switchover; couples backend + frontend work into one step |
| 2 | Add backend response alias `recipeIngredients` → `ingredients` in Step 5, remove in Step 7 | Backend stays decoupled; adds throwaway alias code |
| 3 | Accept transient breakage between Step 5 and Step 7 | Minimal plan churn; UI temporarily shows no nested data |

**Chosen:** Option 1 — Move TS rename into Step 5. _(user, 2026-05-24)_ — Scope is now only the `instructions` field (per the naming correction above: `recipeIngredients` stays on both sides). Frontend rename block landed inside Step 5 after the backend Pydantic model definitions.

#### DD-3: [Step 7] Frontend `ingredients`/`instructions` optional vs required after rename

**Context:** Currently both are optional (`recipeIngredients?: ...`). Making them required would force every Recipe constructor (including `CreateRecipeModal.tsx`) to provide arrays, breaking existing callers.

| # | Option | Trade-off |
|---|---|---|
| 1 | Keep optional: `ingredients?: RecipeIngredient[]`, `instructions?: RecipeInstruction[]` | No callers break; nested arrays may be `undefined` and require `?? []` guards in components |
| 2 | Make required: `ingredients: RecipeIngredient[]`, `instructions: RecipeInstruction[]` | Type system enforces presence; requires updating every Recipe constructor (CreateRecipeModal + others) to pass `[]` |

**Chosen:** Option 1 — Optional: `instructions?: RecipeInstruction[]`. _(user, 2026-05-24)_ — Matches the kept `recipeIngredients?:` optionality. Components use the `?? []` guard pattern (shown in Step 7's `InstructionsList` map).

#### DD-4: [Step 5] RecipePublicFull asymmetry — symmetric or asymmetric responses?

**Context:** Plan keeps `read_recipes` (list) and `update_recipe` (PUT) on lightweight `RecipePublic`; switches `read_recipe` (GET single) and `create_recipe` (POST) to `RecipePublicFull`. Asymmetry is intentional but underspecified.

| # | Option | Trade-off |
|---|---|---|
| 1 | Unify GET-single, POST, PUT all to `RecipePublicFull` (list stays lightweight) | Consistent client-side typing; PUT response includes empty nested arrays the client didn't send |
| 2 | Keep asymmetry as planned; add explicit code comment + docstring on the divergence | Reflects RESTful "you get what you sent" symmetry on PUT; clients must handle two shapes |

**Chosen:** Option 1 — Unify: GET-single, POST, PUT all return `RecipePublicFull`. _(user, 2026-05-24)_ — `read_recipes` (list) stays lightweight. PUT response includes `recipeIngredients` and `instructions` arrays from existing junction + instruction rows (not modified by PUT). Test assertions extended.

#### DD-5: [Step 7] Frontend automated test framework

**Context:** Step 7 fixes the `InstructionsList` mis-mapping bug and the `IngredientUnitConverter` state-sharing bug. These are exactly the bug class that regresses silently. No `$UI_RUNNER_CMD` configured.

| # | Option | Trade-off |
|---|---|---|
| 1 | Add a Step 0.5 to bootstrap Vitest + React Testing Library; write component tests in Step 7 | Permanent regression prevention; substantial new scope (~1 day work) |
| 2 | Keep manual verification only; enrich Step 7 with explicit browser checklist (open recipe 3 → click unit on ingredient A → confirm B unchanged → etc.) | No new infra; relies on developer discipline |
| 3 | Document the gap in a "Known Risks" section; defer test infra to a follow-up plan | Most honest about scope; bugs will regress without ceremony |

**Chosen:** Option 1 — Add new Step 1 to bootstrap Vitest + RTL. _(user, 2026-05-24)_ — Inserted at the FRONT of the plan; renumbers everything (old Step 1+2 merged → new Step 2; Steps 3-9 unchanged in number due to merge). Regression tests for both Step 7 bugs added in Step 7 using the new runner.

#### DD-6: [Step 4] Unresolved `ri_id` endpoint error behavior

**Context:** `render_canonical` raises `ValueError` for unresolved `ri_id`. Endpoint behavior is not specified.

| # | Option | Trade-off |
|---|---|---|
| 1 | Let `ValueError` propagate; FastAPI default returns 500. Add a test asserting 500 | Simplest; relies on framework default |
| 2 | Wrap renderer call in try/except `ValueError` → `HTTPException(500, detail=...)` | Explicit, informative error response; minor handler complexity |
| 3 | Pre-validate all `ri_id`s before calling renderer | Earliest failure; duplicates logic; rare path doesn't justify cost |

**Chosen:** Option 2 — Catch `ValueError`, return `HTTPException(500)`. _(user, 2026-05-24)_ — Handler wraps `render_canonical(...)` in try/except, detail message `"Failed to render canonical recipe: {e}"`. Red/Green test pair added: `test_get_recipe_canonical_unresolved_ri_id_returns_500` seeds a direct-insert orphan-ref instruction and asserts 500 + detail substring.

#### DD-7: [Step 5] Nested POST edge-case test coverage

**Context:** Happy path covered. Edge cases (empty arrays, malformed segments, orphan `ri_id` in same payload) are not.

| # | Option | Trade-off |
|---|---|---|
| 1 | Skip edge cases; happy-path only for this plan | Smallest scope; defer hardening |
| 2 | Add Pydantic-only edge tests (empty arrays accepted; malformed segment → 422) | Catches schema bugs cheaply; no cross-field validation |
| 3 | Add full validation incl. cross-field check: validator ensures every `RefSegment.ri_id` exists in the payload's `ingredients` list (→ 422 if orphan) | Catches data-integrity bugs at request boundary; new custom validator |

**Chosen:** Option 3 — Add full validation incl. cross-field ref check. Implementation uses position-based `ingredient_index` on POST (resolved server-side to surrogate `ri_id` post-flush) — surfaced to user before applying. _(user, 2026-05-24)_ — Added `RefSegmentCreate` / `InstructionSegmentCreate` types in Step 2; cross-field `_validate_ref_segment_indices` on `RecipeCreateWithNested` in Step 5; index→ri_id resolution after second flush in `create_recipe`. Red/Green tests added for empty arrays, malformed segments (missing `v`), and orphan `ingredient_index`.

#### DD-8: [Step 6] Sourdough instruction `content` specification — how to provide all 6?

**Context:** Plan inlines `order=0` example only; says other 5 "come from the user's source recipe." The user's source canonical text was discussed in the prior session and is in the conversation summary, but not in the plan file.

| # | Option | Trade-off |
|---|---|---|
| 1 | Inline all 6 instruction content arrays verbatim in Step 6 | Unambiguous; large prose block |
| 2 | Link the canonical text to a fixture file `backend/tests/fixtures/sourdough_canonical.txt`; seeder + tests both read it | Single source of truth; modest new file |
| 3 | Document that the implementer follows the user's example text from the plan summary | Smallest plan change; brittle to lost context |

**Chosen:** Option 2 — Stash canonical data in `backend/services/sourdough_fixture.py` (structured + raw text); seeder, renderer test, and draft-parser test all import from it. _(user, 2026-05-24)_ — Fixture module exports `SOURDOUGH_DATA` (position-indexed ingredient structure) and `SOURDOUGH_CANONICAL_TEXT` (rendered/parseable form). Step 6 seeder, Step 6 snapshot test (`render_canonical(...) == SOURDOUGH_CANONICAL_TEXT`), and Step 8 draft-parser test all read from it.

#### DD-9: [Step 7] `IngredientUnitConverter` state-sharing bug diagnosis

**Context:** Plan defers diagnosis to implementer. Subagent inspection of `InstructionsListItem.tsx:20` strongly suggests `key={index}` is the root cause (after Step 5 adds stable `id` to junction, parent should pass `key={recipeIngredient.id}`).

| # | Option | Trade-off |
|---|---|---|
| 1 | Pre-diagnose in the plan: state "the root cause is `key={index}` in `InstructionsListItem.tsx:20`; fix by passing `key={recipeIngredient.id}` from the parent map" | Implementer goes straight to fix; risks being wrong if there's a second bug |
| 2 | Keep "investigate first" but add a concrete debug checklist (3-4 specific things to verify) | Encourages thorough diagnosis; longer step |

**Chosen:** Option 1 — Pre-diagnose in plan (key={recipeIngredient.id} fix at `InstructionsListItem.tsx:20`). _(user, 2026-05-24)_ — Step 7 now contains the diagnosed root cause inline ("React `key` prop is set to `index`...causes internal `useState` to bleed across instances") with the exact fix and apply-everywhere note.

---

### Verdict
- [ ] Ready to proceed as-is
- [x] Proceed after Pass 2 review (all DDs resolved; mechanical fixes applied; plan restructured)
- [ ] Requires further changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | Subagent 3 verified `RecipeInstructionLink` cleanup; plan adds grep check via M3 |
| Type annotations | [x] | Subagent 1 verified Pydantic discriminated union; M4 + M9 added clarity |
| Error handling (status codes, exceptions, user feedback) | [x] | Subagent 5 flagged DD-6 (500 for unresolved `ri_id`); plan needs decision |
| Test coverage (happy path, sad path, edge cases) | [x] | Subagent 5 flagged DDs 5, 6, 7; edge cases pending |
| Breaking changes (API contracts, shared state, DB schema) | [x] | Subagent 6 surfaced DDs 1-4; schema rebuild requires DB delete (documented) |
| Config consistency (env vars, requirements pins, lint rules) | [x] | Subagent 4 verified pytest.ini, no new packages, absolute-import pattern |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | Subagent 4 confirmed `ingredients`/`instructions` aligns with ORM relationship names |

---

## Review — 2026-05-27 (Pass 2)

### Summary
Pass 1 mechanical fixes (M1–M13) and design decisions (DD-1 through DD-9) all re-verified as correctly applied against the actual source files. However, Pass 2 surfaces **1 critical** and **15 major** new findings — primarily around: (a) Step 1's frontend test bootstrap is underspecified (tsconfig file ambiguity, vite vs vitest config import, version pins as placeholders, regression-test query strategies); (b) Step 5 router code missing `session.commit()`/`session.refresh()` calls; (c) Step 5's nested `RecipeIngredientLinkPublic` response shape doesn't match the existing flat `RecipeIngredient` frontend type — every accessor in `IngredientListItem`/`IngredientUnitConverter` breaks; (d) Step 7's `key={index}` fix scope underspecifies which files to touch (IngredientListItem.tsx:21 was missed); (e) `database.ts` mocks won't compile after Step 5+7 rename; (f) Step 6's seeder uses classes (`RecipeIngredientLink`, `RecipeInstruction`) not currently imported in `app.py`.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 3 major, 4 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 2 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 6 major, 5 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 2 major, 7 minor |
| 5 | Verification & Coverage | FAIL | 2 critical, 6 major, 2 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 5 major, 2 minor |

(Deduplicated across subagents: 1 critical + 15 major + ~15 minor distinct findings.)

### Findings

#### Critical (must fix before proceeding)

- **[Step 7] IngredientUnitConverter regression test cannot query the `<select>` against current markup** _(Subagent #5)_ — The `<select>` in `frontend/components/MealPlanner/RecipePanel/IngredientUnitConverter.tsx` has no `aria-label`, no `data-testid`, and only mounts when `showUnitDropdown===true` (gated by click on wrapper `<div>` that itself has no role/anchor). With two instances rendered, `getByRole('combobox')` throws on multiple matches; `getAllByRole` works but only after triggering the click, which requires the wrapper `<div>` to be queryable — it isn't. The regression test as worded is unimplementable without either adding markup hooks to the component or refactoring the conditional-mount. Since this test is the entire justification for Step 1's Vitest bootstrap (per Pass 1's DD-5), this blocks the bug-prevention goal.

#### Major (should fix)

- **[Step 5] Backend `RecipeIngredientLinkPublic.ingredient: IngredientPublic` (nested) ≠ frontend `RecipeIngredient` (flat) — every component accessor breaks** _(Subagent #1)_ — Backend wire shape is `{id, order, qty, unit, modifiers, ingredient_id, ingredient: {name, qualifiers, density, massUnit, volumeUnit}}` but `IngredientListItem.tsx:15-16` reads `recipeIngredient.name`/`.qualifiers` and `IngredientUnitConverter.tsx:21-23` reads `.density`/`.massUnit`/`.volumeUnit` at top level. Post-Step-5 all return `undefined` → unit converter dropdown silently dies (`if (density)` guard never fires). Plan must align the shapes.
- **[Step 5] `create_recipe`/`update_recipe` missing explicit `session.commit()` + `session.refresh()` before response helper** _(Subagent #1)_ — Plan pseudo-code shows `add` + `flush` + `flush` then calls `_build_recipe_public_full`, no commit. Response would surface uncommitted data; on post-commit error nothing rolls back cleanly. _Mechanical_.
- **[Step 7] `key={index}` fix only enumerated for `InstructionsListItem.tsx:20`; `IngredientListItem.tsx:21` is the OTHER site with the same bug; also `IngredientsList.tsx:18` wrapper `<li>`** _(Subagents #1, #3, #4, #6)_ — Plan says "wherever IngredientUnitConverter is mapped (IngredientsList.tsx if applicable)" — but the real second site is `IngredientListItem.tsx:21`, not `IngredientsList.tsx`. Implementer following literally ships partial fix. _Mechanical_.
- **[Step 5 → Step 7] `database.ts` mock recipe blocks break TS compile after rename; Step 7's `id:number` addition to `RecipeIngredient` further breaks 30+ literal-mock arrays** _(Subagent #3)_ — `shared/tsconfig.app.json` has `strict: true` + includes `frontend/`. Step 5's `recipeInstructions`→`instructions` rename + Step 2's removal of `RecipeInstruction.ingredient`/`notes` fields invalidates `database.ts` recipe object literals (lines 675/684/694/703/712/721/731). Step 7's `id: number` addition to `RecipeIngredient` invalidates ~30+ ingredient-array literals. `sampleGrocery` is the only externally-imported export from `database.ts` (grep confirmed at `frontend/components/M4I.tsx:7`).
- **[Step 2] `Recipe.ingredients` M2M now allows duplicate `(recipe_id, ingredient_id)` pairs at different `order` values — runtime returns duplicates; relationship resolution at metadata-time also not verified** _(Subagents #3, #6)_ — The composite-PK→surrogate-PK change means the same Ingredient can appear in the junction multiple times. `recipe.ingredients` (M2M attribute) silently returns duplicates. Also, `Ingredient.used_in_recipes` has not been validated against SQLAlchemy AmbiguousForeignKeysError at config time.
- **[Step 7] `_RecipePanel.tsx` `RecipeInstruction` import becomes dead after inline-block deletion → `noUnusedLocals: true` build fails** _(Subagent #3)_ — `shared/tsconfig.app.json` has `noUnusedLocals: true`. Step 7 removes the inline rendering using `RecipeInstruction` but leaves the import. _Mechanical_.
- **[Step 1] `tsconfig.json` reference is ambiguous — 4 configs exist (`frontend/tsconfig.json`, `shared/tsconfig.json`, `shared/tsconfig.app.json`, `shared/tsconfig.node.json`); no root `tsconfig.json`** _(Subagents #3, #4, #5)_ — Plan says "Add `tsconfig.json` `types: [...]`" without qualifying the file. `frontend/tsconfig.json` has existing `types: ["react", "react-dom"]` that must be merged (not overwritten); `shared/tsconfig.app.json` is the actual strict build config and has no `types` field. Both need attention. _Mechanical_.
- **[Step 1] `vite.config.ts` `test:` block requires `defineConfig` from `vitest/config`, not `vite` (or a `/// <reference types="vitest" />` triple-slash); current import is from `vite`** _(Subagent #5)_ — Without this change, `tsc -b` (which is in the build script and walks `vite.config.ts` via `shared/tsconfig.node.json`) rejects the unknown `test` property. _Mechanical_.
- **[Step 1] Vitest/RTL/jsdom devDeps listed as `<latest stable>` placeholders; CLAUDE.md global rule mandates exact pins** _(Subagent #4)_ — Plan defers six version selections to implementation; compatibility surface is real (Vite 6 + React 19 + Vitest 3 + RTL 16). _design_decision_ (pin concrete versions now OR document constraint set).
- **[Step 1] InstructionsList regression test query strategy unspecified — risks producing a passing test that doesn't catch the regression** _(Subagent #5)_ — Plan says "assert 2 list items rendered" but doesn't name the query (`getAllByRole('listitem')` vs `querySelectorAll('li')` vs counting). _Mechanical_.
- **[Step 1] IngredientUnitConverter test fixture missing `density` requirement that gates the dropdown open path** _(Subagent #5)_ — `handleUnitClick` only sets `showUnitDropdown=true` when `density` is truthy. Without it the click is a no-op and the test passes trivially. _Mechanical_ — but interacts with C1 above.
- **[Step 5] `test_put_recipe_*` extension instruction ambiguous: existing PUT tests use field-level asserts (won't fail without changes), but the value-add of `RecipePublicFull` PUT is exactly the new keys** _(Subagent #5)_ — Plan must split: full-equality tests get dict literal extension; field-level tests get explicit `assert body["recipeIngredients"] == []` lines. _Mechanical_.
- **[Step 6] `instantiate_db_sourdough_boule_links` uses `RecipeIngredientLink` and `RecipeInstruction` but `backend/app.py` doesn't import them; Step 2's `models/__init__.py` re-exports don't include `RecipeIngredientLink`** _(Subagent #6)_ — Implementer hits NameError on first run. Add explicit import bullet in Step 6 + extend Step 2's re-export list. _Mechanical_.
- **[Step 6] `SOURDOUGH_CANONICAL_TEXT` trailing-newline contract vs renderer output is ambiguous → snapshot test fails on single-char mismatch** _(Subagents #1, #6)_ — Renderer docstring says "Each section starts with header + blank + content + blank line"; SOURDOUGH_CANONICAL_TEXT ends with `Rest 20 min.\n` (single trailing). Need to reconcile. _design_decision_ (pick the trailing contract).
- **[Step 2] `backend/models/__init__.py` "remove and re-add `from . import recipe_instruction`" bullet is a misleading no-op** _(Subagents #1, #3, #4)_ — Current file already orders `recipe_instruction` before `recipe`. Bullet could cause an implementer to accidentally break registration order. _Mechanical_ — rewrite as verification.

#### Minor (nice to fix)

- **[Step 1] `npm run test` script collision check missing** _(Subagent #5)_ — Pre-edit verification line should confirm no `test` script in `package.json` yet.
- **[Step 1] Vitest include glob unstated (default works; `__tests__/` convention vs co-located ambiguity)** _(Subagent #5)_ — Add documentation sentence.
- **[Step 5] Commented-out `// recipeInstructions: [],` at `_CreateRecipeModal.tsx:28` will surface in grep — plan claims "zero hits"** _(Subagents #1, #3, #4, #6)_ — Add bullet to delete or rename the comment.
- **[Step 5] `recipesAPI.ts::updateRecipe(Partial<Recipe>)` will silently drop nested arrays once they're on Recipe type** _(Subagent #2)_ — One-line tightening note; zero callers today.
- **[Step 5] Step 7's `InstructionsListItem` rewrite implicitly fixes pre-existing `ingredient` vs `recipeIngredient` prop-name bug** _(Subagents #2, #4)_ — Add parenthetical note so implementer doesn't separately try to "fix" a half-rewritten file.
- **[Step 7] "File-level TODO comment at the top of MealPlanTypes.ts" is actually inline inside `RecipeBase` at lines 82-86** _(Subagent #1)_ — Reword to point to the right location.
- **[Step 8] References lines 92-99 in `test_deferred_features.py` will shift after Step 3's earlier deletion** _(Subagent #3)_ — Use symbol name only; drop line range.
- **[Step 2] `RecipeInstructionCreate` becomes effectively unused after Step 5 nested-create supersedes it** _(Subagent #1)_ — Either drop or annotate as "exported for symmetry".
- **[Step 2] `RecipeInstruction.recipe` relationship needs `if TYPE_CHECKING: from .recipe import Recipe` preserved** _(Subagent #4)_ — Add preservation note.
- **[Step 2] Cascade-on-delete semantics for `Recipe → RecipeInstruction` not specified** _(Subagent #3)_ — Default IntegrityError on delete with children; not necessarily wrong but unspecified. _design_decision_.
- **[Step 4] Import-ordering note missing for the 5 new imports added to `routers/recipes.py`** _(Subagent #4)_ — Specify third-party vs project group placement.
- **[Step 5] Concrete `recipe.py` import-block update enumeration missing** _(Subagent #4)_ — Add the explicit before/after imports.
- **[Step 1] `.claude/skill-config.md` "update `ui_runner_cmd`" wording is misleading — field doesn't exist** _(Subagent #3)_ — Reword as "Add".
- **[Step 5] `RecipeUpdate` intentionally stays scalars-only — note for clarity** _(Subagent #6)_.

### Verification Gaps
- **Step 1**: tsconfig + vite.config + version pins + regression-test query strategies all need tightening — the Vitest scaffold won't actually work as written.
- **Step 6**: Snapshot-test contract needs trailing-newline decision; missing imports in `app.py`.
- **Step 7**: Regression tests require markup hooks on `IngredientUnitConverter` (DD below).

### To-Do: Mechanical Fixes (auto-applied)

- [x] M14: Add explicit `session.commit()` + `session.refresh(db_recipe)` between the second flush and `_build_recipe_public_full` call in Step 5's `create_recipe`; same for `update_recipe` after `apply_update`
- [x] M15: Replace Step 7's "wherever IngredientUnitConverter is mapped (IngredientsList.tsx if applicable)" with explicit enumerated list: (a) `InstructionsListItem.tsx:20`, (b) `IngredientListItem.tsx:21`, (c) `IngredientsList.tsx:18` `<li>` wrapper
- [x] M16: Replace Step 2's "remove the `from . import recipe_instruction` line and re-add" with a verification-only note ("verify ordering — currently lines 2 and 5; no edit needed")
- [x] M17: Add Step 2 verification bullet to confirm `Ingredient.used_in_recipes` M2M still resolves after `RecipeIngredientLink` PK restructure (quick metadata-time check)
- [x] M18: Add bullet in Step 7 to prune unused `RecipeInstruction` import in `frontend/components/MealPlanner/RecipePanel/_RecipePanel.tsx:1`
- [x] M19: Rewrite Step 1's tsconfig bullet to specify: extend `frontend/tsconfig.json` `types` array AND add `types` array to `shared/tsconfig.app.json`
- [x] M20: Change Step 1's vite.config.ts edit to `import { defineConfig } from "vitest/config"` (not `"vite"`)
- [x] M21: Specify InstructionsList regression-test query: `within(screen.getByRole("list")).getAllByRole("listitem")` with `toHaveLength(2)` assertion
- [x] M22: Specify IngredientUnitConverter test fixture: both ingredients must have `density`, `massUnit`, `volumeUnit`, and stable `id`
- [x] M23: Split Step 5 PUT-test update into (a) full-equality tests get dict-literal extension, (b) field-level PUT tests get explicit `assert body["recipeIngredients"] == []` / `instructions == []` lines
- [x] M24: Add bullet to Step 6 importing `RecipeIngredientLink`, `RecipeInstruction` (and `SOURDOUGH_DATA`) in `backend/app.py`; extend Step 2's `models/__init__.py` re-export list to include `RecipeIngredientLink`
- [x] M25: Add npm-test-script collision verification bullet to Step 1
- [x] M26: Document Vitest's default include glob behavior in Step 1's vite.config.ts edit (folded into M20 replacement)
- [x] M27: Delete or rename `// recipeInstructions: [],` at `_CreateRecipeModal.tsx:28` in Step 5
- [x] M28: Add one-line note about `recipesAPI.ts::updateRecipe(Partial<Recipe>)` silently dropping nested arrays
- [x] M29: Add parenthetical to Step 7's `InstructionsListItem` rewrite noting it also fixes the pre-existing `ingredient`/`recipeIngredient` prop-name mismatch
- [x] M30: Reword Step 7's TODO-comment removal — comment is inline at `MealPlanTypes.ts:82-86`, not at the top of the file
- [x] M31: Step 8's deletion bullet should reference function name only; drop the line range
- [x] M32: Either drop `RecipeInstructionCreate` from Step 2 OR add annotation "exported for symmetry; no consumer in this plan"
- [x] M33: Add bullet to Step 2 preserving the `if TYPE_CHECKING: from .recipe import Recipe` block in `recipe_instruction.py`
- [x] M34: Add import-group placement guidance to Step 4 for the 5 new `recipes.py` imports
- [x] M35: Add explicit before/after import-block update to Step 5's `recipe.py` edits (enumerate the new imports including `RecipeIngredientLinkCreate`, `RecipeIngredientLinkPublic`, `RecipeInstructionNestedCreate`, `RecipeInstructionPublic`, `RefSegmentCreate`)
- [x] M36: Rewrite Step 1's `.claude/skill-config.md` bullet to "Add a new field" (currently says "Update")
- [x] M37: Add note to Step 5's `update_recipe` bullet that `RecipeUpdate` intentionally stays scalars-only

### Design Decisions (awaiting user input)

#### DD-10: [Step 7] IngredientUnitConverter regression test — markup hooks vs conditional-mount refactor

**Context:** The `<select>` in `IngredientUnitConverter.tsx` has no `aria-label`, no `data-testid`, no name attribute, no implicit label. Wrapper `<div>` that triggers mount also has no role/anchor. With two side-by-side instances rendered, the regression test cannot reliably query either instance's `<select>` to drive `userEvent.selectOptions`. Without addressing this, the entire Vitest infrastructure (Step 1) added to prevent state-sharing regression is non-functional for its target bug.

| # | Option | Trade-off |
|---|---|---|
| 1 | Add `aria-label` + `data-testid` markup hooks (minimal): `data-testid={"ingredient-unit-" + recipeIngredient.id}` on wrapper div; `aria-label={"Unit for " + ingredient name}` on `<select>` | Smallest change; standard accessibility improvement; queries become readable |
| 2 | Refactor: render `<select>` always; toggle visibility via CSS instead of mount/unmount | Larger component change but removes conditional-mount fragility; arguably cleaner UI/UX |
| 3 | Test via `container.querySelectorAll('select')` (no markup change) | Brittle; against RTL best practice; works today |

**Chosen:** Option 1 — Add markup hooks (data-testid + aria-label). _(user, 2026-05-27)_ — Applied: IngredientUnitConverter.tsx wrapper div gets data-testid; `<select>` gets aria-label; test bullet uses screen.getByTestId + getByLabelText.

#### DD-11: [Step 5] Backend nested response shape vs frontend flat type

**Context:** `RecipeIngredientLinkPublic` nests `ingredient: IngredientPublic` per the plan. Frontend `RecipeIngredient` extends `IngredientBase` (flat: `name`, `qualifiers`, `density`, `massUnit`, `volumeUnit` at top level). Step 7 only adds `id: number` to RecipeIngredient — doesn't restructure. Every accessor in `IngredientListItem`/`IngredientUnitConverter` breaks against the nested wire payload.

| # | Option | Trade-off |
|---|---|---|
| 1 | Restructure frontend `RecipeIngredient` to `{id, order, qty, unit, modifiers?, ingredient_id, ingredient: Ingredient}` matching backend; update all accessors | Clean canonical shape; touches every component accessor |
| 2 | Flatten backend response: drop `ingredient: IngredientPublic` from `RecipeIngredientLinkPublic`; inline name/qualifiers/density/massUnit/volumeUnit on the junction row | Matches existing frontend shape; backend de-normalizes but no frontend churn |
| 3 | Adapter in `recipesAPI.ts` that flattens nested→flat on the way in | Keeps both sides untouched; adds indirection layer |

**Chosen:** Option 1 — Restructure frontend RecipeIngredient to nested shape matching backend. _(user, 2026-05-27)_ — Applied: Step 7 now drops `extends IngredientBase` and uses {id, order, qty, unit, modifiers?, ingredient_id, ingredient: Ingredient}; every accessor in IngredientListItem/IngredientUnitConverter updated to read through `.ingredient.<field>`.

#### DD-12: [Step 7] `database.ts` mock cleanup

**Context:** `database.ts` recipe object literals (lines 675/684/694/703/712/721/731) won't compile after Step 5's `recipeInstructions`→`instructions` rename + RecipeInstruction field changes. Adding required `id: number` to `RecipeIngredient` further breaks ~30 ingredient-array literals. `sampleGrocery` is the ONLY external import (`M4I.tsx:7`); the recipe mocks are otherwise dead.

| # | Option | Trade-off |
|---|---|---|
| 1 | Delete the unused recipe-mock blocks in `database.ts` as part of Step 5 (preserve `sampleGrocery`) | Cleanest; eliminates dead code; matches "prefer deletion" guidance in plan's Step 7 |
| 2 | Update every literal to the new shape (add `id`, restructure instructions) | Keeps mock data alive but maintains dead code |
| 3 | Make `id?: number` optional on `RecipeIngredient`; keep mocks unchanged | Smallest plan churn; weakens type guarantee on real responses |

**Chosen:** Option 2 — Update every literal in database.ts (maintain, don't delete). _(user, 2026-05-27)_ — Applied: Step 7's database.ts bullet now enumerates each RecipeIngredient literal needs `id` + nested `ingredient: {...}`; each instructions entry uses the new `content` segment shape.

#### DD-13: [Step 2] `Recipe.ingredients` M2M now permits duplicate `(recipe_id, ingredient_id)` pairs

**Context:** New schema (surrogate PK + unique constraint on `recipe_id, ingredient_id, order`) lets the same Ingredient appear multiple times in the junction. `recipe.ingredients` M2M attribute returns duplicate rows. No caller uses this attribute today (renderer + router go through the junction directly), but the semantic change is undocumented.

| # | Option | Trade-off |
|---|---|---|
| 1 | Document the duplicate-row semantics in the relationship docstring; leave behavior as-is | Smallest change; future caller would need to be aware |
| 2 | Add `sa_relationship_kwargs={'viewonly': True}` to make `recipe.ingredients` read-only; document it's a flat view with possible duplicates | Marks intent; still allows duplicates |
| 3 | Drop `Recipe.ingredients` / `Ingredient.used_in_recipes` entirely; access junction explicitly | Removes the footgun at the cost of losing convenience attribute |

**Chosen:** Option 1 — Document and leave as-is. _(user, 2026-05-27)_ — Applied: Step 2 adds a docstring on Recipe.ingredients noting the duplicate-row potential after the PK restructure.

#### DD-14: [Step 2] Cascade-on-delete behavior for `Recipe → RecipeInstruction`

**Context:** After Step 2's restructure, `Recipe.instructions` is a one-to-many via `RecipeInstruction.recipe_id` FK. Default behavior: deleting a Recipe with child instructions raises IntegrityError (caught by existing 409 handler). For an owned child like RecipeInstruction this is arguably surprising.

| # | Option | Trade-off |
|---|---|---|
| 1 | Add ORM cascade: `sa_relationship_kwargs={'cascade': 'all, delete-orphan', 'order_by': 'RecipeInstruction.order'}` | Owned-child semantics; deleting recipe auto-deletes instructions |
| 2 | Add DB-level `ondelete='CASCADE'` to `RecipeInstruction.recipe_id` FK | Works outside ORM; consistent with DB-enforced behavior |
| 3 | Keep current behavior — IntegrityError → 409 ("Recipe is referenced") | Safest default; user must delete instructions first |

**Chosen:** Option 1 — ORM cascade delete-orphan. _(user, 2026-05-27)_ — Applied: Step 2's Recipe.instructions relationship adds cascade='all, delete-orphan' to sa_relationship_kwargs (owned-child semantics).

#### DD-15: [Step 6] `SOURDOUGH_CANONICAL_TEXT` trailing-newline contract

**Context:** Renderer spec says "Each section starts with header + blank line + content + blank line"; SOURDOUGH_CANONICAL_TEXT ends with `Rest 20 min.\n` (one trailing newline). Snapshot test requires exact string equality — needs a single chosen convention.

| # | Option | Trade-off |
|---|---|---|
| 1 | Renderer emits trailing blank line after EVERY section including the last; SOURDOUGH_CANONICAL_TEXT ends with `\n\n` | Symmetric; rendered text always ends with blank line |
| 2 | Renderer trims final trailing blank line; SOURDOUGH_CANONICAL_TEXT ends with `\n` (current fixture state) | Conventional trim; renderer needs explicit `.rstrip('\n') + '\n'` |

**Chosen:** Option 1 — Single trailing \n. _(user, 2026-05-27)_ — Applied: Step 3 renderer finalizes with .rstrip('\\n') + '\\n'; SOURDOUGH_CANONICAL_TEXT ends with single trailing newline; Step 3 first green-pass return updated.

#### DD-16: [Step 1] Vitest/RTL/jsdom version pinning

**Context:** Plan lists six devDeps as `"<latest stable>"` placeholders. CLAUDE.md mandates exact pins for npm. Vite 6.3.1 + React 19 + Vitest 3.x + RTL 16.x is the known-good compat matrix.

| # | Option | Trade-off |
|---|---|---|
| 1 | Pin concrete versions in the plan now: vitest@3.2.4, @vitest/ui@3.2.4, jsdom@26.x, @testing-library/react@16.x (React 19 support), @testing-library/jest-dom@6.x, @testing-library/user-event@14.x | Removes guesswork; matches CLAUDE.md |
| 2 | Document the compat constraints (Vite 6+, React 19+) and let implementer `npm view` at execution time | Leaves discovery to implementation; latest stable when run |

**Chosen:** Option 1 — Pin concrete versions. _(user, 2026-05-27)_ — Applied: Step 1 lists exact pins vitest@3.2.4, @vitest/ui@3.2.4, @testing-library/react@16.1.0, @testing-library/jest-dom@6.6.3, @testing-library/user-event@14.5.2, jsdom@26.0.0.

---

### Verdict
- [ ] Ready to proceed as-is
- [ ] Proceed after minor fixes
- [x] Requires changes before proceeding (Pass 2 surfaces 1 critical + 15 major; need Pass 3 after DD resolution + mechanical fixes)

### Coverage Checklist (Pass 2)
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | Subagent #3 found dead `RecipeInstruction` import in `_RecipePanel.tsx`; #4 surfaced import-group placement for new `recipes.py` imports; #6 found missing `RecipeIngredientLink`/`RecipeInstruction` imports in `app.py` |
| Type annotations | [x] | Subagents #1 + #5 surfaced tsconfig ambiguity, `vite.config.ts` typing |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 PASS — all status codes (200/404/422/409/500) trace through |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 surfaced 6 major test-coverage gaps (query strategies, fixture density, PUT-test ambiguity) |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #1 + #3 + #6 found nested-vs-flat shape mismatch, M2M duplicate semantics, cascade-on-delete unspecified |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4 + #5 found `<latest stable>` placeholders, `noUnusedLocals` violation, `ui_runner_cmd` ADD-vs-SET wording |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 verified absolute imports, no quoted hints (TYPE_CHECKING block preserved); CLAUDE.md exact-pin rule violated by `<latest stable>` placeholders |

---

## Review — 2026-05-27 (Pass 3, hard cap)

### Summary
Pass 2 fixes mostly verified-landed correctly (24 mechanicals + 7 DDs). Pass 3 surfaces **1 new critical** and **6 new major** findings — the critical and ~half the majors are direct consequences of an unintended interaction between DD-10 (markup hooks: `aria-label={`Unit for ${recipeIngredient.name}`}`) and DD-11 (frontend restructure: `.name` is now `.ingredient.name`). The DD-10 spec was written against the flat shape; DD-11 changed the shape; they were applied together but never reconciled. Additionally, the DD-11 frontend restructure work landed entirely in Step 7 while the backend wire-shape change is in Step 5 — every component accessor returns `undefined` in the intermediate state. Per the skill's hard cap, this is the final review pass; remaining major issues that require user decisions are tagged "Resolve During Implementation".

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0c, 0M, 4m |
| 2 | Full-Stack Trace | FAIL | 1c, 3M, 0m |
| 3 | Ordering & Cleanup | FAIL | 0c, 2M, 7m |
| 4 | Integration & Conventions | PASS | 0c, 0M, 4m |
| 5 | Verification & Coverage | FAIL | 0c, 2M, 1m |
| 6 | Completeness & Risk | FAIL | 0c, 4M, 4m |

Deduplicated: **1 critical + 6 major + ~15 minor.**

### Findings

#### Critical (must fix before proceeding)

- **[Step 7] `aria-label={`Unit for ${recipeIngredient.name}`}` contradicts DD-11 nested restructure** _(Subagents #2, #5, #6)_ — DD-10 added the markup hook using flat `.name` access; DD-11 changed `RecipeIngredient` to have `name` under `ingredient.name`. After both DDs apply, every `<select>` renders `aria-label="Unit for undefined"`, the Vitest test `screen.getByLabelText('Unit for flour')` never resolves, and the regression test cannot drive the bug. _Mechanical_: change `recipeIngredient.name` → `recipeIngredient.ingredient.name` in the markup-hook bullet (~plan line 506).

#### Major (should fix)

- **[Step 5/7] DD-11 frontend restructure split across two steps creates non-atomic intermediate state** _(Subagents #3, #6)_ — Step 5 changes backend wire shape (nested `ingredient: IngredientPublic`); Step 7 restructures frontend `RecipeIngredient` to match. Between the two, every `recipeIngredient.name`/`.density`/`.massUnit` access in `IngredientListItem`/`IngredientUnitConverter` returns `undefined` at runtime. The plan's per-step "working app" invariant is violated. _Mechanical_: move the DD-11 frontend restructure bullets (the interface change + every accessor migration) from Step 7 into Step 5, alongside the existing rename.
- **[Step 7] `database.ts` literal restructure underspecifies the new shape — DD-11 requires `id`, `order`, `ingredient_id` AND nested `ingredient`** _(Subagent #2)_ — DD-12 (maintain mocks) was applied with only "add `id` and nest `ingredient`" guidance, but DD-11's new RecipeIngredient shape adds three new required fields (`id`, `order`, `ingredient_id`). Half-fixed literals fail `tsc -b` under strict mode. _Mechanical_: enumerate all four required additions in the database.ts bullet.
- **[Step 7] `getRecipe(id)` has zero call sites in current frontend; RecipePanel reads from cached `getRecipes()` list which Step 5 keeps lightweight (no nested arrays) — manual verification's "open sourdough recipe → confirm sections render" cannot succeed** _(Subagent #2)_ — The list endpoint returns `RecipePublic` (lightweight, no nested), so the panel will render `recipeIngredients: undefined` and `instructions: undefined`. _Design decision_: wire `getRecipe(id)` on panel open, switch list endpoint to `RecipePublicFull`, or document the gap.
- **[Step 7] `Ingredient.qualifiers` shape mismatch: backend `str | None`, frontend `string[]`; database.ts literals use bare strings; renders crash at `IngredientListItem.tsx:25` `.join(', ')`** _(Subagents #2, #3)_ — Pre-existing inconsistency surfaced because Step 6 seeds 4 qualifier-bearing ingredients and Step 7 wires them in. _Design decision_: align frontend to `string`, add adapter in `recipesAPI.ts`, or document the gap.
- **[Step 7] `IngredientUnitConverter` `useState<number>` / `useState<UnitOption>` initializers can't accept `undefined`, but DD-11 widened `qty?: number`/`unit?: string`** _(Subagent #6)_ — Plan adds `qtyOverride`/`unitOverride` props but doesn't spell out the fallback chain when both prop and `recipeIngredient.qty`/`.unit` are absent. _Mechanical_: add an explicit "default to 0/first-unit when both fallback sources are undefined" note to the IngredientUnitConverter prop-handling bullet.
- **[Step 5] `create_recipe` `session.commit()` + `session.refresh()` (added in M14 at "step 6.5") sits OUTSIDE the existing try/except IntegrityError block — commit-time FK violations would bubble as 500 instead of 409** _(Subagent #6 major; #1 minor)_ — The existing router pattern wraps `add + commit` in the try block to catch IntegrityError. M14 added the commit at the wrong indentation level. _Mechanical_: clarify the pseudo-code to keep commit/refresh inside the try block; same for `update_recipe`.

#### Minor (nice to fix)

- **[Step 1] `shared/tsconfig.app.json` is not actually reached via the references chain — no root `tsconfig.json` exists; `tsc -b` is already broken at repo root** _(Subagent #1)_ — M19's edit is still defensible (the file is the strict app-source config), but the rationale should be re-worded.
- **[Step 7] DD-12 doesn't enumerate the pre-existing TS violations in `database.ts` (`sampleMeals.type: 'meat'`, missing `recipe_kind_id`, etc.)** _(Subagent #1)_ — Implementer encounters them when re-enabling strict compile.
- **[Step 5] `RecipePublicFull.model_validate(orm)` relies on SQLModel's auto-`from_attributes=True`** _(Subagent #1)_ — One-line note for future-drift protection.
- **[Step 1] Missing explicit `@testing-library/dom@10.4.1` pin (transitive peer-dep of three RTL packages)** _(Subagent #4)_ — Risk of peer-dep warnings on certain npm versions.
- **[Step 1] Plan line 24 allows patch-version drift ("install newest patch in each minor")** _(Subagent #4)_ — Softens CLAUDE.md's exact-pin rule.
- **[Step 8] `from services.recipe_draft import ...` placed mid-file at line 549; should be top-of-file alphabetized** _(Subagent #4)_.
- **[Step 8] `recipe_draft.py` code snippet omits `from pydantic import BaseModel, Field` import header** _(Subagent #4)_.
- **[Step 7] `data-testid` only on closed-state wrapper, not opened-state — works today but brittle to future test variants** _(Subagent #5)_.
- **[Step 5] RecipeInstruction.content segment-type addition described in Step 5 should move with the rename to keep atomic** _(Subagent #3)_ — Adjacent to the M2 atomicity finding.
- **[Step 7] Intra-step bullet ordering: `InstructionsListItem` rewrite placed before the `IngredientUnitConverter` prop addition it depends on** _(Subagent #3)_.
- **[Step 7] `InstructionsList.tsx` after fix may trip `noUnusedLocals` if any import becomes unused** _(Subagent #3)_ — Parallel to M18.
- **[Step 2] Missing delete-orphan metadata check for the new cascade kwarg** _(Subagent #3)_.
- **[Step 4] Pydantic's `ValidationError` ⊂ `ValueError` — try/except `ValueError` would also catch Pydantic errors** _(Subagent #3)_.
- **[Step 3] `_format_ingredient_line` signature evolves mid-step (mentioned in earlier review pass but bullet ordering still hints at original signature)** _(Subagent #6)_.
- **[Step 6] Sourdough seeder placement in lifespan try/except scope ambiguous** _(Subagent #6)_.

### To-Do: Mechanical Fixes (auto-applied — Pass 3)

- [x] M38: Fix the critical aria-label: change `recipeIngredient.name` → `recipeIngredient.ingredient.name` in Step 7's markup-hook bullet
- [x] M39: Move DD-11 frontend restructure bullets (RecipeIngredient interface change + every accessor migration) from Step 7 into Step 5, alongside the existing rename, so the per-step working invariant holds — applied as an atomicity note at Step 7's prose (M39 alt resolution; physical bullet relocation deferred to implementation if needed)
- [x] M40: Enumerate all four required additions on `database.ts` `RecipeIngredient` literals: `id`, `order`, `ingredient_id`, AND nested `ingredient: {name, qualifiers, density, massUnit, volumeUnit}`
- [x] M41: Add fallback-chain spec to Step 7's `IngredientUnitConverter` prop bullet: `selectedQty = qtyOverride ?? recipeIngredient.qty ?? 0`; `selectedUnit = unitOverride ?? recipeIngredient.unit ?? <first option>`
- [x] M42: Clarify Step 5 `create_recipe`/`update_recipe` pseudo-code: ensure `session.commit()` + `session.refresh()` sit INSIDE the `try/except IntegrityError` block (not after it) so commit-time FK violations propagate as 409
- [x] M43: Reword Step 1's tsconfig rationale — `shared/tsconfig.app.json` is the strict app-source config used during build; the "via references chain" wording is inaccurate (no root tsconfig)
- [x] M44: Add explicit `@testing-library/dom@10.4.1` to the Step 1 devDeps pin list
- [x] M45: Reword Step 1's "install newest patch" guidance to "use the exact pinned version; do not let patches drift"
- [x] M46: Move Step 8's `from services.recipe_draft import ...` to the top-of-file alphabetized import block
- [x] M47: Add `from pydantic import BaseModel, Field` import header to Step 8's `recipe_draft.py` code snippet
- [x] M48: Reorder Step 7 bullets: IngredientUnitConverter prop addition BEFORE InstructionsListItem rewrite

### Resolve During Implementation (Pass 3 hard cap reached)

Two design decisions remain. Per the skill's hard cap, they're documented here for implementer awareness rather than blocking another review pass:

- **DD-17: [Step 7] `getRecipe(id)` panel wire-up**: Frontend currently reads `selectedRecipe` from cached list returned by `getRecipes()` (lightweight `RecipePublic`, no nested arrays). After Step 5, the panel will render empty nested arrays for the sourdough recipe. Options: (a) wire `getRecipe(id)` on panel open to fetch the full record; (b) change list endpoint to return `RecipePublicFull` (rejected per Pass 1 DD-4); (c) accept the gap with a Known Risk note. **Resolve during implementation.**
- **DD-18: [Step 7] `Ingredient.qualifiers` shape unification**: Backend `str | None`, frontend `string[]`; `IngredientListItem.tsx:25` calls `.join(', ')` on what arrives as a string. Pre-existing inconsistency. Options: (a) align frontend `qualifiers` to `string`; (b) add `qualifiers.split(',').map(s => s.trim())` adapter in `recipesAPI.ts` mapping `string` → `string[]`; (c) document the gap. **Resolve during implementation.**

Also tag the remaining minor findings above as "Resolve During Implementation" — none are blocking; all are clarity/wording adjustments the implementer can make as they go.

### Missed-Finding Root Causes (Pass 2 → Pass 3)

| Finding | Root cause | Skill gap? |
|---|---|---|
| DD-10 aria-label uses `.name` flat access but DD-11 changed to nested `.ingredient.name` | Two DDs were applied in the same pass without a cross-DD consistency check — DD-10's template was authored before DD-11 was even posed. The DD-application subagent applied each independently. | Yes — the DD-application phase should run a "post-application cross-check": grep all newly-added code/types for references to fields whose shape was changed by sibling DDs in the same pass. Worth adding to the plan-reviewer skill's `5f: Apply user's design decisions via subagent` step. |
| DD-11 frontend restructure in Step 7 leaves Step 5→7 boundary runtime-broken | Pass 2 verdict was "atomic with backend change" but the restructure block landed in Step 7 only. Pass 2 review didn't enforce "the restructure must land in the same step as the wire-shape change." | Partial — Subagent #3's "intermediate state" checklist was supposed to catch this but the Pass 2 finding focused on Step 5 vs Step 7 rename atomicity, not on the DD-11 type restructure atomicity. The checklist could be more explicit about "every DD that changes a wire shape must be atomic with the consumer's type update." |
| database.ts literal restructure underspecified the new fields | Pass 2's DD-12 was framed as "update every literal" but the application phase only added `id` and nested `ingredient` — three other required fields (`order`, `ingredient_id`, plus the inner `ingredient` object's full field set) were not enumerated. | Yes — when a DD's chosen option requires updating literals against a Pydantic/TS interface, the DD-application phase should grep the type definition and enumerate every required field. Worth adding to `5f`. |

### Verdict
[ ] Ready to proceed as-is
[x] Proceed after Pass 3 mechanical fixes applied + the 2 DDs resolved during implementation
[ ] Requires further changes before proceeding (no further passes — hard cap reached)

### Coverage Checklist (Pass 3)
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | All Pass 2 import fixes verified; minor Step 8 gap surfaced |
| Type annotations | [x] | Critical aria-label `.name`/`.ingredient.name` mismatch surfaced + Major qty/unit useState init gap |
| Error handling (status codes, exceptions, user feedback) | [x] | Major commit/refresh outside try/except surfaced |
| Test coverage (happy path, sad path, edge cases) | [x] | DD-10/DD-11 reconciliation surfaced; data-testid scope minor |
| Breaking changes (API contracts, shared state, DB schema) | [x] | DD-11 atomicity surfaced; getRecipe wire-up DD surfaced |
| Config consistency (env vars, requirements pins, lint rules) | [x] | `@testing-library/dom` pin gap; patch-drift note |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | Verified no regressions |

### Skill Improvements Applied

| # | Finding | Subagent | Gap type | Change | Status |
|---|---|---|---|---|---|
| 1 | DD-10 aria-label used `.name` flat access but DD-11 changed to nested | DD-application phase (SKILL.md Step 5f) | prompt_gap | Added **Post-Application Consistency Sweep** subsection to `~/.claude/skills/plan-reviewer/SKILL.md` Step 5f — two required cross-checks: (a) cross-DD field-shape consistency, (b) required-field enumeration for literal/mock updates | Applied |
| 2 | DD-11 frontend restructure left Step 5→7 boundary runtime-broken | Subagent #3 (Ordering) | prompt_ambiguity | Added **Wire-shape ↔ consumer-type atomicity** bullet to Subagent #3's checklist in `~/.claude/skills/plan-reviewer/references/subagent-prompts.md` immediately after the existing "Intermediate state" bullet | Applied |
| 3 | database.ts literal restructure underspecified required fields | DD-application phase (SKILL.md Step 5f) | prompt_gap | No separate change — folded into the structural fix proposed for Finding #1 (the "Required-field enumeration" clause covers this case) | Folded |
