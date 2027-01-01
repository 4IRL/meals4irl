# Recipe draft format (F23)

The one standardized recipe **draft** that every ingestion source produces and recipe review (F24) consumes.
This document is the spec; the code implements it.

## 1. Purpose

Every recipe source adapter (pasted text, a URL, a video, an image) returns the same draft shape, and F24's review
screen turns a draft into a saved recipe. The deterministic text parser and the later LLM adapters (F25–F28) all emit
this shape, so review is written once.

- **Implementation:** `backend/services/recipe_draft.py` (the Pydantic models, `parse_recipe_draft(raw_text, catalog=None)`, `CatalogEntry`, `load_catalog`).
- **Extractor seam:** `backend/services/ingest/` (`extract_draft(kind, content, catalog)`; one adapter per source kind, registered in `ADAPTERS`). The parser above is the `text` adapter; the `url` adapter reads a web page (§7).
- **Review and save:** `frontend/lib/recipeDraft.ts` (state, open items, the §6 mapping) behind `frontend/components/MealPlanner/ImportRecipe/`.
- **Endpoint:** `POST /recipe/draft` (`backend/routers/recipes.py`): body `RecipeDraftRequest`, response `RecipeDraftResponse`.
  It loads the `Ingredient` catalog read-only (`load_catalog`: one select of id, name, qualifiers) and runs the
  deterministic parser with it, which identifies each line (§3, *Catalog identification*). It never writes the database.
  `POST /recipe/draft/url` (body `RecipeUrlDraftRequest`) returns the same draft from a recipe page's address (§7).
- **Frontend mirror:** `frontend/types/RecipeDraftTypes.ts`.

Every key in the request and response is camelCase. A few `POST /recipe` keys are snake_case; F24 maps them (§6).

## 2. Field reference

### Request: `RecipeDraftRequest`

| Key | Type | Required / default | Rule |
|---|---|---|---|
| `rawText` | `str` | required; at most 50 000 characters | The recipe text. A body without `rawText` (the old `raw_text` key included) is a 422; over the cap is a 422. |

### Request: `RecipeUrlDraftRequest` (`POST /recipe/draft/url`)

| Key | Type | Required / default | Rule |
|---|---|---|---|
| `url` | `str` | required | The page's address. One that gives no recipe is a 422 whose `detail` is a message for the user (§7). |

### Response: `RecipeDraftResponse`

The backend always serializes every key, `null` included.

| Key | Type | Required / default | Normalization rule | Persisted today? |
|---|---|---|---|---|
| `title` | `str \| None` | optional, `None` | First non-URL pre-header line, stripped, verbatim (§3 *Title*) | yes: `Recipe.title` |
| `notes` | `str \| None` | optional, `None` | Notes lines verbatim, joined with `\n`; extra pre-header lines prepended (§3 *Notes*) | yes: `Recipe.notes` |
| `recipeKindId` | `int \| None` | optional, `None` | Never set by the deterministic parser; chosen in review | yes: `Recipe.recipe_kind_id` |
| `recipeYield` | `DraftYield \| None` | optional, `None` | Never set by the deterministic parser (F25's LLM parser fills it) | draft-only |
| `times` | `DraftTimes \| None` | optional, `None` | Never set by the deterministic parser (F25's LLM parser fills it) | draft-only |
| `sources` | `list[DraftSource]` | optional, `[]` | Every URL found, first-seen order, de-duplicated (§3 *Sources*) | draft-only |
| `recipeIngredients` | `list[DraftIngredientLine]` | optional, `[]` | One per ingredient line, parsed or not (§3) | yes: `RecipeIngredientLink` + `Ingredient` |
| `instructions` | `list[DraftInstruction]` | optional, `[]` | One per step, with ref recovery (§3 *Refs*) | yes: `RecipeInstruction` |
| `warnings` | `list[DraftWarning]` | optional, `[]` | Capped at 50 plus one terminal warning (§4) | transient |

### Nested models

All are plain `pydantic.BaseModel` classes in `backend/services/recipe_draft.py`.

**`DraftIngredientLine`**

| Key | Type | Required / default | Normalization rule | Persisted today? |
|---|---|---|---|---|
| `raw` | `str` | required | The original line, stripped (bullet kept) | draft-only |
| `parsed` | `bool` | optional, `True` | `False` when the line grammar fails (§4) | draft-only |
| `qty` | `float \| None` | optional, `None` | Primary quantity; the low end of a range | yes: `RecipeIngredientLink.qty` |
| `qtyMax` | `float \| None` | optional, `None` | High end of a range, as written; `None` without a range | draft-only |
| `qtyText` | `str \| None` | optional, `None` | `to taste` or `as needed`, lowercased | draft-only |
| `unit` | `IngredientLineUnit \| None` | optional, `None` | Normalized through `_UNIT_ALIASES`; `ea` for a bare count | yes: `RecipeIngredientLink.unit` |
| `unitRaw` | `str \| None` | optional, `None` | The unit token as written; `None` for a bare count | draft-only |
| `alt` | `DraftMeasure \| None` | optional, `None` | The second measure (§3 *Two measures*) | draft-only |
| `extraAmount` | `str \| None` | optional, `None` | Another amount written in the line, as written (§3 *Two measures*) | draft-only |
| `name` | `str` | required | First comma part (or the cleaned line when unparsed); with a catalog, the identified catalog name (§3 *Catalog identification*) | yes: `Ingredient.name` |
| `qualifiers` | `list[str]` | optional, `[]` | Identity comma parts (§3 *Qualifiers vs modifiers*); with a catalog, the size word, then the name's leftover words, then these | yes: `Ingredient.qualifiers` |
| `modifiers` | `str \| None` | optional, `None` | Per-line prep: before the name, comma parts, then any `;` tail (§3 *Qualifiers vs modifiers*) | yes: `RecipeIngredientLink.modifiers` |
| `ingredientId` | `int \| None` | optional, `None` | Exact unique catalog match (§3 *Catalog identification*) | yes: `RecipeIngredientLink.ingredient_id` |
| `offer` | `DraftOffer \| None` | optional, `None` | The row the line fits once words are set aside; only with `ingredientId` `None` (§3 *Catalog identification*) | once confirmed (§6) |
| `groupIndex` | `int` | optional, `0` | Block index in the Ingredients section (§3 *Groups*) | draft-only |
| `groupTitle` | `str \| None` | optional, `None` | The block's heading, trailing `:` removed | draft-only |

**`DraftOffer`** (a match for the user to confirm)

| Key | Type | Required / default | Normalization rule | Persisted today? |
|---|---|---|---|---|
| `ingredientId` | `int` | required | The offered row | yes, once confirmed |
| `name` | `str` | required | The row's name | no |
| `qualifiers` | `list[str]` | optional, `[]` | The row's qualifiers | no |
| `modifiers` | `str \| None` | optional, `None` | The line's `modifiers` with this row: the words set aside, then any `;` tail | yes, once confirmed |
| `setAside` | `list[str]` | optional, `[]` | The words set aside, as written; empty when the row has them all as qualifiers | no |

**`DraftMeasure`** (the `alt` measure)

| Key | Type | Required / default | Normalization rule | Persisted today? |
|---|---|---|---|---|
| `qty` | `float \| None` | optional, `None` | As `DraftIngredientLine.qty` | draft-only |
| `qtyMax` | `float \| None` | optional, `None` | As `DraftIngredientLine.qtyMax` | draft-only |
| `unit` | `IngredientLineUnit \| None` | optional, `None` | As `DraftIngredientLine.unit` | draft-only |
| `unitRaw` | `str \| None` | optional, `None` | As `DraftIngredientLine.unitRaw` | draft-only |

**`DraftInstruction`**

| Key | Type | Required / default | Normalization rule | Persisted today? |
|---|---|---|---|---|
| `order` | `int` | required | Counts steps from 0 | yes: `RecipeInstruction.order` |
| `content` | `list[DraftSegment]` | required | Text and ref segments, no empty text segment | yes: `RecipeInstruction.content` |
| `groupIndex` | `int` | optional, `0` | Block index in the Instructions section | draft-only |
| `groupTitle` | `str \| None` | optional, `None` | The block's heading, trailing `:` removed | draft-only |

**`DraftSegment`** is `TextSegment | DraftRefSegment`, discriminated by `t`. `TextSegment { t: "text", v: str }` is reused
from `backend/models/recipe_instruction_segments.py`.

**`DraftRefSegment`**

| Key | Type | Required / default | Normalization rule | Persisted today? |
|---|---|---|---|---|
| `t` | `Literal["ref"]` | optional, `"ref"` | Discriminator | yes |
| `ingredientIndex` | `int` | required | Position in `recipeIngredients` | yes, as `ri_id` after save |
| `qty` | `float \| None` | optional, `None` | `None` when the step wrote the line's primary measure as a single quantity; otherwise the amount the step wrote (a matching range: two refs, each with its own `qty`; §3 *Instructions and refs*) | yes: the ref's `qty` |
| `unit` | `IngredientLineUnit \| None` | optional, `None` | As `qty`; the written unit, normalized | yes: the ref's `unit` |

**`DraftYield`**

| Key | Type | Required / default | Normalization rule | Persisted today? |
|---|---|---|---|---|
| `qty` | `float \| None` | optional, `None` | Yield amount | draft-only |
| `qtyMax` | `float \| None` | optional, `None` | High end of a yield range | draft-only |
| `unit` | `str \| None` | optional, `None` | Free text (`loaves`, `servings`), not a measure unit | draft-only |
| `raw` | `str` | required | The yield text as found | draft-only |

**`DraftTimes`** (minutes)

| Key | Type | Required / default | Normalization rule | Persisted today? |
|---|---|---|---|---|
| `prepMin` | `int \| None` | optional, `None` | Prep time | draft-only |
| `cookMin` | `int \| None` | optional, `None` | Cook time | draft-only |
| `activeMin` | `int \| None` | optional, `None` | Hands-on time | draft-only |
| `totalMin` | `int \| None` | optional, `None` | Total time | draft-only |
| `raw` | `str \| None` | optional, `None` | The time text as found | draft-only |

**`DraftSource`**

| Key | Type | Required / default | Normalization rule | Persisted today? |
|---|---|---|---|---|
| `kind` | `"text" \| "url" \| "video" \| "image"` | required | `video` for a video host, else `url` (§3 *Sources*) | draft-only |
| `url` | `str \| None` | optional, `None` | The URL token, trailing punctuation and tracking parameters stripped (§3 *Sources*) | draft-only |
| `label` | `str \| None` | optional, `None` | Not set by the deterministic parser | draft-only |
| `originalUrl` | `str \| None` | optional, `None` | The URL as written, when tracking parameters were stripped from `url`; else `None` | transient |

**`DraftWarning`**

| Key | Type | Required / default | Normalization rule | Persisted today? |
|---|---|---|---|---|
| `code` | `draftWarningCodeEnum` | required | One of the codes in §4 | transient |
| `message` | `str` | required | Human-readable; reflected input capped at 200 characters plus `…` | transient |
| `path` | `str \| None` | optional, `None` | JSON-pointer-like: `"recipeIngredients[3]"`, `"notes"`, or `None` | transient |

**Unit typing.** `DraftIngredientLine.unit`, `DraftMeasure.unit` and `DraftRefSegment.unit` are `IngredientLineUnit`
(`backend/enums.py`: the union of `massUnitsEnum`, `volumeUnitsEnum` and `countUnitsEnum`). Input outside that vocabulary
(`"cups"`, `"x"`) is rejected, and JSON carries the enum value (`"g"`, `"fl oz"`, `"ea"`). `DraftYield.unit` stays free text.

## 3. Normalization rules

These are the deterministic parser's rules; the numbers in brackets are the rule numbers in the plan and the module docstring.

### Lines and sections [1, 2]

`rawText` is split on `\n` and every line is right-stripped (trailing spaces, `\r`), so CRLF text parses like LF text.
A line whose `strip().rstrip(":").strip()` equals `Notes`, `Ingredients` or `Instructions` (any case) switches the
section; no other line does. A repeated header continues its section: the new lines are appended after the earlier ones,
and blank-line grouping restarts at the header, so the first lines after it start a new block. Empty or whitespace-only
`rawText` is accepted and gives the empty draft (`title`/`notes` `null`, every list `[]`, no warnings).

### Title and pre-header lines [3]

Lines before the first section header (the whole text when there is none):
- A line that is exactly one URL (§3 *Sources*) becomes a source; trailing `.,;:!?)` after the URL is formatting.
- The first other non-blank line is the **title**, stripped and verbatim.
- Any further non-blank pre-header lines are prepended to `notes` with one `PRE_HEADER_TEXT` warning (`path: "notes"`).
  They are notes lines, so the notes rules below apply to them in full: their URLs are added to `sources`, and a lone
  capitalized word adds `UNKNOWN_SECTION`.

### Notes [4]

The non-blank lines are kept verbatim and joined with `\n` (inner blank lines collapsed, leading and trailing ones
dropped). A notes line that is a lone capitalized word (`^[A-Z][a-zA-Z]+$`, e.g. `Equipment`) stays in notes and adds an
`UNKNOWN_SECTION` warning. Every URL in a notes line is also added to `sources`; the notes text is unchanged.

### Sources [5]

A URL token is a match of `https?://[^\s<>"]+` with trailing `.,;:!?)` stripped. `kind` is `video` when the URL's host
is `youtube.com`, `youtu.be`, `instagram.com` or `tiktok.com`, or a subdomain of one (`www.youtube.com` is a video,
`notyoutube.com` is not); otherwise `url`. A host that cannot be read (`https://[abc`) gives `url`. `label` is `None`.
Sources keep first-seen order and are de-duplicated by URL.

**Tracking parameters.** The extractor seam, not the parser, then takes tracking parameters off every source URL, so each
adapter's URLs are covered (`backend/services/ingest/source_urls.py`). Names are compared decoded and in any case: on
every site the `utm_` family and `fbclid gclid gclsrc dclid gbraid wbraid msclkid twclid ttclid yclid mc_cid mc_eid
_hsenc _hsmi`; on YouTube also `si pp feature`; on Instagram also `igsh igshid`. Every other parameter stays, in order
and spelled as written, and so does the fragment. A URL that had one keeps its written form in `originalUrl`; the notes
text is unchanged. URLs that become equal are one source. No URL is ever opened by the app.

### Groups [6]

In the Ingredients and Instructions sections, content lines are grouped by blank lines into blocks. A **group heading**
is the first line of a block, with at least one more line or step after it in that block, that is header-shaped (a lone
capitalized word), or ends with `:`, or (Ingredients only) fails the line grammar, has no comma and the next line in its
block parses. A heading names its block (`groupTitle`, trailing `:` removed) and is not itself a line or step. Any other
line, including a header-shaped line alone in its block (`Salt`, `Serve`) or one in the middle of a block, is an
ordinary line or step.

`groupIndex` counts blocks from 0, counting only blocks that hold at least one line or step. **Collapse rule:** if every
block of a section holds exactly one line or step and none has a title, all of them get `groupIndex: 0` (the blank lines
were just spacing).

A stored ingredient line with no quantity and no qualifiers that is first in its block re-reads as a group title when
the heading rule makes it one (header-shaped, or its next line parses). Such canonical text does not round-trip, and
review shows the line as the group's title.

### Quantities [7]

After a leading bullet (`-`, `•`, `*`) is removed, a line starts with a quantity:
- an integer (`2`), a decimal (`0.5`), a fraction `a/b` (`1/2`), a mixed number `a b/c` (`1 1/2`), or a unicode
  vulgar fraction (`½ ⅓ ⅔ ¼ ¾ ⅛`) alone or after an integer (`1½`);
- or a **range** of two of these joined by `-`, `–` or ` to ` (`3 to 5`, `2–3`). The unit may also follow both ends
  (`43g to 71g`) when both normalize to the same unit. `qty` is the first-written number and `qtyMax` the second, in
  written order even when the first is larger (`5-3 cups` → `qty` 5, `qtyMax` 3).
- **`qtyText`:** a leading or trailing `to taste` / `as needed` (any case) sets `qtyText` (lowercased) and is removed; the
  line counts as parsed without a quantity.

A line with neither a quantity nor `qtyText` is unparseable (§4). So is a zero denominator or a quantity that is not a
finite number (numbers are read with `float()`, never `int()`, so a long digit run reads as `inf`): the parser never
raises on any input.

### Units [7, 8]

The unit token follows the quantity, glued or spaced, and is matched case-insensitively through `_UNIT_ALIASES`;
`unitRaw` keeps the token as written and a trailing `.` is allowed (`tbsp.`). A unit is a whole token: it ends at whitespace, `(`, `)`, a
`.` followed by whitespace, or the end of the line, so `)` closes an alt such as `(180g)` and a one-letter
alias never matches a word prefix (`2 cloves garlic` is a count of `cloves garlic`, not 2 cups). A quantity with no unit
token is a plain count: `unit` `ea`, `unitRaw` `None`.

| Written (any case) | Unit |
|---|---|
| `g`, `gram`, `grams`, `gr` | `g` |
| `kg`, `kilogram`, `kilograms` | `kg` |
| `lb`, `lbs`, `lbm`, `pound`, `pounds` | `lbm` |
| `oz`, `ounce`, `ounces` | `ozm`, with an `AMBIGUOUS_UNIT` warning |
| `ozm` | `ozm` (no warning: an explicit weight) |
| `fl oz`, `fl. oz`, `fluid ounce`, `fluid ounces` | `fl oz` |
| `ml`, `milliliter(s)`, `millilitre(s)` | `mL` |
| `l`, `liter(s)`, `litre(s)` | `L` |
| `cc`, `cm3`, `cm³` | `cm³` |
| `cup`, `cups`, `c` | `cup` |
| `tbsp`, `tbs`, `tbl`, `tablespoon(s)` | `tbsp` |
| `tsp`, `teaspoon(s)` | `tsp` |
| `qt`, `quart(s)` | `qt` |
| `pt`, `pint(s)` | `pt` |
| `gal`, `gallon(s)` | `gal` |
| `x`, `ea`, `each` | `ea` |

- Two-word units (`fl oz`) are tried before one-word ones. Every `backend/enums.py` value is itself an alias, so the
  canonical renderer's own output (`1lbm chicken`, `8ozm mushrooms`, `2cups milk`) re-parses.
- **Bare `oz`** (not preceded by `fl`/`fl.`/`fluid`) is read as weight `ozm` and flagged `AMBIGUOUS_UNIT`, in the primary
  or the `alt` measure; `fl oz` is always fluid.
- **`ea` is stored, `x` is shown:** a count is stored as `ea`; the frontend displays it as `x` (`frontend/lib/format.ts`).
- `_UNIT_ALIASES` is the free-text parsing table and is private to `recipe_draft.py`; stored-unit aliasing stays
  `unit_conversion.UNIT_ALIASES` / `normalize_unit`.

### Size words [7]

An optional `small`, `medium`, `large`, `medium-large`, `extra-large` or `jumbo` after the measure (before or after the
alt parenthesis) becomes the first qualifier. Size words match longest first (`medium-large` before `medium`) and as a
whole token (ending at whitespace, `(` or the end of the line) (`5 large eggs` → name `eggs`, qualifiers `["large"]`).

There are never "ish" qualifiers (owner rule): a size word glued to more letters is not a size word, so it stays in the
`name` exactly as parsed and nothing is split off into `qualifiers`. Such a parsed line adds a `SUSPECT_SIZE_WORD` warning
for review: its name's first word (the leading run of letters and hyphens), lowercased, is not itself a size word, and with
its hyphens removed it starts with `small`, `medium`, `large`, `jumbo`, `mediumlarge` or `extralarge`. `1 largeish onion` →
`qty` 1, `unit` `ea`, `name` `largeish onion`, `qualifiers` `[]` and `SUSPECT_SIZE_WORD`; so do `smallish`, `extralarge`,
`mediumsized` and `Large-ish`.

### Two measures [7]

A parenthesis right after the measure (or the size word) holding a quantity or range plus a unit, e.g. `(180g)` or
`(43g to 71g)`, is a second measure. When exactly one of the two measures is a mass, the **mass measure is primary**
(`qty`/`qtyMax`/`unit`/`unitRaw`) and the other is kept as `alt`; otherwise the first-written stays primary.
`1 1/2 cups (180g) flour` → `qty` 180, `unit` `g`, `alt` `{qty 1.5, unit cup}`.

An amount in parentheses restates the base amount, so every parsed line with an `alt` adds an `ALT_MEASURE` warning
(path `recipeIngredients[i]`): `Line gives two amounts ('<primary as written>' and '<alt as written>'); choose which is
stored.` Each amount is the measure's text as written on the line (quantity or range plus unit token, trimmed), after the
mass-first swap: `1 1/2 cups (180g) flour` → `('180g' and '1 1/2 cups')`. Review picks which one is stored (§6); the
mass-first rule only pre-selects that choice.

An amount further on in the line (`plus 2 tablespoons`, `or 2 C milk`, `about a pound`, `2 sticks`, `(14 oz)`) is kept as written
in `extraAmount` and adds an `ALT_MEASURE` warning of its own, whether the line matches or not: `Line has a second amount
('<amount>') in: '<raw>'; check the amount that is stored.` Nothing is added up. Temperatures (`90F`, `32 C`; a bare `C` counts
from 30 up, so `2 C` are two cups), percentages, lengths and times are not amounts.

### Qualifiers vs modifiers [7]

Prep is what this recipe does to the food; it is stored on the recipe line. Identity is what the food is bought or kept as;
it is stored on the catalog `Ingredient` and is the same in every recipe. The word lists and rules are in
`backend/services/prep_words.py`, and `backend/tests/prep_word_samples.py` holds some 450 lines with the right answer.

The rest of the line is split once on `;`; the tail is a modifier part. In the head:

1. **Prep before the name** moves to the modifiers: `finely chopped onion`, `freshly ground pepper`, `peeled and diced
   potatoes`, `90F water`. The run may cross a comma (`peeled, cubed butternut squash`). An adverb (`finely`) or `and` counts
   only with a prep word after it, and `ground` only with an adverb before it (`ground beef` is bought so). When nothing would
   be left to name the food (`1 cup chopped`), the text stays the name.
2. **What is left is split on `,`:** the first part is the `name`. Each later part is a **modifier** when it holds a prep
   word, a temperature (`90F`, `200°C`, `room temperature`) or a second amount, or starts with a word such as `for`, `into`,
   `cut`, `or` or `preferably`; otherwise a **qualifier**.

**Words that are often part of a name** (`hot`, `cold`, `cooked`, `baked`, `toasted`, `crushed` and the like, `_OFTEN_NAMES`) leave the front of
a name only for an `Ingredient` the catalog has: `hot water` is offered as `water`, while `hot sauce` stays `hot sauce`. The word
lists know nothing about foods: a match they lead to is an offer the user confirms (*Catalog identification*), never a match.

`modifiers` keeps the prep in written order: what stood before the name, the modifier parts, joined with `, `, then
`; <tail>`; `None` when empty. No word is dropped: each stays in the name, a qualifier or the modifiers.
`70g butter, cubed; let rise to room temperature` → modifiers `cubed; let rise to room temperature`.

**Brands are not qualifiers**, but the deterministic parser cannot tell a brand from an identity word, so a brand stays
in `qualifiers` and blocks the exact catalog match, leaving the line unmatched for review. The quiche's
`flour, AP, King Arthur Unbleached` gives qualifiers `["AP", "King Arthur Unbleached"]`, and
`cheddar, grated, Garlic & Herb, Cabot` gives `["Garlic & Herb", "Cabot"]` (modifiers `grated`). LLM adapters (F25+) put
recognized brands in `modifiers`. Size words (`large`, `medium-large`) also stay in `qualifiers` and
block the exact match, but the plain food is offered with the size set aside.

### Instructions and refs [9]

Each non-blank, non-heading Instructions line is one step (stripped, one leading bullet or `1.` / `1)` number removed);
`order` counts from 0. A step's `content` is built by **ref recovery**: an ingredient mention in the step text becomes a
`DraftRefSegment` pointing at its line by `ingredientIndex`, and the text around it becomes text segments.

- **Candidates:** parsed lines that have a `qty`. A **mention** is a written quantity, a unit token that is an alias of
  one of the line's measure units (primary or `alt`; an `ea` line also matches a bare count or `x`), whitespace, and the
  line's `name`, optionally followed by `, q1, q2` (its qualifiers, as the canonical renderer prints them), or a **name
  suffix** of it (see `REF_NAME_PARTIAL` below).
- **Written quantities** use the same grammar as ingredient lines, and are compared as numbers: `0.5`, `1/2` and `½` are
  equal. A mention never starts inside a decimal, fraction or mixed number (`Add 0.5 tsp salt` is one mention at `0.5`). A zero
  denominator or non-finite number is not a quantity: that step text stays text.
- **Which amount the ref carries:**
  - the step wrote the line's primary measure → `qty`/`unit` are `None`;
  - the step wrote the line's `alt` measure → the alt's `qty` and `unit`;
  - any other single amount is a **partial usage**: the written `qty` and normalized `unit`. The cinnamon rolls' step
    `Cook 150mL(g) water with 30g AP flour` refs the `450g AP flour` line with `qty` 30, `unit` `g`.
  - A written **range** equal to one of the line's range measures (the primary included) becomes **two refs**, one per
    end, each with its own `qty` and the range's unit; the separator stays text. Quiche line
    `3 to 5 tablespoons (43g to 71g) water, ice-cold`, step `Add 3 to 5 tablespoons water` →
    `[text "Add ", ref{qty 3, unit tbsp}, text " to ", ref{qty 5, unit tbsp}]`. The canonical renderer writes each ref
    as `<qty><unit> <name>`, so that step renders back as `Add 3tbsp water to 5tbsp water` (the name twice), which
    re-parses to the same two refs. A single quantity never equals a range measure, and any other range stays text.
- **`REF_AMOUNT_RESTATED`:** when a single-amount ref to the line's primary or `alt` measure spells that amount differently
  from the line, the ref is kept the same and a `REF_AMOUNT_RESTATED` warning (path `instructions[i]`) asks review to
  confirm it. The line's side is the measure the step matched (primary or `alt`) as written on the line, which for the
  primary is the parenthesis when DD-11 made a mass alt primary. *Spelled differently* means either:
  1. the **quantity spelling** differs: the characters the quantity grammar reads (`1/2`, `0.5`, `½`, `1 1/2`), compared
     exactly after a mixed number's inner run of spaces or tabs becomes one space, so `0.5` ≠ `1/2` ≠ `½`; or
  2. the **unit token's base word** differs. Each side's `unitRaw` is lowercased and one trailing `.` removed; then one
     trailing `s` is dropped when what remains is itself a `_UNIT_ALIASES` key for the same unit (`cups` → `cup`,
     `teaspoons` → `teaspoon`, `lbs` → `lb`, `ounces` → `ounce`, `grams` → `gram`; `tbs` stays `tbs` because `tb` is
     no alias). Two tokens match when both are absent (a bare count) or both have the same base word (both already
     normalize through `_UNIT_ALIASES` to the same unit, or the mention would not have matched). So singular and plural
     are the same spelling (`cups` = `cup`, owner 2026-12-14), and so are case and a trailing `.` (`TSP.` = `tsp`), but an
     abbreviation is not (`teaspoon` ≠ `tsp`, `cups` ≠ `c`), nor is `x` against no token.

  Spacing between the quantity and the unit is not spelling (`180 g` = `180g`). The quiche step
  `Whisk 180g flour with 0.5 tsp salt` against lines `1 1/2 cups (180g) flour, …` and `1/2 teaspoon salt, kosher` gives
  one `REF_AMOUNT_RESTATED` (the salt ref) and none for the flour (`180g` both times); Chicken Marsala's `2 cups chicken
  broth` against `2 cup chicken broth` gives none. A step writing `1.5 cups flour` against the alt `1 1/2 cups` warns.
  Partial-amount refs and range refs carry their own `qty`/`unit`, so review already sees the step's amount; they never
  add `REF_AMOUNT_RESTATED`.
- **Scan and ties:** the step is scanned left to right, case-insensitively; at each position the longest textual match
  decides, and if no line accepts it the span stays text (no shorter retry; see `REF_UNIT_MISMATCH` below). Case-insensitive
  matching also accepts Unicode lookalikes (`ſ` for `s`, `ı` for `i`); a span whose lowercase is no candidate's name or
  name suffix (`1 cup ſalt` for a `1 cup salt` line) stays text with no warning, as a lookalike unit token is no unit. Only candidate lines' names count toward the
  match: with lines `1 cup chicken` and `chicken broth, to taste`, step `Add 1 cup chicken broth` gives
  `[text "Add ", ref 0, text " broth"]`. A range that equals none of the line's range measures stays text and the scan
  resumes after the whole range, so its high end is never read alone (`Add 1-2 tsp salt` for a `1 tsp salt` line is one
  text segment). When several lines accept the same span, a
  line whose measure the step wrote exactly beats a partial usage; then the lowest-index line not yet referenced in the
  recipe wins (Chicken Marsala's two `1 tbsp margarine` lines), else the lowest-index line.
- Bare names (`Add shallot and garlic`), a unit that is not an alias of the line's units, and a name not written exactly
  as the line's (`227g onions` for `onion`, `43g to 71g ice water` for `water`) stay text.
- **`REF_UNIT_MISMATCH`:** when a mention names one or more candidate lines (by name, with or without the qualifier
  suffix) but none of them has a measure in the written unit, the span stays text and a `REF_UNIT_MISMATCH` warning (path
  `instructions[i]`) names the written mention and every line that name names. This covers (a) a unit that is not an alias
  of the line's units (line `5 tsp salt`, step `Add 2 tbsp salt`) and (b) a longest textual match that resolves to no
  line (R2-DD-3: lines `1 cup flour, bread` and `200g flour`, step `Add 200g flour, bread crumbs` names only line 0, so the
  `200g flour` line is never tried). A range in a named line's unit that equals none of its range measures, a bare name
  and a name not written as a line's add no warning. Review reconciles each mismatch to one unit (F24).
- **Name suffixes and `REF_NAME_PARTIAL`** (owner, 2026-12-14, dd-261214-096): a step often names a line by the
  trailing word(s) of its name (`0.25 tsp pepper` for `1/4 teaspoon freshly ground pepper`, `1/3 cup oil` for
  `1/3 cup olive oil`, `2.5 oz almonds` for `2.5 oz sliced almonds`). A line's **name suffixes** are its name's
  whole-word suffixes (words split on whitespace, rejoined with one space), the full name excluded, of at most four
  words: `freshly ground pepper` → `ground pepper`, `pepper`. Qualifiers are not part of a suffix. Like full names,
  suffixes count only after a written amount and only for candidate lines (lines with a `qty`); a bare suffix
  (`Add pepper`) is no mention. They are extra alternatives in the one prebuilt pattern, so matching costs no extra scan.
  - **Whole words, exactly as written:** a suffix starts after whitespace and ends at a word boundary, so `oil` never
    matches `boil` or `soil`; and as for full names there is no plural folding, so `pepper` never matches `peppers`.
  - **The longest textual match wins** (dd-261214-098), full names and suffixes alike; a full name beats a suffix only
    on equal text: a text that is any candidate's full name is never read as a suffix (`salt` for lines
    `1/2 teaspoon salt` and `1/2 teaspoon table salt` names line 0 only, with no warning). With lines `1 cup chicken`
    and `2 cups low-sodium chicken broth`, `Add 2 cups chicken broth` gives `[text "Add ", ref 1]` and
    `REF_NAME_PARTIAL` (the longer suffix `chicken broth`), not a ref to the chicken line.
  - **A suffix naming exactly one line** resolves like a full name (the same unit, exact, partial, range and tie rules):
    the ref is the one a full-name match would make, and a `REF_NAME_PARTIAL` warning (path `instructions[i]`) asks
    review to confirm it: `Step names '<written name>' for recipeIngredients[k] '<raw line>'; confirm it.`
    `REF_AMOUNT_RESTATED` still applies on its own, so `0.25 tsp pepper` against `1/4 teaspoon freshly ground pepper`
    gives both. If the line has no measure in the written unit, the span stays text with `REF_UNIT_MISMATCH` only.
  - **A suffix naming more than one line** (`pepper` for `… freshly ground pepper` and `… cayenne pepper`) makes no
    ref: the span stays text and `REF_NAME_PARTIAL` lists the lines, with the `REF_UNIT_MISMATCH` list cap: `Step names
    '<written name>', which could be recipeIngredients[a] '<raw>', recipeIngredients[b] '<raw>'; kept as text.`
- Converting units consistently across a line and every ref to it is the recipe panel's job (`useRecipeUnits.ts`), for display only.

### Catalog identification [12]

The parser never guesses an ingredient's name (owner, 2026-12-14, dd-261214-098). `parse_recipe_draft(raw_text,
catalog=None)` takes the catalog as an immutable sequence of `CatalogEntry(id, name, qualifiers, malformed)`; the route
builds it with `load_catalog(session)` (one read-only select of `Ingredient` id, name and qualifiers), so the parser stays
pure and never touches the database. A stored `qualifiers` of `None` (JSON `null`) is the empty set; any other value that
is not a list of strings (a string, an object, a number, a list with a non-string element such as `["a", 5]`) marks the
entry **malformed**: its name still counts, but it never gives a line an `ingredientId` or an offer (step 4). A row with no id or
a non-string name is skipped; the schema guarantees both. With `catalog=None` nothing is identified: names stay as parsed, `ingredientId` stays `null`
and no `UNMATCHED_INGREDIENT` is added (the §8 examples and the canonical round trip run this way). An empty catalog
(`()`) identifies nothing, so every parsed line warns.

With a catalog, each parsed line (with a quantity or only `qtyText`; an unparsed line is untouched) is identified:
1. **As written.** The name is the first comma part, prep included; a later part is a modifier only when it holds a plain cut
   (`diced`, `melted`, `_CUTS`) or starts with a word such as `for`, and is a qualifier otherwise. A cut beside a bracket or
   a full stop (`tomatoes, (drained)`) does not count. A catalog name is trimmed of
   all whitespace, split into words and compared case-insensitively. The longest catalog name whose words equal the first
   words of the line's name counts, whole words only (`olive oil` beats `olive` for `olive oil`; `broth` does not match
   `brothy`). Nothing later in the line is searched.
2. **A match:** each leftover word of the name becomes its own qualifier. Qualifiers keep written order: the size word, then
   the leftover words, then the comma-part qualifiers. `2 cups broth chicken low-sodium` and `2 cups broth, chicken,
   low-sodium` both give `name` `broth`, `qualifiers` `["chicken", "low-sodium"]`. `ingredientId` is set, and `name` becomes the
   catalog's spelling (trimmed; with several rows of one name, the first row's), when exactly one row of that name has the
   same qualifier set (case-insensitive, trimmed, order-free; `None` ≡ `[]`), no row of that name is malformed and no part
   says the food is cooked. A row that also has cuts of the line as qualifiers comes first (`almonds, sliced` →
   `almonds [sliced]`, else `almonds`). Qualifiers are compared in Python, never in SQL (a stored `None` is the JSON string
   `"null"`, which `IS NULL` misses). **Only this sets `ingredientId`, and the user is not asked.**
3. **An offer.** Otherwise the line is read again with everything set aside that may be prep: before the name, in the comma
   parts, and right after the name (`onion finely chopped`, `butter plus 2 tbsp`); so are a size word and `fresh` before the
   name (`3 large eggs, beaten` offers `eggs`). A catalog name may start among the words
   before the name, so the row written most like the line comes first (`diced tomatoes`, then `tomatoes`). A row fits when it
   has every qualifier left, and nothing besides but prep of the line; the one with the most of it is offered (`pitted olives` →
   `olives [pitted]`), and two alike are not. The row goes in `offer` with the words set aside, and `ingredientId` stays `null`:
   the line is unmatched until the user confirms it. `cooked rice` offers `rice`, with `cooked` set aside.
4. **Without a match, `UNMATCHED_INGREDIENT`** (path `recipeIngredients[i]`). When the catalog has the name, `name` and
   `qualifiers` take the form of step 2, with prep before the name already in the modifiers; else `name` stays as parsed.
   - there is an offer: `'<raw>' is not written as your Ingredient '<name, q1, q2>'; pick that one or another, or create one.`
   - no catalog name is a prefix: `No Ingredient named '<name>' in the catalog for: '<raw>'; pick or create one.`
   - the name is known but no row has the qualifier set: `Ingredient '<name>' is in the catalog but not with qualifiers
     [<q1, q2>] for: '<raw>'; pick or create one.`
   - several rows have the name and the qualifier set: `Ingredient '<name>' with qualifiers [<q1, q2>] matches <n>
     catalog rows for: '<raw>'; pick one.`
   - a row of that name is malformed (checked first, since it could be the row the line means, and nothing is offered; the
     first such row's id): `Ingredient '<name>' has unreadable qualifiers in the catalog (id <id>) for: '<raw>'; fix the
     Ingredient or pick another.`

Ref recovery (rule 9) matches the line's name **as written**, before identification and with the prep before it
(`freshly ground pepper`, not `pepper`): the written name, its qualifier
suffix and its name suffixes. The catalog-form text (`broth` for `2 cups broth chicken low-sodium`) is not an extra
candidate, so `Add 2 cups broth` stays text there.

### Not set by the deterministic parser [13]

`recipeKindId`, `recipeYield` and `times`. Notes stay verbatim; servings and times are not extracted (F25's LLM parser
fills them).

## 4. Never drop [11]

Content that cannot be normalized is kept and flagged, never dropped. Every non-blank input line other than a section
header ends up in `title`, `notes`, `sources`, a group title, an ingredient line (parsed or not), or a step. Section
headers are consumed by design, and the trailing `.,;:!?)` after the URL on a URL-only pre-header line counts as
formatting.

| Leftover | Where it goes |
|---|---|
| Text before the first header, after the title | Prepended to `notes` (`PRE_HEADER_TEXT`) |
| A lone capitalized word in Notes (an unknown section name) | Stays in `notes` (`UNKNOWN_SECTION`) |
| A URL-only pre-header line | `sources` only (not `notes`) |
| A URL inside a notes line or a prepended pre-header line | Added to `sources` (the notes text keeps it) |
| An ingredient line the grammar cannot read | `DraftIngredientLine{raw: <line>, parsed: false, name: <cleaned line>}` (`UNPARSED_INGREDIENT`) |
| A heading line | The group's `groupTitle` |
| Step text that is not a mention | Text segments |
| A mention whose unit no line it names accepts | Text segments (`REF_UNIT_MISMATCH`) |

**Warning codes**

| `code` | When it fires | `path` |
|---|---|---|
| `UNPARSED_INGREDIENT` | An ingredient line has no quantity and no `qtyText`, has nothing left for `name`, or has an unreadable quantity; message `Could not parse ingredient line: '<cleaned line, truncated>'` | `"recipeIngredients[i]"` |
| `AMBIGUOUS_UNIT` | A primary or `alt` unit is a bare `oz`/`ounce`/`ounces`, read as weight `ozm` | `"recipeIngredients[i]"` |
| `ALT_MEASURE` (a second amount) | A parsed line has an `extraAmount` (§3 *Two measures*); message `Line has a second amount ('<amount>') in: '<raw>'; check the amount that is stored.` | `"recipeIngredients[i]"` |
| `PRE_HEADER_TEXT` | Non-URL text after the title and before the first header (once per draft) | `"notes"` |
| `UNKNOWN_SECTION` | A Notes line (or prepended pre-header line) is a lone capitalized word | `"notes"` |
| `REF_UNIT_MISMATCH` | A step mention names candidate lines but none has a measure in the written unit (incl. a longest match that resolves to no line); the span stays text. Message `No line accepts the unit of '<mention>'; it names recipeIngredients[k] '<raw>', …. Kept as text.` | `"instructions[i]"` |
| `REF_AMOUNT_RESTATED` | A single-amount ref to a line's primary or `alt` measure whose step amount is spelled differently from the line (quantity spelling, or unit base word with singular and plural equal; §3 *Instructions and refs*); message `Step amount '<amount>' restates recipeIngredients[k] '<raw>' written differently; confirm it.` | `"instructions[i]"` |
| `SUSPECT_SIZE_WORD` | A parsed line's name starts with a size word glued to more letters (§3 *Size words*); message `Size word glued to more letters kept in the name: '<raw>'` | `"recipeIngredients[i]"` |
| `UNMATCHED_INGREDIENT` | With a catalog, a parsed line has no unique catalog match: no catalog name is a prefix of its name, the name is known but not with its qualifier set, several rows match, or a row of that name has unreadable qualifiers (§3 *Catalog identification*, five message forms) | `"recipeIngredients[i]"` |
| `REF_NAME_PARTIAL` | A step mention names a line by a name suffix (§3 *Instructions and refs*). One line: the ref is made and the message is `Step names '<written name>' for recipeIngredients[k] '<raw>'; confirm it.` Several lines: the span stays text and the message is `Step names '<written name>', which could be recipeIngredients[a] '<raw>', …; kept as text.` | `"instructions[i]"` |
| `ALT_MEASURE` | A parsed line has an `alt` (an amount in parentheses restating the base amount; §3 *Two measures*); message `Line gives two amounts ('<primary as written>' and '<alt as written>'); choose which is stored.` | `"recipeIngredients[i]"` |
| `SEVERAL_RECIPES` | A web page holds more than one recipe and one was read (§7); message `This page holds N recipes and only one was read. Not read: <names>.` with at most five names | `None` |
| `PAGE_PARTLY_READ` | A web page's recipe holds text the draft has no place for, named in the message (at most five), or a block of recipe data on the page is broken (§7) | `None` |
| `WARNINGS_TRUNCATED` | The 50-warning cap was reached; appended once, last | `None` |

**Caps [10].** The request is at most 50 000 characters. Reflected input in every warning `message` (any code) is capped at 200
characters, with `…` appended. At most 50 warnings are kept, then one terminal `WARNINGS_TRUNCATED`: past the cap, warnings are
dropped; `parsed: false` still marks unparsed lines, but an `oz` line's AMBIGUOUS_UNIT, and any of the review warnings
(`REF_UNIT_MISMATCH`, `REF_AMOUNT_RESTATED`, `REF_NAME_PARTIAL`, `SUSPECT_SIZE_WORD`, `ALT_MEASURE`,
`UNMATCHED_INGREDIENT`), may be lost. A line's own warnings
come in the order `UNPARSED_INGREDIENT` or `AMBIGUOUS_UNIT`, `ALT_MEASURE`, `SUSPECT_SIZE_WORD`, `UNMATCHED_INGREDIENT`. A step's warnings follow its mentions left to right; one mention
gives `REF_NAME_PARTIAL` before `REF_AMOUNT_RESTATED`. In `REF_UNIT_MISMATCH` and `REF_NAME_PARTIAL` the list of named
lines is capped as one reflected string. Warnings follow parse order: pre-header and notes, then ingredient lines (in
line order), then steps (in step order). `SEVERAL_RECIPES` and `PAGE_PARTLY_READ` come before them all and are not counted in the cap.

## 5. Draft-only fields and candidate columns

These draft fields have no column yet. Each is a candidate column (or table) for a later reviewed table-rebuild script
(invariant 2: schema changes to an existing table only through such a script). Column names below are illustrative;
the exact list and names are settled by the optional-recipe-columns feature taken in at F23's fold-back.

| Draft field | Candidate column or table |
|---|---|
| `recipeYield` | `Recipe` columns (`yieldQty`, `yieldQtyMax`, `yieldUnit`, `yieldRaw`) |
| `times` | `Recipe` columns (`prepMin`, `cookMin`, `activeMin`, `totalMin`) |
| `sources` | a `recipesource` table (several sources per recipe: `recipe_id`, `kind`, `url`, `label`, `order`) |
| `groupIndex` / `groupTitle` (ingredient lines) | `RecipeIngredientLink` columns, or a recipe-group table |
| `groupIndex` / `groupTitle` (steps) | `RecipeInstruction` columns, or the same recipe-group table |
| `qtyMax` | `RecipeIngredientLink.qtyMax` |
| `qtyText` | `RecipeIngredientLink.qtyText` |
| `alt` | none: review picks one authoritative measure (§6), owner 2026-12-14 |
| `raw`, `unitRaw`, `parsed`, `extraAmount`, `offer` | none planned: review-time aids, not recipe data |

**Until the columns exist (F24 rule, DD-3):** review shows these fields read-only, and saving folds the recipe-data ones
(`recipeYield`, `times`, `sources`, the groups, `qtyMax`, `qtyText`) into the recipe's `notes` text, so nothing the source said is lost.
The `alt` is not folded: the authoritative-measure rule in §6 replaces DD-3 for the alt only (owner, 2026-12-14).

## 6. Saving a draft (F24 mapping)

F24 maps a reviewed draft onto the `POST /recipe` body (`RecipeCreateWithNested`):

| Draft | `POST /recipe` body |
|---|---|
| `title` | `title` (required and unique: a duplicate is a 409, which F24 resolves) |
| `recipeKindId` | `recipe_kind_id` (required, chosen in review) |
| `notes` | `notes` (plus the folded draft-only fields, §5) |
| `recipeIngredients[i]` | `recipeIngredients[i] = {ingredient_id: ingredientId (matched, or created in review), order: i, qty, unit, modifiers}` |
| `recipeIngredients[i].qualifiers` | the matched or created `Ingredient`'s `qualifiers`, never the line |
| `instructions[j]` | `instructions[j] = {order, content}` |
| `DraftRefSegment.ingredientIndex` | `RefSegmentCreate.ingredient_index` |
| `DraftRefSegment.qty` / `unit` | `RefSegmentCreate.qty` / `unit` |

- **Unparsed lines** (`parsed: false`) must be fixed or removed in review before save.
- **Unmatched lines** (`UNMATCHED_INGREDIENT`, `ingredientId` `null`): review offers a search-as-you-type picker to link
  the line to an existing `Ingredient`, or creates a new one (name and qualifiers in catalog form); saving is blocked
  until every such line has an `ingredient_id`.
- **Offered matches (owner, 2026-12-31):** a line with an `offer` shows the row and the words set aside, and blocks saving until
  the user confirms it with one tap. It is then saved with the offer's `ingredientId` and `modifiers`. Turned down, the line is
  back as it is written and is settled as an unmatched one; the words set aside go to the prep note unless the ingredient
  taken instead has them.
- **A second amount** (`extraAmount`) is confirmed on its own, so the user sees it beside the amount that is stored.
- **Authoritative measure (owner, 2026-12-14):** for a line with an `alt` (`ALT_MEASURE`), review prompts the user to
  pick which amount and unit, the primary or the `alt`, is stored as the line's `qty`/`unit`. DD-11's mass-first primary
  only pre-selects the choice. Other units are shown by converting through the ingredient's density (F31); if the
  ingredient has no stored density, the amount not chosen is dropped on save (it is not folded into `notes`).
- **Flagged amounts:** review lists every warning and every partial-amount ref, has the user reconcile each to one unit
  and affirm each step amount, and blocks saving until all are affirmed (plan fold-back intake 5).
- **Shortened links:** each source with an `originalUrl` shows its short link, which the user opens, and blocks saving
  until the user confirms that it still reaches the recipe or video, or puts the original back. The link written in the
  notes follows that choice.
- **Removing a line** re-indexes every later `ingredientIndex`. A ref to the removed line itself becomes a text segment
  that writes the amount it stood for the way the canonical renderer would (the ref's own `qty`/`unit`, else the line's
  primary `qty`/`unit`, then the line's `name` and qualifiers, e.g. `30g AP flour`), so no step text is lost, and review
  warns the user, naming each step changed this way.
- **Brands:** a line left unmatched because a qualifier is a brand (`King Arthur Unbleached`, `Cabot`) is resolved in
  review, which lets the user remove a qualifier or move it to `modifiers` before save, so brands never create duplicate
  catalog `Ingredient` rows.

## 7. schema.org mapping

URL adapters read a page's schema.org `Recipe` (JSON-LD) into this draft (DD-1):

| schema.org `Recipe` | Draft |
|---|---|
| `name` | `title` |
| `description` | `notes`, line breaks kept |
| `recipeYield` | `recipeYield` (`raw` keeps the text; of several, `["4", "4 servings"]`, the longest and what it does not say) |
| `prepTime` / `cookTime` / `totalTime` (ISO 8601 durations) | `times.prepMin` / `cookMin` / `totalMin`; when one is not a duration, `times.raw` also says them all in words |
| `recipeIngredient[]` (strings) | `recipeIngredients[].raw`, then parsed by the line grammar (§3) |
| `recipeInstructions` (`HowToStep.text`, or `HowToSection.name` + its steps) | `instructions` (`groupTitle` = the section name) |
| `url` | not used: `sources[0]` (`kind: "url"`) is the address the page was read from, after redirects |
| `video.contentUrl` | `sources[{kind: "video"}]`, when it is an `http(s)` link |
| `author.name` | `sources[0].label`, several joined with `, ` |
| `recipeCategory`, `recipeCuisine`, `keywords`, `nutrition`, `image` | not mapped |

Mapped steps get the same ref recovery (§3 *Instructions and refs*) against the mapped ingredient lines, so a URL draft
links steps the way a pasted one does. Adapters call `draft_from_lines`
(`backend/services/recipe_draft.py`) for this: it takes the lines and steps they found and applies the line grammar,
catalog identification and ref recovery.

**The `url` adapter** (`backend/services/ingest/url.py`) reads pages that carry this data and no others. It fetches the
page (`page_fetch.py`: public addresses only, checked at every redirect, with limits on time and size), finds the recipe
and maps it (`json_ld.py`). A page without a recipe that has ingredients or steps, one that cannot be opened and one
over a limit give no draft but a message (`UnreadableSource`, a 422) that says to paste the text instead.
- **Text** loses its HTML tags and entities; `<br>` and the ends of paragraphs and list items become line breaks. A
  fraction sign the line grammar does not know is written out (`⅜` → `3/8`).
- **Steps:** a string is one step per line. A `HowToStep` is one step with its directions and tips; a `name` its text does
  not repeat goes in front (`Bake: Until golden.`). Steps outside a section are groups without a title.
- **Shapes:** any value may be a list, `{"@value": …}` or a reference (`{"@id": …}`) to a part elsewhere on the page. A
  part is read once: a second reference to it is named in `PAGE_PARTLY_READ`, not read again. An ingredient written as an object becomes one line, its amount and unit first. A named list is a group.
- **Never drop:** the words in `recipeIngredient` and `recipeInstructions` are counted against the words the draft used;
  a text with a word left over is named in `PAGE_PARTLY_READ`. Only what a part says about itself (`url`, `image`,
  `position` and the like, `_NOT_TEXT` in `json_ld.py`) is not counted.
- **Several recipes:** the first on the page with ingredients or steps, flagged `SEVERAL_RECIPES`. Of two with its name
  the fuller one is read, and the other counts only when its lines hold a word that one does not.
- **Limits:** a page holds at most 256 K characters of JSON-LD, checked before parsing, and a recipe at most 50 000
  characters in all, as pasted text does. The time limit of the fetch covers the reading too.

## 8. Worked examples

The per-recipe tables and the JSON below are the implemented parser's actual output (`parse_recipe_draft`), with every
ingredient line and every step listed. In the tables, a long step or text segment is cut with `…`, and a ref is written
`ref <ingredientIndex>`, with its own `qty`/`unit` only when it carries them. Every example is parsed with `catalog=None`:
nothing is identified (rule 12), so names are as parsed, `ingredientId` is `null` throughout and there is no
`UNMATCHED_INGREDIENT`. The route passes the live catalog, so its output for the same text differs by the catalog's
contents.

### (a) Sourdough canonical text

The canonical renderer's output for the seeded sourdough recipe (`SOURDOUGH_CANONICAL_TEXT`,
`backend/services/sourdough_fixture.py`):

~~~text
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
Add 7g yeast, active dry. Mix gently. Rest 30 min (bulk fermentation begins).
Stretch and fold at 30, 60, 90 min marks.
Final proof 2 hrs at room temp until 50% size increase.
Score and bake at 450°F for 50 min covered, 20 min uncovered. Rest 20 min.
~~~

It parses with no warnings: `title` `null`, `notes` the three notes lines, 5 ingredient lines, 6 steps; step 0 refs lines
0, 1 and 2 with `qty`/`unit` `null` (each written exactly as the line's primary measure, spelled as the line spells it, so
no `REF_AMOUNT_RESTATED`).

Draft JSON:

~~~json
{
  "title": null,
  "notes": "Yields 2x loaves\nFull process 7 hrs. 2 hr active time\n50 min bake each + 20 min rest",
  "recipeKindId": null,
  "recipeYield": null,
  "times": null,
  "sources": [],
  "recipeIngredients": [
    {
      "raw": "750g flour, whole wheat",
      "parsed": true,
      "qty": 750.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "g",
      "unitRaw": "g",
      "alt": null,
      "extraAmount": null,
      "name": "flour",
      "qualifiers": [
        "whole wheat"
      ],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "raw": "250g flour, all-purpose",
      "parsed": true,
      "qty": 250.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "g",
      "unitRaw": "g",
      "alt": null,
      "extraAmount": null,
      "name": "flour",
      "qualifiers": [
        "all-purpose"
      ],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "raw": "800g water",
      "parsed": true,
      "qty": 800.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "g",
      "unitRaw": "g",
      "alt": null,
      "extraAmount": null,
      "name": "water",
      "qualifiers": [],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "raw": "30g salt, kosher",
      "parsed": true,
      "qty": 30.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "g",
      "unitRaw": "g",
      "alt": null,
      "extraAmount": null,
      "name": "salt",
      "qualifiers": [
        "kosher"
      ],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "raw": "7g yeast, active dry",
      "parsed": true,
      "qty": 7.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "g",
      "unitRaw": "g",
      "alt": null,
      "extraAmount": null,
      "name": "yeast",
      "qualifiers": [
        "active dry"
      ],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 0,
      "groupTitle": null
    }
  ],
  "instructions": [
    {
      "order": 0,
      "content": [
        {
          "t": "text",
          "v": "Autolyse "
        },
        {
          "t": "ref",
          "ingredientIndex": 0,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": ", "
        },
        {
          "t": "ref",
          "ingredientIndex": 1,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": ", and "
        },
        {
          "t": "ref",
          "ingredientIndex": 2,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": ". Rest 20-30 min."
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "order": 1,
      "content": [
        {
          "t": "text",
          "v": "Mix in "
        },
        {
          "t": "ref",
          "ingredientIndex": 3,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": ". Rest 15 min."
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "order": 2,
      "content": [
        {
          "t": "text",
          "v": "Add "
        },
        {
          "t": "ref",
          "ingredientIndex": 4,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": ". Mix gently. Rest 30 min (bulk fermentation begins)."
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "order": 3,
      "content": [
        {
          "t": "text",
          "v": "Stretch and fold at 30, 60, 90 min marks."
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "order": 4,
      "content": [
        {
          "t": "text",
          "v": "Final proof 2 hrs at room temp until 50% size increase."
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "order": 5,
      "content": [
        {
          "t": "text",
          "v": "Score and bake at 450°F for 50 min covered, 20 min uncovered. Rest 20 min."
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    }
  ],
  "warnings": []
}
~~~

### (b) Owner recipes

The owner's real recipes, verbatim (typos and paste artifacts included), as committed in
`backend/tests/recipe_ingest_samples.py`.

#### Chicken Marsala (`CHICKEN_MARSALA_TEXT`)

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

| Input | Parses as |
|---|---|
| title line | `title` `"Chicken Marsala"` |
| Notes | `notes` `"-If you need couple of batches of chicken, sear, deglaze, save sauce, wipe clean, then next batch\n-Needs more sauce"` |
| URLs | `sources`: `[]` |
| `1 lb chicken` | line 0: `qty` 1, `unit` `lbm`, `unitRaw` `lb`, `name` `chicken`, group 0 |
| `6 tbsp flour` | line 1: `qty` 6, `unit` `tbsp`, `unitRaw` `tbsp`, `name` `flour`, group 0 |
| `2 tsp salt` | line 2: `qty` 2, `unit` `tsp`, `unitRaw` `tsp`, `name` `salt`, group 0 |
| `To taste black pepper, freshly-ground` | line 3: `qtyText` `to taste`, `name` `black pepper`, `modifiers` `freshly-ground`, group 0 |
| `8 oz mushrooms` | line 4: `qty` 8, `unit` `ozm`, `unitRaw` `oz`, `name` `mushrooms`, group 1 |
| `1 tbsp margarine` | line 5: `qty` 1, `unit` `tbsp`, `unitRaw` `tbsp`, `name` `margarine`, group 1 |
| `1x shallot` | line 6: `qty` 1, `unit` `ea`, `unitRaw` `x`, `name` `shallot`, group 1 |
| `2x garlic cloves, minced` | line 7: `qty` 2, `unit` `ea`, `unitRaw` `x`, `name` `garlic cloves`, `modifiers` `minced`, group 1 |
| `1 cup marsala wine` | line 8: `qty` 1, `unit` `cup`, `unitRaw` `cup`, `name` `marsala wine`, group 2 |
| `2 cup chicken broth` | line 9: `qty` 2, `unit` `cup`, `unitRaw` `cup`, `name` `chicken broth`, group 2 |
| `2x fresh thyme sprigs` | line 10: `qty` 2, `unit` `ea`, `unitRaw` `x`, `name` `fresh thyme sprigs`, group 2 |
| `1 tbsp margarine` | line 11: `qty` 1, `unit` `tbsp`, `unitRaw` `tbsp`, `name` `margarine`, group 2 |
| `170F oven, aluminum foil lined sheet pan, rack s …` | step 0, group 0: text `"170F oven, aluminum foil lined s …"` |
| `Whisk 6 tbsp flour, 2 tsp salt, few turns of pep …` | step 1, group 0: text `"Whisk "`, ref 1, text `", "`, ref 2, text `", few turns of pepper. Dredge ch …"` |
| `Millard 1 lb chicken, both sides. Keep warm in o …` | step 2, group 0: text `"Millard "`, ref 0, text `", both sides. Keep warm in oven."` |
| `Millard 8 oz mushrooms. Set aside.` | step 3, group 0: text `"Millard "`, ref 4, text `". Set aside."` |
| `Melt 1 tbsp margarine. Add shallot and garlic, s …` | step 4, group 0: text `"Melt "`, ref 5, text `". Add shallot and garlic, sauté …"`, ref 8, text `" and "`, ref 9, text `". Add thyme"` |
| `Reduce by half. Remove from heat. Pad with marga …` | step 5, group 0: text `"Reduce by half. Remove from heat …"` |

12 ingredient lines (12 parsed); 6 steps; warnings: `AMBIGUOUS_UNIT` at `recipeIngredients[4]` (step 4's `2 cups chicken
broth` against the `2 cup chicken broth` line differs only by plural, so it adds no `REF_AMOUNT_RESTATED`).

#### Roasted Butternut Squash & Spinach Quiche (`QUICHE_TEXT`)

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

| Input | Parses as |
|---|---|
| title line | `title` `"Roasted Butternut Squash & Spinach Quiche (a la Natasha)"` |
| Notes | `notes` `"20 min caramelization\nDouble crust next time"` |
| URLs | `sources`: url `https://www.kingarthurbaking.com/recipes/classic-single-pie-crust-recipe`, url `https://www.kingarthurbaking.com/recipes/roasted-butternut-squash-spinach-quiche-recipe` |
| `1 1/2 cups (180g) flour, AP, King Arthur Unbleached` | line 0: `qty` 180, `unit` `g`, `unitRaw` `g`, `alt` `{qty 1.5, unit cup, unitRaw cups}`, `name` `flour`, `qualifiers` `["AP", "King Arthur Unbleached"]`, group 0 (`Crust`) |
| `1/2 teaspoon salt, kosher` | line 1: `qty` 0.5, `unit` `tsp`, `unitRaw` `teaspoon`, `name` `salt`, `qualifiers` `["kosher"]`, group 0 (`Crust`) |
| `4 tablespoons (46g) vegetable shortening` | line 2: `qty` 46, `unit` `g`, `unitRaw` `g`, `alt` `{qty 4, unit tbsp, unitRaw tablespoons}`, `name` `vegetable shortening`, group 0 (`Crust`) |
| `5 tablespoons (71g) butter, unsalted, cold` | line 3: `qty` 71, `unit` `g`, `unitRaw` `g`, `alt` `{qty 5, unit tbsp, unitRaw tablespoons}`, `name` `butter`, `qualifiers` `["unsalted"]`, `modifiers` `cold`, group 0 (`Crust`) |
| `3 to 5 tablespoons (43g to 71g) water, ice-cold` | line 4: `qty` 43, `qtyMax` 71, `unit` `g`, `unitRaw` `g`, `alt` `{qty 3, qtyMax 5, unit tbsp, unitRaw tablespoons}`, `name` `water`, `modifiers` `ice-cold`, group 0 (`Crust`) |
| `1 medium-large (227g) onion, yellow, diced` | line 5: `qty` 227, `unit` `g`, `unitRaw` `g`, `alt` `{qty 1, unit ea}`, `name` `onion`, `qualifiers` `["medium-large", "yellow"]`, `modifiers` `diced`, group 1 (`Filling`) |
| `2 tablespoons (25g) olive oil, divided` | line 6: `qty` 25, `unit` `g`, `unitRaw` `g`, `alt` `{qty 2, unit tbsp, unitRaw tablespoons}`, `name` `olive oil`, `modifiers` `divided`, group 1 (`Filling`) |
| `1 tablespoon (14g) balsamic vinegar` | line 7: `qty` 14, `unit` `g`, `unitRaw` `g`, `alt` `{qty 1, unit tbsp, unitRaw tablespoon}`, `name` `balsamic vinegar`, group 1 (`Filling`) |
| `1 1/2 cups (213g) butternut squash, diced` | line 8: `qty` 213, `unit` `g`, `unitRaw` `g`, `alt` `{qty 1.5, unit cup, unitRaw cups}`, `name` `butternut squash`, `modifiers` `diced`, group 1 (`Filling`) |
| `1 cup (227g) milk, whole` | line 9: `qty` 227, `unit` `g`, `unitRaw` `g`, `alt` `{qty 1, unit cup, unitRaw cup}`, `name` `milk`, `qualifiers` `["whole"]`, group 1 (`Filling`) |
| `5 large eggs` | line 10: `qty` 5, `unit` `ea`, `name` `eggs`, `qualifiers` `["large"]`, group 1 (`Filling`) |
| `1 tablespoon fresh rosemary, chopped` | line 11: `qty` 1, `unit` `tbsp`, `unitRaw` `tablespoon`, `name` `fresh rosemary`, `modifiers` `chopped`, group 1 (`Filling`) |
| `1/2 teaspoon fresh thyme` | line 12: `qty` 0.5, `unit` `tsp`, `unitRaw` `teaspoon`, `name` `fresh thyme`, group 1 (`Filling`) |
| `1/2 teaspoon table salt` | line 13: `qty` 0.5, `unit` `tsp`, `unitRaw` `teaspoon`, `name` `table salt`, group 1 (`Filling`) |
| `1/2 teaspoon black pepper` | line 14: `qty` 0.5, `unit` `tsp`, `unitRaw` `teaspoon`, `name` `black pepper`, group 1 (`Filling`) |
| `1 cup (113g) cheddar, grated, Garlic & Herb, Cabot` | line 15: `qty` 113, `unit` `g`, `unitRaw` `g`, `alt` `{qty 1, unit cup, unitRaw cup}`, `name` `cheddar`, `qualifiers` `["Garlic & Herb", "Cabot"]`, `modifiers` `grated`, group 1 (`Filling`) |
| `1 cup (28g) spinach, baby, chopped` | line 16: `qty` 28, `unit` `g`, `unitRaw` `g`, `alt` `{qty 1, unit cup, unitRaw cup}`, `name` `spinach`, `qualifiers` `["baby"]`, `modifiers` `chopped`, group 1 (`Filling`) |
| `Whisk 180g flour with 0.5 tsp salt` | step 0, group 0: text `"Whisk "`, ref 0, text `" with "`, ref 1 |
| `Work in 46g shortening` | step 1, group 0: text `"Work in "`, ref 2 |
| `Distribute 71g butter, cold` | step 2, group 0: text `"Distribute "`, ref 3, text `", cold"` |
| `Fold with 43g to 71g ice water` | step 3, group 0: text `"Fold with 43g to 71g ice water"` |
| `Refrigerate 1" thick disk for minimum 30 min` | step 4, group 0: text `"Refrigerate 1\" thick disk for mi …"` |
| `Preheat oven to 375°F` | step 5, group 1: text `"Preheat oven to 375°F"` |
| `Blind bake crust 10 min.` | step 6, group 2: text `"Blind bake crust 10 min."` |
| `Roast 213g cubed butternut squash with salt, pep …` | step 7, group 2: text `"Roast 213g cubed butternut squas …"` |
| `Caramelize 227g onions. Add 14g balsamic vinegar …` | step 8, group 2: text `"Caramelize 227g onions. Add "`, ref 7, text `" towards end."` |
| `Whisk 227g milk, 5 eggs, rosemary, thyme. Fold s …` | step 9, group 2: text `"Whisk "`, ref 9, text `", "`, ref 10, text `", rosemary, thyme. Fold salt, pe …"`, ref 15, text `", spinach, onions and squash."` |
| `Fill crust. Bake for 45 min` | step 10, group 2: text `"Fill crust. Bake for 45 min"` |

17 ingredient lines (17 parsed); 11 steps; warnings: `ALT_MEASURE` at `recipeIngredients[i]` for each line with a parenthesis
(i = 0, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16; line 0's message is `Line gives two amounts ('180g' and '1 1/2 cups'); choose which is
stored.`, line 4's `('43g to 71g' and '3 to 5 tablespoons')`, line 5's `('227g' and '1')`), then `REF_AMOUNT_RESTATED` at
`instructions[0]` (the step writes `0.5 tsp salt` for the `1/2 teaspoon salt, kosher` line; `180g flour` is written as line 0
writes it, so it adds none), then `REF_NAME_PARTIAL` at `instructions[1]` (`46g shortening` names the `vegetable shortening`
line by a suffix of its name).

#### Cinnamon rolls (`CINNAMON_ROLLS_TEXT`)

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

| Input | Parses as |
|---|---|
| title line | `title` `"Cinnamon rolls"` |
| Notes | `notes`: 9 lines, verbatim (the URL line and `Mis en place` included) |
| URLs | `sources`: video `https://youtu.be/QsMNoGvPAJ4` |
| `Mis en place 70g butter, cubed; let rise to room temperature` | line 0: `parsed: false`, `name` `Mis en place 70g butter, cubed; let rise to room temperature`, group 0 |
| `-450g AP flour` | line 1: `qty` 450, `unit` `g`, `unitRaw` `g`, `name` `AP flour`, group 1 (`Mis en place in big glass bowl`) |
| `-50g sugar` | line 2: `qty` 50, `unit` `g`, `unitRaw` `g`, `name` `sugar`, group 1 (`Mis en place in big glass bowl`) |
| `-7g yeast` | line 3: `qty` 7, `unit` `g`, `unitRaw` `g`, `name` `yeast`, group 1 (`Mis en place in big glass bowl`) |
| `-2 tsp salt` | line 4: `qty` 2, `unit` `tsp`, `unitRaw` `tsp`, `name` `salt`, group 1 (`Mis en place in big glass bowl`) |
| `-2 eggs, beaten in smaller glsss bowl` | line 5: `qty` 2, `unit` `ea`, `name` `eggs`, `modifiers` `beaten in smaller glsss bowl`, group 2 |
| `-165mL buttermilk, in measuring glass` | line 6: `qty` 165, `unit` `mL`, `unitRaw` `mL`, `name` `buttermilk`, `modifiers` `in measuring glass`, group 2 |
| `Make Tangzhong. Cook 150mL(g) water with 30g AP …` | step 0, group 0: text `"Make Tangzhong. Cook 150mL(g) wa …"`, ref 1 (qty 30, unit g), text `" until mixture reaches 175F. Con …"` |
| `Add Tangzhong directly to stand mixer bowl. Driz …` | step 1, group 0: text `"Add Tangzhong directly to stand …"`, ref 6, text `" and mix with whisk attachment u …"` |
| `Add 70g butter, 1 cube at a time. Allow to mix f …` | step 2, group 0: text `"Add 70g butter, 1 cube at a time …"` |
| `Knead on medium speed for 6 min. Dough will be q …` | step 3, group 0: text `"Knead on medium speed for 6 min. …"` |
| `Proof 1-2 hrs til doubled.` | step 4, group 0: text `"Proof 1-2 hrs til doubled."` |
| `Oil working surface, hands, and rolling pin. Rol …` | step 5, group 0: text `"Oil working surface, hands, and …"` |
| `Sieve sugar mix onto dough.` | step 6, group 0: text `"Sieve sugar mix onto dough."` |
| `Roll tightly, pinch seam. Seam down. Cut off end …` | step 7, group 0: text `"Roll tightly, pinch seam. Seam d …"` |
| `Place rolls into a 9x13 sprayed with non-stick, …` | step 8, group 0: text `"Place rolls into a 9x13 sprayed …"` |
| `Cover tightly with well oiled plastic wrap, frid …` | step 9, group 0: text `"Cover tightly with well oiled pl …"` |
| `Preheat 375F. Sit out for 1-1.5hr ahead of bake` | step 10, group 0: text `"Preheat 375F. Sit out for 1-1.5h …"` |
| `25 min, rotate halfway` | step 11, group 0: text `"25 min, rotate halfway"` |

7 ingredient lines (6 parsed); 12 steps; warnings: `UNPARSED_INGREDIENT` at `recipeIngredients[0]`.

#### Lemon Chicken Almondine (`LEMON_CHICKEN_TEXT`)

Pasted by the owner in a live test (2026-12-14); it is the example for name suffixes (§3 *Instructions and refs*).

~~~text
Lemon Chicken Almondine

Prep: 20 minutes Marinate: 1 hour Cook: 20 minutes Serves: 6

Ingredients
6x chicken, breast, skinless, boneless, butterflied, pounded to 1/4-inch thickness
1/3 cup lemon juice
3 tablespoons Dijon mustard
2x garlic cloves, finely chopped
1/4 teaspoon freshly ground pepper
1/3 cup olive oil
2.5 oz sliced almonds
2 tablespoons margarine
1 cup chicken broth
1 teaspoon cornstarch
1 tablespoon water
2 tablespoons chopped fresh parsley
1/4 teaspoon cayenne pepper
6x lemon slices

Instructions
1. Place chicken in a large shallow baking dish. Combine 1/3 cup lemon juice, 3 tbsp Dijon mustard, 2x garlic cloves, and 0.25 tsp pepper in a small bowl. Beat in 1/3 cup oil. Pour over chicken. Marinate 1 hour at room temperature.

2. Preheat oven to 350°F. Place 2.5 oz almonds in a small baking pan. Bake until lightly browned, about 10 minutes.

3. Drain chicken, reserving marinade. In a large frying pan, melt margarine over medium heat. Add chicken and cook about 4 minutes a side, until lightly browned. Remove to a dish.

4. Add reserved marinade and chicken broth to pan. Boil over high heat, stirring, until the sauce reduces by half, about 5 minutes. Stir in cornstarch mixture and cook, stirring, until thickened and smooth. Add parsley and cayenne pepper. Reduce heat, return chicken to pan, and heat through. Transfer chicken to a serving platter and pour sauce over all. Sprinkle toasted almonds over chicken and garnish with lemon slices.
~~~

- `title` `"Lemon Chicken Almondine"`; the `Prep: 20 minutes …` line is a pre-header line, so it is `notes` with
  `PRE_HEADER_TEXT`; 14 ingredient lines (14 parsed), one group; 4 steps.
- Line names, in order: `chicken` (qualifiers `["breast", "skinless", "boneless"]`, modifiers
  `butterflied, pounded to 1/4-inch thickness`), `lemon juice`, `Dijon mustard`, `garlic cloves` (modifiers `finely chopped`), `pepper` (modifiers `freshly ground`),
  `olive oil`, `almonds` (modifiers `sliced`; `2.5 oz`, read as `ozm`), `margarine`, `chicken broth`, `cornstarch`, `water`,
  `fresh parsley` (modifiers `chopped`), `cayenne pepper`, `lemon slices`.
- Step 0: text `"Place chicken in a large shallow …"`, ref 1, text `", "`, ref 2, text `", "`, ref 3, text
  `", and 0.25 tsp pepper in a small bowl. Beat in "`, ref 5, text `". Pour over chicken. …"`. `pepper` is a suffix of
  lines 4 and 12, so it stays text; `oil` is a suffix of line 5 only.
- Step 1: text `"Preheat oven to 350°F. Place "`, ref 6 (`almonds`, a suffix of `sliced almonds`), text
  `" in a small baking pan. …"`. Steps 2 and 3 write no amounts, so they are text only.
- Warnings, in order: `PRE_HEADER_TEXT` at `notes`; `AMBIGUOUS_UNIT` at `recipeIngredients[6]`; at `instructions[0]`,
  `REF_AMOUNT_RESTATED` (`3 tbsp` for `3 tablespoons Dijon mustard`), `REF_NAME_PARTIAL` (`Step names 'pepper', which
  could be recipeIngredients[4] '1/4 teaspoon freshly ground pepper', recipeIngredients[12] '1/4 teaspoon cayenne
  pepper'; kept as text.`) and `REF_NAME_PARTIAL` (`Step names 'oil' for recipeIngredients[5] '1/3 cup olive oil';
  confirm it.`); at `instructions[1]`, `REF_NAME_PARTIAL` (`Step names 'almonds' for recipeIngredients[6] '2.5 oz sliced
  almonds'; confirm it.`).

### (c) Chicken Marsala draft JSON

~~~json
{
  "title": "Chicken Marsala",
  "notes": "-If you need couple of batches of chicken, sear, deglaze, save sauce, wipe clean, then next batch\n-Needs more sauce",
  "recipeKindId": null,
  "recipeYield": null,
  "times": null,
  "sources": [],
  "recipeIngredients": [
    {
      "raw": "1 lb chicken",
      "parsed": true,
      "qty": 1.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "lbm",
      "unitRaw": "lb",
      "alt": null,
      "extraAmount": null,
      "name": "chicken",
      "qualifiers": [],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "raw": "6 tbsp flour",
      "parsed": true,
      "qty": 6.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "tbsp",
      "unitRaw": "tbsp",
      "alt": null,
      "extraAmount": null,
      "name": "flour",
      "qualifiers": [],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "raw": "2 tsp salt",
      "parsed": true,
      "qty": 2.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "tsp",
      "unitRaw": "tsp",
      "alt": null,
      "extraAmount": null,
      "name": "salt",
      "qualifiers": [],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "raw": "To taste black pepper, freshly-ground",
      "parsed": true,
      "qty": null,
      "qtyMax": null,
      "qtyText": "to taste",
      "unit": null,
      "unitRaw": null,
      "alt": null,
      "extraAmount": null,
      "name": "black pepper",
      "qualifiers": [],
      "modifiers": "freshly-ground",
      "ingredientId": null,
      "offer": null,
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "raw": "8 oz mushrooms",
      "parsed": true,
      "qty": 8.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "ozm",
      "unitRaw": "oz",
      "alt": null,
      "extraAmount": null,
      "name": "mushrooms",
      "qualifiers": [],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 1,
      "groupTitle": null
    },
    {
      "raw": "1 tbsp margarine",
      "parsed": true,
      "qty": 1.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "tbsp",
      "unitRaw": "tbsp",
      "alt": null,
      "extraAmount": null,
      "name": "margarine",
      "qualifiers": [],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 1,
      "groupTitle": null
    },
    {
      "raw": "1x shallot",
      "parsed": true,
      "qty": 1.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "ea",
      "unitRaw": "x",
      "alt": null,
      "extraAmount": null,
      "name": "shallot",
      "qualifiers": [],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 1,
      "groupTitle": null
    },
    {
      "raw": "2x garlic cloves, minced",
      "parsed": true,
      "qty": 2.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "ea",
      "unitRaw": "x",
      "alt": null,
      "extraAmount": null,
      "name": "garlic cloves",
      "qualifiers": [],
      "modifiers": "minced",
      "ingredientId": null,
      "offer": null,
      "groupIndex": 1,
      "groupTitle": null
    },
    {
      "raw": "1 cup marsala wine",
      "parsed": true,
      "qty": 1.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "cup",
      "unitRaw": "cup",
      "alt": null,
      "extraAmount": null,
      "name": "marsala wine",
      "qualifiers": [],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 2,
      "groupTitle": null
    },
    {
      "raw": "2 cup chicken broth",
      "parsed": true,
      "qty": 2.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "cup",
      "unitRaw": "cup",
      "alt": null,
      "extraAmount": null,
      "name": "chicken broth",
      "qualifiers": [],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 2,
      "groupTitle": null
    },
    {
      "raw": "2x fresh thyme sprigs",
      "parsed": true,
      "qty": 2.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "ea",
      "unitRaw": "x",
      "alt": null,
      "extraAmount": null,
      "name": "fresh thyme sprigs",
      "qualifiers": [],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 2,
      "groupTitle": null
    },
    {
      "raw": "1 tbsp margarine",
      "parsed": true,
      "qty": 1.0,
      "qtyMax": null,
      "qtyText": null,
      "unit": "tbsp",
      "unitRaw": "tbsp",
      "alt": null,
      "extraAmount": null,
      "name": "margarine",
      "qualifiers": [],
      "modifiers": null,
      "ingredientId": null,
      "offer": null,
      "groupIndex": 2,
      "groupTitle": null
    }
  ],
  "instructions": [
    {
      "order": 0,
      "content": [
        {
          "t": "text",
          "v": "170F oven, aluminum foil lined sheet pan, rack set on top."
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "order": 1,
      "content": [
        {
          "t": "text",
          "v": "Whisk "
        },
        {
          "t": "ref",
          "ingredientIndex": 1,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": ", "
        },
        {
          "t": "ref",
          "ingredientIndex": 2,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": ", few turns of pepper. Dredge chicken."
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "order": 2,
      "content": [
        {
          "t": "text",
          "v": "Millard "
        },
        {
          "t": "ref",
          "ingredientIndex": 0,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": ", both sides. Keep warm in oven."
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "order": 3,
      "content": [
        {
          "t": "text",
          "v": "Millard "
        },
        {
          "t": "ref",
          "ingredientIndex": 4,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": ". Set aside."
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "order": 4,
      "content": [
        {
          "t": "text",
          "v": "Melt "
        },
        {
          "t": "ref",
          "ingredientIndex": 5,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": ". Add shallot and garlic, sauté til fragrant. Deglaze with "
        },
        {
          "t": "ref",
          "ingredientIndex": 8,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": " and "
        },
        {
          "t": "ref",
          "ingredientIndex": 9,
          "qty": null,
          "unit": null
        },
        {
          "t": "text",
          "v": ". Add thyme"
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    },
    {
      "order": 5,
      "content": [
        {
          "t": "text",
          "v": "Reduce by half. Remove from heat. Pad with margarine."
        }
      ],
      "groupIndex": 0,
      "groupTitle": null
    }
  ],
  "warnings": [
    {
      "code": "AMBIGUOUS_UNIT",
      "message": "Read 'oz' as weight (ozm) in: '8 oz mushrooms'",
      "path": "recipeIngredients[4]"
    }
  ]
}
~~~

## 9. Changing the contract

Any change to a draft field updates, in one PR:
1. this spec;
2. the Pydantic models in `backend/services/recipe_draft.py`;
3. the pinned schema snapshot `backend/tests/snapshots/recipe_draft_schema.json`, regenerated with
   `cd backend && mkdir -p tests/snapshots && .venv/bin/python -c "import json; from services.recipe_draft import RecipeDraftRequest as Q, RecipeDraftResponse as R; print(json.dumps({'request': Q.model_json_schema(), 'response': R.model_json_schema()}, indent=2, sort_keys=True, ensure_ascii=False))" > tests/snapshots/recipe_draft_schema.json`;
4. the frontend mirror `frontend/types/RecipeDraftTypes.ts`.

The snapshot also embeds the unit enums from `backend/enums.py` (docstrings included) and `TextSegment` from
`backend/models/recipe_instruction_segments.py`, so a change to either regenerates it.
