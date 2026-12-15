import { expect, test } from '@playwright/test'
import { openApp, openTab } from './support/app'

// Harness self-test, not a tab test: openTab must reject when the app hits an
// API error it catches and shows without an alert. Utilities' RoomManager
// fetches `/api/rooms/` on mount and settles the failure, so the tab still
// renders. If this fails (the promise resolves), the error record in
// `support/app.ts` is miswired: fix it there, never here.
test('openTab fails on an API error', async ({ page }) => {
  await page.route('**/api/rooms/', route => route.fulfill({ status: 500, body: '{}' }))
  await openApp(page)
  await expect(openTab(page, 'Utilities')).rejects.toThrow(
    /API or page errors while loading Utilities[\s\S]*500 \S*\/api\/rooms\//,
  )
})
