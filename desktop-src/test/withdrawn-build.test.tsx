// What the Desktop says when a browser runs other files under the version number the plugin ships (as a withdrawn
// build did: it carried the shipped number with other files), and how the Reload step ends.
//
// World: `GET /extension/setup` → `update_available`, installed and bundled with the same number, and the shipped
// build stamp (`bundled_build`); `GET /devices` → one paired browser, seen 30 s ago, reporting that same number with
// another stamp: none (a withdrawn build, older than the stamp) or another build's.
//
// The number alone cannot tell those files apart; the stamp the extension's service worker reports can
// (`GET /ext/state?b=`, `GET /devices` `ext_build`). So the browser counts as needing the update: the Devices list says
// it does not run the files Hermes ships, the strip appears and its dialog offers the update. After the files are written, the
// Reload step stays while the browser reports the old stamp (the same number never ends it) and ends with "Extension
// updated" once it reports the shipped version and the shipped stamp.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionBrowser, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { DevicesSection } from '../dialogs/onboarding/devices'
import { LIVE_POLL_MS } from '../dialogs/onboarding/model'
import { ExtensionSetup } from '../dialogs/onboarding/setup'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateDialog, $extUpdateRun, needsUpdate, olderExtension, outdatedDevices } from '../lib/ext-update'
import { $windowVisible } from '../lib/status'
import enJson from '../locales/en/onboarding.json'
import { textOf } from './fake-rest'
import { registerLocales } from './locales'
import { advance, click, flush, render, until } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enJson, key, vars)

const NOW_S = 1_762_700_000
const SAME = '0.2.1'
/** the stamp of the build the plugin ships */
const SHIPPED = 'c0ffee00'.repeat(8)
/** another build's stamp under the same number */
const OTHER = '5eed'.repeat(16)
/** what the browser reports as its stamp: none (a withdrawn build, older than the stamp) or another build's */
const OLD_STAMPS: ReadonlyArray<[string, string | null]> = [
  ['a withdrawn build (no stamp)', null],
  ['another build of the same number', OTHER]
]
const PATH = '/home-folder/ana/HermesTube Extension'
const CHROME: ExtensionBrowser = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true }

/** The folder holds other files under the version number of the bundled build. */
const WITHDRAWN_FOLDER: ExtensionSetupStatus = {
  state: 'update_available',
  path: PATH,
  bundled_version: SAME,
  bundled_build: SHIPPED,
  installed_version: SAME,
  platform: 'macos',
  browsers: [CHROME]
}

/** The answer of the second click: the files rewritten, only the Extensions page opened. */
const WRITTEN: ExtensionSetupResult = {
  state: 'installed',
  action: 'updated',
  path: PATH,
  version: SAME,
  build: SHIPPED,
  opened: { extensions_page: true, folder: false },
  open_problem: null,
  platform: 'macos',
  browser: CHROME
}

/** The browser that runs other files under the same number: it reports that number before and after the files change. */
const BROWSER: Device = {
  id: 'd1',
  name: 'Chrome — macOS',
  created_at: NOW_S - 3 * 86_400,
  last_seen: NOW_S - 30,
  revoked_at: null,
  origin: null,
  ext_version: SAME,
  ext_build: null
}

function serverStatus(): StatusResponse {
  return {
    new_total: 0,
    new_by_tab: [],
    fav_new: [],
    ext_endpoint_up: true,
    last_rss_at: null,
    refresh_running: false,
    queue_pending: 0,
    search_pending: 0,
    devices_online: 1,
    ext_port: 47615,
    rss_down_since: null,
    rss_fallback_channels: 0,
    channels_total: 40,
    subscribed_total: 34
  }
}

function rules(): TabRules {
  return {
    include: { folders: [], tags: [], channels: [], themes: [], lenses: [], all: true, favorites: false },
    exclude: { folders: [], tags: [], channels: [], shorts: false },
    filters: { only_new: true, per_channel: null, min_s: null, max_s: null },
    mode: 'fresh'
  } as TabRules
}
const TABS: Tab[] = [{ id: 'all-new', name: 'All new', kind: 'mixed', rules: rules(), icon: null, filters: {}, sort: 0, builtin: true }]

type Route = unknown | ((body: unknown) => unknown)

function backend(routes: Record<string, Route>) {
  sdkMock.restHandler = (path, opts) => {
    const key = `${String(opts?.method ?? 'GET').toUpperCase()} ${path.split('?')[0]}`
    if (!(key in routes)) return { ok: false, error: { code: 'not_found', message: `no route ${key}` } }
    const route = routes[key]
    return Promise.resolve()
      .then(() => (typeof route === 'function' ? (route as (b: unknown) => unknown)(opts?.body) : route))
      .then(
        (data) => ({ ok: true, data }),
        (error: unknown) => ({ ok: false, error })
      )
  }
}

const $ = (root: ParentNode, sel: string) => root.querySelector<HTMLElement>(sel)
const posts = () => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'POST' && c.path.startsWith('/extension/setup')).map((c) => c.opts?.body)
const answered = (key: string) => sdkMock.restCalls.some((c) => `${String(c.opts?.method ?? 'GET').toUpperCase()} ${c.path.split('?')[0]}` === key)
const phase = (root: ParentNode) => $(root, '[data-part="ext-setup"]')?.getAttribute('data-phase') ?? null
const first = (root: ParentNode) => $(root, '[data-part="ext-setup-action"]')
const second = (root: ParentNode) => $(root, '[data-part="ext-setup-go"]')
const reloadStep = (root: ParentNode) => $(root, '[data-part="steps"] li[data-step="reload"]')
const updatedEnd = (root: ParentNode) => $(root, '[data-part="ext-setup-updated"]')

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW_S * 1000)
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
  $windowVisible.set(true)
  $dialogStack.set([])
  $extUpdateRun.set(null)
  $extUpdateDialog.set(null)
  sdkMock.locale.set('en')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the setup part of the Welcome dialog, with other files under the shipped number in the folder', () => {
  it('offers the repair: title, description and the button "Update the files" (pair.setup.repair_action)', async () => {
    backend({ 'GET /extension/setup': WITHDRAWN_FOLDER, 'POST /extension/setup': WRITTEN, 'GET /devices': { items: [BROWSER] } })
    const view = render(<ExtensionSetup connected={false} />)
    await flush(10)
    expect(phase(view.container)).toBe('update')
    expect(view.text()).toContain(L('pair.setup.repair_title'))
    expect(view.text()).toContain(L('pair.setup.repair_desc', { version: SAME }))
    expect(first(view.container)?.textContent).toContain(L('pair.setup.repair_action'))
    expect(first(view.container)?.textContent).not.toContain(L('pair.setup.update_action'))
    expect(posts()).toEqual([])
  })

  for (const [label, stamp] of OLD_STAMPS) {
    it(`${label}: after the files are written, the Reload step stays while the browser reports the old stamp, and ends with "Extension updated" once it reports the shipped version and stamp`, async () => {
      let items: Device[] = [{ ...BROWSER, ext_build: stamp }]
      backend({ 'GET /extension/setup': WITHDRAWN_FOLDER, 'POST /extension/setup': WRITTEN, 'GET /devices': () => ({ items: items.map((d) => ({ ...d })) }) })
      const done = vi.fn()
      const view = render(<ExtensionSetup connected={false} onDone={done} />)
      await flush(10)
      click(first(view.container))
      await flush(5)
      expect(phase(view.container)).toBe('update_guide')
      expect(reloadStep(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))

      click(second(view.container))
      await flush(10)
      expect(posts()).toEqual([{ browser: 'chrome', open_folder: false }])
      await until(() => answered('GET /devices'))
      await flush(10)

      // the same number with the old stamp: Reload was not pressed yet, the step stays as the thing to do
      expect(updatedEnd(view.container)).toBeNull()
      expect(view.text()).not.toContain(L('pair.setup.updated_title'))
      expect(view.text()).toContain(L('pair.setup.step_restored', { version: SAME })) // step 1, done
      expect(reloadStep(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
      await act(async () => {
        await advance(LIVE_POLL_MS * 3)
      })
      await flush(5)
      expect(updatedEnd(view.container)).toBeNull()
      expect(reloadStep(view.container)).not.toBeNull()

      // Reload pressed: the browser reports the shipped version and the shipped stamp
      items = [{ ...BROWSER, ext_build: SHIPPED, last_seen: NOW_S }]
      await act(async () => {
        await advance(LIVE_POLL_MS)
      })
      await flush(5)
      expect(updatedEnd(view.container)?.textContent).toContain(L('pair.setup.updated_title'))
      expect(posts()).toHaveLength(1)
    })
  }

  it('the same number alone never ends it: a browser that reports it with a stamp other than the shipped one keeps the step', async () => {
    let items: Device[] = [{ ...BROWSER, ext_version: '0.1.0', ext_build: null }]
    backend({
      'GET /extension/setup': { ...WITHDRAWN_FOLDER, installed_version: '0.1.0' },
      'POST /extension/setup': WRITTEN,
      'GET /devices': () => ({ items: items.map((d) => ({ ...d })) })
    })
    const view = render(<ExtensionSetup connected={false} />)
    await flush(10)
    click(first(view.container))
    await flush(5)
    click(second(view.container))
    await flush(10)
    await until(() => answered('GET /devices'))
    await flush(10)
    expect(updatedEnd(view.container)).toBeNull()
    for (const stamp of [null, OTHER]) {
      items = [{ ...BROWSER, ext_version: SAME, ext_build: stamp }]
      await act(async () => {
        await advance(LIVE_POLL_MS)
      })
      await flush(5)
      expect(updatedEnd(view.container)).toBeNull()
      expect(reloadStep(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    }
    items = [{ ...BROWSER, ext_version: SAME, ext_build: SHIPPED }]
    await act(async () => {
      await advance(LIVE_POLL_MS)
    })
    await flush(5)
    expect(updatedEnd(view.container)?.textContent).toContain(L('pair.setup.updated_title'))
  })
})

describe('the Devices list, with a browser that runs other files under the shipped number', () => {
  for (const [label, stamp] of OLD_STAMPS) {
    it(`${label}: the browser is listed with the line that it does not run the files Hermes ships (not "older")`, async () => {
      backend({ 'GET /devices': { items: [{ ...BROWSER, ext_build: stamp }] }, 'GET /extension/setup': WITHDRAWN_FOLDER })
      const view = render(<DevicesSection />)
      await until(() => $(view.container, '[data-part="device-row"]'))
      await until(() => answered('GET /extension/setup'))
      await until(() => $(view.container, '[data-part="device-outdated"]'))
      const row = $(view.container, '[data-part="device-row"][data-id="d1"]')
      expect(row?.textContent).toContain('Chrome — macOS')
      expect(row?.querySelector('[data-part="device-outdated"]')?.textContent).toContain(L('devices.other_files'))
      expect(row?.querySelector('[data-part="device-outdated"]')?.textContent).not.toContain(L('devices.outdated', { version: SAME }))
      // the number alone is not older; the stamp makes the difference
      expect(olderExtension(SAME, SAME)).toBe(false)
      expect(needsUpdate({ ext_version: SAME, ext_build: stamp }, { version: SAME, build: SHIPPED })).toBe(true)
    })
  }

  it('the browser that runs the shipped files: no line', async () => {
    backend({ 'GET /devices': { items: [{ ...BROWSER, ext_build: SHIPPED }] }, 'GET /extension/setup': WITHDRAWN_FOLDER })
    const view = render(<DevicesSection />)
    await until(() => $(view.container, '[data-part="device-row"]'))
    await until(() => answered('GET /extension/setup'))
    await flush(10)
    expect($(view.container, '[data-part="device-outdated"]')).toBeNull()
  })
})

const strip = (root: ParentNode) => $(root, '[data-part="ext-update"]')
const stripAction = (root: ParentNode) => strip(root)?.querySelector<HTMLElement>('[data-part="banner-action"]') ?? null
const updateDialog = (root: ParentNode) => $(root, '[data-part="ext-update-dialog"]')

describe('the update strip above the tabs, with a browser that runs other files under the shipped number', () => {
  for (const [label, stamp] of OLD_STAMPS) {
    it(`${label}: the strip appears and its dialog offers the update`, async () => {
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          observe() {}
          unobserve() {}
          disconnect() {}
        }
      )
      const browser: Device = { ...BROWSER, ext_build: stamp }
      backend({
        'GET /tabs': { items: TABS },
        'GET /status': serverStatus(),
        'GET /feed': { items: [], next_cursor: null, counts: { total: 0, new: 0 } },
        'GET /devices': { items: [browser] },
        'GET /extension/setup': WITHDRAWN_FOLDER,
        'POST /extension/setup': WRITTEN,
        'GET /playlists': { items: [] },
        'GET /demo': { loaded: false }
      })
      const { HomePage } = await import('../pages/home')
      const view = render(<HomePage />)
      await flush(15)
      await until(() => stripAction(view.container))
      expect(strip(view.container)?.getAttribute('data-phase')).toBe('offer')
      expect(outdatedDevices([browser], { version: SAME, build: SHIPPED }, NOW_S)).toEqual([browser])
      click(stripAction(view.container))
      await until(() => updateDialog(view.container)?.querySelector('[data-part="ext-update-go"]'))
      expect(updateDialog(view.container)?.getAttribute('data-phase')).toBe('offer')
      expect(updateDialog(view.container)?.querySelector('[data-part="ext-update-go"]')?.textContent).toContain(L('pair.setup.update_open', { browser: 'Google Chrome' }))
      expect(posts()).toEqual([])
    })
  }
})
