# Review: F12 — Grocery generation engine (visible week)

## Review — 2026-11-26
Plan snapshot: /home/rmila/Code/meals4irl plans/grocery-engine/grocery-engine.md blob 041ade290bfcc50b13de0dc437f2316ff3c45134

### Summary
The plan follows the META-PLAN contract and the owner's DDs. Its write phase is underspecified:
created lines have no id before a flush, and the flush sits outside the IntegrityError handler.
Its float tolerance is tighter than the unit tables' own rounding, the determinism test rests on
an input order the Algorithm never fixes, and two test gaps remain. Needs changes before
implementation.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 1 major, 3 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 1 major, 4 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 1 major, 4 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 6 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 2 major, 6 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 2 major, 5 minor |

### Findings

#### Major (should fix)
- **[Step 8] Created-line ids need a flush, which sits outside the IntegrityError try** _(#1, #2, #6)_:
  a `GroceryListItem` that has been `add`-ed has `id None` until a flush (verified in-repo), so the
  re-select would drop every created line. Reading `.id` after commit costs one SELECT per line.
- **[Step 7] Absolute EPS 1e-9 is tighter than the conversion tables' rounding** _(#6, #1)_: 4 qt
  against 1 gal leaves 5.28e-7 gal and buys an extra gallon; a shortfall in (EPS, EPS·size]
  rounds to a 0-qty line.
- **[Step 7] Determinism test depends on an availability order the Algorithm never fixes** _(#3)_.
- **[Step 8] No test pins the loader's `listed` filter or the all-rows `lastStocked` ranking** _(#5)_.
- **[Step 7] Algorithm 3's no-resolve and partial-conversion branches are untested** _(#5)_.

#### Minor (nice to fix)
- **[Step 8] `_apply_plan` has no handle on the loaded ORM rows** _(#2, #3)_.
- **[Step 8] The product loader's grouped max must be an outer join** _(#2)_.
- **[Step 7] `LineWrite` must carry exactly one target id** _(#2)_.
- **[Step 7] `ManualConflict.unit` is unspecified for product lines** _(#2)_.
- **[Step 7] Algorithm 3's "resolves" is ambiguous when an unchecked ingredient line fixes the unit** _(#6)_.
- **[Step 2] `unit_value` must test `Enum` before `str`** _(#6)_.
- **[Step 2] The count-path prefix would show `ea` and enum names to users** _(#4, #1)_.
- **[Step 7] Three parallel shapes for the conflict/unresolved records** _(#4)_.
- **[Step 2] CLAUDE.md does not point to `enums.unit_value`** _(#4)_.
- **[Step 7] DD-3's unit-family lookup has no public helper** _(#3)_.
- **[Step 8] Lost update between generate's load and its commit** _(#6)_.
- **[Step 8] The N+1 test's "small constant bound" cannot show the count does not grow** _(#5, #6)_.
- **[Step 7] Rounding boundary and the id tie-break are not pinned** _(#5)_.
- **[Step 5] No collation case separates `mealOfDay`** _(#5)_.
- **[Step 2] Only one of the three prefixed messages is pinned** _(#5)_.
- **[Step 5] `ProductInfo.last_stocked` breaks the camelCase convention** _(#4)_.
- **[Step 2] The full-suite command has no cwd** _(#4)_.
- **[Step 3] `allConvertibleUnits` removal must be required (`noUnusedLocals`)** _(#3)_.
- **[Step 3] The "Red" `unitOverride='x'` test already passes** _(#5, #1)_.
- **[Step 1] The race test's POST body needs a `unit`** _(#5)_.
- **[Step 9] F12's "Shortest path" sentence still says "intake estimate L, unscored"** _(#6)_.

#### Descriptive (deferred to final cleanup)
- Step 3's and Step 2's conditionals are already decidable (`normalizeUnit` is local, and no
  `test_enums.py` exists) _(#1, #3, #4)_.
- 12 anchor-lint line citations.

### To-Do: Mechanical Fixes (auto-applied)
_(Applied in sequence by one fixing subagent together with the DD choices, to avoid parallel
writes to one file; see Self-check evidence.)_
- [x] Outer join for the product `lastStocked` max (Step 8) _(applied)_
- [x] Descriptive fold-in: Step 3's `normalizeUnit` move made unconditional (test in `frontend/lib/__tests__/format.test.ts`) and Step 2 says "Create `backend/tests/test_enums.py`" _(applied)_
- [x] `LineWrite` exactly-one-target rule, plus a test (Step 7) _(applied)_
- [x] `ManualConflict.unit = line.unit` rule (Algorithm 8) _(applied)_
- [x] Disambiguate "resolves" in Algorithm 3 _(applied)_
- [x] `unit_value` checks `Enum` before `str`; the test asserts `type is str` (Step 2) _(applied)_
- [x] Fixed availability walk order (Algorithm 5, Step 6) _(applied)_
- [x] Rename `last_stocked` → `lastStocked` (Steps 5, 7, 8) _(applied)_
- [x] `cd backend &&` on Step 2's full-suite command _(applied)_
- [x] Require the `allConvertibleUnits` removal along with its comment (Step 3) _(applied)_
- [x] The `unitOverride='x'` test pins current behavior (Step 3) _(applied)_
- [x] The race-test POST body includes `"unit": "g"` (Step 1) _(applied)_
- [x] Update F12's "Shortest path" sentence in Step 9 _(applied)_
- [x] N+1 test compares the query counts of 1-line and 3-line generates after `expunge_all`, with raise/reset writes (Step 8) _(applied)_

### Design Decisions (awaiting user input)

#### DD-1: [Step 8] Created-line ids and the IntegrityError boundary
| # | Option | Trade-off |
|---|---|---|
| 1 | `_apply_plan` flushes after all writes; one try around apply + commit | No extra queries; races map to 409 |
| 2 | Commit, then read ids | One refresh SELECT per line; flush outside the try |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1
**Chosen:** 1 — Flush in apply, one try (asked, dd-261126-039)

#### DD-2: [Step 8] How `_apply_plan` reaches the loaded ORM rows
| # | Option | Trade-off |
|---|---|---|
| 1 | The loader also returns `lines_by_id` | No re-query |
| 2 | `session.get` per write | The weak identity map may re-query |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1
**Chosen:** 1 — Loader returns lines_by_id (asked, dd-261126-040)

#### DD-3: [Step 7] Float tolerance
| # | Option | Trade-off |
|---|---|---|
| 1 | Round to 4 decimals before comparing and ceiling; delta ≤ 0 writes nothing | Simple; covers the known factor drift |
| 2 | Relative tolerance | Scales with the amount, but harder to read |
| 3 | Keep absolute 1e-9 | Extra containers |

**Labels:** kind=dd category=approach reversible=yes rework=med · Recommended: 1
**Chosen:** 1 — Round to 4 decimals (asked, dd-261126-041)

#### DD-4: [Step 2] Count-path prefix unit wording
| # | Option | Trade-off |
|---|---|---|
| 1 | Display form (members via value, `ea` → `x`) | Honors invariant 13 |
| 2 | Raw arguments | Shows `ea` to users |

**Labels:** kind=dd category=error-handling reversible=yes rework=low · Recommended: 1
**Chosen:** 1 — Display form, ea as x (asked, dd-261126-042)

#### DD-5: [Step 7] Conflict/unresolved shapes
| # | Option | Trade-off |
|---|---|---|
| 1 | The service reuses the wire models from `models/` | One shape, no mapping |
| 2 | Service-local mirrors | The router maps them field by field |

**Labels:** kind=dd category=naming-structure reversible=yes rework=low · Recommended: 1
**Chosen:** 1 — Service reuses wire models (asked, dd-261126-043)

#### DD-6: [Step 2] CLAUDE.md pointer to `enums.unit_value`
| # | Option | Trade-off |
|---|---|---|
| 1 | Add one clause | Later sessions find the helper |
| 2 | Leave it | The docstring only |

**Labels:** kind=dd category=docs-wording reversible=yes rework=low · Recommended: 1
**Chosen:** 1 — Add one clause (asked, dd-261126-044)

#### DD-7: [Step 7] Unit-family lookup
| # | Option | Trade-off |
|---|---|---|
| 1 | Public `unit_family()` wrapper | A small new public API |
| 2 | Import the private `_resolve` | Private cross-module use |
| 3 | Trial conversions | Indirect |

**Labels:** kind=dd category=approach reversible=yes rework=low · Recommended: 1
**Chosen:** 1 — Public unit_family() (asked, dd-261126-045)

#### DD-8: [Step 8] Lost update between load and commit
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept and note it | No code; a rare race the user can re-edit (C3) |
| 2 | Guard the write | More code and tests |

**Labels:** kind=dd category=error-handling reversible=yes rework=low · Recommended: 1
**Chosen:** 1 — Accept, note it (asked, dd-261126-046)

#### DD-9: [Steps 2, 5, 7, 8] Missing tests
| # | Option | Trade-off |
|---|---|---|
| 1 | Add an archived pantry row scenario, the Algorithm 3 branches, the rounding boundary and id tie-break, a same-day Lunch/Dinner case and all three prefixed messages | Cheap; pins the loader and branch behavior |
| 2 | Skip | Bugs pass the suite |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** 1 — Add them all (assumed: dd-policy, dd-261126-047)

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| All edits | 7 (propagate) | `grep -n "EPS\|last_stocked\|ConflictPlan\|UnresolvedPlan\|ManualConflict\b\|_apply_plan(session, plan)" grocery-engine.md` | Only `GroceryManualConflict` hits (lines 83, 145, 284, 289, 374-375); no stale EPS, `last_stocked`, `ConflictPlan`/`UnresolvedPlan` or two-arg `_apply_plan` |
| All edits | 1 (structure) | `grep -n "^### "` and `grep -c Verify` on the plan | Steps 1-10 in order; every step keeps its Verify line with a cwd (`cd backend &&` or repo-root `npm`) |
| All edits | 1 (forward refs) | Symbols vs defining step | `unit_family`, `_display_unit`, `unit_value` (Step 2) and `GroceryManualConflict`/`GroceryUnresolved` (Step 4) are defined before their Step 5-8 uses; `lines_by_id` is produced and consumed in Step 8 |
| Step 1 race body | 1, 7 | `backend/tests/test_grocery_items_router.py:217-247` (ingredient lines POST with `unit`) | Ingredient-line POSTs carry `"unit": "g"`; body matches; Step 1 Verify `cd backend && .venv/bin/pytest tests/test_grocery_items_router.py tests/test_grocery_list_item_model.py -q` → 70 passed |
| Step 2 prefix tests (DD-11, DD-16) | 1, 2 | `backend/.venv/bin/python`: `convert_quantity` on the three calls the plan names | Current messages are the unprefixed suffixes the plan quotes (so the new exact tests fail before Green, pass after); `_display_unit` simulation: `ea`→`x`, `x`→`x`, `massUnitsEnum.GRAMS`→`g`, `cup`→`cup`; f-string of a member renders `massUnitsEnum.GRAMS` on Python 3.12.3, which `.value` avoids |
| Step 2 `unit_family` (DD-14) | 1, 2 | `_resolve` on `g`, `cup`, `ea`, `x`, `box` | `mass`, `volume`, `count`, `count`; `box` raises `'box' is not a recognized mass, volume or count unit` |
| Step 2 `unit_value` | 1, 2 | `isinstance(massUnitsEnum.GRAMS, str)` / `Enum` | Both True, so the Enum branch must come first; `.value` is `str` |
| Step 2 CLAUDE.md clause (DD-13) | 1, 6 | `grep -c` of the anchor sentence in `CLAUDE.md` | 1 match |
| Step 2 Verify | 1, 5 (negative path) | `cd backend && .venv/bin/pytest ... tests/test_enums.py -q` on today's tree | Exit 4 ("no tests ran") until Step 2 creates `test_enums.py`; without it the other four files → 98 passed |
| Step 3 edits | 1, 3 | `grep -rn allConvertibleUnits frontend`; `shared/tsconfig.app.json`; `ls frontend/lib/__tests__/` | Only uses `:28` and `:41`; `noUnusedLocals: true`; `format.test.ts` exists; `normalizeUnit` local at `:19` |
| Algorithm 6-7 / Steps 6-7 rounding (DD-10) | 1, 2 | `convert_quantity` + the plan's formulas in `backend/.venv/bin/python` | 4 qt vs 1 gal → 0 (raw drift 5.28e-7); 16 tbsp vs 1 cup → 0 (raw 3.38e-6); 6 cup vs 48 fl oz → 1; capability example → 2 |
| Step 8 loader | 1 | `backend/models/pantry.py` | `PantryItem.lastStocked` (NOT NULL) and `listed` exist; outer join keeps never-stocked Products |
| Step 9 Shortest path | 1, 6 | Whitespace-collapsed `plans/META-PLAN.md` | The quoted old sentence occurs once |
| Step 9 / 10 greps | 1, 5 | `grep -n "is not added to GroceryIngredients" frontend/types/MealPlanTypes.ts`; `grep -n '"/grocery_items/generate"' backend/routers/grocery_items.py` | Pre-step: butter and flour lines (flour line goes after Step 9); route grep exit 1 until Step 8 lands |

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3 read the plan, eslint config and tsconfig (`noUnusedLocals`) |
| Type annotations | [x] | #1 read the models, services and enums |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced the grocery router and the IntegrityError paths |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 read conftest and the grocery/units tests |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6 read the models, META-PLAN contract and review files |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4 read requirements, package.json, CLAUDE.md |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 |

## Review — 2026-11-26 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/grocery-engine/grocery-engine.md blob 93b6dd0f3fcb673e1cf1ebae0b520a93e9e81902

### Summary
Two Pass 1 resolutions did not hold against the code. DD-10's two-decimal formula overshoots (`1.1 × 100` is `110.00000000000001`, so 1.1 becomes 1.11), and the N+1 equal-count test depends on the kinds of line written (selectinload skips a relation with all-NULL FKs). Both are reopened as critical. The rewritten Sizing line also breaks the template grammar `/new-feature` parses. Needs changes, then Pass 3.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 2 critical, 0 major, 0 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 1 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 1 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 1 major, 3 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 5 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 1 major, 6 minor |

### Findings

#### Critical (must fix before proceeding)
- **[Step 7] DD-10's mass/volume delta formula overshoots by 0.01 on 4589 of 99 999 exact two-decimal values** _(#1, #6)_: reopens Pass 1 DD-3.
- **[Step 8] The N+1 equal-count test holds only when both setups write the same line kinds** _(#1, #2, #5)_: reopens Pass 1's N+1 fix.

#### Major (should fix)
- **[Step 9] The rewritten Sizing line breaks the template grammar (`test-infra`, bolded band)** _(#4)_.

#### Minor (nice to fix)
- **[Step 7]** No exact two-decimal ingredient-delta test _(#6)_. **[Step 7]** Algorithm 3's no-resolve reason string is unspecified _(#6)_. **[Step 6]** `ShortfallResult.unresolved` shape is left as a choice _(#6)_. **[Step 7]** Raise and conflict sums can store float noise _(#6)_. **[Step 10]** The end-state test-name grep has no names to grep _(#6)_.
- **[Step 2]** `_display_unit` duplicates `unit_value` _(#4)_. **[Step 2]** `README.md` is ambiguous (root vs backend) _(#4)_. **[Step 8]** CLAUDE.md's services list omits the new service _(#4)_.
- **[Step 9]** The #39/#46 Deferred follow-ups bullets are never retired _(#3)_.
- **[Step 7]** No mixed-unit summation test _(#5)_. **[Step 7]** No field-value assertions on the report entries _(#5)_. **[Step 3]** The `unitOverride='x'` test must start from a different unit _(#5)_. **[Step 9]** Step 9's Verify does not check the META-PLAN edits _(#5)_.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Rounding: `ceil(round(round(x, 4) × 100, 4)) / 100`, plus an exact `1.1 cup` → `1.1` test (DD-10, Algorithm 7, Step 7) _(applied; the test uses a `1.1 g` need, since a no-Product `cup` need aggregates in the `mL` base unit per DD-3 and gives `260.25`)_
- [x] N+1: both setups write only product lines and exercise every loader query (Step 8) _(applied)_
- [x] Sizing line in template grammar (Step 9 and the plan's Sizing paragraph) _(applied)_
- [x] Algorithm 3 no-resolve reason strings (Algorithm 3, Step 7 test) _(applied)_
- [x] `ShortfallResult.unresolved: list[UnresolvedAmount]` and its mapping to `GroceryUnresolved` (Step 6) _(applied; mapping stated in Step 7)_
- [x] Step 10 maps the Step 8 scenarios to tests by reading the file _(applied)_
- [x] Root `README.md` qualified (Step 2) _(applied)_
- [x] CLAUDE.md Layout clause for `grocery_generation.py` (Step 8) _(applied)_
- [x] The `unitOverride='x'` test renders a `'g'` recipe unit (Step 3) _(applied)_
- [x] Step 9 Verify greps the META-PLAN edits _(applied; one `test -f … && ! grep -q …` chain also covers DD-3's deleted bullets)_

### Design Decisions

#### DD-1: [Step 7] Raise/conflict sum float noise
**Chosen:** Round sum to 4 decimals (asked, dd-261127-001)

#### DD-2: [Step 2] `_display_unit` reuses `enums.unit_value`
**Chosen:** Reuse unit_value (asked, dd-261127-002)

#### DD-3: [Step 9] Retire the #39/#46 Deferred follow-ups bullets
**Chosen:** This PR, Step 9 (asked, dd-261127-003)

#### DD-4: [Step 7] Mixed-unit summation test
**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: add
**Chosen:** Add it (assumed: dd-policy, dd-261127-004)

#### DD-5: [Step 7] Field-value assertions on report entries
**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: add
**Chosen:** Add them (assumed: dd-policy, dd-261127-005)

#### Self-check evidence
| Edit | Check | Input | Result |
|---|---|---|---|
| 1 Rounding (DD-10, Alg. 7) | 1 | `cd backend && .venv/bin/python`: new `ceil(round(round(k/100,4)*100,4))/100` vs `k/100`, k in 1..99999 | 0 mismatches (old formula: 4589); `1.1→1.1`, `1.111→1.12`, `1.101→1.11`, `1.1001→1.11`, `0.001→0.01`, `4e-05→0.0` |
| 1 Rounding test (Step 7) | 1, 2 | same venv: `convert_quantity(1.1,"cup","mL")`, `(1.1,"g","g")` through new and old formula | cup need → `260.2468` mL → `260.25` both ways (cannot detect the defect), so the test uses `1.1 g` → new `1.1`, old `1.11` (detects it) |
| 1 Rounding | 7 | `grep -n "ceil(round(x, 4) × 100)\|ceil(round(shortfall, 4) × 100)"` on the plan | no matches |
| 2 N+1 (Step 8) | 1, 7 | plan Step 8 bullet vs reviewers' in-repo probes (product-only 2 vs mixed 3 SELECTs) | both setups pinned to product lines and the same loader inputs; no other N+1 text in plan |
| 3 Sizing (Step 9, Sizing para.) | 1, 7 | `/home/rmila/Code/_STRONGHOLD/example/META-PLAN.md:196-204` grammar; `grep -n "test infra"` on plan | line matches grammar (`test-infra`, `→ **M**`), sum 1+1+1+2 = 5; zero `test infra` left |
| 3 Sizing | 6 | scratch copy of `plans/META-PLAN.md`, replaced F12 line (orig `:666`, the only `intake estimate L` line inside `## F12` at `:654`) | edited copy contains the new line once |
| 4 Alg. 3 reasons | 1, 2 | venv: `_resolve("box")`, `_resolve(None)` | `'box' is not a recognized mass, volume or count unit` (the test's exact string; Step 2's `from None` rewrite keeps the text); `None` would give `'None' is not…`, so the `"No unit"` rule is needed and tested |
| 5 `UnresolvedAmount` (Step 6/7) | 1, 5, 7 | grep `tuple\[Amount` and `UnresolvedAmount` in plan; Step 4 `GroceryUnresolved` fields | tuple form gone; mapping fills all 5 required fields (`ingredient_id, recipe_id, qty, unit, reason`); defined in Step 6, used in Step 7 |
| 6 Step 10 mapping | 1 | `backend/tests/test_grocery_generate_router.py` | does not exist yet (Step 8 creates it); text says read and match each Step 8 bullet, missing = failure |
| 7 Root README (Step 2) | 1 | `grep -n Backups README.md backend/README.md` | only root `README.md:104 ### Backups` |
| 8 CLAUDE.md Layout (Step 8) | 1 | `CLAUDE.md:46` | quoted `recipe-draft parsing, seed fixtures` occurs there verbatim |
| 9 `unitOverride` test (Step 3) | 1, 2 | `IngredientUnitConverter.test.tsx:28` helper, `IngredientUnitConverter.tsx:38` | helper `makeRecipeIngredient` default unit `'cup'`; `initialUnit = unitOverride ?? recipeIngredient.unit`, so with unit `'g'` an ignored override sends `'g'`, not `'ea'` (test fails) |
| 10 Step 9 Verify | 1, 2, 3 | live `plans/META-PLAN.md` (before) and a scratchpad copy with Step 9's edits applied (after), from repo root | before: chain exits 1, `grep -n "re-scored 2026-11-26"` exits 1; after: chain exits 0, grep prints the F12 line; missing file: `test -f` makes it exit 1 (bare `! grep -q` would exit 0); scratch removed |
| DD-17 raise/conflict round | 1, 2 | venv: shortfall `round(0.3-0.1,4)`, delta via new formula, `0.1+delta` | `0.2`, `0.2`, raw `0.30000000000000004`, rounded `0.3` (test fails without the round) |
| DD-17 | 7 | `grep -n "line.qty + delta\|old + delta"` on plan | all 5 occurrences carry `round(…, 4)` |
| DD-18 `_display_unit` | 1, 7 | `services/unit_conversion.py:25-27`, `enums.py` imports | already `from enums import …`; `enums.py` imports only `enum`; `unit_value` bullet now precedes Green `_display_unit`; DD-11 text updated to the same definition |
| DD-19 Deferred bullets | 1, 6, 7 | `plans/META-PLAN.md:542,554,744` | both bullets exist verbatim and end at "S."; F12 section `:744` "(Deferred follow-ups)" pointer would dangle, so Step 9 repoints it to `plans/PUSH-REVIEW-FINDINGS.md`; other "Open push-review minors from" bullets (#36/#37, #42) untouched in the simulation |
| DD-20 mixed-unit test | 1, 2 | venv `convert_quantity(1,"cup","fl oz")`, `(8,"tbsp","fl oz")`, `(9,"cup","fl oz")` | `8.0 + 4.0000135… = 12.0000135` → `ceil(round(/24,4)) = 1`; raw-sum defect `72` → 3 |
| DD-21 field values | 1, 5 | venv `convert_quantity(1,"cup","g")` with no density; Step 4 field lists | raises `ValueError` (so the pantry-row example is unresolved); assertions cover every field of both models |
| all | ordering | `grep -n "^### "` and DD ids on plan | Steps 1–10 contiguous, DD-1…DD-21 contiguous; no symbol used before its defining step |

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

## Review — 2026-11-27 (Pass 3)
Plan snapshot: /home/rmila/Code/meals4irl plans/grocery-engine/grocery-engine.md blob f440aa3a6df35340345dce06fbc22bb0c8869b20

### Summary
Clean pass: 0 critical and 0 major. Every Pass 1 and Pass 2 resolution was re-verified against the code (the rounding formula over all k/100 values, and the N+1 product-only setups). Four mechanical minors and two minor DDs were applied. Ready for implementation.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 0 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 1 minor (descriptive) |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 1 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 3 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 1 minor |

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 8: complete the router's import list (`func`, the five loader models) _(applied)_
- [x] Step 1: the race test seeds the ingredient through `_seed_ingredient(client)` before its line _(applied)_
- [x] Step 9: the Verify also gates Effort M, the Backlog row, the tally of 39 and removal of the old Sizing line _(applied)_
- [x] Step 3: delete or reword the stale "Families compare by identity" comment (descriptive) _(applied)_

### Design Decisions

#### DD-1: [Step 7] Cardinality of `unresolved` need entries
**Chosen:** Collapse duplicates: one entry per distinct (ingredient_id, recipe_id, qty, unit, reason) (asked, dd-261127-006)

#### DD-2: [Step 8] Router scenario through an ingredient density
**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: add
**Chosen:** Add it: a 100 g egg need against a 12-`ea` carton, with egg at 50 g/ea → 1 carton (assumed: dd-policy, dd-261127-007)

#### Self-check evidence

| Edit | Check | Input | Result |
|---|---|---|---|
| 1 Step 8 imports | 1 | `backend/models/*.py` (grep `^class`); `routers/grocery_items.py` header | pass: `MealPlan` (meal_plan), `RecipeIngredientLink` (recipe_ingredient), `Ingredient` (ingredient), `Product` (product), `PantryItem` (pantry) exist; router has `fastapi` and `enums` lines to extend |
| 1 Step 8 imports | 7 | plan grep for the old import sentence | pass: 0 matches |
| 2 Step 1 race seed | 1 | `tests/test_grocery_items_router.py` helpers | pass: `_seed_ingredient(client, …)` and `_seed_generated_line(session, **fields)` exist; reviewer's in-repo probe gave 409 generic detail |
| 2 Step 1 race seed | 7 | plan grep "Seed a line for" | pass: 0 matches |
| 3 Step 9 gate | 1 | live `plans/META-PLAN.md`, from `/home/rmila/Code/meals4irl`, gate copied from the plan | pass: exit 1 (before the edit) |
| 3 Step 9 gate | 1 | `$TMPDIR` copy with Step 9's heading, Backlog row, tally and F12 Sizing edits simulated | pass: exit 0; missing file exit 2; copy deleted |
| 3 Step 9 gate | 2 | same copy mutated: old Sizing line kept / tally 40 / row L / heading L | pass: exit 1 for each |
| 3 Step 9 gate | 7 | plan grep for other Step 9 gate text | pass: existing gates unchanged, new gate appended after them |
| 4 Step 3 comment | 1 | `IngredientUnitConverter.tsx` | pass: `// Families compare by identity: …` sits above the bridged-family logic |
| 4 Step 3 comment | 7 | plan grep "Families compare" | pass: 1 match, in Step 3 |
| 5 DD-22 collapse | 1 | `backend/.venv/bin/python`: `convert_quantity(1,'cup','fl oz')`, `convert_quantity(100,'g','fl oz')` | pass: 8.0; `ValueError` "Cross-family conversion requires ingredient density", so the Step 7 case yields the `100 g` need in `unresolved` on both days before collapse |
| 5 DD-22 collapse | 7 | plan grep "per meal", "once per", Algorithm 3/5/9 and Step 7 Green | pass: no contradicting cardinality text; Algorithm 4, Step 7 header, Green and test cite DD-22; Algorithm precedes every Step |
| 6 DD-23 density scenario | 1 | `backend/.venv/bin/python`: `convert_quantity(100,'g','ea',density=50,density_mass_unit='g',density_volume_unit='ea')`, `ceil(round(2/12,4))` | pass: 2.0 → 1 container |
| 6 DD-23 density scenario | 7 | Step 8 `_seed_ingredient` builder signature, Step 10 bullet mapping | pass: builder takes `density`/`massUnit`/`volumeUnit`; Step 10 maps every Step 8 bullet, so the new one needs a test |

### Descriptive cleanup: 12 fixed, 0 dropped

### Verdict
[ ] Ready to proceed as-is
[x] Proceed after minor fixes
[ ] Requires changes before proceeding

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| The DD-10 two-decimal formula overshoots on exact cent values | critical | step-5f:dd-application | fix_regression | The applier dry-ran only the motivating drift cases, with no value sweep (self-check 2 not run on the arithmetic) | yes | plan-reviewer-20261127-001 |
| The N+1 equal-count test fails on a correct implementation (line kinds) | critical | step-5b:mechanical-fix | fix_regression | The gate was never run against a producer-built correct variant; Pass 1 batched its fixes into one applier and skipped the independent whole-document re-run | yes | plan-reviewer-20261127-002 |

6b: 0 misses (no Pass 1 critical or major Correctness or Integration finding asserted a wrong fact about existing code).

Step 7: skipped (nested; /run-feature reviews the assumed decisions at its merge gate).
