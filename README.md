# Meals4IRL

A household food-management web app: recipes with structured, ingredient-linked instructions; a weekly meal planner; and a barcode-scanned pantry with kitchen rooms. A grocery-list engine ties them together: it collates the week's ingredients, subtracts pantry stock, rounds up to store products and restocks the pantry on check-off.

`plans/ROADMAP.md` holds the intent: the end state, the capabilities that define "done", and the phases and their order. `plans/META-PLAN.md` is the execution manifest: the feature backlog (F-IDs), the ★FOCUS feature that is up next, the code-level baseline and the standing invariants. Individual plan files and their push-review records live under `plans/`.

## Stack and layout

| Path | What it is |
|---|---|
| `backend/` | FastAPI + SQLModel service over a local SQLite file (`backend/M4I.db`). Routers in `backend/routers/`, models in `backend/models/`, conversion math in `backend/services/`, one-off data migrations in `backend/scripts/`, pytest suite in `backend/tests/`. See `backend/README.md`. |
| `frontend/` | Vite + React 19 + TypeScript. MUI and Tailwind for UI, Vitest + Testing Library for tests. API clients live in `frontend/api/` (`baseAPI.ts` holds the base URL and `APIError`). |
| `shared/` | TypeScript project references (`tsconfig.app.json`, `tsconfig.node.json`, and `tsconfig.e2e.json`, which type-checks `playwright.config.ts` and `e2e/` with Node types). The `@/` import alias maps to `frontend/` and is declared in both `shared/tsconfig.app.json` and `vite.config.ts` — keep the two in sync. |
| `e2e/` | Playwright visual harness: tab specs, `support/` helpers (layout check, app navigation, known defects) and the throwaway-backend start script; config in the root `playwright.config.ts`, run with `npm run e2e`. See *Visual checks (Playwright)*. |
| `docker/` | The production container build, its compose file and a smoke test. See *Deployment*. |
| `plans/` | `ROADMAP.md` (intent), `META-PLAN.md` (feature backlog), per-feature plan files, and `reviews/` push-review records. |
| `requirements/` | Backend Python dependencies. |

## Running locally

Backend (serves on `http://localhost:8000`):

```sh
cd backend
python -m venv .venv && .venv/bin/pip install -r ../requirements/requirements.txt   # first time only
.venv/bin/uvicorn app:app --reload
```

On startup the app runs `SQLModel.metadata.create_all` and seeds a fresh database if the file is empty. The backend reads three environment variables (see `backend/env.example`): the developer-only `SQL_ECHO`, and `M4I_DB_PATH`, the SQLite file to open (unset or blank means `backend/M4I.db`; the Playwright suite points it at a throwaway file), and `M4I_REQUIRE_DB`, which the container image sets so the deployed app refuses to start on a missing or empty database instead of seeding one. The migration and rebuild scripts in `backend/scripts/` act on the `M4I_DB_PATH` file when it is set, and otherwise on `M4I.db` in the current directory.

Frontend (serves on `http://localhost:5173`; needs Node `^20.19.0 || ^22.13.0 || >=24`, per `engines` in `package.json`):

```sh
npm install          # first time only
npm run dev
```

After pulling commits that touch `package-lock.json` or `requirements/requirements.txt`, reinstall from the repo root (after the first-time setup above): `npm install` and `backend/.venv/bin/pip install -r requirements/requirements.txt`.

The frontend calls the backend same-origin at `/api/...` (`frontend/api/baseAPI.ts`), which the Vite dev/preview proxy in `vite.config.ts` forwards to `:8000` with the `/api` prefix stripped. `VITE_API_BASE_URL` overrides the base at build time (e.g. `VITE_API_BASE_URL=http://localhost:8000 npm run dev` to bypass the proxy) — for plain `npm run dev` only: under `npm run dev:lan` a phone's `localhost` is the phone itself, and a non-localhost `http://` backend URL is mixed content on an `https://` page. Any absolute override also re-enables CORS (the backend allowlist in `backend/app.py` names only `localhost` origins).

To run both from the repo root in one terminal, use `npm run dev:all` (or `npm run dev:all:lan` for the LAN/HTTPS setup below). It starts the backend (`npm run dev:api`, the same uvicorn command as above) and Vite side by side via `concurrently`, labels each log line `[api]` or `[web]`, and stops both on Ctrl+C or when either one exits.

### Mobile dev (LAN + HTTPS)

Phones block `getUserMedia` (the camera) outside a secure context, and the only plain-HTTP exception is `localhost` on the device itself — so scanning from a phone needs the dev server on HTTPS. `npm run dev:lan` (Vite's `--mode lan`) binds every interface and serves a self-signed cert via `@vitejs/plugin-basic-ssl`; `npm run dev` is unchanged. Run `dev:lan` only on the household network — it exposes the dev server and, via the proxy, the whole unauthenticated API to every device on it.

```sh
cd backend && .venv/bin/uvicorn app:app --reload   # terminal 1, as usual (stays on 127.0.0.1:8000)
npm run dev:lan                                     # terminal 2; note the "Network: https://<LAN-IP>:5173/" line
curl -sk https://localhost:5173/api/healthz         # quick check: healthz JSON through the proxy
```

On the phone (same Wi-Fi) open `https://<LAN-IP>:5173` and get past the self-signed interstitial once — iOS Safari: "Show Details" → "visit this website"; Android Chrome: "Advanced" → "Proceed to <LAN-IP> (unsafe)". The bypass is the supported path on both platforms: the plugin's cert names only `localhost`/`127.0.0.1` and is not a CA, so it cannot be installed or trusted for a LAN IP; a trusted-CA cert (mkcert) is ROADMAP Phase 4. The cert lives at `node_modules/.vite/basic-ssl/_cert.pem` (key + cert), is valid for 30 days and is regenerated on the next `dev:lan` start after expiry — expect the interstitial to come back monthly; delete the file to regenerate early. The barcode ponyfill (iOS Safari has no native `BarcodeDetector`) fetches its zxing wasm from jsDelivr, so the phone also needs internet access, not just the LAN.

> **Only Vite is exposed to the LAN.** The backend stays on `127.0.0.1:8000`; the phone reaches it only through Vite's `/api` proxy. Do not bind uvicorn to `0.0.0.0`. This is about a single ingress (one port to open, one origin for the browser), not access control — everything the API can do is reachable through the proxy from any device on the network.

> **Phone cannot connect?** This box runs WSL2 in mirrored networking mode, so Vite shares the Windows host's LAN IP but inbound traffic must pass the Hyper-V firewall. In an elevated PowerShell on Windows:
>
> ```powershell
> New-NetFirewallHyperVRule -Name "M4I-Vite-5173" -DisplayName "Meals4IRL Vite dev (5173)" -Direction Inbound -VMCreatorId '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' -Protocol TCP -LocalPorts 5173
> ```
>
> This rule is not scoped to a network profile: while it exists, port 5173 is reachable whenever `dev:lan` runs, on any network the laptop joins. Remove it (Revert below) when you are done.
>
> If that alone does not open the port, the host firewall is next, in order: (1) the Wi-Fi adapter's network profile must be Private (a Public profile blocks unsolicited inbound regardless) — only make this change on the household's own Wi-Fi, since Private relaxes inbound filtering for the whole network, not just port 5173, (2) add an inbound rule for TCP 5173, then verify from Windows:
>
> ```powershell
> Get-NetConnectionProfile                                                    # (1) NetworkCategory must be Private
> Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private   #     only if it printed Public; use the InterfaceAlias it printed
> New-NetFirewallRule -DisplayName "Meals4IRL Vite dev (5173)" -Direction Inbound -Protocol TCP -LocalPort 5173 -Action Allow -Profile Private   # (2) undo: Remove-NetFirewallRule -DisplayName "Meals4IRL Vite dev (5173)"
> Test-NetConnection <LAN-IP> -Port 5173                                      # verify
> ```
>
> **Revert:** once these are no longer needed, undo whichever were applied:
>
> ```powershell
> Remove-NetFirewallHyperVRule -Name "M4I-Vite-5173"
> Remove-NetFirewallRule -DisplayName "Meals4IRL Vite dev (5173)"
> Set-NetConnectionProfile -InterfaceAlias "<alias>" -NetworkCategory Public   # only if step (1) changed it; <alias> = the InterfaceAlias Get-NetConnectionProfile printed
> ```
>
> If Test-NetConnection succeeds but the phone still cannot connect, the cause is on the phone/network side: same SSID as the dev box (guest networks usually isolate clients), Wi-Fi not cellular, no VPN on the phone; `curl -k https://<LAN-IP>:5173/api/healthz` from a second laptop on the same Wi-Fi discriminates host firewall from phone/network.

> **`HTTP error! status: 500` in the UI and `http proxy error: /pantry_items/` (or any other un-prefixed backend path) in the Vite terminal** means the backend on `:8000` is not running. The log shows the path after the `/api` rewrite, so the missing prefix there is expected.

> **`npm run build` output assumes an `/api` reverse proxy in front of it** (see *Deployment*). `npm run build && npm run preview` (preview serves `dist/`, so build first) also proxies `/api` — the same `apiProxy` is set on `preview.proxy`. LAN/HTTPS preview is also supported: `npm run preview -- --mode lan` binds every interface and serves HTTPS the same way `dev:lan` does.

## Deployment

The app runs on the household server, `milarachi-factory`, at `https://meals.milarachi.app`, reachable only over Tailscale. It is not live yet (META-PLAN F16). The server's Caddy, firewall and nightly backup come from the `homelab` repo.

| On the server | What it is |
|---|---|
| `/srv/meals4irl` | A clone of this repo, on `main` |
| `/srv/meals4irl/data/M4I.db` | **The household's only live database**, in a folder owned by the container's user (10001) |
| `/srv/meals4irl/web/dist` | The built frontend, which Caddy serves |
| `127.0.0.1:18000` | The backend's container. Caddy sends `/api/…` to it without the `/api` |

`data/` and `web/` are git-ignored inside the clone. **Never run `git clean -x` there, and never delete `data/`.**

The commands below run from `/srv/meals4irl` on the server and use this shorthand:

```sh
m4i() { sudo docker compose -f docker/compose.yaml "$@"; }
```

### First deploy

Log in as the server's admin account. HTTPS must already work there (`homelab` README, "HTTPS with Caddy").

1. **Make a deploy key.** This repo is private, so the server needs its own read-only key:

   ```sh
   ssh-keygen -t ed25519 -f ~/.ssh/meals4irl_deploy -N '' -C 'milarachi-factory meals4irl deploy key'
   cat ~/.ssh/meals4irl_deploy.pub
   ```

   Add the printed line under the repo's [Deploy keys](https://github.com/4IRL/meals4irl/settings/keys), with "Allow write access" left unticked. Then add this to `~/.ssh/config`. The alias keeps it apart from `homelab`'s key:

   ```text
   Host github-meals4irl
       HostName github.com
       User git
       IdentityFile ~/.ssh/meals4irl_deploy
       IdentitiesOnly yes
   ```

2. **Clone and make the folders.** The server needs no Node or Python:

   ```sh
   sudo install -d -o "$(id -un)" -g "$(id -gn)" /srv/meals4irl
   git clone github-meals4irl:4IRL/meals4irl.git /srv/meals4irl && cd /srv/meals4irl
   sudo install -d -m 700 -o 10001 -g 10001 data
   sudo install -d -m 755 web
   ```

3. **Build both images** and publish the frontend to `web/dist`. Define `m4i` from above first:

   ```sh
   m4i --profile publish build
   m4i run --rm web
   ```

4. **Give it a database.** Until there is one, the backend refuses to start and says so in `m4i logs api`. Real data waits for `homelab`'s backup drill (its README, "Nightly backup"):
   - before the drill, use [sample data](#trying-it-on-sample-data);
   - after it, [move the real database](#moving-the-database).
5. **Start it and check it:**

   ```sh
   m4i up -d api
   curl -s http://127.0.0.1:18000/healthz      # "database":"ok"; it can take a few seconds
   ```

6. **Open `https://meals.milarachi.app`** on a device with Tailscale on. The address comes from `homelab`: its `caddy/sites/meals.caddy` and the `meals` DNS record.

### Trying it on sample data

This makes a database with the sample recipes, pantry and meals that development uses. It refuses to touch a database that is already there:

```sh
m4i run --rm --no-deps api python -m scripts.create_sample_database
```

**Don't enter anything you want to keep:** the real database replaces it, and nothing backs it up.

### Moving the database

From the laptop, once, after `homelab`'s backup drill has passed. After the last step the server's copy is the real one, so nobody may use the old one from step 1 on.

1. **Stop the app on the laptop**, so nothing changes in the old copy.
2. **Take a verified copy.** It prints the rows per table; keep that output:

   ```sh
   mkdir -p tmp && cd backend
   .venv/bin/python -m scripts.copy_database M4I.db ../tmp/M4I-move.db
   sha256sum ../tmp/M4I-move.db
   ```

3. **Send it** with your own admin login, and check that `sha256sum` prints the same on the server:

   ```sh
   scp ../tmp/M4I-move.db milarachi-factory-admin:/tmp/M4I-move.db
   ```

4. **Set sample data aside**, if the server has been running on it. This moves it into `data/sample/`; check first that nobody entered anything real:

   ```sh
   m4i down
   sudo sh -c 'mkdir data/sample && mv data/M4I.db* data/sample/'
   ```

5. **Put it in place** on the server. The command refuses to overwrite a database that is already there, and its row counts must match step 2's:

   ```sh
   sudo chown 10001:10001 /tmp/M4I-move.db
   m4i run --rm --no-deps -v /tmp/M4I-move.db:/move.db:ro api python -m scripts.copy_database /move.db /data/M4I.db
   ```

6. Start the app (`m4i up -d api`), compare a few recipes and pantry rows with what you remember, then `sudo rm /tmp/M4I-move.db`.
7. Point `homelab`'s nightly backup at it (its README, "Adding a database, and go-live").

**Going back.** Until someone changes something on the server, going back is `m4i down` and starting the app on the laptop again: its `M4I.db` was only read. After that, the server's copy is newer, so bring it back the same way in the other direction.

### Deploying a new version

By hand, until deploys are automatic (F17):

```sh
cd /srv/meals4irl
# 1. Back up, and keep the running version under another name.
m4i exec api python -m scripts.copy_database /data/M4I.db /data/M4I.db.bak --replace
sudo docker tag meals4irl-api:latest meals4irl-api:previous
# 2. Build the new version while the old one keeps running.
git pull --ff-only
m4i --profile publish build
# 3. Only if the new version brings a migration script: stop, back up again, run it.
m4i stop api
m4i run --rm --no-deps api python -m scripts.copy_database /data/M4I.db /data/M4I.db.bak --replace
m4i run --rm --no-deps api python -m scripts.<script>
# 4. Switch over and check.
m4i up -d api && m4i run --rm web
curl -s http://127.0.0.1:18000/healthz
```

**Back to the previous version:** `M4I_TAG=previous` picks the old backend image, and `web/dist.old` holds the old frontend:

```sh
sudo M4I_TAG=previous docker compose -f docker/compose.yaml up -d api
sudo mv web/dist web/dist.bad && sudo mv web/dist.old web/dist
```

If a migration ran, stop the app first, move `data/M4I.db` aside (never delete it), and copy `M4I.db.bak` into its place with `scripts.copy_database`. Anything entered since that backup is only in the file you moved aside.

### Trying it without the server

`docker/smoke-test.sh` builds the images and checks the whole setup on throwaway data in a temporary folder: a missing or empty database is refused, a start on sample data, the database move, the site and `/api` behind a real Caddy, the data surviving a new container, a migration script, and that the database can't be downloaded. It needs Docker and the backend venv, and never touches `backend/M4I.db`.

## Quality gates

All four are clean on `main` as of 2026-09-04 and should stay at zero:

```sh
npm run typecheck                 # tsc -b
npm run lint                      # eslint .
npm run test                      # vitest run
cd backend && .venv/bin/pytest    # backend suite (in-memory SQLite; never touches M4I.db)
```

`npm run build` produces the production bundle; its only expected output noise is the pre-existing >500 kB chunk-size warning.

## Visual checks (Playwright)

A Playwright suite drives the real app on three device projects: `iphone-webkit` (iPhone 13, WebKit), `android-chromium` (Pixel 7, Chromium) and `kiosk-chromium` (a 1920×1080 touch kiosk, Chromium). On every tab (Meals, Pantry, Groceries, Utilities) it saves a full-page screenshot and runs a layout check (`expectCleanLayout` in `e2e/support/layout.ts`): no overlapping interactive elements, no sideways page or scroller overflow, no controls pushed off-screen. `e2e/surfaces.spec.ts` does the same for every panel and dialog (planner, Groceries, scan flow, modals) with long names, and also checks 48 px buttons, text that spills or sits under a button, and controls that cannot be scrolled into view (`checkSurface` in `e2e/support/surfaces.ts`). Run it for UI changes; it is not one of the quality gates above.

```sh
npm run e2e                                  # whole suite, all three device projects
npm run e2e -- e2e/tabs.spec.ts              # a single file
npm run e2e -- --project=iphone-webkit       # a single device project
npm run e2e -- --trace on                    # keep a trace of every test, passing or not
```

- **Its own backend.** Playwright's `webServer` starts the backend through `e2e/support/start-backend.sh`, which deletes and recreates a throwaway `tmp/e2e/m4i-e2e.db` and points the backend at it with `M4I_DB_PATH` (the lifespan seeds it on boot); it never opens `backend/M4I.db`. A `setup` project then generates the seeded week's grocery list so the Groceries tab has rows, and every tab test fixes the browser clock to 2025-10-08 so the planner opens on the seeded week.
- **Ports 8000 and 5173 must be free.** Both servers use `reuseExistingServer: false`, so stop `npm run dev` / `npm run dev:all` first; a running dev server makes the run fail instead of testing against `M4I.db`.
- **Captures.** Screenshots land in `e2e-results/screenshots/<project>/<tab>.png`; videos and traces of failing tests land in `e2e-results/` (open a trace with `npx playwright show-trace <zip>`). Every run first clears `e2e-results/` (Playwright empties each selected project's output folder, and all projects share this one), so a run narrowed to one file or project leaves only that run's captures: copy any screenshot you want to keep before the next run. There is no video switch on the command line; a video of a passing test needs `video: 'on'` set temporarily in `playwright.config.ts`.
- **Full-page means the page, not inner panes.** The app's `<main>` is `overflow-hidden`, so rows below the fold of a scrolling pane are not in the shot.
- **Known defects.** `e2e/support/known-defects.ts` lists each known defect per tab and device project with the F-ID that fixes it: a `kind: 'layout'` entry marks that tab's test expected-fail (it is still captured), a `kind: 'load'` entry, for a tab that fails to load, skips it as `fixme`. The feature that fixes a defect removes its entry. A green run reports those cases as expected failures or skips; anything else failing is a real failure.
- **Harness self-tests.** `e2e/layout-check.spec.ts` proves the layout check on synthetic fixture pages, and `e2e/app-support.spec.ts` proves that a tab hitting an API error fails to load.
- **Backend venv.** The start script needs `backend/.venv` (with `requirements/requirements.txt` installed); without it the script exits and no test runs.
- **Browsers** come from `~/.cache/ms-playwright` (`@playwright/test` is pinned to 1.61.1 to match them); if they are missing, run `npx playwright install webkit chromium`.

## Backend (SQLite)

The backend stores data in a local SQLite file `backend/M4I.db`. The app uses `SQLModel.metadata.create_all` (no Alembic), so schema changes are applied only to **fresh** databases — existing `.db` files keep their old shape (phantom columns, stale link-table names, looser NULL constraints). The file is git-ignored (`*.db*`) and holds real household data — never delete it.

### Backups

Before pulling any schema-changing commit or running any data migration, back up the live database first:

1. Stop the backend — or, if it must stay running, use SQLite's online backup instead of a plain copy:

   ```sh
   sqlite3 backend/M4I.db ".backup backend/M4I.db.bak"
   ```

   A plain `cp` of a live SQLite file can catch a mid-transaction state or miss the WAL sidecar files (`M4I.db-wal`/`M4I.db-shm`); `.backup` produces a consistent snapshot even while the app is running.

2. Open the `.bak` file once to confirm it restores before trusting it:

   ```sh
   sqlite3 backend/M4I.db.bak ".tables"
   ```

   It should list the expected tables (`ingredient`, `pantryitem`, `product`, `recipe`, …). An empty or erroring result means the backup is not usable.

> **No `sqlite3` CLI installed?** The same online backup works through Python's built-in `sqlite3` module, e.g. via the backend venv: `backend/.venv/bin/python -c "import sqlite3; src = sqlite3.connect('backend/M4I.db'); dst = sqlite3.connect('backend/M4I.db.bak'); src.backup(dst); dst.close(); src.close()"` — then verify with a `SELECT name FROM sqlite_master WHERE type='table'` query against the `.bak` file instead of `.tables`.

**Older database copies and packaging units.** F31 removed the packaging units (`jar`, `box`, …) from `Product.containerUnit`, and a stored value outside the vocabulary fails on read. Before running post-F31 code on an older DB copy, list its container units read-only through the backend venv, e.g. `backend/.venv/bin/python -c "import sqlite3; db = sqlite3.connect('file:path/to/older-copy.db?mode=ro', uri=True); print(db.execute('SELECT DISTINCT containerUnit FROM product').fetchall())"`, and look for packaging units in the result.

### Schema changes: additive, or reviewed table rebuilds (delete-and-reseed is retired)

The database may hold real household data (Phase 1 shipped 2026-07-24), so **delete-and-reseed is retired**. From this point forward, schema changes must be:

- **additive** — new tables, which `SQLModel.metadata.create_all` creates on the next start (it never adds columns to an existing table) — or
- **table-rebuild scripts** for any change to an existing table (new or loosened columns, new FKs). Each is idempotent and backup-gated, and it runs as a module, `cd backend && .venv/bin/python -m scripts.<script>`, after the Backups procedure above and **before** the backend starts. `scripts/rebuild_product_table.py` (F18) is the first and the template for later rebuilds, and `scripts/rebuild_pantryitem_table.py` (F7) and `scripts/rebuild_recipe_mealplan_tables.py` (F29) follow it; on a database that predates F18/F7/F29 run `-m scripts.migrate_unit_strings` → `-m scripts.rebuild_product_table` → `-m scripts.rebuild_pantryitem_table` → `-m scripts.rebuild_recipe_mealplan_tables`, in that order, re-running the Backups procedure before each one that writes (each checks for a fresh `M4I.db.bak`, and each is a no-op on an already-migrated database). A rebuild script may conform existing data to the new schema (drop stray indexes, triggers or columns; merge or drop conflicting rows) and prints what it changed instead of aborting (owner, 2026-10-21). `scripts/clean_stacked_meal_slots.py` (F36) is a one-time cleanup of planner slots that hold several meals for one person. `-m scripts.clean_stacked_meal_slots` only lists what it would keep (the newest) and delete; `--delete` does it, and refuses without a fresh `M4I.db.bak` that holds every row it deletes. It never deletes from a slot that mixes a leftover with a fresh meal: it lists the slot, to be cleared or picked again in the app. It runs last, after the rebuilds. `scripts/migrate_unit_strings.py` stays the template for value-normalizing migrations — plus
- **value-normalizing data migrations** where validation tightens (the unit-conversion plan's Step 2/3 migration work — `backend/scripts/migrate_unit_strings.py` — is the first example). After pulling a commit that tightens unit validation, run `cd backend && .venv/bin/python scripts/migrate_unit_strings.py` (after the Backups procedure above) **before** starting the backend — unmigrated legacy values in enum-typed columns fail on read.

Always run the Backups procedure above before pulling a schema-changing commit or running a migration.

> **Note:** if you maintain a personal `~/.claude/CLAUDE.md` with Meals4IRL-specific instructions that still say to delete `backend/M4I.db`, update that file to match — it is outside this repo and cannot be changed from here.

#### Historical examples (pre-Phase 1; delete-and-reseed era)

The two examples below predate Phase 1's ship (2026-07-24) and real household data — delete-and-reseed was the standard procedure at the time. They are kept as historical context only; the procedure they describe no longer applies.

- *(Historical)* The `backend/consolidation` PR is one such schema-changing commit — it renames the link tables (`recipe_ingredient` → `recipeingredientlink`, `recipe_instruction` → `recipeinstructionlink`), tightens several FK columns to NOT NULL, and drops several phantom columns. A pre-existing `M4I.db` will not be migrated; at the time, the instruction was to delete it before running.

- *(Historical)* The `backend/recipe-database-formatting-and-seeding` branch is another such schema-changing commit. Most notably, `Ingredient.qualifiers` changed from a plain-TEXT scalar string to a **JSON-encoded `list[str]`** column (DD-18); it also restructures the recipe-ingredient junction to a surrogate `id` primary key (unique on `(recipe_id, ingredient_id, order)`). Because `create_all` never alters an existing column, old rows keep plain-string `qualifiers` values that are not valid JSON and fail to deserialize on read. At the time, the instruction was that a pre-existing `M4I.db` **must be deleted and recreated** — a plain `create_all` run was not enough.
