# F15: one note per day in the planner

**Goal.** The household writes one free-text note per date ("Kids have soccer") and sees it in that day's Days cell, so a
busy day prompts a simpler recipe. Tapping the cell opens a small editor.

## How it works

**Backend** (`backend/routers/daily_notes.py`, no schema change)

- The usual routes: `GET /daily_notes/?start_date=` (seven days), `POST /daily_note`, `GET|PUT|DELETE /daily_note/{id}`.
  A blank text is a 422 there, and a PUT cannot move a note to another date.
- `GET|PUT /daily_note/by_day/{day}` is what the planner uses. The PUT says what the date's note should be (`notes`, blank for
  none) and which note the user started from (`shown`).
- **One note per date without a constraint.** Every write first takes SQLite's write lock, then looks at the date. Two devices
  run one after the other, so the second finds the first one's note.
- **Another device's note is never replaced unseen.** If the date no longer holds `shown`, the PUT is a 409 and stores nothing.
- **A save can be sent again.** If the date already holds `notes`, that is a success, so a repeat after a lost answer needs no
  check first.
- **A lost save cannot arrive after a later one.** `shown` alone would let one through after the user put the old text back. A save
  therefore names the unanswered ones before it, and they are refused (`services/spent_saves.py`, as for recipes, F38).
  This holds while the editor stays open. After "Discard", which says the save may or may not be stored, a very late one can
  still land if the date holds the same old text again by then.

**Frontend**

- `api/dailyNoteAPI.ts`; `_MealPlannerFunctions/useDailyNotes.ts` loads the week's notes beside its meals. A failed load shows its
  own line with Retry and leaves the meals alone. Notes are found by date, so an old week's never show under a new one.
- `MealPlanGrid/DayCell.tsx`: weekday, date and the note, cut to one line (two on a tall phone).
- `DayNoteDialog.tsx`: reads the note when it opens, since a kiosk's grid can be hours old. After a 409 it shows the note
  the date holds now, keeps the typed text, and the next Save replaces what was shown. No answer (or a 5xx, or 20 s) is
  reported as unknown. Closing with unsaved text, or after an unanswered save, asks first. Every close reloads the notes.
- The row's least height sits on its Days cell, so a row grows for a note in large text. `ConfirmDialog`'s buttons wrap, for the
  same reason.
- It is a modal: it pauses the idle week reset, and F21's outside click ignores taps in it.

## Decisions

Held: the owner has not answered; the built option can be flipped in the place named.

1. **A collapsed Days column shows no notes (held).** The other collapsed columns show nothing either. Flip: `_MealPlanGrid.tsx`.
2. **No hint on a day without a note (held).** The cell looks as before; only its label for screen readers says "add a note".
   Flip: `DayCell.tsx`.
3. **A Days tap while a recipe or meal panel is open does not open the editor (held).** Meal cells ignore such a tap too, and
   with F21 it closes the panel. Flip: `openDayNote` in `_MealPlanner.tsx`.
4. **Emptying the text and saving removes the note (held).** The editor says so; there is no separate button. Flip:
   `DayNoteDialog.tsx`.
5. **`POST /daily_note` for a date with a note is a 409 (held).** The app does not use this route. Flip: `create_daily_note`.
6. **The note is cut to one line, two on a tall phone (held).** Flip: the clamp in `DayCell.tsx`.

## Status

- [x] Backend routes; two devices at once tested on a real database file.
- [x] Planner cells and editor, with Vitest.
- [x] `e2e/day-notes.spec.ts`: two devices, lost answers, layout, 200% text. WebKit was not available on the build machine.
