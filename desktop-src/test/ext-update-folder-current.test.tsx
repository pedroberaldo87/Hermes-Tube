// The strip calls a browser "silent" (the calm line: it did not respond) only when the folder Hermes keeps already holds
// the files it ships. A folder in state `update_available` under the shipped number holds other files: it is not
// current, so a browser that is not alive and runs other files under that number still has the update to do (the full
// strip), and is never told it did not respond to an update that was not written yet.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateDialog, $extUpdateRun, BROWSER_ALIVE_S } from '../lib/ext-update'
import { $windowVisible } from '../lib/status'
import enOnboarding from '../locales/en/onboarding.json'
import { textOf } from './fake-rest'
import { registerLocales } from './locales'
import { click, flush, render, until } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enOnboarding, key, vars)

const NOW_S = 1_762_700_000
const SAME = '0.2.1'
const SHIPPED = 'c0ffee00'.repeat(8)
const OTHER = '5eed'.repeat(16)
const PATH = '/home-folder/ana/HermesTube Extension'
const CHROME = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true } as const

/** Not alive: seen 10 minutes ago (alive = seen in the last `BROWSER_ALIVE_S`). */
const BROWSER: Device = { id: 'd1', name: 'Chrome — macOS', created_at: NOW_S - 3 * 86_400, last_seen: NOW_S - 600, revoked_at: null, origin: null, ext_version: SAME, ext_build: OTHER }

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
    devices_online: 0,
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

function backend(setup: ExtensionSetupStatus) {
  const routes: Record<string, unknown> = {
    'GET /tabs': { items: TABS },
    'GET /status': serverStatus(),
    'GET /feed': { items: [], next_cursor: null, counts: { total: 0, new: 0 } },
    'GET /devices': { items: [BROWSER] },
    'GET /extension/setup': setup,
    'GET /playlists': { items: [] },
    'GET /demo': { loaded: false }
  }
  sdkMock.restHandler = (path, opts) => {
    const key = `${String(opts?.method ?? 'GET').toUpperCase()} ${path.split('?')[0]}`
    if (!(key in routes)) return { ok: false, error: { code: 'not_found', message: `no route ${key}` } }
    return Promise.resolve({ ok: true, data: structuredClone(routes[key]) })
  }
}

const anyStrip = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update"]')
const dialog = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update-dialog"]')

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

async function home(setup: ExtensionSetupStatus) {
  backend(setup)
  const { HomePage } = await import('../pages/home')
  const view = render(<HomePage />)
  await until(() => anyStrip(view.container))
  await flush(10)
  return view
}

describe('a browser that is not alive, same number, other files', () => {
  it('folder `update_available` under the shipped number: the full strip with the update, never "did not respond"', async () => {
    expect(NOW_S - BROWSER.last_seen!).toBeGreaterThan(BROWSER_ALIVE_S)
    const view = await home({ state: 'update_available', path: PATH, bundled_version: SAME, bundled_build: SHIPPED, installed_version: SAME, platform: 'macos', browsers: [CHROME] })
    const strip = anyStrip(view.container)
    expect(strip?.getAttribute('data-phase')).not.toBe('silent')
    expect(strip?.getAttribute('data-phase')).toBe('offer')
    expect(view.text()).not.toContain(L('update_banner.silent'))
    // its line in the dialog: waiting for the update, no Disconnect offer
    click(strip!.querySelector<HTMLElement>('[data-part="banner-action"]'))
    await until(() => dialog(view.container)?.querySelector('[data-part="ext-update-browser"]'))
    const row = dialog(view.container)!.querySelector<HTMLElement>('[data-part="ext-update-browser"][data-id="d1"]')
    expect(row?.getAttribute('data-state')).toBe('waiting')
    expect(row?.textContent).not.toContain(L('update_banner.silent'))
  })

  it('folder already holding the shipped files (`installed`): the calm line, as before', async () => {
    const view = await home({ state: 'installed', path: PATH, bundled_version: SAME, bundled_build: SHIPPED, installed_version: SAME, platform: 'macos', browsers: [CHROME] })
    expect(anyStrip(view.container)?.getAttribute('data-phase')).toBe('silent')
    expect(view.text()).toContain(L('update_banner.silent'))
  })
})
