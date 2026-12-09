# Push Review: feature/grocery-engine

## Review 1
Generated: 2026-11-27 17:20
Comparison: origin/main a49e735602ba92398a066f93b95228f5556628b6..66c6fe1fb46c4874fc6834c91b9e6d54ddb19a7f
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
No injection, secrets or destructive operations. The generate endpoint uses parameterized ORM queries with typed date input, writes only GroceryListItem rows, and rolls back on IntegrityError. The known races and the date.max overflow are documented accepted limits.

#### 2. Correctness — PASS
The generation algorithm, loader, write application and unit-conversion changes are consistent with the F12 contract. No defects; the accepted limits are documented (dd-261127-008..013).

#### 3. Simplicity & Conciseness — PASS
- minor: `if delta <= 0: continue` in `plan_generation` is unreachable after `_round_delta`.
- minor: `_failures`, `_family_error`, `_convertible` and `_conversion_error` add indirection, and the convert_quantity try/except is duplicated.
- minor: `_display_unit` builds the error prefix eagerly on every cross-family call.

#### 4. Test Coverage — PASS
Every F12 Expected-end-state scenario is pinned.
- minor: no router test for the generate endpoint's 409 on a UNIQUE race during `_apply_plan`.

#### 5. Completeness & Cleanup — PASS
- minor: `grocery_generation.py` docstrings and comments cite bare plan labels ("Algorithm N", "DD-N"), which won't resolve once the plan is archived.
- minor: the `plan_generation` docstring wraps oddly after its Precondition sentence.
- minor (optional): the `# raise/reset always name a line the loader returned.` comment in `_apply_plan`.

#### 6. Consistency & Style — PASS
- minor: `_target_for`'s `zip(needs, reasons)` lacks `strict=True`, unlike its sibling `_failures`.

#### 7. Integration Risk — PASS
No schema change and no migration needed. The new route is additive, and the shared-helper changes are covered by tests.

#### 8. Error Handling & Silent Failures — PASS
Every except is narrow and recorded. The IntegrityError is rolled back and mapped to 409 with `from exc`.

#### 9. Type Design — PASS
- minor: `LineWrite` states its invariants only in the docstring.
- minor: `reason` is a free-form str; `reset`'s subset invariant lives only in the docstring.
- minor: `Amount.qty` and `ShortfallResult.amount` say non-negative only in the docstring.
- minor (optional): `_GenerationInputs` could be a frozen dataclass.

### To-Do: Required Changes

- [ ] **Remove the unreachable delta guard** — `backend/services/grocery_generation.py` (`plan_generation`) — Drop `if delta <= 0: continue` after `_round_delta`, which always returns a positive delta for a positive shortfall, or turn it into an assert.
- [ ] **Collapse the conversion-trial helpers** — `backend/services/grocery_generation.py` (`_failures`, `_family_error`, `_convertible`, `_conversion_error`, `_convert_total`) — Share one try/except helper around `convert_quantity`, and inline `_failures` as a zip over (need, reason).
- [ ] **Build the count-path error prefix lazily** — `backend/services/unit_conversion.py` (`convert_quantity`, `_display_unit`) — Format the "Cannot convert X to Y:" prefix only inside the raise branches.
- [ ] **Add a generate-endpoint UNIQUE-race test** — `backend/tests/test_grocery_generate_router.py` — Monkeypatch the flush to raise a UNIQUE IntegrityError and assert 409 with the retry-hint detail and no lines written.
- [ ] **Drop bare plan labels from service comments** — `backend/services/grocery_generation.py` — Keep each explanatory sentence but remove "Algorithm N" / "DD-N" labels. Keep dd-ledger ids only on accepted-limit comments.
- [ ] **Re-wrap the plan_generation docstring** — `backend/services/grocery_generation.py` — Re-wrap the paragraph after the Precondition sentence.
- [ ] **Make the `_target_for` zip strict** — `backend/services/grocery_generation.py` (`_target_for`) — Add `strict=True` to `zip(needs, reasons)`.
- [ ] **(Optional) Validate LineWrite invariants** — `backend/services/grocery_generation.py` (`LineWrite`) — Add a `model_validator(mode="after")` enforcing exactly one target, unit null iff product, and line_id null iff create.
- [ ] **(Optional) Type `reason` and non-negative amounts** — `backend/models/grocery_list_item.py`, `backend/services/grocery_generation.py` — If F13 branches on `reason`, make it a shared Literal or str Enum; add `ge=0` to `ShortfallResult.amount`.
- [ ] **(Optional) Freeze `_GenerationInputs`** — `backend/routers/grocery_items.py` — `@dataclass(frozen=True, slots=True)`.
