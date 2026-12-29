# Distinct default store color (F43)

## Summary
The Utilities tab's create row offers a color no store uses, so two stores share one only when the
user picks it on purpose; a picked duplicate shows a hint naming the store and can still be saved.
Frontend only. META-PLAN § F43. (Branch: `feature/default-store-color`; META-PLAN names
`feature/store-color-default`.)

## Files
- `frontend/lib/storeColors.ts` (new): palette, `nextStoreColor(stores)`,
  `storesUsingColor(stores, color, editedStoreId)`.
- `frontend/components/Utils/StoreManager.tsx`: derived default color, duplicate hint.
- Tests: `frontend/lib/__tests__/storeColors.test.ts`, `StoreManager.test.tsx`.

## Decisions
- **DD-1 Palette (held for the owner).** Nine colors, green `#2e7d32` still first. The Groceries tab
  prints the store name in white on the store color, so every color keeps 4.5:1 with white; that
  rules out bright yellows and pastels. Changing it is one array.
- **DD-2 Hint placement.** Inline text in the row (phones have no hover), always mounted as
  `role="status"` and tied to the picker by `aria-describedby` (U8, U13).
- **DD-3 Delete resets a hand-picked color (held).** Yes, as META-PLAN's expected end state says.
  Flip by removing one line in `handleDeleteConfirm`.
- **DD-4 Past the palette (held).** Of 360 hues at one saturation and lightness (also 4.5:1 with
  white), take the one farthest in RGB from every color in use.
- **DD-5 Helper location (held).** `frontend/lib/`, with the other pure helpers.
- **DD-6 Hint wording and trigger (held).** "Color already used by Aldi, Costco", shown whenever the
  row's color matches another store, so also on opening an edit row that already shares a color.

The default is derived (`pickedColor ?? nextStoreColor(stores)`), not copied into state, so it
follows every change to the store list; only an add or a delete clears a picked color.

Accepted: until the stores have loaded, or after a failed load, the used colors are unknown and the
default is the first palette color.

## Steps
- [x] Helper and unit tests.
- [x] StoreManager default, hint and component tests.
- [x] Verification fact, build, and a look at 360 px and 412 px.
