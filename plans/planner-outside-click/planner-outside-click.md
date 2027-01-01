# F21: a click beside a planner panel closes it

**Goal.** A click or tap outside the open recipe panel or meal picker closes it. It never did: the old handler looked up an
element id that does not exist.

## How it works

- `frontend/hooks/useOutsideClick.ts` finds the panel by a React ref, not by id. `PlannerPanel.tsx` is the box of both panels
  and uses it, so each panel closes itself through the setter its own X uses. Only one is open at a time, so this
  equals `closeAllPanels`; the editor that function also closes is a modal, and a modal pauses the hook.
- It acts on `click`, not on the press (open risk (a)). A swipe over the grid is no click, and the tapped cell has already
  ignored the click, so one tap never closes a panel and opens another meal.
- Whether a click counts is settled as it arrives. The click that opens a panel finds no listener yet; one that closes a dialog
  still finds the dialog open.
- Inside also counts: portals opened from the panel (React passes their events up), a drag that began inside, any click while a
  modal dialog is open, and the "Saved" toast lying over the picker.
- `Utils/_Utils.tsx` loses its copy of the old handler; its Escape handler stays.

## Decisions

Held: the owner has not answered; the built default can be flipped in the place named.

1. **Undo closes an open panel too (held; built: yes, it is outside like everything else).** The Undo itself runs at that
   first tap. Flip: `counts` in `useOutsideClick`.
2. **Tapping another meal only closes the panel (held; built: yes; a second tap opens the meal).** As the grid already
   behaves while a panel is open. Flip: `cellClickBool`.

The week arrows close the panel by changing the week, as before; that and the click outside end the same.

## Status

- [x] Hook, panel box, old handlers removed. Vitest for the hook, its portal included, and for the planner.
- [x] `e2e/outside-click.spec.ts` in a real browser: touch and mouse, keyboard, dialogs and a menu over a panel, a drag, a
  swipe, the week arrows and Undo. WebKit was not available on the build machine.
