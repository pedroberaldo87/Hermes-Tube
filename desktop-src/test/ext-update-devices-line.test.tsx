// The Devices list line of a browser that needs the extension update. When the folder Hermes keeps already holds the
// shipped version and files (the write was done; the browser was closed or not reloaded), "Update the files" is a step
// already done: the line says only what is left, press Reload on the HermesTube card, with the existing condition for
// another folder. With the folder not current, the lines of before.
import { describe, expect, it } from 'vitest'
import type { Device } from '../../shared/api-types'
import { DevicesSection } from '../dialogs/onboarding/devices'
import { L, NOW_S, OLDER, OTHER, P, SHIPPED_VERSION, device, fake, reads, useExtUpdateTest } from './ext-update-fixture'
import { render, until } from './render'
import { sdkMock } from './sdk-mock'

useExtUpdateTest()

const NAME = 'Chrome — macOS'
const NEEDS: ReadonlyArray<[string, Device]> = [
  ['an older number', device('d1', NAME, OLDER, null, NOW_S - 20)],
  ['no version reported', device('d1', NAME, null, null, NOW_S - 20)],
  ['the same number with other files', device('d1', NAME, SHIPPED_VERSION, OTHER, NOW_S - 20)]
]

async function line(browser: Device) {
  fake.devices = [browser]
  const view = render(<DevicesSection />)
  await until(() => view.container.querySelector('[data-part="device-row"][data-id="d1"] [data-part="device-outdated"]') && reads('GET /extension/setup') > 0)
  return view.container.querySelector('[data-part="device-row"][data-id="d1"] [data-part="device-outdated"]')?.textContent ?? ''
}

describe('the folder already holds the shipped files', () => {
  for (const [label, browser] of NEEDS) {
    it(`${label}: the line says only Reload (and the other-folder condition), never "Update the files"`, async () => {
      fake.folder = { version: SHIPPED_VERSION, files: true }
      const text = await line(browser)
      expect(text).toContain(L('devices.reload_left'))
      expect(text).not.toMatch(/Update the files/)
      expect(text).not.toMatch(/\bolder\b/i)
    })
  }

  it('PT-BR', async () => {
    sdkMock.locale.set('pt-BR')
    fake.folder = { version: SHIPPED_VERSION, files: true }
    const text = await line(NEEDS[0][1])
    expect(text).toContain(P('devices.reload_left'))
    expect(text).not.toMatch(/Atualize os arquivos/)
  })
})

describe('the folder is not current: the lines of before', () => {
  it('an older number', async () => {
    fake.folder = { version: OLDER, files: true }
    expect(await line(NEEDS[0][1])).toContain(L('devices.outdated', { version: OLDER }))
  })
  it('no version reported', async () => {
    fake.folder = { version: OLDER, files: true }
    expect(await line(NEEDS[1][1])).toContain(L('devices.outdated_unknown'))
  })
  it('the same number with other files, and a folder with the shipped number but other files', async () => {
    fake.folder = { version: SHIPPED_VERSION, files: false }
    expect(await line(NEEDS[2][1])).toContain(L('devices.other_files'))
  })
})
