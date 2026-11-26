// The update strip learns by itself that a browser already online started to run other files: `GET /devices` is read
// again on a slow interval (`DEVICES_RECHECK_MS`) while the HermesTube window is visible, next to the reads that
// existed (while a write waits, while its dialog is open, when `devices_online` changes). Nobody has to open the
// Devices list, and the count of browsers online does not change. No read while the window is hidden, none with the
// window connected to a Hermes on another computer, none while that computer is not known yet.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateDialog, $extUpdateRun, DEVICES_RECHECK_MS } from '../lib/ext-update'
import { $windowVisible } from '../lib/status'
import { registerLocales } from './locales'
import { advance, flush, render, until } from './render'
import { createMockCtx, host, sdkMock } from './sdk-mock'

const NOW_S = 1_762_700_000
const SAME = '0.2.1'
const SHIPPED = 'c0ffee00'.repeat(8)
const OTHER = '5eed'.repeat(16)
const PATH = '/home-folder/ana/HermesTube Extension'
const CHROME = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true } as const
const SETUP: ExtensionSetupStatus = { state: 'installed', path: PATH, bundled_version: SAME, bundled_build: SHIPPED, installed_version: SAME, platform: 'macos', browsers: [CHROME] }

function device(build: string | null): Device {
  // online the whole time: it reads the state every 30 s
  return { id: 'd1', name: 'Chrome — macOS', created_at: NOW_S - 3 * 86_400, last_seen: Math.floor(Date.now() / 1000) - 10, revoked_at: null, origin: null, ext_version: SAME, ext_build: build }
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

let build: string | null

function backend() {
  const routes: Record<string, unknown> = {
    'GET /tabs': { items: TABS },
    // the count of browsers online never changes in these tests
    'GET /status': () => serverStatus(),
    'GET /feed': { items: [], next_cursor: null, counts: { total: 0, new: 0 } },
    'GET /devices': () => ({ items: [device(build)] }),
    'GET /extension/setup': () => ({ ...SETUP }),
    'GET /playlists': { items: [] },
    'GET /demo': { loaded: false }
  }
  sdkMock.restHandler = (path, opts) => {
    const key = `${String(opts?.method ?? 'GET').toUpperCase()} ${path.split('?')[0]}`
    if (!(key in routes)) return { ok: false, error: { code: 'not_found', message: `no route ${key}` } }
    const route = routes[key]
    return Promise.resolve()
      .then(() => (typeof route === 'function' ? (route as () => unknown)() : route))
      .then((data) => ({ ok: true, data }))
  }
}

const hostAny = host as unknown as Record<string, unknown>
const strip = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update"]')
const reads = (route: string) => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'GET' && c.path.split('?')[0] === route).length
const answered = (route: string) => reads(route) > 0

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
  build = SHIPPED
  backend()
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
  delete hostAny.connections
  $windowVisible.set(true)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Home with a browser on the shipped files: no strip, the reads that decide it made and settled. */
async function mountQuiet() {
  const { HomePage } = await import('../pages/home')
  const view = render(<HomePage />)
  await until(() => answered('/devices') && answered('/status') && answered('/extension/setup'))
  await flush(15)
  expect(strip(view.container)).toBeNull()
  return view
}

describe('a browser already online starts to run other files under the same number', () => {
  it('the strip appears by itself, without the Devices list and with the same count online', async () => {
    const view = await mountQuiet()
    const devicesBefore = reads('/devices')
    build = OTHER
    await advance(DEVICES_RECHECK_MS + 1_000)
    await until(() => strip(view.container))
    expect(strip(view.container)?.getAttribute('data-phase')).toBe('offer')
    expect(reads('/devices')).toBeGreaterThan(devicesBefore)
    // the Devices list was never on screen
    expect(view.container.querySelector('[data-part="devices"]')).toBeNull()
  })

  it('the slow pace: one read per interval, not the Reload pace', async () => {
    await mountQuiet()
    const before = reads('/devices')
    await advance(3 * DEVICES_RECHECK_MS + 1_000)
    await flush(5)
    const made = reads('/devices') - before
    expect(made).toBeGreaterThanOrEqual(2)
    expect(made).toBeLessThanOrEqual(4)
    expect(DEVICES_RECHECK_MS).toBe(60_000)
  })

  it('no read while the window is hidden', async () => {
    const view = await mountQuiet()
    $windowVisible.set(false)
    await flush(5)
    const before = reads('/devices')
    build = OTHER
    await advance(5 * DEVICES_RECHECK_MS)
    await flush(5)
    expect(reads('/devices')).toBe(before)
    expect(strip(view.container)).toBeNull()
  })

  it('no read with the window connected to a Hermes on another computer', async () => {
    hostAny.connections = () => Promise.resolve([{ id: 'conn-2', kind: 'remote', label: 'Studio Mac', primary: true, tokenSet: true, tokenPreview: null }])
    const { HomePage } = await import('../pages/home')
    const view = render(<HomePage />)
    await until(() => answered('/devices') && answered('/status'))
    await flush(15)
    const before = reads('/devices')
    build = OTHER
    await advance(5 * DEVICES_RECHECK_MS)
    await flush(5)
    expect(reads('/devices')).toBe(before)
    expect(strip(view.container)).toBeNull()
  })

  it('no slow read while the computer Hermes runs on is not known yet', async () => {
    // the host never answers which connection this window uses
    hostAny.connections = () => new Promise(() => undefined)
    const { HomePage } = await import('../pages/home')
    const view = render(<HomePage />)
    await until(() => answered('/devices') && answered('/status'))
    await flush(15)
    const before = reads('/devices')
    build = OTHER
    await advance(5 * DEVICES_RECHECK_MS)
    await flush(5)
    expect(reads('/devices')).toBe(before)
    expect(strip(view.container)).toBeNull()
  })
})
