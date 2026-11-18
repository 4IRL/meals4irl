# Push Review: feature/convertible-units

## Review 1
Generated: 2026-11-02 02:30
Comparison: origin/main 0e49b9a1d817549ba17783a27f32964b702ddacf..9de4ef5ce233d4fb9f1892f30391581b4acf4864
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Unit values are validated by closed enums at the API boundary, SQL in tests and the migration is static, and the frontend renders units as React text. The only change to a DB-touching script removes an UPDATE. No findings.

#### 2. Correctness — PASS
Conversion family and density logic, enum read-back handling, `x`/`ea` normalization, frontend family bridging and the CLAUDE.md facts are consistent. No findings.

#### 3. Simplicity & Conciseness — PASS
- (minor) `backend/services/unit_conversion.py`: the same-family `if from_family == "count": return qty` branch can't be reached, because the `from_member == to_member` passthrough returns first.
- (minor) `backend/services/unit_conversion.py`: public `normalize_unit` and a one-entry `UNIT_ALIASES` are speculative generality, since nothing outside `_resolve` calls them.
- (minor) `backend/services/unit_conversion.py`: the count branch of `_resolve` uses `try/except ValueError: pass` and a separate `raise`; `raise ... from None` in the `except` is shorter.
- (minor) `IngredientUnitConverter.tsx`: `allConvertibleUnits` exists only for its `[0]` fallback, and the bridge logic relies on array identity. A direct `volumeUnit === 'ea'` selection would be simpler.
- (minor) `backend/scripts/migrate_unit_strings.py`: a stray blank line follows the replacement comment.

#### 4. Test Coverage — PASS
- (minor) `IngredientUnitConverter.test.tsx`: no test passes `x` through the `unitOverride` prop (instruction ref segments).
- (minor) `test_canonical_recipe.py`: there is no instruction-ref case with unit `ea` rendering as `x`.
- (minor) `test_units.py`: mass → count with a per-volume density is not tested; only the count → mass direction is.
- (minor) `test_deferred_features.py`: the seeded egg is asserted only on the fixture literal; no test reads it back after seeding.

#### 5. Completeness & Cleanup — PASS
- (minor) `frontend/assets/constants.ts:8`: the comment calls `x` "display-only, not backend vocabulary", but the backend now accepts `x` as an alias in `convert_quantity`.
- (minor) The same dead count branch and stray blank line as #3.

#### 6. Consistency & Style — PASS
- (minor) The frontend `x`→`ea` alias lives in the component (`normalizeUnit`) and in `lib/format.ts` (`unitLabel`), and the component compares to the bare literal `'ea'`.
- (minor) The same stray blank line as #3.

#### 7. Integration Risk — PASS
- (minor) Narrowing `Product.containerUnit` has no data migration. The live DB was pre-checked read-only, but other DB copies (backups, dev DBs) are unguarded.
- (minor) A pre-F31 DB copy that never ran the old `ea → NULL` statement would read a mass-per-volume `ea` row as a per-each density.

#### 8. Error Handling & Silent Failures — PASS
- (minor) The new count-path `ValueError` messages don't name the `from`/`to` units attempted.

#### 9. Type Design — PASS
- (minor) The "treat `Ingredient.volumeUnit` as str, never `.value`" invariant (a multi-enum column reads back plain strings) is held only by comments. This mirrors the existing `Product.containerUnit` pattern.

### To-Do: Required Changes

- [ ] **Remove the unreachable count passthrough** — `backend/services/unit_conversion.py` — delete the same-family `if from_family == "count": return qty` branch and its comment, which the `from_member == to_member` check makes unreachable.
- [ ] **Tighten `_resolve`'s count branch** — `backend/services/unit_conversion.py` — move the final unrecognized-unit `raise` into the `except ValueError` as `raise ValueError(...) from None`.
- [ ] **Name the attempted units in count-path errors** — `backend/services/unit_conversion.py` — prefix the three new count-path `ValueError` messages with `f"Cannot convert {from_unit} to {to_unit}: "`, and update their `match=` / detail assertions in `backend/tests/test_units.py` and `backend/tests/test_ingredients_router.py`.
- [ ] **Drop the stray blank line** — `backend/scripts/migrate_unit_strings.py` (~L77) — remove the blank line after the comment that replaced the `'ea' -> NULL` statement, and note in the module docstring that `'ea'` volume units are no longer normalized.
- [ ] **Fix the stale `x` comment** — `frontend/assets/constants.ts:8` — say that `x` is the display/alias form of `ea`, accepted by the conversion endpoint but never stored, and excluded from `massUnitsWithoutX`.
- [ ] **Simplify the converter's family bridge** — `frontend/components/MealPlanner/RecipePanel/IngredientUnitConverter.tsx` — replace the `allConvertibleUnits[0]` fallback with `massUnitsWithoutX[0]`, and choose the bridged family directly from `volumeUnit === countUnits[0]` instead of using array identity. Consider exporting `normalizeUnit` from `@/lib/format` next to `unitLabel`.
- [ ] **Cover `unitOverride='x'`** — `frontend/components/MealPlanner/RecipePanel/__tests__/IngredientUnitConverter.test.tsx` — render with `unitOverride='x'` and a per-`ea` density; assert that `x` and the mass units are offered and the request sends `'ea'`.
- [ ] **Cover an instruction ref in `ea`** — `backend/tests/test_canonical_recipe.py` — add a `render_canonical` case with a ref segment whose unit is `ea`, and assert `2x egg` appears in the Instructions section.
- [ ] **Cover mass → count with a per-volume density** — `backend/tests/test_units.py` — `convert_quantity(100, 'g', 'ea', density=1, density_mass_unit='g', density_volume_unit='mL')` raises "requires a per-x ingredient density".
- [ ] **Read back the seeded egg** — `backend/tests/test_sample_recipes_seed.py` (or `test_deferred_features.py`) — after seeding, assert that the egg row has `volumeUnit == 'ea'`, `density == 50` and `massUnit == 'g'`.
- [ ] **Guard non-live DB copies (optional)** — `README.md` "Backups" section or `backend/scripts/` — tell operators to check `SELECT DISTINCT containerUnit FROM product` for packaging units before running F31 code against an older DB copy.
- [ ] **Single helper for multi-enum unit read-back (optional)** — `backend/enums.py` or `backend/models/_column_types.py` — add a `unit_str(u) -> str` helper for the str-or-member case, so callers don't rely on comments.
