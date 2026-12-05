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

**★FOCUS: `F13` — Groceries tab (store order + filter) + entry points** (gated on F19 →
F20; branches from `feature/grocery-engine`). F12, the generation engine it builds on, is
built and in review as #49, held open to ship with F13 (below). See *Shortest path to the
focus feature* below.

**F12 and F13 ship together (owner, 2026-12-04).** F12's PR #49 is complete (backend only,
gates green, push review passed) but stays open until F13 gives it a UI, so both are
verified through the app at once. F13 is built on `feature/grocery-engine` and its PR to
`main` carries F12's commits; the repo merge-commits, so merging F13's PR also marks #49
merged. Then fold back F12 first, then F13 (`/run-feature F12`, `/run-feature F13`).
F19 → F20 run from `main` as usual in the meantime. See F13's *Assumed starting state*.

ROADMAP Phase 3 is active: one standing, store-ordered grocery list (F11–F14) resting on a
catalog reshape that has landed: F18's schema and rebuild template (#30) and F7's
Product-only pantry (#32). F11's list model and API (#39) and F29's recipe/meal-plan schema
(#42: `Recipe.abbreviation`, `MealPlan.leftover`) and F31's convertible units (#46) have
landed; F12–F14 remain, with F19 (store manager) → F20 (product form) supplying the stores the
grocery list sorts and filters by, F30 (abbreviation + leftover UI) building on F29, and F8
and F10 alongside. Phase 4's household deployment is F16 (go-live at `meals.milarachi.app`)
→ F17 (deploy-on-merge), gated on Phase 3 closing (F14) and on the external `homelab` step 1
(`milarachi-factory` bootstrap). Phase 4's kiosk and PWA work, and the rest of Phases 5–6, get F-IDs
through `/new-feature` when they come up. F15, F21 and F22 (Phase 6: per-day notes, planner
outside-click, permanent founding user) already have one and are free-floating, runnable
whenever the owner picks them up. Phase 5's recipe ingestion is F23 (the format) → F24
(shared draft review → save flow) → F25–F28 (one source each: pasted text, website URLs,
cooking videos, photos); F23 has no prerequisites but sits after Phase 4 by phase order.

**Shipped work is recorded by git**, not tabulated here (`gh pr list --state merged`,
`git log --oneline main`). What each merge left behind that still matters lives in the
Baseline, the Standing invariants and, only where a remaining feature targets it, the
Completed-feature contracts below.

### Shortest path to the focus feature

F12 is built (#49, held open for F13). The path to ★FOCUS F13 is F19 → F20, both run
from `main` as usual, then F13 on a branch cut from `feature/grocery-engine` (F13's
*Branch exception*). The grocery critical path continues F13 → F14. F30 (the UI) gates
nothing in Phase 3's chain. F10, F8 and F30 can run beside F19/F20 in worktrees. F30 and F15 both edit the
planner grid (see *Couplings to honor (planner)*).

- **Do not** re-open a shipped feature's scope. Follow-up polish enters through
  `/new-feature` as a new F-ID; the shipped behavior is a Standing invariant.
- **Do not** start a superseded or gated feature; its row says why.

---

## Feature list (intake record)

**Next F-ID:** `F32`

**Superseded, never built:** F2–F5 (the per-week grocery chain, added 2026-10-10) were
superseded on 2026-10-13 by the owner's grocery v3 redesign and are replaced by F11–F14
(F2 → F11, F3 → F12, F4 → F13, F5 → F14). F6 (catalog reshape I, added 2026-10-13) was
split on 2026-10-15 into F18, F19 and F20. F9 (recipe abbreviation + meal-plan leftovers,
added 2026-10-13) was split on 2026-10-21 into F29 (schema) and F30 (UI) after scoring 7/14 → L
with Data 2 (§4.2). These IDs are retired, never reused.

- [ ] **F8** (added 2026-10-13): Ingredient substitutes: a link table to back the later swap UI.
- [ ] **F10** (added 2026-10-13): Scan to attach a barcode to an existing Product from the pantry list.
- [ ] **F12** (added 2026-10-13): Standing grocery list (rewrite of F3): generation engine for the planner's visible week; "to taste" and leftover meals skipped. (amended 2026-10-13: generation always diffs needs against pantry + current list and adds only the shortfall, so regenerating never duplicates; the shortfall function is reusable; `manual` lines, including generated lines the user re-quantified, are counted but never modified.) (amended 2026-10-25: depends on F31, convertible units; the owner's 2026-10-23 answers to risks (d) and (e) and the aggregation unit are recorded in its section; (e) narrows never-modify to unchecked `manual` lines, since a checked line with a shortfall is reset as `generated`.)
- [ ] **F13** (added 2026-10-13): Standing grocery list (rewrite of F4): Groceries tab, check-off hides a line, sorted by store order with a store filter.
- [ ] **F14** (added 2026-10-13): Standing grocery list (rewrite of F5): check-off restocks the pantry automatically. (amended 2026-10-13: was an offer, now automatic; restock goes into the latest room for previously stocked Products or no room for new ones; rooms are fixed manually afterwards.)
- [ ] **F15** (added 2026-10-13): capture free-text notes about each day that will help inform what recipes to select for the mealplan. For example, if a user adds a note 'Kids have soccer this evening' then they may select a less involved recipe for that day's dinner. notes should be displayed within the corresponding 'Days' column cell.
- [ ] **F16** (added 2026-10-14): Household deployment at meals.milarachi.app. Run meals4irl on the household Pi 5, following the hosting decision `_STRONGHOLD/decisions/2026-10-11-milarachi-app-hosting.md`: Caddy serves the built frontend and proxies /api to uvicorn on loopback, stripping the prefix (F1's contract, with no VITE_API_BASE_URL needed); uvicorn runs in a Docker container; M4I.db moves to the Pi using an online backup, with a verified restore; Caddy gets a Let's Encrypt certificate via Cloudflare DNS-01, and the name is reachable over Tailscale; the hostname m4i gives a plain-http m4i.local fallback; retires F1's self-signed certificate for phone use. Exit check: camera scanning on iOS Safari and Android Chrome via https://meals.milarachi.app, both on the LAN and over cellular. (intake decisions 2026-10-14: uvicorn runs in a Docker container per the rollout record §3, not systemd; deploy-on-merge is split out as F17; `dev:lan` and the self-signed plugin are removed entirely; meals4irl ships its Caddy site snippet for `homelab`'s Caddyfile to import; `http://m4i.local/` serves meals; gated on Phase 3 closing.)
- [ ] **F17** (added 2026-10-14): Deploy-on-merge for meals4irl, split from F16: a GitHub Actions test job, and the per-app deploy script the `homelab` poller runs (pre-deploy online backup, migrations, `/api/healthz` check, roll back to the previous image), per the rollout record §3.
- [ ] **F19** (added 2026-10-15): Store manager (split from F6): GET /stores/, POST /store, GET|PUT|DELETE /store/{id} (409 on delete while a Product references it, preferably via an explicit pre-check), storesAPI.ts, and a StoreManager in Utils after RoomManager (Tailwind + lucide like RoomManager, no MUI).
- [ ] **F20** (added 2026-10-15): Product form: no ingredient + store picker (split from F6): ProductCreateForm makes the ingredient optional and adds an optional store select; the scan flow skips ingredient resolve/create when the ingredient is blank.
- [ ] **F21** (added 2026-10-19): DOM-ID-based outside-click detection. (intake decisions 2026-10-19: replace the `getElementById` lookups with React refs so a click outside an open planner panel actually closes it, which it never does today; remove the copied handler in `Utils/_Utils.tsx`.)
- [ ] **F22** (added 2026-10-19): empty-state UI for users. (intake decisions 2026-10-19: zero users must not be possible, so no empty-state UI; the household's initial user is permanent and cannot be deleted unless the whole account and household is closed; an explicit founder flag on `User` via a user-table rebuild script marks it, Rehan on the live DB, and `DELETE /user/{id}` refuses it with 409; closing a household is out of scope, since no account or household model exists.)
- [ ] **F23** (added 2026-10-19): ingest recipes from various sources, process into standardized, streamlined, structured format that we'll define. (intake decisions 2026-10-19: split into F23–F28; F23 is the format alone, defined first as its own F-ID: a written spec plus the updated draft wire contract and canonical renderer/parser, with no DB change.)
- [ ] **F24** (added 2026-10-19): Consider leveraging RecipeExtractor Developer API (https://recipeextractor.com/) or sleeper/recipe-extractor repo (https://github.com/sleeper/recipe-extractor) as the ingestion tool, and then transformation into standardized format within meals4irl. (intake decisions 2026-10-19: F24 is the shared, phone-first draft review → save flow and the extractor seam every source plugs into; the extractor choice is made at F24's planning among the RecipeExtractor API, sleeper/recipe-extractor (possibly forked and reconfigured for Anthropic Claude) and an in-house schema.org JSON-LD + Claude extractor; one F-ID per source follows.)
- [ ] **F25** (added 2026-10-19): Recipe ingestion source: pasted text (split from F23's intake), an LLM-backed parser replacing the deterministic `/recipe/draft` stub.
- [ ] **F26** (added 2026-10-19): Recipe ingestion source: recipe website URLs (split from F23's intake).
- [ ] **F27** (added 2026-10-19): Recipe ingestion source: cooking videos such as YouTube, Instagram Reels and TikTok (split from F23's intake).
- [ ] **F28** (added 2026-10-19): Recipe ingestion source: photos and screenshots of recipe cards, cookbook pages and screens (split from F23's intake).
- [ ] **F30** (added 2026-10-21): UI child of F9 (split), depends on F29: abbreviation in the recipe create modal and a new edit mode of CreateRecipeModal opened by the unwired Edit button in RecipePanelHeader; planner shows "<abbreviation> LO" for leftover slots (title fallback); adding a Dinner offers to fill Lunch two days later as a leftover for the dinner's users (invariant 8). Users whose target lunch is already filled are skipped and named in the prompt, never duplicated (check via GET /meal_plans/?start_date=<target date>, covering Fri/Sat dinners); declining adds nothing.

---

## Backlog summary (remaining work only)

| Order | Feature | Effort | Depends on | Phase |
|---|---|---|---|---|
| 1 | **F12** — Grocery generation engine (visible week) (built; #49 held for F13) | L | — | 3 |
| 2 | **F19** — Store manager (Store CRUD + Utils UI) | M | — | 3 |
| 3 | **F20** — Product form: no ingredient + store picker | M | F19 | 3 |
| 4 | **F30** — Abbreviation + leftover UI (recipe edit mode, LO label, lunch offer) | M | — | 3 |
| 5 | **F8** — Ingredient substitutes link table | S | — | 3 |
| 6 | **F10** — Scan to attach a barcode to an existing Product | S | — | 3 |
| ★ 7 | **F13** — Groceries tab (store order + filter) + entry points **[FOCUS]** | L | F12, F20 | 3 |
| 8 | **F14** — Restock on check-off | M | F13 | 3 |
| 9 | **F15** — Per-day planner notes in the Days column | M | — | 6 |
| 10 | **F16** — Household deployment at `meals.milarachi.app` | L | F14; homelab#P2 (rollout step 1: Caddy, poller, backups on milarachi-factory) | 4 |
| 11 | **F17** — Deploy-on-merge (CI + poller deploy script) | M | F16 | 4 |
| 12 | **F21** — Planner outside-click via React refs | S | — | 6 |
| 13 | **F22** — Permanent founding user | M | — | 6 |
| 14 | **F23** — Recipe ingest format (spec + draft contract) | M | — | 5 |
| 15 | **F24** — Recipe draft review → save flow + extractor seam | L | F23 | 5 |
| 16 | **F25** — Ingest source: pasted text (LLM parser) | M | F24; cond: an Anthropic API key available to the backend from the environment, never the repo | 5 |
| 17 | **F26** — Ingest source: recipe website URLs | M | F24; soft: F25 | 5 |
| 18 | **F27** — Ingest source: cooking videos | L | F24; soft: F25 | 5 |
| 19 | **F28** — Ingest source: photos / screenshots | M | F24; soft: F25 | 5 |

**Effort tally (remaining).** 40 pts (S=1 / M=2 / L=3 / XL=5). Each Effort is derived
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
| **F19 — Store manager** | pending | `feature/store-manager` | — |
| **F20 — Product form: no ingredient + store picker** | pending | `feature/product-form-store` | — |
| **F8 — Ingredient substitutes** | pending | `feature/ingredient-substitutes` | — |
| **F30 — Abbreviation + leftover UI** | pending | `feature/meal-leftovers-ui` | — |
| **F10 — Scan to attach a barcode** | pending | `feature/attach-barcode` | — |
| **F12 — Grocery generation engine** | in-review | `feature/grocery-engine` | [#49](https://github.com/4IRL/meals4irl/pull/49) |
| **F13 — Groceries tab** ★FOCUS | pending | `feature/groceries-tab` | — |
| **F14 — Restock on check-off** | pending | `feature/grocery-restock` | — |
| **F15 — Per-day planner notes** | pending | `feature/daily-notes` | — |
| **F16 — Household deployment** | pending | `feature/household-deploy` | — |
| **F17 — Deploy-on-merge** | pending | `feature/deploy-on-merge` | — |
| **F21 — Planner outside-click via refs** | pending | `feature/planner-outside-click` | — |
| **F22 — Permanent founding user** | pending | `feature/founding-user` | — |
| **F23 — Recipe ingest format** | pending | `feature/recipe-format` | — |
| **F24 — Recipe draft review → save** | pending | `feature/recipe-draft-review` | — |
| **F25 — Ingest: pasted text** | pending | `feature/ingest-text` | — |
| **F26 — Ingest: website URLs** | pending | `feature/ingest-url` | — |
| **F27 — Ingest: cooking videos** | pending | `feature/ingest-video` | — |
| **F28 — Ingest: photos / screenshots** | pending | `feature/ingest-photo` | — |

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

## Baseline: the codebase as it exists today (`main` at #46 / `0bbee44`)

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
`text`/`ref` segments (`ref` by `ri_id`, or `ingredient_index` on create); `Recipe` also
has nullable `abbreviation` (stripped, blank → null, not unique, no length cap) and a
`UNIQUE(title)` the live table enforces too; `RecipeKind`; `MealPlan` (`user_id` optional on
create: absent broadcasts to every user; `leftover` bool, NOT NULL, default false, with no
DDL DEFAULT, so every writer must set it, which the model default does); `User`;
`DailyNote` (table only, no router or frontend: nullable `day`/`notes`, no unique
constraint on `day`; the live table is empty); `Product` (nullable unique barcode, `brand`, package
size `containerSize`/`containerUnit`, nullable `ingredient_id`, nullable `store_id` FK
`store.id`, nullable finite float `storeOrder` meaningful only within its `store_id`, null =
top); `Store` (`name` unique, `color` required `#rrggbb`; model and table only, no router or
UI); `Room` (hierarchical);
`PantryItem` (stock of a Product: required `product_id` with a `product` relationship,
nullable `room_id`, float `qty` = number of the Product's containers, `expiryDate`,
`lastStocked`, soft-delete `listed`; no size, unit, brand, store or ingredient of its own;
`PantryItemPublic` embeds `product: ProductPublic`); `GroceryListItem` (the one standing
grocery list, F11: exactly one of `product_id`/`ingredient_id`, each unique and
`ON DELETE CASCADE`; `qty` > 0 finite; `unit` `IngredientLineUnit`, required on ingredient
lines and null on product lines, both enforced by CHECK constraints; `checked`; server-managed
`source` `generated` | `manual`; `GroceryListItemPublic` embeds `product` (with
`store_id`/`storeOrder`) and `ingredient`). No substitute exists yet. The live `M4I.db` has
the rebuilt `product`, the `store` table and the Product-only `pantryitem` (F18 and F7
migrations, 2026-10-18), and the rebuilt `recipe` (with `abbreviation` and `UNIQUE(title)`)
and `mealplan` (with `leftover`) (F29 migration, 2026-10-21: 8 recipes and 44 meal plans,
nothing merged or dropped); rollback snapshots `backend/M4I.db.pre-f18-migration`,
`backend/M4I.db.pre-f7-migration` and `backend/M4I.db.pre-f29-migration`. The F7
data fixes left barcode-less Products "Strawberries", "Ragu" and "Kerrygold butter" (rows
#1–#3) and a duplicate "Sweet Cream Butter" Product #4 with no pantry rows. `create_all`
adds the empty `grocerylistitem` table at the backend's first start after #39 (additive, no
script); from then on its DDL is frozen. Unit columns are enum-typed via
`backend/enums.py` + `models/_column_types.values_stored_enum` (stored as values, e.g.
`'fl oz'`): `ContainerUnit` and `IngredientLineUnit` are both mass | volume |
`countUnitsEnum` (`ea`); no packaging unit exists, and a packaging `containerUnit` is a 422.
`Ingredient.volumeUnit` is the density's denominator, a volume unit or `ea`
(`values_stored_enum(volumeUnitsEnum, countUnitsEnum)`), so a density is mass per volume or
mass per each; `densityUnitsEnum` covers both (`g/mL`, `g/ea`, …). A multi-enum column
(`Ingredient.volumeUnit`, `Product.containerUnit`, `GroceryListItem.unit`) reads back plain
strings, never enum members. `x` is never a column value: the API rejects it (422) and only
`convert_quantity` accepts it, as an alias of `ea`. The seed egg is 50 g per `ea`.
`models/_validators.reject_non_finite` is the shared NaN/Infinity field validator.
`backend/services/unit_conversion.py` holds the conversion math: `convert_quantity` resolves
mass, volume and count families (`normalize_unit` maps `x` → `ea`), bridges mass ↔ volume
through a per-volume density and mass ↔ `ea` through a per-`ea` density, and raises a
`ValueError` (a 400 from `GET /ingredient/{id}/convert`) for count ↔ volume or a density of
the wrong kind.

**Interfaces.** One router per resource in `backend/routers/`, no path prefix: singular
item routes (`POST /room`, `GET|PUT|DELETE /room/{id}`), plural lists with a trailing slash
(`GET /rooms/`), plus `GET /product/by_barcode/{barcode}`, `GET /ingredient/{id}/convert`,
`POST /recipe/draft` (deterministic stub), `GET /recipe/{id}/canonical`, `GET /healthz`
(503 with the same body when a dependency is unhealthy). Recipe POST/PUT 409s name the cause
(orphan FK, duplicate title or other). Recipe and meal-plan responses carry `abbreviation` and
`leftover`; `PUT /recipe/{id}` returns 422 for an explicit null `title` or `recipe_kind_id`
(null `abbreviation` clears it), and `PUT /meal_plan/{id}` returns 422 for an explicit null
`leftover`. The grocery list has `GET /grocery_items/` (unchecked
only unless `include_checked=true`), `POST /grocery_item` (an upsert: an existing line for
that Product/Ingredient is unchecked, gets the posted `qty`/`unit`, never summed, and becomes
`manual`), and `PUT|DELETE /grocery_item/{id}`, with no single-item GET. A PUT that sets
`qty` or `unit` makes the line `manual`, but a PUT of `checked` alone leaves `source` as it is.
A `unit` on a product line is a 422.
FK violations map to 409 via `is_fk_violation()` (SQLite does not name the column, so
product's 409 reads "Referenced ingredient or store does not exist.", pantry's
"Referenced product or room does not exist." and the grocery list's "Referenced product or
ingredient does not exist."). Every pantry response (list, get, create,
update, delete) embeds the row's Product; `DELETE /pantry_item/{id}` serializes it before
deleting. An app-wide
`RequestValidationError` handler in `app.py` stringifies NaN/Infinity so a 422 body stays
serializable. CORS allows only the four `localhost`
origins (5173/8000 × http/https; see invariant 10).

**Key modules / UI.**
- `frontend/components/M4I.tsx`: tab shell (Meals, Pantry, Groceries, Utils); the
  Groceries tab is a static mock (`sampleGrocery`).
- `frontend/components/MealPlanner/`: planner grid, recipe panel, create-recipe modal;
  logic split into `_MealPlannerFunctions/`.
- `frontend/components/Pantry/`: pantry table (Item = Product name, size/unit from the
  Product; search matches Product name, brand and the linked ingredient's name/qualifiers;
  ingredient-less Product rows stay visible; edit/archive/restore, room filter); the Edit
  modal edits qty, room, stocked-on and expiry and shows brand/size/unit read-only;
  `ScanModal/` (camera scan via `frontend/hooks/useCamera.ts` + `useScanLoop.ts`) stocks any
  Product, ingredient-less ones included, with `{product_id, qty, room_id, lastStocked}`.
  "Add Item" opens the same modal without a barcode: a product picker over `GET /products/`
  or a barcode-less create form that warns about same-named Products. The create form's
  searchable, alphabetized ingredient combobox picks an existing ingredient (its density and
  units editable; the density's "Per Unit" select offers volume units and `x`) or creates
  one. Its container-unit select offers mass, volume and `x`. There is still no Product edit
  UI.
- **`ea` displays as `x`** everywhere the frontend shows a unit: `frontend/lib/format.ts`'s
  `unitLabel` and `formatQtyUnit` (`12x`, `2 cup`) back the product label, the pantry size
  cell, the Edit modal, ScanModal's `InstanceList`, the unit selects and the recipe panel's
  `IngredientUnitConverter`; option values and API payloads stay `ea`. The converter treats
  `x` as `ea`, offers the line's own unit family first and opens only with two or more
  options (mass ↔ `x` with a per-`ea` density, mass ↔ volume with a per-volume one).
  `services/canonical_recipe.py` renders `ea` as `x` too. `frontend/assets/constants.ts`
  mirrors the backend: `countUnits` (`['ea']`), `containerUnitOptions`,
  `ingredientVolumeUnitOptions` (volume units plus `ea`).
- `frontend/components/Utils/`: users, recipe kinds, `RoomManager`.
- `frontend/api/*API.ts` extend `BaseAPI`; `baseAPI.ts`'s `resolveApiBase` defaults the
  base to same-origin `/api`, overridable at build time by `VITE_API_BASE_URL` (trailing
  slash stripped).
- `vite.config.ts` (also Vitest's config; type-checked without `@types/node`) exports a
  `({ command, mode })` function. A shared `apiProxy` on both `server.proxy` and
  `preview.proxy` forwards `/api` to `http://127.0.0.1:8000` with the prefix stripped.
  Only `serve` in mode `lan` (`npm run dev:lan`) adds `server.host: true` and the
  `@vitejs/plugin-basic-ssl` self-signed cert, plus a `lanExposureWarning` plugin that warns
  at dev-server startup that the unauthenticated API is LAN-reachable; plain `npm run dev`
  is `http://localhost:5173`. `frontend/__tests__/viteConfig.test.ts` pins the proxy, the
  mode gate and the warning; README "Mobile dev (LAN + HTTPS)" has the phone workflow.
  `npm run dev:all` (and `dev:all:lan`) runs `dev:api` (uvicorn) beside Vite through
  `concurrently`. `package.json` `engines.node` records the Node floor.
- `backend/services/recipe_draft.py`: the deterministic header-split stub behind
  `POST /recipe/draft`. `RecipeDraftRequest` takes `raw_text` (50k cap); `RecipeDraftResponse`
  carries `title`, `notes`, `recipe_kind_id`, `recipe_ingredients` (`qty`, free-text
  `unit`, `name`, `qualifiers`), `recipe_instructions` (`order`, segment `content`) and
  `warnings`. `services/canonical_recipe.py` renders a Recipe as the canonical
  Notes/Ingredients/Instructions text the stub parses back. No frontend calls
  `/recipe/draft`; recipes are authored in the planner's create-recipe modal, which has no
  abbreviation input, and the planner never reads `leftover` (both are F30).
  `RecipePanel/RecipePanelHeader.tsx`'s Edit button is unwired, and no recipe edit UI exists.
  The frontend types (`frontend/types/MealPlanTypes.ts`) do not declare `abbreviation` or
  `leftover` yet.
- `backend/scripts/migrate_unit_strings.py`: the template for idempotent value-normalizing
  migrations that refuse to run without a fresh `M4I.db.bak`; it also supplies the shared
  `assert_recent_backup` gate. It skips a statement whose `table.column` (parsed from its
  label) no longer exists, so its `pantryitem.containerUnit` statement is now a no-op. It
  leaves `ingredient.volumeUnit` `ea` alone, as a valid per-each denominator.
- `backend/scripts/rebuild_product_table.py`: the template for table rebuilds, run as
  `cd backend && .venv/bin/python -m scripts.rebuild_product_table` (the file form cannot
  import `scripts.`). Frozen DDL; FKs off before `BEGIN IMMEDIATE`; create `X_new` → copy
  with explicit ids → drop → rename → recreate indexes → `foreign_key_check` + row count,
  rolling back on any failure; idempotence keyed on the new columns; a no-op needs no backup.
  Tests build the old DDL by hand (`backend/tests/test_rebuild_product_table.py`).
- `backend/scripts/rebuild_pantryitem_table.py` (F7): the same pattern for `pantryitem`, plus
  data fixes keyed to the live DB's recorded rows; it aborts unchanged on any other legacy
  data, and on the live DB it is now a no-op ("already rebuilt").
- `backend/scripts/rebuild_recipe_mealplan_tables.py` (F29): rebuilds `recipe` and `mealplan`
  in one transaction under the owner's conform-and-report data policy (invariant 2): stray
  indexes and triggers are dropped before the duplicate merge, extra columns are left behind,
  duplicate titles merge into the lowest id (meal plans repointed, the duplicates' links and
  instructions dropped), and every change is printed; it aborts unchanged on a partial state,
  a missing table or legacy column, or a failed `foreign_key_check` or row count. On the live
  DB it is now a no-op ("already rebuilt"); tests in `backend/tests/test_rebuild_recipe_mealplan_tables.py`.

**Tests & CI.** Backend 566 passed / 5 skipped (the skips are the deferred DailyNote
contracts in `backend/tests/test_deferred_features.py`); frontend 33 files / 368 tests;
`npm run typecheck` and `npm run lint` at zero. No CI workflow; `main` is protected and
changes land by PR.

**Deployment.** None. Dev only: uvicorn on `localhost:8000`, Vite on `localhost:5173`
(`dev:lan` scanning verified on iOS Safari and Android Chrome).
No `docker/` directory or Dockerfile exists. `backend/database.py`
hard-codes the database file as `M4I.db` beside itself (no path override). A database that
predates F18/F7/F29 needs `scripts.migrate_unit_strings`, `scripts.rebuild_product_table`,
`scripts.rebuild_pantryitem_table` and `scripts.rebuild_recipe_mealplan_tables`, in that
order, each after a fresh backup, before the backend starts (CLAUDE.md, README "Schema
changes"); otherwise product, pantry, recipe or meal-plan reads 500. No
`.github/` directory exists. Household hosting is decided outside this repo:
`_STRONGHOLD/decisions/2026-10-11-milarachi-app-hosting.md` (names, TLS, access tiers,
app contract) and `2026-10-13-household-hosting-rollout.md` (host roles, rollout order,
deployment rules §3, backups §4); `milarachi-factory` (the Beelink mini PC) and its Caddy, Tailscale and deploy
poller come from the `homelab` repo.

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
12. **Rebuilds of `product` or `ingredient` turn foreign keys off before `BEGIN`**, as the
    rebuild template does. With FKs on, the rebuild's `DROP TABLE` cascades into
    `grocerylistitem` (`ON DELETE CASCADE`) and silently deletes its lines (F11, #39).
13. **Container units stay convertible, and `ea` is shown as `x`.** No packaging unit
    returns to `ContainerUnit`; `ea` converts only to mass, through a per-`ea` density, and
    an unbridgeable pair raises `ValueError`; the frontend never displays the text `ea` (it
    goes through `unitLabel`/`formatQtyUnit`), and `x` is never stored in an enum-typed
    unit column (legacy `RecipeIngredientLink.unit` `x` rows stay as they are) (F31, #46).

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

**F18 — Catalog schema: product table rebuild** (#30). Targeted by F19 (the `store` table),
F20 (ingredient-less Products, `store_id`), F12–F13 (`store_id`/`storeOrder` sort and
filter) and F17 (its deploy script runs the rebuild scripts). The contract: `store(name
UNIQUE, color #rrggbb, id)`; `product` columns `…, ingredient_id NULL, store_id NULL FK
store.id, storeOrder FLOAT NULL, id`, with `storeOrder` rejecting NaN/Infinity at the API;
`ProductUpdate` may clear `ingredient_id`. Rebuild scripts follow `rebuild_product_table.py`
(Baseline, Key modules), run as `python -m scripts.<name>`, and stay idempotent and
backup-gated (`rebuild_pantryitem_table.py` is the second).

**F11 — Standing grocery list: model + API** (#39). Targeted by F12 (writes lines), F13
(renders, checks off and manually adds them) and F14 (restocks on check-off). The contract:
one `grocerylistitem` row per Product or Ingredient (exactly one target, each unique,
`ON DELETE CASCADE`). A product line's `qty` counts containers and its `unit` is null. An
ingredient line's `qty` is an amount in its required `IngredientLineUnit` (mass | volume |
`ea`). `checked` means bought and hidden from the default list. **`source` records who owns
the quantity.** `manual` lines (created by `POST /grocery_item`, or any PUT that sets `qty` or
`unit`) are never written by generation (F12 narrows this, owner 2026-10-23: a checked line
with a positive shortfall may be reset as `generated`; F12 risk (e)). A PUT of `checked`
alone leaves `source` unchanged, and the API never writes `source` directly. A manual re-add
of an existing line unchecks it and sets its `qty`/`unit` to the posted values, never
summing. A checked line keeps its Product/Ingredient's unique slot. List responses embed the
Product (`store_id`, `storeOrder`) and the Ingredient. Routes and 409/422 behavior are as in
Baseline *Interfaces*; a rebuild of `product` or `ingredient` must keep invariant 12.

**F29 — Recipe/meal-plan schema: abbreviation + leftover** (#42). Targeted by F12 (skips
`leftover` meal plans), F30 (sets and shows `abbreviation`, labels and creates `leftover`
lunches, edits recipes through `PUT /recipe/{id}`) and F17 (its deploy script runs the
rebuild). The contract: `recipe.abbreviation VARCHAR NULL` (stripped, blank → null, not
unique, uncapped; on `RecipeBase`, so in every recipe response and the nested create body,
and on `RecipeUpdate`, where null clears it); `recipe` `UNIQUE(title)`; `mealplan.leftover
BOOLEAN NOT NULL` with no DDL DEFAULT (model default false; explicit null is 422 on POST and
PUT; lax bool coercion like the repo's other bools). `rebuild_recipe_mealplan_tables.py` is
idempotent and backup-gated and keeps the data policy in invariant 2.

**F31 — Convertible units** (#46). Targeted by F12 (converts every need and stock row), F13
(its manual-add unit picker and line display) and F20 (edits the same Product create form).
The contract: `ContainerUnit` = mass | volume | `ea`; `Ingredient.volumeUnit` holds a volume
unit or `ea`, and it reads back as a plain string (never call `.value` on it);
`services/unit_conversion.convert_quantity(qty, from_unit, to_unit, density=…,
density_mass_unit=…, density_volume_unit=…)` accepts `x` as `ea` (`normalize_unit`),
converts mass ↔ `ea` only through a per-`ea` density and raises `ValueError` for any pair it
cannot bridge, which a caller reports rather than drops. The frontend shows `ea` as `x`
through `frontend/lib/format.ts` (`unitLabel`, `formatQtyUnit`) and sends `ea`
(invariant 13). Stored recipe links with unit `x` are left as they are.

## Deferred follow-ups (confirmed, unscheduled, no F-ID yet)

- **"Migration pending" lifespan log** *(optional, from #30's push review)*: log at startup
  when `product` lacks `store_id`, so a skipped rebuild script is visible (for F16/F17). S.
- **Open push-review minors from #36 and #37** *(`plans/completed/push-review-findings/reviews/push-review-fix-push-review-findings.md`,
  `plans/completed/dev-all-script/reviews/push-review-chore-dev-all-script.md`)*: e.g. a 404 from the
  recipe-detail fetch is neither logged nor shown, `vite preview --mode lan` gets no LAN
  warning, pin `MigrationStatement` fields to their SQL, keep NaN out of `parseDensity`,
  `strictPort: true`, and optional dev-script wiring tests. Promote what is still wanted
  through `/new-feature`. S.
- **Duplicate "Sweet Cream Butter" Product #4** *(from F7 data fix 1, owner decision
  2026-10-18)*: it kept its barcode and ingredient #44 "Butter" (a near-duplicate of #4
  "butter") and now has no pantry rows; merge or delete it once a Product edit/merge path
  exists.
- **`containerSize` accepts +Infinity** *(from F18 Step 3 review)*: `Product`
  `containerSize` (`gt=0`) lets `inf` through, and a stored `inf` 500s every product list
  (the pantry column is gone since F7). Reuse `models/_validators.reject_non_finite`. S.
- **Open push-review minors from #39** *(`plans/completed/grocery-list-model/reviews/push-review-feature-grocery-list-model.md`)*:
  missing tests (an upsert onto a `generated` product line becoming `manual`, an empty-body
  PUT, a PUT of `qty` + `unit` together, the non-FK UNIQUE-race 409); `raise … from exc` in
  `grocery_items.py`; a retry-hint 409 detail for the UNIQUE race; renaming the PUT body
  param to `grocery_item_data`; and comment/docstring tidies. Promote through `/new-feature`
  or fold into F12, which edits the same router. S.
- **Open push-review minors from #42** *(`plans/completed/recipe-mealplan-schema/reviews/push-review-feature-recipe-mealplan-schema.md`)*:
  use the shared `reject_null_for_required_field` validator on `MealPlanUpdate`; print the
  child rows dropped with merged duplicates; drop or report stray views on recipe/mealplan;
  simplify the duplicate-group query; test a `leftover` True → False PUT, a recipe-side
  missing-column abort and a row-count-mismatch abort. None may change the recipe/mealplan DDL or model columns. Promote
  through `/new-feature`, or fold the `MealPlanUpdate` one into F30, which edits meal plans. S.
- **Open push-review minors from #46** *(`plans/completed/convertible-units/reviews/push-review-feature-convertible-units.md`)*:
  drop `convert_quantity`'s unreachable count passthrough and tighten `_resolve`'s count
  branch; name the attempted units in the count-path errors; fix the stale `x` comment in
  `frontend/assets/constants.ts`; simplify `IngredientUnitConverter`'s family bridge; tests
  for `unitOverride='x'`, an instruction ref in `ea`, mass → count with a per-volume
  density and a seeded egg read back; optionally an operator note to check older DB copies
  for packaging `containerUnit` values before running F31 code on them. The review file
  lists the rest (smaller simplifications and style nits). Promote through `/new-feature`,
  or fold the `unit_conversion` ones into F12, which calls it. S.
- **Store/storeOrder invariants for F19/F20** *(from #30 type review)*: `Store.name` accepts
  empty/whitespace; `color` case is not normalized; `storeOrder` may be set while `store_id`
  is null; per-FK 409 messages would need `session.get` pre-checks.
- **Phase 4 decomposition inputs** *(from the pre-adoption roadmap)*: the deployment half
  is now F16 + F17, following the 2026-10-11 and 2026-10-13 hosting decisions (Caddy with
  Let's Encrypt via Cloudflare DNS-01, not `tailscale cert`; rejected earlier:
  `cloudflared` ingress rules alone, since they do not rewrite paths, and FastAPI serving
  the bundle). Nightly restic → R2 backups of the online-backup snapshots are `homelab`'s
  (rollout record §4). Still without an F-ID: the kiosk experience (large-format planner,
  cook mode whose "mark cooked" decrement clamps pantry stock at zero and flags
  shortfalls, wake lock; hardware research in `plans/kiosk/research-kiosk-hardware.md`)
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

## F8 — Ingredient substitutes link table · Phase 3 · Effort S · (added 2026-10-13)

**Goal.** Record that one ingredient can stand in for another, to back a later swap UI
([Feature list](#feature-list-intake-record)).

**Rank rationale.** Independent and small; it can run in a worktree beside the grocery
chain.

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

## F10 — Scan to attach a barcode to an existing Product · Phase 3 · Effort S · (added 2026-10-13)

**Goal.** From the pantry list, scan a barcode and attach it to that row's barcode-less
Product, so produce or migrated Products gain a barcode later
([Feature list](#feature-list-intake-record)).

**Rank rationale.** It completes the "barcode later" path F7's migrated Products rely on;
small and frontend-only.

**Dependencies.** None open (F7 merged, #32: every pantry row has a Product).

**Sizing.** unscored (intake estimate S); split check pending.

**Assumed starting state** = **Baseline**.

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

## F12 — Grocery generation engine (visible week) · Phase 3 · Effort L · (added 2026-10-13)

**Goal.** Generating for the planner's visible week adds that week's shortfall (needs minus
pantry stock minus what the list already holds) to the standing list, correctly enough to
meet the ROADMAP capability 3 example ([Feature list](#feature-list-intake-record)).
Generation is always a diff, so re-running it is safe: it adds only what is still missing
and never duplicates or drops lines (owner decision, 2026-10-13).

**Rank rationale.** The app's core promise; all of the hard math lives here.

**Dependencies.** F31 merged (#46: every `containerUnit` is a measure or `ea`, an Ingredient's density may be mass per `ea`, and `x` reads as `ea`, so every need converts; owner decision 2026-10-23, dd-261023-004..010). F29 merged (#42: `MealPlan.leftover`, which generation skips; F30's UI is not needed). F11 merged (#39: writes `GroceryListItem`).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = **Baseline**, plus F11's, F29's and F31's shipped contracts
(Completed-feature contracts). F12 is implemented on `feature/grocery-engine`, pushed as
PR #49 (in-review) and held open to ship with F13 (owner, 2026-12-04): never delete or reset
that branch; F13 branches from it.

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
  turns them into pantry stock (until F14 ships they count nowhere, risk (e); after F14,
  whether ingredient-only lines still count nowhere turns on F14 risk (a)).
- **Shared shortfall function:** the "need − available" computation is a pure function
  taking meals and an availability source, so the later recipe-sufficiency indicator
  (pantry + list) and pantry recipe explorer (pantry only) can reuse it.
- **Product resolution:** with several Products, take the most recently stocked
  (`lastStocked`, highest `id` breaks ties); the shortfall becomes a product line of
  rounded-up whole containers. With no usable Product, an ingredient line carries the
  amount and unit.
- **`source` decides what generation may write.** Every unchecked line, `manual` or
  `generated`, counts as available in the shortfall. A positive shortfall is written only
  to an unchecked `generated` line (raising its `qty`), to a checked line (reset, below) or
  to a new `generated` line. An **unchecked `manual` line is never modified**: its `qty`,
  `unit` and `source` come out of generation byte-for-byte unchanged. When the remaining
  shortfall would land on a Product/Ingredient whose line is unchecked and `manual`, nothing
  is written, and the response lists it as "you set N, the plan needs M" for F13 to show. A
  **checked** line (`manual` or `generated`) whose Product/Ingredient has a positive
  shortfall is unchecked and reset to the shortfall as `generated`, overwriting its old
  `qty`, `unit` and `source` (owner, 2026-10-23, risk (e)), and the response lists it in
  `reset`; a checked line with no shortfall stays checked and unchanged. Apart from that
  reset, generation never lowers or deletes any line.
- A zero shortfall everywhere adds nothing, and the response says the list is already
  sufficient (no confirm modal).
- Tests pin the owner's `ea` examples (F31): 3 eggs plus at most 9 more across the plan →
  one 12-`ea` carton; a pantry row of 0.5 egg cartons counts as 6 eggs; 3 red bell peppers
  with a size-1 `ea` Product → a 3-container line.
- Tests pin the capability 3 example (need 50 fl oz; 0.5 × 24 fl oz in stock → 2 × 24 fl
  oz containers), a three-person shared dinner counted once, a leftover lunch adding nothing, a
  "to taste" skip, a zero-product ingredient line, a two-product default, **regenerating
  twice adds nothing**, swapping one recipe and regenerating adds only that recipe's
  shortfall, **a manual line below the need is left unchanged and reported**, **a
  generated line the user lowered (now `manual`) is not raised back**, a manual line
  above the need is not lowered, **a checked line (`manual` or `generated`) with a positive
  shortfall is unchecked and reset to it as `generated` and listed in `reset`**, and a
  checked line with no shortfall is left checked, unchanged and not in `reset`.
- The inverted second example in the spec comment at `frontend/types/MealPlanTypes.ts:12-23`
  is fixed in passing. All suites green.

**Test-suite deltas.** Service unit tests (math and resolution) plus router tests for the
generate endpoint.

**Open risks / decisions.** (a) Generation only adds, so a recipe removed from the plan
leaves its lines on the list for the user to delete. The standing list does not record
which week a line came from, so lowering lines safely would need provenance, which is out
of scope. (b) `RecipeIngredientLink.unit` is free text, but a grocery ingredient line's
`unit` is enum-typed (`IngredientLineUnit`, F11). F31 supplies the `x` → `ea` read alias
(`unit_conversion.normalize_unit`); assumed per DD policy (reviewed at F12's merge gate): a link unit that still cannot convert
(unparseable, or cross-family with no density) is skipped and listed in the response's
`unresolved`, never silently dropped or stored as free text. (c) Container units against
recipe needs: resolved by F31 (no packaging units; mass ↔ `ea` through a per-`ea` density).
Resolved by the owner, 2026-10-23: (d) never-stocked Products are eligible as the default
Product, ranked after stocked ones (highest `id` first). (e) A checked line with a new
shortfall is reset as `generated`, and never-modify covers only unchecked `manual` lines
(stated in the `source` bullet above). Known pre-F14 gap, accepted by the owner
(2026-10-25): until F14 ships, checked (bought) lines are neither restocked into the pantry
nor counted as available, so regenerating after a shopping trip unchecks and resets every
bought line whose need the pantry does not cover (listed in `reset`). Whether this gap
outlives F14 for ingredient-only lines turns on F14 risk (a), still open. Aggregation:
an ingredient's needs are summed in the chosen Product's `containerUnit`, so the container
count is clear; a new ingredient line (no Product) uses base units (g / mL / `ea`). Fold
#39's open push-review minors (Deferred follow-ups) into F12, which edits the same router.
Assumed per DD policy (reviewed at F12's merge gate): the endpoint is
`POST /grocery_items/generate?start_date=YYYY-MM-DD` (7-day half-open window, Sunday-start
planner), returning `{lines, manualConflicts, unresolved, sufficient, reset}`. The `reset`
field is the owner's decision (2026-10-25), not a DD assumption: it lists the ids of the
checked lines generation unchecked and reset, so F13 can tell the user. A reset line also
appears in `lines`, the full set of lines generation wrote; F13 matches `reset` ids
against `lines` so each line shows once.

---

## F13 — Groceries tab (store order + filter) + entry points · Phase 3 · Effort L · ★FOCUS · (added 2026-10-13)

**Goal.** The Groceries tab is real: one line per Product or Ingredient, check-off hides a
line, lines sort by store order with a store filter, and the list is fed from the planner
and the pantry ([Feature list](#feature-list-intake-record)).

**Rank rationale.** The user-facing half of capability 3; it carries the phase's
real-device exit criteria.

**Dependencies.** F12 (hard: its API); F20 (hard: stores exist through F19 and Products
can be assigned a store, so the store sort, pills and filter have data). Mobile
verification through `npm run dev:lan` (until F16 retires it).

**Sizing.** unscored (intake estimate L); split check pending.

**Branch exception (owner, 2026-12-04; see *Where the work stands*).** F12 is not on `main`:
its PR #49 is held open to ship with F13. Before `/run-feature F13`, create the branch from
F12's and bring in `main`, once F19 and F20 have merged: run
`~/.claude/hooks/gh-app-token/gh-git.sh fetch origin`, then `git branch --no-track feature/groceries-tab
origin/feature/grocery-engine`, `git checkout feature/groceries-tab && git merge origin/main` (this
carries F19/F20; resolve META-PLAN conflicts by keeping `main`'s ★FOCUS/hold text and the
branch's F12 re-score), and return to `main`; `/run-feature` then checks out the existing branch. F13's PR targets `main` and
includes F12's commits, so its push review re-reads F12's code. When it merges, #49 shows
merged: fold back F12, then F13.

**Assumed starting state** = F20's *Expected end state* on `main`, plus F12's *Expected end
state* as it stands on `feature/grocery-engine` (PR #49, unmerged by design; check its facts
with `git show feature/grocery-engine:<path>` or on the F13 branch after the merge above). Verify:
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
  lines left below the plan's need, so a user-owned quantity is never silently short, and
  names the checked lines listed in F12's `reset` (unchecked and reset to the shortfall;
  they also appear in `lines`, so the tab shows each once, by id).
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
and may be worth fixing in passing. (d) Manual add of an ingredient line offers only
`IngredientLineUnit` (mass | volume | `ea`, F11), mirrored in `frontend/assets/constants.ts`
per invariant 6. F31 (#46) removed the packaging units front and back; the picker shows
`ea` as `x` through `unitLabel` (invariant 13).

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
restocking. (a)'s outcome decides whether F12's reset gap (risk (e)) continues after F14:
an ingredient-only line checked off without restocking still counts nowhere, so
regenerating resets it while the plan still needs it. (b) Un-checking a line by mistake:
reverse the restock or leave the pantry alone. A manual re-add (`POST /grocery_item`, F11
decision a) also unchecks a checked line and means buy again, so it must never reverse a
restock; nor may generation's reset of a checked line (F12 risk (e)). Restock, and any
reversal (b) settles on, hooks only into the user's check/uncheck PUT of `checked` and
fires only when `checked` actually changes (false→true, or true→false), so a repeated PUT
is idempotent; F14 planning settles the details.
(c) A restored archived row: add to its `qty` or overwrite it.
(d) Several listed rows for the Product in different rooms: whether the latest-room row
gains the stock.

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
through an idempotent rebuild script (invariant 2, relaxed by F18). (b) The Days column can be
collapsed to `w-16`; whether a collapsed cell shows a "has note" marker. (c) F30 also edits
the planner grid (leftover labels in `MealPlanCell`); whichever lands second rebases onto the
other's grid changes.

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

**Rank rationale.** The first Phase 4 feature: the kiosk, PWA and in-store use all need
the app on the household server. The rollout record gates it on the Phase 3 MVP.

**Dependencies.** F14 (hard by decision: Phase 3 closes first, per the rollout record's
step 5 and ROADMAP's phase order). External: `homelab` step 1 live on `milarachi-factory` (OS,
Tailscale, Docker, Caddy built with `caddy-dns/cloudflare` and its root-only token, the
`milarachi-factory` hostname), plus a working answer to the FiOS router's DNS-rebinding protection
(Pi-hole Stage A is rollout step 4 and may not exist yet).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = F14's *Expected end state*, plus `homelab` step 1 live.
Verify:
- `grep -n 'sqlite_file_name = "M4I.db"' backend/database.py` hits (no path override).
- `grep -n '"dev:lan"' package.json` and `grep -n basic-ssl vite.config.ts` both hit.
- On `milarachi-factory`: `ssh milarachi-factory 'docker info && caddy list-modules | grep cloudflare'` succeeds, and
  `tailscale status` lists `milarachi-factory`.

**Expected end state** (repo-checkable, plus the recorded human gate):
- A new `docker/Dockerfile` (the stale Flask copy was deleted in #36) builds the backend (Python 3 slim, `requirements/requirements.txt`,
  uvicorn on `0.0.0.0` inside the container) and builds for amd64 (`milarachi-factory` is x86-64, like dev and CI); a compose file
  (location left to F16's plan) publishes it on `127.0.0.1` only, with a memory limit,
  `restart: unless-stopped` and a negative `oom_score_adj` (rule 7), and mounts the
  database from `/srv/meals4irl/data` (rule 3).
- `backend/database.py` reads the database path from one env var (e.g. `M4I_DB_PATH`,
  default the current `backend/M4I.db`). `CLAUDE.md`'s "only variable is `SQL_ECHO`" line
  and the Baseline follow.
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
(run every script in order versus a manifest), since scripts must be idempotent.
(d) The script's contract with the poller (arguments, exit codes, log location) is
`homelab`'s to define; match it, don't fork it.

---

## F19 — Store manager · Phase 3 · Effort M · (added 2026-10-15)

**Goal.** The household can list, add, rename, recolor and delete stores from the Utils
tab, so Products have stores to point at ([Feature list](#feature-list-intake-record)).

**Rank rationale.** F20's store picker and F13's store pills and filter need real stores;
small and self-contained now that F18 has shipped the table.

**Dependencies.** None open (F18 merged, #30: the `Store` table and `product.store_id`).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline**. Verify:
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

**Dependencies.** F19 (hard: stores to pick from, `storesAPI.ts`). F31 merged (#46: the
create form's container-unit and Per Unit selects already offer only measures and `x`).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = F19's *Expected end state* (on top of the Baseline, which
includes F7's Product-only pantry).

**Expected end state** (repo-checkable):
- `frontend/components/Pantry/ScanModal/ProductCreateForm.tsx` makes the ingredient
  optional and adds an optional store select fed by `storesAPI`.
- `_ScanModal.tsx`'s `createProductAndInstance` skips ingredient resolve/create when the
  ingredient is blank and sends `store_id` when one is chosen; neither scan path
  (`addInstance`, `createProductAndInstance`) 500s on an ingredient-less Product.
- The pantry list still shows rows whose Product has no ingredient.
- All suites green.

**Test-suite deltas.** `ScanModal.test.tsx` cases for a blank ingredient and a chosen
store.

**Open risks / decisions.** (a) **Resolved by F7** (#32): `pantryitem` is Product-only (no
`ingredient_id`), the pantry list renders from the embedded Product, and `addInstance`
already accepts ingredient-less Products, so F20's ingredient-less path needs no pantry
change; the rest of F20's scope stands. (b) There is no product edit UI today, so existing
Products get a store only through `PUT /product/{id}` until something edits them (F13's
drag-and-drop writes `storeOrder` only). Whether F20 adds a minimal edit surface or that
becomes a deferred follow-up is a planning decision.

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

## F23 — Recipe ingest format (spec + draft contract) · Phase 5 · Effort M · (added 2026-10-19)

**Goal.** Define the one standardized, structured recipe format that every ingestion source
(F25–F28) produces and the review flow (F24) consumes, and land it as the draft wire
contract ([Feature list](#feature-list-intake-record)). Owner decisions, 2026-10-19: the
format is its own F-ID ahead of ingestion; it delivers a written spec plus code for the
draft contract and canonical renderer/parser, and **no DB change**.

**Rank rationale.** The first Phase 5 recipe feature: every ingestion feature targets this
contract, so it lands before any of them. Phase order puts it after Phase 4.

**Dependencies.** None in the repo. Phase 5 follows Phase 4 by household impact, not by
dependency (ROADMAP *Sequencing rationale*), so the owner may pull it forward without moving
★FOCUS.

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline**. Verify:
- `grep -n "class RecipeDraftResponse" backend/services/recipe_draft.py` hits.
- `grep -rn "recipe/draft" frontend` prints nothing.

**Expected end state** (repo-checkable):
- A format spec (location left to the plan, e.g. `docs/recipe-format.md`) that names every
  field, its type and whether it is required, its normalization rule, and whether it is
  persisted today or draft-only. It covers at least: title, notes, recipe kind, servings,
  times, source (kind + URL or label), ingredient lines (qty incl. fractions and ranges,
  unit normalized to the `backend/enums.py` vocabulary where possible with the raw text
  kept, name, qualifiers, modifiers, an optional matched `ingredient_id`, the raw line),
  instructions as `text`/`ref` segments (refs by ingredient index), and warnings. It also
  includes a worked example and the rule for content that cannot be normalized (kept and
  flagged, never dropped).
- `RecipeDraftResponse` and its nested models implement the spec; `POST /recipe/draft`
  still runs the deterministic parser, which now emits the new shape. The canonical
  renderer and parser round-trip it (the sourdough fixture still round-trips).
- Draft-only fields (e.g. source URL, servings, times) are listed in the spec as candidate
  `Recipe` columns for a later rebuild script (invariant 2); no table changes here.
- A TS type mirroring the draft contract in `frontend/types/`.
- All suites green; invariants 1–3 untouched (no schema change).

**Test-suite deltas.** `recipe_draft` and canonical round-trip tests reworked for the new
shape; a contract test pinning the response schema.

**Open risks / decisions.** (a) How far to follow schema.org `Recipe` (which most URL
sources already carry) versus a meals4irl-native shape; recommended: a native shape with a
documented schema.org mapping table. (b) Whether the draft carries a matched `ingredient_id`
(matching in the backend) or only names (matching in F24's UI). (c) Whether a draft-only
field that F24 cannot save (no column yet) is shown read-only or dropped at save with a
warning.

---

## F24 — Recipe draft review → save flow + extractor seam · Phase 5 · Effort L · (added 2026-10-19)

**Goal.** A phone-first flow that takes any F23 draft, lets the household review and fix it
(title, kind, each ingredient matched to a catalog Ingredient or created, units, steps),
and saves it as a real Recipe. Behind it sits one backend extractor interface every source
plugs into ([Feature list](#feature-list-intake-record)). Owner decisions, 2026-10-19: one
F-ID per source follows this shared flow, and the extractor choice is made at this
feature's planning.

**Rank rationale.** Shared by F25–F28; without it no source can save anything.

**Dependencies.** F23 (hard: the draft contract it renders and saves).

**Sizing.** unscored (intake estimate L); split check pending.

**Assumed starting state** = F23's *Expected end state*.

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
  Unmatched ingredients can be matched or created inline, reusing the pantry's
  ingredient-combobox patterns. Warnings are shown, never silently dropped.
- Mobile-first layout; the plan's Status records a paste → review → save round trip on a
  real phone (iOS Safari and Android Chrome).
- All suites green.

**Test-suite deltas.** Backend tests for the seam and any new route; Vitest for the review
screen (edit, match, create ingredient, save, save error, duplicate-title 409).

**Open risks / decisions.** (a) The extractor decision above, including cost, terms, rate
limits and running on `milarachi-factory` (x86-64; memory: 16 GB shared with a capped dev slice of
about 11 GB). (b) Where an external service runs (a
backend dependency or a sidecar container beside F16's). (c) Duplicate titles (`title` is
unique): rename or offer to update the existing recipe. (d) The ROADMAP exit criterion's
share-sheet entry needs the Phase 4 PWA's share target; until then entry is in-app only.

---

## F25 — Ingest source: pasted text (LLM parser) · Phase 5 · Effort M · (added 2026-10-19)

**Goal.** Pasted or shared free text becomes an F23 draft through an LLM-backed parser,
replacing the deterministic stub as the default text adapter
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
- The key is read through one env var, parsed explicitly; `CLAUDE.md`'s "only variable is
  `SQL_ECHO`" line and the Baseline follow. No key or token in the repo.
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

## F30 — Abbreviation + leftover UI (recipe edit mode, LO label, lunch offer) · Phase 3 · Effort M · (added 2026-10-21)

**Goal.** The UI half of the split F9: recipes can be given an abbreviation when created or
edited, the planner labels leftover slots "<abbreviation> LO", and planning a dinner offers to
fill lunch two days later as leftovers ([Feature list](#feature-list-intake-record)). Split
from F9 on 2026-10-21 (dd-261021-005).

**Rank rationale.** User-visible payoff of F29; nothing in Phase 3's grocery chain waits on
it, so it can run beside F19/F20.

**Dependencies.** None open. F29 merged (#42: the `abbreviation` and `leftover` fields and the `PUT /recipe/{id}` route).

**Sizing.** unscored (intake estimate M); split check pending.

**Assumed starting state** = **Baseline**, plus F29's shipped contract (Completed-feature contracts). Verify:
- `RecipePanel/RecipePanelHeader.tsx`'s Edit button has no handler.
- `grep -n "recipe?.title" frontend/components/MealPlanner/MealPlanGrid/MealPlanCell.tsx` hits.

**Expected end state** (repo-checkable):
- `CreateRecipeModal` has an abbreviation input (added to `recipeFormDataClean`, since
  `updateFormData` drops unknown keys) and an **edit mode** opened by RecipePanelHeader's Edit
  button: prefilled title, kind and abbreviation, saved with `PUT /recipe/{id}`, then
  `recipes` and `selectedRecipe` refresh. The mode resets on every close path, Escape
  (`closeAllPanels`) included. Ingredient and instruction editing stay out of scope.
- The planner cell shows "<abbreviation> LO" for a leftover slot, falling back to the title
  when there is no abbreviation; `leftover` is threaded from `_MealPlanGrid.tsx` into
  `MealPlanCell`.
- Adding a Dinner (in `handleMealSelect`, after the dinner POSTs and before the refetch)
  offers, through `window.confirm`, to fill Lunch two days later as a leftover of the same
  recipe for the dinner's users (`[user_id]`, or every user for a broadcast, invariant 8). It
  first fetches `GET /meal_plans/?start_date=<dinner date + 2>` (covering Fri/Sat dinners
  whose lunch falls in the next week), offers only if at least one of those users has an empty
  Lunch, creates rows only for them, and names the skipped users in the prompt. It never
  creates duplicates; declining adds nothing; a leftover failure does not skip the refetch or
  the close.
- All suites green.

**Test-suite deltas.** A new `MealPlanCell.test.tsx` for the label (`MealPlanGrid.test.tsx`
mocks the cell); `CreateRecipeModal.test.tsx` for the abbreviation and edit mode
(`fillRequiredFields`' singular `getByRole('textbox')` needs updating for a second input);
`APIFunctions` tests for the offer (accept, decline, some users skipped, all filled → no offer,
broadcast, next-week target); `MealPlanner.test.tsx`'s typed fixture gains `leftover`.

**Open risks / decisions.** Resolved by the owner, 2026-10-21: (a) a filled target lunch skips
that user and names them, never replacing or duplicating (dd-261021-003); (b) the edit UI is an
edit mode of `CreateRecipeModal`, not a new component (dd-261021-004); (c) the fan-out follows
the dinner's users (invariant 8).

---

## Dependencies & couplings (remaining work)

```
Catalog:        F10                                  (independent since F7, #32)
Grocery:        F12 ══► ★ F13 ──► F14                  (F12 built, #49 held; ══ = one PR)
Stores:         F19 ──► F20 ─────────► F13
Planner:        F30                                  (F29 merged, #42; nothing in Phase 3 waits on it)
Substitutes:    F8                                   (independent; swap UI later)
Day notes:      F15                                  (independent; Phase 6, runnable anytime)
Planner UX:     F21                                  (independent; Phase 6, runnable anytime)
Users:          F22                                  (independent; Phase 6, runnable anytime)
                                      F13 ──► [human gate: one-handed phone check-off + kiosk viewport]
Deployment:   F14 ──► F16 ──► F17                    (Phase 4; ext. gate: homelab step 1 live)
                      F16 ──► [human gate: iOS + Android scan at meals.milarachi.app, LAN + cellular]
Ingestion:      F23 ──► F24 ──┬─► F25 (text; cond: Anthropic API key)   (Phase 5)
                              ├─► F26 (URLs)    ┐
                              ├─► F27 (videos)  ├─ soft: F25's Claude client
                              └─► F28 (photos)  ┘
                      F24 ──► [human gate: paste → review → save on a real phone]
```

- **Ship together (owner, 2026-12-04):** F12 and F13 merge to `main` as one PR (F13's,
  carrying F12's commits; #49 then shows merged). Fold back F12, then F13.
- **Hard chains:** F12 → F13 → F14 → F16 → F17; F19 → F20 → F13;
  F23 → F24 → {F25, F26, F27, F28}.
- **Soft preferences:** F10, F8, F15, F21, F22 and F30 are free-floating and can run in a
  worktree beside the grocery chain. F23 has no prerequisites but follows Phase 4 by phase
  order; F26–F28 prefer F25 first, for its Claude client.
- **Couplings to honor (ingestion):** F23's draft contract is the one shape every source
  adapter returns and F24 saves; a source needing a new field amends F23's spec in its own
  PR. Saving goes through the existing recipe POST (`recipeIngredients`, invariant 7), and
  any new `Recipe` column (source URL, servings, times, image) needs a recipe-table rebuild
  script (invariants 2–3), which F17's deploy script then runs. A sidecar extractor (F27,
  possibly F26) joins F16's compose file and `milarachi-factory`'s memory budget. Every API key comes
  from the host environment, never the repo, and missing keys degrade to the deterministic
  parser or manual entry (ROADMAP *External dependencies*).
- **Couplings to honor (planner):** F30 and F15 both edit the planner grid
  (`frontend/components/MealPlanner/MealPlanGrid/`); run them one at a time or rebase the
  second onto the first. F15 lowers invariant 4's expected-skip count to zero. F21 edits
  the planner's panel wiring (`_MealPlannerFunctions/`, `MealSelectionPanel/`,
  `RecipePanel/`); F15's Days-cell editor must count as "inside" if it lands second.
- **Couplings to honor (users):** F22's user-table rebuild joins the scripts F17's deploy
  script runs after its pre-deploy backup; if F22 lands after F16, it runs first against
  `milarachi-factory`'s `M4I.db`. Invariant 8's broadcast relies on F22's "never zero users".
- **Couplings to honor (catalog):** a pantry row is stock of a Product (invariant 11), so
  F12's stock math, F13's display and F14's restock read size, unit, brand and ingredient
  from the Product. Any later change to an existing table follows the rebuild-script
  pattern (invariant 2) and runs before the backend starts (invariant 3). F20 and F13 build
  on F31's narrowed `containerUnit` vocabulary and per-`ea` density (#46, invariants 6
  and 13).
- **Couplings to honor (grocery):** F11's one-line-per-Product/Ingredient uniqueness is
  the contract F12 merges into and F13 renders; F12 only ever adds (it diffs against
  pantry + unchecked lines) and writes only `generated` lines, apart from resetting a
  checked line with a new shortfall to that shortfall as `generated`, which may lower it
  (F12 risk (e)). F11's rule that a user's quantity edit makes a line `manual` is what
  protects adjusted lines. F14 turns checked product lines into pantry stock, and neither
  feature double-counts a purchase. The open case is an undercount, where a bought line
  counts nowhere and regenerating resets it: see F12 risk (e) (the accepted gap before F14)
  and F14 risk (a) (ingredient-only lines after it). Sort and filter come from
  `product.store_id`/`storeOrder` (columns from F18, stores from F19, assignment from F20),
  with ingredient-only lines on top in every filter. F14 restores archived pantry rows
  rather than duplicating them (invariant 5).
- **Couplings to honor (API clients):** every new API client (`storesAPI`, `GroceryAPI`,
  `DailyNoteAPI`) goes through the same-origin `/api` base and matches the backend's
  trailing-slash routes exactly (invariant 10); no feature widens the CORS allowlist.
- **Couplings to honor (deployment):** F16's Caddy snippet is the production form of
  invariant 10's dev proxy, so both strip `/api` the same way. F18/F7's table-rebuild
  scripts and F29's recipe/mealplan rebuild are what F17's deploy script runs after its pre-deploy
  backup, so they must stay idempotent and back-up-gated. After F16, the authoritative
  `M4I.db` is `milarachi-factory`'s (rollout §6), and invariants 1 and 3 apply there first. F16 and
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
