// Screens that show the browser's state follow changes made somewhere else (the extension's popup, another Hermes
// window), without a click or a reload:
//   - "Connected browsers" in the welcome dialog: a browser disconnected from its own popup leaves the list;
//   - "In the browser": a bar choice saved from the popup shows up here;
//   - the update dialog: a browser disconnected while the dialog waits is not "updated" — the dialog closes and the
//     strip goes away, with nothing claimed.
// Both lists are read again every few seconds only while the window is visible.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrowserPrefs, Device, ExtensionSetupResult, ExtensionSetupStatus, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID, STATUS_POLL_MS } from '../../shared/ids'
import { OnboardingDialog } from '../dialogs/onboarding'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { $extUpdateDialog, $extUpdateRun, RELOAD_POLL_MS } from '../lib/ext-update'
import { registerLocales } from './locales'
import { $windowVisible } from '../lib/status'
import enOnboarding from '../locales/en/onboarding.json'
import { $, type FakeRest, installFakeRest, textOf } from './fake-rest'
import { advance, click, flush, render, until } from './render'
import { createMockCtx } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enOnboarding, key, vars)
const NOW_S = 1_762_700_000
const DAY = 86_400
const BUNDLED = '0.2.0'
const PATH = '/home-folder/someone/HermesTube Extension'
const CHROME = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true } as const

function device(id: string, ext: string | null = BUNDLED, extra: Partial<Device> = {}): Device {
  return { id, name: 'Chrome — macOS', created_at: NOW_S - 30 * DAY, last_seen: NOW_S - 30, revoked_at: null, origin: null, ext_version: ext, ...extra }
}

function status(extra: Partial<StatusResponse> = {}): StatusResponse {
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
    subscribed_total: 34,
    ...extra
  }
}

const SETUP: ExtensionSetupStatus = { state: 'installed', path: PATH, bundled_version: BUNDLED, installed_version: '0.1.0', platform: 'macos', browsers: [CHROME] }
const RESULT: ExtensionSetupResult = {
  state: 'installed',
  action: 'updated',
  path: PATH,
  version: BUNDLED,
  opened: { extensions_page: true, folder: false },
  open_problem: null,
  platform: 'macos',
  browser: CHROME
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

let devices: Device[]
let prefs: BrowserPrefs
let rest: FakeRest

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW_S * 1000)
  devices = [device('d1')]
  prefs = { bar_position: 'left', only_favorites: false, home_enabled: false, home_replaces_youtube: false, updated_at: null }
  rest = installFakeRest({
    'GET /devices': () => ({ items: devices.map((d) => ({ ...d })) }),
    'GET /demo': () => ({ loaded: false }),
    'GET /status': () => status(),
    'GET /channels': () => ({ items: [], total: 0 }),
    'GET /prefs/browser': () => ({ ...prefs }),
    'GET /extension/setup': () => ({ ...SETUP }),
    'POST /extension/setup': () => ({ ...RESULT }),
    'GET /tabs': () => ({ items: TABS }),
    'GET /feed': () => ({ items: [], next_cursor: null, counts: { total: 0, new: 0 } }),
    'GET /playlists': () => ({ items: [] })
  })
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


const row = (root: ParentNode, id: string) => $(root, `[data-part="device-row"][data-id="${id}"]`)

describe('Connected browsers', () => {
  it('a browser disconnected from its own popup leaves the list by itself', async () => {
    devices = [device('d1'), device('d2', BUNDLED, { name: 'Brave — Linux' })]
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await until(() => row(view.container, 'd2'))
    expect(row(view.container, 'd1')).not.toBeNull()
    devices = [device('d1'), device('d2', BUNDLED, { name: 'Brave — Linux', revoked_at: NOW_S + 1 })]
    await advance(STATUS_POLL_MS + 10)
    await until(() => !row(view.container, 'd2'))
    expect(row(view.container, 'd2')).toBeNull()
    expect(row(view.container, 'd1')).not.toBeNull()
  })

  it('not read again with the window hidden', async () => {
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await until(() => row(view.container, 'd1'))
    $windowVisible.set(false)
    await flush(2)
    const n = rest.callsTo('GET', '/devices').length
    await advance(5 * STATUS_POLL_MS)
    expect(rest.callsTo('GET', '/devices')).toHaveLength(n)
  })
})

describe('In the browser', () => {
  it('a bar choice saved from the popup shows up here', async () => {
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    const pressed = () => $(view.container, '[data-part="browser-prefs"] [aria-pressed="true"]')?.textContent ?? null
    const onlyFav = () => $<HTMLInputElement>(view.container, '[data-part="browser-prefs"] [data-part="browser-only-favorites"]') as HTMLInputElement | null
    await until(() => onlyFav())
    expect(onlyFav()?.checked).toBe(false)
    prefs = { ...prefs, only_favorites: true, updated_at: NOW_S + 3 }
    await advance(STATUS_POLL_MS + 10)
    await until(() => onlyFav()?.checked)
    expect(onlyFav()?.checked).toBe(true)
    void pressed
  })
})

describe('the update dialog', () => {
  const strip = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update"]')
  const stripAction = (root: ParentNode) => strip(root)?.querySelector<HTMLElement>('[data-part="banner-action"]') ?? null
  const dialog = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="ext-update-dialog"]')
  const go = (root: ParentNode) => dialog(root)?.querySelector<HTMLElement>('[data-part="ext-update-go"]') ?? null

  async function mountHome() {
    const { HomePage } = await import('../pages/home')
    const view = render(<HomePage />)
    await flush(15)
    await until(() => stripAction(view.container))
    return view
  }

  it('a browser disconnected after "Update and open": no "Extension updated"; the dialog and the strip go away', async () => {
    devices = [device('d1', '0.1.0')]
    const view = await mountHome()
    click(stripAction(view.container))
    await until(() => go(view.container))
    click(go(view.container))
    await until(() => dialog(view.container)?.getAttribute('data-phase') === 'reload')
    devices = [device('d1', '0.1.0', { revoked_at: NOW_S + 5 })]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => !dialog(view.container))
    expect(dialog(view.container)).toBeNull()
    expect(view.container.textContent).not.toContain(L('pair.setup.updated_title'))
    expect(strip(view.container)).toBeNull()
    expect($extUpdateRun.get()).toBeNull()
  })

  it('disconnected while the dialog is open before the second click: noticed, and it closes', async () => {
    devices = [device('d1', '0.1.0')]
    const view = await mountHome()
    click(stripAction(view.container))
    await until(() => go(view.container))
    devices = [device('d1', '0.1.0', { revoked_at: NOW_S + 5 })]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => !dialog(view.container))
    expect(dialog(view.container)).toBeNull()
    expect(view.container.textContent).not.toContain(L('pair.setup.updated_title'))
  })

  it('two browsers: the outdated one disconnected, the other already current → still no "updated"', async () => {
    devices = [device('d1', '0.1.0'), device('d2', BUNDLED, { name: 'Brave — Linux', last_seen: NOW_S - 60 })]
    const view = await mountHome()
    click(stripAction(view.container))
    await until(() => go(view.container))
    click(go(view.container))
    await until(() => dialog(view.container)?.getAttribute('data-phase') === 'reload')
    devices = [device('d1', '0.1.0', { revoked_at: NOW_S + 5 }), devices[1]]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => !dialog(view.container))
    expect(dialog(view.container)).toBeNull()
    expect(view.container.textContent).not.toContain(L('pair.setup.updated_title'))
  })

  it('the browser that was outdated reports the new version: "Extension updated" as before', async () => {
    devices = [device('d1', '0.1.0')]
    const view = await mountHome()
    click(stripAction(view.container))
    await until(() => go(view.container))
    click(go(view.container))
    await until(() => dialog(view.container)?.getAttribute('data-phase') === 'reload')
    devices = [device('d1', BUNDLED)]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => dialog(view.container)?.getAttribute('data-phase') === 'done')
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.updated_title'))
  })
})
