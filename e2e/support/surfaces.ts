import path from 'node:path'
import { expect, type Page, type TestInfo } from '@playwright/test'
import { collectLayoutIssues } from './layout'

export const LONG_NAME = 'Old World Style Traditional Spaghetti Sauce with Slow-Roasted Garlic and Basil'
export const UNBROKEN_NAME = 'Supercalifragilisticexpialidociousness'

/** The repo's touch-target size, for buttons. */
const TOUCH_TARGET_PX = 48

/** The planner's meal cells, in reading order; a split cell counts once per person. */
export const plannerCells = (page: Page) =>
  page.locator('[data-day-row] > :not(:first-child) .cursor-pointer')

/** Changes a GET response on its way to the app; the shared database is untouched. */
export async function rewriteJson(
  page: Page,
  url: string | RegExp,
  rewrite: (body: never) => unknown,
): Promise<void> {
  await page.route(url, async route => {
    if (route.request().method() !== 'GET') return route.fallback()
    const response = await route.fetch()
    await route.fulfill({ response, json: rewrite((await response.json()) as never) })
  })
}

/** Answers a write without it reaching the shared database. */
export async function stubWrite(
  page: Page,
  method: 'POST' | 'PUT',
  url: string | RegExp,
  answer: (body: never) => unknown,
): Promise<void> {
  await page.route(url, async route => {
    if (route.request().method() !== method) return route.fallback()
    await route.fulfill({ json: answer(route.request().postDataJSON() as never) })
  })
}

/**
 * Stands in for the camera: a blank canvas stream, and a detector that reads
 * `barcode` (or nothing while it is null) from every frame.
 */
export async function stubCamera(page: Page, barcode: string | null): Promise<void> {
  await page.addInitScript(value => {
    const formats = [
      'qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39',
      'upc_a', 'upc_e', 'data_matrix', 'pdf417', 'aztec',
    ]
    class FakeDetector {
      static getSupportedFormats = async () => formats
      detect = async () => (value === null ? [] : [{ rawValue: value, format: 'upc_a' }])
    }
    Object.defineProperty(window, 'BarcodeDetector', { value: FakeDetector, writable: true })
    const getUserMedia = async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 1280
      canvas.height = 720
      const context = canvas.getContext('2d')!
      // Repainted, because a canvas stream only sends a frame when it changes.
      const paint = () => {
        context.fillStyle = '#444'
        context.fillRect(0, 0, canvas.width, canvas.height)
        requestAnimationFrame(paint)
      }
      paint()
      return canvas.captureStream()
    }
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia } })
  }, barcode)
}

/**
 * What the layout check does not cover, for the controls inside `within`:
 * text under a button it is not part of, text wider than its box, buttons
 * under the touch-target size, and controls outside the screen that no
 * scrolling pane can bring back.
 */
async function collectSurfaceIssues(page: Page, within: string): Promise<string[]> {
  return page.evaluate(
    ({ within, minSize }) => {
      const root = document.querySelector(within)
      if (!root) throw new Error(`surface check: nothing matches "${within}"`)
      const issues: string[] = []
      const nameOf = (element: Element) =>
        (element.getAttribute('aria-label') ?? element.getAttribute('title') ?? element.textContent ?? '')
          .trim()
          .slice(0, 40)
      const isShown = (element: Element) => {
        const box = element.getBoundingClientRect()
        return box.width > 1 && box.height > 1 && getComputedStyle(element).visibility !== 'hidden'
      }
      // The nearest pane that scrolls vertically, stopping at a fixed layer,
      // which nothing outside it scrolls.
      const scrollerOf = (element: Element): Element | null => {
        for (let ancestor: Element | null = element; ancestor; ancestor = ancestor.parentElement) {
          const style = getComputedStyle(ancestor)
          if (ancestor !== element && /auto|scroll/.test(style.overflowY)) return ancestor
          if (style.position === 'fixed') return null
        }
        return null
      }
      const stickyBar = (element: Element): Element | null => {
        let ancestor: Element | null = element
        while (ancestor && getComputedStyle(ancestor).position !== 'sticky') ancestor = ancestor.parentElement
        return ancestor
      }
      const buttons = [...root.querySelectorAll('button')].filter(isShown)

      for (const button of buttons) {
        // MUI's combobox arrow is a mouse shortcut: the whole field opens the list.
        if (button.closest('.MuiAutocomplete-root')) continue
        const box = button.getBoundingClientRect()
        if (box.width < minSize - 0.5 || box.height < minSize - 0.5) {
          issues.push(`small button "${nameOf(button)}" ${Math.round(box.width)}x${Math.round(box.height)}`)
        }
      }

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent?.trim()
        const parent = node.parentElement
        if (!text || !parent || parent.closest('select') || !isShown(parent)) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        // A label cut with an ellipsis is a choice, not a spill.
        const truncated = parent.closest('.truncate, .line-clamp-1, .line-clamp-2')
        // Its other lines are laid out below the cut, but not on screen.
        const cut = truncated?.getBoundingClientRect()
        const holder: Element = parent.closest('button, [role=dialog], [role=alertdialog], .cursor-pointer, li') ?? root
        const limit = holder.getBoundingClientRect()
        const pane = scrollerOf(parent)?.getBoundingClientRect()
        for (const line of range.getClientRects()) {
          // Scrolled out of its pane, so not on screen.
          if (pane && (line.bottom <= pane.top + 1 || line.top >= pane.bottom - 1)) continue
          if (
            !truncated &&
            (line.left < limit.left - 1 || line.right > limit.right + 1 ||
              (holder !== root && (line.top < limit.top - 1 || line.bottom > limit.bottom + 1)))
          ) {
            issues.push(`text "${text.slice(0, 40)}" spills out of its box`)
            break
          }
          const cover = buttons.find(button => {
            // Rows scroll under a sticky header or bar by design.
            if (button.contains(node) || stickyBar(button) !== stickyBar(parent)) return false
            const box = button.getBoundingClientRect()
            const buttonPane = scrollerOf(button)?.getBoundingClientRect()
            const top = Math.max(line.top, box.top, cut?.top ?? 0, pane?.top ?? 0, buttonPane?.top ?? 0)
            const bottom = Math.min(
              line.bottom,
              box.bottom,
              cut?.bottom ?? Infinity,
              pane?.bottom ?? Infinity,
              buttonPane?.bottom ?? Infinity,
            )
            return Math.min(line.right, box.right) - Math.max(line.left, box.left) > 1 && bottom - top > 1
          })
          if (cover) {
            issues.push(`text "${text.slice(0, 40)}" is under button "${nameOf(cover)}"`)
            break
          }
        }
      }

      for (const control of root.querySelectorAll('button, input, select, textarea, .cursor-pointer')) {
        if (!isShown(control)) continue
        // The outermost pane: it brings any pane inside it into view.
        let outermost: Element = control
        for (let pane = scrollerOf(control); pane; pane = scrollerOf(pane)) outermost = pane
        const box = outermost.getBoundingClientRect()
        if (box.top < -1 || box.bottom > window.innerHeight + 1) {
          issues.push(`"${nameOf(control)}" cannot be scrolled into view`)
        }
      }
      return issues
    },
    { within, minSize: TOUCH_TARGET_PX },
  )
}

/**
 * Captures one screen, panel or dialog at
 * `e2e-results/screenshots/<project>/<name>.png` and checks it. Soft, so one
 * run reports every surface.
 */
export async function checkSurface(
  page: Page,
  testInfo: TestInfo,
  name: string,
  within = 'body',
): Promise<void> {
  await page.screenshot({
    path: path.join(testInfo.project.outputDir, 'screenshots', testInfo.project.name, `${name}.png`),
    animations: 'disabled',
  })
  const layout = (await collectLayoutIssues(page, within)).map(issue => `${issue.kind}: ${issue.detail}`)
  const surface = await collectSurfaceIssues(page, within)
  expect.soft([...layout, ...surface], `${name} on ${testInfo.project.name}`).toEqual([])
}
