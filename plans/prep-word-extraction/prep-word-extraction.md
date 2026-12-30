# F53: prep words out of the ingredient name

**Goal.** `freshly ground pepper` is pepper, freshly ground: prep moves to the line's prep note, so the catalog match works.
`ground beef` stays ground beef. No word is dropped, no draft field changes.

## How it works

- `backend/services/prep_words.py` (new, pure): the vocabulary, `split_leading_prep` for what stands before the name and
  `is_prep_part` for a comma part. The section places the vocabulary in `recipe_draft.py`; a file of its own keeps
  that 1,400-line module from growing and merges cleanly with F51.
- `_split_parts` uses both. The catalog goes first: a row named `diced tomatoes` wins over reading `diced` as prep.
- Steps still find a line by its name as written, so `0.25 tsp pepper` beside a cayenne line stays a question, as decided in
  F23 (dd-261214-096).
- When a word could be either, it stays identity: the review then asks. Taken off wrongly, it could match silently.

## Measured

`backend/tests/prep_word_samples.py` holds invented lines with the right answer. The first set was committed before the
parser changed. The second was written after it and measured once before any tuning.

| Set | Before | After |
|---|---|---|
| Tuning, 166 lines | 73 | 166 |
| Held out, 113 lines, first try | 55 | 107 |
| Held out, after adding `smashed` and `shucked` and refusing half a phrase | | 109 |

The four left are `KNOWN_MISSES`: `very soft butter`, `washed and dried lettuce`, `cream, whipped to soft peaks` and `sugar,
or to taste`. The first two stay whole and are flagged. The first set shows only that the rules fit it; the second is the fairer number,
but the same author wrote both.

## Decisions

Held: the owner has not answered; the built default can be flipped in the place named.

1. **`cooked rice` is rice, cooked (held; built: yes).** It then matches `rice`, and the grocery list counts cooked cups as
   raw ones. Flip: take `cooked` out of `_PREP_WORDS`.
2. **`sliced almonds`, `shredded coconut`, `crushed tomatoes` stay products (held; built: yes).** Flip: `_IDENTITY_BEFORE`.
3. **After a comma a cut is prep (held; built: yes, as before F53).** `almonds, sliced` is almonds.
4. **The catalog outranks the word list (held; built: yes).** Rows made by earlier imports, such as `freshly ground pepper`, keep
   matching. The cost: they are not cleaned up.

**Left as is.** A prep word after the name without a comma (`1 onion chopped`), one in parentheses (`warm water (110°F)`),
and identity words split by a comma before the name (`boneless, skinless chicken thighs`) read as they did.

## Steps

1. [x] The first table, committed on its own.
2. [x] The rules, the split and the catalog check.
3. [x] The second table, measured, then tuned.
4. [x] Spec, Lemon Chicken assertions, no-word-dropped and long-line tests.
5. [x] Merge with F51 tried, full checks.
