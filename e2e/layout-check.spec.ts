import { test, expect, type Page } from '@playwright/test'
import { collectLayoutIssues, type LayoutIssue } from './support/layout'

// Synthetic fixture pages for the layout check (DD-6 in
// plans/visual-harness/visual-harness.md). Every fixture is standards mode with
// the app's viewport meta, and every positioned element is absolute with a
// border-box px size (the fully-off-screen fixture's <main> is relative, to
// contain its button), so the geometry is the same on all three device
// projects (the narrowest, iPhone 13, is 390 px wide).

function at(left: number, top: number, width: number, height: number): string {
  return `position:absolute;box-sizing:border-box;left:${left}px;top:${top}px;width:${width}px;height:${height}px`
}

async function render(page: Page, body: string, extraHead = ''): Promise<void> {
  await page.setContent(
    `<!DOCTYPE html><html><head>` +
      `<meta name="viewport" content="width=device-width, initial-scale=1">` +
      `<style>body { margin: 0 }</style>${extraHead}` +
      `</head><body>${body}</body></html>`,
  )
}

function kinds(issues: LayoutIssue[]): string[] {
  return issues.map(issue => issue.kind)
}

test('overlapping buttons are one overlap issue naming both', async ({ page }) => {
  await render(
    page,
    `<button style="${at(10, 10, 100, 40)}">First</button>` +
      `<button style="${at(90, 10, 100, 40)}">Second</button>`,
  )
  const issues = await collectLayoutIssues(page)
  expect(kinds(issues)).toEqual(['overlap'])
  expect(issues[0].detail).toContain('First')
  expect(issues[0].detail).toContain('Second')
})

test('buttons touching edge to edge are not an overlap', async ({ page }) => {
  await render(
    page,
    `<button style="${at(10, 10, 100, 40)}">First</button>` +
      `<button style="${at(110, 10, 100, 40)}">Second</button>`,
  )
  expect(await collectLayoutIssues(page)).toEqual([])
})

test('a checkbox inside a button is an ignored ancestor pair', async ({ page }) => {
  await render(
    page,
    `<button style="${at(10, 10, 120, 40)}"><input type="checkbox"> Toggle</button>`,
  )
  expect(await collectLayoutIssues(page)).toEqual([])
})

test('a pointer-events:none icon over an input is not counted', async ({ page }) => {
  await render(
    page,
    `<input style="${at(10, 10, 200, 40)}">` +
      `<span style="${at(20, 20, 20, 20)};pointer-events:none;cursor:pointer"></span>`,
  )
  expect(await collectLayoutIssues(page)).toEqual([])
})

test('a visibility:hidden button is not counted', async ({ page }) => {
  await render(
    page,
    `<button style="${at(10, 10, 100, 40)};visibility:hidden">Hidden</button>` +
      `<button style="${at(60, 10, 100, 40)}">Shown</button>`,
  )
  expect(await collectLayoutIssues(page)).toEqual([])
})

test('a button inside aria-hidden="true" is not counted', async ({ page }) => {
  await render(
    page,
    `<div aria-hidden="true"><button style="${at(10, 10, 100, 40)}">Hidden</button></div>` +
      `<button style="${at(60, 10, 100, 40)}">Shown</button>`,
  )
  expect(await collectLayoutIssues(page)).toEqual([])
})

test('a cursor:pointer div overlapping a button is an overlap', async ({ page }) => {
  await render(
    page,
    `<div style="${at(10, 10, 100, 40)};cursor:pointer">Cell</div>` +
      `<button style="${at(60, 10, 100, 40)}">Button</button>`,
  )
  expect(kinds(await collectLayoutIssues(page))).toEqual(['overlap'])
})

test('a button fully covered by another button is still compared', async ({ page }) => {
  await render(
    page,
    `<button style="${at(30, 20, 40, 20)}">Small</button>` +
      `<button style="${at(10, 10, 200, 100)}">Large</button>`,
  )
  const issues = await collectLayoutIssues(page)
  expect(kinds(issues)).toEqual(['overlap'])
  expect(issues[0].detail).toContain('Small')
  expect(issues[0].detail).toContain('Large')
})

test('a button behind a non-interactive overlay is not compared', async ({ page }) => {
  await render(
    page,
    // The overlay (a later sibling, so painted on top) covers Covered's centre;
    // Other overlaps Covered by 10x30 px, but its own centre is clear.
    `<button style="${at(10, 10, 100, 40)}">Covered</button>` +
      `<div style="${at(0, 0, 120, 60)}"></div>` +
      `<button style="${at(100, 20, 100, 40)}">Other</button>`,
  )
  expect(await collectLayoutIssues(page)).toEqual([])
})

test('a page wider than the viewport is one page-overflow issue', async ({ page }) => {
  await render(page, `<div style="width:200vw;height:10px"></div>`)
  expect(kinds(await collectLayoutIssues(page))).toEqual(['page-overflow'])
})

test('a too-wide page under overflow-x:hidden on html and body is caught on body', async ({ page }) => {
  await render(
    page,
    `<div style="width:200vw;height:10px"></div>`,
    `<style>html,body{overflow-x:hidden}</style>`,
  )
  expect(kinds(await collectLayoutIssues(page))).toEqual(['page-overflow'])
})

test('a horizontal scroller with wider content is a scroller-overflow issue', async ({ page }) => {
  await render(
    page,
    `<div style="${at(0, 0, 100, 50)};overflow-x:auto"><div style="width:300px;height:20px"></div></div>`,
  )
  expect(kinds(await collectLayoutIssues(page))).toEqual(['scroller-overflow'])
})

test('a row pushed past a clipping main is off-screen', async ({ page }) => {
  const buttons = Array.from(
    { length: 10 },
    (_, index) =>
      `<button style="box-sizing:border-box;width:300px;height:40px;flex-shrink:0">Item ${index + 1}</button>`,
  ).join('')
  await render(
    page,
    `<main style="overflow:hidden;width:100vw"><div style="display:flex">${buttons}</div></main>`,
  )
  const issues = await collectLayoutIssues(page)
  expect(issues.length).toBeGreaterThan(0)
  expect(new Set(kinds(issues))).toEqual(new Set(['offscreen']))
})

test('a button wholly past the right edge of every viewport is one off-screen issue', async ({ page }) => {
  await render(
    page,
    `<main style="position:relative;overflow:hidden;width:100vw;height:100px">` +
      `<button style="${at(2000, 10, 100, 40)}">Far</button></main>`,
  )
  expect(kinds(await collectLayoutIssues(page))).toEqual(['offscreen'])
})

test('a button past the edge of a clipping div inside the viewport is off-screen', async ({ page }) => {
  await render(
    page,
    `<div style="${at(0, 0, 200, 100)};overflow:hidden">` +
      `<button style="${at(250, 10, 100, 40)}">Clipped</button></div>`,
  )
  expect(kinds(await collectLayoutIssues(page))).toEqual(['offscreen'])
})

test('a row that clips itself is still cut by its scrolling pane', async ({ page }) => {
  await render(
    page,
    `<div style="${at(0, 0, 200, 100)};overflow:auto"><div style="overflow:hidden;margin-top:80px">` +
      `<button style="display:block;box-sizing:border-box;width:200px;height:60px">Row</button></div></div>` +
      `<button style="${at(0, 100, 200, 40)}">Bar</button>`,
  )
  expect(await collectLayoutIssues(page)).toEqual([])
})

test('a button in a fixed layer is not clipped by the pane around it', async ({ page }) => {
  await render(
    page,
    `<div style="${at(50, 0, 200, 100)};overflow:hidden">` +
      `<div style="position:fixed;inset:0"><button style="${at(280, 10, 100, 40)}">Close</button></div></div>`,
  )
  expect(await collectLayoutIssues(page)).toEqual([])
})

test('a row scrolled under a sticky bar is not an overlap', async ({ page }) => {
  await render(
    page,
    `<div style="${at(0, 0, 200, 100)};overflow-y:auto"><div style="position:sticky;top:0;z-index:1">` +
      `<button style="display:block;width:200px;height:40px">Bar</button></div>` +
      `<button style="display:block;width:200px;height:40px;margin-top:-30px">Row</button></div>`,
  )
  expect(await collectLayoutIssues(page)).toEqual([])
})

test('a selector limits the check to one dialog', async ({ page }) => {
  await render(
    page,
    `<button style="${at(10, 10, 100, 40)}">Behind</button>` +
      `<div id="dialog"><button style="${at(90, 10, 100, 40)}">In front</button></div>`,
  )
  expect(kinds(await collectLayoutIssues(page))).toEqual(['overlap'])
  expect(await collectLayoutIssues(page, '#dialog')).toEqual([])
})

test('children of a cursor:pointer element are not counted separately', async ({ page }) => {
  await render(
    page,
    `<div style="${at(0, 0, 200, 100)};overflow:hidden">` +
      `<div style="${at(250, 10, 100, 40)};cursor:pointer"><span>Swatch</span></div></div>`,
  )
  expect(kinds(await collectLayoutIssues(page))).toEqual(['offscreen'])
})

test('rows clipped by a vertical scroller are neither overlaps nor off-screen', async ({ page }) => {
  const rows = Array.from(
    { length: 5 },
    (_, index) =>
      `<li><button style="display:block;box-sizing:border-box;width:200px;height:40px">Row ${index + 1}</button></li>`,
  ).join('')
  await render(
    page,
    `<ul style="${at(0, 0, 200, 100)};overflow-x:hidden;overflow-y:auto;margin:0;padding:0;list-style:none">${rows}</ul>` +
      `<div style="${at(0, 100, 200, 100)}"><button style="box-sizing:border-box;width:200px;height:100px">Below</button></div>`,
  )
  expect(await collectLayoutIssues(page)).toEqual([])
})
