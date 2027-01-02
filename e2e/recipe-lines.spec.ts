import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { openApp, openTab } from './support/app'
import { checkSurface, plannerCells } from './support/surfaces'

// The ingredient-line editor (F38) against the real backend. Each test makes its own recipe, which
// stays in the throwaway database, and plans it two weeks after the seeded week until it ends.

const DIALOG = '[role=dialog]'
type Amount = { qty: number | null; unit: string | null }
type Line = Amount & {
  id: number; ingredient_id: number; modifiers: string | null; substitutes: (Amount & { ingredient: { id: number } })[]
}
type Saved = { id: number; recipeIngredients: Line[] }

let recipeId = 0
let planId = 0
let ingredients: number[] = []

const call = async <T>(page: Page, method: string, path: string, data?: unknown): Promise<T> => {
  const response = await page.request.fetch(`/api${path}`, { method, data })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return response.json() as Promise<T>
}
const storedLines = async (page: Page) => (await call<Saved>(page, 'GET', `/recipe/${recipeId}`)).recipeIngredients
const asSent = (lines: Line[]) =>
  lines.map(({ id, ingredient_id, qty, unit, modifiers, substitutes }) => ({
    id, ingredient_id, qty, unit, modifiers,
    substitutes: substitutes.map(({ ingredient, qty, unit }) => ({ substitute_id: ingredient.id, qty, unit })),
  }))
const amounts = (lines: Line[]) => lines.map(({ id, qty, unit }) => [id, qty, unit])

async function openEditor(page: Page, testInfo: TestInfo) {
  const catalog = await call<{ id: number }[]>(page, 'GET', '/ingredients/')
  ingredients = catalog.slice(0, 4).map(({ id }) => id)
  const users = await call<{ id: number }[]>(page, 'GET', '/users/')
  const kinds = await call<{ id: number }[]>(page, 'GET', '/recipe_kinds/')
  const [first, second, third, substitute] = ingredients
  const recipe = await call<Saved>(page, 'POST', '/recipe', {
    title: `Lines ${testInfo.project.name} ${testInfo.testId} ${testInfo.repeatEachIndex}`,
    recipe_kind_id: kinds[0].id,
    recipeIngredients: [
      { ingredient_id: first, order: 0, qty: 2, unit: 'cup', substitutes: [{ substitute_id: substitute }] },
      { ingredient_id: second, order: 1, qty: 1, unit: 'x' },
      { ingredient_id: third, order: 2, qty: 3, unit: 'tbsp' },
      // The same ingredient again, for the reorder.
      { ingredient_id: first, order: 3, qty: 5, unit: 'g' },
    ],
    instructions: [{ order: 0, content: [{ t: 'text', v: 'Use ' }, { t: 'ref', ingredient_index: 0, qty: null, unit: null }] }],
  })
  recipeId = recipe.id
  const plan = { date: '2025-10-19', mealOfDay: 'Breakfast', recipe_id: recipeId, user_id: users[0].id }
  planId = (await call<{ id: number }>(page, 'POST', '/meal_plan', plan)).id

  await openApp(page)
  await openTab(page, 'Meals')
  await page.getByRole('button', { name: 'Next week' }).click()
  await page.getByRole('button', { name: 'Next week' }).click()
  await plannerCells(page).filter({ hasText: 'Lines' }).click()
  await page.getByRole('button', { name: 'Edit recipe' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit Recipe' })
  await expect(dialog.getByRole('button', { name: 'Add ingredient' })).toBeVisible()
  return { dialog, before: recipe.recipeIngredients, rows: dialog.getByRole('list', { name: 'Ingredients' }).locator(':scope > li') }
}

test.afterEach(async ({ page }) => {
  await call(page, 'DELETE', `/meal_plan/${planId}`)
})

test('lines are changed, added, reordered and removed in one save', async ({ page }, testInfo) => {
  test.slow()
  const { dialog, before, rows } = await openEditor(page, testInfo)

  await rows.nth(1).getByRole('button', { expanded: false }).click()
  await checkSurface(page, testInfo, 'recipe-line-open', DIALOG)
  await dialog.getByLabel('Amount').fill('1/2')
  await dialog.getByLabel('Unit').selectOption('tsp')
  await dialog.getByLabel('Amount').press('Enter')

  // Removing the line the step uses is asked about, naming the step; taken back here.
  await rows.nth(0).getByRole('button', { expanded: false }).click()
  await dialog.getByRole('button', { name: /^Remove/ }).click()
  await expect(page.getByRole('alertdialog')).toContainText('Step 1 will still name it')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
  await rows.nth(2).getByRole('button', { expanded: false }).click()
  await dialog.getByRole('button', { name: /^Remove/ }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click()
  await expect(rows).toHaveCount(3)

  await dialog.getByRole('button', { name: 'Add ingredient' }).click()
  const name = `zest ${testInfo.project.name} ${testInfo.repeatEachIndex}`
  await dialog.getByLabel('Pick an ingredient').fill(name)
  // In the list itself, which covers the button below it.
  await page.getByRole('button', { name: /^No such ingredient/ }).click()
  await checkSurface(page, testInfo, 'recipe-line-new', DIALOG)
  await dialog.getByRole('button', { name: 'Use new ingredient' }).click()
  await dialog.getByRole('button', { name: 'Done' }).click()

  // The two lines of one ingredient trade places, by keyboard.
  const up = rows.nth(2).getByRole('button', { name: /^Move .* up$/ })
  await up.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('region', { name: 'Ingredients' }).getByRole('status')).toContainText('is now 1 of 4')
  await page.keyboard.press('Enter')
  // Moving down takes the row out of the page and puts it back, which would drop the focus.
  const down = rows.nth(0).getByRole('button', { name: /^Move .* down$/ })
  await down.focus()
  await page.keyboard.press('Enter')
  await expect(rows.nth(1).getByRole('button', { name: /^Move .* down$/ })).toBeFocused()
  await rows.nth(1).getByRole('button', { name: /^Move .* up$/ }).click()

  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const after = await storedLines(page)
  const [first, second, , again] = before
  expect(amounts(after)).toEqual([
    [again.id, 5, 'g'], [first.id, 2, 'cup'], [second.id, 0.5, 'tsp'], [expect.any(Number), null, null],
  ])
  const substitutes = await call<unknown[]>(page, 'GET', `/recipe/${recipeId}/ingredient-line/${first.id}/substitutes/`)
  expect(substitutes).toHaveLength(1)

  // The open recipe shows it at once, its canonical view included.
  await expect(page.locator('#recipePanel')).toContainText(name)
  await page.getByRole('button', { name: 'Show canonical view' }).click()
  await expect(page.locator('#recipePanel pre')).toContainText(name)
})

test('another device: other lines are kept, the same line is shown before it is replaced', async ({ page }, testInfo) => {
  const { dialog, before, rows } = await openEditor(page, testInfo)
  const base = asSent(before)
  const theirs = base.map((line, index) => ({ ...line, qty: index < 2 ? 8 : line.qty }))
  await call(page, 'PUT', `/recipe/${recipeId}`, { recipeIngredients: theirs, recipeIngredientsBase: base })

  await rows.nth(1).getByRole('button', { expanded: false }).click()
  await dialog.getByLabel('Amount').fill('6')
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('Nothing was saved')
  await expect(rows.nth(1)).toContainText('Stored now: “')
  await expect(rows.nth(0)).toContainText('8 cup')
  await checkSurface(page, testInfo, 'recipe-line-conflict', DIALOG)
  expect(amounts(await storedLines(page)).map(([, qty]) => qty)).toEqual([8, 8, 3, 5])

  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(amounts(await storedLines(page)).map(([, qty]) => qty)).toEqual([8, 6, 3, 5])
})

test('a save whose answer is lost is stored once', async ({ page }, testInfo) => {
  const { dialog } = await openEditor(page, testInfo)
  await dialog.getByRole('button', { name: 'Add ingredient' }).click()
  // The first press opens the list, the second goes to its first option.
  for (const key of ['ArrowDown', 'ArrowDown', 'Enter']) await dialog.getByLabel('Pick an ingredient').press(key)

  // The request reaches the backend, the answer does not come back; then the connection stays down.
  let online = false
  await page.route(`**/api/recipe/${recipeId}`, async route => {
    if (online) return route.continue()
    if (route.request().method() === 'PUT') await route.fetch()
    await route.abort()
  })
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('may be stored or not')
  expect(await storedLines(page)).toHaveLength(5)

  online = true
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(await storedLines(page)).toHaveLength(5)
})

test('Save and the edited field stay above the on-screen keyboard, and closing asks first', async ({ page }, testInfo) => {
  // Playwright has no keyboard to open, so the browser's report of one is faked.
  await page.addInitScript(() => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 })
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true })
  })
  const { dialog, rows } = await openEditor(page, testInfo)
  await rows.nth(3).getByRole('button', { expanded: false }).click()
  const amount = dialog.getByLabel('Amount')
  await amount.focus()
  // At the bottom of its pane, where the keyboard will cover it.
  await amount.evaluate(field => field.scrollIntoView({ block: 'end' }))
  const report = (viewport: { height?: number; offsetTop?: number }, event: 'resize' | 'scroll') =>
    page.evaluate(([values, type]) => {
      Object.assign(window.visualViewport!, values)
      window.visualViewport!.dispatchEvent(new Event(type))
    }, [viewport, event] as const)
  const visibleHeight = Math.floor(Math.min(page.viewportSize()!.height - 300, (await amount.boundingBox())!.y))
  await report({ height: visibleHeight }, 'resize')
  // Nothing here scrolls: the app has to bring the field back by itself.
  for (const control of [dialog.getByRole('button', { name: 'Save', exact: true }), amount]) {
    await expect
      .poll(async () => {
        const box = (await control.boundingBox())!
        return box.y >= 0 && box.y + box.height <= visibleHeight
      })
      .toBe(true)
  }
  await expect(amount).toBeInViewport({ ratio: 1 })
  await checkSurface(page, testInfo, 'recipe-line-keyboard', DIALOG)

  // The user scrolls away; the browser panning, or the keyboard closing, does not pull them back.
  const pane = dialog.locator('[data-scroller]')
  await pane.evaluate(element => { element.scrollTop = 0 })
  await report({ offsetTop: 10 }, 'scroll')
  await report({ height: visibleHeight + 40 }, 'resize')
  await expect(dialog.getByLabel('Recipe Title')).toBeInViewport()
  expect(await pane.evaluate(element => element.scrollTop)).toBe(0)

  await amount.fill('9')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alertdialog', { name: 'Discard your changes?' })).toBeVisible()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click()
  await expect(dialog).toHaveCount(0)
  expect((await storedLines(page))[3].qty).toBe(5)
})
