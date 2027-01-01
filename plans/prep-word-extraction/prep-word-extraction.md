# F53: prep words out of the ingredient name

**Goal.** `freshly ground pepper` is pepper, freshly ground: prep moves to the line's prep note, so the catalog match works.
When the ingredient is found only by setting a word aside (`cooked rice`), the import review offers it and the user
confirms it with one tap (owner, 2026-12-31). No word is dropped.

## How it works

- `backend/services/prep_words.py` (new, pure): the word lists, the split of a line and the search for a second amount. The
  section places the vocabulary in `recipe_draft.py`; a file of its own keeps that 1,400-line module from growing.
- **A line is read twice.** As written, by the rules of before F53: only this can set `ingredientId`. If that finds nothing,
  with everything set aside that may be prep: this can only make an `offer`, and the line stays unmatched. So no word list
  can cause a silent match, and the lists know nothing about foods.
- **The catalog's own row comes first** in both: `diced tomatoes` before `tomatoes`, `olives [pitted]` before `olives`.
- **A second amount** (`plus 2 tablespoons`, `or 2 C milk`) goes in `extraAmount` and is confirmed on its own, whether the line
  matched, was offered or neither. A bare `C` is Celsius from 30 up.
- **Review:** the offer sits where the match does, in the yellow of every open item, with the shared `ConfirmToggle`: the
  ingredient, the words set aside, Confirm and Change. It counts in "left to check"; "Next" goes to it; `toRecipeCreate`
  refuses one that is not confirmed. Change leaves the line as it is written, with today's picker and "Create new".
- **Without any match,** clear prep (`chopped`) still leaves the name suggested for a new ingredient; words that are often part of a name
  (`hot sauce`, `baked beans`) stay in it.
- Two draft fields, `offer` and `extraAmount`: schema snapshot, TypeScript mirror and `docs/recipe-format.md` changed with them. No new
  warning code.

## Measured

`backend/tests/prep_word_samples.py`: 373 invented lines in three sets with the right split, and 88 from the later reviews and of their kind.

- With the ingredient in the catalog, 371 of 373 come out right, matched or offered. The two misses are in `KNOWN_MISSES`; neither matches.
- 23 answers in the first two tables changed on 2026-12-29, after the first review, and are still changed. No answer changed
  with the offers. What did is how 90 lines read when the catalog has no such ingredient:
  `KEPT_WHOLE` (23) and `SPLIT_WITHOUT_THE_ROW` (67) list each with its new reading.
- Every line, against each food named in it alone and all together: one that the old parser flagged is never matched
  now, only offered or left open. The old rule is copied into the test. The same was checked against the real `origin/main` with
  60,000 random lines heavy in brackets, quotes and full stops.
- One kind of line that matched before asks now: a cut part that also says the food is cooked (`chicken, cooked and shredded`).
- Twelve offered lines at 360 px: at most one "Next" and one "Confirm" each, both in reach without scrolling.

## Decisions

Settled by the owner on 2026-12-31: `cooked rice` is offered as rice; the catalog's own row wins, and with it the questions
about `sliced almonds` and `diced tomatoes`.

Held (the built default is the first option, and can be flipped in the place named):

1. **`onion, diced`: match without asking, as today, or confirm that too?** Built: as today. Flip: add
   `and not match.aside` to the first `if` in `_CatalogIndex.identify`.
2. **One button to confirm all offers?** Built: no. It would bring back the unread match that the offer is there to stop.
3. **Which words leave the name suggested for a new ingredient?** Built: clear prep only. Flip: `_OFTEN_NAMES`.

A size word before the name, and `fresh`, are set aside for an offer too (`3 large eggs, beaten` → `eggs`).

**Left as is.** Identity words split by a comma before the name (`boneless, skinless chicken thighs`) and
`1 cup walnuts or pecans` get no offer.

## Steps

1. [x] The three tables, each committed before the rules it tests.
2. [x] The split and the catalog check; two reviews.
3. [x] The offer: two readings, `offer`, `extraAmount`, simpler lists.
4. [x] The review: confirm, change, second amount.
5. [x] Spec, e2e with twelve offered lines, merge with the other open branches tried.
