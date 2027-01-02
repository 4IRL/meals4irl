# F39: edit a saved recipe's steps

**Goal.** Add, change, split, reorder and remove a saved recipe's instruction steps, with their mentions of
ingredients, in the recipe edit modal. They are saved with the ingredient lines, in F38's one transaction.
No schema change.

## Saving: the steps are one value of the recipe

F38 (`plans/recipe-line-editor/recipe-line-editor.md`) already has a rule for a value of the recipe, its title:
changed here or not, stored as it was shown or not. The whole list of steps becomes one more such value.
`PUT /recipe/{id}` takes `instructions` (the steps wanted) and `instructionsBase` (as shown), both or neither,
beside the lines. `save_steps` in `backend/services/recipe_lines.py` runs between `save_lines` and `remove_lines`.

| Case | Result |
|---|---|
| Changed here only, or elsewhere only | That version is kept |
| Changed here and elsewhere, whichever steps | 409, nothing saved; the stored steps are shown, to take or to replace |
| A save without an answer, sent again, or arriving late | As for an amount: read again, `asRead`, `withdraws`, `saveId` |
| The same save sent twice | The second changes nothing |
| A mentioned line that another device removed or gave another ingredient | 409, nothing saved |
| A line removed in the same save | The steps are checked as stored by then, so a step that let go of it is no obstacle |
| A page from this feature on a backend from before it | The answer still has the old steps: the form stays open and says that the steps were not saved |
| Half an emoji (a lone surrogate) in any text, here or in `POST /recipe` | 422, nothing saved: stored, it would make every read of the recipe fail |
| No `instructions` (a page from before this feature) | The steps are left alone, also by its `asRead`; removing a line a step uses is still refused |
| A new amount of 0, negative or over 1,000,000 in a step | 422, nothing saved; an odd one stored before passes |

**Why this one.** It adds no state: no id, place or "changed" mark for a step, no merging, no second request.
The other ways each need some:

- Merging step by step, as lines are: a step has nothing stable to be known by (splitting one makes two), so
  it would need ids, an order merge and a notice per step: F38's comparison a second time. What it would
  give is that two people can change different steps of one recipe in the same minutes. Here the second one
  is told, sees both versions, and chooses.
- A route per step: each write can lose its answer, and a mention of a new line has no id to send.

**One kind of mention on the wire.** F38 foresaw `ri_id` for a stored line and `ingredient_index` for a new one.
Every mention here is an `ingredient_index` into the same request's `recipeIngredients`, as in `POST /recipe`. So the
lines always go along with the steps, and the check that a line is still the one shown (SQLite reuses ids) is
made once, for a line, in `save_lines`: `SavedLines.ids` is `None` for one that is not.

## Editing: a step is plain text

The open step is one text box. A mention reads there as in the open recipe: "Mix 200 g flour in". Only the
segments are kept (`frontend/lib/recipeStepEdit.ts`); the text is made from them and the lines, and a change to
it is put back into them. Nothing has to be learned to fix a typo.

- What is typed beside a mention is text.
- Another amount or unit typed over a mention's own ("250 g flour") is the mention's own amount from then on. It is
  shown as it was typed ("2 cup flour") until the recipe is read again.
- One guard (`isSafe`) covers every mention in a step that was typed in or whose lines changed: read after the text
  before it, the recipe must say what the box says (numbers by value), and a mention never directly follows a
  character that can belong to a number. Where that fails the mention becomes plain words, with the warning below.
  So whatever is typed, at worst a link is lost and named; no other amount than the box shows is stored.
- A mention whose words were changed otherwise becomes plain words. The step says so, open and closed, for as
  long as that is so: a mark (`Lost`) in the segments keeps the place, and the mention is back when its words are
  there again (undo, or taken back letter by letter) or when the ingredient is mentioned again. The mark is the only
  addition to the segments; it is never compared or saved, and the warning is read from it.

- **Mention an ingredient** puts one in at the cursor, or in place of selected words.
- **Split** cuts the step at the cursor, never through a mention.
- **Amounts** gives a mention its own amount; empty is the line's whole amount.
- Up and down buttons move a step; removing one asks first. Closed, a step shows its mentions marked.

A mention holds the line's key in the form, so it follows a line that is changed, moved or new. When a line
leaves the form, by hand or because another device removed it, its mentions become their words
(`keepWords`), in the one place where the lines change (`withLines` in `frontend/lib/recipeEdit.ts`).

## Decisions

All held: the owner has not answered; the built default can be flipped in the place named.

1. **How steps are saved (built: as one value).** See above.
2. **How an ingredient is mentioned (built: plain text and a button).** Not typed markup, which a slip breaks, and
   not one box per piece as in the import review, where a sentence falls apart. Flip: `StepRow.tsx`.
3. **A mention's own amount (built: editable, amount and unit).** Flip: the `Amounts` button in `StepRow.tsx`.
4. **Removing an ingredient a step uses (built: asks, naming the steps, which keep its amount and name as plain
   words).** The import does the same, and F38 refused only because steps could not be edited. The backend still
   refuses when the steps are not sent along. Flip: `requestRemove` in `_EditRecipeModal.tsx`.
5. **Steps changed on two devices (built: show the stored ones, with a button to take them; saving again
   replaces them).** Flip: drop the check in `save_steps`; the last save then wins.
6. **Removing a step asks first (built: yes, as for an ingredient).** A new step that is still empty just goes.
7. **Splitting (built: a button; Enter starts a new line).**
8. **A step without words (built: Save names it and asks to write or remove it, as the import does).**
9. **Adding and reordering steps in the import review (built: no).** An imported recipe can be edited as soon as it
   is saved. The review keeps amounts to confirm and warnings on its steps, so it cannot use `StepRow.tsx` as it is.

10. **An amount without a unit (built: shown and stored without one, "2 egg", in the steps and in the open recipe,
    which said "2 kg egg" before; the canonical view already did so).** Flip: `storedAmount`.

Applies U6–U9, U11, U13–U16 and invariants 6, 7, 10, 13, 14.

## Limits

- A step that was not touched goes back exactly as it was stored, split text and line ends included. One that was
  changed is stored with its text joined and plain line ends.
- A number typed right before an amount ("2" before "200 g flour") is read as part of it. A number with a
  space after it is not: "2 200 g flour" is the text "2" and 200 g, in the box as in the recipe.
- An amount is shown with two decimals, as the recipe shows it; one typed with more is stored as typed.
- When another device removed an ingredient that a step changed here mentions, the mention becomes plain words, and the
  form says so before the next Save.
- Typing a letter next to an equal one cannot tell which of the two is new; the reading that leaves mentions
  whole is taken.
- A late save, a lost answer and two devices behave as F38 describes, its limits included.

## Steps

1. `RecipeUpdate.instructions`, `instructionsBase` and `RecipeAsRead.instructions`; `save_steps`; pytest.
2. `recipeStepEdit.ts` (text and segments, the list, comparing) and the steps in `recipeEdit.ts`; vitest.
3. `InstructionSteps.tsx` and `StepRow.tsx`; `MoveButtons.tsx` and `useHeldPlace.ts` taken out of the line rows.
4. The random test of F38 with steps in it, also against the real backend; e2e specs; CLAUDE.md.

## Tests

`backend/tests/test_recipe_steps_update.py`, `recipeStepEdit.test.ts`, `InstructionSteps.test.tsx`, `stepTyping.test.ts` (random keys, pastes, undo and
line changes: what was stored, read again, says what the box said; `VITE_KEYSTROKES=200000` runs more), `randomSaves.test.tsx` and
`e2e/recipe-steps.spec.ts`. The random test plays against `FakeRecipeServer`, or against a backend on a fresh throwaway
database named by `VITE_RANDOM_BACKEND` (what that database must hold is said in the test).
