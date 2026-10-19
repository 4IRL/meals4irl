> **STATUS: Merged `391d93c` (#19).** Frozen — historical record, do not edit.
> **Outcome:** F1: same-origin `/api` base with the Vite `apiProxy` (prefix stripped; endpoint literals must match backend trailing slashes) on dev and preview, plus opt-in `npm run dev:lan` with self-signed HTTPS for phone camera scanning. Closed ROADMAP Phase 2.5.

# Mobile Reachability (Roadmap Phase 2.5)

## Summary
Make the app reachable and camera-capable from a phone on the household LAN by fixing the dead Vite `/api` proxy so it forwards to the backend on `:8000` with the missing path rewrite, then switching the frontend to a same-origin `/api` base, and adding an opt-in `npm run dev:lan` mode that binds the dev server to the LAN and serves HTTPS (secure context for `getUserMedia`). Then retroactively verify Phase 1's shipped ScanModal flow on real phones (iOS Safari and Android Chrome), document the workflow in the root `README.md` (Phase 2.5's close-out in `plans/ROADMAP.md` is META-PLAN F1's fold-back after merge). Dev configuration only: the self-signed cert is accepted through each browser's interstitial (it cannot be trusted for a LAN IP — a trusted-CA cert via mkcert is Phase 4 scope), and the relative API base is the one piece that carries forward into Phase 4's one-origin deployment. The work lands on `feature/mobile`, branched from `main` after the docs PR (#14) merged.

## Research Findings
- **The hardcoded base lives in exactly one place**: the `API_BASE_URL` constant in `frontend/api/baseAPI.ts` (`const API_BASE_URL = 'http://localhost:8000'`, used by `request` and `requestText`). All eight API classes (`pantryAPI`, `productsAPI`, `recipesAPI`, `mealPlanAPI`, `ingredientsAPI`, `usersAPI`, `roomsAPI`, `recipeKindsAPI`) extend `BaseAPI` and pass leading-slash endpoint literals; none builds an absolute URL (`new URL`, `window.location`, `origin`, WebSocket, `<img src>` to the backend: zero hits). `BaseAPI` is exported and constructed with no arguments (`new BaseAPI()` in the `beforeEach` of `baseAPI.test.ts`'s `describe('BaseAPI error handling')`). The roadmap previously undercounted this as "ten URL expectations across two test files"; it was corrected during push-review to the verified count: the literal is asserted **19 times across four files** (`pantryAPI.test.ts` lines 30/39/48; `productsAPI.test.ts` 51/91/102/126/141/151/160/172; `roomsAPI.test.ts` 32/47/57/66/78/92; `ingredientsAPI.test.ts` 36/48). `baseAPI.test.ts` (`fetchMock`/`baseAPI` are `let` bindings inside `describe('BaseAPI error handling')`, and its `fetchResponse(status, body)` helper builds `{ ok, status, json }` only) never asserts the composed URL, so the base is pinned only indirectly today.
- **All 41 frontend endpoint literals match their backend route's trailing-slash form exactly** (collections `/x/` with the slash, singletons/create/update/delete without), so Starlette's default `redirect_slashes` never fires — a 307 through the proxy would carry a `Location` built from scheme + `Host` + the *un-prefixed* backend path, escaping `/api`. Backend routers are all prefix-less `APIRouter(tags=[...])`, so the proxy must rewrite `/api/x` → `/x`. `GET /healthz` (the `healthz` handler in `backend/routers/health.py`, always 200 JSON `{uptime, version, dependencies:{database}}`) is the proxy smoke check; percent-encoded segments must survive the rewrite untouched (Step 3's config test pins `AB%2F12%20%233` through `rewrite`; part A of the Step 5 human gate checks `no%20such%20%23barcode` against the real backend — a `%2F` barcode cannot be checked there, since uvicorn decodes `%2F` into a path separator even without the proxy).
- **`vite.config.ts` is also the Vitest config and is type-checked without Node types.** `defineConfig` comes from `vitest/config`; Vitest boots the real Vite server (command `serve`, mode `test`, middleware mode) and instantiates the whole `plugins` array, so an unconditional `basicSsl()` would run cert generation on every `npm run test`. `shared/tsconfig.node.json` type-checks the file under `lib: ES2023` with no `@types/node` (the `@/` alias comment in `vite.config.ts` forbids Node APIs on purpose), so gating on `process.env.VITEST` fails `npm run typecheck`. Gate on the function-form `({ command, mode })` instead (the `defineConfig(config: ViteUserConfigFnObject): ViteUserConfigFnObject` overload keeps the export a plain synchronous function, which is what Step 3's config test calls per mode). Vite 6.4.3's `resolvePreviewOptions` already falls back to `server.proxy` when `preview.proxy` is unset; the plan still sets `preview.proxy` explicitly so the intent is visible and the two stay visibly in sync. `@vitejs/plugin-basic-ssl` is not installed; latest is **2.3.0**, peer range `^6 || ^7 || ^8` on Vite (installed Vite 6.4.3, Vitest 4.1.11), no transitive dependencies. Its cert is a self-signed leaf (not a CA) scoped to `localhost`/`127.0.0.1` SANs — never trustable for a LAN IP; the interstitial bypass is the supported path (TTL and regeneration behavior are in Step 4's README section). The sandbox's `~/.npm/_cacache` is read-only, so an in-sandbox install needs an explicit `--cache` path (Step 3 has the fallback command). No `server.allowedHosts` is needed: Vite 6.4.3 auto-allows IPv4 `Host` headers and `localhost`, and skips the host check entirely when `server.https` is set; only a DNS name such as `<host>.local` would require it.
- **Backend needs no change.** The `CORSMiddleware` block in `backend/app.py` allows the four `localhost` origins only; with same-origin proxying the browser sends no cross-origin request, so the allowlist is moot for proxied traffic and stays as-is for direct `:8000` use (Swagger, curl); any absolute `VITE_API_BASE_URL` override re-enters CORS territory (a phone page at `https://<LAN-IP>:5173` sends an `Origin` the allowlist does not name), which the Step 2 README paragraph says. Uvicorn is documented as `cd backend && .venv/bin/uvicorn app:app --reload` (default bind `127.0.0.1:8000`) and must **stay loopback-only**: Vite's proxy is the only LAN ingress. No cookies, no `root_path`, no Host-inspecting middleware. Backend suite baseline: all pass, with only the 5 deferred DailyNote skips. With the proxy in place a stopped backend no longer shows as a browser "Failed to fetch"/CORS error: Vite logs `http proxy error: /healthz`, `http proxy error: /pantry_items/` etc. — the path AFTER the `/api` rewrite, because `rewrite` mutates `req.url` before `proxy.web()` and the error handler prints `res.req.url` — and answers `500` with an empty body, which `baseAPI.request` turns into `APIError('HTTP error! status: 500')` (Pantry renders `Error: HTTP error! status: 500`, Meal Planner a Retry banner) — documented in the README section and exercised by a desktop row of the Step 5 human gate (part A).
- **The camera code already names the failure being fixed.** `startCamera` in `frontend/hooks/useCamera.ts` sets `'Camera unavailable in this browser context (HTTPS or localhost required)'` when `navigator.mediaDevices?.getUserMedia` is missing, which is exactly what a phone sees over plain LAN HTTP (asserted by `useCamera.test.ts`'s "reports the HTTPS/localhost requirement when mediaDevices is unavailable" test; the `getUserMedia` call itself follows in `startCamera`). The `barcode-detector` ponyfill (`installPonyfill` in `frontend/lib/barcodeDetector.ts`, a lazy Vite chunk) fetches its zxing wasm from jsDelivr by default, so the phone also needs internet access, not just LAN reach (failure symptom and how to tell it apart from a proxy problem are detailed in Step 5's phone-check table). On detect, `_ScanModal.tsx`'s detection effect (`productsAPI.getProductByBarcode`) maps a 404 to "New Product"; a missing `/api` rewrite would instead surface the backend's router-level 404 and be misread as "unknown product" rather than a broken proxy — which is why the `/api/healthz` smoke check comes first.
- **Environment**: the dev box is WSL2 with `networkingMode=mirrored` (`/mnt/c/Users/rmila/.wslconfig`), so a server bound to all interfaces inside WSL shares the Windows host's LAN IP; inbound LAN traffic may still need a Hyper-V firewall rule for port 5173, and in mirrored mode the Windows Defender Firewall profile on the Wi-Fi adapter also filters inbound (a "Public" profile blocks unsolicited inbound regardless), so the Step 5 human gate (part C) and the README carry an ordered fallback (Hyper-V rule → Get-NetConnectionProfile / Set-NetConnectionProfile to Private → host New-NetFirewallRule → Test-NetConnection; these are Windows PowerShell cmdlets the user runs on the host, not sandbox tools). Claude Code's sandbox blocks listening on 5173/8000, so every LAN/HTTPS/phone check is collected in Step 5's single **human gate**, run by the user in a normal terminal after Step 7's automated verification, with expected results spelled out. No `.env*` files exist; root `.env.development`/`.env.lan`/`.env.test` would **not** be gitignored (`.gitignore` has `*.env` and `*.local` only) and the global rules bar Claude from reading dot-env files, so the `/api` default lives in code and no env file is introduced. `.claude/settings.json` is shadowed from agent reads (it appears as a `/dev/null` character device inside the sandbox, and `.claude` is gitignored) and is on the agent's write-deny list, so its sandbox block can be neither verified nor written from here: Step 0 carries a non-blocking note asking the user to confirm or create it outside the sandbox — no automated step depends on it (META-PLAN "Assumptions to revisit" item 1 tracks the same fact).
- **Branch state**: the docs branch that carried the README/roadmap rewrite and this plan merged as PR #14; `feature/mobile` was created from `main` at `a1df71a` by `/run-feature` Phase A step 2, so the plan starts on that branch (Step 0).

## Prerequisites
Host tools on PATH: git, npm/npx, node, curl, gh, grep, find, ls, awk, mv. Not on the host PATH, so `/run-plan` Phase 0 checks them with these commands from the repo root instead of `<tool> --version` (each exits 0): `backend/.venv/bin/uvicorn --version`, `backend/.venv/bin/pytest --version`, `npx --no-install tsc --version`, `npx --no-install vite --version`. Skip entirely: the shell builtins cd, unset and echo, and the Windows PowerShell cmdlets in Steps 4-5 (the user runs them on the Windows host).

## Steps

**Execution order is file order: 0, 1, 2, 3, 4, 6, 7, 5.** Step 5, the plan's one human gate, sits after Step 7 so that every automated step and check runs first, unattended; the step numbers are kept because META-PLAN and the review history cite them. `/next-step-taker` picks the first unticked box in the file, which follows this order (a `### 5a. Fix-forward` block, if Step 5's **Fix-forward** paragraph ever adds one, sits between Step 7 and Step 5 and runs before the gate). Each step commits inside its own last box, so `/next-step-taker`'s post-step review pipeline (`git diff --name-only`) sees only the plan ticks — by design: the code review is `/git-push`'s 8-agent review at `/run-feature` Phase A step 9, and Step 7 re-gates every suite. A grep gate that must print nothing carries `|| true`: its pass condition is empty output, not the exit code.

### 0. Prep
The Branch to-do was satisfied before the plan ran. The sandbox note below is for the user, is non-blocking, and has no box: no automated step depends on it, and it touches no source.

**To-do:**
- [x] **Branch** — N/A, satisfied before implementation: the docs branch merged as PR #14 and `/run-feature` Phase A step 2 created `feature/mobile` from `main` (`a1df71a`). Every commit in Steps 1-7 goes on `feature/mobile`.

**Sandbox block (user, non-blocking — the executor does nothing here):** open `.claude/settings.json` in an editor outside Claude (the file is shadowed from agent reads and on the agent's write-deny list, so this cannot be done from a session) and confirm or create the `sandbox` block per the global CLAUDE.md template:
  ```json
  {
    "sandbox": {
      "enabled": true,
      "network": {
        "allowedDomains": ["registry.npmjs.org", "github.com", "api.github.com", "pypi.org", "files.pythonhosted.org"]
      },
      "filesystem": {
        "allowWrite": ["/home/rmila/Code/meals4irl", "/tmp"]
      }
    }
  }
  ```
  Each host is there for a reason this project already relies on in-sandbox: `registry.npmjs.org` for `npm install`; `github.com` and `api.github.com` for `/run-feature`'s branch push and its `gh` PR calls; `pypi.org` and `files.pythonhosted.org` for the backend's `pip install -r requirements.txt`. (`allowedDomains` may already list more; keep them.) Optionally add `/home/rmila/.npm` to `allowWrite` so npm's default cache is writable in-sandbox; otherwise Step 3 falls back to `--cache "$TMPDIR/npmcache"`. Optionally record in Status whether the block existed or was created; the Step 5 gate does not check that row (META-PLAN "Assumptions to revisit" item 1 tracks the same fact; F1's fold-back retires it).

### 1. Fix the Vite `/api` proxy (dev and preview)
Replace the dead `'/api': 'http://localhost:3000'` shorthand with an object-form proxy to the backend on `127.0.0.1:8000` that strips the `/api` prefix, shared by `server` and `preview`. After this commit the app still calls `http://localhost:8000` directly (no request starts with `/api`), so the new proxy is inert but harmless; Step 2 switches the base. This step's desktop operator checks (the curl table) run at the Step 5 human gate, part A.

**To-do:**
- [x] In `vite.config.ts`, above `export default`, add a module-level constant (no Node APIs; `path` is typed inline so `npm run typecheck` (tsc -b) under `shared/tsconfig.node.json` stays clean):
  ```ts
  // Same-origin API access: the app calls `/api/...` (frontend/api/baseAPI.ts)
  // and the dev/preview server forwards it to the backend, which has no path
  // prefix (`/api/pantry_items/` -> `/pantry_items/`). `127.0.0.1` rather than
  // `localhost` because uvicorn binds IPv4 only and Node may resolve `localhost`
  // to `::1`. Deliberately no `changeOrigin`: the backend never inspects Host,
  // and forwarding the browser's Host keeps any Starlette 307 `Location` on
  // this host instead of `localhost:8000` (the redirect would still lose the
  // `/api` prefix and, under `dev:lan`, the `https` scheme — uvicorn sees plain
  // http — so endpoint literals must match the backend's slash form: no 307
  // may ever fire).
  const apiProxy = {
    '/api': {
      target: 'http://127.0.0.1:8000',
      rewrite: (path: string) => path.replace(/^\/api/, ''),
    },
  }
  ```
- [x] Replace `server.proxy` (lines 22-24) with `proxy: apiProxy` and add a sibling top-level `preview: { proxy: apiProxy }`. Vite's `resolvePreviewOptions` already falls back to `server.proxy` when `preview.proxy` is unset, so `npm run preview` (which exists in `package.json` scripts) would reach the backend either way; the explicit block makes the intent visible and keeps the two visibly in sync (and holds if Vite ever drops the fallback). Keep `base: '/'`, `plugins`, `resolve.alias` (and its comment), `server.port: 5173`, and `test` unchanged in this step.
- [x] Verify the config still type-checks and tests are untouched: `npm run typecheck`, `npm run lint`, `npm run test` (all pass, no test file changed; Vitest stubs `fetch`, so the proxy is inert there), `npm run build` (must succeed; `dist/` is gitignored). The running dev app is unaffected by this commit (it still calls `http://localhost:8000` directly); the "desktop app unchanged" check belongs to the Step 5 human gate (part A), once Step 2 sends requests through `/api`.
- [x] Commit via `/git-commit` on `feature/mobile` (confirmed with `git -C /home/rmila/Code/meals4irl branch --show-current`, which must print `feature/mobile`; `git status --short` must list only this step's files and edits under `plans/`; if it lists anything else, do not commit: leave this box unticked, write `UNRESOLVED — requires user decision/action: stray files <paths>` under it, and end the final report with that line (on a later run where the check passes, delete that line before committing and ticking); otherwise tell `/git-commit` to stage exactly the paths `git status --short` listed, as the specific files to stage, so it runs `git add <those paths>` and never its `git add .` default); this commit carries the proxy fix plus the pending `plans/META-PLAN.md` edit (F1's Status-ledger row set to `in-progress` — `/run-feature` Phase A step 3 has it ride in the first implementation commit) and any edits to this plan and its review record (`plans/mobile/tmp/` is gitignored and stays out).

### 2. Relative, env-overridable API base (TDD)
Replace the hardcoded absolute base with a same-origin `/api` default that a `VITE_API_BASE_URL` build-time variable can override, pin the composed URL in `baseAPI.test.ts` so the base is asserted in one place, and rewrite the root README paragraph that describes the defect in the same commit. Its desktop check runs at the Step 5 human gate, part A.

**To-do:**
- [x] **Red** — in `frontend/api/__tests__/baseAPI.test.ts` add a top-level `describe('resolveApiBase')` block importing `resolveApiBase` from `@/api/baseAPI` (the export does not exist until Green) with these eight cases: `resolveApiBase(undefined)` → `'/api'`; `resolveApiBase('')` → `'/api'`; `resolveApiBase('   ')` → `'/api'`; `resolveApiBase('http://localhost:8000')` → `'http://localhost:8000'`; `resolveApiBase('http://localhost:8000/')` → `'http://localhost:8000'` (trailing slash stripped because every endpoint starts with `/`); `resolveApiBase('http://localhost:8000//')` → `'http://localhost:8000'` (every trailing slash, not just one); `resolveApiBase('/api/')` → `'/api'` (the relative shape a reverse-proxy operator is most likely to type); `resolveApiBase('/')` → `''` (explicit "same origin, no prefix"). Run `npm run test -- frontend/api/__tests__/baseAPI.test.ts` and confirm every new case fails with `TypeError: resolveApiBase is not a function` (Vitest 4 does not enforce named-export existence at import time, so the missing export surfaces only when it is called; `npm run typecheck` would also flag the missing export until Green).
- [x] **Red** — in the same file rename the outer `describe('BaseAPI error handling')` (line 21) to `describe('BaseAPI')` so its name still fits, and nest a new `describe('URL composition')` inside it (after the `requestText error handling` block, before the outer closing `});` at line 176) so it reuses the existing `fetchMock`/`baseAPI` bindings and the `vi.stubGlobal('fetch', …)`/`vi.unstubAllGlobals()` hooks at lines 21-36 unchanged. The `beforeEach` gives `fetchMock` no resolved value, so each case must stub one first:
  ```ts
  describe('URL composition', () => {
      it('prefixes request() endpoints with the /api base', async () => {
          fetchMock.mockResolvedValue(fetchResponse(200, []));
          await baseAPI.request('/rooms/');
          expect(fetchMock).toHaveBeenCalledWith(
              '/api/rooms/',
              expect.objectContaining({ headers: expect.objectContaining({ 'Content-Type': 'application/json' }) }),
          );
      });

      it('prefixes requestText() endpoints with the /api base', async () => {
          fetchMock.mockResolvedValue({ ...fetchResponse(200, {}), text: async () => '# Title' } as Response);
          const result = await baseAPI.requestText('/recipe/1/canonical');
          expect(fetchMock).toHaveBeenCalledWith('/api/recipe/1/canonical', expect.any(Object));
          expect(result).toBe('# Title');
      });
  });
  ```
  Confirm both fail (they currently see `http://localhost:8000/...`).
- [x] **Red** — still inside `describe('BaseAPI')`, add a nested `describe('VITE_API_BASE_URL override')` with one wiring test that proves the module reads the env key (a typo in the key name would pass every pure-function case). `API_BASE_URL` is evaluated once per module instance, so the test stubs the env, resets the module registry and re-imports; the fresh module's `fetch` still hits the `vi.stubGlobal` stub. Destructure under a different name so the file's static `BaseAPI` import is not shadowed:
  ```ts
  describe('VITE_API_BASE_URL override', () => {
      afterEach(() => {
          vi.unstubAllEnvs();
      });

      it('uses the env value as the base at module load', async () => {
          vi.stubEnv('VITE_API_BASE_URL', 'http://example.test/');
          vi.resetModules();
          const { BaseAPI: FreshBaseAPI } = await import('@/api/baseAPI');
          fetchMock.mockResolvedValue(fetchResponse(200, []));
          await new FreshBaseAPI().request('/rooms/');
          expect(fetchMock).toHaveBeenCalledWith('http://example.test/rooms/', expect.any(Object));
      });
  });
  ```
  Confirm it fails (the module ignores the env today and calls `http://localhost:8000/rooms/`).
- [x] **Green** — edit `frontend/api/baseAPI.ts`: replace line 1 with an exported pure function plus the module constant:
  ```ts
  // Same-origin by default: the app calls `/api/...` and the Vite dev/preview
  // server (later, Phase 4's reverse proxy) forwards it to the backend, which
  // has no path prefix. `VITE_API_BASE_URL` overrides it at build time for
  // direct-to-backend use under plain `npm run dev` only (e.g.
  // `VITE_API_BASE_URL=http://localhost:8000 npm run dev`); under `dev:lan` it
  // defeats the purpose: a phone's `localhost` is the phone itself, and a
  // non-localhost `http://` backend URL would be blocked as mixed content on an
  // `https://` page. A trailing slash is stripped because every endpoint literal
  // starts with `/`; `VITE_API_BASE_URL=/` therefore means "same origin, no prefix".
  export function resolveApiBase(raw: string | undefined): string {
      const trimmed = raw?.trim() ?? '';
      if (trimmed === '') return '/api';
      return trimmed.replace(/\/+$/, '');
  }

  const API_BASE_URL = resolveApiBase(import.meta.env.VITE_API_BASE_URL);
  ```
  (the `dev:lan` mode this comment mentions is added by Step 3; the mention lands one commit early, intentionally.)
  Leave `request`/`requestText` (lines 36 and 71, `const url = \`${API_BASE_URL}${endpoint}\``) unchanged.
- [x] **Green** — type the new variable in `frontend/vite-env.d.ts` (currently the single line `/// <reference types="vite/client" />`) by appending an interface augmentation so it is `string | undefined` rather than `any` under `strict`:
  ```ts
  interface ImportMetaEnv {
      readonly VITE_API_BASE_URL?: string;
  }
  ```
  (`vite/client` already declares `interface ImportMeta { readonly env: ImportMetaEnv }`; interface merging adds the key.) Run `npm run test -- frontend/api/__tests__/baseAPI.test.ts` — the new tests pass; the four sibling files now fail on the 19 stale literals.
- [x] **Green** — rewrite the 19 assertions from `'http://localhost:8000/…'` to `'/api/…'` keeping the remainder of each string byte-for-byte (encodings like `AB%2F12%20%233`, `?barcode=0+36`, `cm%C2%B3` are deliberate): `frontend/api/__tests__/pantryAPI.test.ts` lines 30, 39, 48; `productsAPI.test.ts` lines 51, 91, 102, 126, 141, 151, 160, 172; `roomsAPI.test.ts` lines 32, 47, 57, 66, 78, 92; `ingredientsAPI.test.ts` lines 36, 48. Afterwards `grep -rnE "'http://localhost:8000/[a-z]" frontend/ || true` must print nothing (the only remaining `localhost:8000` references under `frontend/` are the explanatory comment in `baseAPI.ts` and the three absolute `resolveApiBase` cases in `baseAPI.test.ts`; confirm with `grep -rn "localhost:8000" frontend/` that nothing else matches).
- [x] **Refactor/verify** — run `npm run test` (all pass, including the new `resolveApiBase`, `URL composition` and `VITE_API_BASE_URL override` blocks), `npm run typecheck`, `npm run lint`; all clean. The `/api/rooms/` and `/api/recipe/1/canonical` composition assertions are what prove `import.meta.env.VITE_API_BASE_URL` is unset under Vitest so the tests exercise the `/api` default (no `.env.test` exists and none may be added — see Research Findings). If either fails with a different prefix, the cause is the shell, not a file: Vite's `loadEnv` also copies `VITE_`-prefixed keys from `process.env` into `import.meta.env`, so run `echo "${VITE_API_BASE_URL:-unset}"` in the shell running the tests (expect `unset`) and `unset VITE_API_BASE_URL` before re-running.
- [x] In the root `README.md` (not `backend/README.md`) under `## Running locally`, replace the line-37 paragraph ("The frontend calls the backend directly at the hardcoded `http://localhost:8000` … Fixing this is roadmap Phase 2.5.") with this single paragraph (the `### Mobile dev (LAN + HTTPS)` section that follows it is written in Step 4):
  ```markdown
  The frontend calls the backend same-origin at `/api/...` (`frontend/api/baseAPI.ts`), which the Vite dev/preview proxy in `vite.config.ts` forwards to `:8000` with the `/api` prefix stripped. `VITE_API_BASE_URL` overrides the base at build time (e.g. `VITE_API_BASE_URL=http://localhost:8000 npm run dev` to bypass the proxy) — for plain `npm run dev` only: under `npm run dev:lan` a phone's `localhost` is the phone itself, and a non-localhost `http://` backend URL is mixed content on an `https://` page. Any absolute override also re-enables CORS (the backend allowlist in `backend/app.py` names only `localhost` origins).
  ```
  (the `npm run dev:lan` mention lands one commit before Step 3 adds the script — intentional, same as Step 3's config comment citing Step 4's README section)
  Verify: `grep -n "Fixing this is roadmap Phase 2.5\|hardcoded .http://localhost:8000" README.md || true` prints nothing.
- [x] Commit via `/git-commit` on `feature/mobile` (confirmed with `git -C /home/rmila/Code/meals4irl branch --show-current`, which must print `feature/mobile`; `git status --short` must list only this step's files and edits under `plans/`; if it lists anything else, do not commit: leave this box unticked, write `UNRESOLVED — requires user decision/action: stray files <paths>` under it, and end the final report with that line (on a later run where the check passes, delete that line before committing and ticking); otherwise tell `/git-commit` to stage exactly the paths `git status --short` listed, as the specific files to stage, so it runs `git add <those paths>` and never its `git add .` default).

### 3. Opt-in LAN + dev-HTTPS mode (`npm run dev:lan`)
Add `@vitejs/plugin-basic-ssl` behind a dedicated Vite mode so phones get a secure context, while `npm run dev` and `npm run test` stay exactly as they are, and pin the proxy/gating config and the `dev:lan` script with a unit test. Its desktop HTTPS, LAN/HTTPS preview and LAN-reachability checks run at the Step 5 human gate (parts A and C).

**To-do:**
- [x] Install the plugin: `npm install --save-dev @vitejs/plugin-basic-ssl@2.3.0` (latest stable at plan time; Vite peer range `^6.0.0 || ^7.0.0 || ^8.0.0` matches the installed 6.4.3; the package declares no dependencies, so nothing transitive needs pinning). Confirm `package.json` shows `"@vitejs/plugin-basic-ssl": "^2.3.0"` — caret like the neighbouring `@vitejs/plugin-react` and Vite entries (build tooling), not the exact pins used for the Vitest/testing-library tooling — and `package-lock.json` updated. If the in-sandbox install fails on `EROFS … ~/.npm/_cacache` (the block from Step 0 does not cover `~/.npm`), run it as `npm install --save-dev --cache "$TMPDIR/npmcache" @vitejs/plugin-basic-ssl@2.3.0`. If it fails with `403 Forbidden` and a sandbox violation naming `registry.npmjs.org:443` (the effective sandbox lacks that host, whatever Step 0's template lists), re-run it as `npm install --save-dev --cache "$TMPDIR/npmcache" @vitejs/plugin-basic-ssl@2.3.0` with `registry.npmjs.org` in that one Bash call's `allowed_domains` (both failures occur in-sandbox, 403 first; the Bash tool honours `allowed_domains` only in auto mode, so outside auto mode this retry also gets the 403). If that still fails, stop before any other Step 3 box: leave this box unticked, write `UNRESOLVED — requires user action: run npm install --save-dev @vitejs/plugin-basic-ssl@2.3.0 from the repo root in a normal terminal (in-sandbox install blocked: <error>), then resume with /run-plan mobile-reachability` under it, and end the final report with that same line. On a later run, if `npm ls @vitejs/plugin-basic-ssl` shows `@vitejs/plugin-basic-ssl@2.3.0` and `package.json` lists `"^2.3.0"`, skip the install, delete that line, and tick this box.
- [x] Add the script to `package.json` `scripts`: `"dev:lan": "vite --mode lan"` (next to `"dev": "vite"`).
- [x] Convert `vite.config.ts` to the function form and gate the LAN behaviour on the mode. Final shape (keep the existing alias comment verbatim; keep `apiProxy` from Step 1):
  ```ts
  import { defineConfig } from 'vitest/config'
  import react from '@vitejs/plugin-react'
  import tailwindcss from "@tailwindcss/vite";
  import basicSsl from '@vitejs/plugin-basic-ssl'

  const apiProxy = { /* Step 1 */ }

  // https://vite.dev/config/
  export default defineConfig(({ command, mode }) => {
    // `npm run dev:lan` (= `vite --mode lan`) binds every interface and serves
    // HTTPS with a self-signed cert so phones on the household LAN get a secure
    // context for getUserMedia (root README "Mobile dev (LAN + HTTPS)"). Gated on
    // mode so `npm run dev` stays plain http://localhost:5173 and Vitest
    // (command 'serve', mode 'test') never instantiates the SSL plugin. Do not
    // gate on `process.env`: this file is type-checked without @types/node.
    const lan = command === 'serve' && mode === 'lan'
    return {
      base: '/',
      plugins: [react(), tailwindcss(), ...(lan ? [basicSsl()] : [])],
      resolve: {
        /* existing alias comment from lines 11-15, verbatim */
        alias: { '@': '/frontend' },
      },
      server: {
        port: 5173,
        ...(lan ? { host: true } : {}),
        proxy: apiProxy,
      },
      preview: { proxy: apiProxy },
      test: {
        environment: 'jsdom',
        globals: true,
        setupFiles: './frontend/test-setup.ts',
      },
    }
  })
  ```
  Do **not** create a root `.env.lan` (Vite would load it for this mode and it is not gitignored). (The root README section the comment cites is written in Step 4; the comment intentionally lands one commit early.)
- [x] Add `frontend/__tests__/viteConfig.test.ts` (a new top-level `__tests__` — every other `__tests__` directory sits beside the module it tests, but the module under test here, `vite.config.ts`, lives at the repo root, and `frontend/` is the only tree `npm run typecheck` (tsc -b) type-checks tests under, per `shared/tsconfig.app.json`'s `include: ['../frontend']`; that same include is what picks up this file, so `vite.config.ts` ends up type-checked in both tsconfig projects, fine under `noEmit`; ESLint already lints `**/*.ts`). It evaluates the exported config function per mode — the only sandbox-runnable regression check for the proxy target/rewrite, the SSL gate and the `dev:lan` script string — and writes nothing, because constructing `basicSsl()` only builds the plugin object (cert generation lives in its `configResolved` hook):
  ```ts
  // @vitest-environment node
  import { describe, expect, it } from 'vitest';
  import type { ConfigEnv, PluginOption, ProxyOptions } from 'vite';
  import config from '../../vite.config';
  import pkg from '../../package.json';

  // vite.config.ts exports the function form, so each command/mode pair can be
  // resolved without booting a server. `ConfigEnv`'s `isSsrBuild`/`isPreview`
  // are optional, so no cast is needed. Modes: 'development' = `npm run dev`,
  // 'test' = Vitest, 'lan' = `npm run dev:lan`, 'production' = `npm run build`.
  function resolve(mode: string, command: ConfigEnv['command'] = 'serve') {
      if (typeof config !== 'function') throw new Error('vite.config.ts must export the function form');
      const env: ConfigEnv = { command, mode };
      return config(env);
  }

  function apiProxyEntry(mode: string): ProxyOptions {
      const entry = resolve(mode).server?.proxy?.['/api'];
      if (!entry || typeof entry === 'string') throw new Error('server.proxy["/api"] must be the object form');
      return entry;
  }

  // `plugins` is typed PluginOption[] (nested arrays and thenables allowed), so
  // walk it recursively and narrow before reading `name`.
  function pluginNames(mode: string, command: ConfigEnv['command'] = 'serve'): string[] {
      const names: string[] = [];
      const walk = (option: PluginOption): void => {
          if (Array.isArray(option)) {
              option.forEach(walk);
          } else if (option && typeof option === 'object' && 'name' in option) {
              names.push(String(option.name));
          }
      };
      (resolve(mode, command).plugins ?? []).forEach(walk);
      return names;
  }

  describe('vite.config.ts', () => {
      it('proxies /api to the backend on 127.0.0.1:8000', () => {
          expect(apiProxyEntry('test').target).toBe('http://127.0.0.1:8000');
      });

      it('strips the /api prefix and keeps the collection slash', () => {
          expect(apiProxyEntry('test').rewrite?.('/api/rooms/')).toBe('/rooms/');
      });

      it('does not set changeOrigin', () => {
          expect(apiProxyEntry('test').changeOrigin).toBeUndefined();
      });

      it('leaves percent-encoded segments untouched', () => {
          expect(apiProxyEntry('test').rewrite?.('/api/product/by_barcode/AB%2F12%20%233'))
              .toBe('/product/by_barcode/AB%2F12%20%233');
      });

      it('sets the same proxy object on preview', () => {
          const cfg = resolve('test');
          expect(cfg.preview?.proxy).toBe(cfg.server?.proxy);
      });

      it('binds every interface only in lan mode', () => {
          expect(resolve('lan').server?.host).toBe(true);
          expect(resolve('development').server?.host).toBeUndefined();
          expect(resolve('test').server?.host).toBeUndefined();
      });

      it('instantiates basic-ssl only for `vite --mode lan`', () => {
          expect(pluginNames('lan')).toContain('vite:basic-ssl');
          expect(pluginNames('development')).not.toContain('vite:basic-ssl');
          expect(pluginNames('test')).not.toContain('vite:basic-ssl');
      });

      it('never instantiates basic-ssl or binds the LAN for a build, even in lan mode', () => {
          expect(pluginNames('lan', 'build')).not.toContain('vite:basic-ssl');
          expect(pluginNames('production', 'build')).not.toContain('vite:basic-ssl');
          expect(resolve('lan', 'build').server?.host).toBeUndefined();
      });

      it('wires dev:lan to vite --mode lan', () => {
          expect(pkg.scripts['dev:lan']).toBe('vite --mode lan');
      });
  });
  ```
  Run `npm run test -- frontend/__tests__/viteConfig.test.ts` — every `vite.config.ts` case passes, including `it('wires dev:lan to vite --mode lan')` (the `does not set changeOrigin` case pins its absence, which a later `changeOrigin: true` would now fail). (`vite:basic-ssl` is the plugin's `name` in 2.3.0's `dist/index.mjs`; `import type { ConfigEnv, PluginOption, ProxyOptions } from 'vite'` type-checks under `shared/tsconfig.app.json` — all three types are exported by the Vite package, a direct devDependency; note `vitest/config` re-exports `ConfigEnv` but not `PluginOption` or `ProxyOptions`, so it is not a substitute.) The `dev:lan` script string is pinned by the `it('wires dev:lan to vite --mode lan')` case: `package.json` imports as JSON because `moduleResolution: bundler` in `shared/tsconfig.app.json` implies `resolveJsonModule`, and the case type-checks only once the `dev:lan` script to-do above has landed (before that, `pkg.scripts['dev:lan']` is error TS7053).
- [x] Verify nothing else moved: `npm run test` (all pass, including `frontend/__tests__/viteConfig.test.ts`; then `find node_modules/.vite -name basic-ssl 2>/dev/null || true` must print nothing — the plugin writes `basic-ssl/_cert.pem` from its `configResolved` hook, which Vitest would trigger if the gate were wrong, and Vitest 4 runs plugins under its own `cacheDir`, `node_modules/.vite/vitest/<hash>/`, so an ungated plugin's cert would land there rather than at the top level; `find` searches both), `npm run typecheck`, `npm run lint`, `npm run build`.
- [x] Commit via `/git-commit` on `feature/mobile` (confirmed with `git -C /home/rmila/Code/meals4irl branch --show-current`, which must print `feature/mobile`; `git status --short` must list only this step's files and edits under `plans/`; if it lists anything else, do not commit: leave this box unticked, write `UNRESOLVED — requires user decision/action: stray files <paths>` under it, and end the final report with that line (on a later run where the check passes, delete that line before committing and ticking); otherwise tell `/git-commit` to stage exactly the paths `git status --short` listed, as the specific files to stage, so it runs `git add <those paths>` and never its `git add .` default).

### 4. Root README: "Mobile dev (LAN + HTTPS)" section
Document the new workflow (the defect paragraph was already replaced in Step 2), and bring the project `CLAUDE.md`'s API-layer note and Commands block up to date.

**To-do:**
- [x] In the root `README.md` (not `backend/README.md`), immediately after the paragraph Step 2 wrote (before `## Quality gates`, currently line 39; the new `###` sits under `## Running locally`, matching the `### Backups` sub-heading convention), insert this block verbatim:
  ````markdown
  ### Mobile dev (LAN + HTTPS)

  Phones block `getUserMedia` (the camera) outside a secure context, and the only plain-HTTP exception is `localhost` on the device itself — so scanning from a phone needs the dev server on HTTPS. `npm run dev:lan` (Vite's `--mode lan`) binds every interface and serves a self-signed cert via `@vitejs/plugin-basic-ssl`; `npm run dev` is unchanged. Run `dev:lan` only on the household network — it exposes the dev server and, via the proxy, the whole unauthenticated API to every device on it.

  ```sh
  cd backend && .venv/bin/uvicorn app:app --reload   # terminal 1, as usual (stays on 127.0.0.1:8000)
  npm run dev:lan                                     # terminal 2; note the "Network: https://<LAN-IP>:5173/" line
  curl -sk https://localhost:5173/api/healthz         # quick check: healthz JSON through the proxy
  ```

  On the phone (same Wi-Fi) open `https://<LAN-IP>:5173` and get past the self-signed interstitial once — iOS Safari: "Show Details" → "visit this website"; Android Chrome: "Advanced" → "Proceed to <LAN-IP> (unsafe)". The bypass is the supported path on both platforms: the plugin's cert names only `localhost`/`127.0.0.1` and is not a CA, so it cannot be installed or trusted for a LAN IP; a trusted-CA cert (mkcert) is roadmap Phase 4. The cert lives at `node_modules/.vite/basic-ssl/_cert.pem` (key + cert), is valid for 30 days and is regenerated on the next `dev:lan` start after expiry — expect the interstitial to come back monthly; delete the file to regenerate early. The barcode ponyfill (iOS Safari has no native `BarcodeDetector`) fetches its zxing wasm from jsDelivr, so the phone also needs internet access, not just the LAN.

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

  > **`npm run build` output assumes an `/api` reverse proxy in front of it** (roadmap Phase 4). `npm run build && npm run preview` (preview serves `dist/`, so build first) also proxies `/api` — the same `apiProxy` is set on `preview.proxy`. LAN/HTTPS preview is also supported: `npm run preview -- --mode lan` binds every interface and serves HTTPS the same way `dev:lan` does.
  ````
- [x] Re-check the `## Stack and layout` table rows for `frontend/` (still accurate) and `shared/`; re-check the root `README.md`'s "Frontend (serves on `http://localhost:5173`)" line is still accurate; leave `backend/README.md`'s uvicorn `# http://localhost:8000` line as is (still true).
- [x] Verify (from the repo root, against the root `README.md`): `grep -n "^### Mobile dev (LAN + HTTPS)\|^## Quality gates" README.md` returns exactly two lines, the new heading before `## Quality gates` with only the section body between them; `grep -n "^> \*\*Only Vite is exposed to the LAN\|^> \*\*Phone cannot connect?\|^> \*\*Revert:\|^> \*\*.HTTP error\|^> \*\*.npm run build. output assumes" README.md` prints one line for each of the block's callout openers (Only Vite is exposed…, Phone cannot connect?, Revert:, the HTTP-error-500 callout, the npm-run-build callout), every one numbered between the `### Mobile dev (LAN + HTTPS)` heading and `## Quality gates`; re-check `grep -n "Fixing this is roadmap Phase 2.5\|hardcoded .http://localhost:8000\|install as a profile\|Certificate Trust Settings" README.md || true` prints nothing.
- [x] Update the project `CLAUDE.md` (always loaded, so later sessions must not be told the pre-fix state). In its **Frontend architecture** section, **API layer** bullet, replace the sentences from "The base URL is hardcoded to" through "(META-PLAN `F1`)." with:
  ```markdown
  The base is same-origin `/api` (`resolveApiBase` in `frontend/api/baseAPI.ts`); `VITE_API_BASE_URL` overrides it at build time, for plain `npm run dev` only. The `apiProxy` in `vite.config.ts` (set on both `server.proxy` and `preview.proxy`) forwards `/api` to `127.0.0.1:8000` with the prefix stripped, so endpoint literals must match the backend's trailing-slash form exactly (a Starlette 307 would escape `/api`). Backend CORS stays localhost-only on purpose: proxied traffic is same-origin. `npm run dev:lan` adds a LAN bind and self-signed HTTPS (`@vitejs/plugin-basic-ssl`) for phone camera scanning; see the root README's "Mobile dev (LAN + HTTPS)".
  ```
  In its Commands block, add this line directly after the `npm run dev` line:
  ```markdown
  npm run dev:lan            # LAN bind + self-signed HTTPS on :5173, for phones
  ```
  In the same section's **Structure** bullet, replace its last sentence, "Tests live in sibling `__tests__/` folders.", with:
  ```markdown
  Tests live in sibling `__tests__/` folders, except `frontend/__tests__/viteConfig.test.ts`, which tests the root `vite.config.ts` from inside `frontend/` because only `frontend/` is type-checked with tests (`shared/tsconfig.app.json`).
  ```
  Verify from the repo root: `grep -n "hardcoded to .http://localhost:8000\|:3000" CLAUDE.md || true` prints nothing, `grep -n "npm run dev:lan\|resolveApiBase" CLAUDE.md` prints the new Commands line and the API layer bullet, and `grep -n "viteConfig.test.ts" CLAUDE.md` prints the Structure bullet.
- [x] Commit via `/git-commit` on `feature/mobile` (confirmed with `git -C /home/rmila/Code/meals4irl branch --show-current`, which must print `feature/mobile`; `git status --short` must list only this step's files and edits under `plans/`; if it lists anything else, do not commit: leave this box unticked, write `UNRESOLVED — requires user decision/action: stray files <paths>` under it, and end the final report with that line (on a later run where the check passes, delete that line before committing and ticking); otherwise tell `/git-commit` to stage exactly the paths `git status --short` listed, as the specific files to stage, so it runs `git add <those paths>` and never its `git add .` default).

### 6. Roadmap update
> **Superseded 2026-10-09.** The roadmap was migrated to `plans/ROADMAP.md` + `plans/META-PLAN.md`, so the old line-numbered roadmap edits no longer apply. This feature is META-PLAN `F1`; Phase 2.5 is closed by F1's fold-back after the PR merges (META-PLAN F1 Open risk (c)). Step numbering is kept so every "Step 7" reference stays valid.

**To-do:**
- [x] **N/A — superseded** (META-PLAN F1 Open risk (c)): this plan makes no edit to `plans/ROADMAP.md`; Phase 2.5 closes in F1's fold-back. Step 5's device results and caveats stay in this plan's Status section; a fix-forward goes in a `### 5a. Fix-forward` block (Step 5's **Fix-forward** paragraph).

### 7. Verify All Tests Pass

Run the full test suites to confirm nothing is broken:

**To-do:**
- [x] Run `cd backend && .venv/bin/pytest -q -rs` and confirm no failures and that the only skips are the 5 deferred DailyNote contracts (the `-rs` summary names only `tests/test_deferred_features.py`); this plan changes no backend file, CORS block or DB code — from the repo root, `git diff --stat main...HEAD -- backend/` must print nothing
- [x] Run `npm run test`, `npm run typecheck`, `npm run lint`, and `npm run build` from the repo root and confirm all are green (every test passes, including Step 2's `resolveApiBase`, `URL composition` and `VITE_API_BASE_URL override` blocks in `baseAPI.test.ts` and Step 3's `frontend/__tests__/viteConfig.test.ts`)
- [x] Confirm no stale literals survive in code or user-facing docs (scoped to those paths on purpose — historical review records under `plans/*/reviews/` and this plan's own text intentionally keep the old literals): `grep -rnE "'http://localhost:8000/[a-z]" frontend/ vite.config.ts || true` prints nothing (this `[a-z]` form is the check for META-PLAN F1's "no composed `'http://localhost:8000/` URL literal" end-state fact; a bare `'http://localhost:8000/` grep also matches the two trailing-slash `resolveApiBase` inputs in `baseAPI.test.ts`, which are resolver inputs, not composed URLs), `grep -rn "localhost:8000" frontend/ vite.config.ts` lists only the `baseAPI.ts` comment, the three absolute `resolveApiBase` test cases in `baseAPI.test.ts`, and the `apiProxy` comment in `vite.config.ts`, and `grep -rn "localhost:3000" vite.config.ts frontend/ README.md backend/README.md package.json || true` prints nothing
- [x] **Mark the superseded review verdicts** (META-PLAN Deferred follow-up "Mark superseded review verdicts"): in `plans/mobile/reviews/mobile-reachability-review.md`, put `> Superseded by later passes; see the latest review section.` and a blank line directly under the `### Verdict` heading of the `## Review — 2026-09-04`, `## Review — 2026-09-05 (Pass 2)` and `## Review — 2026-09-05 (Pass 3 — hard cap)` sections (the 2026-10-10 review cycle supersedes all three), and nowhere else — the later `## Review — 2026-10-10` sections keep their verdicts unmarked. Those verdict blocks are textually identical to later ones, so use this section-scoped edit from the repo root instead of a find-and-replace (skip it if the check below already prints all three headings):
  ```sh
  awk -v m='> Superseded by later passes; see the latest review section.' '/^## Review/{sec=$0} {print} /^### Verdict$/ && (sec == "## Review — 2026-09-04" || sec == "## Review — 2026-09-05 (Pass 2)" || sec == "## Review — 2026-09-05 (Pass 3 — hard cap)") {print m; print ""}' plans/mobile/reviews/mobile-reachability-review.md > "$TMPDIR/review.md" && mv "$TMPDIR/review.md" plans/mobile/reviews/mobile-reachability-review.md
  ```
  Check:
  ```sh
  awk '/^## Review/{sec=$0} /^> Superseded by later passes/{print (prev ~ /^### Verdict$/ ? sec : "stray: line " NR)} {prev=$0}' plans/mobile/reviews/mobile-reachability-review.md
  ```
  It must print exactly `## Review — 2026-09-04`, `## Review — 2026-09-05 (Pass 2)` and `## Review — 2026-09-05 (Pass 3 — hard cap)`, with no `stray:` line. With this done, META-PLAN's "Mark superseded review verdicts" follow-up can be deleted at F1's fold-back.
- [x] Investigate and fix any failures, then commit via `/git-commit` on `feature/mobile` (confirmed with `git -C /home/rmila/Code/meals4irl branch --show-current`, which must print `feature/mobile`; `git status --short` must list only this step's files and edits under `plans/`; if it lists anything else, do not commit: leave this box unticked, write `UNRESOLVED — requires user decision/action: stray files <paths>` under it, and end the final report with that line (on a later run where the check passes, delete that line before committing and ticking); otherwise tell `/git-commit` to stage exactly the paths `git status --short` listed, as the specific files to stage, so it runs `git add <those paths>` and never its `git add .` default). Step 7 does not set `finished`; the Step 5 human gate, which runs next, does.

Publishing is not part of this plan: once Step 5 sets `finished: true`, the end-state verification, `/git-push` and the META-PLAN ledger row's `in-review` + PR link are `/run-feature` Phase A steps 8–10, after step 7's `/git-commit` picks up the Finish box's own tick (see Step 5's intro).

### 5. Human gate — desktop operator checks and real-phone verification (runs last, after Step 7)
Every check the sandbox cannot run sits here, behind one stop: the sandbox cannot listen on 5173/8000, open a browser, use a phone or change the Windows firewall. The user runs parts A–D below in a normal terminal outside the sandbox, on `feature/mobile` with Steps 1–4 and 7 committed, and fills this plan's Status section. The executor runs none of parts A–D; it runs only the two boxes at the end of this step. On the first pass the **Human gate** box stops `/run-plan` with an `UNRESOLVED` line. The `/run-feature` session that invoked `/run-plan` ends there too: do not run Phase A steps 7–10 yet (step 8's end-state fact, passing per-device results and `finished: true` in Status, cannot hold until the user fills Status). **To resume** once Status is filled, run `/run-plan mobile-reachability` (this continues the same implementation pass that the human gate stopped; it is not a second run in the sense of META-PLAN's "`/run-plan` exactly once" rule or `/run-feature` Phase A step 6, which forbid nesting and running it on META-PLAN), then finish `/run-feature` Phase A steps 7–10 (commit, the `Verification` fact, publish, ledger row). Do not resume with `/run-feature F1`: with no PR yet it resolves to Phase A, whose Branch Guard requires the working tree clean and on `main` and stops on `feature/mobile`.

**A. Desktop checks (the operator rows of Steps 1–3).**
- **Proxy, plain `npm run dev` (Step 1), two terminals**: start `cd backend && .venv/bin/uvicorn app:app --reload` and `npm run dev`, then:

  | Check | Command | Expected |
  |---|---|---|
  | Proxy reaches backend | `curl -s http://localhost:5173/api/healthz` | JSON `{"uptime":…,"version":"0.1.0","dependencies":{"database":"ok"}}`, **not** HTML |
  | Prefix is stripped, collection slash preserved | `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5173/api/rooms/` | `200` (`404` means the `/api` rewrite is missing; `307` means the slash form is wrong — the redirect's `Location` would be un-prefixed and land on Vite's SPA fallback) |
  | Encoded segment reaches the handler | `curl -s -w '\n%{http_code}\n' 'http://localhost:5173/api/product/by_barcode/no%20such%20%23barcode'` | `404` whose body is exactly `{"detail":"Product not found."}` (the handler-level 404 from `read_product_by_barcode` in `products.py`), **and** the uvicorn terminal logs `"GET /product/by_barcode/no%20such%20%23barcode HTTP/1.1" 404` — the log line is what proves the space and `#` reached the handler intact, since the handler returns the same body for any unknown barcode: a log path ending at `no%20such%20` means `%23` was decoded and the rest dropped as a fragment; a router-level `{"detail":"Not Found"}` means the segment was mangled (or the rewrite is missing); Vite HTML means the proxy was bypassed |
  | Preview proxy | `npm run build && npm run preview` (backend still running), then `curl -s http://localhost:4173/api/healthz` | the same healthz JSON (proves `npm run preview` reaches the backend through `preview.proxy`); Ctrl-C the preview server afterwards |
  | Backend down through the proxy | stop uvicorn (Ctrl-C in terminal 1), then `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5173/api/healthz` | `500`, and the Vite terminal logs `http proxy error: /healthz` (the rewritten, un-prefixed path — Vite mutates `req.url` before proxying, so the log never shows `/api/`; that is expected, not a sign the rewrite failed. This is the signature the README's backend-down callout describes); restart uvicorn afterwards |

- **Desktop app unchanged (Step 2)**: with the backend and `npm run dev` running, open `http://localhost:5173`, load Pantry, Meal Planner, Rooms — every panel loads data; DevTools Network shows requests to `/api/...` with 200s and no CORS errors.
- **Desktop HTTPS (Step 3)**: with the backend running, run `npm run dev:lan`. Expected: Vite prints both `Local: https://localhost:5173/` and a `Network: https://<LAN-IP>:5173/` line (the LAN IP is the Windows host's address because WSL is in mirrored networking mode). Then `curl -sk https://localhost:5173/api/healthz` returns the healthz JSON, and `ls node_modules/.vite/` now shows `basic-ssl/` containing `_cert.pem` (the first `dev:lan` run generates it; it never appears from `npm run test`). Open `https://localhost:5173` in the desktop browser, accept the self-signed interstitial once, confirm the app loads and API calls succeed. Separately confirm `npm run dev` (no mode) still serves plain `http://localhost:5173`.
- **LAN/HTTPS preview (Step 3)**: `npm run build && npm run preview -- --mode lan` prints a `Network: https://<LAN-IP>:4173/` line (the same LAN-bind + HTTPS gate applies to Vite's preview server, not just its dev server), and `curl -sk https://localhost:4173/api/healthz` returns the healthz JSON.

**B. Real phones — Phase 1's ScanModal on both iOS Safari and Android Chrome over the household LAN, not localhost.**
- Preconditions: backend running (`cd backend && .venv/bin/uvicorn app:app --reload`), `npm run dev:lan` running, phone on the household Wi-Fi **with internet access** (the zxing wasm comes from jsDelivr), a real product barcode that exists in `M4I.db`, and two real product barcodes that do not exist in `M4I.db`, one per phone — each is a legitimate data entry: row 7 submits the create form and writes a `Product` + `PantryItem` into the live `M4I.db` (plus a catalog `Ingredient` when the ingredient name and qualifiers match no existing ingredient — row 7 says how to reuse one), so both must be genuine products the household actually wants tracked, with their real container size and unit at hand — do not use a throwaway barcode on either phone (after the first phone's row 7 runs, that barcode becomes a known product, so the second phone needs its own distinct unknown barcode to exercise rows 6-7). Also pick, per phone, one pantry item whose stored quantity is genuinely wrong (count it on the shelf first); on the second phone use a different genuinely wrong item, or the row-7 product if its true count differs from what was entered. Rows 7 and 9 are the plan's live-data writes: both are real household corrections, with no cleanup step. They are ordinary app data entered through the API, not a backend or database change in META-PLAN F1's end-state sense (no schema, migration or seed change; `M4I.db` is gitignored and Step 7's `git diff --stat main...HEAD -- backend/` stays empty), so `/run-feature` Phase A step 8 treats Standing invariants 1–9 as untouched. If a **Fix-forward** cycle runs (below), its re-runs of rows 6-7 and 9 need fresh genuine data of the same kind: a new genuinely unknown real product per re-run of rows 6-7, and another genuinely wrong stock count per re-run of row 9.
- Run this matrix on **each** phone:

  | # | Action | Expected |
  |---|---|---|
  | 1 | Open `https://<LAN-IP>:5173/api/healthz` in the phone browser, accept the interstitial | healthz JSON renders (proves LAN reach + proxy before touching the UI) |
  | 2 | Open `https://<LAN-IP>:5173` | app shell loads; Pantry table and Meal Planner populate — no `Error: …` paragraph replacing the Pantry panel (`_Pantry.tsx`'s `Error: {error}` early return has no Retry control), and no `Couldn't load recipes` / `Couldn't load this week's meal plans` banners with a Retry button on the Meal Planner |
  | 3 | Pantry → Scan Item | ScanModal opens; the message "Camera unavailable in this browser context (HTTPS or localhost required)" must **not** appear; the OS camera permission prompt appears |
  | 4 | Grant permission | live rear-camera preview; no "Barcode scanning is not supported in this browser." panel (iOS Safari uses the zxing ponyfill; this panel means the ponyfill JS chunk itself failed to load from Vite over the LAN — a proxy/LAN problem, not jsDelivr: the wasm is not fetched until scanning) |
  | 5 | Scan the known barcode | camera stops; title "In Pantry"; instance list shows the item(s) (`GET /api/product/by_barcode/...` then `GET /api/pantry_items/?product_id=<id>&include_unlisted=true` — `_ScanModal.tsx`'s detection effect always passes `include_unlisted`); if the preview runs but the known barcode never detects on iOS Safari, the zxing wasm fetch from `https://fastly.jsdelivr.net` failed — the ponyfill swallows the failure at construction and every `detect()` then rejects with `NotSupportedError: Barcode detection service unavailable.` (caught and re-polled by `useScanLoop`, invisible on the phone), so check the phone's internet access before blaming the proxy |
  | 6 | "Scan another", scan the unknown barcode | title "New Product"; create form opens (404 → null path; row 1 already proved the rewrite, so this 404 is the handler's `Product not found.`, not a missing-rewrite router 404) |
  | 7 | Live write into `M4I.db` (real household product only, no cleanup): fill the create form with the product's real values — **Product Name**; **Container Size** and **Container Unit** (they default to `1` / `ea`: set the pack's true size and unit, which ROADMAP Phase 3 rounds grocery purchases up to); the **Ingredient Link** — prefer an existing ingredient: pick its **Ingredient Name** suggestion and type its qualifiers (the suggestion's label; _unverified: whether each phone browser displays a datalist option's label_) into **Ingredient Qualifiers** exactly, in the same order, because a name + qualifiers pair that matches no existing ingredient creates a new catalog `Ingredient`, a further live write; then **Quantity** and **Room** — and tap **Save**. The form refuses to submit without a name ("Product name is required."), a container size above 0 ("Container size must be greater than 0.") or an ingredient name ("An ingredient link is required (pick or create one)."). If the modal shows "Product saved, but the pantry entry failed — use "Add another" to retry.", tap **Add another** to finish the pantry entry, then record row 7 as `fail` with that message in the Caveats row. Record what was created in the **Row 7 product created** Status row | title "Saved"; new product + pantry item appear in the Pantry table; no error text |
  | 8 | Revoke camera for this site — iOS Safari: tap the `aA` (page menu) button in the address bar → Website Settings → Camera → Deny; Android Chrome: tap the site-info icon left of the address → Permissions → Camera → Block. Re-open the ScanModal (Pantry → Scan Item). Afterwards set it back to Allow (or Ask) the same way. _(Menu labels unverified on the user's exact OS versions; follow the nearest equivalent.)_ | "Camera access denied" shown, Start Camera button present |
  | 9 | Live write into `M4I.db` (a real correction, no cleanup): in the Pantry table, tap the pencil **Edit item** button at the left of the genuinely wrong item's row (precondition above); in the "Edit <item>" modal set **Quantity** to the item's true count, change nothing else, tap **Save Changes**. Never enter `0` unless 0 is the true count: a qty-0 row drops out of the default Pantry view (only **Show Out of Stock** reveals it) and is the archive candidate under META-PLAN Standing invariant 5. Record the item name and before → after quantity in Status | modal closes with no red error text; the row shows the new quantity (`PUT /api/pantry_item/<id>` through the proxy) |

- If HMR is flaky on the phone (wss to a self-signed cert), note it; it is not a blocker. If iOS Safari refuses the camera even with the interstitial accepted, there is no in-plan remedy (the plugin's cert cannot be trusted for a LAN IP — see Research Findings; mkcert is Phase 4): record it in the Status Caveats row with the exact Safari message; rows 3-4 then do not read pass, so the gate stays closed until the user decides how to proceed (see **Fix-forward** below: this case has no in-repo cause).

**C. LAN reachability from Windows/WSL — only if row 1 cannot connect on a phone.** Work through the WSL2/Hyper-V fallback in Step 4's README "Phone cannot connect?" callout — in order: the Hyper-V firewall rule, then (only if needed) the network-profile/host-firewall fallback, then Test-NetConnection — and stop as soon as it succeeds. Record which of the three were needed in Status, and revert whichever were applied via that callout's Revert commands once no longer needed. The backend's `:8000` must **not** be opened; it stays loopback-only behind the proxy — this is about a single ingress (one port to open), not access control: everything the API can do is reachable through the proxy from any device on the network. If Test-NetConnection succeeds but the phone still cannot connect, the cause is on the phone/network side — see the callout's closing paragraph. If row 1 connected on both phones, write `N/A — Step 5 row 1 connected on both phones` in the three LAN-fallback rows of the Step 3 Status table.

**D. Desktop confirm.** `http://localhost:5173` (plain `npm run dev`) is unaffected.

**Recording.** Fill every Status cell from **Step 1 — proxy** through the end of **Step 5 — real phones**: the date lines, the device/OS/browser headers and every result; write **none** in the HMR and Caveats rows when there is nothing to note, and `—` only where a cell may not apply (a **Row 7 product created** or **Row 9 item corrected** cell whose write did not happen on that phone). Write each desktop check result in the Step 1–3 tables (and the phone table's Desktop row) as `pass` or `fail` only, optionally followed by the observed value (e.g. `fail — 404`) — never `—`, `skipped` or a bare value: every one of those checks applies, and a check that could not be run is `fail — not run`; the three LAN-fallback rows take the Y/N/N/A values their labels give. The gate treats any Step 1–3 desktop result (LAN-fallback rows aside) that does not start with `pass`, and a phone-table Desktop result starting with `fail`, as a failure. Rows 1–9 must read **pass** in both the iOS Safari and the Android Chrome column; a failure there, or a desktop `fail`, is noted in the Caveats row and keeps the gate closed.

**Fix-forward (when a row fails).** If a failed row has an in-repo cause (a code or config bug this plan's files can fix), the user — or a session they open — inserts an unticked `### 5a. Fix-forward` block directly above the `### 5. Human gate` heading, so its boxes are the last unticked boxes before the **Human gate** box in file order. It holds `- [ ]` to-dos for the fix, each code change with its own commit box in the standard form (the branch check, the `git status --short` stray-file stop and the explicit-paths `/git-commit` wording of Steps 1–4 and 7), and one box re-running Step 7's suite commands (`cd backend && .venv/bin/pytest -q -rs`; `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build` from the repo root), placed before the block's last commit box. On the next `/run-plan mobile-reachability`, `/next-step-taker`'s first-unticked-box selection runs 5a, then reaches the **Human gate** box, which stops again because the failed cells still say so. The user then re-runs, on the final code: desktop part A in full and phone rows 1–5 and 8 on both phones (all read-only), refilling those cells even where they passed before; and rows 6–7 and 9 only where they failed, each with fresh genuine data (a new genuinely unknown real product for rows 6–7; another genuinely wrong stock count for row 9 — see Part B's preconditions), adding each new write to the **Row 7 product created** or **Row 9 item corrected** record row beside the earlier one (the earlier write is live data too). Then the user resumes once more; the gate passes and **Finish** runs. A failure with no in-repo cause (such as the iOS camera refusal above) gets no 5a block: the gate stays closed until the user decides how to proceed (re-plan this feature, or a new F-ID via `/new-feature`).

**To-do:**
- [x] **Human gate** — the executor runs none of parts A–D; from the repo root it checks only that the user has filled Status:
  ```sh
  awk '/^\*\*Step 1 — proxy/{s=1} /^\*\*Step 5 — real phones/{p=1} s && /____/ {print "unfilled: " $0} s && /^\|/ {n = split($0, c, "|"); for (i = 2; i < n; i++) {v = c[i]; gsub(/^[ *]+|[ *]+$/, "", v); if (v == "") {print "unfilled: " $0; break}}} s && (!p || /^\| Desktop/) && tolower($0) ~ /\| *\** *fail/ {print "failed: " $0} s && !p && /^\| / && !/^\| Check \|/ && !/^\| (Hyper-V firewall rule needed\?|Host fallback also needed\?|Which of the above were applied)/ {n = split($0, c, "|"); v = c[n-1]; gsub(/^[ *]+|[ *]+$/, "", v); if (v != "" && tolower(substr(v, 1, 4)) != "pass") print "not pass: " $0} p && /^\| [1-9] / {seen[substr($0, 3, 1)] = 1; n = split($0, c, "|"); for (i = 3; i <= 4; i++) {v = c[i]; gsub(/^[ *]+|[ *]+$/, "", v); if (tolower(substr(v, 1, 4)) != "pass") print "not pass: " $0}} END {if (!s) print "missing: **Step 1 — proxy** heading"; if (!p) print "missing: **Step 5 — real phones** heading"; for (r = 1; r <= 9; r++) if (!(r in seen)) print "missing: phone row " r}' plans/mobile/mobile-reachability.md
  ```
  It prints one line per unfilled cell (a `____` placeholder, or an empty cell in any column of any Status table, from **Step 1 — proxy** onward), per desktop result starting with **fail** (bold or not; the phone table's Desktop row included), per filled Step 1–3 desktop result that does not start with **pass** (all rows except the three LAN-fallback rows: Hyper-V firewall rule needed?, Host fallback also needed?, Which of the above were applied), per phone row 1–9 whose iOS Safari or Android Chrome cell does not start with **pass** (surrounding `**` ignored), and per missing anchor heading (**Step 1 — proxy**, **Step 5 — real phones**) or missing phone row 1–9 (`missing:` lines, so a re-typed heading or a deleted row cannot pass vacuously). If it prints anything or exits non-zero: leave this box unticked, write `UNRESOLVED — requires user action: run Step 5 parts A–D outside the sandbox and fill the Status rows from Step 1 — proxy through Step 5 — real phones (rows 1–9 pass on both phones; a failed row with an in-repo cause gets a 5a block per Step 5's Fix-forward paragraph), then resume with /run-plan mobile-reachability (see Step 5's intro)` directly under this box (if that line is already there, leave it as is), end the final report with that same line, and do not run the **Finish** box. If it prints nothing: delete that `UNRESOLVED` line if present, then tick this box.
- [x] **Finish** (only once **Human gate** is ticked) — every check first, then the flag: `git -C /home/rmila/Code/meals4irl branch --show-current` must print `feature/mobile`, and `git status --short` must list only edits under `plans/` (the filled Status section and this plan's ticks); if it lists anything else, leave this box unticked, write `UNRESOLVED — requires user decision/action: stray files <paths>` under it, end the final report with that line, and do not set the flag (on a later run, delete that line before ticking). Only then set `finished: true` in Status and commit via `/git-commit` on `feature/mobile`, telling `/git-commit` to stage exactly the paths `git status --short` listed, as the specific files to stage, so it runs `git add <those paths>` and never its `git add .` default; the commit carries the per-device results and the flag. Then end the final report with: `Next (by hand, not /run-feature F1, and not /git-push alone): /run-feature Phase A steps 7–10 — /git-commit the remaining plan ticks, run the META-PLAN Verification fact and check F1's Expected end state, /git-push, then set the F1 ledger row to in-review with the PR link.`

## Out of scope (future plans)

- **Deferral, not removal**: tracked, not dropped — each item below is carried by `plans/ROADMAP.md`'s Phase 4 ("Household deployment + dual-interface experience").
- **Trusted-CA/mkcert LAN cert**: this plan's HTTPS is `@vitejs/plugin-basic-ssl`'s self-signed, interstitial-bypass leaf (`localhost`/`127.0.0.1` SANs only, not installable as a trust profile) — a real trusted-CA cert for the LAN hostname is Phase 4 scope.
- **PWA manifest/service worker**: installability and offline app-shell caching — Phase 4.
- **Reverse proxy / production deployment**: `docker/Dockerfile`, compose, and the one-origin reverse proxy that later takes over the same role this plan's Vite dev proxy plays — Phase 4.
- **Household VPN**: remote (off-LAN) mobile reachability — Phase 4.
- **Kiosk mode**: the wall-mounted touchscreen experience and any handheld-scanner integration — Phase 4.

## Status
finished: true

### Operator results

Filled by the user at the Step 5 human gate; its **Human gate** box checks every row from **Step 1 — proxy** onward.

**Step 0 — prep** (optional; the gate does not check it) — date: ____

| Check | Result |
|---|---|
| Docs PR #14 merged; `feature/mobile` created from `main` (`a1df71a`) | done (pre-plan) |
| `.claude/settings.json` sandbox block: existed / created (circle one); `~/.npm` added to `allowWrite`? (Y/N) | |

**Step 1 — proxy (desktop, `npm run dev`)** — date: 2026-10-12

| Check | Result |
|---|---|
| Proxy reaches backend: `/api/healthz` returns healthz JSON | pass — healthz JSON, `database: ok` (curl by Claude 2026-10-12 against the running `dev:lan` proxy, same `apiProxy` as `npm run dev`) |
| Prefix stripped, slash preserved: `/api/rooms/` → `200` | pass — 200 `[]` (curl by Claude 2026-10-12 against the running `dev:lan` proxy, same `apiProxy` as `npm run dev`) |
| Encoded segment reaches the handler: `/api/product/by_barcode/no%20such%20%23barcode` → `404` body `{"detail":"Product not found."}` and uvicorn logs `"GET /product/by_barcode/no%20such%20%23barcode HTTP/1.1" 404` | pass |
| Preview proxy: `npm run build && npm run preview` → `http://localhost:4173/api/healthz` returns healthz JSON | pass |
| Backend down through the proxy: `/api/healthz` → `500`, Vite logs `http proxy error` | pass |

**Step 2 — same-origin base (desktop, `npm run dev`)** — date: 2026-10-12

| Check | Result |
|---|---|
| Desktop app unchanged: Pantry, Meal Planner, Rooms load via `/api/...` (200s, no CORS errors) | pass |

**Step 3 — `npm run dev:lan` (desktop)** — date: 2026-10-12

| Check | Result |
|---|---|
| `Local: https://localhost:5173/` and `Network: https://<LAN-IP>:5173/` printed (LAN IP: 192.168.1.191) | pass |
| `curl -sk https://localhost:5173/api/healthz` returns healthz JSON | pass — healthz JSON (Claude, 2026-10-12) |
| `ls node_modules/.vite/` shows `basic-ssl/_cert.pem` after `dev:lan` (its absence after `npm run test` is checked automatically by Step 3's verify box; do not re-run it here, since `dev:lan` has created it by now) | pass — `_cert.pem` present (Claude, 2026-10-12) |
| App loads over https after accepting the interstitial; API calls succeed | pass |
| `npm run dev` (no mode) still serves plain `http://localhost:5173` | pass |
| `npm run build && npm run preview -- --mode lan` prints `Network: https://<LAN-IP>:4173/`; `curl -sk https://localhost:4173/api/healthz` returns healthz JSON | pass |
| Hyper-V firewall rule needed? (`Y` + date applied / `N` / `N/A — Step 5 row 1 connected on both phones`) | Y + 2026-10-12 |
| Host fallback also needed? Profile was Public → set Private via Set-NetConnectionProfile (Y + InterfaceAlias / N); host New-NetFirewallRule added (Y/N); Test-NetConnection <LAN-IP> -Port 5173 → TcpTestSucceeded : True (or `N/A — Step 5 row 1 connected on both phones`) | N/A — Step 5 row 1 connected on both phones |
| Which of the above were applied (Hyper-V rule / profile change / host rule) — reverted afterwards via the Revert: commands? (Y/N each, "left in place" (Hyper-V rule: open on any network whenever dev:lan runs; profile change / host rule: household Wi-Fi only), or `N/A — Step 5 row 1 connected on both phones`) | Hyper-V rule; Y, reverted after |

**Step 5 — real phones** (one column per device; fill in device model, OS version and browser version in the header; rows 1–9 must read **pass** in both columns)

| Row | iOS Safari (device: 15 Pro / iOS 26.6.1 / Safari 26.6.1) | Android Chrome (device: Pixel 9a / Android 17 / Chrome 155.0.8059.39) |
|---|---|---|
| 1 healthz over LAN | pass | pass |
| 2 app shell + Pantry / Meal Planner panels | pass | pass |
| 3 ScanModal opens, OS permission prompt | pass | pass |
| 4 live preview, no unsupported panel | pass | pass |
| 5 known barcode → In Pantry | pass | pass |
| 6 unknown barcode → New Product | pass | pass |
| 7 create form saves | pass | pass |
| Row 7 product created (name, container size + unit, ingredient: existing / new) | butter, 32 tbsp, new ingredient | butter, 32 tbsp, new ingredient |
| 8 denied → "Camera access denied" | pass | pass |
| 9 qty correction via PUT | pass | pass |
| Row 9 item corrected (item name: stored qty → true count) | butter: 2 → 1 | butter: 2 → 1 |
| HMR over wss (note only, not a blocker) | N | pass |
| Desktop `http://localhost:5173` (plain `npm run dev`) unaffected | pass | pass |
| Caveats (each failed row, its cause, and whether a `### 5a. Fix-forward` block was added; e.g. iOS camera refusal after the interstitial bypass) | N/A | N/A |
