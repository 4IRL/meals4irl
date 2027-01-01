# F37: substitutes in the recipe editor and in the open recipe

**Goal.** Show, add, change and remove a recipe line's substitutes in the recipe edit modal, and swap one
in while a recipe is open. No schema change.

## Saving: a line's substitutes are one more value of the line

F38 compares four values per line: ingredient, amount, unit, prep note. Substitutes become the fifth: the
whole set, each with its ingredient, amount and unit, in no order. They go in `recipeIngredients`,
`recipeIngredientsBase` and `asRead`, and every rule of F38 then covers them as it stands:

| Case | Result |
|---|---|
| Changed here only, or elsewhere only | That version is kept |
| A line changed here in any value, and in any value elsewhere | 409, nothing saved; both shown |
| A save without an answer, sent again, or arriving late | As for an amount: read again, `asRead`, `withdraws`, `saveId` |
| A new line sent twice | It is the same line only if its substitutes are the same too |
| A substitute that is the line's own ingredient, or listed twice | 422, nothing saved |
| A new or changed amount of 0, negative or over 1,000,000 | 422, nothing saved |
| Lines sent without `substitutes` (a page from before this feature) | "None shown", so a change to a line that has some is a 409; a line left alone keeps its own |

**Why this one.** It adds no state: no list of pending substitute writes, no id, no second request that can
be lost, no rule for dropped connections. The other two ways each need some:

- F8's own routes: every add, remove and changed amount is a request beside the recipe save, each of which can
  get no answer, and a new line has no id to send them to.
- Merging substitute by substitute: two devices could then change different substitutes of one line, at the
  cost of a second copy of F38's comparison inside the first. Here the second device is told and looks first.

`services/recipe_lines.py` writes only the substitute rows that differ.

**The race F38 left.** `POST .../substitute/{id}` read the line before it held the write lock, so a line
could become its own substitute. It now takes the lock first, as `PUT /recipe/{id}` does.

## Swapping in the open recipe

`RecipePanel/recipeSwap.ts` makes the recipe as cooked from the recipe as stored and the swaps, and the
panel's lists, steps and unit picks show that recipe; none of them knows about swaps. The swaps are one map
in `RecipePanel` (line id to substitute), gone when it closes. Nothing is sent.

In a step that uses the whole line, the substitute's name and amount take its place. A step with its own
amount ("half of the butter") cannot be converted, so it reads "oil (in place of 100 g butter)".

## Decisions

Held: the owner has not answered; the built default can be flipped in the place named.

1. **"Add both ways" (held; built: no).** A substitute belongs to one line of one recipe; the reverse
   exists only if another line uses the other ingredient.
2. **Save with the recipe or at once (held; built: with the recipe).** See above.
3. **A swap in the steps (held; built: name and amount, as above).** Flip: `swapRecipe`.
4. **A swap in the canonical view (held; built: not applied; a line says so).**
5. **A line's ingredient changed to one of its substitutes (held; built: refuse, on the line, until one of
   the two is changed).** F38 decision 5, now with a screen to fix it on.
6. **New ingredients as substitutes (held; built: no, only from the catalog).** The section asks for a
   dropdown. Flip: `canCreate` on the picker, and `newIngredient` in `RecipeLineSubstitute`.
7. **Removing a substitute asks first (held; built: no).** It is only taken off the form; Save stores it.
8. **Where the choices sit (held; built: a "Substitutes" button on the line; under it one button per choice,
   the recipe's own first).** Choosing that one swaps back.
9. **A page still open from before this feature (held; built: refuse when it changes or removes a line that
   has substitutes).** It cannot show them, so it would drop them unseen. Reloading the page ends it.

Seen while testing, already so in F38 and left as is: when a save got no answer and another device moves
lines before the next one, that device's order can win over a move made here. About 1 in 2,000 random
rounds; nothing but the order is affected.

Applies U6, U7, U13–U16 and invariants 6, 7, 10, 13, 14.

## Steps

1. `GET /recipe/{id}` (and the POST and PUT answers) carries each line's substitutes; types mirror it.
2. Save them with the line; the lock in the substitute route, with a two-connection test.
3. `recipeLineEdit.ts`: the substitutes of a line, its errors and its text in notices.
4. The line editor's substitutes: `SubstituteFields.tsx`.
5. `recipeSwap.ts` and the open recipe.
6. The random test of F38 with substitutes in it; e2e specs; CLAUDE.md.

## Tests

`test_recipe_lines_update.py`, `test_recipe_ingredient_substitutes_router.py`, `recipeLineEdit.test.ts`,
`recipeSwap.test.ts`, `Substitutes.test.tsx`, `RecipePanel.test.tsx`, `randomSaves.test.tsx`, and
`e2e/substitutes.spec.ts` against the real backend.
