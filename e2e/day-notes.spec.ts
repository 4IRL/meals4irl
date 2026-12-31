import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { openApp, openTab } from './support/app'
import { LONG_NAME, UNBROKEN_NAME, checkSurface, plannerCells } from './support/surfaces'

// F15 against the real backend: these tests write. They keep to the notes of a week with no seeded
// meals and remove them again, so the shared throwaway database ends as seeded.
const WEEK_LABEL = 'Oct 26–Nov 1'
const DAY = '2025-10-27'
const LONG_NOTE = `${LONG_NAME} ${UNBROKEN_NAME}\nPick up at 6, dinner at 7`

type Note = { id: number; day: string; notes: string }

const notes = async (request: APIRequestContext): Promise<Note[]> => (await request.get('/api/daily_notes/')).json()
const texts = async (request: APIRequestContext) => (await notes(request)).map(note => [note.day, note.notes])

async function removeNotes(request: APIRequestContext): Promise<void> {
  for (const { id } of await notes(request)) await request.delete(`/api/daily_note/${id}`)
}

async function openWeek(page: Page): Promise<void> {
  await openApp(page)
  await openTab(page, 'Meals')
  for (let week = 0; week < 3; week++) await page.getByRole('button', { name: 'Next week' }).click()
  await expect(page.getByText(WEEK_LABEL, { exact: true })).toBeVisible()
  await expect(page.getByText('Loading meal plans...')).toHaveCount(0)
}

const monday = (page: Page) => page.getByRole('button', { name: /^Monday 10\/27, / })
const field = (page: Page) => page.getByRole('dialog').getByRole('textbox')
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

test.beforeEach(async ({ request }) => removeNotes(request))
test.afterEach(async ({ request }) => removeNotes(request))

test('add, change and remove a note', async ({ page, request }, testInfo) => {
  await openWeek(page)
  await monday(page).click()
  await expect(field(page)).toBeFocused()
  await checkSurface(page, testInfo, 'day-note-new', '[role=dialog]')
  await field(page).fill('Soccer')
  await press(page, 'Save')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(monday(page)).toContainText('Soccer')
  expect(await texts(request)).toEqual([[DAY, 'Soccer']])

  await monday(page).click()
  await expect(field(page)).toHaveValue('Soccer')
  await field(page).fill('')
  await press(page, 'Save')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(monday(page)).not.toContainText('Soccer')
  expect(await texts(request)).toEqual([])
})

test('two devices write the same day: the second sees the first note before replacing it', async ({ page, request, browser }, testInfo) => {
  const other = await (await browser.newContext(testInfo.project.use)).newPage()
  for (const [device, text] of [[page, 'Soccer'], [other, 'Late shift']] as const) {
    await openWeek(device)
    await monday(device).click()
    await field(device).fill(text)
  }
  await press(page, 'Save')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await press(other, 'Save')
  await expect(other.getByRole('alert')).toContainText('It now says:Soccer')
  await expect(field(other)).toHaveValue('Late shift')
  await checkSurface(other, testInfo, 'day-note-changed', '[role=dialog]')
  expect(await texts(request)).toEqual([[DAY, 'Soccer']])

  await press(other, 'Save')
  await expect(other.getByRole('dialog')).toHaveCount(0)
  expect(await texts(request)).toEqual([[DAY, 'Late shift']])
  await other.context().close()
})

test('a save whose answer is lost is kept, sent again and stored once', async ({ page, request }) => {
  await openWeek(page)
  await monday(page).click()
  await field(page).fill('Soccer')
  await page.route('**/api/daily_note/by_day/*', async route => {
    if (route.request().method() !== 'PUT') return route.fallback()
    await route.fetch()
    await route.abort()
  }, { times: 1 })
  await press(page, 'Save')
  await expect(page.getByRole('alert')).toContainText('may be stored or not')
  await expect(field(page)).toHaveValue('Soccer')

  await press(page, 'Cancel')
  await expect(page.getByRole('alertdialog')).toContainText('may be stored or not')
  await press(page, 'Keep editing')
  await press(page, 'Save')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await texts(request)).toEqual([[DAY, 'Soccer']])
})

test('a lost save that arrives after the text was taken back stores nothing', async ({ page, request }) => {
  await openWeek(page)
  await monday(page).click()
  await field(page).fill('Soccer')
  let late: { url: string; data: unknown } | undefined
  await page.route('**/api/daily_note/by_day/*', async route => {
    if (route.request().method() !== 'PUT') return route.fallback()
    late = { url: route.request().url(), data: route.request().postDataJSON() }
    await route.abort()
  }, { times: 1 })
  await press(page, 'Save')
  await expect(page.getByRole('alert')).toContainText('may be stored or not')
  await field(page).fill('')
  await press(page, 'Save')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  expect((await request.put(late!.url, { data: late!.data })).status()).toBe(503)
  expect(await texts(request)).toEqual([])
})

test('a tap on a day while a panel is open does not open the editor', async ({ page }) => {
  await openWeek(page)
  await plannerCells(page).last().click()
  await expect(page.locator('#mealSelectionPanel')).toBeVisible()
  // The panel covers the cell on a phone, so the click is sent to it directly.
  await monday(page).dispatchEvent('click')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('long notes stay in their cells, at normal and at double text size', async ({ page, request }, testInfo) => {
  // The other days stay without one: a row with a note may need more height than they do.
  for (const data of [{ day: DAY, notes: LONG_NOTE }, { day: '2025-10-28', notes: UNBROKEN_NAME }]) {
    expect((await request.post('/api/daily_note', { data })).ok()).toBeTruthy()
  }
  await openWeek(page)
  await checkSurface(page, testInfo, 'planner-day-notes', '#mealPlanContainer')
  await monday(page).click()
  await expect(field(page)).toHaveValue(LONG_NOTE)
  await checkSurface(page, testInfo, 'day-note-long', '[role=dialog]')
  await press(page, 'Cancel')

  await page.addStyleTag({ content: ':root { font-size: 200% }' })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // The cells' own transition takes 300 ms.
  await page.waitForTimeout(400)
  // Text or a squeezed line outside its cell.
  await expect.poll(() => page.locator('[data-day-row] > :first-child > button').evaluateAll(cells =>
    cells.flatMap(cell => {
      const box = cell.getBoundingClientRect()
      return [...cell.querySelectorAll('span')].filter(span => {
        const text = span.getBoundingClientRect()
        if (text.width === 0) return false
        const isSqueezed = span.matches('.line-clamp-1') && text.height < parseFloat(getComputedStyle(span).lineHeight) - 1
        return isSqueezed || text.top < box.top - 1 || text.bottom > box.bottom + 1 || text.left < box.left - 1 || text.right > box.right + 1
      }).map(span => span.textContent)
    }))).toEqual([])
  await monday(page).click()
  await field(page).fill('Late shift')
  await request.put(`/api/daily_note/${(await notes(request)).find(note => note.day === DAY)!.id}`, { data: { notes: 'Changed' } })
  await press(page, 'Save')
  await expect(page.getByRole('alert')).toContainText('Changed')
  await checkSurface(page, testInfo, 'day-note-double-text', '[role=dialog]')
})
