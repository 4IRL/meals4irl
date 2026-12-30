# F36: clear a planned meal, replace on swap, clean up stacked slots

**Goal.** A planned meal can be removed from its slot (date + mealOfDay, all users), and picking a
recipe for a filled slot replaces it. A one-time script cleans the slots stacked before this.
No API or schema change.

## Decisions

Held: the owner has not answered; the built default can be flipped in the place named.

1. **Confirm or Undo (held; built: Undo).** The clear runs at once and offers Undo for 15 s in a
   status line above the grid, as the Groceries tab does (U2). Unlike F34's delete, the DELETEs are
   sent at once, as F13's check-off is: a waiting clear would still feed "Generate grocery list".
   Undo adds the same rows back. Flip: wrap `clearSelectedSlot` in `ConfirmDialog`, drop `clearUndo`.
2. **Clear on the recipe's own panel too (owner, 2026-12-29: yes).** `RecipePanelHeader` shows the
   picker's button (`ClearMealButton`) and calls the same `clearSelectedSlot`, so the wording, Undo,
   failures and stale-slot check are the picker's.
   - After a clear the panel closes, as the picker does, and the focus moves to Undo. A failure
     keeps it open and shows the reason under its header (U7).
   - While a clear, pick or Undo is being saved, Edit and Change meal are disabled (U6): the clear
     closes every panel, so an editor opened meanwhile would lose what was typed.
   - Place (held; built: with the header's buttons). Flip: move one element in `RecipePanelHeader`.
   - Shown only while the slot holds the recipe on screen (held; built: hidden otherwise). A recipe
     opened without a planned slot has no Clear. After another device swapped the meal, a second tap
     would clear a meal the panel does not show; Change meal still leads to the picker's Clear, also
     when a clear of a slot holding two recipes left only the other. Flip: `slotHoldsRecipe`.
3. **Newest row always wins in the cleanup (held; built: except mixed groups).** A group mixing a
   leftover with a fresh meal is listed and never deleted from. Flip: `StackedGroup.is_mixed`.
4. **Place of the button (held; built: beside the slot's name).** On a narrow phone it wraps below a
   long name.
5. **Order of a replace (held; built: change in place, then delete).** Every row is changed to the
   new recipe with `PUT`, users without a row get a `POST`, and only then are surplus rows deleted.
   Delete-first can leave an empty slot; add-first can leave two meals, which the grocery list both
   counts. In place, no user is ever without a meal, and a surplus row whose delete fails already
   holds the new recipe, which generation counts once.
6. **A replace that fails partway (held; built: put the old meal back).** Then the slot is read again
   and the message says what it holds.
7. **A slot that changed since it was shown (held; built: stop).** Each write reads the slot first; if
   its rows differ from those on screen, nothing is written, the grid reloads and the message names
   the meal there now. The planner never refetches by itself, so a kiosk can show an old plan.

A clear that fails partway leaves the deleted rows deleted (the feature's contract) and names what is
still planned. Two devices filling one empty slot at the same moment can still stack: there is no
unique constraint. A read after the save finds it and says so.

**Undo.** It adds the rows back one at a time, oldest id first, because the cleanup script takes a
stacked slot's newest id for the last pick. A row that fails is skipped, not the ones after it, so the
last pick still comes back; the message names what the slot holds. It covers a clear finished in two
steps. It reads the slot before and after; while the slot may still be empty, the offer stays for
another try. After a clear, the keyboard focus moves to Undo.

**Left as is.**
- A request the server runs only after the browser gave up on it can add the same meal twice.
- Two devices clearing one slot at the same moment each offer Undo for the rows they deleted, so each
  brings back its half.
- Undo does not survive leaving the tab, which Generate also does.
- For the grocery follow-up (already so on `main`): Generate only adds what is missing, so lines of a
  cleared or swapped meal stay, and it can say "Nothing to buy for this week." above them.
- After the cleanup a stacked cell can show another meal: the grid shows the slot's oldest row, whoever's
  it is, and the script keeps each person's newest. The script's listing names those cells.

## Files

- `frontend/lib/mealSlots.ts`: a slot's rows by exact date, comparison and wording (pure).
- `frontend/components/MealPlanner/_MealPlannerFunctions/slotWrites.ts`: `replaceSlot`, `clearSlot`,
  `restoreSlot`. `handleMealSelect` keeps F33's `reloadMealPlans` / `isWeekCurrent` contract.
- `ClearMealButton.tsx`: the button both panels show.
- `_MealPlanner.tsx`: one slot write at a time (a ref, for double taps), the Undo line, the errors.
- `backend/scripts/clean_stacked_meal_slots.py`: lists; deletes only with `--delete`.

## Tests

Unit tests over a fake server that keeps its rows (`frontend/test-utils/fakeMealPlans.ts`), pytest for
the script, and `e2e/clear-meal.spec.ts` against the real backend.
