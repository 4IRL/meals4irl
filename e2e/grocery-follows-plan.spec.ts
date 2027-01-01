import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { openApp } from './support/app'
import { expectCleanLayout } from './support/layout'

// F55 against the real backend: this test writes. It plans in the real current weeks, which the seed
// leaves empty, and afterwards removes its meals and recipe and generates the seeded week's list again.
const SEEDED_WEEK = '2025-10-05'
const INGREDIENT = 'e2e semolina'

let recipeId: number
let ingredientId: number
const mealIds: number[] = []

const post = async (request: APIRequestContext, path: string, data: object): Promise<{ id: number }> => {
  const response = await request.post(`/api/${path}`, { data })
  expect(response.ok(), await response.text()).toBeTruthy()
  return response.json()
}

/** The Saturday `weeks` from now: never past on the day the test runs. */
const saturday = (weeks: number): string => {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + 6 + 7 * weeks)
    .toLocaleDateString('en-CA')
}

test.beforeEach(async ({ request }) => {
  ingredientId = (await post(request, 'ingredient', { name: INGREDIENT })).id
  const kinds: { id: number }[] = await (await request.get('/api/recipe_kinds/')).json()
  recipeId = (await post(request, 'recipe', {
    title: 'e2e gnocchi',
    recipe_kind_id: kinds[0].id,
    recipeIngredients: [{ ingredient_id: ingredientId, qty: 200, unit: 'g', order: 0 }],
  })).id
  const users: { id: number }[] = await (await request.get('/api/users/')).json()
  for (const weeks of [0, 1]) {
    mealIds.push((await post(request, 'meal_plan', {
      date: saturday(weeks), mealOfDay: 'Dinner', user_id: users[0].id, recipe_id: recipeId,
    })).id)
  }
})

test.afterEach(async ({ request }) => {
  for (const id of mealIds.splice(0)) await request.delete(`/api/meal_plan/${id}`)
  await request.delete(`/api/recipe/${recipeId}`)
  await request.post(`/api/grocery_items/generate?start_date=${SEEDED_WEEK}&take_off=true`)
  await request.delete(`/api/ingredient/${ingredientId}`)
})

/** Generates the week `weeks` from now, as a user does, and returns the notice. */
async function generate(page: Page, weeks: number) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Meals' }).click()
  const thisWeek = page.getByRole('button', { name: 'This week' })
  if (await thisWeek.isVisible()) await thisWeek.click()
  for (let step = 0; step < weeks; step++) await page.getByRole('button', { name: 'Next week' }).click()
  await page.getByRole('button', { name: 'Generate grocery list' }).click()
  const notice = page.getByRole('region', { name: 'Grocery list generated' })
  await expect(notice).toBeVisible()
  return notice
}

test('two weeks both count, and a cleared meal comes off the list', async ({ page, request }, testInfo) => {
  await openApp(page)
  // The backend uses the real date, so here the browser does too.
  await page.clock.setFixedTime(new Date())
  await page.reload()

  const amount = (text: string) =>
    expect(page.getByRole('button', { name: `Edit quantity of ${INGREDIENT}: ${text}` })).toBeVisible()
  await generate(page, 0)
  await amount('200 g')
  await expect(await generate(page, 1)).toContainText('including what is left of this week')
  await amount('400 g')
  await generate(page, 0)
  await amount('400 g')
  await expect(page.getByText(/^Nothing more to add for the meals of /)).toBeVisible()

  await request.delete(`/api/meal_plan/${mealIds[1]}`)
  let notice = await generate(page, 0)
  await expect(notice.getByText(`Lowered: ${INGREDIENT} from 400 g to 200 g`)).toBeVisible()
  await amount('200 g')

  await request.delete(`/api/meal_plan/${mealIds[0]}`)
  await post(request, 'grocery_item', { ingredient_id: ingredientId, qty: 300, unit: 'g' })
  notice = await generate(page, 0)
  await expect(notice.getByText(/^No planned meal needs these/)).toContainText(`${INGREDIENT} (300 g)`)
  await amount('300 g')
  await page.screenshot({ path: testInfo.outputPath('groceries-not-needed.png'), fullPage: true })
  await expectCleanLayout(page, `Generate notices on ${testInfo.project.name}`)
})
