import { expect, type Page } from '@playwright/test'

/**
 * Geometric layout check for the visual harness (DD-6 in
 * `plans/visual-harness/visual-harness.md`). Four rules, each a kind of issue:
 *
 * 1. `overlap` — two counted interactive elements whose clipped boxes
 *    intersect by more than 1 px on both axes (DOM-ancestor pairs ignored).
 * 2. `page-overflow` — the page is wider than the viewport, measured on both
 *    `<html>` and `<body>` (the app's `html, body { overflow-x: hidden }`
 *    makes `<body>` the clipper); reported at most once.
 * 3. `scroller-overflow` — an `overflow-x: auto | scroll` element whose
 *    content is wider than it.
 * 4. `offscreen` — an interactive element that ends past (or starts before)
 *    the nearer horizontal edge of the viewport and of its nearest clipping
 *    ancestor's padding box. Horizontal only, so rows below the fold of a
 *    vertical scroller are not off-screen.
 */
export type LayoutIssue = {
  kind: 'overlap' | 'page-overflow' | 'scroller-overflow' | 'offscreen'
  detail: string
}

const INTERACTIVE_SELECTOR = [
  'button',
  'a[href]',
  'input:not([type=hidden])',
  'select',
  'textarea',
  '[role=button]',
  '[role=checkbox]',
  '[role=tab]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

// Pixels of overlap or overflow tolerated before a rule reports (sub-pixel
// rounding between engines).
const TOLERANCE_PX = 1

/**
 * `within` (a CSS selector) limits the control rules to one open dialog or
 * panel, so the controls it covers are not compared with its own. The page
 * overflow rule always applies.
 */
export async function collectLayoutIssues(page: Page, within = 'body'): Promise<LayoutIssue[]> {
  // Everything inside the callback runs in the browser, so it is self-contained.
  return page.evaluate(
    ({ selector, tolerance, within }) => {
      type Box = { left: number; top: number; right: number; bottom: number }

      const issues: LayoutIssue[] = []
      const root = document.querySelector(within)
      if (!root) throw new Error(`layout check: nothing matches "${within}"`)

      function boxOf(element: Element): Box {
        const rect = element.getBoundingClientRect()
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
      }

      function hasSize(box: Box): boolean {
        return box.right - box.left >= 1 && box.bottom - box.top >= 1
      }

      // Close enough to the accessible name for an issue message: aria-label,
      // then text (a select's chosen option), then placeholder, then title.
      function accessibleName(element: Element): string {
        const fromText =
          element instanceof HTMLSelectElement
            ? (element.selectedOptions[0]?.text ?? '')
            : (element.textContent ?? '')
        return (
          element.getAttribute('aria-label')?.trim() ||
          fromText.trim() ||
          element.getAttribute('placeholder')?.trim() ||
          element.getAttribute('title')?.trim() ||
          ''
        )
      }

      function describe(element: Element): string {
        const tag = element.tagName.toLowerCase()
        const name = accessibleName(element).replace(/\s+/g, ' ').trim().slice(0, 40)
        const box = boxOf(element)
        const geometry =
          `${Math.round(box.left)},${Math.round(box.top)} ` +
          `${Math.round(box.right - box.left)}x${Math.round(box.bottom - box.top)}`
        return `${tag}${name ? ` "${name}"` : ''} @(${geometry})`
      }

      // The selector's matches plus React-handled elements that only show up
      // as `cursor: pointer` (counted where the pointer starts, not on the
      // children that inherit it).
      function findInteractive(): Element[] {
        const found = new Set<Element>(root!.querySelectorAll(selector))
        for (const element of root!.querySelectorAll('*')) {
          const parent = element.parentElement
          if (
            getComputedStyle(element).cursor === 'pointer' &&
            (!parent || getComputedStyle(parent).cursor !== 'pointer')
          ) {
            found.add(element)
          }
        }
        return [...found]
      }

      function isBaseCandidate(element: Element): boolean {
        const style = getComputedStyle(element)
        return (
          hasSize(boxOf(element)) &&
          style.visibility !== 'hidden' &&
          style.pointerEvents !== 'none' &&
          !element.closest('[aria-hidden="true"]')
        )
      }

      // Nearest DOM ancestor whose overflow is not `visible`: on either axis up
      // to and including <body> (rule 1's clip), or on the x axis below <body>
      // (rule 4's limit). It walks the DOM tree, not the containing-block
      // chain, so an absolute control inside a non-positioned clipping ancestor
      // is treated as clipped by it (a likely source of a false `offscreen`
      // report on such a control). A fixed element ends the walk.
      function clippingAncestor(element: Element, rule: 'overlap' | 'offscreen'): Element | null {
        const last = rule === 'overlap' ? document.documentElement : document.body
        if (getComputedStyle(element).position === 'fixed') return null
        for (
          let ancestor = element.parentElement;
          ancestor && ancestor !== last;
          ancestor = ancestor.parentElement
        ) {
          const style = getComputedStyle(ancestor)
          const clipsX = style.overflowX !== 'visible'
          const clipsY = style.overflowY !== 'visible'
          if (rule === 'offscreen' ? clipsX : clipsX || clipsY) return ancestor
          // A fixed layer (a dialog or panel) is not clipped by what is outside it.
          if (style.position === 'fixed') return null
        }
        return null
      }

      // Cut by every clipping ancestor: a row can clip its own content and also
      // be scrolled out of its pane.
      function clippedBox(element: Element): Box {
        const box = boxOf(element)
        let clip = clippingAncestor(element, 'overlap')
        while (clip) {
          const clipBox = boxOf(clip)
          box.left = Math.max(box.left, clipBox.left)
          box.top = Math.max(box.top, clipBox.top)
          box.right = Math.min(box.right, clipBox.right)
          box.bottom = Math.min(box.bottom, clipBox.bottom)
          clip = clippingAncestor(clip, 'overlap')
        }
        return box
      }

      // The clipped box's centre must land on the element itself, a
      // descendant, or another base candidate (or its descendant): a control
      // fully covered by another control is still compared, one behind a
      // non-interactive overlay is not. `elementFromPoint` sees only the
      // viewport, so rule 1 covers controls whose clipped centre is on screen:
      // anything below the fold (of the page or of a pane) is not compared.
      function isHitTestable(element: Element, box: Box, candidates: Element[]): boolean {
        const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)
        if (!hit) return false
        return element.contains(hit) || candidates.some(candidate => candidate.contains(hit))
      }

      function stickyBar(element: Element): Element | null {
        let ancestor: Element | null = element
        while (ancestor && getComputedStyle(ancestor).position !== 'sticky') ancestor = ancestor.parentElement
        return ancestor
      }

      function checkOverlaps(candidates: Element[]): void {
        const counted: { element: Element; box: Box }[] = []
        for (const element of candidates) {
          const box = clippedBox(element)
          if (hasSize(box) && isHitTestable(element, box, candidates)) counted.push({ element, box })
        }
        for (let first = 0; first < counted.length; first++) {
          for (let second = first + 1; second < counted.length; second++) {
            const earlier = counted[first]
            const later = counted[second]
            if (earlier.element.contains(later.element) || later.element.contains(earlier.element)) {
              continue
            }
            // Rows scroll under a sticky header or bar by design.
            if (stickyBar(earlier.element) !== stickyBar(later.element)) continue
            const overlapX =
              Math.min(earlier.box.right, later.box.right) - Math.max(earlier.box.left, later.box.left)
            const overlapY =
              Math.min(earlier.box.bottom, later.box.bottom) - Math.max(earlier.box.top, later.box.top)
            if (overlapX > tolerance && overlapY > tolerance) {
              issues.push({
                kind: 'overlap',
                detail:
                  `${describe(earlier.element)} overlaps ${describe(later.element)} ` +
                  `by ${Math.round(overlapX)}x${Math.round(overlapY)} px`,
              })
            }
          }
        }
      }

      function checkPageOverflow(): void {
        const root = document.documentElement
        const body = document.body
        if (
          root.scrollWidth > root.clientWidth + tolerance ||
          body.scrollWidth > body.clientWidth + tolerance
        ) {
          issues.push({
            kind: 'page-overflow',
            detail:
              `html scrollWidth ${root.scrollWidth} / clientWidth ${root.clientWidth}; ` +
              `body scrollWidth ${body.scrollWidth} / clientWidth ${body.clientWidth}`,
          })
        }
      }

      function checkScrollerOverflow(): void {
        for (const element of [root!, ...root!.querySelectorAll('*')]) {
          const overflowX = getComputedStyle(element).overflowX
          if (
            (overflowX === 'auto' || overflowX === 'scroll') &&
            element.scrollWidth > element.clientWidth + tolerance
          ) {
            issues.push({
              kind: 'scroller-overflow',
              detail: `${describe(element)} scrollWidth ${element.scrollWidth} > clientWidth ${element.clientWidth}`,
            })
          }
        }
      }

      // Horizontal limits: the viewport, narrowed to the padding box (border
      // box minus left/right borders, so a vertical scrollbar counts as
      // inside) of the nearest ancestor that clips on the x axis.
      function horizontalLimits(element: Element): { left: number; right: number } {
        let left = 0
        let right = window.innerWidth
        const clip = clippingAncestor(element, 'offscreen')
        if (clip) {
          const style = getComputedStyle(clip)
          const clipBox = boxOf(clip)
          left = Math.max(left, clipBox.left + parseFloat(style.borderLeftWidth))
          right = Math.min(right, clipBox.right - parseFloat(style.borderRightWidth))
        }
        return { left, right }
      }

      function checkOffscreen(candidates: Element[]): void {
        for (const element of candidates) {
          const box = boxOf(element)
          const limits = horizontalLimits(element)
          if (box.left < limits.left - tolerance || box.right > limits.right + tolerance) {
            issues.push({
              kind: 'offscreen',
              detail:
                `${describe(element)} is outside the visible span ` +
                `${Math.round(limits.left)}..${Math.round(limits.right)}`,
            })
          }
        }
      }

      const candidates = findInteractive().filter(isBaseCandidate)
      checkOverlaps(candidates)
      checkPageOverflow()
      checkScrollerOverflow()
      checkOffscreen(candidates)
      return issues
    },
    { selector: INTERACTIVE_SELECTOR, tolerance: TOLERANCE_PX, within },
  )
}

/** Fails with every layout issue listed in the assertion message. */
export async function expectCleanLayout(page: Page, label: string, within?: string): Promise<void> {
  const issues = await collectLayoutIssues(page, within)
  expect(issues, `layout issues on ${label}`).toEqual([])
}
