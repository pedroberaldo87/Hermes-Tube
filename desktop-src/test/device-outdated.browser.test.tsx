// @vitest-environment node
// (Chromium) The outdated-extension line in "Connected browsers", in real layout: the preview scenarios with the
// plugin CSS, at the narrow (420) and the wide (900) width, light and dark, in both languages, with and without a
// known version. The line is never cut, stays within three lines, and "Disconnect" stays beside the name, clickable.
// The screenshots of the two "Connected browsers" scenarios show that part of the dialog at both widths, after the
// collector has walked the dialog body and put it back at the top. Skips without Playwright's Chromium. No network.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildPreview, chromiumAvailable, removeTree, tempTree } from '../preview/node.mjs'
import { type DeviceNotesMeasure, measureDeviceNotes } from './device-note-layout.mjs'

const NOTES = ['onboarding-devices-outdated', 'onboarding-setup-updated-waiting']
const SHOWN: Record<string, string> = {
  'onboarding-devices-outdated': '[data-part="device-outdated"]',
  'onboarding-browser-prefs-restart': '[data-part="browser-prefs-restart"]'
}
const WIDTHS = [420, 900]
const LANGS = ['en', 'pt']
const THEMES = ['light', 'dark']

let root = ''
let found: DeviceNotesMeasure[] = []

describe.skipIf(!chromiumAvailable())('the outdated-extension line in real layout (Chromium)', () => {
  beforeAll(async () => {
    root = tempTree({ '.keep': '' })
    await buildPreview({ outdir: `${root}/out` })
    found = await measureDeviceNotes({ outdir: `${root}/out`, notes: NOTES, shown: SHOWN, widths: WIDTHS, langs: LANGS, themes: THEMES })
  }, 600_000)

  afterAll(() => {
    if (root) removeTree(root)
  })

  it('every scenario rendered without JS errors', () => {
    expect(found).toHaveLength(3 * WIDTHS.length * LANGS.length * THEMES.length)
    for (const m of found) expect(m.errors, `${m.id} ${m.width} ${m.lang} ${m.theme}`).toEqual([])
  })

  it.each(NOTES)('%s: the line wraps, is never cut, and stays within three lines', (id) => {
    for (const m of found.filter((x) => x.id === id)) {
      // devices-outdated: an older version and one that is not reported; setup-updated-waiting: one browser
      expect(m.notes.length, `${m.width} ${m.lang} ${m.theme}`).toBe(id === 'onboarding-devices-outdated' ? 2 : 1)
      for (const n of m.notes) {
        const where = `${m.width} ${m.lang} ${m.theme} ${n.row} (${n.width}px): ${n.lines} lines · ${n.text}`
        expect(n.ellipsis, where).toBe(false)
        expect(n.cut, where).toBe(false)
        expect(n.lines, where).toBeLessThanOrEqual(3.05)
      }
    }
  })

  it.each(NOTES)('%s: "Disconnect" stays in its row, beside the name (above the line), and takes the click', (id) => {
    for (const m of found.filter((x) => x.id === id))
      for (const n of m.notes) {
        const where = `${m.width} ${m.lang} ${m.theme} ${n.row}`
        expect(n.buttonInRow, where).toBe(true)
        expect(n.buttonAboveNote, where).toBe(true)
        expect(n.buttonHit, where).toBe(true)
      }
  })

  it.each(Object.keys(SHOWN))('%s: the screenshot shows the part under test at both widths', (id) => {
    for (const m of found.filter((x) => x.id === id)) {
      const where = `${m.width} ${m.lang} ${m.theme}`
      expect(m.inView.length, where).toBeGreaterThan(0)
      expect(m.inView.every(Boolean), `${where}: ${JSON.stringify(m.inView)}`).toBe(true)
    }
  })
})
