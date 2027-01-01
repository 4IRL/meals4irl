import { expect, test, type Page } from '@playwright/test'
import { openApp, openTab } from './support/app'
import {
  LONG_NAME,
  UNBROKEN_NAME,
  checkSurface,
  plannerCells,
  rewriteJson,
  stubCamera,
  stubWrite,
} from './support/surfaces'

// Every screen, panel and dialog outside the Pantry and Utilities rows (F47),
// with worst-case text. API responses are rewritten and writes are answered
// here, so the shared throwaway database is never changed.

const DIALOG = '[role=dialog]'
const ALERT_DIALOG = '[role=alertdialog]'
// The full-screen scan and add flow has no dialog role.
const SCAN = '.fixed.inset-0'
const KNOWN_BARCODE = '036200002506'

type Named = { id: number; name: string }

const lengthen = <T extends Named>(items: T[]): T[] =>
  items.map((item, index) => ({ ...item, name: index % 2 ? UNBROKEN_NAME : LONG_NAME }))

async function useLongRecipes(page: Page): Promise<void> {
  await rewriteJson(page, '**/api/recipes/', (recipes: { title: string }[]) =>
    recipes.map((recipe, index) => ({
      ...recipe,
      title: [recipe.title, LONG_NAME, UNBROKEN_NAME][index % 3],
    })),
  )
  await rewriteJson(page, /\/api\/recipe\/\d+$/, (recipe: { title: string }) => ({
    ...recipe,
    title: LONG_NAME,
  }))
}

async function useStores(page: Page): Promise<void> {
  await rewriteJson(page, '**/api/stores/', () => [
    { id: 1, name: LONG_NAME, color: '#2e7d32' },
    { id: 2, name: UNBROKEN_NAME, color: '#c62828' },
    { id: 3, name: 'Costco', color: '#1565c0' },
  ])
}

/** All seven days are on screen without scrolling, in rows of one height. */
async function expectWholeWeek(page: Page): Promise<void> {
  const { rows, bottom, scrolls } = await page.locator('#mealPlanContainer').evaluate(container => ({
    rows: [...container.querySelectorAll('[data-day-row]')].map(row => row.getBoundingClientRect()),
    bottom: container.getBoundingClientRect().bottom,
    scrolls: container.scrollHeight > container.clientHeight + 1,
  }))
  expect(rows).toHaveLength(7)
  expect(scrolls).toBe(false)
  for (const row of rows) {
    expect(row.bottom).toBeLessThanOrEqual(bottom + 1)
    expect(Math.abs(row.height - rows[0].height)).toBeLessThanOrEqual(1)
  }
}

test('Planner grid', async ({ page }, testInfo) => {
  await useLongRecipes(page)
  await openApp(page)
  await openTab(page, 'Meals')
  await checkSurface(page, testInfo, 'planner')
  await expectWholeWeek(page)

  // The week selector and the Generate button share one line.
  const middles = await page
    .getByRole('button', { name: /^(Previous week|Next week|Generate grocery list)$/ })
    .evaluateAll(buttons =>
      buttons.map(button => {
        const box = button.getBoundingClientRect()
        return Math.round((box.top + box.bottom) / 2)
      }),
    )
  expect(middles).toHaveLength(3)
  expect(new Set(middles).size).toBe(1)

  // The navigation bar is under the content on a phone, above it on the kiosk.
  const navigation = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!
  const { width, height } = page.viewportSize()!
  if (width < 1024) expect(navigation.y + navigation.height).toBeCloseTo(height, 0)
  else expect(navigation.y).toBe(0)

  await page.locator('#mealsHeader').getByText('Breakfast').click()
  await page.locator('#mealsHeader').getByText('Days').click()
  await checkSurface(page, testInfo, 'planner-collapsed')

  await page.getByRole('button', { name: 'Next week' }).click()
  await expect(page.getByRole('button', { name: 'This week' })).toBeVisible()
  await expect(page.getByText('Loading meal plans...')).toHaveCount(0)
  await checkSurface(page, testInfo, 'planner-other-week')
  await expectWholeWeek(page)

  // A week across two months has the longest label.
  await page.getByRole('button', { name: 'Previous week' }).click()
  await page.getByRole('button', { name: 'Previous week' }).click()
  await expect(page.getByText('Sep 28–Oct 4', { exact: true })).toBeVisible()
  await expect(page.getByText('Loading meal plans...')).toHaveCount(0)
  await checkSurface(page, testInfo, 'planner-two-months')
  await expectWholeWeek(page)
})

test('Planner errors', async ({ page }, testInfo) => {
  await openApp(page)
  await openTab(page, 'Meals')
  await page.route(/\/api\/(meal_plans\/|recipes\/|grocery_items\/generate)/, route =>
    route.fulfill({ status: 500, json: { detail: LONG_NAME } }),
  )
  await page.getByRole('button', { name: 'Generate grocery list' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await checkSurface(page, testInfo, 'planner-generate-error')
  await page.getByRole('button', { name: 'Next week' }).click()
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
  await checkSurface(page, testInfo, 'planner-load-error')
})

test('Meal selection panel and leftovers', async ({ page }, testInfo) => {
  await rewriteJson(page, '**/api/recipes/', (recipes: { id: number; title: string }[]) =>
    Array.from({ length: 30 }, (_, index) => ({
      ...recipes[index % recipes.length],
      // Real ids first: the first meal is picked below.
      id: index < recipes.length ? recipes[index].id : 9000 + index,
      title: [`Recipe ${index}`, LONG_NAME, UNBROKEN_NAME][index % 3],
    })),
  )
  // The planner reads the slot again after a pick, so the stubbed rows must be in its answer.
  const planned: object[] = []
  await rewriteJson(page, '**/api/meal_plans/**', (rows: object[]) => [...rows, ...planned])
  await stubWrite(page, 'POST', '**/api/meal_plan', (body: object) => {
    const row = { ...body, id: 9999 + planned.length, leftover: false }
    planned.push(row)
    return row
  })
  await openApp(page)
  await openTab(page, 'Meals')
  // Next week has no meals, so its last cell is an empty dinner.
  await page.getByRole('button', { name: 'Next week' }).click()
  await expect(page.getByText('Loading meal plans...')).toHaveCount(0)
  await plannerCells(page).last().click()
  await expect(page.getByText('Select a Meal for')).toBeVisible()
  await checkSurface(page, testInfo, 'meal-selection', '#mealSelectionPanel')

  // Only the list scrolls: its buttons stay at the bottom, however many recipes there are.
  const scroll = await page.locator('#MealOptionList').evaluate(list => {
    list.scrollTop = list.scrollHeight
    return { list: list.scrollTop, panel: list.parentElement!.scrollHeight - list.parentElement!.clientHeight }
  })
  expect(scroll.list).toBeGreaterThan(0)
  expect(scroll.panel).toBeLessThanOrEqual(0)
  await expect(page.locator('#MealOptionList > *').last()).toBeInViewport({ ratio: 0.99 })
  for (const name of ['Add New Recipe', 'Separate Meals']) {
    await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 0.99 })
  }
  await checkSurface(page, testInfo, 'meal-selection-scrolled', '#mealSelectionPanel')

  await page.locator('#MealOptionList > *').first().click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await checkSurface(page, testInfo, 'leftover-offer', ALERT_DIALOG)
})

test('Recipe panel and recipe modals', async ({ page }, testInfo) => {
  await useLongRecipes(page)
  await openApp(page)
  await openTab(page, 'Meals')
  await plannerCells(page).filter({ hasNotText: 'Add Meal' }).first().click()
  await expect(page.locator('[data-testid^=ingredient-unit-]').first()).toBeVisible()
  await checkSurface(page, testInfo, 'recipe-panel', '#recipePanel')

  await page.locator('[data-testid^=ingredient-unit-]').first().click()
  await checkSurface(page, testInfo, 'recipe-panel-units', '#recipePanel')

  await page.getByRole('button', { name: 'Show canonical view' }).click()
  await expect(page.locator('#recipePanel pre')).toBeVisible()
  await checkSurface(page, testInfo, 'recipe-panel-canonical', '#recipePanel')

  await page.getByRole('button', { name: 'Edit recipe' }).click()
  await expect(page.getByRole('button', { name: 'Add ingredient' })).toBeVisible()
  await checkSurface(page, testInfo, 'recipe-edit', DIALOG)
  await page.getByLabel('Recipe Title').fill('')
  await page.getByRole('button', { name: 'Save' }).click()
  await checkSurface(page, testInfo, 'recipe-edit-error', DIALOG)
})

test('Groceries', async ({ page }, testInfo) => {
  await useStores(page)
  const products = (items: Named[]) =>
    lengthen(items).map((item, index) => ({ ...item, store_id: index + 1, storeOrder: index }))
  await rewriteJson(page, '**/api/products/', products)
  await rewriteJson(page, '**/api/grocery_items/', (lines: { id: number }[]) => [
    ...lines,
    ...[0, 1, 2].map(index => ({
      id: 900 + index,
      product_id: 900 + index,
      ingredient_id: null,
      qty: 12,
      unit: null,
      checked: false,
      source: 'manual',
      ingredient: null,
      product: {
        id: 900 + index,
        name: index % 2 ? UNBROKEN_NAME : LONG_NAME,
        brand: 'Ragu',
        containerSize: 24,
        containerUnit: 'fl oz',
        store_id: index + 1,
        storeOrder: index,
      },
    })),
  ])
  await stubWrite(page, 'PUT', '**/api/grocery_item/*', (body: object) => ({ ...body, id: 900 }))
  await openApp(page)
  await openTab(page, 'Groceries')
  await checkSurface(page, testInfo, 'groceries')
  const lastLine = page.getByRole('list', { name: 'Grocery items' }).getByRole('listitem').last()
  await lastLine.scrollIntoViewIfNeeded()
  await expect(lastLine).toBeInViewport({ ratio: 0.99 }) // sub-pixel rounding

  await page.getByLabel('Add an item').fill('s')
  await expect(page.getByRole('list', { name: 'Matches' })).toBeVisible()
  await checkSurface(page, testInfo, 'groceries-add-matches')
  await page.getByRole('list', { name: 'Matches' }).getByText('Ingredient').first().click()
  await checkSurface(page, testInfo, 'groceries-add-picked')
  await page.getByLabel('Add an item').fill('')

  await page.getByRole('button', { name: 'Check off flour' }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'New product' })).toBeVisible()
  await checkSurface(page, testInfo, 'restock', DIALOG)
  await page.getByRole('button', { name: 'New product' }).click()
  await checkSurface(page, testInfo, 'restock-new-product', DIALOG)
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: `Check off ${LONG_NAME}` }).first().click()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible()
  await checkSurface(page, testInfo, 'groceries-undo')
})

test('Grocery list generated from the planner', async ({ page }, testInfo) => {
  await stubWrite(page, 'POST', '**/api/grocery_items/generate*', () => ({
    lines: [],
    lowered: [],
    removed: [],
    notNeeded: [],
    coversFrom: '2025-10-08',
    coversTo: '2025-10-18',
    manualConflicts: [
      { grocery_item_id: 1, product_id: null, ingredient_id: 6, qty: 1, neededQty: 946.36, unit: 'mL' },
    ],
    unresolved: [{ ingredient_id: 8, reason: LONG_NAME }],
    sufficient: false,
    reset: [],
  }))
  await openApp(page)
  await openTab(page, 'Meals')
  await page.getByRole('button', { name: 'Generate grocery list' }).click()
  await expect(page.getByRole('button', { name: 'Dismiss' })).toBeVisible()
  await checkSurface(page, testInfo, 'groceries-generated')
})

test('Scan: camera on and off', async ({ page }, testInfo) => {
  await stubCamera(page, null)
  await openApp(page)
  await openTab(page, 'Pantry')
  await page.getByRole('button', { name: 'Scan Item' }).click()
  await expect(page.getByText('Align the barcode inside the frame')).toBeVisible()
  await checkSurface(page, testInfo, 'scan-camera', SCAN)
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByRole('button', { name: 'Start Camera' })).toBeVisible()
  await checkSurface(page, testInfo, 'scan-camera-off', SCAN)
})

test('Scan: an unknown barcode', async ({ page }, testInfo) => {
  await stubCamera(page, '012345678905')
  await useStores(page)
  await stubWrite(page, 'POST', '**/api/product', (body: object) => ({ ...body, id: 9999 }))
  await stubWrite(page, 'POST', '**/api/pantry_item', (body: object) => ({ ...body, id: 9999 }))
  await openApp(page)
  await openTab(page, 'Pantry')
  await page.getByRole('button', { name: 'Scan Item' }).click()
  await expect(page.getByRole('heading', { name: 'New Product', level: 2 })).toBeVisible()
  await checkSurface(page, testInfo, 'scan-new-product', SCAN)

  // The ingredient list opens over the form, inside the screen.
  await page.getByRole('combobox', { name: 'Ingredient' }).click()
  await expect(page.getByRole('listbox')).toBeVisible()
  await checkSurface(page, testInfo, 'scan-ingredient-list', SCAN)
  await page.getByRole('option', { name: /flour/ }).first().click()
  await page.getByRole('button', { name: 'Save' }).scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'Save' }).click()
  await checkSurface(page, testInfo, 'scan-new-product-error', SCAN)

  await page.getByLabel(/Product Name|^Name/).fill(LONG_NAME)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible()
  await checkSurface(page, testInfo, 'scan-saved', SCAN)
})

test('Scan: a known product', async ({ page }, testInfo) => {
  await stubCamera(page, KNOWN_BARCODE)
  await useStores(page)
  await rewriteJson(page, '**/api/rooms/', lengthen)
  await rewriteJson(page, '**/api/product/by_barcode/*', (product: Named) => ({
    ...product,
    name: LONG_NAME,
    store_id: 2,
  }))
  await rewriteJson(page, '**/api/pantry_items/?*product_id=*', (items: { id: number }[]) => [
    ...items.slice(0, 1),
    ...items.slice(0, 1).map(item => ({ ...item, id: 901, listed: false, qty: 0 })),
  ])
  await openApp(page)
  await openTab(page, 'Pantry')
  await page.getByRole('button', { name: 'Scan Item' }).click()
  await expect(page.getByRole('heading', { name: 'In Pantry' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit product' })).toBeVisible()
  await page.getByRole('button', { name: 'Increase quantity' }).first().click()
  await checkSurface(page, testInfo, 'scan-in-pantry', SCAN)

  await page.getByRole('button', { name: 'Add another' }).click()
  await checkSurface(page, testInfo, 'scan-add-another', SCAN)

  await page.getByLabel('Quantity', { exact: true }).first().fill('0')
  await page.getByRole('button', { name: 'Save quantity' }).click()
  await checkSurface(page, testInfo, 'archive-confirm', ALERT_DIALOG)
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('button', { name: 'Edit product' }).click()
  await checkSurface(page, testInfo, 'scan-edit-product', SCAN)
})

test('Add Item picker', async ({ page }, testInfo) => {
  await rewriteJson(page, '**/api/products/', lengthen)
  await openApp(page)
  await openTab(page, 'Pantry')
  await page.getByRole('button', { name: 'Add Item' }).click()
  await expect(page.getByRole('button', { name: new RegExp(UNBROKEN_NAME) }).last()).toBeVisible()
  await checkSurface(page, testInfo, 'add-item', SCAN)
})

test('Pantry item dialogs', async ({ page }, testInfo) => {
  await stubCamera(page, KNOWN_BARCODE)
  await useStores(page)
  await rewriteJson(page, '**/api/rooms/', lengthen)
  await rewriteJson(page, '**/api/pantry_items/**', (items: { product: object }[]) =>
    items.map(item => ({ ...item, product: { ...item.product, name: LONG_NAME } })),
  )
  await openApp(page)
  await openTab(page, 'Pantry')
  await page.getByRole('button', { name: 'Edit item' }).first().press('Enter')
  await expect(page.getByLabel('Store')).toBeVisible()
  await checkSurface(page, testInfo, 'pantry-edit', DIALOG)
  await page.getByRole('button', { name: 'Close edit modal' }).click()

  await page.getByRole('button', { name: /^Attach barcode: / }).first().press('Enter')
  await expect(page.getByRole('button', { name: /^Move barcode to/ })).toBeVisible()
  await checkSurface(page, testInfo, 'attach-barcode', DIALOG)
})

test('Create modals', async ({ page }, testInfo) => {
  await openApp(page)
  await openTab(page, 'Utilities')
  await page.getByRole('button', { name: /Add.*User/ }).click()
  await checkSurface(page, testInfo, 'user-create', '.fixed.inset-0')
  await page.locator('.fixed.inset-0').getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('button', { name: /Add.*Kind/ }).click()
  await checkSurface(page, testInfo, 'kind-create', '.fixed.inset-0')
  await page.locator('form').getByText('Kind Color').locator('..').locator('[style*=pointer]').click()
  await expect(page.locator('.circle-picker')).toBeVisible()
  // The picker alone: it covers the buttons behind it, as a popover does.
  await checkSurface(page, testInfo, 'kind-create-colors', '.circle-picker')
})
