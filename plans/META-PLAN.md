# META-PLAN — meals4irl feature rollout

> **What this file is.** An orchestration manifest, not a script. It sequences the
> remaining features and defines, for each one, a *self-contained* session that a fresh
> agent with no memory of earlier sessions can run end to end using **only this file and
> the repository**. It is never run top to bottom: it is the index, and each feature is
> its own session.
>
> **What it owns.** Feature IDs, order, ★FOCUS, status, the code-level Baseline, Standing
> invariants, per-feature contracts and the couplings between features.
>
> **What it does not own.** The end state, capabilities, phase boundaries and the
> rationale for phase order live in [`ROADMAP.md`](ROADMAP.md); every feature row cites
> its phase, and this file never restates the vision. Implementation steps live in each
> feature's plan file (`plans/<topic>/<slug>.md`). Run/test commands live in `README.md`.
>
> **Feature IDs.** `F1`, `F2`, … assigned in Feature-list order; *Next F-ID* names the next unused one. **IDs are permanent: never
> renumber and never reuse one**, including the ID of a superseded or merged feature. PR
> titles carry the F-ID, so `gh pr list --state all --search "F"` recovers every ID ever
> used.
>
> **Execution model.** Each feature runs in its own session that ends at a pushed PR.
> **The git repository, not conversation memory, carries state between features.** A
> feature's *Expected end state* is checkable against the repo alone and is identical to
> the next feature's *Assumed starting state*. Any cross-cutting decision made while
> implementing a feature (names, shared abstractions, endpoint shapes) is persisted in
> code/tests or written back into this file in the same PR.

---

## Project facts

| Fact | Value |
|---|---|
| Verification | `cd backend && .venv/bin/pytest && cd .. && npm run test && npm run typecheck && npm run lint` |
| PR link form | `[#N](https://github.com/4IRL/meals4irl/pull/N)` |
| Merge strategy | `merge`. Merges are detected by PR state, never by ancestry |
| Worktree prefix | `none` |
| Install command | `none` |
| Port caveats | `none` |

---

## Where the work stands

**★FOCUS: `F2` — Grocery list data model + list API** (runnable; branch
`feature/grocery-list-model`). See *Shortest path to the focus feature* below.

ROADMAP Phase 2.5 is done. Phase 3 is decomposed into a hard chain, F2 → F3 → F4 → F5,
and F2 heads it. Phases 4–6 get F-IDs through `/new-feature` when they come up.

**Shipped work is recorded by git**, not tabulated here (`gh pr list --state merged`,
`git log --oneline main`). What each merge left behind that still matters lives in the
Baseline, the Standing invariants and, only where a remaining feature targets it, the
Completed-feature contracts below.

### Shortest path to the focus feature

Nothing gates F2 in the repo: `main` is green and it has no prerequisite feature. It adds
new tables only (invariant 2), so `create_all` picks them up without a migration script,
but back up `M4I.db` before the first backend start on its branch (invariant 3). It is
backend-only, so it has no real-device gate. Its week-identity decision (Open risk (a))
fixes the contract F3 and F4 build on.

- **Do not** re-open a shipped feature's scope. Follow-up polish enters through
  `/new-feature` as a new F-ID; the shipped behavior is a Standing invariant.
- **Do not** start a superseded or gated feature; its row says why.

---

## Feature list (intake record)

**Next F-ID:** `F6`

- [ ] **F2** (added 2026-10-10): Phase 3 decomposition — grocery list data model + list API: a persisted per-week list, with manual add, check-off and delete.
- [ ] **F3** (added 2026-10-10): Phase 3 decomposition — generation engine (finalize week): meal plan minus pantry stock, unit-converted, rounded up to whole containers, shared meals counted once; no linked product → generic flagged line, several → most recently stocked (overridable), "to taste" → reminder lines.
- [ ] **F4** (added 2026-10-10): Phase 3 decomposition — a real Groceries tab (check-off, manual add, regenerate), the pantry's "add to grocery list", and a finalize-week action in the planner.
- [ ] **F5** (added 2026-10-10): Phase 3 decomposition — check-off offers to restock the pantry (the purchase half of the accuracy loop).

---

## Backlog summary (remaining work only)

| Order | Feature | Effort | Depends on | Phase |
|---|---|---|---|---|
| ★ 1 | **F2** — Grocery list data model + list API **[FOCUS]** | M | — | 3 |
| 2 | **F3** — Grocery generation engine (finalize week) | L | F2 | 3 |
| 3 | **F4** — Groceries tab + finalize/pantry entry points | L | F3 | 3 |
| 4 | **F5** — Restock on check-off | M | F4 | 3 |

**Effort tally (remaining).** 10 pts (S=1 / M=2 / L=3 / XL=5). Each Effort is derived
from the feature's **Sizing** line (score → effort per
/home/rmila/Code/_STRONGHOLD/example/ROADMAP-META-PLAN-PROMPT.md §4.1; a range's Effort is its
bolded band); an unscored line's Effort is its intake estimate. Re-score at the planning step,
not on every reconcile.

---

## Status ledger

> **Git is the authority.** A feature is done only when its PR is **merged to `main`** and
> its *Expected end state* verifies against the merged tree. This table mirrors that;
> on any conflict the verified repo state wins.
>
> Statuses: `pending` → `in-progress` → `in-review` (PR open). A row verified merged
> (never self-marked) is **deleted** at the next fold-back, and git carries the history.
> `superseded` rows stay only while another feature still references the ID.

| Feature | Status | Branch | PR |
|---|---|---|---|
| **F2 — Grocery list data model + list API** ★FOCUS | pending | `feature/grocery-list-model` | — |
| **F3 — Grocery generation engine** | pending | `feature/grocery-engine` | — |
| **F4 — Groceries tab + entry points** | pending | `feature/groceries-tab` | — |
| **F5 — Restock on check-off** | pending | `feature/grocery-restock` | — |

**Status-ledger update protocol (per session):** set `in-progress` on start, then `in-review` plus
the PR link after `/git-push`. After the PR is verified merged, the fold-back deletes the
row. Status-ledger edits ride in the feature's own commits. Never hand-delete a merged row,
because `/run-feature` keys its fold-back off "PR merged + row present" and a hand-deleted
row silently skips it.

**Branch and plan-dir hygiene.** After a fold-back, the merged feature's local branch is
prunable and its plan directory awaits a batched archive sweep (`/compact-plans` or a
manual move to `plans/completed/`). The repo merge-commits, but `gh pr list --state merged`
is still the merge check, not `git branch --merged`.

---

## Baseline: the codebase as it exists today (`main` at #19 / `391d93c`)

> The literal current state and the **Assumed starting state for every remaining
> feature** unless a feature section says otherwise. Rewritten (not appended to) at every
> fold-back and `/new-feature` reconcile, by verifying against `main`. Describe what *is*,
> never what changed.

**Stack.** FastAPI + SQLModel over a local SQLite file (`backend/M4I.db`, real household
data), no Alembic: the lifespan in `backend/app.py` runs `SQLModel.metadata.create_all`
and seeds only when `needs_seed()` finds no ingredients. Vite 6 + React 19 + TypeScript,
MUI + Tailwind v4, `lucide-react`. pytest (`backend/.venv`) and Vitest (jsdom). Frontend
config (`package.json`, `vite.config.ts`, `eslint.config.js`) is at the repo root; code is
in `frontend/`; `@/` maps to `frontend/` in both `vite.config.ts` and
`shared/tsconfig.app.json`.

**Domain model** (`backend/models/`, each `XBase` → `X(table=True)` → `XCreate`/`XPublic`/`XUpdate`).
`Recipe` ↔ `Ingredient` through `RecipeIngredientLink` (surrogate `id`, `order`,
`qty`/`unit`/`modifiers`; API name `recipeIngredients`); `RecipeInstruction.content` is
`text`/`ref` segments (`ref` by `ri_id`, or `ingredient_index` on create); `RecipeKind`;
`MealPlan` (`user_id` optional on create: absent broadcasts to every user); `User`;
`DailyNote` (table only, no router); `Product` (barcode, package size, `ingredient_id`);
`Room` (hierarchical); `PantryItem` (`product_id`, `room_id`, float `qty`/`containerSize`,
`containerUnit`, `lastStocked`, soft-delete `listed`). Unit columns are enum-typed via
`backend/enums.py` + `models/_column_types.values_stored_enum` (stored as values, e.g.
`'fl oz'`); `backend/services/unit_conversion.py` holds the conversion math.

**Interfaces.** One router per resource in `backend/routers/`, no path prefix: singular
item routes (`POST /room`, `GET|PUT|DELETE /room/{id}`), plural lists with a trailing slash
(`GET /rooms/`), plus `GET /product/by_barcode/{barcode}`, `GET /ingredient/{id}/convert`,
`POST /recipe/draft` (deterministic stub), `GET /recipe/{id}/canonical`, `GET /healthz`.
FK violations map to 409 via `is_fk_violation()`. CORS allows only the four `localhost`
origins (5173/8000 × http/https); browser traffic is same-origin through the Vite `/api`
proxy, so CORS never needs a LAN origin.

**Key modules / UI.**
- `frontend/components/M4I.tsx`: tab shell (Meals, Pantry, Groceries, Utils); the
  Groceries tab is a static mock (`sampleGrocery`).
- `frontend/components/MealPlanner/`: planner grid, recipe panel, create-recipe modal;
  logic split into `_MealPlannerFunctions/`.
- `frontend/components/Pantry/`: pantry table (edit/archive/restore, room filter) and
  `ScanModal/` (camera scan via `frontend/hooks/useCamera.ts` + `useScanLoop.ts`).
- `frontend/components/Utils/`: users, recipe kinds, `RoomManager`.
- `frontend/api/*API.ts` extend `BaseAPI`; `baseAPI.ts`'s `resolveApiBase` defaults the
  base to same-origin `/api`, overridable at build time by `VITE_API_BASE_URL` (trailing
  slash stripped).
- `vite.config.ts` (also Vitest's config; type-checked without `@types/node`) exports a
  `({ command, mode })` function. A shared `apiProxy` on both `server.proxy` and
  `preview.proxy` forwards `/api` to `http://127.0.0.1:8000` with the prefix stripped.
  Only `serve` in mode `lan` (`npm run dev:lan`) adds `server.host: true` and the
  `@vitejs/plugin-basic-ssl` self-signed cert; plain `npm run dev` is
  `http://localhost:5173`. `frontend/__tests__/viteConfig.test.ts` pins the proxy and the
  mode gate. README "Mobile dev (LAN + HTTPS)" documents the phone workflow and the WSL2
  firewall fallback.
- `backend/scripts/migrate_unit_strings.py`: the template for idempotent value-normalizing
  migrations that refuse to run without a fresh `M4I.db.bak`.

**Tests & CI.** Backend 311 passed / 5 skipped (the skips are the deferred DailyNote
contracts in `backend/tests/test_deferred_features.py`); frontend 30 files / 242 tests;
`npm run typecheck` and `npm run lint` at zero. No CI workflow; `main` is protected and
changes land by PR.

**Deployment.** None. Dev only: uvicorn on `localhost:8000`, Vite on `localhost:5173`
(or `https://<LAN-IP>:5173` under `npm run dev:lan`, verified with real-device camera scans
on iOS Safari and Android Chrome).
`docker/Dockerfile` is a non-working copy from a Flask sibling.

### Standing invariants (must not regress)

1. **Never delete or reseed `backend/M4I.db`**; it holds real household data
   (pre-F-ID, 2026-08-27).
2. **Schema changes are additive-only** (new tables or nullable columns that
   `create_all` can add), plus idempotent value-normalizing data migrations in
   `backend/scripts/` wherever validation tightens on existing values (pre-F-ID, #11).
3. **Back up before any migration or schema-changing pull**: SQLite online backup to
   `backend/M4I.db.bak` with `backend/.venv/bin/python`'s `sqlite3.Connection.backup()`
   (no `sqlite3` CLI; procedure in README "Backups"); migration scripts refuse to run
   without a fresh backup (pre-F-ID, #11).
4. Quality gates stay at zero on `main`: pytest (5 expected DailyNote skips), Vitest,
   typecheck, lint (pre-F-ID, #13).
5. Pantry items are never hard-deleted by the app's flows: quantity 0 archives
   (`listed=False`) and a later scan offers restore (pre-F-ID, #7).
6. Unit columns store enum *values* and accept only the vocabularies in
   `backend/enums.py`, mirrored by `frontend/assets/constants.ts` (pre-F-ID, #11).
7. The recipe ingredient list is named `recipeIngredients`, never `ingredients`, which
   would shadow the SQLAlchemy many-to-many attribute (pre-F-ID, #6).
8. `MealPlanCreate.user_id` stays optional: absence fans the meal out to every user
   (pre-F-ID).
9. The `@/` alias is declared in both `vite.config.ts` and `shared/tsconfig.app.json`, kept
   in sync; imports carry no `.ts`/`.tsx` extensions (pre-F-ID, #13).
10. The frontend reaches the backend only through the same-origin `/api` base; the proxy
    strips the prefix, so endpoint literals match the backend's trailing-slash form
    exactly (a Starlette 307 would escape `/api`), and CORS stays `localhost`-only. Phase
    4's reverse proxy must keep this contract (F1, #19).

### Assumptions to revisit at planning time

1. `.claude/settings.json`'s sandbox block is shadowed from agent reads and has never been
   verified by an agent; the owner left its confirmation row blank at F1's real-phone
   gate, so it is still unconfirmed.

---

## Per-feature session contract

Each feature is handled in **one dedicated session** that runs the steps below and then
**ends**. `/run-plan` is invoked exactly once per session, on the feature's own plan,
never on this manifest.

1. **Cold survey & verify start.** With no memory of prior features, survey the repo and
   confirm it matches this feature's *Assumed starting state* (repo-checkable facts:
   files, grep results, routes). **If it diverges, or a gate is closed, stop and
   reconcile; do not proceed on a partial match.**
2. **Branch.** Check out the feature branch named in the feature section.
3. **Plan.** `/plan-creator`, taking the *Assumed starting state* and *Expected end state*
   as the given contract. Resolve the feature's *Open risks / decisions* here. Score or
   re-score the **Sizing** line (rubric:
   /home/rmila/Code/_STRONGHOLD/example/ROADMAP-META-PLAN-PROMPT.md §4.1; line grammar: the
   Sizing paragraph of /home/rmila/Code/_STRONGHOLD/example/META-PLAN.md); if a §4.2 split
   trigger fires, stop and split (§4.4) instead of planning the whole.
4. **Review.** `/plan-reviewer` (or `/refine-plan`); apply its corrections before
   implementing.
5. **Implement.** `/run-plan` once on this feature's plan.
6. **Commit.** `/git-commit`, atomized into coherent chunks.
7. **Verify end state.** Run the listed suites and check every *Expected end state* fact.
   Reconcile any gap before publishing.
8. **Publish checkpoint.** `/git-push` (parallel review, then PR). The session ends here.
9. **Fold-back** (a later, small session after a human merges the PR): delete the Status
   ledger row and the Feature-list line; rewrite the Baseline; add or retire Standing invariants; prune
   Completed-feature contracts no remaining feature targets; record deferred follow-ups;
   re-evaluate ★FOCUS; and, if this was the phase's last remaining feature, update
   `ROADMAP.md` per its *Maintaining this file* section.

**Cross-session persistence rule.** Anything a later feature relies on must live in
committed code/tests or in this file. If a session changes a later feature's assumed
start, it updates that feature's section in the same PR.

**Why a human gate exists between sessions.** `main` is branch-protected, so a session can
only reach "PR pushed". The human merge is the durable signal that unlocks the fold-back
and lets the next session's cold survey pass.

### How to run a session

Start on an up-to-date `main` and run `/run-feature <F-ID>` (or the steps above by hand).
Re-invoking it after the PR merges resumes at the fold-back. Features with disjoint file
surfaces may run concurrently in git worktrees (`/worktree <F-ID>...`), but merges stay
serial. Monitor between sessions with `gh pr list`, `gh pr checks <n>` and
`reviews/push-review-<branch>.md`.

---

# COMPLETED-FEATURE CONTRACTS STILL IN FORCE

> Only the implemented contract of a merged feature that a **remaining** feature builds
> on, edits or must remove. When the last dependent feature ships, delete the entry.

None. Every shipped behavior a remaining feature relies on is in the Baseline or the
Standing invariants.

## Deferred follow-ups (confirmed, unscheduled, no F-ID yet)

- **Dual-failure planner test** *(from #13 push-review, optional)*: a `MealPlanner` test
  where both the meal-plan and recipe fetches reject. S.
- **Unchecked push-review minors in older review records** *(from #4–#9, #11 push reviews
  under `plans/*/reviews/`)*: e.g. `/healthz` returning 503 on an unhealthy dependency,
  barcode-normalization tests, a stale `docker/Dockerfile`, a Node `engines` floor. Harvest
  them with `/compact-plans` and promote what is still wanted through `/new-feature`.
- **F1 push-review minors** *(from #19, `plans/mobile/reviews/push-review-feature-mobile.md`)*:
  trim the long `resolveApiBase` and `apiProxy` comments; add a `VITE_API_BASE_URL=/`
  env-stub test; a dev-only `console.warn` when the override is set but blank; optionally a
  startup warning in lan mode that the unauthenticated API is LAN-reachable. S.
- **Phase 4 decomposition inputs** *(from the pre-adoption roadmap)*: on the Raspberry Pi 5,
  a reverse proxy (Caddy or nginx) strips `/api` and forwards to a loopback uvicorn while
  serving the built bundle, mirroring the dev `/api` proxy (invariant 10) so no
  `VITE_API_BASE_URL` override is needed (rejected: `cloudflared` ingress rules alone, since they do not rewrite paths, and
  FastAPI serving the bundle). Tailscale uses the server's own identity with its own cert
  (`tailscale cert`). A Cloudflare-registered domain is held for Phase 6 public hosting.
  Backups become at least a scheduled online-backup copy whose restore is checked.
- **Phase 6 inputs** *(from the pre-adoption roadmap)*: the DailyNote router (table exists,
  5 skipped contract tests) and the NavBar Utilities tab's active-state bug
  (`frontend/components/NavBar.tsx` checks `view === 'groceries'` on the Utilities button).

---

# REMAINING FEATURES

> Every remaining feature's *Assumed starting state* is the **Baseline** unless its section
> says otherwise. A section is deleted at its feature's fold-back. A superseded feature
> keeps only a one-line banner here while its ID is referenced elsewhere.

## F2 — Grocery list data model + list API · Phase 3 · Effort M · ★FOCUS · (added 2026-10-10)

**Goal.** A persisted per-week grocery list exists in the database and over the API, with
manual add, check-off and delete. Generation is not part of this feature
([Feature list](#feature-list-intake-record)).

**Rank rationale.** It is the foundation that F3's engine writes into and F4's tab reads.

**Dependencies.** None.

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `grep -rln "class GroceryList" backend/models` prints nothing.
- `grep -rln grocery backend/routers` prints nothing.

**Expected end state** (repo-checkable):
- New tables `GroceryList` (one per week, keyed by the week's start date) and
  `GroceryListItem` (list FK; nullable `ingredient_id`/`product_id`; qty, unit, a
  free-text label for manual or generic lines; `checked`; a `source` such as
  `generated`/`manual`/`reminder`; a flag for lines that need a manual product choice).
  Both are added by `create_all` only, with no change to an existing table (invariant 2).
- Routes follow the house convention: `GET /grocery_lists/`, `GET|POST /grocery_list`,
  `GET|DELETE /grocery_list/{id}`, `POST /grocery_list/{id}/item`, and
  `PUT|DELETE /grocery_list_item/{id}` (check-off is a PUT on `checked`). FK violations
  return 409.
- Router tests cover create, manual add, check-off, delete and 404/409/422 paths. All
  suites are green.

**Test-suite deltas.** New `backend/tests/test_grocery_*` files; no frontend change.

**Open risks / decisions.** (a) Week identity: a start-date column versus a
`(year, isoWeek)` pair, and which weekday starts the week (it must match the planner
grid). (b) Whether a line stores its unit as an enum value (unit invariant 6) or as free
text like `RecipeIngredientLink.unit`. (c) Whether `GroceryListItem` keeps the
`source`/`flag` fields F3 needs, so that F3 adds no columns of its own.

---

## F3 — Grocery generation engine (finalize week) · Phase 3 · Effort L · (added 2026-10-10)

**Goal.** "Finalize week" fills that week's list from the meal plan, minus pantry stock,
correctly enough to meet the ROADMAP capability 3 example
([Feature list](#feature-list-intake-record)).

**Rank rationale.** It is the app's core promise, and all of the hard math lives here.

**Dependencies.** F2 (hard: it writes `GroceryListItem` rows).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = F2's *Expected end state*.

**Expected end state** (repo-checkable):
- A pure service in `backend/services/` and an endpoint (e.g.
  `POST /grocery_list/{id}/generate`, or a finalize route keyed by week) that regenerates
  the `generated` and `reminder` lines and leaves `manual` lines alone.
- **Collation:** `MealPlan` rows are de-duplicated by `(date, mealOfDay, recipe_id)`, so a
  broadcast meal, which stores one row per user, counts once. Then
  `RecipeIngredientLink.qty` is summed per ingredient after converting to a common unit
  with `services/unit_conversion.convert_quantity`.
- **Stock:** subtract `Σ qty × containerSize` over `listed` `PantryItem`s of that ingredient,
  converted to the same unit. The shortfall is rounded up to whole containers of the
  chosen product.
- **Product resolution:** with no linked product, the line is generic and flagged for a
  manual choice. With several, take the most recent `lastStocked` (highest `id` breaks
  same-day ties); products never stocked fall back to a manual choice. The choice is
  overridable per line.
- **Reminders:** links with a null `qty` or `unit` ("to taste") become reminder lines.
- Tests pin the capability 3 example (need 50 fl oz; 0.5 × 24 fl oz in stock → 2 × 24 fl
  oz jars), a three-person shared dinner counted once, a zero-product line and a
  two-product default.
- The inverted second example in the spec comment at `frontend/types/MealPlanTypes.ts:12-23`
  is fixed in passing.
- All suites green.

**Test-suite deltas.** Service unit tests (math and resolution) plus router tests for the
generate endpoint.

**Open risks / decisions.** (a) `RecipeIngredientLink.unit` is free text (not enum-typed),
so an unparseable or cross-family unit with no ingredient density needs a defined fallback,
such as a flagged line that is never silently dropped. (b) Regenerate semantics once lines
are checked off: keep, recompute or skip them. (c) Converting `each`/packaging container
units (`ea`, `jar`) against recipe mass or volume needs, which is unconvertible without
product-level data.

---

## F4 — Groceries tab + finalize/pantry entry points · Phase 3 · Effort L · (added 2026-10-10)

**Goal.** The Groceries tab is real, and the list can be generated and fed from the
planner and the pantry ([Feature list](#feature-list-intake-record)).

**Rank rationale.** It is the user-facing half of capability 3, and it carries the
phase's real-device exit criteria.

**Dependencies.** F3 (hard: its API). Its mobile check-off verification runs on a phone
through `npm run dev:lan` (Baseline).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = F3's *Expected end state*. Verify:
- `grep -n sampleGrocery frontend/components/M4I.tsx` hits.
- `grep -n 'aria-disabled="true"' frontend/components/Pantry/_Pantry.tsx` hits the
  placeholder "Add to Grocery List" button.

**Expected end state** (repo-checkable):
- `frontend/api/GroceryAPI.ts` extends `BaseAPI`, and a `frontend/components/Groceries/`
  feature folder (with a `_Groceries.tsx` entry and `__tests__/`) replaces the
  `sampleGrocery` mock. `M4I.tsx` no longer imports `sampleGrocery`.
- The tab supports one-tap check-off, manual add with ingredient substring suggestions,
  regenerate, a product choice on flagged lines and visible reminder lines.
- The planner has a finalize-week action that generates the list for the visible week.
- The pantry's "Add to Grocery List" button is enabled and adds a manual line for that
  item's product to the current week's list.
- Mobile-first layout. The plan's Status records the human gate: one-handed check-off
  passes on a real phone browser, and finalize-week is legible on the kiosk viewport.
- All suites green.

**Test-suite deltas.** New Vitest suites for the API client, the tab, the finalize action
and the pantry button. The `GroceryItem` placeholder type in `MealPlanTypes.ts` is
replaced or retired.

**Open risks / decisions.** (a) Which week "current" means for the pantry button when no
list exists yet: create it or prompt. (b) The NavBar active-state bug on the Utilities
button (Phase 6 input) sits beside the Groceries button and may be worth fixing in
passing.

---

## F5 — Restock on check-off · Phase 3 · Effort M · (added 2026-10-10)

**Goal.** Checking off a line offers to restock the pantry, which closes the purchase half
of the accuracy loop ([Feature list](#feature-list-intake-record)).

**Rank rationale.** It closes the Phase 3 loop. It is last because it builds on F4's
check-off UI.

**Dependencies.** F4 (hard).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F4's *Expected end state*.

**Expected end state** (repo-checkable):
- After check-off, an offer adds the purchased quantity to the pantry. It restores an
  archived (`listed=False`) row for that product where one exists (invariant 5), and
  otherwise creates a `PantryItem` with today's `lastStocked`.
- A line with no product collects `containerSize`/`containerUnit` (and optionally a room)
  before creating the pantry row.
- Declining the offer leaves the pantry untouched. Restock goes through the existing pantry
  routes or one new endpoint, with no change to an existing table.
- All suites green.

**Test-suite deltas.** Vitest coverage of the offer flow, plus backend tests if a restock
endpoint is added.

**Open risks / decisions.** (a) A restored archived row: add to its `qty` or overwrite it.
(b) Whether a product-less purchase should also create a `Product` so that the next
generation resolves it.

---

## Dependencies & couplings (remaining work)

```
Phase 3:    ★ F2 ──► F3 ──► F4 ──► F5
                            F4 ──► [human gate: one-handed phone check-off + kiosk viewport]
```

- **Hard chains:** F2 → F3 → F4 → F5.
- **Soft preferences:** none.
- **Couplings to honor (Phase 3):** F2's `GroceryListItem` shape (source, flag, nullable
  product) is the contract F3 writes and F4 renders. F3's regenerate must preserve
  `manual` lines, which F4's manual add and F5's restock rely on. F5 must restore archived
  pantry rows rather than duplicate them (invariant 5).
- **Couplings to honor:** every new API client (F4's `GroceryAPI`) goes through the
  same-origin `/api` base and matches the backend's trailing-slash routes exactly
  (invariant 10); no feature widens the CORS allowlist.

---

## History policy

This file is **forward-looking**. Once a feature's PR is verified merged and the Baseline
and invariants absorb its contract, its row and section are deleted. History survives here
only where it stops a future session from re-treading settled design space: Standing
invariants, kept contracts, deferred follow-ups and (only if the project ever had to
renumber) an ID map. Everything else, including how ★FOCUS moved and which reconcile
did what, is git's job.
