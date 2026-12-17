# Instruction ref keys (F50)

## Summary
`InstructionsListItem` keys each resolved ref's `IngredientUnitConverter` by `resolvedRi.id`, so a
step that refs one recipe line twice (a partial usage plus another mention, or the two ends of a
written range, `docs/recipe-format.md` §3 rule 9) renders two siblings with the same React key.
React then warns and may reuse one converter's state for the other. This plan keys every ref by its
segment index (as text and missing-ref segments already are) and adds a Vitest case for the
double-ref step. META-PLAN § F50.

## Research Findings
Research was done inline: the change is one component and one test file.
- `frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx` has exactly three keys
  (live text): `key={\`text-${index}\`}` (line 14), `key={\`missing-${segment.ri_id}-${index}\`}`
  (line 22) and `key={resolvedRi.id}` (line 32). Only the third lacks the index.
- `IngredientUnitConverter` renders `data-testid="ingredient-unit-<recipeIngredient.id>"`, so two
  refs to line 11 give two nodes with the same test id: the test must use `getAllByTestId`. Its
  `selectedQty`/`selectedUnit` are `useState` initialised from `qtyOverride`/`unitOverride`, which
  is why a shared key can show one converter's amount in the other's place.
- `frontend/components/MealPlanner/RecipePanel/__tests__/InstructionsList.test.tsx` renders
  `InstructionsList` with a literal `Recipe`; the override case (`qty: 2, unit: 'tbsp'` →
  `'2 tbsp'`) is the shape the new case copies. The no-duplicate-key assertion copies the repo
  precedent in `frontend/components/Pantry/ScanModal/__tests__/ScanModal.test.tsx`, case
  `keys options by id, so two same-label ingredients render without a duplicate-key warning`: a
  `vi.spyOn(console, 'error')` spy, then `consoleErrorSpy.mock.calls.filter(call => call.some(argument => String(argument).includes('same key')))`
  asserted `toEqual([])`. `frontend/components/Utils/__tests__/StoreManager.test.tsx` (case
  `renders a load error when getStores fails`) is a further `console.error` spy precedent.
  `frontend/test-setup.ts` installs no console guard. React 19 (`package.json` `^19.2.8`) reports
  duplicate keys through `console.error` with the text `Encountered two children with the same key`.
- Only caller: `InstructionsList.tsx` (imports `InstructionsLI` from `./InstructionsListItem`); the
  props don't change, so no caller edits.

Accepted risk (META-PLAN F50 *Open risks* (a)): an index key remounts a converter, losing its chosen
unit, if a step's segments are reordered; F49 lifts that state out of the converter.

## Steps

### 1. Test and fix duplicate ref keys
Add a Vitest case that renders one step referencing the same recipe line twice, confirm it fails on
the duplicate key, then key every ref converter by its segment index so the case passes. The step
ends with the whole test file green.

**To-do:**
- [x] In `frontend/components/MealPlanner/RecipePanel/__tests__/InstructionsList.test.tsx`, add
  `import { vi } from 'vitest';` directly after the `@testing-library/react` import (third-party
  group, as `frontend/hooks/__tests__/useCamera.test.ts` does; `globals: true` in `vite.config.ts`
  covers `describe`/`it`/`expect`, but the explicit `vi` import matches the repo's spying suites).
  Add a case
  `it('renders two refs to one line with their own amounts and distinct keys', () => { … })`:
  - `const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});`
  - `const recipe: Recipe = { id: 6, title: 'Double Ref Recipe', recipe_kind_id: 1, lastAssigned: '2025-01-01', recipeIngredients: [{ id: 11, order: 1, ingredient_id: 1, qty: 3, unit: 'cup', ingredient: { id: 1, name: 'flour', qualifiers: ['all-purpose'], density: 120, massUnit: 'g', volumeUnit: 'cup' } }], instructions: [{ order: 1, content: [{ t: 'text', v: 'Add ' }, { t: 'ref', ri_id: 11, qty: 2, unit: 'cup' }, { t: 'text', v: ', then the remaining ' }, { t: 'ref', ri_id: 11, qty: 1, unit: 'cup' }, { t: 'text', v: '.' }] }] };`
    (a full typed literal like every sibling case; id 6 is unused by them).
  - Wrap the render and all assertions in `try { … } finally { consoleError.mockRestore(); }`, so a
    failing assertion doesn't leak the spy. Inside the `try`:
    - `render(<InstructionsList recipe={recipe} />);`
    - `const converters = screen.getAllByTestId('ingredient-unit-11');` → `expect(converters).toHaveLength(2)`,
      `expect(converters[0]).toHaveTextContent('2 cup')`, `expect(converters[1]).toHaveTextContent('1 cup')`.
    - Assert no duplicate-key warning (the ScanModal precedent's form):
      `const keyWarnings = consoleError.mock.calls.filter(call => call.some(argument => String(argument).includes('same key')));`
      `expect(keyWarnings).toEqual([]);`
- [x] Run `npx vitest run frontend/components/MealPlanner/RecipePanel/__tests__/InstructionsList.test.tsx`
  and confirm the new case fails on the duplicate-key assertion (record the failure message in this
  step). (expected: the `same key` assertion fails; the amount assertions already pass before the
  fix, because React mounts both duplicate-keyed converters with their own initial state) If it
  instead passes before the fix, leave this box unticked, write directly under it
  `UNRESOLVED — requires user decision/action: the double-ref test passes without the fix, so it does not reproduce the duplicate key: <test output>`,
  end your final report with that same line, and stop. On a later run where the gate passes, delete
  that marker line before ticking the box.
  - Red (2026-12-17): `1 failed | 5 passed (6)`; the new case failed on `expect(keyWarnings).toEqual([])` with
    a received call of `Encountered two children with the same key, %s. Keys should be unique so that components maintain their identity across updates. ...` with key `"11"`.
    The amount assertions passed before the fix, as expected.
- [x] In `frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx`, replace
  `key={resolvedRi.id}` with ``key={`ref-${segment.ri_id}-${index}`}`` (same shape as the
  missing-ref key). No other change; no imports become dead.
- [x] From the repo root, `grep -n "key={resolvedRi.id}" frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx || true`
  prints nothing, and `grep -n "key=" frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx`
  shows three key lines, each containing `${index}`.
- [x] Re-run `npx vitest run frontend/components/MealPlanner/RecipePanel/__tests__/InstructionsList.test.tsx`;
  all its cases pass. (Green 2026-12-17: 6 passed (6).)

### 2. Verify All Tests Pass
Run the full suites (the META-PLAN `Verification` fact).

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm it passes (5 expected skips in `tests/test_deferred_features.py`). (2026-12-17: 1037 passed, 5 skipped.)
- [x] Run `npm run test`, `npm run typecheck` and `npm run lint` from the repo root and confirm zero failures and errors. (2026-12-17: vitest 54 files / 810 tests passed; typecheck and lint clean.)
- [x] Run `npm run e2e` from the repo root (Playwright harness; META-PLAN says UI features run it) and confirm it passes with only the expected failures listed in `e2e/support/known-defects.ts`. It needs ports 8000 and 5173 free (META-PLAN Port caveats). If either port is in use, or it fails beyond the known defects, leave this box unticked, write directly under it `UNRESOLVED — requires user decision/action: npm run e2e could not run or failed: <evidence>`, end your final report with that same line, and stop. Never kill a listener or change e2e config to get past it. On a later run where the gate passes, delete that marker line before ticking the box. (2026-12-17, default sandbox, ports free: 67 passed, of which 5 are the expected-fail layout defects in `known-defects.ts`: Meals/iphone-webkit (F47), Pantry and Utilities on iphone-webkit and android-chromium (F45); no unexpected failures, no skips.)
- [x] Investigate and fix any failures before marking the plan finished. (None to fix.)

## Status
finished: true
