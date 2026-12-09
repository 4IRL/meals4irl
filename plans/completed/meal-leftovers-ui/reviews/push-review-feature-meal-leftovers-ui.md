# Push Review: feature/meal-leftovers-ui

## Review 1
Generated: 2026-12-07 20:28
Comparison: origin/main a94a54d3b4466560a49ac43498561cea743d6bca..4dd8a04c8db9b3f7d06564e5b4730e711fd5243c
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Frontend-only changes; no XSS sinks, secrets or injection surfaces. Backend validation remains the trust boundary. No findings.

#### 2. Correctness — PASS
Frontend calls match the backend contracts (7-day `start_date` window, `leftover`, partial `RecipeUpdate` PUT, abbreviation normalization). No findings.

#### 3. Simplicity & Conciseness — PASS
- minor: `_CreateRecipeModal.tsx` `handleSubmit` has near-duplicate success tails (close + `fetchRecipes`) in the edit and create branches.
- minor: `APIFunctions.tsx` `offerLeftoverLunch` computes the target-date key twice; the `allSettled` filter/forEach pair is slightly verbose.

#### 4. Test Coverage — PASS
- minor: no test for a rejected `getMealPlansDateBounded` lookup inside the leftover offer (only a rejected `createMealPlan` is covered); a regression removing the inner catch would skip the refetch and close.

#### 5. Completeness & Cleanup — PASS
- minor: source comments cite plan-internal IDs (`(U16)`, `(DD-1)`, `(DD-3)`, `(DD-9)`) that mean nothing without the plan file.

#### 6. Consistency & Style — PASS
- minor: `_MealPlannerStates.tsx` keeps the file's existing odd 5-space indent (matches neighbours; no action).

#### 7. Integration Risk — PASS
All callers of the widened `PanelSetters`, new `onEdit` props and retyped `updateRecipe` are updated. No schema, migration, dependency or env changes.

#### 8. Error Handling & Silent Failures — PASS
- minor: the per-POST leftover rejection log names neither the user id nor the target date (log-only by Pass 3 DD-1; only context is missing).

#### 9. Type Design — PASS
- minor: `MealPlanCell`'s `leftover` prop is optional with a default although the grid always passes it (acceptable).
- minor: `RecipeUpdate` comment-documented invariants are type- or backend-enforced (no change needed).

### To-Do: Required Changes

- [x] **Add a lookup-failure test for the leftover offer** — `frontend/components/MealPlanner/_MealPlannerFunctions/__tests__/APIFunctions.test.tsx` — Add a Dinner-pick case where the first `getMealPlansDateBounded` call (the target-day lookup) rejects; assert the dinner `createMealPlan` ran, `console.error` was called with `'Error adding leftover lunch:'`, and the refetch and `closeAllPanels` still ran.
- [x] **Add user and date context to the leftover POST failure log** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` (`offerLeftoverLunch`, ~L109) — Map each rejected `allSettled` result back to its `toFill[index]` user and log the user id and target date with the reason.
- [ ] **Compute the leftover target date once** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` (`offerLeftoverLunch`) — Build `const target = dayjs(dinnerDate).add(LEFTOVER_LUNCH_DAYS_AFTER_DINNER, 'day')` once and reuse it for the key, the lookup and the prompt text.
- [ ] **Share the close-and-refetch tail in handleSubmit** — `frontend/components/MealPlanner/CreateRecipeModal/_CreateRecipeModal.tsx` — Branch only on the API call (update vs create) and run `setShowCreateRecipeModal(false)` + `await fetchRecipes()` once, keeping `onRecipeSaved` on the edit path and the pre-check on the create path.
- [x] **Drop plan-internal IDs from source comments** — `_CreateRecipeModal.tsx`, `_MealPlanner.tsx`, `_MealPlannerStates.tsx`, `_RecipePanel.tsx` — Remove parenthetical `(U16)` / `(DD-n)` tags, keeping the explanatory text. (Done 2026-12-09 with the in-app confirm dialog change: tags removed from all four files and from the touched test files.)
- [ ] **(Optional) Make MealPlanCell's `leftover` prop required** — `frontend/components/MealPlanner/MealPlanGrid/MealPlanCell.tsx` — Drop the `?`/default since the grid always passes it; update `MealPlanCell.test.tsx` calls that omit it.

## Review 2
Generated: 2026-12-08 15:30
Comparison: origin/feature/meal-leftovers-ui 5d52598..5a56b74
Verdict: **PUSHED WITH MINOR FINDINGS**

Scope: the merge-gate fix that overturns Pass 3 DD-1 (a failed leftover-lunch add shows a one-line notice above the planner grid).

### Results by Reviewer

#### 1. Safety & Security — PASS
The notice is a hard-coded string rendered as JSX text; error details go only to the console. No findings.

#### 2. Correctness — PASS
The notice is cleared before any POST and set after the refetch, ahead of `closeAllPanels`. The single production caller passes `setLeftoverError`.
- minor: the notice survives a week change (only the next pick clears it).

#### 3. Simplicity & Conciseness — PASS
- minor: `offerLeftoverLunch` tracks failure with a mutable `allSaved` flag; `results.every(...)` is simpler.
- minor: `LEFTOVER_LUNCH_FAILURE_MESSAGE` is declared mid-file, and the tests copy its literal.

#### 4. Test Coverage — PASS
- minor: there is no component-level test that the notice disappears on the next successful pick.
- minor: no case covers one leftover POST resolving while another rejects.
- minor: no success-path assertion that no alert renders.

#### 5. Completeness & Cleanup — PASS
- minor: plan Step 6 case (h) and the `offerLeftoverLunch` description still describe the old log text, `Promise.all`, and the bare `return`.

#### 6. Consistency & Style — PASS
- minor: a new comment cites `(U7)`.
- minor: the notice uses `text-red-400`, while the sibling alerts in `_MealPlanner.tsx` use `text-red-500`.
- minor: the message constant is placed away from `LEFTOVER_LUNCH_DAYS_AFTER_DINNER`.

#### 7. Integration Risk — PASS
The new required arg is passed by every caller, and `offerLeftoverLunch` stays module-private. No findings.

#### 8. Error Handling & Silent Failures — PASS
- minor: on a partial failure the notice doesn't name which user's lunch is missing.
- minor: the notice stays visible across a week change.

### To-Do: Required Changes

- [ ] **Clear the leftover notice on week change** — `frontend/components/MealPlanner/_MealPlanner.tsx` — Call `setLeftoverError(null)` wherever the displayed week changes, once F33's week selector exists. Today `dateWeekStartsWith` has no setter in use, so this is moot until then.
- [x] **Simplify the leftover failure result** — `frontend/components/MealPlanner/_MealPlannerFunctions/APIFunctions.tsx` (`offerLeftoverLunch`) — Log rejected results in one pass and return `results.every((result) => result.status === 'fulfilled')`, replacing the mutable `allSaved` flag. Type the callback params consistently. (Done 2026-12-09: `addLeftoverLunches` logs in one pass and uses `results.every(...)`.)
- [x] **Co-locate and export the notice text** — `APIFunctions.tsx`, `__tests__/APIFunctions.test.tsx`, `__tests__/MealPlanner.test.tsx` — Move `LEFTOVER_LUNCH_FAILURE_MESSAGE` next to `LEFTOVER_LUNCH_DAYS_AFTER_DINNER`, export it, and import it in both tests instead of copying the string. (Done 2026-12-09.)
- [x] **Extend the notice tests** — `__tests__/MealPlanner.test.tsx`, `__tests__/APIFunctions.test.tsx` — Assert that the alert disappears after the next successful pick, add a mixed one-resolved/one-rejected leftover POST case (notice set once), and assert that no alert renders on a success path. (Done 2026-12-09: MealPlanner.test.tsx checks the notice clears on the next pick and that no alert renders on the confirm path; `addLeftoverLunches` has a one-resolved/one-rejected case.)
- [ ] **Name the users whose lunch failed (optional)** — `APIFunctions.tsx` — Have `offerLeftoverLunch` return the failed user ids, and name them in the notice via `nameOf`.
- [x] **Match sibling alert colour and drop `(U7)`** — `_MealPlanner.tsx`, `APIFunctions.tsx` — Use `text-red-500` like the other alerts in `_MealPlanner.tsx`, and remove the `(U7)` tag from the new comment. (Done 2026-12-09.)
- [x] **Refresh plan Step 6 wording** — `plans/meal-leftovers-ui/meal-leftovers-ui.md` — Update case (h) to the per-user log text plus the notice. Change the `offerLeftoverLunch` description to say it uses `allSettled` and resolves `false` when any leftover POST fails. (Done 2026-12-09, together with the dialog revision.)

6b: 0 misses (every Review 2 finding is on code or plan text changed since Review 1, or became stale only because of this change).

## Review 3
Generated: 2026-12-09 09:20
Comparison: origin/feature/meal-leftovers-ui 6ee3aaf..173e29a
Verdict: **PUSHED WITH MINOR FINDINGS**

Scope: the owner's merge-gate change, which replaces browser `window.confirm` with in-app dialogs:
- a shared `ConfirmDialog`
- `LeftoverOfferDialog`, a leftover offer with a checkbox per user
- Pantry's row archive and the ScanModal archive-at-zero moved onto `ConfirmDialog`

### Results by Reviewer

#### 1. Safety & Security: PASS
Dialog text renders as React text. Archive runs only after an explicit confirm, and a double submit is guarded. No findings.

#### 2. Correctness: PASS
- The offer is cleared on the next pick, and set only after the refetch.
- The dialog is keyed per offer.
- Escape and backdrop are ignored while loading.
- ScanModal keeps its behaviour for non-zero quantities.
No findings.

#### 3. Simplicity & Conciseness: PASS
- minor: `LeftoverOfferDialog` has redundant callback type annotations and builds the ids list twice.
- minor: the dialog's `key` is a long inline template string.
- minor: the leftover notice's class changed to `text-red-500`. This is intended: it matches the sibling alerts (Review 2 To-Do).
- minor: ScanModal's `saveQty` takes an `archive` parameter that could be derived from qty.

#### 4. Test Coverage: PASS
Coverage of the old `window.confirm` paths is preserved. Minor gaps:
- a ScanModal archive PUT that fails after confirm
- the Pantry dialog not asserted closed after a failure
- the in-flight loading and double-submit guard not tested at the integration level (Pantry, ScanModal, leftover dialog)
- the leftover subset with the second user unchecked
- the checkbox reset on a new offer
- every leftover POST failing

#### 5. Completeness & Cleanup: PASS
- minor: META-PLAN's F30 Expected end state still says `window.confirm`. Fix this at fold-back.
- minor: the notice class change (intended, see above).

#### 6. Consistency & Style: PASS
- minor: `LeftoverOfferDialog.tsx` sits flat in `MealPlanner/`. Flat single-file modals exist elsewhere, so this is acceptable.
- minor: the `ConfirmDialog` confirm button repeats `SubmitButton`'s classes.

#### 7. Integration Risk: PASS
- Every caller of the new `setLeftoverOffer` argument is updated.
- `ConfirmDialog` at z-50 stacks above ScanModal at z-30.
- No config or dependency changes.

#### 8. Error Handling & Silent Failures: PASS
- `addLeftoverLunches` uses allSettled and logs each failure with its context.
- Loading resets in `finally`.
- Archive errors show after the dialog closes.

#### 9. Type Design: PASS
- minor: `LeftoverOffer.toFill` must be non-empty, but nothing in the type enforces it.
- minor: `addLeftoverLunches` has no check that `userIds` ⊆ `toFill`.
- minor: `leftoverOffer` and `leftoverSaving` are independent state.
- minor: `setLeftoverOffer` is typed as a full `Dispatch`.

### To-Do: Required Changes

- [ ] **Update F30's Expected end state at fold-back**: `plans/META-PLAN.md`. Replace "through window.confirm" with the in-app `LeftoverOfferDialog` (per-user checkboxes) and note the shared `ConfirmDialog`.
- [ ] **Add loading and double-submit integration tests**: `__tests__/MealPlanner.test.tsx`, `Pantry/__tests__/Pantry.test.tsx`, `ScanModal/__tests__/ScanModal.test.tsx`. With a pending PUT or POST, assert that confirm, cancel and the checkboxes are disabled and that a second click doesn't send a second write.
- [ ] **Cover archive failure after confirm**: `Pantry.test.tsx`, `ScanModal.test.tsx`. When `updatePantry` rejects after Archive, assert the dialog closes and the error is visible.
- [ ] **Cover the remaining leftover dialog cases**: `__tests__/MealPlanner.test.tsx`, `APIFunctions.test.tsx`.
  - Unchecking the second user posts only for the first.
  - A new offer resets every box to checked.
  - When every leftover POST fails, the notice is set and the offer closes.
- [ ] **Tighten the leftover types (optional)**: `APIFunctions.tsx`, `_MealPlannerStates.tsx`.
  - Type `toFill` as non-empty, or document that it must be.
  - Filter `userIds` against `offer.toFill`.
  - Narrow `setLeftoverOffer` to `(offer: LeftoverOffer | null) => void`.
- [ ] **Trim LeftoverOfferDialog**: `LeftoverOfferDialog.tsx`, `_MealPlanner.tsx`.
  - Drop the redundant annotations.
  - Derive the ids once.
  - Extract the dialog key to a const.
- [ ] **Share the primary-button style (optional)**: `shared/ConfirmDialog.tsx`, `shared/SubmitButton.tsx`, `shared/formStyles.ts`. Give `SubmitButton` a `type` prop, or put the class string in a shared constant.

6b: 0 misses. Every Review 3 finding is on code added in this push.
