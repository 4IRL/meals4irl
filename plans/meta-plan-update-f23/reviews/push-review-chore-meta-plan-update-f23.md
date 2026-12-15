# Push Review: chore/meta-plan-update-f23

## Review 1
Generated: 2026-12-14 22:25
Comparison: origin/main 97d8cb6..38e83f6
Verdict: **PUSHED WITH MINOR FINDINGS**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — PASS
The F23 fold-back and the F48–F53 intake are consistent. The Effort tally is 54, the MVP path is 8 points, Next F-ID is F54, and ★FOCUS is F44 everywhere. The cited files, symbols and greps all resolve.
- minor: the Status-ledger row for F44 does not carry ★FOCUS, although F23's row did.
- minor: F24's Verify cites `draftWarningCodeEnum` as if it were in `frontend/types/RecipeDraftTypes.ts`. It exists only in `backend/services/recipe_draft.py`; the TS mirror has a string-literal union instead.

#### 5. Completeness & Cleanup — PASS
No leftover F23 remaining-work or FOCUS references, and F48–F53 carry every required label.
- minor: F48–F53 cite `plans/recipe-format/recipe-format.md` *Fold-back intakes*, which goes stale once `/compact-plans` moves the folder to `plans/completed/`.
- minor: F53's ordering after F24/F25 is in the prose and the Backlog order only; its Depends on cell is `—`.

### To-Do: Required Changes

- [ ] **Add ★FOCUS to F44's Status-ledger row** — `plans/META-PLAN.md` Status ledger — Change `**F44 — Playwright visual harness**` to `**F44 — Playwright visual harness** ★FOCUS`, mirroring how the focus feature's row was marked.
- [ ] **Fix F24's warning-code verify** — `plans/META-PLAN.md` § F24 *Assumed starting state* — Say `draftWarningCodeEnum` in `backend/services/recipe_draft.py` has 11 members and the TS mirror's warning-code union lists the same 11.
- [ ] **Repoint the Fold-back intakes citations** — `plans/META-PLAN.md` § F48–F53 — Update `plans/recipe-format/recipe-format.md` to `plans/completed/recipe-format/recipe-format.md` when `/compact-plans` moves the folder, or cite the dd-ledger ids instead.
- [ ] **Optionally make F53's order machine-visible** — `plans/META-PLAN.md` Backlog row and § F53 Dependencies — Add `soft: F25` if `/next pick` should respect the order.
