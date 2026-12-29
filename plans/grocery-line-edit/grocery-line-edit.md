# F34 — Grocery line delete (delayed, with Undo) + qty edit

**Goal.** Every line on the Groceries tab can be deleted with a 15 s Undo, and its quantity
edited inline. Frontend only: no backend, schema or dependency change. Contract: the F34
section of `plans/META-PLAN.md`; the F11–F14 contracts stay as they are.

**Branch.** `feature/grocery-line-edit`.

**Sizing.** S, one session; the qty edit stays in this F-ID.

## Files
- `frontend/components/Groceries/_Groceries.tsx`: delete, pending DELETE, lock, row layout.
- `frontend/components/Groceries/GroceryQtyForm.tsx` (new): the inline quantity editor.
- `frontend/components/Groceries/GroceryAddForm.tsx`: `beforeAdd`, shared quantity parsing.
- `frontend/lib/groceries.ts`: `parseLineQty`, moved out of the add form.
- `frontend/api/groceryAPI.ts`: the DELETE uses `keepalive`.
- Tests: `Groceries.test.tsx`, `groceries.test.ts`, `groceryAPI.test.ts`,
  `e2e/grocery-line-edit.spec.ts`; one line in `CLAUDE.md`.

## Design
1. **One pending DELETE.** A delete hides the line, offers Undo and holds the line in a ref.
   Whoever claims the ref first (Undo, the 15 s timer, a newer action, leaving) decides its fate,
   so it is sent at most once and never after an Undo.
2. **Hidden, not removed.** The line stays in `lines` and is filtered out of the view by id, so a
   reload cannot bring it back. The id is un-hidden once the DELETE settles (SQLite may reuse it).
3. **Lock.** `rowWritePending` becomes a count of requests, since a timer's DELETE can overlap
   another action. An open restock dialog or quantity editor keeps its inputs usable during such
   a background DELETE, so the phone keyboard never closes mid-typing.
4. **404 on DELETE** means the line is already gone: treated as deleted.

## Decisions
- **D1 Deleted `generated` line the plan still needs** (held): the next generate adds it back.
  The alternative, a per-line "suppressed" flag, needs a `grocerylistitem` table rebuild.
- **D2 Qty edit** (held): stays in F34.
- **D3 Row controls** (held): tapping the quantity (with a pencil) opens an editor under the row;
  a trash button ends the row; the controls wrap to a second line on a phone.
- **D4 What ends a delete's Undo** (held): a check-off, another delete or a manual add sends the
  DELETE. A move or a qty save leaves the offer standing, as a move does today for a check-off.
- **D5 Failed DELETE** (held): the line comes back and the tab's status region names it.
- **D6 Leaving the tab** (held): sends the DELETE at once, as hiding the page does.
- **D7 Re-adding a just-deleted item** (held): the add form sends the DELETE and waits for it
  before its POST; otherwise the late DELETE would remove the re-added line.
- **D8 Check-off while that line's editor is open**: disabled, so a typed but unsaved quantity is
  never stocked as the old one.
- **D9 Tests**: Vitest plus one Playwright harness spec that never writes to the shared database.
- Applies U2 (Undo, no confirmation), U6 (locks), U7 (editor keeps its input and error), U9
  (Escape closes, focus returns), U11, U14 (48 px), U16 (own messages, trimmed input).

## Accepted
- A page killed with no `pagehide` never sends the DELETE; the line stays.
- Leaving the tab and returning before the DELETE lands can show the line until the next reload.
- Two devices editing one line: last write wins (C12).

## Verification
The `Verification` fact in META-PLAN, plus `npm run build`, and the tab viewed at 360 and 412 px.
