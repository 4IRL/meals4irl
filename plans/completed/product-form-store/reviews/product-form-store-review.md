# Review: Product form: no ingredient + store picker (F20)

## Review — 2026-12-05
Plan snapshot: /home/rmila/Code/meals4irl plans/product-form-store/product-form-store.md blob 427b67d344fbbc81bbe2caa5503d52525798c036

### Summary
Sound direction and well grounded in the code, but needs changes before implementation:
pinning "No ingredient" breaks six existing option-list tests the plan expects to stay green;
the shared `buildLink()` leaves the unparseable-density guard behind, so the edit form could
silently clear a shared ingredient's density; and several test and move-list specifics were
missing or wrong. All are fixed below or settled as design decisions.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 2 major, 3 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 1 major, 4 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 2 major, 5 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 1 major, 7 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 3 major, 5 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 4 major, 4 minor |

### Findings

#### Major (should fix)
- **[Step 3] Pinning "No ingredient" breaks the existing option-list and keyboard tests** _(Subagents #1, #3, #5, #6)_: the `optionNames()` tests assert exact lists starting `['+ New ingredient', …]`, a `zzz` search now returns both sentinels, and the keyboard test's two ArrowDowns land on a different option. Step 3's gate ("every pre-existing test green") cannot pass as written.
- **[Step 2/5] Edit form skips the unparseable-density guard** _(Subagents #1, #2, #3, #6)_: the guard sits outside `buildLink()`, so unparseable density text in the edit form PUTs `density: null` and clears a shared ingredient's density. → DD-2.
- **[Step 2] Hook return shape and moved helpers unstated** _(Subagents #1, #3, #6)_: `DENSITY_UNPARSEABLE_HINT`, `unitSelectClasses` and the component-local helpers (`updateNewIngredient`, `labelsById`/`ingredientOptions`, `choiceLabel`, `filterIngredientOptions`, `findIngredientById`) are not in the move list; with `noUnusedLocals` on, typecheck fails. `state`/`fieldsProps` contents are undefined.
- **[Step 5] `updateProduct` success tests have no resolved value** _(Subagent #5)_: a bare `vi.fn()` resolves `undefined`, `setProduct(undefined)` renders the create form, and "the instance list shows again" fails.
- **[Step 5] No test catches a lost stored store or stale state after the PUT** _(Subagent #5)_. → DD-8.
- **[Step 6, now Step 7] META-PLAN F20 contract still says a blank ingredient skips resolution** _(Subagents #3, #4, #6)_: contradicts DD-2/DD-3; also the Sizing replace target occurs in 10 sections.
- **[Manual checks] Live-DB writes unnamed, no backup** _(Subagent #6, safety)_. → DD-1.

#### Minor (nice to fix)
- **[Step 3] Only some `failedStep` writes move onto `progress`** _(Subagent #1)_: the 409 recovery writes and the outer catch read must use `progress.failedStep` too.
- **[Step 3/4] New create-path tests rely on mock values leaked from earlier tests** _(Subagent #5)_.
- **[Step 5] Edit tests cite `ragu` with values it doesn't have** _(Subagents #2, #4, #5, #6)_: the fixture has `ingredient_id: 7`; use a describe-local `raguEdit`.
- **[Step 5] U6 lock test leaves its pending PUT unsettled** _(Subagent #5)_.
- **[Step 5] Edit-mode render/reset sites unstated** _(Subagent #6)_: button row while editing; which handlers reset `editingProduct`.
- **[Step 5] Store change leaves storeOrder from the old store** _(Subagent #6)_. → DD-3.
- **[Step 5] No pantry refresh after an edit** _(Subagents #2, #6)_. → DD-6.
- **[Step 5] formError not cleared on a valid submit** _(Subagent #2)_. → DD-7.
- **[Step 5] Edit offered before reference data loads (U8)** _(Subagents #2, #4)_. → DD-9.
- **[Step 5] No visible confirmation of a successful edit (U1)** _(Subagent #4)_. → DD-5.
- **[Step 2] Hook exported from a component file adds a react-refresh warning** _(Subagents #3, #4)_. → DD-4.
- **[Step 1] Second pantry test depends on the first test's POST** _(Subagents #3, #5)_: each test gets a fresh in-memory DB.
- **[Step 1] `models.store` import group; tests need `(client, session)`** _(Subagent #4)_.
- **[Step 4] Missing imports: `storesAPI` in Pantry.test.tsx, `Store` in ProductCreateForm.tsx** _(Subagents #3, #4, #5)_.
- **[Step 7, now Step 8] "Copy the manual checks into the final report" has no carrier to the owner** _(Subagent #4)_.

#### Descriptive (deferred to final cleanup)
- **[Step 5] Initial-ingredient fallback note is inaccurate** _(Subagent #2)_: superseded by DD-9.
- **[Step 5] Edit tests need a ragu override** _(Subagent #2)_: merged into the fixture finding above.

### Verification Gaps
- **Step 3**: run the ingredient-search describe block (`npx vitest run frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx -t "ProductCreateForm ingredient search"`) after the Green step to confirm the updated expectations.
- **Step 5**: the stored-store prefill and post-PUT state paths (DD-8).

### To-Do: Mechanical Fixes (auto-applied)
_(Applied in one sequential pass by a single fixer subagent: every fix edits the same plan
file, so parallel fixers would race. See the self-check evidence below.)_
- [x] Step 3 Red: update the existing option-list and keyboard expectations for the pinned "No ingredient" _(applied by fixing subagent)_
- [x] Step 2: complete the move list and define the hook's return shape; "nothing ingredient-only stays in ProductCreateForm.tsx" _(applied by fixing subagent)_
- [x] Step 3: replace every `failedStep`/`savedNote` local with `progress` _(applied by fixing subagent)_
- [x] Step 3/4: new create-path tests set their own `getProductByBarcode`/`createProduct`/`createPantryItem` resolved values _(applied by fixing subagent)_
- [x] Step 5: describe-local `raguEdit`/`sauce`/`costco` constants; `updateProduct` resolved values in success tests _(applied by fixing subagent)_
- [x] Step 5: U6 lock test captures and settles its resolver inside `act` _(applied by fixing subagent)_
- [x] Step 5: hide the button row while editing; name the `editingProduct` reset sites _(applied by fixing subagent)_
- [x] Step 1: per-test seeding helper; `models.store` import group; `(client, session)`; reuse `_seed_store` _(applied by fixing subagent)_
- [x] Step 4: add `storesAPI` import to Pantry.test.tsx and `Store` to ProductCreateForm.tsx's type import _(applied by fixing subagent)_
- [x] Step 6 (now Step 7): anchor the Sizing edit on F20's section; rewrite the "blank ingredient" end-state and test-delta lines _(applied by fixing subagent)_
- [x] Step 7 (now Step 8): replace "copy manual checks" with a check that META-PLAN's Expected end state covers them _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### DD-1: [Manual checks] Live household database
**Context:** The owner's manual checks save real rows into `backend/M4I.db`.

| # | Option | Trade-off |
|---|---|---|
| 1 | Live, intended data with a backup first and named writes | Real end-to-end check; rows stay and must be genuine |
| 2 | Read-only checks (render, then Cancel) | No live writes; save paths only in automated tests |

**Labels:** kind=dd category=security-safety reversible=costly rework=low · safety · Recommended: 1

**Chosen:** Live, intended data with a backup first and named writes (asked; dd-261205-009)

#### DD-2: [Step 2/5] Unparseable-density guard location
| # | Option | Trade-off |
|---|---|---|
| 1 | Inside `buildLink()`; create form drops its own copy | One guard for both forms |
| 2 | Edit form checks `densityUnparseable` before `buildLink()` | Two copies of the guard |

**Labels:** kind=dd category=error-handling reversible=yes rework=low · Recommended: 1

**Chosen:** Inside `buildLink()` (asked; dd-261205-010)

#### DD-3: [Step 5] storeOrder on store change
| # | Option | Trade-off |
|---|---|---|
| 1 | Leave to F13 | Smaller PUT; stale storeOrder possible later |
| 2 | Send `storeOrder: null` when `store_id` changes | Keeps the invariant now |

**Labels:** kind=dd category=data-schema reversible=yes rework=low · Recommended: 1

**Chosen:** Send `storeOrder: null` when `store_id` changes (asked; dd-261205-011)

#### DD-4: [Step 2] Hook file location
| # | Option | Trade-off |
|---|---|---|
| 1 | `frontend/hooks/useIngredientLink.ts` for the hook and shared symbols; component file exports only the component | Lint warning-free; repo's hooks convention |
| 2 | One file, accept the react-refresh warning | Fewer files |

**Labels:** kind=dd category=naming-structure reversible=yes rework=low · Recommended: 1

**Chosen:** `frontend/hooks/useIngredientLink.ts` (asked; dd-261205-012; owner: take the recommended layout unless the warning would be unavoidable later, and it is avoidable)

#### DD-5: [Step 5] Showing a successful edit
| # | Option | Trade-off |
|---|---|---|
| 1 | Store + ingredient line in the In Pantry view | Result visible on screen; no toast needed (U1) |
| 2 | Transient toast | New pattern for this modal |
| 3 | Nothing | No feedback |

**Labels:** kind=dd category=ux reversible=yes rework=low · Recommended: 1

**Chosen:** Store + ingredient line in the In Pantry view (asked; dd-261205-013)

#### DD-6: [Step 5] Refresh the pantry list after an edit
**Labels:** kind=dd category=ux-convention reversible=yes rework=low · Recommended: 1 (call `refreshPantry()`)

**Chosen:** Call `refreshPantry()` after a successful edit (assumed: dd-policy, dd-261205-014)

#### DD-7: [Step 5] Clear formError on a valid submit
**Labels:** kind=dd category=ux-convention reversible=yes rework=low · Recommended: 1 (clear, like the create form)

**Chosen:** Clear it, like the create form (assumed: dd-policy, dd-261205-015)

#### DD-8: [Step 5] Value-level edit tests
**Labels:** kind=dd category=testing reversible=yes rework=low (second labeler: med) · Recommended: 1 (add both tests)

**Chosen:** Add both tests: stored-store prefill kept on save; reopening Edit shows the saved store (assumed: dd-policy, dd-261205-016)

#### DD-9: [Step 5] Edit offered before reference data loads
**Labels:** kind=dd category=ux-convention · rule U8

**Chosen:** Applies U8: Edit product stays disabled until the reference-data fetch settles (assumed: dd-policy, dd-261205-017; rule U8)

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3 read ProductCreateForm.tsx, Pantry.test.tsx, eslint.config.js, shared/tsconfig.app.json |
| Type annotations | [x] | #1 read MealPlanTypes.ts, productsAPI.ts, ProductCreateForm.tsx |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced products.py, _ScanModal.tsx save paths |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 read ScanModal.test.tsx, Pantry.test.tsx, conftest.py, router tests |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6 read models/product.py, META-PLAN F20/deferred items |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4 ran eslint probe; no new packages |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 read CLAUDE.md, ux-conventions.md |

#### Self-check evidence
Two independent checkers (edits 1–7 and 8–13; >8 edits) re-ran the whole-document gates and the post-edit self-check. All rows pass.

| Edit | Check | Input | Result |
|---|---|---|---|
| Research additions | 1, 5, 7 | cited test/config lines, `ls frontend/hooks`, META-PLAN deferred heading | pass; fixed: hook list now includes `ingredients.ts` _(applied by whole-document re-run)_ |
| Plan DD-9…17 | 1, 7 | review DD-1…9 Chosen lines and ledger ids | pass |
| Step 1 | 1, 2, 3, 6, 7 | helper + 3 tests built in scratch against the real app; defect (no `store_id`) | 3 passed; defect fails 1 |
| Step 2 | 1, 2, 3, 5, 6, 7 | scratch build of hook/component/form exactly as specified; defects (hook exported from .tsx, leftover `useMemo`) | tsc + `eslint --max-warnings 0` clean, 85/85 tests unedited; defects fail; fixed: setter types via `React.Dispatch` _(applied by whole-document re-run)_ |
| Step 3 Red/Green | 1, 2, 3, 5, 6, 7 | scratch build; mutations M1–M3 | 87/87 and 123/123 Pantry; M1 fails 8, M2 fails 1, M3 fails 4 |
| Step 3 save path | 1, 5, 6, 7 | scratch `_ScanModal.tsx`; `withSavedNote` call sites (3) | pass; no bare locals remain |
| Step 4 | 1, 2, 3, 6, 7 | Pantry.test imports/beforeEach; eslint defect probe | pass |
| Step 5 | 1, 2, 3, 5, 6, 7, 8 | Green spec vs expected PUT bodies; reset sites vs every `setProduct`; APIError/aria-label/ingredientOptionLabel source | pass; fixed: missing ProductEditForm/_ScanModal imports and undeclared `resolveIngredients` _(applied by whole-document re-run)_ |
| Step 6 (now 7) | 1, 6, 7 | META-PLAN anchors (unique L997; Sizing text ×10; wrapped phrases) | pass |
| Step 7 (now 8) | 1, 2, 3, 7, 8 | live tree eslint/typecheck | pass |
| Manual checks | 1, 6, 7 | backup/verify one-liners on a scratch DB (never M4I.db); wrong-cwd and missing-DB paths | pass |
| Review edits | 1, 5, 7 | corrected `-t "ProductCreateForm ingredient search"` command | 7 passed |

## Review — 2026-12-05 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/product-form-store/product-form-store.md blob 3a78523e1f140edc83732ef0a798a3d1980acd68

### Summary
Pass 1's fixes held up: five reviewers PASS. One major (no edit test on an ingredient-less
product, the feature's headline case) and minors, mostly test-precision gaps. Fixed below.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 1 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 1 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 1 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 1 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 1 major, 4 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 3 minor |

### Findings

#### Major (should fix)
- **[Step 5] No test opens Edit product on an ingredient-less product** _(Subagent #5)_. → DD-4.

#### Minor (nice to fix)
- **[Step 4] Store tests omit the `createIngredient` mock** _(Subagents #1, #5)_.
- **[Step 3] `withSavedNote` has three call sites, not two** _(Subagent #3)_.
- **[Step 3] "No ingredient" render change has no assertion** _(Subagent #5)_.
- **[Step 5] Inline-create edit test asserts a call, not the body** _(Subagent #5)_.
- **[Step 5] PUT failure after an ingredient write could show the wrong failed step** _(Subagent #5)_. → DD-5.
- **[Step 5] Cancel after a failed edit leaves a stale error** _(Subagent #6)_. → DD-3.
- **[Step 5] Store select with a failed stores fetch shows "No store"** _(Subagent #2)_. → DD-2.
- **[Step 5] DD-17 disables Edit product, but U8 says controls appear only once loaded** _(Subagent #4)_. → DD-6.
- **[Manual checks] Edit check omits a possible shared-ingredient write and a read-only result check** _(Subagent #6)_.

#### Descriptive (deferred to final cleanup)
- **[Step 5] Ingredient change re-attributes pantry stock and list lines** _(Subagent #6)_. → DD-1.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 4: add `createIngredient` to the store tests' own mocks _(applied by fixing subagent)_
- [x] Step 3: name all three `withSavedNote` call sites _(applied by fixing subagent)_
- [x] Step 3: assert the "No ingredient" render (fields hidden, copy line) _(applied by fixing subagent)_
- [x] Step 5: inline-create test asserts the ingredient body (`name: 'marinara'`) _(applied by fixing subagent)_
- [x] Manual checks: leave the existing ingredient's density/units unchanged; read-only check of the PUT result _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### DD-1: [Step 5] Ingredient change re-attributes stock and list lines
**Labels:** kind=dd category=data-schema reversible=yes rework=low · Recommended: accept with a note
**Chosen:** Accept; add a Research Findings note (asked; dd-261205-018)

#### DD-2: [Step 5] Store select when the stores fetch failed
**Labels:** kind=dd category=error-handling reversible=yes rework=low · Recommended: accept with a prose note
**Chosen:** Accept with a prose note; an unknown or unspecified store shows blank ("No store"), never a separate "Unknown store" option or label (asked; dd-261205-019, owner's added rule)

#### DD-3: [Step 5] Cancel clears a failed edit's error
**Labels:** kind=dd category=ux-convention reversible=yes rework=low · Recommended: clear it
**Chosen:** Clear `apiError` on Cancel (assumed: dd-policy, dd-261205-020)

#### DD-4: [Step 5] Edit test on an ingredient-less product
**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: add it
**Chosen:** Add 'sets a store on an ingredient-less product' (assumed: dd-policy, dd-261205-021)

#### DD-5: [Step 5] PUT failure after an inline ingredient create
**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: add it
**Chosen:** Add the failed-step test (assumed: dd-policy, dd-261205-022)

#### DD-6: [Step 5] Edit product before reference data loads
**Labels:** kind=dd category=ux-convention · rule U8
**Chosen:** Applies U8: the Edit product button renders only once the reference data has settled (corrects plan DD-17's "disabled") (assumed: dd-policy, dd-261205-023; rule U8)

#### Self-check evidence
Two independent checkers re-ran the whole-document gates and the post-edit self-check on the Pass 2 edits. All rows pass; no fixes needed.

| Edit | Check | Input | Result |
|---|---|---|---|
| Re-attribution note / DD-18…23 / DD-17 rewrite | 1, 5, 7 | `availability_from`; DD headings; ledger verdict for dd-261205-017 | pass; DD-1…23 contiguous, mapping consistent |
| Step 3 Red render asserts | 1, 2, 3, 7 | scratch build of Steps 2+3; mutations M1 (fields render) / M2 (copy changed) | 87/87, 32/32 Pantry; both mutations fail; passes alone |
| Step 3 three `withSavedNote` sites | 1, 2, 5, 6, 7 | repo + scratch `_ScanModal.tsx`; defect: one-arg call | 3 calls = 3 named; defect fails TS2554 |
| Step 4 `createIngredient` mock | 1, 2, 3, 6, 7 | scratch probe with/without the mock | with: passes alone; without: fails |
| Step 5 Red tests | 1, 2, 3, 6, 7, 8 | test constants typechecked in scratch; defects (a)–(e) traced; In Pantry heading during pending fetch (probe) | pass; each defect fails a named test |
| Step 5 Green spec | 1, 6, 7 | `Pencil` in lucide; `ProductUpdate` nullables; sibling render states | pass |
| Manual checks Edit | 1, 6, 7 | `GET /product/{product_id}` route; line format | pass |
| Review ticks | 1, 5, 7 | five ticked fixes vs plan text | pass |

Open note (not a finding): DD-19's "unknown is blank" rule names stores only; the In Pantry line still reads `Unknown ingredient` for an ingredient id missing from a failed ingredients fetch. Left as written; raised at the merge gate. _(Settled at Pass 3 DD-2 / plan DD-25: the line shows `No ingredient`.)_

## Review — 2026-12-05 (Pass 3)
Plan snapshot: /home/rmila/Code/meals4irl plans/product-form-store/product-form-store.md blob 46dc5f6dcac99b50524fd1e472795008a0b6c8c5

### Summary
Four reviewers PASS with no or minor findings. One major (external): the owner's manual
checks need a real store, but the live store table is empty. Settled below; the owner also
chose to fold the #52 Store manager push-review minors into F20 (a new step, written after
the last review pass; it is the plan's Step 6, DD-26, checked by the Pass 3 self-check).

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 0 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 0 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 2 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 1 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 1 major, 3 minor |

### Findings

#### Major (should fix)
- **[Manual checks] Manual checks need a real store, but the live store table is empty** _(Subagent #6, external)_. → DD-1.

#### Minor (nice to fix)
- **[Step 5] In Pantry line should truncate (U15)** _(Subagent #4)_.
- **[Step 4] Pantry.test.tsx stub should follow the `const mocked* = vi.mocked(...)` convention** _(Subagent #4)_.
- **[Step 5] In Pantry line: unknown ingredient label** _(Subagent #6)_. → DD-2.
- **[Step 6] Deferred follow-ups addressed to F20 neither folded nor recorded** _(Subagent #6)_. → DD-3.
- **[Step 5] Edit product onClick unstated; earlier apiError carries into the form** _(Subagent #6)_. → DD-4.
- **[Step 5] No test for a stale manual-mode product list after an edit** _(Subagent #5)_. → DD-5.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 5: In Pantry line `truncate` (U15) _(applied by fixing subagent)_
- [x] Step 4: `const mockedStores = vi.mocked(storesAPI)` in Pantry.test.tsx _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### DD-1: [Manual checks] Getting a real store
**Labels:** kind=dd category=scope reversible=yes rework=low · Recommended: add real stores first
**Chosen:** Add the real store(s) in Utils → Store manager first; each writes one kept Store row (asked; dd-261205-024)

#### DD-2: [Step 5] Ingredient id missing from the loaded list
**Labels:** kind=dd category=ux reversible=yes rework=low · no Recommended option
**Chosen:** Show `No ingredient`, the same blank-for-unknown rule as stores (asked; dd-261205-025)

#### DD-3: [Step 6] #52 push-review minors
**Labels:** kind=dd category=scope reversible=yes rework=low · Recommended: leave deferred
**Chosen:** Fold into F20 (asked; dd-261205-026): StoreManager clears a stale error on edit/delete start and hides the empty state after a failed load, a trimmed header comment, plus the listed tests. The optional `is_fk_violation()` discrimination in `routers/stores.py` stays deferred; Step 6 records both items' outcome _(Step 7 after renumbering: the new fold-in step is Step 6)_.

#### DD-4: [Step 5] Opening the edit form clears an earlier error
**Labels:** kind=dd category=ux-convention reversible=yes rework=low · Recommended: clear it
**Chosen:** `onClick={() => { setEditingProduct(true); setApiError(null); }}` (assumed: dd-policy, dd-261205-027)

#### DD-5: [Step 5] Manual-mode re-pick test
**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: add it
**Chosen:** Add 'keeps the edit when the product is picked again in manual mode' (assumed: dd-policy, dd-261205-028)

Plan mapping: Pass 3 DD-1 to DD-5 are plan DD-24 to DD-28. DD-3's new step is plan Step 6 (old Steps 6 and 7 are now 7 and 8); Step 7 records both deferred items' outcome in META-PLAN.

#### Self-check evidence
Two independent checkers re-ran the whole-document gates and the post-edit self-check on the Pass 3 edits; all rows pass after the fixes below.

| Edit | Check | Input | Result |
|---|---|---|---|
| Step 6 (#52 fold-in) | 1, 2, 3, 5, 6, 7, 8 | scratch build at HEAD; mutants (no backstop, no rollback, half Green, ungated empty state, no Utils mount) | Red: exactly the 3 named tests fail; Green: 45/45 Utils, 25/25 stores, full vitest 398/398, pytest 714 + 5 skipped; rollback mutant passed → test now asserts `not session.deleted` |
| Renumbering 6→7, 7→8 | 1, 7 | plan headings; review Pass 1 refs | plan clean; review Pass 1 refs annotated `now Step 7/8` |
| Step 7 META-PLAN edits | 1, 2, 3, 5, 6, 7 | simulated on a scratch META-PLAN copy | each anchor unique; Sizing 1+1+2=4 → M |
| Summary | 1, 7 | Step 6 scope | reworded to name the comment trim and the three test files |
| DD-19 / DD-24…28 | 1, 5, 6, 7 | DD numbering, ledger 024…028 | contiguous, modes match |
| Step 4 `mockedStores` | 1, 6, 7 | scratch Pantry.test | 32/32, tsc/eslint 0 |
| Step 5 In Pantry line, DD-27 onClick, DD-28 test | 1, 2, 3, 6, 7 | scratch stub of Steps 4–5 Green | DD-28 fails without the `setProducts` merge; DD-27 had no test → existing quantity-commit test extended (fails without `setApiError(null)`) |
| Manual checks Stores bullet | 1, 7, 8 | NavBar 'Utilities', StoreManager labels | pass |

Fixes applied by checkers: Summary wording; Step 6 "the file's top-level `beforeEach`"; `npm run lint` in Step 6's run box; review Pass 1 step annotations; Pass 3 DD-3 Chosen annotation. Applied by the orchestrator: DD-27 test extension; race-test `assert not session.deleted`; this Summary pointer.

No Pass 3 finding remains open, so nothing is tagged "resolve during implementation".

### Descriptive cleanup
Descriptive cleanup: 0 fixed, 3 dropped (already resolved by later passes: the ingredient fallback sentence now covers both cases, `raguEdit` replaced the fixture claim, DD-18 records the re-attribution). Anchor lint: 0 problems.

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| Manual checks need a real store; live store table empty (found Pass 3, missed Pass 2) | major | subagent-6:completeness | incomplete_reads | manual checks checked against code, not the live reference rows they need | yes | not logged (review due: critical only) |
| No Edit product test on an ingredient-less product (found Pass 2, missed Pass 1) | major | subagent-5:verification | scoped_too_narrowly | tests checked per behaviour, not the new state × the new surface | yes | not logged (review due: critical only) |

### Plan-Creator Misses
| Finding | Severity | Unit | Ledger id |
|---|---|---|---|
| Pinned "No ingredient" breaks existing exact-list option tests | major | research-4:test-infra | not logged (review due: critical only) |
| Density guard sits outside `buildLink()`; edit form would clear a shared density | major | research-2:dependency-impact | not logged (review due: critical only) |

Step 7: skipped (nested; caller reviews assumed decisions).
