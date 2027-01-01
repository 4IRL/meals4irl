# F35: separate meals per person in one planner slot

**Goal.** A slot (date + mealOfDay) can hold a different recipe per user. Its cell is split into a box
per person, and each box opens, picks, changes and clears that person's meal alone. No API or schema
change: `mealplan` already holds one row per user.

## Decisions

1. **A box per person, always** (META-PLAN's open question a). When two of three people share a recipe,
   each still has a box. Boxes sit side by side, so a split row stays as high as the others and the
   week still fits a phone; on a phone a third person wraps below and that row grows (b).
2. **A tap on a box is about that person** (c): a filled box opens their recipe, an empty one the meal
   picker, both headed "Sunday's Dinner for Sam". Pick, Clear and Undo read and change only that
   person's rows, so a change to someone else's meal on another device is never in the way.
3. **What is split is read from the meals, not stored.** A slot shows split when its users' meals
   differ, when one of them is a leftover, or when someone has none. So a slot planned for one person,
   such as a leftover Lunch added for one, now shows who has no meal instead of looking shared.
   "Separate Meals" itself writes nothing: until the meals differ, the split is kept in the planner only
   and is forgotten when the Meals tab is left. After that, two people with the same meal show as one.
4. **Back to one meal.** In a split slot the button reads "Same Meal for Everyone" and asks which meal
   to keep (`SameMealDialog`, on the shared `ConfirmDialog`). A leftover stays a leftover. Nothing is
   asked when everyone already has the same meal or nobody has one.
5. **The leftover offer** after a pick in a box is for that person only.
6. **Groceries (owner, 2026-12-09): unchanged.** Each different recipe in a slot is counted once, whole:
   two separate meals buy for two whole recipes, however many people eat each.
7. With one user, or while the users are not loaded, nothing splits and the button is hidden.

Left as is: a user's rows stacked before F36 show the oldest, as before.

## Files

- `frontend/lib/mealSlots.ts`: `slotBoxes` decides the boxes; a slot with a `user_id` is one person's part.
- `_MealPlannerFunctions/slotWrites.ts`: every write honours the slot's `user_id`.
- `MealPlanGrid/`, `SplitMealButton.tsx`, `SameMealDialog.tsx`, `_MealPlanner.tsx`.

## Tests

`SeparateMeals.test.tsx`, `mealSlots.test.ts` and `slotWrites.test.ts`; pytest pins the grocery rule for a
split and a partly split slot; `e2e/separate-meals.spec.ts` runs the whole flow on the real backend.
