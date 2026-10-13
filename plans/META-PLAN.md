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

**★FOCUS: `F6` — Catalog reshape I: stores + Product changes** (runnable; branch
`feature/catalog-product`). See *Shortest path to the focus feature* below.

ROADMAP Phase 2.5 is done. Phase 3 was redesigned on 2026-10-13 (grocery v3: one
standing, store-ordered list over catalog Products/Ingredients). The per-week chain F2–F5
is superseded by F11–F14, which rest on a catalog reshape (F6 → F7) that lands first.
Phases 4–6 get F-IDs through `/new-feature` when they come up; F15 (Phase 6 per-day notes)
already has one and is free-floating, runnable whenever the owner picks it up.

**Shipped work is recorded by git**, not tabulated here (`gh pr list --state merged`,
`git log --oneline main`). What each merge left behind that still matters lives in the
Baseline, the Standing invariants and, only where a remaining feature targets it, the
Completed-feature contracts below.

### Shortest path to the focus feature

Nothing gates F6 in the repo: `main` is green and it has no prerequisite feature. It is
the first feature to change an existing table, so it also relaxes invariant 2 (with
`CLAUDE.md` and ROADMAP's principle) to allow reviewed table-rebuild scripts, and its
`product` rebuild script becomes the template F7 follows. Back up `M4I.db` before the
first backend start on its branch (invariant 3). F7 then makes every pantry row a
Product row, which F10 and the whole grocery chain (F11 → F14) need.

- **Do not** re-open a shipped feature's scope. Follow-up polish enters through
  `/new-feature` as a new F-ID; the shipped behavior is a Standing invariant.
- **Do not** start a superseded or gated feature; its row says why.

---

## Feature list (intake record)

**Next F-ID:** `F16`

**Superseded, never built:** F2–F5 (the per-week grocery chain, added 2026-10-10) were
superseded on 2026-10-13 by the owner's grocery v3 redesign and are replaced by F11–F14
(F2 → F11, F3 → F12, F4 → F13, F5 → F14). Their IDs are retired, never reused.

- [ ] **F6** (added 2026-10-13): Catalog reshape, the Product changes first: a store table, plus store_id and storeOrder on Product; Product's Ingredient made optional; the table-rebuild migration and the product UI changes that follow; relaxing the additive-only rule in invariant 2, CLAUDE.md and ROADMAP's principle.
- [ ] **F7** (added 2026-10-13): Catalog reshape, then the pantry slimming: pantry reduced to Product-only (ingredient_id, containerSize, containerUnit, store and brand removed); the table-rebuild migration with the four approved data fixes, and the pantry and scan UI changes that follow.
- [ ] **F8** (added 2026-10-13): Ingredient substitutes: a link table to back the later swap UI.
- [ ] **F9** (added 2026-10-13): Recipe abbreviation and meal-plan leftovers: recipe.abbreviation, mealplan.leftover, and the offer to fill lunch two days later.
- [ ] **F10** (added 2026-10-13): Scan to attach a barcode to an existing Product from the pantry list.
- [ ] **F11** (added 2026-10-13): Standing grocery list (rewrite of F2): data model + list API, one line per Product or Ingredient.
- [ ] **F12** (added 2026-10-13): Standing grocery list (rewrite of F3): generation engine for the planner's visible week; "to taste" and leftover meals skipped. (amended 2026-10-13: generation always diffs needs against pantry + current list and adds only the shortfall, so regenerating never duplicates; the shortfall function is reusable; `manual` lines, including generated lines the user re-quantified, are counted but never modified.)
- [ ] **F13** (added 2026-10-13): Standing grocery list (rewrite of F4): Groceries tab, check-off hides a line, sorted by store order with a store filter.
- [ ] **F14** (added 2026-10-13): Standing grocery list (rewrite of F5): check-off offers to restock the pantry. (amended 2026-10-13: check-off restocks automatically, into the latest room for previously stocked Products or no room for new ones; rooms are fixed manually afterwards.)
- [ ] **F15** (added 2026-10-13): capture free-text notes about each day that will help inform what recipes to select for the mealplan. For example, if a user adds a note 'Kids have soccer this evening' then they may select a less involved recipe for that day's dinner. notes should be displayed within the corresponding 'Days' column cell.

---

## Backlog summary (remaining work only)

| Order | Feature | Effort | Depends on | Phase |
|---|---|---|---|---|
| ★ 1 | **F6** — Catalog reshape I: stores + Product changes **[FOCUS]** | L | — | 3 |
| 2 | **F7** — Catalog reshape II: Product-only pantry | L | F6 | 3 |
| 3 | **F8** — Ingredient substitutes link table | S | — | 3 |
| 4 | **F9** — Recipe abbreviation + meal-plan leftovers | M | — (soft: F6) | 3 |
| 5 | **F10** — Scan to attach a barcode to an existing Product | S | F7 | 3 |
| 6 | **F11** — Standing grocery list: model + API | M | F7 | 3 |
| 7 | **F12** — Grocery generation engine (visible week) | L | F11, F9 | 3 |
| 8 | **F13** — Groceries tab (store order + filter) + entry points | L | F12 | 3 |
| 9 | **F14** — Restock on check-off | M | F13 | 3 |
| 10 | **F15** — Per-day planner notes in the Days column | M | — | 6 |

**Effort tally (remaining).** 22 pts (S=1 / M=2 / L=3 / XL=5). Each Effort is derived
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
| **F6 — Catalog reshape I: stores + Product** ★FOCUS | pending | `feature/catalog-product` | — |
| **F7 — Catalog reshape II: Product-only pantry** | pending | `feature/catalog-pantry` | — |
| **F8 — Ingredient substitutes** | pending | `feature/ingredient-substitutes` | — |
| **F9 — Recipe abbreviation + leftovers** | pending | `feature/meal-leftovers` | — |
| **F10 — Scan to attach a barcode** | pending | `feature/attach-barcode` | — |
| **F11 — Standing grocery list: model + API** | pending | `feature/grocery-list-model` | — |
| **F12 — Grocery generation engine** | pending | `feature/grocery-engine` | — |
| **F13 — Groceries tab** | pending | `feature/groceries-tab` | — |
| **F14 — Restock on check-off** | pending | `feature/grocery-restock` | — |
| **F15 — Per-day planner notes** | pending | `feature/daily-notes` | — |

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

## Baseline: the codebase as it exists today (`main` at #20 / `24962bb`)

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
`DailyNote` (table only, no router or frontend: nullable `day`/`notes`, no unique
constraint on `day`; the live table is empty); `Product` (nullable unique barcode, `brand`, package
size `containerSize`/`containerUnit`, required `ingredient_id`); `Room` (hierarchical);
`PantryItem` (required `ingredient_id`, nullable `product_id`/`room_id`, float
`qty`/`containerSize`, `containerUnit`, free-text `brand`/`store`, `expiryDate`,
`lastStocked`, soft-delete `listed`). No `Store`, substitute, `Recipe.abbreviation` or
`MealPlan.leftover` exists yet. Unit columns are enum-typed via
`backend/enums.py` + `models/_column_types.values_stored_enum` (stored as values, e.g.
`'fl oz'`); `backend/services/unit_conversion.py` holds the conversion math.

**Interfaces.** One router per resource in `backend/routers/`, no path prefix: singular
item routes (`POST /room`, `GET|PUT|DELETE /room/{id}`), plural lists with a trailing slash
(`GET /rooms/`), plus `GET /product/by_barcode/{barcode}`, `GET /ingredient/{id}/convert`,
`POST /recipe/draft` (deterministic stub), `GET /recipe/{id}/canonical`, `GET /healthz`.
FK violations map to 409 via `is_fk_violation()`. CORS allows only the four `localhost`
origins (5173/8000 × http/https; see invariant 10).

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
  mode gate; README "Mobile dev (LAN + HTTPS)" has the phone workflow.
- `backend/scripts/migrate_unit_strings.py`: the template for idempotent value-normalizing
  migrations that refuse to run without a fresh `M4I.db.bak`.

**Tests & CI.** Backend 311 passed / 5 skipped (the skips are the deferred DailyNote
contracts in `backend/tests/test_deferred_features.py`); frontend 30 files / 242 tests;
`npm run typecheck` and `npm run lint` at zero. No CI workflow; `main` is protected and
changes land by PR.

**Deployment.** None. Dev only: uvicorn on `localhost:8000`, Vite on `localhost:5173`
(`dev:lan` scanning verified on iOS Safari and Android Chrome).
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
  `VITE_API_BASE_URL` override is needed (rejected: `cloudflared` ingress rules alone,
  since they do not rewrite paths, and FastAPI serving the bundle). Tailscale uses the server's own identity with its own cert
  (`tailscale cert`). A Cloudflare-registered domain is held for Phase 6 public hosting.
  Backups become at least a scheduled online-backup copy whose restore is checked.
- **Recipe-sufficiency views** *(owner idea, 2026-10-13; enter through `/new-feature`
  after F12)*: a per-recipe indicator in the planner's recipe-selection pane (do pantry +
  grocery list cover it?) and a minimizable recipe explorer on the pantry tab (recipes
  makeable from the pantry alone). Both reuse F12's shortfall function with a different
  availability source.
- **Phase 6 inputs** *(from the pre-adoption roadmap)*: the NavBar Utilities tab's
  active-state bug (`frontend/components/NavBar.tsx` checks `view === 'groceries'` on the
  Utilities button). The DailyNote router that was listed here is now F15.

---

# REMAINING FEATURES

> Every remaining feature's *Assumed starting state* is the **Baseline** unless its section
> says otherwise. A section is deleted at its feature's fold-back. A superseded feature
> keeps only a one-line banner here while its ID is referenced elsewhere.

## F2–F5 — superseded 2026-10-13 by F11–F14 (grocery v3 redesign)

The per-week list (weeks, reminder lines, flagged generic lines, free-text manual lines)
was dropped for one standing list over catalog Products/Ingredients. Kept only so the
retired IDs resolve; delete once F14 ships.

---

## F6 — Catalog reshape I: stores + Product changes · Phase 3 · Effort L · ★FOCUS · (added 2026-10-13)

**Goal.** Products know where they are usually bought and in what order, and a Product
need not be food: a `store` table, `product.store_id` + `product.storeOrder`, and a
nullable `product.ingredient_id`, reached through the first reviewed table-rebuild
migration ([Feature list](#feature-list-intake-record)).

**Rank rationale.** Every remaining grocery feature sorts and filters by
`store_id`/`storeOrder`, and F7 needs both the relaxed rule and the rebuild template this
feature establishes.

**Dependencies.** None.

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `grep -n "ingredient_id: int = Field" backend/models/product.py` hits (NOT NULL today).
- `grep -rln "class Store" backend/models` prints nothing.

**Expected end state** (repo-checkable):
- **Rule relaxed, in the same PR:** invariant 2 here, `CLAUDE.md`'s live-database section
  and ROADMAP's "additive-only" principle say: schema changes are additive, *or* change
  existing columns only through an idempotent, reviewed table-rebuild script in
  `backend/scripts/` that refuses to run without a fresh `M4I.db.bak` (template
  `migrate_unit_strings.py`) and runs before the backend starts.
- New `Store` model (`name` unique, `color` required, e.g. `#2e7d32`) with house-convention
  routes (`GET /stores/`, `POST /store`, `GET|PUT|DELETE /store/{id}`; delete of a store
  still referenced returns 409), `frontend/api/storesAPI.ts`, and a store manager in Utils
  beside `RoomManager`.
- `Product` gains nullable `store_id` (FK `store.id`) and nullable float `storeOrder`
  (null = top of the list); `ingredient_id` becomes nullable (non-food items such as paper
  towels). `ProductCreate`/`ProductUpdate`/`ProductPublic` and the frontend `Product` type
  follow; the "required field rejects null" validator no longer lists `ingredient_id`.
- `backend/scripts/` holds an idempotent `product` table-rebuild script (create new,
  copy, drop, rename, recreate indexes, FK check) that preserves every row and id; tests
  run it against a temp-file DB built with the old schema.
- The scan flow's `ProductCreateForm` and any product edit surface accept "no ingredient"
  and an optional store.
- Code paths that assume a Product has an Ingredient (scan → pantry create, which copies
  `ingredient_id`) handle `null` without a 500.
- All suites green.

**Test-suite deltas.** New `test_stores_router.py`, a rebuild-script test, product
router tests for null `ingredient_id`/`store_id`; Vitest for the store manager and the
product form.

**Open risks / decisions.** (a) `create_all` never adds columns to an existing table, so
even the new nullable columns need the rebuild (or `ALTER TABLE ADD COLUMN`); invariant
2's old "nullable columns that `create_all` can add" wording is wrong and the rewrite
should say so. (b) Whether `storeOrder` is global or per store (DBML: one float per
Product, meaningful within its `store_id`). (c) Whether the scan → pantry create path
should refuse a Product with no Ingredient until F7 removes `pantryitem.ingredient_id`, or
F6 makes that column nullable early.

---

## F7 — Catalog reshape II: Product-only pantry · Phase 3 · Effort L · (added 2026-10-13)

**Goal.** A pantry row is just stock of a Product: it keeps `product_id` (now required),
`qty`, `lastStocked`, `expiryDate`, `listed` and `room_id`, and drops `ingredient_id`,
`containerSize`, `containerUnit`, `store` and `brand`, which the Product governs
([Feature list](#feature-list-intake-record)).

**Rank rationale.** It removes the duplicated size/unit/ingredient data that would make
F12's stock subtraction ambiguous, and it gives every pantry row a Product for F10.

**Dependencies.** F6 (hard: relaxed invariant 2, rebuild template, nullable
`product.ingredient_id`).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = F6's *Expected end state*.

**Expected end state** (repo-checkable):
- An idempotent `pantryitem` table-rebuild script in `backend/scripts/` (refuses without
  a fresh `M4I.db.bak`) applies the four owner-approved data fixes **before** the rebuild:
  1. Set the "Sweet Cream Butter" (GIANT) Product to `containerSize 32`, `containerUnit
     tbsp` (its two pantry rows are 32 tbsp against a Product at 1 ea).
  2. Create barcode-less Product "Strawberries", 8 `ozm`, and point pantry row #1 at it.
  3. Create barcode-less Product "Ragu", 24 `fl oz`, brand Ragu, and point row #2 at it.
  4. Create barcode-less Product "Kerrygold butter", 8 `tbsp`, brand Kerrygold, and point
     row #3 at it.
  Each new Product takes the row's old `ingredient_id`. The script aborts, changing
  nothing, if any row would still lack a Product or a row's size/unit disagrees with its
  Product beyond these known cases. Ids are preserved.
- `PantryItem` model/Create/Update/Public carry only the kept fields; `product_id` is
  required. Responses embed or expose the Product's name, brand, size, unit and
  ingredient where the UI needs them.
- Pantry table, Create/Edit modals and the scan flow (`InstanceList`, `_ScanModal`) read
  size, unit and brand from the Product; creating a pantry row without a barcode picks or
  creates a Product. `frontend/assets/database.ts` and `MealPlanTypes.ts` drop the removed
  fields.
- Invariant 5 (archive at zero, restore on scan) still holds.
- All suites green.

**Test-suite deltas.** Rebuild-script tests (the four fixes, idempotence, abort path);
pantry router tests updated for the slimmer model; pantry/scan Vitest suites updated.

**Open risks / decisions.** (a) Row ids #1–#3 are the live DB's; the script should match
on the recorded name/size too, so a drifted DB aborts instead of mis-pointing. (b) Whether
the pantry search keeps matching on ingredient name (now through the Product).

---

## F8 — Ingredient substitutes link table · Phase 3 · Effort S · (added 2026-10-13)

**Goal.** Record that one ingredient can stand in for another, to back a later swap UI
([Feature list](#feature-list-intake-record)).

**Rank rationale.** Independent and small; it can run in a worktree beside F6/F7.

**Dependencies.** None (a new table only).

**Sizing.** unscored (intake estimate S); split check pending.

**Assumed starting state** = **Baseline**.

**Expected end state** (repo-checkable):
- New `IngredientSubstitute` table: composite PK `(ingredient_id, substitute_id)`, both FK
  `ingredient.id`, meaning "`substitute_id` can stand in for `ingredient_id`" (one
  direction); self-substitution rejected (422).
- Routes per house convention, e.g. `GET /ingredient/{id}/substitutes/`,
  `POST|DELETE /ingredient/{id}/substitute/{substitute_id}`; FK violations 409, duplicates
  409.
- No UI in this feature. All suites green.

**Test-suite deltas.** New `backend/tests/test_ingredient_substitutes*.py`.

**Open risks / decisions.** (a) Whether deleting an Ingredient cascades its substitute
rows or is blocked (409). (b) Whether F12 uses substitutes at all before the swap UI
(default: no).

---

## F9 — Recipe abbreviation + meal-plan leftovers · Phase 3 · Effort M · (added 2026-10-13)

**Goal.** Recipes get a short planner label (`recipe.abbreviation`, e.g. MMBB) and meal
plans can mark a slot as leftovers (`mealplan.leftover`); planning a dinner offers to fill
lunch two days later as "<abbreviation> LO" ([Feature list](#feature-list-intake-record)).

**Rank rationale.** F12 must skip leftover meals, so the column has to exist before the
engine.

**Dependencies.** None hard; soft F6 (its rebuild script/relaxed rule is the pattern for
adding columns to existing tables).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** (or F6's end state if it has merged).

**Expected end state** (repo-checkable):
- `Recipe.abbreviation` (nullable string) and `MealPlan.leftover` (bool, NOT NULL,
  default false) exist in models, schemas and the live DB through an idempotent migration
  script (back-up-gated).
- Recipe create/edit UI sets the abbreviation; the planner shows "<abbreviation> LO" for
  leftover slots (title fallback when no abbreviation).
- Adding a dinner offers to autofill lunch two days later as a leftover of the same recipe
  (for the same users); declining adds nothing.
- All suites green.

**Test-suite deltas.** Router tests for the new fields; Vitest for the planner label and
the leftover offer.

**Open risks / decisions.** (a) Whether `abbreviation` is unique. (b) Offer behavior when
the target lunch slot is already filled (skip, replace or ask). (c) Broadcast meals
(invariant 8): the leftover fan-out must follow the dinner's users.

---

## F10 — Scan to attach a barcode to an existing Product · Phase 3 · Effort S · (added 2026-10-13)

**Goal.** From the pantry list, scan a barcode and attach it to that row's barcode-less
Product, so produce or migrated Products gain a barcode later
([Feature list](#feature-list-intake-record)).

**Rank rationale.** It completes the "barcode later" path F7's migrated Products rely on;
small and frontend-only.

**Dependencies.** F7 (hard: every pantry row has a Product).

**Sizing.** unscored (intake estimate S); split check pending.

**Assumed starting state** = F7's *Expected end state*.

**Expected end state** (repo-checkable):
- A pantry row whose Product has no barcode offers "scan barcode"; it reuses
  `ScannerView` (camera hooks) and saves through the existing `PUT /product/{id}`
  (`ProductUpdate.barcode`).
- A barcode already owned by another Product (unique constraint → 409) is reported, not
  overwritten.
- All suites green; the plan's Status records a real-phone scan check.

**Test-suite deltas.** Vitest for the attach flow, including the conflict path.

**Open risks / decisions.** (a) Whether the 409 path offers to merge the two Products
(default: no, report only).

---

## F11 — Standing grocery list: model + API · Phase 3 · Effort M · (added 2026-10-13)

**Goal.** One standing grocery list (no weeks, no history) persisted as
`GroceryListItem` rows, one per Product or Ingredient, with manual add, check-off and
delete ([Feature list](#feature-list-intake-record)).

**Rank rationale.** The foundation F12 writes into and F13 renders.

**Dependencies.** F7 (hard: Product-only pantry and nullable `product.ingredient_id`).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F7's *Expected end state*. Verify:
`grep -rln "class GroceryListItem" backend/models` prints nothing.

**Expected end state** (repo-checkable):
- New `GroceryListItem` table: exactly one of `product_id` / `ingredient_id` set (CHECK
  constraint), each unique and `ON DELETE CASCADE`; `qty` float NOT NULL (product line =
  number of containers; ingredient line = amount in `unit`); `unit` (ingredient lines
  only, null on product lines); `checked` bool default false (= bought, hidden); `source`
  `generated` | `manual`. No free-text lines.
- **`source` = who owns the quantity.** `manual` means the user set it, and generation
  (F12) never writes to such a line. A line becomes `manual` when the user creates it
  (`POST /grocery_item`) **or** changes its `qty` or `unit` (`PUT /grocery_item/{id}`), so a
  generated line the user adjusts becomes user-owned. Check-off (a PUT on `checked` alone)
  leaves `source` unchanged. `source` is server-managed and not writable through the API.
- Routes per house convention, e.g. `GET /grocery_items/` (unchecked by default),
  `POST /grocery_item`, `PUT|DELETE /grocery_item/{id}`; check-off is a PUT on `checked`.
  A manual add for a Product/Ingredient that already has a line updates that line (and
  makes it `manual`) rather than violating uniqueness. FK violations 409.
- List responses carry the Product's `store_id`/`storeOrder` (or the store) so F13 can sort
  and filter without extra calls.
- All suites green.

**Test-suite deltas.** New `backend/tests/test_grocery_*` files; no frontend change.

**Open risks / decisions.** (a) Re-adding a checked line: uncheck and reset `qty`, or add
to it. (b) Whether `unit` on ingredient lines is enum-typed (invariant 6) or free text like
`RecipeIngredientLink.unit`. (c) SQLite CASCADE needs `PRAGMA foreign_keys` (on, via
`database.enable_sqlite_foreign_keys`); test it.

---

## F12 — Grocery generation engine (visible week) · Phase 3 · Effort L · (added 2026-10-13)

**Goal.** Generating for the planner's visible week adds that week's shortfall (needs minus
pantry stock minus what the list already holds) to the standing list, correctly enough to
meet the ROADMAP capability 3 example ([Feature list](#feature-list-intake-record)).
Generation is always a diff, so re-running it is safe: it adds only what is still missing
and never duplicates or drops lines (owner decision, 2026-10-13).

**Rank rationale.** The app's core promise; all of the hard math lives here.

**Dependencies.** F11 (hard: writes `GroceryListItem`), F9 (hard: skips `leftover` meals).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = F11's and F9's *Expected end states*.

**Expected end state** (repo-checkable):
- A pure service in `backend/services/` and an endpoint taking the week (e.g.
  `POST /grocery_items/generate` with a start date).
- **Collation:** `MealPlan` rows in the week are de-duplicated by `(date, mealOfDay,
  recipe_id)` (a broadcast meal counts once); `leftover` rows are skipped. Links with a
  null `qty` ("to taste") are skipped. Remaining `RecipeIngredientLink.qty` is summed per
  ingredient after converting with `services/unit_conversion.convert_quantity`.
- **Available = pantry + list:** subtract `Σ qty × product.containerSize` over `listed`
  pantry rows whose Product links that ingredient, **and** every unchecked grocery line for
  that ingredient (product lines as `qty × product.containerSize`, ingredient lines as
  `qty` in `unit`), all converted to the same unit. Checked lines are not counted: F14
  turns them into pantry stock.
- **Shared shortfall function:** the "need − available" computation is a pure function
  taking meals and an availability source, so the later recipe-sufficiency indicator
  (pantry + list) and pantry recipe explorer (pantry only) can reuse it.
- **Product resolution:** with several Products, take the most recently stocked
  (`lastStocked`, highest `id` breaks ties); the shortfall becomes a product line of
  rounded-up whole containers. With no usable Product, an ingredient line carries the
  amount and unit.
- **`source` decides what generation may write.** Every unchecked line, `manual` or
  `generated`, counts as available in the shortfall. A positive shortfall is written only
  to a `generated` line (raising its `qty`) or to a new `generated` line. A **`manual`
  line is never modified**: its `qty`, `unit` and `source` come out of generation
  byte-for-byte unchanged. When the remaining shortfall would land on a Product/Ingredient
  whose line is `manual`, nothing is written, and the response lists it as "you set N, the
  plan needs M" for F13 to show. Generation never lowers or deletes any line.
- A zero shortfall everywhere adds nothing, and the response says the list is already
  sufficient (no confirm modal).
- Tests pin the capability 3 example (need 50 fl oz; 0.5 × 24 fl oz in stock → 2 × 24 fl
  oz jars), a three-person shared dinner counted once, a leftover lunch adding nothing, a
  "to taste" skip, a zero-product ingredient line, a two-product default, **regenerating
  twice adds nothing**, swapping one recipe and regenerating adds only that recipe's
  shortfall, **a manual line below the need is left unchanged and reported**, **a
  generated line the user lowered (now `manual`) is not raised back**, and a manual line
  above the need is not lowered.
- The inverted second example in the spec comment at `frontend/types/MealPlanTypes.ts:12-23`
  is fixed in passing. All suites green.

**Test-suite deltas.** Service unit tests (math and resolution) plus router tests for the
generate endpoint.

**Open risks / decisions.** (a) Generation only adds, so a recipe removed from the plan
leaves its lines on the list for the user to delete. The standing list does not record
which week a line came from, so lowering lines safely would need provenance, which is out
of scope. (b) `RecipeIngredientLink.unit`
is free text, so an unparseable or cross-family unit with no density needs a defined
fallback (an ingredient line in the recipe's unit, never silently dropped). (c) `ea`/`jar`
container units against recipe mass/volume needs. (d) Products never stocked: eligible as
the default or not.

---

## F13 — Groceries tab (store order + filter) + entry points · Phase 3 · Effort L · (added 2026-10-13)

**Goal.** The Groceries tab is real: one line per Product or Ingredient, check-off hides a
line, lines sort by store order with a store filter, and the list is fed from the planner
and the pantry ([Feature list](#feature-list-intake-record)).

**Rank rationale.** The user-facing half of capability 3; it carries the phase's
real-device exit criteria.

**Dependencies.** F12 (hard: its API). Mobile verification through `npm run dev:lan`.

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = F12's *Expected end state*. Verify:
- `grep -n sampleGrocery frontend/components/M4I.tsx` hits.
- `grep -n 'aria-disabled="true"' frontend/components/Pantry/_Pantry.tsx` hits the
  placeholder "Add to Grocery List" button.

**Expected end state** (repo-checkable):
- `frontend/api/GroceryAPI.ts` extends `BaseAPI`; a `frontend/components/Groceries/`
  folder (`_Groceries.tsx`, `__tests__/`) replaces the `sampleGrocery` mock.
- Lines sort by `product.storeOrder` within the store (null first); ingredient-only lines
  have no store or order, sort to the top and show under every store filter. Each product
  line shows its store pill (`store.color`); store filter chips narrow the list.
- Drag-and-drop reorders lines and writes `product.storeOrder` (through `PUT /product/{id}`).
- One-tap check-off hides the line; manual add searches Products and Ingredients.
- After generating, the tab shows F12's "you set N, the plan needs M" notices for manual
  lines left below the plan's need, so a user-owned quantity is never silently short.
- The planner has a "generate list" action for the visible week; the pantry's "Add to
  Grocery List" button is enabled and adds a manual line for the row's Product.
- Mobile-first layout. The plan's Status records the human gate: one-handed check-off
  passes on a real phone browser, and the generate action is legible on the kiosk viewport.
- All suites green.

**Test-suite deltas.** Vitest for the API client, the tab (sort, filter, check-off,
reorder), the planner action and the pantry button; the `GroceryItem` placeholder type in
`MealPlanTypes.ts` is replaced or retired.

**Open risks / decisions.** (a) Drag-and-drop library choice and touch support (MUI has
none built in). (b) Reordering across stores under "all stores". (c) The NavBar
active-state bug on the Utilities button (Phase 6 input) sits beside the Groceries button
and may be worth fixing in passing.

---

## F14 — Restock on check-off · Phase 3 · Effort M · (added 2026-10-13)

**Goal.** Checking off a line automatically restocks the pantry (no offer), closing the
purchase half of the accuracy loop ([Feature list](#feature-list-intake-record)). The
owner decided this on 2026-10-13: the user fixes rooms afterwards, at home.

**Rank rationale.** Closes the Phase 3 loop; last because it builds on F13's check-off.

**Dependencies.** F13 (hard).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F13's *Expected end state*.

**Expected end state** (repo-checkable):
- Checking off a product line adds its `qty` containers to the pantry with today's
  `lastStocked`, in one backend transaction with the check-off. A previously stocked
  Product goes to the room of its most recently stocked row (restoring an archived
  `listed=False` row rather than duplicating it, invariant 5). A Product never stocked
  gets a new `PantryItem` with no room.
- The pantry makes room-less rows easy to find and reassign (e.g. a "no room" filter), so
  the user can file purchases on getting home.
- All suites green.

**Test-suite deltas.** Backend tests for check-off → restock (new Product, previously
stocked Product, archived row restored); Vitest for check-off and the "no room" filter.

**Open risks / decisions.** (a) Ingredient-only lines have no Product to stock: ask for
one at check-off (pick or create, barcode attachable later via F10), or check off without
restocking. (b) Un-checking a line by mistake: reverse the restock or leave the pantry
alone. (c) A restored archived row: add to its `qty` or overwrite it. (d) Several listed
rows for the Product in different rooms: whether the latest-room row gains the stock.

---

## F15 — Per-day planner notes in the Days column · Phase 6 · Effort M · (added 2026-10-13)

**Goal.** The household can write one free-text note per calendar date (e.g. "Kids have
soccer this evening") and see it in that day's **Days** cell of the meal planner, so a
busy day prompts a less involved recipe ([Feature list](#feature-list-intake-record)).
The note is a judgment aid beside the plan, not a calendar. Owner decisions, 2026-10-13:
notes are household-wide (one per date, no `user_id`); tapping the Days cell opens a small
editor; the feature keeps its Phase 6 citation but has no prerequisites, so it can run at
any time without moving ★FOCUS.

**Rank rationale.** Last by phase, but free-floating: it touches no catalog or grocery
surface and can run in a worktree beside the Phase 3 chain whenever the owner wants it.

**Dependencies.** None. The `DailyNote` table already exists.

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `ls backend/routers | grep -i note` prints nothing.
- `grep -n "TestDailyNoteRouterDeferred" backend/tests/test_deferred_features.py` hits (5
  skipped contracts).
- `grep -n "// onClick={}" frontend/components/MealPlanner/MealPlanGrid/_MealPlanGrid.tsx`
  hits the unwired Days cell.

**Expected end state** (repo-checkable):
- `backend/routers/daily_notes.py`, registered in `app.py`, with house-convention routes:
  `GET /daily_notes/` filtered by a date range (the planner's visible week),
  `POST /daily_note`, `GET|PUT|DELETE /daily_note/{id}`, plus a by-date lookup if the plan
  needs one (fixed paths registered before parameterized siblings). `DailyNoteUpdate`
  exists and PUT uses `routers/_utils.apply_update`.
- At most one note per date: creating a note for a date that already has one returns 409
  or updates it (the plan picks one and tests it). `day` is required on create; an empty
  note deletes or clears it.
- The five `TestDailyNoteRouterDeferred` skips become real passing tests (or are replaced
  by `backend/tests/test_daily_notes_router.py` and the deferred class deleted). In the
  same PR, invariant 4 here and the "Five pytest skips are expected" line in `CLAUDE.md` drop
  the expected-skip count, and the `daily_note.py` docstring stops calling the router
  deferred.
- `frontend/api/DailyNoteAPI.ts` extends `BaseAPI` (endpoint literals match the backend's
  trailing-slash form, invariant 10); a `DailyNote` type in `frontend/types/`.
- The planner fetches the visible week's notes along with its meal plans; each Days cell
  shows the day name plus its note (truncated when long, full text in the editor). Tapping
  the cell opens a small dialog or popover to add, edit or clear the note. A failed notes
  fetch does not hide the week's meals.
- All suites green.

**Test-suite deltas.** Router tests (CRUD, week-range filter, one-per-date rule, 404s);
Vitest for the API client, the Days cell display and the editor (save, clear, error).

**Open risks / decisions.** (a) Enforcing one note per date: router-level only (the table
is empty and `create_all` won't add a unique index to an existing table), or a unique index
through an idempotent script once F6 relaxes invariant 2. (b) The Days column can be
collapsed to `w-16`; whether a collapsed cell shows a "has note" marker. (c) F9 also edits
the planner grid (leftover labels in `MealPlanCell`); whichever lands second rebases onto the
other's grid changes.

---

## Dependencies & couplings (remaining work)

```
Catalog:      ★ F6 ──► F7 ──► F10
                       F7 ──► F11 ──► F12 ──► F13 ──► F14
Planner:        F9 ─────────────────► F12            (soft: F6 ┄► F9)
Substitutes:    F8                                   (independent; swap UI later)
Day notes:      F15                                  (independent; Phase 6, runnable anytime)
                                      F13 ──► [human gate: one-handed phone check-off + kiosk viewport]
```

- **Hard chains:** F6 → F7 → F11 → F12 → F13 → F14; F7 → F10; F9 → F12.
- **Soft preferences:** F9 after F6 (reuse its migration pattern). F8 and F15 are
  free-floating and can run in a worktree beside the catalog chain.
- **Couplings to honor (planner):** F9 and F15 both edit the planner grid
  (`frontend/components/MealPlanner/MealPlanGrid/`); run them one at a time or rebase the
  second onto the first. F15 lowers invariant 4's expected-skip count to zero.
- **Couplings to honor (catalog):** F6's rebuild script is F7's template, and both run
  before the backend starts on their branches (invariant 3). After F7, size, unit, brand
  and ingredient come only from the Product: F12's stock math, F13's display and F14's
  restock must never reintroduce them on the pantry row.
- **Couplings to honor (grocery):** F11's one-line-per-Product/Ingredient uniqueness is the
  contract F12 merges into and F13 renders; F12 only ever adds (it diffs against pantry +
  unchecked lines) and writes only `generated` lines. F11's rule that a user's quantity
  edit makes a line `manual` is what protects adjusted lines. F14 turns checked lines into pantry stock, so the two together
  never double-count a purchase. Sort and
  filter come from `product.store_id`/`storeOrder` (F6), with ingredient-only lines on
  top in every filter. F14 restores archived pantry rows rather than duplicating them
  (invariant 5).
- **Couplings to honor:** every new API client (`storesAPI`, `GroceryAPI`, `DailyNoteAPI`) goes through
  the same-origin `/api` base and matches the backend's trailing-slash routes exactly
  (invariant 10); no feature widens the CORS allowlist.

---

## History policy

This file is **forward-looking**. Once a feature's PR is verified merged and the Baseline
and invariants absorb its contract, its row and section are deleted. History survives here
only where it stops a future session from re-treading settled design space: Standing
invariants, kept contracts, deferred follow-ups and (only if the project ever had to
renumber) an ID map. Everything else, including how ★FOCUS moved and which reconcile
did what, is git's job.
