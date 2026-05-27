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
[ ] Ready to proceed as-is
[x] Proceed after Pass 2 review (all DDs resolved; mechanical fixes applied; plan restructured)
[ ] Requires further changes before proceeding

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
