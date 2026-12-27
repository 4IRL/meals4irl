# Swipe to edit and delete: Pantry + Utilities (F46)

## Summary
The edit and delete buttons are gone from Pantry and Utilities rows. On a touch device a swipe
takes their place, in an iPhone or an Android style; with a mouse, a "⋮" menu does. Built on F45's
branch (#78). META-PLAN § F46. Owner request, 2026-12-25: remove the buttons on both views,
swipe like chores4irl with both styles available as a user setting, and drop the Utilities
"Actions" header.

**Sizing.** M confirmed. Frontend only: no API, schema or dependency change.

## Decisions
- **DD-1: two styles, as in chores4irl.** `ios`: swipe left to reveal round Edit and Delete
  buttons, tap one. `android`: swipe right to delete, left to edit, with no tap; it acts after a
  quarter of the row's width, up to 120 px. Deleting always asks first, through the confirmation
  each list already had (Pantry's dialog, the inline "Delete …?" row).
- **DD-2: the style is saved per device** (`localStorage`, key `m4i.swipeStyle`), chosen at the
  top of Utilities. The app has no sign-in, so there is no current user to save it for; chores4irl
  keeps it on the user's account. Until one is picked it follows the device: Android phones
  get `android`, everything else `ios`. F42's login could move it to the account.
- **DD-3: a mouse gets a "⋮" menu** (chores4irl's `RowActionsMenu` pattern: arrow keys, Escape).
  "Touch" means `(pointer: coarse)`, the main pointer. The setting is hidden for a mouse.
- **DD-4: keyboard and screen reader on a touch device** use buttons that show on focus.
- **DD-5: Pointer Events and `touch-action: pan-y` instead of `react-swipeable`.** The browser
  keeps vertical scrolling and cancels the row's gesture itself, and no dependency is added.
- **DD-6: a revealed row closes** on a tap on it, a swipe back, or a touch anywhere else.
  It opens and closes past half the reveal width (chores4irl needs the full 120 px).
- **DD-7: Users and Meal Kinds edit and delete now work.** Their old buttons had no handlers.
  They edit and confirm inline like Rooms and Stores (`NamedRowList`), over the existing PUT
  and DELETE endpoints. The only user left cannot be deleted from the UI; F22 enforces its
  founder rule in the API.
- **DD-8: Restore and Attach barcode stay visible buttons**, being neither edit nor delete. An
  archived row does not swipe. So Pantry keeps its wide-screen "Actions" header.
- An inline edit or delete-confirm form replaces the row's content, and that row does not swipe.

## Verification (2026-12-25)
See the PR. `e2e/swipe-rows.spec.ts` covers both styles on every project; one of its tests sends
real touch input (Chromium only) to prove vertical drags scroll and horizontal ones swipe.

## Status
finished: false
- [ ] `npm run e2e` on a machine with WebKit (`iphone-webkit` ran in Chromium here).
- [ ] Try both styles on a real iPhone and a real Android phone.
