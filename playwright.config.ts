import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

/**
 * Playwright visual harness, run with `npm run e2e`. It drives the real app on
 * an iPhone-class WebKit project, an Android-class Chromium project and a
 * 1920x1080 touch kiosk, saving screenshots and checking layout on every tab.
 *
 * It never touches the live `backend/M4I.db`: `e2e/support/start-backend.sh`
 * starts the backend on a throwaway, freshly seeded SQLite file under
 * `tmp/e2e/` (through `M4I_DB_PATH`). Ports 8000 and 5173 must be free (stop
 * `npm run dev:all` first): both servers use `reuseExistingServer: false`, so
 * a running dev server makes the run fail instead of testing against M4I.db.
 * The Vite server's API base is pinned to `/api`, so any `VITE_API_BASE_URL`
 * from a `.env*` file or the shell is ignored.
 */

// `package.json` has `"type": "module"`, so this config loads as ESM: there is
// no `__dirname` global, hence the `import.meta.url` derivation.
const dirname = path.dirname(fileURLToPath(import.meta.url))

const FRONTEND_URL = 'http://localhost:5173'
const BACKEND_HEALTH_URL = 'http://127.0.0.1:8000/healthz'
const SEED_SETUP = /seed\.setup\.ts/

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e-results',
  timeout: 30_000,
  // One shared throwaway database, so tests run one at a time.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  forbidOnly: true,
  use: {
    baseURL: FRONTEND_URL,
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    // The specs take their own full-page screenshots.
    screenshot: 'off',
  },
  projects: [
    { name: 'setup', testMatch: SEED_SETUP },
    {
      name: 'iphone-webkit',
      use: { ...devices['iPhone 13'] },
      testIgnore: SEED_SETUP,
      dependencies: ['setup'],
    },
    {
      name: 'android-chromium',
      use: { ...devices['Pixel 7'] },
      testIgnore: SEED_SETUP,
      dependencies: ['setup'],
    },
    {
      name: 'kiosk-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1920, height: 1080 },
        deviceScaleFactor: 1,
        hasTouch: true,
        isMobile: false,
      },
      testIgnore: SEED_SETUP,
      dependencies: ['setup'],
    },
  ],
  webServer: [
    {
      command: 'bash e2e/support/start-backend.sh',
      cwd: dirname,
      url: BACKEND_HEALTH_URL,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'pipe',
      stderr: 'pipe',
    },
    {
      command: 'npm run dev -- --port 5173 --strictPort',
      cwd: dirname,
      url: FRONTEND_URL,
      // Pins the app to the same-origin `/api` proxy, and so to the throwaway
      // backend above, over any `.env*` file or shell export of
      // VITE_API_BASE_URL (process.env outranks `.env*` files in Vite).
      env: { VITE_API_BASE_URL: '/api' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
