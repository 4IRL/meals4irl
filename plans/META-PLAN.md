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

**★FOCUS: `F18` — Catalog schema: product table rebuild** (runnable; branch
`feature/catalog-product`). See *Shortest path to the focus feature* below.

ROADMAP Phase 3 is active: one standing, store-ordered grocery list (F11–F14) resting on a
catalog reshape that lands first: F18 (schema + rebuild) → F7 (Product-only pantry), with
F18 → F19 (store manager) → F20 (product form) supplying the stores the grocery list sorts
and filters by, and F8–F10 alongside. Phase 4's household deployment is F16 (go-live at
`meals.milarachi.app`) → F17 (deploy-on-merge), gated on Phase 3 closing (F14) and on the
external `homelab` step 1 (Pi 5 bootstrap). Phase 4's kiosk and PWA work, and Phases 5–6,
get F-IDs through `/new-feature` when they come up; F15 (Phase 6 per-day notes) already
has one and is free-floating, runnable whenever the owner picks it up.

**Shipped work is recorded by git**, not tabulated here (`gh pr list --state merged`,
`git log --oneline main`). What each merge left behind that still matters lives in the
Baseline, the Standing invariants and, only where a remaining feature targets it, the
Completed-feature contracts below.

### Shortest path to the focus feature

Nothing gates F18 in the repo: `main` is green and it has no prerequisite feature. It is
the first feature to change an existing table, so it also relaxes invariant 2 (with
`CLAUDE.md`, ROADMAP's principle and README "Schema changes") to allow reviewed
table-rebuild scripts, and its `product` rebuild script becomes the template F7 follows.
Back up `M4I.db` before the first backend start on its branch (invariant 3). F7 then
makes every pantry row a Product row, which F10 and the whole grocery chain (F11 → F14)
need. F19 can run beside F7; F20 runs before or after F7 but never at the same time
(both edit the scan flow). F19 and F20 must both land before F13.

- **Do not** re-open a shipped feature's scope. Follow-up polish enters through
  `/new-feature` as a new F-ID; the shipped behavior is a Standing invariant.
- **Do not** start a superseded or gated feature; its row says why.

---

## Feature list (intake record)

**Next F-ID:** `F21`

**Superseded, never built:** F2–F5 (the per-week grocery chain, added 2026-10-10) were
superseded on 2026-10-13 by the owner's grocery v3 redesign and are replaced by F11–F14
(F2 → F11, F3 → F12, F4 → F13, F5 → F14). F6 (catalog reshape I, added 2026-10-13) was
split on 2026-10-15 into F18, F19 and F20. These IDs are retired, never reused.

- [ ] **F7** (added 2026-10-13): Catalog reshape, then the pantry slimming: pantry reduced to Product-only (ingredient_id, containerSize, containerUnit, store and brand removed); the table-rebuild migration with the four approved data fixes, and the pantry and scan UI changes that follow.
- [ ] **F8** (added 2026-10-13): Ingredient substitutes: a link table to back the later swap UI.
- [ ] **F9** (added 2026-10-13): Recipe abbreviation and meal-plan leftovers: recipe.abbreviation, mealplan.leftover, and the offer to fill lunch two days later.
- [ ] **F10** (added 2026-10-13): Scan to attach a barcode to an existing Product from the pantry list.
- [ ] **F11** (added 2026-10-13): Standing grocery list (rewrite of F2): data model + list API, one line per Product or Ingredient.
- [ ] **F12** (added 2026-10-13): Standing grocery list (rewrite of F3): generation engine for the planner's visible week; "to taste" and leftover meals skipped. (amended 2026-10-13: generation always diffs needs against pantry + current list and adds only the shortfall, so regenerating never duplicates; the shortfall function is reusable; `manual` lines, including generated lines the user re-quantified, are counted but never modified.)
- [ ] **F13** (added 2026-10-13): Standing grocery list (rewrite of F4): Groceries tab, check-off hides a line, sorted by store order with a store filter.
- [ ] **F14** (added 2026-10-13): Standing grocery list (rewrite of F5): check-off restocks the pantry automatically. (amended 2026-10-13: was an offer, now automatic; restock goes into the latest room for previously stocked Products or no room for new ones; rooms are fixed manually afterwards.)
- [ ] **F15** (added 2026-10-13): capture free-text notes about each day that will help inform what recipes to select for the mealplan. For example, if a user adds a note 'Kids have soccer this evening' then they may select a less involved recipe for that day's dinner. notes should be displayed within the corresponding 'Days' column cell.
- [ ] **F16** (added 2026-10-14): Household deployment at meals.milarachi.app. Run meals4irl on the household Pi 5, following the hosting decision `_STRONGHOLD/decisions/2026-10-11-milarachi-app-hosting.md`: Caddy serves the built frontend and proxies /api to uvicorn on loopback, stripping the prefix (F1's contract, with no VITE_API_BASE_URL needed); uvicorn runs in a Docker container; M4I.db moves to the Pi using an online backup, with a verified restore; Caddy gets a Let's Encrypt certificate via Cloudflare DNS-01, and the name is reachable over Tailscale; the hostname m4i gives a plain-http m4i.local fallback; retires F1's self-signed certificate for phone use. Exit check: camera scanning on iOS Safari and Android Chrome via https://meals.milarachi.app, both on the LAN and over cellular. (intake decisions 2026-10-14: uvicorn runs in a Docker container per the rollout record §3, not systemd; deploy-on-merge is split out as F17; `dev:lan` and the self-signed plugin are removed entirely; meals4irl ships its Caddy site snippet for `homelab`'s Caddyfile to import; `http://m4i.local/` serves meals; gated on Phase 3 closing.)
- [ ] **F17** (added 2026-10-14): Deploy-on-merge for meals4irl, split from F16: a GitHub Actions test job, and the per-app deploy script the `homelab` poller runs (pre-deploy online backup, migrations, `/api/healthz` check, roll back to the previous image), per the rollout record §3.
- [ ] **F18** (added 2026-10-15): Catalog schema: product table rebuild (split from F6, the data child). Relax invariant 2, CLAUDE.md's live-DB section, ROADMAP's principle and README "Schema changes" to allow idempotent, backup-gated table-rebuild scripts, correcting the false claim that create_all adds nullable columns to existing tables; add a Store model/table (name unique, color required hex); Product gets a nullable ingredient_id, a nullable store_id FK store.id and a nullable float storeOrder (meaningful within its store_id), through an idempotent backend/scripts product rebuild tested on a temp DB built from the old DDL; the Product API and TS types follow, and the orphan-FK 409 message is generalized for the second FK.
- [ ] **F19** (added 2026-10-15): Store manager (split from F6): GET /stores/, POST /store, GET|PUT|DELETE /store/{id} (409 on delete while a Product references it, preferably via an explicit pre-check), storesAPI.ts, and a StoreManager in Utils after RoomManager (Tailwind + lucide like RoomManager, no MUI).
- [ ] **F20** (added 2026-10-15): Product form: no ingredient + store picker (split from F6): ProductCreateForm makes the ingredient optional and adds an optional store select; the scan flow skips ingredient resolve/create when the ingredient is blank.

---

## Backlog summary (remaining work only)

| Order | Feature | Effort | Depends on | Phase |
|---|---|---|---|---|
| ★ 1 | **F18** — Catalog schema: product table rebuild **[FOCUS]** | L | — | 3 |
| 2 | **F7** — Catalog reshape II: Product-only pantry | L | F18 | 3 |
| 3 | **F19** — Store manager (Store CRUD + Utils UI) | M | F18 | 3 |
| 4 | **F20** — Product form: no ingredient + store picker | M | F19 | 3 |
| 5 | **F8** — Ingredient substitutes link table | S | — | 3 |
| 6 | **F9** — Recipe abbreviation + meal-plan leftovers | M | — (soft: F18) | 3 |
| 7 | **F10** — Scan to attach a barcode to an existing Product | S | F7 | 3 |
| 8 | **F11** — Standing grocery list: model + API | M | F7 | 3 |
| 9 | **F12** — Grocery generation engine (visible week) | L | F11, F9 | 3 |
| 10 | **F13** — Groceries tab (store order + filter) + entry points | L | F12, F20 | 3 |
| 11 | **F14** — Restock on check-off | M | F13 | 3 |
| 12 | **F15** — Per-day planner notes in the Days column | M | — | 6 |
| 13 | **F16** — Household deployment at `meals.milarachi.app` | L | F14; ext. `homelab` step 1 | 4 |
| 14 | **F17** — Deploy-on-merge (CI + poller deploy script) | M | F16 | 4 |

**Effort tally (remaining).** 31 pts (S=1 / M=2 / L=3 / XL=5). Each Effort is derived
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
| **F18 — Catalog schema: product table rebuild** ★FOCUS | in-review | `feature/catalog-product` | [#30](https://github.com/4IRL/meals4irl/pull/30) |
| **F7 — Catalog reshape II: Product-only pantry** | pending | `feature/catalog-pantry` | — |
| **F19 — Store manager** | pending | `feature/store-manager` | — |
| **F20 — Product form: no ingredient + store picker** | pending | `feature/product-form-store` | — |
| **F8 — Ingredient substitutes** | pending | `feature/ingredient-substitutes` | — |
| **F9 — Recipe abbreviation + leftovers** | pending | `feature/meal-leftovers` | — |
| **F10 — Scan to attach a barcode** | pending | `feature/attach-barcode` | — |
| **F11 — Standing grocery list: model + API** | pending | `feature/grocery-list-model` | — |
| **F12 — Grocery generation engine** | pending | `feature/grocery-engine` | — |
| **F13 — Groceries tab** | pending | `feature/groceries-tab` | — |
| **F14 — Restock on check-off** | pending | `feature/grocery-restock` | — |
| **F15 — Per-day planner notes** | pending | `feature/daily-notes` | — |
| **F16 — Household deployment** | pending | `feature/household-deploy` | — |
| **F17 — Deploy-on-merge** | pending | `feature/deploy-on-merge` | — |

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

## Baseline: the codebase as it exists today (`main` at #27 / `3ff97c8`)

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
`docker/Dockerfile` is a non-working copy from a Flask sibling. `backend/database.py`
hard-codes the database file as `M4I.db` beside itself (no path override). No
`.github/` directory exists. Household hosting is decided outside this repo:
`_STRONGHOLD/decisions/2026-10-11-milarachi-app-hosting.md` (names, TLS, access tiers,
app contract) and `2026-10-13-household-hosting-rollout.md` (host roles, rollout order,
deployment rules §3, backups §4); the Pi 5 (`m4i`) and its Caddy, Tailscale and deploy
poller come from the `homelab` repo.

### Standing invariants (must not regress)

1. **Never delete or reseed `backend/M4I.db`**; it holds real household data
   (pre-F-ID, 2026-08-27).
2. **Schema changes are additive** (new tables, which `create_all` creates; it never
   alters an existing table) **or go through an idempotent, reviewed table-rebuild
   script** in `backend/scripts/` that refuses to change the database without a fresh
   `M4I.db.bak` and runs before the backend starts (rebuild template
   `rebuild_product_table.py`), plus idempotent value-normalizing data migrations
   wherever validation tightens (template `migrate_unit_strings.py`) (pre-F-ID, #11;
   relaxed by F18).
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
  env-stub test; a dev-only `console.warn` when the override is set but blank. (The
  lan-mode startup warning lapses: F16 removes `dev:lan`.) S.
- **Phase 4 decomposition inputs** *(from the pre-adoption roadmap)*: the deployment half
  is now F16 + F17, following the 2026-10-11 and 2026-10-13 hosting decisions (Caddy with
  Let's Encrypt via Cloudflare DNS-01, not `tailscale cert`; rejected earlier:
  `cloudflared` ingress rules alone, since they do not rewrite paths, and FastAPI serving
  the bundle). Nightly restic → R2 backups of the online-backup snapshots are `homelab`'s
  (rollout record §4). Still without an F-ID: the kiosk experience (large-format planner,
  cook mode, wake lock; hardware research in `plans/kiosk/research-kiosk-hardware.md`)
  and the installable PWA with the all-functions-on-mobile audit.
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
> says otherwise. A section is deleted at its feature's fold-back. A superseded feature's
> section is deleted too; the Feature list's "Superseded, never built" note keeps its ID
> resolvable.

## F7 — Catalog reshape II: Product-only pantry · Phase 3 · Effort L · (added 2026-10-13)

**Goal.** A pantry row is just stock of a Product: it keeps `product_id` (now required),
`qty`, `lastStocked`, `expiryDate`, `listed` and `room_id`, and drops `ingredient_id`,
`containerSize`, `containerUnit`, `store` and `brand`, which the Product governs
([Feature list](#feature-list-intake-record)).

**Rank rationale.** It removes the duplicated size/unit/ingredient data that would make
F12's stock subtraction ambiguous, and it gives every pantry row a Product for F10.

**Dependencies.** F18 (hard: relaxed invariant 2, rebuild template, nullable
`product.ingredient_id`). Not F19/F20, but it shares the scan-flow surface with F20 (see
*Couplings*).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = F18's *Expected end state* (plus F19's/F20's if they merged
first).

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

**Rank rationale.** Independent and small; it can run in a worktree beside the catalog
chain (F18/F7).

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

**Dependencies.** None hard; soft F18 (its rebuild script/relaxed rule is the pattern for
adding columns to existing tables).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** (or F18's end state if it has merged).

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

**Dependencies.** F7 (hard: Product-only pantry; F18's nullable `product.ingredient_id`
and `store_id`/`storeOrder` columns come with it).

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
of scope. (b) `RecipeIngredientLink.unit` is free text, so an unparseable or cross-family
unit with no density needs a defined fallback (an ingredient line in the recipe's unit,
never silently dropped). (c) `ea`/`jar` container units against recipe mass/volume needs.
(d) Products never stocked: eligible as the default or not.

---

## F13 — Groceries tab (store order + filter) + entry points · Phase 3 · Effort L · (added 2026-10-13)

**Goal.** The Groceries tab is real: one line per Product or Ingredient, check-off hides a
line, lines sort by store order with a store filter, and the list is fed from the planner
and the pantry ([Feature list](#feature-list-intake-record)).

**Rank rationale.** The user-facing half of capability 3; it carries the phase's
real-device exit criteria.

**Dependencies.** F12 (hard: its API); F20 (hard: stores exist through F19 and Products
can be assigned a store, so the store sort, pills and filter have data). Mobile
verification through `npm run dev:lan` (until F16 retires it).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = F12's and F20's *Expected end states*. Verify:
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
through an idempotent script once F18 relaxes invariant 2. (b) The Days column can be
collapsed to `w-16`; whether a collapsed cell shows a "has note" marker. (c) F9 also edits
the planner grid (leftover labels in `MealPlanCell`); whichever lands second rebases onto the
other's grid changes.

---

## F16 — Household deployment at `meals.milarachi.app` · Phase 4 · Effort L · (added 2026-10-14)

**Goal.** The household's meals4irl runs on the Pi 5 (`m4i`) at
`https://meals.milarachi.app`: Caddy serves the built bundle and strips `/api` in front
of a loopback uvicorn container, the live `M4I.db` moves there, and phones scan over a
real certificate at home and over cellular ([Feature list](#feature-list-intake-record)).
Follows the 2026-10-11 hosting decision (names, TLS, private tier, app contract) and the
2026-10-13 rollout record (step 5; deployment rules §3). Intake decisions, owner,
2026-10-14: the backend runs in Docker per §3 (not a bare systemd unit); deploy-on-merge
is F17; `dev:lan` and the self-signed plugin are removed outright; meals4irl ships its
own Caddy site snippet, which `homelab`'s Caddyfile imports; `http://m4i.local/` serves
meals.

**Rank rationale.** The first Phase 4 feature: the kiosk, PWA and in-store use all need
the app on the household server. The rollout record gates it on the Phase 3 MVP.

**Dependencies.** F14 (hard by decision: Phase 3 closes first, per the rollout record's
step 5 and ROADMAP's phase order). External: `homelab` step 1 live on the Pi 5 (OS,
Tailscale, Docker, Caddy built with `caddy-dns/cloudflare` and its root-only token, the
`m4i` rename), plus a working answer to the FiOS router's DNS-rebinding protection
(Pi-hole Stage A is rollout step 4 and may not exist yet).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = F14's *Expected end state*, plus `homelab` step 1 live.
Verify:
- `grep -n 'sqlite_file_name = "M4I.db"' backend/database.py` hits (no path override).
- `grep -n '"dev:lan"' package.json` and `grep -n basic-ssl vite.config.ts` both hit.
- On the Pi: `ssh m4i 'docker info && caddy list-modules | grep cloudflare'` succeeds, and
  `tailscale status` lists `m4i`.

**Expected end state** (repo-checkable, plus the recorded human gate):
- `docker/Dockerfile` builds the backend (Python 3 slim, `requirements/requirements.txt`,
  uvicorn on `0.0.0.0` inside the container) and is ARM64-buildable; a compose file
  (location left to F16's plan) publishes it on `127.0.0.1` only, with a memory limit,
  `restart: unless-stopped` and a negative `oom_score_adj` (rule 7), and mounts the
  database from `/srv/meals4irl/data` (rule 3).
- `backend/database.py` reads the database path from one env var (e.g. `M4I_DB_PATH`,
  default the current `backend/M4I.db`). `CLAUDE.md`'s "only variable is `SQL_ECHO`" line
  and the Baseline follow.
- A Caddy site snippet (file name and location left to F16's plan) holds a
  `meals.milarachi.app` site (DNS-01 TLS through the host's Cloudflare token, never a
  token in the repo) and an `http://m4i.local` site, each serving the built `dist/` and
  `handle_path /api/*` → the loopback backend, so the bundle uses the same-origin `/api`
  base with no `VITE_API_BASE_URL` (invariant 10). A test pins the `/api` strip and
  loopback upstream, as `viteConfig.test.ts` does for the dev proxy.
- `dev:lan`, `@vitejs/plugin-basic-ssl`, the `lan` branch of `vite.config.ts`, its tests
  in `viteConfig.test.ts` and README's "Mobile dev (LAN + HTTPS)" are gone; README gains
  a "Deployment" section (first deploy from an `origin/main` checkout in `/srv/meals4irl`,
  the documented break-glass path until F17, and the DB move).
- **DB move:** an online backup of the WSL `M4I.db` is copied to the Pi, restored into
  `/srv/meals4irl/data`, and verified (`PRAGMA integrity_check` = `ok`, row counts per
  table equal the source's) before the container first starts there. In the same PR,
  invariant 1, `CLAUDE.md` and the owner's meals4irl-clone memory say the Pi's database
  is authoritative and the WSL copy is a development snapshot (rollout §6).
- The rollout record's registry row for meals4irl is reported to the owner for a
  stronghold-session update (this repo never edits it).
- **Human gate**, recorded in the plan's Status: camera scanning works on iOS Safari and
  Android Chrome at `https://meals.milarachi.app`, on the LAN and over cellular with
  Wi-Fi off (Tailscale on); `http://m4i.local/` loads the app on the LAN.
- All suites green.

**Test-suite deltas.** `viteConfig.test.ts` loses its lan-mode cases; a new test pins the
Caddy snippet's `/api` handling; a backend test for the DB-path env var (default and
override).

**Open risks / decisions.** (a) The FiOS router's DNS-rebinding protection may drop
answers pointing at 100.x addresses; the planned answer is Pi-hole split DNS on `c4i`
(rollout §5), so check which is live before the exit check. (b) Whether the bundle is
built on the Pi or in an image stage (Node on ARM64 and the Pi's memory budget, rule 7).
(c) Whether the database lives in a Docker named volume or a bind mount of
`/srv/meals4irl/data` (rule 3 allows either; backups need a stable host path). (d) The
F18/F7 table-rebuild scripts must run against the Pi's copy only after a backup there;
moving the DB after Phase 3 means they have already run on WSL. (e) iOS needs a secure
context for the camera, so `m4i.local` over HTTP is a browse-only fallback, not a
scanning path.

---

## F17 — Deploy-on-merge (CI + poller deploy script) · Phase 4 · Effort M · (added 2026-10-14)

**Goal.** A merge to `main` deploys itself: a GitHub Actions test job gates it, and the
`homelab` poller runs meals4irl's deploy script, which backs up, migrates, health-checks
and rolls back on failure, per the rollout record §3 rules 1–5
([Feature list](#feature-list-intake-record)). Split from F16 by the owner, 2026-10-14.

**Rank rationale.** It retires F16's manual first deploy, so nothing runs from a hand
checkout afterwards (rule 1).

**Dependencies.** F16 (hard: the image, compose file and `/srv/meals4irl` layout).
External: the `homelab` poller (systemd timer, `deploy` user, `flock`, check-run gate).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F16's *Expected end state*. Verify: `ls .github/workflows`
prints nothing or fails.

**Expected end state** (repo-checkable):
- `.github/workflows/` holds a test workflow on GitHub-hosted runners that runs the
  Project-facts verification command (pytest, Vitest, typecheck, lint) on PRs and on
  `main`; its job name is the check the poller waits for, and branch protection on `main`
  requires it (owner action, recorded in the plan's Status).
- A deploy script (location left to F17's plan; the entry point the poller calls per
  app) takes the SHA, takes a SQLite online backup of the live DB into
  `/srv/meals4irl/data`'s backup location, builds and tags the image, runs every
  `backend/scripts/` migration idempotently against the live DB, starts the new
  container, polls `https://meals.milarachi.app/api/healthz` (or the loopback
  equivalent), and on failure restores the previous image tag (and the backup when a
  migration ran). It never prunes images or volumes beyond the previous tag.
- README "Deployment" describes deploy-on-merge and keeps the break-glass manual deploy.
- All suites green; the plan's Status records one real merge deploying itself and one
  forced health-check failure rolling back.

**Test-suite deltas.** Script tests where practical (e.g. a bats or pytest harness
around the rollback decision); the workflow itself is checked by its first PR run.

**Open risks / decisions.** (a) Whether a failed migration restores the backup
automatically or stops and alerts (restoring loses writes made since the backup).
(b) `/healthz` returns 200 even when the DB is unhealthy (an older push-review minor);
the deploy check may need a DB-touching probe. (c) Where the migration list comes from
(run every script in order versus a manifest), since scripts must be idempotent.
(d) The script's contract with the poller (arguments, exit codes, log location) is
`homelab`'s to define; match it, don't fork it.

---

## F18 — Catalog schema: product table rebuild · Phase 3 · Effort L · ★FOCUS · (added 2026-10-15)

**Goal.** The data child of the F6 split: relax the additive-only rule, add a `store`
table, and rebuild `product` so it has a nullable `ingredient_id`, a nullable `store_id`
(FK `store.id`) and a nullable float `storeOrder`, through the first reviewed table-rebuild
script ([Feature list](#feature-list-intake-record)). No store UI and no form changes: the
Product API and TS types follow the schema, and nothing else changes.

**Rank rationale.** F7 needs the relaxed rule and the rebuild template; F19, F20 and
every grocery feature need the new columns. The other two F6 children carry its UI half,
so the risky data work ships alone.

**Dependencies.** None.

**Sizing.** 8/14 (surfaces 2, unknowns 1 — first table rebuild in the repo, data 2 — rebuilds a table holding real data, test-infra 1 — hand-written old-DDL fixture, coupling 2 — rewrites invariant 2) → **L**; split check: trigger "L with a 2 in Data" overridden by owner 2026-10-18 (F18 is already the minimal data unit of the F6 split).

**Assumed starting state** = **Baseline**. Verify:
- `grep -n "ingredient_id: int = Field" backend/models/product.py` hits (NOT NULL in the
  model).
- `grep -rln "class Store" backend/models` prints nothing.
- `ls backend/scripts` lists only `migrate_unit_strings.py` (and `__pycache__`).

**Expected end state** (repo-checkable):
- **Rule relaxed, in the same PR:** invariant 2 here, `CLAUDE.md`'s live-database
  section, ROADMAP's "additive-only" principle and README "Schema changes" say: schema
  changes are additive, *or* change existing tables only through an idempotent, reviewed
  table-rebuild script in `backend/scripts/` that refuses to run without a fresh
  `M4I.db.bak` (template `migrate_unit_strings.py`) and runs before the backend starts.
  The same edits correct the false claim (invariant 2, README) that `create_all` adds
  nullable columns to existing tables: it only creates missing tables.
- New `Store` model/table (`name` unique, `color` required hex, e.g. `#2e7d32`) in the
  house `XBase` → `X` → `XCreate`/`XPublic`/`XUpdate` pattern; `create_all` creates the
  table. No router yet (F19).
- `Product` has nullable `ingredient_id`, nullable `store_id` (FK `store.id`) and nullable
  float `storeOrder` (null = top of the list, meaningful only within its `store_id`).
  `ProductCreate`/`ProductUpdate`/`ProductPublic` and the frontend `Product` type follow;
  the "required field rejects null" validator no longer lists `ingredient_id`. The product
  router's orphan-FK 409 message is generalized so it covers either FK
  (`ingredient_id` or `store_id`).
- `backend/scripts/` holds an idempotent `product` rebuild script: FKs off on a raw
  `sqlite3` connection outside the transaction; inside it, create `product_new` → copy
  every row with explicit ids → drop `product` → rename `product_new` → recreate
  `ix_product_barcode` → `PRAGMA foreign_key_check` (abort and roll back on any row); FKs
  back on. Idempotence keys on the presence of `store_id`/`storeOrder`, not on
  `ingredient_id`'s nullability.
- Tests run the script against a temp-file DB built from the **old** DDL (rows with gapped
  ids, a `pantryitem` row pointing at a product), check ids, rows and the barcode index
  survive, `pantryitem.product_id` still references `product`, and a second run is a
  no-op.
- The live DB is backed up and migrated on the branch before the backend starts there
  (invariant 3); the plan's Status records it.
- All suites green.

**Test-suite deltas.** A rebuild-script test file; product router tests for null
`ingredient_id`, `store_id` round-trip and the generalized 409; a Store model test if the
plan wants one; Vitest only where the `Product` type change breaks fixtures.

**Open risks / decisions.** (a) Live-DB facts at intake (2026-10-15): `product` has 3 rows
(ids gapped, max 4); its `ingredient_id` is **already nullable** in the live DDL (drift
from the model), hence the idempotence key above. (b) The only inbound FK is
`pantryitem.product_id`. **Don't rename the old table first**: with
`legacy_alter_table=0`, renaming `product` would rewrite `pantryitem`'s FK to point at the
renamed table. (c) Whether `storeOrder` needs an index (likely not at household scale).
(d) Scan → pantry create still copies the Product's `ingredient_id` into the NOT NULL
`pantryitem.ingredient_id`; F18 adds no UI that can create an ingredient-less Product, so
that path is F20's decision (or moot if F7 lands first).

---

## F19 — Store manager · Phase 3 · Effort M · (added 2026-10-15)

**Goal.** The household can list, add, rename, recolor and delete stores from the Utils
tab, so Products have stores to point at ([Feature list](#feature-list-intake-record)).

**Rank rationale.** F20's store picker and F13's store pills and filter need real stores;
small and self-contained once F18 has the table.

**Dependencies.** F18 (hard: the `Store` table and `product.store_id`).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F18's *Expected end state*. Verify:
`ls backend/routers | grep -i store` prints nothing; `grep -rln "class Store" backend/models`
hits.

**Expected end state** (repo-checkable):
- `backend/routers/stores.py`, registered in `app.py`: `GET /stores/`, `POST /store`,
  `GET|PUT|DELETE /store/{id}`; PUT through `routers/_utils.apply_update`. A duplicate name
  returns 409; a malformed `color` returns 422. Deleting a store that a Product still
  references returns 409, preferably through an explicit pre-check rather than relying on
  the FK error.
- `frontend/api/storesAPI.ts` extends `BaseAPI` (literals match the trailing-slash routes,
  invariant 10); a `Store` type in `frontend/types/`.
- `frontend/components/Utils/StoreManager.tsx`, rendered in `_Utils.tsx` after
  `RoomManager`, styled like `RoomManager` (Tailwind + `lucide-react`, no MUI): list with
  color swatches, add, inline edit, delete with the 409 surfaced as a message.
- `Utils.test.tsx` mocks `StoreManager` the way it mocks `RoomManager`.
- All suites green.

**Test-suite deltas.** New `backend/tests/test_stores_router.py` (CRUD, 404s, unique name,
color validation, delete-while-referenced 409); `StoreManager.test.tsx` and a
`storesAPI` test.

**Open risks / decisions.** (a) Color input: a native `<input type="color">` or a fixed
palette. (b) Whether deleting a store should instead offer to clear `store_id` on its
Products (default: 409 only).

---

## F20 — Product form: no ingredient + store picker · Phase 3 · Effort M · (added 2026-10-15)

**Goal.** When a scan creates a Product, the ingredient is optional (non-food items such
as paper towels) and a store can be chosen ([Feature list](#feature-list-intake-record)).

**Rank rationale.** Without it, `store_id` is never set through the UI and F13's store
sort and filter have nothing to show.

**Dependencies.** F19 (hard: stores to pick from, `storesAPI.ts`). Not F7, but it shares
the scan-flow surface with F7 (see *Couplings*): never run them at the same time.

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F19's *Expected end state* (plus F7's if it merged first).

**Expected end state** (repo-checkable):
- `frontend/components/Pantry/ScanModal/ProductCreateForm.tsx` makes the ingredient
  optional and adds an optional store select fed by `storesAPI`.
- `_ScanModal.tsx`'s `createProductAndInstance` skips ingredient resolve/create when the
  ingredient is blank and sends `store_id` when one is chosen; neither scan path
  (`addInstance`, `createProductAndInstance`) 500s on an ingredient-less Product.
- The pantry list still shows rows whose Product has no ingredient (or the plan records
  why it doesn't).
- All suites green.

**Test-suite deltas.** `ScanModal.test.tsx` cases for a blank ingredient and a chosen
store; backend tests for whichever ingredient-less pantry path decision (a) picks.

**Open risks / decisions.** (a) `PantryItem.ingredient_id` is NOT NULL and both scan
paths copy the Product's ingredient into it: either make it nullable early (then
`frontend/components/Pantry/_Pantry.tsx:63`'s ingredient lookup hides those rows and needs
a fallback) or have the backend derive it from `product_id`. Moot if F7 (which drops the
column) merges first. (b) There is no product edit UI today, so existing Products get a
store only through `PUT /product/{id}` until something edits them (F13's drag-and-drop
writes `storeOrder` only). Whether F20 adds a minimal edit surface or that becomes a
deferred follow-up is a planning decision.

---

## Dependencies & couplings (remaining work)

```
Catalog:      ★ F18 ──► F7 ──► F10
                        F7 ──► F11 ──► F12 ──► F13 ──► F14
Stores:         F18 ──► F19 ──► F20 ─────────► F13
Planner:        F9 ─────────────────► F12            (soft: F18 ┄► F9)
Substitutes:    F8                                   (independent; swap UI later)
Day notes:      F15                                  (independent; Phase 6, runnable anytime)
                                      F13 ──► [human gate: one-handed phone check-off + kiosk viewport]
Deployment:   F14 ──► F16 ──► F17                    (Phase 4; ext. gate: homelab step 1 live)
                      F16 ──► [human gate: iOS + Android scan at meals.milarachi.app, LAN + cellular]
```

- **Hard chains:** F18 → F7 → F11 → F12 → F13 → F14 → F16 → F17; F7 → F10; F9 → F12;
  F18 → F19 → F20 → F13.
- **Soft preferences:** F9 after F18 (reuse its migration pattern). F19 can run beside F7;
  F20 runs before or after F7 but never at the same time (scan-flow coupling below). F8
  and F15 are free-floating and can run in a worktree beside the catalog chain.
- **Couplings to honor (planner):** F9 and F15 both edit the planner grid
  (`frontend/components/MealPlanner/MealPlanGrid/`); run them one at a time or rebase the
  second onto the first. F15 lowers invariant 4's expected-skip count to zero.
- **Couplings to honor (catalog):**
  - *Rebuild template:* F18's rebuild script is F7's template, and both run before the
    backend starts on their branches (invariant 3).
  - *Scan flow:* F7 and F20 both edit the scan flow (`_ScanModal.tsx`,
    `ProductCreateForm.tsx`): run them one at a time and rebase the second onto the
    first. If F7 lands first, F20's `pantryitem.ingredient_id` decision is moot.
  - *Product governs:* after F7, size, unit, brand and ingredient come only from the
    Product: F12's stock math, F13's display and F14's restock must never reintroduce them
    on the pantry row.
- **Couplings to honor (grocery):** F11's one-line-per-Product/Ingredient uniqueness is
  the contract F12 merges into and F13 renders; F12 only ever adds (it diffs against
  pantry + unchecked lines) and writes only `generated` lines. F11's rule that a user's
  quantity edit makes a line `manual` is what protects adjusted lines. F14 turns checked
  lines into pantry stock, so the two together never double-count a purchase. Sort and
  filter come from `product.store_id`/`storeOrder` (columns from F18, stores from F19,
  assignment from F20), with ingredient-only lines on top in every filter. F14 restores
  archived pantry rows rather than duplicating them (invariant 5).
- **Couplings to honor:** every new API client (`storesAPI`, `GroceryAPI`, `DailyNoteAPI`)
  goes through the same-origin `/api` base and matches the backend's trailing-slash routes
  exactly (invariant 10); no feature widens the CORS allowlist.
- **Couplings to honor (deployment):** F16's Caddy snippet is the production form of
  invariant 10's dev proxy, so both strip `/api` the same way. F18/F7's table-rebuild
  scripts and F9's migration are what F17's deploy script runs after its pre-deploy
  backup, so they must stay idempotent and back-up-gated. After F16, the authoritative
  `M4I.db` is the Pi's (rollout §6), and invariants 1 and 3 apply there first. F16 and
  F17 depend on `homelab` work this repo cannot change; a mismatch is reported, not
  patched here.

---

## History policy

This file is **forward-looking**. Once a feature's PR is verified merged and the Baseline
and invariants absorb its contract, its row and section are deleted. History survives here
only where it stops a future session from re-treading settled design space: Standing
invariants, kept contracts, deferred follow-ups and (only if the project ever had to
renumber) an ID map. Everything else, including how ★FOCUS moved and which reconcile
did what, is git's job.
