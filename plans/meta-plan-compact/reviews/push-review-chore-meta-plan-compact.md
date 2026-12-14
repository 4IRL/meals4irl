# Push Review: chore/meta-plan-compact

## Review 1
Generated: 2026-12-14 09:44
Comparison: origin/main e4cbd8a99bf24b67f8b5515fd500425dbaabe0a8..f1b52b5c11957e3a17058ef6877ab7461102be21
Verdict: **BLOCKED**
Mode: docs-only

### Results by Reviewer

#### 2. Correctness — FAIL
One major: the Baseline still points into Completed-feature contracts, against its own rule. Verify-list greps, routes, models and the F18/F29 deletions are otherwise consistent with the code.
- (major) META-PLAN.md:282: Interfaces ends "The F11, F12 and F14 entries under Completed-feature contracts hold the finer rules…", contradicting the Baseline header (line 223); dangles once F34/F41 fold back.
- (minor) META-PLAN.md:352: test counts stale (773 / 44 files / 623); main gives 829 passed / 5 skipped and 53 files / 803 (verified by running both suites).
- (minor) META-PLAN.md:1205: F35 cites "the Baseline's mixed-slot limitation", a term the new Baseline no longer uses.
- (minor) META-PLAN.md:772: with the F18/F29 contracts gone, F17 no longer says where the migration order lives (CLAUDE.md's live-database section).

#### 5. Completeness & Cleanup — PASS
All 24 feature sections intact with the full eight-part structure; no truncation, duplicates or broken Markdown.
- (minor) META-PLAN.md:282: same Baseline → contracts pointer as Correctness's major.
- (minor) META-PLAN.md:218: Baseline heading pins `main` at #68 / `05e91d9` while main's tip is #70. Not a defect: #70 is docs-only and #68 is the last code merge (#69 merged before it), so the pin is correct; no change.

### To-Do: Required Changes

- [x] **Delete the Baseline's pointer into Completed-feature contracts** — `plans/META-PLAN.md` Baseline *Interfaces* — remove "The F11, F12 and F14 entries under Completed-feature contracts hold the finer rules while a remaining feature targets them."
- [x] **Update the Baseline test counts** — `plans/META-PLAN.md` Baseline *Tests & CI* — backend 829 passed / 5 skipped; frontend 53 files / 803 tests.
- [x] **Reword F35's "mixed-slot limitation"** — `plans/META-PLAN.md` F35 Goal — name it as the Baseline does: a slot shows only its first row, with no per-user cells.
- [x] **Point F17 at the migration order** — `plans/META-PLAN.md` F17 risk (c) — add that the order is CLAUDE.md's live-database section (`migrate_unit_strings` → `rebuild_product_table` → `rebuild_pantryitem_table` → `rebuild_recipe_mealplan_tables`).
