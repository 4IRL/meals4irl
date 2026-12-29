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
- A line stored as it was shown or sent is no news. Anything else that saving would replace is named first,
  without saying who changed it, and the next Save replaces it.

It asks once more than needed where the data cannot tell. Each costs one more press of Save:

- a new line that the lost save stored and that was changed since: "Stored now: …";
- the same, removed since: it is shown again and has to be removed again;
- a new line not found stored while any other line is news: it may be that one (a reused id, or changed by
  someone since), so both stay on screen.

- a line added elsewhere, when a new line of the lost save was removed here and is not found: it may be that
  one, so it is marked before anything closes.

**A lost save the read did not find may still arrive.** Until it is found, every Save goes to the backend,
also with nothing different, and carries `asRead`: title, abbreviation, kind and lines, in order, as last
read. `check_as_read` compares them inside the save's transaction, after the write lock, and refuses the save
(409) if anything differs; the modal then reads again by the same rule. If several lost saves could be what
is stored, only one is taken as found. The cost: while such a save is out, a change on another device also
refuses the next Save once, even on a line not touched here.

Two limits remain:

- **A lost save that arrives after the next Save has succeeded is not stopped.** Its own check covers the
  lines it changed or removed, as they were shown to it. So it is refused if the next Save left one of them
  different, but it is stored if they are back as they were (1 g to 5 g lost, back to 1 g, saved, then 5 g
  arrives). A new line it adds, or its title, abbreviation or kind, is stored whatever the next Save did.
  Reproduced on the real backend with the write lock held for 4 s. Closing this needs the backend to know
  that the lost save was given up, for example by an id the next Save withdraws, kept in the memory of the one
  backend process; not built.
- If another device removed the lost save's new line before the read, it looks as if the save never arrived,
  and the line is added again as the screen shows.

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
