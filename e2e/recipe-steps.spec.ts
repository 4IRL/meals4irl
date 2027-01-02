import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { openApp, openTab } from './support/app'
import { checkSurface, LONG_NAME, plannerCells } from './support/surfaces'

// The step editor (F39) against the real backend. Each test makes its own recipe, which stays in the
// throwaway database, and plans it two weeks after the seeded week until it ends.

const DIALOG = '[role=dialog]'
type Segment = { t: 'text'; v: string } | { t: 'ref'; ri_id: number; qty: number | null; unit: string | null }
type Line = { id: number; ingredient_id: number; qty: number; unit: string }
type Saved = { id: number; recipeIngredients: (Line & { ingredient: { name: string } })[]; instructions: { content: Segment[] }[] }

let recipeId = 0
let planId = 0
let names: string[] = []

const call = async <T>(page: Page, method: string, path: string, data?: unknown): Promise<T> => {
  const response = await page.request.fetch(`/api${path}`, { method, data })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return response.json() as Promise<T>
}
/** The stored steps in words, "[1 50 g]" for a mention of the second ingredient with its own amount. */
const storedSteps = async (page: Page): Promise<string[]> => {
  const { recipeIngredients, instructions } = await call<Saved>(page, 'GET', `/recipe/${recipeId}`)
  return instructions.map(({ content }) => content.map(segment => {
    if (segment.t === 'text') return segment.v
    const name = recipeIngredients.find(({ id }) => id === segment.ri_id)!.ingredient.name
    return `[${[names.indexOf(name), ...(segment.qty === null ? [] : [segment.qty, segment.unit])].join(' ')}]`
  }).join(''))
}
const putCursor = (field: Locator, place: number) =>
  field.evaluate((element: HTMLTextAreaElement, at) => { element.focus(); element.setSelectionRange(at, at) }, place)

async function openEditor(page: Page, testInfo: TestInfo) {
  const tag = `${testInfo.project.name} ${testInfo.testId} ${testInfo.repeatEachIndex}`
  names = [`plum ${tag}`, `${LONG_NAME} ${tag}`]
  const ids: number[] = []
  for (const name of names) ids.push((await call<{ id: number }>(page, 'POST', '/ingredient', { name })).id)
  const users = await call<{ id: number }[]>(page, 'GET', '/users/')
  const kinds = await call<{ id: number }[]>(page, 'GET', '/recipe_kinds/')
  recipeId = (await call<Saved>(page, 'POST', '/recipe', {
    title: `Steps ${tag}`,
    recipe_kind_id: kinds[0].id,
    recipeIngredients: [
      { ingredient_id: ids[0], order: 0, qty: 250, unit: 'g' },
      { ingredient_id: ids[1], order: 1, qty: 1, unit: 'cup' },
    ],
    instructions: [
      { order: 0, content: [{ t: 'text', v: 'Heat the oven.' }] },
      { order: 1, content: [
        { t: 'text', v: 'Stew ' }, { t: 'ref', ingredient_index: 0, qty: null, unit: null }, { t: 'text', v: ' slowyl. Then cool.' },
      ] },
      { order: 2, content: [{ t: 'text', v: 'Add ' }, { t: 'ref', ingredient_index: 1, qty: 50, unit: 'g' }, { t: 'text', v: ' and eat.' }] },
    ],
  })).id
  planId = (await call<{ id: number }>(page, 'POST', '/meal_plan', {
    date: '2025-10-19', mealOfDay: 'Breakfast', recipe_id: recipeId, user_id: users[0].id,
  })).id
  await openApp(page)
  await openTab(page, 'Meals')
  await page.getByRole('button', { name: 'Next week' }).click()
  await page.getByRole('button', { name: 'Next week' }).click()
  await plannerCells(page).filter({ hasText: 'Steps' }).click()
  await page.getByRole('button', { name: 'Edit recipe' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit Recipe' })
  await expect(dialog.getByRole('button', { name: 'Add step' })).toBeVisible()
  const rows = dialog.getByRole('list', { name: 'Instructions' }).locator(':scope > li')
  return { dialog, rows, openStep: (index: number) => rows.nth(index).getByRole('button', { expanded: false }).first().click() }
}

test.afterEach(async ({ page }) => {
  await call(page, 'DELETE', `/meal_plan/${planId}`)
})

test('a typo is fixed, a step is split, moved and added, and an ingredient mentioned, in one save', async ({ page }, testInfo) => {
  test.slow()
  const { dialog, rows, openStep } = await openEditor(page, testInfo)
  await checkSurface(page, testInfo, 'recipe-steps', DIALOG)

  await openStep(1)
  const text = dialog.getByLabel('Text of step 2')
  const words = await text.inputValue()
  await putCursor(text, words.indexOf('slowyl') + 6)
  for (const key of ['Backspace', 'Backspace', 'l', 'y']) await page.keyboard.press(key)
  await expect(text).toHaveValue(words.replace('slowyl', 'slowly'))
  await checkSurface(page, testInfo, 'recipe-step-open', DIALOG)
  // Tapping the button takes the focus; the cursor's place stays.
  await putCursor(text, words.indexOf('Then'))
  await dialog.getByRole('button', { name: 'Split step 2 at the cursor' }).click()
  await expect(rows).toHaveCount(4)
  await dialog.getByRole('button', { name: 'Done' }).click()
  await dialog.getByRole('button', { name: 'Move step 1 down' }).click()
  await expect(dialog.getByRole('button', { name: 'Move step 2 down' })).toBeFocused()

  await dialog.getByRole('button', { name: 'Add step' }).click()
  await expect(dialog.getByLabel('Text of step 5')).toBeFocused()
  await page.keyboard.type('Serve with')
  await dialog.getByRole('button', { name: 'Mention an ingredient' }).click()
  await checkSurface(page, testInfo, 'recipe-step-mention', DIALOG)
  await dialog.getByRole('group', { name: 'Ingredient to mention' }).getByRole('button', { name: /plum/ }).click()
  await page.keyboard.type(' on top')
  await dialog.getByRole('button', { name: 'Amounts' }).click()
  await dialog.getByLabel('Amount', { exact: true }).fill('20')
  await checkSurface(page, testInfo, 'recipe-step-amounts', DIALOG)

  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(await storedSteps(page)).toEqual([
    'Stew [0] slowly.', 'Heat the oven.', 'Then cool.', 'Add [1 50 g] and eat.', 'Serve with [0 20 g] on top',
  ])
  // The open recipe shows it at once, its canonical view included.
  await expect(page.locator('#recipePanel')).toContainText('slowly.')
  await page.getByRole('button', { name: 'Show canonical view' }).click()
  await expect(page.locator('#recipePanel pre')).toContainText('on top')
})

test('an ingredient is removed and its step keeps the words', async ({ page }, testInfo) => {
  const { dialog, rows } = await openEditor(page, testInfo)
  await dialog.getByRole('list', { name: 'Ingredients' }).getByRole('button', { expanded: false }).first().click()
  await dialog.getByRole('button', { name: /^Remove/ }).click()
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('Step 2 will still name it, as plain words.')
  await question.getByRole('button', { name: 'Remove' }).click()
  await expect(rows.nth(1)).toContainText(`Stew 250 g ${names[0]} slowyl`)
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect((await storedSteps(page))[1]).toBe(`Stew 250 g ${names[0]} slowyl. Then cool.`)
})

test('steps changed on another device are shown before they are replaced', async ({ page }, testInfo) => {
  const { dialog, openStep } = await openEditor(page, testInfo)
  const { recipeIngredients, instructions } = await call<Saved>(page, 'GET', `/recipe/${recipeId}`)
  const lines = recipeIngredients.map(({ id, ingredient_id, qty, unit }) => ({ id, ingredient_id, qty, unit }))
  await call(page, 'PUT', `/recipe/${recipeId}`, {
    recipeIngredients: lines, recipeIngredientsBase: lines,
    instructions: [{ content: [{ t: 'text', v: 'Order a pizza.' }] }],
    instructionsBase: instructions.map(({ content }) => ({ content })),
  })
  await openStep(0)
  await dialog.getByLabel('Text of step 1').fill('Heat the oven to 200.')
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  const stored = dialog.getByRole('group', { name: 'Stored steps' })
  await expect(stored).toContainText('Order a pizza.')
  await checkSurface(page, testInfo, 'recipe-steps-conflict', DIALOG)
  expect(await storedSteps(page)).toEqual(['Order a pizza.'])

  // The answer to the next save is lost; it is stored once and nothing else is.
  let online = false
  await page.route(`**/api/recipe/${recipeId}`, async route => {
    if (online) return route.continue()
    if (route.request().method() === 'PUT') await route.fetch()
    await route.abort()
  })
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('may be stored or not')
  online = true
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(await storedSteps(page)).toEqual(['Heat the oven to 200.', 'Stew [0] slowyl. Then cool.', 'Add [1 50 g] and eat.'])
})
