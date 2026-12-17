# Playwright visual harness (F44)

## Summary
A Playwright suite drives the real app (FastAPI backend on a throwaway seeded SQLite file plus
Vite, both started by Playwright's `webServer`) on an iPhone-class WebKit project, an
Android-class Chromium project and a 1920×1080 kiosk project. On every tab (Meals, Pantry,
Groceries, Utilities) it saves a full-page screenshot and runs a shared geometric layout check
(no overlapping interactive elements, no sideways scrolling or off-screen controls). Known
defects are marked expected-fail with the F-ID that fixes them (a tab that fails to load is
skipped as `fixme` instead), so the suite is green on `main`.
The backend gains one explicit database-path override, `M4I_DB_PATH`, so nothing in the suite
can open `backend/M4I.db`.

## Research Findings
- **Config surfaces.** the `test` block in `vite.config.ts` has no `test.include/exclude`, so Vitest's default
  `**/*.{test,spec}.?(c|m)[jt]s?(x)` would collect `e2e/*.spec.ts`. `tsc -b` covers only
  `frontend/` (`shared/tsconfig.app.json`) and `vite.config.ts` (`shared/tsconfig.node.json`).
  Neither program has `@types/node` today, and two `vite.config.ts` comments (the `lan` gating
  comment and the `resolve.alias` comment) say the file is type-checked without it. Installing
  `@types/node` cannot keep it out of either program: `node_modules/vite/dist/node/index.d.ts`
  begins with `/// <reference types="node" />`, reached from `vite.config.ts` (through
  `vitest/config`/`vite`) and from `frontend/` (through `vitest/globals`). Checked with the
  repo's `tsc` on a scratch copy of the repo's configs plus `@types/node` 22.20.0: `tsc -b`
  still exits 0, `--listFiles` on `tsconfig.app.json` lists the `@types/node` files, and a
  `process.env` probe in `vite.config.ts` type-checks (TS2580 without `@types/node`). `eslint .`
  already lints `**/*.{ts,tsx}` (no type info, browser globals). `.gitignore` already covers
  `*.db*` and `tmp/`.
- **Backend.** `backend/database.py`'s module-level engine setup builds `sqlite_file_path = join(BASE_DIR, "M4I.db")` and
  the engine at import. Nothing imports `sqlite_file_name`/`sqlite_file_path`/`database_url`;
  `engine` is imported only by `app.py`. The four migration scripts never import
  `database.py` (they pin cwd-relative `"M4I.db"`). The lifespan (`app.py`'s `lifespan`) runs
  `create_db_and_tables()` and seeds when `needs_seed()`, so a fresh file self-seeds on first
  boot. `GET /healthz` exists (`routers/health.py`'s `healthz`). `importlib.reload(database)` would
  desynchronise `get_session` override keys (11 routers, `conftest.py`'s `get_session` import), so the override is
  tested through a pure helper plus a subprocess import. Docs claiming `SQL_ECHO` is the only
  env var: `CLAUDE.md` *Env* line, `README.md`'s *Running locally* section, `backend/README.md`'s *Environment* section, `backend/env.example`.
- **Seed shape.** 2 rooms, 3 pantry items, 8 recipes, 2 users, 5 meal plans dated
  2025-10-06..12 (the planner's week is Sunday-start, `frontend/lib/weeks.ts`'s `startOfWeek`, so the week
  of 2025-10-05 holds three of them), and **no** grocery items or stores. The tab shell is
  `<nav aria-label="Main">` with plain buttons `Meals`, `Pantry`, `Groceries`, `Utilities`
  (the `tabs` list in `NavBar.tsx`, active one has `aria-current="page"`); only the active tab is mounted.
  Every `role="alert"` under `frontend/components` renders only on an error (meal-plan, recipe,
  generate, leftover and save failures; Groceries' `error`) or inside a modal that is closed on
  first load (AttachBarcodeModal, the ScanModal forms); `ConfirmDialog` is `alertdialog`, a
  different role. So no `alert` is present on a successful first load of any tab.
  Legitimate overlaps: checkboxes inside Pantry's toggle buttons, a decorative
  `pointer-events-none` search icon, rows clipped by `overflow-y-auto` panes. `<main>` is
  `overflow-hidden` (`M4I.tsx`'s `<main>`), so a too-wide row never makes the page scroll: it pushes
  controls off-screen instead, which the check must catch separately. The app's global
  `html, body { overflow-x: hidden }` (`frontend/index.css`) also makes `<body>` the horizontal
  clipper: content wider than the viewport grows `document.body.scrollWidth`, never
  `document.documentElement.scrollWidth` (Playwright 1.61.1 probe, a 200vw div under that CSS:
  documentElement 390/390, body 780/390 on iPhone 13; 412/412 and 824/412 on Pixel 7; 1920/1920
  and 3840/1920 at 1920×1080), so the page-overflow rule checks both.
- **Toolchain.** Node v24.14.1. `~/.cache/ms-playwright` holds chromium-1228,
  chromium_headless_shell-1228, webkit-2311 and ffmpeg-1011, which match `@playwright/test`
  1.61.1 (networks4irl's installed version); `ldd` with the bundled `LD_LIBRARY_PATH` finds no
  missing libraries for WebKit or headless Chromium, so no `install-deps` is needed. In the
  sandbox `npm` hits EROFS on `~/.npm`, so installs use a `$TMPDIR` cache. Gates now: vitest
  807 passed (54 files), typecheck and lint clean, pytest 1033 passed / 5 skipped. No CI.
- **Reuse.** networks4irl's `frontend/playwright.config.ts` (ESM `dirname` from
  `import.meta.url`, two-entry `webServer`, backend readiness on `/healthz`, Vite
  `--strictPort`, `reuseExistingServer: false`, `trace: 'retain-on-failure'`) and
  `backend/scripts/e2e_up.sh` (`set -euo pipefail`, recreate the DB, `exec uvicorn`) are the
  template; all Postgres/docker/alembic lines are dropped. It has no layout or screenshot
  helpers, so those are written fresh. The kiosk research (`plans/kiosk/research-kiosk-hardware.md`: *Requirements*, option 1, *Recommendation*)
  picks a 32" 1080p touch panel running Chromium in kiosk mode.

## Design decisions

### DD-1 — Dependency pins
**Chosen:** `@playwright/test` pinned exactly to `1.61.1` (matches the cached browsers, no
download) and `@types/node` `^22` (networks4irl's major), installed for the Playwright program
(`shared/tsconfig.e2e.json`, `"types": ["node"]`). It also becomes visible to `vite.config.ts`
and `frontend/` through vite's `/// <reference types="node" />` (see Research Findings); typecheck
stays clean, and the two `vite.config.ts` comments that claim the file is type-checked without
`@types/node` are reworded in Step 2 to state the rule instead (no Node APIs or `process.env` in
that file). (asked, dd-261214-101; rationale corrected per review pass-1 DD-5, asked, dd-261215-005)

### DD-2 — `npm run e2e` and the Verification fact
**Chosen:** UI features only. The META-PLAN `Verification` row is unchanged; README and
CLAUDE.md say to run `npm run e2e` when a change touches the UI. (asked, dd-261214-102)

### DD-3 — Layout failures outside F45's tabs
**Chosen:** Pantry/Utilities failures are expected-fail citing **F45**; any Meals or Groceries
failure is expected-fail citing **F47** (the mobile audit of the remaining screens) and is listed
in this plan's hand-off notes for the fold-back. Nothing is fixed in F44. (asked, dd-261214-103)

### DD-4 — Database-path override
**Chosen:** env var `M4I_DB_PATH`, read only by `backend/database.py` through a pure
`resolve_sqlite_path(env)` helper: unset or blank (after `strip()`) → `backend/M4I.db`;
otherwise the value made absolute against the current directory. Migration scripts are
untouched. The e2e start script deletes and recreates its own file under `tmp/e2e/` and refuses
any path that resolves to `backend/M4I.db`. (asked, dd-261214-104)

### DD-5 — Folder layout
**Chosen:** specs in `e2e/`, helpers in `e2e/support/`; Playwright `outputDir` `e2e-results/`
(videos and traces kept on failure), screenshots at
`e2e-results/screenshots/<project>/<tab>.png`; `list` reporter, no HTML report folder.
`e2e-results/` is gitignored. (asked, dd-261214-105)

### DD-6 — What the layout check measures
**Chosen:** *Interactive* = visible elements matching `button, a[href], input:not([type=hidden]),
select, textarea, [role=button], [role=checkbox], [role=tab], [tabindex]:not([tabindex="-1"])`,
plus any element whose computed `cursor` is `pointer` and whose parent's is not (this picks up
React-handled `div`s such as planner cells and color swatches without counting their children).
Two candidate sets. **Base candidates**: interactive elements whose unclipped box has width and
height ≥ 1, that are not `visibility:hidden`, not `pointer-events:none` and not inside
`[aria-hidden="true"]`. **Counted** elements (used by rule 1): base candidates whose box,
clipped to the nearest `overflow` ≠ `visible` ancestor, still has width and height ≥ 1 and whose
clipped box's centre (the same clip ancestor) is hit-testable: `document.elementFromPoint`
returns the element, a descendant of it, another base candidate, or a descendant of another base
candidate (so a control fully covered by another control is still compared, while one hidden
behind a non-interactive overlay is dropped). Rule 1 compares clipped boxes. Pairs where one
element is a DOM ancestor of the other (`a.contains(b)`) are ignored. Rules: (1) **overlap**:
two counted boxes intersect by more than 1 px on both axes; (2) **page overflow**:
`document.documentElement.scrollWidth > document.documentElement.clientWidth + 1` or
`document.body.scrollWidth > document.body.clientWidth + 1` (the second because the app's
`html, body { overflow-x: hidden }` in `frontend/index.css` makes `<body>` the clipper, see
Research Findings), reported as at most one issue per page (a plain too-wide page trips both); (3) **scroller overflow**: an element
with computed `overflow-x` `auto` or `scroll` and `scrollWidth > clientWidth + 1`; (4)
**off-screen**: a base candidate (no clipping, no hit-test) whose unclipped box ends more than
1 px past, or starts more than 1 px before, the nearer horizontal edge of two limits: the
viewport (`0` to `window.innerWidth`) and the padding box of the candidate's nearest ancestor
below `<body>` whose computed `overflow-x` is not `visible` (that ancestor's
`getBoundingClientRect()` inset by its computed `border-left-width` and `border-right-width`, so
a vertical scrollbar counts as inside). Left and right only, never top or bottom, so a control
below the fold of an `overflow-y-auto` pane (which computes `overflow-x: auto`) is not
off-screen, while one pushed past the side of an inner `overflow-hidden` pane or of the kiosk's
centred `container` `<main>` is. Rules (2) and (3) are unchanged by the candidate
sets. (assumed: dd-policy, dd-261214-106; hit-test widened per review pass-1 DD-1, assumed:
dd-policy, dd-261215-001; rule 4's candidate set per review pass-1 DD-2, assumed: dd-policy,
dd-261215-002; rule 4's ancestor clip edge per review pass-2 DD-1, assumed: dd-policy,
dd-261215-009; rule 2's body condition per review pass-3 DD-2, assumed: dd-policy,
dd-261215-020)

### DD-7 — Kiosk viewport
**Chosen:** project `kiosk-chromium`: `devices['Desktop Chrome']` with viewport 1920×1080
(landscape), `deviceScaleFactor: 1`, `hasTouch: true`, `isMobile: false`. Portrait is not
tested. (assumed: dd-policy, dd-261214-107)

### DD-8 — Ports
**Chosen:** backend on `127.0.0.1:8000` (the port the Vite `/api` proxy targets,
`apiProxy` in `vite.config.ts`) and Vite on `5173 --strictPort`, both `reuseExistingServer: false`, so
a running dev server makes the run fail fast instead of testing against `M4I.db`. (assumed: dd-policy, dd-261214-108)

### DD-9 — Deterministic tab content
**Chosen:** every tab test (through `openApp`, Step 5) fixes the browser clock with
`page.clock.setFixedTime(new Date('2025-10-08T12:00:00'))` before navigating, so the planner
opens on the seeded week (Sunday 2025-10-05); a `setup` project runs once before the others and
calls `POST /api/grocery_items/generate?start_date=2025-10-05` so the Groceries tab has rows.
(assumed: dd-policy, dd-261214-109)

## Steps

### 1. Backend: `M4I_DB_PATH` override (TDD) - COMPLETE (2026-12-15)
Add the explicit database-path override with a pure, testable resolver.

**To-do:**
- [x] **Red.** Create `backend/tests/test_database_path.py` in the plain-function style of
  `tests/test_healthz_unit.py` (top-level imports: `import os`, `import subprocess`,
  `import sys`, `from pathlib import Path`, then `from database import BASE_DIR,
  resolve_sqlite_path`), with the module constant `BACKEND_DIR = Path(__file__).resolve().parents[1]`
  below the imports, as `tests/test_rebuild_product_table.py` defines it. Tests:
  - `test_default_path_is_m4i_db_when_unset`: `resolve_sqlite_path({}) ==
    os.path.join(BASE_DIR, "M4I.db")`.
  - `test_blank_value_falls_back_to_default`: `resolve_sqlite_path({"M4I_DB_PATH": "   "})`
    equals the default.
  - `test_override_is_used_and_made_absolute`: with `monkeypatch.chdir(tmp_path)`,
    `resolve_sqlite_path({"M4I_DB_PATH": "e2e.db"}) == str(tmp_path / "e2e.db")`; and an
    absolute value comes back unchanged.
  - `test_module_import_honours_env` (subprocess, the pattern of
    `test_script_runs_as_module_cli` in `tests/test_rebuild_product_table.py`): run
    `[sys.executable, "-c", "import database; print(database.sqlite_file_path)"]` with
    `cwd=BACKEND_DIR`, `env={**os.environ, "PYTHONPATH": str(BACKEND_DIR), "M4I_DB_PATH":
    str(tmp_path / "x.db")}`, and assert stdout is that path; a second run with the var removed
    from the env (`env.pop("M4I_DB_PATH", None)`) prints `<backend>/M4I.db`. Importing only
    builds a lazy engine, so no file is created: also assert `not (tmp_path / "x.db").exists()`.
  Run `cd backend && .venv/bin/pytest tests/test_database_path.py -v` and confirm they fail
  (ImportError on `resolve_sqlite_path`).
- [x] **Green.** In `backend/database.py`: add `from collections.abc import Mapping` on the line
  after `import os` (the standard-library group, before the blank line and the `sqlalchemy`/
  `sqlmodel` imports); replace the four lines from `sqlite_file_name = "M4I.db"` through
  `database_url = f"sqlite:///{sqlite_file_path}"` with
  ```python
  DB_PATH_ENV_VAR = "M4I_DB_PATH"
  sqlite_file_name = "M4I.db"
  BASE_DIR = os.path.dirname(os.path.abspath(__file__))


  def resolve_sqlite_path(env: Mapping[str, str] = os.environ) -> str:
      # M4I_DB_PATH points the backend at another SQLite file (the Playwright
      # suite's throwaway database). Unset or blank means the live backend/M4I.db.
      override = env.get(DB_PATH_ENV_VAR, "").strip()
      if not override:
          return os.path.join(BASE_DIR, sqlite_file_name)
      return os.path.abspath(override)


  sqlite_file_path = resolve_sqlite_path()
  database_url = f"sqlite:///{sqlite_file_path}"
  ```
  keeping the `SQL_ECHO` comment, `engine` and `enable_sqlite_foreign_keys(engine)` lines as they
  are. Re-run the new test file: all pass.
- [x] Update the docs that say `SQL_ECHO` is the only variable: `CLAUDE.md`'s *Env* bullet becomes
  "the variables are `SQL_ECHO`, parsed explicitly as `1/true/yes/on`, and `M4I_DB_PATH`
  (`database.resolve_sqlite_path`: unset or blank means `backend/M4I.db`; the Playwright suite
  sets it to a throwaway file). Nothing loads a `.env` file."; `README.md`'s *Running locally* section and
  `backend/README.md`'s *Environment* section name both variables; `backend/env.example` gains a commented
  `# M4I_DB_PATH=` entry with a short explanation: the SQLite file the backend opens (unset or
  blank means `backend/M4I.db`; the Playwright suite points it at a throwaway file), and its
  header NOTE (which says, across two `#` lines, "`backend/database.py` reads SQL_ECHO straight
  from the process environment. Export it in your shell, or add load_dotenv() first") is
  rewrapped to say "`backend/database.py` reads SQL_ECHO and M4I_DB_PATH straight from the
  process environment. Export them in your shell, or add load_dotenv() first". Every
  one of these docs also says that the migration and rebuild scripts in `backend/scripts/`
  ignore `M4I_DB_PATH` and always act on `M4I.db` in the current directory. Do not read any
  other `.env*` file.
- [x] Verify: `cd backend && .venv/bin/pytest` → the full suite passes (the 4 new tests
  included) with only the 5 expected DailyNote skips.

### 2. Tooling: install Playwright and wire Vitest, ESLint, gitignore - COMPLETE (2026-12-15)
Make the repo able to hold Playwright specs without Vitest collecting them (their
type-checking program, `shared/tsconfig.e2e.json`, arrives in Step 3 with its first inputs).

**To-do:**
- [x] Install the dev dependencies (DD-1) from the repo root:
  `npm_config_cache="$TMPDIR/npm-cache" npm install --save-dev --save-exact @playwright/test@1.61.1`
  then `npm_config_cache="$TMPDIR/npm-cache" npm install --save-dev @types/node@^22`, with
  `registry.npmjs.org` in the command's allowed domains. Confirm `package.json` shows
  `"@playwright/test": "1.61.1"` and `"@types/node": "^22.x.y"`, `package-lock.json` changed, and
  `npx playwright --version` prints `Version 1.61.1`. Do not run `npx playwright install`.
  If either install fails for a reason other than the cache path (network refused, registry
  error), leave this box unticked, write directly under it
  `UNRESOLVED — requires user decision/action: npm install of @playwright/test/@types/node failed: <error>`,
  end your final report with that same line, and stop. On a later run where the gate passes,
  delete that marker line before ticking the box.
- [x] **Red.** In `frontend/__tests__/viteConfig.test.ts`, add two tests in its existing style:
  the config from `resolve('test')` (the file's own `resolve(mode, command = 'serve')` helper:
  mode `'test'` is Vitest) has
  `test.exclude` containing `'e2e/**'` and also containing `'**/node_modules/**'`; and
  `pkg.scripts.e2e === 'playwright test'` (next to the `dev:lan` check at line ~112). Run
  `npx vitest run frontend/__tests__/viteConfig.test.ts`: both fail.
- [x] **Green.** `vite.config.ts`: import `configDefaults` alongside `defineConfig` from
  `'vitest/config'` and add to the `test` block
  `exclude: [...configDefaults.exclude, 'e2e/**'],` with a comment: "Playwright specs (`e2e/`)
  run under `npm run e2e` with their own config and must not be collected by Vitest."
  `package.json` scripts: add `"e2e": "playwright test"` after `"test:watch"`. Re-run the
  viteConfig test file: green.
- [x] `vite.config.ts` comments (DD-1: `@types/node` is now visible to this file through vite's
  `/// <reference types="node" />`, so they must state the rule, not a typecheck fact). In the
  `lan` comment inside `defineConfig`, replace the last sentence
  "Do not gate on `process.env`: this file is type-checked without @types/node." with
  "Do not gate on `process.env`, and keep Node APIs out of this file: @types/node is installed
  for the Playwright suite and is visible here, so tsc will not catch them." In the
  `resolve.alias` comment, replace "so no Node path APIs -- and therefore no @types/node -- are
  needed to type-check this file." with "so no Node path APIs are needed (keep it that way, see
  the `lan` comment above)." Leave the rest of both comments, including the "MUST stay in sync"
  sentence, as is. Check: `! grep -n "type-checked without @types/node\|and therefore no @types/node" vite.config.ts`
  exits 0 (the `!` makes the expected no-match succeed).
- [x] `eslint.config.js`: add `'e2e-results'` to the top-level `ignores`, and append a config
  object `{ files: ['e2e/**/*.ts', 'playwright.config.ts'], languageOptions: { globals:
  { ...globals.node, ...globals.browser } } }` with a comment that these files run in Node
  (Playwright's runner) and in the browser (`page.evaluate` callbacks).
- [x] `.gitignore`: add `/e2e-results/` (next to the other build-output entries) with a comment
  naming it as Playwright's output (screenshots, failure videos and traces).
- [x] Verify: `npm run test && npm run typecheck && npm run lint` all clean.

### 3. Backend start script and Playwright config - COMPLETE (2026-12-15)
One `npm run e2e` command starts a throwaway backend and Vite and defines the three device
projects plus the seed setup project.

**To-do:**
- [x] Create `e2e/support/start-backend.sh` (executable, `chmod +x`), modelled on networks4irl's
  `backend/scripts/e2e_up.sh` without the Postgres lines:
  ```bash
  #!/usr/bin/env bash
  # Playwright webServer entry: the backend on a throwaway, freshly seeded SQLite
  # file. Never the live backend/M4I.db (the lifespan seeds an empty file on boot).
  set -euo pipefail
  ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
  DB_DIR="$ROOT/tmp/e2e"
  DB="$DB_DIR/m4i-e2e.db"
  LIVE="$ROOT/backend/M4I.db"
  if [ "$(realpath -m "$DB")" = "$(realpath -m "$LIVE")" ]; then
    echo "e2e: refusing to use the live database $LIVE" >&2
    exit 1
  fi
  mkdir -p "$DB_DIR"
  rm -f -- "$DB" "$DB-journal" "$DB-wal" "$DB-shm"
  export M4I_DB_PATH="$DB"
  cd "$ROOT/backend"
  exec .venv/bin/uvicorn app:app --host 127.0.0.1 --port 8000
  ```
- [x] Create root `playwright.config.ts` (ESM: derive `dirname` with `fileURLToPath(import.meta.url)`
  as networks4irl does):
  - `testDir: './e2e'`, `outputDir: './e2e-results'`, `timeout: 30_000`,
    `fullyParallel: false`, `workers: 1` (one shared database), `retries: 0`,
    `reporter: 'list'`, `forbidOnly: true`.
  - `use: { baseURL: 'http://localhost:5173', trace: 'retain-on-failure', video:
    'retain-on-failure', screenshot: 'off' }` (the specs take their own full-page shots).
  - `projects`: `{ name: 'setup', testMatch: /seed\.setup\.ts/ }`;
    `{ name: 'iphone-webkit', use: { ...devices['iPhone 13'] }, dependencies: ['setup'] }`;
    `{ name: 'android-chromium', use: { ...devices['Pixel 7'] }, dependencies: ['setup'] }`;
    `{ name: 'kiosk-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1920,
    height: 1080 }, deviceScaleFactor: 1, hasTouch: true, isMobile: false }, dependencies:
    ['setup'] }`. The three device projects set `testIgnore: /seed\.setup\.ts/`. After install,
    confirm in `node_modules/playwright-core/lib/server/deviceDescriptorsSource.json` that
    `iPhone 13` is `defaultBrowserType: "webkit"` and `Pixel 7` is `"chromium"`, both
    `isMobile`/`hasTouch` true; write the confirmed viewports into the plan's
  `## Verification log` section.
  - `webServer`: `[{ command: 'bash e2e/support/start-backend.sh', cwd: dirname, url:
    'http://127.0.0.1:8000/healthz', reuseExistingServer: false, timeout: 120_000, stdout:
    'pipe', stderr: 'pipe' }, { command: 'npm run dev -- --port 5173 --strictPort', cwd:
    dirname, url: 'http://localhost:5173', env: { VITE_API_BASE_URL: '/api' },
    reuseExistingServer: false, timeout: 60_000 }]`. Comment the Vite entry's `env`: it pins the
    app to the same-origin `/api` proxy (and so the throwaway backend) over any `.env*` file or
    shell export of `VITE_API_BASE_URL`. (Playwright 1.61.1 launches the command with
    `{ ...process.env, ...env }`, so `PATH` and the rest are kept; Vite's `loadEnv` gives
    `process.env` priority over `.env*` files; `resolveApiBase('/api')` in
    `frontend/api/baseAPI.ts` returns `/api` with no warning, the same as unset.)
  - A header comment: what the suite is, that it never touches `M4I.db`, that ports 8000 and
    5173 must be free (stop `npm run dev:all` first), that the Vite server's API base is pinned
    to `/api` (any `VITE_API_BASE_URL` is ignored), and that it is run with `npm run e2e`.
- [x] Add `shared/tsconfig.e2e.json`: copy `shared/tsconfig.node.json`'s compiler options
  (target/module/moduleResolution/strict/noEmit/noUnused*/etc.) and set `"lib": ["ES2023",
  "DOM", "DOM.Iterable"]`, `"types": ["node"]`, `"tsBuildInfoFile":
  "../node_modules/.tmp/tsconfig.e2e.tsbuildinfo"`, `"include": ["../playwright.config.ts",
  "../e2e"]`. Add `{ "path": "./shared/tsconfig.e2e.json" }` to the root `tsconfig.json`
  `references`. Leave `tsconfig.app.json` and `tsconfig.node.json` unchanged. (It comes after
  `playwright.config.ts` so the program always has an input; ESLint already lints the new
  `.ts` files through its `**/*.{ts,tsx}` glob and the Step 2 `e2e/**/*.ts` /
  `playwright.config.ts` block.)
- [x] Create `e2e/seed.setup.ts`: `import { test as setup, expect } from '@playwright/test'`;
  one `setup('generate the seeded week\'s grocery list', ...)` that does
  `const res = await request.post('/api/grocery_items/generate?start_date=2025-10-05')`,
  `expect(res.ok()).toBeTruthy()`, then `GET /api/grocery_items/` and asserts the list is
  non-empty (if it is empty, the seed changed: fail with a message saying so).
- [x] Smoke: add a throwaway `e2e/smoke.spec.ts` that opens `/` and expects
  `page.getByRole('navigation', { name: 'Main' })` visible. Run the suite from the repo root in
  **one** Bash call that brackets it with the live-database stat and checks the throwaway file
  afterwards:
  ```bash
  stat -c 'M4I.db before: %s %Y' backend/M4I.db 2>/dev/null || echo 'M4I.db before: absent'; npm run e2e; rc=$?; stat -c 'M4I.db after: %s %Y' backend/M4I.db 2>/dev/null || echo 'M4I.db after: absent'; if test -s tmp/e2e/m4i-e2e.db; then echo 'e2e-db: present'; else echo 'e2e-db: missing'; fi; exit $rc
  ```
  Expect the setup test to pass and the smoke test to pass on each of the three device projects.
  Copy the three trailing lines (`M4I.db before`, `M4I.db after`, `e2e-db`) of the passing
  run into the `## Verification log` section. Then delete `e2e/smoke.spec.ts`.
  If the run fails because port 8000 or 5173 is already in use, leave this box unticked, write
  directly under it `UNRESOLVED — requires user decision/action: ports 8000/5173 are held by another process (<ss -ltnp line or error>); stop it and re-run`,
  end your final report with that same line, and stop; never kill the listener. If a browser
  fails to launch (missing library, sandbox refusal), use the same stop with
  `UNRESOLVED — requires user decision/action: <browser> failed to launch: <error>`.
  On a later run where the gate passes, delete that marker line before ticking the box.
- [x] `npm run typecheck && npm run lint` clean; Step 3 ends with typecheck clean (the new
  `shared/tsconfig.e2e.json` program included).
- [x] Confirm the live database was not touched and the throwaway one was used: in the smoke
  run's recorded lines, `M4I.db before` and `M4I.db after` are identical (both `absent` counts as
  identical) and the last line is `e2e-db: present`. If either fails, leave this box unticked,
  write directly under it
  `UNRESOLVED — requires user decision/action: e2e smoke run <changed backend/M4I.db (before/after lines)|did not create tmp/e2e/m4i-e2e.db>; check M4I_DB_PATH in e2e/support/start-backend.sh`,
  end your final report with that same line, and stop. On a later run, after the fix, recreate
  `e2e/smoke.spec.ts`, re-run the smoke box's bracketed command, replace the recorded lines with
  the new ones, delete `e2e/smoke.spec.ts` again, and once the check passes delete that marker
  line before ticking the box.

### 4. Layout check helper (TDD against fixture pages) - COMPLETE (2026-12-15)
A reusable `checkLayout(page)` implementing DD-6, proven on synthetic pages before it touches the app.

**To-do:**
- [x] **Red.** Create `e2e/layout-check.spec.ts` (runs on all three device projects; it uses
  `page.setContent`, so no app state is needed) with these cases, each importing
  `collectLayoutIssues` from `./support/layout`. Every fixture's `setContent` HTML starts with
  `<!DOCTYPE html>` and then
  `<meta name="viewport" content="width=device-width, initial-scale=1">` (standards mode and
  the viewport meta, as the app's `index.html` has; without the doctype the fixture renders in
  quirks mode, and without the meta the phone projects lay out at 980 px) and sets `body { margin: 0 }`, and
  every positioned element below is `position:absolute` with the stated `left`/`top`/`width`/
  `height` in px (`box-sizing:border-box`, so borders do not change the box; the one exception
  is the fully-off-screen fixture's `<main>`, which is `position:relative` as stated), which keeps the
  geometry the same on all three viewports (the narrowest, iPhone 13, is 390 px wide):
  - two `<button>`s, each 100×40, at (10, 10) and (90, 10): they overlap by 20 px horizontally
    and 40 px vertically → one issue of kind `overlap` naming both elements;
  - two `<button>`s, each 100×40, at (10, 10) and (110, 10), touching edge to edge (0 px
    overlap) → no issues;
  - a 120×40 `<button>` at (10, 10) containing an `<input type="checkbox">` (in normal flow
    inside it) → no issues (ancestor pair);
  - a 200×40 `<input>` at (10, 10) with a 20×20 `<span style="pointer-events:none;cursor:pointer">`
    icon at (20, 20) on top of it → no issues (`cursor:pointer` makes the span an interactive
    element, so only the `pointer-events:none` filter keeps it out; without the filter it is
    reported overlapping the input);
  - a 100×40 `<button style="visibility:hidden">Hidden</button>` at (10, 10) and a 100×40
    `<button>Shown</button>` at (60, 10) (50 px overlap) → no issues (`visibility:hidden` filter);
  - a `<div aria-hidden="true">` (not positioned) holding a 100×40 `<button>Hidden</button>` at
    (10, 10), and outside it a 100×40 `<button>Shown</button>` at (60, 10) (50 px overlap) → no
    issues (`[aria-hidden="true"]` filter);
  - a 100×40 `<div style="cursor:pointer">` at (10, 10) and a 100×40 `<button>` at (60, 10)
    (50 px overlap) → one `overlap` issue;
  - full cover: a 40×20 `<button>Small</button>` at (30, 20) followed in the DOM by a 200×100
    `<button>Large</button>` at (10, 10) (no `z-index`, so the later sibling paints on top and
    covers the small button's centre (50, 30) entirely) → exactly one `overlap` issue naming
    both (the small one still counts because `elementFromPoint` returns another candidate);
  - `<body>` containing a `<div style="width:200vw;height:10px">` → exactly one `page-overflow`
    issue (both the `documentElement` and the `<body>` condition hold here; rule 2 reports once);
  - body as clipper: an extra `<style>html,body{overflow-x:hidden}</style>` (the app's
    `frontend/index.css` rule) and a `<div style="width:200vw;height:10px">` → exactly one
    `page-overflow` issue (only `document.body.scrollWidth` exceeds its `clientWidth`; a rule 2
    that checks `documentElement` alone reports nothing here);
  - a 100×50 `<div style="overflow-x:auto">` at (0, 0) holding a 300×20 `<div>` child → one
    `scroller-overflow` issue;
  - `<main style="overflow:hidden;width:100vw">` holding a `display:flex` row of ten 300×40
    `<button>`s with `flex-shrink:0` (3000 px, wider than every viewport including the 1920 px
    kiosk) → at least one `offscreen` issue (rule 4 checks every base candidate's unclipped
    box, so each button that ends past the right edge of `<main>`, which here is the viewport
    edge, is reported, the clipped ones included);
  - fully off-screen: `<main style="position:relative;overflow:hidden;width:100vw;height:100px">`
    holding one 100×40 `<button>` at (2000, 10), wholly past the right edge of every viewport
    (none straddling; `position:relative` makes `<main>` the button's containing block, so it is
    clipped and the page does not scroll) → exactly one `offscreen` issue;
  - clip edge inside the viewport: a 200×100 `<div style="overflow:hidden">` at (0, 0) holding a
    100×40 `<button>` at (250, 10) (inside every viewport, past the right edge of its clipping
    `<div>`, which is its containing block) → exactly one `offscreen` issue (rule 4 measures
    against the `<div>`'s padding box, not only the viewport);
  - a 200×100 `<ul style="overflow-x:hidden;overflow-y:auto;margin:0;padding:0;list-style:none">` (`overflow-x:hidden`
    so a classic vertical scrollbar narrowing the list can never trip rule 3) at (0, 0)
    holding five `<li>`s, each with a `display:block` 200×40 `<button>` (200 px of content, so
    the third button is cut at y = 100 and the fourth and fifth lie wholly below it, at
    y = 120–200), and below the list a 200×100 `<div>` at (0, 100) containing a 200×100
    `<button>Below</button>` that the unclipped list buttons would overlap → no issues
    (clipping; rule 4 is horizontal only and the list buttons sit within the `<ul>`'s 0–200 px
    padding box, so the ones below its fold are not off-screen).
  Run `npm run e2e -- e2e/layout-check.spec.ts`: fails (module missing). If any `npm run e2e`
  run in this step (Red, Green or Refactor) fails because port 8000 or 5173 is already in use or a
  browser fails to launch, use Step 3's smoke-box stop on the box being run (same
  `UNRESOLVED — requires user decision/action: …` lines, never kill the listener) and, on a
  later run where the gate passes, delete that marker line before ticking the box.
- [x] **Green.** Create `e2e/support/layout.ts` exporting
  `type LayoutIssue = { kind: 'overlap' | 'page-overflow' | 'scroller-overflow' | 'offscreen';
  detail: string }`, `async function collectLayoutIssues(page: Page): Promise<LayoutIssue[]>`
  (one `page.evaluate` implementing DD-6: the selector; the base-candidate filters (unclipped
  size ≥ 1, not `visibility:hidden`, not `pointer-events:none`, not inside
  `[aria-hidden="true"]`); the counted set for rule 1 (clipped size ≥ 1 plus the hit-test at the clipped box's
  centre, which passes when `elementFromPoint` returns the element, a descendant, another base candidate or a
  descendant of one); DOM-ancestor pairs (`a.contains(b)`) skipped; rule 4 over all base
  candidates with no clipping or hit-test, each unclipped box's left/right compared with the
  nearer of the viewport (`0`..`window.innerWidth`) and the padding box of its nearest ancestor
  below `<body>` with computed `overflow-x` ≠ `visible` (`getBoundingClientRect()` inset by the
  computed left and right border widths), 1 px tolerance; rule 2 checking both
  `document.documentElement` and `document.body` (`scrollWidth > clientWidth + 1`) and pushing at
  most one `page-overflow` issue whose `detail` gives both pairs of widths; rule 3 as stated; `detail` names each element by a short descriptor: tag, accessible name or text
  trimmed to 40 chars, and its rounded box) and `async function expectCleanLayout(page: Page,
  label: string)` that calls it and fails with `expect(issues, \`layout issues on ${label}\`)
  .toEqual([])` so the failure message lists every issue. Re-run the spec file until green.
- [x] Refactor for readability (small named functions inside the evaluate callback); re-run;
  `npm run typecheck && npm run lint` clean.
  Clip walk vs fixed/absolute controls deferred to Step 5 triage (assumed: dd-policy, dd-261215-022).

### 5. Tab specs: screenshots, layout gates, expected-fail markers - COMPLETE (2026-12-15)
Every tab on every device project is captured and checked, with known defects marked.

**To-do:**
- [x] Create `e2e/support/app.ts` exporting `TABS = ['Meals', 'Pantry', 'Groceries',
  'Utilities'] as const`, `type Tab = (typeof TABS)[number]`, a module-level
  `const apiInFlight = new WeakMap<Page, Set<Request>>()` (`import type { Page, Request } from
  '@playwright/test'`), `async function openApp(page)` (first creates a `Set<Request>`, stores it
  with `apiInFlight.set(page, inFlight)` and attaches `page.on('request', r => { if (isApi(r))
  inFlight.add(r) })`, `page.on('requestfinished', r => inFlight.delete(r))` and
  `page.on('requestfailed', r => inFlight.delete(r))`, where `isApi(r)` is
  `new URL(r.url()).pathname.startsWith('/api/')`; next to them, the record of API and page
  errors: a second module-level `const apiAndPageErrors = new WeakMap<Page, string[]>()` (comment:
  "API and page errors since openApp"), filled by openApp with a fresh array
  (`apiAndPageErrors.set(page, errors)`) and the listeners `page.on('response', r => { if
  (isApi(r.request()) && r.status() >= 400) errors.push(\`${r.status()} ${r.url()}\`) })`,
  `page.on('requestfailed', r => { if (isApi(r)) errors.push(\`failed ${r.url()}:
  ${r.failure()?.errorText ?? 'unknown'}\`) })` and `page.on('pageerror', e =>
  errors.push(\`pageerror: ${e.message}\`))` (no tab mount expects a 4xx: the only expected
  404, `productsAPI.getProductByBarcode`, runs on a scan, never on mount; `pageerror` is
  uncaught exceptions and unhandled promise rejections only, not `console.error`, so the
  `console.error` lines `BaseAPI` and the components log on a caught failure never land here.
  Comment on the `pageerror` listener: under DD-9's fixed clock, Playwright 1.61.1's fake timers
  catch an exception thrown inside a `setTimeout`/`setInterval`/`requestAnimationFrame`
  callback, so that one does not reach `pageerror`; errors in scripts, event handlers, React's
  `MessageChannel` scheduler and unhandled rejections do; review pass-3 DD-1, assumed:
  dd-policy, dd-261215-019); all of this before navigating; then calls
  `page.clock.setFixedTime(new Date('2025-10-08T12:00:00'))`, then `page.goto('/')`, then waits
  for the `Main` navigation), `async function openTab(page, tab)` (reads
  `const inFlight = apiInFlight.get(page)` and `const errors = apiAndPageErrors.get(page)`, and throws
  `openTab called before openApp` if either is undefined; clicks
  `page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: tab })`, waits for
  that button's `aria-current="page"`, then for the tab's visible signal: Meals — the
  `Generate grocery list` button visible, no `Loading meal plans...` text, and the planner's
  week label `page.getByText('Oct 5–11', { exact: true })` visible (en dash U+2013:
  `formatWeekRange` in `frontend/lib/weeks.ts` for the week starting Sunday 2025-10-05 with today
  2025-10-08; same month and year, so no month or year after the dash), with a comment that this
  wait proves DD-9's fixed clock took effect (an unfixed clock opens the real current week, with
  no seeded meal plans); Pantry — no
  `Loading...` text and the `Filter by room` select visible; Groceries — the list labelled
  `Grocery items` visible with at least one `listitem`; Utilities — `#utilsContainer` visible;
  then, for every tab, the shared settle: `await expect.poll(() => inFlight.size).toBe(0)` (the
  closure reads the live set, so it sees requests the tab's mount effects issue after the click),
  then two animation frames (`await page.evaluate(() => new Promise<void>(r =>
  requestAnimationFrame(() => requestAnimationFrame(() => r()))))`), then
  `expect(errors, \`API or page errors while loading ${tab}\`).toEqual([])` (any `/api/` response
  ≥ 400, failed `/api/` request or uncaught page error since `openApp`, including API failures the
  UI shows without a `role="alert"`, such as Utilities' rooms/stores errors or Groceries' catalog
  error), then `await expect(page.getByRole('alert')).toHaveCount(0)` (an error state the UI
  raises as an alert); together the two checks keep an API, page or alert error state from
  counting as loaded; no
  `networkidle` anywhere), and `async function saveScreenshot(page,
  testInfo, tab)` writing `fullPage: true, animations: 'disabled'` to
  `path.join(testInfo.project.outputDir, 'screenshots', testInfo.project.name,
  \`${tab.toLowerCase()}.png\`)` (`testInfo.project.outputDir` is the config's `e2e-results/`,
  not the per-test folder), so all shots land in `e2e-results/screenshots/<project>/<tab>.png`.
- [x] Create `e2e/support/known-defects.ts` (importing `type Tab` from `./app`) exporting
  the entry type `export type KnownDefect = { tab: Tab; projects: string[]; kind: 'layout' |
  'load'; fixedBy: string; reason: string }` and `export const KNOWN_DEFECTS: KnownDefect[]`
  (initially empty), where `kind` is `'layout'` for a layout-check failure (marked expected-fail)
  and `'load'` for a tab that fails to load (skipped; added only through the triage stop below;
  a comment on the field says both), `fixedBy` is the fixing feature's F-ID matching `/^F\d+$/`
  (a plain string, not a union, so
  later features can add entries with their own F-IDs; a comment on the field says so), and `function knownDefect(tab: Tab, projectName: string): KnownDefect | undefined`
  returning `KNOWN_DEFECTS.find(d => d.tab === tab && d.projects.includes(projectName))`. A
  (tab, project) has at most one entry.
- [x] Create `e2e/tabs.spec.ts`: `for (const tab of TABS)` one
  `test(\`${tab} tab layout\`, async ({ page }, testInfo) => { … })` that: first sets
  `const defect = knownDefect(tab, testInfo.project.name)` and, if `defect?.kind === 'load'`,
  pushes `{ type: 'issue', description: defect.fixedBy }` onto `testInfo.annotations` and then
  calls `test.fixme(true, \`${defect.fixedBy}: ${defect.reason}\`)` (in that order: the
  `test.fixme` call throws to skip the rest of the body, so nothing after it runs); then calls
  `openApp`, `openTab`, `saveScreenshot` (always before the assertion, so failing layouts are
  captured); then, if `defect?.kind === 'layout'`, calls `test.fail(true,
  \`${defect.fixedBy}: ${defect.reason}\`)` and pushes the same `issue` annotation; then,
  directly after, `expectCleanLayout(page, \`${tab} on ${testInfo.project.name}\`)`. Put a
  comment above the `test.fail` call: the expected-fail marking comes after loading on purpose,
  so a load, navigation or ready-wait failure stays a real failure (Playwright 1.61.1's in-body
  `test.fail(condition, description)` sets the test's expected status to failed only when the
  call is reached), and a tab that fails to load is instead a `kind: 'load'` entry, skipped
  before `openApp` (in-body `test.fixme(condition, description)` with a true condition adds a
  `fixme` annotation, sets the expected status to skipped and throws, so the test is reported
  as skipped).
- [x] Create `e2e/app-support.spec.ts` (a harness self-test, not a tab test: it never calls
  `knownDefect` and has no `KNOWN_DEFECTS` entry) with one test, `openTab fails on an API error`:
  `await page.route('**/api/rooms/', r => r.fulfill({ status: 500, body: '{}' }))` before
  `await openApp(page)`, then `await expect(openTab(page, 'Utilities')).rejects.toThrow(/API or
  page errors while loading Utilities/)`. Utilities mounts `RoomManager`, whose mount effect
  calls `roomsAPI.getRooms()` (`'/rooms/'` under the `/api` base, so the browser requests
  `http://localhost:5173/api/rooms/`, which the glob matches before Vite's proxy sees it) and
  catches the failure (`Promise.allSettled`), so `#utilsContainer` still appears, the fulfilled
  request fires `requestfinished` (the in-flight poll reaches 0) and the record holds
  `500 http://localhost:5173/api/rooms/`. It runs on the three device projects in the same
  `npm run e2e`. If it fails in the run below (the promise resolves), the error record is
  miswired: fix `e2e/support/app.ts`, never this test. (review pass-3 DD-3, assumed: dd-policy, dd-261215-021)
- [x] Run `npm run e2e` and read every failure. For each (tab, project) failing in
  `expectCleanLayout`, add a `kind: 'layout'` `KNOWN_DEFECTS` entry quoting the first issue in
  `reason`, with `fixedBy: 'F45'` for Pantry
  and Utilities and `'F47'` for Meals and Groceries (DD-3). A test that already has a `layout` entry
  and now passes (reported as expected to fail but passed) has its entry removed, never a
  second one added, so re-running this box is idempotent. A `kind: 'load'` entry is never
  removed here (its test is skipped, so it cannot be seen passing); the feature its `fixedBy`
  names removes it. A failure that is a harness bug
  (selector, timing, a false positive the DD-6 rules should not report) is fixed in the helper
  instead, with a new fixture case in `e2e/layout-check.spec.ts` covering it; every such helper
  change that stops an element or pair from being reported is also written into DD-6 as one
  clause (with `(Step 5 triage)` after it) and listed in the `## Verification log` section with
  the element it excluded (tab, project and the issue's `detail`) and the name of the fixture
  case that covers it. A failure before `expectCleanLayout` that the app itself causes (a page
  error or API error in the API-and-page-error list, a `role="alert"` error state, or a ready signal that
  never appears although its selector matches the app's markup) is neither: leave this box
  unticked, write directly under it (unless that exact line is already there)
  `UNRESOLVED — requires user decision/action: <tab> on <project> fails to load: <error>; needs an app fix, or an F-ID from /new-feature recorded as a kind: 'load' KNOWN_DEFECTS entry`,
  end your final report with that same line, and stop (do not mark it expected-fail and do not
  loosen `openTab`). On resume, the owner has done one of two things: fixed the app (re-run;
  the tab now loads), or intaken an F-ID for the failure through `/new-feature` (it is in
  `plans/META-PLAN.md`'s Feature list; take the F-ID from the owner or that row, never invent
  one) — then add a `kind: 'load'` entry for that tab and the project(s) the marker names, with
  `fixedBy` that F-ID and `reason` the marker's `<error>`, replacing any `layout` entry for the
  same (tab, project), and re-run. On a later run where the suite is green (the `load` entries'
  tests reported as skipped, not failed), delete that marker line before
  ticking the box. Re-run until the
  suite is green, then run it a second time to confirm it is stable (same result, no flakes).
  If any `npm run e2e` run in this step fails because port 8000 or 5173 is already in use or a
  browser fails to launch, use Step 3's smoke-box stop (same `UNRESOLVED — requires user
  decision/action: …` lines, never kill the listener) and, on a later run where the gate
  passes, delete that marker line before ticking the box.
- [x] `npm run typecheck && npm run lint` clean (the new `e2e/support/app.ts`, `known-defects.ts`,
  `tabs.spec.ts` and `app-support.spec.ts`, and any helper fixes, are in the
  `shared/tsconfig.e2e.json` program).
- [x] Record in the plan's `## Verification log` section: the final `KNOWN_DEFECTS` table and,
  for each of Pantry and Utilities, the projects it failed on. F45's *Assumed starting state*
  ("F44's suite marks the Pantry and Utilities overlap/overflow cases expected-fail, citing
  F45") and its end state (layout checks pass on every phone and kiosk project) then compare
  as follows; write the matching sentence for each tab, for the fold-back to reconcile:
  failed on at least one phone project → the starting state holds for that tab; failed only on
  `kiosk-chromium` → it holds for that tab on the kiosk project only (no phone defect for F45
  to fix); failed on no project → it does not hold for that tab (nothing marked expected-fail).
  These sentences count `layout` entries only. Under **Hand-off notes** below, list every F47
  entry and every `kind: 'load'` entry (tab, projects, `fixedBy`, `reason`).
- [x] Open three of the screenshots (one per project) with the Read tool and confirm they show
  the expected tab and are not blank or mid-load; note the paths in the `## Verification log`
  section.

### 6. Documentation - COMPLETE (2026-12-15)
Say how to run the suite and where captures land.

**To-do:**
- [x] `README.md`: add `## Visual checks (Playwright)` after `## Quality gates` (before
  `## Backend (SQLite)`): what it checks (layout gates, screenshots on iPhone-class WebKit,
  Android-class Chromium, 1920×1080 kiosk), `npm run e2e` (single file: `npm run e2e --
  e2e/tabs.spec.ts`; single project: `-- --project=iphone-webkit`), that it starts its own
  backend on a throwaway seeded `tmp/e2e/m4i-e2e.db` through `M4I_DB_PATH` and never opens
  `backend/M4I.db`, that ports 8000 and 5173 must be free, that captures land in
  `e2e-results/screenshots/<project>/<tab>.png` with videos and traces of failing tests in
  `e2e-results/` (`npx playwright show-trace <zip>`); that every `npm run e2e` run first clears
  `e2e-results/` (Playwright 1.61.1 empties each selected project's output folder, and all
  projects share this one), so a run narrowed to one file or project leaves only that run's
  captures: copy any screenshot you want to keep before the next run; that a trace of any run, passing or not,
  comes from `npm run e2e -- --trace on` (Playwright 1.61.1's `test` command has `--trace
  <mode>` but no video switch, so a video of a passing test needs `video: 'on'` set
  temporarily in `playwright.config.ts`); that full-page screenshots capture the page, not
  content scrolled inside inner panes (the app's `<main>` is `overflow-hidden`, so rows below a
  pane's fold are not in the shot); that entries in `e2e/support/known-defects.ts` cite the
  F-ID that fixes them (`kind: 'layout'` entries are expected-fail, `kind: 'load'` entries,
  for a tab that fails to load, are skipped as `fixme`), that browsers come from
  `~/.cache/ms-playwright` (`npx playwright install webkit chromium` if missing), and that it is
  run for UI changes, not as part of the quality gates (DD-2).
- [x] `README.md` *Stack and layout* table: the `shared/` row lists the new
  `tsconfig.e2e.json` beside `tsconfig.app.json` and `tsconfig.node.json` (type-checks
  `playwright.config.ts` and `e2e/` with Node types); add an `e2e/` row after the `shared/` row:
  "Playwright visual harness: tab specs, `support/` helpers (layout check, app navigation,
  known defects) and the throwaway-backend start script; config in the root
  `playwright.config.ts`, run with `npm run e2e`. See *Visual checks (Playwright)*."
- [x] `CLAUDE.md` Commands block: add `npm run e2e                # Playwright visual harness (UI
  changes): own backend on a throwaway DB, ports 8000/5173 must be free`. In *Frontend
  architecture*, add one bullet: "**Visual harness:** `playwright.config.ts` + `e2e/` (specs,
  `support/` helpers, type-checked by `shared/tsconfig.e2e.json`, excluded from Vitest);
  `expectCleanLayout` is the layout gate; known defects are listed in
  `e2e/support/known-defects.ts` with the fixing F-ID (layout defects expected-fail, tabs that
  fail to load skipped as `fixme`). New UI features add specs here."
- [x] Verify: `npm run lint` clean; every path the new text cites exists (`ls` each).

### 7. Verify All Tests Pass - COMPLETE (2026-12-15)

Run the full test suites to confirm nothing is broken:

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest` and confirm all integration tests pass (5 expected skips)
- [x] Run `npm run test` and confirm all UI/functional tests pass
- [x] Run `npm run typecheck && npm run lint` (clean), then `npm run e2e` (green, with only the
  `KNOWN_DEFECTS` cases reported as expected failures (`kind: 'layout'`) or skipped
  (`kind: 'load'`)) in one Bash call from the repo root,
  bracketed exactly as in Step 3's smoke box:
  ```bash
  stat -c 'M4I.db before: %s %Y' backend/M4I.db 2>/dev/null || echo 'M4I.db before: absent'; npm run e2e; rc=$?; stat -c 'M4I.db after: %s %Y' backend/M4I.db 2>/dev/null || echo 'M4I.db after: absent'; if test -s tmp/e2e/m4i-e2e.db; then echo 'e2e-db: present'; else echo 'e2e-db: missing'; fi; exit $rc
  ```
  Copy the three trailing lines into the `## Verification log` section; `M4I.db before` and
  `M4I.db after` must be identical and the last line must be `e2e-db: present`. If either fails,
  leave this box unticked, write directly under it
  `UNRESOLVED — requires user decision/action: Step 7 e2e run <changed backend/M4I.db (before/after lines)|did not create tmp/e2e/m4i-e2e.db>`,
  end your final report with that same line, and stop; on a later run where the check passes,
  delete that marker line before ticking the box. If the e2e run fails because port 8000 or
  5173 is already in use or a browser fails to launch, use Step 3's smoke-box stop instead
  (same `UNRESOLVED — requires user decision/action: …` lines, never kill the listener; delete
  the marker on a later passing run before ticking the box).
- [x] Check the Expected-end-state facts: `grep -n '"@playwright/test": "1.61.1"' package.json`;
  `grep -n '"e2e": "playwright test"' package.json`; `ls playwright.config.ts e2e/`;
  `for f in backend/database.py CLAUDE.md README.md backend/README.md backend/env.example; do grep -q M4I_DB_PATH "$f" || echo "missing in $f"; done`
  prints nothing (on today's tree it prints every file as missing); `grep -n "e2e-results"
  .gitignore`; `git status --porcelain` shows no `e2e-results/` or `tmp/e2e/` paths
- [x] Investigate and fix any failures before marking the plan finished

## Verification log
- Step 1 (2026-12-15): `tests/test_database_path.py` red (ImportError on `resolve_sqlite_path`), then green (4 passed). Full backend suite: 1037 passed, 5 skipped (the DailyNote deferrals). The step review added type hints to the new tests and a docs note that the `M4I_DB_PATH` value is a literal path (`~` is not expanded and `:memory:` is not special).
- Step 3 (2026-12-15): device descriptors confirmed in `node_modules/playwright-core/lib/server/deviceDescriptorsSource.json`: `iPhone 13` viewport 390×664 (screen 390×844, deviceScaleFactor 3), `defaultBrowserType: "webkit"`, `isMobile`/`hasTouch` true; `Pixel 7` viewport 412×839 (screen 412×915, deviceScaleFactor 2.625), `defaultBrowserType: "chromium"`, `isMobile`/`hasTouch` true. Smoke run (`e2e/smoke.spec.ts`, since deleted): 4 passed (setup + the smoke test on iphone-webkit, android-chromium, kiosk-chromium), exit 0; the backend log showed "No seed data present; creating initial data..." on the throwaway file. Bracket lines:
  - `M4I.db before: 114688 1797217668`
  - `M4I.db after: 114688 1797217668`
  - `e2e-db: present`
  `npm run typecheck` (with the new `shared/tsconfig.e2e.json` program: `playwright.config.ts`, `e2e/seed.setup.ts`) and `npm run lint` clean. The step review added one line to `start-backend.sh` before the `exec`: a clear error when `backend/.venv/bin/uvicorn` is missing; re-run after it (setup only): 1 passed, exit 0, `M4I.db` before/after identical (`114688 1797217668`), `e2e-db: present`.
- Step 4 (2026-12-15): `npm run e2e -- e2e/layout-check.spec.ts` red (module `./support/layout` missing), then green: 46 passed (setup + 15 fixtures × 3 projects). After the step review: 52 passed (two fixtures added beyond Step 4's list: a button behind a non-interactive overlay is not compared, and a `cursor:pointer` element's child is not counted separately; the descriptor now uses aria-label → text (a select's chosen option) → placeholder → title; rule 1's clip-ancestor walk includes `<body>`, as DD-6 says, while rule 4's stays below it). `npm run typecheck` and `npm run lint` clean.

- Step 5 (2026-12-15): first `npm run e2e` run: 62 passed, 5 failed, all five in `expectCleanLayout` (no load, API, page-error or alert failure; `openTab fails on an API error` passed on all three projects). Each failure was a real layout defect, confirmed on its screenshot (none a harness false positive, so `e2e/support/layout.ts` and DD-6 are unchanged; the dd-261215-022 clip-walk case did not show up). Five `kind: 'layout'` entries added; the next two runs were green and identical (67 passed each, the five entries reported as expected failures), so the suite is stable. Bracket lines (the same on all three runs):
  - `M4I.db before: 114688 1797217668`
  - `M4I.db after: 114688 1797217668`
  - `e2e-db: present`
  Final `KNOWN_DEFECTS`:

  | Tab | Projects | Kind | fixedBy | Reason (first issue) |
  |---|---|---|---|---|
  | Meals | iphone-webkit | layout | F47 | offscreen: div "Dinner" @(295,230 70x64) is outside the visible span 36..354 |
  | Pantry | iphone-webkit | layout | F45 | offscreen: button "Scan Item" @(309,149 100x117) is outside the visible span 12..378 |
  | Pantry | android-chromium | layout | F45 | offscreen: button "Scan Item" @(322,144 102x117) is outside the visible span 12..400 |
  | Utilities | iphone-webkit | layout | F45 | overlap: button @(96,444 56x37) overlaps div @(112,444 32x32) by 32x32 px |
  | Utilities | android-chromium | layout | F45 | overlap: button @(110,445 56x37) overlaps div @(117,444 32x32) by 32x32 px |

  Pantry failed on iphone-webkit and android-chromium (not kiosk-chromium): F45's assumed starting state holds for Pantry. Utilities failed on iphone-webkit and android-chromium (not kiosk-chromium): F45's assumed starting state holds for Utilities. Utilities also reports off-screen user-row Edit buttons (pushed left of the `overflow-y-auto` pane) behind the first issue. Groceries passed on every project; Meals failed on iphone-webkit only.
  `npm run typecheck` and `npm run lint` clean. Screenshots read: `e2e-results/screenshots/iphone-webkit/meals.png` (planner on Oct 5–11 with the seeded meals; the Dinner column header is cut at the right edge), `e2e-results/screenshots/iphone-webkit/utilities.png` (Users and Meal Kinds; user-row Edit buttons cut at the left, Meal Kind color swatches hidden behind the Edit buttons), `e2e-results/screenshots/android-chromium/pantry.png` (Pantry with the three seeded items; Scan Item cut at the right edge, Add Item off-screen), `e2e-results/screenshots/kiosk-chromium/groceries.png` (the generated list, ten rows); none blank or mid-load.
  Step review fixes (security/edge-case reviewer; the other two passed): `openTab` now settles the API in-flight set twice, before and after the two animation frames, so a mount-effect fetch sent just after the first poll is waited for before the error and alert checks, and the poll's failure lists the URLs still in flight; `e2e/app-support.spec.ts`'s regex now also requires the recorded `500 …/api/rooms/` entry; `e2e/support/known-defects.ts` throws at load on a `fixedBy` that is not `/^F\d+$/` or on a second entry for a (tab, project). Re-run twice after the fixes: 67 passed each (the same five expected failures), bracket lines unchanged (`M4I.db before`/`after: 114688 1797217668`, `e2e-db: present`); typecheck and lint clean.
- Step 6 (2026-12-15): README gains `## Visual checks (Playwright)` (between *Quality gates* and *Backend (SQLite)*), the `shared/` row names `tsconfig.e2e.json` and a new `e2e/` row; CLAUDE.md gains the `npm run e2e` command line and a *Visual harness* bullet. Written against the shipped files (device project names, the `setup` project, the fixed clock, the five `kind: 'layout'` entries, both harness self-test specs). `npm run lint` clean; every cited path exists (`ls`); `--project`, `--trace` and `show-trace` confirmed in `npx playwright --help`.

- Step 7 (2026-12-15): backend `.venv/bin/pytest`: 1037 passed, 5 skipped (the DailyNote deferrals), 0 failed. `npm run test`: 54 files, 809 tests passed. `npm run typecheck` and `npm run lint` clean. `npm run e2e`: exit 0, 67 passed (setup 1; iphone-webkit 22 = 19 passed + 3 expected failures (Meals, Pantry, Utilities); android-chromium 22 = 20 passed + 2 expected failures (Pantry, Utilities); kiosk-chromium 22 passed), no unexpected failures, the five expected failures being exactly the `KNOWN_DEFECTS` `kind: 'layout'` entries. Bracket lines:
  - `M4I.db before: 114688 1797217668`
  - `M4I.db after: 114688 1797217668`
  - `e2e-db: present`
  Expected-end-state checks: `"@playwright/test": "1.61.1"` (package.json:39), `"e2e": "playwright test"` (package.json:21), `playwright.config.ts` and `e2e/` present, the `M4I_DB_PATH` grep loop printed nothing (present in all five files), `.gitignore:14 /e2e-results/`, `git status --porcelain` shows no `e2e-results/` or `tmp/e2e/` paths. No failures to fix.

## Hand-off notes
- F47 expected-fail entries (filled in Step 5): Meals on `iphone-webkit`, `kind: 'layout'`, `fixedBy: 'F47'`, reason `offscreen: div "Dinner" @(295,230 70x64) is outside the visible span 36..354` (the planner's Dinner column header is cut at the right edge on the 390 px phone).
- `kind: 'load'` entries (filled in Step 5; tabs skipped as `fixme` because they fail to load,
  each with the F-ID the owner intook through `/new-feature`): none. Listed for the
  fold-back. (review pass-2 DD-2, asked, dd-261215-018)
- For F47: `e2e-results/` is cleared at the start of every `npm run e2e` run, so its audit
  record should name screenshot paths for re-generation, not rely on earlier captures still
  being there.
- For the fold-back: META-PLAN lines that say `SQL_ECHO` is the only environment variable,
  which Step 1's `M4I_DB_PATH` makes stale: the Baseline's **Deployment.** paragraph; F16's
  *Expected end state* bullet on `backend/database.py` reading the database path from one env
  var (F44 now delivers `M4I_DB_PATH`; F16's plan builds on it); F25's *Expected end state*
  bullet on the key's env var ("`CLAUDE.md`'s 'only variable is `SQL_ECHO`' line and the
  Baseline follow"); and F44's own *Assumed starting state* verify bullet.
- META-PLAN F44 *Open risks / decisions* (e): F42 (Cloudflare Access) must keep `npm run e2e`
  working without Cloudflare. The suite reaches the backend through Vite's `/api` proxy on
  `127.0.0.1:8000`, so F42's development setting must leave that path open.
- At fold-back, the Project facts `Port caveats` row (now `none`) should name ports 8000 and
  5173 for `npm run e2e` (both must be free; `reuseExistingServer: false`).
- META-PLAN F44 *Test-suite deltas* asks for "a test that the override never resolves to
  M4I.db in tests if the plan adds a guard". The `realpath -m` guard in
  `e2e/support/start-backend.sh` is untested on purpose: the database path is a constant under
  `tmp/e2e/`, so the guard only catches a symlinked `tmp/e2e`. The fold-back reconciles that
  delta as declined. (review pass-2 DD-6, assumed: dd-policy, dd-261215-014)
- For F45/F47 (observed in Step 5's screenshots, not a layout-check rule): Playwright's default `light` color scheme triggers `frontend/index.css`'s `@media (prefers-color-scheme: light) { button { background-color: #f9f9f9 } }`; that unlayered rule, like the base `button { padding: 0.6em 1.2em; ... }`, outranks Tailwind v4's layered utilities, so on a light-scheme device most buttons render near-white with their light text almost invisible and with the larger padding (a likely contributor to the Pantry and Utilities overflow).
- Layout helper clip walk follows the DOM tree, not the containing-block chain; Step 5 triage fixes it only on a real false positive (dd-261215-022).

## Status
finished: true
