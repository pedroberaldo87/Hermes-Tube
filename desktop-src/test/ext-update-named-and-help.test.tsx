// Two things the strip must keep true across the write:
//   - the browser it names stays the same one before and after the click, also for a browser whose extension calls
//     itself "Chrome" while Hermes found it under another name (Chromium, Arc);
//   - the help for "Reload was pressed and nothing changed" is only for a browser that was open at the click: one that
//     was closed then and opens later has not been reloaded yet, so nothing tells it to remove a copy.
import { describe, expect, it } from 'vitest'
import type { ExtensionBrowser } from '../../shared/api-types'
import { DEVICES_RECHECK_MS, OTHER_FOLDER_HELP_AFTER_MS, RELOAD_POLL_MS, installedBrowserOf } from '../lib/ext-update'
import { BRAVE, CHROME, L, NOW_S, OLDER, SHIPPED, SHIPPED_VERSION, closedStrip, device, go, help, home, phaseOf, posts, reopenInDialog, rowOf, stepOf, stripAction, updateThroughDialog, useExtUpdateTest, fake } from './ext-update-fixture'
import { advance, click, until } from './render'

useExtUpdateTest()

const nowS = () => Math.floor(Date.now() / 1000)
const CHROMIUM: ExtensionBrowser = { key: 'chromium', name: 'Chromium', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true }
const ARC: ExtensionBrowser = { key: 'arc', name: 'Arc', extensions_url: 'arc://extensions/', sandbox: null, app_id: null, folder_visible: true }

describe('a browser whose extension calls itself Chrome, found by Hermes as Chromium', () => {
  it('is named Chromium before the write, on the Reload step and by "Open the Extensions page"', async () => {
    fake.browsers = [CHROMIUM]
    fake.devices = [device('d_1', 'Chrome — Linux', OLDER, null, NOW_S - 10)]
    const view = await home()
    click(stripAction(view.container))
    await until(() => go(view.container))
    expect(go(view.container)?.textContent).toContain('Chromium')
    click(go(view.container))
    await until(() => phaseOf(view.container) === 'reload')
    expect(posts()[0].opts?.body).toEqual({ browser: 'chromium', open_folder: false })
    const closed = (await closedStrip(view))?.textContent
    expect(closed).toContain(L('pair.setup.step_reload', { browser: 'Chromium' }))
    expect(closed).not.toContain('Chrome — Linux')
    click(reopenInDialog(view.container))
    await until(() => posts().length === 2)
    expect(posts()[1].opts?.body).toEqual({ browser: 'chromium', open_folder: false })
  })

  it('the name is matched only when it leaves no doubt', () => {
    const d = { name: 'Chrome — macOS' }
    expect(installedBrowserOf(d, [CHROMIUM])?.key).toBe('chromium')
    expect(installedBrowserOf(d, [ARC])?.key).toBe('arc')
    // Chrome itself is there: it is Chrome
    expect(installedBrowserOf(d, [CHROMIUM, CHROME])?.key).toBe('chrome')
    // two candidates and no Chrome: no guess
    expect(installedBrowserOf(d, [CHROMIUM, ARC])).toBeNull()
    // another browser's name is never guessed
    expect(installedBrowserOf({ name: 'Brave — macOS' }, [CHROMIUM])).toBeNull()
  })
})

describe('a browser that was closed at the click and opens later', () => {
  it('gets the Reload step, never the help for a Reload that changed nothing', async () => {
    fake.browsers = [CHROME, BRAVE]
    const chrome = (version: string, build: string | null, seen: number) => device('d_chrome', 'Chrome — macOS', version, build, seen, { created_at: NOW_S - 30 * 86_400 })
    const brave = (seen: number) => device('d_brave', 'Brave — macOS', OLDER, null, seen, { created_at: NOW_S - 23 * 86_400 })
    const closedAt = NOW_S - 3600
    fake.devices = [chrome(OLDER, null, NOW_S - 10), brave(closedAt)]
    const view = await home()
    await updateThroughDialog(view)

    // Chrome is reloaded; Brave stays closed for five minutes
    fake.devices = [chrome(SHIPPED_VERSION, SHIPPED, nowS() + 1), brave(closedAt)]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => rowOf(view.container, 'd_chrome')?.getAttribute('data-state') === 'updated')
    for (let i = 0; i < 5; i++) await advance(DEVICES_RECHECK_MS)

    // Brave opens with the old copy and keeps reporting it for two minutes
    for (let i = 0; i < 6; i++) {
      fake.devices = [fake.devices[0], brave(nowS())]
      await advance(Math.max(DEVICES_RECHECK_MS, OTHER_FOLDER_HELP_AFTER_MS) / 3 + 10)
    }
    await until(() => stepOf(view.container, 'reload')?.textContent?.includes(L('pair.setup.step_reload', { browser: 'Brave' })) ?? false)
    const closed = await closedStrip(view)
    expect(closed?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Brave' }))
    expect(help(closed)).toBeNull()
    expect(view.container.textContent).not.toContain(L('update_banner.other_folder_if', { browser: 'Brave' }))
  })
})
