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

## Review 2
Generated: 2026-12-13 20:11
Comparison: origin/feature/grocery-restock 8b90cbbd0afb7bd1184be4b55c29d55feebbf3ec..d4c643c6439c7823a67b0a60ec9c9acf0ac769f1
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
The conditional UPDATE is parameterized and adds no new input surface.

#### 2. Correctness — PASS
The claim runs before `apply_update` and autoflush, is part of the single commit, and rolls back with it. `rowcount == 1` gates the restock correctly.

#### 3. Simplicity & Conciseness — PASS
- minor: the claim comment cites the ledger id and the overturn history.

#### 4. Test Coverage — PASS
- minor: the race tests use a product line only. A lost race on an ingredient line with restock fields is untested.
- minor: the `set_committed_value` seam depends on the router's use of `session.get`.

#### 5. Completeness & Cleanup — PASS
- minor: the same process-history comment as #3.

#### 6. Consistency & Style — PASS
The `== False  # noqa: E712` comparison matches existing code.

#### 7. Integration Risk — PASS
- minor: with SQLite's deferred transactions, a truly concurrent loser may get a "database is locked" 500 instead of a clean 200. That outcome is data-safe: the pantry is never restocked twice.

#### 8. Error Handling & Silent Failures — PASS
The losing request is a documented, tested no-op.

### To-Do: Required Changes

- [ ] **Trim the claim comment** — `backend/routers/grocery_items.py` (`update_grocery_item`) — Drop the dd-ledger id and the overturn history. Keep the explanations of "before apply_update dirties the instance" and rowcount.
- [ ] **Add a lost-race test for an ingredient line** — `backend/tests/test_grocery_items_router.py` — Repeat the race test on an ingredient line with `restock_product_id` and `restockQty`, and assert 200 with no second restock.
- [ ] **Consider `BEGIN IMMEDIATE` or a busy timeout for the check-off** — `backend/database.py` — If true concurrent writers ever surface "database is locked" 500s, set a SQLite busy timeout so the loser waits and matches 0 rows.

6b: 0 misses (Review 1's findings covered other code; this commit is new)
