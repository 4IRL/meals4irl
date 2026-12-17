import { test as setup, expect } from '@playwright/test'

// Runs once before the device projects: the seed has no grocery items, so
// generate the seeded week's list (the planner's Sunday-start week holding the
// seeded meal plans) to give the Groceries tab rows.
setup("generate the seeded week's grocery list", async ({ request }) => {
  const res = await request.post('/api/grocery_items/generate?start_date=2025-10-05')
  expect(res.ok()).toBeTruthy()

  const listRes = await request.get('/api/grocery_items/')
  expect(listRes.ok()).toBeTruthy()
  const items: unknown[] = await listRes.json()
  expect(
    items.length,
    'the generated grocery list is empty: the seed changed, so the seeded week no longer needs groceries',
  ).toBeGreaterThan(0)
})
