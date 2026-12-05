# Review: Store Manager (F19)

## Review — 2026-12-04
Plan snapshot: /home/rmila/Code/meals4irl plans/store-manager/store-manager.md blob e758b57955d8fdff8dead0b77051899f951e58a3

### Summary
The plan is sound and matches the code. Two majors are real gaps: the Utils tab clips anything past
the viewport, so a fourth card would be unreachable, and two 404 tests pass before the router exists.
The merge-gate manual check also wrote to live Products. All are fixed below; proceed after this pass's edits.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 3 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 2 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 3 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 3 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 2 major, 4 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 2 major, 3 minor |

### Findings

#### Major (should fix)
- **[Step 4] StoreManager rendered below RoomManager is clipped out of reach** _(Subagent #6)_: `_Utils.tsx`'s
  column is `h-full flex flex-col overflow-hidden` inside M4I.tsx's `overflow-hidden` `<main>`; nothing scrolls,
  so a fourth card past the viewport is cut off. → DD-1.
- **[Manual checks] Manual check writes to live household data** _(Subagent #6)_: attaching a store to an
  unnamed real Product on `M4I.db` leaves a test Store and a modified Product. → DD-2.
- **[Step 1] PUT/DELETE missing-id tests pass before the router exists** _(Subagents #3, #5)_: Starlette's own
  404 `{"detail": "Not Found"}` satisfies a status-only assertion, so the Red gate is wrong. Mechanical.
- **[Step 3] Edit test changes both fields, hiding wrong edit seeding** _(Subagent #5)_: a rename-only edit
  that silently recolors would pass. → DD-3.

#### Minor (nice to fix)
- **[Step 1] GET/PUT/DELETE by id omit `response_model=StorePublic`** _(Subagents #1, #2)_. Mechanical.
- **[Step 1] `func` imported from sqlmodel; the precedent (`routers/grocery_items.py`) uses `from sqlalchemy import func`** _(Subagent #4)_. Mechanical.
- **[Step 1] GET /stores/ order not asserted** _(Subagent #5)_. Mechanical.
- **[Step 1] Backend accepts blank/untrimmed names** _(Subagent #6)_. → DD-4.
- **[Step 2] One-line `StoreBase` sketch comments out its closing brace** _(Subagents #1, #2)_. Mechanical.
- **[Step 3] Sort order, create failure and keep-color untested** _(Subagent #5)_. → DD-5.
- **[Step 5] Stale-comment gate covers only store.py; empty-grep gates exit 1 on pass** _(Subagents #3, #5, #6)_. Mechanical.

#### Descriptive (deferred to final cleanup)
- [Step 1] Drop the `containerUnit` research hedge (`gal` is valid) and the unused `session` fixture mention _(Subagents #3, #4, #5, #6)_.
- [Research Findings] Name the existing `frontend/components/shared/ColorPicker.tsx` (react-color) as the known alternative DD-1 passed over _(Subagents #1, #4)_.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 1: pin `{"detail": "Store not found."}` on the PUT and DELETE missing-id tests
- [x] Step 1: `response_model=StorePublic` on GET/PUT/DELETE by id
- [x] Step 1: `from sqlalchemy import func`; `from sqlmodel import Session, select`
- [x] Step 1: `test_get_stores_lists_all` POSTs `Whole Foods` then `Aldi` and asserts names `["Aldi", "Whole Foods"]`
- [x] Step 2: write `StoreBase` across several lines like `RoomBase`
- [x] Step 5: `grep -rn "No store router" backend` prints nothing; note exit 1 is the pass for empty-grep gates

### Design Decisions (awaiting user input)

#### DD-1: [Step 4] Keep StoreManager reachable in the Utils tab
**Context:** the Utils column clips overflow; a fourth card would be cut off.

| # | Option | Trade-off |
|---|---|---|
| 1 | Change `_Utils.tsx`'s inner wrapper `overflow-hidden` → `overflow-y-auto` so the tab scrolls | One-class change; the whole tab scrolls like any long settings page |
| 2 | Put StoreManager somewhere else (side-by-side grid) | Layout redesign |
| 3 | Accept clipping | Store manager unreachable on small screens |

**Labels:** kind=dd category=ux-convention reversible=yes rework=low · Recommended: 1

**Chosen:** Option 1 (assumed: dd-policy, dd-261204-005)

#### DD-2: [Manual checks] Live-data writes in the merge-gate manual check

| # | Option | Trade-off |
|---|---|---|
| 1 | No live product writes: add/edit/delete a throwaway "Test Store" only; delete-409 is proven by tests | Leaves no residue |
| 2 | Named write + cleanup with a backup first | Exercises 409 live; touches real data |

**Labels:** kind=dd category=data-schema reversible=yes rework=low · Recommended: 1

**Chosen:** Option 1 (asked, dd-261204-006)

#### DD-3: [Step 3] Edit-mode seeding untested

| # | Option | Trade-off |
|---|---|---|
| 1 | Add a rename-only edit test: change only the name, assert `updateStore(1, { name: 'Costco Wholesale', color: '#2e7d32' })`; and open edit on Aldi after cancelling Costco and assert the color input shows `#1e40af` | Catches stale/default seeding |
| 2 | Keep as is | Silent recolor can ship |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Option 1 (assumed: dd-policy, dd-261204-007)

#### DD-4: [Step 1] Blank or untrimmed store names

| # | Option | Trade-off |
|---|---|---|
| 1 | Accept and note | No model change |
| 2 | Strip + non-blank validator on StoreCreate/StoreUpdate (422), with tests | API enforces clean names |

**Labels:** kind=dd category=data-schema reversible=yes rework=low · Recommended: 1

**Chosen:** Option 2: strip + non-blank validator (asked, dd-261204-008)

#### DD-5: [Step 3] Sort order, create failure and keep-color untested

| # | Option | Trade-off |
|---|---|---|
| 1 | Assert rendered order (Aldi before Costco), add a create test whose `createStore` rejects with `new APIError('Store already exists.', 409)` and shows it, and assert the color input keeps `#aa0000` after a successful add | Small, catches real regressions |
| 2 | Leave as is | Gaps stay |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Option 1 (assumed: dd-policy, dd-261204-009)

---

### Verdict
[ ] Ready to proceed as-is
[x] Proceed after minor fixes
[ ] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | Ordering + Integration read routers/grocery_items.py, recipe_kinds.py |
| Type annotations | [x] | Correctness read models/store.py, MealPlanTypes.ts |
| Error handling (status codes, exceptions, user feedback) | [x] | Full-Stack read baseAPI.ts, RoomManager.tsx, app.py handler |
| Test coverage (happy path, sad path, edge cases) | [x] | Verification read conftest.py, RoomManager.test.tsx, roomsAPI.test.ts |
| Breaking changes (API contracts, shared state, DB schema) | [x] | No schema change; Completeness read M4I.tsx/_Utils.tsx layout |
| Config consistency (env vars, requirements pins, lint rules) | [x] | No new packages |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | Integration read CLAUDE.md |

## Review — 2026-12-04 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/store-manager/store-manager.md blob 6b60d6615488455d9f475574e7b3a1d5f147cd2f

### Summary
Pass 2 is clean: 0 critical and 0 major findings. Pass 1's fixes held, and every reviewer passed. The
remaining minors are applied below. The plan is ready for implementation.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 0 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 1 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 1 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 3 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 1 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 3 minor |

### Findings

#### Minor (nice to fix)
- **[DD-3/Step 1] Name validator also runs on responses** _(Subagents #2, #4, #6)_: `StorePublic` inherits
  `StoreBase`, so response validation runs the strip + non-blank validator on reads too. The live `store`
  table has 0 rows (read-only check of `M4I.db`, 2026-12-04), so no stored row can fail it, and CLAUDE.md's
  value-normalizing script rule has nothing to normalize. This is a prose correction, not a choice. Mechanical.
- **[Step 3] Header, count and empty-state markup, and mock resolutions, only implied** _(Subagent #6)_. Mechanical.
- **[Step 3] Edit and delete-confirm modes not mutually exclusive** _(Subagent #4)_. Mechanical.
- **[Steps 2, 4] Lint/typecheck missing from the per-step Verify boxes** _(Subagent #3)_. Mechanical.
- **[Step 3] Missing re-sort after create/edit not caught** _(Subagent #5)_. → DD-1.

#### Descriptive (deferred to final cleanup)
- Manual checks: delete a leftover `Test Store` first; retitle as a reference for the merge-gate brief, which `/run-feature` builds from the diff.

### To-Do: Mechanical Fixes (auto-applied)
- [x] DD-3 / Step 1 prose: the validator also runs on responses; the live store table is empty
- [x] Step 3 Green: header, count span, empty state; Red: createStore/updateStore mock resolutions
- [x] Step 3 Green: edit start clears `confirmDeleteId`; delete request clears `editingId`
- [x] Steps 2 and 4 Verify: add `npm run lint` (and typecheck for Step 4)

### Design Decisions (awaiting user input)

#### DD-1: [Step 3] Order-sensitive add and edit tests

| # | Option | Trade-off |
|---|---|---|
| 1 | Add test creates a store that sorts first (e.g. `Albertsons`) and asserts it renders before Aldi; a rename-and-reorder test renames Costco to `Acme` and asserts `Acme` renders before Aldi | Catches a missing re-sort |
| 2 | Leave as is | Missing re-sort passes |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1

**Chosen:** Option 1 (assumed: dd-policy, dd-261204-010)

### Verdict
[ ] Ready to proceed as-is
[x] Proceed after minor fixes
[ ] Requires changes before proceeding

### Descriptive cleanup: 3 fixed, 0 dropped
(Pass 1 descriptive items folded into Pass 1's fix run; Pass 2's Manual-checks items fixed with the Pass 2 minors. Anchor lint: 0 problems.)

Pass 2 clean (0 critical, 0 major executable/external). Plan is ready for implementation.

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| DD-3 prose said the name validator runs only on create/update; StorePublic inherits it | minor | step-5f:dd-application | fix_regression | Pass 1 DD applier did not trace StoreBase's inheritors (self-check 6) | yes | not logged (review_due: critical only) |

Other Pass 2 minors (header/mock detail, mode exclusivity, per-step lint, re-sort tests) were not logged: minor, no open unit + cause_class pair.

6b: 0 misses (no critical/major Pass 1 Correctness or Integration finding asserted a wrong fact about existing code).
