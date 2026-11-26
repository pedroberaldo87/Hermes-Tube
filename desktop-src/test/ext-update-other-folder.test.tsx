// The write created the folder Hermes keeps (`POST /extension/setup` answers `installed`): it was not there, so the
// browser that needs the update cannot be loading HermesTube from it. The strip and the dialog state that as the fact it
// is, the same sentence for an older number, no reported number and the shipped number with other files: the browser
// loads HermesTube from another folder; remove that copy and load this folder (its path, with a copy button). Never
// "older", "Still" or "probably".
import { describe, expect, it } from 'vitest'
import type { Device } from '../../shared/api-types'
import { L, NOW_S, OLDER, OTHER, P, PATH, SHIPPED_VERSION, closedStrip, device, dialog, fake, home, phaseOf, posts, updateThroughDialog, useExtUpdateTest } from './ext-update-fixture'
import { sdkMock } from './sdk-mock'

useExtUpdateTest()

const NAME = 'Chrome — macOS'
const CASES: ReadonlyArray<[string, Device]> = [
  ['an older number', device('d1', NAME, OLDER, null, NOW_S - 20)],
  ['no version reported', device('d1', NAME, null, null, NOW_S - 20)],
  ['the same number with other files', device('d1', NAME, SHIPPED_VERSION, OTHER, NOW_S - 20)]
]
const HEDGED_EN = /\bolder\b|\bstill\b|\bprobably\b/i
const HEDGED_PT = /antiga|continua|deve carregar/i

describe('the click created the folder: the browser loads HermesTube from another one', () => {
  for (const [label, browser] of CASES) {
    it(`${label}: the strip and the dialog say it as a fact, with the folder's path`, async () => {
      fake.folder = { version: null, files: false }
      fake.devices = [browser]
      const view = await home()
      await updateThroughDialog(view)
      expect(posts()).toHaveLength(1)
      expect(phaseOf(view.container)).toBe('other_folder')
      const sentence = L('update_banner.loads_other_folder', { browser: 'Google Chrome' })
      const stripText = (await closedStrip(view))?.textContent ?? ''
      expect(stripText).toContain(sentence)
      expect(stripText).toContain(PATH)
      expect(stripText).not.toMatch(HEDGED_EN)
      const dialogText = dialog(view.container)?.textContent ?? ''
      expect(dialogText).toContain(sentence)
      expect(dialogText).not.toMatch(HEDGED_EN)
    })
  }

  it('PT-BR', async () => {
    sdkMock.locale.set('pt-BR')
    fake.folder = { version: null, files: false }
    fake.devices = [CASES[2][1]]
    const view = await home()
    await updateThroughDialog(view)
    const stripText = (await closedStrip(view))?.textContent ?? ''
    expect(stripText).toContain(P('update_banner.loads_other_folder', { browser: 'Google Chrome' }))
    expect(stripText).not.toMatch(HEDGED_PT)
  })
})
