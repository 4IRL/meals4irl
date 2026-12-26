# Mobile-viewport audit of the remaining screens (F47)

## Summary
Every screen, panel and dialog outside the Pantry rows and the Utilities pane was opened at
phone and kiosk size with worst-case names, and the layout defects found were fixed.
`e2e/surfaces.spec.ts` keeps the check. META-PLAN § F47.

**Sizing.** M confirmed: classes in about twenty components, one spec, two harness helpers. No
behavior, API or data change, and no split trigger.

## Audit record
"Phone" is iPhone 13 and Pixel 7. Regenerate the screenshots with
`npm run e2e -- e2e/surfaces.spec.ts`; they land in `e2e-results/screenshots/<project>/<name>.png`.

| Surface (screenshots) | Finding | Result |
|---|---|---|
| Planner grid (`planner*`) | Phone: Dinner cut off, headers not lined up with their columns, long titles over other cells, cells about 37 px high, "This week" past the edge | Fixed |
| Planner errors (`planner-*-error`) | Phone: error text squeezed the rows until the dates were cut | Fixed |
| Meal selection panel (`meal-selection`) | Phone: a quarter of the screen wide, so its content and Close button were cut off | Fixed: full width on a phone |
| Recipe panel (`recipe-panel*`) | Small icon buttons, no room for a long title; the recipe-kind swatch never showed its color | Fixed |
| Recipe, user and kind modals (`recipe-*`, `user-create`, `kind-create*`) | Touched the screen edges, could not scroll, 38 to 42 px buttons | Fixed |
| Color picker (`kind-create-colors`) | The colors floated over the buttons behind them | Fixed: the picker has its own background |
| All modal backdrops | Solid black: `bg-opacity-75` does not exist in Tailwind v4 | Fixed: `bg-black/75` |
| Groceries list (`groceries`, `groceries-undo`) | Phone: long rows pushed the arrows off-screen; little of the list was visible under the filters | Fixed: rows wrap and the tab scrolls as one |
| Groceries notices and add form (`groceries-generated`, `groceries-add-*`) | Phone: "Dismiss" spilled out of its button | Fixed |
| Restock dialog (`restock*`) | Touched the screen edges | Fixed |
| Scan and Add Item (`scan-*`, `add-item`, `archive-confirm`) | 30 to 42 px buttons; quantity controls squeezed the product name | Fixed |
| Edit pantry item, attach barcode (`pantry-edit`, `attach-barcode`) | Phone: Expiry Date past the dialog's edge; squeezed "Scan again" | Fixed |

### Seen, not fixed (not layout)
- The meal selection panel shows "Last assigned: 1/1/1970" for a recipe never assigned.
- The Add Kind modal is titled "Add New Recipe".
- A recipe line with no quantity shows "0 kg" in the recipe panel.

## Decisions
- **DD-1 (risks (a), (c)): the planner keeps its grid on a phone.** Equal columns that may
  shrink, short day names and smaller text are enough.
- **DD-2: below Tailwind's `lg` (1024 px) the planner and Groceries tabs scroll as a whole**; from
  there up only their lists scroll. Fixed controls left too little room for the list on a
  phone, above all in landscape. The planner's column headers and the Undo bar stay in view.
- **DD-3: buttons are at least 48x48 px** in all these surfaces (F45 DD-5).
- **DD-4: the shell is `h-dvh`, not `h-screen`**, so a phone browser's toolbar does not cover the
  bottom of the app. Playwright has no such toolbar, so this one is not tested.
- **DD-5 (risk (b)): the scan flow runs on a stub camera** (`stubCamera`), so its later states are reached.
- **DD-6: no surface test writes to the shared database**: responses are rewritten and writes stubbed.
- **DD-7: harness.** `collectLayoutIssues` takes a selector to check one dialog, does not clip a
  fixed layer by the panes around it, and allows rows under a sticky bar.

- **DD-8 (owner, 2026-12-26): all seven days show without scrolling, in rows of one height.** Recipe
  titles are cut to two or three lines; the recipe panel shows them whole. The week selector and
  the Generate button share one line. A phone in landscape is too short for seven rows, so the
  planner still scrolls there, and also while an error message is shown.
- **DD-9 (owner, 2026-12-26): the navigation bar is at the bottom of the screen** below `lg`. It stays
  at the top on the kiosk and desktop.

## Verification (2026-12-26)
- pytest 1037 passed, 5 skipped; Vitest 54 files / 810 tests; typecheck and lint clean; build OK.
  One Vitest query changed: a day label now holds a short and a full name.
- `e2e/`: 124 of 124 passed in a cloud container that has no WebKit, so **`iphone-webkit` ran in
  Chromium with the iPhone 13 profile**.
- `surfaces.spec.ts` was also clean at 320x568, 360x640, 768x1024 and 1280x720, and at 844x390
  (landscape) apart from the seven-days check (DD-8).
- Merged locally with F46 (#79), the branch has no conflicts and the whole `e2e/` suite passes.

## Status
finished: false
- [ ] `npm run e2e` on a machine with WebKit.
