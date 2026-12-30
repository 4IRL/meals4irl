# F52: plural unit words

**Goal.** `2 cups`, `0.5 cups`, `1 cup`. Display only: stored units and API payloads stay `cup`.

- **One rule per side:** `unitAfter` in `frontend/lib/format.ts` and `_PLURAL_UNITS` in
  `backend/services/canonical_recipe.py`. `cup` is the only whole word in the vocabulary; abbreviations and `x` never change.
- **Where it shows:** the open recipe, its canonical text, the recipe editor, the import review (amounts, ranges and the
  words an unlinked amount leaves), groceries, pantry and product sizes. All go through `formatQtyUnit` or `unitAfter`.
- **Where it doesn't:** a unit with no quantity before it: unit lists, and labels such as `Quantity (cup)`.
- The quantity counts as shown, so 0.999 of a cup reads `1 cup`. A range is always plural.
- The draft parser already read `cups` back as `cup`, so canonical text still round-trips.

## Decisions

Settled by the feature's text: every quantity but exactly 1 is plural, fractions included; `lbm` and `ozm` stay as they are.
`randomSaves.test.tsx` enters `tbsp` for `cup`, since it reads units off the screen.

**When merged with F37** (`feature/substitute-swap`), three of its test texts need the plural: `250 cup butter` in
`recipeSwap.test.ts`, `2 cup flour` twice in `recipeLineEdit.test.ts`, and the button `2 cup …` in
`e2e/substitutes.spec.ts`. Its code needs nothing.

## Status

- [x] Both rules, with tests; assertions that showed `2 cup` now show `2 cups`.
- [x] Spec and CLAUDE.md. Full checks, and the screens at 360, 390 and 1366 px.
