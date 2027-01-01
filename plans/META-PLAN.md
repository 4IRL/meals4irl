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
| Port caveats | `npm run e2e` needs ports 8000 and 5173 free (its servers use `reuseExistingServer: false`; stop `npm run dev`/`dev:all` first) |

---

## Where the work stands

**★FOCUS: `F35` — Per-user meals in the planner (split slot)** (owner, 2027-01-01: shift the focus
to assigning and showing separate meals). It depends on nothing open.

**Next: `F16` — Household deployment at `meals.milarachi.app`** (owner, 2026-12-27: the app is
essentially at MVP, and the household can use it once it is deployed with its database on the home
server). Everything it needs from this repo has shipped (F54, #86: the container, the compose file
and a rehearsed database move). It now waits only on `homelab`, so F35 does not delay it, and F35's
fold-back re-evaluates the focus. See *Shortest path to go-live* below.

Nothing else gates F16 and it gates only F17 and F42: go-live deploys whatever `main` holds that
day. The rest, by order, is the Backlog summary, and its shape is the diagram under *Dependencies &
couplings*. Phase 4's kiosk mode and PWA work, and the rest of Phases 5–6, get F-IDs through
`/new-feature` when they come up.

**Shipped work is recorded by git**, not tabulated here (`gh pr list --state merged`,
`git log --oneline main`). What each merge left behind that still matters lives in the
Baseline, the Standing invariants and, only where a remaining feature targets it, the
Completed-feature contracts below.

### Shortest path to go-live

One feature here, 2 points, after the `homelab` work:

1. **F16** (M): go-live on `milarachi-factory`: the first deploy, the real database move,
   and the phone checks, on F54's package. Needs `homelab#F4` (HTTPS) and `homelab#F17` (a nightly
   backup of this app with a rehearsed restore). What each must deliver is F16's table *What
   `homelab` must have ready*.

**What really blocks F16:** those two, and nothing in this repo. **Deferred, by the same
owner decision:** every other row. F17 (deploy-on-merge) comes right after go-live, which uses the
documented manual deploy; F42 (public access behind a login) is not needed while the app is
tailnet-only; the recipe-source, recipe-editing, grocery and planner features improve an app that is
already usable. A deferred feature that rebuilds a table (F22, F48) runs against the server's
database once F16 has shipped, so it costs one more backed-up manual step, not a redesign.

- **Do not** re-open a shipped feature's scope. Follow-up polish enters through
  `/new-feature` as a new F-ID; the shipped behavior is a Standing invariant.
- **Do not** start a superseded or gated feature; its row says why.

---

## Backlog summary (remaining work only)

| Order | Feature | Effort | Depends on | Phase |
|---|---|---|---|---|
| ★ 1 | **F35** — Per-user meals in the planner (split slot) **[FOCUS]** | M | — | 6 |
| 2 | **F16** — Household deployment at `meals.milarachi.app` (go-live) | M | homelab#F4 (HTTPS on milarachi-factory), homelab#F17 (nightly off-site backup of this app, restore rehearsed) | 4 |
| 3 | **F17** — Deploy-on-merge (CI + poller deploy script) | M | F16, homelab#F6 (the deploy poller) | 4 |
| 4 | **F25** — Ingest source: pasted text (LLM parser) | M | cond: an Anthropic API key available to the backend from the environment, never the repo | 5 |
| 5 | **F53** — Prep-word extraction in the recipe parser | M | — | 5 |
| 6 | **F51** — Strip tracking params from recipe source URLs | S | — | 5 |
| 7 | **F55** — Grocery list follows the plan: generate takes off what is no longer needed | M | — | 3 |
| 8 | **F37** — Substitute swap UI (manage in the modal, swap in the open recipe) | M | — | 3 |
| 9 | **F39** — Recipe instruction editor (saved recipes) | M | — | 3 |
| 10 | **F41** — Grocery substitute suggestions on generate | M | soft: F37 | 3 |
| 11 | **F15** — Per-day planner notes in the Days column | M | — | 6 |
| 12 | **F42** — Login: Cloudflare Access sign-in + public access through a tunnel | M | F16; cond: a stronghold hosting decision moves meals to the public tier, and a Cloudflare Tunnel runs on milarachi-factory | 4 |
| 13 | **F21** — Planner outside-click via React refs | S | — | 6 |
| 14 | **F22** — Permanent founding user | M | — | 6 |
| 15 | **F52** — Pluralize unit words in display | S | — | 6 |
| 16 | **F26** — Ingest source: recipe website URLs | M | soft: F25 | 5 |
| 17 | **F27** — Ingest source: cooking videos | L | soft: F25 | 5 |
| 18 | **F28** — Ingest source: photos / screenshots | M | soft: F25 | 5 |
| 19 | **F48** — Optional Recipe columns for F23's draft-only fields | M | — | 5 |

**Effort tally (remaining).** 36 pts (S=1 / M=2 / L=3 / XL=5). Each Effort is derived from the
feature's **Sizing** line (score → effort per
/home/rmila/Code/_STRONGHOLD/example/ROADMAP-META-PLAN-PROMPT.md §4.1; a range's Effort is its
bolded band); an unscored line's Effort is its intake estimate. Re-score at the planning step, not
on every reconcile.

**Shipped (Phase 3):** 4 pts since 2026-12-30, last F38.

---

## Feature list (intake record)

**Next F-ID:** `F56`

Each line keeps the owner's request as it was raised; the decisions taken at intake and
any later amendments live in the feature's own section.

**Superseded, never built:** F2–F5 (the per-week grocery chain, added 2026-10-10) were superseded
on 2026-10-13 by the owner's grocery v3 redesign and are replaced by F11–F14 (F2 → F11, F3 → F12,
F4 → F13, F5 → F14). F6 (catalog reshape I, added 2026-10-13) was split on 2026-10-15 into F18, F19
and F20. F9 (recipe abbreviation + meal-plan leftovers, added 2026-10-13) was split on 2026-10-21
into F29 (schema) and F30 (UI) after scoring 7/14 → L with Data 2 (§4.2). F49 (recipe-panel unit
toggle, added 2026-12-14) shipped inside F24 (#81, its plan's DD-14). These IDs are retired, never
reused.

- [ ] **F15** (added 2026-10-13): capture free-text notes about each day that will help inform what recipes to select for the mealplan. For example, if a user adds a note 'Kids have soccer this evening' then they may select a less involved recipe for that day's dinner. notes should be displayed within the corresponding 'Days' column cell.
- [ ] **F16** (added 2026-10-14): Household deployment at meals.milarachi.app. Run meals4irl on the household Pi 5, following the hosting decision `_STRONGHOLD/decisions/2026-10-11-milarachi-app-hosting.md`: Caddy serves the built frontend and proxies /api to uvicorn on loopback, stripping the prefix (F1's contract, with no VITE_API_BASE_URL needed); uvicorn runs in a Docker container; M4I.db moves to the Pi using an online backup, with a verified restore; Caddy gets a Let's Encrypt certificate via Cloudflare DNS-01, and the name is reachable over Tailscale; the hostname m4i gives a plain-http m4i.local fallback; retires F1's self-signed certificate for phone use. Exit check: camera scanning on iOS Safari and Android Chrome via https://meals.milarachi.app, both on the LAN and over cellular.
- [ ] **F17** (added 2026-10-14): Deploy-on-merge for meals4irl, split from F16: a GitHub Actions test job, and the per-app deploy script the `homelab` poller runs (pre-deploy online backup, migrations, `/api/healthz` check, roll back to the previous image), per the rollout record §3.
- [ ] **F21** (added 2026-10-19): DOM-ID-based outside-click detection.
- [ ] **F22** (added 2026-10-19): empty-state UI for users.
- [ ] **F25** (added 2026-10-19): Recipe ingestion source: pasted text (split from F23's intake), an LLM-backed parser replacing the deterministic `/recipe/draft` stub.
- [ ] **F26** (added 2026-10-19): Recipe ingestion source: recipe website URLs (split from F23's intake).
- [ ] **F27** (added 2026-10-19): Recipe ingestion source: cooking videos such as YouTube, Instagram Reels and TikTok (split from F23's intake).
- [ ] **F28** (added 2026-10-19): Recipe ingestion source: photos and screenshots of recipe cards, cookbook pages and screens (split from F23's intake).
- [ ] **F35** (added 2026-12-09): Per-user meals in the planner: wire the stub "Separate Meals" button (MealSelectionPanel/SplitMealButton.tsx, which today only opens the create-recipe modal) so a day-meal slot can hold a different recipe per user. A split cell renders one sub-cell per user (name or initial plus recipe, kind color); an unsplit cell keeps today's single shared view. Toggling back to shared asks which recipe to keep and collapses to one recipe for every user. No schema change expected (MealPlan rows are already per user; invariant 8's broadcast stays the default for shared meals); per-person serving scaling stays out of scope; F30's leftover offer must handle a split dinner (leftovers only for that recipe's users). Phase 6, effort M.
- [ ] **F37** (added 2026-12-10): Substitute swap UI: show, add and remove a recipe line's substitutes inside the recipe create/edit page, per line, not on a separate screen. The picker is a dropdown that excludes the line's own ingredient. GET /recipe/{id} carries each line's substitutes with their qty and unit, so a cook who has the recipe open can swap live based on what is actually in the kitchen; substitutes stay hidden unless the user chooses to see and swap them.
- [ ] **F39** (added 2026-12-10): Recipe instruction editor, split from F38's intake: add, change, reorder and remove a recipe's instruction steps, with their ingredient references, in create and edit.
- [ ] **F41** (added 2026-12-10): Grocery generation uses substitutes.
- [ ] **F42** (added 2026-12-10): Capture the need to add login. Likely we can implement a similar Cloudflare methodology as `chores4irl`, serving only to authorized users.
- [ ] **F48** (added 2026-12-14): Optional Recipe columns for the F23 draft-only fields (recipeYield, times, multiple sources, ingredient/instruction groups, qtyMax/qtyText), chosen from docs/recipe-format.md's candidate-columns section and added through a table-rebuild script; until then F24 folds them into notes.
- [ ] **F51** (added 2026-12-14): Strip tracking query params (YouTube si=, utm_*) from recipe source URLs at ingest, and have review ask the user to confirm the stripped link still reaches the recipe/video; urls4irl has prior art.
- [ ] **F52** (added 2026-12-14): Pluralize unit words for every quantity except 1 on ingest and display (2 cups, 1 cup); stored units stay singular enum values.
- [ ] **F53** (added 2026-12-14): Prep-word extraction in the recipe parser: leading prep words stay in the ingredient name today ('freshly ground pepper', 'chopped fresh parsley'), and comma-part prep and temperatures land in qualifiers ('butterflied', 'pounded to 1/4-inch thickness', '800g water, 90F'), which blocks catalog matches; add a prep vocabulary (including temperatures) that moves them to the line's modifiers (DD-10: kind belongs to the Ingredient, prep to the line).
- [ ] **F55** (added 2026-12-30): The grocery list follows the plan. Clearing a meal or changing a recipe leaves its ingredients on a list already made, even when it is generated again: take off what is no longer needed, and never touch what the user typed or already checked off.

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
| **F15 — Per-day planner notes** | pending | `feature/daily-notes` | — |
| **F16 — Household deployment** | pending | `feature/household-deploy` | — |
| **F17 — Deploy-on-merge** | pending | `feature/deploy-on-merge` | — |
| **F21 — Planner outside-click via refs** | pending | `feature/planner-outside-click` | — |
| **F22 — Permanent founding user** | pending | `feature/founding-user` | — |
| **F25 — Ingest: pasted text** | pending | `feature/ingest-text` | — |
| **F26 — Ingest: website URLs** | pending | `feature/ingest-url` | — |
| **F27 — Ingest: cooking videos** | pending | `feature/ingest-video` | — |
| **F28 — Ingest: photos / screenshots** | pending | `feature/ingest-photo` | — |
| **F35 — Per-user meals (split slot)** | in-review | `claude/project-thread-t3qahw` | [#103](https://github.com/4IRL/meals4irl/pull/103) |
| **F37 — Substitute swap UI** | pending | `feature/substitute-swap-ui` | — |
| **F39 — Recipe instruction editor** | pending | `feature/recipe-instruction-editor` | — |
| **F41 — Grocery substitute suggestions** | pending | `feature/grocery-substitutes` | — |
| **F42 — Login (Cloudflare Access)** | pending | `feature/access-login` | — |
| **F48 — Optional Recipe columns (draft-only fields)** | pending | `feature/recipe-draft-columns` | — |
| **F51 — Strip tracking params from source URLs** | pending | `feature/source-url-cleanup` | — |
| **F52 — Pluralize unit words** | pending | `feature/unit-plurals` | — |
| **F53 — Prep-word extraction** | pending | `feature/prep-word-extraction` | — |
| **F55 — Grocery list follows the plan** | pending | `feature/grocery-follows-plan` | — |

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

## Baseline: the codebase as it exists today (`main` at #91 / `e668bfa`)

> The literal current state and the **Assumed starting state for every remaining
> feature** unless a feature section says otherwise. Rewritten (not appended to) at every
> fold-back and `/new-feature` reconcile, by verifying against `main`. Describe what *is*,
> never what changed. It never points into Completed-feature contracts, which fold-backs
> delete; a contract may point here. Conventions that `CLAUDE.md` already states (stack, layout, model
> pattern, route naming, unit columns, `ea` shown as `x`, FK → 409, the migration order and
> backups) are not repeated here; this section records only what a remaining feature checks
> or builds on.

**Stack.** As in `CLAUDE.md`: FastAPI + SQLModel + SQLite (`backend/M4I.db`, real household
data, no Alembic), Vite 6 + React 19 + TypeScript, MUI + Tailwind v4, `lucide-react`, pytest,
Vitest (jsdom) and Playwright 1.61.1 (`@playwright/test`, pinned exactly).

**Domain model** (`backend/models/`). `Recipe` (nullable `abbreviation`: stripped, blank →
null, not unique; `UNIQUE(title)`) ↔ `Ingredient` through `RecipeIngredientLink` (API name
`recipeIngredients`); `RecipeInstruction.content` is `text`/`ref` segments (`ref` by `ri_id`,
or `ingredient_index` on create); `RecipeKind`; `MealPlan` (`user_id` optional on create:
absent broadcasts to every user; `leftover` bool NOT NULL with no DDL DEFAULT, so every writer
sets it); `User` (only `id` and a unique `name`); `DailyNote` (table only, no router or
frontend; nullable `day`/`notes`, no unique `day`; the live table is empty); `Product`
(nullable unique barcode, `brand`, `containerSize`/`containerUnit`, nullable `ingredient_id`,
nullable `store_id`, nullable finite `storeOrder` meaningful only within its store, null =
top); `Store` (`name` unique and non-blank, `color` required `#rrggbb`); `Room`
(hierarchical); `PantryItem` (stock of a Product, invariant 11: `product_id`, nullable
`room_id`, `qty` in containers, `expiryDate`, `lastStocked`, soft-delete `listed`; responses
embed the Product); `GroceryListItem` (the one standing grocery list: exactly one of `product_id`/`ingredient_id`,
each unique and `ON DELETE CASCADE`; `qty` > 0, containers on a product line, an amount in the
required `IngredientLineUnit` on an ingredient line, both enforced by CHECKs; `checked`;
server-managed `source` `generated` | `manual`); `PantryRestock` (one record per checked-off
line that restocked, kept for its Undo; cascades with its line or pantry row);
`RecipeIngredientSubstitute` (F8: one recipe line's stand-in ingredient, one direction;
composite PK `recipe_ingredient_id` + `substitute_id`, both `ON DELETE CASCADE`; its own
nullable `qty`/free-text `unit`; no CHECK, so only the router rejects a self-substitute).
Grocery generation and the frontend do not read substitutes. `services/unit_conversion.py`'s
`convert_quantity` bridges mass ↔ volume through a per-volume density and mass ↔ `ea` through
a per-`ea` density, and raises `ValueError` (a 400 from `GET /ingredient/{id}/convert`) for
count ↔ volume. `models/_validators.reject_non_finite` is the shared NaN/Infinity validator.

**Interfaces.** Besides the CRUD routes: `GET /product/by_barcode/{barcode}`,
`POST /product/{id}/barcode` (moves a barcode onto the Product, clearing it on any other
owner), `GET /ingredient/{id}/convert`, `POST /recipe/draft` (`{rawText}` → the F23 draft,
read-only, through the extractor seam),
`GET /recipe/{id}/canonical`, `GET /healthz` (503 when a dependency is unhealthy). Recipe
POST/PUT 409s name the cause (orphan FK, duplicate title or other); `PUT /recipe/{id}` returns
422 for an explicit null `title` or `recipe_kind_id` (null `abbreviation` clears it) and saves
ingredient lines only when it carries both line lists; `PUT /meal_plan/{id}` returns 422 for an
explicit null `leftover`.
Substitutes: `GET /recipe/{recipe_id}/ingredient-line/{line_id}/substitutes/` and
`POST|DELETE /recipe/{recipe_id}/ingredient-line/{line_id}/substitute/{substitute_id}` (POST
takes an optional `{qty, unit}`; no PUT): 404 for an unknown recipe or a line not in it, 422
for the line's own ingredient, 409 for a duplicate or unknown substitute. `POST /recipe` also
takes `substitutes` per `recipeIngredients` entry, saved atomically. `GET /recipe/{id}` does not
carry substitutes. `DELETE /ingredient/{id}` is a 409 while a recipe line uses it as its main
ingredient (invariant 15; the detail names the recipes) or a Product references it.
`DELETE /store/{id}` is a 409 while Products reference it. The grocery list has
`GET /grocery_items/` (unchecked only unless `include_checked=true`), `POST /grocery_item` (an
upsert: an existing line is unchecked and takes the posted `qty`/`unit`, never summed, as
`manual`) and `PUT|DELETE /grocery_item/{id}`, with no single-item GET. A PUT that sets `qty`
or `unit` makes the line `manual`; a PUT whose `checked` actually changes restocks the pantry
(false→true, with request-only `restock_product_id` + `restockQty` on an ingredient line) or
reverses that restock (true→false). A `unit` on a product line is a 422; a UNIQUE race is a 409
whose detail says to retry. `POST /grocery_items/generate?start_date=YYYY-MM-DD` writes the
week's shortfall (needs − listed pantry stock − unchecked lines) as `generated` lines, never
touching an unchecked `manual` line, and returns `{lines, manualConflicts, unresolved,
sufficient, reset}`. CORS allows only the four
`localhost` origins (invariant 10).

**Key modules / UI.**
- App shell: one dark theme whatever the device prefers. `frontend/index.css`'s element rules sit
  in `@layer base`, so utility classes win; a button with no `bg-*` class is near-black. The
  shell is `h-dvh`; below Tailwind's `lg` (1024 px) the navigation bar is at the bottom and the
  planner and Groceries tabs scroll as a whole, from there up only their lists do. Buttons are at
  least 48×48 px (`min-h-12 min-w-12`), and names in list rows wrap instead of truncating.
- `frontend/components/shared/SwipeableRow.tsx`: a list row whose edit and remove actions sit
  behind a swipe on a touch device (`hooks/useIsTouchDevice.ts`, `(pointer: coarse)`) and in a
  "⋮" menu (`RowActionsMenu.tsx`) with a mouse; buttons shown on focus cover the keyboard. The
  iPhone style reveals buttons to tap; in the Android style the swipe itself acts, so a `remove`
  action must ask first. The style is picked in Utilities (`SwipeStyleSetting.tsx`) and saved per
  device in `localStorage` (`m4i.swipeStyle`, `hooks/useSwipeStyle.ts`).
- `frontend/components/M4I.tsx`: tab shell (Meals, Pantry, Groceries, Utils). It owns the
  planner's selected week (`hooks/usePlannerWeek.ts`; math and labels in `lib/weeks.ts`) and
  passes it as `week`, so every planner feature reads `week.start`, never "today's Sunday".
  `useIdleReset.ts` returns to the current week after 5 idle minutes, skipping the reset while
  an `[aria-modal="true"]` dialog is open. A successful generate switches to Groceries.
- `frontend/components/Groceries/` (`_Groceries.tsx`, `GroceryAddForm.tsx`, `GroceryQtyForm.tsx`,
  `RestockDialog.tsx`; pure helpers in `lib/groceries.ts`): the standing list. Ingredient-only
  and store-less lines sit on top; store lines sort by `storeOrder`, then store, product name
  and id; store filter chips. A product line's check-off is one `PUT` `{checked: true}`, which restocks its
  Product; a 15 s Undo (`UNDO_WINDOW_MS`) sends `{checked: false}`, which reverses it. An
  ingredient line opens `RestockDialog` (containers bought, a Product picker with linked Products
  first, "New product" or "Check off only"). **Delete** hides the line at once and offers the same
  Undo; the `DELETE` (`keepalive`) is sent only when the window closes, a check-off, another delete
  or a manual add ends it, or the tab or page is left, so its Undo sends nothing. A failed `DELETE`
  brings the line back. **Qty edit** is inline and PUTs `{qty}` only, which makes the line `manual`.
  Neither restocks, reverses or touches the pantry; a deleted `generated` line the plan still needs
  comes back at the next generate (accepted). Every row action is locked while a write is in
  flight (`pendingWrites`, a count). Reorder is same-store up/down buttons. Manual add searches
  Products and Ingredients. Generate notices (`manualConflicts`, `reset`, `unresolved`) stay until
  dismissed.
- `backend/services/grocery_generation.py`: the pure generation engine (no Session, no
  queries: `collate_needs`, `shortfall`, `availability_from`, `rank_products`,
  `plan_generation`); the generate route loads the rows, applies the writes and commits.
- `frontend/components/MealPlanner/`: planner grid, recipe panel, recipe import and edit modal;
  logic in `_MealPlannerFunctions/`. The recipe panel's `RecipePanel/InstructionsListItem.tsx` keys
  every segment by its index (`text-${index}`, `missing-${ri_id}-${index}`,
  `ref-${ri_id}-${index}`), so a step may ref one line twice. A step reads as plain text with each
  ingredient's name. `RecipePanel/useRecipeUnits.ts` holds the unit each ingredient is shown in: a
  pick on any amount covers that ingredient's lines and every step ref, always converted from the
  stored amount and shown to two decimals; an amount that cannot convert keeps its own unit;
  nothing is saved, and the canonical view keeps stored units. Previous/Next week arrows and "This
  week"; the grid shows seven rows of one height, with recipe titles cut to two or three lines, and
  its day cells show a weekday (short on a phone) and an `M/D` line, and the Days cell's `onClick`
  is unwired (`// onClick={}`). The meal-plan fetch follows `week.start` with a ticket guard
  (`fetchSeqRef`); a week change closes the selection and recipe panels and clears the leftover and
  generate errors. `MealPlanCell` labels a leftover row "<abbreviation> LO" (the title when there
  is none). `_MealPlanGrid.tsx`'s `getMealPlan` shows only a slot's first row, so there are no
  per-user cells. A pick replaces what the slot holds and "Clear Assigned Meal" empties it, with a
  15 s Undo line above the grid; `mealplan` has no unique constraint, so a slot stacked earlier, or
  by two devices at once, can still hold several rows for one user. `EditRecipeModal` edits a saved
  recipe's title, kind, abbreviation and ingredient lines in one `PUT /recipe/{id}`; it has no
  instruction editing. **Recipe import** (`ImportRecipe/_ImportRecipe.tsx`,
  rules in the pure `lib/recipeDraft.ts`): a full-screen paste → review → save dialog, opened by
  "Add New Recipe" in the meal selection panel (and by "Separate Meals", `SplitMealButton.tsx`, a
  stub until F35). It is the only way to create a recipe. Its review edits lines and step text,
  amounts and links, and can remove both, but cannot add or reorder them. **Leftover offer:** after
  a Dinner saves, `findLeftoverOffer` targets Lunch two days later for the dinner's users
  (`[user_id]`, or everyone for a broadcast), skipping users whose lunch is filled;
  `LeftoverOfferDialog` (on `ConfirmDialog`) offers one checkbox per user, and confirm POSTs a
  `leftover: true` Lunch each. The no-duplicate rule is client-side only. Outside-click detection
  uses `getElementById('recipePanelHeader')` (no element has that id); the meal-selection panel's
  `useOutsideClick` callback only logs.
- `frontend/components/shared/ConfirmDialog.tsx`: the app's one confirmation dialog
  (`role="alertdialog"`, `aria-modal`, z-50 above every modal, a `loading` state); it backs the
  leftover offer and the archive confirms (invariant 14).
- `frontend/components/Pantry/`: the pantry list, cards below `xl` (1280 px) and a table from there
  up (`TABLE_COLUMNS`). Each row starts with a cart button ("Add to Grocery List"; its cell stays
  empty while the Product has an unchecked line, and on archived rows); Edit and Archive are in
  `SwipeableRow`, while Restore and "Attach barcode" (on a barcode-less Product) are visible
  buttons; search, room filter with a "No room (N)" option. `ScanModal/`
  scans or picks a Product, or creates one (`ProductCreateForm.tsx`: optional store,
  ingredient existing / new / none); its "In Pantry" view offers "Edit product"
  (`ProductEditForm.tsx`). The row's Edit (`EditPantryItemModal`) edits qty, room, dates and
  the Product's store and ingredient (`ProductEditFields.tsx`, `lib/productSave.ts`).
  `AttachBarcodeModal.tsx` attaches a scanned code or moves it from its owner.
- `frontend/components/Utils/`: users and recipe kinds (`_Utils.tsx`, rows in `NamedRowList.tsx`
  with inline edit and delete confirm; the last user left cannot be deleted), `RoomManager`,
  `StoreManager` (color swatches, native color input, inline edit and delete confirm; a new store
  defaults to a color no store uses, `lib/storeColors.ts`, and a picked duplicate shows a hint
  naming the store but can be saved). Every row's Edit and Delete are in `SwipeableRow`.
- `backend/services/recipe_draft.py`: the recipe draft format (spec `docs/recipe-format.md`) and
  its deterministic parser behind `POST /recipe/draft`: the camelCase draft models
  (`RecipeDraftRequest.rawText`, 50k cap; `RecipeDraftResponse` with sources, grouped ingredient
  lines with ranges and an `alt` measure, `text`/`ref` steps by `ingredientIndex`, and 11 warning
  codes), `parse_recipe_draft(raw_text, catalog=None)` (pure) and `load_catalog(session)` (a
  read-only `Ingredient` select the route passes in for catalog identification). The schema is
  pinned by `backend/tests/snapshots/recipe_draft_schema.json`; the TS mirror is
  `frontend/types/RecipeDraftTypes.ts`. `services/canonical_recipe.py` renders canonical text that
  the parser reads back (round-trip tests, owner-recipe fixtures). `draft_from_lines` applies the
  same line grammar, catalog identification and ref recovery to lines a source already split.
- `backend/services/ingest/`: the extractor seam. `extract_draft(kind, content, catalog)` picks the
  adapter registered in `ADAPTERS` by source kind; `text` (the parser above) is the only one.
- `docker/`: the deployment package (F54's contract below).
- `vite.config.ts` (also Vitest's config, no `test.include`): the `/api` proxy (invariant
  10); mode `lan` (`npm run dev:lan`) adds the LAN bind, `@vitejs/plugin-basic-ssl` and a
  startup warning, pinned by `frontend/__tests__/viteConfig.test.ts`. `npm run dev:all`
  runs uvicorn beside Vite.
- Playwright visual harness (`npm run e2e`): root `playwright.config.ts` and `e2e/` (specs,
  `e2e/support/`: `layout.ts`, `surfaces.ts`, `app.ts`, `known-defects.ts`, `start-backend.sh`), type-checked
  through `shared/tsconfig.e2e.json` and linted; Vitest does not collect it. Projects `setup`,
  `iphone-webkit`, `android-chromium` and `kiosk-chromium`; the backend runs on a throwaway
  seeded database under the gitignored `tmp/e2e/` through `M4I_DB_PATH`, and captures land in
  the gitignored `e2e-results/`, cleared at the start of every run.
- `backend/scripts/`: `migrate_unit_strings.py` (value-normalizing template, shared
  `assert_recent_backup` gate) and the rebuild scripts `rebuild_product_table.py` (template),
  `rebuild_pantryitem_table.py` and `rebuild_recipe_mealplan_tables.py`; all idempotent and no-ops
  on the live DB. `clean_stacked_meal_slots.py` lists stacked planner slots and deletes the older rows
  only with `--delete`. `create_sample_database.py` seeds a new database and refuses an existing one.
  `copy_database.py` makes a verified online-backup copy (the database move and the
  `.bak`). All act on `M4I_DB_PATH` when it is set, else on `M4I.db` in the current directory.
  `app.py`'s `instantiate_db_users` seeds Emily and Rehan.

**Tests & CI.** Backend 1155 passed / 5 skipped (the deferred DailyNote contracts in
`backend/tests/test_deferred_features.py`); frontend 65 files / 1139 tests; typecheck and
lint at zero; `npm run e2e` green (169 tests, no known defects; last run with
`iphone-webkit` in Chromium, see Deferred follow-ups). The Project facts `Verification`
row does not run `npm run e2e`; UI features run it. `docker/smoke-test.sh` rehearses a deploy on
throwaway data, by hand. No CI workflow and no `.github/`; `main` is protected and changes land by
PR.

**Deployment.** Not deployed yet. The package is ready (`docker/`, README "Deployment"; F54's
contract below), and the app still runs only in development: uvicorn on `localhost:8000`, Vite on
`localhost:5173` (`dev:lan` scanning verified on iOS Safari and Android Chrome). No login.
The backend reads three environment variables: `SQL_ECHO`, `M4I_DB_PATH`
(`database.resolve_sqlite_path`: unset or blank means `backend/M4I.db` beside `database.py`;
otherwise a literal path) and `M4I_REQUIRE_DB` (set by the container image: refuse to start on a
missing or empty database). The Vite dev server's root is the repo root, so it serves
`M4I.db`, its backups and the source to anyone who can reach it (every LAN device under `dev:lan`); the
owner accepted this until F16 removes `dev:lan`. Household hosting is decided outside this
repo (`_STRONGHOLD/decisions/2026-10-11-milarachi-app-hosting.md`,
`2026-10-13-household-hosting-rollout.md`); `milarachi-factory` and its Caddy, Tailscale and
deploy poller come from `homelab`.

### Standing invariants (must not regress)

1. **Never delete or reseed `backend/M4I.db`**; it holds real household data
   (pre-F-ID, 2026-08-27).
2. **Schema changes are additive** (new tables, which `create_all` creates; it never
   alters an existing table) **or go through an idempotent, reviewed table-rebuild
   script** in `backend/scripts/` that refuses to change the database without a fresh
   `M4I.db.bak` and runs before the backend starts (rebuild template
   `rebuild_product_table.py`), plus idempotent value-normalizing data migrations
   wherever validation tightens (template `migrate_unit_strings.py`); a rebuild may
   conform existing data to the new schema (drop stray indexes, triggers or columns;
   merge or drop conflicting rows) and prints what it changed instead of aborting
   (pre-F-ID, #11; relaxed by F18; data policy by F29).
3. **Back up before any migration or schema-changing pull**: SQLite online backup to
   `backend/M4I.db.bak` with `backend/.venv/bin/python`'s `sqlite3.Connection.backup()`
   (no `sqlite3` CLI; procedure in README "Backups"); migration scripts refuse to run
   without a fresh backup (pre-F-ID, #11).
4. Quality gates stay at zero on `main`: pytest (no skips), Vitest,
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
11. **A pantry row is stock of a Product.** `pantryitem.product_id` is required, and size,
    unit, brand and ingredient come only from the Product: no feature reintroduces them on
    the pantry row (F12's stock math, F13's display and F14's restock included) (F7, #32).
12. **Rebuilds of `product`, `ingredient`, `recipeingredientlink`, `grocerylistitem` or
    `pantryitem` turn foreign keys off before `BEGIN`**, as the rebuild template does, and
    create the new table, copy, drop the old one and rename the new one (renaming the old
    table first would rewrite its children's FKs). With FKs on, the rebuild's `DROP TABLE`
    cascades (`ON DELETE CASCADE`) and silently deletes rows: `grocerylistitem` lines for
    `product` or `ingredient` (F11, #39), `recipeingredientsubstitute` rows for `ingredient`
    or `recipeingredientlink` (F8, #60), and `pantryrestock` records, losing their Undo, for
    `grocerylistitem` or `pantryitem` (F14, #68).
13. **Container units stay convertible, and `ea` is shown as `x`.** No packaging unit
    returns to `ContainerUnit`; `ea` converts only to mass, through a per-`ea` density, and
    an unbridgeable pair raises `ValueError`; the frontend never displays the text `ea` (it
    goes through `unitLabel`/`formatQtyUnit`), and `x` is never stored in an enum-typed
    unit column (legacy `RecipeIngredientLink.unit` `x` rows stay as they are) (F31, #46).
14. **Confirmations are in-app.** Every confirmation goes through the shared
    `frontend/components/shared/ConfirmDialog.tsx`, never the browser's `window.confirm` or
    `alert` (owner decision at the F30 merge gate, 2026-12-09; F30, #58).
15. **Deleting an ingredient never removes recipe lines.** `DELETE /ingredient/{id}` refuses
    with a 409 while any recipe line uses it as the main ingredient; only substitute rows and
    grocery lines cascade (F40, #66).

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

**F12 — Grocery generation engine** (#49). Targeted by F55 (lets it lower and delete `generated`
lines), F41 (adds substitute suggestions to the result) and the recipe-sufficiency views (Deferred
follow-ups; they reuse the shortfall function). The contract: `POST
/grocery_items/generate?start_date=YYYY-MM-DD` (required; a 7-day half-open window from
`start_date`, Sunday not enforced; 422 when missing or malformed; a UNIQUE race with a concurrent
write is a 409 with the retry hint) returns `GroceryGenerateResult {lines, manualConflicts,
unresolved, sufficient, reset}`. Generation is a diff: shortfall = the week's needs − listed pantry
stock − unchecked list lines, with a shared (broadcast) meal counted once and `leftover` meals and
"to taste" (null `qty`) links skipped. It never modifies an unchecked `manual` line, which it
reports in `manualConflicts` (`qty`, `neededQty`, `unit`) instead, and apart from the reset below it
never lowers or deletes a line. A checked line with a positive shortfall is unchecked and reset to
the shortfall as `generated`, and is listed in both `reset` (ids) and `lines` (every line written);
a checked line with no shortfall stays as it is. Product targets: the first Product, ranked by its
latest `PantryItem.lastStocked` (listed or archived rows) then `id` desc with never-stocked Products
after, that a need converts to; it gets whole containers, at least 1 while a shortfall remains.
Without one, an ingredient line takes the shortfall in the existing unchecked line's unit, else in
the base unit g / mL / `ea`, rounded up (`ea` to a whole count, mass and volume to 2 decimals);
differences are rounded to 4 decimals so conversion drift adds nothing. A need or stock amount that
cannot convert goes to `unresolved` (one entry per distinct `(ingredient_id, recipe_id, qty, unit,
reason)`), never silently dropped or stored as free text. `sufficient` is true only with no lines,
conflicts or unresolved entries. The pure, reusable functions live in
`services/grocery_generation.py` (`shortfall`, `availability_from`, `plan_generation`). **Bought
lines** (F14, #68): a checked-off line that restocked counts through the pantry it stocked. A bought
ingredient line still counts nowhere, so regenerating resets it while the plan needs it, when it was
checked off with "Check off only" or stocked with a Product not linked to its ingredient or whose
container unit does not convert (Deferred follow-ups).

**F13 — Groceries tab** (#56; delete and qty edit added by F34, #82). Targeted by F55 and F41 (each
adds a notice to the generate result). The contract: the tab's check-off is one `PUT /grocery_item/{id}`
`{checked: true}`, sent at once with no confirmation; its Undo, offered for 15 s, is `PUT
/grocery_item/{id}` `{checked: false}`. Both go through `groceryAPI.updateGroceryItem` in
`frontend/components/Groceries/_Groceries.tsx`, which reloads the list (unchecked lines
only) afterwards and locks every row action while one is in flight. The check-off restocks
the pantry and its Undo reverses the restock (the F14 contract). The pantry row's "Add to
Grocery List" and the tab's manual add both `POST /grocery_item` (a re-add of a checked line
unchecks it and means buy again, never a restock reversal), and the generate action shows
the F12 result until dismissed.

**F14 — Restock on check-off** (#68). Targeted by F16 (its first start creates `pantryrestock` if
the moved database lacks it). The contract: `PUT /grocery_item/{id}` takes request-only
`restock_product_id` + `restockQty` (both or neither, only with `checked: true`, never stored; 422
on a product line; an unknown Product is a 409). A false→true change claims the line with a
conditional `UPDATE … WHERE checked=0`, so only the winner of a two-device race restocks, and in
the same commit restocks: a product line its own
`qty` containers, an ingredient line the sent Product and qty, or nothing ("Check off only").
Restock adds to the Product's latest `(lastStocked, id)` pantry row in its room (a listed row
gains the qty; an archived row is restored with exactly the bought qty), or creates a listed
row with no room, and sets `lastStocked` to today; a `pantryrestock` row records the change. A
true→false change reverses exactly that record (a created row is archived, never deleted) and
drops it; with no record it does nothing. Only a PUT whose `checked` actually changes touches
the pantry: a `qty`-only PUT, a manual re-add (`POST`), generation's reset and `DELETE
/grocery_item/{id}` (which cascades the record and leaves the stock) never restock or reverse.
The backend does not check that a restock Product is linked to the line's ingredient. In
`_Groceries.tsx`, `handleCheckOff(line, restock?)` returns `string | null`, the Undo state
carries `restocked`, and `RestockDialog.tsx` has its own `dialogPending` beside the row lock;
`ProductPicker` takes `isPreferred`/`disabled` and `ProductCreateForm` takes
`fixedIngredient`/`includePantryEntry`.

**F23 — Recipe ingest format** (#72). Targeted by F25–F28 (each source adapter returns it). The
authority is `docs/recipe-format.md`; in brief:
`POST /recipe/draft` takes `{rawText}` (at most 50 000 characters) and returns the camelCase
`RecipeDraftResponse`. The models live in `backend/services/recipe_draft.py`, the JSON schema
is pinned by `backend/tests/snapshots/recipe_draft_schema.json`, and the TS mirror is
`frontend/types/RecipeDraftTypes.ts`. `parse_recipe_draft(raw_text, catalog=None)` is pure and
total; the route passes `load_catalog(session)`, which reads the `Ingredient` table read-only.
Catalog identification takes the longest catalog name at the start of the line and turns the
rest into qualifiers; `ingredientId` is set only on a unique exact name + qualifier-set match,
never guessed. Step refs are discriminated `text`/`ref` segments, a ref pointing at a line by
`ingredientIndex`. `draftWarningCodeEnum` has 11 codes: `UNPARSED_INGREDIENT`,
`AMBIGUOUS_UNIT`, `PRE_HEADER_TEXT`, `UNKNOWN_SECTION`, `WARNINGS_TRUNCATED`,
`REF_UNIT_MISMATCH`, `REF_AMOUNT_RESTATED`, `SUSPECT_SIZE_WORD`, `ALT_MEASURE`,
`REF_NAME_PARTIAL`, `UNMATCHED_INGREDIENT`. **Never drop:** content that cannot be normalized
is kept and flagged (spec §4). A source that needs a new field amends the spec, models,
snapshot and TS mirror in its own PR (spec §9, *Changing the contract*). The
save mapping is F24's contract, next.

**F24 — Recipe import: review → save, and the extractor seam** (#81). Targeted by F25–F28 (each adds
a source adapter), F48 (saves the folded fields), F51 (adds a source-link check to the review) and
F39 (step editing). The contract:
- **Seam.** A source is one adapter in `backend/services/ingest/` with `extract(content, catalog)`,
  registered in `ADAPTERS` under its `DraftSource.kind`. It returns the F23 draft, never writes the
  database and flags what it cannot normalize. One that finds lines and steps itself hands them to
  `draft_from_lines`.
- **Extractor decision** (`plans/recipe-draft-review/recipe-draft-review.md`): every source is built
  in-house and runs in the backend process. Text: a Claude adapter that falls back to the parser.
  Web pages: their schema.org JSON-LD, Claude only for pages without it. Photos: Claude vision.
  Video: an adapter that borrows the pipeline of sleeper/recipe-extractor (captions first, then
  yt-dlp and a transcription) with Claude in place of GPT; F27 decides fork or rewrite, and whether
  it needs a sidecar. The RecipeExtractor API was not chosen: no published API, price or terms were
  found, and the site could not be re-checked.
- **Review** (`frontend/lib/recipeDraft.ts`). `openItems` lists what blocks saving: every warning,
  partial step amount, unmatched or unread line, and the `alt` choice. Lines and steps are found by
  key; refs become `ingredient_index` only in `toRecipeCreate`.
- **Save.** Nothing is written before Save, new Ingredients included. A save that got no answer is
  looked up before anything is sent again. A duplicate title must be renamed. The draft-only fields
  fold into `notes` as labelled lines (`foldedNotes`; spec §5–§6).

**F36 — Clear a planned meal, replace on swap** (#88). Targeted by F35 (the same writes, per user),
F21 (the panels they close) and F55 (takes the cleared meal's lines off at the next generate). The contract:
- **Slot writes.** Every pick, clear and Undo goes through `_MealPlannerFunctions/slotWrites.ts`, one
  at a time (`runSlotWrite` in `_MealPlanner.tsx`; "Generate grocery list" is disabled meanwhile). It
  stops when the slot no longer holds the rows shown. `replaceSlot` already takes a `user_id`: that
  pick replaces only that user's rows. `handleMealSelect` keeps `reloadMealPlans` / `isWeekCurrent`
  and its guard after the reload (F33, #69).
- **Never touched** by a pick, a clear or an Undo: the leftover Lunch a Dinner created, and the grocery
  list. A list already made keeps the cleared meal's lines, even after the next generate.
- **Stacked slots can remain:** the cleanup script never deletes from a slot mixing a leftover with a
  fresh meal. The grid shows a slot's oldest row; the script keeps each person's newest.

**F38 — Recipe ingredient-line editor** (#89). Targeted by F37 (substitutes on a line), F39 (steps in
the same save), F41 (reads a line's substitutes) and F48 (new line columns). Reasons and limits:
`plans/recipe-line-editor/recipe-line-editor.md`. The contract:
- **Save.** `PUT /recipe/{id}` takes `recipeIngredients` (the lines wanted) and `recipeIngredientsBase`
  (the lines as shown), both or neither, and writes only the difference, in one transaction that takes
  SQLite's write lock before it reads (`update_recipe`, then `save_lines` and `remove_lines` in
  `services/recipe_lines.py`). A kept line keeps its `id`, substitutes and step refs, and a line
  changed on two devices is a 409 with nothing saved. Anything else this save learns to store needs
  its own "as shown" copy, merged the same way, and a place in `asRead`, or the last device to save
  overwrites the other. A line carries only ingredient, `qty`, `unit` and `modifiers`: a new column
  (F48) must join both line models and `_Values`.
- **Refused, nothing saved** (owner, 2026-12-29): removing a line a step uses (409 naming the step), and
  changing a line's ingredient to one of its own substitutes (422).
- **A save without an answer** may still arrive, so every save has a new `saveId`, and the next one
  names it in `withdraws` and sends `asRead`. A spent id is a 503, which the modal treats as no
  answer. The ids are in memory, so the backend stays one process.
- **For F39.** `PUT` gains an optional `instructions` with its own `instructionsBase`. A ref names a
  stored line by `ri_id`, or a line of the same request by `ingredient_index`, its position in
  `recipeIngredients`. Save the steps between `save_lines` and `remove_lines`: `SavedLines.ids` gives
  each request entry's line id (`None` when another device removed it: refuse the save), and
  `remove_lines` checks the steps as stored by then, so one save can take a ref out of a step and
  remove its line. SQLite reuses ids, so check an `ri_id` against the line's shown values too. The
  modal already holds the steps (`RecipeEdit.shown`), and `CanonicalView`'s key covers them.
- **For F37.** `create_line_substitute` checks the line without the write lock, so a race with a save
  can still leave a line that is its own substitute. Take the lock first and test it with two
  connections.
- **For F41.** A line's ingredient, amount and unit can change at any time and its `id` stays, so read
  lines and substitutes when generating. The unit is free text (a legacy `x` stays until changed). A
  recipe save never touches the plan or the grocery list.
- **Modal.** The rules are pure (`frontend/lib/recipeEdit.ts`, `recipeLineEdit.ts`); the ingredient
  picker and amount fields shared with the import are in `MealPlanner/RecipeLine/`.
  `randomSaves.test.tsx` plays random edits and lost answers; what F37 and F39 add to the save joins it.

**F54 — Deployment package** (#86). Targeted by F16 (deploys it), F17 (automates it), F27 (a possible
sidecar) and F42 (sits in front of it). The contract, with the steps in README "Deployment":
`docker/Dockerfile` has an `api` stage (Python 3.13 slim, user 10001, `M4I_REQUIRE_DB=1`) and a `web`
stage that hands out the built frontend. `docker/compose.yaml` publishes the backend on
`127.0.0.1:18000` with `mem_limit: 1g`, `restart: unless-stopped`, `oom_score_adj: -500` and a
read-only root, bind-mounts `/srv/meals4irl/data` (a missing folder is an error, never created) and
sets `TZ` to `America/New_York`, which dates restocks. `run --rm web` publishes to
`/srv/meals4irl/web/dist` and keeps the previous build in `dist.old`; `M4I_TAG` picks the image. **The
image never starts on a missing or empty database** (`database.ensure_required_database`: the
`ingredient` table has a row); development and `npm run e2e` still seed. `scripts/copy_database.py`
copies by online backup, checks integrity and row counts, and replaces only a `.bak`.
`docker/smoke-test.sh` rehearses all of it on throwaway data and repeats `homelab`'s `app` Caddy
snippet in `docker/Caddyfile.smoke`, so a change to that snippet must be copied here.

**F44 — Playwright visual harness** (#74). Targeted by F42 (must keep it running without
Cloudflare) and, softly, by every later UI feature. The contract: `npm run e2e` (`playwright test`,
`@playwright/test` 1.61.1) runs the root
`playwright.config.ts` with projects `setup` (`e2e/seed.setup.ts`: generates the week of
2025-10-05's grocery list so Groceries has rows), `iphone-webkit` (`devices['iPhone 13']`),
`android-chromium` (`devices['Pixel 7']`) and `kiosk-chromium` (Desktop Chrome at 1920×1080,
`hasTouch`). Its `webServer` starts the backend through `e2e/support/start-backend.sh` on the
throwaway `tmp/e2e/m4i-e2e.db` (seeded by the app's own seeders) through `M4I_DB_PATH`, and
Vite on 5173; ports 8000 and 5173 are strict and never reused (`reuseExistingServer: false`),
so a running dev server fails the run instead of testing against `M4I.db`. Every tab test
fixes the browser clock at 2025-10-08, so the planner opens on the seeded week. Helpers:
`e2e/support/layout.ts` `expectCleanLayout` (the rules of
`plans/visual-harness/visual-harness.md` DD-6: overlapping interactive controls, page and
scroller overflow, off-screen controls; geometric only, never pixel diffs) and
`e2e/support/app.ts` `openApp`/`openTab` (which fail on a pending or failed `/api` call, a page
error or an alert) and `saveScreenshot`. `e2e/support/known-defects.ts` `KNOWN_DEFECTS` lists
each known defect by tab and projects, with `kind: 'layout'` (the layout assertion runs as an
expected failure, `test.fail`) or `'load'` (the tab is skipped as `test.fixme`) and the F-ID
that fixes it in `fixedBy`, validated at load. The list is empty today; a fix
deletes its entry in the same PR. `e2e/surfaces.spec.ts` opens every panel and dialog with long
names and runs `checkSurface` (`e2e/support/surfaces.ts`: the layout check plus 48 px buttons,
text under a button or wider than its box, and controls no scroll can reach); a new screen adds
its case there. `row-layout.spec.ts` and `swipe-rows.spec.ts` cover the Pantry and Utilities rows.
Specs rewrite responses and stub writes (`rewriteJson`, `stubWrite`, `stubCamera`) so the shared
database never changes. Screenshots go to
`e2e-results/screenshots/<project>/<tab>.png` (gitignored, cleared each run), with video and
traces kept on failure. `npm run e2e` is not part of the Project facts `Verification` row: UI
features run it.

## Deferred follow-ups (confirmed, unscheduled, no F-ID yet)

- **"Migration pending" lifespan log** *(optional, from #30's push review)*: log at startup
  when `product` lacks `store_id`, so a skipped rebuild script is visible (for F16/F17). S.
- **Open push-review minors from #36–#74**: every open finding, with its source review
  record, is in [`PUSH-REVIEW-FINDINGS.md`](PUSH-REVIEW-FINDINGS.md) (unticked = open); #72's
  (F23: recipe-draft parser cleanups and extra edge-case tests) are still in
  `plans/recipe-format/reviews/push-review-feature-recipe-format.md`, and #74's (F44, below)
  in `plans/visual-harness/reviews/push-review-feature-visual-harness.md`, until
  `/compact-plans` harvests them.
  Promote what is still wanted through `/new-feature`. Accepted as is (#67): a reverse drag
  still closes the pantry-row modal, and a Product whose ingredient is missing from the list
  shows an empty "+ New ingredient" that blocks Save.
- **Checks on real phones** *(F45 #78, F46 #79, F47 #80, F24 #81, F34 #82, F36 #88, F38 #89)*: `npm
  run e2e` on a machine with WebKit (the cloud runs used Chromium with the iPhone 13 profile); both
  swipe styles on a real iPhone and a real Android phone; a recipe import from paste to save, which
  is also Phase 5's exit check; a grocery quantity edit with the phone keyboard open; a planned meal
  cleared, brought back with Undo, and swapped; and in the recipe editor an amount changed with the
  keyboard open (Save must stay visible), a line moved several places and one added, once also with
  a screen reader. Not confirmed by the owner yet; when they are, tick the open Status items in
  `plans/mobile-layout-fixes/`, `plans/swipe-row-actions/`, `plans/mobile-audit/` and
  `plans/recipe-draft-review/`.
- **Stacked planner slots in the real database** *(F36, #88)*: no run of `clean_stacked_meal_slots` on
  it is recorded. List first, back up, then `--delete` (README); a slot it only lists is cleared or
  picked again in the app. Until then such a slot feeds every recipe it holds to the grocery list.
- **Left over from the line editor** *(F38, #89)*: `DELETE /recipe/{id}` is a 500 for a recipe with one
  ingredient on two lines (no screen calls it); the open recipe does not show a line's prep note;
  and the clean-ups its plan lists under *Possible later clean-up*. S.
- **Two weeks on one grocery list** *(checked at F36's fold-back; on `main` since F12, #49)*: generating
  counts the whole list as available, whatever week a line was made for. When this week's flour is
  still on the list, generating next week, which needs as much again, adds none and says nothing is
  needed. F55 reads the same amounts; decide there whether to fix it with it. S.
- **Left over from the unit toggle** *(F49, shipped in F24 #81)*: the canonical view keeps the stored
  units, and amounts show as decimals (`1.67 tbsp`), not fractions (`5/3 tbsp`). Take up only if the
  household misses them. S.
- **Small defects seen in the F47 audit** *(#80, not layout)*: the meal selection panel shows
  "Last assigned: 1/1/1970" for a recipe never assigned; the Add Kind modal is titled "Add New
  Recipe". S.
- **Visual-harness hardening** *(F44 push review, #74)*: type `KnownDefect.projects` as the
  project-name union (export a `PROJECT_NAMES` tuple from `playwright.config.ts`) so a misspelled
  project fails typecheck; reject an empty `projects` in `known-defects.ts`'s load-time validator;
  a unit check for `knownDefect` (a match, a no-match and the `load` branch); optionally drill
  `e2e/support/start-backend.sh`'s `realpath -m` guard by pointing it at `backend/M4I.db` (F44 left
  it untested on purpose and declined the test-suite delta: the path is a constant under
  `tmp/e2e/`, so it only catches a symlinked `tmp/e2e`); optionally scope `@types/node` to the e2e
  program so app code under `shared/tsconfig.app.json` does not see Node globals (accepted as is in
  F44's DD-1); `e2e/support/layout.ts`'s clip walk follows the DOM tree, not the containing-block
  chain, to be fixed only on a real false positive. S.
- **Duplicate "Sweet Cream Butter" Product #4** *(from F7 data fix 1, owner decision
  2026-10-18)*: it kept its barcode and ingredient #44 "Butter" (a near-duplicate of #4
  "butter") and now has no pantry rows; merge or delete it once a Product edit/merge path
  exists.
- **`containerSize` accepts +Infinity** *(from F18 Step 3 review)*: `Product`
  `containerSize` (`gt=0`) lets `inf` through, and a stored `inf` 500s every product list
  (the pantry column is gone since F7). Reuse `models/_validators.reject_non_finite`. S.
- **Store/storeOrder invariants** *(from #30 type review; F19 #52 closed the blank-name one,
  and F20 #54's edit form resets `storeOrder` on a store change in the UI)*: `color` case is
  not normalized; the API still lets `storeOrder` be set while `store_id` is null; per-FK 409
  messages would need `session.get` pre-checks.
- **Phase 4 decomposition inputs** *(from the pre-adoption roadmap)*: the deployment half
  is F54 (#86), F16 and F17, following the 2026-10-11 and 2026-10-13 hosting decisions (Caddy with
  Let's Encrypt via Cloudflare DNS-01, not `tailscale cert`; rejected earlier:
  `cloudflared` ingress rules alone, since they do not rewrite paths, and FastAPI serving
  the bundle). Nightly restic → R2 backups of the online-backup snapshots are `homelab`'s
  (rollout record §4). Still without an F-ID: the kiosk experience (large-format planner,
  cook mode whose "mark cooked" decrement clamps pantry stock at zero and flags
  shortfalls, wake lock; hardware research in `plans/kiosk/research-kiosk-hardware.md`)
  and the installable PWA with the rest of the all-functions-on-mobile audit (its first
  slice, the layout audit of every screen, shipped with F47, #80).
- **Recipe-sufficiency views** *(owner idea, 2026-10-13; enter through `/new-feature`)*: a
  per-recipe indicator in the planner's recipe-selection pane (do pantry + grocery list
  cover it?) and a minimizable recipe explorer on the pantry tab (recipes makeable from the
  pantry alone). Both reuse the F12 contract's `shortfall` function with a different
  availability source.
- **Drag-and-drop reorder** *(F13 plan DD-1, owner 2026-12-05)*: F13 shipped up/down move
  buttons instead of drag-and-drop; reconsider DnD (e.g. `@dnd-kit` with touch sensors) once
  the household has used the buttons for a while.
- **Generate always jumps to Groceries** *(F13 plan DD-40, accepted)*: a generate that succeeds
  after the user left Meals for Pantry or Utils still switches to Groceries. Revisit only if
  the household hits it.
- **Oversized path ids return 500** *(F8 Step 2 review)*: an integer path id above SQLite's
  int64 range (e.g. `2**63`) raises `OverflowError` on the ingredient and substitute routes; fix
  across routers, e.g. with a shared bounded path-id type. S.
- **Idle reset ignores non-`aria-modal` forms** *(F33, #69)*: Utils' `CreateRecipeKindModal` and
  `CreateUserModal` and Pantry's `ScanModal` lack `aria-modal`, so the 5-minute week reset can fire while one is open (it changes only
  the planner's week). Add `aria-modal` to them when next touched. S.
- **Bought ingredient lines that count nowhere** *(F14 plan DD-7)*: restock does not check that
  the chosen Product is linked to the line's ingredient, and "Check off only", an unlinked
  Product or a container unit that does not convert leave the purchase uncounted, so
  regenerating resets the line (the F12 contract). Undo of a restock that created a row
  leaves its `lastStocked` at today, nudging generation's product ranking. Decide whether to
  validate the link or warn in the dialog. S.

---

# REMAINING FEATURES

> Every remaining feature's *Assumed starting state* is the **Baseline** unless its section
> says otherwise. A section is deleted at its feature's fold-back. A superseded feature's
> section is deleted too; the Feature list's "Superseded, never built" note keeps its ID
> resolvable.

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
through an idempotent rebuild script (invariant 2, relaxed by F18). (b) The Days column can be
collapsed to `w-16`; whether a collapsed cell shows a "has note" marker. (c) The grid's
leftover labels (`MealPlanCell`, F30 #58) are in the Baseline; F15 keeps them working when it
edits the grid.

---

## F16 — Household deployment at `meals.milarachi.app` · Phase 4 · Effort M · (added 2026-10-14)

**Goal.** The household's meals4irl runs on `milarachi-factory` (the Beelink mini PC) at
`https://meals.milarachi.app`, on its real data: F54's package (Completed-feature contracts) is deployed there, the live `M4I.db`
moves over, and phones scan over a real certificate at home and over cellular
([Feature list](#feature-list-intake-record)). Follows the 2026-10-11 hosting decision (names, TLS,
private tier, app contract) and the 2026-10-13 rollout record (step 5; deployment rules §3).
- Owner, 2026-10-14: the backend runs in Docker; deploy-on-merge is F17; `dev:lan` and the
  self-signed plugin are removed outright.
- Owner, 2026-11-18: no plain-http `.local` fallback. `m4i` is the kitchen kiosk Pi's hostname, not
  the server's; `https://meals.milarachi.app` over Tailscale is the app's only name (the
  Feature-list line still says otherwise).
- Owner, 2026-12-10: removing `dev:lan` is also the accepted fix for the Vite dev server serving
  `M4I.db` and its backups to the LAN (Baseline, *Deployment*), so it must not be dropped from scope.
- 2026-12-27: what needs no server moved to F54. `dev:lan` goes here, not there: it is the only way
  to use the app on a phone until go-live.

**Rank rationale.** Next after F35 (★FOCUS 2026-12-27 to 2027-01-01, owner). The kiosk, PWA and in-store use all need
the app on the household server, and the rollout record's own gate, the grocery chain, closed with
F14 (#68).

**Dependencies.** None open here: the package shipped with F54 (#86). `homelab#F4` and
`homelab#F17` (hard: the table; that F17 is `homelab`'s, not this repo's). **Not all of `homelab`
Phase 2** (owner, 2026-12-27): the real data moves once HTTPS works and a restore has been
rehearsed; the deploy poller, the canary app, the second backup copy on `c4i` and the development
box come later.

**What `homelab` must have ready.** State as of 2026-12-28; recheck in `homelab`'s META-PLAN.

| Needed for go-live | Where it comes from | State |
|---|---|---|
| Debian, Tailscale, Docker, swap and the container rules on `milarachi-factory` | `homelab` F1–F3 | shipped |
| HTTPS: Caddy, its Cloudflare token, and firewall rules that keep the LAN out | `homelab#F4` | PR open (homelab #22), waiting for the owner's checks on the server |
| The site file `caddy/sites/meals.caddy`: `import app /srv/meals4irl/web/dist 18000` | a small `homelab` change | not started |
| A DNS-only `A` record `meals` holding the server's Tailscale address | the owner, in Cloudflare | not started |
| A persistent home for the database: `/srv/meals4irl/data` on the server's own disk (owner 10001, mode 700), writable by the container, outside Caddy's folder and the development user's reach | created at the first deploy (README "Deployment"). SQLite is one file, so there is no database server to install | not started |
| A small nightly job that takes an online backup of that file, sends it off-site, makes a failure visible to the owner, and has a rehearsed restore | `homelab#F17`, free of its F6 (poller and alerts), F8 (`c4i`) and the canary app. The date of the owner's drill, recorded in its plan, is this feature's go-ahead | built and tested on a throwaway database (homelab #24, open), waiting for the owner's setup and drill |
| Phones on Tailscale resolve the name at home: the router may drop answers holding 100.x addresses | `homelab#F4`'s drill shows it, with `canary.milarachi.app` | unknown |

The backup row is met on a throwaway copy, before any real data is on the server. Not needed:
`homelab`'s F5–F13 and F16, the canary app, the kitchen kiosk `m4i`, and
Pi-hole unless the last row fails.

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** with F54's contract, plus the table above. Verify:
- `docker/smoke-test.sh` passes on a development machine with Docker.
- `grep -n '"dev:lan"' package.json` and `grep -n basic-ssl vite.config.ts` both hit.
- `ssh milarachi-factory status` and `ssh milarachi-factory service caddy` answer (the only kind of
  command Claude's login there accepts), and the owner confirms the last backup and restore drill.

**Expected end state** (repo-checkable, plus the recorded human gate):
- **First deploy**, by README "Deployment" from an `origin/main` checkout in `/srv/meals4irl`: the
  documented manual path until F17. It is the first check of two things the rehearsal could not
  cover, Debian's own Docker 26 and `oom_score_adj`, and it measures the backend's peak memory
  (limit 1 GB; 73 MB idle on seed data).
- **DB move**, by F54's rehearsed procedure: writing to the old copy stops first, an online backup of
  the WSL `M4I.db` is restored into `/srv/meals4irl/data` and verified (`PRAGMA integrity_check` =
  `ok`, row counts per table equal the source's) before the container first starts there. In the same
  PR, invariant 1, `CLAUDE.md` and the owner's meals4irl-clone memory say `milarachi-factory`'s
  database is authoritative and the WSL copy is a development snapshot (rollout §6).
- The app's database is switched on in `homelab#F17`'s list of backup sources, the first nightly run
  has succeeded, and one restore of the real database has been checked.
- `dev:lan`, `dev:all:lan`, `@vitejs/plugin-basic-ssl`, the `lan` branch of `vite.config.ts` (with its
  `lanExposureWarning` plugin), its tests in `viteConfig.test.ts` and README's "Mobile dev (LAN +
  HTTPS)" are gone, and no `package.json` script binds Vite beyond localhost.
- The rollout record's registry row for meals4irl is reported to the owner for a stronghold-session
  update (this repo never edits it).
- **Human gate**, recorded in the plan's Status: camera scanning works on iOS Safari and Android
  Chrome at `https://meals.milarachi.app`, on the LAN and over cellular with Wi-Fi off (Tailscale on);
  with Tailscale off the address does not open.
- All suites green.

**Test-suite deltas.** `viteConfig.test.ts` loses its lan-mode cases.

**Open risks / decisions.** (a) The router's
DNS-rebinding protection; the planned answer is Pi-hole split DNS on `c4i` (rollout §5), a later
`homelab` phase, so a failure in `homelab#F4`'s drill needs an interim answer.
(b) Going back: before the household writes to the server's copy, going back is
pointing at the WSL copy again; afterwards it is a restore, so the plan names that moment.

---

## F17 — Deploy-on-merge (CI + poller deploy script) · Phase 4 · Effort M · (added 2026-10-14)

**Goal.** A merge to `main` deploys itself: a GitHub Actions test job gates it, and the
`homelab` poller runs meals4irl's deploy script, which backs up, migrates, health-checks
and rolls back on failure, per the rollout record §3 rules 1–5
([Feature list](#feature-list-intake-record)). Split from F16 by the owner, 2026-10-14.

**Rank rationale.** It retires F16's manual first deploy, so nothing runs from a hand
checkout afterwards (rule 1).

**Dependencies.** F16 (hard: the deployed app and `/srv/meals4irl` layout; the image and compose
file are F54's, #86). `homelab#F6` (hard: the poller: systemd timer, `deploy` user, `flock`,
check-run gate).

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
(b) `/healthz` returns 503 when the DB probe fails (since 2026-10-19), so the deploy
check can poll its status code. (c) Where the migration list comes from
(run every script in order versus a manifest), since scripts must be idempotent; the
required order is CLAUDE.md's live-database section (`migrate_unit_strings` →
`rebuild_product_table` → `rebuild_pantryitem_table` → `rebuild_recipe_mealplan_tables`, then
`clean_stacked_meal_slots`, which only lists unless given `--delete`).
(d) The script's contract with the poller (arguments, exit codes, log location) is
`homelab`'s to define; match it, don't fork it. (e) `homelab#F6` rules that table rebuilds and
one-time value migrations go through the manual deploy with the app paused, never the poller, so the
"runs every `backend/scripts/` migration" end state above has to be narrowed to match at planning.

---

## F21 — Planner outside-click via React refs · Phase 6 · Effort S · (added 2026-10-19)

**Goal.** A click or tap outside an open planner panel (meal selection or recipe) closes it,
detected through React refs instead of DOM-id lookups ([Feature list](#feature-list-intake-record)).
Today the handler in `useApplyHooks` needs both `#mealSelectionPanelHeader` and
`#recipePanelHeader`, and no element has the second id, so it never fires: panels close only
through Escape or their own buttons. Owner decisions, 2026-10-19: make outside-click work
(a behaviour change), ref-based, and delete the copied handler in `Utils/_Utils.tsx`, whose
own panels are modals.

**Rank rationale.** Phase 6 "accumulated meal-planner UX debt"; small and free-floating, so
it runs in a worktree whenever the owner wants it without moving ★FOCUS.

**Dependencies.** None.

**Sizing.** unscored (intake estimate S); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `grep -rn "getElementById('recipePanelHeader')" frontend/components` hits
  `_MealPlannerFunctions/useEffectFunctions.tsx` and `Utils/_Utils.tsx`.
- `grep -rn 'id="recipePanelHeader"' frontend` prints nothing.
- `_MealSelectionPanel.tsx` already attaches `useOutsideClick`'s ref (`UIFunctions.tsx`),
  but its callback only `console.log`s; `RecipePanel/` attaches no ref.

**Expected end state** (repo-checkable):
- No `getElementById('recipePanelHeader')` or `('mealSelectionPanelHeader')` remains in
  `frontend/components` (other lookups there move focus or scroll, and stay).
- Both panels attach a ref, through `useOutsideClick` (reused or reshaped, its placeholder
  `console.log` callback gone) or a single planner-level handler. A click outside every open
  panel calls `closeAllPanels(panelSetters)`; a click inside either panel does not.
- The click that opens a panel (a grid cell, a recipe pick) does not close it in the same
  event, and clicks inside MUI portals the panels open (popovers, menus) count as inside.
- `Utils/_Utils.tsx` no longer has an outside-click handler; its Escape handler stays.
- Vitest covers outside-click closing, inside-click staying open, and the opening click not
  closing; all suites green.

**Test-suite deltas.** Planner Vitest cases for the three click paths above; a `Utils`
test only if removing the handler changes something observable.

**Open risks / decisions.** (a) `mousedown`/`touchstart` (what `useOutsideClick` listens to)
versus `click` (what the dead handler used): pick the one that does not swallow the opening
tap on phones. (b) Whether the meal-selection and recipe panels close independently or
together (`closeAllPanels` closes both today).

---

## F22 — Permanent founding user · Phase 6 · Effort M · (added 2026-10-19)

**Goal.** A household always has at least one user: the founding user is permanent and the
API refuses to delete it ([Feature list](#feature-list-intake-record)). This answers the
deferred "empty users array silent close" finding: with no users, "assign to everyone"
(invariant 8) would save nothing and close the panel as if it had worked. Owner decisions,
2026-10-19: no empty-state UI, since zero users must not be possible; an explicit founder
flag on `User`, not "lowest id" or "last user"; Rehan is the founder on the live DB; only
closing the whole account and household could remove the founder, and no account or household
model exists, so that path is out of scope.

**Rank rationale.** Phase 6 "multi-user polish"; free-floating (it touches only `User`),
runnable in a worktree beside the Phase 3 chain.

**Dependencies.** None.

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `backend/models/user.py`: `User` has only `id` and a unique `name`.
- `backend/routers/users.py`: `DELETE /user/{user_id}` deletes any user, returning 409 only on
  an FK violation (a user with meal plans).
- The Utilities Users list (`Utils/_Utils.tsx`, F46) deletes through `usersAPI.deleteUser`,
  and hides delete only while one user is left (`keepLast`).
- `instantiate_db_users` in `backend/app.py` seeds Emily and Rehan with no founder.

**Expected end state** (repo-checkable):
- `User` gains a founder flag (named at planning time, e.g. `isFounder`, default false),
  exposed on `UserPublic` and not settable through `UserCreate`/`UserUpdate`.
- `backend/scripts/rebuild_user_table.py` follows the rebuild template (invariant 2): frozen
  DDL, backup gate via `assert_recent_backup`, idempotent, sets the flag on the user named
  Rehan, and aborts unchanged if that user is missing. The live DB runs it before the
  backend starts (invariant 3); CLAUDE.md and README "Backups" list it in the pre-F22 order.
- `DELETE /user/{id}` on the founder returns 409 with a distinct detail and deletes nothing;
  non-founder deletes behave as before.
- Exactly one founder: the seeder marks Rehan, and nothing in the API can set or clear the
  flag.
- The frontend `User` type carries the flag; if a user-management UI shows users, the
  founder shows no delete control.
- All suites green.

**Test-suite deltas.** Router tests (founder delete 409 and row kept; non-founder delete
unchanged; the flag is ignored on create/update); rebuild-script tests mirroring
`test_rebuild_product_table.py` (fresh, already-rebuilt no-op, missing backup, missing Rehan
row); a seed test that exactly one founder exists.

**Open risks / decisions.** (a) Whether a fresh database outside seeding (a new household on
`milarachi-factory`) needs a first-run "create founding user" step; seeding covers it today. (b) Whether
renaming the founder is allowed (`PUT` stays open by default). (c) Enforcing "exactly one"
in the DB (a partial unique index in the rebuild DDL) or in the app only.

---

## F25 — Ingest source: pasted text (LLM parser) · Phase 5 · Effort M · (added 2026-10-19)

**Goal.** Pasted or shared free text becomes an F23 draft through an LLM-backed parser,
replacing the deterministic parser as the default text adapter
([Feature list](#feature-list-intake-record)).

**Rank rationale.** The smallest source and the one the ROADMAP exit criterion names
(paste-upload); it also brings in the Claude client the other sources reuse.

**Dependencies.** None open: the seam and review shipped with F24 (#81). `cond:` an Anthropic API key
available to the backend from the environment, never committed (verified at planning; a
missing key falls back to the deterministic parser, per ROADMAP's external-dependency rule).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** with the F23 and F24 contracts.

**Expected end state** (repo-checkable):
- A Claude-backed text adapter (model and prompt chosen at planning, structured output
  validated against the F23 contract) behind the seam; invalid model output becomes a
  warning, never a 500.
- With no key or on an API failure, `/recipe/draft` falls back to the deterministic parser
  and says so in `warnings`.
- The key is read through one env var, parsed explicitly; `CLAUDE.md`'s *Env* line, the
  compose file (F54) and the Baseline follow. No key or token in the repo.
- Tests use a stubbed client (no network); a fraction/range fixture parses correctly.
- All suites green.

**Test-suite deltas.** Adapter tests with a fake client (valid, invalid, timeout, missing
key); router tests for the fallback.

**Open risks / decisions.** (a) Cost and latency per draft; a per-request input cap
(the 50k cap stands). (b) Prompt-injection in pasted text: output is only a draft the user
reviews, so the blast radius is the draft itself.

---

## F26 — Ingest source: recipe website URLs · Phase 5 · Effort M · (added 2026-10-19)

**Goal.** A recipe page URL becomes an F23 draft ([Feature list](#feature-list-intake-record)).

**Rank rationale.** The most common household source; most recipe sites carry schema.org
`Recipe` JSON-LD, so many pages need no LLM.

**Dependencies.** None open: the seam shipped with F24 (#81). Soft: F25 (its Claude client for
pages without JSON-LD).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** with the F23 and F24 contracts (plus F25's *Expected end
state*, if it landed first).

**Expected end state** (repo-checkable):
- A `url` adapter per F24's extractor decision: JSON-LD mapped to F23 per its mapping table through
  `draft_from_lines`, with Claude only for pages without it.
- Server-side fetching is restricted to `http(s)` with a timeout and size cap, and refuses
  private/loopback addresses (SSRF), with tests.
- The draft records the source URL. All suites green.

**Test-suite deltas.** Adapter tests over saved HTML fixtures (JSON-LD, microdata-less,
malformed); fetch-guard tests.

**Open risks / decisions.** (a) Paywalled or bot-blocked sites: report, don't retry.
(b) Copyright: recipes are stored for household use only.

---

## F27 — Ingest source: cooking videos · Phase 5 · Effort L · (added 2026-10-19)

**Goal.** A YouTube, Instagram Reels or TikTok link becomes an F23 draft from its caption,
transcript and audio ([Feature list](#feature-list-intake-record)).

**Rank rationale.** High value for social recipes, and the heaviest source (downloads,
transcription), so it comes after text and URLs.

**Dependencies.** None open: the seam shipped with F24 (#81). Soft: F25 (its Claude client).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = **Baseline** with the F23 and F24 contracts.

**Expected end state** (repo-checkable):
- A `video` adapter per F24's decision: sleeper/recipe-extractor's pipeline with Claude in place of
  GPT, forked or rewritten, in the backend or as a sidecar (this plan decides both), mapped to F23.
- Long-running extraction does not block a request worker past a stated timeout; the UI
  shows progress or a retry.
- All suites green; the plan's Status records one real video per platform.

**Test-suite deltas.** Adapter tests with recorded extractor responses; Vitest for the
pending/progress state.

**Open risks / decisions.** (a) Transcription: OpenAI Whisper API, local Whisper (`milarachi-factory`'s Intel N150
CPU, and memory: 16 GB shared with a capped dev slice of about 11 GB), or captions and transcripts only. (b) yt-dlp breakage and platform terms;
Instagram and TikTok may need cookies. (c) Fork maintenance versus a thin wrapper.

---

## F28 — Ingest source: photos / screenshots · Phase 5 · Effort M · (added 2026-10-19)

**Goal.** A photo or screenshot of a recipe card, cookbook page or screen becomes an F23
draft ([Feature list](#feature-list-intake-record)).

**Rank rationale.** Covers paper recipes and screenshots that no other source reaches.

**Dependencies.** None open: the seam shipped with F24 (#81). Soft: F25 (Claude client; Claude
vision reads images).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** with the F23 and F24 contracts.

**Expected end state** (repo-checkable):
- An image upload route (size and type caps; multiple pages per recipe if the plan keeps
  it) and an `image` adapter (Claude vision, per F24's decision) producing an F23 draft.
- The phone UI takes a camera capture or a library pick. Images are not stored after
  extraction unless the plan decides otherwise.
- All suites green; the plan's Status records a real-phone capture on iOS Safari and
  Android Chrome.

**Test-suite deltas.** Upload-route tests (caps, types); adapter tests with a fake client;
Vitest for capture and pick.

**Open risks / decisions.** (a) Handwriting accuracy. (b) Whether to keep the image as the
recipe's picture (needs storage and a column, invariant 2).

---

## F35 — Per-user meals in the planner (split slot) · Phase 6 · Effort M · ★FOCUS · (added 2026-12-09)

**Goal.** A day-meal slot can hold a different recipe per user ([Feature
list](#feature-list-intake-record)). The stub "Separate Meals" button
(`MealSelectionPanel/SplitMealButton.tsx`, which today only opens the recipe import) splits the
selected slot; a split cell renders one sub-cell per user (name or initial plus recipe, in its kind
colour), and an unsplit cell keeps today's single shared view. Toggling back to shared asks which
recipe to keep (in-app, invariant 14) and collapses the slot to that recipe for every user. It also
retires the Baseline's first-row-only slot display (`getMealPlan` shows a slot's first row, so one
user's leftover beside another's fresh meal hides one of them). Owner decision, 2026-12-09: grocery
generation counts each distinct recipe in a slot once, as the F12 engine already does
(`grocery_generation.py` keys on `(date, mealOfDay, recipe_id)`), never once per user eating it;
per-person serving scaling stays out of scope (ROADMAP).

**Rank rationale.** ★FOCUS by owner decision, 2027-01-01. Planner UX (Phase 6), free-floating: it
gates nothing, and F16 keeps waiting on `homelab` meanwhile.

**Dependencies.** None open: replace-on-pick and clearing for a whole slot shipped with F36 (#88),
and F35 adds the per-user forms. F30 merged (#58: the leftover offer and per-cell `leftover` label it must
keep working).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** with the F36 contract. Verify:
- `grep -n "A stub until F35" frontend/components/MealPlanner/MealSelectionPanel/SplitMealButton.tsx`
  hits.
- `grep -n "getMealPlan" frontend/components/MealPlanner/MealPlanGrid/_MealPlanGrid.tsx`
  hits (one plan per weekday + mealOfDay; the first matching row wins).

**Expected end state** (repo-checkable):
- "Separate Meals" splits the selected slot: each user can be given their own recipe, and
  picking one for a user replaces only that user's row in the slot (never adds a second).
- A split cell shows one sub-cell per user with the user's name or initial, the recipe (or
  "<abbreviation> LO" for a leftover row) and its kind colour; an unsplit cell renders as
  today. A slot whose rows differ by user (including pre-split data such as a leftover beside
  a fresh meal) renders split, so no row is hidden.
- Returning a split slot to shared asks, through the shared `ConfirmDialog`, which recipe
  to keep, then makes every user's row that recipe (one row per user, invariant 8's
  broadcast shape).
- The leftover offer (Baseline) for a split dinner offers each recipe's leftovers only to
  that recipe's users.
- Grocery generation is unchanged: each distinct recipe in a slot counts once; a backend
  test pins a split slot (two recipes) and a partially split slot (two users sharing one).
- No schema change. All suites green.

**Test-suite deltas.** Vitest for split, per-user pick replacing one row, split-cell
rendering (names, LO labels, kind colours), collapse-to-shared with its dialog, and the
leftover offer on a split dinner; pytest for generation over split and partially split
slots.

**Decisions as built:** `plans/planner-meal-split/planner-meal-split.md` answers (a) to (c) below.

**Open risks / decisions.** (a) How a partially split slot displays (2 of 3 users share a
recipe). (b) Sub-cell layout on the kiosk versus a phone. (c) Whether a cell click opens the
panel for one user or the whole slot. (d) F15 also edits the grid; whichever lands second
rebases, and the two never run in parallel worktrees. A new per-user dialog carries
`aria-modal="true"` so it pauses the idle reset (F33, #69). (e) F21's outside-click must
treat any new per-user picker as inside the panel.

---

## F37 — Substitute swap UI · Phase 3 · Effort M · (added 2026-12-10)

**Goal.** Let the household manage a recipe line's substitutes inside the recipe edit modal, and
let a cook with the recipe open swap one in on the spot ([Feature
list](#feature-list-intake-record)). It puts a UI on F8's table and API (#60).

**Rank rationale.** F8's data is unreachable without it. F16 never waits on it.

**Dependencies.** F38, merged (#89): the modal's ingredient lines, which substitutes attach to.

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** with the F38 contract. Verify:
- `grep -n "ingredient-line/{line_id}/substitute" backend/routers/recipes.py` hits.
- `grep -rni "substitute" frontend/components frontend/api` prints nothing.

**Expected end state** (repo-checkable):
- `GET /recipe/{id}` carries each `recipeIngredients` entry's substitutes with their ingredient,
  `qty` and `unit`; the frontend types mirror it.
- In the recipe edit modal, each ingredient line can show, add and remove its substitutes, each with
  its own amount. They are hidden until the user opens them. The picker is a
  dropdown that excludes the line's own ingredient; the router's 422 stays as the backstop.
- In the open recipe (`RecipePanel`), a line that has substitutes offers them on request, with
  their amounts. Choosing one shows it in place of the line, and it can be swapped back. The
  swap lasts only while that recipe is open: it sends no write and never changes the recipe,
  the plan or the grocery list.
- All suites green.

**Test-suite deltas.** Pytest for the enriched `GET /recipe/{id}`; Vitest for hidden by default,
add and remove, the picker's exclusion, swap and swap back (no request sent), and a save failure.

**Open risks / decisions.** (a) An "add both ways" action: a substitute is one-way and belongs to
one recipe line, so the reverse exists only where another line uses the other ingredient. (b)
Whether substitutes save with the line through the recipe save (F38, #89) or through F8's standalone
routes, which have no PUT (an amount changes by DELETE then POST). (c) Whether a live swap also
changes the ingredient's name and amount where instruction steps reference the line (F24, #81,
prints the name there), and in the canonical view. A live swap also meets `useRecipeUnits`, which
keys the shown unit by ingredient. (d) No self-substitute may be stored, and no database CHECK
prevents it: the save refuses one, but the race in the F38 contract is still open.

---

## F39 — Recipe instruction editor · Phase 3 · Effort M · (added 2026-12-10)

**Goal.** Add, change, reorder and remove a saved recipe's instruction steps, including their
ingredient references, in the recipe edit modal ([Feature list](#feature-list-intake-record)).
Split from F38 at intake (owner, 2026-12-10).

**Rank rationale.** Completes in-app recipe editing.

**Dependencies.** None open: the ingredient lines that steps reference became editable with F38 (#89).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** with the F38 contract. Verify:
- `grep -n "ingredient_index" backend/models/recipe_instruction_segments.py` hits.
- `grep -n "instructions" frontend/components/MealPlanner/EditRecipeModal/_EditRecipeModal.tsx`
  hits only the read-only `steps` that tell a line which steps use it.

**Expected end state** (repo-checkable):
- The recipe edit modal lists instruction steps in order and can add, change, reorder and remove
  them.
- A step mixes text with references to the recipe's own ingredient lines, stored as today's
  `text` / `ref` segments. A reference to a line added in the same save resolves correctly.
- The backend can save an existing recipe's steps in one transaction with its lines; a reference
  to a line outside the recipe is rejected and nothing is written.
- The open recipe and its canonical view show the saved steps. No schema change. All suites green.

**Test-suite deltas.** Pytest for step add, change, reorder, remove, references to existing and new
lines, a foreign line and rollback; Vitest for the step editor.

**Open risks / decisions.** (a) How a user inserts a reference (a button that picks a line, or typed
markup). (b) Whether a reference's own `qty`/`unit` is editable. (c) Whether to keep refusing to
remove a line a step uses (F38 contract), now that the step can be edited in the same save. (d) The
import review (F24, #81) edits step text, amounts and links but left adding and reordering steps to
this feature: decide whether the review gets them too, and what its `ReviewStepCard.tsx` can share.

---

## F41 — Grocery substitute suggestions · Phase 3 · Effort M · (added 2026-12-10)

**Goal.** When generation adds an ingredient to the list and the pantry holds a substitute for the
recipe line that needs it, say so ([Feature list](#feature-list-intake-record)), e.g. "You have
olive oil, which can replace the butter in X". Owner decision, 2026-12-10: suggest only;
generation still adds the main ingredient, and the user decides whether to skip buying.

**Rank rationale.** Useful only once recipes have substitutes, so it follows F37; nothing waits
on it.

**Dependencies.** Soft: F37 (without its UI, substitutes exist only through the API).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** plus the F12, F13 and F38 contracts. Verify:
- `grep -ni "substitute" backend/services/grocery_generation.py` prints nothing.

**Expected end state** (repo-checkable):
- `POST /grocery_items/generate` also returns substitute suggestions, each naming the recipe, the
  line's ingredient and the substitute. A suggestion appears only for an ingredient the run is
  short of, and only when listed pantry stock covers the substitute's own amount.
- Suggestions are advice only: the lines written, conflicts, `unresolved`, `reset` and `sufficient`
  are exactly what they are without substitutes (the F12 contract).
- The Groceries tab shows the suggestions with the generate result until it is dismissed.
- The matching logic is pure and lives beside `shortfall` in `services/grocery_generation.py`. No
  schema change. All suites green.

**Test-suite deltas.** Pytest for a covered substitute, an uncovered one, no shortfall, a substitute
that belongs to another recipe, and unchanged writes; Vitest for the notice.

**Open risks / decisions.** (a) Substitute stock that the week's plan already needs elsewhere: count
only what is left over, or ignore it. (b) A substitute with no `qty`, or a unit that cannot
convert: skip it, or suggest it without claiming it is enough. (c) One recipe planned twice, or
several recipes sharing the short ingredient: one suggestion per recipe line, and whether stock
must cover every occurrence. (d) Whether the notice also offers to remove the line from the list
(default: no; each line has its own delete).

---

## F42 — Login: Cloudflare Access + public access · Phase 4 · Effort M · (added 2026-12-10)

**Goal.** Only approved people can use the app, and they can reach it from any browser without
Tailscale ([Feature list](#feature-list-intake-record)). `meals.milarachi.app` goes through a
Cloudflare Tunnel to the household server, and Cloudflare Access asks for sign-in first, as
`chores4irl` does. Owner decisions, 2026-12-10: public behind login, not private plus an in-app login;
sign-in is a gate only, so everyone approved sees the same household data and it is not linked to
the app's `User` rows; after F16.

**Rank rationale.** It needs the deployed app to sit in front of, and go-live does not wait for
it. ROADMAP makes auth mandatory before the app is reachable beyond the household boundary, so
login and public access ship together, never public access first.

**Dependencies.** F16 (hard: the deployed app, its Caddy site and container). Manual gate
(`cond:`), recorded in the plan's Status: a stronghold hosting decision moves meals from the
private to the public tier (`_STRONGHOLD/decisions/2026-10-11-milarachi-app-hosting.md`: "Making an
app public needs its own decision"), and a Cloudflare Tunnel runs on `milarachi-factory`
(`homelab`'s work; no F-ID there yet).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F16's *Expected end state*. Verify:
- `grep -rni "Cf-Access" backend --include=*.py --exclude-dir=.venv` prints nothing.
- `grep -nE '"dev(:all)?:lan"' package.json` prints nothing (F16 removed them).

**Expected end state** (repo-checkable, plus the recorded human gate):
- The backend verifies the `Cf-Access-Jwt-Assertion` header on every API request: signature against
  the team's JWKS, audience, issuer and expiry. A missing or invalid token, or unreachable keys,
  is a 401 (fail closed). Only a health check for the deploy script may be exempt, and it exposes
  no household data.
- The Access settings come from the host environment, never the repo. Production cannot start with
  login off by accident; local development and tests run without Cloudflare through an explicit
  setting or a stand-in key server.
- An expired sign-in sends the user to sign in again instead of showing a broken page or a generic
  error.
- The same-origin `/api` contract and the localhost-only CORS list are unchanged (invariant 10),
  uvicorn stays on loopback, and no router port is opened.
- README "Deployment" covers the Access setup and how to add or remove a person; `CLAUDE.md`'s
  environment-variable line and ROADMAP's *Out of scope* and *Accepted risk: no auth* entries
  match the new state. The hosting registry row is reported to the owner (this repo never edits
  it).
- **Human gate**, recorded in the plan's Status: on a phone with Tailscale and Wi-Fi off, a
  signed-out browser gets the Access login and never the app or its API; an approved account gets
  in and can scan a barcode; an unapproved account is refused.
- All suites green.

**Test-suite deltas.** Pytest for a valid token, and for missing, expired, wrong-audience,
wrong-issuer and badly signed ones, unreachable keys, the health exemption and the development
setting; Vitest for the expired sign-in.

**Open risks / decisions.** (a) Patterns to port, not copy: `chores4irl`
`backend/src/middleware/access-auth.ts` (verification) and `e2e/jwks-server.mjs` (stand-in keys),
`milarachi-bites` `frontend/src/utils/reauth.ts` (signing in again); both backends are TypeScript
Workers, so FastAPI needs its own version and a JWT library (new dependency). (b) How the wall
kiosk stays signed in: a long session or an Access service token. (c) Whether the Tailscale route
stays: a request that skips Cloudflare has no token, so it would be refused. (d) Sign-in method
(Google, as `bites` uses, or an emailed code) and session length. (e) How F17's health check gets
past Access: loopback, not the public name. (f) Cross-site requests: Access signs in with a
cookie, so check that another site cannot trigger writes. (g) `npm run e2e` (the F44 contract)
must keep working without Cloudflare: the suite reaches the backend through Vite's `/api`
proxy on `127.0.0.1:8000`, so the development setting must leave that path open. (h) The swipe style
is saved per device; it could follow a person only if the sign-in were linked to a user.

---

## F48 — Optional Recipe columns for F23's draft-only fields · Phase 5 · Effort M · (added 2026-12-14)

**Goal.** The recipe data a draft carries but no column stores today (`recipeYield`, `times`,
several `sources`, ingredient and instruction groups, `qtyMax`/`qtyText`) is saved as real
data instead of being folded into `notes` ([Feature list](#feature-list-intake-record)). The
columns are chosen from `docs/recipe-format.md` §5 (*Draft-only fields and candidate
columns*) and added through a reviewed table-rebuild script. Owner request at F23's fold-back
(2026-12-14; `plans/recipe-format/recipe-format.md` *Fold-back intakes* 1, DD-3).

**Rank rationale.** Off the ingestion MVP: until it lands the import folds these fields into `notes`
(spec §5), so nothing the source said is lost. Last in the Backlog, after the other sources
(F26–F28), which fill more of these fields than the deterministic parser does (DD-5).

**Dependencies.** None open: the save mapping it changes from "fold into `notes`" to "write the
columns" (`frontend/lib/recipeDraft.ts` `foldedNotes` and `toRecipeCreate`; spec §6) shipped with F24
(#81).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** with the F23, F24 and F38 contracts. Verify:
- `grep -n "yieldQty\|prepMin\|qtyMax\|groupIndex" backend/models/recipe.py backend/models/recipe_ingredient.py backend/models/recipe_instruction.py`
  prints nothing, and `grep -rln "recipesource" backend/models` prints nothing.
- `ls backend/scripts/` lists `rebuild_recipe_mealplan_tables.py` (F29), the latest recipe
  rebuild, which the new script follows (or extends).
- `docs/recipe-format.md` §5 still holds the candidate-columns table and the "Until the
  columns exist (F24 rule, DD-3)" paragraph.

**Expected end state** (repo-checkable):
- The plan settles the column list and names from spec §5's table (`alt`, `raw`, `unitRaw`
  and `parsed` stay out, per §5).
- New columns on existing tables (`recipe`, `recipeingredientlink`, `recipeinstruction`) go
  through an idempotent, back-up-gated table-rebuild script in `backend/scripts/`
  (invariants 2–3; `recipeingredientlink` rebuilds turn FKs off first, invariant 12, so
  `recipeingredientsubstitute` rows survive); a new table (e.g. `recipesource`) may be
  additive through `create_all`. CLAUDE.md's migration-order sentence names the new script.
- `RecipeCreateWithNested`, `RecipePublicFull` and the frontend types carry the new fields;
  F24's save writes them instead of folding them into `notes`, and spec §5/§6 say so.
- The recipe panel shows the stored yield, times and sources where it shows the recipe today
  (the plan picks the surface).
- All suites green.

**Test-suite deltas.** Rebuild-script tests (idempotence, backup gate, row and substitute
preservation, in the pattern of the F29 rebuild's tests); router tests for the new fields on
POST/GET; F24 review-save Vitest updated from "folded into notes" to "saved as fields".

**Open risks / decisions.** (a) Groups as per-row columns or a recipe-group table (spec §5
offers both). (b) Whether existing recipes' `notes` that F24 already folded are parsed back
into the columns or left as they are. (c) The rebuild joins the scripts F17's deploy script
runs after its pre-deploy backup; if this lands after F16 it runs first against
`milarachi-factory`'s `M4I.db`.

---

## F51 — Strip tracking params from recipe source URLs · Phase 5 · Effort S · (added 2026-12-14)

**Goal.** Source URLs lose their tracking query parameters (YouTube `si=`, `utm_*`) at ingest,
and the review screen asks the user to confirm the stripped link still reaches the recipe or
video ([Feature list](#feature-list-intake-record)). Owner request, 2026-12-14
(`plans/recipe-format/recipe-format.md` *Fold-back intakes* 4): backlog it as its own
feature.

**Rank rationale.** Small ingestion polish right after F25 and F53, ahead of
the URL and video sources (F26, F27), whose links carry the most tracking parameters.

**Dependencies.** None open: the review screen the confirmation lives on shipped with F24 (#81).

**Sizing.** unscored (intake estimate S); split check pending.

**Assumed starting state** = **Baseline** with the F23 and F24 contracts. Verify:
- `grep -n "URLs are kept as written" docs/recipe-format.md` hits §3 *Sources* [5], which
  calls stripping `si=`/`utm_*` a later feature.
- `grep -n "class DraftSource" -A4 backend/services/recipe_draft.py` shows `url: str | None`
  with no cleaning.

**Expected end state** (repo-checkable):
- One pure helper strips a fixed list of tracking parameters (exact names such as `si`,
  `fbclid`, `gclid` and the `utm_` prefix family, case-insensitive), keeps every other
  parameter in order with its original encoding, and returns the URL untouched when nothing
  matches. Every source adapter's URLs go through it (spec §3 *Sources* updated in the same
  PR, spec §9 if a draft field changes, e.g. the original URL kept for review).
- The review screen shows each stripped source URL beside a "confirm it still opens the
  recipe/video" step (a link the user opens), and lets the user restore the original.
- pytest covers the helper (YouTube `si=`, `utm_*`, mixed, none, encoded values); Vitest
  covers the confirmation. All suites green.

**Test-suite deltas.** Helper unit tests; draft tests for a URL source with tracking
parameters; F24 review Vitest for the confirm/restore step.

**Open risks / decisions.** (a) Prior art, read-only: urls4irl's
`/home/rmila/Code/urls4irl/backend/extensions/url_validation/url_validator.py`
(`_is_tracking_param`, `_strip_tracking_params`) with the lists in
`/home/rmila/Code/urls4irl/backend/extensions/url_validation/constants.py`
(`TRACKING_QUERY_PARAMS`, `TRACKING_QUERY_PARAM_PREFIXES = ("utm_",)`); it uses the `ada_url`
library and does not list YouTube's `si`. Port the idea with `urllib.parse` or add `ada_url`;
the plan decides. (`_STRONGHOLD/docs/PATTERNS.md` has no URL-normalization entry; the
urls4irl line in `PROJECTS.md` mentions links being "validated and canonicalized".)
(b) Stripping is per host or global (`si` is safe to strip on YouTube but may be meaningful
elsewhere). (c) Coupled with F26 and F27, which produce `url` and `video` sources; whichever
lands second wires its adapter through the helper.

---

## F52 — Pluralize unit words in display · Phase 6 · Effort S · (added 2026-12-14)

**Goal.** Unit words read as plurals for every quantity except 1, on ingest and display
(`2 cups`, `1 cup`); stored units stay singular enum values
([Feature list](#feature-list-intake-record)). Owner request, 2026-12-14
(`plans/recipe-format/recipe-format.md` *Fold-back intakes* 6).

**Rank rationale.** Phase 6 display polish, placed after F22.

**Dependencies.** None.

**Sizing.** unscored (intake estimate S); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `grep -n "export const formatQtyUnit\|export const unitLabel" frontend/lib/format.ts` hits
  both; `formatQtyUnit` returns `${qty}x` for a count and `${qty} ${unit}` otherwise, with no
  plural.
- `grep -n 'unit_str = ' backend/services/canonical_recipe.py` hits `_format_ingredient_line`:
  the backend canonical renderer does render unit words, glued to the quantity
  (`2cup`, `30g`), and `x` for `ea`.
- `grep -n '"cups": "cup"' backend/services/recipe_draft.py` hits: the draft parser already
  reads plurals back to the singular value, so pluralized canonical text still round-trips.

**Expected end state** (repo-checkable):
- One pluralization rule per side (frontend `frontend/lib/format.ts`, backend canonical
  renderer) applied to whole-word units only (in today's vocabulary, `cup`); abbreviations
  (`g`, `tbsp`, `fl oz`, `lbm`, …) and the count display `x` are unchanged (invariant 13).
  Quantity exactly 1 stays singular; every other quantity, fractions included, is plural.
- Stored unit columns and API payloads are unchanged (invariant 6); `unitLabel` for option
  lists stays singular unless the plan says otherwise.
- The canonical round-trip tests (`backend/tests/test_recipe_draft_roundtrip.py`,
  `test_canonical_recipe.py`) pass with plural output. All suites green.

**Test-suite deltas.** `format.ts` unit tests (1, 2, 0.5, `x`, abbreviations);
`test_canonical_recipe.py` rows for `2cups`/`1cup`; affected RecipePanel and Pantry Vitest
text assertions.

**Open risks / decisions.** (a) Whether `lbm`/`ozm` should display as `lb`/`oz` (a separate
display question, not pluralization). (b) "On ingest" means the review screen's display of
draft amounts (F24) and the canonical text; the draft's `unit` stays the enum value.
(c) The recipe panel shows amounts through `formatRecipeAmount`, and both the import review and the
panel's unit list show unit words, so all three follow the one rule or say why not.

---

## F53 — Prep-word extraction in the recipe parser · Phase 5 · Effort M · (added 2026-12-14)

**Goal.** Prep words stop blocking catalog matches: leading prep words (`freshly ground
pepper`, `chopped fresh parsley`) leave the ingredient name, and comma-part prep and
temperatures (`butterflied`, `pounded to 1/4-inch thickness`, `800g water, 90F`) leave the
qualifiers; both move to the line's `modifiers` (DD-10: kind belongs to the Ingredient, prep
to the line) ([Feature list](#feature-list-intake-record)). Owner request, 2026-12-14
(ledger `dd-261214-097`; `plans/recipe-format/recipe-format.md` *Fold-back intakes* 7).

**Rank rationale.** Improves every source's catalog identification (fewer
`UNMATCHED_INGREDIENT` lines to fix in review), so it follows F25
and precedes F51 and the other sources.

**Dependencies.** None (the parser and spec shipped with F23, #72). It runs after F25 by
order.

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline**. Verify (run from `backend/`):
- `grep -n "^_PREP_WORDS\|^_PREP_PREPOSITIONS" services/recipe_draft.py` hits both; the
  prep words (26, including `freshly`) are checked only against comma parts after the name.
- `.venv/bin/python -c "from services.recipe_draft import _parse_ingredient_line as p; d=p('2 chicken breasts, butterflied, pounded to 1/4-inch thickness'); print(d.name, d.qualifiers, d.modifiers)"`
  prints `chicken breasts ['butterflied', 'pounded to 1/4-inch thickness'] None`; the same
  for `1 tsp freshly ground pepper` gives name `freshly ground pepper`, and `800g water, 90F`
  gives qualifiers `['90F']`.
- `grep -n "butterflied\|freshly ground pepper\|chopped fresh parsley" tests/recipe_ingest_samples.py`
  hits the Lemon Chicken fixture lines.

**Expected end state** (repo-checkable):
- A prep vocabulary (words, participles such as `butterflied`/`pounded`/`ground`, and
  temperatures such as `90F`/`200°C`) in `services/recipe_draft.py`; leading prep words are
  removed from `name` and comma-part prep from `qualifiers`, both landing in `modifiers` in
  written order, with the `;` tail still last (spec §3 *Qualifiers vs modifiers*).
- Never drop holds: every word removed from `name` or `qualifiers` appears in `modifiers`.
- `docs/recipe-format.md` §3 is updated in the same PR, and the schema snapshot and
  `RecipeDraftTypes.ts` too if a field changes (spec §9); the worked examples (§8) and the
  snapshot-backed fixture expectations are regenerated.
- Catalog identification (§3 *Catalog identification*) and ref-name matching (rule 9's
  suffix names, which derive from `name`) are re-checked: the Lemon Chicken roundtrip
  assertions in `tests/test_recipe_draft_roundtrip.py` are updated deliberately, not
  loosened.
- All suites green.

**Test-suite deltas.** `test_recipe_draft.py` rows for leading prep, comma-part prep,
temperatures, a name that is only prep words (kept, flagged), and a non-prep word that looks
like one; roundtrip and contract test updates.

**Open risks / decisions.** (a) A name word that is identity, not prep (`ground beef`,
`crushed tomatoes`, `smoked paprika`): the vocabulary needs exceptions or a catalog check
first. (b) Leading-word stripping changes ref names, so a step's mention may stop or start
matching (`REF_NAME_PARTIAL`). (c) LLM adapters (F25+) may do this themselves; the
deterministic rule stays the fallback.

---

## F55 — Grocery list follows the plan · Phase 3 · Effort M · (added 2026-12-30)

**Goal.** Generating the grocery list also takes off what is no longer needed ([Feature
list](#feature-list-intake-record)). Today it only adds: when a meal is cleared or swapped (F36, #88)
or a recipe line is lowered or removed (F38, #89), what they put on the list stays there, also after
the next generate, until someone deletes it by hand. What the user typed, and what is checked off, is
never touched (owner, 2026-12-29).

**Rank rationale.** First of the Phase 3 features. The phase promises a correct list, and this is the
one item that repairs a wrong one; since F36 and F38, clearing a meal and editing a recipe take a few
taps, so it will come up more. It goes before F41, which adds to the same result and would otherwise be
reworked. F37 and F39 only edit recipes and wait for nothing here. F16 never waits on it.

**Dependencies.** None open: the engine (F12, #49), the tab (F13, #56), clearing (F36, #88) and the
line editor (F38, #89) have shipped.

**Sizing.** 5/14 (surfaces 1 — API and UI: `backend/services/grocery_generation.py`,
`backend/routers/grocery_items.py`, `backend/models/grocery_list_item.py`,
`frontend/components/Groceries/_Groceries.tsx`, `frontend/types/MealPlanTypes.ts`, unknowns 0, data 2 —
deletes stored list lines, gates 0, test-infra 0, coupling 2 — changes the F12 contract, capabilities 0)
→ **M**; split check pass. Scored 2026-12-30 at `e668bfa`.

**Assumed starting state** = **Baseline** plus the F12–F14, F36 and F38 contracts. Verify:
- `grep -n 'kind: Literal' backend/services/grocery_generation.py` hits `"create", "raise", "reset"`:
  no write lowers or deletes a line.
- `grep -n "source" backend/models/grocery_list_item.py` hits the only thing a line remembers about
  where it came from, `generated` or `manual`: no week, meal or recipe.
- `grep -n "Nothing to buy for this week" frontend/components/Groceries/_Groceries.tsx` hits.

**Expected end state** (repo-checkable):
- `POST /grocery_items/generate` lowers an unchecked `generated` line to what is still needed and
  deletes it when nothing is. A second run changes nothing. No schema change.
- A line that another planned week still needs stays, whichever week is on screen.
- A `manual` line and a checked line are never changed or deleted by this, nor is the pantry; a line
  checked off or edited while a generate runs survives it.
- A line whose need cannot be worked out stays: an amount of its ingredient that does not convert, or a
  Product no longer linked to an ingredient.
- The result names every line lowered or taken off, and the Groceries tab shows them until dismissed,
  including those its store filter hides.
- "Nothing to buy for this week." never stands above lines still to buy, and the message says which week
  it is about. All suites green.

**Test-suite deltas.** Pytest for a cleared meal, a swapped one, a lowered and a removed recipe line, two
recipes sharing an ingredient, another week's need, whole containers, several lines for one ingredient,
an amount that does not convert, manual and checked lines, a check-off during a run, and a second run;
Vitest for the notice and the message.

**Open risks / decisions.** Facts first: one line serves every recipe and week that needs the ingredient,
so a line can only be compared with a new sum. A quantity edit or a manual re-add makes a `generated`
line `manual` for good; a `manual` line that was checked off and then reset by a generate is `generated`
from then on. Held for the owner, with the recommended answer:
(a) When: at the next generate (recommended; clearing a meal says nothing about groceries today and can
still be undone), or at once when the plan changes.
(b) Lower an amount too, or only take off lines nothing needs (recommended: lower too).
(c) Other weeks: keep what any planned meal from this week on needs (recommended: no schema change, and it
errs towards keeping), or remember which weeks were generated, which needs a new table. Looking only at the
week on screen would delete another week's groceries.
(d) Take lines off at once and name them (recommended: a generate brings back what the plan needs again),
or list them first and ask.
(e) A line whose amount the user edited and that nothing needs any more: leave it and say so
(recommended), or leave it silently.
For the plan: (f) the loader reads only the week's ingredients and their Products, so it must also load
those of every `generated` line. (g) The need minus pantry stock and `manual` lines is what `generated`
lines must cover; with several of them for one ingredient (two Products, or a Product and the ingredient),
choose which goes first. A Product line counts whole containers, so lower it only by whole ones. (h) The
delete must be conditional (`checked = 0` and still `generated`), because deleting a line cascades its
`pantryrestock` record and with it the Undo of a check-off. (i) Deleted lines need their names in the
result, since the tab can no longer look them up. (j) `sufficient` is true when a run writes nothing
and finds no manual conflict or unresolved amount, so it says nothing about lines already on the list; stores only sort and filter and play no part.

---

## Dependencies & couplings (remaining work)

```
Planner:        ★ F35                                (independent; Phase 6 per-user split)
Groceries:      F55                                  (Phase 3; same generate result as F41, so one at a time)
Recipes:        F37 ··► F41                          (Phase 3 substitutes, then the grocery suggestions)
                F39                                  (Phase 3 step editor; same modal as F37)
Day notes:      F15                                  (independent; Phase 6, runnable anytime)
Planner UX:     F21                                  (independent; Phase 6, runnable anytime)
Users:          F22                                  (independent; Phase 6, runnable anytime)
Deployment:     F16 ──► F17                          (Phase 4; F54 merged, #86; F16 waits on homelab#F4 and homelab#F17,
                                                      F17 on homelab#F6)
                F16 ──► [human gate: iOS + Android scan at meals.milarachi.app, LAN + cellular]
                F16 ──► F42                          (login; cond: public-tier hosting decision + Cloudflare Tunnel)
Ingestion:      F25 (text; cond: Anthropic API key)  (Phase 5; the draft contract F23 #72 and the seam F24 #81 merged)
                  ··► F26 (URLs), F27 (videos), F28 (photos)   (soft: its Claude client)
                F51                                  (source-URL tracking strip; coupled with F26, F27)
                F48                                  (optional Recipe columns; recipe-table rebuild, last)
                F53                                  (prep-word extraction; independent, after F25 by order)
                [human gate, still open from F24: paste → review → save on a real phone]
Recipe polish:  F52                                  (Phase 6 unit plurals; independent)
```

- **Hard chains:** F16 → {F17, F42}.
- **Soft preferences:** F15, F21, F22, F35, F37, F39, F48, F51, F52, F53 and F55 are free-floating and
  can run while F16 waits on `homelab`. F35 is ★FOCUS (owner, 2027-01-01) and F16 is next; no ingestion, recipe, grocery or
  planner feature gates it. F41 prefers F37 first (recipes need substitutes). F26–F28 prefer F25
  first, for its Claude client.
- **Couplings to honor (mobile UI):** Pantry and Utilities rows keep edit and delete in
  `SwipeableRow`, never as visible buttons; the Groceries tab keeps its buttons by owner decision
  (2026-12-13), delete with Undo included. F44's harness must keep running once F42 adds
  Cloudflare Access (F42's development setting), and once F16 removes `dev:lan` (the harness
  uses plain `npm run dev` behind the `/api` proxy). Every later UI feature may add F44 specs
  for its own screens.
- **Couplings to honor (ingestion):** F23's draft contract (#72, `docs/recipe-format.md`) is the
  one shape every source adapter returns and the import (F24, #81) saves; a source needing a new
  field amends the spec in its own PR (spec §9). Saving goes through the existing recipe POST
  (`recipeIngredients`, invariant 7), and any new `Recipe` column (source URL, servings, times,
  image) needs a recipe-table rebuild script (invariants 2–3), which F17's deploy script then runs.
  A sidecar extractor (F27, possibly F26) joins F54's compose file and `milarachi-factory`'s memory
  budget. Every API key comes from the host environment, never the repo, and missing keys degrade
  to the deterministic parser or manual entry (ROADMAP *External dependencies*). F53 changes the
  F23 draft output (names, qualifiers, modifiers), so it amends `docs/recipe-format.md`, the schema
  snapshot if a field changes, and its own tests in one PR (spec §9), and it re-checks catalog
  identification and ref-name matching. F48 is that recipe-table rebuild script (invariants 2–3,
  and 12 for `recipeingredientlink`); after it, the import's save writes the columns instead of
  folding them into `notes`. F51's URL helper must cover the `url` and `video` sources F26 and F27
  produce; whichever of them lands second wires it in.
- **Couplings to honor (recipes):** F37 and F39 both edit the recipe edit modal (`EditRecipeModal/`)
  and `backend/routers/recipes.py`; run them one at a time. Line ids are the contract between them:
  substitutes and instruction `ref`s both point at `RecipeIngredientLink.id`, so no save may delete
  and re-add a kept line. F37's live swap edits `RecipePanel/`, which F21 also touches. F41 extends
  the generate result that the Groceries tab renders.
- **Couplings to honor (planner):** F35 changes how a pick writes rows (through `slotWrites.ts`:
  replace, never stack) and splits the grid's cells; it keeps the leftover offer and labels working
  and never runs in a parallel worktree with F15. F15 also edits the planner grid
  (`frontend/components/MealPlanner/MealPlanGrid/`), whose day cells now hold a weekday and
  an `M/D` line (F33, #69); keep the leftover labels and offer (Baseline). F15 lowers
  invariant 4's expected-skip count to zero. F21 edits the planner's panel wiring
  (`_MealPlannerFunctions/`, `MealSelectionPanel/`, `RecipePanel/`); F15's Days-cell editor
  must count as "inside" if it lands second. The planner's week is selectable (F33, #69):
  every planner feature reads the `week` prop, never "today's Sunday". F15's notes fetch
  keys on `toDateKey(week.start)` with the same ticket guard as the meal-plan fetch and
  clears in the week-change effect; new panels close on a week change; new dialogs carry
  `aria-modal`; and F21's outside-click must not treat the week arrows as outside a panel.
- **Couplings to honor (users):** F22's user-table rebuild joins the scripts F17's deploy
  script runs after its pre-deploy backup; if F22 lands after F16, it runs first against
  `milarachi-factory`'s `M4I.db`. Invariant 8's broadcast relies on F22's "never zero users".
- **Couplings to honor (catalog):** the pantry table's rows (`_Pantry.tsx`) carry F13's "Add
  to Grocery List" (#56), F10's "Attach barcode" (#61) and F32's product edit (#67); keep all
  three working.
- **Couplings to honor (grocery):** every grocery feature keeps the rules in Baseline *Interfaces*
  (and, while they remain, the F12–F14 contracts): one line per Product/Ingredient; generation
  writes only `generated` lines and never an unchecked `manual` one; only a PUT whose `checked`
  changes restocks or reverses. F55 and F41 both extend `plan_generation`, the generate result and the
  Groceries tab's notices: never in parallel, and F55 first by order. Sort and filter come from `product.store_id`/`storeOrder`. The
  tab's delete and qty edit (F34, #82) never send `checked`, and share the tab-wide row lock.
- **Couplings to honor (API clients):** every new client (e.g. F15's `DailyNoteAPI`) keeps
  invariant 10.
- **Couplings to honor (deployment):** `homelab`'s `app` Caddy snippet is the production form of
  invariant 10's dev proxy, so both strip `/api` the same way. F18/F7's table-rebuild
  scripts and F29's recipe/mealplan rebuild are what F17's deploy script runs after its pre-deploy
  backup, so they must stay idempotent and back-up-gated. After F16, the authoritative
  `M4I.db` is `milarachi-factory`'s (rollout §6), and invariants 1 and 3 apply there first. F16 and
  F17 depend on `homelab` work this repo cannot change; a mismatch is reported, not
  patched here. F42 adds sign-in in front of the same site and needs a tunnel from `homelab`;
  F17's health check must keep working behind it (loopback), whichever lands second.

---

## History policy

This file is **forward-looking**. Once a feature's PR is verified merged and the Baseline
and invariants absorb its contract, its row and section are deleted. History survives here
only where it stops a future session from re-treading settled design space: Standing
invariants, kept contracts, deferred follow-ups and (only if the project ever had to
renumber) an ID map. Everything else, including how ★FOCUS moved and which reconcile
did what, is git's job.
