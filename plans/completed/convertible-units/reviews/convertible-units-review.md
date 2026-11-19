# Review: Convertible Units (F31)

## Review — 2026-11-01
Plan snapshot: /home/rmila/Code/meals4irl plans/convertible-units/convertible-units.md blob 16566916806b3a926b699225fb00c67b1ec0e35b

### Summary
The plan is sound and its backend design held up. Every reviewer found the same handful of
executable defects: one missed test pin (`test_units.py:205`), a union-typed 422 `loc` assertion
that can never match, a self-contradictory converter rule in Step 9 (dropdown opening and option
order), a red intermediate commit between Steps 6 and 8, gate greps that can't print empty, and a
missing carrier for the F31 end state's live read-only pre-check. All were fixed in this pass.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 4 major, 6 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 2 major, 3 minor |
| 3 | Ordering & Cleanup | FAIL | 0 critical, 2 major, 2 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 1 major, 5 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 5 major, 6 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 6 major, 4 minor |

### Findings

#### Major (should fix)
- **[Step 3] The new density_volume_unit message breaks `test_convert_quantity_cross_family_unrecognized_density_volume_unit_raises`** _(Subagents #1, #3, #4, #5, #6)_: `match="is not a recognized volume unit"` does not match "volume or count unit", so Step 3's own gate fails.
- **[Step 1] The packaging-422 `loc` assertion can never match** _(#1, #5)_: `ContainerUnit` is a union, so Pydantic appends the member tag to `loc` (verified in-repo: `['body','containerUnit','str-enum[massUnitsEnum]']`).
- **[Step 9] A count-only family opens a one-option dropdown, which contradicts test (2)** _(#1, #2, #5, #6)_.
- **[Step 9] The option orders the tests pin contradict each other** (`['x', …mass]` vs the kept L238 `[…mass, …volume]`) _(#1, #2, #5, #6)_.
- **[Step 6] Dropping `jar` in Step 6 leaves the ScanModal 'jar option' test red until Step 8** _(#3)_.
- **[Step 1] No carrier for the end state's live read-only re-check and stop-and-ask** _(#4, #5, #6)_.
- **[Manual checks] The checks write live household data without naming the writes, and the egg check cannot pass as written** _(#6)_.
- **[Step 8] The existing-ingredient per-`ea` edit path is untested** _(#6)_.

#### Minor (nice to fix)
- **[Step 4 / Step 1] "Confirm the new tests fail" is false for the regression pins** _(#1, #2, #5, #6)_.
- **[Step 8] The label queries are `/Volume Unit/i`, not `'Volume Unit'`, and the mirrored test uses inline `fireEvent`, not the named helpers** _(#1, #4, #5, #6)_.
- **[Step 7] The display grep always matches `value={containerUnit}`** _(#1, #2, #3, #4, #5, #6)_.
- **[Step 11] The `>ea<|'ea'}` grep cannot detect the regression it names** _(#5)_.
- **[Step 3] `\(` in a non-raw string emits a SyntaxWarning on Python 3.12** _(#1, #5)_.
- **[Step 5] `IngredientCreate` is not imported in `test_deferred_features.py`** _(#1)_.
- **[Step 9] `normalize(unit: string)` is applied to a value that may be undefined** _(#1)_.
- **[Step 1] The packaging grep hits a comment that Step 5 replaces** _(#4)_.
- **[Step 1] The create form offers packaging units that the backend rejects between Steps 1 and 6** _(#2, #3)_.
- **[Step 6] The frontend `DensityUnit` mirrors are not widened with DD-7** _(#4, #6)_.
- **[Step 7] The edit-modal and instance-list display sites are unpinned** _(#5)_.

### To-Do: Mechanical Fixes (auto-applied)
All were applied inline, in sequence, by the orchestrator: one file, so parallel fixers would collide.
- [x] Step 1: union `loc[:2]` assertion _(dry-run by #1/#5 in-repo; applied)_
- [x] Step 1: live read-only packaging pre-check box with the canonical stop _(dry-run from the repo root: prints `[]`; a mutated list including `'ea'` prints `[('ea', 2)]`, so it detects rows)_
- [x] Step 1: Red wording for regression pins; grep note for the comment Step 5 replaces
- [x] Step 3: density_volume_unit pin update _(re.search verified against the new message)_; raw-string `match`; research-findings pin list
- [x] Step 4: Red wording for the regression pin
- [x] Step 5: `IngredientCreate` import
- [x] Step 7: grep excludes `value={containerUnit}` and states that it prints nothing _(dry-run today: the six display lines, exit 0, which is the expected pre-fix state)_
- [x] Step 8: `/Per Unit/i` regex queries; mirror the inline `fireEvent` test
- [x] Step 9: undefined-safe initial-unit normalization keeping the fallback
- [x] Step 11: the Expected-end-state greps reuse Step 7's gate; exit 1 on success is noted

### Design Decisions (awaiting user input)

#### DD-1: [Step 9] Converter option order and when the dropdown opens
| # | Option | Trade-off |
|---|---|---|
| 1 | Fixed order mass, volume, x; open at 2+ | Keeps the L238 pin; `x` comes last |
| 2 | Current family first; open at 2+ | The line's own unit leads; L238 changes |

**Labels:** kind=dd category=ux reversible=yes rework=low · Recommended: 1
**Chosen:** 2 — Current family first; open only at 2+ options (asked; dd-261101-033)

#### DD-2: [Step 6] Unused frontend `DensityUnit` copies vs the widened `densityUnitsEnum`
| # | Option | Trade-off |
|---|---|---|
| 1 | Widen MealPlanTypes' copy, delete the two unused copies | One mirror (invariant 6) |
| 2 | Leave them | No churn; out of step |

**Labels:** kind=dd category=naming-structure reversible=yes rework=low · Recommended: 1
**Chosen:** 1 (asked; dd-261101-034)

#### DD-3: [Manual checks] Live-data writes during merge-gate checks
| # | Option | Trade-off |
|---|---|---|
| 1 | Backup first; scan a real egg carton (intended data); writes named | Realistic; writes wanted data |
| 2 | Read-only checks only | Safe; per-`ea` path proven only by tests |
| 3 | Run against a DB copy | Safest; more setup |

**Labels:** kind=dd category=data-schema reversible=costly rework=low · Recommended: 1
**Chosen:** 1 (asked; dd-261101-035)

#### DD-4: [Step 6] The jar-option test rewrite lands after the constants change
| # | Option | Trade-off |
|---|---|---|
| 1 | Move the rewrite into Step 6; Step 6 runs full vitest | Every commit green |
| 2 | Accept red intermediate commits | No plan change |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** 1 (assumed: dd-policy, dd-261101-036)

#### DD-5: [Step 1] Transient packaging offer between Steps 1 and 6
| # | Option | Trade-off |
|---|---|---|
| 1 | Accept, with a prose note | Dev-branch only; C3 |
| 2 | Reorder the frontend constants into Step 1 | Mixes layers in one step |

**Labels:** kind=triage category=scope reversible=yes rework=low · Recommended: 1
**Chosen:** 1 (assumed: dd-policy, dd-261101-037)

#### DD-6: [Step 7] Pin the edit-modal and instance-list displays
| # | Option | Trade-off |
|---|---|---|
| 1 | Add tests | Catches a missed site |
| 2 | Leave them unpinned | Fewer tests |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** 1 (assumed: dd-policy, dd-261101-038)

#### DD-7: [Step 8] Existing-ingredient per-`ea` edit test
| # | Option | Trade-off |
|---|---|---|
| 1 | Add the test | Covers the owner's actual route for setting the egg's density |
| 2 | Skip it | Fewer tests |

**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: 1
**Chosen:** 1 (assumed: dd-policy, dd-261101-039)

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding (applied in this pass; Pass 2 re-checks)

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3 read eslint config and the touched modules; the IngredientListItem dead import was handled under DD-2 |
| Type annotations | [x] | #1 checked the union types, `normalize` undefined |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced 422/400 through the convert route and ScanModal |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 read all touched test files |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6 checked the live DB read-only and the column types |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4: no new dependencies |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 read CLAUDE.md and the META-PLAN invariants |

## Review — 2026-11-01 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/convertible-units/convertible-units.md blob 1bd072bae8bed871f50ae809821960754b07e292

### Summary
Pass 1's fixes held except one: its initial-unit guard (`!== undefined`) let the API's `null`
unit render as text. Pass 2 also found a real import-order defect (`generate_density_enum` would
raise `NameError` once it iterates `countUnitsEnum`) and instance-list assertions that could never
match, and it moved the live egg-carton write to after the merge. Everything was fixed in this pass.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 1 major, 3 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 1 major, 1 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 5 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 6 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 1 major, 4 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 3 major, 1 minor |

### Findings

#### Major (should fix)
- **[Step 9] The Pass-1 initial-unit guard is not null-safe; a unit-less link renders `null`** _(#1, #2, #6)_: fix regression from Pass 1.
- **[Step 1] `generate_density_enum` iterates `countUnitsEnum` before it is defined → `NameError` at import** _(#6)_: `densityUnitsEnum = generate_density_enum()` runs at line 46, and `countUnitsEnum` starts at line 49 (verified).
- **[Step 7] Instance-list assertions: the size `<p>` is never exactly `12x`, and the Add-another paragraph renders only after a click** _(#5, #1)_.
- **[Manual checks] The pre-merge egg write makes `M4I.db` unreadable by `main`'s code** _(#6)_: external.

#### Minor (nice to fix)
- Steps 7–9 lacked a `typecheck && lint` gate; backend Steps 1 and 4 lacked a full-suite gate _(#3, #5)_.
- Missing imports: `countUnitsEnum` (Step 2), `normalize_unit` (Step 3) _(#4, #5)_.
- `format.ts` style is `export const` arrows _(#4)_.
- Step 8's "widen its cast" was already done by Step 6 _(#2, #3, #4)_.
- The pantry-row qty 12 collides with the qty column; the `renderPantry` wait needs `sauceItem` _(#5)_.
- The segment override already routes through `_format_ingredient_line` _(#1)_.
- The Step 6 `MassUnit` cleanup is certain, not conditional _(#3)_.
- Step 1's transient note named Step 8; the rationale for no value-normalizing script was missing _(#3, #4)_.
- The live-write list misstated the Ingredient update _(#6)_.
- Several "confirm they fail" lines covered regression pins _(#1)_.

### To-Do: Mechanical Fixes (auto-applied)
All were applied inline, in sequence (one file).
- [x] Step 1: move `countUnitsEnum` above `generate_density_enum` _(verified: line 46 call vs line 49 class)_
- [x] Step 9: `!= null` guard plus a null-unit test _(the codebase already uses `!= null`; no eqeqeq rule in eslint.config.js)_
- [x] Step 7: instance-list `getByText(/^12x/)`, click Add another first; pantry qty 1 plus the mock note
- [x] Steps 1/4: full pytest gate; Steps 7/8/9: `typecheck && lint` gate
- [x] Steps 2/3: imports; Step 6: `export const` helpers; Step 8: keep the cast and update its comment
- [x] Step 5: no second mapping for the segment override; regression-pin wording in Steps 1, 5, 9
- [x] Step 1: transient note says Step 6; rationale for no value-normalizing script
- [x] Step 6: the `MassUnit` / `massUnits` cleanup is made unconditional. The gate this pass first wrote failed its own mutation check (`MassUnit\b` matches `IngredientMassUnit`, and the converter keeps its own `MassUnit`), and its first replacement flagged the reworded comments. The final gate is `grep -nw … | grep -v` comment lines _(applied by whole-document re-run; mutation-tested: fails on today's file and on a half-applied edit with the import left, passes on a correct variant)_

### Design Decisions

#### DD-1: [Manual checks] Pre-merge live `ea` write breaks `main`'s reads
| # | Option | Trade-off |
|---|---|---|
| 1 | Write after merge; merge-gate checks read-only | Live data never unreadable |
| 2 | Write pre-merge, with a revert note | Needs a restore if F31 doesn't merge |
| 3 | Pre-merge on a DB copy | More setup |

**Labels:** kind=dd category=data-schema reversible=costly rework=low · Recommended: 1
**Chosen:** 1 (asked; dd-261101-040)

#### DD-2: [Manual checks] No skill carries the manual checks to the merge gate
**Labels:** kind=triage category=process-rule reversible=yes rework=low · Recommended: plan note that the merge-gate brief relays the section
**Chosen:** plan note (assumed: dd-policy, dd-261101-041)

#### DD-3: [Step 9] Per-`ea` mass-starting converter test
**Labels:** kind=dd category=testing reversible=yes rework=low · Recommended: add the test
**Chosen:** add the test (assumed: dd-policy, dd-261101-042)

### Verdict
[ ] Ready to proceed as-is
[x] Proceed after minor fixes (all applied; Pass 3 confirms)
[ ] Requires changes before proceeding

## Review — 2026-11-01 (Pass 3)
Recorded on resume (2026-11-02) from the pass's saved reviewer output
(`tmp/plan-reviewer-20261101-220634-DHqA/pass-3/`); the session ended before this section was written.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 1 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 5 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 2 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 2 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 3 minor |

### Findings (minor, applied in the final prose pass)
- [x] Step 9: the null-unit fixture needs `null as unknown as string` (`RecipeIngredient.unit` is `string | undefined`).
- [x] Steps 5/7/9: regression pins (`test_ingredient_volume_unit_accepts_each`, null-unit, `fl oz` label) are named as already passing.
- [x] Step 5: `canonical_recipe.py` imports `countUnitsEnum`.
- [x] Step 10: the README grep names both `README.md` and `backend/README.md`, from the repo root, with exit 1 as the pass.
- [x] Manual checks: the intro says the `/run-feature` Phase B orchestrator relays the section; no skill relays it on its own.

### Verdict
[x] Ready to proceed as-is (0 critical, 0 major)
