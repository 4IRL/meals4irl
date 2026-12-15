import path from 'node:path'
import { expect, type Page, type Request, type TestInfo } from '@playwright/test'

/** The app's tabs, by their button names in the `Main` navigation. */
export const TABS = ['Meals', 'Pantry', 'Groceries', 'Utilities'] as const
export type Tab = (typeof TABS)[number]

// The seeded week (Sunday 2025-10-05) holds the seeded meal plans; fixing the
// clock inside it makes the planner open there (DD-9).
const FIXED_NOW = new Date('2025-10-08T12:00:00')

// `/api/` requests still in flight, per page, since openApp.
const apiInFlight = new WeakMap<Page, Set<Request>>()
// API and page errors since openApp.
const apiAndPageErrors = new WeakMap<Page, string[]>()

function isApi(request: Request): boolean {
  return new URL(request.url()).pathname.startsWith('/api/')
}

/**
 * Starts tracking API requests and errors, fixes the clock on the seeded week
 * and opens the app shell. Call once per test, before openTab.
 */
export async function openApp(page: Page): Promise<void> {
  const inFlight = new Set<Request>()
  apiInFlight.set(page, inFlight)
  page.on('request', request => {
    if (isApi(request)) inFlight.add(request)
  })
  page.on('requestfinished', request => inFlight.delete(request))
  page.on('requestfailed', request => inFlight.delete(request))

  const errors: string[] = []
  apiAndPageErrors.set(page, errors)
  page.on('response', response => {
    if (isApi(response.request()) && response.status() >= 400) {
      errors.push(`${response.status()} ${response.url()}`)
    }
  })
  page.on('requestfailed', request => {
    if (isApi(request)) {
      errors.push(`failed ${request.url()}: ${request.failure()?.errorText ?? 'unknown'}`)
    }
  })
  // Uncaught exceptions and unhandled rejections only, not console.error.
  // Under the fixed clock, Playwright 1.61.1's fake timers catch an exception
  // thrown inside a setTimeout/setInterval/requestAnimationFrame callback, so
  // that one does not reach `pageerror`; errors in scripts, event handlers,
  // React's MessageChannel scheduler and unhandled rejections do (review
  // pass-3 DD-1, dd-261215-019).
  page.on('pageerror', error => errors.push(`pageerror: ${error.message}`))

  await page.clock.setFixedTime(FIXED_NOW)
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
}

async function waitForTabSignal(page: Page, tab: Tab): Promise<void> {
  switch (tab) {
    case 'Meals':
      await expect(page.getByRole('button', { name: 'Generate grocery list' })).toBeVisible()
      await expect(page.getByText('Loading meal plans...')).toHaveCount(0)
      // The seeded week's label (en dash): proves the fixed clock took effect,
      // since an unfixed clock opens the real current week, with no seeded plans.
      await expect(page.getByText('Oct 5–11', { exact: true })).toBeVisible()
      break
    case 'Pantry':
      await expect(page.getByText('Loading...')).toHaveCount(0)
      await expect(page.getByRole('combobox', { name: 'Filter by room' })).toBeVisible()
      break
    case 'Groceries': {
      const list = page.getByRole('list', { name: 'Grocery items' })
      await expect(list).toBeVisible()
      await expect(list.getByRole('listitem').first()).toBeVisible()
      break
    }
    case 'Utilities':
      await expect(page.locator('#utilsContainer')).toBeVisible()
      break
  }
}

/**
 * Opens a tab and waits until it has loaded and settled: its ready signal,
 * no API request in flight, two animation frames, and no API, page or alert
 * error since openApp.
 */
export async function openTab(page: Page, tab: Tab): Promise<void> {
  const inFlight = apiInFlight.get(page)
  const errors = apiAndPageErrors.get(page)
  if (!inFlight || !errors) throw new Error('openTab called before openApp')

  const button = page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: tab })
  await button.click()
  await expect(button).toHaveAttribute('aria-current', 'page')
  await waitForTabSignal(page, tab)

  // The closure reads the live set, so it sees requests the tab's mount
  // effects issue after the click. Settled twice, around two animation
  // frames: a mount-effect fetch sent just after the first poll is waited for
  // by the second, so its error response cannot arrive after the checks below.
  const settleApi = () =>
    expect
      .poll(() => [...inFlight].map(request => request.url()), {
        message: `API requests still in flight while loading ${tab}`,
      })
      .toEqual([])
  await settleApi()
  await page.evaluate(
    () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
  await settleApi()
  expect(errors, `API or page errors while loading ${tab}`).toEqual([])
  await expect(page.getByRole('alert')).toHaveCount(0)
}

/** Full-page capture at `e2e-results/screenshots/<project>/<tab>.png`. */
export async function saveScreenshot(page: Page, testInfo: TestInfo, tab: Tab): Promise<void> {
  await page.screenshot({
    path: path.join(
      testInfo.project.outputDir,
      'screenshots',
      testInfo.project.name,
      `${tab.toLowerCase()}.png`,
    ),
    fullPage: true,
    animations: 'disabled',
  })
}
