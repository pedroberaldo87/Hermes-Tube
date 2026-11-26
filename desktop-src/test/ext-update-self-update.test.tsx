// Which extensions can update themselves from their popup ("Open the extension and click Update"): only one that
// reports a version older than the shipped one. An extension that reports no version (the first ones, still listed in
// the catalog) has no Update in its popup, nor one with the shipped number and other files. The strip sends the person
// to the popup only when every living browser that needs the update can do it there; otherwise its button is "Update
// the extension" and opens the dialog. A browser that reports no version is still called older: it is.
import { describe, expect, it } from 'vitest'
import { updatesItself } from '../lib/ext-update'
import { L, NOW_S, OLDER, OTHER, P, SHIPPED, SHIPPED_VERSION, device, dialog, fake, go, home, posts, strip, stripAction, useExtUpdateTest } from './ext-update-fixture'
import { click, flush, until } from './render'
import { sdkMock } from './sdk-mock'

useExtUpdateTest()

const CHROME_D = 'Chrome — macOS'
const BRAVE_D = 'Brave — macOS'

describe('the strip sends the person to the popup only when every living browser has Update there', () => {
  it('a browser that reports no version: no "open the extension and click Update"; "Update the extension" opens the dialog; still older', async () => {
    fake.devices = [device('d1', CHROME_D, null, null, NOW_S - 20)]
    const view = await home()
    expect(strip(view.container)?.getAttribute('data-phase')).toBe('offer')
    const text = strip(view.container)?.textContent ?? ''
    expect(text).toContain(L('update_banner.offer', { name: CHROME_D, bundled: SHIPPED_VERSION }))
    expect(text).not.toContain(L('update_banner.self'))
    expect(stripAction(view.container)?.textContent).toBe(L('pair.setup.update_action'))
    click(stripAction(view.container))
    await until(() => go(view.container))
    expect(dialog(view.container)?.textContent).not.toContain(L('update_banner.self'))
    expect(dialog(view.container)?.textContent).not.toContain(L('update_banner.other_way'))
    await flush(2)
    expect(posts()).toEqual([])
  })

  it('one older browser that reports its version: as today (open the extension and click Update; "Update another way")', async () => {
    fake.devices = [device('d1', CHROME_D, OLDER, null, NOW_S - 20)]
    const view = await home()
    expect(strip(view.container)?.textContent).toContain(`${L('update_banner.offer', { name: CHROME_D, bundled: SHIPPED_VERSION })} ${L('update_banner.self')}`)
    expect(stripAction(view.container)?.textContent).toBe(L('update_banner.other_way'))
  })

  it('one of each, both alive: no "click Update", the button opens the dialog', async () => {
    fake.devices = [device('d1', CHROME_D, OLDER, null, NOW_S - 20), device('d2', BRAVE_D, null, null, NOW_S - 10)]
    const view = await home()
    const text = strip(view.container)?.textContent ?? ''
    expect(text).not.toContain(L('update_banner.self'))
    expect(stripAction(view.container)?.textContent).toBe(L('pair.setup.update_action'))
  })

  it('PT-BR: no "Abra a extensão e clique em Atualizar" for an extension that reports no version', async () => {
    sdkMock.locale.set('pt-BR')
    fake.devices = [device('d1', CHROME_D, null, null, NOW_S - 20)]
    const view = await home()
    const text = strip(view.container)?.textContent ?? ''
    expect(text).toContain(P('update_banner.offer', { name: CHROME_D, bundled: SHIPPED_VERSION }))
    expect(text).not.toContain(P('update_banner.self'))
    expect(stripAction(view.container)?.textContent).toBe(P('pair.setup.update_action'))
  })

  it('the rule: a reported version older than the shipped one; never no version, the shipped number, or a newer one', () => {
    const shipped = { version: SHIPPED_VERSION, build: SHIPPED }
    expect(updatesItself(device('a', CHROME_D, OLDER, null, NOW_S), shipped)).toBe(true)
    expect(updatesItself(device('a', CHROME_D, null, null, NOW_S), shipped)).toBe(false)
    expect(updatesItself(device('a', CHROME_D, SHIPPED_VERSION, OTHER, NOW_S), shipped)).toBe(false)
    expect(updatesItself(device('a', CHROME_D, SHIPPED_VERSION, SHIPPED, NOW_S), shipped)).toBe(false)
    expect(updatesItself(device('a', CHROME_D, '0.3.0', null, NOW_S), shipped)).toBe(false)
  })
})
