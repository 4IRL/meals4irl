# Mobile Reachability (Roadmap Phase 2.5)

## Summary
Make the app reachable and camera-capable from a phone on the household LAN by fixing the dead Vite `/api` proxy so it forwards to the backend on `:8000` with the missing path rewrite, then switching the frontend to a same-origin `/api` base, and adding an opt-in `npm run dev:lan` mode that binds the dev server to the LAN and serves HTTPS (secure context for `getUserMedia`). Then retroactively verify Phase 1's shipped ScanModal flow on real phones (iOS Safari and Android Chrome), document the workflow in the root `README.md`, and close out the three Phase 1 items the roadmap parked here. Dev configuration only: the self-signed cert is accepted through each browser's interstitial (it cannot be trusted for a LAN IP — a trusted-CA cert via mkcert is Phase 4 scope), and the relative API base is the one piece that carries forward into Phase 4's one-origin deployment. The work lands on a new `feature/mobile` branch after the current docs branch is pushed as its own PR (Step 0).

## Research Findings
- **The hardcoded base lives in exactly one place**: `frontend/api/baseAPI.ts:1` (`const API_BASE_URL = 'http://localhost:8000'`, used at lines 36 and 71 by `request` and `requestText`). All eight API classes (`pantryAPI`, `productsAPI`, `recipesAPI`, `mealPlanAPI`, `ingredientsAPI`, `usersAPI`, `roomsAPI`, `recipeKindsAPI`) extend `BaseAPI` and pass leading-slash endpoint literals; none builds an absolute URL (`new URL`, `window.location`, `origin`, WebSocket, `<img src>` to the backend: zero hits). `BaseAPI` is exported and constructed with no arguments (`new BaseAPI()` in `baseAPI.test.ts:26`). The roadmap's "ten URL expectations across two test files" undercounts: the literal is asserted **19 times across four files** (`pantryAPI.test.ts` lines 30/39/48; `productsAPI.test.ts` 51/91/102/126/141/151/160/172; `roomsAPI.test.ts` 32/47/57/66/78/92; `ingredientsAPI.test.ts` 36/48). `baseAPI.test.ts` (11 tests; `fetchMock`/`baseAPI` are `let` bindings inside `describe('BaseAPI error handling')` at lines 21-36, and its `fetchResponse(status, body)` helper builds `{ ok, status, json }` only) never asserts the composed URL, so the base is pinned only indirectly today.
- **All 41 frontend endpoint literals match their backend route's trailing-slash form exactly** (collections `/x/` with the slash, singletons/create/update/delete without), so Starlette's default `redirect_slashes` never fires. That matters because a 307 through the proxy would carry a `Location` built from scheme + `Host` + the *un-prefixed* backend path, escaping `/api`. Backend routers are all prefix-less `APIRouter(tags=[...])`, so the proxy must rewrite `/api/x` → `/x`. `GET /healthz` (`backend/routers/health.py:26`, always 200 JSON `{uptime, version, dependencies:{database}}`) is the proxy smoke check. Percent-encoded segments (`/product/by_barcode/AB%2F12%20%233`, `to_unit=cm%C2%B3`) survive an un-decoding regex rewrite (Vite passes the raw `req.url` to `rewrite`); note that uvicorn then decodes `%2F` to `/`, so a barcode containing `%2F` falls through to Starlette's router-level `{"detail":"Not Found"}` 404 while one without it reaches the handler's `{"detail":"Product not found."}` (`backend/routers/products.py:48-53`) — only the latter proves the segment reached routing intact.
- **`vite.config.ts` is also the Vitest config and is type-checked without Node types.** `defineConfig` comes from `vitest/config`; Vitest boots the real Vite server (command `serve`, mode `test`, middleware mode) and instantiates the whole `plugins` array, so an unconditional `basicSsl()` would run cert generation on every `npm run test`. `shared/tsconfig.node.json` type-checks the file under `lib: ES2023` with no `@types/node` (the alias comment at lines 11-15 forbids Node APIs on purpose), so gating on `process.env.VITEST` fails `npm run typecheck`. Gate on the function-form `({ command, mode })` instead (the `defineConfig(config: UserConfigFnObject): UserConfigFnObject` overload keeps the export a plain synchronous function, which is what Step 3's config test calls per mode). Vite 6.4.3's `resolvePreviewOptions` already falls back to `server.proxy` when `preview.proxy` is unset (`proxy: preview?.proxy ?? server.proxy`, likewise `host`/`https`/`cors`/`headers`/`allowedHosts`); the plan still sets `preview.proxy` explicitly so the intent is visible and the two stay visibly in sync. `@vitejs/plugin-basic-ssl` is not installed; latest is **2.3.0**, peer `vite ^6 || ^7 || ^8` (installed Vite 6.4.3, Vitest 3.2.6), **no transitive dependencies**, needs no Node APIs; its plugin object is named `vite:basic-ssl` and cert generation lives in its `configResolved` hook, so merely constructing `basicSsl()` writes nothing. The cert it writes to `node_modules/.vite/basic-ssl/_cert.pem` (plugin default `<cacheDir>/basic-ssl/_cert.pem`; the file holds the PRIVATE KEY followed by the CERTIFICATE) carries only DNS `localhost`/`[::1]` and IP `127.0.0.1`/`fe80::1` SANs, is a self-signed leaf rather than a CA, and has a 30-day `ttlDays` (regenerated on the first `dev:lan` start after expiry) — so it can never be trusted for `https://<LAN-IP>:5173` on a phone; the interstitial bypass is the supported path on both platforms and a trusted-CA cert (mkcert) is Phase 4 scope. The registry is reachable from the sandbox, but `npm view`/`npm install` work there only when pointed at a writable cache (`--cache "$TMPDIR/npmcache"`) — the default `~/.npm/_cacache` is read-only (EROFS) inside the sandbox (verified during research and review); Step 0 has the user confirm/create the per-project sandbox block, and Step 3 keeps the `--cache` variant as the fallback. No `server.allowedHosts` is needed: Vite 6.4.3 auto-allows IPv4 `Host` headers and `localhost`, and skips the host check entirely when `server.https` is set (`isHostAllowedWithoutCache` / `hostCheckMiddleware` in `dep-Dm0c1Wj2.js`); only a DNS name such as `<host>.local` would require it.
- **Backend needs no change.** CORS at `backend/app.py:307-317` allows the four `localhost` origins only; with same-origin proxying the browser sends no cross-origin request, so the allowlist is moot for proxied traffic and stays as-is for direct `:8000` use (Swagger, curl); any absolute `VITE_API_BASE_URL` override re-enters CORS territory (a phone page at `https://<LAN-IP>:5173` sends an `Origin` the allowlist does not name), which the Step 2 README paragraph says. Uvicorn is documented as `uvicorn app:app --reload` (default bind `127.0.0.1:8000`) and must **stay loopback-only**: Vite's proxy is the only LAN ingress. No cookies, no `root_path`, no Host-inspecting middleware. Backend suite baseline: 311 passed / 5 skipped. With the proxy in place a stopped backend no longer shows as a browser "Failed to fetch"/CORS error: Vite logs `http proxy error: /healthz`, `http proxy error: /pantry_items/` etc. — the path AFTER the `/api` rewrite, because `rewrite` mutates `req.url` before `proxy.web()` and the error handler prints `res.req.url` — and answers `500` with an empty body, which `baseAPI.request` turns into `APIError('HTTP error! status: 500')` (Pantry renders `Error: HTTP error! status: 500`, Meal Planner a Retry banner) — documented in the README section and exercised by a Step 1 operator row.
- **The camera code already names the failure being fixed.** `frontend/hooks/useCamera.ts:71-74` sets `'Camera unavailable in this browser context (HTTPS or localhost required)'` when `navigator.mediaDevices?.getUserMedia` is missing, which is exactly what a phone sees over plain LAN HTTP (asserted at `useCamera.test.ts:102-114`). `getUserMedia` is at `useCamera.ts:85-87` (rear camera, 1280×720 ideal); the `barcode-detector` ponyfill (`frontend/lib/barcodeDetector.ts:41`) is a lazy chunk served by Vite, but its zxing wasm binary is fetched by default from `https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.1/…` (zxing-wasm's `locateFile`; nothing in `frontend/` overrides it), so the phone also needs internet access for the ponyfill path (iOS Safari has no native `BarcodeDetector`; a failed wasm fetch does not trip the `supported` panel — it shows as a live preview that never detects). On detect, `_ScanModal.tsx:118` calls `productsAPI.getProductByBarcode`, which maps 404 → `null` → "New Product" form; a proxy that reaches the backend without the `/api` rewrite would get the backend's router-level 404 (`{"detail":"Not Found"}`) and be misread as "unknown product" (an unproxied `/api/...` GET instead gets Vite's SPA-fallback HTML 200, which fails `response.json()` and surfaces as an error), which is why the `/api/healthz` check comes first.
- **Environment**: the dev box is WSL2 with `networkingMode=mirrored` (`/mnt/c/Users/rmila/.wslconfig`), so a server bound to all interfaces inside WSL shares the Windows host's LAN IP; inbound LAN traffic may still need a Hyper-V firewall rule for port 5173, and in mirrored mode the Windows Defender Firewall profile on the Wi-Fi adapter also filters inbound (a "Public" profile blocks unsolicited inbound regardless), so Step 3 and the README carry an ordered fallback (Hyper-V rule → `Get-NetConnectionProfile`/`Set-NetConnectionProfile … -NetworkCategory Private` → host `New-NetFirewallRule` → `Test-NetConnection`). Claude Code's sandbox blocks listening on 5173/8000, so every LAN/HTTPS/phone check below is an **operator checklist** run by the user in a normal terminal, with expected results spelled out. No `.env*` files exist; root `.env.development`/`.env.lan`/`.env.test` would **not** be gitignored (`.gitignore` has `*.env` and `*.local` only) and the global rules bar Claude from reading dot-env files, so the `/api` default lives in code and no env file is introduced. `.claude/settings.json` is shadowed from agent reads (it appears as a `/dev/null` character device inside the sandbox, and `.claude` is gitignored) and is on the agent's write-deny list, so its sandbox block can be neither verified nor written from here: Step 0 has the user confirm or create it outside the sandbox (roadmap line 133 tracks the same fact).
- **Branch**: the current branch `docs/post-phase-2-state-and-phase-2.5-setup` has no remote counterpart and carries one unpushed docs commit (`ec17d18`, README + roadmap rewrite) plus an uncommitted `plans/roadmap.md` edit (the Phase 4 deployment-note/kiosk-scanner staging) and the untracked `plans/mobile/mobile-reachability.md` and `plans/mobile/reviews/mobile-reachability-review.md`. Step 0 commits the roadmap edit and then the two `plans/mobile/` files onto the docs branch, each `git add` naming only its own path (not `git add .`) with the intent of producing two distinct commits — though `/git-commit`'s documented default staging behavior is `git add .` absent a named exclusion, so the two invocations could still collapse into one combined commit; Step 0 now verifies with `git log --oneline -2` and treats a collapse as an accepted outcome — before that branch is pushed — so the docs PR carries the roadmap staging plus this plan and its review record together, whether as two commits or one. The git-push skill files its review record under `plans/<segment after the slash>/reviews/`, so the implementation goes on `feature/mobile` (→ the existing `plans/mobile/`), created from the docs branch after that branch is pushed as its own PR (Step 0).
- **Docs to touch**: root `README.md` line 12 (Stack table row: "`baseAPI.ts` holds the base URL and `APIError`", still true), line 30 ("Frontend (serves on `http://localhost:5173`)", still true for `npm run dev`), line 37 (the paragraph describing this exact defect, ending "Fixing this is roadmap Phase 2.5." — rewritten in Step 2, the commit where the app starts calling `/api`), and `plans/roadmap.md` lines 25, 28, 39-41, 57-73, 91, 129-133 (Status bullets 129-132 under the `## Status` heading at 127, plus the Environment-prep line 133). `backend/README.md:8` stays true. Root README style: terse, backtick-heavy, `sh`-fenced blocks with aligned `#` comments, `> **Bold lead:**` callouts, no emojis.

## Steps

### 0. Prep (operator)
Two things the user does outside the sandbox before Step 1; neither touches source.

**To-do:**
- [ ] **Branch**: `git branch --show-current` must print `docs/post-phase-2-state-and-phase-2.5-setup`. Commit the still-uncommitted roadmap edit and the untracked plan + review files onto this branch, then push it, in order:
  ```sh
  git add plans/roadmap.md && /git-commit
  git add plans/mobile/ && /git-commit
  git log --oneline -2
  /git-push
  ```
  (each `git add` stages only the named path — never `git add .` — with the intent that the roadmap staging and the plan/review record land as two distinct commits; `/git-commit`'s documented default staging behavior is `git add .` unless the invoking message names an exclusion, which these two invocations never do, so a collapse into one combined commit is possible. `git log --oneline -2` after the two `/git-commit` calls is the check: expect two entries, one whose `git show --stat` touches only `plans/roadmap.md` and one touching only the `plans/mobile/` files. If it instead shows only one commit covering both paths, that is an **accepted outcome, not a failure** — both files are still committed on the docs branch before `/git-push` runs, just combined into one commit instead of two; proceed to `/git-push` either way. If `/git-push` still reports uncommitted changes at this point, answer "push only committed code") so the README/roadmap rewrite (`ec17d18`), the Phase 4 deployment-note/kiosk-scanner staging, and this plan's `plans/mobile/mobile-reachability.md` + `plans/mobile/reviews/mobile-reachability-review.md` all open as one docs PR (this branch has never been pushed either: fetch `+refs/heads/main:refs/remotes/origin/main` on its own before diffing rather than the combined two-refspec fetch, per the project memory note on the git-push new-branch quirk — the same caveat Step 7 carries for `feature/mobile`; its push-review record files under `plans/post-phase-2-state-and-phase-2.5-setup/reviews/`, which is right for that PR). Then `git checkout -b feature/mobile` from it — this exact name maps the later `/git-push` review record to the existing `plans/mobile/`. Every commit in Steps 1-7 goes on `feature/mobile`; `plans/roadmap.md` and both `plans/mobile/` files are already committed on the docs branch by this point, so nothing further needs adding for them. Until the docs PR merges, this branch's PR diff also shows the docs commits; it shrinks to this plan's changes once `main` has it.
- [ ] **Sandbox block**: open `.claude/settings.json` in an editor outside Claude (the file is shadowed from agent reads and on the agent's write-deny list, so this cannot be done from a session) and confirm or create the `sandbox` block per the global CLAUDE.md template:
  ```json
  {
    "sandbox": {
      "enabled": true,
      "network": {
        "allowedDomains": ["registry.npmjs.org", "github.com", "api.github.com", "pypi.org", "files.pythonhosted.org"]
      },
      "filesystem": {
        "allowWrite": ["/home/rmila/Code/260706_M4I_Reconciliation_Fable/meals4irl", "/tmp"]
      }
    }
  }
  ```
  Each host is there for a reason this project already relies on in-sandbox: `registry.npmjs.org` for `npm install`; `github.com` and `api.github.com` for `/git-push`'s fetch/push and its `gh` PR calls; `pypi.org` and `files.pythonhosted.org` for the backend's `pip install -r requirements.txt`. (`allowedDomains` may already list more; keep them.) Optionally add `/home/rmila/.npm` to `allowWrite` so npm's default cache is writable in-sandbox; otherwise Step 3 falls back to `--cache "$TMPDIR/npmcache"`. Record in Status whether the block existed or was created (Step 6 writes that to roadmap line 133).

### 1. Fix the Vite `/api` proxy (dev and preview)
Replace the dead `'/api': 'http://localhost:3000'` shorthand with an object-form proxy to the backend on `127.0.0.1:8000` that strips the `/api` prefix, shared by `server` and `preview`. After this commit the app still calls `http://localhost:8000` directly (no request starts with `/api`), so the new proxy is inert but harmless; Step 2 switches the base.

**To-do:**
- [ ] In `vite.config.ts`, above `export default`, add a module-level constant (no Node APIs; `path` is typed inline so `tsc -b` under `shared/tsconfig.node.json` stays clean):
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
- [ ] Replace `server.proxy` (lines 22-24) with `proxy: apiProxy` and add a sibling top-level `preview: { proxy: apiProxy }`. Vite's `resolvePreviewOptions` already falls back to `server.proxy` when `preview.proxy` is unset, so `npm run preview` (which exists in `package.json` scripts) would reach the backend either way; the explicit block makes the intent visible and keeps the two visibly in sync (and holds if Vite ever drops the fallback). Keep `base: '/'`, `plugins`, `resolve.alias` (and its comment), `server.port: 5173`, and `test` unchanged in this step.
- [ ] Verify the config still type-checks and tests are untouched: `npm run typecheck`, `npm run lint`, `npm run test` (29 files, 222 tests — unchanged; Vitest stubs `fetch`, so the proxy is inert there), `npm run build` (must succeed; `dist/` is gitignored). The running dev app is unaffected by this commit (it still calls `http://localhost:8000` directly); the "desktop app unchanged" check belongs to Step 2, once requests actually go through `/api`.
- [ ] **Operator check (outside the sandbox, two terminals)**: start `cd backend && .venv/bin/uvicorn app:app --reload` and `npm run dev`, then:

  | Check | Command | Expected |
  |---|---|---|
  | Proxy reaches backend | `curl -s http://localhost:5173/api/healthz` | JSON `{"uptime":…,"version":"0.1.0","dependencies":{"database":"ok"}}`, **not** HTML |
  | Prefix is stripped, collection slash preserved | `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5173/api/rooms/` | `200` (`404` means the `/api` rewrite is missing; `307` means the slash form is wrong — the redirect's `Location` would be un-prefixed and land on Vite's SPA fallback) |
  | Encoded segment reaches the handler | `curl -s -w '\n%{http_code}\n' 'http://localhost:5173/api/product/by_barcode/no%20such%20%23barcode'` | `404` whose body is exactly `{"detail":"Product not found."}` — the handler-level 404 from `products.py:52`, proving the space and `#` reached the handler intact; a router-level `{"detail":"Not Found"}` means the segment was mangled (or the rewrite is missing); Vite HTML means the proxy was bypassed |
  | Preview proxy | `npm run build && npm run preview` (backend still running), then `curl -s http://localhost:4173/api/healthz` | the same healthz JSON (proves `npm run preview` reaches the backend through `preview.proxy`); Ctrl-C the preview server afterwards |
  | Backend down through the proxy | stop uvicorn (Ctrl-C in terminal 1), then `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5173/api/healthz` | `500`, and the Vite terminal logs `http proxy error: /healthz` (the rewritten, un-prefixed path — Vite mutates `req.url` before proxying, so the log never shows `/api/`; that is expected, not a sign the rewrite failed. This is the signature the README's backend-down callout describes); restart uvicorn afterwards |

  Record the results in this plan's Status section.
- [ ] Commit via `/git-commit` on `feature/mobile` (confirmed with `git branch --show-current`); `plans/mobile/mobile-reachability.md` and its review record are already committed on the docs branch by Step 0, so this commit is proxy-fix code only (`plans/mobile/tmp/` is gitignored and stays out).

### 2. Relative, env-overridable API base (TDD)
Replace the hardcoded absolute base with a same-origin `/api` default that a `VITE_API_BASE_URL` build-time variable can override, pin the composed URL in `baseAPI.test.ts` so the base is asserted in one place, and rewrite the root README paragraph that describes the defect in the same commit.

**To-do:**
- [ ] **Red** — in `frontend/api/__tests__/baseAPI.test.ts` add a top-level `describe('resolveApiBase')` block importing `resolveApiBase` from `@/api/baseAPI` (the export does not exist until Green) with these eight cases: `resolveApiBase(undefined)` → `'/api'`; `resolveApiBase('')` → `'/api'`; `resolveApiBase('   ')` → `'/api'`; `resolveApiBase('http://localhost:8000')` → `'http://localhost:8000'`; `resolveApiBase('http://localhost:8000/')` → `'http://localhost:8000'` (trailing slash stripped because every endpoint starts with `/`); `resolveApiBase('http://localhost:8000//')` → `'http://localhost:8000'` (every trailing slash, not just one); `resolveApiBase('/api/')` → `'/api'` (the relative shape a reverse-proxy operator is most likely to type); `resolveApiBase('/')` → `''` (explicit "same origin, no prefix"). Run `npm run test -- frontend/api/__tests__/baseAPI.test.ts` and confirm every new case fails with `TypeError: (0 , resolveApiBase) is not a function` (Vite's SSR transform calls the missing named export through `(0, ns.resolveApiBase)`; Vitest does not enforce named-export existence at import time; `npm run typecheck` would also flag the missing export until Green).
- [ ] **Red** — in the same file rename the outer `describe('BaseAPI error handling')` (line 21) to `describe('BaseAPI')` so its name still fits, and nest a new `describe('URL composition')` inside it (after the `requestText error handling` block, before the outer closing `});` at line 176) so it reuses the existing `fetchMock`/`baseAPI` bindings and the `vi.stubGlobal('fetch', …)`/`vi.unstubAllGlobals()` hooks at lines 21-36 unchanged. The `beforeEach` gives `fetchMock` no resolved value, so each case must stub one first:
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
- [ ] **Red** — still inside `describe('BaseAPI')`, add a nested `describe('VITE_API_BASE_URL override')` with one wiring test that proves the module reads the env key (a typo in the key name would pass every pure-function case). `API_BASE_URL` is evaluated once per module instance, so the test stubs the env, resets the module registry and re-imports; the fresh module's `fetch` still hits the `vi.stubGlobal` stub. Destructure under a different name so the file's static `BaseAPI` import is not shadowed:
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
- [ ] **Green** — edit `frontend/api/baseAPI.ts`: replace line 1 with an exported pure function plus the module constant:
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
- [ ] **Green** — type the new variable in `frontend/vite-env.d.ts` (currently the single line `/// <reference types="vite/client" />`) by appending an interface augmentation so it is `string | undefined` rather than `any` under `strict`:
  ```ts
  interface ImportMetaEnv {
      readonly VITE_API_BASE_URL?: string;
  }
  ```
  (`vite/client` already declares `interface ImportMeta { readonly env: ImportMetaEnv }`; interface merging adds the key.) Run `npm run test -- frontend/api/__tests__/baseAPI.test.ts` — the new tests pass; the four sibling files now fail on the 19 stale literals.
- [ ] **Green** — rewrite the 19 assertions from `'http://localhost:8000/…'` to `'/api/…'` keeping the remainder of each string byte-for-byte (encodings like `AB%2F12%20%233`, `?barcode=0+36`, `cm%C2%B3` are deliberate): `frontend/api/__tests__/pantryAPI.test.ts` lines 30, 39, 48; `productsAPI.test.ts` lines 51, 91, 102, 126, 141, 151, 160, 172; `roomsAPI.test.ts` lines 32, 47, 57, 66, 78, 92; `ingredientsAPI.test.ts` lines 36, 48. Afterwards `grep -rnE "'http://localhost:8000/[a-z]" frontend/` must return zero hits (the only remaining `localhost:8000` references under `frontend/` are the explanatory comment in `baseAPI.ts` and the three absolute `resolveApiBase` cases in `baseAPI.test.ts`; confirm with `grep -rn "localhost:8000" frontend/` that nothing else matches).
- [ ] **Refactor/verify** — run `npm run test` (expect 29 files, 233 tests: 222 + 8 resolveApiBase + 2 URL composition + 1 override wiring), `npm run typecheck`, `npm run lint`; all clean. The `/api/rooms/` and `/api/recipe/1/canonical` composition assertions are what prove `import.meta.env.VITE_API_BASE_URL` is unset under Vitest so the tests exercise the `/api` default (no `.env.test` exists and none may be added — see Research Findings). If either fails with a different prefix, the cause is the shell, not a file: Vite's `loadEnv` also copies `VITE_`-prefixed keys from `process.env` into `import.meta.env`, so run `echo "${VITE_API_BASE_URL:-unset}"` in the shell running the tests (expect `unset`) and `unset VITE_API_BASE_URL` before re-running.
- [ ] In the root `README.md` (not `backend/README.md`) under `## Running locally`, replace the line-37 paragraph ("The frontend calls the backend directly at the hardcoded `http://localhost:8000` … Fixing this is roadmap Phase 2.5.") with this single paragraph (the `### Mobile dev (LAN + HTTPS)` section that follows it is written in Step 4):
  ```markdown
  The frontend calls the backend same-origin at `/api/...` (`frontend/api/baseAPI.ts`), which the Vite dev/preview proxy in `vite.config.ts` forwards to `:8000` with the `/api` prefix stripped. `VITE_API_BASE_URL` overrides the base at build time (e.g. `VITE_API_BASE_URL=http://localhost:8000 npm run dev` to bypass the proxy) — for plain `npm run dev` only: under `npm run dev:lan` a phone's `localhost` is the phone itself, and a non-localhost `http://` backend URL is mixed content on an `https://` page. Any absolute override also re-enables CORS (the backend allowlist in `backend/app.py` names only `localhost` origins).
  ```
  (the `npm run dev:lan` mention lands one commit before Step 3 adds the script — intentional, same as Step 3's config comment citing Step 4's README section)
  Verify: `grep -n "Fixing this is roadmap Phase 2.5\|hardcoded .http://localhost:8000" README.md` returns nothing.
- [ ] **Operator check (outside the sandbox)**: with the backend and `npm run dev` running, open `http://localhost:5173`, load Pantry, Meal Planner, Rooms — every panel loads data; DevTools Network shows requests to `/api/...` with 200s and no CORS errors. Record in Status (Definition of done item 3, desktop workflow unchanged).
- [ ] Commit via `/git-commit` on `feature/mobile`.

### 3. Opt-in LAN + dev-HTTPS mode (`npm run dev:lan`)
Add `@vitejs/plugin-basic-ssl` behind a dedicated Vite mode so phones get a secure context, while `npm run dev` and `npm run test` stay exactly as they are, and pin the proxy/gating config with a unit test.

**To-do:**
- [ ] Install the plugin: `npm install --save-dev @vitejs/plugin-basic-ssl@2.3.0` (latest stable at plan time; peer range `vite ^6.0.0 || ^7.0.0 || ^8.0.0` matches the installed 6.4.3; the package declares no dependencies, so nothing transitive needs pinning). Confirm `package.json` shows `"@vitejs/plugin-basic-ssl": "^2.3.0"` — caret like the neighbouring `@vitejs/plugin-react`/`vite` entries (build tooling), not the exact pins used for the Vitest/testing-library tooling — and `package-lock.json` updated. If the in-sandbox install fails on `EROFS … ~/.npm/_cacache` (the block from Step 0 does not cover `~/.npm`), run it as `npm install --save-dev --cache "$TMPDIR/npmcache" @vitejs/plugin-basic-ssl@2.3.0`; if that still fails, the user runs the plain command in a normal terminal.
- [ ] Add the script to `package.json` `scripts`: `"dev:lan": "vite --mode lan"` (next to `"dev": "vite"`).
- [ ] Convert `vite.config.ts` to the function form and gate the LAN behaviour on the mode. Final shape (keep the existing alias comment verbatim; keep `apiProxy` from Step 1):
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
- [ ] Add `frontend/__tests__/viteConfig.test.ts` (a new top-level `__tests__` — every other `__tests__` directory sits beside the module it tests, but the module under test here, `vite.config.ts`, lives at the repo root, and `frontend/` is the only tree `tsc -b` type-checks tests under, per `shared/tsconfig.app.json`'s `include: ['../frontend']`; that same include is what picks up this file, so `vite.config.ts` ends up type-checked in both tsconfig projects, fine under `noEmit`; ESLint already lints `**/*.ts`). It evaluates the exported config function per mode — the only sandbox-runnable regression check for the proxy target/rewrite and the SSL gate — and writes nothing, because constructing `basicSsl()` only builds the plugin object (cert generation lives in its `configResolved` hook):
  ```ts
  // @vitest-environment node
  import { describe, expect, it } from 'vitest';
  import type { ConfigEnv, PluginOption, ProxyOptions } from 'vite';
  import config from '../../vite.config';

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
  });
  ```
  Run `npm run test -- frontend/__tests__/viteConfig.test.ts` — 8 passing (the eighth case pins the absence of `changeOrigin`, which a later `changeOrigin: true` would now fail). (`vite:basic-ssl` is the plugin's `name` in 2.3.0's `dist/index.mjs`; `import type { ConfigEnv, PluginOption, ProxyOptions } from 'vite'` type-checks under `shared/tsconfig.app.json` — all three types are exported by `vite`, a direct devDependency; note `vitest/config` re-exports `ConfigEnv` but not `PluginOption` or `ProxyOptions`, so it is not a substitute.) The `dev:lan` script string itself (`vite --mode lan`) still stays operator-only: the desktop `npm run dev:lan` row is the only check for it (`package.json` cannot be imported here without `resolveJsonModule`, which `shared/tsconfig.app.json` does not enable).
- [ ] Verify nothing else moved: `npm run test` (30 files, 241 tests: Step 2's 233 + 8 viteConfig; then `ls node_modules/.vite/` must not contain `basic-ssl/` (it may already contain `deps/` and/or `vitest/` from earlier `npm run dev`/`build`/`test` runs in Steps 1-2 — only `basic-ssl/`'s absence is the regression signal, since the plugin writes `node_modules/.vite/basic-ssl/_cert.pem` from its `configResolved` hook, which Vitest would trigger if the gate were wrong)), `npm run typecheck`, `npm run lint`, `npm run build`.
- [ ] **Operator check — desktop HTTPS (outside the sandbox)**: with the backend running, run `npm run dev:lan`. Expected: Vite prints both `Local: https://localhost:5173/` and a `Network: https://<LAN-IP>:5173/` line (the LAN IP is the Windows host's address because WSL is in mirrored networking mode). Then `curl -sk https://localhost:5173/api/healthz` returns the healthz JSON, and `ls node_modules/.vite/` now shows `basic-ssl/` containing `_cert.pem` (the first `dev:lan` run generates it; it never appears from `npm run test`). Open `https://localhost:5173` in the desktop browser, accept the self-signed interstitial once, confirm the app loads and API calls succeed. Separately confirm `npm run dev` (no mode) still serves plain `http://localhost:5173`.
- [ ] **Operator check — LAN/HTTPS preview (outside the sandbox)**: `npm run build && npm run preview -- --mode lan` prints a `Network: https://<LAN-IP>:4173/` line (the same LAN-bind + HTTPS gate applies to `vite preview`, not just `vite`), and `curl -sk https://localhost:4173/api/healthz` returns the healthz JSON.
- [ ] **Operator check — LAN reachability from Windows/WSL** (only needed if the phone check in Step 5 row 1 cannot connect; work through it in order and stop when `Test-NetConnection` succeeds): in an elevated PowerShell on the Windows host, first allow inbound 5173 through the Hyper-V firewall that fronts WSL in mirrored mode:
  ```powershell
  New-NetFirewallHyperVRule -Name "M4I-Vite-5173" -DisplayName "Meals4IRL Vite dev (5173)" -Direction Inbound -VMCreatorId '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' -Protocol TCP -LocalPorts 5173
  ```
  If that alone does not open the port, work through the host firewall in order (same elevated PowerShell): (1) the Wi-Fi adapter's network profile must be **Private** — a Public profile blocks unsolicited inbound regardless of the Hyper-V rule; only make this change on the household's own Wi-Fi — Private relaxes inbound filtering for the whole network, not just port 5173; (2) add a Windows Defender Firewall inbound rule for TCP 5173; then verify from the Windows side:
  ```powershell
  Get-NetConnectionProfile                                                    # (1) NetworkCategory of the Wi-Fi adapter must be Private
  Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private   #     only if it printed Public; use the InterfaceAlias it printed
  New-NetFirewallRule -DisplayName "Meals4IRL Vite dev (5173)" -Direction Inbound -Protocol TCP -LocalPort 5173 -Action Allow   # (2)
  Test-NetConnection <LAN-IP> -Port 5173                                      # verify
  ```
  (`TcpTestSucceeded : True` expected.) Record which of the three (Hyper-V rule / profile change / host rule) were needed in Status. The backend's `:8000` must **not** be opened; it stays loopback-only behind the proxy — this is about a single ingress (one port to open), not access control: everything the API can do is reachable through the proxy from any device on the network.

  **Revert:** once these are no longer needed, undo whichever were applied:
  ```powershell
  Remove-NetFirewallHyperVRule -Name "M4I-Vite-5173"
  Remove-NetFirewallRule -DisplayName "Meals4IRL Vite dev (5173)"
  Set-NetConnectionProfile -InterfaceAlias "<alias>" -NetworkCategory Public
  ```

  If `Test-NetConnection` succeeds but the phone still cannot connect, the cause is on the phone/network side: same SSID as the dev box (guest networks usually isolate clients), Wi-Fi not cellular, no VPN on the phone; `curl -k https://<LAN-IP>:5173/api/healthz` from a second laptop on the same Wi-Fi discriminates host firewall from phone/network.
- [ ] Commit via `/git-commit` on `feature/mobile`.

### 4. Root README: "Mobile dev (LAN + HTTPS)" section
Document the new workflow (the defect paragraph was already replaced in Step 2).

**To-do:**
- [ ] In the root `README.md` (not `backend/README.md`), immediately after the paragraph Step 2 wrote (before `## Quality gates`, currently line 39; the new `###` sits under `## Running locally`, matching the `### Backups` sub-heading convention), insert this block verbatim:
  ````markdown
  ### Mobile dev (LAN + HTTPS)

  Phones block `getUserMedia` (the camera) outside a secure context, and the only plain-HTTP exception is `localhost` on the device itself — so scanning from a phone needs the dev server on HTTPS. `npm run dev:lan` (`vite --mode lan`) binds every interface and serves a self-signed cert via `@vitejs/plugin-basic-ssl`; `npm run dev` is unchanged. Run `dev:lan` only on the household network — it exposes the dev server and, via the proxy, the whole unauthenticated API to every device on it.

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
  > If that alone does not open the port, the host firewall is next, in order: (1) the Wi-Fi adapter's network profile must be Private (a Public profile blocks unsolicited inbound regardless) — only make this change on the household's own Wi-Fi, since Private relaxes inbound filtering for the whole network, not just port 5173, (2) add an inbound rule for TCP 5173, then verify from Windows:
  >
  > ```powershell
  > Get-NetConnectionProfile                                                    # (1) NetworkCategory must be Private
  > Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private   #     only if it printed Public; use the InterfaceAlias it printed
  > New-NetFirewallRule -DisplayName "Meals4IRL Vite dev (5173)" -Direction Inbound -Protocol TCP -LocalPort 5173 -Action Allow   # (2)
  > Test-NetConnection <LAN-IP> -Port 5173                                      # verify
  > ```
  >
  > **Revert:** once these are no longer needed, undo whichever were applied:
  >
  > ```powershell
  > Remove-NetFirewallHyperVRule -Name "M4I-Vite-5173"
  > Remove-NetFirewallRule -DisplayName "Meals4IRL Vite dev (5173)"
  > Set-NetConnectionProfile -InterfaceAlias "<alias>" -NetworkCategory Public
  > ```
  >
  > If `Test-NetConnection` succeeds but the phone still cannot connect, the cause is on the phone/network side: same SSID as the dev box (guest networks usually isolate clients), Wi-Fi not cellular, no VPN on the phone; `curl -k https://<LAN-IP>:5173/api/healthz` from a second laptop on the same Wi-Fi discriminates host firewall from phone/network.

  > **`HTTP error! status: 500` in the UI and `http proxy error: /pantry_items/` (or any other un-prefixed backend path) in the Vite terminal** means the backend on `:8000` is not running. The log shows the path after the `/api` rewrite, so the missing prefix there is expected.

  > **`npm run build` output assumes an `/api` reverse proxy in front of it** (roadmap Phase 4). `npm run build && npm run preview` (preview serves `dist/`, so build first) also proxies `/api` — the same `apiProxy` is set on `preview.proxy`. LAN/HTTPS preview is also supported: `npm run preview -- --mode lan` binds every interface and serves HTTPS the same way `dev:lan` does.
  ````
- [ ] Re-check the `## Stack and layout` table rows for `frontend/` (line 12 still accurate) and `shared/`; leave `backend/README.md:8` as is (still true).
- [ ] Verify (from the repo root, against the root `README.md`): `grep -n "^### Mobile dev (LAN + HTTPS)\|^## Quality gates" README.md` returns exactly two lines, the new heading before `## Quality gates` with only the section body between them; `grep -c "^> \*\*" README.md` went up by exactly four (the four callouts above); re-check `grep -n "Fixing this is roadmap Phase 2.5\|hardcoded .http://localhost:8000\|install as a profile\|Certificate Trust Settings" README.md` returns nothing.
- [ ] Commit via `/git-commit` on `feature/mobile`.

### 5. Real-phone verification of Phase 1's scan flow (operator checklist)
Retroactively verify the shipped ScanModal on **both** iOS Safari and Android Chrome over the household LAN, not localhost. Run by the user outside the sandbox; results recorded in this plan's Status section (device, OS/browser version, pass/fail per row).

**To-do:**
- [ ] Preconditions: backend running (`uvicorn app:app --reload`), `npm run dev:lan` running, phone on the household Wi-Fi **with internet access** (the zxing wasm comes from jsDelivr), a real product barcode that exists in `M4I.db`, and two real product barcodes that do not exist in `M4I.db`, one per phone — each is a legitimate data entry: row 7 submits the create form and writes a `Product` + `PantryItem` into the live `M4I.db` (the plan's only live-data write), so both must be genuine products the household actually wants tracked, with no cleanup step — do not use a throwaway barcode on either phone (after the first phone's row 7 runs, that barcode becomes a known product, so the second phone needs its own distinct unknown barcode to exercise rows 6-7).
- [ ] Run this matrix on **each** phone:

  | # | Action | Expected |
  |---|---|---|
  | 1 | Open `https://<LAN-IP>:5173/api/healthz` in the phone browser, accept the interstitial | healthz JSON renders (proves LAN reach + proxy before touching the UI) |
  | 2 | Open `https://<LAN-IP>:5173` | app shell loads; Pantry table and Meal Planner populate — no `Error: …` paragraph replacing the Pantry panel (`_Pantry.tsx:157` has no Retry control), and no `Couldn't load recipes` / `Couldn't load this week's meal plans` banners with a Retry button on the Meal Planner |
  | 3 | Pantry → Scan | ScanModal opens; the message "Camera unavailable in this browser context (HTTPS or localhost required)" must **not** appear; the OS camera permission prompt appears |
  | 4 | Grant permission | live rear-camera preview; no "Barcode scanning is not supported in this browser." panel (iOS Safari uses the zxing ponyfill; this panel means the ponyfill JS chunk itself failed to load from Vite over the LAN — a proxy/LAN problem, not jsDelivr: the wasm is not fetched until scanning) |
  | 5 | Scan the known barcode | camera stops; title "In Pantry"; instance list shows the item(s) (`GET /api/product/by_barcode/...` then `GET /api/pantry_items/?product_id=<id>&include_unlisted=true` — `_ScanModal.tsx:121-124` always passes `include_unlisted`); if the preview runs but the known barcode never detects on iOS Safari, the zxing wasm fetch from `https://fastly.jsdelivr.net` failed — the ponyfill swallows the failure at construction and every `detect()` then rejects with `NotSupportedError: Barcode detection service unavailable.` (caught and re-polled by `useScanLoop`, invisible on the phone), so check the phone's internet access before blaming the proxy |
  | 6 | "Scan another", scan the unknown barcode | title "New Product"; create form opens (404 → null path; row 1 already proved the rewrite, so this 404 is the handler's `Product not found.`, not a missing-rewrite router 404) |
  | 7 | Live write into `M4I.db` (real household product only, no cleanup): fill the create form (product name, an ingredient name — pick an existing suggestion or type a new one — quantity, room) and submit; name and ingredient link are required (`ProductCreateForm.tsx:72,80`) | new product + pantry item appear in the Pantry table; no error text |
  | 8 | Deny permission (re-open modal after revoking in browser settings) | "Camera access denied" shown, Start Camera button present |
  | 9 | Edit a pantry item's qty from the phone | row updates after save (PUT through the proxy) |

- [ ] If HMR is flaky on the phone (wss to a self-signed cert), note it; it is not a blocker. If iOS Safari refuses the camera even with the interstitial accepted, there is no in-plan remedy (the plugin's cert cannot be trusted for a LAN IP — see Research Findings; mkcert is Phase 4): record it as a fix-forward to-do in Status with the exact Safari message, and carry it into Step 6's close-out line.
- [ ] Also confirm on the desktop that `http://localhost:5173` (plain `npm run dev`) is unaffected (Definition of done item 3).
- [ ] Record results per device in Status; any failure in rows 1-7 blocks marking the plan finished and becomes a fix-forward to-do in this plan.
- [ ] Commit via `/git-commit` on `feature/mobile` (the per-device results recorded in Status).

### 6. Roadmap update
Close the three parked Phase 1 items and mark Phase 2.5 complete (not shipped — that marker means merged and is flipped after the PR lands, outside this plan).

**To-do:**
- [ ] `plans/roadmap.md` line 25 (Pantry bullet): replace "The scan flow is not yet reachable from a real phone over LAN, though … not done yet." with a ✅ note dated to the verification day citing both devices.
- [ ] Line 28 (Infra bullet): replace the clause "The API base is still hardcoded to `http://localhost:8000` (now at `frontend/api/baseAPI.ts` — the directory was renamed from `apiServiceClasses/` in PR #13), the Vite `/api` proxy still targets `:3000` and is unused, and the backend's CORS allowlist is localhost-only (`backend/app.py`) — all Phase 2.5 targets." verbatim with:
  ```markdown
  The API base is relative `/api` (`frontend/api/baseAPI.ts`), overridable at build time via `VITE_API_BASE_URL` for plain `npm run dev` only; the Vite `/api` proxy targets `127.0.0.1:8000` with the prefix stripped, set on both `server.proxy` and `preview.proxy`; `npm run dev:lan` adds LAN bind + self-signed HTTPS via `@vitejs/plugin-basic-ssl@^2.3.0`, accepted through the browser interstitial (not trustable for a LAN IP — mkcert stays Phase 4); and the backend's CORS allowlist was deliberately left localhost-only, since proxied traffic is same-origin — all closed out in Phase 2.5 (`plans/mobile/mobile-reachability.md`).
  ```
  (The WSL2/Hyper-V and `.claude/settings.json` notes go on line 133 — see the Status-list bullet below — not here; line 28 stays the Infra summary.)
- [ ] Lines 39-41 (Phase 1 close-out, first three bullets): append "**✅ done <date>** (Phase 2.5, `plans/mobile/mobile-reachability.md`)" to dev-HTTPS, API base/proxy, and real-phone smoke check, with the per-device outcome on the third.
- [ ] Line 57: change the Phase 2.5 heading marker from `⟵ NEXT` to `✅ COMPLETE (<date>)`. Line 67: replace "The same literal is asserted in ten URL expectations across `frontend/api/__tests__/pantryAPI.test.ts` and `productsAPI.test.ts`, which must move with it." verbatim with "The same literal was asserted in 19 URL expectations across four files (pantry 3, products 8, rooms 6, ingredients 2), moved to `/api/...` in Phase 2.5 (`plans/mobile/mobile-reachability.md`)." Add this "Phase 2.5 close-out" block verbatim under the section (matching the `### Phase 2 close-out` convention at line 54), filling in `<date>` and the Step 5 caveats:
  ```markdown
  **Phase 2.5 close-out — ✅ done <date> (`plans/mobile/mobile-reachability.md`, finished: true; PR pending):** Deliberately left out of scope, deferred to Phase 4: a trusted CA/mkcert LAN cert (the `@vitejs/plugin-basic-ssl` cert is a self-signed `localhost`/`127.0.0.1`-only leaf accepted through the browser interstitial, not installable as a profile — DoD item (5)'s "cert-trust steps" (line 73) became interstitial-bypass steps), the PWA manifest/service worker, and the reverse proxy that replaces the dev proxy in production. <fill in any device caveats or fix-forward to-dos recorded in Step 5's Status section, or state none were found>
  ```
- [ ] Line 75: mark `### Phase 3 — Grocery list engine` as `⟵ NEXT`.
- [ ] Line 91 (Phase 4 HTTPS bullet; verify with `grep -n "reuse Phase 2.5's trusted CA" plans/roadmap.md` first): replace the clause from "this cert should reuse Phase 2.5's trusted CA/hostname" through "trust-profile step once more." with "Phase 2.5's cert is a self-signed `@vitejs/plugin-basic-ssl` leaf accepted through the browser interstitial (not a CA, `localhost`-only SANs), so there is nothing to reuse: the trusted CA/hostname (mkcert or the reverse-proxy cert) is introduced here and households trust it once."
- [ ] Line 128 (Status legend; verify first with `grep -n "Status markers" plans/roadmap.md`): extend the legend to also define `✅ COMPLETE`, replacing verbatim
  ```markdown
  Status markers: ✅ SHIPPED (merged and complete) and ⟵ NEXT (the phase up next), used alongside plain prose for all other states (planned, not started, etc.).
  ```
  with
  ```markdown
  Status markers: ✅ SHIPPED (merged and complete), ✅ COMPLETE (plan finished; PR pending or open), and ⟵ NEXT (the phase up next), used alongside plain prose for all other states (planned, not started, etc.).
  ```
- [ ] Status list (bullets at lines 129-132 under the `## Status` heading at 127; verify with `sed -n '127,133p' plans/roadmap.md` first — the numbers are for the roadmap as it stands in the working tree, with the 2026-09-04 Phase 4 deployment-note edit above the block; re-run the `sed` and adjust if the file has moved): Phase 1 line (129) — "the 3 in Phase 2.5 … remain" → ✅ done; Phase 2.5 line (131) → `Phase 2.5: ✅ COMPLETE — plans/mobile/mobile-reachability.md finished: true <date>; PR pending` — the parenthetical after it verbatim: "(a post-merge roadmap touch outside this plan flips it to `✅ SHIPPED — merged to main <date> (PR #N)`; Phase 2's line was written as SHIPPED before its merge in `6143b34` and corrected in `ec17d18` — this plan follows the legend instead)"; Phases 3–6 line (132) → "Phase 3: ⟵ NEXT — not planned yet; Phases 4–6: not planned yet"; line 133 (Environment prep): append that `npm run dev:lan` plus the Hyper-V firewall rule (and, if Step 3 needed it, the host `New-NetFirewallRule`) are the LAN/HTTPS dev path on this WSL2 mirrored-networking box (useful for Phase 4's kiosk/LAN hosting), and replace its `.claude/settings.json` sentence with what Step 0 recorded (sandbox block confirmed or created by the user on <date>; still not re-verifiable from a session — the file is a shadowed `/dev/null` device there).
- [ ] Verify: `grep -n "⟵ NEXT" plans/roadmap.md` returns exactly three lines: the Status legend (`Status markers: … ⟵ NEXT (the phase up next)`, line 128), the `### Phase 3 — Grocery list engine` heading, and the Status "Phase 3" bullet — and neither line 57 nor the Phase 2.5 Status bullet; `grep -n "ten URL expectations\|remain. None dropped" plans/roadmap.md` returns nothing (line 68's `localhost:3000` in the "Verified starting facts" bullet is historical and stays — see Step 7); `grep -n "Phase 2.5: ✅ SHIPPED" plans/roadmap.md` returns nothing (COMPLETE, not SHIPPED, until merged); `grep -n "reuse Phase 2.5's trusted CA" plans/roadmap.md` returns nothing.
- [ ] Commit via `/git-commit` on `feature/mobile`.

### 7. Verify All Tests Pass

Run the full test suites to confirm nothing is broken:

**To-do:**
- [ ] Run `cd backend && .venv/bin/pytest -q` and confirm all backend tests pass (baseline 311 passed / 5 skipped; nothing in this plan changes the backend, so counts must match exactly)
- [ ] Run `npm run test`, `npm run typecheck`, `npm run lint`, and `npm run build` from the repo root and confirm all are green (30 files, 241 tests: 222 baseline + Step 2's 11 — 8 resolveApiBase, 2 URL composition, 1 override wiring — + Step 3's 8 viteConfig)
- [ ] Confirm no stale literals survive in code or user-facing docs (scoped to those paths on purpose — historical review records under `plans/*/reviews/`, the roadmap's "Verified starting facts" bullet, and this plan's Step 1 text intentionally keep the old literals): `grep -rnE "'http://localhost:8000/[a-z]" frontend/ vite.config.ts` returns nothing, `grep -rn "localhost:8000" frontend/ vite.config.ts` lists only the `baseAPI.ts` comment, the three absolute `resolveApiBase` test cases in `baseAPI.test.ts`, and the `apiProxy` comment in `vite.config.ts`, and `grep -rn "localhost:3000" vite.config.ts frontend/ README.md backend/README.md package.json` returns nothing
- [ ] Remove the review scratch directory: `rm -rf plans/mobile/tmp/` (gitignored; nothing else transient remains — the cert cache lives under `node_modules/`)
- [ ] Investigate and fix any failures before marking the plan finished; then set `finished: true` below, commit via `/git-commit` on `feature/mobile`, and run `/git-push` (`feature/mobile` has never been pushed: fetch `+refs/heads/main:refs/remotes/origin/main` on its own before diffing rather than the combined two-refspec fetch, per the project memory note on the git-push new-branch quirk; the review record lands under `plans/mobile/reviews/`)

## Status
finished: false

### Operator results

**Step 0 — prep** — date: ____

| Check | Result |
|---|---|
| Docs branch pushed as its own PR (PR #____); `feature/mobile` created from it | |
| `.claude/settings.json` sandbox block: existed / created (circle one); `~/.npm` added to `allowWrite`? (Y/N) | |

**Step 1 — proxy (desktop, `npm run dev`)** — date: ____

| Check | Result |
|---|---|
| Proxy reaches backend: `/api/healthz` returns healthz JSON | |
| Prefix stripped, slash preserved: `/api/rooms/` → `200` | |
| Encoded segment reaches the handler: `/api/product/by_barcode/no%20such%20%23barcode` → `404` body `{"detail":"Product not found."}` | |
| Preview proxy: `npm run build && npm run preview` → `http://localhost:4173/api/healthz` returns healthz JSON | |
| Backend down through the proxy: `/api/healthz` → `500`, Vite logs `http proxy error` | |

**Step 2 — same-origin base (desktop, `npm run dev`)** — date: ____

| Check | Result |
|---|---|
| Desktop app unchanged: Pantry, Meal Planner, Rooms load via `/api/...` (200s, no CORS errors) | |

**Step 3 — `npm run dev:lan` (desktop)** — date: ____

| Check | Result |
|---|---|
| `Local: https://localhost:5173/` and `Network: https://<LAN-IP>:5173/` printed (LAN IP: ____) | |
| `curl -sk https://localhost:5173/api/healthz` returns healthz JSON | |
| `ls node_modules/.vite/` shows `basic-ssl/_cert.pem` after `dev:lan` (absent after `npm run test`) | |
| App loads over https after accepting the interstitial; API calls succeed | |
| `npm run dev` (no mode) still serves plain `http://localhost:5173` | |
| `npm run build && npm run preview -- --mode lan` prints `Network: https://<LAN-IP>:4173/`; `curl -sk https://localhost:4173/api/healthz` returns healthz JSON | |
| Hyper-V firewall rule needed? (Y/N; rule applied on ____) | |
| Host fallback also needed? Profile was Public → set Private via `Set-NetConnectionProfile` (Y/N); host `New-NetFirewallRule` added (Y/N); `Test-NetConnection <LAN-IP> -Port 5173` → `TcpTestSucceeded : True` | |
| Which of the above were applied (Hyper-V rule / profile change / host rule) — reverted afterwards via the Revert: commands? (Y/N each, or "left in place, household Wi-Fi only") | |

**Step 5 — real phones** (one column per device; fill in device model, OS version and browser version in the header)

| Row | iOS Safari (device: ____ / iOS ____ / Safari ____) | Android Chrome (device: ____ / Android ____ / Chrome ____) |
|---|---|---|
| 1 healthz over LAN | | |
| 2 app shell + Pantry / Meal Planner panels | | |
| 3 ScanModal opens, OS permission prompt | | |
| 4 live preview, no unsupported panel | | |
| 5 known barcode → In Pantry | | |
| 6 unknown barcode → New Product | | |
| 7 create form saves | | |
| 8 denied → "Camera access denied" | | |
| 9 qty edit via PUT | | |
| HMR over wss (note only, not a blocker) | | |
| Desktop `http://localhost:5173` (plain `npm run dev`) unaffected | | |
| Caveats / fix-forward to-dos (e.g. iOS camera refusal after the interstitial bypass) | | |
