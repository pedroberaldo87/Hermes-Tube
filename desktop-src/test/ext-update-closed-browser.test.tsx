// A browser that did not respond after the files were updated (closed, or gone). Measured in Chromium: a browser
// closed while its folder was replaced keeps running the old service worker when it opens again, with a higher number
// and with the same number alike; only Reload on the extension's card loads the new files. So the line never says it
// gets the new version when it opens: it says what to do when it opens (press Reload). When that browser opens and
// reports the shipped number with its old files, the strip asks for Reload, as the line said.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateDialog, $extUpdateRun, DEVICES_RECHECK_MS, RELOAD_POLL_MS } from '../lib/ext-update'
import { $windowVisible } from '../lib/status'
import enOnboarding from '../locales/en/onboarding.json'
import ptOnboarding from '../locales/pt-BR/onboarding.json'
import { textOf } from './fake-rest'
import { registerLocales } from './locales'
import { advance, click, flush, render, until } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enOnboarding, key, vars)
const P = (key: string, vars?: Record<string, string | number>) => textOf(ptOnboarding, key, vars)

const NOW_S = 1_762_700_000
const SHIPPED_VERSION = '0.2.1'
const SHIPPED = 'c0ffee00'.repeat(8)
const OLD_STAMP = '5eed'.repeat(16)
const PATH = '/home-folder/ana/HermesTube Extension'
const CHROME = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true } as const
const BRAVE = { key: 'brave', name: 'Brave', extensions_url: 'brave://extensions/', sandbox: null, app_id: null, folder_visible: true } as const
/** The old promise, in both languages: not true for a browser that was closed during the update. */
const UNTRUE = ['gets the new version when it opens', 'pega a versão nova quando abrir']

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

// the laptop: the browser in use, and a second one that was closed during the update (an older copy, 0.2.0)
const LIVE = 'dev_live'
const CLOSED = 'dev_closed'
let devices: Device[]
let installed: string

function device(id: string, version: string, build: string | null, lastSeen: number): Device {
  return { id, name: id === LIVE ? 'Chrome — macOS' : 'Brave — macOS', created_at: NOW_S - 30 * 86_400, last_seen: lastSeen, revoked_at: null, origin: null, ext_version: version, ext_build: build }
}

function backend() {
  const routes: Record<string, unknown> = {
    'GET /tabs': { items: TABS },
    'GET /status': serverStatus(),
    'GET /feed': { items: [], next_cursor: null, counts: { total: 0, new: 0 } },
    'GET /devices': () => ({ items: devices.map((d) => ({ ...d })) }),
    'GET /extension/setup': (): ExtensionSetupStatus => ({
      state: installed === SHIPPED_VERSION ? 'installed' : 'update_available',
      path: PATH,
      bundled_version: SHIPPED_VERSION,
      bundled_build: SHIPPED,
      installed_version: installed,
      platform: 'macos',
      browsers: [CHROME, BRAVE]
    }),
    'POST /extension/setup': (): ExtensionSetupResult => {
      installed = SHIPPED_VERSION
      return { state: 'installed', action: 'updated', path: PATH, version: SHIPPED_VERSION, build: SHIPPED, opened: { extensions_page: true, folder: false }, open_problem: null, platform: 'macos', browser: CHROME }
    },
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

const strip = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update"]:not([data-phase="silent"])')
const calm = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update"][data-phase="silent"]')
const dialog = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update-dialog"]')
const rowIn = (scope: ParentNode | null | undefined, id: string) => scope?.querySelector<HTMLElement>(`[data-part="ext-update-browser"][data-id="${id}"]`) ?? null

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
  devices = [device(LIVE, '0.2.0', null, NOW_S - 20), device(CLOSED, '0.2.0', null, NOW_S - 3 * 3600)]
  installed = '0.2.0'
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
  sdkMock.locale.set('en')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function updatedWithOneClosed() {
  const { HomePage } = await import('../pages/home')
  const view = render(<HomePage />)
  await until(() => strip(view.container)?.querySelector('[data-part="banner-action"]'))
  click(strip(view.container)!.querySelector<HTMLElement>('[data-part="banner-action"]'))
  await until(() => dialog(view.container)?.querySelector('[data-part="ext-update-go"]'))
  click(dialog(view.container)!.querySelector<HTMLElement>('[data-part="ext-update-go"]'))
  await until(() => dialog(view.container)?.getAttribute('data-phase') === 'reload')
  // the browser in use is reloaded and runs the shipped files; the closed one does not answer
  devices = [device(LIVE, SHIPPED_VERSION, SHIPPED, NOW_S + 5), devices[1]]
  await advance(RELOAD_POLL_MS + 10)
  await until(() => dialog(view.container)?.getAttribute('data-phase') === 'done')
  return view
}

describe('a browser that was closed during the update', () => {
  it('its line says what to do when it opens (press Reload), never that it gets the new version by itself', async () => {
    const view = await updatedWithOneClosed()
    const row = rowIn(dialog(view.container), CLOSED)
    expect(row?.getAttribute('data-state')).toBe('silent')
    expect(row?.textContent).toContain(L('update_banner.silent'))
    for (const s of UNTRUE) expect(view.text()).not.toContain(s)
    click(dialog(view.container)!.querySelector<HTMLElement>('[data-part="ext-update-ok"]'))
    await until(() => calm(view.container))
    expect(rowIn(calm(view.container), CLOSED)?.textContent).toContain(L('update_banner.silent'))
    for (const s of UNTRUE) expect(view.text()).not.toContain(s)
  })

  it('when it opens with its old files under the new number (what Chromium does), the strip asks for Reload in that browser, as its line said', async () => {
    const view = await updatedWithOneClosed()
    click(dialog(view.container)!.querySelector<HTMLElement>('[data-part="ext-update-ok"]'))
    await until(() => calm(view.container))
    devices = [devices[0], device(CLOSED, SHIPPED_VERSION, null, Math.floor(Date.now() / 1000))]
    // behind the calm line only the slow read runs (a browser that did not respond is not read every 2 s): it notices
    await advance(DEVICES_RECHECK_MS + 10)
    await until(() => strip(view.container))
    expect(calm(view.container)).toBeNull()
    expect(strip(view.container)?.getAttribute('data-phase')).toBe('reload')
    // the browser that just opened (Brave), never the one already updated (Chrome, written for at the click)
    expect(strip(view.container)?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Brave' }))
    expect(strip(view.container)?.textContent).not.toContain('Google Chrome')
    // "Open the Extensions page" opens Brave's
    click(strip(view.container)!.querySelector<HTMLElement>('[data-part="banner-action"]'))
    await until(() => sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'POST').length === 2)
    expect(sdkMock.restCalls.filter((c) => String(c.opts?.method ?? 'GET') === 'POST')[1].opts?.body).toEqual({ browser: 'brave', open_folder: false })
  })

  it('the text, both languages: what to do when it opens', () => {
    for (const [lang, text] of [
      ['en', L('update_banner.silent')],
      ['pt-BR', P('update_banner.silent')]
    ]) {
      for (const s of UNTRUE) expect(text, lang).not.toContain(s)
    }
    expect(L('update_banner.silent')).toContain('Reload')
    expect(P('update_banner.silent')).toContain('Recarregar')
  })
})
