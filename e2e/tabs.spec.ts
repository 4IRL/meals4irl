import { test } from '@playwright/test'
import { TABS, openApp, openTab, saveScreenshot } from './support/app'
import { knownDefect } from './support/known-defects'
import { expectCleanLayout } from './support/layout'

for (const tab of TABS) {
  test(`${tab} tab layout`, async ({ page }, testInfo) => {
    const defect = knownDefect(tab, testInfo.project.name)
    if (defect?.kind === 'load') {
      testInfo.annotations.push({ type: 'issue', description: defect.fixedBy })
      // Throws to skip the rest of the body: a tab that fails to load is fixme.
      test.fixme(true, `${defect.fixedBy}: ${defect.reason}`)
    }

    await openApp(page)
    await openTab(page, tab)
    // Captured before the layout assertion, so failing layouts are kept too.
    await saveScreenshot(page, testInfo, tab)

    // The expected-fail marking comes after loading on purpose: Playwright
    // 1.61.1's in-body `test.fail(condition, description)` sets the expected
    // status to failed only when the call is reached, so a load, navigation or
    // ready-wait failure stays a real failure. A tab that fails to load is a
    // `kind: 'load'` entry instead, skipped above before openApp.
    if (defect?.kind === 'layout') {
      test.fail(true, `${defect.fixedBy}: ${defect.reason}`)
      testInfo.annotations.push({ type: 'issue', description: defect.fixedBy })
    }
    await expectCleanLayout(page, `${tab} on ${testInfo.project.name}`)
  })
}
