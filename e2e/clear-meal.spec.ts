import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { openApp, openTab } from './support/app'
import { checkSurface, plannerCells } from './support/surfaces'

// F36 against the real backend: these tests write. They keep to a week with no seeded
// meals, and empty it again afterwards, so the shared throwaway database ends as seeded.
const WEEK = '2025-10-26'
const WEEK_LABEL = 'Oct 26–Nov 1'
const SUNDAY_DINNER = 2 // cell order: Breakfast, Lunch, Dinner

type Row = { id: number; date: string; mealOfDay: string; user_id: number; recipe_id: number; leftover: boolean }
type Recipe = { id: number; title: string }

const allRows = async (request: APIRequestContext): Promise<Row[]> => (await request.get('/api/meal_plans/')).json()
const weekRows = async (request: APIRequestContext): Promise<Row[]> =>
  (await request.get(`/api/meal_plans/?start_date=${WEEK}`)).json()
const slot = async (request: APIRequestContext) =>
  (await weekRows(request)).filter(row => row.date === WEEK && row.mealOfDay === 'Dinner')
const groceries = async (request: APIRequestContext): Promise<unknown> =>
  (await request.get('/api/grocery_items/?include_checked=true')).json()

async function plan(request: APIRequestContext, user_id: number, recipe_id: number, extra: Partial<Row> = {}): Promise<void> {
  const response = await request.post('/api/meal_plan', {
    data: { date: WEEK, mealOfDay: 'Dinner', user_id, recipe_id, leftover: false, ...extra },
  })
  expect(response.ok()).toBeTruthy()
}

async function emptyWeek(request: APIRequestContext): Promise<void> {
  for (const { id } of await weekRows(request)) await request.delete(`/api/meal_plan/${id}`)
}

async function openWeek(page: Page): Promise<void> {
  await openApp(page)
  await openTab(page, 'Meals')
  for (let week = 0; week < 3; week++) await page.getByRole('button', { name: 'Next week' }).click()
  await expect(page.getByText(WEEK_LABEL, { exact: true })).toBeVisible()
  await expect(page.getByText('Loading meal plans...')).toHaveCount(0)
}

async function openDinner(page: Page): Promise<void> {
  await plannerCells(page).nth(SUNDAY_DINNER).click()
  await page.getByRole('button', { name: 'Change meal' }).click()
}

const pick = (page: Page, title: string) => page.locator('#MealOptionList').getByText(title, { exact: true }).click()

let recipes: Recipe[]
let users: { id: number }[]

test.beforeEach(async ({ request }) => {
  recipes = await (await request.get('/api/recipes/')).json()
  users = await (await request.get('/api/users/')).json()
  await emptyWeek(request)
})
test.afterEach(async ({ request }) => emptyWeek(request))

test('swap, clear and undo a planned dinner', async ({ page, request }, testInfo) => {
  const [before, listBefore] = [await allRows(request), await groceries(request)]
  const [first, second] = recipes
  for (const user of users) await plan(request, user.id, first.id)
  await plan(request, users[0].id, first.id, { date: '2025-10-28', mealOfDay: 'Lunch', leftover: true })

  await openWeek(page)
  await openDinner(page)
  await expect(page.getByRole('button', { name: 'Clear Assigned Meal' })).toBeVisible()
  await checkSurface(page, testInfo, 'meal-selection-filled', '#mealSelectionPanel')
  await pick(page, second.title)
  await page.getByRole('button', { name: 'Skip' }).click()
  await expect(plannerCells(page).nth(SUNDAY_DINNER)).toHaveText(second.title)
  expect((await slot(request)).map(row => [row.user_id, row.recipe_id])).toEqual(users.map(user => [user.id, second.id]))

  await openDinner(page)
  await page.getByRole('button', { name: 'Clear Assigned Meal' }).click()
  await expect(page.getByRole('status').getByText(`Cleared Sun 10/26 Dinner: ${second.title}`)).toBeVisible()
  await checkSurface(page, testInfo, 'planner-cleared')
  expect(await slot(request)).toEqual([])

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(plannerCells(page).nth(SUNDAY_DINNER)).toHaveText(second.title)
  expect(await slot(request)).toHaveLength(users.length)

  await openDinner(page)
  await page.getByRole('button', { name: 'Clear Assigned Meal' }).click()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible()
  // Only that dinner is gone: the leftover Lunch, every other week and the grocery list stay.
  expect((await weekRows(request)).map(row => [row.date, row.leftover])).toEqual([['2025-10-28', true]])
  const ids = new Set(before.map(row => row.id))
  expect((await allRows(request)).filter(row => ids.has(row.id))).toEqual(before)
  expect(await groceries(request)).toEqual(listBefore)
})

test('clear a planned dinner from its recipe', async ({ page, request }, testInfo) => {
  const [first] = recipes
  for (const user of users) await plan(request, user.id, first.id)
  await openWeek(page)
  await plannerCells(page).nth(SUNDAY_DINNER).click()
  await expect(page.getByRole('button', { name: 'Clear Assigned Meal' })).toBeVisible()
  await checkSurface(page, testInfo, 'recipe-panel-planned', '#recipePanel')
  await page.getByRole('button', { name: 'Clear Assigned Meal' }).click()

  await expect(page.getByRole('status').getByText(`Cleared Sun 10/26 Dinner: ${first.title}`)).toBeVisible()
  await expect(page.locator('#recipePanel')).toHaveCount(0)
  expect(await slot(request)).toEqual([])
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(plannerCells(page).nth(SUNDAY_DINNER)).toHaveText(first.title)
  expect(await slot(request)).toHaveLength(users.length)
})

test('undo of a stacked dinner keeps the order of its picks', async ({ page, request }) => {
  const [first, second] = recipes
  for (const recipe of [first, second, second]) for (const user of users) await plan(request, user.id, recipe.id)
  const byId = (rows: Row[]) => rows.sort((a, b) => a.id - b.id).map(row => [row.user_id, row.recipe_id])
  const planned = byId(await slot(request))
  await openWeek(page)
  // Several rounds: rows sent together land in the right order now and then.
  for (let round = 0; round < 3; round++) {
    await openDinner(page)
    await page.getByRole('button', { name: 'Clear Assigned Meal' }).click()
    const undo = page.getByRole('button', { name: 'Undo' })
    await expect(undo).toBeFocused()
    await undo.click()
    await expect(undo).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect(byId(await slot(request))).toEqual(planned)
    await expect(plannerCells(page).nth(SUNDAY_DINNER)).toHaveText(first.title)
  }
})

test('a swap that fails for one person puts the old meal back', async ({ page, request }, testInfo) => {
  const [first, second] = recipes
  for (const user of users) await plan(request, user.id, first.id)
  const planned = await slot(request)
  await openWeek(page)
  await openDinner(page)
  // Refuses the first save of one row only, so putting the meal back can work.
  await page.route(`**/api/meal_plan/${planned[1].id}`, route => route.abort(), { times: 1 })
  await pick(page, second.title)

  await expect(page.getByRole('alert')).toHaveText(`Couldn't save the meal. Sun 10/26 Dinner is still ${first.title}.`)
  await checkSurface(page, testInfo, 'meal-selection-error', '#mealSelectionPanel')
  expect(await slot(request)).toEqual(planned)
})

test('a dinner swapped on another device is shown, not overwritten', async ({ page, request }) => {
  const [first, second, third] = recipes
  for (const user of users) await plan(request, user.id, first.id)
  await openWeek(page)
  await openDinner(page)
  for (const { id } of await slot(request)) await request.put(`/api/meal_plan/${id}`, { data: { recipe_id: second.id } })
  await page.getByRole('button', { name: 'Clear Assigned Meal' }).click()

  await expect(page.getByRole('alert')).toContainText(`It is now ${second.title}.`)
  expect((await slot(request)).map(row => row.recipe_id)).toEqual(users.map(() => second.id))
  await pick(page, third.title)
  await expect.poll(async () => (await slot(request)).map(row => row.recipe_id)).toEqual(users.map(() => third.id))
})
