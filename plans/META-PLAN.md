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

**★FOCUS: `F50` — Fix duplicate React key in InstructionsListItem** (runnable now; branch
`feature/instruction-ref-keys`). Owner decision, 2026-12-13: the recipe-ingestion MVP (ROADMAP
Phase 5) is the focus, pulled ahead of Phase 4 by choice, not by dependency; F50 runs before
F24 (owner, 2026-12-14) because F24's saved recipes will contain double refs. See *Shortest
path to the focus feature* below.

ROADMAP Phase 3 is active and its grocery chain (F11–F14) is closed; the remaining work, by
phase and order, is the Backlog summary below, and its shape is the diagram under
*Dependencies & couplings*. F16 (Phase 4 go-live) waits only on the external `homelab` step 1
(`milarachi-factory` bootstrap). F50 runs before F24 (owner, 2026-12-14). Phase 4's
kiosk mode and PWA work, and the rest of Phases 5–6, get F-IDs through `/new-feature` when they
come up.

**Shipped work is recorded by git**, not tabulated here (`gh pr list --state merged`,
`git log --oneline main`). What each merge left behind that still matters lives in the
Baseline, the Standing invariants and, only where a remaining feature targets it, the
Completed-feature contracts below.

### Shortest path to the focus feature

The recipe-ingestion MVP is ROADMAP Phase 5's exit criterion: a paste → review → save round
trip on a real phone. The draft format and wire contract shipped with F23 (#72), and the
Playwright visual harness that checks F24's phone-first review screen on phone and kiosk
viewports shipped with F44 (#74; `npm run e2e`, Completed-feature contracts); what remains is
three features, 6 points in all, with no open prerequisite in this repo:

1. **F50** (S, ★FOCUS, soft for F24): key `InstructionsListItem`'s ref converters by segment
   index, so a saved step with two refs to one line does not collide on React keys. Runnable
   now; placed before F24 by owner decision (2026-12-14), because F24's saved recipes will
   contain such double refs. ★FOCUS passes from F50 to F24.
2. **F24** (L): the draft review → save flow and the extractor seam, on F23's shipped draft
   contract, checked with F44's harness as it is built. Runnable now; it waits for F50 by owner
   order, not by dependency.
3. **F25** (M): pasted text through a Claude-backed parser. Needs F24, and `cond:` an Anthropic
   API key in the backend's environment. Without the key, `/recipe/draft` falls back to the
   deterministic parser, so the round trip still works, but not LLM-backed.

Off the MVP path: F24's soft preferences F38 and F39 (its review screen reuses their editors
only if they have landed), the other sources F26–F28, and the share-sheet entry, which needs
Phase 4's PWA (F24 risk (d): entry is in-app until then). F16 is not needed either: the phone
check runs over `dev:lan` (Phase 2.5). Nor are the 2026-12-14 ingestion follow-ups F53 and
F51 (after F25) or F48 (last). The Backlog summary puts F50 → F24 → F25 first, so
`/run-feature` with no F-ID takes them in order, and ★FOCUS moves down this chain at each
fold-back.

- **Do not** re-open a shipped feature's scope. Follow-up polish enters through
  `/new-feature` as a new F-ID; the shipped behavior is a Standing invariant.
- **Do not** start a superseded or gated feature; its row says why.

---

## Backlog summary (remaining work only)

| Order | Feature | Effort | Depends on | Phase |
|---|---|---|---|---|
| ★ 1 | **F50** — Fix duplicate React key in InstructionsListItem (key by segment index) **[FOCUS]** | S | — | 5 |
| 2 | **F24** — Recipe draft review → save flow + extractor seam | L | soft: F38, F39, F50 | 5 |
| 3 | **F25** — Ingest source: pasted text (LLM parser) | M | F24; cond: an Anthropic API key available to the backend from the environment, never the repo | 5 |
| 4 | **F53** — Prep-word extraction in the recipe parser | M | — | 5 |
| 5 | **F51** — Strip tracking params from recipe source URLs | S | F24 | 5 |
| 6 | **F45** — Mobile layout fixes: Pantry rows + Utilities pane | S | — | 4 |
| 7 | **F46** — Swipe to edit/delete on touch (Pantry + Utilities) | M | F45 | 4 |
| 8 | **F47** — Mobile-viewport audit of the remaining screens | M | — | 4 |
| 9 | **F34** — Grocery line delete (delayed, with Undo) + qty edit | S | — | 3 |
| 10 | **F36** — Clear a planned meal + replace-on-swap + stacked-slot cleanup | M | — | 3 |
| 11 | **F38** — Recipe ingredient-line editor (create + edit) | M | — | 3 |
| 12 | **F37** — Substitute swap UI (manage in the modal, swap in the open recipe) | M | F38 | 3 |
| 13 | **F39** — Recipe instruction editor (create + edit) | M | F38 | 3 |
| 14 | **F41** — Grocery substitute suggestions on generate | M | soft: F37 | 3 |
| 15 | **F43** — Distinct default store color (palette, duplicate hint) | S | — | 3 |
| 16 | **F15** — Per-day planner notes in the Days column | M | — | 6 |
| 17 | **F35** — Per-user meals in the planner (split slot) | M | soft: F36 | 6 |
| 18 | **F16** — Household deployment at `meals.milarachi.app` | L | homelab#P2 (rollout step 1: Caddy, poller, backups on milarachi-factory) | 4 |
| 19 | **F42** — Login: Cloudflare Access sign-in + public access through a tunnel | M | F16; cond: a stronghold hosting decision moves meals to the public tier, and a Cloudflare Tunnel runs on milarachi-factory | 4 |
| 20 | **F17** — Deploy-on-merge (CI + poller deploy script) | M | F16 | 4 |
| 21 | **F21** — Planner outside-click via React refs | S | — | 6 |
| 22 | **F22** — Permanent founding user | M | — | 6 |
| 23 | **F49** — Recipe-panel unit toggle (line + every ref, partial amounts included) | M | soft: F24 | 6 |
| 24 | **F52** — Pluralize unit words in display | S | — | 6 |
| 25 | **F26** — Ingest source: recipe website URLs | M | F24; soft: F25 | 5 |
| 26 | **F27** — Ingest source: cooking videos | L | F24; soft: F25 | 5 |
| 27 | **F28** — Ingest source: photos / screenshots | M | F24; soft: F25 | 5 |
| 28 | **F48** — Optional Recipe columns for F23's draft-only fields | M | F24 | 5 |

**Effort tally (remaining).** 52 pts (S=1 / M=2 / L=3 / XL=5). Each Effort is derived
from the feature's **Sizing** line (score → effort per
/home/rmila/Code/_STRONGHOLD/example/ROADMAP-META-PLAN-PROMPT.md §4.1; a range's Effort is its
bolded band); an unscored line's Effort is its intake estimate. Re-score at the planning step,
not on every reconcile.

---

## Feature list (intake record)

**Next F-ID:** `F54`

Each line keeps the owner's request as it was raised; the decisions taken at intake and
any later amendments live in the feature's own section.

**Superseded, never built:** F2–F5 (the per-week grocery chain, added 2026-10-10) were
superseded on 2026-10-13 by the owner's grocery v3 redesign and are replaced by F11–F14
(F2 → F11, F3 → F12, F4 → F13, F5 → F14). F6 (catalog reshape I, added 2026-10-13) was
split on 2026-10-15 into F18, F19 and F20. F9 (recipe abbreviation + meal-plan leftovers,
added 2026-10-13) was split on 2026-10-21 into F29 (schema) and F30 (UI) after scoring 7/14 → L
with Data 2 (§4.2). These IDs are retired, never reused.

- [ ] **F15** (added 2026-10-13): capture free-text notes about each day that will help inform what recipes to select for the mealplan. For example, if a user adds a note 'Kids have soccer this evening' then they may select a less involved recipe for that day's dinner. notes should be displayed within the corresponding 'Days' column cell.
- [ ] **F16** (added 2026-10-14): Household deployment at meals.milarachi.app. Run meals4irl on the household Pi 5, following the hosting decision `_STRONGHOLD/decisions/2026-10-11-milarachi-app-hosting.md`: Caddy serves the built frontend and proxies /api to uvicorn on loopback, stripping the prefix (F1's contract, with no VITE_API_BASE_URL needed); uvicorn runs in a Docker container; M4I.db moves to the Pi using an online backup, with a verified restore; Caddy gets a Let's Encrypt certificate via Cloudflare DNS-01, and the name is reachable over Tailscale; the hostname m4i gives a plain-http m4i.local fallback; retires F1's self-signed certificate for phone use. Exit check: camera scanning on iOS Safari and Android Chrome via https://meals.milarachi.app, both on the LAN and over cellular.
- [ ] **F17** (added 2026-10-14): Deploy-on-merge for meals4irl, split from F16: a GitHub Actions test job, and the per-app deploy script the `homelab` poller runs (pre-deploy online backup, migrations, `/api/healthz` check, roll back to the previous image), per the rollout record §3.
- [ ] **F21** (added 2026-10-19): DOM-ID-based outside-click detection.
- [ ] **F22** (added 2026-10-19): empty-state UI for users.
- [ ] **F24** (added 2026-10-19): Consider leveraging RecipeExtractor Developer API (https://recipeextractor.com/) or sleeper/recipe-extractor repo (https://github.com/sleeper/recipe-extractor) as the ingestion tool, and then transformation into standardized format within meals4irl.
- [ ] **F25** (added 2026-10-19): Recipe ingestion source: pasted text (split from F23's intake), an LLM-backed parser replacing the deterministic `/recipe/draft` stub.
- [ ] **F26** (added 2026-10-19): Recipe ingestion source: recipe website URLs (split from F23's intake).
- [ ] **F27** (added 2026-10-19): Recipe ingestion source: cooking videos such as YouTube, Instagram Reels and TikTok (split from F23's intake).
- [ ] **F28** (added 2026-10-19): Recipe ingestion source: photos and screenshots of recipe cards, cookbook pages and screens (split from F23's intake).
- [ ] **F34** (added 2026-12-07): Grocery line delete with Undo, plus qty edit, on the Groceries tab. Every line gets a delete action that calls the existing DELETE /grocery_item/{id}; delete runs at once with no confirmation and offers a 15 s Undo, matching F13's check-off pattern, sharing the tab's one status region and lock (a newer action replaces the Undo; Undo is disabled while a request is in flight); Undo restores the line exactly and is never a "buy again" re-add. Inline qty edit through PUT /grocery_item/{id}; a qty the user sets is never overwritten by regenerate (the F12 contract's rule for user-set lines). Deleting never restocks, never reverses a restock and never touches the pantry. Phase 3, effort S; ordered right after F14 and must not gate F16.
- [ ] **F35** (added 2026-12-09): Per-user meals in the planner: wire the stub "Separate Meals" button (MealSelectionPanel/SplitMealButton.tsx, which today only opens the create-recipe modal) so a day-meal slot can hold a different recipe per user. A split cell renders one sub-cell per user (name or initial plus recipe, kind color); an unsplit cell keeps today's single shared view. Toggling back to shared asks which recipe to keep and collapses to one recipe for every user. No schema change expected (MealPlan rows are already per user; invariant 8's broadcast stays the default for shared meals); per-person serving scaling stays out of scope; F30's leftover offer must handle a split dinner (leftovers only for that recipe's users). Phase 6, effort M.
- [ ] **F36** (added 2026-12-09): Clear a planned meal from its day-meal cell: a "Clear Assigned Meal" button in the meal selection panel, shown only when the selected slot already holds a meal, deletes every row of the slot (date + mealOfDay, all users) through the existing DELETE /meal_plan/{id} (mealPlanAPI.deleteMealPlan, unused today), then refetches the week and closes the panel. Also fix the swap it rides on: Change meal (RecipePanelHeader ⇄) → picking a recipe for an already-filled slot replaces that slot's rows instead of adding to them (today handleMealSelect only POSTs and the mealplan table has no unique constraint, so a swapped slot holds both recipes and grocery generation counts both). Clearing a Dinner never touches the leftover Lunch it created; clearing never edits the grocery list. Per-user clearing waits for F35. Phase 3, effort S; no backend change expected; must not gate F16.
- [ ] **F37** (added 2026-12-10): Substitute swap UI: show, add and remove a recipe line's substitutes inside the recipe create/edit page, per line, not on a separate screen. The picker is a dropdown that excludes the line's own ingredient. GET /recipe/{id} carries each line's substitutes with their qty and unit, so a cook who has the recipe open can swap live based on what is actually in the kitchen; substitutes stay hidden unless the user chooses to see and swap them.
- [ ] **F38** (added 2026-12-10): Edit recipe lines after creation: ingredient lines become editable when a recipe is edited, updated in place so each keeps its id and its substitutes.
- [ ] **F39** (added 2026-12-10): Recipe instruction editor, split from F38's intake: add, change, reorder and remove a recipe's instruction steps, with their ingredient references, in create and edit.
- [ ] **F41** (added 2026-12-10): Grocery generation uses substitutes.
- [ ] **F42** (added 2026-12-10): Capture the need to add login. Likely we can implement a similar Cloudflare methodology as `chores4irl`, serving only to authorized users.
- [ ] **F43** (added 2026-12-13): default selected color should update to one that does not match an already-existing store color after the user adds a store. No two stores should have the same color unless the user explicitly re-assigns it to the same color.
- [ ] **F45** (added 2026-12-13): the mobile UI needs cleaning up; Pantry buttons overlap or kick text to separate lines. Buttons overlap text on Utilities pane.
- [ ] **F46** (added 2026-12-13): On mobile and kiosk, edit and delete behaviors should emulate swipes seen in `chores4irl`, rather than buttons that take up precious real estate.
- [ ] **F47** (added 2026-12-13): Mobile-viewport audit of the remaining screens (Meals planner, Groceries, scan flow, modals) with F44's harness.
- [ ] **F48** (added 2026-12-14): Optional Recipe columns for the F23 draft-only fields (recipeYield, times, multiple sources, ingredient/instruction groups, qtyMax/qtyText), chosen from docs/recipe-format.md's candidate-columns section and added through a table-rebuild script; until then F24 folds them into notes.
- [ ] **F49** (added 2026-12-14): Recipe-panel unit toggle while cooking: switching a line's unit (density-backed) changes it on the line and on every instruction ref across the recipe, including partial-amount refs (5 tsp line → 5/3 tbsp; its 0.5 tsp ref → 1/6 tbsp); one unit stays authoritative.
- [ ] **F50** (added 2026-12-14): Fix the duplicate React key in InstructionsListItem (key={resolvedRi.id}) when a step refs one line twice (partial usage, or two refs for a written range); key by segment index.
- [ ] **F51** (added 2026-12-14): Strip tracking query params (YouTube si=, utm_*) from recipe source URLs at ingest, and have review ask the user to confirm the stripped link still reaches the recipe/video; urls4irl has prior art.
- [ ] **F52** (added 2026-12-14): Pluralize unit words for every quantity except 1 on ingest and display (2 cups, 1 cup); stored units stay singular enum values.
- [ ] **F53** (added 2026-12-14): Prep-word extraction in the recipe parser: leading prep words stay in the ingredient name today ('freshly ground pepper', 'chopped fresh parsley'), and comma-part prep and temperatures land in qualifiers ('butterflied', 'pounded to 1/4-inch thickness', '800g water, 90F'), which blocks catalog matches; add a prep vocabulary (including temperatures) that moves them to the line's modifiers (DD-10: kind belongs to the Ingredient, prep to the line).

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
| **F24 — Recipe draft review → save** | pending | `feature/recipe-draft-review` | — |
| **F25 — Ingest: pasted text** | pending | `feature/ingest-text` | — |
| **F26 — Ingest: website URLs** | pending | `feature/ingest-url` | — |
| **F27 — Ingest: cooking videos** | pending | `feature/ingest-video` | — |
| **F28 — Ingest: photos / screenshots** | pending | `feature/ingest-photo` | — |
| **F34 — Grocery line delete + qty edit** | pending | `feature/grocery-line-edit` | — |
| **F35 — Per-user meals (split slot)** | pending | `feature/planner-meal-split` | — |
| **F36 — Clear a planned meal** | pending | `feature/planner-clear-meal` | — |
| **F37 — Substitute swap UI** | pending | `feature/substitute-swap-ui` | — |
| **F38 — Recipe ingredient-line editor** | pending | `feature/recipe-line-editor` | — |
| **F39 — Recipe instruction editor** | pending | `feature/recipe-instruction-editor` | — |
| **F41 — Grocery substitute suggestions** | pending | `feature/grocery-substitutes` | — |
| **F42 — Login (Cloudflare Access)** | pending | `feature/access-login` | — |
| **F43 — Distinct default store color** | pending | `feature/store-color-default` | — |
| **F45 — Mobile layout fixes (Pantry + Utilities)** | pending | `feature/mobile-layout-fixes` | — |
| **F46 — Swipe to edit/delete on touch** | pending | `feature/swipe-row-actions` | — |
| **F47 — Mobile-viewport audit** | pending | `feature/mobile-audit` | — |
| **F48 — Optional Recipe columns (draft-only fields)** | pending | `feature/recipe-draft-columns` | — |
| **F49 — Recipe-panel unit toggle** | pending | `feature/recipe-unit-toggle` | — |
| **F50 — Duplicate React key in InstructionsListItem** | in-review | `feature/instruction-ref-keys` | [#76](https://github.com/4IRL/meals4irl/pull/76) |
| **F51 — Strip tracking params from source URLs** | pending | `feature/source-url-cleanup` | — |
| **F52 — Pluralize unit words** | pending | `feature/unit-plurals` | — |
| **F53 — Prep-word extraction** | pending | `feature/prep-word-extraction` | — |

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

## Baseline: the codebase as it exists today (`main` at #74 / `fe62286`)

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
owner), `GET /ingredient/{id}/convert`, `POST /recipe/draft` (`{rawText}` → the F23 draft, read-only),
`GET /recipe/{id}/canonical`, `GET /healthz` (503 when a dependency is unhealthy). Recipe
POST/PUT 409s name the cause (orphan FK, duplicate title or other); `PUT /recipe/{id}` returns
422 for an explicit null `title` or `recipe_kind_id` (null `abbreviation` clears it) and never
touches ingredient lines; `PUT /meal_plan/{id}` returns 422 for an explicit null `leftover`.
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
- `frontend/components/M4I.tsx`: tab shell (Meals, Pantry, Groceries, Utils). It owns the
  planner's selected week (`hooks/usePlannerWeek.ts`; math and labels in `lib/weeks.ts`) and
  passes it as `week`, so every planner feature reads `week.start`, never "today's Sunday".
  `useIdleReset.ts` returns to the current week after 5 idle minutes, skipping the reset while
  an `[aria-modal="true"]` dialog is open. A successful generate switches to Groceries.
- `frontend/components/Groceries/` (`_Groceries.tsx`, `GroceryAddForm.tsx`,
  `RestockDialog.tsx`; pure helpers in `lib/groceries.ts`): the standing list. Ingredient-only
  and store-less lines sit on top; store lines sort by `storeOrder`, then store, product name
  and id; store filter chips. A product line's check-off is one `PUT` `{checked: true}`, which restocks its
  Product; a 15 s Undo (`UNDO_WINDOW_MS`) sends `{checked: false}`, which reverses it; every row
  action is locked while one is in flight. An ingredient line opens `RestockDialog` (containers
  bought, a Product picker with linked Products first, "New product" or "Check off only").
  Reorder is same-store up/down buttons. Manual add searches Products and Ingredients. Generate
  notices (`manualConflicts`, `reset`, `unresolved`) stay until dismissed. No line delete or qty
  edit in the UI (F34); `groceryAPI.deleteGroceryItem` exists but nothing calls it.
- `backend/services/grocery_generation.py`: the pure generation engine (no Session, no
  queries: `collate_needs`, `shortfall`, `availability_from`, `rank_products`,
  `plan_generation`); the generate route loads the rows, applies the writes and commits.
- `frontend/components/MealPlanner/`: planner grid, recipe panel, create-recipe modal; logic
  in `_MealPlannerFunctions/`. Previous/Next week arrows and "This week"; the grid's day cells
  show a weekday and an `M/D` line, and the Days cell's `onClick` is unwired
  (`// onClick={}`). The meal-plan fetch follows `week.start` with a ticket guard
  (`fetchSeqRef`); a week change closes the selection and recipe panels and clears the
  leftover and generate errors. `MealPlanCell` labels a leftover row "<abbreviation> LO" (the
  title when there is none). `_MealPlanGrid.tsx`'s `getMealPlan` shows only a slot's first
  row, so there are no per-user cells. `handleMealSelect` only POSTs: picking a recipe for a
  filled slot stacks it (`mealplan` has no unique constraint), and `deleteMealPlan` is unused.
  "Separate Meals" (`SplitMealButton.tsx`) only opens the create-recipe modal.
  `CreateRecipeModal` creates (POST) and edits (`recipeToEdit`: title, kind and abbreviation
  only, one `PUT /recipe/{id}`); it has no ingredient-line or instruction editing.
  **Leftover offer:** after a Dinner saves, `findLeftoverOffer` targets Lunch two days later
  for the dinner's users (`[user_id]`, or everyone for a broadcast), skipping users whose
  lunch is filled; `LeftoverOfferDialog` (on `ConfirmDialog`) offers one checkbox per user, and
  confirm POSTs a `leftover: true` Lunch each. The no-duplicate rule is client-side only.
  Outside-click detection uses `getElementById('recipePanelHeader')` (no element has that id);
  the meal-selection panel's `useOutsideClick` callback only logs.
- `frontend/components/shared/ConfirmDialog.tsx`: the app's one confirmation dialog
  (`role="alertdialog"`, `aria-modal`, z-50 above every modal, a `loading` state); it backs the
  leftover offer and the archive confirms (invariant 14).
- `frontend/components/Pantry/`: the pantry table (rows carry Edit, Archive (X) or restore,
  "Add to Grocery List", hidden while the Product has an unchecked line, and "Attach barcode"
  on a barcode-less Product); search, room filter with a "No room (N)" option. `ScanModal/`
  scans or picks a Product, or creates one (`ProductCreateForm.tsx`: optional store,
  ingredient existing / new / none); its "In Pantry" view offers "Edit product"
  (`ProductEditForm.tsx`). The row's pencil (`EditPantryItemModal`) edits qty, room, dates and
  the Product's store and ingredient (`ProductEditFields.tsx`, `lib/productSave.ts`).
  `AttachBarcodeModal.tsx` attaches a scanned code or moves it from its owner.
- `frontend/components/Utils/`: users and recipe kinds (`_Utils.tsx`), `RoomManager`,
  `StoreManager` (color swatches, native color input, `DEFAULT_STORE_COLOR` as both
  `useState` initialisers, inline edit and delete confirm); each row has Edit/Delete (X)
  buttons. `usersAPI.deleteUser` exists with no UI.
- `backend/services/recipe_draft.py`: the recipe draft format (spec `docs/recipe-format.md`)
  and its deterministic parser behind `POST /recipe/draft`: the camelCase draft models
  (`RecipeDraftRequest.rawText`, 50k cap; `RecipeDraftResponse` with sources, grouped
  ingredient lines with ranges and an `alt` measure, `text`/`ref` steps by
  `ingredientIndex`, and 11 warning codes), `parse_recipe_draft(raw_text, catalog=None)` (pure)
  and `load_catalog(session)` (a read-only `Ingredient` select the route passes in for catalog
  identification). The schema is pinned by `backend/tests/snapshots/recipe_draft_schema.json`;
  the TS mirror is `frontend/types/RecipeDraftTypes.ts`. `services/canonical_recipe.py`
  renders canonical text that the parser reads back (round-trip tests, owner-recipe
  fixtures). No frontend calls `/recipe/draft`.
- `vite.config.ts` (also Vitest's config, no `test.include`): the `/api` proxy (invariant
  10); mode `lan` (`npm run dev:lan`) adds the LAN bind, `@vitejs/plugin-basic-ssl` and a
  startup warning, pinned by `frontend/__tests__/viteConfig.test.ts`. `npm run dev:all`
  runs uvicorn beside Vite.
- Playwright visual harness (`npm run e2e`): root `playwright.config.ts` and `e2e/` (specs,
  `e2e/support/`: `layout.ts`, `app.ts`, `known-defects.ts`, `start-backend.sh`), type-checked
  through `shared/tsconfig.e2e.json` and linted; Vitest does not collect it. Projects `setup`,
  `iphone-webkit`, `android-chromium` and `kiosk-chromium`; the backend runs on a throwaway
  seeded database under the gitignored `tmp/e2e/` through `M4I_DB_PATH`, and captures land in
  the gitignored `e2e-results/`, cleared at the start of every run.
- `backend/scripts/`: `migrate_unit_strings.py` (value-normalizing template, shared
  `assert_recent_backup` gate) and the rebuild scripts `rebuild_product_table.py` (template),
  `rebuild_pantryitem_table.py` and `rebuild_recipe_mealplan_tables.py`; all idempotent and
  no-ops on the live DB. `app.py`'s `instantiate_db_users` seeds Emily and Rehan.

**Tests & CI.** Backend 1037 passed / 5 skipped (the deferred DailyNote contracts in
`backend/tests/test_deferred_features.py`); frontend 54 files / 809 tests; typecheck and
lint at zero; `npm run e2e` green (67 tests, five of them expected failures: the
`kind: 'layout'` entries of `e2e/support/known-defects.ts`). The Project facts `Verification`
row does not run `npm run e2e`; UI features run it. No CI workflow and no `.github/`; `main` is protected and changes land by PR.

**Deployment.** None. Dev only: uvicorn on `localhost:8000`, Vite on `localhost:5173`
(`dev:lan` scanning verified on iOS Safari and Android Chrome). No login, no Dockerfile.
The backend reads two environment variables: `SQL_ECHO` and `M4I_DB_PATH`
(`database.resolve_sqlite_path`: unset or blank means `backend/M4I.db` beside `database.py`;
otherwise a literal path, which the Playwright suite points at a throwaway file). The
migration and rebuild scripts in `backend/scripts/` ignore `M4I_DB_PATH` and always act on
`M4I.db` in the current directory. The Vite dev server's root is the repo root, so it serves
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

**F11 — Standing grocery list: model + API** (#39). Targeted by F34 (deletes lines and
edits their qty). The contract:
one `grocerylistitem` row per Product or Ingredient (exactly one target, each unique,
`ON DELETE CASCADE`). A product line's `qty` counts containers and its `unit` is null. An
ingredient line's `qty` is an amount in its required `IngredientLineUnit` (mass | volume |
`ea`). `checked` means bought and hidden from the default list. **`source` records who owns
the quantity.** `manual` lines (created by `POST /grocery_item`, or any PUT that sets `qty` or
`unit`) are never written by generation while unchecked (a checked line with a positive
shortfall is reset as `generated`; see the F12 contract). A PUT of `checked` alone leaves
`source` unchanged, and the API never writes `source` directly. A manual re-add of an
existing line unchecks it and sets its `qty`/`unit` to the posted values, never summing. A
checked line keeps its Product/Ingredient's unique slot. List responses embed the Product
(`store_id`, `storeOrder`) and the Ingredient. Routes and 409/422 behavior are as in Baseline
*Interfaces*. A rebuild of `product` or `ingredient`
must keep invariant 12.

**F12 — Grocery generation engine** (#49). Targeted by F41 (adds substitute suggestions to
the result) and the recipe-sufficiency views (Deferred follow-ups; they reuse the shortfall
function). The contract: `POST /grocery_items/generate?start_date=YYYY-MM-DD` (required; a
7-day half-open window from `start_date`, Sunday not enforced; 422 when missing or
malformed; a UNIQUE race with a concurrent write is a 409 with the retry hint) returns
`GroceryGenerateResult {lines, manualConflicts, unresolved, sufficient, reset}`. Generation
is a diff: shortfall = the week's needs − listed pantry stock − unchecked list lines, with a
shared (broadcast) meal counted once and `leftover` meals and "to taste" (null `qty`) links
skipped. It never modifies an unchecked `manual` line, which it reports in `manualConflicts`
(`qty`, `neededQty`, `unit`) instead, and apart from the reset below it never lowers or
deletes a line. A checked line with a positive shortfall is unchecked and reset to the
shortfall as `generated`, and is listed in both `reset` (ids) and `lines` (every line
written); a checked line with no shortfall stays as it is. Product targets: the first
Product, ranked by its latest `PantryItem.lastStocked` (listed or archived rows) then `id`
desc with never-stocked Products after, that a need converts to; it gets whole containers,
at least 1 while a shortfall remains. Without one, an ingredient line takes the shortfall in
the existing unchecked line's unit, else in the base unit g / mL / `ea`, rounded up (`ea` to
a whole count, mass and volume to 2 decimals); differences are rounded to 4 decimals so
conversion drift adds nothing. A need or stock amount that cannot convert goes to
`unresolved` (one entry per distinct `(ingredient_id, recipe_id, qty, unit, reason)`), never
silently dropped or stored as free text. `sufficient` is true only with no lines, conflicts
or unresolved entries. The pure, reusable functions live in `services/grocery_generation.py`
(`shortfall`, `availability_from`, `plan_generation`). **Bought lines** (F14, #68): a
checked-off line that restocked counts through the pantry it stocked. A bought ingredient
line still counts nowhere, so regenerating resets it while the plan needs it, when it was
checked off with "Check off only" or stocked with a Product not linked to its ingredient or
whose container unit does not convert (Deferred follow-ups).

**F13 — Groceries tab** (#56). Targeted by F34 (adds delete and qty edit to the same rows,
status region and lock) and F41 (adds a notice to the generate result). The contract: the
tab's check-off is one `PUT /grocery_item/{id}` `{checked: true}`, sent at once with no
confirmation; its Undo, offered for 15 s, is `PUT /grocery_item/{id}` `{checked: false}`.
Both go through `groceryAPI.updateGroceryItem` in
`frontend/components/Groceries/_Groceries.tsx`, which reloads the list (unchecked lines
only) afterwards and locks every row action while one is in flight. The check-off restocks
the pantry and its Undo reverses the restock (the F14 contract). The pantry row's "Add to
Grocery List" and the tab's manual add both `POST /grocery_item` (a re-add of a checked line
unchecks it and means buy again, never a restock reversal), and the generate action shows
the F12 result until dismissed. The tab neither deletes lines nor edits their qty (F34 adds
both).

**F14 — Restock on check-off** (#68). Targeted by F34 (adds delete and qty edit beside the
check-off) and F16 (its first start creates `pantryrestock`). The contract: `PUT
/grocery_item/{id}` takes request-only `restock_product_id` + `restockQty` (both or neither,
only with `checked: true`, never stored; 422 on a product line; an unknown Product is a 409). A
false→true change claims the line with a conditional `UPDATE … WHERE checked=0`, so only the
winner of a two-device race restocks, and in the same commit restocks: a product line its own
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
carries `restocked`, and `RestockDialog.tsx` shares `rowWritePending` and the row lock;
`ProductPicker` takes `isPreferred`/`disabled` and `ProductCreateForm` takes
`fixedIngredient`/`includePantryEntry`.

**F23 — Recipe ingest format** (#72). Targeted by F24 (renders and saves the draft) and F25–F28
(each source adapter returns it). The authority is `docs/recipe-format.md`; in brief:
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
snapshot and TS mirror in its own PR (spec §9, *Changing the contract*). An F24 save honors
spec §5/§6: draft-only fields are read-only and fold into `notes` until their columns exist,
except the `alt`, where review picks the stored measure; unmatched and unparsed lines are
resolved before save; removing a line re-indexes refs and turns a ref to it into text;
`POST /recipe` key mapping as in §6.

**F44 — Playwright visual harness** (#74). Targeted by F45 (fixes the Pantry and Utilities
defects and removes their entries), F46 (adds swipe specs), F47 (adds specs for the remaining
surfaces and owns the Meals entry) and, softly, F24 (checks its review screen with it). The
contract: `npm run e2e` (`playwright test`, `@playwright/test` 1.61.1) runs the root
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
that fixes it in `fixedBy`, validated at load. The current entries are five `layout` ones:
Meals on `iphone-webkit` (F47), Pantry on `iphone-webkit` and `android-chromium` (F45), and
Utilities on `iphone-webkit` and `android-chromium` (F45); there is no `load` entry. A fix
deletes its entry in the same PR. Screenshots go to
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
- **Visual-harness hardening** *(F44 push review, #74)*: type `KnownDefect.projects` as the
  project-name union (export a `PROJECT_NAMES` tuple from `playwright.config.ts`) so a
  misspelled project fails typecheck; reject an empty `projects` in `known-defects.ts`'s
  load-time validator; a unit check for `knownDefect` (a match, a no-match and the `load`
  branch); optionally drill `e2e/support/start-backend.sh`'s `realpath -m` guard by pointing it
  at `backend/M4I.db` (F44 left it untested on purpose and declined the test-suite delta: the
  path is a constant under `tmp/e2e/`, so it only catches a symlinked `tmp/e2e`); optionally
  have the `backend/scripts/` migration and rebuild scripts warn when `M4I_DB_PATH` is set
  (they act on `M4I.db`, not the override); optionally scope `@types/node` to the e2e program
  so app code under `shared/tsconfig.app.json` does not see Node globals (accepted as is in
  F44's DD-1); `e2e/support/layout.ts`'s clip walk follows the DOM tree, not the
  containing-block chain, to be fixed only on a real false positive. S. The light-color-scheme
  button rules found by F44's screenshots are F45 risk (c), not here.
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
  is now F16 + F17, following the 2026-10-11 and 2026-10-13 hosting decisions (Caddy with
  Let's Encrypt via Cloudflare DNS-01, not `tailscale cert`; rejected earlier:
  `cloudflared` ingress rules alone, since they do not rewrite paths, and FastAPI serving
  the bundle). Nightly restic → R2 backups of the online-backup snapshots are `homelab`'s
  (rollout record §4). Still without an F-ID: the kiosk experience (large-format planner,
  cook mode whose "mark cooked" decrement clamps pantry stock at zero and flags
  shortfalls, wake lock; hardware research in `plans/kiosk/research-kiosk-hardware.md`)
  and the installable PWA with the rest of the all-functions-on-mobile audit (its first
  slice, a layout audit with F44's harness, is F47; F45 and F46 are mobile usability fixes).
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
  the planner's week). Add `aria-modal` to them when next touched. The Groceries tab's
  "Nothing to buy for this week." copy does not say which week was generated. S.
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

## F16 — Household deployment at `meals.milarachi.app` · Phase 4 · Effort L · (added 2026-10-14)

**Goal.** The household's meals4irl runs on `milarachi-factory` (the Beelink mini PC) at
`https://meals.milarachi.app`: Caddy serves the built bundle and strips `/api` in front
of a loopback uvicorn container, the live `M4I.db` moves there, and phones scan over a
real certificate at home and over cellular ([Feature list](#feature-list-intake-record)).
Follows the 2026-10-11 hosting decision (names, TLS, private tier, app contract) and the
2026-10-13 rollout record (step 5; deployment rules §3). Intake decisions, owner,
2026-10-14: the backend runs in Docker per §3 (not a bare systemd unit); deploy-on-merge
is F17; `dev:lan` and the self-signed plugin are removed outright; meals4irl ships its
own Caddy site snippet, which `homelab`'s Caddyfile imports; `http://m4i.local/` serves meals
(dropped 2026-11-18, below).
Owner, 2026-11-18: the plain-http `.local` fallback is dropped. `m4i` is now the kiosk Pi's
hostname, and `https://meals.milarachi.app` over Tailscale is the app's only name (the
Feature-list intake line still lists `m4i.local`).
Owner, 2026-12-10: removing `dev:lan` is also the accepted fix for the Vite dev server serving
`M4I.db` and its backups to the LAN (Baseline, *Deployment*), so it must not be dropped from scope.

**Rank rationale.** The first Phase 4 feature: the kiosk, PWA and in-store use all need the
app on the household server. The rollout record gates it on the Phase 3 MVP: the grocery
chain, which F14 closed (#68).

**Dependencies.** None open in this repo: F14, the grocery chain's last feature, merged
(#68), as the rollout record's step 5 requires; the rest of Phase 3, recipe editing
included, never gates it. External: `homelab` step 1 live on `milarachi-factory` (OS,
Tailscale, Docker, Caddy built with `caddy-dns/cloudflare` and its root-only token, the
`milarachi-factory` hostname), plus a working answer to the FiOS router's DNS-rebinding
protection (Pi-hole Stage A is rollout step 4 and may not exist yet).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = **Baseline**, plus `homelab` step 1 live.
Verify:
- `grep -n 'DB_PATH_ENV_VAR = "M4I_DB_PATH"' backend/database.py` hits: the database-path
  override F44 added (unset or blank means `backend/M4I.db`).
- `grep -n '"dev:lan"' package.json` and `grep -n basic-ssl vite.config.ts` both hit.
- On `milarachi-factory`: `ssh milarachi-factory 'docker info && caddy list-modules | grep cloudflare'` succeeds, and
  `tailscale status` lists `milarachi-factory`.

**Expected end state** (repo-checkable, plus the recorded human gate):
- A new `docker/Dockerfile` (the stale Flask copy was deleted in #36) builds the backend (Python 3 slim, `requirements/requirements.txt`,
  uvicorn on `0.0.0.0` inside the container) and builds for amd64 (`milarachi-factory` is x86-64, like dev and CI); a compose file
  (location left to F16's plan) publishes it on `127.0.0.1` only, with a memory limit,
  `restart: unless-stopped` and a negative `oom_score_adj` (rule 7), and mounts the
  database from `/srv/meals4irl/data` (rule 3).
- The container sets `M4I_DB_PATH` (F44's override in `backend/database.py`; default the
  current `backend/M4I.db`) to the mounted database, and README "Deployment" says so. The
  migration and rebuild scripts ignore `M4I_DB_PATH` today, so the plan either runs them in
  the data directory or teaches them the override.
- A Caddy site snippet (file name and location left to F16's plan) holds a
  `meals.milarachi.app` site (DNS-01 TLS through the host's Cloudflare token, never a
  token in the repo), serving the built `dist/` and
  `handle_path /api/*` → the loopback backend, so the bundle uses the same-origin `/api`
  base with no `VITE_API_BASE_URL` (invariant 10). A test pins the `/api` strip and
  loopback upstream, as `viteConfig.test.ts` does for the dev proxy.
- `dev:lan`, `dev:all:lan`, `@vitejs/plugin-basic-ssl`, the `lan` branch of
  `vite.config.ts` (with its `lanExposureWarning` plugin), its tests
  in `viteConfig.test.ts` and README's "Mobile dev (LAN + HTTPS)" are gone; README gains
  a "Deployment" section (first deploy from an `origin/main` checkout in `/srv/meals4irl`,
  the documented break-glass path until F17, and the DB move).
- No network-reachable server can serve the database: Caddy's file root is `dist/` only, the
  database and its backups live outside it, and no `package.json` script binds Vite beyond
  localhost.
- **DB move:** an online backup of the WSL `M4I.db` is copied to `milarachi-factory`, restored into
  `/srv/meals4irl/data`, and verified (`PRAGMA integrity_check` = `ok`, row counts per
  table equal the source's) before the container first starts there. In the same PR,
  invariant 1, `CLAUDE.md` and the owner's meals4irl-clone memory say `milarachi-factory`'s database
  is authoritative and the WSL copy is a development snapshot (rollout §6).
- The rollout record's registry row for meals4irl is reported to the owner for a
  stronghold-session update (this repo never edits it).
- **Human gate**, recorded in the plan's Status: camera scanning works on iOS Safari and
  Android Chrome at `https://meals.milarachi.app`, on the LAN and over cellular with
  Wi-Fi off (Tailscale on).
- All suites green.

**Test-suite deltas.** `viteConfig.test.ts` loses its lan-mode cases; a new test pins the
Caddy snippet's `/api` handling; a backend test for the DB-path env var (default and
override).

**Open risks / decisions.** (a) The FiOS router's DNS-rebinding protection may drop
answers pointing at 100.x addresses; the planned answer is Pi-hole split DNS on `c4i`
(rollout §5), so check which is live before the exit check. (b) Whether the bundle is
built on `milarachi-factory` or in an image stage (`milarachi-factory`'s memory budget, rule 7: 16 GB shared with a
capped dev slice of about 11 GB).
(c) Whether the database lives in a Docker named volume or a bind mount of
`/srv/meals4irl/data` (rule 3 allows either; backups need a stable host path). (d) The
F18/F7 table-rebuild scripts must run against `milarachi-factory`'s copy only after a backup there;
moving the DB after Phase 3 means they have already run on WSL (F18's and F7's ran
2026-10-18).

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
(b) `/healthz` returns 503 when the DB probe fails (since 2026-10-19), so the deploy
check can poll its status code. (c) Where the migration list comes from
(run every script in order versus a manifest), since scripts must be idempotent; the
required order is CLAUDE.md's live-database section (`migrate_unit_strings` →
`rebuild_product_table` → `rebuild_pantryitem_table` → `rebuild_recipe_mealplan_tables`).
(d) The script's contract with the poller (arguments, exit codes, log location) is
`homelab`'s to define; match it, don't fork it.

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
- No `getElementById` remains in `frontend/components` (the `frontend/main.tsx` root mount
  is untouched).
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
- `grep -rn "deleteUser" frontend --include=*.tsx` prints nothing (no delete UI;
  `usersAPI.deleteUser` exists).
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

## F24 — Recipe draft review → save flow + extractor seam · Phase 5 · Effort L · (added 2026-10-19)

**Goal.** A phone-first flow that takes any F23 draft, lets the household review and fix it
(title, kind, each ingredient matched to a catalog Ingredient or created, units, steps),
and saves it as a real Recipe. Behind it sits one backend extractor interface every source
plugs into ([Feature list](#feature-list-intake-record)). Owner decisions, 2026-10-19: one
F-ID per source follows this shared flow, and the extractor choice is made at this
feature's planning.

**Rank rationale.** Shared by F25–F28; without it no source can save anything.

**Dependencies.** None open: the draft contract it renders and saves shipped with F23 (#72;
Completed-feature contracts). Soft: F38 and F39,
whose line and step editors the review screen can reuse, and F50,
because saved steps with two refs to one line collide on React keys in
`InstructionsListItem` until F50 keys them by segment index (owner order, 2026-12-14).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = **Baseline**, with the F23 contract (Completed-feature
contracts; spec `docs/recipe-format.md`). Verify:
- `grep -n "def parse_recipe_draft\|def load_catalog" backend/services/recipe_draft.py` hits
  both, and `grep -rn "recipe/draft" frontend` prints nothing.
- `frontend/types/RecipeDraftTypes.ts` exists and `draftWarningCodeEnum` has 11 codes.

**Expected end state** (repo-checkable):
- A written extractor decision in the plan (or a decision record), covering per source:
  the RecipeExtractor Developer API (https://recipeextractor.com/; its public page documents
  no developer API, pricing, terms or output schema, so these must be verified),
  sleeper/recipe-extractor (https://github.com/sleeper/recipe-extractor: MIT, Python,
  CLI/REST/MCP; video only via yt-dlp + Whisper + OpenAI GPT; consider forking it and
  swapping GPT for Anthropic Claude), and an in-house schema.org JSON-LD + Claude extractor.
- A backend extractor seam (e.g. `services/ingest/` with one adapter per source kind), all
  returning the F23 draft; the existing deterministic parser is the first adapter.
- A frontend draft-review screen (entry point left to the plan, e.g. "Import recipe" beside
  create-recipe) that edits the draft and saves through the existing recipe POST
  (`recipeIngredients` naming, invariant 7; ingredient refs resolved by `ingredient_index`).
  Warnings are shown, never silently dropped. The review follows spec §5/§6 (owner
  requirements, 2026-12-14, from F23's merge gate):
  - (a) It lists every draft warning, including the merge-gate codes `REF_UNIT_MISMATCH`,
    `REF_AMOUNT_RESTATED`, `SUSPECT_SIZE_WORD`, `ALT_MEASURE`, `REF_NAME_PARTIAL` and
    `UNMATCHED_INGREDIENT`, plus every partial-amount ref; the user reconciles each one to a
    single unit and affirms each step amount.
  - (b) For a line with a parenthesized second amount (`ALT_MEASURE`), the user picks which
    amount and unit, primary or `alt`, is stored as the line's `qty`/`unit` (DD-11's
    mass-first primary only pre-selects it). Other units are shown by converting through the
    ingredient's density (F31); with no density, the amount not chosen is dropped on save. This
    replaces DD-3's fold-into-notes for the `alt`; the other draft-only fields still fold into
    `notes` (spec §5).
  - (c) Every `UNMATCHED_INGREDIENT` line gets a search-as-you-type Ingredient picker or a
    "create new Ingredient" option (name and qualifiers in catalog form, reusing the pantry's
    ingredient-combobox patterns); a brand or size-word qualifier can be removed or moved to
    `modifiers` first, so no duplicate catalog rows. Unparsed lines are fixed or removed, and
    removing a line re-indexes refs per spec §6.
  - (d) Saving is blocked until every item in (a)–(c) is resolved.
- Mobile-first layout; the plan's Status records a paste → review → save round trip on a
  real phone (iOS Safari and Android Chrome).
- All suites green.

**Test-suite deltas.** Backend tests for the seam and any new route; Vitest for the review
screen (edit, match, create ingredient, save, save error, duplicate-title 409, the alt
choice, and save blocked until every warning, partial ref and unmatched line is resolved).

**Open risks / decisions.** (a) The extractor decision above, including cost, terms, rate
limits and running on `milarachi-factory` (x86-64; memory: 16 GB shared with a capped dev slice of
about 11 GB). (b) Where an external service runs (a
backend dependency or a sidecar container beside F16's). (c) Duplicate titles (`title` is
unique): rename or offer to update the existing recipe. (d) The ROADMAP exit criterion's
share-sheet entry needs the Phase 4 PWA's share target; until then entry is in-app only.

---

## F25 — Ingest source: pasted text (LLM parser) · Phase 5 · Effort M · (added 2026-10-19)

**Goal.** Pasted or shared free text becomes an F23 draft through an LLM-backed parser,
replacing the deterministic parser as the default text adapter
([Feature list](#feature-list-intake-record)).

**Rank rationale.** The smallest source and the one the ROADMAP exit criterion names
(paste-upload); it also brings in the Claude client the other sources reuse.

**Dependencies.** F24 (hard: the seam and review flow). `cond:` an Anthropic API key
available to the backend from the environment, never committed (verified at planning; a
missing key falls back to the deterministic parser, per ROADMAP's external-dependency rule).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F24's *Expected end state*.

**Expected end state** (repo-checkable):
- A Claude-backed text adapter (model and prompt chosen at planning, structured output
  validated against the F23 contract) behind the seam; invalid model output becomes a
  warning, never a 500.
- With no key or on an API failure, `/recipe/draft` falls back to the deterministic parser
  and says so in `warnings`.
- The key is read through one env var, parsed explicitly; `CLAUDE.md`'s *Env* line (today
  `SQL_ECHO` and `M4I_DB_PATH`) and the Baseline follow. No key or token in the repo.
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

**Dependencies.** F24 (hard). Soft: F25 (its Claude client for pages without JSON-LD).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F24's *Expected end state* (plus F25's, if it landed first).

**Expected end state** (repo-checkable):
- A URL adapter chosen by F24's extractor decision: JSON-LD mapped to F23 per its mapping
  table, with an LLM or third-party fallback for pages without it.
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

**Dependencies.** F24 (hard). Soft: F25 (Claude client), if the extractor is a Claude-based
fork of sleeper/recipe-extractor.

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = F24's *Expected end state*.

**Expected end state** (repo-checkable):
- A video adapter per F24's decision (e.g. a forked sleeper/recipe-extractor reconfigured
  for Claude, run as a sidecar behind its REST `/extract`), mapped to F23.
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

**Dependencies.** F24 (hard). Soft: F25 (Claude client; Claude vision reads images).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F24's *Expected end state*.

**Expected end state** (repo-checkable):
- An image upload route (size and type caps; multiple pages per recipe if the plan keeps
  it) and an image adapter (vision LLM or OCR per F24's decision) producing an F23 draft.
- The phone UI takes a camera capture or a library pick. Images are not stored after
  extraction unless the plan decides otherwise.
- All suites green; the plan's Status records a real-phone capture on iOS Safari and
  Android Chrome.

**Test-suite deltas.** Upload-route tests (caps, types); adapter tests with a fake client;
Vitest for capture and pick.

**Open risks / decisions.** (a) Handwriting accuracy. (b) Whether to keep the image as the
recipe's picture (needs storage and a column, invariant 2).

---

## F34 — Grocery line delete (delayed, with Undo) + qty edit · Phase 3 · Effort S · (added 2026-12-07)

**Goal.** Every line on the Groceries tab can be deleted, with a 15 s Undo, and its qty edited
inline ([Feature list](#feature-list-intake-record)). It promotes the deferred "grocery line
delete / qty edit" follow-up from F13. Owner decisions, 2026-12-07: the DELETE is **delayed**
until the Undo window closes, so Undo restores the line exactly (same id, qty, unit and
`source`; delete never touches `product.storeOrder`, so store position is kept) and no backend
change is needed; the edit changes qty only, never the unit.

**Rank rationale.** It extends the Groceries tab F14 last changed (#68); Phase 4's
deployment (F16) never waits on it.

**Dependencies.** None. F13 merged (#56: the tab, its status region, Undo and row lock).

**Sizing.** unscored (intake estimate S); split check pending.

**Assumed starting state** = **Baseline** plus the F11, F13 and F14 contracts. Verify:
- `grep -n "deleteGroceryItem" frontend/api/groceryAPI.ts` hits, and
  `grep -rn "deleteGroceryItem" frontend/components` prints nothing.
- `grep -n "UNDO_WINDOW_MS" frontend/components/Groceries/_Groceries.tsx` hits.

**Expected end state** (repo-checkable):
- Each line has a labelled delete control (`aria-label="Delete <name>"`, at least 48 × 48 px).
  Tapping it hides the line at once, with no confirmation, and shows an Undo in the tab's one
  status region for 15 s. `DELETE /grocery_item/{id}` is sent only when that window closes, a
  newer action replaces the Undo, or the page is hidden (`pagehide`/`visibilitychange`, with
  `keepalive`). Undo before then un-hides the line and sends nothing.
- A list reload (after another action, Retry or a new generate result) keeps a line whose
  DELETE is pending hidden. A failed DELETE shows the error and brings the line back.
- Delete shares the tab-wide row lock: while a request is in flight every check-off, move,
  delete and Undo is disabled, and a newer action replaces the Undo, as check-off's does.
- Each line's qty can be edited inline; saving sends `PUT /grocery_item/{id}` `{qty}` only
  (never `unit`), which makes the line `manual` (F11), so an unchecked line keeps the user's qty
  through regenerate (F12: reported in `manualConflicts` instead). Invalid input (empty, 0,
  negative, non-finite) is refused before any request.
- Delete and qty edit never `PUT` `checked`, so F14's restock never fires from them, and
  nothing touches the pantry. No backend change. All suites green.

**Test-suite deltas.** Vitest (fake timers) for delete → hidden → DELETE after 15 s, Undo
sending nothing, a newer action flushing the pending DELETE, a reload keeping it hidden, a
failed DELETE restoring the line, the shared lock, and qty edit (save, invalid input, PUT
failure, `unit` never sent).

**Open risks / decisions.** (a) Deleting a `generated` line the week's plan still needs: the
next generate adds it back. Accept and document it, or add a per-line "suppressed until the
plan changes" flag, which needs a `grocerylistitem` table-rebuild script (invariant 2) and
must keep invariant 12. (b) Whether qty edit stays in this F-ID or splits into its own
(the split check at planning decides). (c) A page killed inside the Undo window (no
`pagehide`) never sends the DELETE: the line simply stays, which is the safe failure.
(d) F14 (#68) reshaped `_Groceries.tsx`'s check-off (`handleCheckOff(line, restock?)`, the
Undo's `restocked` flag, `RestockDialog`); delete and qty edit share its `rowWritePending` lock.

---

## F35 — Per-user meals in the planner (split slot) · Phase 6 · Effort M · (added 2026-12-09)

**Goal.** A day-meal slot can hold a different recipe per user
([Feature list](#feature-list-intake-record)). The stub "Separate Meals" button
(`MealSelectionPanel/SplitMealButton.tsx`, which today only opens the create-recipe modal)
splits the selected slot; a split cell renders one sub-cell per user (name or initial plus
recipe, in its kind colour), and an unsplit cell keeps today's single shared view. Toggling
back to shared asks which recipe to keep (in-app, invariant 14) and collapses the slot to that
recipe for every user. It also retires the Baseline's first-row-only slot display (`getMealPlan`
shows a slot's first row, so one user's leftover beside another's fresh meal hides one of them). Owner decision,
2026-12-09: grocery generation counts each distinct recipe in a slot once, as the F12
engine already does (`grocery_generation.py` keys on `(date, mealOfDay, recipe_id)`), never
once per user eating it; per-person serving scaling stays out of scope (ROADMAP).

**Rank rationale.** Planner UX (Phase 6), free-floating: it gates nothing and nothing in
Phase 3's chain waits on it. It prefers F36 first, whose replace-on-pick rule it extends
from the whole slot to one user's rows. ★FOCUS is unchanged.

**Dependencies.** Soft: F36 (replace-on-pick and clearing for a whole slot; F35 adds the
per-user forms). F30 merged (#58: the leftover offer and per-cell `leftover` label it must
keep working).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** (plus F36's *Expected end state* if it merged
first). Verify:
- `grep -n "setShowCreateRecipeModal(true)" frontend/components/MealPlanner/MealSelectionPanel/SplitMealButton.tsx`
  hits (the button is a stub).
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

**Open risks / decisions.** (a) How a partially split slot displays (2 of 3 users share a
recipe). (b) Sub-cell layout on the kiosk versus a phone. (c) Whether a cell click opens the
panel for one user or the whole slot. (d) F15 also edits the grid; whichever lands second
rebases, and the two never run in parallel worktrees. A new per-user dialog carries
`aria-modal="true"` so it pauses the idle reset (F33, #69). (e) F21's outside-click must
treat any new per-user picker as inside the panel.

---

## F36 — Clear a planned meal + replace-on-swap + stacked-slot cleanup · Phase 3 · Effort M · (added 2026-12-09)

**Goal.** A planned meal can be removed from its cell, and changing a meal replaces it
instead of stacking a second one ([Feature list](#feature-list-intake-record)). Opening a
filled cell shows the recipe panel, whose "Change meal" button (⇄, `RecipePanelHeader`)
opens the meal selection panel for that slot. A "Clear Assigned Meal" button there, shown
only when the slot already holds a meal, deletes every row of the slot (date + mealOfDay,
all users) through the existing `DELETE /meal_plan/{id}` (`mealPlanAPI.deleteMealPlan`,
unused today), then refetches the week and closes the panel. Picking a recipe for a filled
slot replaces that slot's rows: today `handleMealSelect` only POSTs and `mealplan` has no
unique constraint, so a swapped slot holds both recipes and grocery generation counts both.
Owner amendment, 2026-12-09: the fix stops new stacking but leaves existing stacks, so F36
also ships a one-time cleanup of slots already stacked in `M4I.db`. A read-only count that
day found 7 stacked slots (14 date + mealOfDay + user groups): six repeat the same recipe,
and one (2026-08-31 Dinner, recipes 2, 4, 4) is a real swap whose old recipe still feeds
the grocery list.

**Rank rationale.** Phase 3, because a stacked or stale plan feeds wrong lines into
grocery generation. F16 never waits on it.

**Dependencies.** None. F30 merged (#58: `handleMealSelect`'s leftover offer, which a
replaced Dinner still makes).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `grep -n "deleteMealPlan" frontend/api/mealPlanAPI.ts` hits, and
  `grep -rn "deleteMealPlan" frontend/components` prints nothing.
- `grep -n "router.delete" backend/routers/meal_plans.py` hits (`/meal_plan/{meal_plan_id}`).

**Expected end state** (repo-checkable):
- The meal selection panel shows "Clear Assigned Meal" only when the selected slot has at
  least one row; using it sends `DELETE /meal_plan/{id}` for every row of that date +
  mealOfDay (all users), refetches the week and closes the panel. A failure shows an error
  next to what failed (U7), and the rows that were deleted stay deleted after the refetch.
- Picking a recipe for a filled slot leaves exactly the new recipe's rows in it (the old
  rows are deleted, never left beside the new ones); an empty slot behaves as today.
- Clearing or replacing a Dinner never touches the leftover Lunch it created, and neither
  action edits the grocery list (the next generate reflects the plan).
- Any confirmation uses the shared `ConfirmDialog` (invariant 14). No API or schema change.
- A one-time, idempotent value-normalizing script in `backend/scripts/` (template:
  `migrate_unit_strings.py`, with its backup gate: it refuses to run without a fresh
  `M4I.db.bak`) keeps one row per date + mealOfDay + user_id, the newest (highest `id`,
  the last pick), deletes the rest, and prints every row it deleted (conform-and-report).
  A second run changes nothing. It runs from `backend/` as `.venv/bin/python -m
  scripts.<script>` before the backend starts, and the README and CLAUDE.md migration
  order list it. Afterwards no date + mealOfDay + user_id group has more than one row.
- All suites green.

**Test-suite deltas.** Vitest for the button's visibility, clearing a broadcast slot (one
DELETE per row), replace-on-pick (DELETEs plus POSTs, no stacked rows), a DELETE failure,
and a replaced Dinner still getting the leftover offer; pytest for the cleanup script
(same-recipe duplicates collapse, a swap keeps the newest row, single rows untouched,
idempotent rerun, refuses without a fresh backup).

**Open risks / decisions.** (a) Confirm versus Undo (if Undo, match F13/F34's 15 s
pattern; a confirmation uses `ConfirmDialog`). (b) Whether "Clear" also appears directly in
the recipe panel header. (c) How a slot with mixed users' rows (pre-split data) is cleared
and replaced; per-user clearing waits for F35. (d) The order of DELETEs and POSTs on
replace, and what a partial failure leaves behind. (e) F35 edits the same planner
panels and `_MealPlanner.tsx`; run them one at a time, never in parallel worktrees. Keep
`handleMealSelect`'s `reloadMealPlans` / `isWeekCurrent` signature and its post-reload guard (F33, #69).
(f) Whether "newest row wins" is right for every stacked group, or whether the script
lists the groups first (dry-run) for the owner to confirm before deleting; a stacked
group mixing a leftover row with a fresh one needs its own rule. (g) If F36 lands after
F16, the cleanup runs against `milarachi-factory`'s `M4I.db` too (it joins the scripts
F17's deploy script runs after its pre-deploy backup, so it must stay idempotent).

---

## F37 — Substitute swap UI · Phase 3 · Effort M · (added 2026-12-10)

**Goal.** Let the household manage a recipe line's substitutes inside the recipe modal, and let
a cook with the recipe open swap one in on the spot
([Feature list](#feature-list-intake-record)). It puts a UI on F8's table and API (#60).

**Rank rationale.** F8's data is unreachable without it; ordered right after F38, which builds
the per-line rows it sits in. F16 never waits on it.

**Dependencies.** F38 (hard: the modal has no ingredient lines to attach substitutes to until
then).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** plus F38's *Expected end state*. Verify:
- `grep -n "ingredient-line/{line_id}/substitute" backend/routers/recipes.py` hits.
- `grep -rni "substitute" frontend/components frontend/api` prints nothing.

**Expected end state** (repo-checkable):
- `GET /recipe/{id}` carries each `recipeIngredients` entry's substitutes with their ingredient,
  `qty` and `unit`; the frontend types mirror it.
- In the recipe modal, each ingredient line can show, add and remove its substitutes, each with
  its own amount, in create and edit. They are hidden until the user opens them. The picker is a
  dropdown that excludes the line's own ingredient; the router's 422 stays as the backstop.
- In the open recipe (`RecipePanel`), a line that has substitutes offers them on request, with
  their amounts. Choosing one shows it in place of the line, and it can be swapped back. The
  swap lasts only while that recipe is open: it sends no write and never changes the recipe,
  the plan or the grocery list.
- All suites green.

**Test-suite deltas.** Pytest for the enriched `GET /recipe/{id}`; Vitest for hidden by default,
add and remove, the picker's exclusion, swap and swap back (no request sent), and a save failure.

**Open risks / decisions.** (a) An "add both ways" action: a substitute is one-way and belongs to
one recipe line, so the reverse exists only where another line uses the other ingredient.
(b) Whether substitutes save with the line through F38's recipe save or through F8's standalone
routes, which have no PUT (an amount changes by DELETE then POST). (c) Whether a live swap also
changes the ingredient's name and amount where instruction steps reference the line, and in the
canonical view. (d) Changing a line's ingredient to one of its own substitutes must not leave a
self-substitute (no database CHECK prevents it).

---

## F38 — Recipe ingredient-line editor · Phase 3 · Effort M · (added 2026-12-10)

**Goal.** Add, change, reorder and remove a recipe's ingredient lines in the recipe modal, for new
and existing recipes ([Feature list](#feature-list-intake-record)). Today the modal edits only
title, kind and abbreviation, so a recipe made in the app has no ingredients, and
`PUT /recipe/{id}` never touches lines.

**Rank rationale.** Grocery generation reads recipe lines, so wrong or missing lines make wrong
lists. It unlocks F37 and F39. Ordered after F36 by owner decision; F16 never waits on it.

**Dependencies.** None. F8 merged (#60: nested `recipeIngredients` with substitutes in
`POST /recipe`).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `grep -n "recipeIngredients" frontend/components/MealPlanner/CreateRecipeModal/_CreateRecipeModal.tsx`
  prints nothing.
- `grep -n "ri_id" backend/models/recipe_instruction_segments.py` hits (steps reference lines by
  id).

**Expected end state** (repo-checkable):
- The recipe modal lists ingredient lines (ingredient, `qty`, `unit`, `modifiers`) and can add,
  change, reorder and remove them. Create sends them in `POST /recipe`.
- The backend can save an existing recipe's lines in one transaction. A kept line is updated in
  place and **keeps its `id`**, so its substitutes and the instruction `ref`s to it survive; only
  a line the user removes loses its substitutes.
- No save leaves an instruction `ref` pointing at a missing line, or a line whose ingredient is
  also its own substitute.
- The open recipe, including its canonical view, shows the saved lines without a reload
  (`CanonicalView`'s key covers only id, title and abbreviation today).
- A failed save keeps the modal open with its values. The API name stays `recipeIngredients`
  (invariant 7), and the schema does not change. All suites green.

**Test-suite deltas.** Pytest for update in place (ids, substitutes and `ref`s kept), add, remove,
reorder, a line of another recipe, and rollback on failure; Vitest for the line editor in create
and edit, and a save failure.

**Open risks / decisions.** (a) Wire shape: an id-carrying `recipeIngredients` on
`PUT /recipe/{id}` (absent = untouched, so today's clients keep working) or separate line routes.
(b) Removing a line that a step references: refuse and name the step, or turn the reference into
text (default: refuse until F39 lets the user edit steps). (c) `RecipeIngredientLink.unit` is free
text: offer the known units while keeping a legacy value such as `x` (invariant 13). (d) Reorder
against `UNIQUE(recipe_id, ingredient_id, order)` when one ingredient appears on two lines.
(e) Whether an unknown ingredient can be created inline (the pantry's ingredient fields,
`IngredientLinkFields`, are the pattern). (f) A layout for a long form on phones.

---

## F39 — Recipe instruction editor · Phase 3 · Effort M · (added 2026-12-10)

**Goal.** Add, change, reorder and remove a recipe's instruction steps, including their ingredient
references, in the recipe modal, for new and existing recipes
([Feature list](#feature-list-intake-record)). Split from F38 at intake (owner, 2026-12-10).

**Rank rationale.** Completes in-app recipe authoring; after F38 because steps reference its lines.

**Dependencies.** F38 (hard: steps reference ingredient lines, and the modal gets lines there).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline** plus F38's *Expected end state*. Verify:
- `grep -n "ingredient_index" backend/models/recipe_instruction_segments.py` hits.
- `grep -n "instructions" frontend/components/MealPlanner/CreateRecipeModal/_CreateRecipeModal.tsx`
  prints nothing.

**Expected end state** (repo-checkable):
- The recipe modal lists instruction steps in order and can add, change, reorder and remove them.
- A step mixes text with references to the recipe's own ingredient lines, stored as today's
  `text` / `ref` segments. A reference to a line added in the same save resolves correctly.
- The backend can save an existing recipe's steps in one transaction with its lines; a reference
  to a line outside the recipe is rejected and nothing is written.
- The open recipe and its canonical view show the saved steps. No schema change. All suites green.

**Test-suite deltas.** Pytest for step add, change, reorder, remove, references to existing and new
lines, a foreign line and rollback; Vitest for the step editor in create and edit.

**Open risks / decisions.** (a) How a user inserts a reference (a button that picks a line, or
typed markup). (b) Whether a reference's own `qty`/`unit` is editable. (c) Replacing F38's rule for
removing a referenced line, now that steps can be edited. (d) F23 (#72) kept the stored
segment shape (its draft refs use `ingredientIndex`, which the recipe POST already takes); a
step editor that F24's review reuses must accept draft refs the same way.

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

**Assumed starting state** = **Baseline** plus the F12 and F13 contracts. Verify:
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
(default: no; F34 adds delete).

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
proxy on `127.0.0.1:8000`, so the development setting must leave that path open.

---

## F43 — Distinct default store color · Phase 3 · Effort S · (added 2026-12-13)

**Goal.** The Utils tab's store manager pre-selects a color no existing store uses, so two
stores share a color only when the user picks it on purpose
([Feature list](#feature-list-intake-record)). Today `StoreManager.tsx` starts the create
row at the fixed `DEFAULT_STORE_COLOR` (`#2e7d32`) and keeps the last color after an add
("so several stores can be added in one shade"), so a second store added without touching
the picker gets the same green. Owner decisions, 2026-12-13: the default is the first color
of a fixed palette of visually distinct colors that no store uses, falling back to a
generated distinct hue once the palette runs out; it is recomputed on load and after every
add or delete; an explicitly picked duplicate (create or edit) is allowed with a
non-blocking hint naming the store that already uses it; no backend rule.

**Rank rationale.** Phase 3 catalog polish: store colors tag stores wherever they are shown
(the Groceries tab's store filter and order read stores from F19). Small, frontend-only and
free-floating, so it runs in a worktree beside anything that does not edit
`Utils/StoreManager.tsx`, without moving ★FOCUS.

**Dependencies.** None.

**Sizing.** unscored (intake estimate S); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `grep -n "DEFAULT_STORE_COLOR\|Keep the color" frontend/components/Utils/StoreManager.tsx`
  hits the constant, both `useState` initialisers and the keep-the-color comment in
  `handleCreate`.
- `backend/models/store.py` validates `color` as `#rrggbb` (either case) with no uniqueness
  rule; the live `store` table may hold colors in either case (Deferred follow-ups: color case
  is not normalized).

**Expected end state** (repo-checkable):
- A pure helper (in `frontend/lib/`, or beside the component) takes the existing store
  colors and returns the first palette color none of them uses, comparing case-insensitively;
  past the palette it returns a generated color distinct from every existing one. Vitest
  covers empty input, a used first entry, mixed-case matches and an exhausted palette.
- The create row's color is that helper's answer once stores load, after each successful add
  and after each delete; a color the user has picked in the create row is not overwritten
  while they are still typing the name (only a completed add or a delete resets it).
- Picking, in the create row or an edit row, a color another store uses (case-insensitively;
  in edit, a store other than the one being edited) shows a non-blocking hint naming that
  store; saving still works, and the hint clears when the color changes to an unused one.
- No backend, model or schema change; `StoreManager` Vitest covers the post-add default,
  the on-load default with an existing store on the first palette color, and the duplicate
  hint in create and edit. All suites green.

**Test-suite deltas.** Helper unit tests; `StoreManager.test.tsx` cases for the default
after load/add/delete and the duplicate hint.

**Open risks / decisions.** (a) The palette itself: about 8–12 colors that read on the dark
Utils surface and stay distinguishable as small swatches; whether `#2e7d32` stays first.
(b) Whether the hint is inline text under the picker or a tooltip (it must be readable on a
phone). (c) Whether a delete should reset a create-row color the user picked by hand
(the expected end state says yes; revisit if it feels wrong in use).

---

## F45 — Mobile layout fixes: Pantry rows + Utilities pane · Phase 4 · Effort S · (added 2026-12-13)

**Goal.** On a phone, Pantry rows and the Utilities pane read cleanly: no button overlaps
text, and no row's text is pushed onto separate lines by its buttons
([Feature list](#feature-list-intake-record)). Owner report, 2026-12-13: Pantry buttons overlap
or kick text to separate lines; buttons overlap text on the Utilities pane.

**Rank rationale.** The defects the owner hits in daily phone use; first user of F44's gates.
Runs before F46, which reworks the same rows.

**Dependencies.** None open: F44's harness, whose layout gates verify the fix and whose
`KNOWN_DEFECTS` entries for these defects are removed here, shipped (#74; Completed-feature
contracts).

**Sizing.** unscored (intake estimate S); split check pending.

**Assumed starting state** = **Baseline**, with the F44 contract (Completed-feature
contracts). Verify:
- `grep -n "fixedBy: 'F45'" e2e/support/known-defects.ts` hits four `kind: 'layout'`
  entries: Pantry and Utilities, each on `iphone-webkit` and `android-chromium`.
- `frontend/components/Pantry/_Pantry.tsx` rows carry the Edit, restore and Archive (X)
  buttons; `Utils/_Utils.tsx` (users, recipe kinds), `Utils/RoomManager.tsx` and
  `Utils/StoreManager.tsx` rows carry Edit/Delete (X) buttons.

**Expected end state** (repo-checkable):
- F44's layout checks pass for Pantry and Utilities on every phone and kiosk project, with
  the four F45 `KNOWN_DEFECTS` entries removed; screenshots in the plan's Status show the
  fixed rows.
- Row text truncates or wraps by a deliberate rule (the plan states it) and never sits under
  a button; buttons keep a usable touch target.
- No behavior change: existing Vitest for Pantry and Utils pass unchanged except for markup
  assertions the plan names. All suites green.

**Test-suite deltas.** F45's `KNOWN_DEFECTS` entries removed; any Vitest markup updates.

**Open risks / decisions.** (a) Truncate with ellipsis versus wrap for long product and
store names. (b) F43 also edits `Utils/StoreManager.tsx`; run them one at a time, not in
parallel worktrees. (c) Light color scheme (observed in F44's screenshots, not a layout-check
rule): Playwright's default `light` scheme triggers `frontend/index.css`'s un-layered
`@media (prefers-color-scheme: light) { button { background-color: #f9f9f9 } }`, which, like
the base `button { padding: 0.6em 1.2em; ... }`, outranks Tailwind v4's layered utilities; on
a light-scheme device most buttons render near-white with their light text almost invisible,
and the larger padding is a likely contributor to the Pantry and Utilities overflow. Decide
whether to layer or remove those base rules here (they touch every button, so F47's audit
re-checks the other screens).

---

## F46 — Swipe to edit/delete on touch (Pantry + Utilities) · Phase 4 · Effort M · (added 2026-12-13)

**Goal.** On touch-first devices (phones and the kiosk), Pantry rows and the Utilities lists
hide their edit and delete buttons behind a swipe, as chores4irl does, giving the row's text
the full width ([Feature list](#feature-list-intake-record)). Owner decisions, 2026-12-13:
Pantry rows and the Utilities lists only; the Groceries tab keeps its buttons by design and
needs no later reconciliation.

**Rank rationale.** Builds on F45's cleaned-up rows; the space it frees matters most on the
phone. Verified with F44's touch-enabled projects.

**Dependencies.** F45 (hard: the same rows).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F45's *Expected end state*. Verify:
- `grep -rn "react-swipeable\|SwipeableRow\|useIsTouchDevice" frontend package.json` prints
  nothing.

**Expected end state** (repo-checkable):
- A shared `SwipeableRow` and `useIsTouchDevice` in `frontend/` (location left to the plan),
  ported from chores4irl (`/home/rmila/Code/chores4irl/frontend/src/components/common/SwipeableRow.tsx`,
  `/home/rmila/Code/chores4irl/frontend/src/hooks/useIsTouchDevice.ts`; `react-swipeable` as a new
  dependency). Touch-first means `(pointer: coarse)`, so a mouse-first laptop with a
  touchscreen keeps its buttons.
- A swipe only reveals the row's action buttons; tapping one runs the action, which keeps
  today's confirmation (Pantry's archive confirm, the managers' delete confirm). A swipe never
  edits or deletes by itself. Hidden fallback buttons keep every action reachable by keyboard
  and screen reader.
- Applied to Pantry rows (Edit, restore, Archive) and the Utilities lists (users, recipe
  kinds, rooms, stores). On a fine pointer every row looks and works as after F45.
- F44's suite covers a swipe-reveal-tap on a phone project for one Pantry row and one
  Utilities row, and its layout checks still pass. Vitest covers both pointer modes. All suites
  green.

**Test-suite deltas.** `SwipeableRow`/`useIsTouchDevice` unit tests; Pantry and Utils Vitest
for touch and mouse modes; F44 swipe specs.

**Open risks / decisions.** (a) Swipe direction and how a revealed row closes (tap elsewhere,
swipe back, opening another row). (b) Inline edit rows in Room/Store managers: whether the
edit form replaces the swiped row. (c) Gesture conflict with vertical scrolling on the
kiosk's touchscreen. (d) F43 also edits `Utils/StoreManager.tsx`; never in parallel worktrees.

---

## F47 — Mobile-viewport audit of the remaining screens · Phase 4 · Effort M · (added 2026-12-13)

**Goal.** Every screen outside Pantry rows and the Utilities pane gets the same phone and
kiosk layout check: the Meals planner, the Groceries tab, the scan flow and the modals
([Feature list](#feature-list-intake-record)). Owner decisions, 2026-12-13: the first slice of
ROADMAP Phase 4's all-functions-on-mobile audit; findings are recorded and small layout defects
fixed here, while anything larger enters through `/new-feature`.

**Rank rationale.** Extends F44's coverage beyond the tabs' first screens, ahead of the
kiosk and PWA work, which needs a known-good layout.

**Dependencies.** None open: F44's harness shipped (#74; Completed-feature contracts). Soft:
none; it may run beside F45/F46 only if it edits none of their files.

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline**, with the F44 contract (Completed-feature
contracts). Verify:
- `grep -n "fixedBy: 'F47'" e2e/support/known-defects.ts` hits one `kind: 'layout'` entry:
  Meals on `iphone-webkit` (the planner's Dinner column header is cut at the right edge of
  the 390 px phone).

**Expected end state** (repo-checkable):
- F44 specs open each remaining surface on every phone and kiosk project and run the layout
  checks: the planner grid and its panels, the Groceries tab with lines, the restock dialog,
  the scan modal's states (camera access is not exercised), and the create/edit modals.
- An audit record in the plan (surface × viewport, finding, fixed here or new F-ID proposed),
  with screenshots referenced from the gitignored output.
- Small defects fixed with their specs passing; larger ones left expected-fail citing the
  follow-up the owner takes through `/new-feature`.
- All suites green.

**Test-suite deltas.** F44 specs for the surfaces above.

**Open risks / decisions.** (a) The line between "small fix here" and "new F-ID". (b) The
scan modal needs a camera stub or a manual-entry path to reach its later states. (c) The
planner's grid may need a phone layout rather than a fix, which would be its own feature; the
Meals `KNOWN_DEFECTS` entry is F47's to fix or re-cite. (d) `e2e-results/` is cleared at the
start of every `npm run e2e` run, so the audit record names screenshot paths to regenerate,
not earlier captures. (e) The light-color-scheme button rules in `frontend/index.css` (F45
risk (c)) affect every screen's buttons; audit under the scheme F45 settles on.

---

## F48 — Optional Recipe columns for F23's draft-only fields · Phase 5 · Effort M · (added 2026-12-14)

**Goal.** The recipe data a draft carries but no column stores today (`recipeYield`, `times`,
several `sources`, ingredient and instruction groups, `qtyMax`/`qtyText`) is saved as real
data instead of being folded into `notes` ([Feature list](#feature-list-intake-record)). The
columns are chosen from `docs/recipe-format.md` §5 (*Draft-only fields and candidate
columns*) and added through a reviewed table-rebuild script. Owner request at F23's fold-back
(2026-12-14; `plans/recipe-format/recipe-format.md` *Fold-back intakes* 1, DD-3).

**Rank rationale.** Off the ingestion MVP: until it lands F24 folds these fields into `notes`
(spec §5), so nothing the source said is lost. Last in the Backlog, after the other sources
(F26–F28), which fill more of these fields than the deterministic parser does (DD-5).

**Dependencies.** F24 (hard: its save mapping, spec §6, is what changes from "fold into
`notes`" to "write the columns").

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F24's *Expected end state*. Verify:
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

## F49 — Recipe-panel unit toggle · Phase 6 · Effort M · (added 2026-12-14)

**Goal.** While cooking from the open recipe panel, switching a line's unit (density-backed,
F31) changes that line and every instruction ref to it across the recipe, including the
partial amounts refs carry: a `5 tsp` line shown in `tbsp` reads `5/3 tbsp`, and its
`0.5 tsp` ref reads `1/6 tbsp` ([Feature list](#feature-list-intake-record)). One unit stays
authoritative in storage. Owner request at F23's fold-back (2026-12-14;
`plans/recipe-format/recipe-format.md` *Fold-back intakes* 2, DD-11, R1-DD-5).

**Rank rationale.** Phase 6 cooking polish, placed with F52 after F22. Partial-amount refs
only reach saved recipes through F24, so it is worth most after F24.

**Dependencies.** Soft: F24 (partial-amount refs exist in saved recipes only after it).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `grep -n "useState" frontend/components/MealPlanner/RecipePanel/IngredientUnitConverter.tsx`
  hits `selectedQty`/`selectedUnit` state held per converter instance, so each line and each
  ref converts on its own today.
- `grep -n "IngredientUnitConverter" frontend/components/MealPlanner/RecipePanel/IngredientListItem.tsx frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx`
  hits both: lines and refs each render their own converter, and a ref passes
  `qtyOverride`/`unitOverride` from its segment.
- `grep -n '"/ingredient/{ingredient_id}/convert"' backend/routers/ingredients.py` hits; it
  calls `convert_quantity` in `backend/services/unit_conversion.py`.

**Expected end state** (repo-checkable):
- The chosen display unit is held once per recipe line in the recipe panel (lifted out of
  `IngredientUnitConverter`'s own state); changing it on the line or on any of its refs
  re-renders the line and every ref to it in that unit, each converted from its own stored
  `qty`/`unit` (a ref with no `qty` shows the line's amount).
- Only the unit families the backend can convert are offered (the converter's existing
  family and density rules, invariant 13); a ref whose stored unit cannot reach the chosen
  unit keeps its own unit and says so.
- Nothing is written: stored `qty`/`unit` on lines and segments are unchanged, and closing or
  reopening the panel shows the stored units again (unless the plan persists the choice per
  session).
- Vitest covers the line-and-refs toggle, a partial-amount ref, a ref in an unbridgeable
  unit and a conversion error. All suites green.

**Test-suite deltas.** `IngredientUnitConverter.test.tsx`, `InstructionsList.test.tsx` and
`RecipePanel.test.tsx` cases for the shared toggle.

**Open risks / decisions.** (a) One convert request per line plus per ref, or a client-side
ratio from one conversion (the ratio is linear within a unit pair). (b) Fractions
(`5/3 tbsp`) versus decimals (`formatQty` rounds to 0.01). (c) F52 also changes the panel's
unit display and F50 edits `InstructionsListItem.tsx`; run them one at a time. (d) Whether
the canonical view (`CanonicalView.tsx`) follows the toggle.

---

## F50 — Fix duplicate React key in InstructionsListItem · Phase 5 · Effort S · ★FOCUS · (added 2026-12-14)

**Goal.** A step that refs one line twice (a partial usage plus another mention, or a written
range's two ends, spec §3 rule 9) renders without duplicate React keys
([Feature list](#feature-list-intake-record)). `InstructionsListItem` keys each ref's
`IngredientUnitConverter` by `resolvedRi.id`; it keys by segment index instead.
From plan review of F23 (R2-DD-8; `plans/recipe-format/recipe-format.md` *Fold-back
intakes* 3).

**Rank rationale.** Owner decision, 2026-12-14: before F24, whose saved recipes will contain
double refs. The bug predates F23.

**Dependencies.** None.

**Sizing.** unscored (intake estimate S); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `grep -n "key={resolvedRi.id}" frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx`
  hits one line (the ref's `IngredientUnitConverter`); text and missing-ref segments already
  key by index (`text-${index}`, `missing-${segment.ri_id}-${index}`).

**Expected end state** (repo-checkable):
- `grep -n "key={resolvedRi.id}" frontend/components/MealPlanner/RecipePanel/InstructionsListItem.tsx`
  prints nothing; every segment's key includes its index.
- A Vitest case renders a step with two refs to one line (different `qty`) and asserts both
  converters render with their own amounts and no duplicate-key warning. All suites green.

**Test-suite deltas.** One `InstructionsList.test.tsx` case (two refs to one line).

**Open risks / decisions.** (a) An index key remounts a converter (losing its chosen unit)
when a step's segments are reordered; F49 lifts that state out anyway. (b) F49 also edits
`InstructionsListItem.tsx`; do not run them in parallel worktrees.

---

## F51 — Strip tracking params from recipe source URLs · Phase 5 · Effort S · (added 2026-12-14)

**Goal.** Source URLs lose their tracking query parameters (YouTube `si=`, `utm_*`) at ingest,
and the review screen asks the user to confirm the stripped link still reaches the recipe or
video ([Feature list](#feature-list-intake-record)). Owner request, 2026-12-14
(`plans/recipe-format/recipe-format.md` *Fold-back intakes* 4): backlog it as its own
feature.

**Rank rationale.** Small ingestion polish right after the MVP (F24, F25) and F53, ahead of
the URL and video sources (F26, F27), whose links carry the most tracking parameters.

**Dependencies.** F24 (hard: the confirmation lives on its review screen).

**Sizing.** unscored (intake estimate S); split check pending.

**Assumed starting state** = F24's *Expected end state*. Verify:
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

**Rank rationale.** Phase 6 display polish, placed with F49 after F22.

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
(c) F49 also changes the RecipePanel's unit display; run them one at a time.

---

## F53 — Prep-word extraction in the recipe parser · Phase 5 · Effort M · (added 2026-12-14)

**Goal.** Prep words stop blocking catalog matches: leading prep words (`freshly ground
pepper`, `chopped fresh parsley`) leave the ingredient name, and comma-part prep and
temperatures (`butterflied`, `pounded to 1/4-inch thickness`, `800g water, 90F`) leave the
qualifiers; both move to the line's `modifiers` (DD-10: kind belongs to the Ingredient, prep
to the line) ([Feature list](#feature-list-intake-record)). Owner request, 2026-12-14
(ledger `dd-261214-097`; `plans/recipe-format/recipe-format.md` *Fold-back intakes* 7).

**Rank rationale.** Improves every source's catalog identification (fewer
`UNMATCHED_INGREDIENT` lines to fix in review), so it follows the ingestion MVP (F24, F25)
and precedes F51 and the other sources.

**Dependencies.** None (the parser and spec shipped with F23, #72). It runs after F24/F25 by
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

## Dependencies & couplings (remaining work)

```
Grocery:        F34                                  (F11 #39, F12 #49, F13 #56, F14 #68 merged; the chain is closed)
Planner:        F36 ··► F35                          (F36 Phase 3: clear + replace-on-swap + cleanup; F35 Phase 6:
                                                      per-user split, soft after F36; F30 merged, #58)
Recipes:        F38 ──┬─► F37 ··► F41                (Phase 3, after F36 by order; F8 merged, #60)
                      └─► F39                        (F38 and F39's editors ··► F24)
Day notes:      F15                                  (independent; Phase 6, runnable anytime)
Planner UX:     F21                                  (independent; Phase 6, runnable anytime)
Users:          F22                                  (independent; Phase 6, runnable anytime)
Stores:         F43                                  (independent; Phase 3, runnable anytime; F19 #52 merged)
Deployment:     F16 ──► F17                          (Phase 4; ext. gate: homelab step 1 live; F14 merged, #68)
                F16 ──► [human gate: iOS + Android scan at meals.milarachi.app, LAN + cellular]
                F16 ──► F42                          (login; cond: public-tier hosting decision + Cloudflare Tunnel)
Mobile UI:      F45 ──► F46                          (Phase 4; on F44's harness, #74 merged)
                F47                                  (Phase 4; on F44's harness, #74 merged)
Ingestion:    ★ F50 ··► F24                          (owner order: F50 before F24, 2026-12-14; F24 uses F44's harness)
                F24 ──┬─► F25 (text; cond: Anthropic API key)   (Phase 5; on F23's draft contract, #72 merged)
                      ├─► F26 (URLs)    ┐
                      ├─► F27 (videos)  ├─ soft: F25's Claude client
                      ├─► F28 (photos)  ┘
                      ├─► F51 (source-URL tracking strip; coupled with F26, F27)
                      └─► F48 (optional Recipe columns; recipe-table rebuild, last)
                F53                                  (prep-word extraction; independent, after F24/F25 by order)
                F24 ──► [human gate: paste → review → save on a real phone]
Recipe polish:  F24 ··► F49                          (Phase 6 unit toggle; soft after F24)
                F52                                  (Phase 6 unit plurals; independent)
```

- **Hard chains:** F16 → {F17, F42}; F38 → {F37, F39};
  F24 → {F25, F26, F27, F28, F48, F51}; F45 → F46.
- **Soft preferences:** F15, F21, F22, F36, F38 and F43 are free-floating and can run in a
  worktree beside the ingestion chain. F41 prefers F37 first (recipes need substitutes), and
  F24 prefers F38 and F39 first (their editors) and F50 first (saved double refs would
  collide on React keys). F50 has no prerequisites and is ★FOCUS, ahead of F24 by owner order
  (2026-12-14); the ingestion MVP stays ahead of the rest of Phase 4 (owner, 2026-12-13).
  F26–F28 prefer F25 first, for its Claude client. F35 prefers F36 first (its replace-on-pick
  rule). F49 prefers F24 first (partial-amount refs reach saved recipes only through it).
  F52 and F53 are free-floating.
- **Couplings to honor (mobile UI):** F45 and F46 edit the same Pantry and Utilities rows;
  F43 also edits `Utils/StoreManager.tsx`; run these one at a time, never in parallel
  worktrees. F46 leaves the Groceries tab's buttons alone by owner decision (2026-12-13), so
  F34's delete with Undo is unaffected. F44's harness must keep running once F42 adds
  Cloudflare Access (F42's development setting), and once F16 removes `dev:lan` (the harness
  uses plain `npm run dev` behind the `/api` proxy). Every later UI feature may add F44 specs
  for its own screens.
- **Couplings to honor (ingestion):** F23's draft contract (#72, `docs/recipe-format.md`) is
  the one shape every source adapter returns and F24 saves; a source needing a new field amends
  the spec in its own PR (spec §9). Saving goes through the existing recipe POST (`recipeIngredients`, invariant 7), and
  any new `Recipe` column (source URL, servings, times, image) needs a recipe-table rebuild
  script (invariants 2–3), which F17's deploy script then runs. A sidecar extractor (F27,
  possibly F26) joins F16's compose file and `milarachi-factory`'s memory budget. Every API key comes
  from the host environment, never the repo, and missing keys degrade to the deterministic
  parser or manual entry (ROADMAP *External dependencies*). F53 changes the F23 draft output
  (names, qualifiers, modifiers), so it amends `docs/recipe-format.md`, the schema snapshot if
  a field changes, and its own tests in one PR (spec §9), and it re-checks catalog
  identification and ref-name matching. F48 is that recipe-table rebuild script (invariants
  2–3, and 12 for `recipeingredientlink`); after it, F24's save writes the columns instead of
  folding them into `notes`. F51's URL helper must cover the `url` and `video` sources F26 and
  F27 produce; whichever of them lands second wires it in.
- **Couplings to honor (recipe panel):** F49 and F52 both change the RecipePanel's unit
  display (`IngredientUnitConverter.tsx`, `frontend/lib/format.ts`); run them one at a time.
  F50 and F49 both edit `RecipePanel/InstructionsListItem.tsx`; never in parallel worktrees.
- **Couplings to honor (recipes):** F37, F38 and F39 all edit the recipe modal
  (`CreateRecipeModal/`) and `backend/routers/recipes.py`; run them one at a time. Line ids
  are the contract between them: substitutes and instruction `ref`s both point at
  `RecipeIngredientLink.id`, so no save may delete and re-add a kept line. F37's live swap
  edits `RecipePanel/`, which F21 and F36 also touch. F41 extends the generate result that
  the Groceries tab renders, the file F34 edits; never run them in parallel worktrees.
- **Couplings to honor (planner):** F36 and F35 change how a pick writes rows
  (`handleMealSelect`: replace, never stack), and F35 splits the grid's cells; both keep the
  leftover offer and labels working, and neither runs in a parallel worktree with F15 or
  each other. F15 also edits the planner grid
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
  three working (F45 and F46 rework these rows).
- **Couplings to honor (grocery):** every grocery feature keeps the rules in Baseline
  *Interfaces* (and, while they remain, the F11–F14 contracts): one line per Product/Ingredient; generation writes
  only `generated` lines and never an unchecked `manual` one; only a PUT whose `checked`
  changes restocks or reverses. Sort and filter come from `product.store_id`/`storeOrder`. F34
  deletes and edits lines on the same tab: its DELETE waits for the Undo window and its qty
  PUT never carries `checked`, so neither touches F14's restock, and it shares
  `_Groceries.tsx`'s check-off state and row lock (`rowWritePending`).
- **Couplings to honor (API clients):** every new client (e.g. F15's `DailyNoteAPI`) keeps
  invariant 10.
- **Couplings to honor (deployment):** F16's Caddy snippet is the production form of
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
