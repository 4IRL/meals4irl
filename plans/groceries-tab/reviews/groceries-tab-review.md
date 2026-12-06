# Review: Groceries Tab (F13)

## Review — 2026-12-06
Plan snapshot: /home/rmila/Code/meals4irl plans/groceries-tab/groceries-tab.md blob 2d57e664af68aa7f891ad8a6b93183f29380e0b8

### Summary
Needs changes. The contract and research are sound (no backend change; wire shapes, endpoint literals
and impact map check out). The gaps were in the tab's layout (no scroll container under M4I's
`overflow-hidden` main), concurrency of row writes, a lint failure from props introduced before their
use, timer handling in the Undo test, catalog/load failure paths, and test coverage of the Green
behaviour. 19 mechanical fixes were applied and 15 design decisions settled (8 asked, 5 assumed under
the DD policy, 2 by UI rules).

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 1 major, 6 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 3 major, 4 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 1 major, 4 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 2 major, 7 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 2 major, 6 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 3 major, 4 minor |

(Ordering and Completeness returned their JSON inside a markdown fence; parsed after stripping it.)

### Findings

#### Major (should fix)
- **[Step 3] No scroll container under M4I's `overflow-hidden` main** _(#1, #2)_: a long list is clipped on a phone. → M1.
- **[Step 3] `generateResult`/`onDismissGenerateResult` unused until Step 6** _(#3)_: `@typescript-eslint/no-unused-vars` fails Step 3's lint (verified with a scratch component). → pass1-DD-1.
- **[Step 4] Row-write lock races** _(#2, #6)_: one `busyLineId` lets two moves in one store renumber from a stale order. → pass1-DD-2.
- **[Step 4] Undo-expiry test fakes `setTimeout` for the whole test** _(#5)_: RTL `findBy`/`waitFor` hang under Vitest fake timers (verified). → M12.
- **[Step 4] No Red tests for failure/lock paths of the Green code** _(#5)_. → pass1-DD-11.
- **[Step 5] Manual add silently overwrites a listed line's qty/source** _(#2, #6)_. → pass1-DD-4.
- **[Step 6] Notices region empty when generate only wrote lines** _(#2)_. → pass1-DD-3.
- **[Step 9] CLAUDE.md still says the Groceries tab is a static mock** _(#4)_. → M9.
- **[Step 9] Human-verification hand-off has no carrier** _(#3, #4)_: `/run-plan` relays no final-report text. → pass1-DD-6.
- **[Human verification] Live-DB writes unnamed, no backup instruction** _(#6)_. → M17.

#### Minor (nice to fix)
- **[Step 1] Missing `ingredientLineUnitOptions` import in MealPlanTypes.ts** _(#1, #3, #4)_ → M2.
- **[Step 1] `ingredientLineUnitOptions` duplicates `containerUnitOptions`** _(#2, #4)_ → pass1-DD-8.
- **[Step 1] Verify omits M4I.test.tsx** _(#5)_ → M15.
- **[Step 2] lib → hooks import (`ingredientOptionLabel`)** _(#4)_ → pass1-DD-9.
- **[Step 2/4] Move test should assert concrete renumbered values; duplicate/fractional storeOrder case** _(#5)_ → M13.
- **[Step 3] M4I needs `GroceryGenerateResult` import** _(#1, #3)_ → M3.
- **[Step 3] Pill color assertion: hex vs jsdom rgb()** _(#1, #5)_ → M4.
- **[Step 3/6] `formatQtyUnit` doesn't round** _(#1)_ → M5.
- **[Step 3] DD-13 48 px not carried to every button** _(#1)_ → M6.
- **[Step 3] Default catalog mocks so Step 5 doesn't break Step 3/4 tests** _(#3)_ → M16.
- **[Step 3] Empty-state wording false under a store filter** _(#6)_ → pass1-DD-14 (rule U8).
- **[Step 5] Catalog load failure interaction with the list** _(#1)_ → pass1-DD-5.
- **[Step 5] Cross-feature `Pantry/formStyles` import** _(#4)_ → pass1-DD-10.
- **[Step 5] Green behaviours (cap, Enter, blur, lock) untested** _(#5)_ → pass1-DD-13.
- **[Step 6] Date pin needs try/finally `useRealTimers`** _(#4)_ → M10.
- **[Step 6] Reset names should come from `generateResult.lines`** _(#2)_ → M7.
- **[Step 6] manualConflicts name fallback** _(#6)_ → M18.
- **[Step 6] DD-3 persistence untested in M4I** _(#5)_ → pass1-DD-12.
- **[Step 7] Failed refetch must reset `listedProductIds`** _(#2)_ → M8.
- **[Step 7] Click-then-hide test needs a queued refetch result** _(#5)_ → M14.
- **[Step 7] Accessible name doesn't contain the visible label** _(#4)_ → pass1-DD-7.
- **[Step 7] Pantry button below 48 px** _(#6)_ → pass1-DD-15 (rule U14).
- **[Step 9/Status] Status should record the human gate; API file name differs from META-PLAN** _(#6)_ → M19.
- **[Step 10] `grep -rn sampleGrocery frontend` scans node_modules** _(#4)_ → M11.

#### Descriptive (deferred to final cleanup)
- Anchor lint: 9 `path:NNN` line citations in Research Findings and Step 7.

### To-Do: Mechanical Fixes (auto-applied)
Applied sequentially by one fixer (all edit one file), each with a dry run:
- [x] M1 Scroll container layout (Step 3) _(applied by fixing subagent)_
- [x] M2 Import `ingredientLineUnitOptions` in MealPlanTypes.ts (Step 1) _(applied)_
- [x] M3 `GroceryGenerateResult` import in M4I.tsx (Step 3) _(applied)_
- [x] M4 Pill color via `toHaveStyle` hex (Step 3; dry-run: jsdom reads rgb, `toHaveStyle(hex)` passes) _(applied)_
- [x] M5 `formatQtyUnit(formatQty(qty), unit)` (Steps 3, 6) _(applied)_
- [x] M6 `min-h-12 min-w-12` on every tab button (Step 3) _(applied)_
- [x] M7 Reset names from `generateResult.lines` + test (Step 6) _(applied)_
- [x] M8 Failed grocery refetch nulls `listedProductIds` (Step 7) _(applied)_
- [x] M9 CLAUDE.md Groceries sentence + end-state grep (Steps 9, 10) _(applied)_
- [x] M10 try/finally `useRealTimers` for the planner date pin (Step 6) _(applied)_
- [x] M11 Scoped `sampleGrocery` grep (Step 10) _(applied)_
- [x] M12 Undo-expiry timer sequence (Step 4; dry-run showed the literal fix fails because the timer starts before faking, so the verified sequence fakes timers before the tap) _(applied)_
- [x] M13 Concrete move expectations; duplicate/fractional renumber case (Steps 2, 4) _(applied)_
- [x] M14 Pantry click test mock sequencing (Step 7) _(applied)_
- [x] M15 Step 1 Verify includes M4I.test.tsx _(applied)_
- [x] M16 Groceries test `beforeEach` defaults (Step 3) _(applied)_
- [x] M17 Human verification: live-DB writes, backup first _(applied)_
- [x] M18 manualConflicts `Item #<id>` fallback (Step 6) _(applied)_
- [x] M19 Status human-gate line; API file-name note in Deferred _(applied)_
- [x] Step 3 Red: every Groceries.test.tsx test (steps 4 and 5 included) renders through `renderGroceries()`, never `<Groceries />` directly, so step 6's required props cannot break typecheck (`shared/tsconfig.app.json` includes `../frontend`, tests too) _(applied by whole-document re-run)_

- [x] Notice text pluralizes ("1 line added or updated") (Step 6) _(applied inline by orchestrator; flagged by the whole-document re-run)_

#### Self-check evidence
All commands run from /home/rmila/Code/meals4irl on 2026-12-06 against the plan as it stands; `grep` is ugrep (exit 1 = no match).

| Edit | Check | Input | Result |
|---|---|---|---|
| Whole-doc (a) | sweep | plan file; `grep -n -- '<t>' plans/groceries-tab/groceries-tab.md` for `busyLineId`, `Pantry/formStyles`, `hooks/useIngredientLink`, `generateResult`, `GroceryGenerateResult`, `final report`, `per-line`, `that line` | PASS: no `busyLineId`; `Pantry/formStyles` only as the move source and the Step 5 gate; `useIngredientLink` only as the cut source; `generateResult` in Steps 3 only as "step 6 adds"; M4I `GroceryGenerateResult` import only in Step 6 Wire M4I; "final report" only in DD-21 ("no executor box copies..."); per-line only as "widened from per-line" (DD-9/DD-17), Step 4 lock text tab-wide |
| Whole-doc (c) | step count | `grep -n '^### ' plan` | PASS: 10 steps, numbered 1-10 in order |
| Whole-doc (b) | Step 1 Verify | `npx vitest run frontend/api/__tests__/groceryAPI.test.ts frontend/components/__tests__/M4I.test.tsx && npm run typecheck && npm run lint` | now: 1 file/5 tests pass (groceryAPI test absent), typecheck 0, lint 0; reachable after step 1 |
| Whole-doc (b) | Step 2 Verify (x2) | `npx vitest run frontend/components/Pantry frontend/lib` / `npx vitest run frontend/lib/__tests__/groceries.test.ts` | now: 8 files/187 pass exit 0 / "No test files found" exit 1 (expected until Step 2 Red creates it) |
| Whole-doc (b) | Steps 3-8 Verify | `npx vitest run <filters>` for each step | now: Step 3 exit 0 (M4I only), Step 4 `frontend/components/Groceries` exit 1 no files (created in Step 3, so reachable), Step 5 exit 0, Step 6 11 files/78 pass, Step 7 3 files/139 pass, Step 8 1 file/5 pass |
| M9, M11 | 1, 2, 3 | Step 10 end-state greps; defect = current tree; correct variant = scratch copy with Step 1 deletions (MealPlanTypes placeholder + comment, database.ts export, M4I mock) and Step 9's CLAUDE.md sentence applied | defect: `sampleGrocery` hits database.ts:893, M4I.tsx:6/49, MealPlanTypes.ts:289 comment (exit 0), CLAUDE.md:66 (exit 0), `interface GroceryItem ` (exit 0). Correct variant: all three exit 1, print nothing. PASS |
| Step 10 others | 1, 2 | `grep -n 'aria-disabled' frontend/components/Pantry/_Pantry.tsx`; `grep -n "view === 'groceries'" frontend/components/NavBar.tsx`; `grep -n 'extends BaseAPI' frontend/api/groceryAPI.ts` | now: aria-disabled only at the placeholder Step 7 replaces; NavBar literal twice (lines 28, 35), gone once Step 8 uses `view === tab.id`; groceryAPI.ts missing (exit 2) until Step 1. PASS (reachable) |
| DD-25 (pass1-DD-10) | 1, 2, 5 | Step 5 gate `grep -rn "Pantry/formStyles\|'\./formStyles'" frontend --include=*.ts --include=*.tsx \|\| true`; defect = current tree; correct = scratch copy with the five imports rewritten to `@/components/shared/formStyles`; importer list from `grep -rn formStyles frontend --include=*.ts --include=*.tsx` | defect prints 5 lines (exit 0 via `\|\| true`); correct prints nothing. Importer list = EditPantryItemModal (`./formStyles`) + ProductPicker, ProductEditForm, IngredientLinkFields, ProductCreateForm: matches the plan's closed list and pass1-DD-10's "five". PASS |
| DD-24 (pass1-DD-9) | 1, 5, 7 | `grep -rn ingredientOptionLabel frontend --include=*.ts --include=*.tsx`; `frontend/lib/ingredients.ts` imports; hook import block | importers = `_ScanModal.tsx` (from the hook) and `IngredientLinkFields.tsx`: matches the plan's "only two"; `Ingredient` already imported in lib/ingredients.ts; hook has an existing `from '@/lib/ingredients'` import; function has no other deps; lint has no import-cycle rule. Plan-wide: lib code cites `@/lib/ingredients` (Steps 2, 5). PASS |
| DD-23 (pass1-DD-8), M2 | 1, 7 | `frontend/assets/constants.ts` (`containerUnitOptions` line 25); MealPlanTypes.ts named import from `@/assets/constants` (lines 1-6) | `containerUnitOptions` exists `as const`; the named import exists to extend. PASS |
| DD-16 (pass1-DD-1), M3 | 1, 6, 7 | M4I.tsx (has `@/types/MealPlanTypes` import, line 4); consumer: Step 3 `<Groceries />`, Step 6 Green tab/Wire M4I, Groceries.test `renderGroceries()` | props, state and the `GroceryGenerateResult` import enter only in Step 6; Step 3/4/5 never pass props; `renderGroceries()` extended with defaults in Step 6. Gap found: Steps 4/5 tests were not told to use the helper; fixed (extra fix above). PASS after fix |
| DD-17 (pass1-DD-2), DD-9 | 1, 6, 7 | `rowWritePending` producer Step 4 Green; consumers Step 4 Red lock tests, Step 5 catalog-failure test | DD-9, DD-17, Step 4 Red ("a second line's" buttons, every check-off/move while move pending) and Green all say tab-wide; Step 5's add form has its own lock, no interaction. PASS |
| DD-19 (pass1-DD-4), DD-20 (pass1-DD-5), DD-28 (pass1-DD-13) | 1, 2, 6 | consumer `GroceryAddForm` `lines` prop; producer `loadList` → `getGroceryItems()` default (unchecked only, per Research); Step 3 `beforeEach` defaults (M16) | `lines={lines}` passed in Step 5 Green; exclusion of checked lines falls out of the default query, matching the Red; catalog defaults `[]` so Step 3/4 tests unaffected by `loadCatalog`. Tests would fail if exclusion/Retry/8-cap/Enter/blur/lock were missing (each a distinct assertion). PASS |
| DD-18 (pass1-DD-3) | 1, 2 | Step 6 Red/Green tab | Red asserts the exact sentence for N=2; Green renders it when `lines.length > 0`. Wording for N=1 ("1 lines") left to the owner (see needs_choice) |
| DD-21 (pass1-DD-6), M19 | 1, 4, 6 | `~/.claude/skills/run-feature/SKILL.md` *Verification brief* (line "Build it from the change itself") and "**Still needs you.**" bullet; plan `## Status`, Human verification | quoted lines exist; no executor box to stay unticked; Status `human gate: pending` line present; no new halt. PASS |
| DD-22 (pass1-DD-7), DD-30 (pass1-DD-15) | 1, 2 | `_Pantry.tsx` row (`item.product.name` at line 281; `PantryItem.product: Product` and `product_id: number` required) | aria-label source exists; `listedProductIds.has(item.product_id)` typechecks (number). `getAllByRole(.., /Add to Grocery List/i)` still matches the new names. PASS |
| DD-26 (pass1-DD-11), DD-27 (pass1-DD-12), DD-29 (pass1-DD-14) | 1, 2 | Step 4 Red, Step 6 Wire M4I, Step 3 Red; M4I.test.tsx mocks (MealPlanner, Pantry stubs) | each Green branch has a Red assertion that fails without it; M4I.test stub pattern exists to copy. PASS |
| M1, M6 | 1, 7 | Step 3 Green layout; M4I `<main>` `overflow-hidden`; Human verification phone bullet | root `h-full flex flex-col overflow-hidden` + `flex-grow min-h-0 overflow-y-auto` list wrapper stated; phone bullet has the scroll check; `min-h-12 min-w-12` listed for every tab button. PASS |
| M4 | 1, 2 | throwaway `frontend/components/Groceries/__tests__/zz_scratch.test.tsx` run with `npx vitest run frontend/components/Groceries`, then deleted (`git status` clean apart from plans/) | `toHaveStyle({ backgroundColor: '#1a2b3c' })` passes on a hex style; `not.toHaveStyle('#ffffff')` passes. PASS |
| M5, M7, M18 | 1, 7 | `frontend/lib/format.ts` (`formatQty(number)`, `formatQtyUnit(number\|string, unit)`); Step 3/6 text | every ingredient qty prescribes `formatQtyUnit(formatQty(qty), unit)`; reset names from `generateResult.lines`; `Item #<grocery_item_id>` fallback present. PASS |
| M8, M14 | 1, 2 | Step 7 Red/Green | null-on-failure and error-clear stated; click test queues two `getGroceryItems` results and asserts two calls. PASS |
| M10, M12, M13, M16 | 1, 2 | Step 4/6 Red text; MealPlanner.test.tsx `renderPlanner()` (line 39) | fake timers installed before the tap, real timers restored in finally; planner pin in try/finally; concrete `updateProduct` calls + `toHaveBeenCalledTimes(2)`; duplicate/fractional renumber case in Step 2. PASS |
| M15, M17 | 1, 7 | Step 1 Verify; Human verification preamble | Step 1 Verify runs (above); backup/live-DB text present and consistent with CLAUDE.md "Backups". PASS |
| Extra fix (renderGroceries) | 1, 7 | Step 3 Red, Step 6 Red (tab) | Step 6's "step 3-5 tests keep compiling unchanged" now holds by construction. PASS |

### Design Decisions

#### pass1-DD-1: [Step 3] Unused props fail lint
| # | Option | Trade-off |
|---|---|---|
| 1 | Introduce the props and M4I `generateResult` state in Step 6 | No dead props; Step 3 stays lint-clean |
| 2 | Keep in Step 3 and render a minimal notice | Splits the notices feature across steps |

**Labels:** kind=triage category=approach reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: introduce the props and M4I `generateResult` state in Step 6; Step 3 renders `<Groceries />` with no props (plan DD-16) (assumed: dd-policy, dd-261206-002)

#### pass1-DD-2: [Step 4] Row-write lock scope
| # | Option | Trade-off |
|---|---|---|
| 1 | Tab-wide: any row write in flight disables every check-off and move button | Simplest; no stale renumber |
| 2 | Per-store lock | More concurrency, more state |
| 3 | Per-line (as written) | Races on renumber |

**Labels:** kind=triage category=approach reversible=yes rework=med · Recommended: 1
**Chosen:** Option 1: tab-wide `rowWritePending` lock; any check-off, Undo or move in flight disables every check-off and move button (plan DD-17, DD-9 updated) (assumed: dd-policy, dd-261206-003)

#### pass1-DD-3: [Step 6] Notice when generate only wrote lines
| # | Option | Trade-off |
|---|---|---|
| 1 | "Grocery list updated: N lines added or updated." | Confirms the jump |
| 2 | Show nothing | Empty region |

**Labels:** kind=triage category=ux reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: "Grocery list updated: N lines added or updated." whenever `lines.length > 0` (plan DD-18) (asked, dd-261206-004)

#### pass1-DD-4: [Step 5] Manual add of an already-listed item
| # | Option | Trade-off |
|---|---|---|
| 1 | Hide items with an unchecked line from add-search results | Matches the pantry-button rule |
| 2 | Show qty and prefill | Edits via add |
| 3 | Warn only | Still overwrites |

**Labels:** kind=triage category=ux reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: hide items with an unchecked line from add-search results; checked lines don't count (plan DD-19) (asked, dd-261206-005)

#### pass1-DD-5: [Step 5] Catalog load failure
| # | Option | Trade-off |
|---|---|---|
| 1 | Load catalog separately; on failure hide the add form, show error + Retry | List stays usable |
| 2 | One combined load | Catalog failure blocks the list |

**Labels:** kind=triage category=error-handling reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: separate `loadCatalog`; on failure the add form is replaced by "Couldn't load products and ingredients." + Retry, list stays usable (plan DD-20) (asked, dd-261206-006)

#### pass1-DD-6: [Step 9] Human-verification hand-off
| # | Option | Trade-off |
|---|---|---|
| 1 | Drop the copy-to-final-report box; the Status line records the gate and `/run-feature`'s merge-gate brief (built by the orchestrator, who reads this plan) cites the Human verification section | Real carrier |
| 2 | Keep the box | No reader |

**Labels:** kind=triage category=process-rule reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: copy-to-final-report box dropped; Status line records the gate and the `/run-feature` orchestrator includes the Human verification checks in its Phase B brief (run-feature SKILL.md builds the brief "from the change itself"; no line says it reads the plan, so the plan names the orchestrator as carrier) (plan DD-21) (assumed: dd-policy, dd-261206-007)

#### pass1-DD-7: [Step 7] Pantry button accessible name
| # | Option | Trade-off |
|---|---|---|
| 1 | `aria-label="Add to Grocery List: <product name>"` | Contains the visible label (WCAG 2.5.3) |
| 2 | "Add <product> to Grocery List" | Label-in-name fails |

**Labels:** kind=triage category=ux-convention reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: `aria-label="Add to Grocery List: <product name>"` (plan DD-22) (assumed: dd-policy, dd-261206-008)

#### pass1-DD-8: [Step 1] Unit vocabulary declaration
| # | Option | Trade-off |
|---|---|---|
| 1 | `export const ingredientLineUnitOptions = containerUnitOptions;` with mirror comment | One source |
| 2 | Separate spread | Can drift |

**Labels:** kind=triage category=naming-structure reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: `export const ingredientLineUnitOptions = containerUnitOptions;` with mirror comment (plan DD-23) (asked, dd-261206-009)

#### pass1-DD-9: [Step 2] `ingredientOptionLabel` source
| # | Option | Trade-off |
|---|---|---|
| 1 | Move into `frontend/lib/ingredients.ts`; the hook imports and re-exports it | lib stays React-free |
| 2 | Import from the hook | First lib → hooks edge |

**Labels:** kind=triage category=naming-structure reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: move into `frontend/lib/ingredients.ts`; the hook imports and re-exports it (plan DD-24) (asked, dd-261206-010)

#### pass1-DD-10: [Step 5] `formStyles` location
| # | Option | Trade-off |
|---|---|---|
| 1 | Reuse `@/components/Pantry/formStyles` in place | Smaller diff |
| 2 | Move to `components/shared/formStyles.ts`, update its Pantry importers | No cross-feature dependency |

**Labels:** kind=triage category=naming-structure reversible=yes rework=low · Recommended: 1
**Chosen:** Option 2: move to `frontend/components/shared/formStyles.ts`, update its five Pantry importers (plan DD-25) (asked, dd-261206-011)

#### pass1-DD-11: [Step 4] Failure/lock-path tests
| # | Option | Trade-off |
|---|---|---|
| 1 | Add Red tests: failed Undo (error, offer ends, refetch); Undo disabled while pending; failed move (row error, line stays, refetch); buttons locked during a move | Covers the Green |
| 2 | Skip | Untested branches |

**Labels:** kind=triage category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: Red tests for failed Undo, Undo disabled while pending, failed move, buttons locked during a move (plan DD-26) (assumed: dd-policy, dd-261206-012)

#### pass1-DD-12: [Step 6] M4I persistence tests
| # | Option | Trade-off |
|---|---|---|
| 1 | Add: result survives a switch to Pantry and back; a second result replaces it; dismiss clears it | Pins DD-3 |
| 2 | Skip | — |

**Labels:** kind=triage category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: result survives Pantry and back; a second result replaces it; dismiss clears it (plan DD-27) (assumed: dd-policy, dd-261206-013)

#### pass1-DD-13: [Step 5] Add-form behaviour tests
| # | Option | Trade-off |
|---|---|---|
| 1 | Add Red tests for the 8-result cap, Enter submits, blur after a successful add, pending lock | Covers the Green |
| 2 | Skip | — |

**Labels:** kind=triage category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: Red tests for 8-result cap, Enter submits, focus leaves the form after add, pending lock (plan DD-28) (assumed: dd-policy, dd-261206-014)

#### pass1-DD-14: [Step 3] Empty state under a store filter (rule U8)
**Chosen:** "Nothing for <store> on the list." when a filter leaves no lines; "No grocery items yet." only for an empty list (plan DD-29) (rule U8, dd-261206-015)

#### pass1-DD-15: [Step 7] Pantry button target size (rule U14)
**Chosen:** `min-h-12` on the pantry "Add to Grocery List" button (plan DD-30) (rule U14, dd-261206-016)

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | MealPlanTypes.ts, M4I.tsx, database.ts, eslint.config.js |
| Type annotations | [x] | backend grocery models vs proposed TS interfaces |
| Error handling (status codes, exceptions, user feedback) | [x] | grocery_items.py, products.py, baseAPI.ts |
| Test coverage (happy path, sad path, edge cases) | [x] | Groceries/Pantry/MealPlanner/M4I tests; timer dry-runs |
| Breaking changes (API contracts, shared state, DB schema) | [x] | No backend change; Pantry.test placeholder test replaced |
| Config consistency (env vars, requirements pins, lint rules) | [x] | eslint no-unused-vars verified; no new dependency |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | API file casing, `_`-entry files, CLAUDE.md drift |

## Review — 2026-12-06 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/groceries-tab/groceries-tab.md blob eea8db10c18b4a528e46115daa400edcde8347c7

### Summary
Pass-1 resolutions hold (re-verified by all six reviewers; Ordering and Integration PASS with 0
findings, Correctness PASS with 1 descriptive). Four majors remain: the move batch can release its
lock before sibling PUTs settle, a move renumbers only the listed subset of a store, the Pantry
button tests race the independent grocery load, and the live-write list in Human verification
omits moves and the pantry add.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 1 minor (descriptive) |
| 2 | Full-Stack Trace | FAIL | 0 critical, 1 major, 4 minor |
| 3 | Ordering & Cleanup | PASS | 0 |
| 4 | Integration & Conventions | PASS | 0 |
| 5 | Verification & Coverage | FAIL | 0 critical, 1 major, 4 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 2 major, 2 minor |

### Findings

#### Major (should fix)
- **[Step 4] `Promise.all` releases the lock and refetches while sibling PUTs still run** _(#2)_ → pass2-DD-1.
- **[Step 4] Move renumbers only the listed subset of a store** _(#6)_: unlisted same-store products end up tied or out of order; permanent Product writes → pass2-DD-2.
- **[Step 7] Pantry button tests race the separate grocery load; absence assertions can pass vacuously** _(#5, #1)_ → P2-M1.
- **[Human verification] Live-write list omits moves and the pantry/manual add on checked lines** _(#6)_ → P2-M8.

#### Minor (nice to fix)
- **[Step 4] Failed check-off doesn't refetch** _(#2)_ → pass2-DD-3.
- **[Step 6] Notices render before the list and catalog load (name flash)** _(#2)_ → pass2-DD-4 (rule U8).
- **[Step 4] `rowError` lifetime unspecified** _(#6)_ → pass2-DD-5 (rule U7).
- **[Step 6] Generate uses a week fixed at mount, unnamed** _(#6)_ → pass2-DD-6.
- **[Step 5] Qty string→number cast and finiteness** _(#2)_ → P2-M2.
- **[Step 2] `-Infinity` keys compared by subtraction give NaN** _(#2)_ → P2-M3.
- **[Step 6] Planner tests don't mock `getMealPlansDateBounded`** _(#5)_ → P2-M4.
- **[Step 5] Post-add focus assertion vacuous/unsatisfiable** _(#5)_ → P2-M5.
- **[Step 2] No `down` / unknown-store cases** _(#5)_ → P2-M6.
- **[Step 6] Name-lookup fallbacks not individually asserted** _(#5)_ → P2-M7.

### To-Do: Mechanical Fixes (auto-applied)
- [x] P2-M1 Step 7 Red: presence via `await findAllByRole/findByRole`; every absence assertion first awaits `waitFor(() => expect(getGroceryItems).toHaveBeenCalledTimes(n))` plus a `findBy` of a present sibling (listed-product case) or of the error notice (failure cases). _(applied by fixing subagent)_
- [x] P2-M2 Step 5: qty parsed with `Number(value)`, must satisfy `Number.isFinite(n) && n > 0`, posted as a number; Red adds `1e999`. _(applied by fixing subagent)_
- [x] P2-M3 Step 2: compare sort keys with `<`/`>`, never subtraction; Red adds two null-`storeOrder` lines of one store ordered by name then id. _(applied by fixing subagent)_
- [x] P2-M4 Step 6 Red (planner): each new test sets `getMealPlansDateBounded.mockResolvedValue([])` and awaits the grid before pressing Generate. _(applied by fixing subagent)_
- [x] P2-M5 Step 5: replace the `document.body` focus assertion with Enter-path assertions that the search and qty inputs are not focused after success; Green blurs the active element after a successful add. _(applied by fixing subagent)_
- [x] P2-M6 Step 2 Red: `down` case, bottom line's `down` returns null, a product with an unknown store_id sorts into section 1 and `planMove` returns null for it. _(applied by fixing subagent)_
- [x] P2-M7 Step 6 Red (tab): conflict resolved via catalog, conflict resolving nowhere (`Item #<id>`), unresolved ingredient missing from catalog (`Ingredient #<id>`). _(applied by fixing subagent)_
- [x] P2-M8 Human verification: name the move writes (PUT /product storeOrder, store renumbered, no Undo) and that the pantry button / manual add on a Product or Ingredient with a checked line overwrites its qty, unchecks it and sets `source=manual`. _(applied by fixing subagent)_

- [x] Step 4 now introduces `loadCatalog` / `catalog` / `catalogError` and the catalog error + Retry (Step 4 needs the catalog for `planMove`; it was introduced in Step 5); Step 5 reuses them, Step 3's `beforeEach` note and layout updated, Step 5's catalog-failure Red reduced to the add-form appearance _(applied by whole-document re-run)_
- [x] Step 4 Green: `handleMove` returns early when `catalog` is null (type narrowing for `catalog.products`) _(applied by whole-document re-run)_
- [x] Step 4 Red (DD-35): the store-chip clear check presses the failed line's own store chip, so the line stays visible and the absence is not vacuous _(applied by whole-document re-run)_
- [x] Step 5 Green: Add button is `type="submit"` in the `<form noValidate>` (Enter submits only with a submit button when the form has two fields); Red notes the qty focus check bites only while the qty input stays mounted _(applied by whole-document re-run; found by the P2-M5 throwaway)_

#### Self-check evidence
All commands run from /home/rmila/Code/meals4irl on 2026-12-06 against the plan as it stands; `grep` is ugrep (exit 1 = no match). Branch `feature/groceries-tab`; `git status --short` after every throwaway: `?? plans/groceries-tab/` only.

| Edit | Check | Input | Result |
|---|---|---|---|
| P2-M1 | 1, 2 | `frontend/components/Pantry/__tests__/Pantry.test.tsx`: `renderPantry()` awaits only `findByText('Ragu Sauce')`; no groceryAPI mock yet | the grocery load is not awaited by the helper, so the race is real; Step 7 Red now awaits `getGroceryItems` call count plus a present sibling / the error notice before every absence. PASS |
| P2-M2 | 1, 2 | `node -e 'Number("1e999")…'` | `Infinity`, `Number.isFinite` false; `Number("")` 0, `Number("abc")` NaN, `Number(" 2 ")` 2: all rejected/accepted as the Green states. PASS |
| P2-M3 | 1, 2 | `node -e 'console.log(-Infinity - -Infinity)'`; scratch comparator `pm.mjs` | `NaN` (subtraction breaks the comparator); `<`/`>` comparator sorts Ant#3, Zed#4, Zed#5 as the Red states. PASS |
| P2-M4 | 1, 2 | `MealPlanner.test.tsx` `beforeEach` (`vi.clearAllMocks()`, `getRecipes.mockResolvedValue([])` only); existing tests' `await screen.findAllByText('Add Meal')` | no `getMealPlansDateBounded` default exists; grid wait idiom copied from the existing tests; `toFake: ['Date']` leaves `findBy*` timers real. PASS |
| P2-M5 | 1, 2 | throwaway `frontend/components/Groceries/__tests__/zz_scratch.test.tsx` via `npx vitest run frontend/components/Groceries`, then deleted | first run: Enter did not submit (no submit button, two inputs); with `type="submit"` Add: blur=true passes both `not.toHaveFocus()`, blur=false fails `expect(qty).not.toHaveFocus()` ("Received element is focused"), 1 failed / 1 passed. Assertion bites while qty stays mounted; extra fix added. PASS |
| P2-M6, pass2-DD-2 | 1, 2, 6 | scratch `node pm.mjs` (pure comparator + rule simulation, config-free) | A,D listed: D up → D=1,A=2,B=3,C=4; A down → B=1,C=2,D=3,A=4; A up null; D down null. B,C listed: C up → C=2,B=3. Nut/Bread → Bread=1,Nut=2,Apple=3. 1/1/1.5 → Cheese=1,Apple=2,Bread=3. Step 4 fixture Aldi#2 up → Aldi#2=1, Aldi#1=2, unlisted=3 (3 calls; listed-only would be 2). Values match Step 2 and Step 4 Red text. PASS |
| P2-M7 | 1, 2 | Step 6 Red (tab) | three fallback tests each assert a distinct string (catalog name, `Item #<grocery_item_id>`, `Ingredient #<ingredient_id>`) and fail if that branch is missing. PASS |
| P2-M8 | 1, 7 | Human verification preamble vs Steps 4, 5, 7 Green | move writes (full-store renumber, no Undo) and checked-line overwrite (POST upsert unchecks, `source=manual`, per Research) stated. PASS |
| pass2-DD-1 (DD-31) | 1, 2, 6 | Step 4 Red "Batch settling" / Green `handleMove` | Red mocks reject → deferred → resolve; asserts buttons disabled and no refetch until the deferred settles, then exactly one refetch and the `boom` row error; Green uses `Promise.allSettled` then `loadList()` then releases. PASS |
| pass2-DD-2 (DD-32) | 1, 5, 6, 7 | sweep `grep -n -- 'planMove(\|canMove(\|catalogLoading\|listed lines\|product lines 1..n\|reorder keep\|move buttons still work' plan` | `planMove(`/`canMove(` appear only with the five-argument form (Step 2 Red, Step 4 Green); `catalogLoading`, `product lines 1..n`, `reorder keep`, `move buttons still work`: no match (exit 1); "listed lines" only in DD-2/Sort spec "not only the listed lines". `Product` added to Step 2 Green imports. PASS |
| pass2-DD-3 (DD-33) | 1, 2 | Step 4 Red/Green | Red asserts `getGroceryItems` called again after a failed check-off with the line and error still shown; Green calls `loadList()`. PASS |
| pass2-DD-4 (DD-34) | 1, 2, 6 | Step 6 Red/Green tab; producers `loadList` (Step 3) and `loadCatalog` (Step 4) | settle flags never reset, so a later Retry/refetch does not hide notices; Red uses deferred `getGroceryItems`/`getProducts`. PASS |
| pass2-DD-5 (DD-35) | 1, 2 | Step 4 Red/Green | clear on next row action and own-store chip press (non-vacuous; extra fix). PASS |
| pass2-DD-6 (DD-36) | 1, 2 | `grep -rn setDateWeekStartsWith frontend` | only the `useState` in `_MealPlannerStates.tsx:42` and its export (TODO comment): the week is fixed at mount; M4I renders only the active tab (`renderActiveTab`), so a tab switch remounts. Deferred bullet rewritten. PASS |
| Whole-doc order | 6, 7 | Steps 3-6 producers/consumers | Step 4's `planMove` caller needs `catalog.products`: `loadCatalog` now created in Step 4 (was Step 5); `catalog` object holds `ingredients` too, so no unused state before Step 5; Step 3 mocks `getProducts`/`getIngredients` (default `[]`) before Step 4 uses them; Step 5 Green/Red and Step 6 lookups reuse Step 4's state. No symbol used before it is created. PASS |
| Whole-doc | step count | `grep -n '^### ' plan` | 10 steps, numbered 1-10 in order. PASS |
| Whole-doc | Verify gates | Step 1 `npx vitest run frontend/api/__tests__/groceryAPI.test.ts frontend/components/__tests__/M4I.test.tsx`; Step 2 `npx vitest run frontend/components/Pantry frontend/lib` and `…/groceries.test.ts`; Step 3 `…Groceries …M4I.test.tsx`; Step 4 `…Groceries`; Step 5 `…Groceries frontend/lib`; Step 6 `…MealPlanner …Groceries …M4I.test.tsx`; Step 7 `…Pantry`; Step 8 `…__tests__`; `npm run typecheck`; `npm run lint` | now: 1 file/5 pass exit 0; 8 files/187 exit 0; "No test files found" exit 1 (file created by Step 2 Red); 1/5 exit 0; "No test files found" exit 1 (dir created by Step 3); 5/48 exit 0; 11/78 exit 0; 3/139 exit 0; 1/5 exit 0; typecheck exit 0; lint exit 0. Reachable after each step. PASS |
| Whole-doc | Step 5 / Step 10 greps | formStyles gate; `sampleGrocery` (frontend, CLAUDE.md), `interface GroceryItem `, `extends BaseAPI`, `aria-disabled`, `view === 'groceries'` | pre-implementation: formStyles prints the 5 importers (exit 0 via `\|\| true`); `sampleGrocery` database.ts:893, M4I.tsx:6/49, MealPlanTypes.ts:289, CLAUDE.md:66; `GroceryItem` :293; groceryAPI.ts missing (exit 2); `aria-disabled` _Pantry.tsx:301; NavBar :28/:35. Same as pass 1; each cleared by its step. PASS |

### Design Decisions

#### pass2-DD-1: [Step 4] Move batch settling
| # | Option | Trade-off |
|---|---|---|
| 1 | `Promise.allSettled`; wait for every PUT, then refetch and release the lock; any rejection sets the row error | Lock covers the whole batch |
| 2 | Sequential PUTs stopping at first failure | Slower; partial state |
| 3 | `Promise.all` (as written) | Releases early |

**Labels:** kind=triage category=approach reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: `handleMove` uses `Promise.allSettled` over the PUTs; after all settle it calls `loadList()` once and only then releases `rowWritePending`; any rejection sets the row error to the first rejection's message (plan DD-31) (assumed: dd-policy, dd-261206-017)

#### pass2-DD-2: [Steps 2, 4] Renumber scope
| # | Option | Trade-off |
|---|---|---|
| 1 | Renumber the store's full product sequence (from the loaded catalog); moved product placed past its nearest listed same-store neighbour; PUT only changed; moves disabled while the catalog is unavailable | Unlisted order preserved |
| 2 | Subset renumber, documented | Ties and jumps among unlisted products |

**Labels:** kind=triage category=approach reversible=costly rework=med · Recommended: 1
**Chosen:** Option 1: `planMove(sorted, lineId, dir, stores, products)` renumbers the store's full catalog product sequence (sorted `storeOrder ?? -Infinity`, `productLabel`, id), reinserting the moved product before/after its nearest listed same-store neighbour; only changed entries PUT; move buttons disabled while the catalog is loading or failed; `loadCatalog` moved into Step 4 (plan DD-32; DD-2, DD-4, DD-20, Sort spec updated) (asked, dd-261206-018)

#### pass2-DD-3: [Step 4] Failed check-off
| # | Option | Trade-off |
|---|---|---|
| 1 | Also refetch, like failed Undo and failed move | Stale rows clear |
| 2 | Keep the row without refetch | Stale row can keep failing |

**Labels:** kind=triage category=error-handling reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: a failed check-off also calls `loadList()`; the row error is kept and shows if the line is still listed (plan DD-33) (assumed: dd-policy, dd-261206-019)

#### pass2-DD-4: [Step 6] Notices timing (rule U8)
**Chosen:** The notices region renders only after the first `loadList` and `loadCatalog` attempts have both settled (success or failure); Red asserts no region and no `Item #`/`Ingredient #` text before the deferred loads resolve (plan DD-34) (rule U8, dd-261206-020)

#### pass2-DD-5: [Step 4] Row error lifetime (rule U7)
**Chosen:** `rowError` clears when another check-off, Undo or move starts or the store filter changes; Red asserts it clears on the next action and on a chip press (plan DD-35) (rule U7, dd-261206-021)

#### pass2-DD-6: [Step 6] Generate week visibility
| # | Option | Trade-off |
|---|---|---|
| 1 | Name the week on the button and in the notice | Stale week visible |
| 2 | Recompute at click | Grid and generate can disagree |
| 3 | No change, note in Deferred | — |

**Labels:** kind=triage category=ux reversible=yes rework=low · Recommended: 1
**Chosen:** Hold; week selector intaken via /new-feature at F13's fold-back (asked, dd-261206-022) (plan DD-36; Deferred bullet rewritten)

## Review — 2026-12-06 (Pass 3)
Plan snapshot: /home/rmila/Code/meals4irl plans/groceries-tab/groceries-tab.md blob 24986e78a8f89b39e8493be67560613a87242f78

### Summary
Pass-1 and pass-2 resolutions hold: all six reviewers re-verified them, and Ordering and Integration
PASS. One new critical, which three reviewers found independently (#1, #2, #6; counted once here):
`handleMove` reloads the list but never the catalog. A second move in the same store in one visit
therefore renumbers from stale `storeOrder` values, and it can send the wrong PUT set or none.
Verification found that Step 3 has a test that can't be triggered in Step 3, and that Vitest 4's
`clearAllMocks` lets mocks leak from one test into the next. 5 mechanical fixes were applied and 2
design decisions were assumed under the DD policy. Final descriptive cleanup done.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 1 critical, 0 major, 0 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 1 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 2 minor (descriptive) |
| 5 | Verification & Coverage | FAIL | 0 critical, 2 major, 2 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 1 major, 0 minor |

(The stale-catalog finding from #1 (critical), #2 (major) and #6 (major) is one root cause. It is deduplicated to one critical → pass3-DD-1.)

### Findings

#### Critical (must fix)
- **[Step 4] Catalog never refreshed after a move; the next move in the same store renumbers from stale `storeOrder` and can PUT the wrong set or nothing** _(#1, #2, #6)_: these are permanent Product writes with no Undo. → pass3-DD-1.

#### Major (should fix)
- **[Step 3] "A failed refetch keeps the lines" test can't be triggered in Step 3** _(#5)_: the first second-load trigger (check-off) arrives in Step 4. → pass3-DD-2.
- **[Steps 3, 4, 5, 6, 7] Vitest 4 `clearAllMocks`/`restoreAllMocks` keep `vi.fn()` implementations, so deferred and rejecting mocks leak between tests** _(#5)_. → P3-M1.

#### Minor (nice to fix)
- **[Step 5] DD-19 exclusion test can't catch one merged product/ingredient id set** _(#5)_ → P3-M2.
- **[Step 4] Catalog Retry test must resolve to the catalog fixture, not the `[]` default** _(#5)_ → P3-M3.
- **[Summary] Sizing total 6/14, but its components add up to 5** _(#4, descriptive)_ → P3-M4.
- **[Deferred] F32 / F10 overlap on Pantry files not recorded** _(#4, descriptive)_ → P3-M5.

### To-Do: Mechanical Fixes (auto-applied)
- [x] P3-M1 Step 3 Red: the top-level `beforeEach` starts with `vi.resetAllMocks()`, then sets every default (`getProducts`/`getIngredients` `[]`, `getStores` two-store fixture, `getGroceryItems` fixture list, `updateGroceryItem`/`updateProduct`/`createGroceryItem` resolving minimal objects). Step 4's nested `beforeEach` keeps the catalog fixture so moves are enabled. Step 6 (MealPlanner.test) and Step 7 (Pantry.test) use a per-mock `mockReset()` plus a default in the existing `beforeEach` and `*Once` variants, not `resetAllMocks` (it would change existing tests: Pantry's `productsAPI` factory default `getProducts: vi.fn().mockResolvedValue([])`, MealPlanner's persistent `getMealPlansDateBounded.mockResolvedValue([])`). Step 3 M4I.test clears `groceriesProps` in the existing `beforeEach` next to `pantryProps`. _(applied)_
- [x] P3-M2 Step 5 Red: a Product and an Ingredient share an id and only the Product is listed, so the Ingredient still appears (and the reverse). Green states two id sets, one per kind. _(applied)_
- [x] P3-M3 Step 4 Red catalog gating: `getProducts.mockRejectedValueOnce(...)` then `.mockResolvedValueOnce(<catalog fixture>)` for the retried call. _(applied)_
- [x] P3-M4 Sizing `6/14` → `5/14` (band M unchanged; no other occurrence in the plan, review or META-PLAN). _(applied)_
- [x] P3-M5 Deferred: **Coupling for F32 / F10** bullet; cites META-PLAN's *Dependencies & couplings (remaining work)* → *Couplings to honor (catalog)* (heading names checked with `grep -n` on plans/META-PLAN.md). _(applied)_

#### Self-check evidence
All commands run from /home/rmila/Code/meals4irl on 2026-12-06 against the plan as it stands. Branch `feature/groceries-tab`. `git status --short` after the throwaway: `?? plans/groceries-tab/` only.

| Edit | Check | Input | Result |
|---|---|---|---|
| P3-M1 | 1, 2 | throwaway `frontend/lib/__tests__/zz_tmp_mocks.test.ts` via `npx vitest run frontend/lib/__tests__/zz_tmp_mocks.test.ts`, then deleted | after `mockReturnValue('persist')` + `mockReturnValueOnce('once')`: `clearAllMocks` → next test gets `['once','persist']`; `restoreAllMocks` → `['once','persist']`; `resetAllMocks` → `[undefined, undefined]`. 6/6 assertions pass, exit 0. Leak confirmed; the fix works. PASS |
| P3-M1 | 7 | Pantry.test.tsx (`afterEach` clear+restore; `productsAPI` factory `getProducts: vi.fn().mockResolvedValue([])`), MealPlanner.test.tsx (`beforeEach` clear; persistent `getMealPlansDateBounded.mockResolvedValue([])` in the recipe-fetch describe), M4I.test.tsx (stubs, `pantryProps` reset) | `resetAllMocks` would wipe the Pantry factory default (same mechanism as the throwaway's `undefined`), so those files use per-mock `mockReset()` on the new grocery mocks only. Existing tests unchanged. PASS |
| P3-M2 | 1, 2 | Step 5 Red/Green | the shared-id fixture fails a one-merged-set implementation; Green says one id set per kind. PASS |
| P3-M3 | 1, 2 | Step 4 Red | the retried call resolves to the catalog, so the "move enabled" assertion is satisfiable. It also holds under the describe's persistent catalog default. PASS |
| P3-M4 | 1 | `grep -n "6/14\|5/14"` over plan, review, META-PLAN | only the plan's Sizing line; now `5/14` (1+0+0+2+0+1+1). PASS |
| P3-M5 | 1, 7 | `grep -n "^## \|^### \|Couplings to honor" plans/META-PLAN.md`; `grep -rn formStyles frontend` | section "Dependencies & couplings (remaining work)" and bullet "Couplings to honor (catalog)" exist; five importers incl. EditPantryItemModal.tsx. PASS |
| pass3-DD-1 (DD-37) | 1, 2, 5, 6 | scratch `node sim.mjs` (pure DD-32 rule, config-free) on the Step 4 fixture | move 1 Aldi#2 up → `[Aldi#2=1, Aldi#1=2, unlisted=3]`; refreshed lines sort Aldi#2, Costco, Aldi#1; move 2 Aldi#2 down with the fresh catalog → `[Aldi#1=1, Aldi#2=2]` (2 calls); with the stale catalog → `[unlisted=3]` only. The Red values match, and the test fails under the defect. PASS |
| pass3-DD-1 (DD-37) | 6, 7 | consumers of `catalog`/`catalogError`: move gating, `handleMove` guard, Step 5 add-form gating, Step 6 notices (`catalogSettled` first-attempt only), DD-20/DD-31/DD-32 text | moves disabled on `catalogError !== null`; `catalogError` cleared only on success (was "cleared when a retry starts", or a Retry in flight would re-enable moves on a stale catalog); add form needs `catalogError === null`; DD-31 updated; check-off/Undo/add reload only the list (no `storeOrder` change). DD-34 unaffected (flags never reset). PASS |
| pass3-DD-2 (DD-38) | 1, 6 | Step 3 Red/Green, Step 4 Red | removed from Step 3 (pointer to DD-38 left); Step 4 Red queues `getGroceryItems.mockRejectedValueOnce` after the initial load, taps Check off, and asserts the other lines stay with the error above. Step 3 Green's "keep `lines`" sentence kept. PASS |
| Whole-doc | sweep | `grep -nF` for `cleared when a retry starts`, `await loadList()`, ``calls `loadList()` once``, `a failed refetch keeps`, `6/14`, `refetch, and the next move`, ``catalog !== null` `` | all exit 1 (no stale text); `resetAllMocks`/`clearAllMocks` mentions consistent across Steps 3, 6, 7. PASS |
| Whole-doc | step count | `grep -n '^### ' plan` | 10 steps, numbered 1-10. PASS |
| Whole-doc | ordering | DD-37 / DD-38 symbols | `loadCatalog`, `catalogError` created in Step 4 and used from Step 4 on; Step 3 mocks already include `updateProduct`/`updateGroceryItem`/`createGroceryItem`; nothing used before its step. PASS |
| Whole-doc | Verify gates | each step's `npx vitest run …`, `npm run typecheck`, `npm run lint`, `npm run test`, `cd backend && .venv/bin/pytest -q` | Step 1 1 file/5 exit 0; Step 2 8/187 exit 0 and `groceries.test.ts` "No test files found" exit 1 (created by Step 2 Red); Step 3 1/5 exit 0; Step 4 "No test files found" exit 1 (dir created in Step 3); Step 5 5/48 exit 0; Step 6 11/78 exit 0; Step 7 3/139 exit 0; Step 8 1/5 exit 0; typecheck 0; lint 0; `npm run test` 35 files/416 exit 0; pytest 717 passed, 5 skipped. Each gate becomes reachable after its step. PASS |
| Whole-doc | Step 5 / Step 10 greps | formStyles gate; `sampleGrocery` (frontend, CLAUDE.md), `interface GroceryItem `, `extends BaseAPI`, `aria-disabled`, `view === 'groceries'` | pre-implementation, same as pass 2: formStyles prints the 5 importers (exit 0 via `\|\| true`); `sampleGrocery` hits database.ts, M4I.tsx, MealPlanTypes.ts comment, CLAUDE.md; `GroceryItem` hit; groceryAPI.ts missing (exit 2); `aria-disabled` in _Pantry.tsx; NavBar literal twice. Each is cleared by its step. PASS |

### Design Decisions

#### pass3-DD-1: [Step 4] Catalog refresh after a move
| # | Option | Trade-off |
|---|---|---|
| 1 | After the PUTs settle, `await Promise.allSettled([loadList(), loadCatalog()])` before releasing `rowWritePending`; a failed catalog reload sets `catalogError` and disables moves | One extra `GET /products/` per move; one source of truth |
| 2 | Patch `catalog.products` from fulfilled PUT responses; reload on any rejection | No extra request; more branches; relies on PUT atomicity |
| 3 | Take listed products' `storeOrder` from the reloaded lines, the catalog only for unlisted ones | Split source of truth; changes the Step 2 contract |

**Labels:** kind=triage category=approach reversible=costly rework=low · Recommended: 1
**Chosen:** Option 1: refetch both after the PUTs settle (plan DD-37; DD-31, Step 4 Red/Green and Step 5 add-form gating updated; `catalogError` now cleared only on a successful load; check-off/Undo/add reload only the list) (assumed: dd-policy, dd-261206-023)

#### pass3-DD-2: [Steps 3, 4] Failed-refetch test placement
| # | Option | Trade-off |
|---|---|---|
| 1 | Move the test to Step 4, triggered by a check-off whose follow-up reload rejects | Uses an existing trigger |
| 2 | Keep it in Step 3 and add a Refresh button | UI no DD asks for |

**Labels:** kind=triage category=tests reversible=yes rework=low · Recommended: 1
**Chosen:** Option 1: move the test to Step 4, triggered by a check-off with `getGroceryItems.mockRejectedValueOnce` queued for the follow-up reload (plan DD-38) (assumed: dd-policy, dd-261206-024)

### Descriptive cleanup: 9 fixed, 1 dropped
`anchor_lint.py` before: 9 `line-citation` hits (Research Findings *Impact*, Step 7 Green). Each `path:NNN` was replaced with the symbol or text it pointed at: the `export const sampleGrocery` in database.ts, M4I.tsx's import and `renderGroceriesTab`, the placeholder `GroceryItem` interface, the `dateWeekStartsWith` `useState` in _MealPlannerStates.tsx, the top of `MealPlanner`, the `{/* Placeholder: … */}` `aria-disabled` block in `_Pantry.tsx`'s row actions, and the Pantry.test.tsx test `keeps "Add to Grocery List" as a tooltipped placeholder` (its exact title, which uses double quotes). Seven unflagged `~NNN` / `line N` citations of the same kind (MealPlanTypes.ts ~176-202 and ~287-299, database.ts ~892-904 / line 1, M4I.tsx lines 6 and 2, ScanModal.test.tsx ~1957, Pantry.test ~365-372) were also replaced with symbol or test-name anchors. After: `anchor-lint: 0 problem(s)`, exit 0. Dropped: the pass-2 Correctness descriptive finding, already addressed by P2-M1.

### Verdict
[x] Ready to proceed as-is
[ ] Proceed after minor fixes
[ ] Requires changes before proceeding

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| Stale catalog after a move (introduced by applying pass2-DD-2) | critical | step-5f:dd-application | fix_regression | Applier and whole-doc self-check (check 6 rows present, ran, passed) traced values between steps, not cached-state freshness across repeated actions | yes | plan-reviewer-20261206-001 |
| Move batch `Promise.all` releases lock early (pass 1) | major | subagent-2:full-stack-trace | trusted_assertion | "refetch reconciles a partial renumber" accepted untraced | yes | not logged |
| Subset renumber disturbs unlisted products (pass 1) | major | subagent-6:completeness | scoped_too_narrowly | Only listed lines considered for a store-wide field | yes | not logged |
| Pantry button tests race the grocery load (pass 1) | major | subagent-5:verification | verification_stopped_at_text | Assertions read, load ordering not simulated | yes | not logged |
| Step 3 failed-refetch test has no trigger (passes 1-2) | major | subagent-5:verification | verification_stopped_at_text | Test list not checked against the step's own Green triggers | yes | not logged |
| `vi.clearAllMocks` keeps implementations in Vitest 4 (pass 2) | major | subagent-5:verification | trusted_assertion | Mock-reset semantics assumed | yes | not logged |

### Plan-Creator Misses
6b: 0 misses (pass-1 Correctness/Integration majors were omissions, not wrong facts about code).

Step 7: skipped (nested; caller reviews assumed decisions).
