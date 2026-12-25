import { expect, test, type Page } from '@playwright/test'
import { openApp, openTab } from './support/app'
import { expectCleanLayout } from './support/layout'

// Pantry and Utilities rows with worst-case text (F45). The names are rewritten
// in the API responses, so the shared throwaway database is never changed.
const LONG_NAME = 'Old World Style Traditional Spaghetti Sauce with Slow-Roasted Garlic and Basil'
const UNBROKEN_NAME = 'Supercalifragilisticexpialidociousness'

async function rewriteJson(page: Page, url: string, rewrite: (body: never) => unknown): Promise<void> {
  await page.route(url, async route => {
    const response = await route.fetch()
    await route.fulfill({ response, json: rewrite((await response.json()) as never) })
  })
}

/**
 * Every visible text run that touches a button it is not part of. The layout
 * check compares only controls with each other, so it misses a button that
 * covers plain text.
 */
async function textUnderButtons(page: Page, container: string): Promise<string[]> {
  return page.locator(container).evaluate(root => {
    const buttons = [...root.querySelectorAll('button')]
    const hits: string[] = []
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const text of range.getClientRects()) {
        for (const button of buttons) {
          if (button.contains(node)) continue
          const box = button.getBoundingClientRect()
          const overlapX = Math.min(text.right, box.right) - Math.max(text.left, box.left)
          const overlapY = Math.min(text.bottom, box.bottom) - Math.max(text.top, box.top)
          if (overlapX > 1 && overlapY > 1) {
            hits.push(`"${node.textContent.trim()}" under "${button.getAttribute('aria-label') ?? button.textContent}"`)
          }
        }
      }
    }
    return hits
  })
}

async function expectTouchTargets(page: Page, container: string): Promise<void> {
  const small = await page.locator(`${container} button`).evaluateAll(buttons =>
    buttons
      .map(button => ({ name: button.getAttribute('aria-label') ?? button.textContent, box: button.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 48 || box.height < 48)
      .map(({ name, box }) => `${name} ${Math.round(box.width)}x${Math.round(box.height)}`),
  )
  expect(small, 'buttons under 48x48 px').toEqual([])
}

test('Pantry rows stay clean with long names', async ({ page }) => {
  await rewriteJson(page, '**/api/rooms/', (rooms: { name: string }[]) =>
    rooms.map(room => ({ ...room, name: `${room.name} ${LONG_NAME}` })),
  )
  await rewriteJson(page, '**/api/pantry_items/**', (items: { id: number; product: object }[]) =>
    [0, 1, 2, 3].flatMap(copy =>
      items.map((item, index) => ({
        ...item,
        id: item.id + copy * 1000,
        product: { ...item.product, name: index % 2 ? LONG_NAME : UNBROKEN_NAME },
      })),
    ),
  )
  await openApp(page)
  await openTab(page, 'Pantry')

  await expectCleanLayout(page, 'Pantry with long names')
  expect(await textUnderButtons(page, 'main')).toEqual([])
  await expectTouchTargets(page, 'main')

  // The cart buttons form one column at the left edge of the rows.
  const cartButtons = page.getByRole('button', { name: /^Add to Grocery List: / })
  const lefts = await cartButtons.evaluateAll(buttons =>
    buttons.map(button => ({
      button: Math.round(button.getBoundingClientRect().left),
      row: Math.round(button.closest('.grid')!.getBoundingClientRect().left),
    })),
  )
  expect(lefts.length).toBeGreaterThan(1)
  for (const { button, row } of lefts) expect(button).toBe(row)

  // The list scrolls inside the pane, so its last row can be reached.
  const lastArchive = page.getByRole('button', { name: 'Archive item' }).last()
  await lastArchive.scrollIntoViewIfNeeded()
  await expect(lastArchive).toBeInViewport({ ratio: 1 })
})

test('Utilities rows stay clean with long names', async ({ page }) => {
  await rewriteJson(page, '**/api/users/', (users: object[]) =>
    users.map((user, index) => ({ ...user, name: index % 2 ? LONG_NAME : UNBROKEN_NAME })),
  )
  await rewriteJson(page, '**/api/recipe_kinds/', (kinds: object[]) =>
    kinds.map((kind, index) => ({ ...kind, name: index % 2 ? LONG_NAME : UNBROKEN_NAME })),
  )
  await rewriteJson(page, '**/api/rooms/', () => [
    { id: 1, name: LONG_NAME, parent_id: null },
    { id: 2, name: UNBROKEN_NAME, parent_id: 1 },
  ])
  await rewriteJson(page, '**/api/stores/', () => [
    { id: 1, name: LONG_NAME, color: '#2e7d32' },
    { id: 2, name: UNBROKEN_NAME, color: '#c62828' },
  ])
  await openApp(page)
  await openTab(page, 'Utilities')

  const check = async (label: string) => {
    await expectCleanLayout(page, label)
    expect(await textUnderButtons(page, '#utilsContainer'), label).toEqual([])
    await expectTouchTargets(page, '#utilsContainer')
  }
  await check('Utilities with long names')

  // The layout check compares only controls on screen, so scroll to the
  // managers, then open their inline edit and delete-confirm rows.
  await page.getByRole('button', { name: `Rename ${LONG_NAME}` }).click()
  await page.getByRole('button', { name: `Delete ${UNBROKEN_NAME}` }).first().click()
  await check('Rooms confirming a delete')
  await page.getByRole('button', { name: `Rename ${LONG_NAME}` }).click()
  await page.getByRole('button', { name: `Edit ${LONG_NAME}` }).click()
  await check('Rooms and Stores editing')
  await page.getByRole('button', { name: `Delete ${UNBROKEN_NAME}` }).last().click()
  await check('Stores confirming a delete')
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`buttons keep their own colors on a ${colorScheme}-scheme device`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await openApp(page)
    await openTab(page, 'Pantry')
    // Compared with a plain element carrying the same utility class, so the
    // test does not depend on how an engine serializes the color.
    const [button, utility] = await page
      .getByRole('button', { name: 'Scan Item' })
      .evaluate(element => {
        const probe = document.createElement('div')
        probe.className = 'bg-indigo-600'
        document.body.append(probe)
        const colors = [getComputedStyle(element).backgroundColor, getComputedStyle(probe).backgroundColor]
        probe.remove()
        return colors
      })
    expect(button).toBe(utility)
  })
}
