import { expect, test, type Locator, type Page } from '@playwright/test'
import { openApp, openTab } from './support/app'

// Swiped rows on Pantry and Utilities (F46). Nothing here saves or deletes, so
// the shared throwaway database is never changed.

async function useSwipeStyle(page: Page, style: 'ios' | 'android'): Promise<void> {
  await page.addInitScript(value => localStorage.setItem('m4i.swipeStyle', value), style)
}

/**
 * A horizontal one-finger drag. Pointer events are dispatched on the element
 * because Playwright has no cross-browser touch drag.
 */
async function swipe(target: Locator, deltaX: number): Promise<void> {
  await target.scrollIntoViewIfNeeded()
  await target.evaluate((element, distance) => {
    const box = element.getBoundingClientRect()
    const startX = box.left + box.width / 2
    const clientY = box.top + box.height / 2
    const fire = (type: string, share: number) =>
      element.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: 'touch',
          isPrimary: true,
          button: type === 'pointermove' ? -1 : 0,
          clientX: startX + distance * share,
          clientY,
        }),
      )
    // A dispatched pointer is not an active one, so it cannot be captured.
    element.setPointerCapture = () => {}
    let row: Element | null = element
    while (row && !row.classList.contains('touch-pan-y')) row = row.parentElement
    if (row) row.setPointerCapture = () => {}
    fire('pointerdown', 0)
    for (const share of [0.25, 0.5, 0.75, 1]) fire('pointermove', share)
    fire('pointerup', 1)
  }, deltaX)
}

const swipeRows = (page: Page): Locator => page.locator('main .touch-pan-y')

test('iPhone style: a Pantry swipe reveals the buttons, and a tap runs one', async ({ page }) => {
  await useSwipeStyle(page, 'ios')
  await openApp(page)
  await openTab(page, 'Pantry')
  const row = swipeRows(page).first()

  await swipe(row, -150)
  await expect(row).toHaveCSS('transform', 'matrix(1, 0, 0, 1, -120, 0)')
  for (const name of ['Edit item', 'Archive item']) {
    const revealed = page.getByRole('button', { name }).and(page.locator('.rounded-full'))
    await expect(revealed).toBeInViewport({ ratio: 1 })
    expect(await revealed.boundingBox()).toMatchObject({ width: 48, height: 48 })
  }

  // Swiping another row closes the first.
  const second = swipeRows(page).nth(1)
  await swipe(second, -150)
  await expect(row).toHaveCSS('transform', 'none')

  await page.getByRole('button', { name: 'Archive item' }).and(page.locator('.rounded-full')).tap()
  await expect(page.getByRole('alertdialog', { name: 'Archive item?' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).tap()
  await expect(second).toHaveCSS('transform', 'none')
})

test('Android style: a Pantry swipe right asks to archive, left edits', async ({ page }) => {
  await useSwipeStyle(page, 'android')
  await openApp(page)
  await openTab(page, 'Pantry')
  const row = swipeRows(page).first()

  await swipe(row, 150)
  await expect(page.getByRole('alertdialog', { name: 'Archive item?' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).tap()

  await swipe(row, -150)
  await expect(page.getByRole('dialog', { name: /^Edit / })).toBeVisible()
})

test('the Utilities setting switches how its rows swipe', async ({ page }) => {
  await openApp(page)
  await openTab(page, 'Utilities')
  const row = swipeRows(page).first()

  await page.getByRole('radio', { name: /^Android/ }).check()
  await swipe(row, 150)
  await expect(page.getByText(/^Delete ".*"\?$/)).toBeVisible()
  await page.getByRole('button', { name: 'Cancel delete' }).tap()

  await page.getByRole('radio', { name: /^iPhone/ }).check()
  await swipe(row, -150)
  await expect(row).toHaveCSS('transform', 'matrix(1, 0, 0, 1, -120, 0)')
  await expect(page.getByText('Actions', { exact: true })).toHaveCount(0)
})

// Real touch input, which only Chromium's DevTools protocol can send: proves
// that the browser scrolls on a vertical drag and leaves a horizontal one to the row.
test('a real vertical drag scrolls and a horizontal one swipes', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'needs the DevTools protocol')
  await useSwipeStyle(page, 'ios')
  await openApp(page)
  await openTab(page, 'Utilities')
  const client = await page.context().newCDPSession(page)
  const row = swipeRows(page).nth(1)
  const drag = async (deltaX: number, deltaY: number) => {
    const box = (await row.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let step = 1; step <= 10; step++) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + (deltaX * step) / 10, y: y + (deltaY * step) / 10 }],
      })
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const scrollTop = () => page.locator('#utilsContainer > div').evaluate(element => element.scrollTop)

  await drag(-150, 5)
  await expect(row).toHaveCSS('transform', 'matrix(1, 0, 0, 1, -120, 0)')
  await drag(150, 5)
  await expect(row).toHaveCSS('transform', 'none')

  expect(await scrollTop()).toBe(0)
  await drag(-20, -150)
  await expect.poll(scrollTop).toBeGreaterThan(50)
  await expect(row).toHaveCSS('transform', 'none')
})
