import { expect, test } from '@playwright/test'
import { openApp, openTab } from './support/app'
import { expectCleanLayout } from './support/layout'
import { plannerCells } from './support/surfaces'

// Every line names a seeded ingredient behind a prep word (F53), so each is offered, never matched.
const LINES: [line: string, ingredient: string, prep: string][] = [
  ['1 cup hot water', 'water', 'hot'],
  ['1 tbsp minced garlic', 'garlic', 'minced'],
  ['1 tsp finely grated ginger', 'ginger', 'finely grated'],
  ['1 diced carrot', 'carrot', 'diced'],
  ['1 peeled cucumber', 'cucumber', 'peeled'],
  ['1 tomato chopped', 'tomato', 'chopped'],
  ['2 beaten egg', 'egg', 'beaten'],
  ['1 cup pitted prunes', 'prunes', 'pitted'],
  ['2 tbsp honey, preferably local', 'honey', 'preferably local'],
  ['1 cup well-drained mixed greens', 'mixed greens', 'well-drained'],
  ['1 cup trimmed snap peas, plus 2 tbsp', 'snap peas', 'trimmed, plus 2 tbsp'],
  ['2 grilled ribeye steaks', 'ribeye steaks', 'grilled'],
]

test('a match found with words set aside is saved only once confirmed', async ({ page }, testInfo) => {
  const title = `Offer check ${testInfo.project.name} ${testInfo.repeatEachIndex}`
  await openApp(page)
  await openTab(page, 'Meals')
  await page.getByRole('button', { name: 'Next week' }).click()
  await expect(page.getByText('Loading meal plans...')).toHaveCount(0)
  await plannerCells(page).last().click()
  await page.getByRole('button', { name: 'Add New Recipe' }).click()
  await page.getByRole('dialog', { name: 'Import recipe' }).getByRole('textbox')
    .fill(`${title}\n\nIngredients\n${LINES.map(([line]) => line).join('\n')}\n\nInstructions\nCook everything.`)
  await page.getByRole('button', { name: 'Read recipe' }).click()

  const review = page.getByRole('dialog', { name: 'Review recipe' })
  await review.getByLabel('Recipe kind').selectOption({ index: 1 })
  await expect(review.getByRole('status')).toHaveText('13 left to check')
  const save = review.getByRole('button', { name: 'Save recipe' })
  await expect(save).toBeDisabled()
  const greens = review.getByRole('group', { name: 'Ingredient 10 match' })
  await expect(greens).toContainText('Match to confirm: mixed greens')
  await expect(greens).toContainText('Set aside, now in the prep note: “well-drained”')
  await expectCleanLayout(page, 'Import recipe: offered matches')

  // The amount in the line is a question of its own.
  await review.getByRole('button', { name: /^Confirm: This line has a second amount: “plus 2 tbsp”/ }).click()
  // "Next" brings each offer's Confirm on screen; one tap settles it.
  for (let left = LINES.length; left > 0; left--) {
    await expect(review.getByRole('status')).toHaveText(`${left} left to check`)
    await review.getByRole('button', { name: 'Next' }).click()
    const confirm = page.locator(':focus').getByRole('button', { name: /^Confirm: ingredient/ })
    await expect(confirm).toBeInViewport({ ratio: 1 })
    await confirm.click()
  }
  await expect(review.getByRole('status')).toHaveText('Ready to save')

  const posted = page.waitForResponse(response =>
    response.url().endsWith('/api/recipe') && response.request().method() === 'POST')
  await save.click()
  const saved = await (await posted).json() as { recipeIngredients: { modifiers: string, ingredient: { name: string } }[] }
  expect(saved.recipeIngredients.map(({ ingredient, modifiers }) => [ingredient.name, modifiers]))
    .toEqual(LINES.map(([, ingredient, prep]) => [ingredient, prep]))
})
