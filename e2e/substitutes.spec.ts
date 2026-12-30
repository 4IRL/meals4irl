import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { openApp, openTab } from './support/app'
import { checkSurface, LONG_NAME, plannerCells } from './support/surfaces'

// Substitutes (F37) against the real backend. Each test makes its own recipe, which stays in the
// throwaway database, and plans it two weeks after the seeded week until it ends.

const DIALOG = '[role=dialog]'
type Substitute = { ingredient: { id: number; name: string }; qty: number | null; unit: string | null }
type Saved = { id: number; recipeIngredients: { id: number; substitutes: Substitute[] }[] }

let recipeId = 0
let planId = 0
let names: string[] = []

const call = async <T>(page: Page, method: string, path: string, data?: unknown): Promise<T> => {
  const response = await page.request.fetch(`/api${path}`, { method, data })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return response.json() as Promise<T>
}
const recipe = (page: Page) => call<Saved>(page, 'GET', `/recipe/${recipeId}`)
const stored = async (page: Page) => (await recipe(page)).recipeIngredients.map(({ substitutes }) =>
  substitutes.map(({ ingredient, qty, unit }) => [ingredient.name, qty, unit]))

async function openRecipe(page: Page, testInfo: TestInfo): Promise<void> {
  const tag = `${testInfo.project.name} ${testInfo.testId} ${testInfo.repeatEachIndex}`
  names = [`shortening ${tag}`, `rapeseed ${tag}`, `${LONG_NAME} ${tag}`]
  const ids: number[] = []
  for (const name of names) ids.push((await call<{ id: number }>(page, 'POST', '/ingredient', { name })).id)
  const users = await call<{ id: number }[]>(page, 'GET', '/users/')
  const kinds = await call<{ id: number }[]>(page, 'GET', '/recipe_kinds/')
  recipeId = (await call<Saved>(page, 'POST', '/recipe', {
    title: `Swaps ${tag}`,
    recipe_kind_id: kinds[0].id,
    recipeIngredients: [
      { ingredient_id: ids[0], order: 0, qty: 250, unit: 'g', substitutes: [{ substitute_id: ids[2], qty: 2, unit: 'cup' }] },
      { ingredient_id: ids[1], order: 1, qty: 1, unit: 'tbsp' },
    ],
    instructions: [{ order: 0, content: [
      { t: 'text', v: 'Melt ' }, { t: 'ref', ingredient_index: 0, qty: null, unit: null },
      { t: 'text', v: ', keep ' }, { t: 'ref', ingredient_index: 0, qty: 50, unit: 'g' }, { t: 'text', v: ' back.' },
    ] }],
  })).id
  planId = (await call<{ id: number }>(page, 'POST', '/meal_plan', {
    date: '2025-10-19', mealOfDay: 'Breakfast', recipe_id: recipeId, user_id: users[0].id,
  })).id
  await openApp(page)
  await openTab(page, 'Meals')
  await page.getByRole('button', { name: 'Next week' }).click()
  await page.getByRole('button', { name: 'Next week' }).click()
  await plannerCells(page).filter({ hasText: 'Swaps' }).click()
  await expect(page.locator('#recipePanel').getByRole('button', { name: /^Substitutes for/ })).toBeVisible()
}

test.afterEach(async ({ page }) => {
  await call(page, 'DELETE', `/meal_plan/${planId}`)
})

test('a substitute is added and another removed in the editor, then used while cooking', async ({ page }, testInfo) => {
  test.slow()
  await openRecipe(page, testInfo)
  const lineIds = (await recipe(page)).recipeIngredients.map(({ id }) => id)
  await page.getByRole('button', { name: 'Edit recipe' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit Recipe' })
  await dialog.getByRole('button', { name: /^250 g shortening/ }).click()
  await dialog.getByRole('button', { name: 'Substitutes (1)' }).click()
  await dialog.getByRole('button', { name: 'Add substitute' }).scrollIntoViewIfNeeded()
  await checkSurface(page, testInfo, 'recipe-substitutes-open', DIALOG)
  await dialog.getByRole('button', { name: 'Add substitute' }).click()
  await dialog.getByLabel('Pick a substitute').fill('rapeseed')
  await page.getByRole('option', { name: names[1] }).click()
  const added = dialog.getByRole('group', { name: `Substitute ${names[1]}` })
  await expect(added.getByLabel('Amount')).toBeFocused()
  await added.getByLabel('Amount').fill('200')
  await added.getByLabel('Unit').selectOption('mL')
  await dialog.getByRole('button', { name: `Remove the substitute ${LONG_NAME}` }).click()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(await stored(page)).toEqual([[[names[1], 200, 'mL']], []])
  expect((await recipe(page)).recipeIngredients.map(({ id }) => id)).toEqual(lineIds)

  // The open recipe shows what was saved; the swap writes nothing.
  const panel = page.locator('#recipePanel')
  const writes: string[] = []
  page.on('request', request => { if (request.method() !== 'GET') writes.push(request.url()) })
  await panel.getByRole('button', { name: /^Substitutes for/ }).click()
  await panel.getByRole('button', { name: `200 mL ${names[1]}` }).click()
  await expect(panel).toContainText(`Melt 200 mL ${names[1]}, keep ${names[1]} (in place of 50 g ${names[0]}) back.`)
  await checkSurface(page, testInfo, 'recipe-swapped', '#recipePanel')
  await panel.getByRole('button', { name: /As in the recipe/ }).click()
  await expect(panel).toContainText(`Melt 250 g ${names[0]}, keep 50 g ${names[0]} back.`)
  expect(writes).toEqual([])
})

test('long names fit, and a swap ends with the open recipe', async ({ page }, testInfo) => {
  await openRecipe(page, testInfo)
  const panel = page.locator('#recipePanel')
  await panel.getByRole('button', { name: /^Substitutes for/ }).click()
  await panel.getByRole('button', { name: `2 cup ${LONG_NAME}` }).click()
  await checkSurface(page, testInfo, 'recipe-swapped-long', '#recipePanel')
  await panel.getByRole('button', { name: 'Exit recipe panel' }).click()
  await plannerCells(page).filter({ hasText: 'Swaps' }).click()
  await expect(panel).toContainText(`Melt 250 g ${names[0]}`)
  await expect(panel).not.toContainText(LONG_NAME)
})
