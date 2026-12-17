import type { Tab } from './app'

/** A known defect on one tab, for the listed device projects. */
export type KnownDefect = {
  tab: Tab
  /** Playwright project names, e.g. `iphone-webkit`. */
  projects: string[]
  /**
   * `'layout'`: the tab loads but fails the layout check; its test is marked
   * expected-fail. `'load'`: the tab fails to load; its test is skipped as
   * `fixme` (added only after the owner intakes an F-ID for the failure).
   */
  kind: 'layout' | 'load'
  /**
   * The F-ID of the feature that fixes it (`/^F\d+$/`). A plain string, not a
   * union, so later features can add entries with their own F-IDs.
   */
  fixedBy: string
  reason: string
}

/** At most one entry per (tab, project). */
export const KNOWN_DEFECTS: KnownDefect[] = [
  {
    tab: 'Meals',
    projects: ['iphone-webkit'],
    kind: 'layout',
    fixedBy: 'F47',
    reason: 'offscreen: div "Dinner" @(295,230 70x64) is outside the visible span 36..354',
  },
  {
    tab: 'Pantry',
    projects: ['iphone-webkit'],
    kind: 'layout',
    fixedBy: 'F45',
    reason: 'offscreen: button "Scan Item" @(309,149 100x117) is outside the visible span 12..378',
  },
  {
    tab: 'Pantry',
    projects: ['android-chromium'],
    kind: 'layout',
    fixedBy: 'F45',
    reason: 'offscreen: button "Scan Item" @(322,144 102x117) is outside the visible span 12..400',
  },
  {
    tab: 'Utilities',
    projects: ['iphone-webkit'],
    kind: 'layout',
    fixedBy: 'F45',
    reason: 'overlap: button @(96,444 56x37) overlaps div @(112,444 32x32) by 32x32 px',
  },
  {
    tab: 'Utilities',
    projects: ['android-chromium'],
    kind: 'layout',
    fixedBy: 'F45',
    reason: 'overlap: button @(110,445 56x37) overlaps div @(117,444 32x32) by 32x32 px',
  },
]

// Fails the run at load on a malformed F-ID or a second entry for a (tab,
// project), which `knownDefect`'s `find` would otherwise hide.
const seen = new Set<string>()
for (const defect of KNOWN_DEFECTS) {
  if (!/^F\d+$/.test(defect.fixedBy)) {
    throw new Error(`KNOWN_DEFECTS: fixedBy "${defect.fixedBy}" is not an F-ID`)
  }
  for (const project of defect.projects) {
    const key = `${defect.tab} on ${project}`
    if (seen.has(key)) throw new Error(`KNOWN_DEFECTS: more than one entry for ${key}`)
    seen.add(key)
  }
}

export function knownDefect(tab: Tab, projectName: string): KnownDefect | undefined {
  return KNOWN_DEFECTS.find(defect => defect.tab === tab && defect.projects.includes(projectName))
}
