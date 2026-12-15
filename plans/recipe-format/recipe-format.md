# Recipe ingest format (F23): spec + draft contract

## Summary
Define the one standardized recipe **draft** format that every ingestion source (F25–F28) produces
and the review flow (F24) consumes. Write it as a spec (`docs/recipe-format.md`) and implement it as
the `POST /recipe/draft` wire contract. The work reshapes `RecipeDraftResponse` and its nested models
to the new camelCase shape, rewrites the deterministic parser to emit that shape (fractions, ranges,
second measures, groups, URL sources, ref recovery, never-drop warnings), fills `ingredientId` on an
exact catalog match, and adds a mirroring TS type. No DB or table change.

## Research Findings
- `backend/services/recipe_draft.py` holds the stub: plain-Pydantic `RecipeDraftRequest(raw_text, max 50k)`,
  `RecipeIngredientDraft(qty, unit, name, qualifiers: str)`, `RecipeInstructionDraft(order, content: list[dict])`,
  `RecipeDraftResponse(title, notes, recipe_kind_id, recipe_ingredients, recipe_instructions, warnings: list[str])`.
  Its only caller is `routers/recipes.py` `draft_recipe` (`@router.post("/recipe/draft", response_model=RecipeDraftResponse)`,
  registered before `POST /recipe`; sync, no session). No frontend caller and no TS type exist.
- `canonical_recipe.py` has **no parser**: `render_canonical(recipe, [(link, ingredient)], instructions)` renders
  `Notes/Ingredients/Instructions`, lines as `<qty><unit> <name>[, q1, q2]` (`ea` → `x`, whole qty without `.0`, modifiers
  not rendered, refs expanded inline). The round trip is test-level: `test_sourdough_seed.py` pins
  `render == SOURDOUGH_CANONICAL_TEXT`; `test_recipe_draft.py` only counts (5 ingredients, 6 steps, no warnings).
- Segment models (`models/recipe_instruction_segments.py`): `TextSegment{t:'text', v}`, `RefSegmentCreate{t:'ref', ingredient_index, qty?, unit?}`.
  `POST /recipe` (`RecipeCreateWithNested`) wants `title`, `recipe_kind_id` (required int), `recipeIngredients[{ingredient_id, order, qty, unit, modifiers: str, substitutes}]`, `instructions[{order, content}]`.
  `Ingredient.qualifiers` is `list[str] | None` (identity), and `RecipeIngredientLink.modifiers` is `str | None` (per-line prep).
- Units: `enums.py` vocabulary (mass `g kg lbm ozm`; volume `mL L cm³ gal qt pt cup fl oz tbsp tsp`; count `ea`). `services/unit_conversion.py`
  has only `UNIT_ALIASES = {"x": "ea"}`, `normalize_unit`, `unit_family(unit)` (raises `ValueError` if unknown). No free-text alias table exists.
- Tests: `test_recipe_draft.py` (8 tests; imports `_MAX_RAW_TEXT_LEN`, `_MAX_WARNING_LINE_LEN`, `_MAX_WARNINGS`), no schema-pinning
  precedent anywhere, `backend/tests/` is a package (`__init__.py`). Frontend types are `frontend/types/*Types.ts` (`export interface`; indent is mixed:
  `MealPlanTypes.ts` uses 2 spaces, `UITypes.ts`/`SetterTypes.ts` 4); `TextSegment`/`RefSegment`/`InstructionSegment` names are already taken in `MealPlanTypes.ts`. No `docs/` folder exists.

## Design decisions

All asked of the owner on 2026-12-14, ledger `dd-261214-015`…`029`. The format was workshopped against the owner's real
recipes (Appendix A).

- **DD-1: native shape + schema.org mapping.** **Chosen:** a meals4irl-native shape, with a schema.org → draft mapping
  table in the spec. The format is shaped by the owner's real recipes (Appendix A), not invented.
- **DD-2: `ingredientId` filled in the backend.** **Chosen:** `POST /recipe/draft` sets `ingredientId` only when exactly one
  catalog `Ingredient` has the same name (case-insensitive, trimmed) and the same qualifier set (case-insensitive; `None` ≡ `[]`).
  Otherwise it is null.
- **DD-3: draft-only fields at F24 save.** **Chosen:** shown read-only in review and folded into the recipe's `notes` text on
  save, so nothing is lost. **Owner addition:** at F23's fold-back, run `/new-feature` for optional columns for these fields
  (see *Fold-back intakes*).
- **DD-4: key casing.** **Chosen:** camelCase on every draft key, request included (`rawText`, `recipeIngredients`,
  `instructions`, `recipeKindId`, `ingredientId`, `qtyMax`, `unitRaw`, `ingredientIndex`). F24 maps the few snake_case
  `POST /recipe` keys.
- **DD-5: no servings/times extraction in the deterministic parser.** **Chosen:** Notes stay verbatim; `recipeYield` and `times`
  stay null from this parser (F25's LLM parser fills them).
- **DD-6: ref recovery.** **Chosen:** the parser matches ingredient measures + names inside instruction text and emits
  ref segments by `ingredientIndex`, so the sourdough fixture round-trips structurally (exact segments). Extended by R1-DD-5
  (partial usage: a step's different amount of a line is a ref carrying that amount).
- **DD-7: never drop.** **Chosen:** an unparseable ingredient line is kept (`parsed: false`, `name` = cleaned text) and flagged;
  pre-header text and unknown-section text go into `notes`, flagged.
- **DD-8: structured warnings.** **Chosen:** `warnings: [{code, message, path}]`.
- **DD-9: bare `oz`.** **Chosen:** read as weight `ozm`, with an `AMBIGUOUS_UNIT` warning; `fl oz` is always fluid.
- **DD-10: qualifiers vs modifiers.** **Chosen:** comma parts that are prep words (list below) and anything after `;` go to
  `modifiers` (per recipe line); the rest are `qualifiers` (ingredient identity, portable across recipes).
- **DD-11: two measures on one line.** **Chosen:** when a line carries a mass measure and another one, the mass measure becomes
  the authoritative primary (`qty`/`unit`) and the other is kept as `alt`. **Owner addition:** a cooking-time unit toggle in
  the recipe panel (a later feature, see *Fold-back intakes*).
- **DD-12: groups.** **Chosen:** carry them, draft-only: `groupIndex` + `groupTitle` on every ingredient line and step.
- **DD-13: owner recipes in the repo.** **Chosen:** the three recipes in Appendix A are committed verbatim as test fixtures and as
  the spec's worked examples (private repo).

### Review decisions (pass 1)

Settled in plan-review pass 1 (2026-12-14, `reviews/recipe-format-review.md`, *Design Decisions*), numbered `R1-` to keep them
apart from the plan's own DD-1…DD-13:
- **R1-DD-1: orphan headings.** A group heading must be the first line of its block with a line/step after it; otherwise it is an
  ordinary line or step (rule 6). Tests for `Salt` / `Serve` alone and a mid-block `Crust` (Step 4).
- **R1-DD-2: stored `lbm`/`ozm` re-parse.** Every `enums.py` value is an alias key; `ozm` gives no warning; rows `1lbm chicken`,
  `8ozm mushrooms` (rule 8, Step 4).
- **R1-DD-3: parser never raises.** Zero denominator or non-finite quantity → unparseable; `float()`, never `int()`; row
  `1/0 cup sugar` → 200 + `UNPARSED_INGREDIENT` (rule 7, Step 4).
- **R1-DD-4: unit enum typing.** `IngredientLineUnit | None` on `DraftIngredientLine.unit`, `DraftMeasure.unit`,
  `DraftRefSegment.unit`; `DraftYield.unit` stays `str`; TS uses `IngredientLineUnit` (*The format*, Steps 3 and 7).
- **R1-DD-5: ref boundaries + partial usage.** A mention never starts inside a decimal, fraction or mixed number; written
  quantities are read by the rule 7 grammar and compared as numbers; a written range is a ref only when it equals a range
  measure (as two refs, one per end: R2-DD-1); a mention whose quantity/unit differs from the line's measures is a partial-usage ref carrying the written `qty` and
  normalized `unit`; an exact measure beats a partial one on the same span, then the existing tie rule (rule 9). Unit conversion
  across a line and its refs is the unit-toggle fold-back intake.
- **R1-DD-6: performance.** Prose rule only, no timing test (Step 4 restructure to-do).
- **R1-DD-7: edge inputs.** A repeated header appends to its section (rule 2); a range keeps written order (rule 7); CRLF and
  whitespace-only tests (Step 4).
- **R1-DD-8: warnings cap.** Accepted, with a spec sentence (rule 10, Step 2 §4).
- **R1-DD-9: alias tables.** `_UNIT_ALIASES` stays private in `recipe_draft.py`, with a comment naming `unit_conversion`'s table
  as the stored-unit one (rule 8, Step 3).
- **R1-DD-10: empty draft between Steps 3 and 4.** Accepted, with a Step 3 note.
- **R1-DD-11: never-drop test.** Ingredient count equality plus ref-gap alignment (Step 4).
- **R1-DD-12: TS mirror keys.** Every interface's keys are checked against the pinned schema snapshot (Step 7).
- **R1-DD-13: brands are not qualifiers** (owner note). The deterministic parser cannot tell them apart, so they stay in
  `qualifiers` and block the exact catalog match, leaving the line unmatched; F24's review lets the user remove a qualifier or
  move it to `modifiers` before save; LLM adapters (F25+) put recognized brands in `modifiers` (rule 7, Step 2 §3 and §6).

### Review decisions (pass 2)

Settled in plan-review pass 2 (2026-12-14, `reviews/recipe-format-review.md`, *Pass 2 → Design Decisions*), numbered `R2-`:
- **R2-DD-1: written ranges in steps** (owner, free text). A written range equal to one of a line's range measures (primary or
  `alt`) becomes two refs to that line, one per end, each with its own `qty` and the range's unit; the separator stays text and
  the second ref consumes the name. Canonical text then names the ingredient twice (`Add 3tbsp water to 5tbsp water`), accepted;
  it re-parses to the same refs. A single quantity never equals a range measure (partial usage). Refines R1-DD-5 (rule 9, Step 4).
- **R2-DD-2: unreadable URL host.** `urlsplit` raising `ValueError` gives `kind: "url"`; test incl. route 200 (rule 5, Step 4).
- **R2-DD-3: longest textual match decides** ref recovery at a position; if no line accepts it, it stays text (rule 9, Step 4).
- **R2-DD-4: ingredient heading lookahead** is the next line in the block only; `Sauce stuff` / `zzz` / `1 cup broth` row (rule 6, Step 4).
- **R2-DD-5: one measure reader.** `_parse_measure(text, pos)` replaces the quantity and unit helpers; `parse_recipe_draft`
  derives `AMBIGUOUS_UNIT` from `unitRaw` / `alt.unitRaw` (rule 7, Step 4).
- **R2-DD-6: prepended pre-header lines are notes lines** (rule 4 applies in full); test (rule 3, Step 4).
- **R2-DD-7: qty-less first line reads as a group title.** Accepted, with a spec §3 sentence (Step 2).
- **R2-DD-8: duplicate React ref keys** go to F24 as *Fold-back intakes* 3.
- **R2-DD-9: removing a ref'd line in review** turns its refs into text with the rendered amount and name, and review warns the
  user (Step 2 §6).
- **R2-DD-10: `draft_recipe` signature** keeps the router's keyword-only session-first convention (Step 6).
- **R2-DD-11: Step 5 reuses `_seed_all` / `_render`** from `tests.test_sample_recipes_seed`.
- **R2-DD-12: Groups bullet split** into an Ingredients half before ref recovery and an Instructions half after it (Step 4).
- **R2-DD-13: tie-break rows** (exact beats partial, not-yet-referenced line, bare-count partial) (Step 4).
- **R2-DD-14: alias table pinned to the vocabulary** (values ⊆ enums, every enum value a key) (rule 8, Step 3).
- **R2-DD-15: TS vocabularies checked against the snapshot** (warning codes, source kinds) (Step 7).

### Review decisions (pass 3)

Settled in plan-review pass 3 (2026-12-14, `reviews/recipe-format-review.md`, *Pass 3 → Design Decisions*), numbered `R3-`:
- **R3-DD-1: one grammar for both readers.** `_parse_measure` and `_build_ref_pattern` are built from module-level fragments
  (`_QTY_PATTERN`, `_UNIT_PATTERN`); `_recover_refs` reads each regex hit back with `_parse_measure(step_text, m.start())`; the
  tuple is `(qty, qtyMax, unit, unitRaw, end) | None`, with no ambiguity flag (`AMBIGUOUS_UNIT` comes from `unitRaw`, rule 7) (Step 4).
- **R3-DD-2: URL-only pre-header lines** are one regex match; trailing `.,;:!?)` is formatting, listed in rule 11's exceptions (rules 3, 11).
- **R3-DD-3: the rule 9 pattern holds candidate names only** (`parsed=True` lines with a `qty`): "the longest candidate line name" (rule 9, Step 4), pinned by a Step 4 rule 9 row (whole-document reconcile, assumed: dd-policy).
- **Reconcile (pass 3):** R3-DD-2 pinned by a Step 4 rules 1-5 row; the size-word whole-token half stays a prose rule (assumed: dd-policy).
- **R3-DD-4: unit-compatibility and no-retry rows** (Step 4, rule 9 box).
- **R3-DD-5: rule 3/5 detail rows** (trailing-punctuation strip, dot-boundary host, one `PRE_HEADER_TEXT`) (Step 4, rules 1–5 box).
- **R3-DD-6: rule 7 branch rows** (trailing `to taste`, `as needed`, both-mass and neither-mass first-written primary, alt `oz` warning) (Step 4).
- **R3-DD-7: the quiche salt ref is pinned exact** (`0.5` equals `1/2`) (Step 4).

### Merge-gate overturns (2026-12-14)

At the merge gate the owner overturned three assumed decisions. Each became a new warning code in `draftWarningCodeEnum`
(5 → 8 codes, 9 with item 5, 10 with item 6, 11 with item 7); refs, text segments, never-drop and step text are unchanged, and the warnings only add
information. Spec:
`docs/recipe-format.md` §3 (*Size words*, *Instructions and refs*) and §4.
1. **`REF_UNIT_MISMATCH`** overturns R3-DD-4 (ledger `dd-261214-059`). A step mention that names candidate lines none of
   which accepts the written unit still stays text, and now adds a warning at `instructions[i]` naming the written mention
   and the named lines: (a) a unit that is not an alias of the line's units (`5 tsp salt` / `Add 2 tbsp salt`), and (b) a
   longest textual match that resolves to no line (R2-DD-3: `1 cup flour, bread` + `200g flour` / `Add 200g flour, bread
   crumbs`). Intent: on upload every potential mismatch is raised for review, where the user reconciles it to one unit and
   affirms the step amount.
2. **`REF_AMOUNT_RESTATED`** overturns R3-DD-7 (ledger `dd-261214-062`). Amounts stay stored as decimals and the exact ref
   stays `qty`/`unit` `None`; when the step spells the line's primary measure differently (quantity spelling `1/2` vs `0.5`
   vs `½`, or unit token `teaspoon` vs `tsp`, case-insensitive, trailing `.` ignored), a warning at `instructions[i]` asks
   review to confirm it. Partial-amount and range refs carry their own amount and add none. The quiche gains one (the
   salt ref, `0.5 tsp` vs `1/2 teaspoon`). Refined by items 4 and 5.
3. **`SUSPECT_SIZE_WORD`** overturns the pass-3 reconcile row (ledger `dd-261214-068`). A parsed line whose name starts
   with a size word glued to more letters (`largeish`, `smallish`, `extralarge`, `mediumsized`) keeps its name exactly as
   parsed and adds a warning at `recipeIngredients[i]`. Owner rule: there are never "ish" qualifiers.
4. **Singular and plural unit tokens are the same spelling** (owner, on the item-2 judgment call). `REF_AMOUNT_RESTATED`
   compares unit tokens by base word: lowercased, trailing `.` removed, and one trailing `s` dropped when the rest is an
   alias of the same unit (`cups` = `cup`, `lbs` = `lb`). `teaspoon` vs `tsp` and `1/2` vs `0.5` still warn. Chicken
   Marsala's `2 cups` vs `2 cup chicken broth` no longer warns; the quiche salt warning stays.
5. **`ALT_MEASURE`: an amount in parentheses restates the base amount** (owner, on the alt-exemption judgment call). Every
   parsed line with an `alt` adds `ALT_MEASURE` at `recipeIngredients[i]` (`Line gives two amounts ('<primary as written>'
   and '<alt as written>'); choose which is stored.`; code 9), and a step ref to a line's alt measure is now checked for
   `REF_AMOUNT_RESTATED` like a primary ref (the alt exemption is removed; partial and range refs stay exempt). F24's
   review picks which measure is stored as authoritative; other units are shown through the ingredient's density, and with
   no stored density the measure not chosen is dropped on save. This replaces DD-3's fold-into-notes rule for the alt
   only; DD-11's mass-first primary only pre-selects the choice. The quiche gains 11 `ALT_MEASURE` warnings.
6. **`REF_NAME_PARTIAL`: steps that name a line by a suffix of its name** (owner, live test, ledger `dd-261214-096`;
   code 10). A pasted recipe (`LEMON_CHICKEN_TEXT`) wrote `0.25 tsp pepper`, `1/3 cup oil` and `2.5 oz almonds` for
   lines named `freshly ground pepper`, `olive oil` and `sliced almonds`, and they stayed text with no warning. Ref
   recovery now also matches a candidate line's whole-word name suffixes (full name excluded, at most four words), as
   extra alternatives in the one prebuilt pattern, after a written amount only. A full name always beats a suffix. A
   suffix naming one line makes the ref a full name would and adds `REF_NAME_PARTIAL` at `instructions[i]`
   (`REF_AMOUNT_RESTATED` still applies independently); a suffix naming several lines stays text with
   `REF_NAME_PARTIAL` listing them; a suffix whose one line lacks the unit stays text with `REF_UNIT_MISMATCH` only. No
   plural folding (`pepper` ≠ `peppers`). The quiche gains one (`46g shortening` → `vegetable shortening`).
7. **Catalog identification: the parser never guesses an ingredient's name** (owner, ledger `dd-261214-098`; code 11
   `UNMATCHED_INGREDIENT`). `parse_recipe_draft(raw_text, catalog=None)` takes the `Ingredient` catalog as immutable
   `CatalogEntry(id, name, qualifiers)` entries; the route loads it read-only with `load_catalog(session)` (one select)
   and `match_ingredients` is removed. Each parsed line's name words are checked against the longest catalog name that
   is a whole-word prefix of them; on a match the line takes catalog form (`2 cups broth chicken low-sodium` → name
   `broth`, qualifiers `[chicken, low-sodium]`) and gets `ingredientId` only on exactly one row with that qualifier set.
   No prefix (`2 cups low-sodium chicken broth`), a known name with a new qualifier set, or several matching rows add
   `UNMATCHED_INGREDIENT` and leave the id null; nothing later in the line is searched. `catalog=None` identifies nothing
   (the spec's §8 examples and the round trips). The same decision changes rule 9's overlap rule to "the longest textual
   match wins" (a full name beats a suffix only on equal text), so `Add 2 cups chicken broth` refs the
   `low-sodium chicken broth` line with `REF_NAME_PARTIAL`, not the `chicken` line. Refs match names as written; the
   catalog-form text is not added as a ref candidate.

## The format (the contract this plan implements)

### Request
`RecipeDraftRequest { rawText: str (max 50_000) }`. The old `raw_text` key is gone: a body without `rawText` is a 422.

### Response: `RecipeDraftResponse`
| Key | Python type | Default | Persisted today? |
|---|---|---|---|
| `title` | `str \| None` | `None` | yes (`Recipe.title`) |
| `notes` | `str \| None` | `None` | yes (`Recipe.notes`) |
| `recipeKindId` | `int \| None` | `None` | yes (`Recipe.recipe_kind_id`) |
| `recipeYield` | `DraftYield \| None` | `None` | **draft-only** |
| `times` | `DraftTimes \| None` | `None` | **draft-only** |
| `sources` | `list[DraftSource]` | `[]` | **draft-only** |
| `recipeIngredients` | `list[DraftIngredientLine]` | `[]` | yes (via `RecipeIngredientLink` + `Ingredient`) |
| `instructions` | `list[DraftInstruction]` | `[]` | yes (`RecipeInstruction`) |
| `warnings` | `list[DraftWarning]` | `[]` | transient |

Nested models (all plain `pydantic.BaseModel`, defined in `services/recipe_draft.py`):
- `DraftMeasure { qty: float | None = None, qtyMax: float | None = None, unit: IngredientLineUnit | None = None, unitRaw: str | None = None }`
- `DraftIngredientLine { raw: str, parsed: bool = True, qty: float | None = None, qtyMax: float | None = None, qtyText: str | None = None, unit: IngredientLineUnit | None = None, unitRaw: str | None = None, alt: DraftMeasure | None = None, name: str, qualifiers: list[str] = Field(default_factory=list), modifiers: str | None = None, ingredientId: int | None = None, groupIndex: int = 0, groupTitle: str | None = None }`.
- **Unit typing (R1-DD-4):** `DraftMeasure.unit`, `DraftIngredientLine.unit` and `DraftRefSegment.unit` are
  `IngredientLineUnit | None` (`from enums import IngredientLineUnit`, the union of the three `str` Enums). Pydantic validates
  input against the vocabulary (`"cups"`, `"x"` are rejected), the attribute holds the enum member (`line.unit == "g"` holds, since
  the enums are `str`), and JSON/`model_dump(mode="json")` emit the value (`"g"`, `"fl oz"`); the schema records the three enums
  under `$defs` (`massUnitsEnum`, `volumeUnitsEnum`, `countUnitsEnum`). Set a unit in the model's constructor, never by assigning a
  plain string afterwards: without `validate_assignment` the string is stored as-is and serializing warns
  `PydanticSerializationUnexpectedValue`. `DraftYield.unit` stays `str` (yield units are free text: `loaves`, `servings`).
- `DraftRefSegment { t: Literal["ref"] = "ref", ingredientIndex: int, qty: float | None = None, unit: IngredientLineUnit | None = None }`;
  `DraftSegment = Annotated[TextSegment | DraftRefSegment, Field(discriminator="t")]` (`TextSegment` reused from
  `models/recipe_instruction_segments.py`). A ref's own `qty`/`unit` are `None` when the step wrote the line's primary measure as a
  single quantity; otherwise they hold the amount the step wrote: the line's `alt` measure, a **partial amount**, or one end of
  a written **range** (a range equal to one of the line's range measures, the primary included, becomes two refs, one per end,
  each with its own `qty`; rule 9, R2-DD-1). Converting units
  consistently across a line and its refs is the fold-back unit-toggle feature (*Fold-back intakes* 2).
- `DraftInstruction { order: int, content: list[DraftSegment], groupIndex: int = 0, groupTitle: str | None = None }`
- `DraftYield { qty: float | None = None, qtyMax: float | None = None, unit: str | None = None, raw: str }`
- `DraftTimes { prepMin: int | None = None, cookMin: int | None = None, activeMin: int | None = None, totalMin: int | None = None, raw: str | None = None }`
- `DraftSource { kind: Literal["text", "url", "video", "image"], url: str | None = None, label: str | None = None }`
- `DraftWarning { code: draftWarningCodeEnum, message: str, path: str | None = None }`, where `draftWarningCodeEnum` is the
  `str` Enum in `services/recipe_draft.py` (the TS mirror names this union `DraftWarningCode`) with values `UNPARSED_INGREDIENT`, `AMBIGUOUS_UNIT`,
  `PRE_HEADER_TEXT`, `UNKNOWN_SECTION`, `WARNINGS_TRUNCATED`. `path` is a JSON-pointer-like string: `"recipeIngredients[3]"`,
  `"notes"`, or `None`.

### Parsing rules (deterministic parser)
1. **Lines.** Split `rawText` on `\n`; `rstrip` every line (trailing spaces, `\r`).
2. **Section headers.** A line whose `strip().rstrip(":").strip()` equals `Notes`, `Ingredients` or `Instructions`
   case-insensitively switches the section. No other line switches sections. A repeated header continues that section: its
   lines are appended after the earlier ones (blank-line grouping restarts at the header).
3. **Pre-header lines** (before the first header): every line that, stripped, is one match of the URL regex (rule 5) becomes a
   source, its URL token (trailing `.,;:!?)` stripped) as the `url` (R3-DD-2: `https://x.example/r.` is a URL-only line and its
   source is `https://x.example/r`).
   The first other non-blank line is the `title` (stripped, verbatim). Any further non-blank pre-header lines are prepended to
   `notes` (joined with `\n`), with one `PRE_HEADER_TEXT` warning, `path: "notes"`. They are notes lines, so rule 4 applies to
   them in full: their URL tokens are added to `sources`, and a lone capitalized word adds `UNKNOWN_SECTION` (R2-DD-6).
   With no header at all, the same rule applies to the whole text.
4. **Notes section.** The non-blank lines are kept verbatim and joined with `\n` (inner blank lines collapsed, leading and
   trailing blank lines dropped). A notes line that is a lone capitalized word (`^[A-Z][a-zA-Z]+$`, the existing `_HEADER_RE`)
   stays in notes and adds an `UNKNOWN_SECTION` warning naming it (`path: "notes"`).
   Every URL token (rule 5) found in a notes line is also added to `sources` (notes text unchanged).
5. **Sources.** A **URL token** is a match of `https?://[^\s<>"]+` with any trailing `.,;:!?)` characters stripped.
   `kind` is `video` when the host, `urllib.parse.urlsplit(url).hostname`, matches `youtube.com`, `youtu.be`, `instagram.com` or
   `tiktok.com` on a dot boundary (`host == d or host.endswith("." + d)`, so `notyoutube.com` is not a video); otherwise `url`.
   If reading the host raises `ValueError` (`urlsplit("https://[abc")` raises `Invalid IPv6 URL`), the host is unreadable and
   `kind` is `url` (R2-DD-2; the parser never raises). `label` is `None`. Sources keep first-seen order and are de-duplicated by URL. With no URL, `sources` is `[]`.
6. **Groups** (the Ingredients and Instructions sections alike). Content lines are grouped by blank lines. A **group heading**
   is the first line of its blank-line block, with at least one more line (Ingredients) or step (Instructions) after it in that
   block, that is header-shaped (`_HEADER_RE`), or ends with `:`, or (Ingredients only) fails the line grammar, has no comma
   and the next line in its block parses (R1-DD-1, R2-DD-4: the next line, not any later one). Any other line, including a header-shaped line alone in its
   block (`Salt`, `Serve`) or one in the middle of a block, is an ordinary line or step (in Ingredients it parses or becomes a
   `parsed: false` line). A heading names its block
   (`groupTitle` = the line with any trailing `:` removed) and is not itself a line or step.
   `groupIndex` counts blocks from 0 in order of appearance, counting only blocks that hold at least one line or step.
   **Collapse rule:** if every block in the section holds exactly one line or step and no block has a title, all of them get
   `groupIndex: 0` (blank lines were just spacing, as in Chicken Marsala's instructions).
7. **Ingredient line grammar.** Clean: strip, then remove one leading bullet (`-`, `•`, `*`, followed by optional whitespace).
   Then in order:
   - **qtyText:** a leading or trailing phrase `to taste` or `as needed` (case-insensitive) sets `qtyText` to that phrase in
     lowercase and is removed from the line. The line counts as parsed even with no qty.
   - **Quantity:** at the start of the cleaned line (after a leading `qtyText` phrase is removed): an integer, a decimal, a
     fraction `a/b`, a mixed number `a b/c`, a unicode vulgar fraction (`½ ⅓ ⅔ ¼ ¾ ⅛`) alone or after an integer (`1½`), or a
     range of two of these joined by `-`, `–` or ` to ` (whitespace-tolerant). A line whose first token is not a quantity and
     that has no `qtyText` goes down the **Unparseable** path (`Mis en place 70g butter, …` is unparseable).
     A range may instead carry the unit on both ends (`43g to 71g`): it is accepted only when both unit tokens normalize to
     the same `_UNIT_ALIASES` value, which is the measure's unit (`unitRaw` = the first token); otherwise it is not a range
     measure (inside an alt parenthesis, the parenthesis is then not an alt and stays in the name text).
     For a range, `qty` is the first-written number and `qtyMax` the second; the written order is kept even when the first is
     larger (`5-3 cups` → `qty` 5, `qtyMax` 3). Without a range `qtyMax` is `None`.
     A zero denominator, or a quantity that is not a finite float (parse numbers with `float()`, never `int()`; a long digit run
     reads as `inf`), makes the line unparseable (the **Unparseable** path below). The parser never raises on any input
     (R1-DD-3).
   - **Unit:** glued to or spaced after the quantity, matched case-insensitively through `_UNIT_ALIASES` (below); `unitRaw` keeps
     the token as written. A trailing `.` is allowed (`tbsp.`). A unit token must be a whole token: it ends at whitespace, `(`, `)`, a trailing `.`
     followed by whitespace, or the end of the line, so a one-letter alias (`c`, `l`, `g`, `x`) never matches a word prefix
     (`2 cloves garlic` keeps unit `ea`, name `cloves garlic`; `)` ends the unit inside an alt such as `(180g)`). With a quantity and no unit token, `unit` is `ea` and `unitRaw`
     is `None` (a plain count: `5 large eggs`, `1x shallot` uses the `x` alias).
   - **Size word:** an optional `small`, `medium`, `large`, `medium-large`, `extra-large` or `jumbo` after the measure (before or
     after the alt parenthesis) becomes the first qualifier. Match the longest word first (`medium-large` before `medium`). A
     size word is a whole token: it ends at whitespace, `(` or the end of the line.
   - **Alt measure:** a parenthesis right after the measure (or the size word) holding a quantity or range plus unit, e.g.
     `(180g)`, `(43g to 71g)`, is a second measure. **DD-11:** when exactly one of the two measures is a mass unit, the mass one
     becomes the primary (`qty`/`qtyMax`/`unit`/`unitRaw`) and the other becomes `alt`; otherwise the first-written stays primary.
   - **Name and parts:** the rest is split once on `;`: the tail (stripped) is a modifier part. The head is split on `,`: the
     first part is `name` (stripped); each later part (stripped, non-empty) is a **modifier** if any of its words (split on spaces
     and hyphens, lowercased) is in `_PREP_WORDS` or its first word is in `_PREP_PREPOSITIONS`; otherwise it is a **qualifier**.
     `modifiers` joins the modifier parts with `, `, then appends `; <tail>` when there is a `;` tail (or just the tail when there are no
     comma modifiers); `None` when empty.
     **Brands are not qualifiers** (R1-DD-13), but this parser cannot tell a brand from an identity word, so a brand stays in
     `qualifiers` (the quiche's `flour, AP, King Arthur Unbleached` → `["AP", "King Arthur Unbleached"]`; `cheddar, grated,
     Garlic & Herb, Cabot` → `["Garlic & Herb", "Cabot"]`). That blocks the exact catalog match (rule 12, DD-2), so the line
     arrives unmatched and F24's review handles it. A size word (`5 large eggs` → `["large"]`) is the same case: it stays in
     `qualifiers`, blocks the match, and F24's review lets the user remove it or move it to `modifiers`.
   - `_PREP_WORDS = {"minced", "diced", "chopped", "sliced", "grated", "shredded", "cubed", "beaten", "divided", "melted",
     "softened", "cold", "peeled", "crushed", "julienned", "zested", "juiced", "sifted", "packed", "toasted", "rinsed", "drained",
     "trimmed", "halved", "quartered", "freshly"}`; `_PREP_PREPOSITIONS = {"in", "into", "for", "at", "to", "until", "from", "with"}`.
   - **Unparseable** (no quantity and no qtyText, or nothing left for `name`), and not a group heading: keep it as
     `DraftIngredientLine(raw=<original line>, parsed=False, name=<cleaned line>)` and add `UNPARSED_INGREDIENT`
     (`message` = `Could not parse ingredient line: '<cleaned, truncated>'`, `path: "recipeIngredients[i]"`).
   - **`raw`** is always the original line, stripped.
   - **Bare `oz`/`ounce(s)`** (not preceded by `fl`/`fl.`/`fluid`) → `ozm` plus `AMBIGUOUS_UNIT`
     (`path: "recipeIngredients[i]"`, message names the line), in the primary or the alt measure. `_parse_ingredient_line`
     returns only the line, so `parse_recipe_draft` emits `AMBIGUOUS_UNIT` for line `i` when `unitRaw` or `alt.unitRaw`,
     lowercased and without a trailing `.`, is `oz`, `ounce` or `ounces` (R2-DD-5).
8. **`_UNIT_ALIASES`** (keys lowercase; values are `enums.py` values): `g gram grams gr`→`g`; `kg kilogram kilograms`→`kg`;
   `lb lbs lbm pound pounds`→`lbm`; `oz ounce ounces`→`ozm` (+warning); `ozm`→`ozm` (no warning: an explicit weight);
   `fl oz`, `fl. oz`, `fluid ounce`, `fluid ounces`→`fl oz`;
   `ml milliliter milliliters millilitre millilitres`→`mL`; `l liter liters litre litres`→`L`; `cc cm3 cm³`→`cm³`;
   `cup cups c`→`cup`; `tbsp tbs tbl tablespoon tablespoons`→`tbsp`; `tsp teaspoon teaspoons`→`tsp`;
   `qt quart quarts`→`qt`; `pt pint pints`→`pt`; `gal gallon gallons`→`gal`; `x ea each`→`ea`.
   A two-word unit (`fl oz`, `fluid ounces`) is tried before a one-word one. Every alias value must be an `enums.py` value and
   satisfy `unit_conversion.unit_family(value)` (a test pins both, R2-DD-14). Every `enums.py` value is itself an alias key (matched
   case-insensitively), because the canonical renderer prints stored values (`1lbm chicken`, `8ozm mushrooms`) (R1-DD-2).
   `_UNIT_ALIASES` is private to `recipe_draft.py`: it is the free-text parsing table; stored-unit aliasing stays
   `unit_conversion.UNIT_ALIASES` / `normalize_unit` (R1-DD-9).
9. **Instructions.** Each non-blank, non-heading line is one step (stripped, with one leading bullet or `^\d+[.)]\s+` number
   removed). `order` counts steps from 0. Each step's `content` comes from **ref recovery** (DD-6):
   - **Candidates.** The ref candidates are the ingredient lines `i` with `parsed=True` and a `qty`. A **mention** of line `i` is,
     in the step: a written quantity, optional whitespace, a unit token that is any alias of one of the line's measure units
     (primary or `alt`; a line with an `ea` measure also matches with no unit token, or `x`), whitespace, and the line's `name`,
     optionally followed by `, q1, q2` (the line's qualifiers in order, as the canonical renderer prints them).
   - **Written quantity.** Read with rule 7's Quantity grammar (integer, decimal, `a/b`, mixed `a b/c`, unicode fraction alone or
     after an integer), so `0.5`, `1/2` and `½` all read 0.5, and whatever the renderer's `_format_qty` writes (`0.5`, `750`) reads
     back as the same number; numbers are compared within 1e-9, so no candidate-text list or common-fraction table is needed.
     A zero denominator or non-finite number is not a quantity (the step text stays text; rule 7's never-raise holds here too).
     A written **range** (either rule 7 form, unit after the high end or on both ends: `43g to 71g`, `3 to 5 tbsp`, `1-2 tsp`) is
     read whole. When it equals one of the line's range measures exactly (same low, high and normalized unit, primary or
     `alt`), it becomes **two refs** to that line, one per end (R2-DD-1): the first covers the low number (with its unit in the
     both-ends form), the separator as written (` to `, `-`, `–`, with its whitespace) stays a text segment, and the second
     covers the high number, the unit and the name (with its qualifiers). Each carries its own `qty` and the range's normalized
     `unit`, also when the range is the primary (a ref with `qty` `None` would render only the line's low `qty`). Quiche line
     `3 to 5 tablespoons (43g to 71g) water, ice-cold`, step `Add 3 to 5 tablespoons water` → `[text "Add ", ref{i, qty 3, unit
     "tbsp"}, text " to ", ref{i, qty 5, unit "tbsp"}]`. The canonical renderer writes each ref as `<qty><unit> <name>`, so that
     step renders `Add 3tbsp water to 5tbsp water` (the name twice, accepted by the owner), which re-parses to the same two refs
     as two single-quantity partial usages (below). Any other range is text, and the scan resumes after the whole range, so its
     high end is never read as a quantity of its own.
   - **Boundaries.** A mention starts only at a quantity that is not preceded by a word character, `.`, `/`, or a digit followed by
     whitespace (so it never starts inside a decimal, fraction or mixed number: in `Add 0.5 tsp salt` the `5` is not a start,
     and in `Add 1 1/2 cups sugar` the `1/2` is not), and it ends at a non-word character or the end of the step.
   - **Which amount the ref carries** (a single written quantity; a matching range is the two refs above). The written
     quantity and unit are compared with the line's measures as `(qty, qtyMax, unit)` triples, so a single quantity never
     equals a range measure: equal to the primary → `DraftRefSegment(ingredientIndex=i)` with `qty`/`unit` `None`; equal to the
     `alt` → `qty`/`unit` are the alt's `qty` and `unit`; otherwise it is a **partial usage**: `qty` is the written quantity and
     `unit` the written token's normalized `_UNIT_ALIASES` value (`ea` for a bare count). Example: line `5 tsp salt`, step
     `Add 0.5 tsp salt` → `[text "Add ", ref{i, qty 0.5, unit "tsp"}]`; a single quantity against a range line (`Add 43g water`
     for the 43–71 g quiche water line) → `ref{i, qty 43, unit "g"}`.
   - **Scan and ties.** Scan the step left to right, case-insensitively. At each position the **longest textual match**
     decides: a quantity or range, an optional unit token (any `_UNIT_ALIASES` key), whitespace, and the longest candidate line
     name, with or without that line's qualifier suffix, that ends at a boundary, whatever that line's units. Only candidate
     lines' names count (R3-DD-3): a non-candidate's name (a `qtyText` or `parsed: false` line) is never part of the match, so
     lines `1 cup chicken` and `chicken broth, to taste`, step `Add 1 cup chicken broth` → `[text "Add ", ref{0, qty None, unit None}, text " broth"]`. The lines that give a
     mention of exactly that span (the unit, range and boundary rules above) compete for it. If none does, the whole span stays
     text and the scan resumes after it; a shorter mention at the same start is not retried (R2-DD-3, the price of R1-DD-6's
     one-pass scan): lines `1 cup flour, bread` and `200g flour`, step `Add 200g flour, bread crumbs` → one text segment, since
     `200g flour, bread` is the longest match and the cup line rejects `g`. When several
     lines give a mention of that same span, a line whose measure the step wrote exactly (primary or `alt`) beats a partial
     usage (sourdough: `250g flour` with no qualifiers would be exact for line 1 and partial for line 0, so it refs line 1); among
     the remaining lines (Marsala's two `1 tbsp margarine` lines), choose the lowest-index line not yet referenced anywhere in
     the recipe, else the lowest-index line.
   - The text between mentions becomes `TextSegment(v=…)`, with no empty text segments.
   - Bare name mentions (`Add shallot and garlic`), a quantity whose unit is not an alias of any of the line's measure units, a
     name not written exactly as the line's (`227g onions` for `onion`, `213g cubed butternut squash`, `43g to 71g ice water`) and a range that
     equals none of the line's range measures stay text.
10. **Caps.** `_MAX_RAW_TEXT_LEN = 50_000` (request), `_MAX_WARNING_LINE_LEN = 200` (reflected text in a warning `message`, `…`
    appended), `_MAX_WARNINGS = 50`. After 50 warnings one terminal `WARNINGS_TRUNCATED` warning is appended and the rest are dropped.
    Accepted (R1-DD-8): past the cap `parsed: false` still marks an unparsed line, but an `oz` line's `AMBIGUOUS_UNIT` may be lost.
    The names stay as they are (tests import them).
11. **Never drop** (DD-7): every non-blank input line other than a section header (rule 2; headers are consumed by
    design) ends up in `title`, `notes`, `sources`, a group title, an ingredient line
    (parsed or not), or a step. Exceptions, which count as formatting: section headers, and the trailing `.,;:!?)` after the
    URL on a URL-only pre-header line (rule 3, R3-DD-2). A spec test pins this for each fixture.
12. **Matching** (DD-2, as changed by Merge-gate overturn 7): the route reads the catalog once with `load_catalog(session)`
    and passes it into `parse_recipe_draft(raw_text, catalog)`, which identifies each parsed line against it and fills
    `ingredientId` only on exactly one matching row (spec §3 *Catalog identification*). The parser does no I/O: it
    never touches the database and only reads the immutable `CatalogEntry` sequence it is given.
13. **Not set by the deterministic parser:** `recipeKindId`, `recipeYield`, `times` (DD-5).

## Steps

### 1. Owner recipe fixtures
Commit the three workshop recipes verbatim so every later test can use them.

**To-do:**
- [x] Create `backend/tests/recipe_ingest_samples.py` with a module docstring ("Owner's real recipes used to shape the F23 draft
  format (DD-13); verbatim, typos and paste artifacts included") and three constants `CHICKEN_MARSALA_TEXT`, `QUICHE_TEXT`,
  `CINNAMON_ROLLS_TEXT`. Each is **byte-for-byte** the text in Appendix A (between the `~~~text` fences, keeping trailing spaces,
  the `glsss` typo and the URL on its own line (owner split the glued `Mis en place`, 2026-12-14) (share token stripped by the owner)). Use parenthesized adjacent string literals, one per line, each ending
  in `\n`, the way `services/sourdough_fixture.py` builds `SOURDOUGH_CANONICAL_TEXT`. - COMPLETE (2026-12-14)
- [x] Add `backend/tests/test_recipe_ingest_samples.py::test_samples_are_verbatim`, which asserts a few anchoring facts (so a
  reformat can't silently change them): `CHICKEN_MARSALA_TEXT.startswith("Chicken Marsala \n")`;
  `"glsss" in CINNAMON_ROLLS_TEXT`; `"https://youtu.be/QsMNoGvPAJ4\nMis en place" in CINNAMON_ROLLS_TEXT`;
  `QUICHE_TEXT.count("https://www.kingarthurbaking.com/") == 2`; `"Notes \n" in CINNAMON_ROLLS_TEXT`. - COMPLETE (2026-12-14)
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_recipe_ingest_samples.py -q` passes. - COMPLETE (2026-12-14): 1 passed; full suite 830 passed, 5 expected skips
  - Files written: `backend/tests/recipe_ingest_samples.py` (byte-for-byte vs Appendix A, script-checked), `backend/tests/test_recipe_ingest_samples.py` (the five listed asserts plus three from step review: `sauté`, `375°F`, the `"\n \n"` whitespace-only line)

Owner decision (2026-12-14, R-impl-1): the cinnamon video URL's `si=` share token is stripped in the fixture and Appendix A; the glue to `Mis en place` was first kept, then split onto its own line at the owner's request (2026-12-14), so the source parses as the working link `https://youtu.be/QsMNoGvPAJ4`.

### 2. The spec: `docs/recipe-format.md`
Write the format spec first, so the code and tests are written against it.

**To-do:**
- [x] Create `docs/recipe-format.md` (the repo's first `docs/` file) with these sections, in order: - COMPLETE (2026-12-14)
  1. **Purpose.** One draft shape that every source adapter (text, URL, video, image) returns and F24's review saves. A
     deterministic parser and later LLM adapters all emit it. Cite `backend/services/recipe_draft.py` and `POST /recipe/draft`.
  2. **Field reference.** The *Response* and nested-model tables from this plan's *The format* section, with each field's type,
     required/optional (default), normalization rule, and a **Persisted today?** column (`yes: <column>` / `draft-only` /
     `transient`). Include the request (`rawText`).
  3. **Normalization rules.** Quantities (fractions, unicode fractions, mixed numbers, ranges, `qtyText`), units (the
     `_UNIT_ALIASES` table; `oz` → `ozm` flagged; `ea` stored, shown as `x`), two measures (mass primary, `alt` kept),
     qualifiers vs modifiers (identity vs per-recipe prep, with `_PREP_WORDS` / `_PREP_PREPOSITIONS`), groups, sources, title,
     refs (`ingredientIndex`; a ref's own `qty`/`unit` are the amount the step wrote when it is not the line's primary measure:
     the `alt` measure or a partial amount such as `30g` of a `450g AP flour` line; a written range equal to one of the line's
     range measures (the primary included) becomes two refs, one per end, each with its own `qty` and the range's unit, so `Add 3 to 5 tablespoons
     water` renders back as `Add 3tbsp water to 5tbsp water` (R2-DD-1); converting units consistently across a line
     and its refs is a later feature, the recipe-panel unit toggle). Pre-header lines after the title are notes lines: rule 4's
     URL-to-source and `UNKNOWN_SECTION` checks apply to them (R2-DD-6). Groups: a stored line with no quantity and no
     qualifiers that is first in its Ingredients block re-reads as a group title when rule 6 makes it one (header-shaped, or its
     next line parses), so such canonical text does not round-trip; review shows it as the group's title (R2-DD-7). **Brands are not qualifiers** (R1-DD-13): the
     deterministic parser cannot tell them apart, so a brand stays in `qualifiers` and blocks the exact catalog match (DD-2),
     leaving the line unmatched for review; LLM adapters (F25+) put recognized brands in `modifiers`. Example: the quiche's
     `flour, AP, King Arthur Unbleached` and `cheddar, grated, Garlic & Herb, Cabot`. Size words (`large`, `medium-large`) are
     handled like brands: they stay in `qualifiers`, block the exact match, and review lets the user remove them or move them to
     `modifiers`.
  4. **Never drop.** "Content that cannot be normalized is kept and flagged, never dropped": where each kind of leftover goes,
     and the warning codes table (`code`, when it fires, `path`); section headers and the trailing `.,;:!?)` after a URL-only
     pre-header line's URL count as formatting (rule 11, R3-DD-2). Include the cap sentence (R1-DD-8): "past the cap, warnings are
     dropped; `parsed: false` still marks unparsed lines, but an `oz` line's AMBIGUOUS_UNIT may be lost."
  5. **Draft-only fields and candidate columns.** `recipeYield`, `times`, `sources`, `groupIndex`/`groupTitle` (lines and steps),
     `qtyMax`, `qtyText`, `alt`, `raw`/`unitRaw`/`parsed`. Each is listed as a candidate `Recipe` / `RecipeIngredientLink` /
     `RecipeInstruction` column or table (e.g. a `recipesource` table for several sources) for a later table-rebuild script
     (invariant 2). Also state the F24 rule (DD-3): shown read-only in review, folded into `notes` on save until the columns exist.
  6. **Saving a draft (F24 mapping).** draft → `POST /recipe` body: `title`→`title`; `recipeKindId`→`recipe_kind_id` (required,
     chosen in review); `recipeIngredients[i]` → `{ingredient_id: ingredientId (matched or created in review), order: i, qty, unit,
     modifiers}`; `instructions[j]` → `{order, content}` with `DraftRefSegment.ingredientIndex` → `RefSegmentCreate.ingredient_index`
     and the ref's `qty`/`unit` → `RefSegmentCreate.qty`/`unit`; `notes`→`notes`; `qualifiers` belong to the matched/created
     `Ingredient`, never the line. `title` is required and unique: a duplicate is a 409, which F24 resolves. Unparsed lines
     (`parsed: false`) must be fixed or removed in review before save, and removing a line re-indexes every later `ingredientIndex`.
     A ref to the removed line itself becomes a text segment that writes the amount it stood for as the canonical renderer
     would (the ref's own `qty`/`unit`, else the line's primary `qty`/`unit`, then the line's `name` and qualifiers, e.g.
     `30g AP flour`), so no step text is lost, and review shows the user a warning naming each step changed this way (R2-DD-9).
     Brands (R1-DD-13): a line left unmatched because a qualifier is a brand (`King Arthur Unbleached`, `Cabot`) is resolved in
     review, which lets the user remove a qualifier or move it to `modifiers` before save, so brands never create duplicate
     catalog `Ingredient` rows. A line left unmatched by a size word (`large`, `medium-large`) is resolved the same way.
  7. **schema.org mapping** (DD-1), a table: `name`→`title`; `description`→`notes`; `recipeYield`→`recipeYield` (`raw` keeps the
     text); `prepTime`/`cookTime`/`totalTime` (ISO 8601 durations)→`times.prepMin`/`cookMin`/`totalMin`;
     `recipeIngredient[]` (strings)→`recipeIngredients[].raw`, then parsed by the line grammar; `recipeInstructions`
     (`HowToStep.text`, or `HowToSection.name` + its steps)→`instructions` (`groupTitle` = section name); `url`→`sources[{kind: "url"}]`;
     `video.contentUrl`→`sources[{kind: "video"}]`; `author.name`→`sources[0].label`; `recipeCategory`, `recipeCuisine`, `keywords`,
     `nutrition`, `image`→not mapped (named as such). Mapped steps get rule 9 ref recovery against the mapped ingredient lines,
     so a URL draft links steps the way a pasted one does. F24's seam exposes the parser's line-grammar and ref-recovery helpers
     to adapters.
  8. **Worked examples.** (a) The sourdough canonical text (`SOURDOUGH_CANONICAL_TEXT`) and its full draft JSON, refs included.
     (b) The three owner recipes from Appendix A: each input text verbatim, then a table of the notable lines and how they
     parse (at least every line named in Step 5's expectations). (c) The full draft JSON for Chicken Marsala.
     The JSON must be what the implemented parser actually returns: generate it in Step 6 and paste it here then (leave a
     `<!-- filled in Step 6 -->` marker now).
  9. **Changing the contract.** Any field change updates, in one PR: this spec, the Pydantic models, the pinned schema
     snapshot (`backend/tests/snapshots/recipe_draft_schema.json`, with its regenerate command), and
     `frontend/types/RecipeDraftTypes.ts`. The snapshot also embeds the unit enums from `backend/enums.py` (docstrings
     included) and `TextSegment` from `backend/models/recipe_instruction_segments.py`, so a change to either regenerates it.
- [x] Verify, from the repo root (prints nothing; each missing term prints `missing: <term>`): - COMPLETE (2026-12-14): printed nothing
  `for t in "Field reference" "Persisted today?" "draft-only" "Normalization rules" "never dropped" "Worked examples" "schema.org mapping" "candidate column" "Saving a draft" "Changing the contract" "ingredientIndex" "recipeKindId" "recipeYield" "times" "sources" "qtyMax" "qtyText" "unitRaw" "qualifiers" "modifiers" "ingredientId" "warnings" "required" "fraction" "range"; do grep -qiF "$t" docs/recipe-format.md 2>/dev/null || echo "missing: $t"; done`
  - Files written: `docs/recipe-format.md` (§1–§9; the four input texts in §8 inserted from the fixture constants and script-checked byte-for-byte; §8's per-recipe tables are hand-derived and marked for Step 6 to overwrite; both JSON examples left as `<!-- filled in Step 6 -->` markers)

### 3. Draft models + pinned contract (Red → Green)
Replace the old nested models with the spec's, and pin the JSON schema.

**To-do:**
- [x] **Red:** create `backend/tests/test_recipe_draft_contract.py` with:
  - `test_response_schema_is_pinned`: `json.loads(Path(__file__).parent.joinpath("snapshots", "recipe_draft_schema.json").read_text())
    == {"request": RecipeDraftRequest.model_json_schema(), "response": RecipeDraftResponse.model_json_schema()}`; on mismatch
    the assertion message names the regenerate command (below).
  - `test_response_keys_are_camel_case`: walk `RecipeDraftResponse.model_json_schema()` (top-level `properties` and every
    `$defs[*].properties`, skipping `$defs` entries with no `properties`: the enums `draftWarningCodeEnum`, `massUnitsEnum`,
    `volumeUnitsEnum` and `countUnitsEnum`) and assert each key matches `^[a-z][a-zA-Z]*$` with no `_`.
  - `test_unit_fields_use_line_unit_vocabulary` (R1-DD-4): `DraftIngredientLine(raw="x", name="x", unit="g").unit == "g"`;
    `DraftRefSegment(ingredientIndex=0, unit="cups")` and `DraftMeasure(unit="x")` raise `pydantic.ValidationError`;
    `DraftRefSegment(ingredientIndex=1, qty=30, unit="g").model_dump(mode="json") == {"t": "ref", "ingredientIndex": 1, "qty": 30.0, "unit": "g"}`.
  - `test_unit_aliases_map_into_vocabulary` (R2-DD-14): with `vocab = {u.value for E in (massUnitsEnum, volumeUnitsEnum,
    countUnitsEnum) for u in E}` (imported from `enums`), assert `set(_UNIT_ALIASES.values()) <= vocab` (so an alias value `x`
    fails) and `{v.lower() for v in vocab} <= set(_UNIT_ALIASES)` (every `enums.py` value is a key, R1-DD-2; keys are
    lowercase); and for every value in `services.recipe_draft._UNIT_ALIASES`, `services.unit_conversion.unit_family(value)`
    does not raise.
  - `test_warning_codes`: `{c.value for c in draftWarningCodeEnum} == {"UNPARSED_INGREDIENT", "AMBIGUOUS_UNIT", "PRE_HEADER_TEXT", "UNKNOWN_SECTION", "WARNINGS_TRUNCATED"}` (the code count is now 11 after the merge-gate overturns).
  Run it and confirm it fails (import errors / missing snapshot). - COMPLETE (2026-12-14): failed at collection (`ImportError: _UNIT_ALIASES`)
- [x] **Green:** in `backend/services/recipe_draft.py`, delete `RecipeIngredientDraft` and `RecipeInstructionDraft` and add the models
  from *The format* (`DraftMeasure`, `DraftIngredientLine`, `DraftRefSegment`, `DraftSegment`, `DraftInstruction`, `DraftYield`,
  `DraftTimes`, `DraftSource`, `draftWarningCodeEnum`, `DraftWarning`), rewrite `RecipeDraftRequest` (`rawText`) and
  `RecipeDraftResponse` (the table's keys, `Field(default_factory=list)` for lists). Import `TextSegment` from
  `models.recipe_instruction_segments`, `IngredientLineUnit` from `enums` (the three `unit` fields, R1-DD-4), plus `Annotated`,
  `Literal`, `Enum`. Add `_UNIT_ALIASES`, `_PREP_WORDS`, `_PREP_PREPOSITIONS`
  as module constants (Step 4 uses them), with a comment above `_UNIT_ALIASES` (R1-DD-9): it is the free-text parsing table
  (lowercase keys, matched case-insensitively); stored-unit aliasing stays `unit_conversion.UNIT_ALIASES` / `normalize_unit`.
  Keep `_MAX_RAW_TEXT_LEN`, `_MAX_WARNING_LINE_LEN`, `_MAX_WARNINGS`, `_HEADER_RE`.
  Rewrite the module docstring: it now implements the F23 format, `docs/recipe-format.md` is the spec, and the old notes
  (scalar qualifiers, `content: list[dict]`, "mixed fractions not recognized", the `plans/backend/…` pointer) are removed.
  In `plans/PUSH-REVIEW-FINDINGS.md`, note on the **Repoint stale plan paths in backend comments** item that
  `backend/services/recipe_draft.py` is done (F23).
- [x] Keep `parse_recipe_draft` compiling against the new models for now: a minimal body that returns
  `RecipeDraftResponse()` is enough; Step 4 replaces it. In `routers/recipes.py`, change only the call to
  `parse_recipe_draft(request.rawText)`. Accepted (R1-DD-10): between this step's commit and Step 4's, `POST /recipe/draft`
  returns an empty draft for every input; nothing calls it yet (no frontend caller) and the branch merges as one PR. - COMPLETE (2026-12-14)
- [x] Keep the suite green between steps: in `backend/tests/test_recipe_draft.py`, switch every request body to `{"rawText": …}`, keep and
  adapt only `test_empty_raw_text_returns_empty_collections` (new keys: `recipeIngredients`, `instructions`, `warnings` all `[]`, `title`/`notes`
  `None`) and `test_raw_text_over_max_length_is_rejected` (now `rawText`; also assert a body with only `raw_text` is a 422), and delete the
  other six tests. Drop the now-unused `_MAX_WARNING_LINE_LEN`, `_MAX_WARNINGS` and `SOURDOUGH_CANONICAL_TEXT` imports, and cut the module docstring down
  to one line saying the file tests `POST /recipe/draft` (Step 4 rewrites it). Step 4 re-adds their intent in the new shape. - COMPLETE (2026-12-14)
- [x] Generate the snapshot: create `backend/tests/snapshots/recipe_draft_schema.json` with
  `cd backend && mkdir -p tests/snapshots && .venv/bin/python -c "import json; from services.recipe_draft import RecipeDraftRequest as Q, RecipeDraftResponse as R; print(json.dumps({'request': Q.model_json_schema(), 'response': R.model_json_schema()}, indent=2, sort_keys=True, ensure_ascii=False))" > tests/snapshots/recipe_draft_schema.json`.
  Read it once against the spec's tables (every key, type and default present) before relying on it. Put the same command in
  the test's assertion message and in the spec's *Changing the contract* section. - COMPLETE (2026-12-14): read against the spec tables (all keys, types, defaults present; `$defs` = 8 Draft models, `TextSegment`, 4 enums); the spec §9 already carried the command
- [x] Verify: `cd backend && .venv/bin/pytest -q` passes (5 expected skips). - COMPLETE (2026-12-14): 829 passed, 5 expected skips
  - Files written: `backend/services/recipe_draft.py` (models, constants, docstring, stub parser), `backend/routers/recipes.py` (call only), `backend/tests/test_recipe_draft.py` (two adapted tests), `backend/tests/test_recipe_draft_contract.py` (5 tests), `backend/tests/snapshots/recipe_draft_schema.json`, `plans/PUSH-REVIEW-FINDINGS.md` (note). Step review: 3/3 PASS. Left for Step 4/6: the `draft_recipe` docstring still says "header-split parser" (the plan limits this step to the call).

### 4. Parser rewrite, one rule at a time (Red → Green per rule)
Rewrite `parse_recipe_draft` to the *Parsing rules*. Rewrite `backend/tests/test_recipe_draft.py` around the new shape: each rule
gets its tests first, then its code.

**To-do:**
- [x] Restructure `parse_recipe_draft(raw_text: str) -> RecipeDraftResponse` into private helpers: `_split_sections(lines)`
  (rules 1–3: returns pre-header lines and the lines of each known section in order), `_parse_notes`, `_collect_sources`,
  `_group_blocks(lines, *, ingredients: bool)` (rule 6: yields `(groupIndex, groupTitle, line)`), `_parse_measure(text, pos)`
  (R2-DD-5, R3-DD-1; returns `(qty, qtyMax, unit, unitRaw, end)` or `None`: a quantity or range of either rule 7 form with
  its unit token, `unit` `ea` and `unitRaw` `None` when no unit token follows, `end` the index just past the measure; the one
  measure reader, used for the primary measure, the alt parenthesis and rule 9's written quantity; `AMBIGUOUS_UNIT` is
  derived from `unitRaw` / `alt.unitRaw` in `parse_recipe_draft`, rule 7, so the tuple carries no ambiguity flag),
  `_parse_ingredient_line(line) -> DraftIngredientLine | None` (rule 7; `None` = unparseable), `_split_parts(rest)`
  (name/qualifiers/modifiers), `_build_ref_pattern(lines) -> re.Pattern[str]` and `_recover_refs(step_text, pattern, lines, referenced: set[int]) -> list[DraftSegment]` (rule 9), and a
  `_Warnings` helper class (the existing cap + `WARNINGS_TRUNCATED` behaviour, plus `_truncate_for_warning`). Keep
  `_truncate_for_warning`. Delete the old parser's dead code and comments: `_KNOWN_HEADERS` and its comment, `_INGREDIENT_RE`
  and its "Mixed fractions … NOT recognized" comment, the `_HEADER_RE` comment's "unknown header … skipped" sentences
  (rewrite it to say what rule 4/6 use it for), and the old body's "silently dropped" / "drop the line silently" comments.
  Performance (R1-DD-6, prose rule, no test): no regex may put two unbounded quantifiers over the same characters side by side
  (e.g. `\d+\s*\d+`). This includes an optional unit between two whitespace runs: the unit token carries its own leading
  whitespace, `(?:\s*<unit>)?\s+<name>`, never `\s*(?:<unit>)?\s+<name>`, in both `_build_ref_pattern` and
  `_parse_measure`; `<unit>` ends with rule 7's whole-token check, not a bare `(?!\w)` (which reads `2 c-shaped pasta` as a
  cup). One grammar, two users (R3-DD-1): `_parse_measure` and `_build_ref_pattern` are both built from the same
  module-level pattern fragments, `_QTY_PATTERN` (the rule 7 quantity forms) and `_UNIT_PATTERN` (the `_UNIT_ALIASES` key
  alternation, longest first, with its own leading whitespace and whole-token end), so the two cannot drift.
  `parse_recipe_draft` calls `_build_ref_pattern` once per recipe, which compiles one regex (the quantity grammar, the unit-alias alternation and the
  candidate lines' escaped names (rule 9 *Candidates*, R3-DD-3) with their optional qualifier suffixes, longest first); `_recover_refs` scans each step with that pattern in one left-to-right
  `finditer` pass and reads each hit's measure back with `_parse_measure(step_text, m.start())`, resolving the line and the
  amount (rule 9) in Python, with no per-line or per-position re-scan. A regex hit
  that no line accepts in Python stays text; the pass does not retry shorter names at that start (rule 9 *Scan and ties*,
  R2-DD-3). The pattern's named groups only mark a range's split points (the end of its low end and the start of its high
  number), so `_recover_refs` splits a range mention into its two refs and the separator text at them (R2-DD-1); the numbers
  come from `_parse_measure`. - COMPLETE (2026-12-14)
- [x] Extend `backend/tests/test_recipe_draft.py` (Step 3 left two tests). Every route call posts `json={"rawText": …}`. Re-add, in the
  new shape: the warnings cap (75 unparseable ingredient lines → 51 warnings, the last `code == "WARNINGS_TRUNCATED"`), the warning truncation
  (a 201-char unparseable line → its `message` holds `'z' * 200` + `…` and not `'z' * 201`), and the sourdough count check (5 lines, 6 steps,
  no warnings). The old "content before any header is dropped" and "unknown header skips its section" behaviours are reversed by DD-7 and are
  covered by the new cases below. Rewrite the module docstring for the F23 rules (spec: `docs/recipe-format.md`); import
  `_MAX_WARNINGS` / `_MAX_WARNING_LINE_LEN` and `SOURDOUGH_CANONICAL_TEXT` again where the cap, truncation and sourdough tests use them. - COMPLETE (2026-12-14)
- [x] **Sections, title, notes, sources (rules 1–5), Red then Green.** Tests (direct `parse_recipe_draft` calls are fine):
  `"Notes:\n\na\n\ningredients  \n1 cup flour\n"` → notes `"a"`, 1 line (case, colon and trailing spaces tolerated);
  `"My Title\nhttps://a.example/x\nstray\n\nNotes\nn1\n"` → title `"My Title"`, `sources == [{kind: "url", url: "https://a.example/x", label: None}]`,
  notes `"stray\nn1"`, one `PRE_HEADER_TEXT` warning with `path == "notes"`; text with no header `"Just a title\nsecond"` → title `"Just a title"`,
  notes `"second"`, one `PRE_HEADER_TEXT`; a notes line `"Equipment"` stays in notes and adds `UNKNOWN_SECTION`; a `youtu.be` URL inside
  notes → a `video` source and the notes line unchanged; duplicate URLs → one source;
  `"T\nAdapted from https://x.example/r\n\nNotes\nn\n"` → `sources == [{kind: "url", url: "https://x.example/r", label: None}]`
  and notes `"Adapted from https://x.example/r\nn"` (R2-DD-6: rule 4 applies to prepended pre-header lines);
  `"T\nhttps://x.example/r.\n\nNotes\nn\n"` → title `"T"`, `sources == [{kind: "url", url: "https://x.example/r", label: None}]`, notes `"n"`, no warnings (R3-DD-2: trailing punctuation after a URL-only line is formatting);
  `parse_recipe_draft("T\nhttps://[abc\n")` does not raise and gives `sources == [{kind: "url", url: "https://[abc", label: None}]`,
  and through the route (`client.post("/recipe/draft", json={"rawText": "T\nhttps://[abc\n"})`) the status is 200 (R2-DD-2).
  Rule 3 and 5 details (R3-DD-5): `"T\n\nNotes\n(see https://x.example/a).\n"` → `sources == [{kind: "url", url: "https://x.example/a", label: None}]`
  and notes `"(see https://x.example/a)."` (trailing `).` stripped from the token, notes unchanged); notes lines `https://notyoutube.com/v` and
  `https://www.youtube.com/watch?v=1` → sources `[{kind: "url", url: "https://notyoutube.com/v", label: None}, {kind: "video", url: "https://www.youtube.com/watch?v=1", label: None}]`
  (dot-boundary host match); `"T\nfirst\nsecond\n\nNotes\nn\n"` → title `"T"`, notes `"first\nsecond\nn"` and exactly one `PRE_HEADER_TEXT`
  warning (`path == "notes"`).
  Edge inputs (R1-DD-7):
  `SOURDOUGH_CANONICAL_TEXT.replace("\n", "\r\n")` parses to a draft equal (`model_dump()`) to the `\n` original's;
  `"  \n\t\n"` gives the empty draft (title/notes `None`, every list `[]`, no warnings). - COMPLETE (2026-12-14)
- [x] **Ingredient line grammar (rules 7–8), Red then Green.** A parametrized test `test_ingredient_line(line, expected)` over
  `_parse_ingredient_line`, comparing the listed fields only (`model_dump(include=…)`). At least these rows:
  | line | expected |
  |---|---|
  | `750g flour, whole wheat` | qty 750, unit `g`, unitRaw `g`, name `flour`, qualifiers `["whole wheat"]`, modifiers None, alt None |
  | `2x egg` | qty 2, unit `ea`, unitRaw `x`, name `egg` |
  | `2 large cloves garlic` | qty 2, unit `ea`, unitRaw None, name `cloves garlic`, qualifiers `["large"]` (whole-token unit: neither `l` nor `c` matches a word prefix) |
  | `5 large eggs` | qty 5, unit `ea`, unitRaw None, name `eggs`, qualifiers `["large"]` |
  | `1 1/2 cups (180g) flour, AP, King Arthur Unbleached` | qty 180, unit `g`, alt `{qty 1.5, unit cup, unitRaw cups}`, name `flour`, qualifiers `["AP", "King Arthur Unbleached"]` |
  | `3 to 5 tablespoons (43g to 71g) water, ice-cold` | qty 43, qtyMax 71, unit `g`, alt `{qty 3, qtyMax 5, unit tbsp}`, name `water`, modifiers `ice-cold` |
  | `1 medium-large (227g) onion, yellow, diced` | qty 227, unit `g`, alt `{qty 1, unit ea}`, name `onion`, qualifiers `["medium-large", "yellow"]`, modifiers `diced` |
  | `5 tablespoons (71g) butter, unsalted, cold` | qty 71, unit `g`, qualifiers `["unsalted"]`, modifiers `cold` |
  | `1/2 teaspoon salt, kosher` | qty 0.5, unit `tsp`, qualifiers `["kosher"]` |
  | `To taste black pepper, freshly-ground` | qty None, qtyText `to taste`, name `black pepper`, modifiers `freshly-ground`, parsed True |
  | `8 oz mushrooms` | qty 8, unit `ozm`, unitRaw `oz` (and the parser emits `AMBIGUOUS_UNIT`; assert that through `parse_recipe_draft`) |
  | `4 fl oz milk` | unit `fl oz` (and no warning; assert that through `parse_recipe_draft`, as the `8 oz` row does) |
  | `1 lb chicken` | qty 1, unit `lbm` |
  | `1lbm chicken` | qty 1, unit `lbm`, unitRaw `lbm`, name `chicken` (R1-DD-2: the renderer's own output re-parses) |
  | `8ozm mushrooms` | qty 8, unit `ozm`, unitRaw `ozm` (and no `AMBIGUOUS_UNIT`; assert that through `parse_recipe_draft`) |
  | `1/0 cup sugar` | `_parse_ingredient_line` returns `None`; through the route (`client.post("/recipe/draft", json={"rawText": "Ingredients\n1/0 cup sugar\n"})`) the status is 200 and the line is `parsed: False` with one `UNPARSED_INGREDIENT` (R1-DD-3) |
  | `2 cup chicken broth` | qty 2, unit `cup`, name `chicken broth` |
  | `2x garlic cloves, minced` | qty 2, unit `ea`, name `garlic cloves`, modifiers `minced` |
  | `-2 eggs, beaten in smaller glsss bowl` | qty 2, unit `ea`, name `eggs`, modifiers `beaten in smaller glsss bowl`, raw keeps the `-` |
  | `-165mL buttermilk, in measuring glass` | qty 165, unit `mL`, name `buttermilk`, modifiers `in measuring glass` |
  | `Mis en place 70g butter, cubed; let rise to room temperature` | `_parse_ingredient_line` returns `None` (unparseable) |
  | `2 tablespoons (25g) olive oil, divided` | qty 25, unit `g`, alt `{2, tbsp}`, modifiers `divided` |
  | `½ cup sugar` / `1½ cups sugar` / `2–3 cloves garlic` | 0.5 cup / 1.5 cup / qty 2 qtyMax 3 unit `ea` name `cloves garlic` |
  | `70g butter, cubed; let rise to room temperature` | modifiers `cubed; let rise to room temperature` |
  | `salt, kosher, to taste` | qty None, qtyText `to taste`, name `salt`, qualifiers `["kosher"]`, parsed True (trailing qtyText, R3-DD-6) |
  | `oil as needed` | qty None, qtyText `as needed`, name `oil`, parsed True |
  | `227g (8 oz) cheddar` | qty 227, unit `g`, alt `{qty 8, unit ozm, unitRaw oz}`, name `cheddar` (both mass: the first-written stays primary); through `parse_recipe_draft` (`"Ingredients\n227g (8 oz) cheddar\n"`) exactly one `AMBIGUOUS_UNIT`, at `recipeIngredients[0]` (from `alt.unitRaw`) |
  | `1 cup (240 mL) milk` | qty 1, unit `cup`, alt `{qty 240, unit mL}`, name `milk` (neither mass: the first-written stays primary) |
  Plus: an unparseable line through `parse_recipe_draft` becomes `parsed: False` with `name` = cleaned text, `raw` = original, and an
  `UNPARSED_INGREDIENT` warning whose `path` is `recipeIngredients[<i>]`. - COMPLETE (2026-12-14)
- [x] **Ingredient groups (rule 6, Ingredients half), Red then Green** (before ref recovery, whose line indexes depend on it;
  R2-DD-12). Tests: the quiche's Ingredients yield `groupTitle "Crust"` (index 0, 5 lines) and
  `"Filling"` (index 1, 12 lines); Chicken Marsala's Ingredients yield indexes 0/1/2 with titles None (4, 4, 4 lines); Cinnamon rolls'
  Ingredients: line 0 unparsed in group 0, group 1 titled `Mis en place in big glass bowl` (4 lines), group 2 untitled (2 lines).
  Orphan and mid-block headings (R1-DD-1): `"Ingredients\n1 cup flour\n\nSalt\n"` → `Salt` is line 1, `parsed: False`, with an
  `UNPARSED_INGREDIENT` warning; `"Ingredients\n1 cup flour\nCrust\n2 eggs\n"`
  → `Crust` is line 1, `parsed: False`, in group 0 (with `groupTitle` None), and there are 3 lines. Next line only (R2-DD-4):
  `"Ingredients\nSauce stuff\nzzz\n1 cup broth\n"` → 3 lines, `Sauce stuff` `parsed: False`, no titled group. - COMPLETE (2026-12-14)
- [x] **Instructions + ref recovery (rule 9), Red then Green.** (Its quiche and cinnamon-rolls ref indexes rely on the ingredient
  headings of the bullet above.) Tests: steps are one per non-blank line; leading `1.` / `-` removed;
  `parse_recipe_draft(SOURDOUGH_CANONICAL_TEXT).instructions[0].content` equals, as dumps,
  `[{"t":"text","v":"Autolyse "},{"t":"ref","ingredientIndex":0,"qty":None,"unit":None},{"t":"text","v":", "},{"t":"ref","ingredientIndex":1,…},{"t":"text","v":", and "},{"t":"ref","ingredientIndex":2,…},{"t":"text","v":". Rest 20-30 min."}]`;
  Chicken Marsala: `"Whisk 6 tbsp flour, 2 tsp salt, few turns of pepper. Dredge chicken."` refs lines 1 and 2; `"Millard 1 lb chicken, both sides…"` refs line 0;
  `"…Deglaze with 1 cup marsala wine and 2 cups chicken broth. Add thyme"` refs the `marsala wine` and `chicken broth` lines; `"Melt 1 tbsp margarine…"` refs
  the **first** margarine line; `"Pad with margarine."` stays one text segment; quiche `"Whisk 180g flour with 0.5 tsp salt"` is exactly
  `[text "Whisk ", ref{0, qty None, unit None}, text " with ", ref{1, qty None, unit None}]` (both exact: 180 g is line 0's primary,
  and `0.5` equals line 1's `1/2` numerically, R3-DD-7); a step writing the alt measure (`"Whisk 1 1/2 cups flour"` against the quiche line) gives a ref with
  `qty 1.5, unit "cup"`; quiche `"Whisk 227g milk, 5 eggs, rosemary, thyme. Fold salt, pepper, 113g cheddar, spinach, onions and squash."` refs exactly
  lines 9 (`milk`), 10 (`eggs`) and 15 (`cheddar`), in that order, all with qty/unit None (the bare names stay text);
  cinnamon rolls step 0 (`"Make Tangzhong. Cook 150mL(g) water with 30g AP flour until mixture reaches 175F. …"`) is exactly
  `[text "Make Tangzhong. Cook 150mL(g) water with ", ref{ingredientIndex 1, qty 30, unit "g"}, text " until mixture reaches 175F. Constantly whisk to prevent burning and even distribution of heat."]`
  (a partial usage of the `450g AP flour` line; `150mL(g) water` matches no line and stays text).
  Boundaries and partial usage (R1-DD-5), each over a two-section text with one ingredient line and one step:
  line `5 tsp salt`, step `Add 0.5 tsp salt` → `[text "Add ", ref{0, qty 0.5, unit "tsp"}]` (not `Add 0.` + a ref to the 5 tsp at the `5`);
  line `1/2 cup sugar`, step `Add 1 1/2 cups sugar` → `[text "Add ", ref{0, qty 1.5, unit "cup"}]` (one ref, not `Add 1 ` + a ref at the `1/2`);
  line `1 tsp salt`, step `Add 1-2 tsp salt` → one text segment (a range equal to no range measure stays text, and its `2 tsp salt` is not read alone);
  line `3 to 5 tablespoons (43g to 71g) water, ice-cold`, step `Add 43g to 71g water` → `[text "Add ", ref{0, qty 43, unit "g"}, text " to ", ref{0, qty 71, unit "g"}]` (a range equal to the primary: two refs, R2-DD-1);
  the same line, step `Add 3 to 5 tablespoons water` → `[text "Add ", ref{0, qty 3, unit "tbsp"}, text " to ", ref{0, qty 5, unit "tbsp"}]` (a range equal to the alt);
  the same line, step `Add 3tbsp water to 5tbsp water` (what the canonical renderer writes for that step) → the same four segments (round trip: two single-quantity partial usages);
  the same line, step `Add 43g water` → `[text "Add ", ref{0, qty 43, unit "g"}]` (a single quantity never equals a range measure: partial usage);
  line `5 tsp salt`, step `Add 2 tbsp salt` → `[text "Add 2 tbsp salt"]` (a unit that is not an alias of the line's units stays text, R3-DD-4);
  lines `1 cup chicken` and `chicken broth, to taste`, step `Add 1 cup chicken broth` → `[text "Add ", ref{0, qty None, unit None}, text " broth"]` (only candidate names enter the pattern, R3-DD-3);
  lines `1 cup flour, bread` and `200g flour`, step `Add 200g flour, bread crumbs` → `[text "Add 200g flour, bread crumbs"]` (R2-DD-3: the
  longest textual match `200g flour, bread` is rejected by the cup line and the shorter `200g flour` is not retried).
  Tie-breaks (R2-DD-13), over these texts: `"Ingredients\n750g flour\n250g flour\n\nInstructions\nAdd 250g flour\n"` → step 0
  `[text "Add ", ref{1, qty None, unit None}]` (exact beats partial); `"Ingredients\n1 tbsp margarine\n1 tbsp margarine\n\nInstructions\nMelt 1 tbsp margarine.\nAdd 1 tbsp margarine.\n"`
  → step 0 refs line 0 and step 1 refs line 1 (lowest-index line not yet referenced); `"Ingredients\n5 large eggs\n\nInstructions\nAdd 2 eggs\n"` →
  `[text "Add ", ref{0, qty 2, unit "ea"}]` (bare-count partial usage).
  No step has an empty text segment. - COMPLETE (2026-12-14)
- [x] **Instruction groups (rule 6, Instructions half), Red then Green** (R2-DD-12). Tests:
  Chicken Marsala's Instructions collapse to `groupIndex 0` for every step (collapse rule); the quiche's Instructions keep separate
  groups (crust steps 0–4 in group 0, `Preheat oven to 375°F` alone in group 1, the last 5 steps in group 2).
  Orphan heading (R1-DD-1): `"Instructions\nMix.\n\nServe\n"` → `Serve` is step 1. - COMPLETE (2026-12-14)
- [x] **Never drop (rule 11).** `test_never_drops_content` for each of `SOURDOUGH_CANONICAL_TEXT`, `CHICKEN_MARSALA_TEXT`, `QUICHE_TEXT`,
  `CINNAMON_ROLLS_TEXT`: every non-blank input line that is not a section header (rule 2: headers are consumed by design), stripped
  and with one leading bullet removed (a URL-only pre-header line also with its trailing `.,;:!?)` removed, rule 11), is found in at least one of `title`,
  `notes`, a source `url`, a `groupTitle`, a line's `raw`, or a step (checked as below).
  For steps: the number of steps equals the number of non-blank, non-heading lines in the Instructions section, and each step's text
  segments appear, in order and non-overlapping, inside its cleaned source line (so only ref spans can be missing from the text).
  Strengthened (R1-DD-11): (i) for the Ingredients section, `len(draft.recipeIngredients)` plus the number of titled groups
  (distinct `groupIndex` values whose `groupTitle` is not None) equals the number of non-blank lines in the section (header line
  excluded), so a dropped duplicate line (Marsala's second `1 tbsp margarine`) fails; (ii) for each step, build one anchored
  pattern from its `content` in order: each text segment as `re.escape(v)`; each ref segment as
  `([0-9½⅓⅔¼¾⅛][^,]*?<re.escape(name)>(?:<re.escape(", " + ", ".join(qualifiers))>)?)` for the referenced line (the qualifier
  group only when the line has qualifiers), except a **range low end** (a ref followed by a text segment that is only a range
  separator, `-`, `–` or ` to ` with optional surrounding whitespace, and then a ref to the same line; rule 9, R2-DD-1), whose
  group is `([0-9½⅓⅔¼¾⅛][^,]*?)`; assert `re.fullmatch(pattern, cleaned_source_line, re.IGNORECASE)` is not None. Do not locate
  text segments with `str.find`: sourdough step 0's `, ` text segment also occurs inside the `750g flour, whole wheat` ref
  span. A ref span that swallows extra text (another mention, or `, few turns`) then fails. - COMPLETE (2026-12-14)
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_recipe_draft.py tests/test_recipe_draft_contract.py tests/test_recipe_ingest_samples.py -q`
  passes. Regenerate the schema snapshot only if Step 4 changed a model (it should not). - COMPLETE (2026-12-14): 99 passed (Red first: 80 of 92 failed against the stub); full suite 923 passed, 5 expected skips; no model changed, snapshot untouched
  - Files written: `backend/services/recipe_draft.py` (parser), `backend/tests/test_recipe_draft.py` (rewritten), `backend/routers/recipes.py` (`draft_recipe` docstring no longer says "header-split parser"; Step 6 still changes its signature).
  - Step review fixes: unit lookup tolerates Unicode case-folding look-alikes (`tbſp`, `lıter`, `lİter` raised KeyError); `_TRAILING_QTY_TEXT_RE` made linear (a 50k comma run took ~21 s); rule 9 resolution uses a per-recipe index `_build_ref_index` (name → unit → candidates), so `_recover_refs` takes `ref_index` instead of `lines` (4000 identical lines × 4800 mentions took ~17 s); `_read_qty` rejects a non-finite numerator/denominator; source de-dupe uses a set; regression tests added (no timing test, R1-DD-6).

### 5. Round trips and owner-recipe expectations
Pin that the renderer and the parser agree, and that the three real recipes parse as workshopped.

**To-do:**
- [x] `backend/tests/test_recipe_draft_roundtrip.py::test_sourdough_canonical_round_trips`: `draft = parse_recipe_draft(SOURDOUGH_CANONICAL_TEXT)`;
  assert `draft.warnings == []`, `draft.title is None`, `draft.notes == SOURDOUGH_DATA["notes"]`; for each `i`,
  `(line.qty, line.unit, line.name, line.qualifiers, line.modifiers) == (data["qty"], data["unit"], data["name"], data.get("qualifiers") or [], None)` against
  `data = SOURDOUGH_DATA["ingredients"][i]` (a dict); and every `draft.instructions[k].content`, dumped, equals `SOURDOUGH_DATA["instructions"][k]["content"]` with
  `ingredient_index` renamed `ingredientIndex` and missing `qty`/`unit` filled with `None`. Existing `test_sourdough_seed.py` stays the render half.
- [x] `backend/tests/test_recipe_draft_roundtrip.py::test_sample_recipes_round_trip`: call `_seed_all(session)` once, then for each recipe in `SAMPLE_RECIPES` (`services/sample_recipes_fixture.py`, a list of dicts)
  select its `Recipe` row by `title` (as `test_all_sample_recipes_seed_with_expected_counts` does) and render it with
  `_render(session, recipe)`, both helpers imported from `tests.test_sample_recipes_seed` (R2-DD-11: reuse, no
  copy; `pytest.ini`'s `pythonpath = .` resolves the import), `parse_recipe_draft` the text, and assert per ingredient line:
  same count, `qty`, `name`, `unit_conversion.normalize_unit(fixture unit) == line.unit` (so `x` == `ea`), and
  `sorted(line.qualifiers + ([line.modifiers] if line.modifiers else [])) == sorted(fixture qualifiers or [])` (a qualifier that happens to be a
  prep word may land in modifiers; the identity words must all survive). A fixture line with `qty` None renders without a quantity, so it
  comes back `parsed: False` with `name` equal to its rendered text: assert exactly that for those lines, and no `UNPARSED_INGREDIENT`
  warning for any other line.
- [x] In `backend/tests/test_recipe_draft_roundtrip.py`, `test_owner_recipes_parse_as_workshopped_chicken_marsala`, `_quiche` and
  `_cinnamon_rolls` (one test per recipe) using `tests/recipe_ingest_samples.py`:
  - Chicken Marsala: title `"Chicken Marsala"`; notes starts with `"-If you need couple of batches"`; 12 ingredient lines, all `parsed`;
    line 3 `qtyText "to taste"`; line 4 (`8 oz mushrooms`) `unit "ozm"` with exactly one `AMBIGUOUS_UNIT` warning at `recipeIngredients[4]`;
    6 steps; `sources == []`; warnings are exactly that one (still true after the merge-gate overturns: `2 cups` vs `2 cup` differ only by plural).
  - Quiche: title `"Roasted Butternut Squash & Spinach Quiche (a la Natasha)"`; 2 `url` sources in order; notes
    `"20 min caramelization\nDouble crust next time"` (after rstrip); 17 lines, all parsed; groups as in Step 4; line 0's primary is `180 g` with alt `1.5 cup`;
    11 steps; no warnings (merge-gate overturns 2026-12-14: now `ALT_MEASURE` at lines 0, 2–9, 15, 16, then one `REF_AMOUNT_RESTATED` at `instructions[0]`).
  - Cinnamon rolls: title `"Cinnamon rolls"`; one `video` source (`https://youtu.be/QsMNoGvPAJ4`);
    notes keep the `Pumpkin spice version` line; 7 ingredient lines, line 0 `parsed: False` with one `UNPARSED_INGREDIENT`; 12 steps;
    step 0 (`"Make Tangzhong. Cook 150mL(g) water with 30g AP flour…"`) has exactly one ref, to line 1 (`450g AP flour`) with
    `qty 30`, `unit "g"` (partial usage, rule 9); the step `"Add Tangzhong directly…"` refs only the buttermilk line (line 6, qty/unit
    None); step 2 (`"Add 70g butter, 1 cube at a time…"`) has no ref (the butter line is unparsed); warnings are exactly that one.
  If a count above differs from what the implemented rules produce, re-derive it by hand from Appendix A and the *Parsing rules*. If the
  rules and the expectation genuinely disagree (not an arithmetic slip), leave this box unticked, write directly under it
  `UNRESOLVED — requires user decision/action: owner-recipe expectation <which> disagrees with parsing rule <n>: <evidence>`, end your final report
  with that same line, and stop. On a later run where the gate passes, delete that marker line before ticking the box.
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_recipe_draft_roundtrip.py tests/test_sourdough_seed.py tests/test_sample_recipes_seed.py -q` passes. - COMPLETE (2026-12-14): 11 passed; full suite 928 passed, 5 expected skips; every owner-recipe expectation matched the parser as implemented (no gate marker needed); parser untouched
  - Files written: `backend/tests/test_recipe_draft_roundtrip.py` (new). The sample round trip checks the `UNPARSED_INGREDIENT` paths as a set equality: exactly the qty-less fixture lines (Steak and Potatoes' rosemary, salt, pepper) are flagged.
  - Step review fixes (all minor): `zip(..., strict=True)`; a `_leading_text` helper asserts a step starts with a text segment instead of indexing a dump; docstrings and `dict[str, Any]` hints on the helpers.

### 6. Catalog matching in the route (DD-2), spec examples filled in
Fill `ingredientId` on an exact unique match and give the route a session. (`match_ingredients` below is superseded by Merge-gate overturn 7.)

**To-do:**
- [x] **Red:** in `backend/tests/test_recipe_draft.py` add, using the `session` + `client` fixtures: seed `Ingredient(name="flour", qualifiers=["whole wheat"])`,
  `Ingredient(name=" Water ", qualifiers=None)`, two `Ingredient(name="salt", qualifiers=["kosher"])` rows and `Ingredient(name="stray comment")`; post
  `SOURDOUGH_CANONICAL_TEXT.replace("7g yeast, active dry\n", "7g yeast, active dry\nstray comment\n", 1)` (an unparseable line under Ingredients);
  assert line 0 `ingredientId` is the flour id, line 2 (`water`, qualifiers `[]`) gets the `Water` id (case-insensitive and trimmed on both sides, `None` ≡ `[]`),
  line 3 (`salt`, two matches) is `None`, line 1 (`flour, all-purpose`, no match) is `None`; line 5 (`stray comment`, `parsed: False`, its `name` equal to the seeded
  Ingredient's) has `ingredientId` `None` (an unparsed line never gets an id).
  Also a direct unit test of `match_ingredients` with qualifiers in a different order and case (qualifiers `["Whole Wheat", "Organic"]` on the line vs stored `["organic", "whole wheat"]`) → matched.
- [x] **Green:** add `match_ingredients(draft: RecipeDraftResponse, session: Session) -> None` to `services/recipe_draft.py`: for each `parsed`
  line, `session.exec(select(Ingredient).where(func.lower(func.trim(Ingredient.name)) == line.name.strip().lower())).all()`, then filter in Python on
  `{q.strip().lower() for q in (row.qualifiers or [])} == {q.strip().lower() for q in line.qualifiers}` (CLAUDE.md: match qualifiers in Python,
  never `IS NULL`); exactly one row → `line.ingredientId = row.id`. Cache lookups by lowercased name within one call. Imports,
  merged into the module's three groups (stdlib, third-party, project, each alphabetized): `from sqlalchemy import func` and
  `from sqlmodel import Session, select` after `from pydantic import …`; `from models.ingredient import Ingredient` (the submodule
  path, as `services/canonical_recipe.py` does) between `from enums import …` and `from models.recipe_instruction_segments import …`.
- [x] In `backend/routers/recipes.py`, change `draft_recipe` to
  `def draft_recipe(*, session: Session = Depends(get_session), request: RecipeDraftRequest) -> RecipeDraftResponse:` (keyword-only
  session first, the router's convention, R2-DD-10) →
  `draft = parse_recipe_draft(request.rawText); match_ingredients(draft, session); return draft`; import `match_ingredients`. Keep the route above
  `POST /recipe` and its registration-order comment; update the docstring ("deterministic parser + catalog match; read-only DB access, no writes").
- [x] Fill the spec's worked examples (`docs/recipe-format.md` §8): generate the sourdough and Chicken Marsala draft JSON with
  `cd backend && .venv/bin/python -c "import json; from services.recipe_draft import parse_recipe_draft; from services.sourdough_fixture import SOURDOUGH_CANONICAL_TEXT; print(json.dumps(parse_recipe_draft(SOURDOUGH_CANONICAL_TEXT).model_dump(), indent=2, ensure_ascii=False))"`
  (and the same with `tests.recipe_ingest_samples.CHICKEN_MARSALA_TEXT`), paste them in place of the `<!-- filled in Step 6 -->` marker, and
  overwrite every §8 per-recipe table written in Step 2 (all three owner recipes) from the actual parser output, so no hand-derived row remains. Note that `ingredientId` is shown as `null`
  (no catalog in the example).
- [x] Verify: `cd backend && .venv/bin/pytest tests/test_recipe_draft.py tests/test_recipes_router.py -q` passes, and, from the repo root,
  `test -f docs/recipe-format.md && ! grep -q "filled in Step 6" docs/recipe-format.md` exits 0. - COMPLETE (2026-12-14): 141 passed (the two files); marker check exits 0; full suite 932 passed, 5 expected skips
  - Files written: `backend/services/recipe_draft.py` (`match_ingredients`, `_qualifier_set`, `_TRIM_CHARS`), `backend/routers/recipes.py` (`draft_recipe` takes the session, parses then matches), `backend/tests/test_recipe_draft.py` (route matching test + three `match_ingredients` unit tests; Red confirmed as an ImportError before Green), `docs/recipe-format.md` §8 (both JSON blocks and all three owner-recipe tables generated from `parse_recipe_draft` output, every ingredient line and step listed; intro sentence updated).
  - Step review fixes (all minor): stored non-string qualifier elements are skipped instead of raising (JSON column enforces nothing); the SQL name trim uses SQLite's two-argument `trim(name, ' \t\r\n\f\v')` so it strips the same ASCII whitespace as Python `.strip()` (Unicode whitespace such as NBSP is still only stripped on the Python side, accepted); a 122-char test line wrapped.

### 7. Frontend mirror type
Add the TS contract so F24 builds against it.

**To-do:**
- [x] Create `frontend/types/RecipeDraftTypes.ts` (2-space indent like `MealPlanTypes.ts`, `export interface` / `export type`, header comment
  `// Wire mirror of backend \`RecipeDraftResponse\` (backend/services/recipe_draft.py); spec: docs/recipe-format.md`). Import
  `IngredientLineUnit` and `TextSegment` from `@/types/MealPlanTypes` (`IngredientLineUnit` is `typeof ingredientLineUnitOptions[number]`,
  the line-unit vocabulary). Declare:
  `export interface DraftMeasure { qty: number | null; qtyMax: number | null; unit: IngredientLineUnit | null; unitRaw: string | null }`
  `export interface DraftIngredientLine { raw: string; parsed: boolean; qty: number | null; qtyMax: number | null; qtyText: string | null; unit: IngredientLineUnit | null; unitRaw: string | null; alt: DraftMeasure | null; name: string; qualifiers: string[]; modifiers: string | null; ingredientId: number | null; groupIndex: number; groupTitle: string | null }`
  `export type DraftRefSegment = { t: "ref"; ingredientIndex: number; qty: number | null; unit: IngredientLineUnit | null };`
  `export type DraftSegment = TextSegment | DraftRefSegment;`
  `export interface DraftInstruction { order: number; content: DraftSegment[]; groupIndex: number; groupTitle: string | null }`
  `export interface DraftYield { qty: number | null; qtyMax: number | null; unit: string | null; raw: string }`
  `export interface DraftTimes { prepMin: number | null; cookMin: number | null; activeMin: number | null; totalMin: number | null; raw: string | null }`
  `export type DraftSourceKind = "text" | "url" | "video" | "image";`
  `export interface DraftSource { kind: DraftSourceKind; url: string | null; label: string | null }`
  `export type DraftWarningCode = "UNPARSED_INGREDIENT" | "AMBIGUOUS_UNIT" | "PRE_HEADER_TEXT" | "UNKNOWN_SECTION" | "WARNINGS_TRUNCATED";`
  `export interface DraftWarning { code: DraftWarningCode; message: string; path: string | null }`
  `export interface RecipeDraft { title: string | null; notes: string | null; recipeKindId: number | null; recipeYield: DraftYield | null; times: DraftTimes | null; sources: DraftSource[]; recipeIngredients: DraftIngredientLine[]; instructions: DraftInstruction[]; warnings: DraftWarning[] }`
  `export interface RecipeDraftRequest { rawText: string }`.
  Nullable fields are `T | null`, not optional, because the backend always serializes every key (`model_dump` includes `None`). - COMPLETE (2026-12-14)
- [x] Create `frontend/types/__tests__/RecipeDraftTypes.test.ts` (header `// @vitest-environment node`, import `describe/it/expect` from
  `vitest`): a `const sourdough = { … } satisfies RecipeDraft` literal copied from the Step 6 sourdough JSON (first three ingredient lines, since
  instruction 0 refs index 2, and the first instruction are enough, plus empty `sources`/`warnings`), and tests that every ref's `ingredientIndex` is `< recipeIngredients.length` and
  that the `DraftWarningCode` list, held as a `const codes = [...] as const satisfies readonly DraftWarningCode[]`, has the 5 codes (now 11 after the merge-gate overturns, 2026-12-14) (mirrors
  `test_warning_codes`). - COMPLETE (2026-12-14)
- [x] In the same test file, check every interface's keys against the pinned backend schema (R1-DD-12): import the Step 3 snapshot
  with a relative JSON import, `import schema from '../../../backend/tests/snapshots/recipe_draft_schema.json';` (the
  `frontend/__tests__/viteConfig.test.ts` import of `../../package.json` is the precedent; `shared/tsconfig.app.json`'s
  `moduleResolution: "bundler"` resolves it with no tsconfig change). For each of `DraftMeasure`, `DraftIngredientLine`,
  `DraftRefSegment`, `DraftInstruction`, `DraftYield`, `DraftTimes`, `DraftSource`, `DraftWarning`, `RecipeDraft` and
  `RecipeDraftRequest`, build one complete literal with `satisfies <Interface>` and assert `Object.keys(literal).sort()` equals
  `Object.keys(schema.response.$defs.<Name>.properties).sort()` (`schema.response.properties` for `RecipeDraft`,
  `schema.request.properties` for `RecipeDraftRequest`). A key typo on
  either side then fails typecheck (`satisfies`) or this test. Check the closed vocabularies against the snapshot too
  (R2-DD-15): `[...codes].sort()` equals `[...schema.response.$defs.draftWarningCodeEnum.enum].sort()`, and
  `const kinds = ["text", "url", "video", "image"] as const satisfies readonly DraftSourceKind[]`, sorted, equals
  `[...schema.response.$defs.DraftSource.properties.kind.enum].sort()`. - COMPLETE (2026-12-14)
- [x] Verify, from the repo root: `npm run typecheck && npx vitest run frontend/types/__tests__/RecipeDraftTypes.test.ts && npm run lint` all pass. - COMPLETE (2026-12-14): typecheck 0 errors, 4/4 tests, lint clean; full vitest 54 files / 807 tests passed
  - Files written: `frontend/types/RecipeDraftTypes.ts`, `frontend/types/__tests__/RecipeDraftTypes.test.ts`.
  - Step review fixes (all minor): test file re-indented to 4 spaces like the other frontend tests; added a `TextSegment` key check against `$defs.TextSegment` and a line-unit vocabulary check (`ingredientLineUnitOptions` vs the snapshot's mass/volume/count enums); a comment records the known limit that only key names, not types or nullability, are mirrored. Kept the plan's five-codes test (mirrors `test_warning_codes`) although the snapshot vocabulary check also covers it.

### 8. Docs and pointers
**To-do:**
- [x] `CLAUDE.md`, *Backend architecture* → **Layout** bullet: after "recipe-draft parsing", add "(the draft format is specified in `docs/recipe-format.md`)".
  In the **Recipe structure** bullet, add one sentence: "`POST /recipe/draft` returns the F23 draft (camelCase, refs by `ingredientIndex`), which F24 maps onto this POST body."
  In *Frontend architecture* → **Types and units**, after the `MealPlanTypes.ts` sentence, add: "The recipe-draft wire mirror is
  `frontend/types/RecipeDraftTypes.ts`; it changes in the same PR as the backend draft models (`docs/recipe-format.md`, *Changing the contract*)."
- [x] `docs/recipe-format.md` and the module docstring agree on every rule number they cite. Verify, from the repo root, that each of the three files cites the spec (prints nothing):
  `for f in CLAUDE.md backend/services/recipe_draft.py frontend/types/RecipeDraftTypes.ts; do grep -q "docs/recipe-format.md" "$f" 2>/dev/null || echo "missing in $f"; done`.
  - ✅ COMPLETE (2026-12-14): check prints nothing; the spec lacked tags for module rules 10 (caps) and 11 (never drop), so `[11]` was added to the §4 heading and `[10]` to its **Caps** paragraph.

### 9. Verify all tests pass
Run the full suites to confirm nothing is broken.

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all tests pass (5 expected skips in `tests/test_deferred_features.py`).
  - ✅ COMPLETE (2026-12-14): `932 passed, 5 skipped`; all 5 skips are the deferred DailyNote contracts in `tests/test_deferred_features.py`.
- [x] Run `npm run test` from the repo root and confirm all Vitest tests pass.
  - ✅ COMPLETE (2026-12-14): `Test Files 54 passed (54)`, `Tests 807 passed (807)`.
- [x] Run `npm run typecheck` and `npm run lint` from the repo root at zero errors.
  - ✅ COMPLETE (2026-12-14): typecheck exit 0, no errors; lint exit 0, 0 errors and 0 warnings.
- [x] Confirm no schema change: `git diff main --stat -- ':/backend/models' ':/backend/scripts' ':/backend/app.py'` prints nothing (root-anchored pathspecs, so it works from any directory of this checkout or a worktree).
  - ✅ COMPLETE (2026-12-14): prints nothing (rc=0).
- [x] Investigate and fix any failures before marking the plan finished.
  - ✅ COMPLETE (2026-12-14): no failures to fix.

## Fold-back intakes (for `/run-feature` Phase C)
The owner asked for 1 and 2 at F23's fold-back (DD-3, DD-11); 3 comes from plan review (R2-DD-8); 4 from the owner during Step 1 (R-impl-1). Run `/new-feature` for each
in the fold-back session:
1. **Optional recipe columns for draft-only fields:** `recipeYield`, `times`, `sources` (several per recipe), ingredient/instruction
   groups, `qtyMax`/`qtyText`, and possibly the alt measure, through a reviewed table-rebuild script (invariant 2). Until then F24 folds
   them into `notes` (DD-3). The exact list is settled from the spec's *candidate columns* section.
2. **Recipe-panel unit toggle while cooking:** with the recipe panel open, the user can switch a line's unit (density-backed, F31). The
   change applies to that recipeIngredient line and every instruction ref to it across the recipe; one unit stays authoritative in storage.
   It also converts the partial amounts that refs carry (a ref's own `qty`/`unit`, rule 9, R1-DD-5), so a line and all its refs
   always show the same unit.
3. **Duplicate React key when a step refs one line twice:** `InstructionsListItem` keys each ref's `IngredientUnitConverter` by
   `resolvedRi.id` only, so a saved step with two refs to one line (a partial usage plus another mention, or a written range's
   two ends, rule 9) gives duplicate keys; key by segment index. The bug predates F23 and sits outside its files, so F24 (which
   first saves such drafts) picks it up.
4. Strip tracking query parameters (e.g. YouTube `si=`, `utm_*`) from source URLs at ingest, and have review ask the user to confirm the stripped link still opens the intended recipe or video. urls4irl has prior art for URL normalization. Owner: backlog it if it's a significant extension (2026-12-14).
5. **F24 review must reconcile every flagged amount (a requirement on F24, not a new feature: add it to F24's contract at fold-back
   instead of running `/new-feature`):** F24's review lists every warning (including `REF_UNIT_MISMATCH`, `REF_AMOUNT_RESTATED`
   and `SUSPECT_SIZE_WORD`) and every partial-amount ref, has the user reconcile each to one unit and affirm each step amount,
   and blocks saving until all are affirmed (owner, 2026-12-14; see *Merge-gate overturns (2026-12-14)*). For a line with an `alt`
   (`ALT_MEASURE`), review prompts the user to pick which amount and unit (primary or alt) is stored as authoritative; DD-11's
   mass-first default only pre-selects it. Other units are shown by converting through the ingredient's density (F31); if the
   ingredient has no stored density, the amount not chosen is dropped on save. This replaces DD-3's folding of the alt into
   `notes` (the other draft-only fields still fold per DD-3). Review also shows every `UNMATCHED_INGREDIENT` line with a
   search-as-you-type Ingredient picker or a create-new option (name and qualifiers in catalog form), and saving is blocked
   until each line is resolved to an `ingredient_id` (owner, 2026-12-14, dd-261214-098).
6. Unit words are pluralized for every quantity except 1 on ingest and display (owner, 2026-12-14); stored units stay singular enum values.
7. **Prep-word extraction (new feature, ledger `dd-261214-097`):** leading prep words stay in names (`freshly ground pepper`,
   `chopped fresh parsley`) and comma-part prep lands in qualifiers (`butterflied`, `pounded to 1/4-inch thickness`). This needs a
   prep vocabulary that moves them to modifiers, per DD-10. Backlog it with `/new-feature` at fold-back.

## Appendix A: owner recipes (verbatim, DD-13)

Each recipe is the owner's note: the title line, a blank line, then the note body exactly as pasted on 2026-12-14. Trailing spaces
matter (`Chicken Marsala `, `Notes `). The owner gave each title outside the pasted note body; the fixture joins them as title line, blank line, body.

### A.1 `CHICKEN_MARSALA_TEXT`
~~~text
Chicken Marsala 

Notes
-If you need couple of batches of chicken, sear, deglaze, save sauce, wipe clean, then next batch
-Needs more sauce 

Ingredients
1 lb chicken 
6 tbsp flour
2 tsp salt 
To taste black pepper, freshly-ground

8 oz mushrooms
1 tbsp margarine
1x shallot
2x garlic cloves, minced 

1 cup marsala wine 
2 cup chicken broth
2x fresh thyme sprigs
1 tbsp margarine

Instructions
170F oven, aluminum foil lined sheet pan, rack set on top. 

Whisk 6 tbsp flour, 2 tsp salt, few turns of pepper. Dredge chicken. 

Millard 1 lb chicken, both sides. Keep warm in oven. 

Millard 8 oz mushrooms. Set aside. 

Melt 1 tbsp margarine. Add shallot and garlic, sauté til fragrant. Deglaze with 1 cup marsala wine and 2 cups chicken broth. Add thyme

Reduce by half. Remove from heat. Pad with margarine.
~~~

### A.2 `QUICHE_TEXT`
~~~text
Roasted Butternut Squash & Spinach Quiche (a la Natasha) 

https://www.kingarthurbaking.com/recipes/classic-single-pie-crust-recipe
https://www.kingarthurbaking.com/recipes/roasted-butternut-squash-spinach-quiche-recipe

Notes
20 min caramelization 
Double crust next time 

Ingredients
Crust
1 1/2 cups (180g) flour, AP, King Arthur Unbleached 
1/2 teaspoon salt, kosher 
4 tablespoons (46g) vegetable shortening
5 tablespoons (71g) butter, unsalted, cold
3 to 5 tablespoons (43g to 71g) water, ice-cold 

Filling
1 medium-large (227g) onion, yellow, diced 
2 tablespoons (25g) olive oil, divided
1 tablespoon (14g) balsamic vinegar
1 1/2 cups (213g) butternut squash, diced
1 cup (227g) milk, whole
5 large eggs
1 tablespoon fresh rosemary, chopped
1/2 teaspoon fresh thyme
1/2 teaspoon table salt
1/2 teaspoon black pepper
1 cup (113g) cheddar, grated, Garlic & Herb, Cabot 
1 cup (28g) spinach, baby, chopped

Instructions
Whisk 180g flour with 0.5 tsp salt
Work in 46g shortening 
Distribute 71g butter, cold 
Fold with 43g to 71g ice water
Refrigerate 1" thick disk for minimum 30 min

Preheat oven to 375°F

Blind bake crust 10 min.
Roast 213g cubed butternut squash with salt, pepper, olive oil 
Caramelize 227g onions. Add 14g balsamic vinegar towards end. 
Whisk 227g milk, 5 eggs, rosemary, thyme. Fold salt, pepper, 113g cheddar, spinach, onions and squash. 
Fill crust. Bake for 45 min
~~~

### A.3 `CINNAMON_ROLLS_TEXT`
~~~text
Cinnamon rolls 

Notes 
375F, 25 min bake
Overnight proof
1-1.5 hr prebake
Def proof in separate containers, not worth the trouble of futzing to separate 
Roll tightly! May be ok not to roll it out so large and thin, better to have some thickness so it doesn't easily tear through layers. If dough is thicker, maybe you can pull it towards you as you roll to get tight, without risk of tearing. Maybe you can roll it wider than tall, so you can get many, smaller rolls 
Use less oil than you think on rolling pin and surface. Dough isn't too sticky after first proof 

Pumpkin spice version
https://youtu.be/QsMNoGvPAJ4
Mis en place 

Ingredients 
Mis en place 70g butter, cubed; let rise to room temperature

Mis en place in big glass bowl 
-450g AP flour 
-50g sugar 
-7g yeast
-2 tsp salt 

-2 eggs, beaten in smaller glsss bowl
-165mL buttermilk, in measuring glass

Instructions
Make Tangzhong. Cook 150mL(g) water with 30g AP flour until mixture reaches 175F. Constantly whisk to prevent burning and even distribution of heat. 

Add Tangzhong directly to stand mixer bowl. Drizzle in 165mL buttermilk and mix with whisk attachment until smooth. Add all measured mis en place. Knead for 2 mins. Add additional flour 1 tbsp at a time as needed until dough barely clears sides of bowl. (needed 6 tbsp additional, not sure why this shouldn't just be added upfront?) 
 
Add 70g butter, 1 cube at a time. Allow to mix fully before next

Knead on medium speed for 6 min. Dough will be quite hydrated, but not sticky. 

Proof 1-2 hrs til doubled. 

Oil working surface, hands, and rolling pin. Roll to 12 x 20 in, 20 in facing you. Spread/melt 60g butter evenly by hand

Sieve sugar mix onto dough. 

Roll tightly, pinch seam. Seam down. Cut off ends, then divide log into 12 even rolls, cleaning knife with wet hand towel between cuts 

Place rolls into a 9x13 sprayed with non-stick, lined parchment paper

Cover tightly with well oiled plastic wrap, fridge overnight

Preheat 375F. Sit out for 1-1.5hr ahead of bake 

25 min, rotate halfway
~~~

## Status
finished: true
