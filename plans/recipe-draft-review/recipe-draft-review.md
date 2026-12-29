# Recipe draft review → save flow + extractor seam (F24)

## Summary
"Add New Recipe" in the meal panel opens a full-screen, phone-first dialog: paste a recipe,
review the draft, save it as a real Recipe. Behind it, `backend/services/ingest/` is the one
interface every recipe source plugs into; pasted text is its first adapter. META-PLAN § F24; the
rules are `docs/recipe-format.md` §5–§7. No AI service, no new dependency, no schema change.

**Sizing.** 7/14 (surfaces 2, unknowns 1, data 0, gates 1, test infrastructure 0, coupling 1,
capabilities 2) → L. Split check pass: no 2 in Unknowns or Data, one phase, one gate, six end-state
facts, eight steps that can each be verified alone. A smaller first slice would not be useful by
itself: saving is blocked until every kind of flag can be resolved.

## Extractor decision (risk (a), (b))
| Source | Decision | Why |
|---|---|---|
| Text (F25) | In-house Claude adapter, falling back to the deterministic parser | One client, one key, output checked against the draft contract |
| Web pages (F26) | In-house: the page's schema.org JSON-LD through `draft_from_lines`, Claude only for pages without it | Most recipe sites publish JSON-LD, so most imports cost nothing |
| Video (F27) | In-house adapter that borrows the pipeline of sleeper/recipe-extractor (captions first, then yt-dlp and a transcription), with Claude in place of GPT | Decide between a fork and a rewrite in F27 |
| Photos (F28) | In-house Claude vision adapter | Same client as F25 |

- **RecipeExtractor Developer API: not chosen.** META-PLAN records that its public page documents no
  developer API, price, terms or output schema. The site could not be reached from the machine this
  was planned on, so that was **not re-checked**. Reopen only if the owner finds published terms.
- **sleeper/recipe-extractor: not run as it is.** Its public README (read 2026-12-26) says: MIT,
  Python, video links only, yt-dlp + FFmpeg + Whisper + GPT, an OpenAI key required, CLI/REST/MCP. Its
  output has titles, ingredients, steps, tips and servings but no refs or units, so every result
  would go through our line grammar anyway.
- **Where it runs:** in the backend process. Only F27 may need a sidecar (FFmpeg and a transcription
  model are heavy for the 11 GB dev slice); F27 decides.
- **Cost and limits:** one Claude call per imported recipe, none for JSON-LD pages or the
  deterministic parser. F25 picks the model and the input cap.

## Decisions
- **DD-1: build F24 whole**, no split (see Sizing).
- **DD-2: the extractor** as in the table above.
- **DD-3: the seam** is `services/ingest/`: `extract_draft(kind, content, catalog)`, a registry
  `ADAPTERS` keyed by the draft's source kind, one module per adapter. `draft_from_lines` gives
  adapters the line grammar, catalog identification and ref recovery (spec §7).
- **DD-4: entry point** (changed by the owner, 2026-12-27): "Add New Recipe" in the meal panel opens
  the import; it replaces the create-recipe modal, and the planner toolbar has no button for it. The
  modal's optional abbreviation moved to the review. `EditRecipeModal` keeps editing an existing recipe.
- **DD-5: nothing is written before Save.** A new Ingredient is planned in review and created on Save,
  just before the recipe, so an abandoned review leaves no stray catalog rows. A retry after a failed
  save reuses the ones already created.
  A save that gets no answer is checked against the recipe list before anything is sent again, and the
  catalog is read again before an ingredient is created.
- **DD-6: duplicate title: rename.** The error shows beside the title. Offering to replace the existing
  recipe would overwrite it, and `PUT /recipe` cannot change lines or steps.
- **DD-7: one Confirm per flag.** Unmatched and unread lines clear when they are fixed. "Next"
  jumps to the first open item; Save unlocks at zero.
- **DD-8: draft-only fields** are shown read-only and added to the notes as labelled lines.
- **DD-9: a step amount in the unit that was not chosen** is rewritten by the line's own two amounts
  (180 g = 1½ cups, so ½ cup → 60 g), offered for the user to confirm or correct.
- **DD-10: qualifiers the picked ingredient lacks** move to the line's prep note, so nothing is lost.
- **DD-11: a step amount no line accepts** (`REF_UNIT_MISMATCH`) can be linked, with an amount in the
  line's unit, or kept as words.
  A link replaces only the warned words with their amount, found by the parser's own rules. When the
  step has them more than once it is not offered, because the draft does not say which one is meant.
- **DD-12: step editing** covers text, amounts, linking, unlinking and removing a step. Reordering and
  adding steps stay with F39.
- **DD-13: closing with work in progress** asks first, in the shared `ConfirmDialog`.
- **DD-14: the saved recipe's panel** (owner, 2026-12-27): a step reads as plain text with each
  ingredient's name. A unit picked on any amount covers that ingredient everywhere in the recipe, lines
  and steps, to two decimals, and is not saved (`RecipePanel/useRecipeUnits.ts`). This is most of F49.
- Applies U5–U7, U9, U11, U13–U16, invariants 7, 10, 13 and 14.

## Steps
1. Seam, text adapter, `draft_from_lines`; the route goes through it. pytest.
2. API client and wire types for `/recipe/draft` and the nested `POST /recipe`.
3. `frontend/lib/recipeDraft.ts`: review state, open items, line and ref edits. Vitest.
4. Save mapping: notes fold, line order, ref indexes. Vitest.
5. Dialog: paste step, review step, save, errors.
6. Line card with the ingredient picker; step card.
7. Planner entry point and "saved" message.
8. Playwright spec; docs.

## Status
- Steps 1–8 done. `e2e/import-recipe.spec.ts` runs paste → review → save against the real parser on a
  throwaway database (Chromium only so far; WebKit was not available on the build machine).
- Real-phone round trip (iOS Safari and Android Chrome): **not done**, needs the owner.
