# Mobile layout fixes: Pantry rows + Utilities pane (F45)

## Summary
On a phone, Pantry buttons covered the row text and ran off the screen, and Utilities buttons
covered the names. This plan reworks both layouts, settles the app-wide button styling behind
part of the problem, and removes F45's four `KNOWN_DEFECTS` entries. META-PLAN § F45.

**Sizing.** S confirmed: layout classes in five components, one stylesheet, one new spec. No
behavior, API or data change, and no split trigger.

## Findings
- `frontend/index.css`'s element rules (`button { background-color; padding; border }`) were
  un-layered, so they beat every Tailwind utility: `bg-indigo-600`, `p-2` and `border-*` on
  buttons never applied. On a light-scheme device its media query also made buttons near-white
  with white text.
- Pantry used six equal columns at every width; Utilities used `grid-cols-5` for two or three cells.
- The Pantry list had a fixed 400 px height inside an `overflow-hidden` pane, so on a phone
  the last rows were cut off and could not be scrolled to.

## Decisions
- **DD-1 (risk (a)): text wraps, never truncates.** Similar products and stores often differ at
  the end of the name. An unbroken long word breaks (`break-words` + `min-w-0`).
- **DD-2: Pantry rows are cards below Tailwind's `xl` (1280 px) and a table from there up.** A
  card has the grocery-cart button at the left of the name and details, then the other buttons on their
  own line. The table needs about 900 px for its fixed columns, so `lg` is too narrow. Only
  classes change; the DOM is the same at every width.
- **DD-3: the row's Edit button moves from the Quantity cell to the Actions cell**, at every
  width, so all row actions sit together (F46 puts them behind a swipe).
- **DD-4: Utilities rows are flex rows like the Room and Store managers**: the name takes the free
  width and the buttons sit at the right edge.
- **DD-5: buttons in both panes are at least 48×48 px** (`min-h-12 min-w-12`, the repo's
  existing touch-target size).
- **DD-6 (risk (c)): the base element rules move into `@layer base`, and the light-scheme block is
  removed with `color-scheme: dark`.** The app has only a dark theme. Buttons app-wide now show
  the colors and padding their classes ask for (indigo, gray, red), in either scheme. Buttons
  with no background class keep the dark default.
- **DD-7: the Pantry list scrolls within the space left on screen** in place of the fixed 400 px.
- **DD-8 (owner, 2026-12-25): "Add to Grocery List" is the first cell of every Pantry row**, shown
  as the Groceries tab's cart icon; the text stays as its accessible name and tooltip. The cell
  is kept empty when the button is hidden (already listed, or archived), so rows stay aligned.

## Steps
- [x] Layer the base rules and drop the light block in `frontend/index.css`.
- [x] Rework `Pantry/_Pantry.tsx` and `Pantry/PantrySearchBar.tsx`.
- [x] Rework `Utils/_Utils.tsx`, `Utils/RoomManager.tsx` and `Utils/StoreManager.tsx`.
- [x] Remove the four F45 entries from `e2e/support/known-defects.ts`.
- [x] Add `e2e/row-layout.spec.ts`: long and unbroken names (rewritten in the API responses, so
  the shared database is untouched), no text under a button, 48 px targets, the last Pantry
  row reachable, the managers' edit and delete-confirm rows, and button colors in both schemes.
- [x] Run all suites. One Vitest markup assertion changed, for DD-8: the
  Pantry cart button now has an icon and a tooltip in place of its text.

## Verification (2026-12-25)
- pytest 1037 passed, 5 skipped; Vitest 54 files / 810 tests; typecheck and lint clean; build OK.
- `e2e/`: run in a cloud container that has no WebKit, so **`iphone-webkit` ran in Chromium with
  the iPhone 13 profile**. 78 of 79 passed. The other, Meals on `android-chromium`, reports the
  Dinner header off-screen; it fails the same way there without this change (F47's defect, which
  `KNOWN_DEFECTS` lists only for `iphone-webkit`).
- Pantry and Utilities also had no layout issues at 320, 360, 390, 664 (landscape), 768, 1024 and
  1280 px wide.
- Screenshots: `npm run e2e` writes `e2e-results/screenshots/<project>/{pantry,utilities}.png`.

## Status
finished: false
- [ ] `npm run e2e` on a machine with WebKit.
