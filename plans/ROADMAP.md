# Meals4IRL Roadmap — Current State to End State

> **What this file owns.** The project's *intent*: the end state it is driving toward, the
> capabilities that define "done", the coarse phases that get there and why they are
> ordered that way. It changes rarely: when the vision, a phase boundary or a phase's
> status changes.
>
> **What it does not own.** Feature IDs, feature status, branches, PRs, effort points,
> code-level facts (files, routes, schemas) and per-phase close-out detail all live in
> [`META-PLAN.md`](META-PLAN.md), the execution manifest. Implementation detail lives in
> per-feature plan files. How to run and test the project lives in `README.md`, and agent
> operating rules live in the project's `CLAUDE.md`. This file never copies from those; it
> links to them.
>
> **Direction of reference.** META-PLAN rows cite a phase (`Phase N`). This file never
> lists F-IDs, so adding, splitting or renumbering features never touches it. "What is
> next?" is answered by META-PLAN's ★FOCUS, not here.

## End state (the north star)

Meals4IRL is a household food-management web app, self-hosted on a home server (a
Beelink mini PC, `milarachi-factory`). The household keeps its recipes, plans the week's meals, tracks a
barcode-scanned pantry organized into rooms, and shops from a grocery list generated from
the week's recipes minus what is in stock. One web codebase serves a wall-mounted kitchen
kiosk and an installable mobile PWA over HTTPS (iPhone and Android alike); at the store,
phones reach it through a household VPN, with no public exposure.

### Surfaces

- **Kitchen kiosk** (wall-mounted touchscreen): recipe reference and cook mode, meal
  planning. No camera; at most a handheld keyboard-wedge scanner for shelving.
- **Mobile PWA** (iPhone and Android): camera barcode scanning, recipe upload, the grocery
  list in-store. Every function is available on mobile.

| Function | Kiosk | Mobile |
|---|---|---|
| Meal planning (build/review week) | **Primary** | Available |
| Recipe reference / cook mode | **Primary** | Available |
| Barcode scanning → pantry | Available (handheld scanner, no camera) | **Primary** (phone camera) |
| Recipe upload | Available | **Primary** |
| Grocery list (generate / check off) | Available (generate for the visible week) | **Primary** (in-store, store-ordered) |
| Pantry inventory + search | **Active use** (planning, cooking) | **Active use** (scanning, shopping) |

"Primary" means optimized there first, never "exclusive".

### Capabilities

1. **Recipes linked to store products.** Recipes are uploaded or authored with ingredients
   linkable to barcode-identified store products. *Acceptance example:* a recipe's "pasta
   sauce" links to Ragu UPC 036200002506; scanning that barcode resolves to the ingredient.
2. **Weekly meal plan.** The household builds a weekly plan and views it, and cooks from
   shared recipe views, on the kiosk. *Acceptance example:* a household dinner planned for
   Tuesday shows once in that slot and opens in cook mode.
3. **Grocery list from the week.** One standing list, ordered by store. Generating for
   the planner's visible week collates its ingredients, subtracts pantry stock (quantity ×
   container size, unit-converted) and what the list already holds, and adds only the
   shortfall as rounded-up product quantities; checking a product line off restocks the
   pantry. *Acceptance example (authoritative over any code comment):* need 50 fl oz pasta
   sauce; pantry holds 0.5 × 24 fl oz Ragu (12 fl oz) → 38 fl oz short → 2 × 24 fl oz
   jars.
4. **Pantry by barcode scan.** Products are scanned (mobile-first) into kitchen rooms. An
   item at quantity 0 is hidden, never deleted, so restocking is one scan. *Acceptance
   example:* a known barcode scanned on a phone offers its pantry rows; one set to 0
   disappears and the next scan offers to restore it.

### Out of scope

- **Public internet hosting and auth**, until the app is reachable beyond the household
  network and VPN (then Phase 6 makes auth mandatory).
- **Per-person serving scaling.** Recipe quantities are whole-meal; a shared meal counts
  once regardless of household size.
- **Native iOS/Android apps.** The PWA is the mobile app.

## Current state

*As of 2027-01-02.*

| # | Capability | State | Delivered by |
|---|---|---|---|
| 1 | Recipes linked to store products | partial — products link to ingredients, and a recipe pasted as text or by its web address is read, reviewed and saved in the app; that round trip is not yet proven on a real phone or with a real site, there is no AI-backed reading, a page without recipe data is not read, and a saved recipe's steps can't be edited | Phases 1, 3, 5 |
| 2 | Weekly meal plan | partial — the planner works in a browser, with a layout for phones and the kiosk's screen size; no kiosk deployment or cook mode | Phase 4 |
| 3 | Grocery list from the week | partial — generating, taking off what a changed plan no longer needs, store order, check-off and pantry restock work in the app and its tests; it is not yet shown on a real week's shopping, and it is not reachable from the store | Phases 3, 4 |
| 4 | Pantry by barcode scan | partial — scan flow, rooms and archive-at-zero ship and work from a phone on the household LAN over HTTPS against the dev box; the household-server deployment is built and rehearsed but not live; no VPN or PWA yet | Phase 4 |

## Principles & constraints

- **The live database is irreplaceable; schema changes are additive or backup-gated rebuilds.**
  Never delete or reseed it. Add tables freely, and change an existing table only through an
  idempotent, reviewed table-rebuild script (after a backup), plus idempotent
  value-normalizing migrations where validation tightens. *Why:* it holds the household's
  only copy of its data and there is no migration tool (reconsidered in Phase 4).
- **One web codebase, two surfaces.** Each phase owns the mobile-first layout of the
  features it ships; Phase 4 owns the PWA shell and the all-functions-on-mobile audit.
  *Why:* no native apps and no per-platform forks.
- **Real-device verification.** Camera, kiosk and in-store behavior are verified on real
  devices (iOS Safari, Android Chrome, the actual kiosk). *Why:* tests and devtools
  emulation cannot show browser secure-context and camera rules.
- **Quality gates stay at zero.** Tests, typecheck and lint are green on `main`; every PR
  keeps them so.
- **Accepted risk: no auth inside the household boundary.** Any device on the LAN or the
  household VPN can read and write. Auth becomes mandatory the moment the app is reachable
  beyond that boundary (public hosting, or any widening of the VPN).
- **External dependencies.** A VPN provider (Tailscale, Phase 4): if unavailable, mobile
  use falls back to household-network-only. A UPC lookup service (OpenFoodFacts or
  similar, Phase 5): lookups degrade to manual entry. An LLM for recipe drafts (Phase 5):
  falls back to the deterministic draft parser.

## Phases

### Phase 1: Pantry foundations via barcode scanning · done (2026-07-24) — products, rooms, fractional stock, camera scan flow.

### Phase 2: Unit conversion service · done (2026-09-03) — enum-typed units end to end, live data migrated, conversion in the UI.

### Phase 2.5: Mobile reachability · done (2026-10-12) — same-origin `/api` proxy, opt-in LAN HTTPS dev server, scan flow verified on iOS Safari and Android Chrome.

### Phase 3: Grocery list engine · active

**Goal.** Generating for the planner's visible week produces a correct, shoppable,
store-ordered list. **Advances capabilities:** 3, 1 (product-linking UX).

- First, a catalog reshape: stores with a per-product store order, and pantry rows tied
  to store products (the first backup-gated table rebuilds).
- One standing list, generated as capability 3 describes: shared meals count once,
  leftover meals and "to taste" ingredients add nothing, and regenerating never changes
  a line the user set.
- No linked product → an ingredient line with its amount; several → the most recently
  stocked.
- A real Groceries tab (store order, store filter, check-off, manual add), the pantry's
  "add to grocery list", and a generate action in the planner.
- Check-off restocks a product into its last room, or with no room if never stocked.

**Exit criteria.** Against real data: the capability 3 example, a three-person shared
dinner counted once, a zero-product line, a two-product default, and a no-op regenerate
on an unchanged plan and pantry; one-handed check-off in a real mobile browser; a
generate action legible on the kiosk viewport.

**Why here.** Hard-depends on Phases 1 and 2, and it is the app's core promise.

### Phase 4: Household deployment + dual-interface experience · planned

**Goal.** The app runs on the household server, on the kiosk and as a mobile PWA reachable
from the store. **Advances capabilities:** 2, 4, and in-store use of 3.

- One-origin HTTPS deployment (LAN and VPN), superseding Phase 2.5's interim
  certificate; a household VPN for in-store use.
- Kiosk mode, a large-format planner, cook mode whose "mark cooked" decrements pantry
  stock, and optional handheld scanning (product barcodes, shelf QR labels).
- Installable PWA on both platforms and an all-functions-on-mobile audit.
- Scheduled database backups; consider a migration tool once schemas stabilize.

**Exit criteria.** On real hardware: camera scanning on iOS Safari and Android Chrome,
kiosk mode and wake lock on the wall device, PWA install on both platforms, handheld scans
(if adopted), and in-store access over the VPN.

**Why here.** The loop must work end to end on a dev box first; a deployed app generating
real lists beats a fancier one stuck on localhost.

### Phase 5: Ingestion & enrichment · planned

**Goal.** Products and recipes fill themselves in. **Advances capabilities:** 1, 4.

- UPC lookup autofills unknown-barcode scans (cached, offline-tolerant); product images.
- A phone-first recipe upload → draft review → save flow with an LLM-backed draft parser.

**Exit criteria.** A paste-upload → review → save round trip on a real phone (iOS Safari
and Android Chrome share-sheet), suites green.

**Why here.** A quality-of-life multiplier, ordered after the deployed core loop.

### Phase 6: Hosting hardening & multi-user polish · planned

Taken up as needed.

- Auth, CORS/env cleanup, CI, and public hosting if the app leaves the household boundary.
- Per-day meal-plan notes and accumulated meal-planner UX debt.

## Sequencing rationale

The true shape is `{1, 2} → 2.5 → 3 → 4 → {5, 6}`. Grocery (3) hard-depends on Pantry (1)
and Units (2), which are mutually independent. Phase 2.5 has no dependency on 2; it is
inserted before 3 because 3's grocery list is mobile-primary and would hit the same LAN
blocker. Deployment (4) follows a working end-to-end loop on a dev box but precedes
enrichment (5), and Phase 6's auth becomes a hard prerequisite only if the app leaves the
household boundary. 5 and 6 are ordered by household impact, not dependency.

## Maintaining this file

- **Who updates it:** every `/run-feature` fold-back refreshes the Current-state rows its
  feature changed or first proved, and the *As of* date. The one that merges a phase's last
  remaining feature also checks the rows of every capability the phase advances, flips its
  status and collapses it to one line, in the same PR. Vision changes are made deliberately by
  the owner, never as a side effect of a feature session.
- **History policy:** this file is forward-looking. Pivots, superseded designs and the
  story of how the plan changed live in git history and decision records, not here.
