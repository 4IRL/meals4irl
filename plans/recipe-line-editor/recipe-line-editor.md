# F38: edit a saved recipe's ingredient lines

**Goal.** Add, change, reorder and remove a saved recipe's ingredient lines in the recipe edit modal.
A save writes only what the user changed, in one transaction, or nothing. No schema change.

## How a save works

`PUT /recipe/{id}` takes two more fields, sent together or not at all:

- `recipeIngredients`: the lines as the user wants them, in order. An entry with an `id` is a kept
  line, one without is new. The ingredient is `ingredient_id`, or `newIngredient` (`name`,
  `qualifiers`), which is created in the same transaction unless the catalog has it.
- `recipeIngredientsBase`: the lines as the client was shown them.

The difference between the two is what the user changed, and only that is written
(`backend/services/recipe_lines.py`):

| Case | Result |
|---|---|
| `asRead` sent and the recipe is not stored exactly so | 409, nothing saved |
| `saveId` received before, or withdrawn by a later save | 503, not applied |
| Neither field sent | Lines untouched. One field alone, or `null`: 422 |
| A line in neither list (added elsewhere since) | Kept, after the line it followed |
| A line only someone else changed, moved or removed | Their version stays |
| A line changed or removed here and changed or removed elsewhere | 409, nothing saved |
| The same save sent twice | The second changes nothing: a new line equal to one stored since is that line |
| Removing a line a step refers to | 409 naming the step, nothing saved |
| Changing a line's ingredient to one of its own substitutes | 422, nothing saved |
| Amount of 0, negative, not finite or over 1,000,000 on a new or changed line | 422, nothing saved |

A kept line is updated in place, so its id, substitutes and step refs survive. Lines that change their
place first move to free `order` numbers, because `UNIQUE(recipe_id, ingredient_id, order)` is checked
row by row. The save takes SQLite's write lock before it reads, so two at once run one after the other.

SQLite reuses the id of a removed line. The backend never takes a line under a shown id for a new one, or a
line the user typed could vanish from a save that worked. The limit: a client that sends the same body again
without reading first can double a new line that got a reused id. The modal never does that.

### The modal: one rule for every read

After a save without an answer nothing is sent until the recipe is read again. What is stored then becomes
"as shown", the screen stays "as wanted", and the normal comparison decides: nothing differs, close;
something differs, send it (`readAgain` in `frontend/lib/recipeEdit.ts`, `mergeLatest` in
`frontend/lib/recipeLineEdit.ts`). Opening the modal and a 409 go through the same read.

- What the unanswered save changed stays as the screen says, also when it was put back since.
- A line changed neither on screen nor in that save takes its stored values.
- A line stored as it was shown, or as a save sent it that no read has found stored yet, is no news. Once a
  save is found, neither it nor an older one can explain a later change (`isFound`). Anything else that saving would replace is named first,
  without saying who changed it, and the next Save replaces it.

It asks once more than needed where the data cannot tell. Each costs one more press of Save:

- a new line that the lost save stored and that was changed since: "Stored now: …";
- the same, removed since: it is shown again and has to be removed again;
- a new line not found stored while any other line is news: it may be that one (a reused id, or changed by
  someone since), so both stay on screen.

- a line added elsewhere, when a new line of the lost save was removed here and is not found: it may be that
  one, so it is marked before anything closes.

**A save without an answer may still arrive, whatever the read found.** So only an answer from the backend
closes the modal. Every save carries a new `saveId`. Until the backend has answered, the next save also
carries `withdraws`, the ids of all saves without an answer, and `asRead`: title, abbreviation, kind and
lines, in order, as last read. When the read finds everything stored, that next save goes out by itself.
Under the write lock `update_recipe` then does, in this order:

1. It notes the withdrawn ids as spent, also when a later check refuses this save: the client has given the
   others up either way, and shows their changes on screen.
2. It answers 503 if this save's own id is spent, and else spends it. So a late save is never applied, and
   one the browser sends twice (Chromium does when a connection closes) is applied once. It is not a 409,
   because the first copy may be stored: the modal treats it as no answer and reads the recipe.
3. `check_as_read` refuses the save (409) if anything differs from what was read. A withdrawn save that
   arrived just before is noticed there, and the modal reads again by the same rule.

The cost: while such a save is out, a change on another device also refuses the next Save once, even on a
line not touched here.

The spent ids are in memory only (`backend/services/spent_saves.py`, the newest 10,000). That needs **one
backend process**, which is how it runs: `docker/Dockerfile` and `npm run dev:api` start one uvicorn without
workers. A second process would not know the ids withdrawn in the first, and a late save it received would be
applied. A restart forgets them too; it also ends the requests waiting in the old process, so only a save
still on the network at that moment could be applied.

Two limits remain:

- Discarding does not withdraw a lost save. The question says that it may be stored or not.
- If another device removed the lost save's new line before the read, it looks as if the save never arrived,
  and the line is added again as the screen shows.

If a line was moved here, the order on screen wins, also over an order another device made at the same time,
without a notice.

Possible later clean-up, not done:

- Drop `found`, `isFound` and the `out` parameters. The cost: another device's change back to exactly what an
  older lost save had sent is then replaced without a notice.
- Send the same lost save again, with its id, until it is answered, and only then save later edits as usual.
  That would remove most of the merging, but it is a rewrite of the save flow.

## For F39 (steps in the same save)

- Add an optional `instructions` to `RecipeUpdate`. A ref names a stored line by `ri_id`, or a line added
  in the same request by `ingredient_index`, its position in the request's `recipeIngredients`, as
  `POST /recipe` does.
- In `update_recipe`, save the steps between `save_lines` and `remove_lines`. `save_lines` returns the
  line id of every request entry (`SavedLines.ids`). `remove_lines` checks the steps as stored at that
  point, so one save can take a ref out of a step and remove its line.
- Steps need the same "as shown" copy as lines (`instructionsBase`), merged the same way. Without it the
  last device to save would overwrite the other's steps.
- A step that names a line another device removed is refused and nothing is saved. `SavedLines.ids` is
  `None` for that line.
- A step's `ri_id` is checked against the line's shown values, not only its id: a removed line's id can
  belong to another line by then.
- The modal already holds the steps (`RecipeEdit.shown`), and the canonical view's key covers them.

## For F37 (substitutes)

A line can still become its own substitute in a race. `create_line_substitute`
(`backend/routers/recipes.py`) checks the line without taking the write lock first, as `update_recipe`
does. The reviewer's reproduction: one request changes a line's ingredient to X while another adds X as
that line's substitute; 12 of 25 tries ended with both stored. No screen adds substitutes yet. Fix it in
or before F37: take the lock before reading the line, and test it with two connections, as
`test_a_double_tap_in_flight_adds_one_line` does.

## Decisions

Held: the owner has not answered; the built default can be flipped in the place named.

1. **Wire shape (held; built: wanted lines plus lines as shown).** Separate line routes cannot save in
   one transaction; a plain full list undoes what another device did.
2. **Removing a line a step uses (held; built: refuse, naming the step and its first words).** The
   section's default until F39. Flip: `remove_lines`, and `uses` in `IngredientLineRow.tsx`.
3. **Unit (held; built: the known units, plus the free text an old line was stored with).** A stored
   `x` stays `x` until it is changed. Flip: `lineUnits`.
4. **Unknown ingredient (held; built: create it inline, on Save).** Flip: `IngredientPicker`.
5. **An ingredient that becomes its own substitute (held; built: refuse).** Dropping the substitute
   would delete data the user has not seen; F37 gives it a screen. Flip: one check in `save_lines`.
6. **The same line changed on two devices (held; built: save nothing, show both, save again to
   replace).** Flip: drop the check in `save_lines`; the last save then wins.
7. **Layout (held; built: compact rows with up/down buttons, one open at a time).**
8. **Largest amount (held; built: 1,000,000).** Flip: `MAX_LINE_QTY` and `MAX_QTY`.
9. **Removing a line asks first (held; built: yes, as the import does).**

Applies U5–U11, U13–U16 and invariants 6, 7, 10, 13, 14. Enter in a line's field closes the line rather
than saving the recipe. The title is no longer focused on opening, which put a phone's keyboard over the
form.

## Files

- `backend/services/recipe_lines.py`, `backend/models/recipe.py`, `backend/routers/recipes.py`.
- `frontend/lib/recipeEdit.ts` and `recipeLineEdit.ts` (pure state), `EditRecipeModal/` (`IngredientLines.tsx`,
  `IngredientLineRow.tsx`), `frontend/hooks/useVisibleViewport.ts` (keeps Save above the keyboard).
- `MealPlanner/RecipeLine/` (`IngredientPicker.tsx`, `AmountFields.tsx`) and `shared/buttonStyles.ts`:
  taken out of the import review, which uses them unchanged.

## Tests

`backend/tests/test_recipe_lines_update.py`, `recipeLineEdit.test.ts`, `IngredientLines.test.tsx`, and
`e2e/recipe-lines.spec.ts` against the real backend. `randomSaves.test.tsx` plays random edits, saves, lost
answers, failed reads and another device's changes through the modal and checks what is stored and said;
`VITE_RANDOM_ROUNDS=3000 npx vitest run randomSaves` runs more.
