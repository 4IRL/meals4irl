# Review: Restock on check-off (F14)

## Review — 2026-12-13
Plan snapshot: /home/rmila/Code/meals4irl-wt-grocery-restock plans/grocery-restock/grocery-restock.md blob a1017e49f5e4bf7f3fb75c2bbcbb28ca9eb43dfd

### Summary
The design holds, but Step 4's restock-record handling has an executable defect. A
delete-then-add in one flush trips UNIQUE, and a stale record can make Undo reverse an earlier
purchase. Step 7's dialog wiring and Step 8's fixture facts are underspecified or wrong. Needs
changes: all were applied below (mechanical fixes plus DD-1 to DD-12).

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 1 major, 9 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 3 major, 1 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 1 major, 6 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 12 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 4 major, 7 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 6 major, 8 minor |

### Findings

#### Major (should fix)
- **[Step 4] Delete-then-add of the `pantryrestock` record trips UNIQUE(grocery_item_id)** _(#2, #5, #6)_:
  SQLAlchemy's unit of work runs INSERTs before DELETEs within one flush (verified with the
  backend venv in a scratch script: `IntegrityError UNIQUE constraint failed`). A flush is needed
  between the delete and the add.
- **[Step 4] A stale record lets Undo reverse an earlier purchase** _(#2, #6)_: re-add or reset, then
  "Check off only", then Undo reverses the old record. → DD-3.
- **[Step 4] Unknown `restock_product_id` 409 raised after `apply_update` with no rollback** _(#1, #5)_:
  the shared test session keeps `checked=True`. → DD-1.
- **[Step 4] `apply_update` takes a model, not a dump; `setattr` of a restock field raises
  ValueError (500)** _(#1, #2, #3, #4, #6)_ → DD-4, DD-5.
- **[Step 4] The generate-reset-then-recheck test is unbuildable as described** _(#5)_: a restock that
  covers the need is never reset. Use a qty-1 manual line against `_seed_sauce` (50 fl oz need,
  24 fl oz Product).
- **[Step 8] Fixture facts are wrong** _(#4, #5)_: the default mock lists `sauceItem` (room 2) and
  `beansItem` (no room), so N is 1. The archived-exclusion test needs a room-less archived row.
  (#6 claimed N=2; checked against `Pantry.test.tsx`'s `beforeEach`: N=1.)
- **[Step 6] Frontend steps commit without typecheck or lint** _(#3)_.
- **[Step 7] Dialog wiring underspecified** _(#6, #4)_: error routing, `pending` across the
  create-then-PUT sequence, and the return to the picker. → DD-7 plus a mechanical spec.
- **[Step 7] `ProductCreateForm`'s required props (`rooms`, `ingredients`, `saving`, `onCancel`)
  are not supplied** _(#1, #2, #3, #4, #6)_.
- **[Human checks] The live `M4I.db` is not in this worktree, and the phone checks write live
  data** _(#6, safety)_ → DD-11. The deferred F13/F12 click-through must run on `main` (pre-F14).

#### Minor (nice to fix)
- **[Step 8]** `pantryItems` does not exist; the state is `pantry` _(#1, #4, #5)_.
- **[Step 2]** The reversal formula omits `listed=True` for the priorListed branch _(#1)_; the
  service should take a plain input model → DD-6.
- **[Step 7]** The backdrop pattern is `ConfirmDialog`'s, not `AttachBarcodeModal`'s
  _(#1, #4, #5)_ → DD-10. No flour-linked Products exist in the test mock _(#1, #5)_. The
  negative status assertion becomes vacuous _(#3, #5)_. The catalog may be loading or failed
  → DD-8. 48 px targets → DD-9.
- **[Step 4]** The test-helper copy collides with existing helper names → DD-2. Which Red tests
  legitimately pass already _(#5)_.
- **[Step 5]** The asserted URL is `/api/grocery_item/5` _(#5)_; the step lacks lint _(#3)_.
- **[Step 1]** The `id` primary key is missing _(#4)_; Steps 1 and 3 should run the full backend
  suite _(#3)_.
- **[Step 9]** CLAUDE.md's Layout services list needs `pantry_restock.py` _(#4)_.
- **[Design]** `expiryDate` is unaddressed → DD-12.

#### Descriptive (deferred to final cleanup)
- Step 10 cites an "Expected end state" section the plan lacks _(#3, #5)_.
- Missing test files for Step 6 _(#1)_.
- The fold-back invariant-12 note should state the copy-then-rename order _(#6)_.
- Undo of a created row leaves the generation ranking bumped _(#6)_.
- The F12 gap claim should also cover unlinked or unconvertible Products _(#6)_.

### To-Do: Mechanical Fixes (auto-applied)
Applied by one consolidated fixing subagent, together with the DD choices (the fixes overlap the
same Step 4 and Step 7 text, so parallel fixers would collide).
- [x] Step 4: flush between the record delete and the new record add (combined with DD-3)
- [x] Step 8: `pantry.filter`, N=1, and a room-less archived row in the exclusion test
- [x] Step 7: `ProductCreateForm` gets `rooms={[]} ingredients={[]} saving onSubmit onCancel sameNameMatch`
- [x] Step 2 / Spec rules: `listed=True` on the priorListed reversal
- [x] Step 7: flour-linked Products in the dialog describe's mock; every status assertion
  enumerated, the negative one included
- [x] Step 6: new test files named
- [x] Steps 1, 3, 5, 6, 8: full gates per commit
- [x] Step 1: `id` primary key
- [x] Step 4: buildable reset-then-recheck numbers; which Red tests are regression guards
- [x] Step 5: `/api/grocery_item/5`
- [x] Step 7: dialog wiring spec (pending, create-then-fail return)
- [x] Step 9: CLAUDE.md Layout services list
- [x] Human checks: the F13/F12 items on `main` before the branch

### Design Decisions

#### DD-1: [Step 4] Where the unknown-product 409 is raised
| # | Option | Trade-off |
|---|---|---|
| 1 | Validate before `apply_update` | nothing is dirty when it raises |
| 2 | `session.rollback()` then raise | mirrors the IntegrityError path |

**Labels:** kind=dd category=error-handling reversible=yes rework=low · Recommended: 1
**Chosen:** Validate before applying any field (user, dd-261213-060)

#### DD-2: [Step 4] Location of the "generate no longer resets" test
| # | Option | Trade-off |
|---|---|---|
| 1 | `test_grocery_generate_router.py` | helpers already there |
| 2 | Copy the helpers, renamed | duplication |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** test_grocery_generate_router.py (assumed: dd-policy, dd-261213-061)

#### DD-3: [Step 4] Clearing a stale `pantryrestock` record
| # | Option | Trade-off |
|---|---|---|
| 1 | Drop on every false→true check-off | one place |
| 2 | Drop in the re-add and reset paths | two more write paths |
| 3 | Accept as a prose note | silent pantry loss possible |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1
**Chosen:** Drop on every false→true check-off (user, dd-261213-062)

#### DD-4: [Step 4] Keeping the restock fields off the ORM row
| # | Option | Trade-off |
|---|---|---|
| 1 | `exclude=` keyword on `apply_update` | keeps the convention |
| 2 | Inline setattr loop | router stops using `apply_update` |

**Labels:** kind=dd category=naming-structure reversible=yes rework=low · Recommended: 1
**Chosen:** `exclude=` keyword on apply_update (user, dd-261213-063)

#### DD-5: [Step 3] The transient 500 between the Step 3 and Step 4 commits
| # | Option | Trade-off |
|---|---|---|
| 1 | Move the exclusion into Step 3 | every commit consistent |
| 2 | Accept as a prose note | transient 500 |
| 3 | Merge the steps | larger step |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1
**Chosen:** Move the exclusion into Step 3 (user, dd-261213-064)

#### DD-6: [Step 2] `plan_reversal` input type
| # | Option | Trade-off |
|---|---|---|
| 1 | Plain `RestockRecord` BaseModel | matches the service precedent |
| 2 | ORM `PantryRestock` row | fewer types |

**Labels:** kind=dd category=naming-structure reversible=yes rework=low · Recommended: 1
**Chosen:** Plain RestockRecord BaseModel (user, dd-261213-065)

#### DD-7: [Step 7] Check-off error routing
| # | Option | Trade-off |
|---|---|---|
| 1 | Return the message; callers route it | no flags |
| 2 | `errorTarget` parameter | branch inside |

**Labels:** kind=dd category=error-handling reversible=yes rework=low · Recommended: 1
**Chosen:** Return the message; callers route it (user, dd-261213-066)

#### DD-8: [Step 7] The dialog while the catalog is loading or failed
| # | Option | Trade-off |
|---|---|---|
| 1 | "Loading products…" / "Couldn't load products." + Retry; Check off only stays | U8 |
| 2 | Accept | false empty state |

**Labels:** kind=dd category=ux-convention reversible=yes rework=low · Recommended: 1
**Chosen:** Loading / failed message with Retry (assumed: dd-policy, dd-261213-067)

#### DD-9: [Step 6] 48 px targets on the reused picker and form buttons
| # | Option | Trade-off |
|---|---|---|
| 1 | `min-h-12` on `ProductPicker` rows, its New product button and `ProductCreateForm` Save/Cancel | also enlarges them in the scan modal |
| 2 | The dialog's own buttons only | U14 gap |

**Labels:** kind=dd category=ux-convention reversible=yes rework=low · Recommended: 1
**Chosen:** min-h-12 on the reused buttons (assumed: dd-policy, dd-261213-068)

#### DD-10: [Step 7] Dialog backdrop pattern and tests
| # | Option | Trade-off |
|---|---|---|
| 1 | `ConfirmDialog`-style backdrop + an inside-click-does-not-cancel test | catches bubbling |
| 2 | A backdrop-click test only | weaker |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** ConfirmDialog backdrop plus inside-click test (assumed: dd-policy, dd-261213-069)

#### DD-11: [Human checks] Which database the merge-gate checks use (safety)
| # | Option | Trade-off |
|---|---|---|
| 1 | A throwaway online-backup copy in the worktree, schema diffed, deleted after | live data untouched |
| 2 | The live DB after merge only | real writes to undo by hand |

**Labels:** kind=dd category=security-safety reversible=costly rework=low · Recommended: 1
**Chosen:** Throwaway copy of the live DB in the worktree (user, dd-261213-070)

#### DD-12: [Design] `expiryDate` on restock
| # | Option | Trade-off |
|---|---|---|
| 1 | Leave it untouched | the user edits it from the row |
| 2 | Clear on restore, with a prior column | more schema |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1
**Chosen:** Leave expiryDate untouched (user, dd-261213-071)

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3 read eslint.config.js, shared/tsconfig*.json; the dead `apply_update` import is avoided by DD-4 |
| Type annotations | [x] | #1 read the models, `_utils.py` and the services |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced PUT → APIError → rowError/undoError |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 dry-ran pytest/vitest; throwaway probes deleted |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6 read the rebuild scripts, `database.py` and META-PLAN |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4: no new packages |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 read CLAUDE.md and the invariants |

#### Self-check evidence (pass 1, consolidated applier)
| Edit | Check | Input | Result |
|---|---|---|---|
| Step 4 reset-then-recheck numbers | 1 run what landed | `_seed_sauce` + 1 listed container + checked qty-1 line | throwaway probe (deleted): reset → qty 2.0 |
| DD-6 conversion | 1 | `RestockRecord.model_validate(row, from_attributes=True)` on a SQLModel row | validated OK (pydantic 2.11.7, sqlmodel 0.0.14) |
| DD-4 exclude | 1 | `model_dump(exclude_unset=True, exclude=frozenset)` | excluded field dropped |
| DD-11 | 6 trace | `.gitignore` `*.db*`; `database.py` resolves `M4I.db` beside itself | confirmed |
| Stale text | 7 propagate | grep `pantryItems`, `No room (2)`, the old apply_update prose, `line.ingredient!` | no hits |
| Whole plan | 1 | anchor lint | 0 problems |
| Gate commands | 3 live state | named backend and vitest files | 108 passed / 227 passed |
| Deviations | 5 | archived id 16 (14 is used by `candleItem`); flour unit `lbm` (`lb` is not in `containerUnitOptions`) | applied |

## Review — 2026-12-13 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl-wt-grocery-restock plans/grocery-restock/grocery-restock.md blob 2908e34dd0655c05a2b09527f8789ce95d42a382

### Summary
Pass 1's fixes held; no critical findings. Four majors remained: the create form's Save skipped
the "Containers bought" validation (a blank count created a Product and then 422'd), the U6
"every button disabled while pending" test could not pass against the reused picker and form,
the merge-gate copy and delete commands used relative database paths that hit the live
database if run from the main checkout, and the post-merge first startup had no backup or
revert note. All findings were applied below (mechanical fixes plus P2 DD-1 to DD-10).

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 2 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 1 major, 3 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 3 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 4 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 1 major, 6 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 3 major, 1 minor |

Recounted from the pass-2 JSON: the counts match. Anchor lint on the snapshot: 0 problems.

### Findings

#### Major (should fix)
- **[Step 7] The create form's Save never validates "Containers bought"** _(#6, #2; #1 and #4 as
  minor)_: a blank or 0 count POSTs the Product, then PUTs `restockQty` 0 or NaN (null) and
  422s, breaking U16. #4 also noted that `ProductCreateForm`'s `onSubmit` is typed `void`, so the
  dialog never saw `onCreateAndStock`'s result. → P2 DD-1 (with a `submitCreate` wrapper).
- **[Step 7] The U6 "dialog's buttons are disabled while pending" test cannot pass** _(#5)_:
  `ProductPicker` takes no `disabled` prop and `ProductCreateForm` locks only Save, so a second
  product tap sends a second PUT. → P2 DD-3.
- **[Human checks] Relative `backend/M4I.db` paths in the copy, schema and `rm` commands**
  _(#6, safety)_: run from the main checkout, `rm backend/M4I.db*` deletes the live database and
  its backup. → P2 DD-8.
- **[Human checks] No invariant-3 backup or revert note for the post-merge first startup**
  _(#6; #4 as minor)_: the first start on `main` creates `pantryrestock` on the live database.
  → mechanical.

#### Minor (nice to fix)
- **[Step 7]** The count's `noValidate` form either nests `ProductCreateForm`'s `<form>` or
  reloads the page on Enter _(#1, #2, #4)_ → P2 DD-2. The count field has no stated label
  association _(#5)_ → folded into P2 DD-2.
- **[Step 7]** "`handleCheckOff` never sets `rowError` itself" reads as dropping today's
  `setRowError(null)`, which the existing 'clears the row error…' test needs _(#2, #3)_ →
  mechanical.
- **[Step 7]** The create view's Cancel and same-name "Use" are untested _(#5)_ → P2 DD-6.
- **[Step 6 / Step 7]** The `min-h-12` targets have no class assertion _(#5)_ → P2 DD-7.
- **[Step 6]** The preferred-first Red test needs name order to differ from preferred order
  _(#5)_ → mechanical.
- **[Step 4]** The product-line 422 test names no body; without `checked: true` the model's 422
  fires, not the router's message _(#2)_ → mechanical.
- **[Step 4]** `_restock` builds the record from "the plan's fields", but `RestockPlan` has no
  `qtyAdded` _(#3)_ → mechanical.
- **[Step 4]** The room-R test needs a seeded `Room` _(#4)_ → mechanical.
- **[Step 4]** The Undo and stale-record tests pass in Red when they compare only the final state
  _(#5)_ → P2 DD-4.
- **[Step 4]** No test covers restock fields on a non-transition PUT _(#5)_ → P2 DD-5.
- **[Step 4]** A two-device check-off race can double-stock and lose the first Undo record
  _(#6)_ → P2 DD-9.
- **[Step 10]** "Copy the Human checks verbatim into the final report" has no carrier to the
  owner _(#3)_ → P2 DD-10.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 7: `handleCheckOff` keeps clearing `rowError`/`undoError` at its start and only stops
  setting `rowError` on failure (verified against `_Groceries.tsx`'s `handleCheckOff` and the
  'clears the row error when another row action starts or the store filter changes' test)
- [x] Step 4: the product-line 422 test's body is `{checked: true, restock_product_id: P, restockQty: 1}`
- [x] Step 4: `_restock`'s `PantryRestock(...)` field mapping, with `qtyAdded` = the `qty` argument
- [x] Step 4: room R seeded as `Room(name="Pantry")` through the session, like `_seed_store`
  (`from models.room import Room`; the router test file has no room seeder)
- [x] Step 6: preferred-first fixture 'Zeta Flour' (preferred) vs 'Alpha Bread'
- [x] Step 7: `<label htmlFor="restock-qty">` and `getByLabelText('Containers bought')`
- [x] Step 7: `submitCreate` wrapper and `void` handlers, following `_ScanModal.tsx`
- [x] Human checks: post-merge backup to `/home/rmila/Code/meals4irl/backend/M4I.db.bak` and the
  revert note

### Design Decisions

#### P2 DD-1: [Step 7] Validating the count on every stocking action
| # | Option | Trade-off |
|---|---|---|
| 1 | Validate before `onCreateAndStock` with the parsed count, and extend the U16 test with a New-product case | covers the third path |
| 2 | Validate with no new test | the picker test covers the shared validator only indirectly |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** Validate on every stocking action and extend the U16 test (assumed: dd-policy, dd-261213-076)

#### P2 DD-2: [Step 7] Hosting the "Containers bought" input
| # | Option | Trade-off |
|---|---|---|
| 1 | A bare labelled input with no `<form>` | Enter does nothing; one form in the dialog |
| 2 | A form around the count only, with `preventDefault` on submit | an extra element for no action |

**Labels:** kind=dd category=ux-convention reversible=yes rework=low · Recommended: 1
**Chosen:** Bare labelled input, no form (assumed: dd-policy, dd-261213-077)

#### P2 DD-3: [Step 6 / Step 7] Locking the reused picker and form while the PUT is pending
| # | Option | Trade-off |
|---|---|---|
| 1 | `ProductPicker` `disabled` prop; `ProductCreateForm` Cancel and "Use" honour `saving`; every dialog button locks | the scan modal's create form also locks Cancel/Use while saving |
| 2 | Lock only the dialog's own buttons; accept a second tap as a prose note | a second PUT is sent |

**Labels:** kind=dd category=ux-convention reversible=yes rework=low · Recommended: 1
**Chosen:** disabled prop plus saving lock (assumed: dd-policy, dd-261213-078)

#### P2 DD-4: [Step 4] Undo and stale-record tests in Red
| # | Option | Trade-off |
|---|---|---|
| 1 | Assert the post-check-off state first, then Undo and assert the prior state | fails in Red; proves a real reversal |
| 2 | Keep the assertions; list them as already passing in Red | weaker tests |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** Assert the post-check-off state first (assumed: dd-policy, dd-261213-079)

#### P2 DD-5: [Step 4] Restock fields on a non-transition PUT
| # | Option | Trade-off |
|---|---|---|
| 1 | Add `test_put_grocery_item_check_off_restock_fields_on_checked_line_are_ignored` | catches an ungated 409 or restock |
| 2 | Accept as a prose note | two plausible defects untested |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** Add the test (assumed: dd-policy, dd-261213-080)

#### P2 DD-6: [Step 7] Create-view Cancel and same-name "Use"
| # | Option | Trade-off |
|---|---|---|
| 1 | Add two tests: the form's Cancel (scoped to the form) returns to the picker; `Use Alpha Flour (2 lbm)` PUTs product 52 with no create | covers both paths |
| 2 | Accept as a prose note | untested wiring |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** Add the two tests (assumed: dd-policy, dd-261213-081)

#### P2 DD-7: [Step 6 / Step 7] `min-h-12` class assertions
| # | Option | Trade-off |
|---|---|---|
| 1 | Assert `toHaveClass('min-h-12')` on a picker row, "New product", Save, Cancel and the dialog's own buttons (`Pantry.test.tsx` precedent) | cheap U14 guard |
| 2 | Accept: layout checked by hand | silent regressions |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** Add class assertions (assumed: dd-policy, dd-261213-082)

#### P2 DD-8: [Human checks] Pinning the worktree database (safety)
| # | Option | Trade-off |
|---|---|---|
| 1 | Absolute worktree paths in every command; the live source path unchanged | safe from any directory |
| 2 | Keep relative paths, prefixed with `cd <worktree> &&` | safe only if the prefix is kept |

**Labels:** kind=dd category=security-safety reversible=no rework=low · Recommended: 1
**Chosen:** Absolute worktree paths (user, dd-261213-083)

#### P2 DD-9: [Step 4] Two-device check-off race
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept as a prose note under *Spec rules*: no guard | a manual pantry edit recovers |
| 2 | Conditional `UPDATE … WHERE checked=0`, restock only on rowcount 1 | more router code for a sub-second race |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1
**Chosen:** Make the transition conditional (UPDATE … WHERE checked=0; restock only on rowcount 1) (overturned at review; was assumed dd-261213-084)

#### P2 DD-10: [Step 10] Carrying *Human checks* to the owner
| # | Option | Trade-off |
|---|---|---|
| 1 | Delete the Step 10 box; rely on the plan file | nothing relays it |
| 2 | Delete the box and add an orchestrator instruction under the *Human checks* heading: `/run-feature` quotes it under 'Still needs you' in the Phase B brief | reaches the owner at the merge gate |
| 3 | Keep as-is | the copy lands in a report only the orchestrator reads |

**Labels:** kind=triage category=process reversible=yes rework=low · Recommended: none
**Chosen:** Delete the box; orchestrator quotes the section in the Phase B brief (user, dd-261213-085)

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding (all applied in this pass)

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| Whole plan | re-read | the full plan after all edits | coherent; Step 7 cites Step 6 (earlier) only, no forward references |
| Stale text | grep | `noValidate`, `rm backend/M4I.db`, `connect('backend/M4I.db')`, `Copy the *Human checks`, `never sets \`rowError\` itself`, `plan's fields`, `file:NNN` | 0 hits each |
| Relative DB paths | grep `backend/M4I.db` | Human checks | every hit is absolute (`/home/rmila/Code/meals4irl-wt-grocery-restock/...` or `/home/rmila/Code/meals4irl/...`); the only relative one is in Research Findings prose |
| P2 DD-8 one-liners | happy path | backup and schema one-liners with the worktree venv python, on scratch DBs in the session scratchpad | backup copied; schema printed `('table', 't', 'CREATE TABLE t(x)')`; scratch DBs deleted |
| P2 DD-8 venv | `ls -la` | worktree `backend/.venv` | symlink to `/home/rmila/Code/meals4irl/backend/.venv`; worktree has no `backend/M4I.db*` |
| P2 DD-10 | grep run-feature SKILL.md | 'Still needs you', 'Phase B' | both exist in Phase B's brief |
| P2 DD-6 label | read `ProductCreateForm.tsx`, `lib/products.ts`, `lib/format.ts` | `Use {productLabel(product)}` for Alpha Flour, 2 `lbm` | `Use Alpha Flour (2 lbm)` |
| P2 DD-7 precedent | grep | `Pantry.test.tsx` | 'gives the action a 48px touch target' asserts `toHaveClass('min-h-12')` |
| P2 DD-3 facts | read `ProductPicker.tsx`, `ProductCreateForm.tsx` | props and buttons | picker has no `disabled`; form disables only Save |
| Mechanical: rowError | read `_Groceries.tsx`, `Groceries.test.tsx` | `handleCheckOff` start; the 'clears the row error…' test | starts with `setRowError(null); setUndoError(null);`; test depends on it |
| Mechanical: Room | read `test_grocery_items_router.py`, `models/room.py`, `routers/rooms.py` | imports, seeders | no Room import or seeder; `Room(name=...)` valid; `POST /room` exists, session seeding chosen to match `_seed_store` |
| Mechanical: void wrappers | grep `_ScanModal.tsx` | `void pickProduct`, `void createProductAndInstance` | both present |
| Mechanical: backup note | grep | README `### Backups` | present |
| Whole plan | anchor lint | `anchor_lint.py` | 0 problems |
| Repo | `git status --short` | worktree | only `plans/grocery-restock/` (untracked) |

---

## Review — 2026-12-13 (Pass 3)
Plan snapshot: /home/rmila/Code/meals4irl-wt-grocery-restock plans/grocery-restock/grocery-restock.md blob 70aff6de0fe1d6e3bc8915630de2641f893a066e

### Summary
Pass clean: 0 critical, 0 major. Every subagent passed; the fixes of passes 1 and 2 still match
the code. Eight minor findings (one deduplicated pair) were applied as mechanical fixes, and one
minor design decision (DD-1) was assumed per the DD policy. The review loop ends here.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 1 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 1 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 0 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 1 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 3 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 3 minor |

Recounted from the pass-3 JSON. Anchor lint on the snapshot: 0 problems.

### Findings

#### Minor (nice to fix)
- **[Spec rules]** "Restock body rules" read as if a product line's restock fields are ignored
  on a non-transition PUT, but Step 4 raises the product-line 422 on any PUT _(#1, descriptive)_
  → mechanical.
- **[Step 7]** The 'created-failed' test can list the new Product only if the post-create
  `getProducts` reload returns it _(#2)_ → mechanical.
- **[Step 7]** The dialog's own 48 px buttons should reuse the folder's
  `TAP_TARGET = 'min-h-12 min-w-12'` constant _(#4)_ → mechanical.
- **[Step 3]** The invalid-`restockQty` test can pass through `check_restock_fields` without
  exercising `gt=0` or the finite check _(#5)_ → mechanical.
- **[Step 8]** The "count updates after a refetch" test names no refetch trigger _(#5, #6,
  deduplicated)_ → mechanical.
- **[Step 4]** `_restock`'s update branch said "the loaded row", but `_stock_rows` returns plain
  `StockRowState` values _(#6)_ → mechanical.
- **[Spec rules]** Undo after "New product" keeps the created Product; not stated _(#6,
  descriptive)_ → mechanical.
- **[Step 4]** The atomicity test cannot detect a restock written in a second commit _(#5)_
  → DD-1.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Spec rules: the restock fields are ignored on a non-transition PUT only on an ingredient
  line; the product-line 422 applies on any PUT
- [x] Spec rules: new **Undo after "New product"** bullet (Undo reverses only the pantry restock;
  the created Product stays in the catalog)
- [x] Step 3: `restockQty` 0/negative (`gt=0`) and `inf`/`nan` (finite check) tested separately,
  each with an otherwise valid body (`checked=True, restock_product_id=3`) and an error `loc` of
  `("restockQty",)`, as in `test_update_rejects_non_finite_qty`
- [x] Step 4: `_restock`'s update branch gets the row with
  `session.get(PantryItem, plan.pantry_item_id)` and sets the plan's qty, listed and lastStocked
- [x] Step 4: one sentence after the atomicity test: a rollback-path guard only (P3-DD-1); the
  Green text places the restock inside the existing `try` before the one `session.commit()`
- [x] Step 7: the 'created-failed' test's `getProducts` resolves the describe's list for the
  mount, then that list plus the created Product for the post-create reload
- [x] Step 7: the dialog's own buttons use a local `const TAP_TARGET = 'min-h-12 min-w-12';`, as
  `_Groceries.tsx` and `GroceryAddForm.tsx` do
- [x] Step 8: the refetch trigger is archiving `beansItem` through its `Archive item` button and
  the dialog's Archive, with the next `getPantryItems` resolving `[sauceItem]`, then `No room (0)`
- [x] Review decisions: P3-DD-1 entry (dd-261213-086)

### Design Decisions

#### DD-1: [Step 4] Whether the atomicity test also proves a single commit
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept as is: the test guards the rollback path only; the Green text already places the restock inside the existing `try` before the one `session.commit()` | a defect that commits twice passes the test, but needs an unlikely failure between commits and is recoverable by hand (C3) |
| 2 | Extend the test: wrap `session.commit` with a call counter (no raise) on a successful product-line check-off and assert one commit and the new pantry row | one more test; catches a second commit directly |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** Accept as is (assumed: dd-policy, dd-261213-086)

### Verdict
[x] Ready to proceed as-is
[ ] Proceed after minor fixes
[ ] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3 read eslint.config.js, the router's imports and the services; no symbol deleted, Step 4 names every new import |
| Type annotations | [x] | #1 read the models, `_validators.py`, `_utils.py` and `MealPlanTypes.ts` |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced the PUT's 200/404/409/422 through `APIError` to `rowError` or `dialogError` |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 dry-ran the Step 1 inspect, Step 3 Red claims, the atomicity mechanics and the generate no-reset case; throwaway probe deleted |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6 read the rebuild scripts (FK-off, drop-then-rename) and the pantry delete endpoint; #5 confirmed the schema diff is only `pantryrestock` and its autoindex |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4 read eslint.config.js, package.json and vite.config.ts; no new packages |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 read CLAUDE.md, META-PLAN's invariants and the Groceries folder's `TAP_TARGET` idiom |

### Descriptive cleanup: 2 fixed, 0 dropped
- Spec rules > Restock body rules: product-line 422 wording (#1).
- Spec rules: **Undo after "New product"** bullet (#6).
- Anchor lint: 0 problems before and after the edits; nothing to fix.
- Review decisions: the P3-DD-1 entry was missing and was added (dd-261213-086).

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| Step 7 `TAP_TARGET` | grep | `TAP_TARGET` in `frontend/components/Groceries`, `frontend/components/Pantry` | `const TAP_TARGET = 'min-h-12 min-w-12';` in `_Groceries.tsx` and `GroceryAddForm.tsx`; none in Pantry |
| Step 3 `loc` precedent | read | `test_grocery_list_item_model.py`'s `test_update_rejects_non_finite_qty` | asserts `err["loc"] == ("qty",)` |
| Step 8 trigger | read | `Pantry.test.tsx` fixtures, `archiveFirstRow`, the archive dialog test; `_Pantry.tsx`'s archive confirm | `beansItem` is id 12, `room_id: null`; buttons `Archive item` then `Archive`; the confirm awaits `fetchPantry()` after `updatePantry` |
| Step 7 catalog reload | read | `_Groceries.tsx`'s `loadCatalog` | reloads through `productsAPI.getProducts()` and `setCatalog` |
| Step 4 update branch | read | plan Step 2 `StockRowState`, Step 4 `_stock_rows` | `_stock_rows` returns `StockRowState` values, so the ORM row is fetched by `plan.pantry_item_id` |
| Edited sentences | re-read | every edited span | read cleanly; long lines rewrapped; no forward references |
| Whole plan | anchor lint | `anchor_lint.py` | 0 problems |
| Repo | `git status --short` | worktree | only `plans/grocery-restock/` (untracked) |

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| Human-check DB copy/rm commands used relative `backend/M4I.db` paths (pass 2, safety) | major | step-5f:dd-application | fix_regression | pass-1 DD-11's applier wrote the throwaway-copy procedure with cwd-relative paths beside a bullet set in the main checkout; self-check 3 (live state) didn't test the other shell | maybe | not logged (review due: non-critical only) |
| New-product path skipped the count validation (pass 2) | major | step-5f:dd-application | fix_regression | pass-1's Step 7 rewrite validated two of three stocking call sites | maybe | not logged (review due: non-critical only) |
| U6 "buttons disabled while pending" test couldn't pass against reused picker/form (pass 2) | major | subagent-5:verification | verification_stopped_at_text | pass 1 accepted the test text without reading ProductPicker's props | maybe | not logged (review due: non-critical only) |
| No invariant-3 backup note for the post-merge first start (pass 2) | major | subagent-6:completeness | incomplete_reads | pass 1 did not trace the schema-changing pull to Standing invariant 3 | maybe | not logged (review due: non-critical only) |

### Plan-Creator Misses
6b: pass-1 wrong-fact findings (the `pantryItems` variable, ProductCreateForm's required props, the `apply_update` signature, AttachBarcodeModal having no backdrop) were all non-critical, so none were logged (plan-creator review due: critical only).
