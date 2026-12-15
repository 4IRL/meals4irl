# Review: Recipe ingest format (F23)

## Review — 2026-12-14
Plan snapshot: /home/rmila/Code/meals4irl plans/recipe-format/recipe-format.md blob 603b30c43a90105a477f0ae08db6147e84414c9d

### Summary
Needs changes. Six reviewers found 16 major and many minor issues: unsatisfiable gates (missing snapshot dir, never-drop test vs header lines, TS literal ref bound), grammar gaps (unit token boundary, two-unit ranges, stored lbm/ozm), and open choices (unit enum typing, orphan headings, ref boundaries). 29 mechanical fixes were applied in sequence; 13 design decisions were settled (3 assumed, 10 asked).

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 3 major, 6 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 1 major, 3 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 1 major, 8 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 1 major, 9 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 5 major, 7 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 7 major, 7 minor |

### Findings
#### Major (should fix)
- **[Step 4] Quantity grammar cannot parse a range with a unit on each end, e.g. the alt `(43g to 71g)`** _(Subagent #1)_: Parsing rule 7 defines a range as two quantities joined by `-`, `–` or ` to `, with the unit coming after the quantity. The Alt measure bullet then gives `(43g to 71g)` as an example, and the Step 4 row `3 to 5 tablespoons (43g to 71g) water, ice-cold` expects qty 43, qtyMax 71, unit g, alt {3, 5, tbsp}, name `water`. In `43g to 71g` the unit `g` sits between the two quantities, so the range as wr
- **[Step 4] Never-drop test (and rule 11) would demand that section-header lines appear in the draft** _(Subagent #1)_: Rule 11 and the Step 4 **Never drop (rule 11)** to-do say every non-blank input line, stripped and with one bullet removed, must appear in `title`, `notes`, a source `url`, a `groupTitle`, a line's `raw` or a step's text. Section headers (`Notes`, `Ingredients`, `Instructions`, plus `Notes ` / `Ingredients ` with a trailing space in the cinnamon fixture) are non-blank input lines, but rule 2 consu
- **[Step 7] Frontend test literal keeps two ingredient lines, but instruction 0 refs ingredientIndex 2** _(Subagent #1)_: Step 7 builds `sourdough` from 'first two ingredient lines and the first instruction' and asserts that every ref's `ingredientIndex` is `< recipeIngredients.length`. The sourdough's first instruction refs ingredient indexes 0, 1 and 2 (see `SOURDOUGH_DATA` and the Step 4 expected dump, confirmed by the prototype: `['Autolyse ', ref 0, ', ', ref 1, ', and ', ref 2, '. Rest 20-30 min.']`). With only
- **[Step 7] Vitest fixture keeps only two ingredient lines, but the first sourdough step refs ingredientIndex 2, so the plan's own range test fails** _(Subagent #2)_: Step 7 says the `const sourdough = { ... } satisfies RecipeDraft` literal copies 'first two ingredient lines and the first instruction' from the Step 6 sourdough JSON, then asserts 'every ref's ingredientIndex is < recipeIngredients.length'. Per backend/services/sourdough_fixture.py, SOURDOUGH_DATA instructions[0] content is `Autolyse <ref 0>, <ref 1>, and <ref 2>. Rest 20-30 min.`, and the plan's
- **[Step 7] Copied sourdough literal keeps only two ingredient lines, but the first instruction refs line 2: the plan's own ref-bound test fails** _(Subagent #3)_: Step 7 says the `sourdough` literal is copied from the Step 6 JSON with 'first two ingredient lines and the first instruction are enough', then asserts every ref's `ingredientIndex` is `< recipeIngredients.length`. The sourdough fixture's first instruction (`backend/services/sourdough_fixture.py` SOURDOUGH_DATA instructions[0], and the Step 4 ref-recovery expectation) refs ingredientIndex 0, 1 and
- **[Step 3] Snapshot generate command redirects into a directory that does not exist** _(Subagent #4)_: Step 3's 'Generate the snapshot' to-do runs `cd backend && .venv/bin/python -c "..." > tests/snapshots/recipe_draft_schema.json`, but `backend/tests/snapshots/` does not exist (`ls backend/tests/snapshots` -> 'No such file or directory') and no earlier step creates it. A shell redirect into a missing directory fails before Python runs (verified in the scratchpad: `echo hi > nodir/x.json` -> 'No su
- **[Step 3] Snapshot-generation command fails: tests/snapshots/ does not exist** _(Subagent #5)_: The prescribed command redirects into tests/snapshots/recipe_draft_schema.json, but backend/tests/snapshots/ does not exist (`ls backend/tests/snapshots` -> No such file or directory). The shell opens the redirect target before Python runs, so the command exits 1 and writes nothing. Dry-run from /home/rmila/Code/meals4irl/backend, run against the current models and redirected into a missing direct
- **[Step 4] Never-drop test cannot pass as written: section headers and ref-bearing steps are never 'found'** _(Subagent #5)_: `test_never_drops_content` requires that *every* non-blank input line (stripped, one bullet removed) is found in title, notes, a source url, a groupTitle, a line's raw, or a step's concatenated text "(refs rendered back from the matched text)". Two parts of this cannot be met. (1) The section-header lines `Notes`, `Ingredients` and `Instructions` (rule 2) are consumed and stored nowhere, so they a
- **[Step 4] Never-drop test misses a dropped duplicate line and unconstrained ref spans** _(Subagent #5)_: Verification sufficiency: consider two plausible defects. (a) The parser drops one of Chicken Marsala's two identical `1 tbsp margarine` lines (for example, through a dedupe or an off-by-one at a block boundary). Its text is still a substring of the other line's `raw`, so the membership check passes. The Step 5 Marsala expectation of 12 lines would catch it for that fixture only. Nothing in rule 1
- **[Step 7] TS literal with two ingredient lines fails its own ref-index test** _(Subagent #5)_: The to-do copies the Step 6 sourdough JSON keeping only the 'first two ingredient lines and the first instruction', then asserts every ref's `ingredientIndex < recipeIngredients.length`. Sourdough instruction 0 refs ingredient indexes 0, 1 and 2 (`SOURDOUGH_DATA['instructions'][0]`: refs to 750g flour, 250g flour and 800g water; Step 4's expected dump lists `ingredientIndex` 0, 1, 2). With 2 lines
- **[Step 2] Spec gate passes when only one term is present and checks few of the end-state facts** _(Subagent #5)_: `grep -n "draft-only\|schema.org\|never dropped\|ingredientIndex" docs/recipe-format.md` exits 0 as soon as ANY alternative matches. A dry-run on a scratch file containing only `draft-only` printed `2:draft-only` and exit=0, so the claim that it 'hits each term' is not checked. This grep is the only repo-checkable gate on the META-PLAN F23 *Expected end state* spec fact. That fact requires the spe
- **[Step 4] Group-heading rule can drop content and is ambiguous mid-block, breaking the never-drop guarantee** _(Subagent #6)_: Rule 6 makes a line a group heading when it is header-shaped (`_HEADER_RE`, a lone capitalized word) or ends with `:`, with no requirement that its block holds any line or step, and only the third (Ingredients-only) clause requires it to come first in its block. Two failures follow. (1) Dropped content: a header-shaped ingredient such as `Salt`, `Pepper` or `Garnish` alone in its blank-line block,
- **[Step 4] Never-drop test as written fails: section header lines are non-blank input lines that land nowhere** _(Subagent #6)_: Rule 11 says 'every non-blank input line ends up in title, notes, sources, a group title, an ingredient line, or a step', and Step 4's `test_never_drops_content` checks 'every non-blank input line, stripped and with one leading bullet removed' against those fields. The section header lines themselves (`Notes`, `Ingredients`, `Instructions`, and `Notes ` / `Ingredients ` in the cinnamon rolls) are
- **[Step 4] Unit token boundary unspecified: one-letter aliases (`c`, `l`, `g`, `x`) swallow the start of names** _(Subagent #6)_: Rule 7 says the unit is 'glued to or spaced after the quantity, matched case-insensitively through `_UNIT_ALIASES`', with longest two-word aliases first, but never states what must follow the unit token. With aliases `c`, `l`, `g`, `gr`, `x`, a prefix match reads `2 cloves garlic` as `c` (cup) + `loves garlic`, `5 large eggs` as `l` (L) + `arge eggs`, `2 green onions` as `g`/`gr` + `een onions`. T
- **[Step 4] `_UNIT_ALIASES` lacks the stored values `ozm` and `lbm`, so the canonical renderer's own output does not round-trip** _(Subagent #6)_: The canonical renderer prints the stored unit verbatim (`_format_ingredient_line`: `f"{qty_str}{unit_str} {name}"`), so a line saved with `lbm`/`ozm` (exactly what this parser emits for the owner's `1 lb chicken` and `8 oz mushrooms`) renders as `1lbm chicken` / `8ozm mushrooms`. Rule 8's table has keys `lb lbs pound pounds` and `oz ounce ounces` but not `lbm` or `ozm`, so re-parsing the renderer'
- **[Step 4] Quantity parsing can raise on user input (`1/0`, >4300-digit integers) and turn the draft route into a 500** _(Subagent #6)_: Rule 7 accepts a fraction `a/b` and a mixed number `a b/c` with no guard. Verified in the repo venv (`cd backend && .venv/bin/python -c ...`): `Fraction('1/0')` raises `ZeroDivisionError`; `int('9'*5000)` raises `ValueError: Exceeds the limit (4300 digits) for integer string conversion`; `float('9'*400)` returns `inf`, which `model_dump_json()` serializes as `{"q":null}` while `parsed` stays True.
- **[Step 3] `unit` is typed `str` while the spec and the TS mirror promise the enum vocabulary; F25's contract validation will not enforce it** _(Subagent #6)_: The format says `DraftIngredientLine.unit` 'is always an `enums.py` value (`IngredientLineUnit` vocabulary) or `None`', and Step 7 types it `DraftUnit` in TS, but the Pydantic model (and `DraftMeasure.unit`, `DraftRefSegment.unit`) is `str | None`. F25's expected end state validates the LLM's structured output 'against the F23 contract', i.e. these models: an LLM returning `cups` or `Tbsp` passes
- **[Step 4] Ref recovery: 'word boundaries' does not stop matches inside decimals or mixed numbers, so a ref can claim the wrong quantity** _(Subagent #6)_: Rule 9 scans 'case-insensitively and on word boundaries'. A regex `\b` holds between `.` and a digit and between a space and a digit, so with a line `5 tsp salt` the step `Add 0.5 tsp salt` matches at the `5` (text `Add 0.` + ref to the 5 tsp line), and with a line `1/2 cup sugar` the step `Add 1 1/2 cups sugar` matches `1/2 cup sugar` after the leading `1 `. On save the ref expands to the line's


#### Minor (nice to fix)
- **[Step 4] Unit token boundary unstated: single-letter aliases `c`, `l`, `x`, `g` would match word prefixes** _(Subagent #1)_: Rule 7 **Unit** and rule 8 say the unit is matched case-insensitively through `_UNIT_ALIASES`, with two-word units tried first. They do not say the token must be a whole word. `_UNIT_ALIASES` contains `c`→cup, `l`→L, `x`→ea and `g`→g, so a prefix or longest-alias match turns `5 large eggs` into unit L / name `arge eggs` and `2–3 cloves garlic` into unit cup / name `loves garlic`. Both are Step 4 r
- **[Step 3] Snapshot-generation command redirects into a directory that does not exist** _(Subagent #1)_: `backend/tests/snapshots/` does not exist (`ls backend/tests` shows no `snapshots`), and nothing in the plan creates it before `... > tests/snapshots/recipe_draft_schema.json`. Bash fails such a redirect with `No such file or directory`, exit 1 (checked in $TMPDIR: `echo hi > x/nonexistent/f.json` → `No such file or directory`, exit=1). The same command goes into the test's assertion message and t
- **[Step 3] camelCase walk must tolerate `$defs` entries without `properties` (the enum)** _(Subagent #1)_: Pydantic 2.11.7 (repo venv) emits `draftWarningCodeEnum` in `$defs` as `{enum, title, type}` with no `properties` key. I built the plan's models in the repo venv and listed the `$defs` keys: `DraftInstruction`, `DraftRefSegment`, `DraftWarning`, `TextSegment`, `draftWarningCodeEnum`. Only the enum has no `properties`. A literal `$defs[*].properties` walk raises `KeyError`. The rest of the Pydantic
- **[Step 6] 'An unparsed line never gets an id' has no input: the sourdough text has no unparsed line** _(Subagent #1)_: Step 6's Red test posts `SOURDOUGH_CANONICAL_TEXT`, which parses with no unparsed lines (prototype: all 5 `parsed=True`, `warnings == []`). The assertion 'an unparsed line never gets an id' therefore has nothing to check. To mean something, it needs an unparsed line whose `name` would match a seeded catalog row if `match_ingredients` did not skip unparsed lines.
- **[Step 4] Quiche 'Whisk 227g milk…' expectation omits the cheddar ref in the same step** _(Subagent #1)_: Step 4 quotes only the first sentence, `"Whisk 227g milk, 5 eggs, rosemary, thyme."`, and says it 'refs `milk` and `eggs`'. The fixture step continues `Fold salt, pepper, 113g cheddar, spinach, onions and squash.`, and under rule 9 `113g cheddar` matches line 15 (prototype: refs [9, 10, 15]). A test that runs the full fixture step and asserts the ref set is exactly {milk, eggs} fails.
- **[Step 6] match_ingredients trims only the draft name, not the stored Ingredient.name, contrary to DD-2** _(Subagent #2)_: DD-2 says the match is on the same name 'case-insensitive, trimmed'. Step 6 prescribes `select(Ingredient).where(func.lower(Ingredient.name) == line.name.strip().lower())`, which trims only the draft side. Ingredient names are not normalized on write (no strip/validator in backend/models/ingredient.py or backend/routers/ingredients.py), so a stored ' Water ' never matches. Verified in-repo: `cd ba
- **[Step 2] F24 mapping section omits notes, the required/unique title, and the ref qty/unit carry-over** _(Subagent #2)_: Checked the spec's section 6 mapping against RecipeCreateWithNested (backend/models/recipe.py: RecipeBase `title: str = Field(unique=True)`, `notes: str | None`, `recipe_kind_id: int` required) and create_recipe in backend/routers/recipes.py. (a) `title` is a required non-null str and UNIQUE (a duplicate maps to 409 'Recipe already exists.' via _integrity_detail), but the draft's `title` is `str |
- **[Step 7] DraftUnit re-derives a union MealPlanTypes already exports as IngredientLineUnit** _(Subagent #2)_: frontend/types/MealPlanTypes.ts already declares `export type IngredientLineUnit = typeof ingredientLineUnitOptions[number];` (the mirror of backend IngredientLineUnit). Step 7 re-derives the identical union as `DraftUnit` from `@/assets/constants`, a second definition of the same vocabulary that can drift in intent. Aliasing keeps the plan's `DraftUnit` name and drops the extra constants import.
- **[Step 6] Marker gate `grep -c ... prints 0` exits 1 on success and breaks when run from backend/** _(Subagent #3)_: Step 6's Verify chains `cd backend && .venv/bin/pytest ...` with `grep -c "filled in Step 6" docs/recipe-format.md` prints 0. Dry-run in a scratch copy: `grep -c` on the zero-match (success) path prints 0 but exits 1, so a `&&`-chained or `set -e` gate reports failure on success. Run in the same shell after `cd backend`, `docs/recipe-format.md` does not exist (it is at the repo root) and grep exit
- **[Step 3] Snapshot redirect targets a directory that does not exist** _(Subagent #3)_: Step 3's generate command redirects into `tests/snapshots/recipe_draft_schema.json` from `backend/`. `ls backend/tests/snapshots` returns 'No such file or directory'; the shell redirect fails before Python runs. Easy to recover from, but the prescribed command fails as written, and the same command is copied into the test's assertion message and spec §9, where a later regenerate would work only be
- **[Step 4] Old-parser constants and stale comments left behind after the rewrite** _(Subagent #3)_: Step 3's minimal `parse_recipe_draft` body leaves `_INGREDIENT_RE` and `_KNOWN_HEADERS` unused, and Step 4 rewrites the parser without saying to delete them. `_INGREDIENT_RE`'s comment holds the 'Mixed fractions like `1 1/2 cups` are NOT recognized' note that Step 3 believes is in the module docstring (it is not; the docstring holds the plans/backend pointer and the per-line-cap note). `_KNOWN_HEA
- **[Step 3] POST /recipe/draft returns an empty draft for every input between Step 3 and Step 4** _(Subagent #3)_: Step 3 replaces `parse_recipe_draft` with a body returning `RecipeDraftResponse()`, so the endpoint silently returns empty collections for any text until Step 4's commit. The suite stays green only because Step 3 deletes the six behavioural tests. Not rated major: the endpoint has no frontend caller (grep of frontend/ for recipe_draft/raw_text finds nothing), the branch merges as one PR, and Step
- **[Step 4] Groups Red/Green sub-bullet asserts instruction groups before the Instructions bullet creates steps** _(Subagent #3)_: Within Step 4, the 'Groups (rule 6)' bullet tests Chicken Marsala's instruction collapse and the quiche's instruction groups, but steps are only emitted by the later 'Instructions + ref recovery (rule 9)' bullet. Red-then-Green per bullet cannot go green for those assertions without first emitting steps. Same commit, so no intermediate-commit break, but the per-rule cadence the plan prescribes is
- **[Step 6] Chicken Marsala per-recipe table is written by hand in Step 2 and never reconciled with the parser output** _(Subagent #3)_: Step 2 writes §8 (b) tables for all three owner recipes 'how they parse' before any parser exists, with a marker only for the JSON. Step 6 regenerates JSON and fills 'the per-recipe tables for the quiche and the cinnamon rolls from the actual output', leaving Marsala's hand-derived table unchecked against what the parser returns. It also leaves Step 2's executor unsure whether to write the quiche/
- **[Step 8] Pointer gate asserts an exact hit total and has no stated cwd** _(Subagent #3)_: `grep -n "docs/recipe-format.md" CLAUDE.md backend/services/recipe_draft.py frontend/types/RecipeDraftTypes.ts` (3 hits) is an exact-total gate: Step 3's module docstring and any Step 4 helper docstrings may cite the spec more than once, giving more than 3 hits for a correct result. The paths are repo-root-relative but the step does not say so (earlier steps leave the executor in backend/).
- **[Step 9] No-schema-change gate passes vacuously if run from backend/** _(Subagent #3)_: Step 9 runs `cd backend && .venv/bin/pytest` and later `git diff main --stat -- backend/models backend/scripts backend/app.py`. Git pathspecs are cwd-relative: run in the same shell after `cd backend`, they resolve to backend/backend/... and print nothing, which is the pass condition. Root-anchored pathspecs (`:/backend/models`) or `git -C` to the toplevel remove the dependency on cwd.
- **[Step 3] `DraftWarning.code` annotated with a name the plan never defines** _(Subagent #4)_: *The format* declares `DraftWarning { code: DraftWarningCode, ... }`, 'where `DraftWarningCode` is the `str` Enum `draftWarningCodeEnum`'. Step 3's Green list defines `draftWarningCodeEnum` and no `DraftWarningCode` alias, so taken literally the model annotation is a NameError, or the executor invents an alias. Project naming: str-Enum classes are camelCase + `Enum` (`massUnitsEnum`, `grocerySourc
- **[Step 7] `DraftUnit` duplicates the existing exported `IngredientLineUnit` type** _(Subagent #4)_: Step 7 declares `export type DraftUnit = typeof ingredientLineUnitOptions[number];` and imports `ingredientLineUnitOptions` from `@/assets/constants`. `frontend/types/MealPlanTypes.ts` already exports exactly this alias (`export type IngredientLineUnit = typeof ingredientLineUnitOptions[number];`, under 'Grocery list wire mirrors'), and the plan already says the backend `unit` is the `IngredientLi
- **[Step 4] Ref recovery cites `_format_qty` without saying to reuse the renderer's private helper** _(Subagent #4)_: Parsing rule 9 builds candidate quantity texts 'as `_format_qty` renders it'. `_format_qty` is a private function in `backend/services/canonical_recipe.py` (used by `_format_ingredient_line`); `recipe_draft.py` has no such helper. Step 4's helper list does not say where it comes from, so an executor may reimplement it, and any drift breaks the very round trip Step 5 pins. Importing it adds no cycl
- **[Step 3] New `_UNIT_ALIASES` sits beside `unit_conversion.UNIT_ALIASES` with no stated relation** _(Subagent #4)_: Rule 8 adds `_UNIT_ALIASES` (free-text, case-insensitive, many aliases incl. `x`→`ea`) in recipe_draft.py, while `services/unit_conversion.py` already has `UNIT_ALIASES = {"x": "ea"}` + `normalize_unit`, the stored-unit alias used by grocery generation (F12). The names differ only by an underscore and both map `x`; a later reader can't tell which is authoritative, and a future alias added to one w
- **[Step 6] Import guidance left as 'check and decide'; precedent is known** _(Subagent #4)_: Step 6 says to import `from models.ingredient import Ingredient` '(check `models/__init__.py` for the project's usual import path and use that)'. The precedent is settled: services and routers import from the submodule (`services/canonical_recipe.py`: `from models.ingredient import Ingredient`; `routers/recipes.py` likewise), and `from sqlalchemy import func` is the precedent in `routers/stores.py
- **[Step 8] Spec-pointer gate pins an exact hit count** _(Subagent #4)_: Step 8 verifies with `grep -n "docs/recipe-format.md" CLAUDE.md backend/services/recipe_draft.py frontend/types/RecipeDraftTypes.ts` '(3 hits)'. Step 3 rewrites the module docstring to name the spec and Step 8 asks it to cite rule numbers, so it can name the file more than once; an exact total is a derived count. The intent is 'each of the three files points at the spec'. `grep -L` lists files wit
- **[Step 8] CLAUDE.md's frontend types bullet doesn't point to the new wire mirror** _(Subagent #4)_: CLAUDE.md's *Frontend architecture* → **Types and units** bullet says 'shared types are in `frontend/types/MealPlanTypes.ts`'. Step 7 adds `frontend/types/RecipeDraftTypes.ts`, and the spec's *Changing the contract* rule requires it to change in step with the Pydantic models. Step 8 edits only the backend bullets, so a frontend session (F24) reading CLAUDE.md is not told the mirror exists or that
- **[Step 3] Nested list defaults written as `= []` while the module uses `Field(default_factory=list)`** _(Subagent #4)_: *The format* gives `DraftIngredientLine.qualifiers: list[str] = []`, and Step 3 asks for `Field(default_factory=list)` only on `RecipeDraftResponse` lists. The existing module (`RecipeDraftResponse` today) and the other services use `Field(default_factory=list)` for list defaults. Pydantic copies `= []` safely, so this is consistency only, but the pinned schema differs between the two forms (`defa
- **[Step 9] No-schema-change gate is cwd-relative and passes vacuously from backend/** _(Subagent #5)_: `git diff main --stat -- backend/models backend/scripts backend/app.py` resolves its pathspecs relative to the cwd. Step 9's first to-do is `cd backend && .venv/bin/pytest`, so in a session where `cd` persists, the gate runs from backend/, matches nothing, and prints nothing whatever has changed. Dry-run: from /home/rmila/Code/meals4irl, `git diff HEAD~40 --stat -- backend/models` printed `13 file
- **[Step 5] Owner-recipe test has no file, so Step 5's Verify may not run it** _(Subagent #5)_: The first to-do puts `test_sourdough_canonical_round_trips` in `backend/tests/test_recipe_draft_roundtrip.py`. `test_sample_recipes_round_trip` and `test_owner_recipes_parse_as_workshopped` are named without a file. Step 5's Verify runs only `test_recipe_draft_roundtrip.py`, `test_sourdough_seed.py` and `test_sample_recipes_seed.py`. If the owner-recipe tests are put in `test_recipe_draft.py`, whe
- **[Step 5] Sourdough round-trip uses attribute access on fixture dicts** _(Subagent #5)_: `SOURDOUGH_DATA["ingredients"][i]` is a dict (`{"name": ..., "qualifiers": ..., "qty": ..., "unit": ...}`), so the prescribed `(data.qty, data.unit, data.name, data.qualifiers or [], None)` raises AttributeError. The comparison is otherwise right: draft notes, qualifiers and exact segments all match `SOURDOUGH_DATA` under the parsing rules (checked by hand: no sourdough qualifier is a prep word, a
- **[Step 4] `4 fl oz milk` 'no warning' cannot be asserted through `_parse_ingredient_line`** _(Subagent #5)_: The grammar table is a parametrized test over `_parse_ingredient_line`, which returns `DraftIngredientLine | None` and no warning signal. The `8 oz mushrooms` row already routes its warning assertion through `parse_recipe_draft`. The `4 fl oz milk` row's 'no warning' needs the same, or the negative case of DD-9 (fl oz is never flagged) is never actually checked.
- **[Step 6] 'An unparsed line never gets an id' has no input that could fail** _(Subagent #5)_: The Step 6 Red test posts `SOURDOUGH_CANONICAL_TEXT`, which has no unparsed lines, so 'an unparsed line never gets an id' has no case that could fail. For the check to bite, an unparsed line's `name` must equal a catalog name, so that a `match_ingredients` that skipped the `parsed` filter would assign an id. A lowercase `water` line works: it fails the grammar, and because it is not followed by a
- **[Step 8] Exact '3 hits' gate is a derived count that a second docstring mention breaks** _(Subagent #5)_: `grep -n "docs/recipe-format.md" CLAUDE.md backend/services/recipe_draft.py frontend/types/RecipeDraftTypes.ts` with `(3 hits)` counts lines, not files. Step 3's docstring rewrite may cite the spec more than once, which gives 4 or more hits and a false failure. The intent is that each of the three files cites the spec.
- **[Step 7] TS mirror checked only for the fields sourdough fills; most nested types unverified** _(Subagent #5)_: Step 7's only check against the backend is a `satisfies RecipeDraft` literal copied from the sourdough JSON. In that JSON, `alt`, `recipeYield` and `times` are null and `sources`/`warnings` are empty, so the `DraftMeasure`, `DraftYield`, `DraftTimes`, `DraftSource` and `DraftWarning` interfaces are never compared with real backend output. A key typo there (`qtymax`, `activeMins`) passes typecheck
- **[Step 4] No performance/ReDoS constraint for new regexes and ref-recovery scanning on 50k input** _(Subagent #6)_: The route is sync and takes up to 50k chars. Whitespace-tolerant quantity grammar invites adjacent unbounded quantifiers: measured in the repo venv, `re.compile(r'^\s*(\d+)\s*(\d+)\s*/\s*(\d+)\s*$').match('1'*5000+'x')` takes 0.155 s, i.e. quadratic (about 15 s at 50k). Rule 9 as worded ('at each position take the longest candidate match') done naively is O(step length x ingredient lines x candida
- **[Step 4] Edge inputs not pinned: CRLF, whitespace-only, repeated section headers, reversed ranges** _(Subagent #6)_: Rule 1 handles `\r\n` by rstrip, but no test pins it, and Windows paste is plausible on the owner's machine. Whitespace-only `rawText` is not tested (only `""` is, via the kept route test). The plan does not say what a second `Notes`/`Ingredients`/`Instructions` header does (`_split_sections` 'returns the lines of each known section in order': appended or replaced?), nor what a range with low > hi
- **[Step 6] Catalog match trims only the draft side, though DD-2 says trimmed on both** _(Subagent #6)_: DD-2: 'the same name (case-insensitive, trimmed)'. The prescribed query is `func.lower(Ingredient.name) == line.name.strip().lower()`, so a catalog row saved as `'flour '` never matches. Also the Step 6 Red test asserts 'an unparsed line never gets an id' but posts only `SOURDOUGH_CANONICAL_TEXT`, which has no unparsed line, so the assertion needs its own input.
- **[Step 4] URL token and video-host rules are loose** _(Subagent #6)_: `https?://\S+` keeps trailing punctuation (`(see https://x.com/a).` -> `https://x.com/a).`), so the same URL in prose and on its own line yields two sources. 'Host ends with `youtube.com`' also matches `notyoutube.com`. Whether rule 4's token scan also applies to pre-header lines that rule 3 prepends to notes is unstated.

#### Descriptive (deferred to final cleanup)
- **[Step 8] Grep gate asserts a derived total ('3 hits')** _(Subagent #1)_
- **[Step 7] Research claims a 4-space indent convention the main types file doesn't follow** _(Subagent #4)_
- **[Step 4] Warnings past the cap lose AMBIGUOUS_UNIT with no per-line marker** _(Subagent #6)_
- **[Step 2] Spec section 6 (F24 mapping) omits unparsed lines and ref re-indexing** _(Subagent #6)_
- **[Step 3] The stale-plan-path item for recipe_draft.py is resolved by Step 3 but not ticked** _(Subagent #6)_

### To-Do: Mechanical Fixes (auto-applied)
- [x] M1: Step 3 snapshot command now `cd backend && mkdir -p tests/snapshots && .venv/bin/python -c ... > tests/snapshots/recipe_draft_schema.json` _(applied by fixing subagent)_
- [x] M2: Rule 11 and the Step 4 never-drop test exclude section-header lines (rule 2), since headers are consumed by design _(applied by fixing subagent)_
- [x] M3: Rule 7 Unit bullet: a unit token must be a whole token, ending at whitespace, `(`, `)`, a trailing `.` followed by whitespace, or end of line. Added `)` beyond the M-item list, because the plan's own alt rows (`(180g)`, `(43g to 71g)`) need `)` to en _(applied by fixing subagent)_
- [x] M4: Rule 7 Quantity: a range may carry the unit on both ends (`43g to 71g`) only when both tokens normalize to the same `_UNIT_ALIASES` value; otherwise it is not a range, and the parenthesis is not an alt and stays in the name. Sibling sweep: rule 9 ran _(applied by fixing subagent)_
- [x] M5: The Step 7 test literal keeps the first three ingredient lines _(applied by fixing subagent)_
- [x] M6: Step 3 camelCase walk skips $defs entries with no `properties` (the draftWarningCodeEnum enum) _(applied by fixing subagent)_
- [x] M7: Step 6 Red seeds Ingredient(name="stray comment"), posts the text with that line inserted, and asserts line 5 (parsed False) has ingredientId None _(applied by fixing subagent)_
- [x] M8: The Step 4 quiche step now quotes the full line and refs exactly lines 9 (milk), 10 (eggs) and 15 (cheddar), in that order, qty/unit None _(applied by fixing subagent)_
- [x] M9: Step 8's exact '3 hits' gate is replaced by a per-file loop run from the repo root that prints nothing (2>/dev/null added so a missing file prints only the 'missing in' line) _(applied by fixing subagent)_
- [x] M10: Step 6 query compares func.lower(func.trim(Ingredient.name)) with the stripped, lowercased line name. The qualifier comparison (trim+lower on both sides) is unchanged _(applied by fixing subagent)_
- [x] M11: Spec section 6 adds notes->notes, the ref qty/unit -> RefSegmentCreate.qty/unit, that title is required and unique (409 on duplicate, F24 resolves), and that unparsed lines must be fixed or removed before save (removal re-indexes later ingredientInde _(applied by fixing subagent)_
- [x] M12: DraftUnit is dropped. RecipeDraftTypes.ts imports IngredientLineUnit and TextSegment from @/types/MealPlanTypes, and DraftMeasure/DraftIngredientLine use IngredientLineUnit. The constants import is removed _(applied by fixing subagent)_
- [x] M13: The DraftWarning code is typed `draftWarningCodeEnum` on the Python side; the note says the TS mirror names it DraftWarningCode _(applied by fixing subagent)_
- [x] M14: Rule 9 says _format_qty is imported from services.canonical_recipe and reused, never reimplemented _(applied by fixing subagent)_
- [x] M15: Step 6 imports state the submodule path; the 'check and decide' wording is removed _(applied by fixing subagent)_
- [x] M16: Step 8 adds a Types and units pointer to frontend/types/RecipeDraftTypes.ts and its tie to the spec's Changing the contract section _(applied by fixing subagent)_
- [x] M17: In The format, DraftIngredientLine.qualifiers defaults to Field(default_factory=list) _(applied by fixing subagent)_
- [x] M18: Research Findings now says the indent is mixed (MealPlanTypes 2, UITypes/SetterTypes 4); Step 7 says 2-space indent like MealPlanTypes.ts _(applied by fixing subagent)_
- [x] M19: Step 6 marker gate is now the test -f && ! grep -q form, run from the repo root. Added `test -f` beyond the M-item, because a bare `! grep -q` passes on a missing file _(applied by fixing subagent)_
- [x] M20: Step 4's first to-do deletes the dead constants and stale comments and rewrites the _HEADER_RE comment (the constant is kept, as Step 3 requires) _(applied by fixing subagent)_
- [x] M21: The Groups bullet moves after the Instructions + ref recovery bullet, content unchanged _(applied by fixing subagent)_
- [x] M22: Step 6 overwrites every section 8 per-recipe table written in Step 2 (all three owner recipes) from the actual parser output _(applied by fixing subagent)_
- [x] M23: Step 9 no-schema gate uses git -C <repo>. Cwd sweep: Step 2, Step 6 grep, Step 7, Step 8 and Step 9 npm lines now say 'from the repo root'; the pytest lines already had `cd backend &&` _(applied by fixing subagent)_
- [x] M24: Step 2 gate is a loop with one grep -qiF per term: Field reference, Persisted today?, draft-only, Normalization rules, never dropped, Worked examples, schema.org mapping, candidate column, Saving a draft, Changing the contract, ingredientIndex. The ' _(applied by fixing subagent)_
- [x] M25: test_owner_recipes_parse_as_workshopped_{chicken_marsala,quiche,cinnamon_rolls} and test_sample_recipes_round_trip (sibling sweep) go in backend/tests/test_recipe_draft_roundtrip.py, which Step 5's Verify runs _(applied by fixing subagent)_
- [x] M26: The Step 5 sourdough comparison uses data["qty"], data["unit"], data["name"], data.get("qualifiers") or [] _(applied by fixing subagent)_
- [x] M27: The `4 fl oz milk` row asserts no warning through parse_recipe_draft, as the 8 oz row does _(applied by fixing subagent)_
- [x] M28: Rule 5 defines a URL token (`https?://[^\s<>"]+`, trailing `.,;:!?)` stripped) and a host match on urlsplit().hostname at a dot boundary. Rules 3 and 4 refer to URL tokens _(applied by fixing subagent)_
- [x] M29: Step 3 Green adds a to-do: note in PUSH-REVIEW-FINDINGS.md that the recipe_draft.py part of that item is done (F23) _(applied by fixing subagent)_

### Design Decisions

| DD | Step | Decision | Labels | **Chosen** |
|---|---|---|---|---|
| DD-1 | 4 | Orphan group headings (empty block) drop content | dd/approach yes/low · Rec 1 | Heading needs a follower: first in its block AND a line/step follows; else an ordinary line/step; tests for `Salt` / `Serve` alone (asked, dd-261214-034) |
| DD-2 | 4 | Stored `lbm`/`ozm` don't re-parse | dd/testing yes/low · Rec 1 | Add `lbm`, `ozm` (and every enums value) as alias keys; `ozm` no warning; test rows `1lbm chicken`, `8ozm mushrooms` (assumed: dd-policy, dd-261214-030) |
| DD-3 | 4 | Parser can raise on `1/0`, huge digit runs | dd/error-handling yes/low · Rec 1 | Rule + test: zero denominator / non-finite → unparseable; `float()` never `int()`; `1/0 cup sugar` → 200 + UNPARSED_INGREDIENT (asked) |
| DD-4 | 3 | `unit` typed `str` vs vocabulary promise | dd/data-schema costly/med · Rec 1 | Enum type: `IngredientLineUnit \| None` on `DraftIngredientLine.unit`, `DraftMeasure.unit`, `DraftRefSegment.unit`; `DraftYield.unit` stays `str` (asked) |
| DD-5 | 4 | Ref matches inside decimals / mixed numbers | dd/approach yes/low · Rec 1 | Tighten + tests, **plus owner addition: partial usage** — a step naming a line's name with its unit (any alias) and a different quantity is a ref carrying that quantity and unit (`Add 0.5 tsp salt` vs `5 tsp salt` → ref qty 0.5 unit tsp); unit conversion across line + refs is the fold-back unit-toggle feature (asked, free text). **As applied:** written quantities are read by the rule 7 grammar and compared as numbers within 1e-9 (this replaces the candidate-text list and the denominators-2/3/4/8 common-fraction set); a written range is read whole and is a ref only when it equals a range measure exactly, otherwise it stays text; an exact measure beats a partial one on the same span, then the unchanged tie rule; `1 1/2 cups sugar` vs `1/2 cup sugar` → one ref qty 1.5 unit cup |
| DD-6 | 4 | Regex / ref-scan cost on 50k input | dd/approach yes/low · Rec 1 | Prose rule only (asked) |
| DD-7 | 4 | Edge inputs unpinned | dd/testing yes/low · Rec 1 | Repeated header appends; range keeps written order; CRLF + whitespace-only tests (assumed: dd-policy, dd-261214-031) |
| DD-8 | 4 | AMBIGUOUS_UNIT lost past the cap | dd/docs-wording yes/low · Rec 1 | Accept + spec sentence (asked) |
| DD-9 | 3 | `_UNIT_ALIASES` vs `unit_conversion.UNIT_ALIASES` | dd/naming-structure yes/low · Rec 1 | Private in recipe_draft.py + comment (asked) |
| DD-10 | 3 | Empty draft between Step 3 and 4 commits | dd/approach yes/low · Rec 1 | Accept + Step 3 note (asked, after an example) |
| DD-11 | 4 | Never-drop test misses duplicates / wide ref spans | dd/testing yes/low · Rec 1 | Ingredient count equality + ref-gap alignment (assumed: dd-policy, dd-261214-032) |
| DD-12 | 7 | TS mirror checked only on sourdough fields | dd/testing yes/low · Rec 1 | Check every interface's keys against the pinned schema snapshot (asked) |
| DD-13 | 2 | Brands parsed as qualifiers would duplicate catalog Ingredients | dd/data-schema yes/low · no Rec | Owner (forwarded note): brands are not qualifiers; deterministic parser can't tell, they block the exact match (DD-2) so the line shows unmatched; spec + F24 rule: review lets the user remove a qualifier or move it to modifiers before save; LLM adapters put recognized brands in modifiers (asked) |

#### Whole-document re-run
- [x] R1-DD-12 key check omits RecipeDraftRequest (closed-list gap, check 5) _(applied by whole-document re-run)_
- [x] Rule 9 'extra words before it' mislabels `227g onions` _(applied by whole-document re-run)_
- [x] R1-DD-6 vs the prescribed `_recover_refs` signature (needs reconciliation): the orchestrator added `_build_ref_pattern(lines)`, called once per recipe by `parse_recipe_draft`, and passed its pattern to `_recover_refs` (a plan-internal helper, not existing code).

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| DD-4 enum typing | 1 | field `IngredientLineUnit / None` in a pydantic model | import ok; schema anyOf $refs to massUnitsEnum/volumeUnitsEnum/countUnitsEnum + null; M(unit='g').unit is massUnitsEnum. |
| DD-4 full models + camelCase walk | 1 | all plan models with enum units | $defs = DraftIngredientLine, DraftInstruction, DraftMeasure, DraftRefSegment, DraftSource, DraftTimes, DraftWarning, Dra |
| DD-4 construct-don't-assign note | 1 | line.unit = 'g' after construction | stored as plain 'g'; model_dump_json emits PydanticSerializationUnexpectedValue warning (Expected `enum`) |
| DD-4 Step 3 test_unit_fields_use_line_unit_vocabulary | 1 | happy + negative | unit=='g' True; DraftRefSegment(unit='cups') and DraftMeasure(unit='x') raise ValidationError; ref model_dump(mode='json |
| DD-3 float semantics | 1 | float('9'*5000), float('1')/float('0') | inf (isfinite False); ZeroDivisionError: float division by zero -> rule says zero denominator is checked, not caught imp |
| DD-12 JSON import + key check | 1 | scratch copy of frontend/shared/configs at $TMPDIR/ddapply/repo (node_modules entries symlinked, .tmp excluded) with a g | tsc exit 0; 3/3 tests pass; eslint exit 0; effective resolveJsonModule true via moduleResolution bundler (TS 5.7.3) |
| DD-12 negative path | 1 | snapshot key renamed qtyMax->qtyMaxx; literal key typo qtymax | vitest: DraftMeasure test fails (1 failed / 2 passed); tsc: TS2561 'qtymax' does not exist in type 'DraftMeasure' |
| DD-5 / DD-11 fixture counts | 1 | Appendix A.3 text | 12 non-blank Instructions lines; step 0 text matches the expected segment concatenation; 8 non-blank Ingredients lines ( |
| all | 7 | stale wording | no 'word boundar', 'DraftUnit', 'common fraction', 'low end', 'measures that differ'; 'unit: str'/'unit: string' only on |
| repo hygiene | 1 | git status | only `?? plans/recipe-format/` (no repo writes outside the plan/review; scratch in $TMPDIR) |
| M1 snapshot mkdir | 1 | landed Step 3 command with output path swapped to $TMPDIR/m1/tests/snapshots (repo kept clean) | pass: without mkdir 'No such file or directory' exit 1; with mkdir exit 0 and the file json.load()s |
| M1 snapshot mkdir | 7 | plan text for the snapshot path | pass: Step 2 section 9, Step 3 test, Step 3 command and Step 7 import all use backend/tests/snapshots/recipe_draft_schem |
| M1 snapshot mkdir | 6 | producer Step 3 command -> consumers test_response_schema_is_pinned (Step 3) and Step 7 JSON import | pass: file written in Step 3 before Step 7 reads it at ../../../backend/tests/snapshots/recipe_draft_schema.json; vitest |
| M2 never-drop excludes headers | 1 | rule 11 + Step 4 never-drop box, sourdough/Appendix A section headers | pass: rule 11 and Step 4 both exclude rule-2 headers; rule 2 says headers switch sections (consumed), so a header line i |
| M2 never-drop excludes headers | 2 | defect state: header not excluded vs landed text | pass: with headers included the line 'Ingredients' is in no field -> test would fail; with exclusion every remaining lin |
| M2 never-drop excludes headers | 7 | wording 'never drop' | pass: DD-7, rule 11, Step 2 section 4 and Step 4 consistent |
| M3 whole-token unit + row | 1 | rule 7 Unit bullet on Appendix A lines and Step 4 rows | pass: `l`/`c` fail before `a`/`l` (word chars); `lb` fails before `m`, `lbm` ends at space; `g` ends at `)` or space; ro |
| M3 whole-token unit + row | 2 | defect state: prefix-matching unit | pass: prefix match would read unit L with name `arge cloves garlic`, so the row (unit ea, name `cloves garlic`) fails on |
| M3 whole-token unit + row | 7 | unit boundary wording | pass: no 'word boundar' left; rule 9 Boundaries bullet uses the matching non-word-char end |
| M4 range with unit on both ends | 1 | rule 7 Quantity + Step 4 row `3 to 5 tablespoons (43g to 71g) water, ice-cold` + rule 9 range bullet | pass: row expects qty 43, qtyMax 71, unit g, alt {3,5,tbsp}, modifiers ice-cold (ice-cold contains `cold`, a prep word) |
| M4 range with unit on both ends | 2 | mutation: mismatched units `1g to 2ml` | pass: not a range measure; inside an alt the parenthesis stays in name text, so no alt is set |
| M4 range with unit on both ends | 7 | range wording sweep | pass: rule 7, rule 9 range bullet, Step 4 boundary rows and R1-DD-5/7 agree; no 'low end'/'high end' rule wording left e |
| M5 Step 7 literal keeps three lines | 1 | SOURDOUGH_DATA['instructions'][0] | pass: refs ingredient_index 0, 1, 2 -> three lines needed for the `< recipeIngredients.length` test |
| M5 Step 7 literal keeps three lines | 6 | producer Step 6 sourdough JSON -> consumer Step 7 literal | pass: Step 6 runs before Step 7; the literal is copied from its output |
| M5 Step 7 literal keeps three lines | 7 | 'first ingredient line' wording | pass: only 'first three ingredient lines' remains |
| M6 camelCase walk skips enum $defs | 1 | model schema with the plan's models (DD applier's scratch models_check.py) | pass: no-properties defs = countUnitsEnum, draftWarningCodeEnum, massUnitsEnum, volumeUnitsEnum; camel bad: [] |
| M6 camelCase walk skips enum $defs | 2 | defect: walk without the skip | pass: KeyError on the four enum $defs, so the skip is required; with skip the walk passes |
| M6 camelCase walk skips enum $defs | 5 | closed list of enum $defs named in Step 3 | pass: Step 3 names exactly the four no-properties $defs the schema produces |
| M6 camelCase walk skips enum $defs | 7 | enum list propagation | pass: The format Unit typing bullet and Step 3 name the same three unit enums |
| M7 stray comment line | 1 | SOURDOUGH_CANONICAL_TEXT.replace('7g yeast, active dry\n', ..., 1) | pass: '7g yeast, active dry\n' occurs once; inserted line is 6th in the only Ingredients block (block starts with a pars |
| M7 stray comment line | 2 | defect: matcher not excluding unparsed lines | pass: without the parsed filter it would match (name equal, None≡[]), so the assertion ingredientId None fails on the de |
| M7 stray comment line | 7 | line indices in Step 6 Red | pass: lines 0-4 keep sourdough order (flour ww, flour ap, water, salt, yeast) and line 5 is the stray line |
| M8 quiche step refs 9/10/15 | 1 | Appendix A.2 Ingredients | pass: `227g milk` exact primary of 9 (qualifier `whole` optional), `5 eggs` bare count ea of 10, `113g cheddar` exact pr |
| M8 quiche step refs 9/10/15 | 2 | defect: refs a different set (e.g. include 13 table salt) | pass: bare `salt` has no quantity, so a ref there would violate rule 9 and the exact-lines assertion catches it |
| M8 quiche step refs 9/10/15 | 7 | quiche step expectations elsewhere | pass: Step 4 row plus the Appendix A.2 source line; Step 5 quiche makes no conflicting ref claim |
| M9 Step 8 per-file loop | 1 | repo root, pre-implementation | pass: prints 'missing in' for all 3 (expected before Step 8), exit 0; missing file prints only its missing line |
| M9 Step 8 per-file loop | 2 | defect (pointer absent) vs correct variant | pass: defect prints lines; correct variant prints nothing |
| M9 Step 8 per-file loop | 3 | live tree: CLAUDE.md exists, RecipeDraftTypes.ts not yet | pass: gate runs after Steps 3, 7 and 8 create/edit the three files |
| M9 Step 8 per-file loop | 7 | exact-count gates | pass: no '3 hits' / 'prints 0' left |
| M10 trimmed lowercase name query | 1 | fixer's in-memory SQLite run | pass: matches ' Water '; 'nope' -> [] |
| M10 trimmed lowercase name query | 7 | DD-2 wording vs Step 6 | pass: DD-2 'case-insensitive, trimmed' and Step 6 query agree |
| M11 spec section 6 additions | 1 | backend/models/recipe.py, routers/recipes.py | pass: Recipe.title Field(unique=True), notes str/None exists; routes map IntegrityError to 409 |
| M11 spec section 6 additions | 6 | consumer RefSegmentCreate | pass: RefSegmentCreate has ingredient_index, qty?, unit? so the ref qty/unit mapping is valid |
| M11 spec section 6 additions | 7 | F24 mapping wording | pass: section 6, Step 5 and Research Findings agree |
| M12 TS uses IngredientLineUnit | 1 | frontend/types/MealPlanTypes.ts; DD applier's scratch typecheck of the Step 7 types | pass: both exported (lines 313, 98); tsc exit 0 with Step 7 types |
| M12 TS uses IngredientLineUnit | 7 | DraftUnit / constants import | pass: no DraftUnit, ingredientUnitOptions or assets/constants left |
| M13 Python enum name | 1 | Step 3 test_warning_codes + The format DraftWarning | pass: Python side uses draftWarningCodeEnum everywhere (format, Step 3 tests, Step 3 Green) |
| M13 Python enum name | 5 | warning code list | pass: format, Step 3 test and Step 7 TS union list the same 5 codes |
| M13 Python enum name | 7 | DraftWarningCode on Python side | pass: DraftWarningCode only in the TS-mirror note and Step 7 |
| M14 _format_qty reuse (superseded by DD-5) | 1 | rule 9 Written quantity bullet | pass: no import instruction left; _format_qty named only as the renderer whose output reads back as the same number; no  |
| M14 _format_qty reuse (superseded by DD-5) | 7 | stale import sweep | pass: only rule 9's numeric sentence mentions _format_qty |
| M15 Step 6 imports | 1 | module paths | pass: sqlmodel Session/select, database get_session, models.ingredient Ingredient all exist; sqlalchemy func used in rou |
| M15 Step 6 imports | 7 | 'check and decide' wording | pass: none left |
| M16 CLAUDE.md Types and units pointer | 1 | CLAUDE.md Frontend architecture Types and units bullet | pass: bullet exists and contains the MealPlanTypes.ts sentence the edit anchors after |
| M16 CLAUDE.md Types and units pointer | 6 | consumer Step 8 per-file loop | pass: the added sentence cites docs/recipe-format.md, which satisfies the CLAUDE.md leg of the loop |
| M16 CLAUDE.md Types and units pointer | 7 | spec section name | pass: same section name in Step 2 section 9, Step 2 gate, Step 3 and Step 8 |
| M17 qualifiers default_factory | 1 | models_check.py (plan models) | pass: DraftIngredientLine builds with qualifiers [] default; schema camelCase passes |
| M17 qualifiers default_factory | 7 | list defaults | pass: format and Step 3 Green both use Field(default_factory=list) |
| M18 indent wording | 1 | frontend/types indent | pass: MealPlanTypes.ts 2-space; Step 7 says 2-space like MealPlanTypes.ts |
| M18 indent wording | 7 | indent mentions | pass: Research Findings and Step 7 agree |
| M19 Step 6 marker gate | 1 | $TMPDIR/wd/docs/recipe-format.md (stands in for repo root; grep/test only) | pass: marker present exit 1; removed exit 0; fixer: missing file exit 1 |
| M19 Step 6 marker gate | 2 | defect (marker left) vs correct (marker replaced by JSON) | pass: fails on defect, passes on correct |
| M19 Step 6 marker gate | 6 | producer Step 2 marker text -> consumer Step 6 gate | pass: Step 2 writes `<!-- filled in Step 6 -->`, which the gate's 'filled in Step 6' matches |
| M20 delete dead code/comments | 1 | backend/services/recipe_draft.py | pass: every named target exists (lines 25, 28, 34, 41, 112, 177); _HEADER_RE kept as Step 3 requires and rules 4/6 use |
| M20 delete dead code/comments | 7 | _HEADER_RE references | pass: rule 4, rule 6, Step 3 Keep list and Step 4 to-do consistent |
| M21 Groups bullet move | 1 | Step 4 to-do order | pass: Groups box after Instructions + ref recovery, content intact; no step references the old order |
| M21 Groups bullet move | 7 | order references | pass: one occurrence; Step 5 'groups as in Step 4' still resolves |
| M22 Step 6 overwrites all section 8 tables | 1 | Step 2 section 8 + Step 6 to-do | pass: Step 2 writes a table per owner recipe; Step 6 overwrites all three from parser output |
| M22 Step 6 overwrites all section 8 tables | 6 | producer Step 2 hand tables -> consumer Step 6 regeneration | pass: Step 6 runs after the parser exists (Steps 4-5) |
| M23 cwd sweep + git -C | 1 | repo | pass: prints nothing, exit 0; fixer's negative vs main~30 printed 14 files changed |
| M23 cwd sweep + git -C | 3 | live tree with untracked plans/recipe-format/ | pass: only ?? plans/recipe-format/, outside the gate's pathspecs |
| M23 cwd sweep + git -C | 7 | npm/npx lines cwd | pass: Steps 7, 8 gate, 9 say 'from the repo root'; package.json scripts typecheck/lint/test exist at root |
| M24 Step 2 per-term loop | 1 | $TMPDIR/wd/docs/recipe-format.md | pass: missing file prints all 11 'missing:' lines, exit 0; a file holding the Step 2 section titles/quotes prints nothin |
| M24 Step 2 per-term loop | 2 | defect (term removed) vs producer-built spec text | pass |
| M24 Step 2 per-term loop | 5 | term list vs Step 2 sections | pass: each term comes from text Step 2 mandates (section titles 2,3,5-9, the section 4 quote 'never dropped', column 'Pe |
| M24 Step 2 per-term loop | 7 | '^## ' count gate | pass: no heading-count gate left |
| M25 test file placement | 1 | Step 5 to-dos and Verify | pass: all four Step 5 tests named in backend/tests/test_recipe_draft_roundtrip.py, which the Step 5 Verify runs |
| M25 test file placement | 7 | test names | pass: Step 5 only |
| M26 sourdough dict access | 1 | SOURDOUGH_DATA['ingredients'] | pass: dicts with name/qualifiers/qty/unit, no modifiers key, water qualifiers None -> `or []`; 750 == 750.0 and str-enum |
| M26 sourdough dict access | 7 | attribute-style access | pass: only hit is data.get("qualifiers") (dict access, intended); no attribute access left |
| M27 fl oz row no warning | 1 | Step 4 table | pass: asserts via parse_recipe_draft like the 8 oz row; rule 7 bare-oz bullet excludes `fl` |
| M27 fl oz row no warning | 7 | oz rows | pass: 8 oz -> warning, 4 fl oz and 8ozm -> none, consistent with rules 7-8 |
| M28 URL token rule | 1 | cinnamon URL line, kingarthur URL, '(see https://m.youtube.com/a).' | pass: youtu.be token stops before ' en place' -> video; kingarthur -> url; m.youtube.com stripped of ').' -> video |
| M28 URL token rule | 2 | negative host notyoutube.com | pass: url, not video |
| M28 URL token rule | 7 | URL wording in rules 3/4 and Step 5 sources | pass: rules 3, 4, 5 use the token; Step 5 cinnamon source URL equals the token |
| M29 PUSH-REVIEW-FINDINGS note | 1 | plans/PUSH-REVIEW-FINDINGS.md | pass: item exists (line 216) and cites backend/services/recipe_draft.py:7 |
| M29 PUSH-REVIEW-FINDINGS note | 7 | item name | pass: Step 3 Green names the item exactly |
| R1-DD-1 orphan/mid-block headings (rule 6, Step 4 rows) | 1 | Appendix A Ingredients/Instructions blocks | pass: Crust/Filling/`Mis en place in big glass bowl` stay headings; cinnamon line 0 alone -> unparsed line; Marsala/quic |
| R1-DD-1 orphan/mid-block headings (rule 6, Step 4 rows) | 2 | defect: old rule (heading anywhere) | pass: old rule makes Salt a heading with no lines; the new row (Salt is line 1) fails on it |
| R1-DD-1 orphan/mid-block headings (rule 6, Step 4 rows) | 7 | heading wording | pass: rules 6, 7 Unparseable, 9, 11 and Step 4 never-drop use 'group heading'/'non-heading' consistently |
| R1-DD-2 enums values as alias keys | 1 | enums.py values vs rule 8 key list | pass: not alias keys: [] |
| R1-DD-2 enums values as alias keys | 5 | alias table closed list | pass: every enums value (g kg lbm ozm mL L cm³ gal qt pt cup fl oz tbsp tsp ea) is a key |
| R1-DD-2 enums values as alias keys | 7 | lbm/ozm propagation | pass: rule 8, Step 4 rows and R1-DD-2 agree (ozm no warning) |
| R1-DD-3 never raise | 1 | float semantics | pass: inf -> not finite (DD applier also confirmed 1/0 raises ZeroDivisionError, so the rule's explicit zero-denominator |
| R1-DD-3 never raise | 2 | defect: unguarded division | pass: unguarded code 500s; row asserts 200 + parsed False + UNPARSED_INGREDIENT; rule 6 gives no heading (alone in block |
| R1-DD-3 never raise | 7 | never-raise wording | pass: rule 7, rule 9 and R1-DD-3 agree |
| R1-DD-4 IngredientLineUnit typing | 1 | plan models | pass: ref props [ingredientIndex, qty, t, unit]; dump(mode=json) {'t':'ref','ingredientIndex':1,'qty':30.0,'unit':'g'};  |
| R1-DD-4 IngredientLineUnit typing | 2 | negative: 'cups' and 'x' | pass: both raise ValidationError; str/None control accepts 'cups' |
| R1-DD-4 IngredientLineUnit typing | 6 | consumer Step 5 sample round trip normalize_unit(fixture unit) == line.unit | pass: equality holds (str Enum) |
| R1-DD-4 IngredientLineUnit typing | 7 | str/None on unit fields | pass: `unit: str`/`unit: string` only on DraftYield (intended) |
| R1-DD-5 rule 9 partial refs + boundaries | 1 | Appendix A + sourdough steps | pass: cinnamon step 0 -> one partial ref line 1 qty 30 g (`150mL(g)` fails the whitespace-before-name requirement); step |
| R1-DD-5 rule 9 partial refs + boundaries | 2 | defect: no decimal boundary / no whole-range read | pass: defect yields ref at `5`/`2`; rows expect ref{qty 0.5} and one text segment |
| R1-DD-5 rule 9 partial refs + boundaries | 3 | live fixture text | pass: no other step in the fixtures gains an unexpected partial ref (e.g. quiche `Distribute 71g butter` refs line 3 exa |
| R1-DD-5 rule 9 partial refs + boundaries | 6 | ref qty/unit -> F24 RefSegmentCreate.qty/unit and Fold-back intake 2 | pass: section 6 maps ref qty/unit; intake 2 names partial amounts |
| R1-DD-5 rule 9 partial refs + boundaries | 7 | 'stays text' list and old cinnamon expectation | pass: old 'cinnamon step 0 stays text' row replaced; rule 9 stays-text list fixed by this run (`227g onions` wording) |
| R1-DD-6 performance prose | 1 | Step 4 restructure to-do vs `_recover_refs(step_text, lines, referenced)` signature | fail: 'compiles one regex per recipe' while _recover_refs is called per step with no pattern argument; see needs_reconci |
| R1-DD-6 performance prose | 7 | R1-DD-6 summary | pass: summary says prose rule, no test |
| R1-DD-7 repeated header, written order, CRLF, whitespace | 1 | SOURDOUGH_CANONICAL_TEXT.replace('\n','\r\n') and '  \n\t\n' | pass: identical stripped lines -> equal model_dump; whitespace-only -> all lines blank -> empty draft, no warnings |
| R1-DD-7 repeated header, written order, CRLF, whitespace | 2 | defect: no rstrip of \r | pass: raw/notes would keep \r and the equality test fails |
| R1-DD-7 repeated header, written order, CRLF, whitespace | 7 | range order wording | pass: rule 7 and R1-DD-7 say written order; no 'low end' |
| R1-DD-8 warnings cap sentence | 1 | rule 10 vs Step 2 section 4 | pass: both say past the cap parsed:false still marks unparsed lines and an oz warning may be lost |
| R1-DD-8 warnings cap sentence | 7 | cap numbers | pass: 50 + 1 terminal = 51 in rule 10 and Step 4 |
| R1-DD-9 private _UNIT_ALIASES | 1 | backend/services/unit_conversion.py | pass: names cited in the comment exist |
| R1-DD-9 private _UNIT_ALIASES | 7 | alias table naming | pass: rule 8, Step 3 Green and test_unit_aliases_map_into_vocabulary consistent |
| R1-DD-10 empty draft between Steps 3-4 | 1 | tests posting to /recipe/draft | pass: only backend/tests/test_recipe_draft.py; Step 3 keeps only the empty-text and max-length tests, both pass with an  |
| R1-DD-10 empty draft between Steps 3-4 | 4 | per-step commit simulation | pass: suite green at the Step 3 commit; no halt added |
| R1-DD-10 empty draft between Steps 3-4 | 7 | note placement | pass: Step 3 and the Review decisions list agree |
| R1-DD-11 never-drop strengthening | 1 | Appendix A + sourdough Ingredients sections | pass: Marsala 12=12+0, quiche 19=17+2, cinnamon 8=7+1, sourdough 5=5+0; gaps e.g. `30g AP flour`, `227g milk`, `750g flo |
| R1-DD-11 never-drop strengthening | 2 | defect: dropped duplicate margarine line; ref span swallowing `, few turns` | pass: (i) 11+0 != 12 fails; (ii) gap ending in non-name text fails |
| R1-DD-11 never-drop strengthening | 7 | never-drop wording | pass: consistent |
| R1-DD-12 TS keys vs snapshot | 1 | DD applier scratch $TMPDIR/ddapply/repo with Step 7 types + snapshot | pass after this run's gate fix: 4 passed incl. RecipeDraftRequest vs schema.request.properties; tsc 0; eslint 0 |
| R1-DD-12 TS keys vs snapshot | 2 | mutations: snapshot key rawTextX / qtyMaxx; literal typo | pass: vitest 1 failed / 3 passed; tsc TS2561 |
| R1-DD-12 TS keys vs snapshot | 5 | closed interface list vs Step 7 declarations | fail then fixed: RecipeDraftRequest was declared but not checked; added by this run (gate_fixes[0]) |
| R1-DD-12 TS keys vs snapshot | 6 | producer Step 3 snapshot -> consumer Step 7 import path | pass |
| R1-DD-12 TS keys vs snapshot | 8 | new Step 7 to-do box | pass: covered by the Step 7 Verify box (npm run typecheck && npx vitest run that file && npm run lint) |
| R1-DD-13 brands stay qualifiers | 1 | rule 7 Name and parts on the two quiche lines | pass: matches Step 4 row and rule 7 examples |
| R1-DD-13 brands stay qualifiers | 7 | brand wording | pass: rule 7, Step 2 sections 3 and 6, Review decisions agree |
| Review decisions subsection + DD-6 pointer | 1 | Design decisions section | pass: R1-DD-1..13 listed once each; plan DD-6 points to R1-DD-5; every cited rule/step location exists |
| Review decisions subsection + DD-6 pointer | 7 | R1 ids cited in body | pass: every body citation resolves to a listed entry |
| Phase 0 tool extraction (all edits) | 1 | first tokens of every command span: cd, .venv/bin/pytest, .venv/bin/python, mkdir, test, grep, for, git, npm, npx | pass: all present (npm 11.21.3, git 2.43.0); scripts typecheck/lint/test exist in package.json |

## Review — 2026-12-14 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/recipe-format/recipe-format.md blob 41f253f4b6832206b985eec37aceed769ff3e4e8

### Summary
Pass 2: 4 major findings (down from Pass 1), all in Step 4's parsing and test rules: the never-drop gap check fails on sourdough, range refs vs alt ranges, a URL parse that raises, and untested tie-break rules. The rest are minors. Needs changes; Pass 3 follows.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 1 major, 2 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 2 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 2 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 3 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 2 major, 4 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 2 major, 6 minor |

### Findings

#### Major
- **[Step 4] Never-drop gap check (R1-DD-11 ii) fails on the sourdough fixture under its literal 'split at text segments' reading** _(Subagent #1)_: The Never drop (rule 11) to-do says: 'for each step, split its cleaned source line at its text segments: the non-empty gaps correspond one-to-one, in order, with the step's ref segments, and each gap starts with a digit ... and ends with the referenced line's name ... optionally followed by its rendered qualifiers'. A text segment can also occur inside a ref span, so locating each text segment by 
- **[Step 4] Rule 9 tie-break rules (exact beats partial; lowest not-yet-referenced line) have no test that can fail** _(Subagent #5)_: Rule 9 *Scan and ties* (R1-DD-5) says that when several lines give a mention over the same span, an exact measure (primary or alt) beats a partial usage, and among the rest the lowest-index line not yet referenced in the recipe wins, else the lowest-index line. I checked every prescribed ref expectation (Step 4's sourdough, Marsala, quiche and cinnamon rows, the four Boundaries rows, and Step 5's 
- **[Step 4] A written range that equals the line's alt range cannot be carried by DraftRefSegment (no qtyMax), and 'equal' is undefined for a single quantity against a range line** _(Subagent #6)_: In rule 9, *Written quantity* says a written range 'is a mention only when it equals one of the line's range measures exactly', and that plural includes the `alt`. *Which amount the ref carries* then says 'equal to the `alt` → `qty`/`unit` are the alt's `qty` and `unit`'. `DraftRefSegment` has only `qty`/`unit`, with no `qtyMax` (*The format*; `RefSegmentCreate` in models/recipe_instruction_segmen
- **[Step 4] Rule 5's urlsplit(url).hostname raises ValueError on a bracketed URL token, so the 'parser never raises' promise (R1-DD-3) breaks and the route returns a 500** _(Subagent #6)_: Rule 5 classifies every URL token through `urllib.parse.urlsplit(url).hostname`, and the token regex `https?://[^\s<>"]+` accepts `[`. Verified in the repo venv (`cd backend && .venv/bin/python -I -c "from urllib.parse import urlsplit; urlsplit('https://[abc').hostname"`): it raises `ValueError: Invalid IPv6 URL`. Any pasted text with a line or notes token like `https://[abc` (a truncated paste, o

#### Minor
- **[Step 4] `_parse_quantity(text) -> (qty, qtyMax, rest)` cannot express the both-ends range form `43g to 71g`** _(Subagent #1)_: Rule 7 Quantity (M4) accepts a range with a unit on each end (`43g to 71g`) only when both unit tokens normalize to the same alias value, and that value becomes the measure's unit and `unitRaw`. In that form the unit sits between the two numbers, so deciding the range needs unit parsing inside quantity parsing. The Step 4 helper list gives `_parse_quantity(text)` returning `(qty, qtyMax, rest)` an
- **[Step 4] R1-DD-6's single `finditer` pass can lose a rule 9 mention when the longest name alternative is rejected in Python** _(Subagent #1)_: Rule 9 says: at each position, take the longest mention. A mention needs a unit that is an alias of that line's own measure units. R1-DD-6, the Step 4 restructure to-do, compiles one regex holding the lines' names 'longest first', then resolves 'the line and the amount ... in Python, with no per-line or per-position re-scan'. The regex cannot check whether a line's units are compatible. When a lon
- **[Step 2] F24 mapping says removing a line re-indexes later refs, but not what happens to refs pointing at the removed line** _(Subagent #2)_: Spec section 6 (Step 2) says unparsed lines must be fixed or removed in review, and that removing a line re-indexes every later `ingredientIndex`. It does not say what happens to a ref whose `ingredientIndex` is the removed line itself. Unparsed lines are never ref targets, because rule 9's candidates are `parsed=True` lines with a `qty`. But review can also remove a parsed line, for example a dup
- **[Step 4] Pass-1 reorder put the Instructions/ref-recovery bullet before Groups, but its owner-recipe ref tests depend on rule 6 ingredient headings** _(Subagent #3)_: Cross-fix interaction with pass-1 Minor finding 'Groups Red/Green sub-bullet asserts instruction groups before the Instructions bullet creates steps' (Subagent #3), which was fixed by moving the 'Groups (rule 6)' bullet after 'Instructions + ref recovery (rule 9)'. The reverse dependency now bites. Several assertions in the Instructions bullet only pass once rule 6 consumes ingredient group headin
- **[Step 3] Step 3's test pruning leaves two dead constant imports and a stale module docstring until Step 4** _(Subagent #3)_: Step 3 keeps only `test_empty_raw_text_returns_empty_collections` and `test_raw_text_over_max_length_is_rejected` and deletes the other six tests. Grep of the current file shows that `_MAX_WARNING_LINE_LEN` is used only in the truncation test and `_MAX_WARNINGS` only in the cap test, both deleted. Their imports are then dead from Step 3's commit onward. The module docstring still claims guarantee 
- **[Step 6] New draft_recipe signature departs from the router's keyword-only session convention** _(Subagent #4)_: Every route handler in the repo that takes a session declares it keyword-only and first: `read_recipe_canonical(*, session: Session = Depends(get_session), recipe_id: int)`, `create_recipe(*, session: Session = Depends(get_session), recipe: RecipeCreateWithNested)`, and all of routers/grocery_items.py (`create_grocery_item(*, session: ..., grocery_item: ...)`). Step 6 prescribes `def draft_recipe(
- **[Step 5] 'Seed it the way test_sample_recipes_seed.py does' leaves reuse vs copy of its helpers open** _(Subagent #4)_: The seeding and rendering that `test_sample_recipe_round_trip` needs already exist as `_seed_all(session)` (the five `app.instantiate_db_*` seeders in lifespan order, then commit) and `_render(session, recipe)` (the junction+Ingredient join ordered by `order`, the instructions ordered by `order`, then `render_canonical`) in backend/tests/test_sample_recipes_seed.py. Step 5 says only to seed 'the w
- **[Step 9] No-schema-change gate hard-codes this checkout's absolute path; a root-anchored pathspec is cwd- and checkout-independent** _(Subagent #4)_: Pass-1 M23 made the Step 9 gate cwd-independent with `git -C /home/rmila/Code/meals4irl diff main --stat -- backend/models backend/scripts backend/app.py`. That ties the gate to this one checkout. If F23 is run from a worktree (the repo's /worktree and /run-feature flow provisions `../<prefix>-wt-<slug>` checkouts), the gate diffs the main checkout, not the branch's working tree, and passes vacuou
- **[Step 3] test_unit_aliases_map_into_vocabulary passes on a non-vocabulary value `x`, and R1-DD-2's 'every enums.py value is a key' is unpinned** _(Subagent #5)_: Rule 8 says every `_UNIT_ALIASES` value is an `enums.py` value, and the test checks only that `unit_conversion.unit_family(value)` does not raise. Dry-run in the repo venv (`cd backend && .venv/bin/python -c ...`): `unit_family('x')` returns 'count' and does not raise, so a defect alias value `x` (for example `"each": "x"`) passes the test. With R1-DD-4's enum typing, the parser would then raise V
- **[Step 6] match_ingredients tests cannot fail on an order-sensitive qualifier compare or a missing stored-side trim** _(Subagent #5)_: Step 6's direct unit test claims 'qualifiers in a different order and case' but uses the one-element lists `["Whole Wheat"]` vs `["whole wheat"]`. A one-element list has no order, so a defect that compares lowercased lists instead of sets passes. M10 (pass 1) added `func.trim` on the stored `Ingredient.name`, but every seeded name (`flour`, `Water`, `salt`, `stray comment`) has no surrounding whit
- **[Step 2] Spec gate checks section titles but none of the fields the F23 Expected end state lists** _(Subagent #5)_: META-PLAN F23's Expected end state says the spec names every field and covers at least recipe kind, servings, times, source, the ingredient-line parts (qty with ranges, normalized unit with the raw text kept, qualifiers, modifiers, the optional matched id, the raw line) and warnings. The Step 2 loop greps only section titles plus `draft-only`, `candidate column` and `ingredientIndex`. A spec that 
- **[Step 7] TS closed vocabularies are pinned to a hand-written 5, not to the snapshot, so backend drift is not caught** _(Subagent #5)_: R1-DD-12 checks every interface's keys against the snapshot, but the TS string unions are checked only against a hand-written list. `DraftWarningCode` is checked by `codes ... satisfies readonly DraftWarningCode[]` with length 5. `DraftSourceKind` is not checked at all. If the backend adds a sixth warning code or source kind and the snapshot is regenerated (Step 2 §9 *Changing the contract*), the 
- **[Step 4] Rule 9's 'longest mention' differs from the prescribed one-pass regex: the longest textual match can resolve to no line and swallow a shorter valid mention** _(Subagent #6)_: Rule 9 says 'At each position take the longest mention', where a mention requires a unit that is an alias of that line's measure units. The Step 4 performance to-do (R1-DD-6) prescribes one compiled regex, with names and qualifier suffixes longest first, scanned in one `finditer` pass, and 'resolving the line and the amount in Python, with no per-line or per-position re-scan'. When the longest tex
- **[Step 4] Rule 6's Ingredients clause 'followed in that block by a line that parses' does not say whether that means the next line or any later line** _(Subagent #6)_: Rule 6 (R1-DD-1) makes an Ingredients line a group heading when it 'fails the line grammar, has no comma and is followed in that block by a line that parses'. Take the block `Sauce stuff` / `zzz` / `1 cup broth`. If the clause means any later line, `Sauce stuff` is a heading. If it means the next line, `Sauce stuff` is an unparsed line. Two implementers would produce different `recipeIngredients` 
- **[Step 4] Helper signatures cannot carry a both-ends range unit or the AMBIGUOUS_UNIT signal to parse_recipe_draft** _(Subagent #6)_: Step 4's restructure to-do fixes `_parse_quantity(text) -> (qty, qtyMax, rest)` and `_parse_ingredient_line(line) -> DraftIngredientLine | None`. The two-unit range form in rule 7 (`43g to 71g`, accepted only when both unit tokens normalize to the same value) needs unit parsing inside the quantity parse, which `_parse_quantity`'s return shape cannot report. `_parse_unit` returns `ambiguous`, but `
- **[Step 2] Rule 3 vs rule 4: unclear whether pre-header lines prepended to notes get rule 4's URL scan and UNKNOWN_SECTION check** _(Subagent #6)_: Rule 3 prepends further pre-header lines to `notes`. Rule 4 is titled *Notes section* and applies its URL-token scan and its lone-capitalized-word `UNKNOWN_SECTION` warning to 'a notes line'. Two cases are therefore undefined: a pre-header line `Adapted from https://x.example/r`, which has a URL but is not exactly one token (is it a source?), and a pre-header `Equipment` line (does it add UNKNOWN_
- **[Step 5] A stored recipe whose first ingredient has no qty and no qualifiers re-parses as a group heading, so its canonical text does not round-trip** _(Subagent #6)_: The renderer prints a qty-less line as the bare name (`_format_ingredient_line`: `if qty is None: return f"{name}{suffix}"`). It prints all lines in one block, first line right after the header's blank line. Take a stored recipe whose first ingredient line is, say, `parsley` (qty None, qualifiers None) or `Salt`, followed by parsed lines. Rule 6 makes that first line a group heading: clause (c) fo
- **[Step 2] Partial-usage refs make duplicate React keys reachable when a saved step refs the same line twice** _(Subagent #6)_: `InstructionsListItem` renders each ref as `<IngredientUnitConverter … key={resolvedRi.id} />`, keyed only by the line id. R1-DD-5's partial usage makes two refs to the same line in one step a normal draft outcome (`Add 30g AP flour … then the remaining 420g AP flour` → two refs to line 1). Once F24 saves such a draft, React warns about duplicate keys and can mis-reconcile the spans. The bug preda

### To-Do: Mechanical Fixes (auto-applied)
- [x] Never-drop gap check (R1-DD-11 ii) fails on the sourdough fixture under its literal 'split at text segments' reading _(Subagent #1)_
- [x] The 'qualifiers in a different order' unit test uses one-element lists, so order is never exercised _(Subagent #2)_
- [x] Step 3's test pruning leaves two dead constant imports and a stale module docstring until Step 4 _(Subagent #3)_
- [x] No-schema-change gate hard-codes this checkout's absolute path; a root-anchored pathspec is cwd- and checkout-independent _(Subagent #4)_
- [x] Never-drop ref-gap alignment (R1-DD-11 (ii)) fails on the correct sourdough output when implemented as written _(Subagent #5)_
- [x] match_ingredients tests cannot fail on an order-sensitive qualifier compare or a missing stored-side trim _(Subagent #5)_
- [x] Spec gate checks section titles but none of the fields the F23 Expected end state lists _(Subagent #5)_

#### Design Decisions

| DD | Step | Context | **Chosen** |
|---|---|---|---|
| P2-DD-1 | 4 | A written range equal to a line's alt (or primary) range cannot fit one `DraftRefSegment` (no `qtyMax`); "equal" undefined for one number vs a range | Two separate refs, one per end, each with its own `qty` and the range's unit; separator stays text; second ref consumes the name; canonical text renders the name twice (`Add 3tbsp water to 5tbsp water`) and re-parses to the same refs; equality is the `(qty, qtyMax, unit)` triple, so one number vs a range is a partial usage (asked, free text, dd-261214-047) |
| P2-DD-2 | 4 | `urlsplit(url).hostname` raises `ValueError` on `https://[abc`, breaking never-raise | Catch `ValueError` → `kind: "url"`; Step 4 test incl. route 200 (asked, dd-261214-048) |
| P2-DD-3 | 4 | Rule 9 "longest mention" vs R1-DD-6 one-pass regex: a rejected longest match swallows a shorter valid one | Accept: the longest textual match decides; if no line accepts it, it stays text (rule 9 + Step 4 restructure note) (asked, dd-261214-049) |
| P2-DD-4 | 4 | Rule 6 "followed in that block by a line that parses": next line or any later one | The next line; row `Ingredients\nSauce stuff\nzzz\n1 cup broth\n` → 3 lines, `Sauce stuff` unparsed, no titled group (asked, dd-261214-050) |
| P2-DD-5 | 4 | `_parse_quantity`/`_parse_unit` cannot carry the both-ends range or the AMBIGUOUS_UNIT signal | One `_parse_measure(text, pos) -> (qty, qtyMax, unit, unitRaw, end, ambiguous) \| None` for primary, alt and rule 9; `parse_recipe_draft` derives AMBIGUOUS_UNIT from `unitRaw`/`alt.unitRaw` (asked, dd-261214-053) |
| P2-DD-6 | 3/4 | Do prepended pre-header lines get rule 4's URL scan and UNKNOWN_SECTION? | Yes, rule 4 in full; test `T\nAdapted from https://x.example/r\n\nNotes\nn\n` → one url source (asked, dd-261214-051) |
| P2-DD-7 | 2 | A qty-less, qualifier-less first ingredient re-parses as a group title (no round trip) | Accept + spec §3 sentence, no test (asked, dd-261214-054) |
| P2-DD-8 | 2 | Duplicate React key in `InstructionsListItem` when a step refs one line twice | Carry to F24 as *Fold-back intakes* 3 (key by segment index), not a PUSH-REVIEW-FINDINGS edit (assumed: dd-policy, dd-261214-043) |
| P2-DD-9 | 2 §6 | F24 mapping silent on refs to a line removed in review | Those refs become text rendering the amount + name as the canonical renderer writes them; review shows the user a warning (owner addition) (asked, dd-261214-052) |
| P2-DD-10 | 6 | New `draft_recipe` signature departs from the keyword-only session-first convention | `def draft_recipe(*, session: Session = Depends(get_session), request: RecipeDraftRequest) -> RecipeDraftResponse:` (asked, dd-261214-055) |
| P2-DD-11 | 5 | Reuse vs copy of `_seed_all` / `_render` | Import both from `tests.test_sample_recipes_seed` (asked, dd-261214-056) |
| P2-DD-12 | 4 | Ref-recovery tests depend on rule 6 ingredient headings in a later bullet | Split Groups: Ingredients half before ref recovery, Instructions half after (assumed: dd-policy, dd-261214-044) |
| P2-DD-13 | 4 | Rule 9 tie-breaks have no test that can fail | Three rows: exact beats partial, not-yet-referenced line, bare-count partial (assumed: dd-policy, dd-261214-045) |
| P2-DD-14 | 3 | Alias test passes on a non-vocabulary value `x`; enum-values-as-keys unpinned | Values ⊆ enums vocabulary and every enum value (lowercased) a key, plus the `unit_family` loop (assumed: dd-policy, dd-261214-046) |
| P2-DD-15 | 7 | TS warning codes / source kinds pinned to a hand-written list, not the snapshot | Compare sorted `codes` with `$defs.draftWarningCodeEnum.enum` and sorted `kinds` with `$defs.DraftSource.properties.kind.enum` (asked, dd-261214-057) |

#### Whole-document re-run
- [x] The format DraftRefSegment note: primary-range refs carry their own qty (contradicted 'None when the step wrote the primary measure') _(applied by whole-document re-run)_
- [x] Step 2 §3 refs sentence: same primary-range clarification _(applied by whole-document re-run)_
- [x] Step 5 sample round trip: _render needs a Recipe row and _seed_all must run once (R2-DD-11 text unrunnable as written) _(applied by whole-document re-run)_

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| M never-drop pattern | 1 | pattern text copied from the plan (grep -o) vs the four fixtures + 2 range steps | all (True, []); pattern strings in plan identical to nd.py |
| M never-drop pattern | 2 | defect: str.find reading on sourdough; mutants swallowing another mention / ', cold' | defect gaps misalign; both mutants fullmatch None (fail) as required |
| M never-drop pattern | 7 | plan grep 'concatenated/str.find' | only the new warning sentence remains |
| M Step 6 Red qualifiers/trim | 1 | in-memory SQLite with real Ingredient model | ' Water ' -> [1]; two-element reordered quals -> [2] |
| M Step 6 Red qualifiers/trim | 2 | defects: no func.trim; list compare | [] and False (both fail) |
| M Step 3/4 docstring+imports | 1 | backend/tests/test_recipe_draft.py | constants used only by tests Step 3 deletes; Step 4 re-import instruction consistent |
| M Step 9 gate | 1 | repo working tree on feature/recipe-format | no output, exit 0 |
| M Step 9 gate | 2 | defect state: diff against main~30 from frontend/ | 14 files changed ... (non-empty, gate fails as it should) |
| M Step 2 spec loop | 1 | loop copied from plan; scratch dir without spec; repo root | 22 missing lines, exit 0 (expected before spec exists) |
| M Step 2 spec loop | 2 | scratch spec with all terms; mutant without unitRaw | no output; 'missing: unitRaw' (exit 0 both) |
| R2-DD-1 | 1 | prototype parser + real render_canonical | alt range -> [Add, ref{0,3,tbsp}, ' to ', ref{0,5,tbsp}]; primary range -> ref{0,43,g}/' to '/ref{0,71,g}; rendered 'Add |
| R2-DD-1 | 7 | plan grep for old range semantics | R1-DD-5 record annotated '(as two refs, one per end: R2-DD-1)'; old primary-range row replaced |
| R2-DD-1 | 6 | fixture expectations in Steps 4/5 after the change | sourdough/Marsala/quiche/cinnamon refs, counts, warnings, groups unchanged (no fixture step hits a matching range) |
| R2-DD-2 | 1 | repo venv | ValueError: Invalid IPv6 URL (premise); prototype with catch -> sources [{url, 'https://[abc'}] |
| R2-DD-3 | 1 | prototype with textual-longest semantics | 'Add 200g flour, bread crumbs' -> one text segment, matching the rule's example |
| R2-DD-4 | 1 | prototype next-line rule | Sauce stuff/zzz/broth -> 3 lines, 2 UNPARSED, no title; Salt, mid-block Crust, Serve rows unchanged; cinnamon 'Mis en pl |
| R2-DD-5 | 7 | plan grep old helper names | no matches |
| R2-DD-6 | 1 | prototype | Adapted-from row -> 1 url source, notes as stated; existing 'My Title'/'Just a title' rows unchanged; quiche/cinnamon pr |
| R2-DD-7 | 1 | seeded SAMPLE_RECIPES rendered via tests' _seed_all/_render, parsed with prototype | no sample recipe gains a group title; counts equal (Step 5 test unaffected) |
| R2-DD-11 | 1 | pytest with repo pytest.ini from backend/ | 1 passed; negative (nonexistent name) -> collection error |
| R2-DD-12 | 5 | old Groups bullet vs the two new halves | all fragments carried over |
| R2-DD-13 | 1 | prototype | tie a -> ref{1,None,None}; tie b -> line 0 then line 1; tie c -> ref{0,2,'ea'} |
| R2-DD-13 | 2 | defects: lowest-index wins ignoring exactness / ignoring referenced set / unit None | (a) would give ref 0, (b) line 0 twice, (c) unit None: each row fails |
| R2-DD-14 | 1 | repo enums + prototype alias table mirroring rule 8 | values<=vocab True, lowered vocab<=keys True |
| R2-DD-14 | 2 | mutants: 'each'->'x'; drop key 'cm³' | False / False (test fails) |
| R2-DD-15 | 6 | snapshot shape {'request','response'} from Step 3 generator | $defs.draftWarningCodeEnum.enum and $defs.DraftSource.properties.kind.enum exist; TS typecheck unverified (files not yet |
| all | 7 | whole plan | only intended edits; no stale helper names, old heading-lookahead wording, or old range row |
| M: Step 4 never-drop anchored fullmatch pattern + range-low-end group | 1 | pattern text as it stands in Step 4 Never drop box; sour/Marsala/quiche/cinnamon fixtures + range-alt/range-prim steps | all 6 (True, []): step counts equal, every step fullmatches |
| M: Step 4 never-drop anchored fullmatch pattern + range-low-end group | 2 | defect states: ref swallowing ', few turns...' / another mention (Marsala step 1), ref swallowing ', cold' (quiche 'Dist | both mutants fullmatch -> None (gate fails as required); str.find gaps ['750g flour','whole wheat, 250g flour, all-purpo |
| M: Step 4 never-drop anchored fullmatch pattern + range-low-end group | 3 | live fixtures: SOURDOUGH_CANONICAL_TEXT from repo backend/services/sourdough_fixture.py, Appendix A texts (rec1-3.txt) p | same results on the real fixture texts; also the rendered range step 'Add 3tbsp water to 5tbsp water' is detected as low |
| M: Step 4 never-drop anchored fullmatch pattern + range-low-end group | 7 | whole plan | only the new 'Do not locate text segments with str.find' warning (line in Step 4 Never drop); no stale 'concatenated tex |
| M: Step 6 Red ' Water ' trim + two-element reordered qualifiers | 1 | applier's in-memory StaticPool SQLite run with real models.ingredient.Ingredient (apply.json); plan Step 6 Green query t | Red expectations satisfiable by the prescribed Green; applier run: ' Water ' -> [1], ['Whole Wheat','Organic'] vs ['orga |
| M: Step 6 Red ' Water ' trim + two-element reordered qualifiers | 2 | defects: Green without func.trim; list (order-sensitive) compare | [] and False: the new Red rows fail on each defect |
| M: Step 6 Red ' Water ' trim + two-element reordered qualifiers | 7 | whole plan for DD-2 wording | DD-2 says 'case-insensitive, trimmed' for name and case-insensitive set for qualifiers; Step 6 Red/Green agree |
| M: Step 3 drops _MAX_WARNING_LINE_LEN/_MAX_WARNINGS imports + one-line docstring; Step 4 re-import | 1 | backend/tests/test_recipe_draft.py on the working tree | _MAX_WARNINGS used only in test_warnings_list_is_capped, _MAX_WARNING_LINE_LEN only in test_unparseable_ingredient_line_ |
| M: Step 3 drops _MAX_WARNING_LINE_LEN/_MAX_WARNINGS imports + one-line docstring; Step 4 re-import | 7 | whole plan | rule 10, Step 3 Green 'Keep', Step 3 drop, Step 4 re-import: consistent |
| M: Step 9 root-anchored no-schema-change gate | 1 | repo working tree on feature/recipe-format, run from frontend/ | no output, rc=0 |
| M: Step 9 root-anchored no-schema-change gate | 2 | defect state: diff base main~30 (schema files changed) | '14 files changed ...' non-empty: gate shows output, as required |
| M: Step 9 root-anchored no-schema-change gate | 3 | real checkout incl. untracked plans/ dir | untracked plans/ not under the pathspecs; output empty |
| M: Step 9 root-anchored no-schema-change gate | 7 | whole plan | no absolute-checkout form left |
| M: Step 2 spec-term loop gains field names | 1 | repo root, docs/recipe-format.md absent (current state) | 22 'missing:' lines, exit 0 (expected before Step 2 runs) |
| M: Step 2 spec-term loop gains field names | 2 | applier scratch spec with all terms; mutant missing unitRaw | no output / 'missing: unitRaw'. Limitation noted, not fixed: generic terms 'times' and 'sources' also match ordinary wor |
| M: Step 2 spec-term loop gains field names | 7 | whole plan | one loop (Step 2); Step 8 loop unaffected |
| R2-DD-1 written ranges -> two refs | 1 | prototype on the Step 4 rows as they stand | 'Add 43g to 71g water' -> [Add, ref(0,43,g), ' to ', ref(0,71,g)]; 'Add 3 to 5 tablespoons water' -> [Add, ref(0,3,tbsp) |
| R2-DD-1 written ranges -> two refs | 2 | defect: range treated as one ref with qty None (old row) or high end read alone | the Step 4 row now expects 4 segments, so the old one-ref output fails it; '1 tsp salt'/'Add 1-2 tsp salt' stays text (h |
| R2-DD-1 written ranges -> two refs | 6 | consumers: Step 4 never-drop pattern (range-low-end group), Step 2 §6 F24 mapping (ref qty/unit -> RefSegmentCreate), re | never-drop fullmatches both range steps; each ref carries qty+unit so RefSegmentCreate gets explicit amounts; rendered t |
| R2-DD-1 written ranges -> two refs | 7 | whole plan for old range semantics | R1-DD-5 record annotated '(as two refs, one per end: R2-DD-1)'; found The format DraftRefSegment note and Step 2 §3 stil |
| R2-DD-2 unreadable URL host -> kind url | 1 | repo venv urlsplit + prototype kind() | ValueError Invalid IPv6 URL (premise holds); prototype -> sources [{kind url, url 'https://[abc', label None}], title 'T |
| R2-DD-2 unreadable URL host -> kind url | 2 | defect: no ValueError catch | raises -> the Step 4 row (does not raise; route 200) fails |
| R2-DD-2 unreadable URL host -> kind url | 7 | whole plan | rule 5, Step 4 sources row, R2-DD-2 record agree |
| R2-DD-3 longest textual match decides | 1 | prototype with textual-longest semantics | 'Add 200g flour, bread crumbs' with lines '1 cup flour, bread'/'200g flour' -> one text segment, as rule 9 example says |
| R2-DD-3 longest textual match decides | 2 | defect: retry shorter mention (would ref line 1) | the example expects one text segment, so a retrying implementation diverges from the spec (prose example; no Step 4 test |
| R2-DD-3 longest textual match decides | 7 | whole plan | no 'longest mention' left; rule 9 and Step 4 restructure note both say longest textual match, no retry |
| R2-DD-4 next line only | 1 | prototype | 'Ingredients\nSauce stuff\nzzz\n1 cup broth\n' -> 3 lines, Sauce stuff/zzz parsed False, no title; cinnamon 'Mis en plac |
| R2-DD-4 next line only | 2 | defect: 'any later line parses' | defect would title 'Sauce stuff' and give 2 lines: row fails |
| R2-DD-4 next line only | 7 | whole plan | old wording gone; rule 6, Step 2 §3 R2-DD-7 sentence ('its next line parses') and R2-DD-4 record agree |
| R2-DD-5 _parse_measure single reader; AMBIGUOUS_UNIT from unitRaw | 1 | plan Step 4 helper list + rule 7 + Step 4 rows (8 oz / 4 fl oz / 8ozm) | helper signature and rule 7 derivation agree; prototype: Marsala '8 oz mushrooms' -> exactly one AMBIGUOUS_UNIT at recip |
| R2-DD-5 _parse_measure single reader; AMBIGUOUS_UNIT from unitRaw | 6 | consumer parse_recipe_draft reads line.unitRaw / line.alt.unitRaw (fields defined in The format DraftIngredientLine/Draf | both fields exist on the models and are set by rule 7 (unitRaw = token as written), so the derivation has its inputs; th |
| R2-DD-5 _parse_measure single reader; AMBIGUOUS_UNIT from unitRaw | 7 | whole plan | no matches |
| R2-DD-6 pre-header lines are notes lines | 1 | prototype | 'T\nAdapted from https://x.example/r\n\nNotes\nn\n' -> 1 url source, notes 'Adapted from https://x.example/r\nn', one PR |
| R2-DD-6 pre-header lines are notes lines | 2 | defect: rule 4 not applied to prepended lines | sources would be [] -> row fails |
| R2-DD-6 pre-header lines are notes lines | 7 | whole plan | rule 3, Step 2 §3, Step 4 row, record agree |
| R2-DD-7 qty-less first line reads as group title (spec sentence) | 1 | SAMPLE_RECIPES seeded in-memory with repo _seed_all/_render, rendered text parsed by the prototype | all 7 sample recipes: line counts equal fixture counts, no group titles; Steak's qty-less lines ('rosemary, fresh', ...) |
| R2-DD-7 qty-less first line reads as group title (spec sentence) | 6 | consumer: Step 5 test_sample_recipes_round_trip ('same count') | no sample recipe triggers the accepted non-round-trip, so Step 5 needs no carve-out |
| R2-DD-7 qty-less first line reads as group title (spec sentence) | 7 | whole plan | Step 2 §3 sentence and record only (no test, as chosen) |
| R2-DD-8 fold-back intake 3 (duplicate React key) | 1 | frontend source | frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx:32 key={resolvedRi.id}: premise holds |
| R2-DD-8 fold-back intake 3 (duplicate React key) | 6 | consumer: /run-feature Phase C fold-back, told by the section header to run /new-feature for each item | header now says 1-2 owner-asked, 3 from plan review; each item has a reader |
| R2-DD-8 fold-back intake 3 (duplicate React key) | 7 | whole plan | references to intakes 1/2 (DD-3, DD-11, The format note) unchanged in numbering |
| R2-DD-9 removed ref'd line -> text + warning | 1 | plan Step 2 §6 text vs render_canonical line format from Research Findings | text says ref own qty/unit else line primary, then name + qualifiers, as the renderer writes (<qty><unit> <name>[, q]);  |
| R2-DD-9 removed ref'd line -> text + warning | 7 | whole plan | Step 2 §6 and record agree |
| R2-DD-10 draft_recipe keyword-only signature | 1 | backend/routers/recipes.py | create_recipe(*, session=Depends(get_session), recipe: ...) and read_recipe_canonical(*, session=..., recipe_id) are the |
| R2-DD-10 draft_recipe keyword-only signature | 7 | whole plan | no matches; Step 3 still changes only the call to parse_recipe_draft(request.rawText) (unaffected) |
| R2-DD-11 Step 5 imports _seed_all/_render | 1 | in-repo throwaway test through repo pytest | import works; but _render needs a Recipe row and _seed_all must run once: the text as landed ('for each recipe in SAMPLE |
| R2-DD-11 Step 5 imports _seed_all/_render | 6 | consumer: _render(session, recipe: Recipe) in tests/test_sample_recipes_seed.py | uses recipe.id: the value passed must be the Recipe row selected by title (now stated) |
| R2-DD-11 Step 5 imports _seed_all/_render | 7 | whole plan | no matches |
| R2-DD-12 Groups bullet split | 1 | Step 4 box order as it stands | order: sections(1-5) -> grammar(7-8) -> Ingredient groups -> Instructions + ref recovery -> Instruction groups -> Never  |
| R2-DD-12 Groups bullet split | 5 | old Groups bullet (plan.before.md) vs the two halves | Crust 5/Filling 12, Marsala 4/4/4, cinnamon 0/1(4)/2(2), Salt, mid-block Crust, Marsala collapse, quiche instruction gro |
| R2-DD-12 Groups bullet split | 8 | new box 'Instruction groups' | carries 'Red then Green', DD tag, and is covered by the Step 4 Verify box; no per-box gate convention among siblings to  |
| R2-DD-12 Groups bullet split | 7 | whole plan | no stale 'Groups (rule 6)' title; Step 5 'groups as in Step 4' still resolves (both halves) |
| R2-DD-13 tie-break rows | 1 | prototype | tie a -> [Add, ref(1,None,None)]; tie b -> step0 ref 0, step1 ref 1; tie c -> ref(0,2.0,'ea'): all equal the Step 4 rows |
| R2-DD-13 tie-break rows | 2 | defects: lowest-index ignoring exactness; ignoring referenced set; bare count unit None | (a) ref 0, (b) line 0 twice, (c) unit None: each row fails |
| R2-DD-13 tie-break rows | 7 | whole plan | rule 9 Scan and ties and Step 4 rows agree; Marsala fixture step 4 refs first margarine line 5 in prototype (Step 4 Mars |
| R2-DD-14 alias table pinned to vocabulary | 1 | repo enums + plan rule 8 table (rebuilt verbatim, no setdefault) | values <= vocab True; lowered vocab - keys = set(); unit_family ok for every value |
| R2-DD-14 alias table pinned to vocabulary | 2 | mutants: alias value 'x'; drop key 'cm³' | False / False: test fails on each |
| R2-DD-14 alias table pinned to vocabulary | 5 | closed vocab list in rule 8 vs enums.py | vocab = L cm³ cup ea fl oz g gal kg lbm mL ozm pt qt tbsp tsp; every value has a rule 8 key |
| R2-DD-14 alias table pinned to vocabulary | 7 | whole plan | rule 8, Step 3 test, record agree |
| R2-DD-15 TS vocab vs snapshot | 1 | applier scratch pydantic 2.11.7 model (repo venv) | $defs.draftWarningCodeEnum.enum and $defs.DraftSource.properties.kind.enum exist; TS typecheck of the JSON-import paths  |
| R2-DD-15 TS vocab vs snapshot | 2 | defect: backend adds a 6th code and snapshot is regenerated | sorted codes != sorted enum -> test fails (the hand-written 'has the 5 codes' check stays, option 0 added rather than re |
| R2-DD-15 TS vocab vs snapshot | 6 | consumer: Step 3 snapshot generator output shape {'request','response'} | the paths schema.response.$defs.* match the generator's keys |
| R2-DD-15 TS vocab vs snapshot | 7 | whole plan for 'hand-written length-5' | 'has the 5 codes (mirrors test_warning_codes)' remains, consistent with test_warning_codes and the chosen 'add assertion |
| review doc: Review decisions (pass 2) subsection | 1 | plan section vs review P2-DD table | 15 records, each matching its chosen option |
| review doc: Review decisions (pass 2) subsection | 7 | whole plan | every R2-DD cited in the body has a record; records cite the right rule/step |
| all edits (whole plan) | 1 | whole plan; run-plan Phase 0 tool extraction | tools: cd, for, git, npm, npx, test, .venv/bin/pytest, .venv/bin/python, mkdir, grep; all present (git 2.43.0, npm 11.21 |
| all edits (whole plan) | 1 | plan self-gates: Step 6 marker gate, Step 8 cite loop | all behave as intended on happy and negative paths |
| all edits (whole plan) | 7 | whole plan stale-name sweep | none left (R1-DD-5's 'is a ref only when' is the historical record, annotated) |
| all edits (whole plan) | 3 | Appendix A fixtures as Step 5 expectations | Marsala 12 lines/6 steps/1 AMBIGUOUS@[4]/steps collapse to 0; quiche 17/11/no warnings/2 url sources/groups Crust 5, Fil |

## Review — 2026-12-14 (Pass 3)
Plan snapshot: /home/rmila/Code/meals4irl plans/recipe-format/recipe-format.md blob 249f6ebace2b023342a2b29b746aca32843e3564

### Summary
Pass 3 (hard cap): 1 major (rule 9 unit-compatibility and no-retry rules untested), the rest minor. All are settled or fixed in this pass; nothing is left for implementation.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 2 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 1 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 3 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 1 major, 4 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 6 minor |

### Findings

#### Major
- **[Step 4] Rule 9's unit-compatibility check and R2-DD-3's no-retry rule have no test that can fail** _(Subagent #5)_: Rule 9 says a mention needs 'a unit token that is any alias of one of the line's measure units', and that a quantity whose unit is not such an alias stays text. R2-DD-3 says the longest textual match decides and a shorter mention at the same start is not retried. I checked every prescribed ref expectation: the Step 4 sourdough, Marsala, quiche and 

#### Minor
- **[Step 4] Size-word rule lists `medium` before `medium-large` with no whole-token or longest-first requirement, so a literal implementation breaks the onion row** _(Subagent #1)_: Parsing rule 7 *Size word* lists `small`, `medium`, `large`, `medium-large`, `extra-large`, `jumbo` and gives no matching order or token boundary, unlike the *Unit* bullet, which requires a whole token. An implementer who builds the alternation in the listed order gets `medium` for `1 medium-large (227g) onion, yellow, diced`. Python's ordered alte
- **[Step 4] Rule 9's textual match says 'the longest line name' without saying whether non-candidate lines' names count** _(Subagent #1)_: Rule 9 *Candidates* limits ref targets to lines with `parsed=True` and a `qty`. *Scan and ties* then says the longest textual match uses 'the longest line name ... whatever that line's units', and the Step 4 restructure to-do builds the pattern from 'the lines' escaped names' (`_build_ref_pattern(lines)`). Neither says whether the names of qty-less
- **[Step 3] Step 3's test pruning also leaves the SOURDOUGH_CANONICAL_TEXT import dead (missed instance of the pass-2 dead-import fix)** _(Subagent #3)_: Cross-fix interaction with pass-2 Minor finding 'Step 3's test pruning leaves two dead constant imports and a stale module docstring until Step 4' (Subagent #3), whose fix had Step 3 drop the `_MAX_WARNING_LINE_LEN` and `_MAX_WARNINGS` imports. Enumerate-all-instances sweep: the current file's `from services.sourdough_fixture import SOURDOUGH_CANON
- **[Step 6] Step 6's new imports are listed out of group order (sqlmodel before sqlalchemy, project import last)** _(Subagent #4)_: Step 3 adds `typing`/`enum` (stdlib), `enums` and `models.recipe_instruction_segments` (project) to services/recipe_draft.py, and rule 5 needs `urllib.parse.urlsplit` (stdlib). Step 6 then lists `from sqlmodel import Session, select`, `from sqlalchemy import func`, `from models.ingredient import Ingredient` in that order. An executor appending them
- **[Step 2] Pinned schema also captures enums.py unit-enum docstrings and models' TextSegment, which *Changing the contract* does not name** _(Subagent #4)_: Verified in the repo venv (`cd backend && .venv/bin/python -I -c` building a model with an `IngredientLineUnit | None` field and dumping `model_json_schema()`): the `$defs` include `massUnitsEnum`, `volumeUnitsEnum` and `countUnitsEnum` with `countUnitsEnum`'s full class docstring as `description`; `TextSegment` from models/recipe_instruction_segme
- **[Fold-back intakes] Project memory's F23 fold-back note lists two intakes; the plan now has three** _(Subagent #4)_: The always-loaded memory index entry `f23-foldback-intakes.md` says 'at F23 fold-back run /new-feature for optional draft-only recipe columns + recipe-panel unit toggle'. R2-DD-8 added a third intake (duplicate React key in `InstructionsListItem`). A fold-back session that follows the memory note rather than this plan's section would skip intake 3.
- **[Step 4] Rules 3 and 5 details (trailing-punctuation strip, dot-boundary host match, one PRE_HEADER_TEXT for several lines) have no failing case** _(Subagent #5)_: The Step 4 'Sections, title, notes, sources (rules 1-5)' tests cover URL vs video, dedupe, the glued cinnamon URL, the `Adapted from` notes-line URL and `https://[abc`. Three explicit rule details have no input that would fail on a defect. (1) Rule 5 strips trailing `.,;:!?)` from a URL token. Every URL in the fixtures and tests ends at whitespace 
- **[Step 4] Rule 7 branches with no grammar row: trailing qtyText, DD-11 'otherwise first-written', AMBIGUOUS_UNIT on the alt** _(Subagent #5)_: The `test_ingredient_line` table covers a leading `To taste` only. Rule 7 also accepts a trailing phrase and `as needed`, so a parser that handles only the leading form passes: `salt, to taste` would come back unparsed (`parsed: False`), and so would a trailing `as needed`. DD-11's other half, 'otherwise the first-written stays primary', is not exe
- **[Step 4] Numeric equality of written quantities (0.5 vs 1/2) is never asserted, because the quiche salt ref's qty/unit are left open** _(Subagent #5)_: Rule 9 (R1-DD-5) reads written quantities as numbers and compares them within 1e-9, so `0.5`, `1/2` and `½` are equal. The only prescribed case where the step writes an exact measure in a different form from the line is the quiche `Whisk 180g flour with 0.5 tsp salt` against `1/2 teaspoon salt, kosher`. Step 4 says the step 'refs line 0 (no qty/uni
- **[Step 2] Spec gate has no term for three Expected-end-state facts: fractions/ranges and 'required'** _(Subagent #5)_: META-PLAN F23's Expected end state requires the spec to state for each field 'whether it is required' and to cover 'qty incl. fractions and ranges'. Step 2 §2 and §3 tell the executor to write both ('required/optional (default)'; 'Quantities (fractions, unicode fractions, mixed numbers, ranges, qtyText)'), but the Step 2 per-term loop has no term f
- **[Step 4] Rule 9's mention shape (quantity, optional whitespace, optional unit, whitespace, name) reads naturally as `\s*(?:unit)?\s+`, the exact backtracking shape R1-DD-6 forbids** _(Subagent #6)_: Rule 9 *Candidates* and *Scan and ties* describe a mention as 'a written quantity, optional whitespace, a unit token ..., whitespace, and the line's name', and rule 7 describes the line measure the same way. Written literally, that is `\d+\s*(?:<units>)?\s+(?:<names>)`: when the unit is absent, `\s*` and `\s+` are two unbounded quantifiers over the
- **[Step 4] Rule 7 never says the quantity must be at the start of the cleaned line** _(Subagent #6)_: Rule 7 *Quantity* lists the number forms, and the later bullets say the unit, size word and alt come 'after the measure', but nothing states that the measure is leading. Two of the plan's own expectations depend on that: the Step 4 row `Mis en place 70g butter, cubed; let rise to room temperature` → `_parse_ingredient_line` returns `None`, and the 
- **[Step 4] `_parse_measure` vs the rule 9 regex: two readers of one grammar, and an `ambiguous` return value with no consumer** _(Subagent #6)_: R2-DD-5 makes `_parse_measure(text, pos) -> (qty, qtyMax, unit, unitRaw, end, ambiguous)` 'the one measure reader', including for rule 9's written quantity. R1-DD-6 and R2-DD-3 also require `_build_ref_pattern` to compile the quantity grammar and the unit alternation into one regex, with named groups for a range's low end and high number. The plan 
- **[Step 4] Rule 3 'exactly one URL token' is ambiguous for a URL line with trailing punctuation; one reading drops characters (rule 11)** _(Subagent #6)_: Rule 5 defines a URL token as the `https?://[^\s<>"]+` match with trailing `.,;:!?)` stripped. Rule 3 makes a pre-header line a source when, stripped, it 'is exactly one URL token'. For `https://x.example/r.` the regex match is `https://x.example/r.` and the token is `https://x.example/r` (verified: `re.match(r'https?://[^\s<>"]+', 'https://x.examp
- **[Step 2] Size words land in `qualifiers` and block the DD-2 match the same way brands do, but the spec and F24 rule only name brands** _(Subagent #6)_: Rule 7 *Size word* makes `small`/`medium`/`large`/`medium-large`/`extra-large`/`jumbo` the first qualifier (`5 large eggs` → qualifiers `["large"]`; quiche onion → `["medium-large", "yellow"]`). DD-2's match needs the same qualifier set, so every sized line misses a catalog row that has no size (the sample catalog's `egg` has qualifiers None). F24 
- **[Step 2] Spec §7 (schema.org mapping) does not say whether mapped steps get rule 9 ref recovery, and the helpers an F26 adapter would need are private** _(Subagent #6)_: §7 maps `recipeIngredient[]` strings to `raw` 'then parsed by the line grammar', and `HowToStep.text` to `instructions`, but it is silent on refs. Under the current text, an F26 JSON-LD draft gets plain-text steps while a pasted recipe gets ingredient-linked steps, for the same recipe. The functions F26 would reuse (`_parse_ingredient_line`, `_buil

#### Descriptive (deferred to final cleanup)
- Pinned schema also captures enums.py unit-enum docstrings and models' TextSegment, which *Changing the contract* does not name
- Project memory's F23 fold-back note lists two intakes; the plan now has three
- Size words land in `qualifiers` and block the DD-2 match the same way brands do, but the spec and F24 rule only name brands
- Spec §7 (schema.org mapping) does not say whether mapped steps get rule 9 ref recovery, and the helpers an F26 adapter would need are private

### To-Do: Mechanical Fixes (auto-applied)
- [x] Size-word rule lists `medium` before `medium-large` with no whole-token or longest-first requirement, so a literal implementation breaks the onion row
- [x] Step 3's test pruning also leaves the SOURDOUGH_CANONICAL_TEXT import dead (missed instance of the pass-2 dead-import fix)
- [x] Step 6's new imports are listed out of group order (sqlmodel before sqlalchemy, project import last)
- [x] Spec gate has no term for three Expected-end-state facts: fractions/ranges and 'required'
- [x] Rule 9's mention shape (quantity, optional whitespace, optional unit, whitespace, name) reads naturally as `\s*(?:unit)?\s+`, the exact backtracking shape R1-DD-6 forbids
- [x] Rule 7 never says the quantity must be at the start of the cleaned line

#### Design Decisions

| DD | Step | Context | **Chosen** |
|---|---|---|---|
| P3-DD-1 | 4 | `_parse_measure` and the rule 9 regex are two readers of one grammar; the tuple's `ambiguous` has no consumer | Both built from module-level fragments `_QTY_PATTERN` / `_UNIT_PATTERN`; `_recover_refs` reads each hit with `_parse_measure(step_text, m.start())`, named groups only mark range split points; tuple is `(qty, qtyMax, unit, unitRaw, end) \| None`; AMBIGUOUS_UNIT from `unitRaw` (asked, dd-261214-063) |
| P3-DD-2 | rule 3/11 | "Exactly one URL token" is ambiguous for a URL line with trailing punctuation | Loose: a line is URL-only when its stripped text is one regex match; trailing `.,;:!?)` is formatting and rule 11 lists it as an exception (asked, dd-261214-064) |
| P3-DD-3 | rule 9 | Whether non-candidate lines' names enter the rule 9 pattern | Candidate lines only (`parsed=True` with a `qty`): "the longest candidate line name" (asked, dd-261214-065) |
| P3-DD-4 | 4 | Rule 9 unit compatibility and R2-DD-3 no-retry have no failing test | Two rows: `5 tsp salt` / `Add 2 tbsp salt` → one text segment; `1 cup flour, bread` + `200g flour` / `Add 200g flour, bread crumbs` → one text segment (assumed: dd-policy, dd-261214-059) |
| P3-DD-5 | 4 | Rule 3/5 details (trailing-punctuation strip, dot-boundary host, one PRE_HEADER_TEXT) untested | Rows: `(see https://x.example/a).`, `notyoutube.com` vs `www.youtube.com`, two prepended lines → one warning (assumed: dd-policy, dd-261214-060) |
| P3-DD-6 | 4 | Rule 7 branches without a grammar row (trailing qtyText, `as needed`, first-written primary, alt `oz` warning) | Rows: `salt, kosher, to taste`, `oil as needed`, `227g (8 oz) cheddar` (+ one AMBIGUOUS_UNIT), `1 cup (240 mL) milk` (assumed: dd-policy, dd-261214-061) |
| P3-DD-7 | 4 | Quiche salt ref's qty/unit left open, so numeric equality (0.5 vs 1/2) is never asserted | Pin the step exactly: `[text "Whisk ", ref{0, qty None, unit None}, text " with ", ref{1, qty None, unit None}]` (assumed: dd-policy, dd-261214-062) |

#### Whole-document re-run
- [x] Step 4 performance rule's unit-shape example ended the unit with a bare (?!\w), contradicting rule 7's whole-token end in _parse_measure _(applied by whole-document re-run)_

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| M1 size word | 1 | plan rule 7 text + prototype parse_line | pass: qty 227 g, alt {1, ea}, qualifiers [medium-large, yellow], modifiers diced; listed-order alternation gives 'medium |
| M1 size word | 7 | grep plan for size-word mentions | pass: rule 7 and the Step 4 row agree |
| M2 imports | 1 | backend/tests/test_recipe_draft.py | pass: SOURDOUGH_CANONICAL_TEXT used only by a test Step 3 deletes; Step 4 re-adds the sourdough count check |
| M3 Step 6 imports | 1 | services/recipe_draft.py and canonical_recipe.py import blocks | pass: stated order matches canonical_recipe's group order |
| M4 spec gate terms | 1 | loop copied from plan; repo root (spec absent) and $TMPDIR/specchk spec with all terms | pass: 25 missing lines exit 0 when absent; nothing when all present |
| M4 spec gate terms | 2 | scratch spec with 'required' removed | pass: prints 'missing: required' |
| M5 regex shape | 1 | repo venv timing of grouped vs ungrouped | pass: grouped 0.001s at n=16000 vs 2.749s ungrouped |
| M6 quantity at start | 1 | prototype parse_line on Mis en place row and cap-test line | pass: both None |
| R3-DD-1 | 1 | updated prototype (regex from fragments, _parse_measure readback) against chk.py and nd.py | pass: every pass-2 row, fixture ref and never-drop check unchanged |
| R3-DD-1 | 7 | plan grep | pass: no remaining 6-tuple mention in the plan |
| R3-DD-2 | 1 | prototype loose rule | pass: title T, source https://x.example/r, notes 'n'; strict mutant makes the line notes text |
| R3-DD-2 | 7 | plan grep for URL-only / exactly one URL token | pass: rule 3, rule 11, Step 2 §4 and the never-drop test updated; no stale 'exactly one URL token' |
| R3-DD-3 | 1 | landed.py extracting the rule 9 example from the plan | pass: example string found verbatim in the plan; all-names mutant gives one text segment |
| R3-DD-4 | 2 | rows (a)/(b); mutant skipping unit compatibility | pass: correct prototype gives the plan's text segments; mutant gives ref{0, 2, tbsp} and ref{0, 200, g}+' crumbs' (rows  |
| R3-DD-5 | 2 | rows; mutants endswith(d), host==d, no strip, per-line PRE_HEADER_TEXT | pass: each mutant fails a row (video/video, url/url, url 'https://x.example/a).', two warnings) |
| R3-DD-6 | 2 | rows; mutants leading-only qtyText, mass-always-wins, alt-always-primary, primary-only AMBIGUOUS | pass: each mutant fails a row (None/None, ozm, mL, no warning) |
| R3-DD-7 | 2 | quiche step 0; numeric-compare mutant | pass: exact row found in plan; string-compare mutant gives ref{1, 0.5, tsp} |
| all | 5 | Step 2 term loop and Step 8 grep loop copied from plan | pass: both run, exit 0 |
| M1 size word | 1 | plan rule 7 Size word bullet as landed; prototype SIZE_RE longest-first + (?=\s/\(/$) | pass: '1 medium-large (227g) onion, yellow, diced' -> qty 227 g, alt {1, ea}, qualifiers [medium-large, yellow], modifie |
| M1 size word | 2 | defect states: listed-order alternation without whole-token; longest-first without whole-token. Correct variant: the lan | listed-order mutant fails the Step 4 onion row (qualifiers [medium, yellow], name '-large (227g) onion') and changes the |
| M1 size word | 3 | real corpus: SOURDOUGH_CANONICAL_TEXT from backend/services/sourdough_fixture.py + Appendix A texts (rec1-3.txt) | pass: correct rule reproduces Step 5 counts (Q 17 lines, 11 steps, no warnings); listed-order mutant changes Q |
| M1 size word | 7 | whole plan | pass: rule 7, the Alt bullet, the Step 4 row and Appendix A agree; no stale ordering text |
| M2 Step 3 imports | 1 | backend/tests/test_recipe_draft.py working tree, AST with the six non-kept tests removed as Step 3 prescribes | pass: _MAX_WARNING_LINE_LEN, _MAX_WARNINGS, SOURDOUGH_CANONICAL_TEXT unused after prune; _MAX_RAW_TEXT_LEN still used; 2 |
| M2 Step 3 imports | 5 | closed list of dropped imports vs the file's import block | pass: the file imports exactly those three plus _MAX_RAW_TEXT_LEN; list complete. No Python linter in backend/.venv (ls  |
| M2 Step 3 imports | 7 | whole plan | pass: Step 3 drops it, Step 4 extend to-do re-imports it for the sourdough count check; Step 1/5/6 uses are in other fil |
| M3 Step 6 imports | 1 | services/recipe_draft.py and services/canonical_recipe.py import blocks | pass: canonical_recipe orders pydantic / enums / models.ingredient ... models.recipe_instruction_segments; Step 6's stat |
| M3 Step 6 imports | 7 | whole plan | pass: only Step 6 names them |
| M4 spec gate terms | 1 | loop copied out of the plan file; repo root (spec absent) and a scratch spec /tmp/claude-1000/specw/docs/recipe-format.m | pass: spec absent -> 25 'missing:' lines, exit 0; full spec -> nothing, exit 0 (also under bash -euo pipefail). grep on  |
| M4 spec gate terms | 2 | defect states: scratch spec with 'required', 'fraction', 'range' each removed (sed s/<t>//Ig) | pass: each removal prints 'missing: <term>' |
| M4 spec gate terms | 3 | live state: the Step 2 section text the executor writes the spec from | pass: section 2 asks for required/optional and section 3 for fractions and ranges, so a spec written to Step 2 satisfies |
| M4 spec gate terms | 5 | META-PLAN F23 Expected end state vs the term list | pass: required, fractions, ranges, recipe kind, servings (recipeYield), times, source, qty/unit/raw/name/qualifiers/modi |
| M4 spec gate terms | 7 | whole plan | pass: one loop, no other copy of the term list |
| M5 regex shape | 1 | repo venv timing of the landed shape (unit inside the optional group) vs the forbidden shape | pass: grouped 0.0/0.001s vs ungrouped 0.171/2.785s; grouped still finds '2 tsp salt', '3 flour' |
| M5 regex shape | 2 | defect state: the landed literal unit end (?!\w) used in _parse_measure (the text said 'in both'); correct variant: rule | FAIL -> fixed: (?!\w) reads '2 c-shaped pasta' as 2 cup '-shaped pasta' and '1 l-glutamine powder' as 1 L, contradicting |
| M5 regex shape | 3 | real corpus: SOURDOUGH_CANONICAL_TEXT from backend/services/sourdough_fixture.py + Appendix A texts (rec1-3.txt) | pass: prototype ref regex uses the grouped shape; every fixture ref and never-drop alignment unchanged |
| M5 regex shape | 7 | whole plan | pass after gate fix: the only (?!\w) is the new warning; the _UNIT_PATTERN description says 'whole-token end' |
| M6 quantity at start | 1 | landed rule 7 Quantity bullet; prototype measure_at(t, 0) | pass: 'Mis en place 70g butter, ...' -> None; 'stray comment number 0 that is not an ingredient' -> None |
| M6 quantity at start | 2 | defect state: quantity searched anywhere in the line | pass: mutant parses the Mis en place row (70 g butter) and the cap-test line (qty 0) and changes the cinnamon fixture (l |
| M6 quantity at start | 3 | real corpus: SOURDOUGH_CANONICAL_TEXT from backend/services/sourdough_fixture.py + Appendix A texts (rec1-3.txt); Step 6 | pass: C fixture keeps line 0 unparsed with one UNPARSED_INGREDIENT; 'stray comment' is unparseable as Step 6 expects |
| M6 quantity at start | 7 | whole plan | pass: the Quantity and Unparseable bullets agree; rule 9 reads quantities at regex hits, not line start |
| R3-DD-1 | 1 | updated prototype (regex from shared fragments, _parse_measure readback at m.start()) against fixture refs and never-dro | pass: all pass-2 rows, fixture refs (sour/M/Q/C) and nd alignment unchanged |
| R3-DD-1 | 6 | consumers of the tuple: _recover_refs (needs qty, qtyMax, unit, unitRaw, end) and parse_recipe_draft's AMBIGUOUS_UNIT (r | pass: no consumer reads an ambiguity flag; AMBIGUOUS_UNIT is derived from unitRaw in rule 7, R2-DD-5, R3-DD-1 and Step 4 |
| R3-DD-1 | 7 | whole plan | pass: no tuple with an ambiguous member remains; the review's P2-DD-5 Chosen cell keeps the old tuple as a dated record |
| R3-DD-2 | 1 | landed rule 3 (one regex match, token stripped) | pass: 'T\nhttps://x.example/r.\n\nNotes\nn\n' -> title T, source https://x.example/r, notes 'n' |
| R3-DD-2 | 2 | defect state: strict reading (line must equal its stripped token) | strict mutant turns the line into notes text ('https://x.example/r.\nn'); no Step 4 row and no fixture catches it (see n |
| R3-DD-2 | 3 | real corpus: SOURDOUGH_CANONICAL_TEXT from backend/services/sourdough_fixture.py + Appendix A texts (rec1-3.txt) + a syn | pass: all non-step lines found in every fixture; the URL-only line is found only with the trailing-punctuation strip (wi |
| R3-DD-2 | 5 | rule 11's closed exception list vs what the parser legitimately does not copy verbatim | pass: section headers and the URL-only trailing punctuation are the only content not found in some field; bullets and st |
| R3-DD-2 | 7 | whole plan | pass: rule 3, rule 11, Step 2 section 4, Step 4 never-drop and the R3-DD-2 record agree; no 'exactly one URL token' left |
| R3-DD-3 | 1 | landed rule 9 example extracted verbatim from the plan | pass: computed '[text "Add ", ref{0, qty None, unit None}, text " broth"]' is found verbatim in the plan |
| R3-DD-3 | 2 | defect state: all lines' names in the pattern | all-names mutant gives one text segment for the rule 9 example but changes no Step 4 row and no fixture: no test pins R3 |
| R3-DD-3 | 3 | real corpus: SOURDOUGH_CANONICAL_TEXT from backend/services/sourdough_fixture.py + Appendix A texts (rec1-3.txt) | pass: fixtures unchanged under candidate-only names |
| R3-DD-3 | 7 | whole plan | pass: rule 9, the Step 4 restructure and the R3-DD-3 record all say candidate names |
| R3-DD-4 | 1 | Step 4 rows as landed | pass: both expected segment lists are found verbatim in the plan and equal the prototype output |
| R3-DD-4 | 2 | defect state: unit-compatibility check removed | pass: mutant gives ref{0, 2, tbsp} and ref{0, 200, g}+' crumbs'; both rows fail |
| R3-DD-4 | 3 | real corpus: SOURDOUGH_CANONICAL_TEXT from backend/services/sourdough_fixture.py + Appendix A texts (rec1-3.txt) | pass: the correct rule leaves fixtures unchanged; the mutant changes none either, so these rows are the only guard (as i |
| R3-DD-4 | 7 | whole plan | pass: the rule 9 Scan-and-ties example and the Step 4 rows agree |
| R3-DD-5 | 1 | Step 4 rules 1-5 rows as landed | pass: '(see ...).' -> one url source https://x.example/a, notes unchanged; notyoutube -> url, www.youtube -> video; firs |
| R3-DD-5 | 2 | defects: endswith(d) without dot, no trailing strip, one PRE_HEADER_TEXT per line | pass: each mutant fails a row (video/video; 'https://x.example/a).'; two warnings) |
| R3-DD-5 | 3 | real corpus: SOURDOUGH_CANONICAL_TEXT from backend/services/sourdough_fixture.py + Appendix A texts (rec1-3.txt) | pass: fixtures unchanged (Q 2 url sources, C 1 video source) |
| R3-DD-5 | 7 | whole plan | pass: rules 3/5 and the Step 4 rows agree |
| R3-DD-6 | 1 | Step 4 grammar rows as landed | pass: 'salt, kosher, to taste', 'oil as needed', '227g (8 oz) cheddar' (+ one AMBIGUOUS_UNIT at recipeIngredients[0]), ' |
| R3-DD-6 | 2 | defects: leading-only qtyText, alt-always-primary, primary-only AMBIGUOUS_UNIT | pass: each mutant fails a row (None/None; ozm/mL primary; no warning) |
| R3-DD-6 | 3 | real corpus: SOURDOUGH_CANONICAL_TEXT from backend/services/sourdough_fixture.py + Appendix A texts (rec1-3.txt) | pass: Marsala keeps exactly one AMBIGUOUS_UNIT at [4]; other fixtures unchanged |
| R3-DD-6 | 7 | whole plan | pass: rule 7's DD-11 bullet and the rows agree (DD-11's own record wording 'a mass measure and another one' predates thi |
| R3-DD-7 | 1 | Step 4 quiche row as landed | pass: exact list found in the plan and equal to prototype output for quiche step 0 |
| R3-DD-7 | 2 | defect state: written quantity never numerically equal to the line's (no 1e-9 compare) | pass: mutant gives ref{0, 180, g} and ref{1, 0.5, tsp}; the row fails |
| R3-DD-7 | 3 | real corpus: SOURDOUGH_CANONICAL_TEXT from backend/services/sourdough_fixture.py + Appendix A texts (rec1-3.txt) | pass: Q step 0 refs lines 0 and 1 with qty/unit None |
| R3-DD-7 | 7 | whole plan | pass: the rule 9 boundary example and the Step 4 quiche row are consistent |
| bookkeeping | 1 | plan Review decisions (pass 3) and review Pass 3 Design Decisions table | pass: R3-DD-1..7 in the plan, P3-DD-1..7 in the review, Chosen cells filled with ledger ids |
| bookkeeping | 5 | each R3 record vs its P3 Chosen cell | pass: every R3 record matches its P3 Chosen cell; the 6 Pass 3 mechanical boxes are ticked |
| bookkeeping | 7 | whole plan | pass: every R3-DD id cited in the body has a record; anchor_lint -> 0 problems |
| all | 5 | Step 8 grep loop, Step 6 marker gate and Step 9 git diff, copied from the plan, on the current tree | pass: Step 8 prints 3 'missing in' lines, exit 0 (pre-implementation); Step 6 gate exits 1 with the spec absent (expecte |

Pass 3 complete (hard cap). No unresolved issues remain: every finding was fixed or settled in this pass.

### Descriptive cleanup: 3 fixed, 6 dropped

### Missed-Finding Root Causes
See Step 6 output below.

#### Reconciliation (whole-document re-run)
- [x] Candidate-only names pinned by a Step 4 row (assumed: dd-policy)
- [x] Loose URL-only line pinned by a Step 4 row (assumed: dd-policy)
- [x] Size-word whole-token half stays prose (assumed: dd-policy)

| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| Never-drop gap check (R1-DD-11) fails on sourdough | major | step-5f:dd-application | fix_regression | Pass-1 DD text checked against the motivating case only; self-check ran and passed | yes | not logged (review due: critical only) |
| Written range vs alt range has no ref shape (R1-DD-5) | major | step-5f:dd-application | fix_regression | DD applier did not walk every measure shape through the new ref rule | yes | not logged (review due: critical only) |
| urlsplit raises on bracketed URL token (pass-1 URL rule fix) | major | step-5b:mechanical-fix | fix_regression | Fix dry-run used well-formed URLs only (no failure-path input) | yes | not logged (review due: critical only) |
| Rule 9 tie-break rules untested (R1-DD-5) | major | subagent-5:verification | verification_stopped_at_text | Pass-1 verification reviewer accepted prose rules without a failing case | maybe | not logged (review due: critical only) |
| Rule 9 unit compatibility / no-retry untested (R1-DD-5, R2-DD-3) | major | subagent-5:verification | verification_stopped_at_text | Same class as above, one pass later | maybe | not logged (review due: critical only) |

### Plan-Creator Misses
| Finding | Severity | Unit | Ledger id |
|---|---|---|---|
| Snapshot command assumed `backend/tests/snapshots/` exists | major | research-4:test-infra | not logged (review due: critical only) |

Step 7: skipped (nested; caller reviews assumed decisions)
