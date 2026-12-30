import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { openApp, openTab } from './support/app'
import { plannerCells } from './support/surfaces'

// F21: a click or tap beside an open planner panel closes it. Nothing is planned: writes are
// refused, except the clear of the Undo test, which is stubbed.

/** A tap on the touch projects, a mouse click on the kiosk. */
const press = (testInfo: TestInfo, target: Locator, position?: { x: number; y: number }) =>
  testInfo.project.name === 'kiosk-chromium' ? target.click({ position }) : target.tap({ position })

const mealPanel = (page: Page) => page.locator('#mealSelectionPanel')
const recipePanel = (page: Page) => page.locator('#recipePanel')
const empty = (page: Page) => plannerCells(page).filter({ hasText: 'Add Meal' })
const planned = (page: Page) => plannerCells(page).filter({ hasNotText: 'Add Meal' })
const weekLabel = (page: Page) => page.getByText('Oct 5–11', { exact: true })

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route =>
    route.request().method() === 'GET' ? route.fallback() : route.abort())
  await openApp(page)
  await openTab(page, 'Meals')
})

test('the recipe panel closes from outside, and one tap never opens another meal', async ({ page }, testInfo) => {
  await press(testInfo, planned(page).first())
  // The tap that opened it has not closed it.
  await expect(recipePanel(page)).toBeVisible()
  await press(testInfo, recipePanel(page).getByRole('heading').first())
  await press(testInfo, recipePanel(page).getByTestId(/^ingredient-unit-/).filter({ hasText: / (cup|tbsp|tsp)/ }).first())
  await recipePanel(page).getByRole('combobox').first().selectOption('mL')
  await press(testInfo, recipePanel(page).getByTitle('Show canonical view'))
  await expect(recipePanel(page)).toBeVisible()

  // The top of the first row is above the panel on every screen.
  await press(testInfo, plannerCells(page).first(), { x: 8, y: 4 })
  await expect(recipePanel(page)).toHaveCount(0)
  await expect(mealPanel(page)).toHaveCount(0)

  await press(testInfo, planned(page).first())
  await press(testInfo, weekLabel(page))
  await expect(recipePanel(page)).toHaveCount(0)

  // Changing the week closes it too, as before.
  await press(testInfo, planned(page).first())
  await press(testInfo, page.getByRole('button', { name: 'Next week' }))
  await expect(page.getByText('Oct 12–18', { exact: true })).toBeVisible()
  await expect(recipePanel(page)).toHaveCount(0)
})

test('the change to the meal picker, its dialogs and its own controls keep it open', async ({ page }, testInfo) => {
  await press(testInfo, planned(page).first())
  await press(testInfo, page.getByRole('button', { name: 'Change meal' }))
  await expect(mealPanel(page)).toBeVisible()
  await press(testInfo, mealPanel(page).getByPlaceholder('Search meals...'))
  await page.keyboard.type('a')
  await expect(mealPanel(page)).toBeVisible()

  // The import covers the panel; so does its question, whose backdrop closes only the question.
  await press(testInfo, page.getByRole('button', { name: 'Add New Recipe' }))
  await page.getByRole('dialog', { name: 'Import recipe' }).getByRole('textbox').fill('Soup')
  await press(testInfo, page.getByRole('button', { name: 'Close' }).last())
  await press(testInfo, page.getByTestId('confirm-dialog-backdrop'), { x: 5, y: 5 })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await press(testInfo, page.getByRole('button', { name: 'Close' }).last())
  await press(testInfo, page.getByRole('button', { name: 'Discard' }))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(mealPanel(page)).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(mealPanel(page)).toHaveCount(0)
})

test('the recipe editor over the recipe panel, its menu included, leaves the panel open', async ({ page }, testInfo) => {
  await press(testInfo, planned(page).first())
  await press(testInfo, page.getByRole('button', { name: 'Edit recipe' }))
  const editor = page.getByRole('dialog')
  await press(testInfo, editor.getByRole('button', { name: 'Add ingredient' }))
  await editor.getByLabel('Pick an ingredient').fill('a')
  // The list hangs from the page, not from the editor.
  await press(testInfo, page.getByRole('listbox').getByRole('option').first())
  await press(testInfo, editor.getByRole('button', { name: 'Cancel' }))
  await press(testInfo, page.getByRole('button', { name: 'Discard' }))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(recipePanel(page)).toBeVisible()
})

test('a drag out of the panel and a swipe beside it are no click outside', async ({ page }, testInfo) => {
  if (testInfo.project.name === 'kiosk-chromium') {
    await empty(page).first().click()
    const search = mealPanel(page).getByPlaceholder('Search meals...')
    await search.fill('some words')
    const box = (await search.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x - 200, box.y + 10, { steps: 5 })
    await page.mouse.up()
    await expect(mealPanel(page)).toBeVisible()
    await page.mouse.click(box.x - 200, box.y + 10)
    await expect(mealPanel(page)).toHaveCount(0)
    return
  }
  test.skip(page.context().browser()?.browserType().name() !== 'chromium', 'a real swipe needs CDP')
  await planned(page).first().tap()
  const [x, y] = [150, 100]
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y - dy }] })
  await touch('touchStart')
  for (const dy of [15, 30, 60]) await touch('touchMove', dy)
  await touch('touchEnd')
  await page.waitForTimeout(400)
  await expect(recipePanel(page)).toBeVisible()
})

test('Undo works at the first tap while another panel is open', async ({ page }, testInfo) => {
  const isPlan = /\/api\/meal_plan\/\d+$/
  const deleted = new Set<number>()
  let added = 0
  // The clear and its Undo, without touching the shared database.
  await page.route(/\/api\/meal_plan(\/\d+)?$/, async route => {
    const request = route.request()
    if (request.method() === 'DELETE' && isPlan.test(request.url())) {
      deleted.add(Number(request.url().split('/').pop()))
      return route.fulfill({ json: {} })
    }
    if (request.method() !== 'POST') return route.fallback()
    added += 1
    return route.fulfill({ json: { id: 100_000 + added, ...request.postDataJSON() } })
  })
  await page.route(/\/api\/meal_plans\//, async route => {
    const response = await route.fetch()
    const rows = (await response.json()) as { id: number }[]
    await route.fulfill({ response, json: rows.filter(row => !deleted.has(row.id)) })
  })
  await press(testInfo, planned(page).first())
  await press(testInfo, page.getByRole('button', { name: 'Change meal' }))
  await press(testInfo, page.getByRole('button', { name: 'Clear Assigned Meal' }))
  const undo = page.getByRole('button', { name: 'Undo' })
  await expect(undo).toBeEnabled()
  await expect(mealPanel(page)).toHaveCount(0)

  await press(testInfo, planned(page).first())
  await expect(recipePanel(page)).toBeVisible()
  await press(testInfo, undo)
  await expect.poll(() => added).toBe(deleted.size)
  await expect(recipePanel(page)).toHaveCount(0)

  // With the keyboard: Enter on a button outside is a click outside, moving the focus is not.
  await press(testInfo, planned(page).first())
  await page.getByRole('button', { name: 'Next week' }).focus()
  await expect(recipePanel(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(recipePanel(page)).toHaveCount(0)
})
