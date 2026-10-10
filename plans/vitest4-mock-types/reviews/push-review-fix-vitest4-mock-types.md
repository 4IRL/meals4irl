# Push Review: fix/vitest4-mock-types

## Review 1
Generated: 2026-10-10 15:35
Comparison: origin/main ceb724967b7bcc8667ff3f07df3d9ec2d47e4963..eccb2c9
Verdict: **PUSHED WITH MINOR FINDINGS**

### Results by Reviewer

#### 1. Safety & Security — PASS
Test-only mock typing changes; no secrets, injection, or destructive operations.

#### 2. Correctness — PASS
Type-only annotation changes; mock signatures match the prop types they stand in for (e.g. `checkDBForIngredient`), no runtime behavior changed.

#### 3. Simplicity & Conciseness — PASS
Type-only annotations replacing `ReturnType<typeof vi.fn>` with explicit `Mock` signatures; minimal, no dead code or over-engineering.

#### 4. Test Coverage — PASS
Test-file-only type annotation changes; no assertions removed, no tests deleted, no behavior change, so no coverage gaps.

#### 5. Completeness & Cleanup — PASS
No debug code, TODOs, commented-out code or stray files.
- (minor) Other tests (`frontend/api/__tests__` `fetchMock`, `frontend/hooks/__tests__`) still use `ReturnType<typeof vi.fn>`. They typecheck cleanly because they are never assigned to typed props, so leaving them keeps the diff scoped to the 29 errors.

#### 6. Consistency & Style — PASS
Follows the `useScanLoop.test.ts` precedent (`import type { Mock } from 'vitest'`, `Mock<signature>`); no naming or import-order issues.
- (minor) Setter mocks are typed per consuming prop: the modal tests use `Mock<(show: boolean) => void>` while `useApplyHooks.test.tsx` uses `Mock<Dispatch<SetStateAction<boolean>>>`. Both mirror the prop they are passed to; cosmetic.

#### 7. Integration Risk — PASS
Test-only type annotation changes; no APIs, schemas, config, dependencies or shared utilities touched.

#### 8. Error Handling & Silent Failures — PASS
No try/catch, fallbacks, or error paths added or altered.

### To-Do: Required Changes

- [ ] **Optionally migrate the remaining untyped mocks** — `frontend/api/__tests__/*.test.ts` (`fetchMock`), `frontend/hooks/__tests__/useCamera.test.ts`, `frontend/hooks/__tests__/useScanLoop.test.ts` (`detect`) — Replace `ReturnType<typeof vi.fn>` with `Mock<signature>` so a future typed use does not reintroduce Vitest 4 typecheck errors; not required today (they typecheck clean).
- [ ] **Leave setter mock types as-is (no action)** — modal tests vs `useApplyHooks.test.tsx` — Each `Mock<…>` mirrors the exact prop signature it is passed to; unify only if those prop types are unified.
