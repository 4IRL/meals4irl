# Push Review: chore/dependabot-alerts

## Review 1
Generated: 2026-10-08 22:27
Comparison: origin/main 67a5e559b3b03a0ac870fa2f5414d9bec3f471c7..f4100f48a6be32a35354ba2de5aa0a72786c5b1e
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Dependency bump only: all added lockfile entries resolve to registry.npmjs.org with sha512 integrity, no new install scripts; new packages (obug, @standard-schema/spec, @humanfs/types, @typescript-eslint/project-service) are expected vitest 4/eslint transitive deps.

#### 2. Correctness — PASS
`Mock<() => void>` matches `stopCamera?: () => void` and its `toHaveBeenCalledTimes` usage; vitest 4.1.11 peers (vite 6.4.3, node 24, jsdom 26) are satisfied and the lockfile matches package.json.

#### 3. Simplicity & Conciseness — PASS
Minimal dependency bump plus a one-line type fix.
- (minor) `frontend/hooks/__tests__/useScanLoop.test.ts:3` — two separate imports from `'vitest'` (value and type); optional merge into `import { vi, type Mock } from 'vitest';`. The file already splits value/type imports for `../useScanLoop`, so the current form is locally consistent (the Consistency reviewer endorsed it).

#### 4. Test Coverage — PASS
Dependency-only bump plus a type-only test fix; no behavior changed, no tests deleted or weakened.

#### 5. Completeness & Cleanup — PASS
No debug code, stray files, TODOs or stale docs.

#### 6. Consistency & Style — PASS
Separate `import type` line matches the file's existing `ScanDetector` pattern; exact vitest pins preserved.

#### 7. Integration Risk — PASS
No install-path, CI, or production-bundle breakage; lockfile diff has no dev→prod flips; no CI workflows; Docker image is Python-only.
- (minor) `package.json` — vitest 4 raises the dev Node floor (^20 || ^22 || >=24); no `engines` field or `.nvmrc`. The pre-existing `--legacy-peer-deps` requirement (react-loader-spinner 6.1.6 peer `react <19`) is also undocumented.

#### 8. Error Handling & Silent Failures — PASS
No catches, fallbacks, or error messages introduced.

### To-Do: Required Changes

- [ ] **Merge vitest imports (optional)** — `frontend/hooks/__tests__/useScanLoop.test.ts` — Replace the two `'vitest'` import lines with `import { vi, type Mock } from 'vitest';` if a single import per module is preferred; current split mirrors the file's `../useScanLoop` imports, so skip if keeping that local convention.
- [ ] **Record Node floor and peer-deps install requirement** — `package.json` (and/or new `.nvmrc` / `.npmrc`) — Add `"engines": { "node": ">=20" }` (or an `.nvmrc`), and either add `.npmrc` with `legacy-peer-deps=true` or upgrade `react-loader-spinner` to 8.x (peer `react >=17 <20`) so plain `npm install` works under React 19.
