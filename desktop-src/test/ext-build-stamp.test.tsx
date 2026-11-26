// Which browsers need the extension update, now that the extension reports its build stamp (`GET /devices`
// `ext_build`) and the plugin answers the stamp of the copy it ships (`GET /extension/setup` `bundled_build`).
//
// One rule (lib/ext-update.ts `needsUpdate`), used by the Devices list, the update strip and its dialog, and the setup
// dialog's Reload step: a browser needs the update when its version is older than the shipped one, or equal with a
// stamp other than the shipped one (none counts as other once the plugin knows its own). A newer version is never
// asked to go back. A plugin that answers no `bundled_build` (an older plugin, e.g. while it is updated with the app
// open) is compared by number, as before the stamp.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionBrowser, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { DevicesSection } from '../dialogs/onboarding/devices'
import { LIVE_POLL_MS } from '../dialogs/onboarding/model'
import { ExtensionSetup } from '../dialogs/onboarding/setup'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateDialog, $extUpdateRun, dialogEnd, needsUpdate, outdatedDevices, reloadEnd, shippedOf } from '../lib/ext-update'
import { $windowVisible } from '../lib/status'
import enJson from '../locales/en/onboarding.json'
import { textOf } from './fake-rest'
import { registerLocales } from './locales'
import { advance, click, flush, render, until } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enJson, key, vars)

const NOW_S = 1_762_700_000
const SHIPPED_VERSION = '0.2.1'
const SHIPPED = 'c0ffee00'.repeat(8)
const OTHER = '5eed'.repeat(16)
const PATH = '/home-folder/ana/HermesTube Extension'
const CHROME: ExtensionBrowser = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true }

function device(version: string | null, build: string | null | undefined, extra: Partial<Device> = {}): Device {
  const d: Device = { id: 'd1', name: 'Chrome — macOS', created_at: NOW_S - 3 * 86_400, last_seen: NOW_S - 30, revoked_at: null, origin: null, ext_version: version, ...extra }
  if (build !== undefined) d.ext_build = build
  return d
}

/** A new plugin: it knows the stamp of what it ships. */
function setup(extra: Partial<ExtensionSetupStatus> = {}): ExtensionSetupStatus {
  return { state: 'installed', path: PATH, bundled_version: SHIPPED_VERSION, bundled_build: SHIPPED, installed_version: SHIPPED_VERSION, platform: 'macos', browsers: [CHROME], ...extra }
}

/** An older plugin: no `bundled_build` in its answer, no `build` in its write. */
function olderSetup(extra: Partial<ExtensionSetupStatus> = {}): ExtensionSetupStatus {
  const s = setup(extra)
  delete s.bundled_build
  return s
}

function written(build?: string | null): ExtensionSetupResult {
  const r: ExtensionSetupResult = {
    state: 'installed',
    action: 'updated',
    path: PATH,
    version: SHIPPED_VERSION,
    opened: { extensions_page: true, folder: false },
    open_problem: null,
    platform: 'macos',
    browser: CHROME
  }
  if (build !== undefined) r.build = build
  return r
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
const answered = (key: string) => sdkMock.restCalls.some((c) => `${String(c.opts?.method ?? 'GET').toUpperCase()} ${c.path.split('?')[0]}` === key)
const strip = (root: ParentNode) => $(root, '[data-part="ext-update"]')
const outdatedLine = (root: ParentNode) => $(root, '[data-part="device-outdated"]')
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
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function devicesList(d: Device, status: ExtensionSetupStatus) {
  backend({ 'GET /devices': { items: [d] }, 'GET /extension/setup': status })
  const view = render(<DevicesSection />)
  await until(() => $(view.container, '[data-part="device-row"]'))
  await until(() => answered('GET /extension/setup'))
  await flush(10)
  return view
}

async function home(d: Device, status: ExtensionSetupStatus) {
  backend({
    'GET /tabs': { items: TABS },
    'GET /status': serverStatus(),
    'GET /feed': { items: [], next_cursor: null, counts: { total: 0, new: 0 } },
    'GET /devices': { items: [d] },
    'GET /extension/setup': status,
    'POST /extension/setup': written(SHIPPED),
    'GET /playlists': { items: [] },
    'GET /demo': { loaded: false }
  })
  const { HomePage } = await import('../pages/home')
  const view = render(<HomePage />)
  await flush(15)
  await until(() => answered('GET /devices') && answered('GET /status'))
  await flush(15)
  return view
}

describe('the rule', () => {
  const shipped = { version: SHIPPED_VERSION, build: SHIPPED }
  it.each([
    ['an older version without a stamp (an extension older than the stamp)', device('0.1.0', null), true],
    ['an older version with a stamp', device('0.1.0', OTHER), true],
    ['an extension that reports no version at all', device(null, null), true],
    ['the shipped number without a stamp (a withdrawn build)', device(SHIPPED_VERSION, null), true],
    ['the shipped number, another stamp', device(SHIPPED_VERSION, OTHER), true],
    ['the shipped number, a plugin that sends no ext_build', device(SHIPPED_VERSION, undefined), true],
    ['the shipped version and stamp', device(SHIPPED_VERSION, SHIPPED), false],
    ['a newer version, another stamp', device('0.3.0', OTHER), false],
    ['a newer version without a stamp', device('0.3.0', null), false]
  ])('%s → %s', (_label, d, expected) => {
    expect(needsUpdate(d, shipped)).toBe(expected)
  })

  it('a plugin without bundled_build: by number, as before', () => {
    const byNumber = shippedOf(olderSetup())
    expect(byNumber).toEqual({ version: SHIPPED_VERSION, build: null })
    expect(needsUpdate(device(SHIPPED_VERSION, null), byNumber)).toBe(false)
    expect(needsUpdate(device(SHIPPED_VERSION, OTHER), byNumber)).toBe(false)
    expect(needsUpdate(device('0.1.0', null), byNumber)).toBe(true)
    expect(needsUpdate(device('0.3.0', null), byNumber)).toBe(false)
    // a version alone, as the older callers pass it
    expect(needsUpdate(device(SHIPPED_VERSION, OTHER), SHIPPED_VERSION)).toBe(false)
  })

  it('nothing known about the plugin or the browser: no update asked', () => {
    expect(needsUpdate(device('0.1.0', null), null)).toBe(false)
    expect(needsUpdate(device('0.1.0', null), { version: null, build: SHIPPED })).toBe(false)
    expect(needsUpdate({ ext_version: undefined }, { version: SHIPPED_VERSION, build: SHIPPED })).toBe(false)
  })

  it('the strip, its dialog and the Reload step follow the same rule', () => {
    const shippedBrowser = device(SHIPPED_VERSION, SHIPPED)
    const other = device(SHIPPED_VERSION, OTHER, { id: 'd2' })
    expect(outdatedDevices([shippedBrowser, other], shipped, NOW_S).map((d) => d.id)).toEqual(['d2'])
    expect(dialogEnd(['d2'], [other], shipped)).toBeNull()
    expect(dialogEnd(['d2'], [{ ...other, ext_build: SHIPPED }], shipped)).toBe('updated')
    expect(reloadEnd(['d2'], [other], shipped)).toBeNull()
    expect(reloadEnd(['d2'], [{ ...other, ext_build: SHIPPED }], shipped)).toBe('updated')
    // without the stamp written (an older plugin): by number
    expect(reloadEnd(['d2'], [other], SHIPPED_VERSION)).toBe('updated')
  })
})

describe('a browser of an older version, or of a withdrawn build, against a plugin that knows its stamp', () => {
  it.each([
    ['an older version without a stamp', device('0.1.0', null), L('devices.outdated', { version: '0.1.0' })],
    ['a withdrawn build: the shipped number without a stamp', device(SHIPPED_VERSION, null), L('devices.other_files')],
    ['an extension that reports no version', device(null, null), L('devices.outdated_unknown')]
  ])('%s: the Devices list shows the line that says what to do', async (_label, d, text) => {
    // the folder not updated yet (with it current, only Reload is left: ext-update-devices-line.test.tsx)
    const view = await devicesList(d, setup({ state: 'update_available', installed_version: '0.1.0' }))
    await until(() => outdatedLine(view.container))
    expect(outdatedLine(view.container)?.textContent).toContain(text)
  })

  it.each([
    ['an older version without a stamp', device('0.1.0', null)],
    ['a withdrawn build: the shipped number without a stamp', device(SHIPPED_VERSION, null)]
  ])('%s: the strip appears', async (_label, d) => {
    const view = await home(d, setup())
    await until(() => strip(view.container))
    expect(strip(view.container)?.getAttribute('data-phase')).toBe('offer')
  })
})

describe('a browser of a newer version: as before', () => {
  it('no line in the Devices list, whatever its stamp', async () => {
    for (const stamp of [null, OTHER]) {
      const view = await devicesList(device('0.3.0', stamp), setup())
      expect(outdatedLine(view.container)).toBeNull()
      view.unmount()
    }
  })

  it('no strip', async () => {
    const view = await home(device('0.3.0', OTHER), setup())
    expect(strip(view.container)).toBeNull()
  })
})

describe('a plugin that answers no bundled_build (older plugin, or updated with the app open): by number, as before', () => {
  it('the shipped number with another stamp or none: no line, no strip', async () => {
    for (const stamp of [null, OTHER]) {
      const view = await devicesList(device(SHIPPED_VERSION, stamp), olderSetup())
      expect(outdatedLine(view.container)).toBeNull()
      view.unmount()
    }
    const view = await home(device(SHIPPED_VERSION, OTHER), olderSetup())
    expect(strip(view.container)).toBeNull()
  })

  it('an older number: the line and the strip, as before', async () => {
    const list = await devicesList(device('0.1.0', null), olderSetup({ state: 'update_available', installed_version: '0.1.0' }))
    await until(() => outdatedLine(list.container))
    expect(outdatedLine(list.container)?.textContent).toContain(L('devices.outdated', { version: '0.1.0' }))
    list.unmount()
    const view = await home(device('0.1.0', null), olderSetup())
    await until(() => strip(view.container))
  })

  it('the Reload step ends once the browser reports the version written, whatever its stamp', async () => {
    let items: Device[] = [device('0.1.0', null)]
    backend({
      'GET /extension/setup': olderSetup({ state: 'update_available', installed_version: '0.1.0' }),
      'POST /extension/setup': written(),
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
    expect(reloadStep(view.container)).not.toBeNull()
    items = [device(SHIPPED_VERSION, OTHER)]
    await act(async () => {
      await advance(LIVE_POLL_MS)
    })
    await flush(5)
    expect(updatedEnd(view.container)?.textContent).toContain(L('pair.setup.updated_title'))
  })
})
