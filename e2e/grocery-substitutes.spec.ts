import { expect, test, type Page } from '@playwright/test'
import { openApp } from './support/app'
import { expectCleanLayout } from './support/layout'

// F41 against the real backend: this test writes. It plans in the real current week, which the seed
// leaves empty, and afterwards removes what it added and generates the seeded week's list again.
const SEEDED_WEEK = '2025-10-05'

const made: string[] = []

const call = async <T>(page: Page, method: string, path: string, data?: unknown): Promise<T> => {
  const response = await page.request.fetch(`/api${path}`, { method, data })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return response.json() as Promise<T>
}
/** Creates a row and has it deleted after the test, the newest first. */
const create = async (page: Page, kind: string, data: object): Promise<number> => {
  const { id } = await call<{ id: number }>(page, 'POST', `/${kind}`, data)
  made.unshift(`/${kind}/${id}`)
  return id
}

test.afterEach(async ({ page }) => {
  // Recipes before ingredients: a used ingredient cannot be deleted.
  for (const path of made.splice(0)) await call(page, 'DELETE', path)
  await call(page, 'POST', `/grocery_items/generate?start_date=${SEEDED_WEEK}&take_off=true`)
})

test('a substitute in the pantry is named beside the ingredient to buy', async ({ page }, testInfo) => {
  await openApp(page)
  const users = await call<{ id: number }[]>(page, 'GET', '/users/')
  const kinds = await call<{ id: number }[]>(page, 'GET', '/recipe_kinds/')
  const ids: number[] = []
  for (const name of ['e2e butter', 'e2e olive oil', 'e2e milk']) ids.push(await create(page, 'ingredient', { name }))
  const [butter, oil, milk] = ids
  const now = new Date()
  const plan = async (title: string, mealOfDay: string, recipeIngredients: object[]) => {
    const recipe_id = await create(page, 'recipe', { title, recipe_kind_id: kinds[0].id, recipeIngredients })
    await create(page, 'meal_plan', { date: now.toLocaleDateString('en-CA'), mealOfDay, recipe_id, user_id: users[0].id })
  }
  const withOil = { order: 0, ingredient_id: butter, qty: 100, unit: 'g', substitutes: [{ substitute_id: oil, qty: 75, unit: 'mL' }] }
  await plan('e2e pancakes', 'Lunch', [withOil])
  await plan('e2e pie', 'Dinner', [{ order: 0, ingredient_id: milk, qty: 200, unit: 'mL' }])
  const product = await create(page, 'product', { name: 'e2e oil', containerSize: 500, containerUnit: 'mL', ingredient_id: oil })
  await create(page, 'pantry_item', { product_id: product, qty: 1, lastStocked: now.toLocaleDateString('en-CA') })

  // The backend uses the real date, so here the browser does too.
  await page.clock.setFixedTime(now)
  await page.reload()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Meals' }).click()
  await page.getByRole('button', { name: 'Generate grocery list' }).click()

  const notice = page.getByRole('region', { name: 'Grocery list generated' })
  const advice = notice.getByText('You have e2e olive oil, which can replace the e2e butter in e2e pancakes (75 mL for 100 g). '
    + 'Then you need not buy e2e butter for these meals.')
  await expect(advice).toBeVisible()
  await expect(notice).toBeFocused()
  // The butter is on the list all the same; whether to buy it is the user's choice.
  await expect(page.getByRole('button', { name: 'Edit quantity of e2e butter: 100 g' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('groceries-substitute.png'), fullPage: true })
  await expectCleanLayout(page, `Substitute advice on ${testInfo.project.name}`)

  await page.getByRole('button', { name: 'Delete e2e butter' }).click()
  await expect(advice).toBeHidden()
})
