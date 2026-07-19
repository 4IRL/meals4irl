# Review: Meals4IRL Roadmap (`plans/roadmap.md`)

This document reviews the roadmap as a meta-plan (strategy/sequencing document), not an implementation plan. Findings target claim accuracy, phase ordering/dependency soundness, completeness vs. the stated end-state, internal consistency, risk coverage, and phase-scoping clarity — not implementation-level detail.

## Review Pass 1 — 2026-07-06

### Summary

The roadmap is directionally sound: no backwards phase dependencies, the interface responsibility matrix is internally consistent with the phase texts, and nearly all load-bearing codebase claims verified true (dead pantry buttons, `sampleGrocery` mock, `MealPlanTypes.ts:7-23` spec location, exactly two enum xfail tests, Flask-derived Dockerfile, no CI/auth/Alembic, hardcoded `localhost:8000`, unused `/api` proxy, draft stub, deferred DailyNote table, `NavBar.tsx:35` bug, sibling-repo hooks/ScanModal/HomeLog on `feature/barcode-persistence`, correct 2-jar arithmetic). However, it **requires changes before Phase 3 planning can proceed**: the grocery-generation centerpiece has a critical undefined aggregation semantics (per-user meal-plan fan-out with no servings concept), and there are seven major gaps spanning the HTTPS/camera sequencing window, ingredient→product resolution, the Phase 2–3 data-loss window, unowned recipe-upload UI work, an unowned pantry-consumption loop, kiosk/PWA verification, and a roadmap-vs-Phase-1-plan contradiction.

### Subagent Results

| # | Subagent | Verdict | Findings (pre-dedup) |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 4 minor |
| 2 | Full-Stack Trace (end-state journeys) | FAIL | 1 critical, 4 major, 1 minor |
| 3 | Ordering & Dependencies | FAIL | 0 critical, 2 major, 3 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 4 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 1 major, 1 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 3 major, 4 minor |

Deduplicated totals: **1 critical, 7 major, 11 minor**.

### Findings

#### Critical (must fix before proceeding)

- **[Phase 3] Aggregation over per-user meal-plan rows multiplies shared-meal quantities; no servings concept anywhere in the chain** _(Subagent #2)_: Phase 3 defines generation as "aggregate `RecipeIngredientLink` quantities across the week's meal plans," but `MealPlan` rows are per-user (`backend/models/meal_plan.py`: required `user_id`), and the frontend broadcast branch fans one meal out to one row **per user** (documented at `frontend/types/MealPlanTypes.ts:106-109`). `RecipeIngredientLink.qty` is a whole-recipe quantity and `Recipe` has no `servings` field (verified: no "servings" anywhere in `backend/models/` or `frontend/types/`). The algorithm as written counts one shared dinner N times for an N-person household, inflating the grocery list by household size — and there is no field to scale by if per-person semantics were intended. No phase addresses dedup-by-meal-slot or servings scaling. This breaks the arithmetic of the core promise the roadmap is sequenced around. See DD-1.

#### Major (should fix)

- **[Phase 1 / Phase 4] Phone-camera scanning is blocked until Phase 4's HTTPS, with no acknowledged interim story** _(Subagents #2, #3; also #6)_: `getUserMedia` requires a secure context. The localhost exception covers only the dev box; a phone browsing the dev server over LAN HTTP is an insecure context and the camera is hard-blocked on both iOS Safari and Android Chrome. The Phase 1 plan defers HTTPS ("production needs HTTPS — deployment concern, out of scope here"), and the sibling barcode-scanner repo offers no prior art (plain CRA at `http://localhost:3000`). Yet the roadmap bills Phase 1's scan flow as "mobile-primary... at the store and while shelving" and Phase 4 says M4I.db "becomes the household's real data the day Phase 1 ships." Between Phase 1 and Phase 4, the store/shelving journey the phase is named for is physically impossible on a phone. See DD-2.
- **[Phase 3 / End-state capability 1] Ingredient→Product resolution is undefined: no fallback for product-less ingredients, no rule for multiple products, no owning phase for the linking UX** _(Subagents #2, #6)_: The link is `Product.ingredient_id` (product→ingredient, many-to-one, populated only at scan time). On day one virtually every recipe ingredient has zero linked Products, and pantry staples may have several (two brands/sizes). Phase 3's "resolve the linked Product" (singular) is undefined for 0 or ≥2 products, and no phase delivers the recipe-side/ingredient-side product-selection UX that end-state capability 1 ("ingredients can be linked to specific store products") implies. The centerpiece journey has an undefined branch that no phase covers. See DD-3.
- **[Phases 2–3 / Phase 4] Interim data-loss window: real household data from Phase 1, but schema-changing Phases 2–3 still run under delete-and-reseed; backup/Alembic arrive only in Phase 4** _(Subagents #3, #6)_: The roadmap itself states delete-and-reseed "stops being acceptable with real data" — but places both the backup ("scheduled file copy") and the Alembic consideration in Phase 4, after Phase 2 (wiring enums to model fields) and Phase 3 (new `GroceryList`/`GroceryListItem` tables) have already landed under the project's delete-M4I.db-on-schema-change convention. Following the convention during Phases 2–3 destroys every product/room/pantry row scanned since Phase 1, including the optional HomeLog import. See DD-4.
- **[End-state / Phase 3 or 4] No phase owns pantry stock decrement on consumption (the cooking half of the loop)** _(Subagent #6)_: The grocery math ("subtracts pantry stock") depends on pantry quantities being roughly accurate. Phase 3 closes the increment half (check off purchase → restock pantry), Phase 1 adds manual edit actions, but no phase mentions decrementing stock when meals are cooked (or any "mark cooked" action). Without a consumption path, `qty` drifts upward and finalize-week systematically under-buys. The roadmap never states that manual adjustment IS the strategy. See DD-5.
- **[Phase 5] Recipe-upload journey: no draft-review UI exists, but Phase 5 is worded as if it only restyles one** _(Subagent #2)_: The backend `POST /recipe/draft` stub exists (`backend/routers/recipes.py:74-82`), but zero frontend code references it (repo-wide grep), and `RecipeDraftResponse` returns ingredients by **name** (`backend/services/recipe_draft.py:58-60`) while nested create requires `ingredient_id` — so a draft→review→save flow additionally needs name→ingredient resolution. Phase 5's "the draft-review UI gets a phone-first layout" presumes a UI that nothing builds. The end-state "upload recipes" journey has an unowned frontend link.
- **[Phase 1] Roadmap claims the Phase 1 plan smoke-tests against phone-sized viewports; the plan contains no such requirement** _(Subagents #2, #5)_: Roadmap Phase 1: "the scanner modal must be built and smoke-tested against phone-sized viewports." The plan at `plans/pantry/barcode-scanner-integration.md` has no phone-viewport/responsive requirement anywhere — step 8's manual smoke says only "use a phone/laptop camera." This is a direct roadmap-vs-plan contradiction on the phase's headline "mobile-primary" property. (Everything else in the roadmap's Phase 1 summary matches the plan file accurately.)
- **[Phase 4] No verification story for kiosk-critical capabilities (kiosk mode, screen-wake-lock) or PWA installability on iOS** _(Subagent #5)_: Phase 4 gives mobile an explicit device verification ("Verify camera scanning on iOS Safari and Android Chrome") but the kiosk — one of the two primary surfaces — gets none. Wake Lock has browser-support and HTTPS constraints; kiosk fullscreen/sleep behavior varies by device; iOS has no `beforeinstallprompt` and quirky Add-to-Home-Screen behavior. These device-critical capabilities have no verification mention anywhere in the document.

#### Minor (nice to fix)

- **[Current state] "Pantry: read + create only" is only true of the frontend** _(Subagent #1)_: `backend/routers/pantry.py` exposes full CRUD including PUT (lines 38-56) and DELETE (lines 59-66); only the UI is read + create with dead row buttons. As written, a reader could scope backend endpoints in Phase 1 that already exist.
- **[Current state] "no conversion math anywhere" is contradicted by the frontend `IngredientUnitConverter`** _(Subagent #1)_: `frontend/components/MealPlanner/RecipePanel/IngredientUnitConverter.tsx:28-50` implements density-based conversion client-side; the roadmap's own Phase 2 acknowledges the component. Accurate statement: no *backend* conversion math exists.
- **[Phase 3] "the README's worked example" — the README contains no worked example** _(Subagents #1, #4, #6)_: `README.md` is Vite template text + SQLite maintenance notes; `backend/README.md` has 17 lines; neither contains the Ragu example (grep confirms). The example lives in this roadmap's own end-state item 3 (arithmetic verified correct: 50 − 0.5×24 = 38 short → ⌈38/24⌉ = 2 jars). A Phase 3 plan author following the pointer finds nothing.
- **[Phase 2] "tables already mirrored in `frontend/assets/constants.ts`" overstates their fidelity** _(Subagent #1)_: The tables exist (`constants.ts:11-27`) but omit `L`/`qt`/`pt` (present in `backend/enums.py`), include non-volume entries (`ea`, `x`), spell `cm^3` vs backend `cm³`, and carry a wrong mL-per-gallon factor (200 vs ~3785). If Phase 2 treats them as authoritative, the conversion service inherits incorrect math.
- **[Phase 3] The cited spec comment contains a contradictory example** _(Subagents #2, #6)_: `frontend/types/MealPlanTypes.ts:17` says that when pantry stock is **less** than needed, the item "is **not** added" to GroceryIngredients — the opposite of the shortfall rule and of the roadmap's own Ragu example (apparent copy-paste typo from the ≥ case on line 16). Also, `RecipeIngredientLink.qty`/`.unit` are nullable ("to taste" links) and need a defined skip/flag behavior. A Phase 3 plan implementing the comment literally would invert the shortfall branch.
- **[Sequencing rationale] The 1 → 2 link is softer than the claimed "strict dependency chain"** _(Subagent #3)_: Phase 2's inputs (Ingredient.density, the enums, the xfail tests, the frontend tables) all exist today; Phase 2 depends on nothing from Phase 1. The true shape is {1, 2} → 3. Ordering is not wrong, merely over-claimed.
- **[Phase 1] "retires the barcode-scanner project" vs. the Phase 1 plan's out-of-scope framing** _(Subagents #3, #4)_: The plan lists "Retiring the barcode-scanner repo" under Out of scope ("once this plan ships and any data import is done, archive it"). No data is at risk (Supabase-hosted, export step precedes archiving), but retirement is claimed by Phase 1 in the roadmap and owned by no phase in the plan.
- **[Phases 3–5 / Phase 4] Mobile-layout ownership overlaps** _(Subagent #3)_: Phase 4 says "Barcode scanning, recipe upload, and grocery list get mobile-first layouts," double-assigning work Phase 3 owns (grocery) and assigning a layout to a feature that only ships in Phase 5 (recipe upload). The intended division (Phase 4 = PWA shell + responsive audit; feature phases own their layouts) is inferable but unstated.
- **[Phase 4] The "existing Vite `/api` proxy pattern" is mis-targeted** _(Subagent #4)_: `vite.config.ts:12-14` proxies `/api` to `http://localhost:3000`, but the backend serves on 8000 and its routes have no `/api` prefix. "Existing" and "currently unused" are accurate, but adopting the proxy also requires fixing the target and adding a prefix/rewrite — worth signaling so the Phase 4 plan author doesn't assume it works as-is.
- **[Phase 4] Phase 4 bundles five separable concerns without naming the expected plan split** _(Subagent #6)_: docker/compose + API base, HTTPS, kiosk UX, PWA + responsive pass, and backups. The preamble allows "one or more standard plan files" per phase, so not blocking — but naming the intended decomposition (e.g., deployment+HTTPS / kiosk experience / mobile PWA+backups) would spare a scoping argument.
- **[Preamble] This working copy has no `.claude/skill-config.md`** _(Subagent #4)_: The roadmap relies on `/plan-creator`, which reads `plans_dir`/`topic_inference` from `.claude/skill-config.md`; this working copy (`260706_M4I_Reconciliation_Fable/meals4irl`) has none (the user CLAUDE.md references one in the original checkout). Environment/tooling prep note rather than a roadmap content defect.

### Design Decisions (recorded as findings — refine-plan mode, no interactive prompt)

#### DD-1: [Phase 3] Grocery aggregation semantics for per-user meal-plan rows
**Context:** Broadcast meals create one MealPlan row per user; naive summation multiplies shared dinners by household size; no `servings` field exists to scale by.

| # | Option | Trade-off |
|---|---|---|
| 1 | Deduplicate by (date, mealOfDay, recipe) — treat `RecipeIngredientLink.qty` as whole-meal quantity regardless of broadcast fan-out | Simplest; matches how recipes are actually written; no schema change |
| 2 | Add a `Recipe.servings` field (schema work in Phase 3, or folded into Phase 1's schema step) and scale link quantities by attendee-count/servings | Per-person accuracy; more schema + UX work, requires servings data entry |

**Chosen:** Option 1 — dedup by `(date, mealOfDay, recipe)`; `RecipeIngredientLink.qty` treated as whole-meal quantity (applied 2026-07-06; see `plans/tmp/design-questions-roadmap.md` Q1)

#### DD-2: [Phase 1 / Phase 4] Interim story for phone-camera scanning before HTTPS
**Context:** Secure-context requirement blocks phone cameras over LAN HTTP until Phase 4.

| # | Option | Trade-off |
|---|---|---|
| 1 | Acknowledge in Phase 1 that real-phone scanning is dev-box-only until Phase 4 (interim: laptop webcam on localhost + phone-sized viewports; adjust Phase 1 plan smoke wording) | Honest scoping, zero extra work; the phase's headline use case stays dormant for 2–3 phases |
| 2 | Pull a minimal dev-HTTPS step (e.g., vite basicSsl/mkcert LAN cert, or a tunnel) into Phase 1 so household phones can scan from day one | Unlocks the primary flow immediately; small infra work lands earlier than Phase 4 |

**Chosen:** Option 2 — minimal dev-HTTPS step in Phase 1; Phase 4 reverse-proxy HTTPS supersedes it (applied 2026-07-06; see Q2)

#### DD-3: [Phase 3] Ingredient→Product resolution rule and owning phase for linking UX
**Context:** 0 or ≥2 linked products per ingredient is the common case; "resolve the linked Product" is undefined for both, and no phase owns the product-choice UX promised by end-state capability 1.

| # | Option | Trade-off |
|---|---|---|
| 1 | Phase 3 defines resolution: no product → generic list line in canonical unit (nullable resolved product, flagged); multiple → deterministic default (e.g., most recently stocked / largest container) with manual override in the grocery UI | List always generates; degrades gracefully; no new UX surface |
| 2 | Add an ingredient-detail "preferred product" picker (Phase 3 or 5), making the choice explicit user data | Matches end-state wording most literally; extra UX + data model work |

**Chosen:** Option 1 — 0 products → generic flagged line; ≥2 → most-recently-stocked default + grocery-line override; Phase 3 owns the linking UX, picker deferred to Phase 5 if needed (applied 2026-07-06; see Q3)

#### DD-4: [Phases 2–3] Protecting real data from delete-and-reseed before Phase 4
**Context:** Schema changes in Phases 2–3 under the delete-and-reseed convention would destroy post-Phase-1 household data; backups/Alembic currently arrive in Phase 4.

| # | Option | Trade-off |
|---|---|---|
| 1 | Constrain Phases 2–3 to additive-only schema changes (create_all-safe new tables / nullable columns, never delete-and-reseed) + a minimal `cp M4I.db` backup habit added to Phase 1's ship criteria | Minimal process change; relies on discipline; Alembic stays in Phase 4 |
| 2 | Move Alembic (or a documented manual-migration convention) to the start of Phase 2 | Structural fix before any post-Phase-1 schema change; pulls tooling work earlier than the roadmap intends |

**Chosen:** Option 1 — additive-only constraint on Phases 2–3 + Phase 1 backup habit; Alembic stays in Phase 4 (applied 2026-07-06; see Q4)

#### DD-5: [End-state / Phase 3 or 4] Where pantry consumption (decrement on cooking) lives
**Context:** Without a consumption path, pantry qty drifts upward and finalize-week under-buys.

| # | Option | Trade-off |
|---|---|---|
| 1 | Add "mark cooked → decrement pantry per `RecipeIngredientLink` quantities (unit-converted)" to Phase 3 (has all the math) or Phase 4's cook mode (natural trigger point) | Closes the loop; adds scope to an already-large phase |
| 2 | Explicitly declare manual pantry adjustment as the accuracy strategy in the end-state section, accepting drift | Zero scope growth; documents a known accuracy limitation instead of fixing it |

**Chosen:** Option 1, sited in Phase 4's cook mode — "mark cooked → decrement"; manual edits (Phase 1) declared the interim strategy between Phases 3 and 4 (applied 2026-07-06; see Q5)

### To-Do: Required Changes

- [x] **[Critical / DD-1]** State the grocery-aggregation semantics in Phase 3 (dedup by meal-slot vs. servings scaling) so the Phase 3 plan doesn't inherit the naive per-user-row sum that multiplies shared meals by household size.
- [x] **[Major / DD-2]** Acknowledge in Phase 1 (cross-referenced in Phase 4) that real-phone camera scanning is blocked until HTTPS exists, and choose the interim story (defer on-phone validation to Phase 4, or pull a dev-HTTPS cert step into Phase 1).
- [x] **[Major / DD-3]** State the ingredient→product resolution rule in Phase 3 (behavior for 0 and ≥2 linked products; nullable resolved-product line vs. preferred-product picker) and name the phase that owns the linking UX implied by end-state capability 1.
- [x] **[Major / DD-4]** Address the Phase 2–3 data-loss window: constrain those phases to additive-only schema changes with a Phase 1 backup habit, or move migration tooling to the start of Phase 2 (currently backups/Alembic sit in Phase 4, after the risk).
- [x] **[Major / DD-5]** Record where pantry consumption (decrement on cooking) lives — add a "mark cooked → decrement" action to Phase 3 or Phase 4's cook mode, or explicitly declare manual adjustment as the accepted accuracy strategy.
- [x] **[Major]** Reword Phase 5 to explicitly include *building* the upload → draft-review → save flow (entry point, review/edit screen, draft-ingredient name→`ingredient_id` resolution), not just replacing the parser and doing a layout pass — no draft-review UI exists today and no phase builds one.
- [x] **[Major]** Reconcile the roadmap's Phase 1 claim "smoke-tested against phone-sized viewports" with the Phase 1 plan, which contains no such requirement (add a viewport smoke item to the plan's Verify section, or soften the roadmap sentence to match the plan).
- [x] **[Major]** Add a Phase 4 verification sentence for kiosk-critical capabilities and PWA install, parallel to the existing camera one (kiosk mode + screen-wake-lock on the actual wall-mounted device/browser; PWA install on iOS Safari Add-to-Home-Screen and Android Chrome).
- [x] **[Minor]** Current state, Pantry line: change to "backend has full CRUD; the UI is read + create only (edit/delete/grocery row buttons are dead); no products, no barcode, no rooms; `qty` is integer."
- [x] **[Minor]** Current state, Units line: change "no conversion math anywhere" to "no backend conversion math (a rough client-side converter exists in `IngredientUnitConverter.tsx`)."
- [x] **[Minor]** Phase 3: change "the README's worked example" to "the worked example in this document's end-state (capability 3)" — no README contains the example.
- [x] **[Minor]** Phase 2: change "via the tables already mirrored in `frontend/assets/constants.ts`" to signal the tables are a flawed draft (missing `L`/`qt`/`pt`, stray `ea`/`x` entries, wrong mL-per-gallon factor ~200 vs ~3785) to be validated against `backend/enums.py`, not copied.
- [x] **[Minor]** Phase 3: note that the `MealPlanTypes.ts:17` spec comment contains a contradictory example ("is not added" where the shortfall rule requires "is added") and that nullable `RecipeIngredientLink.qty`/`.unit` ("to taste") need a defined skip/flag behavior — designate the roadmap's worked example as authoritative over the comment (or fix the comment).
- [x] **[Minor]** Sequencing rationale: soften "strict dependency chain" — Phases 1 and 2 are mutually independent ({1, 2} → 3); keep 1-before-2 as a sequencing preference (retire the sibling repo first), not a dependency.
- [x] **[Minor]** Phase 1: reword "retires the parallel barcode-scanner project" to match the plan's out-of-scope framing (e.g., "enables retiring the parallel barcode-scanner project — archived after ship + optional data import"), or add an explicit archive step to the Phase 1 plan.
- [x] **[Minor]** Phase 4: reword the mobile bullet to state the layout-ownership division — Phase 4 owns the PWA shell (manifest, icons, service worker) + a responsive audit/gap-fill pass; per-feature mobile-first layouts are owned by the phase that ships the feature (1: scanner, 3: grocery list, 5: recipe upload).
- [x] **[Minor]** Phase 4: note the existing Vite `/api` proxy is mis-targeted (proxies to `:3000` while the backend serves on `:8000`, and backend routes have no `/api` prefix), so adopting it includes fixing target + prefix/rewrite.
- [x] **[Minor]** Phase 4: add one line naming the expected plan-file decomposition (e.g., deployment+HTTPS / kiosk experience / mobile PWA+backups) since the phase bundles five separable concerns.
- [x] **[Minor]** Preamble/Status: note that this working copy lacks `.claude/skill-config.md` (needed by `/plan-creator` for Phase 2+ plans) and should recreate it (`plans_dir: plans/`) before generating per-phase plans.

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Coverage Checklist (adapted for a roadmap review)

| Area | Checked? | Notes |
|---|---|---|
| Claim accuracy vs. codebase | [x] | 30+ files read across backend models/routers/services, frontend components/types/config, docker/, both READMEs, sibling repo (branch `feature/barcode-persistence` verified) |
| Phase ordering & dependencies | [x] | No backwards dependencies; ponyfill claim verified in Phase 1 plan; chain over-claim + HTTPS window flagged |
| End-state journey completeness | [x] | 5 journeys traced; grocery centerpiece has 2 unowned links; pantry search verified already existing (`PantrySearchBar.tsx`) |
| Internal consistency (matrix vs. phases vs. end-state) | [x] | Matrix consistent; worked-example arithmetic verified; README citation dangling |
| Risk coverage | [x] | Data-loss window, secure-context gap, device-verification gaps flagged |
| Phase scoping clarity (plan-file readiness) | [x] | Phases 1–3, 5–6 scoped adequately; Phase 4 bundling + mobile-layout ownership flagged |
| Consistency with Phase 1 plan (`plans/pantry/barcode-scanner-integration.md`) | [x] | Model/flow summary accurate; two drifts flagged (phone-viewport smoke claim, retire-repo scope) |

## Review Pass 2 — 2026-07-06

### Summary

All 18 Pass 1 to-do items are correctly reflected in the current roadmap text, and the factual claims those edits added were re-verified against source and hold (dedup key matches `MealPlan.date`/`mealOfDay`/`recipe_id`; `PantryItem.lastStocked` already exists; nullable link qty/unit confirmed; `:3000` proxy mis-target confirmed; vitest present, so Phase 6's CI claim is sound). However, the apply pass introduced or exposed **1 critical and 3 major** new issues. The critical one is an end-state reachability hole Pass 1 never tested: mobile is the *primary* surface for **in-store** grocery/scanning use, yet every phase through 5 hosts LAN-only and remote access appears only as Phase 6's conditional "if the app leaves the LAN." The biggest apply-pass side effect: DD-2's new Phase 1 dev-HTTPS step promises "phones can scan from day one," but the hardcoded `http://localhost:8000` API base (plus mixed-content blocking, localhost-only CORS, and localhost-only Vite binding) makes every scan-flow API call fail from a phone — and the roadmap assigns that fix exclusively to Phase 4. Independently, DD-4's additive-only constraint contradicts Phase 2's headline enum-wiring task, which is a data-tightening change requiring value migrations (seed rows hold `cm^3`/`ea` in `volumeUnit`; the Phase 1 plan's scan/import unit vocabulary mismatches the backend enums), and retiring delete-and-reseed is unowned in the three documents that still instruct deleting `M4I.db`.

### Subagent Results

| # | Subagent | Verdict | Findings (pre-dedup) |
|---|---|---|---|
| 1 | Correctness & Accuracy | FAIL | 0 critical, 1 major, 1 minor |
| 2 | Full-Stack Trace (end-state journeys) | FAIL | 0 critical, 1 major, 3 minor |
| 3 | Ordering & Dependencies | FAIL | 0 critical, 2 major, 1 minor |
| 4 | Integration & Conventions | FAIL | 0 critical, 2 major, 2 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 1 major, 3 minor |
| 6 | Completeness & Risk | FAIL | 1 critical, 2 major, 1 minor |

Deduplicated totals: **1 critical, 3 major, 11 minor** (the phone-API-reachability gap was independently found by all six subagents; the enum-wiring/additive-only contradiction by two).

### Prior-resolution re-verification

Every `[x]` item from Pass 1 was re-checked against the current roadmap text and, where the fix rests on a source-code fact, against the source file. All hold; none re-opened. One Pass 1 edit is *imprecise* rather than wrong (the Phase 1 delta claims a real-phone smoke is "currently absent" — the plan's Verify step 8 has an *optional* one; see Minor below), and two Pass 1 edits (DD-2, DD-4) created the new contradictions listed under Major.

### Findings

#### Critical (must fix before proceeding)

- **[End-state / matrix / Phases 3–6] In-store mobile use is unreachable under LAN-only hosting; the only remote-access mention is conditional in Phase 6** _(Subagent #6)_: The end-state and interface matrix make mobile the **primary** surface for the grocery list "(in-store use)" and scanning "(at the grocery store...)", but every phase through 5 hosts on the household LAN (Phase 1 dev box; Phase 4 compose + "local cert or LAN hostname"). At the store, the phone is off the LAN — the server is unreachable entirely, and Phase 4's "app-shell caching at minimum" service worker serves no API data, so the list won't load and check-offs won't persist. Phase 6's "public hosting if the app leaves the LAN" is framed as optional while the end-state requires it (or an equivalent: household VPN, or offline-first sync). No phase unconditionally owns the mobile interface's stated primary purpose. See DD-6.

#### Major (should fix)

- **[Phase 1 / Phase 4] DD-2's day-one phone-scanning promise dies at the API layer: dev-HTTPS serves the page, but every fetch still targets `http://localhost:8000`, whose fix is owned solely by Phase 4** _(all six subagents)_: `frontend/apiServiceClasses/baseAPI.ts:1` hardcodes the absolute base `http://localhost:8000`. From a phone browsing `https://<LAN-IP>:5173`: (1) `localhost` resolves to the phone itself — no request reaches the dev box, and an absolute URL bypasses any Vite proxy; (2) even with a LAN-IP base, an HTTPS page fetching plain-HTTP is mixed-content-blocked on iOS Safari and Android Chrome (the localhost exemption doesn't cover LAN IPs); (3) `backend/app.py:264-272` CORS-allowlists only localhost origins; (4) `vite.config.ts` sets no `server.host`, so the dev server binds localhost-only and the phone can't even load the page. The camera opens; the scan flow's first API call (product lookup) dead-ends. The roadmap assigns the API-base/proxy fix entirely to Phase 4, so the 1→4 dependency is inverted for this slice, the Phase 1 delta list omits it, and the newly required real-phone smoke is unpassable as scoped. See DD-7.
- **[Phase 2 / Phase 1 deltas] "Additive-only" protects schema, not data: Phase 2's enum wiring is a value-tightening change that existing and incoming rows violate** _(Subagents #3, #6)_: The unit columns are plain `str` today (`Ingredient.massUnit`/`volumeUnit`, `PantryItem.containerUnit`), so wiring enums changes no schema — but it tightens validation on what is by then real household data, and the constraint's "additive-only (new tables / nullable columns)" wording forbids the value migration this needs. Verified offenders: seed data uses `volumeUnit: "cm^3"` (enum has only `cm³`) and egg's `volumeUnit: "ea"` (`ea` is in `eachUnitsEnum`, not `volumeUnitsEnum`) in `backend/services/sample_recipes_fixture.py`; and the Phase 1 plan's scan-form/import vocabulary comes from barcode-scanner's `CONTAINER_SIZE_UNITS` (`oz`, `lb`, `each`...) while `backend/enums.py` defines `ozm`, `lbm`, `ea`. After Phase 2 wires the enums, reads of those rows fail validation on live data. A Phase 2 plan author must either break the constraint or conclude the enum wiring is banned.
- **[Phase 1 ship criteria / docs] Retiring delete-and-reseed is unowned in the three documents that still instruct deleting `M4I.db`** _(Subagent #4)_: Phase 1's ship criteria now say "retire the delete-and-reseed convention," but the convention remains the loud documented instruction in `README.md:7-13` ("delete `backend/M4I.db` before the next run", bold, with precedents), the Phase 1 plan's own conventions bullet ("no Alembic — schema changes require deleting backend/M4I.db"), and the user's global `~/.claude/CLAUDE.md` Meals4IRL notes. Post-Phase-1, anyone following any of these deletes the household's real data — the exact failure the additive-only constraint exists to prevent. No phase owns the documentation flip.

#### Minor (nice to fix)

- **[Phase 2] The constants.ts flaw list is incomplete/imprecise** _(Subagent #1)_: `cm^3` also carries the wrong ~200 per-gallon factor (`constants.ts:24`) and is spelled `cm^3` vs the backend's `cm³` (a key-level comparison won't match); and `x` is the stray **mass**-table entry while `ea` is the stray volume-table one. An author fixing exactly the listed flaws would fix mL but leave cm^3 wrong.
- **[Phase 3] Restock is undefined for the generic (null-product) lines DD-3 made the day-one common case** _(Subagent #2)_: `PantryItemBase` requires `containerSize` (> 0) and `containerUnit`; a generic grocery line has neither. The restock offer needs one clause (prompt for package size / record purchased qty as one-off containerSize / offer restock only after a product is chosen via the line's override).
- **[Phase 4] Cook-mode decrement names Phase 2 but not Phase 3's rules it also depends on** _(Subagent #2)_: the decrement must skip nullable "to taste" links and reuse Phase 3's ingredient→pantry-items resolution (stock spread across multiple PantryItems); the sentence should point at that shared math.
- **[Phase 3] "Most recently stocked" default is not fully deterministic as claimed** _(Subagent #2)_: `lastStocked` is date-granular (same-day ties) and never-stocked Products have no `lastStocked` to compare; add a tiebreak/fallback parenthetical.
- **[Phase 1 deltas] Delta over-claims the real-phone smoke is "currently absent"** _(Subagent #3)_: the Phase 1 plan's Verify step 8 already says "use a phone/laptop camera" — an *optional* real-phone smoke exists; only the phone-viewport check is genuinely absent. Reword to "make the real-phone check mandatory (the laptop alternative must not satisfy it)".
- **[Phase 1 deltas] Real-phone smoke should name both household platforms** _(Subagent #5)_: cert-trust flows (mkcert profile install + trust toggle on iOS) and detector paths (ponyfill on Safari, native on Android Chrome) differ materially; one phone passing proves little about the other. Aligns Phase 1's interim verification with Phase 4's two-platform bullet.
- **[Phase 3] The two new rules (meal-slot dedup, 0/≥2 product resolution) have no acceptance anchor parallel to the worked example** _(Subagent #5)_: one sentence naming the acceptance scenarios (3-user broadcast dinner counts once; zero-product ingredient yields a flagged generic line; two-product ingredient resolves to most recently stocked) completes the Phase 3 verification story.
- **[Phase 1 / Phase 4] The backup habit underwriting DD-4 has no safe-copy/restore note** _(Subagent #5)_: a plain `cp` of a live SQLite file can be corrupt (mid-transaction; WAL sidecars). One clause: copy with the backend stopped or via `sqlite3 .backup`, and open the copy once to confirm it restores.
- **[Phase 1 / Phase 4] Fixture-data disposition when the DB "becomes real" is unstated** _(Subagent #4)_: the seed guard (`needs_seed`, Ingredient-table canary) is verified compatible with additive-only — no re-seed risk — but any empty DB is seeded with fake 2024 pantry rows and 2025-10 meal plans that would silently participate in Phase 3's real grocery math. One sentence: archive fixtures at go-live or gate seeding off for the production DB.
- **[Status] Environment-prep bullet lists only `skill-config.md`** _(Subagent #4)_: this working copy also lacks `backend/.venv` (the documented pytest command can't run) and a project `.claude/settings.json` with the sandbox block (Docker-tolerant for Phase 4).
- **[End-state / Phase 6] No-auth-until-Phase-6 on the LAN is never stated as an accepted risk** _(Subagent #6)_: one sentence recording the deliberate posture (trust the household LAN until exposure beyond it, at which point auth is mandatory — tied to the DD-6 in-store access decision).

### Design Decisions (awaiting user input)

#### DD-6: [End-state / Phases 3–6] Remote-access strategy for in-store mobile use
**Context:** Mobile's stated primary purpose (in-store grocery check-off, at-the-store scanning) is unreachable under the LAN-only hosting every phase through 5 assumes; Phase 6's public hosting is conditional.

| # | Option | Trade-off |
|---|---|---|
| 1 | Household VPN (e.g. Tailscale) as an explicit Phase 4 deliverable | Fits the existing "LAN hostname" bullet; phones are "on the LAN" from anywhere; no public exposure; minimal new work; Phase 6 public hosting stays optional |
| 2 | Promote Phase 6's public hosting to required-for-end-state (auth becomes a hard prerequisite) | Structurally honest; in-store use explicitly deferred until Phase 6 |
| 3 | Offline-first grocery list in Phase 3/4 (SW caches list data + queued check-off sync) | Largest engineering cost; store-side scan lookups still wouldn't resolve live |

**Chosen:** Option 1 — household VPN (e.g., Tailscale) as an explicit Phase 4 deliverable; end-state/matrix/Phase 3 "in-store" wording aligned to Phase 4; Phase 6 public hosting stays optional (applied 2026-07-06; see `plans/tmp/design-questions-roadmap.md` Q6)

#### DD-7: [Phase 1 / Phase 4] Interim API reachability for the day-one phone-scanning story
**Context:** DD-2's dev-HTTPS step fixes only the camera half; the hardcoded absolute `http://localhost:8000` base (+ mixed content + localhost-only CORS + localhost-only Vite binding) kills every API call from a phone, and the fix currently sits in Phase 4.

| # | Option | Trade-off |
|---|---|---|
| 1 | Same-origin dev proxy in Phase 1: relative/env-driven base + fix the Vite `/api` proxy (`:3000`→`:8000`, prefix/rewrite) + `server.host: true` | No CORS or backend change; sidesteps mixed content entirely; a strict subset of Phase 4's one-origin compose pattern, superseded cleanly |
| 2 | Env-driven absolute base (`VITE_API_BASE=https://<LAN-IP>:8000`) | Requires also terminating HTTPS on the backend AND widening CORS — pulls more Phase 4 work forward |
| 3 | Revert DD-2 to its Option 1 (dev-box-only scanning until Phase 4; soften the day-one wording) | Zero extra Phase 1 work; re-opens the original "headline use case dormant for 3 phases" problem |

**Chosen:** Option 1 — same-origin dev proxy as a Phase 1 plan delta (relative/env-driven base, `/api` proxy retarget `:3000`→`:8000` + prefix/rewrite, `server.host`); Phase 4 reworded to productionize this slice (applied 2026-07-06; see Q7)

### To-Do: Required Changes

- [x] **[Critical / DD-6]** Pick and record the remote-access strategy for in-store mobile use (VPN in Phase 4 / required public hosting in Phase 6 / offline-first sync) with an owning phase, and align the end-state/matrix "in-store" wording with whichever phase delivers it.
- [x] **[Major / DD-7]** Make the Phase 1 interim API story real: add a fourth Phase 1 plan delta making the API reachable from phones over the secure origin (replace the hardcoded `http://localhost:8000` in `baseAPI.ts` with a relative/env-driven base, retarget the Vite `/api` proxy `:3000`→`:8000` with prefix/rewrite, bind the dev server to the LAN), and reword Phase 4's API-base bullet to say it productionizes/completes what Phase 1's dev slice starts.
- [x] **[Major]** Reconcile Phase 2's enum wiring with the additive-only constraint: amend the Phases 2–3 constraint to also allow value-normalizing data migrations (one-off UPDATEs after a backup copy; delete-and-reseed stays banned), name the known offenders Phase 2 must migrate (`volumeUnit` `cm^3`→`cm³`; egg's `ea` is not a volume unit), and add a Phase 1 delta constraining the scan-form/import unit vocabulary to backend enum values (`ozm`/`lbm`/`ea`, not barcode-scanner's `oz`/`lb`/`each`).
- [x] **[Major]** Give the delete-and-reseed retirement a documentation owner: add a Phase 1 ship-criteria/delta item to update `README.md`'s SQLite section and the Phase 1 plan's conventions bullet to the new convention (additive-only + backup-before-pull for the household DB), and note the user must update the Meals4IRL section of the global `~/.claude/CLAUDE.md` to match.
- [x] **[Minor]** Phase 2: amend the constants.ts flaw list — wrong mL **and cm^3** per-gallon factors (~200 vs ~3785), `cm^3` vs backend `cm³` spelling, stray non-unit entries (`ea` in the volume table, `x` in the mass table) — or mark the list non-exhaustive.
- [x] **[Minor]** Phase 3 closing-the-loop bullet: define restock for generic null-product lines (prompt for package size / record purchased qty as one-off containerSize / offer restock only after a product is chosen), since `PantryItem` requires `containerSize`/`containerUnit`.
- [x] **[Minor]** Phase 4 mark-cooked sentence: extend the parenthetical to "(unit-converted via Phase 2; nullable 'to taste' links skipped and multi-item stock resolved per Phase 3's subtraction rules)".
- [x] **[Minor]** Phase 3 resolution bullet: add a tiebreak/fallback parenthetical to "most recently stocked" (`lastStocked` is date-granular; never-stocked products fall back to the manual-choice flag).
- [x] **[Minor]** Phase 1 deltas: reword the smoke delta — the plan's Verify step 8 already has an optional "phone/laptop camera" smoke; the delta should make the real-phone check mandatory and add the (genuinely absent) phone-viewport check.
- [x] **[Minor]** Phase 1 deltas: require the real-phone smoke on both household platforms (iOS Safari and Android Chrome — each exercises its own cert-trust flow and detector path), matching Phase 4's two-platform verification bullet.
- [x] **[Minor]** Phase 3: add one sentence designating acceptance scenarios for the new rules alongside the worked example (3-user broadcast dinner counts once; zero-product ingredient → flagged generic line; two-product ingredient → most recently stocked).
- [x] **[Minor]** Phase 1 ship criteria: add a safe-copy/restore clause to the backup habit ("copy with the backend stopped or via `sqlite3 .backup`; open the copy once to confirm it restores"); Phase 4's scheduled copy inherits the same rule.
- [x] **[Minor]** Phase 1 ship criteria (or Phase 4 deployment): state the fixture-data disposition when the DB goes live — archive/delete the seeded fake pantry rows and stale sample meal plans via Phase 1's new edit/archive actions, or gate seeding off for the production DB.
- [x] **[Minor]** Status/environment-prep bullet: also note this working copy lacks `backend/.venv` (recreate from requirements) and a project `.claude/settings.json` sandbox block (Docker-tolerant for Phase 4).
- [x] **[Minor]** End-state or Phase 6: add one accepted-risk sentence — until Phase 6 the app trusts the household LAN (any device can read/write the DB); auth becomes mandatory the moment the app is reachable beyond the LAN (ties into DD-6).

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding

### Missed-Finding Root Causes

| Finding | Root cause | Skill gap? |
|---|---|---|
| In-store mobile use unreachable (LAN-only hosting) | **Scoped too narrowly**: Pass 1 traced end-state journeys assuming the device is on the household network; nobody asked where the phone physically is during the "in-store" use the matrix itself names | Journey tracing should test each journey from the *location/network context* the plan states for it |
| Phone API reachability (hardcoded `localhost:8000` base) | **Fix verification stopped at plan text**: DD-2's applied edit was checked for wording, not re-traced end-to-end — the cert fixes the camera, but nobody re-walked the scan journey's first fetch from the phone's network position | Applied DD edits need the same full-trace treatment as original plan text (Pass 2 instructions covered this; it worked) |
| Enum wiring vs additive-only (data-value migrations) | **Scoped too narrowly**: Pass 1 checked the *frontend* draft tables' fidelity but never compared seed/incoming data *values* against the enums the same phase enforces; DD-4's new constraint created the contradiction after the fact | Constraint-adding edits should be swept against every task in the phases they constrain |
| Delete-and-reseed retirement unowned in docs | **Incomplete file reads**: `README.md`'s delete instruction was read in Pass 1 (for the worked-example claim) but not re-read against the new convention the apply pass introduced | Instructions already cover this (re-verify resolutions against source) — execution miss |

### Coverage Checklist — Pass 2 (adapted for a roadmap review)

| Area | Checked? | Notes |
|---|---|---|
| Claim accuracy vs. codebase | [x] | Pass-1-added claims re-verified: dedup key fields, `lastStocked`, nullable link qty/unit, `:3000` proxy, pantry CRUD, xfail tests, draft-by-name, `NavBar.tsx:35`, DailyNote, ponyfill, vitest presence |
| Phase ordering & dependencies | [x] | New 1→4 inversion found (API base); DD-5 placement and sequencing rationale verified consistent |
| End-state journey completeness | [x] | All journeys re-traced from the device's network position; in-store reachability hole found; restock/decrement edge cases flagged |
| Internal consistency (Pass 1 edits) | [x] | DD-2 and DD-4 edits each contradict other phase text (the two new majors); DD-1/DD-3/DD-5 edits verified consistent |
| Risk coverage | [x] | Data-value-migration risk, doc-ownership risk, backup-integrity, fixture-data, no-auth posture flagged |
| Phase scoping clarity | [x] | Phase 1 delta list found incomplete (API reachability, unit vocabulary, doc flip); Phase 3 acceptance anchors suggested |
| Consistency with Phase 1 plan | [x] | One delta over-claim found ("currently absent" smoke); unit-vocabulary drift found (`CONTAINER_SIZE_UNITS` vs backend enums) |

## Review Pass 3 — 2026-07-07 (hard cap — final pass)

### Summary

All 15 Pass 2 to-do items are correctly reflected in the current roadmap text and hold under re-verification. This pass found **0 critical, 4 major, 5 minor** new issues, all stemming from cross-DD staleness: edits applied across Passes 1–2 (especially DD-6's household VPN and DD-2/DD-7's dev-HTTPS/proxy chain) were not fully back-propagated into every sentence they touch. The most notable: Phase 1's "at the store" scanning rationale still reads as if in-store scanning is a day-one capability, directly contradicting DD-6's later household-network-only qualifier; DD-6's VPN fix itself never traces which VPN topology is used or whether the existing TLS cert covers it (the same "fix dies at an untested layer" shape Pass 2 caught for DD-2); and two mobile/kiosk-primary UI surfaces shipping in Phases 3 and 5 (grocery checkoff/finalize-week, recipe upload) never gained the device-verification sentence that Phases 1 and 4 both got. This is Pass 3, the hard cap for this skill's review loop — remaining design decisions are resolved via user input this pass rather than deferred to a Pass 4.

### Subagent Results

| # | Subagent | Verdict | Findings (pre-dedup) |
|---|---|---|---|
| 1 | Correctness & Accuracy | PASS | 0 critical, 0 major, 0 minor |
| 2 | Full-Stack Trace (end-state journeys) | FAIL | 0 critical, 1 major, 1 minor |
| 3 | Ordering & Dependencies | PASS | 0 critical, 0 major, 2 minor |
| 4 | Integration & Conventions | PASS | 0 critical, 0 major, 0 minor |
| 5 | Verification & Coverage | FAIL | 0 critical, 2 major, 0 minor |
| 6 | Completeness & Risk | FAIL | 0 critical, 1 major, 2 minor |

Deduplicated totals: **0 critical, 4 major, 5 minor** (no overlapping findings across subagents this pass).

### Prior-resolution re-verification

Every `[x]` item from Passes 1–2 was re-checked against the current roadmap text; all hold. No prior resolution was re-opened.

### Findings

#### Major (should fix)

- **[Phase 1 / End-state / Interface matrix] Phase 1's "at the store" scanning rationale contradicts DD-6's household-network-only qualifier** _(Subagent #6)_: Phase 1's mobile-primary justification says scanning "happens at the store and while shelving groceries, not at the kiosk" with no qualifier, while the end-state and matrix (both edited under DD-6) now state in-store/off-LAN reachability doesn't arrive until Phase 4's VPN and that Phases 1–3 are household-network-only. Phase 3's parallel sentence already carries the qualifier; Phase 1's does not. A reader of Phase 1 alone would wrongly conclude real in-store scanning ships day one. See DD-8 note: this finding is mechanical, not a new decision — folded into the to-do list below (not a DD).
- **[Phase 4 / DD-6] The household-VPN fix never traces which VPN topology is used or whether the existing TLS cert covers it** _(Subagent #2)_: Subnet-router mode (preserves the original LAN hostname/cert) and direct-Tailscale-identity mode (MagicDNS/Tailscale IP, a different hostname needing its own cert) diverge, and mDNS `.local` LAN hostnames don't resolve across the tunnel without a bridge the roadmap never mentions. Landing in the wrong mode reopens exactly the in-store reachability gap DD-6 exists to close — the same "claimed fix dies at an untested downstream layer" shape Pass 2 caught for DD-2. See **DD-8**.
- **[Phase 3] Mobile-primary grocery checkoff and kiosk-primary finalize-week have no device/browser verification story** _(Subagent #5)_: Phase 3's text explicitly splits this feature by device role, the same class of claim that earned Phase 1 a mandatory real-phone smoke and Phase 4 an explicit device-verification bullet — but Phase 3 gets neither. Its only verification language covers backend/data-correctness (dedup, product resolution), not whether the checkoff button works one-handed on a real phone or the finalize button is usable on the kiosk's actual touchscreen.
- **[Phase 5] Phone-first recipe upload has no verification story at all** _(Subagent #5)_: Phase 5 is explicitly "mobile-primary... built phone-first" but names zero verification mechanism — not a real-device smoke, not even a test-suite mention — unlike every other phase touching a mobile/kiosk-critical capability.

#### Minor (nice to fix)

- **[Phase 4] "Supersedes Phase 1's interim dev-HTTPS cert" doesn't say whether households must re-trust a new cert** _(Subagent #2)_: Phase 1 has households manually trust an mkcert LAN cert per phone; Phase 4 doesn't state whether its production cert reuses that trust (no re-trust needed) or requires repeating the manual step.
- **[Phase 4] "Five separable concerns" is stale — DD-6 added a sixth (the VPN deliverable) without updating the plan-file decomposition count or assigning it a file** _(Subagent #3)_.
- **[Sequencing rationale] "Mutually independent / not a dependency" (Phases 1↔2) is stale — Pass 2's Phase 1 unit-vocabulary delta gives Phase 2's enum wiring cleaner input, a soft dependency that didn't exist when this sentence was verified in Pass 1** _(Subagent #3)_: not blocking (Phase 2's value-migration allowance covers the case regardless), but the "not a dependency" wording overstates independence now.
- **[Phase 4] No defined floor for the cook-mode pantry decrement when recorded stock is less than what a recipe consumes** _(Subagent #6)_: `PantryItem.qty` is a plain `int` with no non-negative constraint; an unclamped decrement can go negative and silently inflate the next grocery generation rather than surfacing the discrepancy. See **DD-9**.
- **[Phase 4 / DD-6] The household VPN choice is an unacknowledged third-party dependency for a primary-interface capability** _(Subagent #6)_: this self-hosted app otherwise has zero external service dependencies; DD-6 makes in-store mobile use depend on a VPN provider's coordination plane remaining available, with no stated fallback.

### Design Decisions (awaiting user input)

#### DD-8: [Phase 4] VPN topology and TLS-cert coverage for in-store mobile reachability
**Context:** DD-6 committed Phase 4 to a household VPN (e.g., Tailscale) for in-store/off-LAN mobile reachability, but didn't specify which VPN topology is used or confirm the existing cert (issued for "local cert or LAN hostname") covers the hostname a phone actually uses while off the physical LAN.

| # | Option | Trade-off |
|---|---|---|
| 1 | Subnet-router mode — VPN preserves the original LAN hostname/IP; the existing cert keeps working unchanged | Simplest; no new cert-trust step; requires the VPN provider's subnet-routing feature and advertising the home subnet |
| 2 | Direct Tailscale identity (MagicDNS name or Tailscale IP) — a different hostname than the LAN cert covers | Avoids exposing the whole home subnet over the tunnel; requires a second cert (or a Tailscale-issued one via `tailscale cert`) and reverse-proxy config to serve that hostname too |

**Chosen:** Option 2 — direct Tailscale identity (MagicDNS name or Tailscale IP); avoids exposing the whole home subnet over the tunnel, at the cost of a second TLS cert (e.g. via `tailscale cert`) and reverse-proxy vhost config for that hostname (applied 2026-07-07)

#### DD-9: [Phase 4] Floor behavior for cook-mode pantry decrement when recipe usage exceeds recorded stock
**Context:** DD-5 sited "mark cooked → decrement pantry" in Phase 4's cook mode, but didn't define what happens when the decrement would take `PantryItem.qty` (a plain, unconstrained `int`) below zero — e.g. from prior manual-edit drift or an unlogged partial use.

| # | Option | Trade-off |
|---|---|---|
| 1 | Clamp at zero, accept the resulting under-count silently | Simplest; no new UI; hides the discrepancy until it shows up as an inflated grocery list |
| 2 | Allow negative `qty` as a visible drift signal that self-corrects via the next grocery generation | No new UI; a household member reading raw pantry numbers sees confusing negative quantities |
| 3 | Clamp at zero and surface a lightweight "ran short" flag/toast at cook time | Household notices immediately rather than via an inflated list later; small UI addition to cook mode |

**Chosen:** Option 3 — clamp at zero and surface a lightweight "ran short" flag/toast at cook time; the household notices immediately rather than discovering the shortfall later via an inflated grocery list (applied 2026-07-07)

### To-Do: Required Changes

- [x] **[Major]** Add the same off-LAN qualifier Phase 3 already uses to Phase 1's scanning rationale (and soften the ship-criteria "at the store" framing if needed) so it doesn't contradict DD-6.
- [x] **[Major / DD-8]** State which VPN topology Phase 4 uses and confirm/adjust TLS cert coverage for that hostname.
- [x] **[Major]** Add a device/browser verification sentence to Phase 3 for mobile checkoff + kiosk finalize-week, parallel to Phase 1's and Phase 4's.
- [x] **[Major]** Add a verification sentence to Phase 5 for the phone-first recipe-upload round-trip (real-device smoke + test suites).
- [x] **[Minor]** Phase 4 HTTPS bullet: state whether the production cert reuses Phase 1's trusted CA or requires re-trust per phone.
- [x] **[Minor]** Phase 4: update "five separable concerns" to six and assign the VPN deliverable to a named plan file.
- [x] **[Minor]** Sequencing rationale: soften the Phase 1↔2 "not a dependency" claim to acknowledge the unit-vocabulary soft dependency.
- [x] **[Minor / DD-9]** State the floor behavior for the cook-mode pantry decrement when it would go negative.
- [x] **[Minor]** Phase 4: acknowledge the household VPN as the app's one external-service dependency, with a stated fallback (household-network-only, or substitute provider).

### Verdict
[ ] Ready to proceed as-is
[ ] Proceed after minor fixes
[x] Requires changes before proceeding (hard cap reached; all Pass 3 findings — mechanical and design-decision — have now been applied)

### Missed-Finding Root Causes

| Finding | Root cause | Skill gap? |
|---|---|---|
| Phase 1 "at the store" contradicts DD-6 | **Fix verification stopped at plan text**: DD-6's edit updated the end-state, matrix, and Phase 3, but nobody swept every *other* phase's pre-existing rationale sentences that made the same "at the store" claim DD-6 was created to qualify | Cross-DD sweep instructions exist for wire-shape/field-name changes (Ordering subagent's "atomicity" checklist) but don't explicitly cover natural-language qualifier propagation across phases — worth generalizing |
| DD-6 VPN topology/cert gap | **Scoped too narrowly**: Pass 2's Full-Stack-Trace subagent traced the API/CORS/mixed-content chain for DD-2/DD-7 but DD-6 (added in the same pass) wasn't given the same one-hop-further trace until Pass 3 | Instructions already cover this in spirit (full-stack-trace should re-trace applied DD edits); this was an execution gap in Pass 2, now closed |
| Phase 3 / Phase 5 missing device verification | **Incomplete symmetry check**: Pass 1/2 added device-verification bullets to Phase 1 and Phase 4 but no pass checked whether the *other* phases with mobile/kiosk-primary UI (3, 5) got equivalent treatment | Verification subagent's checklist should explicitly enumerate all mobile/kiosk-primary phases (not just the ones already flagged) and confirm each has a parallel device-verification sentence |

### Coverage Checklist — Pass 3 (adapted for a roadmap review)

| Area | Checked? | Notes |
|---|---|---|
| Claim accuracy vs. codebase | [x] | Correctness subagent re-verified all Pass 1/2 claims incl. applied edits; zero new findings |
| Phase ordering & dependencies | [x] | No new backwards dependencies; two staleness notes (six concerns, Phase 1↔2 softness) |
| End-state journey completeness | [x] | VPN topology/cert gap found one hop past Pass 2's API-reachability trace |
| Internal consistency (Pass 1/2 edits) | [x] | Phase 1 vs. DD-6 contradiction found; all other DD edits re-verified consistent |
| Risk coverage | [x] | Negative-decrement floor and VPN third-party dependency flagged |
| Phase scoping clarity | [x] | Phase 3 and Phase 5 device-verification gaps flagged |
| Consistency with Phase 1 plan | [x] | No new drift found this pass |

### Skill Improvements Applied

| # | Finding | Subagent | Gap type | Change | Status |
|---|---|---|---|---|---|
| 1 | Phase 1 "at the store" contradicts DD-6 | #3 (Ordering) | prompt_gap | Added a 3rd required sweep ("Cross-phase claim/qualifier propagation") to `SKILL.md` Step 5f's Post-Application Consistency Sweep | Applied |
| 2 | DD-6 VPN topology/cert gap | #2 (Full-Stack Trace) | no_skill_gap | — (loop working as designed: a DD chosen mid-pass gets its deeper trace the following pass, same as DD-2/DD-7) | Skipped (no gap) |
| 3 | Phase 3 / Phase 5 missing device verification | #5 (Verification) | prompt_gap | Device-role verification symmetry checklist item for Subagent 5 | Rejected by user (superseded by the generic rule below) |
| 4 | Recurring pattern across #1 and #3 | #3, #5 | prompt_gap (structural) | Added generic "Enumerate-all-instances sweep" rule to the shared Response Format section of `references/subagent-prompts.md` (covers both misses plus future cases) | Applied |
