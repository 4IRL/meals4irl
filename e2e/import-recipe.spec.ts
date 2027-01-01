import { expect, test } from '@playwright/test'
import { openApp, openTab } from './support/app'
import { expectCleanLayout } from './support/layout'
import { checkSurface, plannerCells } from './support/surfaces'

// The whole import flow (F24) against the real parser: paste, settle every flag, save. The recipe
// lands in the throwaway database, under a title and a new ingredient no other project uses.
const recipeText = (spice: string) => `
Serves 4
Video: https://youtu.be/example?si=shared&t=30

Ingredients
Dough
1 1/2 cups (180g) flour, all-purpose, King Arthur Unbleached Extra Long Brand Name
5 tsp salt, kosher

Topping
1 tbsp ${spice}

Instructions
Mix 180g flour with 2 tbsp salt.
Dust with 1/2 cup flour, then add 1 tbsp ${spice}.`

test('a pasted recipe is reviewed and saved', async ({ page }, testInfo) => {
  const title = `Import check ${testInfo.project.name} ${testInfo.repeatEachIndex}`
  // New to the catalog on every project's run.
  const spice = `spice blend ${title}`
  await openApp(page)
  await openTab(page, 'Meals')
  // Next week has no meals, so its last cell is empty and opens the meal panel.
  await page.getByRole('button', { name: 'Next week' }).click()
  await expect(page.getByText('Loading meal plans...')).toHaveCount(0)
  await plannerCells(page).last().click()
  await page.getByRole('button', { name: 'Add New Recipe' }).click()
  const dialog = page.getByRole('dialog', { name: 'Import recipe' })
  await expectCleanLayout(page, 'Import recipe: paste')
  await dialog.getByRole('textbox').fill(title + recipeText(spice))
  await dialog.getByRole('button', { name: 'Read recipe' }).click()

  const review = page.getByRole('dialog', { name: 'Review recipe' })
  await expect(review.getByLabel('Title')).toHaveValue(title)
  await expect(review.getByRole('button', { name: 'Save recipe' })).toBeDisabled()
  await expectCleanLayout(page, 'Import recipe: review')

  // Only the list scrolls: the header and the Save bar stay put when a jump reaches the end.
  await review.getByRole('textbox', { name: 'Notes' }).evaluate(element => element.scrollIntoView())
  await expect(review.getByRole('heading', { name: 'Review recipe' })).toBeInViewport({ ratio: 1 })

  // Buttons are at least 48 px high, except the picker's own small icon.
  const small = await review.locator('button:not(.MuiAutocomplete-popupIndicator)').evaluateAll(buttons =>
    buttons
      .map(button => ({ name: button.textContent, box: button.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 48 || box.height < 48)
      .map(({ name, box }) => `${name} ${Math.round(box.width)}x${Math.round(box.height)}`),
  )
  expect(small, 'buttons under 48x48 px').toEqual([])

  await review.getByLabel('Recipe kind').selectOption({ index: 1 })
  // A brand is moved to the prep note, which leaves an ingredient the seed has.
  await review.getByRole('button', { name: /^Move King Arthur/ }).click()
  // The search list covers that button, so its message leads to the same form, named as in the recipe.
  await review.getByLabel('Pick an ingredient').first().fill('no such thing')
  await page.getByRole('button', { name: /^No such ingredient/ }).click()
  await expect(review.getByLabel('New ingredient name')).toHaveValue(spice)
  await review.getByRole('button', { name: 'Use new ingredient' }).click()
  // The step's tablespoons become an amount in the line's teaspoons.
  await review.getByRole('button', { name: /^Link “2 tbsp salt” to salt/ }).click()
  await review.getByLabel('Amount in this step (tsp)').fill('6')
  // The shared link lost its tracking and nothing else. It is not opened here: no test leaves this machine.
  await expect(review.getByRole('group', { name: 'Link to the video' }).getByRole('link'))
    .toHaveAttribute('href', 'https://youtu.be/example?t=30')
  // Confirm what is left, one at a time: each press turns the button into "Confirmed".
  const confirm = review.getByRole('button', { name: /^(Confirm|Keep as words): /, pressed: false })
  while ((await confirm.count()) > 0) await confirm.first().click()

  await expect(review.getByRole('status')).toHaveText('Ready to save')
  await expectCleanLayout(page, 'Import recipe: ready')
  const posted = page.waitForResponse(response =>
    response.url().endsWith('/api/recipe') && response.request().method() === 'POST')
  await review.getByRole('button', { name: 'Save recipe' }).click()
  const saved = await (await posted).json()

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText(`Saved “${title}”`)).toBeVisible()
  expect(saved.title).toBe(title)
  expect(saved.recipeIngredients).toMatchObject([
    { qty: 180, unit: 'g', modifiers: 'King Arthur Unbleached Extra Long Brand Name' },
    { qty: 5, unit: 'tsp' },
    { qty: 1, unit: 'tbsp', ingredient: { name: spice } },
  ])
  const [flour, salt, blend] = saved.recipeIngredients as { id: number }[]
  const refs = (saved.instructions as { content: { t: string }[] }[]).map(step =>
    step.content.filter(segment => segment.t === 'ref'))
  expect(refs).toMatchObject([
    [{ ri_id: flour.id, qty: null }, { ri_id: salt.id, qty: 6, unit: 'tsp' }],
    [{ ri_id: flour.id, qty: 60, unit: 'g' }, { ri_id: blend.id, qty: null }],
  ])
  expect(saved.notes).toContain('Ingredients for Dough: ')
  expect(saved.notes).toContain('Video: https://youtu.be/example?t=30\n')
  expect(saved.notes).not.toContain('si=')

  // Back in the meal panel, which now offers the recipe.
  const mealPanel = page.locator('#mealSelectionPanel')
  await mealPanel.getByPlaceholder('Search meals...').fill(title)
  await expect(mealPanel.locator('#MealOptionList > *')).toHaveCount(1)
  await mealPanel.getByRole('button', { name: 'Close' }).click()

  // Read the saved recipe in a planned cell's panel, without planning it in the shared database.
  await page.route(/\/api\/recipe\/\d+$/, async route =>
    route.fulfill({ response: await route.fetch({ url: route.request().url().replace(/\d+$/, String(saved.id)) }) }))
  await page.getByRole('button', { name: 'Previous week' }).click()
  await expect(page.getByText('Loading meal plans...')).toHaveCount(0)
  await plannerCells(page).filter({ hasNotText: 'Add Meal' }).first().click()
  const recipePanel = page.locator('#recipePanel')
  const items = recipePanel.getByRole('listitem')
  const steps = items.filter({ hasText: /^(Mix|Dust)/ })
  await expect(steps).toHaveText([
    'Mix 180 g flour with 6 tsp salt.',
    `Dust with 60 g flour, then add 1 tbsp ${spice}.`,
  ])
  // A unit picked on the ingredient line shows in the steps too, to two decimals.
  await items.first().getByTestId(`ingredient-unit-${flour.id}`).click()
  await recipePanel.getByLabel('Unit for flour').selectOption('ozm')
  await expect(items.first()).toHaveText(/^6\.35 ozm flour/)
  await expect(steps).toHaveText([
    'Mix 6.35 ozm flour with 6 tsp salt.',
    `Dust with 2.12 ozm flour, then add 1 tbsp ${spice}.`,
  ])
  await checkSurface(page, testInfo, 'imported-recipe', '#recipePanel')
})

test('a web address is read by the server, which refuses its own network', async ({ page }) => {
  await openApp(page)
  await openTab(page, 'Meals')
  await page.getByRole('button', { name: 'Next week' }).click()
  await expect(page.getByText('Loading meal plans...')).toHaveCount(0)
  await plannerCells(page).last().click()
  await page.getByRole('button', { name: 'Add New Recipe' }).click()
  const dialog = page.getByRole('dialog', { name: 'Import recipe' })
  const box = dialog.getByRole('textbox')
  // The real backend, asked for a page of its own machine.
  await box.fill('http://127.0.0.1/healthz')
  await dialog.getByRole('button', { name: 'Read recipe' }).click()
  await expect(dialog.getByRole('alert')).toContainText('This page could not be opened.')
  await expect(box).toHaveValue('http://127.0.0.1/healthz')
  await expectCleanLayout(page, 'Import recipe: address refused')

  // No test reaches a real site, so the page's draft is the parser's, with the source an address gives.
  const address = `https://cook.example/${'a-long-name-for-a-plum-slab-'.repeat(4)}`
  await page.route('**/api/recipe/draft/url', async route => {
    expect(route.request().postDataJSON()).toEqual({ url: address })
    const rawText = 'Plum slab\n\nIngredients\n5 tsp salt, kosher\n\nInstructions\nAdd 5 tsp salt.'
    const response = await route.fetch({
      url: route.request().url().replace(/\/url$/, ''),
      postData: { rawText },
    })
    const draft = await response.json()
    await route.fulfill({ json: {
      ...draft,
      sources: [{ kind: 'url', url: address, label: 'Mara' }],
      warnings: [{ code: 'SEVERAL_RECIPES', message: 'This page holds 2 recipes and only one was read. Not read: ' + 'Plumjam'.repeat(11) + '.', path: null }],
    } })
  })
  await box.fill(address)
  await dialog.getByRole('button', { name: 'Read recipe' }).click()
  const review = page.getByRole('dialog', { name: 'Review recipe' })
  await expect(review.getByLabel('Title')).toHaveValue('Plum slab')
  await expect(review.getByText(/only one was read/)).toBeVisible()
  await expect(review.getByText(`Source: Mara, ${address}`)).toBeVisible()
  await expectCleanLayout(page, 'Import recipe: review of a page')
})
