# Review: Catalog schema: product table rebuild (F18)

## Review — 2026-10-18
Plan snapshot: /home/rmila/Code/meals4irl plans/catalog/catalog-product-rebuild.md blob a7bdd8851180ff449efe9335ed5749608fd8d08e

### Summary
Requires changes. The model, validator and rebuild-sequence claims held up when the reviewers
dry-ran them (live DDL = OLD_SCHEMA, the rebuilt table matches `create_all`, and an FK-violation
rollback leaves the DB intact). But four defects would surface only on the live DB in Step 6: the
script's `scripts.` import fails under the documented invocation, the backup mtime gate blocks the
idempotent re-run, the `:8000` gate is blind in the sandbox, and Step 6 writes live before it
checks the DDL. Step 1's grep gate also cannot pass.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 1 critical, 3 major, 3 minor |
| 2 | Full-Stack Trace | FAIL | 0 critical, 3 major, 3 minor |
| 3 | Ordering & Cleanup | FAIL | 1 critical, 6 major, 4 minor |
| 4 | Integration & Conventions | FAIL | 1 critical, 2 major, 5 minor |
| 5 | Verification & Coverage | FAIL | 1 critical, 2 major, 4 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 7 major, 5 minor |

### Findings

#### Critical (must fix before proceeding)
- **[Step 5] `from scripts.migrate_unit_strings import …` fails under `python scripts/rebuild_product_table.py`** _(#1, #2, #3, #4, #5, #6)_: when a file runs directly, `sys.path[0]` is `backend/scripts`, so you get `ModuleNotFoundError: No module named 'scripts'`. pytest hides this (`pythonpath = .`), so it would first break on the live DB. Reproduced by #1; `python -m scripts.rebuild_product_table` works. → DD-1.

#### Major (should fix)
- **[Step 6] The idempotent re-run trips the backup-freshness gate** _(#1, #2, #3)_: after the first run, `M4I.db` is newer than `.bak`, so `assert_recent_backup` exits before the "already rebuilt" check. → DD-2.
- **[Step 6] The `ss -ltnp | grep ':8000 '` gate is blind inside the Bash sandbox** _(#1, #3, #5, #6)_ and **nothing stops a backend start in Steps 2–5** _(#3, #6)_: from Step 3 on, the models read columns the live table lacks, so product reads would 500. → DD-3.
- **[Step 6] The DDL-vs-`create_all` check runs after the irreversible live write; a resume can overwrite the only pre-migration backup; there is no revert path** _(#3, #6)_. → DD-4.
- **[Step 1] The additive-only grep gate can never pass** _(#1, #2, #3, #4, #5)_: the ROADMAP Phase 3 bullet kept on purpose still says "additive-only".
- **[Step 1] The global `~/.claude` CLAUDE.md Meals4IRL notes still say additive-only, and this project session cannot edit them** _(#4, #6)_: the plan needs a hand-off to the user.
- **[Step 6] Live counts are hardcoded, and several reads and the `create_all` comparison are described but not written out** _(#6)_.

#### Minor (nice to fix)
- **[Step 3]** The `"Ingredient | None"` string form fails SQLAlchemy resolution; prescribe `Optional[...]` _(#1, #4)_.
- **[Step 2]** The Store snippet omits its imports _(#4)_. The re-export list is not alphabetical _(#1, #4)_.
- **[Step 3]** The store round-trip POST payload is unspecified _(#2)_.
- **[Step 5]** The row-count check never reads a pre-copy count _(#3)_. The backup-gate test's `match="not found"` is ambiguous _(#5)_. `assert_recent_backup`'s messages name `migrate_unit_strings.py` _(#2)_. There is no behaviour for a missing `product` table _(#6)_.
- **[Step 7]** The reject-null gate is phrased negatively _(#5)_. **[Step 1]** It verifies only that the old text is gone, not that the new text is present _(#5)_.
- **[Step 1]** The plan's template wording differs from the F18 contract's _(#1, #4, #6)_.
- **[Step 2]** Store edge cases (empty name, case-variant duplicates) _(#6)_: no change. F19's router owns name validation, and F18 adds no writer.
- **[Step 3/4]** The backend wire shape and the TS type change in different steps _(#3)_: no change. Step 3 only adds optional or nullable wire fields that the old TS type tolerates, and no UI produces a null ingredient before Step 4.
- **[Steps 1–5]** The docs name a template that does not exist until Step 5 _(#3)_: no change, because both land in one PR.

#### Descriptive (deferred to final cleanup)
- The stored derived test count "311 + new passed" _(#3, #4, #5, #6)_. _(applied by fixing subagent: Step 2 now says "all pass, 5 skipped")_

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 1 additive-only gate: allow the kept ROADMAP Phase 3 bullet; add positive presence checks. _(applied by fixing subagent)_
- [x] Step 1 / Step 7: add the hand-off line for the global CLAUDE.md Meals4IRL notes (report to the user; never edit from here). _(applied by fixing subagent)_
- [x] Step 1: the docs name both templates (value migrations: `migrate_unit_strings.py`; rebuilds: `rebuild_product_table.py`). _(applied by fixing subagent)_
- [x] Step 2: add the import block; drop the "alphabetical" claim. _(applied by fixing subagent)_
- [x] Step 3: prescribe `Optional[...]` with the exact typing import; specify the store round-trip payload. _(applied by fixing subagent)_
- [x] Step 5: `old_count` read; precise `SystemExit` match; a missing `product` table raises. _(applied by fixing subagent)_
- [x] Step 6: no hardcoded counts; write out every read and the comparison script. _(applied by fixing subagent)_
- [x] Step 7: positive reject-null gate. _(applied by fixing subagent)_
- [x] Summary: never start the backend before Step 6. _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### DD-1: [Step 5] Script import under direct invocation
| # | Option | Trade-off |
|---|---|---|
| 1 | Run as `python -m scripts.rebuild_product_table` + a subprocess test | Reuses the gate; the invocation changes |
| 2 | Copy the gate into the script | Runs as a file; duplicates ~50 lines |
| 3 | Shared `_backup_gate.py` + sys.path shim | Touches `migrate_unit_strings.py` |

**Chosen:** Option 1 (2026-10-18). Every invocation is `cd backend && .venv/bin/python -m scripts.rebuild_product_table` (Step 1 README/backend README/CLAUDE.md wording, the Step 5 docstring, Step 6's boxes); the script keeps `from scripts.migrate_unit_strings import assert_recent_backup`. Step 5 adds `test_script_runs_as_module_cli`: `[sys.executable, "-m", "scripts.rebuild_product_table"]` with `cwd` = a tmp dir holding a legacy `M4I.db` and a fresh `M4I.db.bak`, and `PYTHONPATH` = the backend dir (dry-run in a `$TMPDIR` copy of `backend/`: exit 0 and `product: rebuilt (3 rows copied)`; without `PYTHONPATH` it fails with `No module named 'scripts'`; the file form fails with `ModuleNotFoundError`). `main()` does its own `M4I.db` existence check first (needed anyway for the DD-2 state read, and it names this script); `assert_recent_backup`'s backup messages name no script, so it stays unchanged.

#### DD-2: [Step 6] Re-run vs backup-freshness gate
| # | Option | Trade-off |
|---|---|---|
| 1 | No-op check before the gate | A no-op writes nothing, so it needs no backup |
| 2 | Re-backup before the re-run | Overwrites the pre-migration `.bak` |
| 3 | Drop the live re-run | Relies on tests only |

**Chosen:** Option 1 (2026-10-18). `main()` order: `M4I.db` exists → `product_rebuild_state("M4I.db") == "rebuilt"` prints "already rebuilt" and returns without the backup gate → `assert_recent_backup()` → `rebuild_product_table()`. The new helper `product_rebuild_state(db_path) -> Literal["legacy", "rebuilt", "partial"]` (read-only open; raises on a missing `product` table) is shared by `main()` and `rebuild_product_table()`. Step 5 adds `test_main_noop_when_already_rebuilt_needs_no_backup` and `test_product_rebuild_state`.

#### DD-3: [Step 6] Backend-stopped gate
| # | Option | Trade-off |
|---|---|---|
| 1 | Human-confirm halt + a never-start rule | One extra resume |
| 2 | Confirm up front | Relies on nothing starting the backend later |
| 3 | `ss` outside the sandbox | A permission prompt each time |

**Chosen:** Option 1 (2026-10-18). Step 6's gate box always halts on its first run with `UNRESOLVED — requires user decision/action: confirm the backend (uvicorn) is stopped and won't be started until Step 6 completes`; the orchestrator replaces that marker with `Owner confirmed backend stopped: <date>` once the owner confirms, and only then does the executor tick the box (after an `ls M4I.db-journal M4I.db-wal` check). The `ss` gate is removed. The Summary gains the never-start-uvicorn-before-Step-6 rule.

#### DD-4: [Step 6] Order and backup safety
| # | Option | Trade-off |
|---|---|---|
| 1 | Rehearse on a `$TMPDIR` copy first, preserve the old `.bak`, skip the backup when already migrated, state the revert path | More steps, but nothing irreversible before verification |
| 2 | Keep live-first | Simpler; any DDL defect lands on real data |

**Chosen:** Option 1 (2026-10-18). Step 6 order: owner gate → State check (on `rebuilt`, the preserve/backup/rehearsal/live boxes tick as N/A) → preserve an existing `M4I.db.bak` as `M4I.db.bak.pre-f18-2026-10-18` (never overwriting that name) → fresh online backup → backup-vs-live comparison → rehearsal on `$TMPDIR/f18-rehearsal` (backup-API copy of `M4I.db.bak`, the exact `-m` command, the Post-check script incl. the `create_all` comparison, a re-run) → live rebuild → live post-check → live re-run prints "already rebuilt" → Status. Each writing box carries a Resume guard keyed on the live State read. A `## Rollback` section gives the owner-only restore one-liner and its verification. The whole sequence, including a resume after the live rebuild and the rollback, was dry-run on a `$TMPDIR` copy of the live DB.

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #3 read the models, the scripts and the eslint config; the import failure was found |
| Type annotations | [x] | #1 dry-ran the Optional relationships and validators |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 traced the products and pantry routers, baseAPI and ScanModal |
| Test coverage (happy path, sad path, edge cases) | [x] | #5 read conftest, the router/script tests and the ScanModal tests |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6 checked against the live DDL (read-only) and the contract |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4: no new packages |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4 checked the camelCase/snake_case and model patterns |

## Review — 2026-10-18 (Pass 2)
Plan snapshot: /home/rmila/Code/meals4irl plans/catalog/catalog-product-rebuild.md blob 012f325cc705c66ada22582858dc3747e157f7b7

### Summary
Requires changes. The DD-1 to DD-4 resolutions held when the reviewers dry-ran them in `$TMPDIR`
copies (repo venv and node_modules): `create_all` emits exactly the frozen DDL, only the four
tests the plan updates fail before Green, and the whole Step 6 sequence and the old Rollback
one-liner ran as stated on a backup-API copy of the live DB. Three things did not hold. Pass 1's
global-CLAUDE.md hand-off has no carrier that reaches the owner. The Rollback one-liner turns a
missing `M4I.db.bak` into an empty live database, and its source is not durable after Step 6.
Nothing freezes the schema once the live DB is migrated.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 2 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 1 minor |
| 3 | Ordering & Cleanup | FAIL | 1 critical, 0 major, 2 minor |
| 4 | Integration & Conventions | FAIL | 1 critical, 0 major, 3 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 4 minor |
| 6 | Completeness & Risk | FAIL | 1 critical, 2 major, 3 minor |

### Findings

#### Critical (must fix before proceeding)
- **[Step 7] Pass 1's global-CLAUDE.md hand-off does not hold (re-opened Pass-1 resolution)** _(#3, #4)_: the box tells the step executor to copy the line into its final report, but that report goes only to `/run-plan`'s orchestrator. The orchestrator's completion summary is a fixed template that relays no report lines, and next-step-taker ticks boxes (its Step 4) before it reports (its Step 6). So the line is lost and persisted nowhere. → DD-5.
- **[Rollback] The restore one-liner wipes live `M4I.db` when `M4I.db.bak` is missing, and checks its source only after the write** _(#6)_: `sqlite3.connect('M4I.db.bak')` creates an empty file, and the backup then replaces live with it. #6 reproduced this on a scratch copy: exit 0, `sqlite_master` empty, State read `no product table`. → DD-6.

#### Major (should fix)
- **[Rollback] The rollback source `M4I.db.bak` is not durable after Step 6, and a late rollback silently discards household writes** _(#6)_: README "Backups" and F7's rebuild both overwrite `M4I.db.bak`. → DD-6.
- **[Step 6/7] Nothing freezes the DDL after the live migration or re-checks the live schema after review fixes** _(#6)_: a later change to the DDL or the models passes every gate, the live re-run says "already rebuilt", and the first sign is a 500 after the merge. → DD-7.

#### Minor (nice to fix)
- **[Step 5/6]** Neither the post-check nor the tests verify store's `UNIQUE (name)` or the product indexes _(#1, #5, #6)_.
- **[Step 3]** `_seed_store` needs `from models.store import Store` and the `session` fixture _(#1, #4)_.
- **[Step 3]** With the file's usual payload, the orphan-store 409 tests pass on the ingredient FK alone _(#2)_.
- **[Step 6]** A stale-backup exit on resume has no re-entry path, and the rehearsal stop doesn't say who makes the script fix _(#3)_. → DD-8.
- **[Steps 2–5]** The never-start-uvicorn rule doesn't reach validation or smoke-test subagents _(#3)_.
- **[Step 1]** Re-scoring F18 to L leaves `Effort M` in its title and Backlog row, and the tally at 30 _(#4, #6)_. The copied Sizing line breaks the template grammar _(#4)_.
- **[Step 2]** The Store snippet departs from house layout, and its reject-null validator drops ProductUpdate's type hints _(#4)_.
- **[Step 6]** The live post-check compares ids and counts but not copied row values _(#5)_.
- **[Step 1]** There is no absence gate for META-PLAN invariant 2's old text _(#5)_.
- **[Step 5]** The `CREATE TABLE IF NOT EXISTS store` path (store already present) is untested _(#5)_.
- **[Step 6]** The rehearsal leaves a full copy of household data in `$TMPDIR` _(#6)_.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 5/6: the Post-check script compares indexes `(name, unique, origin)` and `CREATE INDEX` SQL with `create_all` for product/store/pantryitem. Step 5 adds `test_rebuild_frozen_indexes` (frozen values, not a permanent `create_all` test, per Research Findings) and a duplicate-name `IntegrityError` in `test_rebuild_creates_store_table`. Dry-run: the post-check exits 1 on a store without `UNIQUE`, and on a changed barcode index SQL; the tests fail when `STORE_DDL` loses `UNIQUE (name)`. _(applied by fixing subagent)_
- [x] Step 3: `from models.store import Store`; tests that seed a store take `client, session`. _(applied by fixing subagent)_
- [x] Step 3: the orphan-store payloads are fully specified (`{"name": "Paper towels", "store_id": 999}`; PUT `{"store_id": 999}`), with no `_full_product_payload()`. Dry-run: both return 409 with the new detail. _(applied by fixing subagent)_
- [x] Steps 2–5: a never-start note above Step 1 (including an orchestrator instruction), plus one line in each of Steps 2–5. _(applied by fixing subagent)_
- [x] Step 1: F18 becomes `Effort L` in its title and Backlog row, the tally becomes 31 pts (re-summed: 14 rows, 31), the Sizing line follows the template grammar, and the presence check covers all four. _(applied by fixing subagent)_
- [x] Step 2: the house layout and the typed `reject_null_for_required_field(cls, raw_value: object, info: ValidationInfo) -> object`. _(applied by fixing subagent)_
- [x] Step 6: the post-check compares every copied product column by id against the pre-migration snapshot, printing differing ids only. Dry-run: it exits 1 with `ids [3]` after one changed value. _(applied by fixing subagent)_
- [x] Step 1: `grep -n "nullable columns that" plans/META-PLAN.md` is an absence gate. Dry-run: it hits line 250 today (rc 0) and prints nothing after the edit (rc 1). _(applied by fixing subagent)_
- [x] Step 5: `test_rebuild_tolerates_existing_store_table`. _(applied by fixing subagent)_
- [x] Step 6: the rehearsal box removes `$TMPDIR/f18-rehearsal` once it succeeds. _(applied by fixing subagent)_

### Design Decisions (awaiting user input)

#### DD-5: [Step 7] Carrier for the global-CLAUDE.md additive-only hand-off
| # | Option | Trade-off |
|---|---|---|
| 1 | Canonical UNRESOLVED stop at Step 7 until the owner acknowledges | One extra resume |
| 2 | A META-PLAN Deferred follow-up | Durable, but relies on the owner reading it |
| 3 | Both, plus an orchestrator instruction | Most text |
| 4 | Send the correction task to the awaiting `~/Code` session `m4i-schema-change` | Leaves the plan; done once, now |

**Chosen:** Option 4 (2026-10-18). The orchestrator sent the task by cross-session message on 2026-10-18. The Step 7 hand-off box is removed, and `## Status` records `Global-CLAUDE.md hand-off: sent 2026-10-18 to ~/Code session m4i-schema-change (owner-directed); not a task for this plan.` No other hand-off reference is left in the plan (grep `hand-off|global` hits only that Status line).

#### DD-6: [Rollback] Safe source and guards
| # | Option | Trade-off |
|---|---|---|
| 1 | Guarded restore from `M4I.db.bak` | Its source can be overwritten later |
| 2 | Guarded rollback from a dedicated snapshot taken in Step 6 | One more file and box |
| 3 | Keep `M4I.db.bak`; limit the rollback to pre-merge; forward-fix later | No late restore |

**Chosen:** Option 2 (2026-10-18). A new **Pre-migration snapshot** box (Resume guard) follows the fresh backup. It writes `M4I.db.pre-f18-migration` with the online backup API, only from live `M4I.db` opened read-only and only while live is `legacy`; it leaves an existing file as is unless run with `refresh` (DD-8), then is compared with live. The backup box now records `Pre-migration live facts (<date>): …` under Status immediately, and the snapshot box records `Rollback snapshot: …`. The rehearsal copies the snapshot, and the post-checks use it as their reference. `## Rollback` is now a script (`$TMPDIR/f18_rollback.py '<ids>'`). Every guard runs before the first write: the source exists and opens `mode=ro`, its state is `legacy`, its product ids equal the Status line, `integrity_check` is ok, and `M4I.db.post-f18-<date>` does not exist. It then saves live there, restores, and verifies `legacy` plus equal facts. It states that a rollback after household use loses every write since the migration (kept in the post-f18 copy). Dry-run in a `$TMPDIR` backend copy built with the backup API from live, run with the repo venv. Missing source: exit 1, `not found; nothing written`, `M4I.db` md5 unchanged, no aside file. Source rebuilt, ids mismatch, aside exists and no argument: each exits 1 with md5 unchanged. Normal case: `saved current M4I.db as M4I.db.post-f18-2026-10-18`, then `rolled back: …`, State read `legacy`, comparison exit 0, and the aside holds the rebuilt table. A Step 6 re-run after the rollback converges. `git check-ignore -v` shows `.gitignore:27:*.db*` for both new names.

#### DD-7: [Step 6/7] Schema freeze after the live migration
| # | Option | Trade-off |
|---|---|---|
| 1 | A freeze note in the Summary and the docstring, plus a Step 7 live post-check re-run | One more read-only box |
| 2 | Accept the risk; state it in Rollback only | Drift is found after the merge |

**Chosen:** Option 1 (2026-10-18). The Summary and the Step 5 docstring to-do carry: "Once Step 6 has migrated M4I.db, the product/store DDL and the Product/Store model columns are frozen for this PR; changing them needs the Rollback plus a re-run of Step 6." Step 7 gains **Live schema re-check**: write `$TMPDIR/f18_postcheck.py` verbatim from Step 6 if it is missing, run `cd backend && PYTHONPATH=. .venv/bin/python "$TMPDIR/f18_postcheck.py" M4I.db M4I.db.pre-f18-migration`, and use the canonical UNRESOLVED stop on failure. Dry-run: it passes on the migrated copy, and exits 1 with a `product columns` diff after `storeOrder` is retyped to `int` in the copy's models.

#### DD-8: [Step 6] Resume after a mid-Step-6 halt
| # | Option | Trade-off |
|---|---|---|
| 1 | Re-confirm the backend gate on every resume, plus the re-entry path | One more resume per halt |
| 2 | Re-entry path only | Relies on the script's stale-backup gate as the backstop |

**Chosen:** Option 2 (2026-10-18). Live-rebuild box: on `M4I.db.bak is older than M4I.db.` while the State read still prints `legacy`, untick the fresh-backup, snapshot and rehearsal boxes (Preserve stays ticked), write `Refresh: stale-backup re-entry <date>` under the snapshot box, and continue from the backup box in the same run. A second such exit in that run stops with UNRESOLVED. The snapshot's guard: it is replaced only from live and only while live is `legacy`, so a refresh swaps one pre-migration state for a newer one. The rehearsal stop now says that the resumed Step 6 executor makes the script fix and its test, runs `cd backend && .venv/bin/pytest tests/test_rebuild_product_table.py`, and that Step 6's commit carries it. Dry-run: product id 9 was inserted into live after the backup. The live run then exits 1 with the stale message, and the state stays `legacy`. Re-running the backup box records ids `[2, 3, 4, 9]`. The snapshot without `refresh` is left as is, and the comparison exits 1; with `refresh` it is refreshed, and the comparison exits 0. Rehearsal `rebuilt (4 rows copied)`, live `rebuilt (4 rows copied)`, post-check all pass, and the re-run prints already rebuilt. With live rebuilt, the block with and without `refresh` exits 1 and leaves the snapshot md5 unchanged.

---

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #1/#4: the router test needs the Store import |
| Type annotations | [x] | #4: the StoreUpdate validator hints |
| Error handling (status codes, exceptions, user feedback) | [x] | #2 reproduced the orphan-store 409 |
| Test coverage (happy path, sad path, edge cases) | [x] | #5: index/UNIQUE, row values, a pre-existing store |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6: rollback safety and the post-migration freeze |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #4: no new packages; `*.db*` ignores the new files |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4: house model layout, Sizing grammar |

## Review — 2026-10-18 (Pass 3)
Plan snapshot: /home/rmila/Code/meals4irl plans/catalog/catalog-product-rebuild.md blob 8fdf898213f68022fae67b2c33ad356c4e9ada2e

### Summary
Ready to proceed. All six reviewers pass with no critical or major findings. They re-verified the
DD-1 to DD-8 resolutions by dry-run in `$TMPDIR` copies (repo venv and node_modules, a backup-API
copy of live `M4I.db`): the models emit the frozen DDL, only the tests the plan updates fail before
Green, and the Step 6 sequence, the post-check negative paths and the Rollback guards all behave
as written. The remaining findings are minor. Five mechanical ones are applied below. Four design
ones, about re-gating after a post-migration fix and the schema freeze after Step 7, are listed
under Resolve During Implementation.

### Subagent Results

| # | Subagent | Verdict | Findings |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 1 minor |
| 2 | Full-Stack Trace | PASS | 0 critical, 0 major, 0 minor |
| 3 | Ordering & Cleanup | PASS | 0 critical, 0 major, 4 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 5 minor |
| 5 | Verification & Coverage | PASS | 0 critical, 0 major, 1 minor |
| 6 | Completeness & Risk | PASS | 0 critical, 0 major, 4 minor |

### Findings

#### Critical (must fix before proceeding)
None.

#### Major (should fix)
None.

#### Minor (nice to fix)
- **[Step 6/7, Rollback]** The live post-check and Step 7's re-check run an existing `$TMPDIR/f18_postcheck.py` when one is there, instead of writing it from the plan. `$TMPDIR` is shared and persistent, so a stale or foreign copy could mask drift, and running from the `$TMPDIR` root puts any stray module there on `sys.path[0]` _(#1, #5, #6)_.
- **[Rollback]** A late rollback leaves `finished: true`, and its "back on `main`" exit and unbounded "a defect shows up later" are wrong after F18 merges or after F7 _(#3, #6)_.
- **[Steps 2–5]** The never-start rule reaches the orchestrator's subagents but not the step executor's own validation, review and fix subagents _(#3)_.
- **[Step 2]** The Store DB-level test reads the session after a failed commit, which raises `PendingRollbackError` _(#4)_.
- **[Step 6]** A failed rehearsal leaves a full household-data copy in `$TMPDIR` _(#6)_.
- **[Step 6/7, Rollback]** A code change made after a post-migration stop is never re-gated by the plan's own test boxes _(#3)_. → Resolve During Implementation.
- **[Step 7]** The DD-7 freeze is not visible to edits made after Step 7 (the executor's post-step fixes, `/git-push` review fixes, `/run-review`) _(#3, #4, #6)_. → Resolve During Implementation.

#### Descriptive (deferred to final cleanup)
- **[Step 1]** The new rule text says the rebuild script "refuses to run without a fresh `M4I.db.bak`", but DD-2's no-op path runs without one _(#4)_.
- **[Step 4]** The ProductUpdate comment still lists only barcode/format/brand/description as clearable by an explicit null _(#4)_.
- **[Status]** The global-CLAUDE.md hand-off line says "sent" though stronghold commit 9ec7730 has done it _(#4)_.

### To-Do: Mechanical Fixes (auto-applied)
- [x] Step 6/7, Rollback: a **Post-check run** paragraph in Step 6 says how every post-check runs. It creates a private `mktemp -d "${TMPDIR:?}/f18-postcheck.XXXXXX"` directory, writes the script fresh from the plan, runs it with `PYTHONPATH=.` from `backend/`, then removes the directory. The rehearsal, live post-check and Step 7 re-check all use it, and the Rollback script runs the same way from `f18-rollback.XXXXXX`. Dry-run from `backend/` with the repo venv: the extracted post-check ran from a `drwx------` directory on a scratch backup-API copy of live and exited 1 with a `product columns` diff (expected: the branch models aren't edited yet), and the directory was gone after `rm -rf`. With `TMPDIR` unset, `mktemp` fails with `TMPDIR: parameter null or not set` (rc 1). The extracted Rollback script exited 1 with `usage: …` when given no argument. With `'[2, 3, 4]'`, run in a scratch directory, it printed `saved current M4I.db as …` and then `rolled back: …` (rc 0). All copies were deleted, and live `M4I.db` is untouched (mtime Oct 12).
- [x] Rollback: it applies only before F18 merges, and is fixed forward after that. The exit is "a `main` commit from before F18's merge", and the re-run sets `finished: false`.
- [x] Steps 2–5: the note above Step 1 and each of Steps 2–5 tell the step executor to put the never-start rule in every validation, review and fix subagent prompt it spawns.
- [x] Step 2: the round-trip `get` comes before the duplicate insert, and `session.rollback()` follows the `pytest.raises` block. Dry-run with the repo venv on a StaticPool in-memory engine: after the `IntegrityError` and a `rollback()`, `get` returns the row.
- [x] Step 6: a failed rehearsal removes `$TMPDIR/f18-rehearsal` (and any leftover Post-check directory) before it stops.

### Resolve During Implementation
These design-type minors are not applied to the plan: ordering[1], ordering[3], integration[1], completeness[0].
- **Re-gating after a post-migration stop** (ordering[1]): a fix made after the Step 6 live post-check stop, the Step 7 re-check stop or a Rollback is not re-run through the plan's pytest, vitest, typecheck and lint boxes.
- **The schema freeze for fixes made after Step 7** (ordering[3], integration[1], completeness[0]): fixes from the executor's post-step review, `/git-push` and `/run-review` can edit `backend/models/product.py`, `backend/models/store.py` or the rebuild script after Step 7's one-shot re-check.

**Resolution:** the `/run-feature` orchestrator re-runs the read-only live post-check (Step 6's **Post-check run** with `<target>` = `M4I.db`) after any `/git-push` review fix that touches `backend/models/product.py`, `backend/models/store.py` or `backend/scripts/rebuild_product_table.py`. It also re-runs the full test suites (`cd backend && .venv/bin/pytest`, `npm run typecheck`, `npm run lint`, `npm run test`) after any code change made after the migration.

---

### Verdict
[x] Ready to proceed
[ ] Proceed after minor fixes
[ ] Requires changes before proceeding

### Coverage Checklist
| Area | Checked? | Notes |
|---|---|---|
| Imports (dead, missing, circular) | [x] | #4: import groups are correct; no new packages |
| Type annotations | [x] | #1/#2: `tsc -b` passes with the Step 4 edits and fails with TS2322 without the guard |
| Error handling (status codes, exceptions, user feedback) | [x] | #2: the orphan-store 409s; #4: `PendingRollbackError` after a failed commit |
| Test coverage (happy path, sad path, edge cases) | [x] | #5: every gate fails on the defect state and passes after the edits |
| Breaking changes (API contracts, shared state, DB schema) | [x] | #6: the Rollback's scope after merge or F7; no triggers or views on live |
| Config consistency (env vars, requirements pins, lint rules) | [x] | #3: no Python linter or pre-commit; eslint has no rule the intermediate commits trip |
| Naming conventions (CLAUDE.md rules, project patterns) | [x] | #4: the Sizing line follows the template, and the tally re-sums to 31 |

Pass 3 clean (0 critical, 0 major executable/external).

### Descriptive cleanup: 3 fixed, 5 dropped
Fixed: the Step 1 rule text now says the script "refuses to change the database without a fresh `M4I.db.bak`" (both the CLAUDE.md and the META-PLAN invariant-2 texts; no Verify-gate string changes). Step 4's ProductUpdate comment now extends the null-clears list. The Status hand-off line now reads "done: stronghold commit 9ec7730". Dropped, because the plan no longer has them: the Pass 1 stored test count "311 + new passed", the template-wording note, the `Optional[...]` hedge and the alphabetical re-export claim, and Pass 2's `Effort M` heading and row. The anchor lint reports 0 problems.

### Missed-Finding Root Causes
| Finding | Severity | Unit | cause_class | Root cause | Skill gap? | Ledger id |
|---|---|---|---|---|---|---|
| Pass 2: the Rollback one-liner wipes live `M4I.db` when `M4I.db.bak` is missing | critical | step-5f:dd-application | fix_regression | Pass 1's DD-4 application dry-ran the restore only with the backup present, never on its missing-source path | Yes: 5f negative-path dry-run of live-writing lines | plan-reviewer-20261018-001 |
| Pass 2: the global-CLAUDE.md hand-off has no carrier to the owner | critical | step-5b:mechanical-fix | fix_regression | Pass 1's mechanical fix addressed the executor's final report without simulating `/run-plan`'s report path; no SKILL.md line relays it | Yes: 5b relay claims need a quoted carrier | plan-reviewer-20261018-002 |
| Pass 2: nothing freezes the schema or re-checks live after the Step 6 migration (DD-7) | major | subagent-6:completeness | scoped_too_narrowly | The live migration and later steps were in the Pass 1 text; Pass 1 checked Step 6's own sequence but not the edits that later review fixes make | Possibly | not logged |
| Pass 3: the post-check boxes reuse a shared `$TMPDIR/f18_postcheck.py` | minor | step-5f:dd-application | fix_regression | Pass 1's DD-4 and Pass 2's DD-7 edits reused a scratch file across boxes; Pass 2 dry-ran it only in a clean directory | Possibly | not logged |

Both "not logged" rows: the ledger is in `review_due`, which logs critical misses only.

### Plan-Creator Misses
| Finding | Severity | Unit | Ledger id |
|---|---|---|---|
| Step 1's additive-only grep gate claimed it would print only README's historical section, but ROADMAP's kept Phase 3 bullet also matches | major | research-1:architecture | not logged (review_due logs critical misses only) |
