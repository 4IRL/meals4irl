import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { openApp, openTab } from './support/app'
import { LONG_NAME, UNBROKEN_NAME, checkSurface, plannerCells, rewriteJson } from './support/surfaces'

// F35 against the real backend: this test writes. It keeps to a week with no seeded meals, and
// empties it again afterwards, so the shared throwaway database ends as seeded.
const WEEK = '2025-10-26'
const SUNDAY_DINNER = 2 // cell order: Breakfast, Lunch, Dinner

type Row = { id: number; date: string; mealOfDay: string; user_id: number; recipe_id: number }

const weekRows = async (request: APIRequestContext): Promise<Row[]> =>
  (await request.get(`/api/meal_plans/?start_date=${WEEK}`)).json()
const dinner = async (request: APIRequestContext) =>
  (await weekRows(request)).filter(row => row.date === WEEK && row.mealOfDay === 'Dinner').map(row => [row.user_id, row.recipe_id])

async function emptyWeek(request: APIRequestContext): Promise<void> {
  for (const { id } of await weekRows(request)) await request.delete(`/api/meal_plan/${id}`)
}

async function openWeek(page: Page): Promise<void> {
  await openApp(page)
  await openTab(page, 'Meals')
  for (let week = 0; week < 3; week++) await page.getByRole('button', { name: 'Next week' }).click()
  await expect(page.getByText('Oct 26–Nov 1', { exact: true })).toBeVisible()
  await expect(page.getByText('Loading meal plans...')).toHaveCount(0)
}

const rowHeights = (page: Page) =>
  page.locator('[data-day-row]').evaluateAll(rows => rows.map(row => Math.round(row.getBoundingClientRect().height)))

test.beforeEach(async ({ request }) => emptyWeek(request))
test.afterEach(async ({ request }) => emptyWeek(request))

test('split a dinner, pick for each person, and share it again', async ({ page, request }, testInfo) => {
  const recipes: { id: number; title: string }[] = await (await request.get('/api/recipes/')).json()
  const [first, second]: { id: number; name: string }[] = await (await request.get('/api/users/')).json()
  const pick = async (person: string, title: string) => {
    await page.getByTitle(`${person}: Add Meal`, { exact: true }).click()
    await expect(page.locator('#mealSelectionPanel')).toContainText(`Sunday's Dinner for ${person}`)
    await page.locator('#MealOptionList').getByText(title, { exact: true }).click()
    await page.getByRole('button', { name: 'Skip' }).click()
  }

  await openWeek(page)
  await plannerCells(page).nth(SUNDAY_DINNER).click()
  await page.getByRole('button', { name: 'Separate Meals' }).click()
  await checkSurface(page, testInfo, 'planner-split-empty')
  await pick(first.name, recipes[0].title)
  await pick(second.name, recipes[1].title)
  await expect(page.getByTitle(`${second.name}: ${recipes[1].title}`)).toBeVisible()
  expect(await dinner(request)).toEqual([[first.id, recipes[0].id], [second.id, recipes[1].id]])
  await checkSurface(page, testInfo, 'planner-split')
  // A split row is as high as the others, so the whole week still fits.
  const heights = await rowHeights(page)
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1)

  await page.getByTitle(`${second.name}: ${recipes[1].title}`).click()
  await expect(page.locator('#recipePanel')).toContainText(`Sunday's Dinner for ${second.name}`)
  await checkSurface(page, testInfo, 'recipe-panel-split', '#recipePanel')
  await page.getByRole('button', { name: 'Change meal' }).click()
  await checkSurface(page, testInfo, 'meal-selection-split', '#mealSelectionPanel')
  await page.getByRole('button', { name: 'Same Meal for Everyone' }).click()
  await checkSurface(page, testInfo, 'same-meal', '[role=alertdialog]')
  await page.getByRole('radio', { name: recipes[1].title }).check()
  await page.getByRole('button', { name: 'Use for everyone' }).click()
  await expect(page.getByTitle(recipes[1].title, { exact: true })).toBeVisible()
  expect(await dinner(request)).toEqual([[first.id, recipes[1].id], [second.id, recipes[1].id]])
})

test('separate meals with long names for three people', async ({ page, request }, testInfo) => {
  const recipes: { id: number }[] = await (await request.get('/api/recipes/')).json()
  const users: { id: number }[] = await (await request.get('/api/users/')).json()
  for (const [i, user] of users.entries()) {
    await request.post('/api/meal_plan', { data: { date: WEEK, mealOfDay: 'Dinner', user_id: user.id, recipe_id: recipes[i].id } })
  }
  await rewriteJson(page, '**/api/recipes/', (all: object[]) => all.map((recipe, i) => ({ ...recipe, title: i % 2 ? UNBROKEN_NAME : LONG_NAME })))
  await rewriteJson(page, '**/api/users/', (all: object[]) => [...all, { id: 99, name: 'Maximiliana' }])
  await openWeek(page)
  await expect(page.getByTitle('Maximiliana: Add Meal')).toBeVisible()
  await checkSurface(page, testInfo, 'planner-split-three')
})
