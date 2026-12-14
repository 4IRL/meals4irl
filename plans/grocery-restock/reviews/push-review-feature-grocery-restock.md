# Push Review: feature/grocery-restock

## Review 1
Generated: 2026-12-13 19:18
Comparison: origin/main d7ed1b46bc620e63f1cd0605fad442ed0d84a1ab..0a3fc35d54c752975cadffcebe1541b7296370cf
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
No injection, secret, XSS or destructive-operation issues. Queries go through the ORM with bound parameters, and the restock inputs are validated.

#### 2. Correctness — PASS
The restock and reversal logic, the flush ordering and the client check-off flow are correct.
- minor: `restock_product_id` is not checked against the line's ingredient. Only the dialog's filtering keeps the pairing sane.
- minor: restock fields sent on an already-checked line are ignored, and the response is still a 200.

#### 3. Simplicity & Conciseness — PASS
- minor: `StockRowState.room_id` and `RestockPlan.room_id` are never read.
- minor: `_drop_restock_record` and `_reverse_restock` fetch the same UNIQUE record in two different ways: a loop over `.all()` and a `.first()`.
- minor: the DD-2 comments in `create_grocery_item` and `_apply_plan` cite plan IDs.
- minor: the check-off flow is spread across several callbacks in `_Groceries.tsx`.
- minor: `includePantryEntry={false}` still submits placeholder pantry fields.

#### 4. Test Coverage — PASS
- minor: there is no test for a restock whose chosen Product already has a stale record on another line.

#### 5. Completeness & Cleanup — PASS
- minor: `plan_reversal`'s docstring has one irregularly wrapped line.

#### 6. Consistency & Style — PASS
- minor: the same docstring wrap.

#### 7. Integration Risk — PASS
- minor: the request mixes `restock_product_id` (snake_case FK) with `restockQty`. This matches the repo's FK naming convention.

#### 8. Error Handling & Silent Failures — PASS
- minor: restock fields on a non-transition PUT are dropped silently.
- minor: Undo with no record returns silently.
- minor: a bare `assert` guards each pantry-row lookup.
- minor: the 409 does not name `restock_product_id`.

#### 9. Type Design — PASS
- minor: the prior-fields-NULL-iff-created invariant is enforced only in the docstring and in `plan_reversal`.
- minor: `RestockPlan` can represent `kind`/`pantry_item_id` combinations that contradict each other.

### To-Do: Required Changes

- [ ] **Drop the unused `room_id` from `StockRowState` and `RestockPlan`** — `backend/services/pantry_restock.py`, `backend/tests/test_pantry_restock.py` — Remove the field, or have the router's create branch read `plan.room_id`.
- [ ] **Unify the PantryRestock lookup** — `backend/routers/grocery_items.py` — Use one helper that returns `.first()` for the UNIQUE `grocery_item_id` in both `_drop_restock_record` and `_reverse_restock`.
- [ ] **Rewrap `plan_reversal`'s docstring** — `backend/services/pantry_restock.py` — Hard-wrap the overlong "A created row is archived…" line.
- [ ] **Replace the bare asserts on pantry-row lookups** — `backend/routers/grocery_items.py` (`_restock`, `_reverse_restock`) — Raise an HTTPException or a clear RuntimeError that names the ids, instead of `assert`.
- [ ] **Name the restock product in the 409 detail** — `backend/routers/grocery_items.py` — Return something like "Restock product does not exist." for an unknown `restock_product_id`.
- [ ] **Decide whether to check the restock Product against the line's ingredient** — `backend/routers/grocery_items.py` — Either reject a Product whose `ingredient_id` differs from the line's, or document that any Product is allowed (the dialog lets you search all Products).
- [ ] **Consider signalling ignored restock fields** — `backend/routers/grocery_items.py` — Restock fields sent on an already-checked line currently return a 200 with no effect (by spec). Optionally log the case, or document it in the API comment.
- [ ] **Drop the plan-ID references from the DD-2 comments** — `backend/routers/grocery_items.py` (`create_grocery_item`, `_apply_plan`) — Reword the comments without "DD-2".
- [ ] **Add a stale-record-on-another-line test** — `backend/tests/test_grocery_items_router.py` — Check off two lines that restock the same Product, Undo one, and assert that only its qty is reversed.
- [ ] **Consider tightening `RestockPlan`** — `backend/services/pantry_restock.py` — Use a discriminated union (create vs update) so an update always carries a `pantry_item_id`.
- [ ] **Consider simplifying the dialog callbacks** — `frontend/components/Groceries/_Groceries.tsx`, `frontend/components/Pantry/ScanModal/ProductCreateForm.tsx` — Consolidate the check-off callbacks, and drop the placeholder pantry fields when `includePantryEntry` is false.
