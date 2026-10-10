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
> **Feature list.** The backlog's intake record is this file's *Feature list* section:
> one line per F-ID in the owner's original wording. There is no separate ledger file.
> Backlog changes go through `/new-feature`, which edits this file directly; git history
> (`git log -p plans/META-PLAN.md`) is the snapshot record.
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

**★FOCUS: `F1` — Mobile reachability** (runnable; branch `feature/mobile`). See
*Shortest path to the focus feature* below.

F1 is the only remaining feature and the whole of ROADMAP Phase 2.5, the `active` phase.
Its plan is already written and reviewed. Phases 3–6 are `planned` and get F-IDs through
`/new-feature` when Phase 3 becomes active.

**Shipped work is recorded by git**, not tabulated here (`gh pr list --state merged`,
`git log --oneline main`). What each merge left behind that still matters lives in the
Baseline, the Standing invariants and, only where a remaining feature targets it, the
Completed-feature contracts below.

### Shortest path to the focus feature

Nothing gates F1 in the repo: `main` is green, no schema change is involved, so no
`M4I.db` backup or migration is needed. Its last step is a human gate: the owner runs the
real-phone checklist (iOS Safari and Android Chrome on the household LAN) outside the
sandbox, which cannot listen on ports 5173/8000.

- **Do not** re-open a shipped feature's scope. Follow-up polish enters through
  `/new-feature` as a new F-ID; the shipped behavior is a Standing invariant.
- **Do not** start a superseded or gated feature; its row says why.

---

## Feature list (intake record)

> One line per F-ID in ID order, in the owner's original wording. Only `/new-feature`
> adds or amends a line. A line is deleted at its feature's fold-back (git keeps it); a
> superseded or split line keeps a `~~…~~ superseded <YYYY-MM-DD>: <where it went>` form
> while its ID is still referenced. *Next F-ID* never decreases, so no ID is reused.

**Next F-ID:** `F2`

- [ ] **F1** (added 2026-10-09): Phase 2.5 mobile reachability fix — dev-HTTPS so `getUserMedia` isn't blocked over LAN HTTP, a relative/env-driven API base with the Vite `/api` proxy retargeted to `:8000` and a LAN-bound dev server, and retroactive real-phone verification of Phase 1's scan flow on both iOS Safari and Android Chrome; already planned at `plans/mobile/mobile-reachability.md`.

---

## Backlog summary (remaining work only)

> Merged features are **not** listed. The table is reassessed against `main` at every
> `/new-feature` reconcile.

| Order | Feature | Effort | Depends on | Phase |
|---|---|---|---|---|
| ★ 1 | **F1** — Mobile reachability **[FOCUS]** | M | — | 2.5 |

**Effort tally (remaining).** 2 pts (S=1 / M=2 / L=3 / XL=5). Each Effort is derived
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
| **F1 — Mobile reachability** ★FOCUS | pending | `feature/mobile` | — |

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

## Baseline: the codebase as it exists today (`main` at #15 / `3b270be`)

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
origins (5173/8000 × http/https).

**Key modules / UI.**
- `frontend/components/M4I.tsx`: tab shell (Meals, Pantry, Groceries, Utils); the
  Groceries tab is a static mock (`sampleGrocery`).
- `frontend/components/MealPlanner/`: planner grid, recipe panel, create-recipe modal;
  logic split into `_MealPlannerFunctions/`.
- `frontend/components/Pantry/`: pantry table (edit/archive/restore, room filter) and
  `ScanModal/` (camera scan via `frontend/hooks/useCamera.ts` + `useScanLoop.ts`).
- `frontend/components/Utils/`: users, recipe kinds, `RoomManager`.
- `frontend/api/*API.ts` extend `BaseAPI`; `baseAPI.ts:1` hardcodes
  `API_BASE_URL = 'http://localhost:8000'`. `vite.config.ts` proxies `/api` to
  `http://localhost:3000` (unused), has no `server.host` and no HTTPS plugin, and is also
  Vitest's config.
- `backend/scripts/migrate_unit_strings.py`: the template for idempotent value-normalizing
  migrations that refuse to run without a fresh `M4I.db.bak`.

**Tests & CI.** Backend 311 passed / 5 skipped (the skips are the deferred DailyNote
contracts in `backend/tests/test_deferred_features.py`); frontend 29 files / 222 tests;
`npm run typecheck` and `npm run lint` at zero. No CI workflow; `main` is protected and
changes land by PR.

**Deployment.** None. Dev only: uvicorn on `localhost:8000`, Vite on `localhost:5173`.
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

### Assumptions to revisit at planning time

1. `.claude/settings.json`'s sandbox block is shadowed from agent reads and has never been
   verified by an agent; F1's Step 0 asks the owner to confirm it.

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
- **Mark superseded review verdicts** *(from #14 push-review)*:
  `plans/mobile/reviews/mobile-reachability-review.md` should note that its Pass 1/2
  verdicts are superseded by Pass 3. Docs-only, S; can ride in F1.
- **Phase 3 decomposition inputs** *(from the pre-adoption roadmap)*: aggregate
  `RecipeIngredientLink` quantities after de-duplicating `MealPlan` rows by
  `(date, mealOfDay, recipe)` (broadcast meals create one row per user); subtract
  `Σ qty × containerSize` over `listed` items; resolve a multi-product ingredient to the
  most recent `lastStocked` with highest `id` as the same-day tiebreak, never-stocked
  products falling back to manual choice; nullable `qty`/`unit` links become reminder
  lines; fix the inverted second example in the spec comment at
  `frontend/types/MealPlanTypes.ts:12-23` in passing; `GroceryList` + `GroceryListItem`
  are new tables; restock at check-off must collect `containerSize`/`containerUnit` for
  null-product lines.
- **Phase 4 decomposition inputs** *(from the pre-adoption roadmap)*: on the Raspberry Pi 5,
  a reverse proxy (Caddy or nginx) strips `/api` and forwards to a loopback uvicorn while
  serving the built bundle, mirroring F1's dev proxy so no `VITE_API_BASE_URL` override is
  needed (rejected: `cloudflared` ingress rules alone, since they do not rewrite paths, and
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

## F1 — Mobile reachability · Phase 2.5 · Effort M · ★FOCUS · (added 2026-10-09)

**Goal.** A phone on the household LAN loads the app over HTTPS from the dev box and scans
a real barcode with its camera, on both iOS Safari and Android Chrome
([Feature list](#feature-list-intake-record)).

**Rank rationale.** It is all of the `active` phase, and Phase 3's mobile-primary grocery
list would hit the same LAN blocker.

**Dependencies.** None in the repo. Its verification has a hard human gate: the owner runs
the real-phone checklist (plan Step 5) outside the sandbox and records per-device results
in the plan's Status section.

**Sizing.** 5/14 (surfaces 1 — frontend API base plus dev config and README, no backend,
unknowns 1 — `@vitejs/plugin-basic-ssl`, documented, gates 2 — human real-device
verification on two phones, coupling 1 — reads invariant 4 and must leave Vitest's shared
`vite.config.ts` untouched) → **M**; split check pass: 8 plan steps, one external gate,
≤ 6 end-state facts.

**Assumed starting state** = **Baseline**. Verify:
- `grep -n "API_BASE_URL = 'http://localhost:8000'" frontend/api/baseAPI.ts` hits line 1.
- `grep -n "'/api': 'http://localhost:3000'" vite.config.ts` hits; `grep -nE '^\s+host:' vite.config.ts` misses.
- `grep -c basic-ssl package.json` prints `0`.
- `plans/mobile/mobile-reachability.md` exists with `finished: false`.

**Expected end state** (repo-checkable):
- The frontend uses a same-origin `/api` base (env-overridable); no composed
  `'http://localhost:8000/` URL literal remains in `frontend/`.
- The Vite `/api` proxy forwards to `:8000` with the prefix stripped, for dev and preview.
- An opt-in `npm run dev:lan` binds to the LAN with HTTPS; plain `npm run dev` is unchanged.
- `README.md` has a "Mobile dev (LAN + HTTPS)" section.
- The plan's Status records passing per-device results on iOS Safari and Android Chrome,
  and `finished: true`.
- All suites green; Standing invariants 1–9 untouched (no backend or database change).

**Test-suite deltas.** API-client URL expectations (19 across four `frontend/api/__tests__`
files) move to the new base; TDD tests for the base resolver. No backend test change.

**Open risks / decisions.** (a) The plan's review closed at "requires minor changes before
proceeding"; resolve those at the planning step with `/plan-reviewer` rather than
re-planning. (b) Plan Step 0's branch to-do is already satisfied (#14 merged); only the
owner's sandbox-block check remains. (c) Plan Step 6 edits the pre-adoption roadmap by line
number; it is superseded by the fold-back, which closes
Phase 2.5 in `ROADMAP.md` (Current-state row 4, phase status, Phase 3 `active`).

**Session.** Per-feature session contract on branch `feature/mobile`; plan at
`plans/mobile/mobile-reachability.md`.

---

## Dependencies & couplings (remaining work)

```
Phase 2.5:  ★ F1 ──► [human gate: real-phone checklist on iOS Safari + Android Chrome]
Phase 3:    (decomposed via /new-feature when Phase 2.5 closes)
```

- **Hard chains:** none between features yet; Phase 3's features will follow F1.
- **Soft preferences:** none.
- **Couplings to honor:** F1's relative `/api` base is the contract Phase 4's reverse proxy
  must keep (see Deferred follow-ups, Phase 4 inputs). F1 must not widen the CORS allowlist
  beyond `localhost`; same-origin proxying makes that unnecessary.

---

## History policy

This file is **forward-looking**. Once a feature's PR is verified merged and the Baseline
and invariants absorb its contract, its row and section are deleted. History survives here
only where it stops a future session from re-treading settled design space: Standing
invariants, kept contracts, deferred follow-ups and (only if the project ever had to
renumber) an ID map. Everything else, including how ★FOCUS moved and which reconcile
did what, is git's job.
