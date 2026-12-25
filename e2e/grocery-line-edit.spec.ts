import { expect, test } from '@playwright/test'
import { openApp, openTab } from './support/app'
import { expectCleanLayout } from './support/layout'

// Nothing here is written: the delete is undone inside its window and the qty
// edit is cancelled, so the shared throwaway database stays as seeded.
test('grocery line delete with Undo, and the quantity editor', async ({ page }, testInfo) => {
  const writes: string[] = []
  page.on('request', request => {
    if (request.method() !== 'GET') writes.push(`${request.method()} ${request.url()}`)
  })
  await openApp(page)
  await openTab(page, 'Groceries')
  const rows = page.getByRole('list', { name: 'Grocery items' }).getByRole('listitem')
  const count = await rows.count()

  await rows.first().getByRole('button', { name: /^Delete / }).tap()
  await expect(rows).toHaveCount(count - 1)
  await expect(page.getByRole('status').getByText(/^Deleted /)).toBeVisible()
  await expectCleanLayout(page, `Groceries delete offer on ${testInfo.project.name}`)
  await page.getByRole('button', { name: 'Undo' }).tap()
  await expect(rows).toHaveCount(count)

  await rows.first().getByRole('button', { name: /^Edit quantity of / }).tap()
  await expect(rows.first().getByRole('textbox')).toBeFocused()
  await page.screenshot({ path: testInfo.outputPath('groceries-quantity-editor.png'), fullPage: true })
  await expectCleanLayout(page, `Groceries quantity editor on ${testInfo.project.name}`)
  await rows.first().getByRole('button', { name: 'Cancel' }).tap()
  await expect(rows.first().getByRole('textbox')).toHaveCount(0)

  expect(writes).toEqual([])
})
